import { db } from '../db/database.js';

export function normalizePhone10(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function lookupFullCallerMemory(phone: string): string {
  const tail10 = normalizePhone10(phone);
  if (!tail10 || tail10.length < 7) return '';
  const parts: string[] = [];

  try {
    const lead = db.prepare(
      `SELECT customer_name, city, stage, requirement_summary, estimated_value, payment_status
       FROM leads
       WHERE replace(replace(phone,'+',''),' ','') LIKE ?
          OR replace(replace(coalesce(whatsapp_number,''),'+',''),' ','') LIKE ?
       ORDER BY updated_at DESC LIMIT 1`
    ).get(`%${tail10}`, `%${tail10}`) as any;
    if (lead) {
      parts.push(`CUSTOMER PROFILE: Name=${lead.customer_name || 'Unknown'}, City=${lead.city || 'Hyderabad'}, Stage=${lead.stage}, Interest=${lead.requirement_summary || ''}, Payment=${lead.payment_status || 'UNPAID'}`);
    }
  } catch {}

  try {
    const notes = db.prepare(
      `SELECT customer_name, specs_requested, measurements_given, important_points, created_at
       FROM agent_call_notes
       WHERE replace(replace(customer_phone,'+',''),' ','') LIKE ?
       ORDER BY created_at DESC, id DESC LIMIT 3`
    ).all(`%${tail10}`) as any[];
    if (notes.length > 0) {
      parts.push(
        'SAVED CALL NOTES:\n' +
        notes.map((n) => `- [${n.created_at}] Name=${n.customer_name || ''}, Specs=${n.specs_requested || ''}, Sizes=${n.measurements_given || ''}, Notes=${String(n.important_points || '').slice(0, 220)}`).join('\n')
      );
    }
  } catch {}

  try {
    const quotes = db.prepare(
      `SELECT quote_number, doc_id, grand_total, status, created_at
       FROM quotations q
       JOIN leads l ON q.lead_id = l.id
       WHERE replace(replace(l.phone,'+',''),' ','') LIKE ?
       ORDER BY q.created_at DESC LIMIT 3`
    ).all(`%${tail10}`) as any[];
    if (quotes.length > 0) {
      parts.push(
        'PREVIOUS QUOTATIONS:\n' +
        quotes.map((q) => `- ${q.doc_id || q.quote_number}: ₹${q.grand_total} (${q.status}) on ${q.created_at}`).join('\n')
      );
    }
  } catch {}

  try {
    const sessions = db.prepare(
      `SELECT session_id, started_utc, assigned_agent_name
       FROM call_audit_sessions
       WHERE replace(replace(phone,'+',''),' ','') LIKE ?
       ORDER BY created_at DESC, rowid DESC LIMIT 3`
    ).all(`%${tail10}`) as any[];
    const callBlocks: string[] = [];
    for (const s of sessions) {
      const turns = db.prepare(
        `SELECT channel, transcript FROM call_audit_turns WHERE session_id = ? ORDER BY rowid DESC LIMIT 14`
      ).all(s.session_id) as any[];
      if (turns.length > 0) {
        turns.reverse();
        callBlocks.push(
          `Call on ${s.started_utc} (${s.assigned_agent_name || 'Agent'}):\n` +
          turns.map((t) => `  ${t.channel}: ${String(t.transcript || '').slice(0, 140)}`).join('\n')
        );
      }
    }
    if (callBlocks.length > 0) {
      parts.push('PREVIOUS CALL TRANSCRIPTS:\n' + callBlocks.join('\n\n'));
    }
  } catch {}

  return parts.join('\n\n');
}

export function saveExotelCallSummary(sessionId: string, phone: string, transcriptLines: string[]): void {
  const tail10 = normalizePhone10(phone);
  if (!tail10 || tail10.length < 7 || transcriptLines.length === 0) return;
  const full = transcriptLines.join('\n');
  const custOnly = transcriptLines
    .filter((l) => l.startsWith('Customer:'))
    .map((l) => l.replace(/^Customer:\s*/, '').trim())
    .filter(Boolean);
  const measMatches = custOnly.join('\n').match(/\b\d+(?:\.\d+)?\s*(?:x|by|\*|×|బై|కి)\s*\d+(?:\.\d+)?(?:\s*(?:ft|feet|అడుగు|sft))?|\b\d+\s*SFT\b/gi) || [];
  const specMatches = custOnly.join('\n').match(/(?:invisible\s*grill|ss\s*316|ss\s*304|anti[- ]?bird|pigeon|balcony|cricket|cloth\s*hanger|1\.5\s*mm|2\.0\s*mm|2\.5\s*mm|3\.0\s*mm)/gi) || [];
  const specsStr = [...new Set(specMatches.map((s) => s.trim()))].slice(0, 6).join(', ') || 'GCM Enquiry';
  const measStr = [...new Set(measMatches.map((m) => m.trim()))].slice(0, 6).join(', ');
  const keyPts = custOnly.slice(-6).map((t) => `• ${t}`).join('\n').slice(0, 700);

  try {
    db.prepare(
      `INSERT INTO agent_call_notes (source_call_key, agent_name, note_taker_name, language, customer_phone, specs_requested, measurements_given, measurements_adjusted, important_points, created_at)
       VALUES (?, 'Exotel-AI', 'Gemini-Live', 'te-IN', ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(source_call_key) DO UPDATE SET
         customer_phone = excluded.customer_phone,
         specs_requested = excluded.specs_requested,
         measurements_given = excluded.measurements_given, measurements_adjusted = excluded.measurements_adjusted,
         important_points = excluded.important_points`
    ).run(`exotel:${sessionId}`, tail10, specsStr, measStr || null, measStr || null, keyPts || 'No customer transcript available');

    db.prepare(
      `INSERT INTO voice_call_logs (id, call_sid, provider, phone, direction, status, transcript, intent_summary, created_at, updated_at)
       VALUES (?, ?, 'exotel', ?, 'inbound', 'completed', ?, ?, datetime('now'), datetime('now'))
       ON CONFLICT(id) DO UPDATE SET
         transcript = excluded.transcript,
         intent_summary = excluded.intent_summary,
         updated_at = datetime('now')`
    ).run(`VLOG-${sessionId}`, sessionId, tail10, full.slice(-2000), `${specsStr}${measStr ? ' | ' + measStr : ''}`);
  } catch {}
}
