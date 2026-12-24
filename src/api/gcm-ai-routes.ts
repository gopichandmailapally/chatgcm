import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { registerDocAndDoubtRoutes } from './gcm-doc-doubts-routes.js';
import { db } from '../db/database.js';
import {
  GCM_AI_MODELFILE_CONFIG,
  TELUGU_PRONUNCIATION_GLOSSARY,
  normalizeTeluguPronunciation,
  applyDefenseInDepthPriceFilter,
  disambiguateProductDescription,
  classifyCustomerTurn,
  simulateGcmAiPracticeTurn,
  createTeachingLesson,
  reviewTeachingLesson,
  upsertCanonicalFact,
  listCanonicalFactsWithRenderings,
  publishKnowledgeBundle,
  rollbackKnowledgeBundle,
  getActiveKnowledgeBundle,
  calculateDeterministicQuote,
  runGcmAiRegressionSuite,
  getActiveDeploymentGate,
  approveDeploymentGate,
  setEmergencyStop,
  sha256Hex,
} from '../ai/gcm-ai-governance.js';

export const gcmAiRouter = Router();
registerDocAndDoubtRoutes(gcmAiRouter);

// Overview dashboard for the 7 GCM-AI milestones
gcmAiRouter.get('/overview', (_req, res) => {
  try {
    const lessons = db.prepare('SELECT * FROM teaching_lessons ORDER BY created_at DESC LIMIT 50').all();
    const facts = listCanonicalFactsWithRenderings();
    const bundles = db.prepare(
      'SELECT bundle_version, notes, snapshot_sha256, status, published_by, published_at FROM knowledge_bundles ORDER BY published_at DESC LIMIT 20'
    ).all();
    const activeBundle = getActiveKnowledgeBundle();
    const catalog = db.prepare('SELECT * FROM approved_pricing_catalog ORDER BY sku ASC').all();
    const recentQuotes = db.prepare('SELECT * FROM quote_provenance ORDER BY created_at DESC LIMIT 15').all();
    const callAudits = db.prepare(
      `SELECT s.*, count(t.id) as turn_count, max(t.end_ms) as duration_ms
       FROM call_audit_sessions s
       JOIN call_audit_turns t ON s.session_id = t.session_id
       GROUP BY s.session_id
       HAVING turn_count > 0
       ORDER BY s.created_at DESC LIMIT 25`
    ).all();
    const reviewClips = db.prepare('SELECT * FROM translated_review_clips ORDER BY created_at DESC LIMIT 15').all();
    const regressionRuns = db.prepare('SELECT * FROM regression_runs ORDER BY created_at DESC LIMIT 10').all();
    const gateStatus = getActiveDeploymentGate();

    res.json({
      success: true,
      modelfile: GCM_AI_MODELFILE_CONFIG,
      glossary: TELUGU_PRONUNCIATION_GLOSSARY,
      activeBundle,
      gateStatus,
      stats: {
        lessonsTotal: lessons.length,
        lessonsApproved: lessons.filter((l: any) => l.status === 'approved').length,
        factsTotal: facts.length,
        bundlesTotal: bundles.length,
        catalogSkus: catalog.length,
        quotesProvenance: recentQuotes.length,
        callAuditsTotal: callAudits.length,
        reviewClipsTotal: reviewClips.length,
      },
      lessons,
      facts,
      bundles,
      catalog,
      recentQuotes,
      callAudits,
      reviewClips,
      regressionRuns,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Milestone 1: Teaching Studio
gcmAiRouter.post('/lessons', (req, res) => {
  try {
    const { title, author, language, audio_filename, audio_base64, asr_transcript, corrected_transcript, extracted_rules } = req.body || {};
    if (!title || !corrected_transcript) {
      return res.status(400).json({ success: false, error: 'title and corrected_transcript are required' });
    }
    const lesson = createTeachingLesson({
      title,
      author,
      language,
      audio_filename,
      audio_base64,
      asr_transcript,
      corrected_transcript,
      extracted_rules,
    });
    res.json({ success: true, lesson });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.post('/lessons/:id/review', (req, res) => {
  try {
    const { status, reviewed_by } = req.body || {};
    if (status !== 'approved' && status !== 'rejected') {
      return res.status(400).json({ success: false, error: 'status must be approved or rejected' });
    }
    const lesson = reviewTeachingLesson(req.params.id, status, reviewed_by || 'Owner');
    res.json({ success: true, lesson });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Milestone 2: Multilingual Knowledge & Bundles
gcmAiRouter.post('/facts', (req, res) => {
  try {
    const { fact_id, source_lesson_id, category, title, valid_from, valid_until, renderings, reviewed_by } = req.body || {};
    if (!title || !renderings) {
      return res.status(400).json({ success: false, error: 'title and renderings are required' });
    }
    const fact = upsertCanonicalFact({ fact_id, source_lesson_id, category, title, valid_from, valid_until, renderings, reviewed_by });
    res.json({ success: true, fact });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.post('/bundles/publish', (req, res) => {
  try {
    const { published_by, notes } = req.body || {};
    const bundle = publishKnowledgeBundle(published_by || 'Owner', notes || '');
    res.json({ success: true, bundle });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.post('/bundles/rollback', (req, res) => {
  try {
    const { bundle_version } = req.body || {};
    if (!bundle_version) return res.status(400).json({ success: false, error: 'bundle_version is required' });
    const bundle = rollbackKnowledgeBundle(bundle_version);
    res.json({ success: true, bundle });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Milestone 3: Deterministic Pricing Catalog & Quotes
gcmAiRouter.post('/catalog', (req, res) => {
  try {
    const b = req.body || {};
    if (!b.sku || !b.product_name || !b.unit_rate_paise) {
      return res.status(400).json({ success: false, error: 'sku, product_name, unit_rate_paise required' });
    }
    db.prepare(
      `INSERT INTO approved_pricing_catalog
       (sku, product_name, unit, region, min_charge_paise, unit_rate_paise, installation_rate_paise, gst_pct, max_discount_pct, valid_from, valid_until, status, approved_by, catalog_version)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(sku) DO UPDATE SET
         product_name = excluded.product_name,
         unit = excluded.unit,
         region = excluded.region,
         min_charge_paise = excluded.min_charge_paise,
         unit_rate_paise = excluded.unit_rate_paise,
         installation_rate_paise = excluded.installation_rate_paise,
         gst_pct = excluded.gst_pct,
         max_discount_pct = excluded.max_discount_pct,
         valid_from = excluded.valid_from,
         valid_until = excluded.valid_until,
         status = excluded.status,
         updated_at = CURRENT_TIMESTAMP`
    ).run(
      String(b.sku).trim().toUpperCase(),
      String(b.product_name).trim(),
      b.unit || 'sqft',
      (b.region || 'ALL').toUpperCase(),
      Number(b.min_charge_paise || 0),
      Number(b.unit_rate_paise),
      Number(b.installation_rate_paise || 0),
      Number(b.gst_pct ?? 18),
      Number(b.max_discount_pct ?? 4),
      b.valid_from || '2026-01-01',
      b.valid_until || '2027-12-31',
      b.status || 'active',
      b.approved_by || 'Owner',
      b.catalog_version || 'CAT-2026.1'
    );
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.post('/quote', (req, res) => {
  try {
    const body = { ...(req.body || {}) };
    if (!body.product_id && body.product) {
      const term = '%' + String(body.product).trim() + '%';
      const rateRow = db.prepare(
        'SELECT * FROM customer_negotiation_rates WHERE product_name LIKE ? OR category LIKE ? ORDER BY id ASC LIMIT 1'
      ).get(term, term) as any;
      if (rateRow) {
        const sft = Number(body.sft || body.area_sft || 100);
        const withInstall = body.installation !== false;
        const baseRate = Number(rateRow.max_rate_inr || 24);
        const ratePerSft = withInstall ? baseRate : Math.max(10, Math.round(baseRate * 0.75));
        const subtotal = Math.round(sft * ratePerSft);
        const gst = Math.round(subtotal * 0.18);
        const total = subtotal + gst;
        return res.json({
          success: true,
          quote: {
            product: rateRow.product_name,
            sft,
            ratePerSft,
            subtotal,
            gst,
            total,
            grandTotal: total,
            summary: rateRow.product_name + " (" + (withInstall ? "Supply + Install" : "Supply Only") + ") • " + sft + " SFT @ ₹" + ratePerSft + "/SFT + 18% GST",
          },
        });
      }
    }
    const quote = calculateDeterministicQuote(body);
    res.json({ success: true, quote });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Milestone 4: Timestamped Call Audit
gcmAiRouter.post('/call-audits', (req, res) => {
  try {
    const { phone, direction, model_version, consent_recorded, retention_days, turns } = req.body || {};
    if (!phone) return res.status(400).json({ success: false, error: 'phone is required' });
    const sessionId = `AUD-${Date.now()}`;
    const bundle = getActiveKnowledgeBundle();
    const audioHash = sha256Hex(`${sessionId}:${phone}`);
    db.prepare(
      `INSERT INTO call_audit_sessions
       (session_id, phone, direction, started_utc, model_version, bundle_version, source_audio_sha256, consent_recorded, retention_days, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'recorded')`
    ).run(
      sessionId,
      String(phone).trim(),
      direction || 'inbound',
      new Date().toISOString(),
      model_version || GCM_AI_MODELFILE_CONFIG.modelName,
      bundle?.bundle_version || 'v1.0.0',
      audioHash,
      consent_recorded === false ? 0 : 1,
      Number(retention_days || 90)
    );
    if (Array.isArray(turns)) {
      const insTurn = db.prepare(
        `INSERT INTO call_audit_turns (id, session_id, channel, start_ms, end_ms, transcript, issue_span_flag, reviewer_note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );
      turns.forEach((t: any, idx: number) => {
        insTurn.run(
          `${sessionId}-T${idx + 1}`,
          sessionId,
          t.channel || 'customer',
          Number(t.start_ms || 0),
          Number(t.end_ms || 0),
          String(t.transcript || ''),
          t.issue_span_flag ? 1 : 0,
          t.reviewer_note || ''
        );
      });
    }
    res.json({ success: true, session_id: sessionId });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.get('/call-audits/:id', (req, res) => {
  try {
    const session = db.prepare('SELECT * FROM call_audit_sessions WHERE session_id = ?').get(req.params.id);
    if (!session) return res.status(404).json({ success: false, error: 'Session not found' });
    const turns = db.prepare('SELECT * FROM call_audit_turns WHERE session_id = ? ORDER BY start_ms ASC').all(req.params.id);
    res.json({ success: true, session, turns });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Milestone 5: Translated Review Clips
gcmAiRouter.post('/review-clips', (req, res) => {
  try {
    const b = req.body || {};
    if (!b.original_transcript || !b.telugu_translation || !b.english_translation) {
      return res.status(400).json({ success: false, error: 'original_transcript, telugu_translation, english_translation are required' });
    }
    const clipId = `CLIP-${Date.now()}`;
    db.prepare(
      `INSERT INTO translated_review_clips
       (clip_id, session_id, start_ms, end_ms, source_language, source_audio_sha256, original_transcript, telugu_translation, english_translation, uncertain_flag, linked_lesson_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      clipId,
      b.session_id || 'AUD-MANUAL',
      Number(b.start_ms || 0),
      Number(b.end_ms || 4500),
      b.source_language || 'ta',
      sha256Hex(b.original_transcript),
      b.original_transcript.trim(),
      b.telugu_translation.trim(),
      b.english_translation.trim(),
      b.uncertain_flag ? 1 : 0,
      b.linked_lesson_id || null
    );
    res.json({ success: true, clip_id: clipId });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Milestone 6: Regression Suite
gcmAiRouter.post('/regression/run', (req, res) => {
  try {
    const result = runGcmAiRegressionSuite((req.body && req.body.triggered_by) || 'Admin');
    res.json({ success: true, result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Milestone 7: Deployment Gate & Emergency Stop
gcmAiRouter.post('/deployment-gate/approve', (req, res) => {
  try {
    const { approved_by, regression_run_id, live_calls_enabled, expires_days, notes } = req.body || {};
    if (!regression_run_id) {
      return res.status(400).json({ success: false, error: 'regression_run_id is required' });
    }
    const status = approveDeploymentGate({
      approved_by: approved_by || 'Owner',
      regression_run_id,
      live_calls_enabled: Boolean(live_calls_enabled),
      expires_days: Number(expires_days || 14),
      notes,
    });
    res.json({ success: true, ...status });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

gcmAiRouter.post('/deployment-gate/emergency-stop', (req, res) => {
  try {
    const enabled = Boolean(req.body?.enabled);
    const status = setEmergencyStop(enabled, req.body?.actor || 'Owner');
    res.json({ success: true, ...status });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Guardrail + Conversation Turn Preview (Glossary + Price Filter + Disambiguation + Turn Classifier)
gcmAiRouter.post('/guardrail/preview', (req, res) => {
  try {
    const { text, has_approved_quote } = req.body || {};
    const raw = String(text || '');
    const priceCheck = applyDefenseInDepthPriceFilter(raw, Boolean(has_approved_quote));
    const normalized = normalizeTeluguPronunciation(priceCheck.filteredText);
    const disambiguation = disambiguateProductDescription(raw);
    const turn = classifyCustomerTurn(raw);
    res.json({
      success: true,
      input: text,
      price_blocked: priceCheck.blocked,
      block_reason: priceCheck.reason || null,
      normalized_output: normalized,
      disambiguation,
      turn,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Interactive Practice Chat Simulator (Isolated from live customer traffic)
gcmAiRouter.post('/practice-chat', (req, res) => {
  try {
    const result = simulateGcmAiPracticeTurn(req.body || {});
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Self-Hosted Asterisk PBX & AudioSocket Voice Bridge Status
gcmAiRouter.get('/voice-bridge-status', async (_req, res) => {
  try {
    const r = await fetch('http://127.0.0.1:9093/status');
    const data = await r.json();
    res.json({
      success: true,
      sip_host: '187.127.159.28:5060',
      sip_ws: '187.127.159.28:8088',
      goip_user: 'gcm_goip',
      ...data,
    });
  } catch (err: any) {
    res.json({ success: false, ok: false, error: err?.message || 'Voice bridge offline' });
  }
});

// Live Customer Negotiation Rates (Max / Min / Bulk) synced directly to AI Voice & Chat
gcmAiRouter.get('/negotiation-rates', (_req, res) => {
  try {
    const rows = db
      .prepare('SELECT * FROM customer_negotiation_rates ORDER BY id ASC')
      .all();
    res.json({ success: true, rates: rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

gcmAiRouter.put('/negotiation-rates/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    const { max_rate_inr, min_rate_inr, bulk_sft_threshold, bulk_rate_inr, notes } = req.body || {};
    db.prepare(
      `UPDATE customer_negotiation_rates
       SET max_rate_inr = COALESCE(?, max_rate_inr),
           min_rate_inr = COALESCE(?, min_rate_inr),
           bulk_sft_threshold = COALESCE(?, bulk_sft_threshold),
           bulk_rate_inr = COALESCE(?, bulk_rate_inr),
           notes = COALESCE(?, notes)
       WHERE id = ?`
    ).run(
      max_rate_inr != null ? Number(max_rate_inr) : null,
      min_rate_inr != null ? Number(min_rate_inr) : null,
      bulk_sft_threshold != null ? Number(bulk_sft_threshold) : null,
      bulk_rate_inr != null ? Number(bulk_rate_inr) : null,
      notes != null ? String(notes) : null,
      id
    );
    const updated = db.prepare('SELECT * FROM customer_negotiation_rates WHERE id = ?').get(id);
    res.json({ success: true, rate: updated });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err?.message });
  }
});

// Stream call recording WAV for Call Audit Timeline
gcmAiRouter.get('/call-audits/:id/audio', (req, res) => {
  try {
    const session = db.prepare('SELECT source_audio_sha256 FROM call_audit_sessions WHERE session_id = ?').get(req.params.id) as any;
    const fname = path.basename(String(session?.source_audio_sha256 || ''));
    if (!fname || !fname.endsWith('.wav')) {
      return res.status(404).json({ success: false, error: 'Recording not found for this session' });
    }
    const fullPath = path.join('/var/www/chatgcm.in/data/recordings', fname);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ success: false, error: 'WAV file missing on disk' });
    }
    res.setHeader('Content-Type', 'audio/wav');
    fs.createReadStream(fullPath).pipe(res);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

// Interactive Face-to-Face AI Coaching Studio (Owner <-> Senior Sales Agent Lalitha)
// Continuous Voice Dictation -> High-Accuracy Gemini Audio Transcription (supports 5+ min audio)
// ── Payment Credit Listener & WhatsApp Screenshot UTR Verification ──────────
db.exec(`
  CREATE TABLE IF NOT EXISTS payment_credits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_app TEXT NOT NULL,
    package_name TEXT DEFAULT '',
    amount_inr REAL DEFAULT 0,
    utr TEXT DEFAULT '',
    sender_info TEXT DEFAULT '',
    raw_text TEXT NOT NULL,
    device_id TEXT DEFAULT 'android_owner',
    received_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS payment_verifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_phone TEXT DEFAULT '',
    customer_name TEXT DEFAULT '',
    extracted_amount REAL DEFAULT 0,
    extracted_utr TEXT DEFAULT '',
    payment_app TEXT DEFAULT '',
    screenshot_status TEXT DEFAULT '',
    match_status TEXT DEFAULT 'PENDING_CREDIT',
    matched_credit_id INTEGER DEFAULT NULL,
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now'))
  );
`);

function parsePaymentFields(rawText: string) {
  const amtMatch = rawText.match(/(?:rs\.?|inr|₹)\s*([0-9,]+(?:\.[0-9]{1,2})?)/i)
    || rawText.match(/credited\s+(?:by|with)?\s*(?:rs\.?|inr|₹)?\s*([0-9,]+(?:\.[0-9]{1,2})?)/i);
  const amount = amtMatch ? parseFloat(amtMatch[1].replace(/,/g, '')) || 0 : 0;
  const utrMatch = rawText.match(/(?:utr|ref(?:\s*no)?|txn|upi\s*ref|rrn)[:\s#-]*([0-9]{10,16})/i)
    || rawText.match(/\b([0-9]{12})\b/);
  const utr = utrMatch ? utrMatch[1] : '';
  return { amount, utr };
}

function tryMatchCredit(amount: number, utr: string) {
  if (utr) {
    const byUtr = db.prepare(
      "SELECT * FROM payment_credits WHERE utr = ? ORDER BY id DESC LIMIT 1"
    ).get(utr) as any;
    if (byUtr) {
      if (amount > 0 && byUtr.amount_inr > 0 && Math.abs(byUtr.amount_inr - amount) > 1) {
        return { match_status: 'AMOUNT_MISMATCH', credit: byUtr };
      }
      return { match_status: 'VERIFIED_CREDITED', credit: byUtr };
    }
  }
  if (amount > 0) {
    const byAmt = db.prepare(
      "SELECT * FROM payment_credits WHERE ABS(amount_inr - ?) < 1 AND received_at >= datetime('now', '-24 hours') ORDER BY id DESC LIMIT 1"
    ).get(amount) as any;
    if (byAmt) {
      return { match_status: 'AMOUNT_MATCH_NEEDS_UTR_CHECK', credit: byAmt };
    }
  }
  return { match_status: 'PENDING_CREDIT', credit: null };
}

gcmAiRouter.post('/payment-credits', (req, res) => {
  try {
    const { source_app = 'UPI/Bank', package_name = '', raw_text = '', amount_inr, utr, sender_info = '', device_id = 'android_owner' } = req.body || {};
    if (!raw_text || typeof raw_text !== 'string') {
      return res.status(400).json({ success: false, error: 'raw_text is required' });
    }
    const parsed = parsePaymentFields(raw_text);
    const finalAmt = typeof amount_inr === 'number' && amount_inr > 0 ? amount_inr : parsed.amount;
    const finalUtr = (typeof utr === 'string' && utr.trim()) ? utr.trim() : parsed.utr;

    if (finalUtr) {
      const dup = db.prepare('SELECT id FROM payment_credits WHERE utr = ? AND raw_text = ? LIMIT 1').get(finalUtr, raw_text) as any;
      if (dup) return res.json({ success: true, duplicate: true, id: dup.id });
    }

    const info = db.prepare(
      'INSERT INTO payment_credits (source_app, package_name, amount_inr, utr, sender_info, raw_text, device_id) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(String(source_app), String(package_name), finalAmt, finalUtr, String(sender_info), raw_text, String(device_id));

    // Auto-reconcile any pending WhatsApp payment verifications
    if (finalUtr) {
      db.prepare(
        "UPDATE payment_verifications SET match_status = 'VERIFIED_CREDITED', matched_credit_id = ?, notes = 'Auto-matched by UTR from phone notification' WHERE extracted_utr = ? AND match_status != 'VERIFIED_CREDITED'"
      ).run(info.lastInsertRowid, finalUtr);
    }

    res.json({ success: true, id: info.lastInsertRowid, amount_inr: finalAmt, utr: finalUtr });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

gcmAiRouter.get('/payment-verifications', (_req, res) => {
  try {
    const credits = db.prepare('SELECT * FROM payment_credits ORDER BY id DESC LIMIT 40').all();
    const verifications = db.prepare('SELECT * FROM payment_verifications ORDER BY id DESC LIMIT 40').all();
    res.json({ success: true, credits, verifications });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

gcmAiRouter.post('/verify-payment-screenshot', async (req, res) => {
  try {
    const { customer_phone = '', customer_name = '', imageBase64 = '', mimeType = 'image/jpeg', utr = '', amount = 0 } = req.body || {};
    let exAmount = Number(amount) || 0;
    let exUtr = String(utr || '').trim();
    let paymentApp = '';
    let ssStatus = 'Manual Check';

    if (imageBase64) {
      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) return res.status(500).json({ success: false, error: 'GEMINI_API_KEY not configured' });

      const ocrPrompt = `Extract payment details from this Indian UPI/Bank payment screenshot. Return ONLY valid JSON:
{"amount": number, "utr": "12-digit UTR or UPI Ref No string or empty", "app": "PhonePe|GPay|Paytm|BHIM|YONO SBI|Other", "status": "SUCCESS|PENDING|FAILED|UNKNOWN", "receiver": "receiver name or UPI if visible"}`;

      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: ocrPrompt }, { inlineData: { mimeType, data: imageBase64 } }] }],
            generationConfig: { temperature: 0.1, maxOutputTokens: 400 },
          }),
        }
      );
      const data = (await resp.json()) as any;
      const txt = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || '').join('') || '';
      const jsonMatch = txt.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[0]);
          if (parsed.amount) exAmount = Number(parsed.amount) || exAmount;
          if (parsed.utr) exUtr = String(parsed.utr).replace(/\s+/g, '');
          if (parsed.app) paymentApp = String(parsed.app);
          if (parsed.status) ssStatus = String(parsed.status);
        } catch {}
      }
    }

    const match = tryMatchCredit(exAmount, exUtr);
    const ins = db.prepare(
      'INSERT INTO payment_verifications (customer_phone, customer_name, extracted_amount, extracted_utr, payment_app, screenshot_status, match_status, matched_credit_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      String(customer_phone),
      String(customer_name),
      exAmount,
      exUtr,
      paymentApp,
      ssStatus,
      match.match_status,
      match.credit ? match.credit.id : null
    );

    res.json({
      success: true,
      id: ins.lastInsertRowid,
      extracted_amount: exAmount,
      extracted_utr: exUtr,
      payment_app: paymentApp,
      screenshot_status: ssStatus,
      match_status: match.match_status,
      matched_credit: match.credit || null,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});


async function callGeminiWithRetry(apiKey: string, bodyObj: any): Promise<any> {
  const models = [
    'gemini-3.5-flash-lite',
    'gemini-3-flash-preview',
    'gemini-flash-latest',
    'gemini-2.5-flash',
  ];
  let lastData: any = null;
  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(bodyObj),
        }
      );
      const data = (await resp.json()) as any;
      lastData = data;
      const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || '').join('').trim();
      if (resp.ok && text) {
        return { ok: true, model, data, text };
      }
      console.warn(`⚠️ [Gemini Retry] ${model} failed (${resp.status}):`, data?.error?.message || 'empty');
    } catch (e: any) {
      console.warn(`⚠️ [Gemini Retry] ${model} network error:`, e?.message);
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return { ok: false, data: lastData, text: '' };
}


// ── Persistent AI Training Chat Logs & Follow-Up / Blacklist Support ─────────
db.exec(`
  CREATE TABLE IF NOT EXISTS coach_chat_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    role TEXT NOT NULL,
    message TEXT NOT NULL,
    suggested_title TEXT DEFAULT '',
    suggested_rule TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS follow_up_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_phone TEXT DEFAULT '',
    customer_name TEXT DEFAULT '',
    task_type TEXT DEFAULT 'FOLLOW_UP',
    notes TEXT NOT NULL,
    due_at TEXT DEFAULT '',
    status TEXT DEFAULT 'PENDING',
    created_at TEXT DEFAULT (datetime('now'))
  );
`);
try { db.exec('ALTER TABLE leads ADD COLUMN is_blacklisted INTEGER DEFAULT 0'); } catch {}
try { db.exec("ALTER TABLE coach_chat_logs ADD COLUMN status TEXT DEFAULT 'ACTIVE'"); } catch {}
try { db.exec("ALTER TABLE coach_chat_logs ADD COLUMN topic_title TEXT DEFAULT ''"); } catch {}
try { db.exec("ALTER TABLE coach_chat_logs ADD COLUMN topic_id TEXT DEFAULT 'ACTIVE_TOPIC'"); } catch {}
try { db.exec("ALTER TABLE leads ADD COLUMN blacklist_reason TEXT DEFAULT ''"); } catch {}

gcmAiRouter.get('/coach-logs', (_req, res) => {
  try {
    const logs = db.prepare("SELECT * FROM coach_chat_logs WHERE COALESCE(status, 'ACTIVE') = 'ACTIVE' ORDER BY id ASC LIMIT 60").all();
    const archived = db.prepare(
      "SELECT topic_id, MAX(topic_title) as topic_title, COUNT(*) as turns, MAX(created_at) as archived_at FROM coach_chat_logs WHERE status = 'ARCHIVED' GROUP BY topic_id ORDER BY MAX(id) DESC LIMIT 40"
    ).all();
    const followUps = db.prepare('SELECT * FROM follow_up_tasks ORDER BY id DESC LIMIT 30').all();
    res.json({ success: true, logs, archived, followUps });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

gcmAiRouter.post('/coach-logs/archive', (req, res) => {
  try {
    const title = String(req.body?.topic_title || 'Saved Training Topic').trim();
    const tid = 'TOPIC-' + Date.now();
    db.prepare(
      "UPDATE coach_chat_logs SET status = 'ARCHIVED', topic_id = ?, topic_title = ? WHERE COALESCE(status, 'ACTIVE') = 'ACTIVE'"
    ).run(tid, title);
    res.json({ success: true, topic_id: tid });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

gcmAiRouter.post('/coach-logs/reopen', (req, res) => {
  try {
    const tid = String(req.body?.topic_id || '');
    if (!tid) return res.status(400).json({ success: false, error: 'topic_id required' });
    // Archive any current active messages first, then reopen requested topic
    db.prepare("UPDATE coach_chat_logs SET status = 'ARCHIVED', topic_id = 'TOPIC-' || strftime('%s','now') WHERE COALESCE(status, 'ACTIVE') = 'ACTIVE'").run();
    db.prepare("UPDATE coach_chat_logs SET status = 'ACTIVE' WHERE topic_id = ?").run(tid);
    const logs = db.prepare("SELECT * FROM coach_chat_logs WHERE status = 'ACTIVE' ORDER BY id ASC").all();
    res.json({ success: true, logs });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

gcmAiRouter.post('/follow-ups', (req, res) => {
  try {
    const { customer_phone = '', customer_name = '', task_type = 'FOLLOW_UP', notes = '', due_at = '' } = req.body || {};
    if (!notes) return res.status(400).json({ success: false, error: 'notes is required' });
    const info = db.prepare(
      'INSERT INTO follow_up_tasks (customer_phone, customer_name, task_type, notes, due_at) VALUES (?, ?, ?, ?, ?)'
    ).run(String(customer_phone), String(customer_name), String(task_type), String(notes), String(due_at));
    res.json({ success: true, id: info.lastInsertRowid });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

gcmAiRouter.post('/leads-blacklist', (req, res) => {
  try {
    const { phone = '', lead_id = '', blacklisted = true, reason = '' } = req.body || {};
    const flag = blacklisted ? 1 : 0;
    if (lead_id) {
      db.prepare('UPDATE leads SET is_blacklisted = ?, blacklist_reason = ? WHERE id = ?').run(flag, String(reason), String(lead_id));
    } else if (phone) {
      const clean = String(phone).replace(/\D/g, '').slice(-10);
      db.prepare('UPDATE leads SET is_blacklisted = ?, blacklist_reason = ? WHERE phone LIKE ? OR whatsapp_number LIKE ?')
        .run(flag, String(reason), `%${clean}%`, `%${clean}%`);
    } else {
      return res.status(400).json({ success: false, error: 'lead_id or phone required' });
    }
    res.json({ success: true, blacklisted: Boolean(flag) });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});


// ── 24-Agent Regional Roster (6 Languages x 4 Agents = 24: 2F + 2M each) ──────
db.exec(`
  CREATE TABLE IF NOT EXISTS regional_agents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    language TEXT NOT NULL,
    gender TEXT NOT NULL,
    role_mode TEXT DEFAULT 'Note-Taker',
    is_lead INTEGER DEFAULT 0,
    calls_handled INTEGER DEFAULT 0,
    last_lead_note TEXT DEFAULT '',
    updated_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS agent_call_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    agent_name TEXT NOT NULL,
    note_taker_name TEXT DEFAULT '',
    language TEXT DEFAULT 'te',
    customer_phone TEXT DEFAULT '',
    customer_name TEXT DEFAULT '',
    specs_requested TEXT DEFAULT '',
    measurements_given TEXT DEFAULT '',
    measurements_adjusted TEXT DEFAULT '',
    important_points TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );
`);

const SEED_24_AGENTS: Array<[string, string, string, string, number]> = [
  // Telugu (4: 2F, 2M)
  ['Lalitha Devi', 'te', 'Female', 'Active Caller', 1],
  ['Padma Priya', 'te', 'Female', 'Note-Taker', 0],
  ['Srinivasulu', 'te', 'Male', 'Active Caller', 0],
  ['Ramesh Babu', 'te', 'Male', 'Note-Taker', 0],
  // Indian English (4: 2F, 2M — Indian names only)
  ['Ananya Sharma', 'en', 'Female', 'Active Caller', 1],
  ['Meghana Kulkarni', 'en', 'Female', 'Note-Taker', 0],
  ['Rohan Kulkarni', 'en', 'Male', 'Active Caller', 0],
  ['Aditya Joshi', 'en', 'Male', 'Note-Taker', 0],
  // Hindi (4: 2F, 2M)
  ['Priya Tiwari', 'hi', 'Female', 'Active Caller', 1],
  ['Neha Gupta', 'hi', 'Female', 'Note-Taker', 0],
  ['Rahul Sharma', 'hi', 'Male', 'Active Caller', 0],
  ['Amit Verma', 'hi', 'Male', 'Note-Taker', 0],
  // Tamil (4: 2F, 2M)
  ['Nandini Sundaram', 'ta', 'Female', 'Active Caller', 1],
  ['Keerthana Subramanian', 'ta', 'Female', 'Note-Taker', 0],
  ['Aravind Krishnan', 'ta', 'Male', 'Active Caller', 0],
  ['Karthikeyan Natarajan', 'ta', 'Male', 'Note-Taker', 0],
  // Kannada (4: 2F, 2M)
  ['Sahana Gowda', 'kn', 'Female', 'Active Caller', 1],
  ['Rashmi Hegde', 'kn', 'Female', 'Note-Taker', 0],
  ['Darshan Gowda', 'kn', 'Male', 'Active Caller', 0],
  ['Chetan Kulkarni', 'kn', 'Male', 'Note-Taker', 0],
  // Malayalam (4: 2F, 2M)
  ['Meera Nair', 'ml', 'Female', 'Active Caller', 1],
  ['Lakshmi Menon', 'ml', 'Female', 'Note-Taker', 0],
  ['Arun Pillai', 'ml', 'Male', 'Active Caller', 0],
  ['Nithin Varghese', 'ml', 'Male', 'Note-Taker', 0],
];

const existingAgCount = (db.prepare('SELECT COUNT(*) as c FROM regional_agents').get() as any)?.c || 0;
if (existingAgCount !== 24) {
  db.exec('DELETE FROM regional_agents');
  const insAg = db.prepare(
    'INSERT INTO regional_agents (name, language, gender, role_mode, is_lead) VALUES (?, ?, ?, ?, ?)'
  );
  for (const [nm, lg, gd, rm, ld] of SEED_24_AGENTS) {
    insAg.run(nm, lg, gd, rm, ld);
  }
}

gcmAiRouter.get('/call-notes', (_req, res) => {
  try {
    const notes = db.prepare('SELECT * FROM agent_call_notes ORDER BY id DESC LIMIT 50').all();
    res.json({ success: true, notes });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

gcmAiRouter.post('/call-notes', (req, res) => {
  try {
    const {
      agent_name = 'Lalitha Devi',
      note_taker_name = 'Padma Priya',
      language = 'te',
      customer_phone = '',
      customer_name = '',
      specs_requested = '',
      measurements_given = '',
      measurements_adjusted = '',
      important_points = '',
    } = req.body || {};
    if (!important_points) return res.status(400).json({ success: false, error: 'important_points required' });
    const info = db.prepare(
      `INSERT INTO agent_call_notes
       (agent_name, note_taker_name, language, customer_phone, customer_name, specs_requested, measurements_given, measurements_adjusted, important_points)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      String(agent_name), String(note_taker_name), String(language),
      String(customer_phone), String(customer_name), String(specs_requested),
      String(measurements_given), String(measurements_adjusted), String(important_points)
    );
    res.json({ success: true, id: info.lastInsertRowid });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

gcmAiRouter.get('/regional-agents', (_req, res) => {
  try {
    const agents = db.prepare('SELECT * FROM regional_agents ORDER BY language, is_lead DESC, id ASC').all();
    res.json({ success: true, total: agents.length, agents });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});


// ── IndiaMART CRM Pull API & Outbound Queue (SAFE STANDBY MODE BY DEFAULT) ──
db.exec(`
  CREATE TABLE IF NOT EXISTS indiamart_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    crm_key TEXT DEFAULT '',
    auto_sync_enabled INTEGER DEFAULT 0,
    auto_whatsapp INTEGER DEFAULT 0,
    auto_call INTEGER DEFAULT 0,
    last_sync_at TEXT DEFAULT '',
    last_status TEXT DEFAULT 'Standby (Not Linked)'
  );
  INSERT OR IGNORE INTO indiamart_settings (id) VALUES (1);
  CREATE TABLE IF NOT EXISTS indiamart_leads_queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    query_id TEXT UNIQUE,
    sender_name TEXT DEFAULT '',
    sender_mobile TEXT DEFAULT '',
    sender_city TEXT DEFAULT '',
    product_name TEXT DEFAULT '',
    subject TEXT DEFAULT '',
    message TEXT DEFAULT '',
    whatsapp_status TEXT DEFAULT 'STANDBY',
    call_status TEXT DEFAULT 'STANDBY',
    created_at TEXT DEFAULT (datetime('now'))
  );
`);

gcmAiRouter.get('/indiamart/config', (_req, res) => {
  try {
    const cfg = db.prepare('SELECT * FROM indiamart_settings WHERE id = 1').get() as any;
    const leads = db.prepare('SELECT * FROM indiamart_leads_queue ORDER BY id DESC LIMIT 50').all();
    const rawKey = String(cfg?.crm_key || '');
    const maskedKey = rawKey.length > 6 ? `${rawKey.slice(0, 3)}***${rawKey.slice(-3)}` : (rawKey ? '***' : '');
    res.json({
      success: true,
      config: {
        has_key: rawKey.length > 0,
        masked_key: maskedKey,
        auto_sync_enabled: Boolean(cfg?.auto_sync_enabled),
        auto_whatsapp: Boolean(cfg?.auto_whatsapp),
        auto_call: Boolean(cfg?.auto_call),
        last_sync_at: cfg?.last_sync_at || '',
        last_status: cfg?.last_status || 'Standby',
      },
      leads,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

gcmAiRouter.post('/indiamart/config', (req, res) => {
  try {
    const { crm_key, auto_sync_enabled = false, auto_whatsapp = false, auto_call = false } = req.body || {};
    const cur = db.prepare('SELECT crm_key FROM indiamart_settings WHERE id = 1').get() as any;
    const nextKey = typeof crm_key === 'string' && crm_key.trim() ? crm_key.trim() : (cur?.crm_key || '');
    const statusText = nextKey
      ? (auto_sync_enabled ? 'Configured (Active)' : 'Configured (Safe Standby)')
      : 'Standby (Not Linked)';
    db.prepare(
      'UPDATE indiamart_settings SET crm_key = ?, auto_sync_enabled = ?, auto_whatsapp = ?, auto_call = ?, last_status = ? WHERE id = 1'
    ).run(nextKey, auto_sync_enabled ? 1 : 0, auto_whatsapp ? 1 : 0, auto_call ? 1 : 0, statusText);
    res.json({ success: true, status: statusText });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

gcmAiRouter.post('/indiamart/sync-now', async (_req, res) => {
  try {
    const cfg = db.prepare('SELECT * FROM indiamart_settings WHERE id = 1').get() as any;
    const key = String(cfg?.crm_key || '').trim();
    if (!key) {
      return res.status(400).json({ success: false, error: 'IndiaMART CRM Key is not configured yet (Standby Mode).' });
    }
    const url = `https://mapi.indiamart.com/wservce/crm/crmListing/v2/?glusr_crm_key=${encodeURIComponent(key)}`;
    const r = await fetch(url);
    const data = (await r.json()) as any;
    const rows = Array.isArray(data?.RESPONSE) ? data.RESPONSE : [];
    let added = 0;
    const ins = db.prepare(
      'INSERT OR IGNORE INTO indiamart_leads_queue (query_id, sender_name, sender_mobile, sender_city, product_name, subject, message) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const row of rows) {
      const qid = String(row.UNIQUE_QUERY_ID || row.QUERY_ID || `${row.SENDER_MOBILE}_${row.QUERY_TIME}`);
      const info = ins.run(
        qid,
        String(row.SENDER_NAME || ''),
        String(row.SENDER_MOBILE || ''),
        String(row.SENDER_CITY || ''),
        String(row.QUERY_PRODUCT_NAME || ''),
        String(row.SUBJECT || ''),
        String(row.QUERY_MESSAGE || '')
      );
      if (info.changes > 0) added += 1;
    }
    db.prepare("UPDATE indiamart_settings SET last_sync_at = datetime('now'), last_status = ? WHERE id = 1")
      .run(`Synced ${rows.length} rows (${added} new)`);
    res.json({ success: true, fetched: rows.length, added });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});


function pcm16ToWav(pcm: Buffer, sampleRate = 24000, channels = 1): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = sampleRate * channels * 2;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(channels * 2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

// Unified Phone-Call Voice (Gemini Aoede TTS) for Website & Mobile App Training/Testing
gcmAiRouter.post('/tts', async (req, res) => {
  try {
    const rawText = String(req.body?.text || '');
    const cleanText = rawText
      .replace(/[*_#`]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 2500);
    if (!cleanText) return res.status(400).json({ success: false, error: 'text required' });

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) return res.status(500).json({ success: false, error: 'GEMINI_API_KEY missing' });

    const voiceName = String(req.body?.voice || 'Aoede');
    const ttsModels = ['gemini-2.5-flash-preview-tts', 'gemini-2.5-pro-preview-tts'];
    let b64 = '';
    let lastErr = '';
    for (const tm of ttsModels) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const resp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${tm}:generateContent?key=${encodeURIComponent(apiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ role: 'user', parts: [{ text: `Read this naturally and warmly as a phone conversation: ${cleanText}` }] }],
                generationConfig: {
                  responseModalities: ['AUDIO'],
                  speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
                },
              }),
            }
          );
          const data = (await resp.json()) as any;
          b64 = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || '';
          if (b64) break;
          lastErr = data?.error?.message || 'Empty TTS';
        } catch (e: any) {
          lastErr = e?.message || 'TTS fetch error';
        }
        await new Promise((r) => setTimeout(r, 400));
      }
      if (b64) break;
    }
    if (!b64) {
      // Fallback to local unlimited chatgcm-voice-engine (port 9094) when Gemini TTS daily free-tier quota is reached
    try {
      const veUrl = process.env.VOICE_ENGINE_URL || 'http://127.0.0.1:9094';
      const hasTe = /[\u0C00-\u0C7F]/.test(cleanText);
      const veResp = await fetch(`${veUrl}/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: cleanText, language: hasTe ? 'te' : 'en' }),
      });
      if (veResp.ok) {
        const ab = Buffer.from(await veResp.arrayBuffer());
        if (ab.length > 100) {
          res.setHeader('Content-Type', 'audio/wav');
          res.setHeader('Content-Length', String(ab.length));
          res.setHeader('X-TTS-Engine', 'local-voice-engine');
          return res.send(ab);
        }
      }
    } catch {}
    return res.status(502).json({ success: false, error: lastErr || 'TTS generation failed' });
    }
    const pcm = Buffer.from(b64, 'base64');
    const wav = pcm16ToWav(pcm, 24000, 1);
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Content-Length', String(wav.length));
    res.send(wav);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

gcmAiRouter.post('/transcribe-audio', async (req, res) => {
  try {
    const { audioBase64, mimeType = 'audio/mp4', languageHint = 'te-IN' } = req.body || {};
    if (!audioBase64 || typeof audioBase64 !== 'string') {
      return res.status(400).json({ success: false, error: 'audioBase64 is required' });
    }
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return res.status(500).json({ success: false, error: 'GEMINI_API_KEY not configured' });
    }

    const prompt = `Transcribe the user's spoken audio accurately word-for-word.
STRICT SCRIPT RULES (CRITICAL — NEVER ROMANIZE):
- If the speaker speaks Telugu, you MUST write all Telugu words in NATIVE TELUGU UNICODE SCRIPT (తెలుగు లిపి — e.g., "అయితే నేను చెప్పేది ఏంటంటే..."). NEVER write Telugu words in English/Latin letters (NEVER output "ayithe nenu cheppedi", "meeru randi", etc.)!
- If the speaker speaks Hindi, write Hindi words in Devanagari (हिन्दी), NEVER Hinglish.
- If Tamil, write in தமிழ். If Kannada, write in ಕನ್ನಡ. If Malayalam, write in മലയാളം.
- Keep ONLY genuine English words/numbers/business terms (such as SFT, advance, slot, professionalism, estimation, Balcony Safety Net, RUSSEA, ₹500) in clean English.
- Output ONLY the exact transcribed text with zero commentary, zero markdown, and zero timestamps.`;

    const resGem = await callGeminiWithRetry(apiKey, {
      contents: [
        {
          role: 'user',
          parts: [
            { text: `${prompt} (Hint: ${languageHint})` },
            { inlineData: { mimeType, data: audioBase64 } },
          ],
        },
      ],
      generationConfig: { temperature: 0.1, maxOutputTokens: 8192 },
    });
    const transcript = resGem.text || '';
    if (!transcript) {
      return res.status(502).json({
        success: false,
        error: resGem.data?.error?.message || 'All AI models are temporarily busy. Your recording is safe — click Retry Transcribe.',
      });
    }
    res.json({ success: true, transcript });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Transcription failed' });
  }
});

gcmAiRouter.post('/coach-chat', async (req, res) => {
  try {
    const { message, history = [] } = req.body || {};
    if (!message || typeof message !== 'string') {
      return res.status(400).json({ success: false, error: 'message is required' });
    }
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return res.status(500).json({ success: false, error: 'GEMINI_API_KEY not configured' });
    }

    const rates = db.prepare(
      'SELECT category, product_name, max_rate_inr, min_rate_inr, unit FROM customer_negotiation_rates ORDER BY id ASC'
    ).all() as any[];
    const lessons = db.prepare(
      "SELECT title, corrected_transcript FROM teaching_lessons WHERE status = 'approved' ORDER BY created_at DESC LIMIT 30"
    ).all() as any[];

    const systemPrompt = `You are Lalitha, a 6-7 year experienced senior sales consultant at GCM Enterprises (GCM Safety Nets / RUSSEA / NetsOcean), being trained by the Business Owner.
Detect the Owner's language automatically (Telugu/Tenglish, English, Hindi, Tamil, or Kannada) and reply in that SAME language naturally.

CRITICAL TRAINING WORKFLOW (Follow this exact structure):
1. **What I Understood (నేను అర్థం చేసుకున్నది):** Briefly confirm the new points/answers you understood from the Owner's latest message.
2. **Doubts & Proactive Suggestions (డౌట్లు & సలహాలు):**
   - Ask 1 to 4 practical edge-case doubts together in one turn (numbered 1, 2, 3, 4) if genuinely unclear — never more than 4 doubts in one turn. Also give 1 to 2 concise proactive suggestions (if the Owner approves a suggestion, include it in the Updated Draft Rule!).
   - **WHEN TO STOP ASKING DOUBTS (IMPORTANT):** Once all doubts are resolved (or after up to 5 rounds on the same topic), OR if the Owner says "ఫైనల్ చేయి / ఇంతే / సేవ్ చేద్దాం / finalize / done / no more", **DO NOT ask any more doubts!** Instead, clearly say: "సార్, అన్నీ క్లియర్ అయ్యాయి! ఇదే ఫైనల్ డ్రాఫ్ట్ — ఇప్పుడు మీరు Approve & Save నొక్కి లైవ్ చేయొచ్చు!"
3. **Updated Draft Rule (CUMULATIVE MERGE — NEVER SHRINK!):**
   - You MUST preserve **ALL earlier points** from the previous draft(s) in this conversation on the same topic AND **append/merge** the new answers into a single complete numbered list (e.g., 7 points + 2 new answers = 9 points!). NEVER drop, summarize away, or reduce earlier points!
   - Always output the complete merged draft at the very end in this exact JSON block:
  \`\`\`lesson
  {"title": "Short rule title", "rule_text": "1. Point one... 2. Point two... (ALL points preserved & merged)"}
  \`\`\`

CURRENT APPROVED LESSONS (${lessons.length}):
${lessons.map((l) => `- ${l.title}: ${l.corrected_transcript}`).join('\n')}

LIVE CUSTOMER RATES (${rates.length} rows):
${rates.slice(0, 20).map((r) => `- ${r.category}: ${r.product_name} (Max ₹${r.max_rate_inr} / Min ₹${r.min_rate_inr} per ${r.unit})`).join('\n')}`;

    // ROUND_FORCE_FINALIZE: Pure round-based rules (NO keyword matching from speech!)
    // Rounds 1-2: MUST ask 1-4 doubts + 1-2 suggestions (is_final = false)
    // Rounds 3-4: Ask 1-4 doubts + 1-2 suggestions ONLY if needed, else finalize
    // Round >= 5: Hard stop — MUST finalize (is_final = true)
    const recentUserTurns = (Array.isArray(history) ? history.slice(-10) : []).filter((h: any) => h?.role === 'user').length + 1;
    const forceFinalize = recentUserTurns >= 5;
    const mandatoryDoubts = recentUserTurns <= 2;
    const turnInstruction = forceFinalize
      ? '\n\n[SYSTEM OVERRIDE FOR THIS TURN: This is Round ' + recentUserTurns + ' (Final Round). DO NOT ask any more doubts! Merge ALL points discussed across every round into the complete FINAL Draft Rule and clearly say: "సార్, అన్నీ క్లియర్ అయ్యాయి! ఇదే ఫైనల్ డ్రాఫ్ట్ — ఇప్పుడు మీరు Approve & Save నొక్కొచ్చు."]'
      : (mandatoryDoubts
          ? '\n\n[SYSTEM OVERRIDE FOR THIS TURN: This is Round ' + recentUserTurns + '. You MUST ask 1 to 4 practical edge-case doubts (minimum 1, maximum 4) AND give 1 to 2 concise suggestions (minimum 1, maximum 2). DO NOT say "ఇదే ఫైనల్ డ్రాఫ్ట్" or tell the Owner to save yet!]'
          : '\n\n[SYSTEM OVERRIDE FOR THIS TURN: This is Round ' + recentUserTurns + '. If any important edge-case doubts remain, ask 1 to 4 doubts + 1 to 2 suggestions. If EVERYTHING is completely clear with zero remaining doubts, finalize now and say: "సార్, అన్నీ క్లియర్ అయ్యాయి! ఇదే ఫైనల్ డ్రాఫ్ట్ — ఇప్పుడు మీరు Approve & Save నొక్కొచ్చు."]');

    const contents = [
      ...(Array.isArray(history) ? history.slice(-10).filter((h: any, idx: number, arr: any[]) => !(idx === arr.length - 1 && h?.role === "user" && String(h?.text || "").trim() === message.trim())) : []).map((h: any) => ({
        role: (h.role === 'model' || h.role === 'assistant') ? 'model' : 'user',
        parts: [{ text: String(h.text || '') }],
      })),
      { role: 'user', parts: [{ text: message }] },
    ];

    const resGem = await callGeminiWithRetry(apiKey, {
      systemInstruction: { parts: [{ text: systemPrompt + turnInstruction }] },
      contents,
      generationConfig: { temperature: 0.4, maxOutputTokens: 4096 },
    });
    if (!resGem.ok || !resGem.text) {
      return res.status(502).json({
        success: false,
        error: resGem.data?.error?.message || 'AI models temporarily busy. Your message is preserved — please click Send again.',
      });
    }
    const rawReply = resGem.text;

    let suggested_lesson: { title: string; rule_text: string } | null = null;
    const lessonMatch = rawReply.match(/```lesson\s*([\s\S]*?)```/i);
    if (lessonMatch && lessonMatch[1]) {
      try {
        const parsed = JSON.parse(lessonMatch[1].trim());
        if (parsed?.title && parsed?.rule_text) {
          suggested_lesson = { title: String(parsed.title), rule_text: String(parsed.rule_text) };
        }
      } catch {}
    }
    const cleanReply = rawReply.replace(/```lesson[\s\S]*?```/gi, '').trim();
    try {
      db.prepare('INSERT INTO coach_chat_logs (role, message) VALUES (?, ?)').run('user', message);
      db.prepare('INSERT INTO coach_chat_logs (role, message, suggested_title, suggested_rule) VALUES (?, ?, ?, ?)')
        .run('model', cleanReply, suggested_lesson?.title || '', suggested_lesson?.rule_text || '');
    } catch {}
    res.json({ success: true, reply: cleanReply, suggested_lesson, is_final: Boolean(forceFinalize || (!mandatoryDoubts && /(ఇదే ఫైనల్ డ్రాఫ్ట్|అన్నీ క్లియర్ అయ్యాయి|Approve & Save)/i.test(cleanReply))) });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

// ── Live Owner Approvals Stream (Multi-Device Laptop + Mobile Push) ──────────
const approvalSseClients = new Set<any>();

export function broadcastApprovalEvent(event: string, payload: any) {
  const line = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of approvalSseClients) {
    try {
      client.write(line);
    } catch {
      approvalSseClients.delete(client);
    }
  }
}

gcmAiRouter.get('/approvals', (_req, res) => {
  try {
    const rows = db.prepare('SELECT * FROM owner_approvals ORDER BY created_at DESC LIMIT 40').all();
    res.json({ success: true, approvals: rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

gcmAiRouter.get('/approvals/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write('event: connected\ndata: {"ok":true}\n\n');
  approvalSseClients.add(res);
  const hb = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {}
  }, 20000);
  req.on('close', () => {
    clearInterval(hb);
    approvalSseClients.delete(res);
  });
});


gcmAiRouter.post('/approvals/test', (req, res) => {
  try {
    const id = 'APP-TEST-' + Date.now().toString(36);
    const reason = String(req.body?.reason || 'Test Instant Notification: Customer requested 8% discount on 3mm SS316 Invisible Grill (Verify Web + Android Push)');
    db.prepare(`
      INSERT INTO owner_approvals (id, lead_id, reason, requested_discount_pct, proposed_rate, status)
      VALUES (?, 'TEST-LEAD', ?, 8, 165, 'PENDING')
    `).run(id, reason);
    broadcastApprovalEvent('new_approval', {
      id,
      lead_id: 'TEST-LEAD',
      reason,
      requested_discount_pct: 8,
      proposed_rate: 165,
      status: 'PENDING',
      created_at: new Date().toISOString()
    });
    res.json({ success: true, id, message: 'Instant notification broadcasted to Web & Android!' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

gcmAiRouter.post('/approvals/broadcast', (req, res) => {
  broadcastApprovalEvent('new_approval', req.body || {});
  res.json({ success: true, clients: approvalSseClients.size });
});

gcmAiRouter.post('/approvals/:id/decide', async (req, res) => {
  try {
    const { id } = req.params;
    const { decision, approved_rate, comments, device_id } = req.body || {};
    const status = String(decision || 'REJECTED').toUpperCase() === 'APPROVED' ? 'APPROVED' : 'REJECTED';
    const row = db.prepare('SELECT * FROM owner_approvals WHERE id = ?').get(id) as any;
    if (!row) return res.status(404).json({ success: false, error: 'Approval not found' });

    db.prepare(
      `UPDATE owner_approvals
       SET status = ?, proposed_rate = COALESCE(?, proposed_rate), owner_comments = COALESCE(?, owner_comments),
           decided_at = datetime(), decided_by_device_id = ?, decided_by_user = 'Owner'
       WHERE id = ?`
    ).run(
      status,
      approved_rate != null ? Number(approved_rate) : null,
      comments ? String(comments) : null,
      String(device_id || 'admin-web'),
      id
    );

    const callMatch = String(row.owner_comments || '').match(/call_uuid:([a-f0-9-]+)/i);
    let liveDelivered = false;
    if (callMatch && callMatch[1]) {
      try {
        const vr = await fetch('http://127.0.0.1:9093/approval-decision', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            call_uuid: callMatch[1],
            decision: status,
            approved_rate,
            comments,
          }),
        });
        const vj = (await vr.json()) as any;
        liveDelivered = Boolean(vj?.delivered_to_live_call);
      } catch {}
    }

    broadcastApprovalEvent('approval_decided', { id, status, approved_rate });
    res.json({ success: true, id, status, delivered_to_live_call: liveDelivered });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});
