/**
 * Chat GCM — AI Voice Call API Routes (Phase 11)
 * Mounts webhooks for telecommunications providers and administrative call monitoring.
 */

import { Router } from 'express';
import {
  handleInboundCallWebhook,
  handleCallTranscription,
  listVoiceCallLogs
} from '../voice/voice-service.js';
import { requireAuth } from '../middleware/auth.js';

export const voiceRouter = Router();

/**
 * Inbound Call Webhook (From Twilio / Exotel / Vapi / Plivo)
 */
voiceRouter.post('/inbound', (req, res) => {
  try {
    const { CallSid, callSid, From, fromPhone, To, toPhone, provider, city, websiteId } = req.body || {};
    const sid = CallSid || callSid || `CALL-${Date.now()}`;
    const caller = From || fromPhone || 'Unknown Caller';
    const called = To || toPhone || '+919912399224';

    const result = handleInboundCallWebhook({
      callSid: sid,
      fromPhone: caller,
      toPhone: called,
      provider: provider || 'vapi',
      city: city || 'Hyderabad',
      websiteId: websiteId || 'gcmsafetynets'
    });

    res.json({ success: true, data: result });
  } catch (error: any) {
    console.error('[Voice Inbound Error]', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Call Transcription & Completion Webhook (From STT Engine / Telephony Provider)
 */
voiceRouter.post('/transcription', (req, res) => {
  try {
    const {
      callSid,
      CallSid,
      transcript,
      detectedLanguage,
      durationSeconds,
      recordingUrl,
      extractedRequirements
    } = req.body || {};

    const sid = CallSid || callSid;
    if (!sid) {
      return res.status(400).json({ success: false, error: 'Missing callSid' });
    }

    const result = handleCallTranscription({
      callSid: sid,
      transcript: transcript || '',
      detectedLanguage,
      durationSeconds: Number(durationSeconds) || 0,
      recordingUrl,
      extractedRequirements
    });

    res.json(result);
  } catch (error: any) {
    console.error('[Voice Transcription Error]', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * List Voice Call Logs (Protected by Admin Auth)
 */
voiceRouter.get('/logs', requireAuth, (req, res) => {
  try {
    const limit = req.query.limit ? Number(req.query.limit) : 50;
    const logs = listVoiceCallLogs(limit);
    res.json({ success: true, data: logs });
  } catch (error: any) {
    console.error('[Voice Logs Error]', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

