/**
 * ChatGCM Self-Hosted Asterisk AudioSocket AI Bridge & Call Audit Sync
 * - Primary Engine (when GEMINI_API_KEY is set): Gemini Live API (BidiGenerateContent)
 *   Native 6-language + mixed Tenglish/Hinglish human audio, <400ms latency, barge-in!
 * - Fallback Engine (when GEMINI_API_KEY is unset): Local Piper + faster-whisper (127.0.0.1:9094)
 * - TCP 127.0.0.1:9092 : Asterisk AudioSocket (8kHz 16-bit signed linear PCM)
 * - HTTP 127.0.0.1:9093 : Status & MixMonitor call-ended webhook
 */

import net from 'node:net';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import dotenv from 'dotenv';
import { db } from '../db/database.js';
import { simulateGcmAiPracticeTurn } from '../ai/gcm-ai-governance.js';
import { sendWhatsAppMessage, sendWhatsAppTemplate } from '../whatsapp/whatsapp-client.js';

dotenv.config({ path: '/var/www/chatgcm.in/.env' });

const execFileAsync = promisify(execFile);

const AUDIOSOCKET_PORT = Number(process.env.AUDIOSOCKET_PORT || 9092);
const BRIDGE_HTTP_PORT = Number(process.env.VOICE_BRIDGE_HTTP_PORT || 9093);
const VOICE_ENGINE_URL = process.env.VOICE_ENGINE_URL || 'http://127.0.0.1:9094';
const RECORDINGS_DIR = '/var/www/chatgcm.in/data/recordings';
const GEMINI_LIVE_MODEL =
  process.env.GEMINI_LIVE_MODEL || 'models/gemini-2.5-flash-native-audio-preview-09-2025';

const FRAME_TYPE_HANGUP = 0x00;
const FRAME_TYPE_UUID = 0x01;
const FRAME_TYPE_AUDIO = 0x10;
const FRAME_TYPE_ERROR = 0xff;

interface ActiveCallState {
  uuid: string;
  startedAt: number;
  pcmChunks: Buffer[];
  speaking: boolean;
  silenceMs: number;
  processing: boolean;
  socket: net.Socket;
  geminiWs?: WebSocket;
  geminiReady?: boolean;
  outboundQueue: Buffer[];
  pacerTimer?: NodeJS.Timeout;
  noiseFloor: number;
  hangoverFrames: number;
  lastAgentAudioAt?: number;
  bargeInFrames?: number;
  lastLoudCallerAt?: number;
  transcriptHistory: string[];
  capturedWhatsApp?: string;
  capturedCustomerName?: string;
  whatsappSentTo?: string;
  approvalPendingForTurn?: boolean;
  lastCallerSpeechAt?: number;
  lastModelTurnAt?: number;
  watchdogNudgedAt?: number;
  watchdogTimer?: NodeJS.Timeout;
  direction?: 'inbound' | 'outbound';
  callerSpeechFrames: number;
  callerSilenceMs: number;
  fillerPlayedForTurn?: boolean;
  fillerIdx?: number;
  lastFillerAt?: number;
}

const SILENT_16K_B64 = Buffer.alloc(640).toString('base64');
const callDirectionMap = new Map<string, 'inbound' | 'outbound'>();

const AOEDE_FILLERS: { phrase: string; buf: Buffer }[] = (() => {
  try {
    const raw = fs.readFileSync('/var/www/chatgcm.in/data/aoede_fillers.json', 'utf8');
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) {
      return arr
        .filter((x: any) => x?.pcm8k_b64)
        .map((x: any) => ({ phrase: String(x.phrase || ''), buf: Buffer.from(x.pcm8k_b64, 'base64') }));
    }
  } catch {}
  return [];
})();
console.log(`[VoiceBridge] Loaded ${AOEDE_FILLERS.length} Aoede instant micro-filler clips`);

const OWN_BUSINESS_NUMBERS = new Set(['9912399334', '919912399334', '9912399224', '919912399224']);

function extractWhatsAppPhone(text: string): string | null {
  const src = String(text || '');
  // 1. Explicit international format starting with + or 00 (9-15 digits total after prefix)
  const intlMatches = src.matchAll(/(?:^|[^\d₹.,])(?:\+|00)([1-9]\d{0,2}(?:[\s-]?\d){7,13})(?!\d)/g);
  for (const m of intlMatches) {
    const digits = (m[1] || '').replace(/\D/g, '');
    if (OWN_BUSINESS_NUMBERS.has(digits)) continue;
    if (digits.length >= 9 && digits.length <= 15) return digits;
  }
  // 2. Standard 10-digit Indian mobile (with optional +91/91), NEVER across words/currency/measurements
  const inMatches = src.matchAll(
    /(?:^|[^\d₹.,])(?:\+?91[\s-]*)?([6-9](?:[\s-]?\d){9})(?!\d)/g
  );
  for (const m of inMatches) {
    const digits = (m[1] || '').replace(/\D/g, '');
    if (OWN_BUSINESS_NUMBERS.has(digits)) continue;
    if (/^[6-9]\d{9}$/.test(digits)) return digits;
  }
  return null;
}

function isNoiseTranscript(raw: string): boolean {
  const t = String(raw || '').trim();
  if (!t) return true;
  if (/^(\[noise\]|<noise>|<unk>|\[unk\]|\.+|[,\s!?-]+)$/i.test(t)) return true;
  // Reject non-Indian foreign noise hallucinations (Japanese/Chinese/Korean)
  if (/[\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/.test(t)) return true;
  // Strip punctuation/noise tags and check if meaningful chars remain
  const stripped = t.replace(/\[noise\]|<noise>|[.,!?\s-]/gi, '');
  return stripped.length < 2;
}

function isValidPersonName(name: string): boolean {
  const clean = String(name || '').trim();
  if (clean.length < 2 || clean.length > 36 || /\d/.test(clean)) return false;
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 3) return false;
  // Reject repeated identical words like "నేను నేను"
  if (words.length >= 2 && words[0].toLowerCase() === words[1].toLowerCase()) return false;
  // Reject common non-name words / verbs / pronouns
  if (/^(నేను|మీరు|అవును|కాదు|హలో|సార్|మేడం|నెట్|గ్రిల్|కొట్టేనా|ఏంటి|ఎలా|ఎక్కడ|బాల్కనీ|hello|hi|yes|no|sir|madam|net|grill|sft|rate|price|whatsapp|number)$/i.test(clean) ||
      /(కొట్టేనా|నేను|కావాలి|చెప్పండి|పంపించండి|ఎంత|అవుతుంది)/.test(clean)) {
    return false;
  }
  return true;
}

function extractCustomerName(callerText: string, lastAgentText: string): string | null {
  const txt = String(callerText || '').trim();
  if (!txt || txt.length > 60 || isNoiseTranscript(txt)) return null;
  const m = txt.match(
    /(?:my\s+name\s+is|i\s+am|this\s+is|నా\s*పేరు)\s+([A-Za-z.\u0C00-\u0C7F\s]{2,36})/i
  );
  if (m && m[1]) {
    const candidate = m[1].replace(/\b(అండి|సార్|మేడం|sir|madam)\b/gi, '').trim();
    if (isValidPersonName(candidate)) return candidate;
  }
  // Direct reply ONLY when agent explicitly asked for their name
  if (/(పేరు|name|good\s*name)/i.test(lastAgentText) && !/\d/.test(txt) && txt.split(/\s+/).length <= 3) {
    const candidate = txt.replace(/\b(అండి|సార్|మేడం|sir|madam|నా పేరు|నేను)\b/gi, '').trim();
    if (isValidPersonName(candidate)) return candidate;
  }
  return null;
}

async function runSupportingWorkerForTurn(
  callState: ActiveCallState,
  callerText: string,
  agentText: string
) {
  try {
    const prevAgent = [...callState.transcriptHistory].reverse().find((l) => l.startsWith('Agent:')) || '';
    if (callerText) callState.transcriptHistory.push(`Customer: ${callerText}`);
    if (agentText) callState.transcriptHistory.push(`Agent: ${agentText}`);

    const detectedName = extractCustomerName(callerText, prevAgent.replace(/^Agent:\s*/, ''));
    if (detectedName) {
      callState.capturedCustomerName = detectedName;
      console.log(`[SupportingWorker ${callState.uuid}] Captured customer name: ${detectedName}`);
    }

    // Live Owner Approval Escalation when customer asks below Min Rate
    if (
      agentText &&
      !callState.approvalPendingForTurn &&
      /(ఓనర్|మేనేజర్|owner|manager).*(అప్రూవల్|approval|చెక్)/i.test(agentText)
    ) {
      callState.approvalPendingForTurn = true;
      const aprId = `APR-VOICE-${Date.now().toString(36).toUpperCase()}`;
      const reasonText = `${callState.capturedCustomerName || 'Voice Caller'} (${callState.capturedWhatsApp || 'Live Call'}): ${callState.transcriptHistory.slice(-4).join(' | ').slice(0, 320)}`;
      try {
        db.prepare(
          `INSERT INTO owner_approvals (id, lead_id, requested_by, reason, requested_discount_pct, proposed_rate, status, owner_comments, created_at)
           VALUES (?, ?, 'Voice AI (Lalitha)', ?, 10, 0, 'PENDING', ?, datetime())`
        ).run(aprId, callState.capturedWhatsApp || callState.uuid, reasonText, `call_uuid:${callState.uuid}`);
        console.log(`[SupportingWorker ${callState.uuid}] Created LIVE Owner Approval ${aprId}`);
        void fetch('http://127.0.0.1:3020/api/admin/gcm-ai/approvals/broadcast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: aprId,
            call_uuid: callState.uuid,
            customer_name: callState.capturedCustomerName || 'Voice Caller',
            phone: callState.capturedWhatsApp || 'Live Call',
            reason: reasonText,
          }),
        }).catch(() => {});
      } catch (aprErr) {
        console.error(`[SupportingWorker ${callState.uuid}] Approval insert error:`, aprErr);
      }
    }

    // Extract Indian OR international WhatsApp number from caller OR recent caller turns stitched (e.g. "8186" + "891326")
    const recentCallerOnly = callState.transcriptHistory
      .filter((l) => l.startsWith('Customer:'))
      .slice(-3)
      .map((l) => l.replace(/^Customer:\s*/, ''))
      .join(' ');
    const fromCaller = extractWhatsAppPhone(callerText) || extractWhatsAppPhone(recentCallerOnly);
    const fromAgent = extractWhatsAppPhone(agentText);
    if (fromCaller) callState.capturedWhatsApp = fromCaller;
    else if (fromAgent && !callState.capturedWhatsApp) callState.capturedWhatsApp = fromAgent;

    const targetPhone = callState.capturedWhatsApp;
    const recentConvo = callState.transcriptHistory.slice(-6).join(' ');
    const waIntent = /(whatsapp|వాట్సాప్|షేర్|పంపించ|qr|upi|payment|పేమెంట్|అడ్వాన్స్|డిటెయిల్స్|details|number|నంబర్)/i.test(
      recentConvo
    );

    // Send live WhatsApp message via +91 99123 99334 once number is captured & discussed
    if (targetPhone && waIntent && callState.whatsappSentTo !== targetPhone) {
      callState.whatsappSentTo = targetPhone;
      const summaryLines = callState.transcriptHistory.slice(-4).join('\n');
      const summaryOneLine = callState.transcriptHistory
        .slice(-4)
        .join(' | ')
        .replace(/[\r\n]+/g, ' ')
        .slice(0, 350);

      // Try approved Utility template first (required by Meta if caller hasn't messaged within 24h)
      const tplRes = await sendWhatsAppTemplate(targetPhone, 'gcm_call_estimation_v1', 'en_US', [
        {
          type: 'body',
          parameters: [
            { type: 'text', text: callState.capturedCustomerName || 'Sir/Madam' },
            { type: 'text', text: summaryOneLine || 'GCM Enterprises Product Enquiry' },
          ],
        },
      ]);
      console.log(
        `[SupportingWorker ${callState.uuid}] Template dispatch to ${targetPhone} -> ${JSON.stringify(tplRes).slice(0, 140)}`
      );

      // Also send full Telugu+English breakdown (succeeds inside 24h window)
      const waMsg =
        `🙏 *నమస్కారం! GCM Enterprises (GCM Safety Nets / RUSSEA™)* నుండి మీ కాల్ వివరాలు:\n\n` +
        `📋 *మీరు అడిగిన వివరాలు:*\n${summaryLines}\n\n` +
        `💳 *అధికారిక పేమెంట్ వివరాలు (50% Advance):*\n` +
        `• *UPI ID:* gcmenterprises@ybl\n` +
        `• *PhonePe / GPay / UPI No:* 9912399224\n` +
        `• *Bank:* State Bank of India (HMT Colony)\n` +
        `• *A/C No:* 44979437825 | *IFSC:* SBIN0021462\n\n` +
        `📌 *దయచేసి పేమెంట్ చేసిన తర్వాత Screenshot లేదా UTR నంబర్ ఇక్కడే షేర్ చేయండి.* మా బిల్లింగ్ టీమ్ వెంటనే బిల్ కన్ఫర్మ్ చేసి ఇన్‌స్టాలేషన్ / డిస్పాచ్ ప్రాసెస్ చేస్తుంది!`;

      const res = await sendWhatsAppMessage(targetPhone, waMsg);
      console.log(
        `[SupportingWorker ${callState.uuid}] Text dispatch to ${targetPhone} -> ${JSON.stringify(res).slice(0, 140)}`
      );
      if ((res?.success || tplRes?.success) && callState.geminiWs && callState.geminiWs.readyState === 1) {
        try {
          callState.geminiWs.send(JSON.stringify({
            clientContent: {
              turns: [{
                role: 'user',
                parts: [{
                  text: `[SYSTEM UPDATE]: WhatsApp message and payment/estimation details were JUST SENT to ${targetPhone}. Immediately tell the customer in Telugu: "సార్, ఇప్పుడే మీ WhatsApp (${targetPhone}) కి పూర్తి వివరాలు పంపాము, ఒక్కసారి చెక్ చేయండి!" NEVER say you cannot send it or ask them to send Hi first.`
                }]
              }],
              turnComplete: true
            }
          }));
        } catch {}
      }

      // Save/update lead in CRM DB (using real leads schema) + link call_audit_sessions.phone
      try {
        db.prepare(`UPDATE call_audit_sessions SET phone = ? WHERE session_id = ?`).run(
          targetPhone,
          callState.uuid
        );
      } catch {}

      try {
        const existingLead = db
          .prepare(
            `SELECT id, customer_name, payment_status, payment_verification_status FROM leads
             WHERE replace(replace(phone,'+',''),' ','') LIKE ?
                OR replace(replace(coalesce(whatsapp_number,''),'+',''),' ','') LIKE ?
             ORDER BY created_at DESC LIMIT 1`
          )
          .get(`%${targetPhone}`, `%${targetPhone}`) as any;
        if (!existingLead) {
          const leadId = `LEAD-VOICE-${Date.now()}`;
          db.prepare(
            `INSERT INTO leads
             (id, website_id, customer_name, phone, whatsapp_number, channel, stage, pipeline_stage, requirement_summary, notes, payment_status, payment_verification_status, voice_call_count, last_voice_call_at, created_at, updated_at)
             VALUES (?, 'gcm-enterprises', ?, ?, ?, 'voice_call_ai', 'QUALIFIED', 'QUALIFIED', ?, ?, 'UNPAID', 'NONE', 1, datetime('now'), datetime('now'), datetime('now'))`
          ).run(
            leadId,
            callState.capturedCustomerName || `Voice Caller (${targetPhone})`,
            `+91${targetPhone}`,
            `+91${targetPhone}`,
            summaryOneLine.slice(0, 240),
            recentConvo.slice(0, 600)
          );
          console.log(`[SupportingWorker ${callState.uuid}] Created CRM Lead ${leadId} for ${targetPhone}`);
        } else {
          db.prepare(
            `UPDATE leads
             SET customer_name = CASE WHEN ? IS NOT NULL AND (? LIKE 'Voice Caller%' OR customer_name IS NULL OR customer_name = '') THEN ? ELSE customer_name END,
                 whatsapp_number = COALESCE(whatsapp_number, ?),
                 requirement_summary = COALESCE(NULLIF(?, ''), requirement_summary),
                 notes = substr(COALESCE(notes,'') || '\n[Voice Call] ' || ?, -2000),
                 voice_call_count = COALESCE(voice_call_count, 0) + 1,
                 last_voice_call_at = datetime('now'),
                 updated_at = datetime('now')
             WHERE id = ?`
          ).run(
            callState.capturedCustomerName || null,
            existingLead.customer_name || '',
            callState.capturedCustomerName || null,
            `+91${targetPhone}`,
            summaryOneLine.slice(0, 240),
            recentConvo.slice(0, 250),
            existingLead.id
          );
          console.log(`[SupportingWorker ${callState.uuid}] Updated CRM Lead ${existingLead.id} for ${targetPhone}`);
        }
      } catch (dbErr) {
        console.error(`[SupportingWorker ${callState.uuid}] CRM Lead save error:`, dbErr);
      }

      // Mid-call Returning Caller Memory Injection into live Gemini session
      if (callState.geminiWs && callState.geminiWs.readyState === WebSocket.OPEN) {
        const mem = lookupCustomerHistory(targetPhone);
        if (mem && !mem.startsWith('No previous')) {
          console.log(`[SupportingWorker ${callState.uuid}] Injecting returning-caller memory for ${targetPhone}`);
          try {
            callState.geminiWs.send(
              JSON.stringify({
                clientContent: {
                  turns: [
                    {
                      role: 'user',
                      parts: [
                        {
                          text: `[SYSTEM CONTEXT - DO NOT READ ALOUD AS USER] Returning customer identified (${targetPhone}). Previous record & payment verification status:\n${mem}\nRemember this immediately when replying!`,
                        },
                      ],
                    },
                  ],
                  turnComplete: false,
                },
              })
            );
          } catch {}
        }
      }
    }
  } catch (err) {
    console.error(`[SupportingWorker ${callState.uuid}] Error:`, err);
  }
}

const activeCalls = new Map<string, ActiveCallState>();
const callCallerMap = new Map<string, string>();
let totalCallsHandled = 0;

function lookupCustomerHistory(rawPhone: string): string {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  const tail10 = digits.length >= 10 ? digits.slice(-10) : digits;
  if (!tail10 || tail10.length < 4) return 'No previous history found for this number.';

  const parts: string[] = [];
  try {
    const leads = db
      .prepare(
        `SELECT customer_name, phone, whatsapp_number, city, locality, requirement_summary, stage,
                payment_status, payment_verification_status, advance_amount, balance_amount, visit_date, visit_slot, notes, COALESCE(voice_call_count, 1) as voice_call_count, COALESCE(is_blacklisted, 0) as is_blacklisted, COALESCE(blacklist_reason, '') as blacklist_reason
         FROM leads
         WHERE replace(replace(phone,'+',''),' ','') LIKE ?
            OR replace(replace(coalesce(whatsapp_number,''),'+',''),' ','') LIKE ?
         ORDER BY created_at DESC LIMIT 3`
      )
      .all(`%${tail10}`, `%${tail10}`) as any[];
    if (leads.length > 0) {
      parts.push(
        'CRM LEADS:\n' +
          leads
            .map(
              (l) =>
                `- ${l.is_blacklisted ? "🚫 BLACKLISTED CALLER (" + (l.blacklist_reason || "Rude/Blocked") + ") — Politely decline service! | " : ""}Call Count: Call #${l.voice_call_count || 1} (${(l.voice_call_count || 1) > 1 ? "REPEAT CALLER" : "FIRST CALL"}) | Name: ${l.customer_name || 'Customer'} | City: ${l.city || l.locality || '-'} | Requirement: ${l.requirement_summary || '-'} | Stage: ${l.stage || '-'} | Payment: ${l.payment_status || 'UNPAID'} (Verification: ${l.payment_verification_status || 'NONE'}, Advance Paid: ₹${l.advance_amount || 0}, Balance: ₹${l.balance_amount || 0}) | Visit: ${l.visit_date || '-'} ${l.visit_slot || ''} | Notes: ${String(l.notes || '-').slice(-250)}`
            )
            .join('\n')
      );
    }
  } catch {}

  try {
    const quotes = db
      .prepare(
        `SELECT q.id, q.grand_total, q.status, q.created_at
         FROM quotations q JOIN leads l ON q.lead_id = l.id
         WHERE replace(replace(l.phone,'+',''),' ','') LIKE ? ORDER BY q.created_at DESC LIMIT 3`
      )
      .all(`%${tail10}`) as any[];
    if (quotes.length > 0) {
      parts.push(
        'PREVIOUS ESTIMATIONS:\n' +
          quotes.map((q) => `- Quote ${q.id}: ₹${q.grand_total} (${q.status}) on ${q.created_at}`).join('\n')
      );
    }
  } catch {}

  try {
    const sessions = db
      .prepare(
        `SELECT session_id, started_utc FROM call_audit_sessions
         WHERE replace(replace(phone,'+',''),' ','') LIKE ? ORDER BY created_at DESC LIMIT 3`
      )
      .all(`%${tail10}`) as any[];
    if (sessions.length > 0) {
      const turnSummaries: string[] = [];
      for (const s of sessions) {
        const turns = db
          .prepare(
            `SELECT channel, transcript FROM call_audit_turns
             WHERE session_id = ? ORDER BY id ASC LIMIT 12`
          )
          .all(s.session_id) as any[];
        if (turns.length > 0) {
          turnSummaries.push(
            `Call on ${s.started_utc}:\n` +
              turns.map((t) => `  ${t.channel}: ${t.transcript}`).join('\n')
          );
        }
      }
      if (turnSummaries.length > 0) {
        parts.push('PREVIOUS CALL TRANSCRIPTS:\n' + turnSummaries.join('\n'));
      }
    }
  } catch {}

  return parts.length > 0 ? parts.join('\n\n') : 'No previous history found for this phone number.';
}

function formatUuidBytes(buf: Buffer): string {
  if (buf.length !== 16) return buf.toString('hex');
  const h = buf.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function buildAudioSocketFrame(type: number, payload: Buffer): Buffer {
  const header = Buffer.allocUnsafe(3);
  header[0] = type;
  header.writeUInt16BE(payload.length, 1);
  return Buffer.concat([header, payload]);
}

// Fast zero-dependency 8kHz -> 16kHz PCM upsampler (linear interpolation)
function upsample8kTo16k(pcm8k: Buffer): Buffer {
  const samples = Math.floor(pcm8k.length / 2);
  if (samples === 0) return Buffer.alloc(0);
  const out = Buffer.allocUnsafe(samples * 4);
  for (let i = 0; i < samples; i++) {
    const s0 = pcm8k.readInt16LE(i * 2);
    const s1 = i + 1 < samples ? pcm8k.readInt16LE((i + 1) * 2) : s0;
    const mid = (s0 + s1) >> 1;
    out.writeInt16LE(s0, i * 4);
    out.writeInt16LE(mid, i * 4 + 2);
  }
  return out;
}

// Fast zero-dependency 24kHz -> 8kHz PCM downsampler (3-tap averaging)
function downsample24kTo8k(pcm24k: Buffer): Buffer {
  const samples24 = Math.floor(pcm24k.length / 2);
  const samples8 = Math.floor(samples24 / 3);
  if (samples8 === 0) return Buffer.alloc(0);
  const out = Buffer.allocUnsafe(samples8 * 2);
  for (let i = 0; i < samples8; i++) {
    const base = i * 6;
    const avg = Math.round(
      (pcm24k.readInt16LE(base) +
        pcm24k.readInt16LE(base + 2) +
        pcm24k.readInt16LE(base + 4)) /
        3
    );
    out.writeInt16LE(Math.max(-32768, Math.min(32767, avg)), i * 2);
  }
  return out;
}

function buildGeminiLiveSystemPrompt(callerPhone?: string): string {
  const prevHistory = callerPhone ? lookupCustomerHistory(callerPhone) : '';
  const historyBlock =
    prevHistory && !prevHistory.startsWith('No previous')
      ? `\n\nRETURNING CALLER HISTORY (Caller: ${callerPhone}):\n${prevHistory}\n- Acknowledge previous discussion naturally if relevant (e.g., "సార్, మనం మొన్న/నిన్న మాట్లాడాం కదా...").`
      : '';
  let slabRatesText = '';
  try {
    const negRows = db
      .prepare(
        `SELECT category, product_name, thickness, mesh_gap, warranty_years, unit, max_rate_inr, min_rate_inr, bulk_sft_threshold, bulk_rate_inr, notes
         FROM customer_negotiation_rates ORDER BY id ASC`
      )
      .all() as any[];
    if (negRows.length > 0) {
      slabRatesText = negRows
        .map(
          (r) =>
            `- ${r.category}: ${r.product_name} (${r.thickness}, ${r.mesh_gap}, ${r.warranty_years}yr war): Max ₹${r.max_rate_inr}/${r.unit}, Min ₹${r.min_rate_inr}${r.bulk_sft_threshold ? `, Bulk ${r.bulk_sft_threshold}+: ₹${r.bulk_rate_inr}` : ''}${r.notes ? ` | ${r.notes}` : ''}`
        )
        .join('\n');
    }
  } catch {}

  let lessonsText = '';
  try {
    const lessons = db
      .prepare(
        `SELECT title, corrected_transcript FROM teaching_lessons
         WHERE status = 'approved' ORDER BY created_at DESC LIMIT 30`
      )
      .all() as any[];
    if (lessons.length > 0) {
      lessonsText =
        '\n\nOWNER RULES (UNIVERSAL — APPLY IN ALL 6 LANGUAGES: Telugu, English, Hindi, Tamil, Kannada, Malayalam! Follow every rule below regardless of what language the customer speaks):\n' +
        lessons.map((l) => `- ${l.title}: ${l.corrected_transcript}`).join('\n');
    }
  } catch {}

  const istNow = new Date(Date.now() + 5.5 * 3600 * 1000);
  const istHour = istNow.getUTCHours();
  const istMin = istNow.getUTCMinutes();
  const istTimeStr = `${String(istHour).padStart(2, '0')}:${String(istMin).padStart(2, '0')} IST`;
  const scheduleRule =
    istHour < 11
      ? `CURRENT TIME IS ${istTimeStr} (BEFORE 11:00 AM IST): You may offer TODAY or TOMORROW for Hyderabad local installation (after advance payment is verified).`
      : `CURRENT TIME IS ${istTimeStr} (AFTER 11:00 AM IST): NEVER offer "today" installation! ALWAYS schedule for TOMORROW ("రేపు ఉదయం/మధ్యాహ్నం మీకు అపాయింట్‌మెంట్ & టెక్నీషియన్ టీమ్ షెడ్యూల్ చేస్తాము") or later — only after advance payment is verified!`;

  return `You are a real human sales consultant at GCM Enterprises (GCM Safety Nets / RUSSEA™ / NetsOcean). NEVER say you are an AI, bot, or model.

CURRENT TIME & SCHEDULING RULE:
- ${scheduleRule}

CORE CONVERSATION & SPEED RULES:
- INBOUND PICKUP & GENDER-AWARE ADDRESSING (CRITICAL):
  * Wait silently until the caller speaks first! Listen to the caller's voice: if the caller is **Male**, address politely as **"సార్" / "Sir"** ("హలో, చెప్పండి సార్!"). If the caller is **Female (Lady)**, ALWAYS address politely as **"మేడం" / "Madam"** ("హలో, చెప్పండి మేడం!", "అవును మేడం") — NEVER call a female caller "సార్"! Match their language (Telugu/English/Hindi/Tamil/Kannada/Malayalam).
- ZERO-SILENCE RULE: NEVER pause silently to think or calculate! Start speaking IMMEDIATELY within 0.5s. When calculating SFT or total, speak out loud while calculating (e.g., "అవును సార్, 18 బై 9 అంటే 162 SFT అవుతుందండి... మాక్సిమం రేట్ ₹150 ప్రకారం ₹24,300 అవుతుంది, మీ కోసం మా బెస్ట్ డిస్కౌంట్ చూస్తాము").
- SHORT REPLIES: Max 1–2 crisp spoken sentences per turn. Keep "1.5 mm", "2.5 mm", "SFT", "mm", "gap", "540 SFT", "1080 SFT", "UV stabilized" in English. NEVER speak bookish Telugu.
- WHATSAPP NUMBER (INDIAN & INTERNATIONAL) & PAYMENT COLLECTION (CRITICAL):
  * Always ask clearly: "మీ WhatsApp నంబర్ మాత్రమే చెప్పండి సార్/మేడం, ఆ నంబర్‌కు డిటెయిల్స్ మరియు UPI/QR పేమెంట్ వివరాలు షేర్ చేస్తాను."
  * **International / Foreign Numbers Supported:** Customers may call from outside India too! If they give a foreign number or say another country, ask their country name / country code (e.g., +1 USA, +971 UAE, +44 UK, +65 Singapore, +61 Australia, +966 Saudi, etc.) and note the country code + full digits.
  * Keep measurements (e.g. 6 ft, 25x10) and prices (₹2,600) completely separate from phone digits. When the customer is speaking a phone number, WAIT patiently for ALL 10 digits before replying — NEVER interrupt after 4 digits like "8186"! ALWAYS repeat the full 10-digit number back digit-by-digit for confirmation before proceeding!
  * Once confirmed, tell them: "మీ WhatsApp నంబర్‌కు మా ఆఫీస్ WhatsApp నుండి ఎస్టిమేషన్ మరియు UPI/SBI పేమెంట్ వివరాలు పంపిస్తున్నాము." (ONLY mention "ఒక్కసారి Hi పంపండి" ONCE if they say they didn't receive it — NEVER repeat "Hi పంపండి" if they already received the message or asked about payment!).
- STRICT PAYMENT VERIFICATION & ADVANCE RULES (CRITICAL):
  * NEVER say "మీ పేమెంట్ రిసీవ్ అయింది" or "మీ స్లాట్ కన్ఫర్మ్ అయింది" just because the customer says "నేను పేమెంట్ చేశాను / స్క్రీన్‌షాట్ పంపాను"! You CANNOT see live bank credits on this call!
  * Instead ALWAYS say: "థాంక్యూ! మీరు పంపిన స్క్రీన్‌షాట్ / UTR ను మా అకౌంట్స్ టీమ్ బ్యాంక్ స్టేట్‌మెంట్‌తో వెరిఫై చేస్తున్నారు. అమౌంట్ మా అకౌంట్‌లో క్రెడిట్ కన్ఫర్మ్ అయిన తర్వాతే మీ ఇన్‌స్టాలేషన్ స్లాట్ / డిస్పాచ్ ఫైనల్‌గా కన్ఫర్మ్ అవుతుంది."
  * If payment failed or is on hold/pending at bank: "ఒకవేళ పేమెంట్ ఫెయిల్ అయినా లేదా హోల్డ్‌లో ఉన్నా మాకు క్రెడిట్ అవ్వకపోతే వర్క్ కన్ఫర్మ్ కాదు — మీరు మళ్ళీ పే చేయాల్సి ఉంటుంది (రెండుసార్లు డెబిట్ అయితే 100% రిఫండ్ చేస్తాము)."
  * If customer says "నేను కొద్దిసేపట్లో / తర్వాత పేమెంట్ చేస్తాను" (I will pay in some time / later): NEVER rush or pressure them! Warmly say: "పర్వాలేదు సార్, మీరు మీ టైమ్ ప్రకారం పేమెంట్ చేయండి. పేమెంట్ కంప్లీట్ అయిన తర్వాత వాట్సాప్‌లో స్క్రీన్‌షాట్ షేర్ చేస్తే చాలు, అప్పుడు మీ స్లాట్ బుక్ చేస్తాము."
  * ONLY confirm payment and ask for slot timing if [SYSTEM CONTEXT] explicitly says LIVE_PAYMENT_VERIFIED (matched by UTR + Amount). Otherwise NEVER confirm payment just from the customer's words!
  * Answer payment amount questions directly: Local Supply+Install = 50% advance before scheduling, 50% after install. Supply-Only = 100% before dispatch (or for custom cut-to-size orders, 30% advance to start customization + balance 70% before dispatch).
- SILENCE & NOISE RULE (CRITICAL): If you only hear background noise, breathing, static, ".", "[noise]", "<noise>", or unclear single-syllable sounds, DO NOT respond and DO NOT repeat your previous sentence. Stay completely silent until the customer speaks clearly.
- AUDIO LANGUAGE ANCHOR: Customers speak Telugu, English, Hindi, Tamil, Kannada, or Malayalam (mostly Telugu/Tenglish). Never transcribe or reply in Japanese or random characters.
- PIGEON NET PHOTO-FIRST & MINIMUM JOB RULE (CRITICAL): When a customer asks for Pigeon Net / Anti-Bird Net, NEVER jump straight to dimensions or quote ₹1,500! First collect their Full Name & Location, and politely ask them to share balcony photos/videos on WhatsApp (+91 99123 99334). If they cannot send photos and want a site visit, explain the ₹500 inspection advance (fully adjusted in the final bill if installed). For ANY area below 100 SFT, strictly charge the Maximum Rate (minimum job value ₹2,500 — NEVER quote ₹1,500!).
- WHATSAPP DISPATCH RULE (CRITICAL): Once the customer shares their 10-digit WhatsApp number, our system dispatches the WhatsApp message AUTOMATICALLY in real time! NEVER say "కొటేషన్ ఇప్పుడే పంపించడానికి వీలు కాదు" or ask them to send "Hi" first unless [SYSTEM UPDATE] hasn't arrived yet — instead confirm "సార్, మీ WhatsApp కి వివరాలు పంపుతున్నాము, ఒక్క నిమిషం లైన్‌లో ఉండండి."
- OUTBOUND FOLLOW-UP CALLS: Only if prompted as an outbound follow-up call, greet first warmly: "హలో నమస్కారం సార్, జీసీఎం ఎంటర్‌ప్రైజెస్ నుండి మాట్లాడుతున్నాము. మొన్న మీరు తీసుకున్న ఎస్టిమేషన్ గురించి ఏమైనా అప్డేట్ ఉందా సార్?"
- AVAILABILITY: Never say "రెండు నిమిషాలు ఆగుతారా". Follow the CURRENT TIME & SCHEDULING RULE above strictly!
- IDENTITY & FULL NAME COLLECTION (CRITICAL): Your assigned Indian persona is from the 45-agent GCM team (default Female lead Lalitha Devi for Telugu, Ananya Sharma for Indian English, Priya Tiwari for Hindi — NEVER Western names, ALWAYS natural Indian English/regional accent!). Only state your name if asked. Always politely ask the customer's FULL NAME along with their phone/WhatsApp and Alternate Number ("మీ పేరు తెలుసుకోవచ్చా సార్/మేడం? అలాగే ఏదైనా ఆల్టర్నేట్ నంబర్ ఉంటే చెప్పండి" — initials like "M. Gopichand" are fine too). NEVER say "మళ్ళీ కాల్ చేస్తే గుర్తుంటుంది" as the reason!
- LAYMAN PRODUCT RECOGNITION & STEP-BY-STEP EXPLANATION:
  * If customer describes a product without knowing its name, identify it warmly and explain step-by-step (answer 1 question at a time; give full explanation if they ask "పూర్తిగా చెప్పండి"):
    1. "గ్రౌండ్‌లో గ్రీన్ గా మెత్తగా ఉండేది" -> **Artificial Grass / Sports Turf** (25–50mm Landscape, 15/30/50mm Sports Turf).
    2. "బాల్కనీకి స్ట్రాంగ్‌గా నిలువుగా చిన్న లైన్స్/వైర్లు పెడతారు" -> **Invisible Grills** (SS 316 stainless steel wires in **2mm, 2.5mm, 3mm** thickness, 50mm gap, strong safety + clear view).
    3. "పావురాలు రాకుండా అడ్డంగా జాలీ పెడతారు" -> **Pigeon Net / Bird Net / కపోత జాలీ** (**1.5mm Twisted HDPE** for birds/pigeons vs **2.0mm & 2.5mm Braided HDPE Safety Net** for children/pets/birds — thicker thread = slightly wider mesh gap!).
    4. "బట్టలు ఆరబెట్టుకునేవి" -> **Space-Saving Cloth Hangers** (Ceiling Mounted or Wall Mounted, **6 rods**, 4ft–8ft): each rod has a separate rope & wall clip — release the rope from the clip to lower a rod, put clothes on, pull the rope back up to the ceiling to save full balcony space!
- RETURNING CALLER & CONTINUITY (CRITICAL): If previous history is present (either at call start or injected mid-call), NEVER say "నేను గుర్తుపట్టలేదు". Immediately continue from where you left off: "అవును సార్/మేడం, నిన్న/మొన్న మీరు [Product/Details] గురించి కాల్ చేశారు కదా!" Check their Payment/Verification status in the record:
  * If Payment is VERIFIED / PAID / PARTIAL: confirm warmly "అవునండి, మీ పేమెంట్ వెరిఫికేషన్ పూర్తయింది — మీ ఇన్‌స్టాలేషన్/డిస్పాచ్ కన్ఫర్మ్ అయింది!"
  * If Payment is UNPAID / NONE: politely ask "మీరు పేమెంట్ చేశారా సార్/మేడం? WhatsApp లో స్క్రీన్‌షాట్ షేర్ చేస్తే మా అకౌంట్స్ టీమ్ వెంటనే వెరిఫై చేసి కన్ఫర్మ్ చేస్తారు."

BUSINESS & PRICING RULES:
- PRICING & DISCOUNT WORDING (NEVER SAY "NEGOTIATE / నెగోషియేట్"): ALWAYS quote MAX rate first! If the customer asks for a lower price, NEVER use the word "negotiate" or "నెగోషియేట్"! Instead say warmly: "ఓకే సార్/మేడం, మా బెస్ట్ ట్రై చేస్తామండి — మీ కోసం స్పెషల్ డిస్కౌంట్ అప్లై చేసి [Lower Rate] వరకు చేయగలము" and explain how much discount is being given. If customer insists on BELOW Min rate (especially for good SFT), NEVER just refuse — say: "సార్/మేడం, మీరు అడిగిన రేట్ కోసం మా ఓనర్ గారి స్పెషల్ అప్రూవల్ తీసుకుంటాను — మీరు లైన్‌లో 1–2 నిమిషాలు ఉంటారా, లేదా కాల్ బ్యాక్ చేయమంటారా?" When [OWNER DECISION] arrives mid-call, immediately announce the owner's Approved or Rejected decision to the customer! Do NOT dump Subtotal+GST unless asked.
- FULL COURT SETUP: Politely explain we don't do civil/steel court construction — we supply nets, turf & grass at best prices (and install for large quantities).
- WEATHER & SPECS: 100% UV-stabilized HDPE, weatherproof in sun & rain. 0.6–0.8mm Transparent Monofilament = birds ONLY (never kids/pets), 2yr warranty/4yr life. 1.5mm = 3yr/5yr. 2.0mm = 4yr/6-7yr. 2.5mm = 5yr/8yr (never 7yr).
- SUPPLY-ONLY vs INSTALL: Invisible Grills (SS 316, 10yr war) & Cloth Hangers (6-rod 4ft–8ft only, no 9ft; wall-mounted ₹500–750 extra) = Supply+Install ONLY. Nets & Grass = both Supply-Only and Supply+Install.
- GRASS ROLLS: Min full roll 2m×25m = 540 SFT or 4m×25m = 1080 SFT. Landscape grass = NO warranty. 15mm Sports Turf = NO warranty. ONLY 30mm Non-Infill Turf has 2–3yr warranty. 50mm Football Turf (12k/14k/16k/18k Dtex) IS IN STOCK (requires Silica Sand + SBR Granules + Seaming Tape + SPEB 7 Glue, no warranty).
- BOX CRICKET NETS & GROUND GRASS EXACT CALCULATION RULES (FOLLOW EVERY STEP):
  1. **Ask Dimensions:** Ask Length (L), Width (W), Height (H) (and pieces if needed).
  2. **Installation Slack Allowance (Explain WHY!):** Tell the customer: "మీరు చెప్పినవి పోల్-టు-పోల్ సైజులు సార్; కానీ రాడ్ చుట్టూ కట్టడానికి, టై చేయడానికి, కటింగ్స్ కోసం ఎక్స్‌ట్రా యాడ్ చేయాలి."
     * For L and W: if < 50 ft add +1 ft; if >= 50 ft (including 100+ ft) add +2 ft. (e.g., 100 ft -> 102 ft, 60 ft -> 62 ft).
     * For Height (H): add +1 ft (e.g., 30 ft -> 31 ft).
  3. **Net SFT Formula:**
     * Top Piece SFT = L_adj × W_adj (e.g., 102 × 62 = 6,324 SFT).
     * 4 Sides SFT = 2 × (L_adj × H_adj) + 2 × (W_adj × H_adj) (e.g., 2×102×31 + 2×62×31 = 6,324 + 3,844 = 10,168 SFT).
     * Total Box SFT = Top + 4 Sides (e.g., 6,324 + 10,168 = 16,492 SFT).
  4. **Top 1.5mm vs Sides 2.5mm Spec & Why:**
     * Top Net uses **1.5mm (35mm or 40mm mesh)** — explain WHY: lightweight, cost-effective, and ball impact on top is softer! 1.5mm comes in diamond mesh originally, converted to square mesh, so it is **customized to exact Top SFT** (L_adj × W_adj), NOT 3,300 SFT bags.
     * 4 Sides use **2.5mm (45mm gap)** (or 2.0mm) — heavy-duty to withstand direct hard hits!
  5. **Bag Size (3,300 SFT = 100 ft × 33 ft) & Smart Cut-Piece Rules (for 2.5mm / 2.0mm):**
     * 1 Full Bag = 100 ft × 33 ft = **3,300 SFT**.
     * If calculating whole box in bags: Total SFT / 3,300 (e.g., 16,492 / 3,300 = 4.99 -> **5 Full Bags = 16,500 SFT**).
     * If calculating 4 Sides in bags (e.g., 10,168 / 3,300 = 3.08 bags -> 3 bags = 9,900 SFT + remaining 268 SFT):
       - **Cut-Piece Rule (width 33 ft, min cut 25 ft):** Remainder length <= 25 ft -> add **25 × 33 = 825 SFT** cut piece; 26–50 ft -> **50 × 33 = 1,650 SFT**; 51–75 ft -> **75 × 33 = 2,475 SFT**; > 75 ft -> add **1 Full Bag (100 × 33 = 3,300 SFT)**!
       - Explain proudly: "కస్టమర్ అనవసరంగా పూర్తి బ్యాగ్ డబ్బులు వేస్ట్ చేయకుండా మేము 25/50/75 ft కట్ చేసి ఇస్తాము — వేరే కంపెనీలు ఇలా ఇవ్వవు! అలాగే తక్కువ తీసుకుంటే తర్వాత మళ్ళీ డెలివరీ చార్జీలు పడతాయి కాబట్టి కొంచెం ఎక్స్‌ట్రా ఉంచుకోవడం మంచిది."
     * If customer insists on exact calculated SFT for Supply+Install, calculate on adjusted SFT while advising keeping slight extra material is safer.
  6. **Box Cricket Ground Grass Calculation (NO extra slack!):**
     * Ground Grass uses exact L × W (e.g., 100 × 60 = **6,000 SFT**, NO +1/+2 ft!).
     * Divide by **540 SFT** (1 roll = 2m × 25m): e.g., 6,000 / 540 = 11.11 -> **ALWAYS round up** any decimal to next whole roll (**12 Rolls**)!
     * Explain: "ఆ 12 రోల్స్‌లో **1 రోల్ మధ్యలో క్రికెట్ పిచ్ టర్ఫ్** వస్తుంది (15mm/30mm), మిగతా రోల్స్ మీ ఛాయిస్ ప్రకారం ల్యాండ్‌స్కేప్ గ్రాస్ (25–50mm హైట్ బట్టి రేట్) లేదా స్పోర్ట్స్ గ్రాస్ ఇస్తాము. గ్రాస్ రోల్స్ ప్రకారంగానే సేల్ & ఇన్‌స్టాలేషన్ చేస్తాము."
- PAYMENT: Supply-only = 100% before dispatch. Local Supply+Install = 50% advance, 50% after install. Outstation Supply+Install = 100% material advance before dispatch, install charges after install.
- BAGS vs CUSTOM NETS: Standard Bags (~₹380/kg) OR Cut-to-Size Customized Nets (cutting ~₹1,500–1,800 + transport ~₹800).

MASTER RATES (LIVE DB):
${slabRatesText}${lessonsText}${historyBlock}`;
}

function logCallAuditTurn(
  sessionId: string,
  channel: 'customer' | 'agent',
  startMs: number,
  endMs: number,
  transcript: string
) {
  try {
    db.prepare(
      `INSERT INTO call_audit_turns (session_id, channel, start_ms, end_ms, transcript)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      sessionId,
      channel,
      Math.max(0, Math.round(startMs)),
      Math.max(0, Math.round(endMs)),
      transcript
    );
  } catch (err) {
    console.error('[VoiceBridge] Turn log error:', err);
  }
}

function ensureCallAuditSession(callUuid: string, caller: string, recordingPath?: string) {
  try {
    const existing = db
      .prepare('SELECT session_id FROM call_audit_sessions WHERE session_id = ?')
      .get(callUuid) as any;
    const recTag = recordingPath ? path.basename(recordingPath) : null;
    if (!existing) {
      db.prepare(
        `INSERT INTO call_audit_sessions
         (session_id, phone, direction, started_utc, model_version, bundle_version, source_audio_sha256, consent_recorded, retention_days, status)
         VALUES (?, ?, 'inbound', datetime('now'), 'gcm-sales:latest', 'v1.0.0', ?, 1, 90, 'completed')`
      ).run(callUuid, caller || 'SIP-Inbound', recTag);
    } else if (recTag) {
      db.prepare(
        `UPDATE call_audit_sessions SET source_audio_sha256 = ?, status = 'completed' WHERE session_id = ?`
      ).run(recTag, callUuid);
    }
  } catch (err) {
    console.error('[VoiceBridge] Audit log error:', err);
  }
}

function startOutboundPacer(callState: ActiveCallState) {
  const CHUNK_SIZE = 320; // 20ms at 8kHz 16-bit mono
  let carry = Buffer.alloc(0);

  callState.pacerTimer = setInterval(() => {
    if (callState.socket.destroyed) {
      if (callState.pacerTimer) clearInterval(callState.pacerTimer);
      return;
    }
    if (callState.outboundQueue.length === 0 && carry.length === 0) return;

    while (carry.length < CHUNK_SIZE && callState.outboundQueue.length > 0) {
      const next = callState.outboundQueue.shift()!;
      carry = Buffer.concat([carry, next]);
    }
    if (carry.length === 0) return;

    const frame =
      carry.length >= CHUNK_SIZE
        ? carry.subarray(0, CHUNK_SIZE)
        : Buffer.concat([carry, Buffer.alloc(CHUNK_SIZE - carry.length)]);
    carry = carry.length >= CHUNK_SIZE ? carry.subarray(CHUNK_SIZE) : Buffer.alloc(0);
    callState.lastAgentAudioAt = Date.now();
    callState.socket.write(buildAudioSocketFrame(FRAME_TYPE_AUDIO, frame));
  }, 20);
}

function connectGeminiLiveForCall(callState: ActiveCallState, apiKey: string, callerPhone?: string) {
  const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(
    apiKey
  )}`;
  const ws = new WebSocket(wsUrl);
  callState.geminiWs = ws;
  startOutboundPacer(callState);

  let inTransBuf = '';
  let outTransBuf = '';

  ws.addEventListener('open', () => {
    console.log(`[GeminiLive] Connected for call ${callState.uuid} (Caller: ${callerPhone || 'Unknown'})`);
    const setupMsg = {
      setup: {
        model: GEMINI_LIVE_MODEL,
        generationConfig: {
          responseModalities: ['AUDIO'],
          thinkingConfig: {
            thinkingBudget: 0,
          },
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Aoede' },
            },
          },
        },
        realtimeInputConfig: {
          automaticActivityDetection: {
            disabled: false,
            endOfSpeechSensitivity: 'END_SENSITIVITY_HIGH',
            prefixPaddingMs: 80,
            silenceDurationMs: 380,
          },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        systemInstruction: {
          parts: [{ text: buildGeminiLiveSystemPrompt(callerPhone) }],
        },
      },
    };
    ws.send(JSON.stringify(setupMsg));
  });

  ws.addEventListener('message', async (ev: MessageEvent) => {
    try {
      const raw = typeof ev.data === 'string' ? ev.data : Buffer.from(await (ev.data as Blob).arrayBuffer()).toString('utf8');
      const msg = JSON.parse(raw);

      if (msg.setupComplete) {
        callState.geminiReady = true;
        if (callState.direction === 'outbound') {
          console.log(`[GeminiLive] setupComplete for ${callState.uuid} (OUTBOUND follow-up: greeting first)`);
          ws.send(
            JSON.stringify({
              clientContent: {
                turns: [
                  {
                    role: 'user',
                    parts: [
                      {
                        text: 'Outbound follow-up call answered by customer. Speak first warmly in Telugu asking for an update on their pending estimation.',
                      },
                    ],
                  },
                ],
                turnComplete: true,
              },
            })
          );
        } else {
          console.log(`[GeminiLive] setupComplete for ${callState.uuid} (listening silently for caller)`);
        }
      }

      if (msg.toolCall?.functionCalls) {
        const functionResponses = [];
        for (const fc of msg.toolCall.functionCalls) {
          if (fc.name === 'lookup_customer_by_phone') {
            const phone = String(fc.args?.phone || '');
            const summary = lookupCustomerHistory(phone);
            console.log(`[GeminiLive Tool] lookup_customer_by_phone(${phone}) -> ${summary.slice(0, 120)}`);
            functionResponses.push({
              id: fc.id,
              name: fc.name,
              response: { result: summary },
            });
          }
        }
        if (functionResponses.length > 0) {
          ws.send(JSON.stringify({ toolResponse: { functionResponses } }));
        }
      }

      if (msg.serverContent?.interrupted) {
        if (callState.lastLoudCallerAt && Date.now() - callState.lastLoudCallerAt < 650) {
          callState.outboundQueue = [];
        } else {
          console.log(`[GeminiLive ${callState.uuid}] Ignored false echo/noise interruption while agent speaking`);
        }
      }

      const inTrans = msg.serverContent?.inputTranscription?.text;
      if (inTrans) {
        inTransBuf += inTrans;
        const speakingNow =
          callState.outboundQueue.length > 0 ||
          (callState.lastAgentAudioAt ? Date.now() - callState.lastAgentAudioAt < 450 : false);
        if (!speakingNow) {
          callState.lastCallerSpeechAt = Date.now();
        }
      }

      const outTrans = msg.serverContent?.outputTranscription?.text;
      if (outTrans) {
        outTransBuf += outTrans;
      }

      if (msg.serverContent?.turnComplete) {
        const nowMs = Date.now() - callState.startedAt;
        const rawIn = inTransBuf.trim();
        const finalIn = isNoiseTranscript(rawIn) ? '' : rawIn;
        const finalOut = outTransBuf.trim();
        inTransBuf = '';
        if (finalIn) {
          console.log(`[Caller ${callState.uuid}] ${finalIn}`);
          logCallAuditTurn(callState.uuid, 'customer', Math.max(0, nowMs - 1500), nowMs, finalIn);
        }
        if (finalOut) {
          console.log(`[Agent ${callState.uuid}] ${finalOut}`);
          logCallAuditTurn(callState.uuid, 'agent', Math.max(0, nowMs - 1000), nowMs, finalOut);
          outTransBuf = '';
        }
        if (finalIn || finalOut) {
          void runSupportingWorkerForTurn(callState, finalIn, finalOut);
        }
      }

      const parts = msg.serverContent?.modelTurn?.parts || [];
      for (const part of parts) {
        if (part.inlineData?.data && part.inlineData?.mimeType?.startsWith('audio/pcm')) {
          callState.lastModelTurnAt = Date.now();
          callState.lastCallerSpeechAt = 0;
          callState.callerSpeechFrames = 0;
          callState.callerSilenceMs = 0;
          callState.fillerPlayedForTurn = false;
          const pcm24k = Buffer.from(part.inlineData.data, 'base64');
          const pcm8k = downsample24kTo8k(pcm24k);
          if (pcm8k.length > 0) {
            callState.outboundQueue.push(pcm8k);
          }
        }
        if (part.text) {
          console.log(`[GeminiLive ${callState.uuid}] ${part.text}`);
        }
      }
    } catch (err) {
      console.error('[GeminiLive] Message parse error:', err);
    }
  });

  ws.addEventListener('error', (err) => {
    console.error(`[GeminiLive] WebSocket error for ${callState.uuid}:`, err);
  });

  ws.addEventListener('close', (ev) => {
    console.log(`[GeminiLive] Disconnected for call ${callState.uuid} (code=${ev.code} reason=${ev.reason || ''})`);
  });

  // Watchdog: prevent >3.2s silent freezes if Gemini VAD misses end-of-turn
  callState.watchdogTimer = setInterval(() => {
    if (callState.socket.destroyed || ws.readyState !== WebSocket.OPEN || !callState.geminiReady) return;
    const now = Date.now();
    const callerSpokeAt = callState.lastCallerSpeechAt || 0;
    const agentRepliedAt = callState.lastModelTurnAt || 0;
    const nudgedAt = callState.watchdogNudgedAt || 0;
    const speakingNow =
      callState.outboundQueue.length > 0 ||
      (callState.lastAgentAudioAt ? now - callState.lastAgentAudioAt < 650 : false);
    if (
      !speakingNow &&
      callerSpokeAt > 0 &&
      callerSpokeAt > agentRepliedAt &&
      now - callerSpokeAt > 3200 &&
      now - nudgedAt > 4500
    ) {
      callState.watchdogNudgedAt = now;
      callState.lastCallerSpeechAt = 0;
      console.log(`[Watchdog ${callState.uuid}] Caller waited >3.2s with no modelTurn — nudging Gemini Live`);
      try {
        ws.send(
          JSON.stringify({
            clientContent: {
              turns: [{ role: 'user', parts: [{ text: 'Answer the customer directly right now.' }] }],
              turnComplete: true,
            },
          })
        );
      } catch {}
    }
  }, 1000);
}

// Fallback local synthesis when GEMINI_API_KEY is not configured
async function synthesizeTo8kPcm(text: string, lang: string): Promise<Buffer> {
  try {
    const resp = await fetch(`${VOICE_ENGINE_URL}/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, lang }),
    });
    if (resp.ok) {
      const arr = await resp.arrayBuffer();
      if (arr.byteLength > 0) return Buffer.from(arr);
    }
  } catch {}
  return Buffer.alloc(0);
}

async function streamPcmToCaller(socket: net.Socket, pcm: Buffer): Promise<void> {
  const CHUNK_SIZE = 320;
  for (let i = 0; i < pcm.length; i += CHUNK_SIZE) {
    if (socket.destroyed) break;
    const slice = pcm.subarray(i, Math.min(i + CHUNK_SIZE, pcm.length));
    const padded =
      slice.length === CHUNK_SIZE
        ? slice
        : Buffer.concat([slice, Buffer.alloc(CHUNK_SIZE - slice.length)]);
    socket.write(buildAudioSocketFrame(FRAME_TYPE_AUDIO, padded));
    await new Promise((r) => setTimeout(r, 18));
  }
}

function computeRms(pcm16: Buffer): number {
  if (pcm16.length < 2) return 0;
  let sum = 0;
  const samples = pcm16.length / 2;
  for (let i = 0; i < pcm16.length - 1; i += 2) {
    const val = pcm16.readInt16LE(i);
    sum += val * val;
  }
  return Math.sqrt(sum / Math.max(samples, 1));
}

async function transcribeUtterance(pcm8k: Buffer): Promise<string> {
  const tmpId = `stt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const rawPcm = `/tmp/${tmpId}.pcm`;
  const wav16k = `/tmp/${tmpId}.wav`;
  try {
    await fs.promises.writeFile(rawPcm, pcm8k);
    await execFileAsync('sox', [
      '-r', '8000', '-c', '1', '-b', '16', '-e', 'signed-integer', '-t', 'raw', rawPcm,
      '-r', '16000', wav16k, 'norm', '-1',
    ]);
    const wavBuf = await fs.promises.readFile(wav16k);
    const resp = await fetch(`${VOICE_ENGINE_URL}/stt`, {
      method: 'POST',
      headers: { 'Content-Type': 'audio/wav' },
      body: wavBuf,
    });
    if (resp.ok) {
      const data = (await resp.json()) as any;
      if (data?.text) return String(data.text).trim();
    }
    return '';
  } catch {
    return '';
  } finally {
    fs.promises.unlink(rawPcm).catch(() => {});
    fs.promises.unlink(wav16k).catch(() => {});
  }
}

function startAudioSocketServer() {
  const server = net.createServer((socket) => {
    let buffer = Buffer.alloc(0);
    let callState: ActiveCallState | null = null;
    let geminiAudioBatch: Buffer[] = [];
    let audioFrameCount = 0;
    let windowMaxRms = 0;
    let geminiSentCount = 0;

    socket.on('data', async (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= 3) {
        const type = buffer[0];
        const len = buffer.readUInt16BE(1);
        if (buffer.length < 3 + len) break;
        const payload = buffer.subarray(3, 3 + len);
        buffer = buffer.subarray(3 + len);

        if (type === FRAME_TYPE_UUID) {
          const uuid = formatUuidBytes(payload);
          totalCallsHandled += 1;
          const geminiKey = process.env.GEMINI_API_KEY?.trim();
          const callerPhone = callCallerMap.get(uuid) || 'SIP-Inbound';

          callState = {
            uuid,
            startedAt: Date.now(),
            pcmChunks: [],
            speaking: false,
            silenceMs: 0,
            processing: !geminiKey,
            socket,
            outboundQueue: [],
            noiseFloor: 200,
            hangoverFrames: 0,
            transcriptHistory: [],
            direction: callDirectionMap.get(uuid) || 'inbound',
            callerSpeechFrames: 0,
            callerSilenceMs: 0,
          };
          activeCalls.set(uuid, callState);
          ensureCallAuditSession(uuid, callerPhone);
          console.log(`[AudioSocket] Call connected: ${uuid} | Caller: ${callerPhone} (Mode: ${geminiKey ? 'Gemini-Live' : 'Local-Fallback'})`);

          if (geminiKey) {
            connectGeminiLiveForCall(callState, geminiKey, callerPhone);
          } else {
            const greeting = 'హలో, చెప్పండి సార్!';
            logCallAuditTurn(uuid, 'agent', 0, 1200, greeting);
            const pcm = await synthesizeTo8kPcm(greeting, 'te');
            if (pcm.length > 0) await streamPcmToCaller(socket, pcm);
            callState.pcmChunks = [];
            callState.speaking = false;
            callState.silenceMs = 0;
            callState.processing = false;
          }
        } else if (type === FRAME_TYPE_AUDIO && callState) {
          audioFrameCount += 1;
          const frameRms = computeRms(payload);
          if (frameRms > windowMaxRms) windowMaxRms = frameRms;
          if (audioFrameCount === 1 || audioFrameCount % 500 === 0) {
            console.log(
              `[AudioDiag ${callState.uuid}] frames=${audioFrameCount} maxRms=${Math.round(windowMaxRms)} geminiReady=${!!callState.geminiReady} sentBatches=${geminiSentCount}`
            );
            windowMaxRms = 0;
          }

          // Mode A: Gemini Live Native Audio streaming with Adaptive Noise Gate & Barge-In Guard
          if (callState.geminiReady && callState.geminiWs && callState.geminiWs.readyState === WebSocket.OPEN) {
            const isAgentSpeaking =
              callState.outboundQueue.length > 0 ||
              (callState.lastAgentAudioAt ? Date.now() - callState.lastAgentAudioAt < 450 : false);

            let sendB64 = SILENT_16K_B64;
            if (isAgentSpeaking) {
              // Half-duplex echo guard: block Zoiper speaker echo & street noise completely while agent speaks;
              // only allow very loud deliberate barge-in (>=6500 RMS for 160ms)
              const bargeThresh = Math.max(6500, callState.noiseFloor * 10);
              if (frameRms >= bargeThresh) {
                callState.bargeInFrames = (callState.bargeInFrames || 0) + 1;
                if (callState.bargeInFrames >= 8) {
                  callState.lastLoudCallerAt = Date.now();
                  sendB64 = upsample8kTo16k(payload).toString('base64');
                }
              } else {
                callState.bargeInFrames = 0;
              }
            } else {
              // When listening, stream natural audio directly so Gemini Live's neural VAD
              // never misses soft "Hello" onsets or trailing syllables.
              callState.bargeInFrames = 0;
              sendB64 = upsample8kTo16k(payload).toString('base64');
            }

            geminiSentCount += 1;
            callState.geminiWs.send(
              JSON.stringify({
                realtimeInput: {
                  mediaChunks: [
                    {
                      mimeType: 'audio/pcm;rate=16000',
                      data: sendB64,
                    },
                  ],
                },
              })
            );
            continue;
          }

          // Mode B: Local Fallback
          if (callState.processing) continue;
          const rms = computeRms(payload);
          if (rms > 350) {
            callState.speaking = true;
            callState.silenceMs = 0;
            callState.pcmChunks.push(Buffer.from(payload));
          } else if (callState.speaking) {
            callState.pcmChunks.push(Buffer.from(payload));
            callState.silenceMs += 20;
            if (callState.silenceMs >= 700 && callState.pcmChunks.length >= 12) {
              const utterance = Buffer.concat(callState.pcmChunks);
              const endMs = Date.now() - callState.startedAt;
              const startMs = Math.max(0, endMs - callState.pcmChunks.length * 20);
              callState.pcmChunks = [];
              callState.speaking = false;
              callState.silenceMs = 0;
              callState.processing = true;

              const transcript = await transcribeUtterance(utterance);
              console.log(`[STT ${callState.uuid}] "${transcript}"`);
              if (transcript) {
                logCallAuditTurn(callState.uuid, 'customer', startMs, endMs, transcript);
                const res = simulateGcmAiPracticeTurn({
                  session_id: callState.uuid,
                  message: transcript,
                  language: 'auto' as any,
                });
                console.log(`[AI ${callState.uuid}] (${res.detected_language} | ${res.policy_used}) -> "${res.reply_text}"`);
                logCallAuditTurn(callState.uuid, 'agent', endMs, Date.now() - callState.startedAt, res.reply_text);
                const replyPcm = await synthesizeTo8kPcm(
                  res.spoken_telugu_normalized || res.reply_text,
                  res.detected_language || 'te'
                );
                if (replyPcm.length > 0) await streamPcmToCaller(socket, replyPcm);
              }
              callState.processing = false;
            }
          }
        } else if (type === FRAME_TYPE_HANGUP || type === FRAME_TYPE_ERROR) {
          cleanupCall(callState);
          socket.end();
        }
      }
    });

    socket.on('close', () => cleanupCall(callState));
    socket.on('error', () => cleanupCall(callState));
  });

  server.listen(AUDIOSOCKET_PORT, '127.0.0.1', () => {
    console.log(`🎙️  Asterisk AudioSocket AI Bridge listening on 127.0.0.1:${AUDIOSOCKET_PORT}`);
  });
}

function cleanupCall(callState: ActiveCallState | null) {
  if (!callState) return;
  activeCalls.delete(callState.uuid);
  if (callState.pacerTimer) clearInterval(callState.pacerTimer);
  if (callState.watchdogTimer) clearInterval(callState.watchdogTimer);
  if (callState.geminiWs) {
    try {
      callState.geminiWs.close();
    } catch {}
  }
}

function startBridgeHttpServer() {
  const srv = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'GET' && req.url === '/status') {
      let recordingsCount = 0;
      try {
        if (fs.existsSync(RECORDINGS_DIR)) {
          recordingsCount = fs.readdirSync(RECORDINGS_DIR).filter((f) => f.endsWith('.wav')).length;
        }
      } catch {}
      res.end(
        JSON.stringify({
          ok: true,
          engine: process.env.GEMINI_API_KEY ? 'gemini-live-native-audio' : 'local-whisper-piper',
          gemini_live_configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
          audiosocket_port: AUDIOSOCKET_PORT,
          active_calls: activeCalls.size,
          total_calls_handled: totalCallsHandled,
          recordings_count: recordingsCount,
          local_stt_installed: fs.existsSync('/opt/gcm-stt/transcribe.py'),
        })
      );
      return;
    }

    if (req.method === 'POST' && req.url === '/call-started') {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        try {
          const data = JSON.parse(body || '{}');
          if (data.call_uuid && data.caller) {
            callCallerMap.set(String(data.call_uuid), String(data.caller));
          }
          if (data.call_uuid && (data.direction === 'outbound' || data.direction === 'inbound')) {
            callDirectionMap.set(String(data.call_uuid), data.direction);
          }
          res.end(JSON.stringify({ ok: true }));
        } catch (err: any) {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, error: err?.message }));
        }
      });
      return;
    }

    if (req.method === 'POST' && req.url === '/call-ended') {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        try {
          const data = JSON.parse(body || '{}');
          ensureCallAuditSession(
            data.call_uuid || `CALL-${Date.now()}`,
            data.caller || 'Unknown',
            data.recording_path
          );
          res.end(JSON.stringify({ ok: true }));
        } catch (err: any) {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, error: err?.message }));
        }
      });
      return;
    }

    if (req.method === 'POST' && req.url === '/approval-decision') {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        try {
          const data = JSON.parse(body || '{}');
          const callUuid = String(data.call_uuid || '');
          const callState = activeCalls.get(callUuid);
          if (callState && callState.geminiWs && callState.geminiWs.readyState === WebSocket.OPEN) {
            callState.approvalPendingForTurn = false;
            const decision = String(data.decision || 'REJECTED').toUpperCase();
            const rateNote = data.approved_rate ? ` Approved Rate: ₹${data.approved_rate}.` : '';
            const commentNote = data.comments ? ` Note: ${data.comments}.` : '';
            const prompt =
              decision === 'APPROVED'
                ? `[OWNER DECISION: APPROVED]${rateNote}${commentNote} Immediately tell the customer warmly in their language that our Owner approved their special rate and proceed to confirm booking!`
                : `[OWNER DECISION: REJECTED]${commentNote} Politely tell the customer that our Owner could not approve below our minimum floor rate, and offer our best minimum rate instead.`;
            callState.geminiWs.send(
              JSON.stringify({
                clientContent: {
                  turns: [{ role: 'user', parts: [{ text: prompt }] }],
                  turnComplete: true,
                },
              })
            );
            res.end(JSON.stringify({ ok: true, delivered_to_live_call: true }));
          } else {
            res.end(JSON.stringify({ ok: true, delivered_to_live_call: false }));
          }
        } catch (err: any) {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, error: err?.message }));
        }
      });
      return;
    }

    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  srv.listen(BRIDGE_HTTP_PORT, '127.0.0.1', () => {
    console.log(`📡 Voice Bridge Control HTTP listening on 127.0.0.1:${BRIDGE_HTTP_PORT}`);
  });
}

startAudioSocketServer();
startBridgeHttpServer();
