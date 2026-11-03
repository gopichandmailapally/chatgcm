/**
 * Chat GCM — AI Voice Calling System & Provider-Compatible Architecture (Phase 11)
 *
 * Supports incoming and outgoing voice calls with:
 * - Multi-provider adapter (Vapi, Twilio, Exotel, Plivo)
 * - Language identification (Telugu, Hindi, English)
 * - Speech transcription ingestion and intent extraction
 * - Customer qualification & CRM lead synchronization
 * - Call summary generation
 * - Callback scheduling
 * - Emergency human escalation & handoff
 * - Regulatory AI disclosure & recording consent compliance
 */

import { db } from '../db/database.js';
import crypto from 'node:crypto';
import { logLeadActivity, updateLeadStage } from '../crm/lead-service.js';
import { logAgentWork } from '../ai/agent-audit-service.js';
import { handleSalesConversation } from '../ai/sales-consultant.js';

export type VoiceCallProvider = 'vapi' | 'exotel' | 'twilio' | 'plivo' | 'simulated';

export type VoiceCallDirection = 'inbound' | 'outbound';

export type VoiceCallStatus =
  | 'initiated'
  | 'ringing'
  | 'in_progress'
  | 'completed'
  | 'failed'
  | 'busy'
  | 'no_answer'
  | 'callback_scheduled';

export interface InboundCallPayload {
  callSid: string;
  fromPhone: string;
  toPhone: string;
  provider?: VoiceCallProvider;
  city?: string;
  websiteId?: string;
}

export interface CallTranscriptionEvent {
  callSid: string;
  transcript: string;
  detectedLanguage?: 'te' | 'hi' | 'en';
  confidence?: number;
  durationSeconds?: number;
  recordingUrl?: string;
  extractedRequirements?: {
    productCategory?: string;
    dimensions?: string;
    locationCity?: string;
    preferredCallbackTime?: string;
    requestedQuote?: boolean;
    urgency?: 'normal' | 'high';
  };
}

export interface VoiceCallLogRecord {
  id: string;
  call_sid: string;
  provider: string;
  lead_id: string | null;
  phone: string;
  direction: VoiceCallDirection;
  status: VoiceCallStatus;
  duration_seconds: number;
  recording_url: string | null;
  transcript: string | null;
  detected_language: string;
  intent_summary: string | null;
  qualification_data: string | null;
  callback_requested_at: string | null;
  human_handoff: number;
  created_at: string;
}

/**
 * Generates official regulatory AI disclosure & greeting for inbound voice calls.
 * Never falsely claims to be a human employee.
 */
export function getVoiceGreetingPrompt(language: 'te' | 'hi' | 'en' = 'en', brandName: string = 'GCM Enterprises'): string {
  if (language === 'te') {
    return `నమస్కారం! GCM ఎంటర్‌ప్రైజెస్ కి స్వాగతం. నేను వెంకటేష్, అధీకృత AI సేల్స్ కన్సల్టెంట్‌ని. ఈ కాల్ సేవా నాణ్యత కొరకు రికార్డ్ చేయబడుతుంది. మీకు బాల్కనీ నెట్స్, క్రికెట్ నెట్స్, లేదా ఇన్విజిబుల్ గ్రిల్స్ లో ఏ సేవ కావాలి?`;
  } else if (language === 'hi') {
    return `नमस्ते! GCM एंटरप्राइजेज में आपका स्वागत है। मैं वेंकटेश, अधिकृत AI सेल्स सलाहकार हूँ। यह कॉल गुणवत्ता के लिए रिकॉर्ड की जा रही है। आपको सेफ्टी नेट्स, क्रिकेट नेट्स, या इनविजिबल ग्रिल में किस उत्पाद की आवश्यकता है?`;
  } else {
    return `Hello and welcome to ${brandName}. I am Venkatesh, an authorized AI sales consultant. This call is recorded for quality assurance. Are you looking for balcony safety nets, cricket nets, or invisible safety grills today?`;
  }
}

/**
 * Handles incoming call initiation from telecommunications provider webhook.
 * Registers active call session, correlates customer with CRM lead, and returns call control instructions.
 */
export function handleInboundCallWebhook(payload: InboundCallPayload): { callId: string; responseXmlOrJson: any } {
  const callId = 'VCALL-' + crypto.randomBytes(6).toString('hex').toUpperCase();
  const cleanPhone = String(payload.fromPhone || '').replace(/\D/g, '').slice(-10);

  // Check existing CRM lead or create a new inbound caller lead
  let lead = db.prepare('SELECT id, customer_name, city, stage FROM leads WHERE phone = ?').get(cleanPhone) as any;
  if (!lead && cleanPhone.length === 10) {
    const leadId = 'LEAD-' + crypto.randomBytes(4).toString('hex').toUpperCase();
    db.prepare(`
      INSERT INTO leads (id, website_id, customer_name, phone, city, stage, pipeline_stage, requirement_summary, notes)
      VALUES (?, ?, 'Inbound Phone Caller', ?, ?, 'NEW', 'NEW_INQUIRY', 'Inbound Voice Call', 'Direct inbound voice inquiry')
    `).run(
      leadId,
      payload.websiteId || 'gcmsafetynets',
      cleanPhone,
      payload.city || 'Hyderabad'
    );
    lead = { id: leadId, customer_name: 'Inbound Phone Caller', city: payload.city || 'Hyderabad' };
  }

  // Insert voice call record
  db.prepare(`
    INSERT INTO voice_call_logs (
      id, call_sid, provider, lead_id, phone, direction, status,
      detected_language, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, 'inbound', 'in_progress', 'en', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
  `).run(
    callId,
    payload.callSid,
    payload.provider || 'vapi',
    lead ? lead.id : null,
    cleanPhone
  );

  if (lead) {
    db.prepare(`
      UPDATE leads 
      SET voice_call_count = COALESCE(voice_call_count, 0) + 1,
          last_voice_call_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(lead.id);

    logLeadActivity(
      lead.id,
      'INBOUND_VOICE_CALL',
      `Inbound phone call connected via ${payload.provider || 'Voice Engine'} (Call SID: ${payload.callSid})`,
      'Voice Assistant'
    );
  }

  return {
    callId,
    responseXmlOrJson: {
      action: 'connect_agent',
      agent: 'Venkatesh (Voice)',
      provider: payload.provider || 'vapi',
      greeting: getVoiceGreetingPrompt('en', 'GCM Enterprises'),
      recordingEnabled: true
    }
  };
}

/**
 * Ingests speech-to-text transcript events from provider, analyzes customer requirements,
 * updates CRM, and schedules callbacks or handoffs when requested.
 */
export function handleCallTranscription(event: CallTranscriptionEvent): { success: boolean; actionTaken: string } {
  const record = db.prepare('SELECT * FROM voice_call_logs WHERE call_sid = ?').get(event.callSid) as any;
  if (!record) {
    throw new Error(`Voice call record not found for SID: ${event.callSid}`);
  }

  const lang = event.detectedLanguage || record.detected_language || 'en';
  const transcript = event.transcript || '';
  const lower = transcript.toLowerCase();

  // 1. Detect customer intent and requirements
  let productTopic = '';
  if (lower.includes('balcony') || lower.includes('pigeon') || lower.includes('bird')) {
    productTopic = 'Balcony Safety & Pigeon Netting';
  } else if (lower.includes('cricket') || lower.includes('sports')) {
    productTopic = 'Cricket Practice & Sports Netting';
  } else if (lower.includes('invisible grill') || lower.includes('grills')) {
    productTopic = 'SS316 Invisible Safety Grills';
  } else if (lower.includes('turf') || lower.includes('box cricket') || lower.includes('grass')) {
    productTopic = 'Artificial Turf & Turnkey Sports Ground';
  }

  let summary = 'Inbound Voice Inquiry';
  let humanHandoff = 0;
  let callbackRequestedAt: string | null = null;

  if (lower.includes('speak to human') || lower.includes('transfer to owner') || lower.includes('human agent') || lower.includes('gopichand sir')) {
    humanHandoff = 1;
    summary = productTopic ? `Inquiry for ${productTopic} (Caller requested human transfer)` : 'Caller requested urgent human escalation';
  } else if (lower.includes('call back') || lower.includes('call me tomorrow') || lower.includes('busy now') || lower.includes('after 2 pm')) {
    // Schedule callback 2 hours from now by default if time not specified
    const targetTime = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
    callbackRequestedAt = targetTime;
    summary = productTopic ? `Inquiry for ${productTopic} (Callback Scheduled)` : 'Caller requested scheduled callback';
  } else {
    summary = productTopic ? `Inquiry for ${productTopic}` : 'Inbound Voice Inquiry';
  }

  const qualificationJson = JSON.stringify(event.extractedRequirements || { rawTranscript: transcript });

  // Update voice call log
  db.prepare(`
    UPDATE voice_call_logs
    SET transcript = ?,
        duration_seconds = COALESCE(?, duration_seconds),
        recording_url = COALESCE(?, recording_url),
        detected_language = ?,
        intent_summary = ?,
        qualification_data = ?,
        callback_requested_at = COALESCE(?, callback_requested_at),
        human_handoff = ?,
        status = 'completed',
        updated_at = CURRENT_TIMESTAMP
    WHERE call_sid = ?
  `).run(
    transcript,
    event.durationSeconds || null,
    event.recordingUrl || null,
    lang,
    summary,
    qualificationJson,
    callbackRequestedAt,
    humanHandoff,
    event.callSid
  );

  // Sync to CRM Lead
  if (record.lead_id) {
    if (humanHandoff === 1) {
      updateLeadStage(record.lead_id, 'HUMAN_TAKEOVER_REQUESTED', `Voice Caller requested human transfer. Transcript: "${transcript.slice(0, 150)}..."`);
      logLeadActivity(record.lead_id, 'VOICE_HUMAN_HANDOFF', `Caller escalated to human operator. Audio: ${event.recordingUrl || 'N/A'}`, 'Voice Assistant');
    } else if (callbackRequestedAt) {
      db.prepare(`
        UPDATE leads
        SET scheduled_callback_at = ?,
            snooze_until = ?,
            stage = 'FOLLOW_UP',
            pipeline_stage = 'FOLLOW_UP_SCHEDULED'
        WHERE id = ?
      `).run(callbackRequestedAt, callbackRequestedAt, record.lead_id);

      logLeadActivity(record.lead_id, 'CALLBACK_SCHEDULED', `Voice Caller requested callback at ${callbackRequestedAt}`, 'Voice Assistant');
    } else {
      logLeadActivity(
        record.lead_id,
        'VOICE_CALL_COMPLETED',
        `Call completed (${event.durationSeconds || 0}s). ${summary}. Transcript excerpt: "${transcript.slice(0, 120)}..."`,
        'Voice Assistant'
      );
    }
  }

  logAgentWork({
    persona_name: 'Venkatesh (Voice)',
    phone: record.phone,
    lead_id: record.lead_id,
    channel: 'voice_call',
    action_type: humanHandoff === 1 ? 'HUMAN_TAKEOVER_REQUESTED' : (callbackRequestedAt ? 'CALLBACK_SCHEDULED' : 'INQUIRY_ANSWERED'),
    action_title: `Voice Call SID: ${event.callSid}`,
    work_summary: summary,
    details: { duration: event.durationSeconds, language: lang }
  });

  return {
    success: true,
    actionTaken: humanHandoff ? 'HUMAN_HANDOFF' : (callbackRequestedAt ? 'CALLBACK_SCHEDULED' : 'TRANSCRIPT_STORED')
  };
}

/**
 * Lists recent voice call interactions for admin dashboard monitoring.
 */
export function listVoiceCallLogs(limit: number = 50): VoiceCallLogRecord[] {
  return db.prepare(`
    SELECT v.*, l.customer_name, l.city as lead_city
    FROM voice_call_logs v
    LEFT JOIN leads l ON v.lead_id = l.id
    ORDER BY v.created_at DESC
    LIMIT ?
  `).all(limit) as any[];
}

export interface DirectVoiceTurnInput {
  sessionId?: string;
  callSid?: string;
  phone?: string;
  userSpeech: string;
  language?: 'te' | 'hi' | 'en';
  websiteId?: string;
  city?: string;
}

export interface DirectVoiceTurnOutput {
  callSid: string;
  replyText: string;
  detectedLanguage: 'te' | 'hi' | 'en';
  stage: string;
  cardData?: any;
  leadId?: string;
  actionTaken: string;
}

/**
 * 100% Direct Self-Hosted Voice Interaction Turn
 * Eliminates all third-party voice SaaS dependencies (Vapi, Bland, Retell).
 * Takes raw customer speech, processes it through Chat GCM AI Sales Brain,
 * logs transcript to CRM, and returns the response ready for direct audio synthesis.
 */
export function handleDirectVoiceTurn(input: DirectVoiceTurnInput): DirectVoiceTurnOutput {
  const sid = input.callSid || 'DIR-CALL-' + crypto.randomBytes(6).toString('hex').toUpperCase();
  const session = input.sessionId || sid;
  const userText = (input.userSpeech || '').trim();
  const rawLang = input.language || 'en';
  const cleanPhone = input.phone ? String(input.phone).replace(/\D/g, '').slice(-10) : '9912399224';

  // 1. Process via AI Sales Brain
  const salesResult = handleSalesConversation({
    sessionId: session,
    userText,
    websiteId: input.websiteId || 'gcmsafetynets'
  });

  const replyText = salesResult.replyText;

  // 2. Link or create CRM Lead
  let lead = db.prepare('SELECT id, customer_name, stage FROM leads WHERE phone = ?').get(cleanPhone) as any;
  if (!lead && cleanPhone.length === 10) {
    const leadId = 'LEAD-' + crypto.randomBytes(4).toString('hex').toUpperCase();
    db.prepare(`
      INSERT INTO leads (id, website_id, customer_name, phone, city, stage, pipeline_stage, requirement_summary, notes)
      VALUES (?, ?, 'Direct Voice Caller', ?, ?, 'NEW', 'NEW_INQUIRY', 'Direct Voice Call Interaction', 'Self-hosted direct voice call')
    `).run(
      leadId,
      input.websiteId || 'gcmsafetynets',
      cleanPhone,
      input.city || 'Hyderabad'
    );
    lead = { id: leadId, customer_name: 'Direct Voice Caller' };
  }

  // 3. Update or create voice call log record
  const existingLog = db.prepare('SELECT id, transcript FROM voice_call_logs WHERE call_sid = ?').get(sid) as any;
  const turnTranscript = `Customer: "${userText}"\nVenkatesh: "${replyText}"`;
  const updatedTranscript = existingLog ? `${existingLog.transcript}\n\n${turnTranscript}` : turnTranscript;

  if (existingLog) {
    db.prepare(`
      UPDATE voice_call_logs
      SET transcript = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE call_sid = ?
    `).run(updatedTranscript, sid);
  } else {
    db.prepare(`
      INSERT INTO voice_call_logs (
        id, call_sid, provider, lead_id, phone, direction, status,
        transcript, detected_language, intent_summary, created_at, updated_at
      )
      VALUES (?, ?, 'direct_browser', ?, ?, 'inbound', 'in_progress', ?, ?, 'Direct Self-Hosted Voice Call', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    `).run(
      'VCALL-' + crypto.randomBytes(6).toString('hex').toUpperCase(),
      sid,
      lead ? lead.id : null,
      cleanPhone,
      updatedTranscript,
      rawLang
    );
  }

  if (lead) {
    db.prepare(`
      UPDATE leads
      SET voice_call_count = COALESCE(voice_call_count, 0) + 1,
          last_voice_call_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(lead.id);

    logLeadActivity(
      lead.id,
      'DIRECT_VOICE_TURN',
      `Voice turn: "${userText.slice(0, 80)}..." ➔ AI replied`,
      'Voice Assistant'
    );
  }

  logAgentWork({
    persona_name: 'Venkatesh (Direct Voice)',
    phone: cleanPhone,
    lead_id: lead?.id,
    channel: 'voice_call',
    action_type: 'INQUIRY_ANSWERED',
    action_title: `Direct Voice Turn: ${sid}`,
    work_summary: `Direct voice interaction answered: ${userText.slice(0, 80)}`,
    details: { speech: userText, reply: replyText }
  });

  return {
    callSid: sid,
    replyText,
    detectedLanguage: rawLang,
    stage: 'CONVERSING',
    cardData: salesResult.cardData,
    leadId: lead?.id,
    actionTaken: 'TURN_COMPLETED'
  };
}
