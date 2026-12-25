import fs from 'node:fs';
import path from 'node:path';
import { db } from '../db/database.js';

export interface WavGap {
  start_s: number;
  end_s: number;
  duration_s: number;
  nearest_turn: string;
  reason: string;
}

export interface WavDiagnostics {
  duration_s: number;
  speech_s: number;
  silence_s: number;
  speech_pct: number;
  silence_pct: number;
  gaps_count: number;
  long_gaps_count: number;
  avg_gap_s: number;
  min_gap_s: number;
  max_gap_s: number;
  detected_issues: string[];
  gaps: WavGap[];
}

export function analyzeCallWavDiagnostics(wavFilename: string, turns: any[]): WavDiagnostics | null {
  try {
    if (!wavFilename || !wavFilename.endsWith('.wav')) return null;
    const recordingsDir = path.resolve(process.cwd(), 'data', 'recordings');
    const wavPath = path.join(recordingsDir, path.basename(wavFilename));
    if (!fs.existsSync(wavPath)) return null;
    const buf = fs.readFileSync(wavPath);
    if (buf.length < 44) return null;
    const channels = buf.readUInt16LE(22) || 1;
    const sampleRate = buf.readUInt32LE(24) || 8000;
    const bitsPerSample = buf.readUInt16LE(34) || 16;
    const bytesPerSample = Math.max(1, bitsPerSample / 8);

    let dataOffset = 44;
    let dataSize = buf.length - 44;
    for (let pos = 12; pos < Math.min(buf.length - 8, 512); ) {
      const chunkId = buf.toString('ascii', pos, pos + 4);
      const chunkLen = buf.readUInt32LE(pos + 4);
      if (chunkId === 'data') {
        dataOffset = pos + 8;
        dataSize = Math.min(chunkLen, buf.length - dataOffset);
        break;
      }
      pos += 8 + chunkLen + (chunkLen % 2);
    }

    const totalSamples = Math.floor(dataSize / (bytesPerSample * channels));
    const durationS = totalSamples / sampleRate;
    const samplesPerChunk = Math.max(1, Math.floor(sampleRate * 0.1) * channels);
    const stepBytes = samplesPerChunk * bytesPerSample;
    const thresh = 250;
    let activeChunks = 0;
    let totalChunks = 0;
    const gaps: WavGap[] = [];
    let inSil = false;
    let silStartIdx = 0;

    const findNearestTurn = (startS: number, endS: number) => {
      const midMs = ((startS + endS) / 2) * 1000;
      let best: any = null;
      let bestDist = Infinity;
      for (const t of turns) {
        const tMs = Number(t.end_ms || t.start_ms || 0);
        const dist = Math.abs(tMs - midMs);
        if (dist < bestDist) {
          bestDist = dist;
          best = t;
        }
      }
      if (!best) return { label: 'Call Audio', reason: 'Long silence / VAD wait' };
      const tr = String(best.transcript || '');
      let reason = 'VAD / Model Response Delay';
      if (/^(\[noise\]|<noise>|\.+)$/i.test(tr.trim())) reason = 'Background Noise / Empty Trigger';
      else if (best.channel === 'agent' && tr.length < 25) reason = 'Mid-Sentence Cutoff / Short Fragment';
      else if (/Hi పంప/i.test(tr)) reason = 'Repeated WhatsApp Hi Loop';
      else if (endS - startS >= 5.0) reason = 'Extended Dead Air (>=5s) / Processing Stall';
      return {
        label: `[${best.channel === 'customer' ? 'Customer' : 'AI'}] ${tr.slice(0, 75)}`,
        reason,
      };
    };

    for (let off = dataOffset; off + stepBytes <= dataOffset + dataSize; off += stepBytes) {
      let sumSq = 0;
      for (let i = 0; i < samplesPerChunk; i++) {
        const val = buf.readInt16LE(off + i * 2);
        sumSq += val * val;
      }
      const rms = Math.sqrt(sumSq / samplesPerChunk);
      if (rms >= thresh) {
        activeChunks++;
        if (inSil) {
          inSil = false;
          const durS = (totalChunks - silStartIdx) * 0.1;
          if (durS >= 1.5) {
            const st = Number((silStartIdx * 0.1).toFixed(1));
            const en = Number((totalChunks * 0.1).toFixed(1));
            const ctx = findNearestTurn(st, en);
            gaps.push({ start_s: st, end_s: en, duration_s: Number(durS.toFixed(1)), nearest_turn: ctx.label, reason: ctx.reason });
          }
        }
      } else {
        if (!inSil) {
          inSil = true;
          silStartIdx = totalChunks;
        }
      }
      totalChunks++;
    }
    if (inSil) {
      const durS = (totalChunks - silStartIdx) * 0.1;
      if (durS >= 1.5) {
        const st = Number((silStartIdx * 0.1).toFixed(1));
        const en = Number((totalChunks * 0.1).toFixed(1));
        const ctx = findNearestTurn(st, en);
        gaps.push({ start_s: st, end_s: en, duration_s: Number(durS.toFixed(1)), nearest_turn: ctx.label, reason: ctx.reason });
      }
    }

    const speechS = Number((activeChunks * 0.1).toFixed(1));
    const silenceS = Number(((totalChunks - activeChunks) * 0.1).toFixed(1));
    const gapDurs = gaps.map((g) => g.duration_s);
    const avgGapS = gapDurs.length ? Number((gapDurs.reduce((a, b) => a + b, 0) / gapDurs.length).toFixed(2)) : 0;
    const maxGapS = gapDurs.length ? Math.max(...gapDurs) : 0;
    const minGapS = gapDurs.length ? Math.min(...gapDurs) : 0;
    const longGapsCount = gaps.filter((g) => g.duration_s > 1.5).length;
    const noiseTurns = turns.filter((t) => /^(\[noise\]|<noise>|\.+)$/i.test(String(t.transcript || '').trim())).length;
    const hiLoops = turns.filter((t) => /Hi\s*పంప/i.test(String(t.transcript || ''))).length;

    const detected_issues: string[] = [];
    if (longGapsCount > 0) detected_issues.push(`🚨 ${longGapsCount} Gaps >1.5s (Max ${maxGapS}s)`);
    if (noiseTurns > 0) detected_issues.push(`⚠️ ${noiseTurns} Noise/Empty Triggers`);
    if (hiLoops >= 2) detected_issues.push(`⚠️ WhatsApp 'Hi' Loop (${hiLoops}x)`);

    return {
      duration_s: Number(durationS.toFixed(2)),
      speech_s: speechS,
      silence_s: silenceS,
      speech_pct: durationS > 0 ? Math.round((speechS / durationS) * 100) : 0,
      silence_pct: durationS > 0 ? Math.round((silenceS / durationS) * 100) : 0,
      gaps_count: gaps.length,
      long_gaps_count: longGapsCount,
      avg_gap_s: avgGapS,
      min_gap_s: minGapS,
      max_gap_s: maxGapS,
      detected_issues,
      gaps: gaps.sort((a, b) => b.duration_s - a.duration_s),
    };
  } catch {
    return null;
  }
}

export async function runAutonomousPostCallReview(sessionId: string): Promise<any> {
  const session = db.prepare('SELECT * FROM call_audit_sessions WHERE session_id = ?').get(sessionId) as any;
  if (!session) return { success: false, error: 'Session not found' };
  const existing = db.prepare('SELECT * FROM autonomous_agent_improvements WHERE session_id = ?').get(sessionId) as any;
  if (existing) return { success: true, alreadyReviewed: true, improvement: existing };

  const turns = db.prepare('SELECT * FROM call_audit_turns WHERE session_id = ? ORDER BY rowid ASC').all(sessionId) as any[];
  if (turns.length === 0) return { success: true, skipped: 'no_turns' };

  const diag = analyzeCallWavDiagnostics(String(session.source_audio_sha256 || ''), turns);
  const issues = diag?.detected_issues || [];
  const hasRealMistakes = issues.length > 0 || (diag && diag.max_gap_s > 1.5) || turns.some((t) => /లైన్లో ఉండండి|Hi పంప/i.test(String(t.transcript || '')));

  const callAgent = session.assigned_agent_name || 'Lalitha (Aoede)';
  const voiceName = session.voice_name || 'Aoede';
  const impId = `IMP-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2,6).toUpperCase()}`;

  // F02/F03: Never return clean without full transcript evaluation when Gemini is available, and never publish fallback rules when Gemini fails.

  const transcriptStr = turns.map((t) => `[${t.channel}] (${Math.round((t.start_ms || 0) / 1000)}s): ${t.transcript}`).join('\n');
  const gapsSummary = (diag?.gaps || []).slice(0, 6).map((g) => `${g.start_s}s->${g.end_s}s (${g.duration_s}s: ${g.reason})`).join('; ');
  const geminiKey = process.env.GEMINI_API_KEY || '';

  let aiEvaluated = false;
  let parsed: any = {
    status_verdict: 'pending_ai_review',
    peer_discussion: '',
    self_learned_rule_title: '',
    self_learned_rule_text: '',
    new_doubt_question_te: '',
    new_doubt_question_en: '',
    resource_request_for_owner: '',
    detected_business_issues: [] as string[]
  };

  if (geminiKey) {
    try {
      const prompt = `You are a Peer-Review Panel of 3 senior GCM Enterprises sales agents (Ramesh [Male], Swathi [Female], and ${callAgent}) reviewing a live customer call recording.
CALL ISSUES DETECTED: ${issues.join('; ') || 'Silence gaps'}
TOP WAV SILENCE GAPS: ${gapsSummary || 'None'}
TRANSCRIPT:
${transcriptStr}

Respond ONLY in valid JSON with these exact keys:
{
  "peer_discussion": "2-4 short lines in Telugu+English showing Ramesh & Swathi pointing out the exact mistake/gap in this call and ${callAgent} acknowledging the fix.",
  "self_learned_rule_title": "Short 4-7 word English title for the self-learned rule",
  "self_learned_rule_text": "Clear actionable rule (Telugu/English) so none of the 24 agents repeat this mistake.",
  "new_doubt_question_te": "If the customer asked an unanswered question or tricky edge-case not in standard rules, write a 1-sentence doubt in Telugu for the Owner; otherwise empty string.",
  "new_doubt_question_en": "English translation of that doubt if any, else empty string.",
  "resource_request_for_owner": "If this mistake needs a technical/code/rate/tool resource from Owner/Antigravity (e.g. missing rate, SIP jitter, WhatsApp tool), describe it concisely; otherwise empty string."
}`;
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${geminiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
        }),
      });
      if (r.ok) {
        const j = await r.json() as any;
        const txt = j?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        if (txt) {
          parsed = { ...parsed, ...JSON.parse(txt) };
          aiEvaluated = true;
        }
      }
    } catch {}
  }

  if (!aiEvaluated) {
    return { success: false, status: 'pending_ai_review', reason: geminiKey ? 'ai_review_failed_retry' : 'gemini_key_missing', applied_to_all_24: false };
  }

  // F03: Save suggested rule as pending_review (never auto-approved or applied_to_all_24=1 without distribution proof)
  if (parsed.self_learned_rule_text) {
    try {
      const lessonId = `AUTO-LESSON-${Date.now().toString(36).toUpperCase()}`;
      db.prepare(
        `INSERT INTO teaching_lessons (id, title, author, language, audio_sha256, asr_transcript, corrected_transcript, status, created_at, updated_at)
         VALUES (?, ?, 'Autonomous-24-Agent-Panel', 'te-IN', ?, ?, ?, 'pending_review', datetime('now'), datetime('now'))`
      ).run(lessonId, parsed.self_learned_rule_title || 'Autonomous Call Self-Fix', lessonId, gapsSummary || issues.join('; '), parsed.self_learned_rule_text);
    } catch {}
  }

  // If customer asked an unanswered edge-case question, queue it in ai_doubts_queue for the Owner
  if (parsed.new_doubt_question_te && String(parsed.new_doubt_question_te).trim().length > 8) {
    try {
      const doubtId = `DOUBT-AUTO-${Date.now().toString(36).toUpperCase()}`;
      db.prepare(
        `INSERT INTO ai_doubts_queue (id, source, topic_title, question_te, question_en, context_snippet, status, created_at)
         VALUES (?, 'autonomous_call_review', ?, ?, ?, ?, 'pending', datetime('now'))`
      ).run(
        doubtId,
        `Call ${session.phone || sessionId.slice(0, 8)} (${callAgent})`,
        parsed.new_doubt_question_te,
        parsed.new_doubt_question_en || parsed.new_doubt_question_te,
        transcriptStr.slice(0, 350)
      );
    } catch {}
  }

  const finalStatus = parsed.resource_request_for_owner ? 'needs_owner_resource' : 'self_fixed';
  db.prepare(
    `INSERT INTO autonomous_agent_improvements
     (id, session_id, call_agent_name, voice_name, reviewer_agents_json, status, mistakes_found_json, peer_discussion, self_learned_rule, applied_to_all_24, resource_request, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, datetime('now'))`
  ).run(
    impId,
    sessionId,
    callAgent,
    voiceName,
    JSON.stringify(['Ramesh (Puck)', 'Swathi (Kore)']),
    finalStatus,
    JSON.stringify(issues),
    String(parsed.peer_discussion || ''),
    String(parsed.self_learned_rule_text || ''),
    String(parsed.resource_request_for_owner || '')
  );

  return { success: true, status: finalStatus, id: impId, applied_to_all_24: false };
}

export function getAutonomousRecordingStats() {
  try {
    const totalSessions = (db.prepare(`SELECT count(*) as c FROM call_audit_sessions`).get() as any)?.c || 0;
    const auditedCount = (db.prepare(`SELECT count(DISTINCT session_id) as c FROM autonomous_agent_improvements`).get() as any)?.c || 0;
    // Genuine auditable conversations ONLY (sessions with recorded speech turns; NEVER count empty <4s SIP pings)
    const withTurnsOrAudio = (db.prepare(
      `SELECT count(DISTINCT session_id) as c FROM call_audit_turns`
    ).get() as any)?.c || 0;
    const pendingCount = Math.max(0, withTurnsOrAudio - auditedCount);
    const selfFixedCount = (db.prepare(`SELECT count(*) as c FROM autonomous_agent_improvements WHERE status='self_fixed'`).get() as any)?.c || 0;
    const cleanCount = (db.prepare(`SELECT count(*) as c FROM autonomous_agent_improvements WHERE status='clean'`).get() as any)?.c || 0;
    const resourceReqCount = (db.prepare(`SELECT count(*) as c FROM autonomous_agent_improvements WHERE resource_request != ''`).get() as any)?.c || 0;
    const pendingDoubtsCount = (db.prepare(`SELECT count(*) as c FROM ai_doubts_queue WHERE status='pending'`).get() as any)?.c || 0;
    const autoLessonsCount = (db.prepare(`SELECT count(*) as c FROM teaching_lessons WHERE id LIKE 'AUTO-LESSON-%'`).get() as any)?.c || 0;
    return {
      total_sessions: totalSessions,
      auditable_recordings: withTurnsOrAudio,
      audited_count: auditedCount,
      pending_count: pendingCount,
      self_fixed_count: selfFixedCount,
      clean_count: cleanCount,
      resource_requests_count: resourceReqCount,
      pending_doubts_count: pendingDoubtsCount,
      auto_lessons_count: autoLessonsCount,
    };
  } catch {
    return {
      total_sessions: 0, auditable_recordings: 0, audited_count: 0, pending_count: 0,
      self_fixed_count: 0, clean_count: 0, resource_requests_count: 0, pending_doubts_count: 0, auto_lessons_count: 0,
    };
  }
}

export async function auditPendingRecordingsBatch(limit = 5): Promise<{ auditedNow: number; results: any[] }> {
  const pendingRows = db.prepare(
    `SELECT s.session_id
     FROM call_audit_sessions s
     INNER JOIN call_audit_turns t ON s.session_id = t.session_id
     LEFT JOIN autonomous_agent_improvements i ON s.session_id = i.session_id
     WHERE i.id IS NULL
     GROUP BY s.session_id
     ORDER BY s.created_at DESC
     LIMIT ?`
  ).all(limit) as any[];

  const results: any[] = [];
  for (const r of pendingRows) {
    try {
      const res = await runAutonomousPostCallReview(r.session_id);
      results.push({ session_id: r.session_id, ...res });
    } catch {}
  }
  return { auditedNow: results.length, results };
}

export async function autoReplenishDoubtsIfLow(): Promise<{ added: number; scan_status: string; scanned_offset?: number }> {
  try {
    const geminiKey = process.env.GEMINI_API_KEY || '';
    if (!geminiKey) return { added: 0, scan_status: 'ai_provider_unavailable' };

    const totalLessons = (db.prepare(`SELECT count(*) as c FROM teaching_lessons WHERE status='approved'`).get() as any)?.c || 0;
    let offset = 0;
    try {
      const cfg = db.prepare("SELECT value FROM ai_system_configs WHERE key='doubt_scan_offset'").get() as any;
      offset = Number(cfg?.value || 0);
      if (offset >= totalLessons) offset = 0;
      const nextOffset = offset + 20 >= totalLessons ? 0 : offset + 20;
      db.prepare("INSERT OR REPLACE INTO ai_system_configs (key, value, updated_at) VALUES ('doubt_scan_offset', ?, datetime('now'))").run(String(nextOffset));
    } catch {}
    const lessons = db.prepare(`SELECT id, title, corrected_transcript FROM teaching_lessons WHERE status='approved' ORDER BY created_at ASC LIMIT 20 OFFSET ?`).all(offset) as any[];
    const recentTurns = db.prepare(`SELECT channel, transcript FROM call_audit_turns ORDER BY rowid DESC LIMIT 30`).all() as any[];
    const existing = db.prepare(`SELECT question_te FROM ai_doubts_queue`).all() as any[];
    const existingSet = new Set(existing.map((e) => String(e.question_te || '').slice(0, 50)));

    const prompt = `You are the 24-Agent GCM Enterprises Peer Training Panel (Safety Nets, Pigeon Nets, Duct Area Nets, Building Elevation Coverings, Invisible Grills including on Jhoola/Swing, Cricket Nets, Cloth Hangers, Transport & GST).
Based on our existing rules and recent customer calls below, generate up to 6 NEW, practical, unanswered edge-case doubts for the Business Owner (especially covering Duct Area, Building Elevation Coverings, Invisible Grills on Jhoola, Transport/Outstation charges, or tricky customer scenarios from recent calls).
EXISTING RULES:
${lessons.map((l) => `- ${l.title}: ${String(l.corrected_transcript || '').slice(0, 180)}`).join('\n')}
RECENT CALL TURNS:
${recentTurns.map((t) => `${t.channel}: ${String(t.transcript || '').slice(0, 100)}`).join('\n')}
ALREADY ASKED (DO NOT REPEAT):
${[...existingSet].join('\n')}

Return ONLY a JSON array of objects: [{"topic_title":"...","question_te":"...","question_en":"..."}]`;

    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${geminiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.35 },
      }),
    });
    if (!r.ok) return { added: 0, scan_status: 'scan_failed' };
    const j = await r.json() as any;
    const rawTxt = j?.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
    const items = JSON.parse(rawTxt);
    if (!Array.isArray(items)) return { added: 0, scan_status: 'no_gaps_found' };

    let added = 0;
    for (const it of items.slice(0, 6)) {
      const qTe = String(it.question_te || '').trim();
      if (!qTe || existingSet.has(qTe.slice(0, 50))) continue;
      existingSet.add(qTe.slice(0, 50));
      const id = `DOUBT-AUTO-${Date.now().toString(36).toUpperCase()}-${added}`;
      db.prepare(
        `INSERT INTO ai_doubts_queue (id, source, topic_title, question_te, question_en, context_snippet, status, created_at)
         VALUES (?, 'autonomous_24_agent_scan', ?, ?, ?, 'Auto-scanned from 24-agent knowledge & recent calls', 'pending', datetime('now'))`
      ).run(id, String(it.topic_title || 'GCM Product Edge Case'), qTe, String(it.question_en || qTe));
      added++;
    }
    return { added, scan_status: added > 0 ? 'new_question_generated' : 'no_gaps_found', scanned_offset: offset };
  } catch {
    return { added: 0, scan_status: 'scan_failed' };
  }
}
