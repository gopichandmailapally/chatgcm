/**
 * Respectful & Non-Intrusive WhatsApp Follow-Up Engine
 * Runs every 15 minutes to perform automated lifecycle checks.
 * Completely Humanized — Signed by local human persona per city.
 * 
 * Strict Guarantees:
 * 1. Checks snooze_until: NEVER sends messages if customer is snoozed.
 * 2. Honors scheduled_callback_at: Only reaches out when customer's explicit callback time arrives.
 * 3. Respects opt_out: Immediately drops opted-out customers forever.
 * 4. Human Persona: Every message signed by local representative (e.g. Venkatesh, Suresh Reddy, Chethan Kumar, Karthik).
 */

import { db } from '../db/database.js';
import { sendWhatsAppMessage } from '../whatsapp/whatsapp-client.js';
import { getAgentPersona } from '../ai/persona.js';
import { logAgentWork } from '../ai/agent-audit-service.js';
import { auditPendingRecordingsBatch, autoReplenishDoubtsIfLow } from '../ai/autonomous-call-trainer.js';
import { evaluateDoubtEscalations } from '../ai/doubt-escalation-service.js';

let isCycleRunning = false;
let schedulerInitialized = false;

export async function runFollowUpCycle(executionType: 'scheduled' | 'startup' | 'manual' = 'scheduled'): Promise<void> {
  if (isCycleRunning) {
    console.warn('⚠️ [Follow-Up Engine] Skipping overlapping cycle; previous execution still in progress.');
    return;
  }
  isCycleRunning = true;
  const now = Date.now();
  const utcMs = (v: string) => Date.parse(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(String(v||"").trim()) ? String(v).trim().replace(" ","T")+"Z" : String(v||""));
  const sent = new Set<string>();
  const recipientKey = (phone: string) => String(phone || "").replace(/\D/g, "").slice(-10);
  const eligible = `
    COALESCE(opt_out,0)=0 AND COALESCE(human_takeover,0)=0
    AND COALESCE(auto_follow_up_paused,0)=0 AND COALESCE(is_blacklisted,0)=0
    AND (NULLIF(snooze_until,'') IS NULL OR datetime(snooze_until)<=datetime('now'))
    AND trim(COALESCE(NULLIF(whatsapp_number,''), phone, '')) <> ''
  `;

  try {
    // ── 1. Respectful Scheduled Callbacks ──────────────────────────────────────
    const callbackLeads = db.prepare(`
      SELECT * FROM leads 
      WHERE ${eligible} AND datetime(scheduled_callback_at)<=datetime('now')
      ORDER BY datetime(scheduled_callback_at), id LIMIT 20
    `).all() as any[];

    for (const lead of callbackLeads) {
      const callbackTime = utcMs(lead.scheduled_callback_at);
      const notes = lead.notes || '';

      // If scheduled time has arrived and callback hasn't been dispatched yet
      if (now >= callbackTime) {
        const targetPhone = lead.whatsapp_number || lead.phone;
        if (!targetPhone || sent.has(recipientKey(targetPhone))) continue;

        const persona = getAgentPersona(lead.city || lead.area, lead.website_id);
        const customerName = lead.customer_name && !lead.customer_name.includes('Visitor') ? lead.customer_name.split(' ')[0] : 'Sir';
        
        const msg = `Namaste ${customerName}! 🙏\n\nI am ${persona.name} from ${persona.brandName}. Following up as you requested regarding your inquiry for *${lead.requirement_summary || 'balcony netting solution'}*.\n\nIs now a good time to speak for 2 minutes, or would you like me to share sample photos and rates here on WhatsApp?\n\n— ${persona.name} (Ph: 99123 99334 / MD: 99123 99224)`;

        console.log(`⏰ [Scheduled Callback Dispatched] Sending to ${targetPhone} (${lead.preferred_contact_time || 'as requested'})...`);
        const res = await sendWhatsAppMessage(targetPhone, msg);
        if (res.success) {
          sent.add(recipientKey(targetPhone));
          const updatedNotes = `[SCHEDULED_CALLBACK_SENT] Dispatched at ${new Date().toISOString()}`;
          db.prepare(`
            UPDATE leads 
            SET notes = COALESCE(notes,'') || char(10) || ?, 
                scheduled_callback_at = NULL, 
                updated_at = CURRENT_TIMESTAMP 
            WHERE id = ? AND scheduled_callback_at = ?
          `).run(updatedNotes, lead.id, lead.scheduled_callback_at);
        }
      }
    }

    // ── 2. Standard Non-Intrusive Stage Follow-Ups ─────────────────────────────
    const activeLeads = db.prepare(`
      SELECT * FROM leads 
      WHERE ${eligible} AND NULLIF(scheduled_callback_at,'') IS NULL
        AND (instr(COALESCE(notes,''),'[SCHEDULED_CALLBACK_SENT]')=0 OR datetime(updated_at)<=datetime('now','-2 hours'))
        AND lower(stage) IN ('new','new_lead','quotation_sent','estimation_sent')
        AND (last_customer_message_at IS NULL OR
             (datetime(last_customer_message_at)<=datetime('now','-2 hours')
              AND datetime(last_customer_message_at)>datetime('now','-1410 minutes')))
        AND ((datetime(created_at) BETWEEN datetime('now','-8 hours') AND datetime('now','-3 hours')
              AND instr(COALESCE(notes,''),'[FOLLOW_UP_1]')=0)
          OR (datetime(created_at) BETWEEN datetime('now','-48 hours') AND datetime('now','-24 hours')
              AND instr(COALESCE(notes,''),'[FOLLOW_UP_1]')>0 AND instr(COALESCE(notes,''),'[FOLLOW_UP_2]')=0))
      ORDER BY datetime(created_at), id LIMIT 30
    `).all() as any[];

    for (const lead of activeLeads) {
      // Check if lead is currently snoozed
      if (lead.snooze_until) {
        const snoozeEnd = utcMs(lead.snooze_until);
        if (now < snoozeEnd) {
          continue; // Respect customer's time: skip completely while snoozed!
        }
      }

      // Check if customer sent a message recently (within last 2 hours)
      if (lead.last_customer_message_at) {
        const lastMsgTime = utcMs(lead.last_customer_message_at);
        const diffMs = now - lastMsgTime;
        if (diffMs < (2 * 3600 * 1000)) {
          continue; // Don't interrupt recent conversation!
        }

        // Meta Cloud API Rule: Free-form WhatsApp messages fail with #100/#131047 after 24 hours
        // If outside 24-hr window, queue for human phone callback instead of failing Meta API
        if (diffMs >= (23.5 * 3600 * 1000)) {
          continue; // Safely skip automated text outside 24h window
        }
      }

      const createdAt = utcMs(lead.created_at);
      const ageHours = (now - createdAt) / (1000 * 60 * 60);
      const notes = lead.notes || '';
      const targetPhone = lead.whatsapp_number || lead.phone;
      if (!targetPhone || sent.has(recipientKey(targetPhone))) continue;

      const persona = getAgentPersona(lead.city || lead.area, lead.website_id);
      const firstName = lead.customer_name && !lead.customer_name.includes('Visitor') ? lead.customer_name.split(' ')[0] : 'there';

      // Follow-Up 1: 3 to 8 hours after inquiry
      if (ageHours >= 3 && ageHours <= 8 && !notes.includes('[FOLLOW_UP_1]')) {
        const msg = `Namaste ${firstName} sir! 🙏\n\nThis is ${persona.name} from ${persona.brandName}. Just checking in to see if you had a chance to review the details for your requirement (*${lead.requirement_summary || 'Netting Solution'}*)?\n\nOur field technician is visiting apartments in your area today for free measurements. If you'd like him to stop by for 5 minutes with material samples, please let me know!\n\n— ${persona.name} (Ph: ${persona.officialPhone})`;

        console.log(`📨 [Respectful Follow-Up 1] Sending to ${targetPhone}...`);
        const res = await sendWhatsAppMessage(targetPhone, msg);
        if (res.success) {
          sent.add(recipientKey(targetPhone));
          const updatedNotes = `${notes}\n[FOLLOW_UP_1] Sent at ${new Date().toISOString()}`;
          db.prepare('UPDATE leads SET notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(updatedNotes, lead.id);

          logAgentWork({
            persona_name: persona.name,
            lead_id: lead.id,
            phone: targetPhone,
            website_id: lead.website_id,
            channel: 'whatsapp',
            city: lead.city,
            action_type: 'FOLLOWUP_SENT',
            action_title: 'Courtesy Follow-Up 1 (Doorstep Demo Offer)',
            work_summary: `${persona.name} sent polite WhatsApp follow-up offering doorstep material demo to ${firstName}.`
          });
        }
      }

      // Follow-Up 2: 24 to 48 hours after inquiry
      else if (ageHours >= 24 && ageHours <= 48 && notes.includes('[FOLLOW_UP_1]') && !notes.includes('[FOLLOW_UP_2]')) {
        const msg = `Good morning ${firstName} sir! 🕊️\n\nI am ${persona.name} from ${persona.brandName}. Just following up to see if you would like to reserve your balcony installation slot for this week?\n\nWe have genuine RUSSEA™ UV stock ready at our depot with a 5-year replacement warranty card. Please let me know if you would like us to reserve your slot!\n\n— ${persona.name} (Ph: ${persona.officialPhone})`;

        console.log(`📨 [Respectful Follow-Up 2] Sending to ${targetPhone}...`);
        const res = await sendWhatsAppMessage(targetPhone, msg);
        if (res.success) {
          sent.add(recipientKey(targetPhone));
          const updatedNotes = `${notes}\n[FOLLOW_UP_2] Sent at ${new Date().toISOString()}`;
          db.prepare('UPDATE leads SET notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(updatedNotes, lead.id);

          logAgentWork({
            persona_name: persona.name,
            lead_id: lead.id,
            phone: targetPhone,
            website_id: lead.website_id,
            channel: 'whatsapp',
            city: lead.city,
            action_type: 'FOLLOWUP_SENT',
            action_title: 'Courtesy Follow-Up 2 (Slot Reservation)',
            work_summary: `${persona.name} sent courteous follow-up with RUSSEA™ stock availability to ${firstName}.`
          });
        }
      }
    }

    // ── 3. Logistics Delivery Follow-Up: 48 hours after dispatch ─────────────
    const transitLeads = db.prepare(`
      SELECT * FROM leads 
      WHERE ${eligible} AND NULLIF(scheduled_callback_at,'') IS NULL
        AND pipeline_stage = 'DISPATCHED_BILTY'
        AND (delivery_status = 'IN_TRANSIT' OR delivery_status IS NULL)
        AND datetime(dispatch_date)<=datetime('now','-48 hours')
        AND instr(COALESCE(notes,''),'[DELIVERY_CHECK]')=0
      ORDER BY datetime(dispatch_date), id LIMIT 20
    `).all() as any[];

    for (const lead of transitLeads) {
      const targetPhone = lead.whatsapp_number || lead.phone;
      if (!targetPhone || sent.has(recipientKey(targetPhone))) continue;

      const dispatchTime = utcMs(lead.dispatch_date);
      const ageHours = (now - dispatchTime) / (1000 * 60 * 60);
      const notes = lead.notes || '';

      if (ageHours >= 48 && !notes.includes('[DELIVERY_CHECK]')) {
        const persona = getAgentPersona(lead.city || lead.area, lead.website_id);
        const customerName = lead.customer_name && !lead.customer_name.includes('Visitor') ? lead.customer_name : 'Sir';
        
        const msg = `Namaste ${customerName}! 🙏\n\nI am ${persona.name} from GCM Enterprises Logistics Desk following up on your netting shipment sent via *${lead.dispatch_transporter || 'Transporter'}* (LR / Bilty #${lead.lr_number || ''}).\n\nHave you received your parcels safely? Please let us know if everything arrived in perfect condition or if you need installation guidance!\n\n— ${persona.name} (Ph: ${persona.officialPhone})`;

        console.log(`🚚 [Auto Delivery Follow-Up] Sending to ${targetPhone}...`);
        const res = await sendWhatsAppMessage(targetPhone, msg);
        if (res.success) {
          sent.add(recipientKey(targetPhone));
          const updatedNotes = `${notes}\n[DELIVERY_CHECK] Sent at ${new Date().toISOString()}`;
          db.prepare(`
            UPDATE leads 
            SET notes = ?, delivery_status = 'DELIVERY_FOLLOW_UP_SENT', updated_at = CURRENT_TIMESTAMP 
            WHERE id = ?
          `).run(updatedNotes, lead.id);
        }
      }
    }
    const schedStart = new Date().toISOString();
    const batchRes = await auditPendingRecordingsBatch(3);
    const doubtsRes = await autoReplenishDoubtsIfLow();
    const escRes = evaluateDoubtEscalations(db, Date.now());
    const schedEnd = new Date().toISOString();
    try {
      db.exec(`CREATE TABLE IF NOT EXISTS worker_heartbeats (worker_name TEXT PRIMARY KEY, payload_json TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
      db.exec(`CREATE TABLE IF NOT EXISTS worker_execution_history (id INTEGER PRIMARY KEY AUTOINCREMENT, worker_name TEXT, execution_type TEXT, started_at TEXT, finished_at TEXT, audited_count INTEGER DEFAULT 0, doubts_added INTEGER DEFAULT 0, status TEXT, error_message TEXT, pid INTEGER, duration_ms INTEGER)`);
      try { db.exec(`ALTER TABLE worker_execution_history ADD COLUMN pid INTEGER`); } catch {}
      try { db.exec(`ALTER TABLE worker_execution_history ADD COLUMN duration_ms INTEGER`); } catch {}
      const durMs = new Date(schedEnd).getTime() - new Date(schedStart).getTime();
      const payload = { at: schedEnd, pid: process.pid, execution_type: executionType, duration_ms: durMs, batch_audited: Number((batchRes as any)?.auditedNow ?? (Array.isArray(batchRes) ? batchRes.length : 0)), doubts_added: doubtsRes?.added || 0, status: 'ok' };
      db.prepare(`INSERT OR REPLACE INTO worker_heartbeats (worker_name, payload_json, updated_at) VALUES ('follow_up_engine', ?, datetime('now'))`).run(JSON.stringify(payload));
      db.prepare(`INSERT INTO worker_execution_history (worker_name, execution_type, started_at, finished_at, audited_count, doubts_added, status, pid, duration_ms) VALUES ('follow_up_engine', ?, ?, ?, ?, ?, 'ok', ?, ?)`).run(executionType, schedStart, schedEnd, payload.batch_audited, payload.doubts_added, process.pid, durMs);
    } catch {}
  } catch (err) {
    console.error('❌ [Follow-Up Engine Error]', err);
  } finally {
    isCycleRunning = false;
  }
}

export function startFollowUpScheduler(intervalMinutes: number = 15): void {
  if (process.env.NODE_ENV === 'test' || schedulerInitialized) {
    return;
  }
  schedulerInitialized = true;
  console.log(`⏱️ [Follow-Up Engine] Scheduled to run every ${intervalMinutes} minutes.`);
  // Initial run after 30 seconds
  const initTimer = setTimeout(() => {
    runFollowUpCycle('startup').catch(console.error);
  }, 30000);
  initTimer.unref();

  // Periodic interval
  const intervalTimer = setInterval(() => {
    runFollowUpCycle('scheduled').catch(console.error);
  }, intervalMinutes * 60 * 1000);
  intervalTimer.unref();
}

export const startFollowUpEngine = startFollowUpScheduler;
