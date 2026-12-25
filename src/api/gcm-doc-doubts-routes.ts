import fs from 'node:fs';
import { Router } from 'express';
import { db } from '../db/database.js';
import { autoReplenishDoubtsIfLow } from '../ai/autonomous-call-trainer.js';
import { createTeachingLesson, reviewTeachingLesson } from '../ai/gcm-ai-governance.js';
import { sendWhatsAppDocument, sendWhatsAppMessage } from '../whatsapp/whatsapp-client.js';
import { renderEstimationPdfFile } from '../crm/pdf-generator.js';

const GCM_DOCS_JSON = '/var/www/gcm.enterprises/admin/data/documents.json';
const GCM_BRIDGE_URL = 'https://gcm.enterprises/admin/api/ai-doc-bridge.php';
const GCM_BRIDGE_SECRET = 'GCM_AI_DOC_BRIDGE_SECRET_2026';

function ensureDoubtsTable() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_doubts_queue (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL DEFAULT 'proactive_audit',
      topic_id TEXT,
      topic_title TEXT,
      question_te TEXT NOT NULL,
      question_en TEXT,
      context_snippet TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      owner_answer TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_ai_doubts_status ON ai_doubts_queue(status);
  `);
}

function isTurnkeyDoc(d: any): boolean {
  const st = String(d?.estimation_subtype || '').toLowerCase();
  if (st.includes('turnkey')) return true;
  if (d?.turnkey_config) return true;
  const notes = String(d?.notes || '').toLowerCase();
  if (notes.includes('turnkey')) return true;
  return false;
}

export function loadNonTurnkeyGcmDocs() {
  if (!fs.existsSync(GCM_DOCS_JSON)) {
    return { total: 0, non_turnkey: 0, excluded_turnkey: 0, by_type: {}, top_terms: [], docs: [] as any[] };
  }
  const raw = JSON.parse(fs.readFileSync(GCM_DOCS_JSON, 'utf8')) as any[];
  const nonTurnkey: any[] = [];
  let excluded = 0;
  const byType: Record<string, number> = {};
  const termFreq: Record<string, number> = {};

  for (const d of raw) {
    if (isTurnkeyDoc(d)) {
      excluded++;
      continue;
    }
    const items = Array.isArray(d.items) ? d.items : [];
    const total = Number(d.grand_total || 0);
    // Skip empty test drafts with zero total and zero valid items
    if (total <= 0 && items.length === 0) continue;

    const t = String(d.type || 'estimation');
    byType[t] = (byType[t] || 0) + 1;
    for (const term of Array.isArray(d.terms) ? d.terms : []) {
      const clean = String(term || '').trim();
      if (clean.length > 4) termFreq[clean] = (termFreq[clean] || 0) + 1;
    }
    nonTurnkey.push({
      id: d.id,
      type: t,
      date: d.date || d.created_at || '',
      subtype: d.estimation_subtype || 'normal',
      is_gst: Boolean(d.is_gst),
      grand_total: total,
      customer_name: d.bill_to?.name || d.customer_name || 'Client',
      items: items.slice(0, 6).map((it: any) => ({
        description: it.description || it.desc || '',
        qty: Number(it.qty || 0),
        unit: it.unit || 'SQFT',
        rate: Number(it.rate || 0),
        specs: it.specs || []
      })),
      terms: Array.isArray(d.terms) ? d.terms : [],
      notes: d.notes || '',
      view_url: `https://gcm.enterprises/admin/view.php?id=${encodeURIComponent(d.id)}`
    });
  }

  const topTerms = Object.entries(termFreq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([term, count]) => ({ term, count }));

  // Also cache summary in ai_knowledge_cache for AI agents to read
  try {
    const digest = {
      synced_at: new Date().toISOString(),
      non_turnkey_count: nonTurnkey.length,
      excluded_turnkey_count: excluded,
      by_type: byType,
      top_terms: topTerms,
      recent_samples: nonTurnkey.slice(-15).reverse()
    };
    db.prepare(`
      INSERT INTO ai_knowledge_cache (cache_key, content_json, updated_at)
      VALUES ('gcm_enterprises_non_turnkey_digest', ?, CURRENT_TIMESTAMP)
      ON CONFLICT(cache_key) DO UPDATE SET content_json = excluded.content_json, updated_at = CURRENT_TIMESTAMP
    `).run(JSON.stringify(digest));
  } catch {}

  return {
    total: raw.length,
    non_turnkey: nonTurnkey.length,
    excluded_turnkey: excluded,
    by_type: byType,
    top_terms: topTerms,
    docs: nonTurnkey.reverse()
  };
}

export function registerDocAndDoubtRoutes(router: Router) {
  ensureDoubtsTable();

  // ── 1. Read Non-Turnkey gcm.enterprises Estimations, Tax Invoices & Cash Bills ──
  router.get('/gcm-docs-reference', (_req, res) => {
    try {
      const data = loadNonTurnkeyGcmDocs();
      res.json({
        success: true,
        total_in_gcm_enterprises: data.total,
        non_turnkey_count: data.non_turnkey,
        excluded_turnkey_count: data.excluded_turnkey,
        by_type: data.by_type,
        top_terms: data.top_terms,
        docs: data.docs.slice(0, 60)
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  });

  // ── 2. Create Official Estimation / Cash Bill / GST Tax Invoice in gcm.enterprises & Share on WhatsApp ──
  router.post('/create-and-share-doc', async (req, res) => {
    try {
      const body = req.body || {};
      const customer = body.customer || {};
      const items = Array.isArray(body.items) ? body.items : [];
      if (items.length === 0) {
        return res.status(400).json({ success: false, error: 'At least one line item is required.' });
      }

      const subtype = String(body.estimation_subtype || 'supply_installation');
      const gstin = String(customer.gstin || '').trim().toUpperCase();
      let docType = String(body.doc_type || 'estimation');
      let isGst = Boolean(body.is_gst);

      // Owner Business Rule:
      // 1) Supply-only products MUST have GST (required for E-Way bill!)
      // 2) If customer provides GSTIN / Company GST, enforce GST
      // 3) If no GSTIN & small transaction & bill requested -> Cash Bill (is_gst = false)
      if (subtype === 'supply_only') {
        isGst = true;
      }
      if (gstin.length >= 15) {
        isGst = true;
      }
      if (docType === 'tax_invoice') {
        isGst = true;
      }

      const partPayment = Number(body.part_payment_amount || 0);
      const customTerms: string[] = Array.isArray(body.terms)
        ? body.terms.map((t: any) => String(t).trim()).filter(Boolean)
        : [
            isGst ? 'Product-wise GST (5% Nets/Grass supply, 18% Grills/Hangers/Installation) as per HSN' : 'Cash Bill (Non-GST)',
            subtype === 'supply_only'
              ? 'Supply Only: GST Invoice & E-Way Bill mandatory for material dispatch (Product-wise GST 5% / 18% as per HSN)'
              : 'Supply & Installation included as per site measurements',
            '50% Advance payment required to confirm order & schedule work',
            'Balance payable upon completion of work / before dispatch'
          ];

      if (partPayment > 0) {
        customTerms.push(`Part Payment / Advance Received: Rs. ${partPayment.toLocaleString('en-IN')}`);
      }

      const normalizedItems = items.map((it: any) => ({
        description: String(it.description || it.name || 'Safety Net / Grill'),
        ...(it.hsn ? { hsn: String(it.hsn) } : {}),
        qty: Number(it.qty || 1),
        unit: String(it.unit || 'SQFT'),
        rate: Number(it.rate || 0),
        ...(isGst && it.gst_rate !== undefined && it.gst_rate !== null && it.gst_rate !== '' ? { gst_rate: Number(it.gst_rate) } : {}),
        specs: Array.isArray(it.specs) ? it.specs : (it.specs ? [String(it.specs)] : [])
      }));

      const notesParts = [
        String(body.notes || 'Generated via ChatGCM AI Studio & GCM Enterprises Official Bridge').trim()
      ];
      if (subtype === 'supply_only') {
        notesParts.push('Mode: Supply Only (Product-wise GST Mandatory for E-Way Bill)');
      }
      if (partPayment > 0) {
        notesParts.push(`Part Payment Collected: Rs. ${partPayment}`);
      }

      const payload = {
        doc_type: docType,
        company_id: body.company_id || 'COMP-0001',
        estimation_subtype: subtype,
        is_gst: isGst,
        gst_mode: body.gst_mode || 'cgst_sgst',
        customer: {
          name: String(customer.name || 'Valued Customer'),
          phone: String(customer.phone || ''),
          address: String(customer.address || 'Hyderabad, Telangana'),
          state: String(customer.state || 'Telangana'),
          gstin
        },
        items: normalizedItems,
        terms: customTerms,
        notes: notesParts.join(' | ')
      };

      const bridgeResp = await fetch(GCM_BRIDGE_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${GCM_BRIDGE_SECRET}`
        },
        body: JSON.stringify(payload)
      });

      const bridgeJson = (await bridgeResp.json()) as any;
      if (!bridgeResp.ok || !bridgeJson?.success) {
        return res.status(502).json({ success: false, error: bridgeJson?.error || 'gcm.enterprises bridge failed' });
      }

      const grandTotal = Number(bridgeJson.grand_total || 0);
      const balanceDue = Math.max(0, grandTotal - partPayment);

      // Record in local quotations table
      try {
        db.prepare(`
          INSERT INTO quotations (id, lead_id, doc_id, total_amount, status, created_at)
          VALUES (?, ?, ?, ?, 'sent', CURRENT_TIMESTAMP)
        `).run(
          `QT-${Date.now()}`,
          body.lead_id || null,
          bridgeJson.doc_id,
          grandTotal
        );
      } catch {}

      let whatsappSent = false;
      let whatsappError = null;
      const sendWa = Boolean(body.send_whatsapp);
      const cleanPhone = String(customer.phone || '').replace(/\D/g, '');
      if (sendWa && cleanPhone.length >= 10) {
        const docLabel = docType === 'tax_invoice' ? 'GST Tax Invoice' : (docType === 'bill' ? 'Cash Bill' : 'Official Estimation');
        const waMsg = [
          `Namaste ${payload.customer.name},`,
          `Here is your *${docLabel}* from *GCM Enterprises* (${bridgeJson.doc_id}):`,
          ``,
          ...normalizedItems.map((it: any, idx: number) => `${idx + 1}. ${it.description}: ${it.qty} ${it.unit} x Rs.${it.rate} = Rs.${Math.round(it.qty * it.rate).toLocaleString('en-IN')}`),
          ``,
          `*Grand Total:* Rs. ${grandTotal.toLocaleString('en-IN')} ${isGst ? '(Incl. GST)' : '(Cash Bill)'}`,
          ...(partPayment > 0 ? [`*Advance / Part Paid:* Rs. ${partPayment.toLocaleString('en-IN')}`, `*Balance Due:* Rs. ${balanceDue.toLocaleString('en-IN')}`] : []),
          ``,
          `📄 మీ అధికారిక ${docLabel} PDF డాక్యుమెంట్ పైన అటాచ్ చేశాము.`
        ].join('\n');

        try {
          const pdfUrl = await renderEstimationPdfFile(payload as any, bridgeJson);
          const waDocRes = await sendWhatsAppDocument(cleanPhone, pdfUrl, `${bridgeJson.doc_id || 'GCM-Doc'}.pdf`, `${docLabel} (${bridgeJson.doc_id}) - Rs.${grandTotal}`);
          const waMsgId = waDocRes?.data?.messages?.[0]?.id || null;
          if (!waDocRes?.success || !waMsgId) {
            whatsappSent = false;
            whatsappError = String(waDocRes?.reason || waDocRes?.error?.error?.message || waDocRes?.error || 'WhatsApp delivery not accepted');
          } else {
            await sendWhatsAppMessage(cleanPhone, waMsg);
            whatsappSent = true;
          }
        } catch (waErr: any) {
          whatsappError = waErr?.message || 'WhatsApp send failed';
        }
      }

      res.json({
        success: true,
        ...bridgeJson,
        is_gst: isGst,
        part_payment_amount: partPayment,
        balance_due: balanceDue,
        whatsapp_sent: whatsappSent,
        whatsapp_error: whatsappError
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  });

  // ── 2b. Share an existing gcm.enterprises doc directly as Official PDF on WhatsApp ──
  router.post('/share-existing-doc', async (req, res) => {
    try {
      const docId = String(req.body?.doc_id || '').trim();
      const overridePhone = String(req.body?.phone || '').replace(/\D/g, '');
      if (!docId) return res.status(400).json({ success: false, error: 'doc_id required' });

      const all = loadNonTurnkeyGcmDocs();
      const doc = (all.docs || []).find((d: any) => String(d.doc_id || d.id) === docId);
      if (!doc) return res.status(404).json({ success: false, error: 'Document not found in gcm.enterprises sync' });

      const targetPhone = overridePhone.length >= 10 ? overridePhone : String(doc.customer_phone || '').replace(/\D/g, '');
      if (targetPhone.length < 10) {
        return res.status(400).json({ success: false, error: 'Customer WhatsApp number not found on this document. Please enter phone.', needs_phone: true });
      }

      const items = Array.isArray(doc.items) && doc.items.length ? doc.items : [{ description: doc.summary || 'GCM Enterprises Product/Service', qty: 1, unit: 'LOT', rate: Number(doc.grand_total || 0) }];
      const payload = {
        doc_type: doc.doc_type || doc.type || 'estimation',
        is_gst: Boolean(doc.is_gst),
        customer: {
          name: String(doc.customer_name || 'Valued Customer'),
          phone: targetPhone,
          address: String(doc.customer_address || 'Hyderabad, Telangana'),
          gstin: String(doc.customer_gstin || '')
        },
        items,
        terms: Array.isArray(doc.terms) ? doc.terms : [],
        notes: `Synced from gcm.enterprises (${docId})`
      };
      const bridgeLike = {
        doc_id: docId,
        grand_total: Number(doc.grand_total || 0),
        view_url: doc.view_url || `https://gcm.enterprises/admin/view.php?id=${encodeURIComponent(docId)}`
      };
      db.exec(`CREATE TABLE IF NOT EXISTS doc_share_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, doc_id TEXT, phone TEXT, pdf_url TEXT, status TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
      const forceSend = Boolean(req.body?.force);
      if (!forceSend) {
        const recent = db.prepare("SELECT id, created_at FROM doc_share_audit WHERE doc_id = ? AND phone = ? AND status = 'sent' AND created_at >= datetime('now', '-5 minutes') LIMIT 1").get(docId, targetPhone) as any;
        if (recent) {
          return res.status(409).json({ success: false, duplicate_prevented: true, error: `Duplicate WhatsApp send blocked for ${docId} to ${targetPhone} (already sent at ${recent.created_at}). Pass force=true to resend.` });
        }
      }
      const pdfUrl = await renderEstimationPdfFile(payload as any, bridgeLike as any);
      const dt = doc.doc_type || doc.type; const docLabel = dt === 'tax_invoice' ? 'GST Tax Invoice' : (dt === 'bill' ? 'Cash Bill' : 'Official Estimation');
      try { db.exec(`ALTER TABLE doc_share_audit ADD COLUMN provider_message_id TEXT DEFAULT NULL`); } catch {}
      try { db.exec(`ALTER TABLE doc_share_audit ADD COLUMN error_message TEXT DEFAULT NULL`); } catch {}
      const waRes = await sendWhatsAppDocument(targetPhone, pdfUrl, `${docId}.pdf`, `${docLabel} (${docId}) - Rs.${Number(doc.grand_total || 0).toLocaleString('en-IN')}`);
      const providerMsgId = waRes?.data?.messages?.[0]?.id || null;
      if (!waRes?.success || !providerMsgId) {
        const errMsg = String(waRes?.reason || waRes?.error?.error?.message || waRes?.error || 'WhatsApp delivery not accepted');
        db.prepare("INSERT INTO doc_share_audit (doc_id, phone, pdf_url, status, error_message) VALUES (?, ?, ?, 'failed', ?)").run(docId, targetPhone, pdfUrl, errMsg);
        return res.status(502).json({ success: false, status: 'failed', doc_id: docId, phone: targetPhone, pdf_url: pdfUrl, error: errMsg });
      }
      db.prepare("INSERT INTO doc_share_audit (doc_id, phone, pdf_url, status, provider_message_id) VALUES (?, ?, ?, 'sent', ?)").run(docId, targetPhone, pdfUrl, providerMsgId);
      res.json({ success: true, status: 'sent', provider_message_id: providerMsgId, doc_id: docId, phone: targetPhone, pdf_url: pdfUrl });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Share failed' });
    }
  });

  // ── 3. Proactive Continuous AI Doubts Queue ──
  router.get('/doubts', (_req, res) => {
    try {
      ensureDoubtsTable();
      const pending = db.prepare(`SELECT * FROM ai_doubts_queue WHERE status = 'pending' ORDER BY created_at DESC`).all();
      const skipped = db.prepare(`SELECT * FROM ai_doubts_queue WHERE status = 'skipped' ORDER BY updated_at DESC LIMIT 20`).all();
      const counts = db.prepare(`
        SELECT
          SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending,
          SUM(CASE WHEN status = 'answered' THEN 1 ELSE 0 END) as answered,
          SUM(CASE WHEN status = 'skipped' THEN 1 ELSE 0 END) as skipped,
          SUM(CASE WHEN status = 'dismissed' THEN 1 ELSE 0 END) as dismissed
        FROM ai_doubts_queue
      `).get() as any;

      res.json({
        success: true,
        counts: {
          pending: Number(counts?.pending || 0),
          answered: Number(counts?.answered || 0),
          skipped: Number(counts?.skipped || 0),
          dismissed: Number(counts?.dismissed || 0)
        },
        pending,
        skipped
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  });

  // Scan ALL trained topics + gcm.enterprises docs + recent customer calls and generate new clarifying doubts
  router.post('/doubts/generate', async (_req, res) => {
    try {
      ensureDoubtsTable();
      const lessons = db.prepare(`SELECT id, title, corrected_transcript FROM teaching_lessons WHERE status = 'approved' ORDER BY rowid ASC LIMIT 500`).all() as any[];
      const existing = db.prepare(`SELECT question_te, question_en FROM ai_doubts_queue`).all() as any[];
      const existingSet = new Set(existing.map((e) => String(e.question_te || '').slice(0, 60)));

      const geminiKey = process.env.GEMINI_API_KEY || '';
      if (!geminiKey) {
        return res.status(400).json({ success: false, error: 'GEMINI_API_KEY missing' });
      }

      const docsSummary = loadNonTurnkeyGcmDocs();
      const topicsText = lessons.map((l, i) => `${i + 1}. [${l.title}]: ${String(l.corrected_transcript || '').slice(0, 400)}`).join('\n');
      const termsText = docsSummary.top_terms.slice(0, 12).map((t) => t.term).join('; ');

      const prompt = `You are Lalitha, Senior Sales & Operations AI Coach at GCM Enterprises (Invisible Grills, Pigeon Nets, Box Cricket Nets, Artificial Grass, Cloth Hangers).
Review ALL our currently approved training topics and our gcm.enterprises estimation/billing terms below, and find 4 to 5 REAL, PRACTICAL business/sales/billing/warranty/installation doubts that are STILL unclear or missing so the Owner can clarify them.
Do NOT repeat already asked doubts: ${Array.from(existingSet).slice(0, 15).join(' | ')}

Approved Topics:
${topicsText}

gcm.enterprises Common Terms:
${termsText}

Return STRICT JSON array of objects:
[{"topic_title": "...", "question_te": "Natural polite Telugu doubt ending with ?", "question_en": "Short English summary", "context_snippet": "Why this matters on customer calls or estimations"}]`;

      let rawText = '[]';
      const candidateModels = ['gemini-3.5-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'];
      for (const mdl of candidateModels) {
        try {
          const resp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${mdl}:generateContent?key=${encodeURIComponent(geminiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ role: 'user', parts: [{ text: prompt }] }],
                generationConfig: { temperature: 0.4, responseMimeType: 'application/json' }
              })
            }
          );
          if (!resp.ok) continue;
          const data = (await resp.json()) as any;
          const txt = data?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (txt) { rawText = txt; break; }
        } catch {}
      }
      let items: any[] = [];
      try {
        items = JSON.parse(rawText);
      } catch {
        items = [];
      }

      let inserted = 0;
      const insertStmt = db.prepare(`
        INSERT INTO ai_doubts_queue (id, source, topic_title, question_te, question_en, context_snippet, status)
        VALUES (?, 'proactive_audit', ?, ?, ?, ?, 'pending')
      `);

      for (const it of Array.isArray(items) ? items : []) {
        const qTe = String(it.question_te || '').trim();
        if (!qTe || existingSet.has(qTe.slice(0, 60))) continue;
        insertStmt.run(
          `DOUBT-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          String(it.topic_title || 'General Policy'),
          qTe,
          String(it.question_en || ''),
          String(it.context_snippet || '')
        );
        existingSet.add(qTe.slice(0, 60));
        inserted++;
      }

      res.json({ success: true, inserted });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  });

  // Answer a doubt -> save straight into Live AI teaching_lessons & mark answered
  router.post('/doubts/:id/answer', (req, res) => {
    try {
      ensureDoubtsTable();
      const id = req.params.id;
      const answer = String(req.body?.answer || '').trim();
      if (!answer || /opened in train ai agents/i.test(answer)) {
        return res.status(400).json({ success: false, error: 'Explicit valid owner answer text is required (placeholders rejected).' });
      }

      const doubt = db.prepare(`SELECT * FROM ai_doubts_queue WHERE id = ?`).get(id) as any;
      if (!doubt) return res.status(404).json({ success: false, error: 'Doubt not found.' });

      const lesson = createTeachingLesson({
        title: `${doubt.topic_title || 'AI Doubt Resolution'} (Doubt Clarified)`,
        author: 'Owner',
        language: 'te',
        asr_transcript: `Question: ${doubt.question_te} | Owner Answer: ${answer}`,
        corrected_transcript: `Q: ${doubt.question_te}\nRule / Answer: ${answer}`
      });
      reviewTeachingLesson(lesson.id, 'approved', 'Owner');

      db.prepare(`
        UPDATE ai_doubts_queue
        SET status = 'answered', owner_answer = ?, published_lesson_id = ?, approval_status = 'approved', resolved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(answer, lesson.id, id);

      void autoReplenishDoubtsIfLow();
      res.json({ success: true, id, lesson_id: lesson.id });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  });

  router.post('/doubts/:id/skip', (req, res) => {
    try {
      ensureDoubtsTable();
      db.prepare(`UPDATE ai_doubts_queue SET status = 'skipped', updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(req.params.id);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  });

  router.post('/doubts/:id/dismiss', (req, res) => {
    try {
      ensureDoubtsTable();
      db.prepare(`UPDATE ai_doubts_queue SET status = 'dismissed', updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(req.params.id);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  });
}
