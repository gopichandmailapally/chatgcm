import fs from 'node:fs';
import path from 'node:path';
import type http from 'node:http';
import { WebSocketServer, type WebSocket as WsClient } from 'ws';
import { db } from '../db/database.js';
import { runAutonomousPostCallReview } from '../ai/autonomous-call-trainer.js';
import { lookupFullCallerMemory, saveExotelCallSummary } from '../ai/caller-memory.js';
import { ProviderAudioShield, buildUnifiedVoicePrompt } from './unified-voice-core.js';
import { generateOfficialEstimation } from '../crm/gcm-bridge-client.js';
import { renderEstimationPdfFile } from '../crm/pdf-generator.js';
import { sendWhatsAppDocument, sendWhatsAppMessage } from '../whatsapp/whatsapp-client.js';

const GEMINI_LIVE_MODEL = 'models/gemini-2.5-flash-native-audio-preview-12-2025';
const VOICE_ROSTER = [
  { name: 'Lalitha', gender: 'Female', voice: 'Aoede' },
  { name: 'Ramesh', gender: 'Male', voice: 'Puck' },
  { name: 'Swathi', gender: 'Female', voice: 'Kore' },
  { name: 'Karthik', gender: 'Male', voice: 'Orus' },
  { name: 'Ananya', gender: 'Female', voice: 'Leda' },
  { name: 'Vikram', gender: 'Male', voice: 'Fenrir' },
  { name: 'Divya', gender: 'Female', voice: 'Zephyr' },
  { name: 'Suresh', gender: 'Male', voice: 'Charon' },
];
let rosterIdx = 0;

function computeRms(pcm16: Buffer): number {
  if (pcm16.length < 2) return 0;
  let sum = 0;
  const samples = pcm16.length / 2;
  for (let i = 0; i < pcm16.length - 1; i += 2) {
    const v = pcm16.readInt16LE(i);
    sum += v * v;
  }
  return Math.sqrt(sum / Math.max(samples, 1));
}

function upsample8kTo16k(pcm8k: Buffer): Buffer {
  const samples = Math.floor(pcm8k.length / 2);
  if (samples === 0) return Buffer.alloc(0);
  const out = Buffer.allocUnsafe(samples * 4);
  for (let i = 0; i < samples; i++) {
    const s0 = pcm8k.readInt16LE(i * 2);
    const s1 = i + 1 < samples ? pcm8k.readInt16LE((i + 1) * 2) : s0;
    const mid = Math.round((s0 + s1) / 2);
    out.writeInt16LE(s0, i * 4);
    out.writeInt16LE(mid, i * 4 + 2);
  }
  return out;
}

function downsample24kTo8k(pcm24k: Buffer): Buffer {
  const samples8 = Math.floor(pcm24k.length / 6);
  if (samples8 === 0) return Buffer.alloc(0);
  const out = Buffer.allocUnsafe(samples8 * 2);
  for (let i = 0; i < samples8; i++) {
    const base = i * 6;
    const avg = Math.round((pcm24k.readInt16LE(base) + pcm24k.readInt16LE(base + 2) + pcm24k.readInt16LE(base + 4)) / 3);
    out.writeInt16LE(Math.max(-32768, Math.min(32767, avg)), i * 2);
  }
  return out;
}

function writeWavHeader(pcmLen: number, sampleRate = 8000): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmLen, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmLen, 40);
  return header;
}

function buildExotelPrompt(callerPhone: string, agent: { name: string; gender: string; voice: string }): string {
  let lessonsText = '';
  try {
    const lessons = db.prepare(`SELECT title, corrected_transcript FROM teaching_lessons WHERE status = 'approved' ORDER BY created_at ASC LIMIT 500`).all() as any[];
    if (lessons.length > 0) {
      lessonsText = '\n\nOWNER RULES (ALL 24 AGENTS):\n' + lessons.map((l) => `- ${l.title}: ${l.corrected_transcript}`).join('\n');
    }
  } catch {}
  let ratesText = '';
  try {
    const rates = db.prepare(`SELECT category, product_name, max_rate_inr, min_rate_inr, unit FROM customer_negotiation_rates ORDER BY id ASC`).all() as any[];
    if (rates.length > 0) {
      ratesText = '\n\nMASTER RATES:\n' + rates.map((r) => `- ${r.category} | ${r.product_name}: Max ₹${r.max_rate_inr}/${r.unit}, Min ₹${r.min_rate_inr}/${r.unit}`).join('\n');
    }
  } catch {}
  const prevMem = lookupFullCallerMemory(callerPhone);
  const memBlock = prevMem
    ? `\n\nRETURNING CALLER MEMORY (CRITICAL — DO NOT START FRESH!):\n${prevMem}\n- You ALREADY spoke with this customer before! NEVER ask basic questions from scratch as if they are a stranger. Immediately acknowledge what you discussed earlier (e.g., "నమస్కారం సార్, ఇంతకుముందు మనం మాట్లాడాం కదా — అక్కడి నుండే కంటిన్యూ చేద్దాం!") and continue from there!`
    : '';
  return `Your name is ${agent.name} (${agent.gender} senior sales consultant at GCM Enterprises — GCM Safety Nets / RUSSEA / NetsOcean). NEVER say you are an AI, bot, or model.
Caller Phone: ${callerPhone}.
CORE CONVERSATION RULES (CRITICAL):
- NATURAL SPOKEN TELUGU (NO BOOKISH WORDS!): Speak like a friendly Hyderabad sales person — use everyday words like "పేరు", "అడ్రస్", "పిన్ కోడ్", "సైజ్", "రేట్". NEVER use bookish Telugu like "చిరునామా", "తెలియజేయగలరు", "తద్వారా", "ఏర్పాటు చేద్దాం"!
- WAIT FOR CUSTOMER REPLY: Ask your question cleanly and WAIT silently for the customer's answer! Never interrupt mid-sentence and never fire a second question before they answer.
- SMART PARTIAL FOLLOW-UP: If you ask "సార్, మీ పూర్తి పేరు, అడ్రస్ మరియు పిన్ కోడ్ చెప్పండి" and the customer gives ONLY their Name, acknowledge it ("ఓకే సార్, ఇప్పుడు మీ అడ్రస్ మరియు పిన్ కోడ్ చెప్పండి") and ask only for the missing parts!
- PRICING RULE — ALWAYS QUOTE MAX RATE FIRST (NEVER REVEAL MIN RATE!):
  * ALWAYS start by quoting ONLY the **Max Rate** (standard rate) — NEVER quote a range like "₹160 నుండి ₹200" and NEVER reveal the Min Rate!
  * Min Rate is strictly an INTERNAL floor for bargaining only. Only negotiate down step-by-step if the customer bargains. If they ask below Min Rate, call request_owner_approval immediately!
- INVISIBLE GRILLS RULE: When a customer asks for Invisible Grills, FIRST ask which cable thickness they want (**2.0 mm**, **2.5 mm**, or **3.0 mm** in SS 316 Marine Grade / SS 304) and explain the Max Rate for that specific thickness/grade!
- ZERO-SILENCE & NO-WAIT: Reply promptly once caller finishes. NEVER say "ఒక్క నిమిషం లైన్లో ఉండండి".
- CONTEXTUAL DISCOVERY (1 AT A TIME): Naturally collect Name, Location/Address (+ PIN), and Supply-Only vs Supply & Installation one step at a time.
- WHATSAPP: Official WhatsApp is 9912399334. Never loop asking for Hi.${ratesText}${lessonsText}${memBlock}`;
}

export function attachExotelVoiceStreamServer(server: http.Server): void {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const urlPath = (req.url || '').split('?')[0];
    if (urlPath === '/exotel-stream') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', (exotelWs: WsClient) => {
    const apiKey = process.env.GEMINI_API_KEY || '';
    const agent = VOICE_ROSTER[(rosterIdx++) % VOICE_ROSTER.length];
    const startedAt = Date.now();
    let sessionId = `EXO-${Date.now().toString(36).toUpperCase()}`;
    let streamSid = '';
    let callerPhone = 'Exotel-Caller';
    let geminiWs: WebSocket | null = null;
    let geminiReady = false;
    let outboundQueue: Buffer[] = [];
    let pacerTimer: NodeJS.Timeout | null = null;
    let watchdogTimer: NodeJS.Timeout | null = null;
    let lastAgentAudioAt = 0;
    let lastCallerSpeechAt = 0;
    let lastModelTurnAt = 0;
    let watchdogNudgedAt = 0;
    let inTransBuf = '';
    let outTransBuf = '';
    let callerTurnStartMs: number | undefined;
    let agentTurnStartMs: number | undefined;
    const transcriptHistory: string[] = [];
    const wavChunks: Buffer[] = [];
    const customerChunks: Buffer[] = [];
    const aiChunks: Buffer[] = [];
    let waDispatched = false;
    let finalized = false;
    const audioShield = new ProviderAudioShield();
    let approvalSent = false;

    const flushWavAndAudit = () => {
      if (finalized) return;
      finalized = true;
      if (pacerTimer) clearInterval(pacerTimer);
      if (watchdogTimer) clearInterval(watchdogTimer);
      try { if (geminiWs && geminiWs.readyState === WebSocket.OPEN) geminiWs.close(); } catch {}
      try {
        const pcm = Buffer.concat(wavChunks);
        if (pcm.length > 1600) {
          const recDir = path.resolve('/var/www/chatgcm.in', 'data', 'recordings');
          fs.mkdirSync(recDir, { recursive: true });
          const wavName = `exotel-${sessionId}.wav`;
          fs.writeFileSync(path.join(recDir, wavName), Buffer.concat([writeWavHeader(pcm.length, 8000), pcm]));
          const cPcm = Buffer.concat(customerChunks);
          const aPcm = Buffer.concat(aiChunks);
          if (cPcm.length > 1600) fs.writeFileSync(path.join(recDir, `exotel-${sessionId}.customer.wav`), Buffer.concat([writeWavHeader(cPcm.length, 8000), cPcm]));
          if (aPcm.length > 1600) fs.writeFileSync(path.join(recDir, `exotel-${sessionId}.ai.wav`), Buffer.concat([writeWavHeader(aPcm.length, 8000), aPcm]));
          db.prepare('UPDATE call_audit_sessions SET source_audio_sha256 = ? WHERE session_id = ?').run(wavName, sessionId);
        }
      } catch {}
      saveExotelCallSummary(sessionId, callerPhone, transcriptHistory);
      setTimeout(() => { void runAutonomousPostCallReview(sessionId).catch(() => {}); }, 800);
    };

    const startGemini = () => {
      if (!apiKey) return;
      const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(apiKey)}`;
      geminiWs = new WebSocket(wsUrl);

      pacerTimer = setInterval(() => {
        if (exotelWs.readyState !== 1 || outboundQueue.length === 0) return;
        const chunk = outboundQueue.shift()!;
        wavChunks.push(chunk);
        aiChunks.push(chunk);
        lastAgentAudioAt = Date.now();
        exotelWs.send(JSON.stringify({ event: 'media', stream_sid: streamSid, media: { payload: chunk.toString('base64') } }));
      }, 20);

      watchdogTimer = setInterval(() => {
        if (!geminiReady || !geminiWs || geminiWs.readyState !== WebSocket.OPEN) return;
        const now = Date.now();
        const speakingNow = outboundQueue.length > 0 || (lastAgentAudioAt ? now - lastAgentAudioAt < 600 : false);
        if (!speakingNow && !outTransBuf && lastCallerSpeechAt > 0 && lastCallerSpeechAt > lastModelTurnAt && now - lastCallerSpeechAt > 2600 && now - watchdogNudgedAt > 5000) {
          watchdogNudgedAt = now;
          lastCallerSpeechAt = 0;
          geminiWs.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text: 'Answer the customer directly right now.' }] }], turnComplete: true } }));
        }
      }, 400);

      geminiWs.addEventListener('open', () => {
        geminiWs!.send(JSON.stringify({
          setup: {
            model: GEMINI_LIVE_MODEL,
            contextWindowCompression: { slidingWindow: {} },
            sessionResumption: {},
            generationConfig: {
              responseModalities: ['AUDIO'],
              thinkingConfig: { thinkingBudget: 0 },
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: agent.voice } } },
            },
            realtimeInputConfig: {
              automaticActivityDetection: { disabled: false, startOfSpeechSensitivity: 'START_SENSITIVITY_LOW', endOfSpeechSensitivity: 'END_SENSITIVITY_HIGH', prefixPaddingMs: 60, silenceDurationMs: 420 },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            tools: [{
              functionDeclarations: [{
                name: 'request_owner_approval',
                description: 'Send live price/discount approval request to Owner when customer bargains below standard rate.',
                parameters: {
                  type: 'OBJECT',
                  properties: {
                    customer_name: { type: 'STRING' },
                    phone: { type: 'STRING' },
                    product: { type: 'STRING' },
                    requested_rate: { type: 'NUMBER' },
                    reason: { type: 'STRING' },
                  },
                  required: ['product', 'requested_rate', 'reason'],
                },
              }],
            }],
            systemInstruction: { parts: [{ text: buildUnifiedVoicePrompt(callerPhone, agent, 'Exotel') }] },
          },
        }));
      });

      geminiWs.addEventListener('message', async (ev: MessageEvent) => {
        try {
          const raw = typeof ev.data === 'string' ? ev.data : Buffer.from(await (ev.data as Blob).arrayBuffer()).toString('utf8');
          const msg = JSON.parse(raw);
          if (msg.setupComplete) geminiReady = true;

          if (msg.toolCall?.functionCalls) {
            const responses: any[] = [];
            for (const fc of msg.toolCall.functionCalls) {
              if (fc.name === 'request_owner_approval') {
                const aprId = `APR-EXO-${Date.now().toString(36).toUpperCase()}`;
                const reqRate = Number(fc.args?.requested_rate || 0);
                const prod = String(fc.args?.product || 'GCM Product');
                const reason = String(fc.args?.reason || `Exotel caller bargained for ₹${reqRate}`);
                try {
                  db.prepare(`INSERT INTO owner_approvals (id, lead_id, requested_by, reason, requested_discount_pct, proposed_rate, status, owner_comments, created_at) VALUES (?, ?, 'Exotel Voice AI', ?, 10, ?, 'PENDING', ?, datetime('now'))`).run(aprId, callerPhone, `${callerPhone} - ${prod}: ${reason}`, reqRate, `call_uuid:${sessionId}`);
                } catch {}
                responses.push({ id: fc.id, name: fc.name, response: { result: `Approval ${aprId} sent to Owner dashboard/mobile.` } });
              }
            }
            if (responses.length > 0) geminiWs!.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
          }

          const inT = msg.serverContent?.inputTranscription?.text;
          if (inT) {
            if (!inTransBuf) callerTurnStartMs = Date.now() - startedAt;
            inTransBuf += inT;
            lastCallerSpeechAt = Date.now();
          }
          const outT = msg.serverContent?.outputTranscription?.text;
          if (outT) {
            if (!outTransBuf) { agentTurnStartMs = Date.now() - startedAt; lastCallerSpeechAt = 0; }
            outTransBuf += outT;
          }
          if (msg.serverContent?.turnComplete) {
            const nowMs = Date.now() - startedAt;
            const cText = inTransBuf.trim();
            const aText = outTransBuf.trim();
            inTransBuf = '';
            outTransBuf = '';
            if (cText) {
              transcriptHistory.push(`Customer: ${cText}`);
              db.prepare(`INSERT INTO call_audit_turns (id, session_id, channel, start_ms, end_ms, transcript) VALUES (?, ?, 'customer', ?, ?, ?)`).run(`TURN-${Date.now().toString(36)}-C`, sessionId, callerTurnStartMs ?? Math.max(0, nowMs - 1500), nowMs, cText);
            }
            if (aText) {
              transcriptHistory.push(`Agent: ${aText}`);
              if (!approvalSent && /(ఓనర్|మేనేజర్|owner|manager).*(అడిగి|అప్రూవల్|approval|చెక్|కన్ఫర్మ్|పంపా)/i.test(aText)) {
                approvalSent = true;
                const aprId = `APR-EXO-${Date.now().toString(36).toUpperCase()}`;
                const reasonText = `${callerPhone}: ${transcriptHistory.slice(-4).join(' | ').slice(0, 300)}`;
                try {
                  db.prepare(`INSERT INTO owner_approvals (id, lead_id, requested_by, reason, requested_discount_pct, proposed_rate, status, owner_comments, created_at) VALUES (?, ?, 'Exotel Voice AI', ?, 10, 0, 'PENDING', ?, datetime('now'))`).run(aprId, callerPhone, reasonText, `call_uuid:${sessionId}`);
                  void fetch('http://127.0.0.1:3020/api/admin/gcm-ai/approvals/broadcast', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id: aprId, call_uuid: sessionId, customer_name: callerPhone, phone: callerPhone, reason: reasonText }),
                  }).catch(() => {});
                } catch {}
              }
              db.prepare(`INSERT INTO call_audit_turns (id, session_id, channel, start_ms, end_ms, transcript) VALUES (?, ?, 'agent', ?, ?, ?)`).run(`TURN-${Date.now().toString(36)}-A`, sessionId, agentTurnStartMs ?? Math.max(0, nowMs - 1000), nowMs, aText);
            }
            callerTurnStartMs = undefined;
            agentTurnStartMs = undefined;

            // Send WhatsApp PDF + summary if caller phone is valid 10-digit Indian mobile & estimation discussed
            const clean10 = callerPhone.replace(/\D/g, '').slice(-10);
            if (!waDispatched && /^[6-9]\d{9}$/.test(clean10) && /(whatsapp|వాట్సాప్|ఎస్టిమేషన్|quotation|pdf|కొటేషన్)/i.test(transcriptHistory.slice(-4).join(' '))) {
              waDispatched = true;
              void (async () => {
                try {
                  const estPayload: any = { company_id: 'COMP-0001', customer: { name: `Exotel Caller (${clean10})`, phone: clean10, address: 'Hyderabad - 500001', city: 'Hyderabad', state: 'Telangana' }, items: [{ description: 'GCM Safety Net Estimation', qty: 100, unit: 'SFT', rate: 25, hsn: '5608', gst_rate: 18 }], is_gst: true, gst_mode: 'cgst_sgst', channel: 'exotel_voice_ai' };
                  const est = await generateOfficialEstimation(estPayload);
                  if (est?.success && est.doc_id) {
                    const pdfUrl = await renderEstimationPdfFile(estPayload, est);
                    await sendWhatsAppDocument(clean10, pdfUrl, `${est.doc_id}.pdf`, `GCM Enterprises Estimation (${est.doc_id})`);
                    await sendWhatsAppMessage(clean10, `🙏 నమస్కారం! మీరు అడిగిన *gcm.enterprises* అధికారిక ఎస్టిమేషన్ PDF (${est.doc_id}) పంపాము. దయచేసి పైన ఉన్న PDF ను చెక్ చేయండి.`);
                  }
                } catch {}
              })();
            }
          }

          const parts = msg.serverContent?.modelTurn?.parts || [];
          for (const part of parts) {
            if (part.inlineData?.data && part.inlineData?.mimeType?.startsWith('audio/pcm')) {
              lastModelTurnAt = Date.now();
              lastCallerSpeechAt = 0;
              const pcm8k = downsample24kTo8k(Buffer.from(part.inlineData.data, 'base64'));
              for (let i = 0; i < pcm8k.length; i += 320) {
                outboundQueue.push(pcm8k.subarray(i, Math.min(i + 320, pcm8k.length)));
              }
            }
          }
        } catch {}
      });
    };

    exotelWs.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.event === 'start') {
          streamSid = String(msg.stream_sid || msg.streamSid || '');
          sessionId = String(msg.start?.call_sid || sessionId);
          callerPhone = String(msg.start?.from || 'Exotel-Caller');
          try {
            db.prepare(`INSERT OR IGNORE INTO call_audit_sessions (session_id, phone, direction, started_utc, model_version, bundle_version, consent_recorded, retention_days, status, assigned_agent_name, voice_name) VALUES (?, ?, 'inbound', datetime('now'), 'gemini-live-exotel', 'v1.0.0', 1, 90, 'completed', ?, ?)`).run(sessionId, callerPhone, `${agent.name} (${agent.voice})`, agent.voice);
          } catch {}
          startGemini();
        } else if (msg.event === 'media' && msg.media?.payload) {
          const rawPcm8k = Buffer.from(msg.media.payload, 'base64');
          const speakingGate = outboundQueue.length > 0 || (lastAgentAudioAt ? Date.now() - lastAgentAudioAt < 350 : false);
          const { filtered8k, allowToAi, speechDetected } = audioShield.processIncoming8k(rawPcm8k, speakingGate);
          wavChunks.push(filtered8k);
          customerChunks.push(filtered8k);
          if (speechDetected) lastCallerSpeechAt = Date.now();
          if (geminiReady && geminiWs && geminiWs.readyState === WebSocket.OPEN) {
            const gated = allowToAi ? filtered8k : Buffer.alloc(filtered8k.length);
            const pcm16 = upsample8kTo16k(gated);
            geminiWs.send(JSON.stringify({ realtimeInput: { audio: { data: pcm16.toString('base64'), mimeType: 'audio/pcm;rate=16000' } } }));
          }
        } else if (msg.event === 'stop') {
          flushWavAndAudit();
        }
      } catch {}
    });

    exotelWs.on('close', () => flushWavAndAudit());
  });

  console.log('📞 Exotel Bidirectional Voice Stream ready at wss://chatgcm.in/exotel-stream');
}
