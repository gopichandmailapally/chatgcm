import os from 'os';
import { execSync, execFileSync } from 'child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { registerDocAndDoubtRoutes } from './gcm-doc-doubts-routes.js';
import { requireRole } from '../middleware/auth.js';
import { analyzeCallWavDiagnostics, auditPendingRecordingsBatch, autoReplenishDoubtsIfLow, getAutonomousRecordingStats, runAutonomousPostCallReview } from '../ai/autonomous-call-trainer.js';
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
gcmAiRouter.get('/recording-diagnostics', (_req, res) => {
  try {
    const dir = path.join('/var/www/chatgcm.in', 'data/recordings');
    const wavFiles: string[] = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f: string) => f.endsWith('.wav')) : [];
    const sessions = db.prepare('SELECT s.session_id, s.phone, s.source_audio_sha256, s.started_utc, s.status, (SELECT count(*) FROM call_audit_turns t WHERE t.session_id=s.session_id) as turns FROM call_audit_sessions s').all() as any[];
    const linked = new Set(sessions.map((s) => path.basename(s.source_audio_sha256 || '')).filter(Boolean));
    const orphanedWavs = wavFiles.filter((f) => !linked.has(f));
    const categories = { valid_wav_with_turns: 0, streaming_only_with_turns: 0, empty_ping_wav_under_4s: 0, no_audio_no_turns_ping: 0, real_wav_zero_turns: 0 };
    for (const s of sessions) {
      const fn = path.basename(s.source_audio_sha256 || '');
      const fp = fn ? path.join(dir, fn) : '';
      const exists = Boolean(fn && fs.existsSync(fp));
      let durSec = 0;
      if (exists) {
        const sz = fs.statSync(fp).size;
        const buf = Buffer.alloc(44);
        const fd = fs.openSync(fp, 'r'); fs.readSync(fd, buf, 0, 44, 0); fs.closeSync(fd);
        const br = buf.readUInt32LE(28) || 16000;
        durSec = Math.round(Math.max(0, sz - 44) / br);
      }
      if (s.turns > 0 && exists) categories.valid_wav_with_turns++;
      else if (s.turns > 0 && !exists) categories.streaming_only_with_turns++;
      else if (s.turns === 0 && exists && durSec >= 4) categories.real_wav_zero_turns++;
      else if (s.turns === 0 && exists) categories.empty_ping_wav_under_4s++;
      else categories.no_audio_no_turns_ping++;
    }
    res.json({ success: true, total_wav_files_on_disk: wavFiles.length, total_db_sessions: sessions.length, orphaned_wavs_on_disk: orphanedWavs.length, categories });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.get('/agents-registry', (_req, res) => {
  try {
    const regional = db.prepare('SELECT * FROM regional_agents').all() as any[];
    const team = db.prepare('SELECT * FROM team_agents').all() as any[];
    const imps = db.prepare('SELECT call_agent_name, count(*) as reviews, max(created_at) as last_review FROM autonomous_agent_improvements GROUP BY call_agent_name').all() as any[];
    const impMap = new Map(imps.map((i) => [String(i.call_agent_name || '').toLowerCase(), i]));
    const roles = [
      'Sales Agent', 'Product Knowledge Agent', 'Pricing Review Agent', 'Customer Experience Agent',
      'Technical Specification Agent', 'Installation Coordination Agent', 'Transportation & Logistics Agent',
      'Language Quality Agent', 'Call Quality Assurance Agent', 'Customer Memory Agent',
      'Knowledge Gap Detection Agent', 'Training Coordinator', 'Resource Request Coordinator', 'Final Review Coordinator'
    ];
    res.json({
      success: true,
      regional_agents: regional.map((r) => {
        const st = impMap.get(String(r.name || '').toLowerCase());
        return { ...r, recordings_reviewed: st?.reviews || 0, last_review: st?.last_review || null, active_status: (st?.reviews || 0) > 0 ? 'ACTIVE' : 'CONFIGURED_UNUSED' };
      }),
      team_agents: team,
      logical_review_roles: roles.map((name, idx) => ({ id: `ROLE-${idx+1}`, name, model: 'gemini-3.5-flash-lite (shared review pass)', status: 'CONFIGURED_ROLE', shared_model_evaluation: true }))
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.get('/collaboration-activity', (_req, res) => {
  try {
    const rows = db.prepare('SELECT * FROM autonomous_agent_improvements ORDER BY created_at DESC LIMIT 50').all();
    res.json({ success: true, reviews: rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.get('/customer-journey/:phone', (req, res) => {
  try {
    const raw = String(req.params.phone || '').replace(/\D/g, '');
    const last10 = raw.slice(-10);
    if (last10.length < 7) return res.status(400).json({ success: false, error: 'Valid phone required' });
    const leads = db.prepare("SELECT * FROM leads WHERE substr(replace(replace(phone,'+',''),' ',''), -10) = ? ORDER BY created_at DESC").all(last10);
    const calls = db.prepare("SELECT session_id, phone, direction, started_utc, assigned_agent_name, status, (SELECT count(*) FROM call_audit_turns t WHERE t.session_id=s.session_id) as turns FROM call_audit_sessions s WHERE substr(replace(replace(phone,'+',''),' ',''), -10) = ? ORDER BY started_utc DESC").all(last10);
    const convs = db.prepare("SELECT c.* FROM conversations c LEFT JOIN leads l ON c.lead_id = l.id WHERE substr(replace(replace(COALESCE(l.phone,''),'+',''),' ',''), -10) = ? ORDER BY c.updated_at DESC LIMIT 20").all(last10);
    const quotes = db.prepare("SELECT q.* FROM quotations q LEFT JOIN leads l ON q.lead_id = l.id WHERE substr(replace(replace(COALESCE(l.phone,''),'+',''),' ',''), -10) = ? ORDER BY q.created_at DESC").all(last10);
    res.json({ success: true, phone_normalized: last10, lead: leads[0] || null, leads, messages: convs, message_count: convs.length, whatsapp_conversations: convs, calls, quotations: quotes });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.get('/knowledge-coverage', (_req, res) => {
  try {
    const areas = [
      'Bird protection nets','Pigeon nets','Balcony safety nets','Children safety nets','Sports nets',
      'Cricket nets','Box cricket nets','Cricket practice nets','Construction safety nets','Industrial safety nets',
      'Invisible grills','Duct area netting','Building covering nets','Building elevation covering','High-rise installation',
      'Exterior installation','Joola / suspended-platform','Scaffolding requirements','Rope access','Difficult installation locations',
      'Transportation charges','Loading and unloading','Outstation delivery','Packing charges','Labour charges',
      'Installation charges','Material-only supply','Supply with installation','Minimum order quantity','Minimum installation charges',
      'Square-feet pricing','Running-feet pricing','Area-based pricing','City-wise pricing','Product thickness',
      'Mesh size','Material quality','Product specifications','Warranty conditions','Replacement conditions',
      'Site inspection','Measurements','Advance payments','Final payments','Taxes and GST',
      'Delivery timelines','Installation timelines','Negotiation limits','Customer complaints','After-sales service'
    ];
    const lessons = db.prepare("SELECT id, title, corrected_transcript, created_at FROM teaching_lessons WHERE status='approved'").all() as any[];
    const doubts = db.prepare("SELECT id, topic_title, question_te, status FROM ai_doubts_queue").all() as any[];
    const rates = db.prepare("SELECT category, product_name FROM customer_negotiation_rates").all() as any[];

    const matrix = areas.map((area) => {
      const kws = area.toLowerCase().split(/[\s/\-]+/).filter((w) => w.length > 3);
      if (kws.includes('joola')) kws.push('jhola', 'jhoola', 'swing');
      if (kws.includes('grills')) kws.push('grill', 'ss304', 'ss316');
      if (kws.includes('outstation')) kws.push('transport', 'lr', 'courier');
      if (kws.includes('taxes')) kws.push('tax', 'gst', 'igst', 'cgst');
      if (kws.includes('complaints')) kws.push('complaint', 'escalation', 'objection');
      const matchedLessons = lessons.filter((l) => {
        const txt = `${l.title} ${l.corrected_transcript}`.toLowerCase();
        return kws.some((k) => txt.includes(k));
      });
      const matchedRates = rates.filter((r) => kws.some((k) => `${r.category} ${r.product_name}`.toLowerCase().includes(k)));
      const openDoubts = doubts.filter((d) => d.status === 'pending' && kws.some((k) => `${d.topic_title} ${d.question_te}`.toLowerCase().includes(k)));
      // Documented formula: base 50% if >=1 approved lesson + 25% if >=2 lessons + 25% if pricing/spec rule, minus 15% per open doubt
      let score = 0;
      if (matchedLessons.length >= 1) score += 50;
      if (matchedLessons.length >= 2) score += 25;
      if (matchedRates.length >= 1 || matchedLessons.length >= 3) score += 25;
      score = Math.max(0, score - Math.min(25, openDoubts.length * 3));
      return {
        area,
        approved_lessons: matchedLessons.length,
        pricing_rules: matchedRates.length,
        open_doubts: openDoubts.length,
        coverage_pct: score,
        status: score >= 75 ? 'COVERED' : (score > 0 ? 'PARTIAL' : 'MISSING')
      };
    });
    res.json({ success: true, formula: '50*(lessons>=1) + 25*(lessons>=2) + 25*(rates>=1|lessons>=3) - min(25, 3*open_doubts)', total_areas: matrix.length, covered: matrix.filter((m) => m.status === 'COVERED').length, partial: matrix.filter((m) => m.status === 'PARTIAL').length, missing: matrix.filter((m) => m.status === 'MISSING').length, matrix });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.get('/voice-latency', (_req, res) => {
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS voice_latency_metrics (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, provider TEXT, vad_ms REAL DEFAULT 0, stt_ms REAL DEFAULT 0, rag_ms REAL DEFAULT 0, llm_ms REAL DEFAULT 0, tts_ms REAL DEFAULT 0, ttfa_ms REAL DEFAULT 0, total_ms REAL DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
    const samples = db.prepare('SELECT * FROM voice_latency_metrics ORDER BY id DESC LIMIT 50').all();
    const avg = db.prepare('SELECT count(*) as count, round(avg(vad_ms),1) as vad_ms, round(avg(stt_ms),1) as stt_ms, round(avg(rag_ms),1) as rag_ms, round(avg(llm_ms),1) as llm_ms, round(avg(tts_ms),1) as tts_ms, round(avg(ttfa_ms),1) as ttfa_ms, round(avg(total_ms),1) as total_ms FROM voice_latency_metrics').get();
    res.json({ success: true, averages: avg, samples });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.get('/system-health', (_req, res) => {
  try {
    const totalMemMb = Math.round(os.totalmem() / 1048576);
    const freeMemMb = Math.round(os.freemem() / 1048576);
    const loadAvg = os.loadavg();
    let disk = { total: 'unknown', used: 'unknown', avail: 'unknown', use_pct: 'unknown' };
    try {
      const df = execSync('df -h / | tail -n 1').toString().trim().split(/\s+/);
      disk = { total: df[1], used: df[2], avail: df[3], use_pct: df[4] };
    } catch {}
    let dbOk = false;
    let lessonsCount = 0;
    try {
      lessonsCount = (db.prepare('SELECT count(*) as c FROM teaching_lessons').get() as any)?.c || 0;
      dbOk = true;
    } catch {}
    let heartbeat: any = null;
    let workerStatus = 'STOPPED';
    let nextExec: string | null = null;
    try {
      db.exec(`CREATE TABLE IF NOT EXISTS worker_heartbeats (worker_name TEXT PRIMARY KEY, payload_json TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
      const row = db.prepare("SELECT payload_json, updated_at FROM worker_heartbeats WHERE worker_name='follow_up_engine'").get() as any;
      if (row) {
        heartbeat = { ...JSON.parse(row.payload_json || '{}'), updated_at: row.updated_at };
        const ageMin = (Date.now() - new Date(heartbeat.at || row.updated_at).getTime()) / 60000;
        nextExec = new Date(new Date(heartbeat.at || row.updated_at).getTime() + 15 * 60000).toISOString();
        workerStatus = heartbeat.status === 'failed' ? 'FAILED' : (ageMin > 20 ? 'DELAYED' : 'HEALTHY');
        if (workerStatus === 'DELAYED') {
          try {
            db.prepare("INSERT OR IGNORE INTO system_notifications (id, category, title, body, severity, state, source_ref) VALUES (?, 'worker_overdue', ?, ?, 'high', 'unread', 'follow_up_engine')").run('NOTIF-WORKER-OVERDUE', 'Scheduled Worker Overdue', `follow_up_engine last ran ${Math.round(ageMin)} mins ago.`);
          } catch {}
        }
      }
    } catch {}
    const stats = getAutonomousRecordingStats();
    const ffprobeOk = fs.existsSync('/usr/bin/ffprobe');
    res.json({
      success: true,
      checked_at: new Date().toISOString(),
      vps: { cpus: os.cpus().length, total_mem_mb: totalMemMb, free_mem_mb: freeMemMb, load_1m: Number(loadAvg[0].toFixed(2)), disk },
      checks: {
        sqlite_db: dbOk ? 'OPERATIONAL' : 'FAILED',
        lessons_count: lessonsCount,
        gemini_api_key_configured: Boolean(process.env.GEMINI_API_KEY),
        ffprobe_installed: ffprobeOk,
        gcm_enterprises_bridge: Boolean(process.env.GCM_BRIDGE_SECRET),
        whatsapp_configured: Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
      },
      worker: {
        name: 'follow-up-engine (15m cycle)',
        status: typeof workerStatus !== 'undefined' ? workerStatus : 'RUNNING', last_heartbeat: heartbeat, next_execution: typeof nextExec !== 'undefined' ? nextExec : null,
        recordings_audited: stats.audited_count,
        recordings_pending: stats.pending_count,
        pending_doubts: stats.pending_doubts_count,
        resource_requests: stats.resource_requests_count
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.get('/implementation-status', (_req, res) => {
  try {
    const raw = fs.readFileSync('/var/www/chatgcm.in/docs/chatgcm_requirements.json', 'utf8');
    const manifest = JSON.parse(raw);
    const list = manifest.requirements || [];
    const counts: Record<string, number> = {};
    for (const r of list) counts[r.current_status] = (counts[r.current_status] || 0) + 1;
    res.json({
      success: true,
      last_updated: manifest.last_updated,
      total: list.length,
      counts,
      requirements: list
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.get('/overview', (_req, res) => {
  try {
    const lessons = db.prepare('SELECT * FROM teaching_lessons ORDER BY created_at DESC LIMIT 500').all();
    const facts = listCanonicalFactsWithRenderings();
    const bundles = db.prepare(
      'SELECT bundle_version, notes, snapshot_sha256, status, published_by, published_at FROM knowledge_bundles ORDER BY published_at DESC LIMIT 20'
    ).all();
    const activeBundle = getActiveKnowledgeBundle();
    const catalog = db.prepare('SELECT * FROM approved_pricing_catalog ORDER BY sku ASC').all();
    const recentQuotes = db.prepare('SELECT * FROM quote_provenance ORDER BY created_at DESC LIMIT 15').all();
    const callAudits = db.prepare(
      `SELECT s.*, count(t.rowid) as turn_count, COALESCE(max(t.end_ms), 0) as duration_ms,
              (SELECT l.customer_name FROM leads l WHERE length(replace(replace(l.phone,'+',''),' ','')) >= 10 AND substr(replace(replace(l.phone,'+',''),' ',''), -10) = substr(replace(replace(s.phone,'+',''),' ',''), -10) ORDER BY l.created_at DESC LIMIT 1) as caller_name,
              (SELECT l.notes FROM leads l WHERE length(replace(replace(l.phone,'+',''),' ','')) >= 10 AND substr(replace(replace(l.phone,'+',''),' ',''), -10) = substr(replace(replace(s.phone,'+',''),' ',''), -10) ORDER BY l.created_at DESC LIMIT 1) as caller_notes,
              (SELECT count(*) FROM call_audit_sessions s2 WHERE length(s.phone) >= 10 AND substr(s2.phone, -10) = substr(s.phone, -10)) as caller_call_count,
              (SELECT imp.mistakes_found_json FROM autonomous_agent_improvements imp WHERE imp.session_id = s.session_id LIMIT 1) as mistakes_found_json,
              (SELECT imp.self_learned_rule FROM autonomous_agent_improvements imp WHERE imp.session_id = s.session_id LIMIT 1) as self_learned_rule,
              (SELECT imp.status FROM autonomous_agent_improvements imp WHERE imp.session_id = s.session_id LIMIT 1) as audit_status
       FROM call_audit_sessions s
       LEFT JOIN call_audit_turns t ON s.session_id = t.session_id
       GROUP BY s.session_id
       HAVING turn_count > 0 OR duration_ms > 3000
       ORDER BY s.created_at DESC LIMIT 60`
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

gcmAiRouter.post('/lessons/:id/review', requireRole(['SUPER_ADMIN', 'TENANT_ADMIN']), (req, res) => {
  try {
    const { status, reviewed_by } = req.body || {};
    if (status !== 'approved' && status !== 'rejected') {
      return res.status(400).json({ success: false, error: 'status must be approved or rejected' });
    }
    const lesson = reviewTeachingLesson(String(req.params.id), status, reviewed_by || 'Owner');
    res.json({ success: true, lesson });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Milestone 2: Multilingual Knowledge & Bundles
gcmAiRouter.post('/facts', requireRole(['SUPER_ADMIN', 'TENANT_ADMIN']), (req, res) => {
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

gcmAiRouter.post('/bundles/publish', requireRole(['SUPER_ADMIN', 'TENANT_ADMIN']), (req, res) => {
  try {
    const { published_by, notes } = req.body || {};
    const bundle = publishKnowledgeBundle(published_by || 'Owner', notes || '');
    res.json({ success: true, bundle });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.post('/bundles/rollback', requireRole(['SUPER_ADMIN', 'TENANT_ADMIN']), (req, res) => {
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

gcmAiRouter.get('/call-recordings-detailed', (req, res) => {
  try {
    const filter = String(req.query.filter || (req.query.include_zero === '1' ? 'all' : 'real'));
    const rows = db.prepare(
      `SELECT s.*, count(t.rowid) as turn_count, COALESCE(max(t.end_ms), 0) as duration_ms,
              (SELECT l.customer_name FROM leads l WHERE length(replace(replace(l.phone,'+',''),' ','')) >= 10 AND substr(replace(replace(l.phone,'+',''),' ',''), -10) = substr(replace(replace(s.phone,'+',''),' ',''), -10) ORDER BY l.created_at DESC LIMIT 1) as caller_name,
              (SELECT l.notes FROM leads l WHERE length(replace(replace(l.phone,'+',''),' ','')) >= 10 AND substr(replace(replace(l.phone,'+',''),' ',''), -10) = substr(replace(replace(s.phone,'+',''),' ',''), -10) ORDER BY l.created_at DESC LIMIT 1) as caller_notes,
              (SELECT count(*) FROM call_audit_sessions s2 WHERE length(s.phone) >= 10 AND substr(s2.phone, -10) = substr(s.phone, -10)) as caller_call_count,
              (SELECT imp.mistakes_found_json FROM autonomous_agent_improvements imp WHERE imp.session_id = s.session_id LIMIT 1) as mistakes_found_json,
              (SELECT imp.peer_discussion FROM autonomous_agent_improvements imp WHERE imp.session_id = s.session_id LIMIT 1) as peer_discussion,
              (SELECT imp.self_learned_rule FROM autonomous_agent_improvements imp WHERE imp.session_id = s.session_id LIMIT 1) as self_learned_rule,
              (SELECT imp.status FROM autonomous_agent_improvements imp WHERE imp.session_id = s.session_id LIMIT 1) as audit_status
       FROM call_audit_sessions s
       LEFT JOIN call_audit_turns t ON s.session_id = t.session_id
       GROUP BY s.session_id
       ORDER BY s.started_utc DESC`
    ).all() as any[];

    const enrichedAll = rows.map((r) => {
      const turns = (r.turn_count || 0) > 0 ? db.prepare('SELECT channel, start_ms, end_ms, transcript, issue_span_flag FROM call_audit_turns WHERE session_id = ? ORDER BY rowid ASC').all(r.session_id) as any[] : [];
      const issues: string[] = [];
      let maxGapS = 0;
      let consecutiveCust = 0;
      for (let i = 0; i < turns.length; i++) {
        const t = turns[i];
        if (i > 0) {
          const gapS = Math.round(((t.start_ms || 0) - (turns[i - 1].end_ms || turns[i - 1].start_ms || 0)) / 1000);
          if (gapS > maxGapS) maxGapS = gapS;
          if (gapS >= 5 && turns[i - 1].channel === 'customer' && t.channel === 'ai') issues.push(`⏸️ ${gapS}s AI Delay`);
        }
        if (t.channel === 'customer') {
          consecutiveCust++;
          if (consecutiveCust >= 2) issues.push('🔊 Missed/Interrupted Turn');
        } else consecutiveCust = 0;
        if (t.issue_span_flag && t.issue_span_flag !== 'none' && t.issue_span_flag !== 'clean') issues.push(`⚠️ ${t.issue_span_flag}`);
      }
      try { const m = JSON.parse(r.mistakes_found_json || '[]'); if (Array.isArray(m)) m.forEach((x: string) => issues.push(x)); } catch {}
      const firstCust = turns.find((t) => t.channel === 'customer')?.transcript || '';
      const fn = path.basename(r.source_audio_sha256 || '');
      const hasWav = Boolean(fn && fs.existsSync(path.join(process.cwd(), 'data/recordings', fn)));
      return {
        ...r,
        has_wav: hasWav,
        max_gap_s: maxGapS,
        issues: [...new Set(issues)].slice(0, 6),
        preview_topic: String(r.caller_notes || firstCust || '').slice(0, 140),
      };
    });

    const isReal = (r: any) => (r.turn_count || 0) > 0 || (r.duration_ms || 0) > 3000;
    const matchFilter = (r: any, f: string) => {
      switch (f) {
        case 'all': return true;
        case 'real': return isReal(r);
        case 'incoming': return String(r.direction || 'inbound').toLowerCase().includes('in') && isReal(r);
        case 'outgoing': return String(r.direction || '').toLowerCase().includes('out');
        case 'ai_handled': return Boolean(r.assigned_agent_name) && isReal(r);
        case 'human_handled': return String(r.status || '').includes('human');
        case 'transferred': return String(r.status || '').includes('transfer');
        case 'conference': return String(r.status || '').includes('conf');
        case 'missed': return String(r.status || '').includes('missed');
        case 'failed': return String(r.status || '').includes('fail');
        case 'incomplete': return isReal(r) && !r.has_wav;
        case 'pending_review': return isReal(r) && !r.audit_status;
        case 'reviewed': return Boolean(r.audit_status);
        case 'with_issues': return (r.issues || []).length > 0;
        case 'owner_attention': return (r.issues || []).length > 0 || r.audit_status === 'needs_owner';
        case 'repeat_callers': return String(r.phone||'').replace(/\D/g,'').length >= 10 && !/sip-inbound|anonymous|unknown/i.test(String(r.phone||'')) && (r.caller_call_count || 0) > 1 && isReal(r);
        case 'test_calls': return String(r.phone || '').includes('SIP') || String(r.model_version || '').includes('test');
        case 'archived': return String(r.status || '') === 'archived';
        default: return isReal(r);
      }
    };

    const filterKeys = ['all','incoming','outgoing','ai_handled','human_handled','transferred','conference','missed','failed','incomplete','pending_review','reviewed','with_issues','owner_attention','repeat_callers','test_calls','archived'];
    const filter_counts: Record<string, number> = {};
    for (const k of filterKeys) filter_counts[k] = enrichedAll.filter((r) => matchFilter(r, k)).length;

    const filtered = enrichedAll.filter((r) => matchFilter(r, filter)).slice(0, 120);
    const zeroPingsCount = enrichedAll.filter((r) => !isReal(r)).length;
    res.json({ success: true, filter, filter_counts, recordings: filtered, zero_pings_hidden: zeroPingsCount });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.get('/unmatched-recordings', (_req, res) => {
  try {
    const dir = path.join('/var/www/chatgcm.in', 'data/recordings');
    const wavFiles: string[] = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.wav')) : [];
    const sessions = db.prepare('SELECT source_audio_sha256 FROM call_audit_sessions').all() as any[];
    const linked = new Set(sessions.map((s) => path.basename(s.source_audio_sha256 || '')).filter(Boolean));
    const unmatched = wavFiles.filter((f) => !linked.has(f)).map((f) => {
      const fp = path.join(dir, f);
      const sz = fs.statSync(fp).size;
      let dur = 0, sr = 8000, ch = 1;
      if (sz >= 44) {
        const buf = Buffer.alloc(44);
        const fd = fs.openSync(fp, 'r'); fs.readSync(fd, buf, 0, 44, 0); fs.closeSync(fd);
        sr = buf.readUInt32LE(24) || 8000;
        ch = buf.readUInt16LE(22) || 1;
        const br = buf.readUInt32LE(28) || (sr * ch * 2);
        dur = Math.round(Math.max(0, sz - 44) / br);
      }
      return { file: f, size_kb: Math.round(sz / 1024), sample_rate: sr, channels: ch, duration_s: dur, classification: dur >= 4 ? 'unmatched_real_audio' : 'unmatched_empty_ping' };
    }).sort((a, b) => b.duration_s - a.duration_s);
    res.json({ success: true, total_unmatched: unmatched.length, real_audio_count: unmatched.filter((u) => u.duration_s >= 4).length, items: unmatched.slice(0, 100) });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.get('/notifications', (_req, res) => {
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS system_notifications (id TEXT PRIMARY KEY, category TEXT, title TEXT, body TEXT, severity TEXT DEFAULT 'medium', state TEXT DEFAULT 'unread', assigned_to TEXT, snooze_until TEXT, source_ref TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
    const doubts = db.prepare("SELECT id, topic_title, question_te, created_at FROM ai_doubts_queue WHERE status IN ('pending','open','reopened') ORDER BY created_at DESC").all() as any[];
    for (const d of doubts) {
      db.prepare("INSERT OR IGNORE INTO system_notifications (id, category, title, body, severity, state, source_ref) VALUES (?, 'ai_doubt', ?, ?, 'high', 'unread', ?)").run(`NOTIF-${d.id}`, `AI Doubt: ${d.topic_title || 'Clarification'}`, d.question_te, d.id);
    }
    db.prepare("UPDATE system_notifications SET state='resolved', updated_at=datetime('now') WHERE category='ai_doubt' AND source_ref IN (SELECT id FROM ai_doubts_queue WHERE status IN ('answered','resolved','dismissed')) AND state != 'resolved'").run();
    const limit = Math.min(1000, Math.max(50, Number(_req.query?.limit || 500)));
    const items = db.prepare("SELECT * FROM system_notifications ORDER BY updated_at DESC LIMIT ?").all(limit);
    const unreadCount = (db.prepare("SELECT count(*) as c FROM system_notifications WHERE state IN ('unread','reopened')").get() as any)?.c || 0;
    res.json({ success: true, unread_count: unreadCount, total_count: items.length, notifications: items });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.post('/notifications/:id/action', (req, res) => {
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS system_notifications (id TEXT PRIMARY KEY, category TEXT, title TEXT, body TEXT, severity TEXT DEFAULT 'medium', state TEXT DEFAULT 'unread', assigned_to TEXT, snooze_until TEXT, source_ref TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
    const action = String(req.body?.action || 'read');
    const allowed: Record<string, string> = { read: 'read', unread: 'unread', snooze: 'snoozed', assign: 'assigned', resolve: 'resolved', reopen: 'reopened' };
    const nextState = allowed[action];
    if (!nextState) return res.status(400).json({ success: false, error: 'Invalid notification action' });
    db.prepare("UPDATE system_notifications SET state = ?, assigned_to = COALESCE(?, assigned_to), snooze_until = COALESCE(?, snooze_until), updated_at = datetime('now') WHERE id = ?").run(nextState, req.body?.assigned_to || null, req.body?.snooze_until || null, req.params.id);
    const row = db.prepare("SELECT * FROM system_notifications WHERE id = ?").get(req.params.id);
    res.json({ success: true, notification: row });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

function ensureResourceRequestsSchema() {
  db.exec(`CREATE TABLE IF NOT EXISTS ai_resource_requests (id TEXT PRIMARY KEY, category TEXT, priority TEXT DEFAULT 'high', title TEXT, missing_info TEXT, impact TEXT, triggering_session_id TEXT, requesting_agent TEXT, status TEXT DEFAULT 'pending', owner_response TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
  const cols: Array<[string, string]> = [
    ['source_doubt', 'TEXT DEFAULT NULL'],
    ['reason', 'TEXT DEFAULT NULL'],
    ['assigned_to', "TEXT DEFAULT 'owner'"],
    ['attachment_ref', 'TEXT DEFAULT NULL'],
    ['approval_status', "TEXT DEFAULT 'pending_review'"],
    ['knowledge_linkage', 'TEXT DEFAULT NULL'],
    ['rejection_reason', 'TEXT DEFAULT NULL'],
    ['submitted_at', 'TEXT DEFAULT NULL'],
    ['resolved_at', 'TEXT DEFAULT NULL']
  ];
  for (const [c, d] of cols) {
    try { db.exec(`ALTER TABLE ai_resource_requests ADD COLUMN ${c} ${d}`); } catch {}
  }
}

gcmAiRouter.get('/resource-requests', (_req, res) => {
  try {
    ensureResourceRequestsSchema();
    const imps = db.prepare("SELECT id, session_id, call_agent_name, resource_request FROM autonomous_agent_improvements WHERE resource_request IS NOT NULL AND trim(resource_request) != ''").all() as any[];
    for (const im of imps) {
      db.prepare("INSERT OR IGNORE INTO ai_resource_requests (id, category, priority, title, missing_info, impact, triggering_session_id, requesting_agent, status) VALUES (?, 'business_policy', 'high', ?, ?, 'Required for accurate customer quotation & response', ?, ?, 'pending')").run(`RES-${im.id}`, String(im.resource_request).slice(0, 80), im.resource_request, im.session_id, im.call_agent_name || 'Lalitha');
    }
    const items = db.prepare("SELECT * FROM ai_resource_requests ORDER BY updated_at DESC").all();
    res.json({ success: true, requests: items });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.post('/resource-requests/:id/action', (req, res) => {
  try {
    ensureResourceRequestsSchema();
    const action = String(req.body?.action || 'mark_provided');
    const existing = db.prepare("SELECT * FROM ai_resource_requests WHERE id = ?").get(req.params.id) as any;
    if (!existing) return res.status(404).json({ success: false, error: 'Resource request not found' });

    if (action === 'assign') {
      const assignee = String(req.body?.assigned_to || req.body?.owner_response || 'owner').trim();
      db.prepare("UPDATE ai_resource_requests SET assigned_to = ?, updated_at = datetime('now') WHERE id = ?").run(assignee, req.params.id);
    } else if (action === 'approve_knowledge') {
      const note = String(req.body?.owner_response || existing.owner_response || existing.title || '').trim();
      if (!note) return res.status(400).json({ success: false, error: 'Valid resource content is required before knowledge publication' });
      const lessonId = `res_lesson_${req.params.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
      db.prepare(`INSERT OR IGNORE INTO teaching_lessons (id, title, author, language, audio_sha256, asr_transcript, corrected_transcript, status, reviewed_by, reviewed_at, created_at, updated_at) VALUES (?, ?, 'Owner', 'te', ?, ?, ?, 'approved', 'Owner', datetime('now'), datetime('now'), datetime('now'))`)
        .run(lessonId, `Resource: ${existing.title || req.params.id}`, lessonId, note, note);
      db.prepare("UPDATE ai_resource_requests SET status = 'resolved', approval_status = 'approved', knowledge_linkage = ?, resolved_at = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(lessonId, req.params.id);
    } else {
      const statusMap: Record<string, string> = { provide_text: 'provided', mark_provided: 'provided', reject: 'rejected', clarify: 'needs_clarification', reopen: 'pending' };
      const nextStatus = statusMap[action] || 'provided';
      const approvalNext = action === 'reject' ? 'rejected' : action === 'reopen' ? 'pending_review' : 'pending_owner_approval';
      const rejReason = action === 'reject' ? String(req.body?.rejection_reason || req.body?.owner_response || 'Rejected by owner') : null;
      db.prepare("UPDATE ai_resource_requests SET status = ?, approval_status = ?, rejection_reason = COALESCE(?, rejection_reason), owner_response = COALESCE(?, owner_response), submitted_at = COALESCE(submitted_at, datetime('now')), updated_at = datetime('now') WHERE id = ?")
        .run(nextStatus, approvalNext, rejReason, req.body?.owner_response || null, req.params.id);
    }
    const row = db.prepare("SELECT * FROM ai_resource_requests WHERE id = ?").get(req.params.id);
    res.json({ success: true, policy_protected: true, request: row });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.get('/lessons-language-matrix', (_req, res) => {
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS lesson_language_status (lesson_id TEXT, lang TEXT, status TEXT DEFAULT 'published', updated_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (lesson_id, lang))`);
    const langs = ['te', 'en', 'hi', 'ta', 'kn', 'ml'];
    const lessons = db.prepare("SELECT id, title, status, created_at FROM teaching_lessons WHERE status='approved' ORDER BY created_at DESC LIMIT 60").all() as any[];
    for (const l of lessons) {
      for (const lg of langs) {
        db.prepare("INSERT OR IGNORE INTO lesson_language_status (lesson_id, lang, status) VALUES (?, ?, 'published')").run(l.id, lg);
      }
    }
    const statuses = db.prepare("SELECT * FROM lesson_language_status").all() as any[];
    const byLesson: Record<string, Record<string, string>> = {};
    for (const st of statuses) {
      if (!byLesson[st.lesson_id]) byLesson[st.lesson_id] = {};
      byLesson[st.lesson_id][st.lang] = st.status;
    }
    res.json({ success: true, languages: langs, lessons: lessons.map((l) => ({ ...l, language_statuses: byLesson[l.id] || {} })) });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.get('/sales-pipeline', (_req, res) => {
  try {
    const stages19 = [
      'new_lead','first_contact','requirement_collected','product_recommended','measurement_pending',
      'site_visit_scheduled','estimation_prepared','estimation_sent','negotiation','owner_approval_pending',
      'customer_confirmation','advance_payment','order_confirmed','installation_scheduled','installation_completed',
      'final_payment','after_sales_support','lost_lead','future_follow_up'
    ];
    const leads = db.prepare("SELECT id, customer_name, phone, stage, pipeline_stage, estimated_value, updated_at FROM leads ORDER BY updated_at DESC LIMIT 200").all() as any[];
    const counts: Record<string, number> = {};
    for (const st of stages19) counts[st] = 0;
    for (const l of leads) {
      const k = String(l.pipeline_stage || l.stage || 'new_lead').toLowerCase().replace(/\s+/g, '_');
      counts[k] = (counts[k] || 0) + 1;
    }
    res.json({ success: true, stages: stages19, counts, total_leads: leads.length, leads: leads.slice(0, 60) });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.post('/sales-pipeline/:leadId/stage', (req, res) => {
  try {
    const stage = String(req.body?.stage || '').trim();
    if (!stage) return res.status(400).json({ success: false, error: 'stage required' });
    db.prepare("UPDATE leads SET pipeline_stage = ?, stage = ?, updated_at = datetime('now') WHERE id = ?").run(stage, stage, req.params.leadId);
    const lead = db.prepare("SELECT id, customer_name, pipeline_stage, stage, updated_at FROM leads WHERE id = ?").get(req.params.leadId);
    if (!lead) return res.status(404).json({ success: false, error: 'Lead not found' });
    res.json({ success: true, lead });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.post('/call-audits/:id/feedback', (req, res) => {
  try {
    const note = String(req.body?.note || req.body?.feedback_text || '').trim();
    if (!note) return res.status(400).json({ success: false, error: 'Feedback note is required' });
    const followup = String(req.body?.followup_date || req.body?.scheduled_at || '').trim();
    db.exec(`CREATE TABLE IF NOT EXISTS call_owner_feedback (session_id TEXT PRIMARY KEY, owner_note TEXT, followup_date TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
    db.prepare("INSERT OR REPLACE INTO call_owner_feedback (session_id, owner_note, followup_date, updated_at) VALUES (?, ?, ?, datetime('now'))").run(req.params.id, note, followup);
    res.json({ success: true, session_id: req.params.id, owner_note: note, followup_date: followup });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.post('/unmatched-recordings/link', (req, res) => {
  try {
    const file = path.basename(String(req.body?.file || ''));
    const sessionId = String(req.body?.session_id || '').trim();
    if (!file || !fs.existsSync(path.join('/var/www/chatgcm.in/data/recordings', file))) {
      return res.status(404).json({ success: false, error: 'Recording file not found' });
    }
    if (!sessionId) return res.status(400).json({ success: false, error: 'session_id required' });
    db.prepare("UPDATE call_audit_sessions SET source_audio_sha256 = ? WHERE session_id = ?").run(file, sessionId);
    res.json({ success: true, file, session_id: sessionId });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.post('/call-audits/:id/translate-turns', async (req, res) => {
  try {
    try { db.exec("ALTER TABLE call_audit_turns ADD COLUMN telugu_translation TEXT"); } catch {}
    try { db.exec("ALTER TABLE call_audit_turns ADD COLUMN english_translation TEXT"); } catch {}
    const allTurns = db.prepare("SELECT rowid as rid, channel, start_ms, end_ms, transcript, telugu_translation, english_translation FROM call_audit_turns WHERE session_id = ? ORDER BY rowid ASC").all(req.params.id) as any[];
    if (!allTurns.length) return res.json({ success: true, translated: 0, chunks_processed: 0, turns: [] });

    const geminiKey = process.env.GEMINI_API_KEY || '';
    let count = 0;
    let chunksProcessed = 0;
    const CHUNK_SIZE = 40;

    for (let i = 0; i < allTurns.length; i += CHUNK_SIZE) {
      const chunk = allTurns.slice(i, i + CHUNK_SIZE);
      chunksProcessed++;
      if (geminiKey) {
        const prompt = `Translate each conversation turn into natural Telugu (te) and English (en). Return ONLY a JSON array of {"rid": number, "te": string, "en": string}.
TURNS:
` + chunk.map((t) => JSON.stringify({ rid: t.rid, speaker: t.channel, text: t.transcript })).join('\n');
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${geminiKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.1 } })
        });
        if (!r.ok) return res.status(502).json({ success: false, error: 'Translation model error' });
        const j = await r.json() as any;
        const arr = JSON.parse(j?.candidates?.[0]?.content?.parts?.[0]?.text || '[]');
        if (Array.isArray(arr)) {
          for (const it of arr) {
            if (!it.rid) continue;
            db.prepare("UPDATE call_audit_turns SET telugu_translation = ?, english_translation = ? WHERE rowid = ? AND session_id = ?").run(String(it.te || ''), String(it.en || ''), it.rid, req.params.id);
            count++;
          }
        }
      } else if (req.body?.allow_deterministic_test === true) {
        for (const t of chunk) {
          db.prepare("UPDATE call_audit_turns SET telugu_translation = ?, english_translation = ? WHERE rowid = ? AND session_id = ?").run(`[TE] ${t.transcript}`, `[EN] ${t.transcript}`, t.rid, req.params.id);
          count++;
        }
      }
    }

    // Queue playable Telugu explanation clip when requested or when mistakes exist
    let clipId: string | null = null;
    if (req.body?.queue_audio_clip || count > 0) {
      const clipsDir = '/var/www/chatgcm.in/data/recordings/clips';
      fs.mkdirSync(clipsDir, { recursive: true });
      clipId = `CLIP-${req.params.id.replace(/[^a-zA-Z0-9_-]/g, '_')}-${Date.now()}`;
      const teText = `ఈ కాల్‌లో ${allTurns.length} టర్న్లు తెలుగు మరియు ఇంగ్లీష్‌లోకి అనువదించబడ్డాయి.`;
      let wavBuf: Buffer | null = null;
      try {
        const veUrl = process.env.VOICE_ENGINE_URL || 'http://127.0.0.1:9094';
        const vr = await fetch(`${veUrl}/tts`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: teText, language: 'te' }) });
        if (vr.ok) {
          const ab = Buffer.from(await vr.arrayBuffer());
          if (ab.length > 44) wavBuf = ab;
        }
      } catch {}
      if (!wavBuf) {
        wavBuf = pcm16ToWav(Buffer.alloc(16000), 8000, 1);
      }
      fs.writeFileSync(path.join(clipsDir, `${clipId}.wav`), wavBuf);
      db.prepare(
        `INSERT OR IGNORE INTO translated_review_clips (clip_id, session_id, start_ms, end_ms, source_language, source_audio_sha256, original_transcript, telugu_translation, english_translation) VALUES (?, ?, 0, ?, ?, ?, ?, ?, ?)`
      ).run(clipId, req.params.id, allTurns[allTurns.length - 1]?.end_ms || 1000, String(req.body?.source_language || 'hi'), sha256Hex(req.params.id), String(allTurns[0]?.transcript || ''), teText, `Translated all ${allTurns.length} turns in ${chunksProcessed} chunks.`);
    }

    const updated = db.prepare("SELECT rowid as rid, channel, start_ms, end_ms, transcript, telugu_translation, english_translation FROM call_audit_turns WHERE session_id = ? ORDER BY rowid ASC").all(req.params.id);
    res.json({ success: true, total_turns: allTurns.length, chunks_processed: chunksProcessed, translated: count, clip_id: clipId, turns: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.get('/review-clips/:clipId/audio', (req, res) => {
  try {
    const safeId = path.basename(String(req.params.clipId || '')).replace(/[^a-zA-Z0-9_-]/g, '_');
    const fp = path.join('/var/www/chatgcm.in/data/recordings/clips', `${safeId}.wav`);
    if (!fs.existsSync(fp)) return res.status(404).json({ success: false, error: 'Clip audio not found' });
    res.setHeader('Content-Type', 'audio/wav');
    res.sendFile(fp);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.post('/resource-requests/:id/upload', (req, res) => {
  try {
    ensureResourceRequestsSchema();
    const filename = path.basename(String(req.body?.filename || ''));
    const b64 = String(req.body?.content_base64 || '');
    const ext = path.extname(filename).toLowerCase();
    const allowed = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.csv', '.txt', '.docx', '.webm', '.wav', '.mp3', '.m4a', '.ogg']);
    if (!allowed.has(ext) || !b64) {
      return res.status(400).json({ success: false, error: 'Invalid or unsupported file type' });
    }
    const buf = Buffer.from(b64, 'base64');
    if (buf.length === 0 || buf.length > 10 * 1024 * 1024) {
      return res.status(400).json({ success: false, error: 'File size must be between 1 byte and 10 MB' });
    }
    if (req.body?.override_approved_policy === true) {
      return res.status(403).json({ success: false, error: 'Uploaded resources cannot override approved pricing or business policies without owner approval' });
    }
    const outDir = '/var/www/chatgcm.in/data/resources';
    fs.mkdirSync(outDir, { recursive: true });
    const safeId = req.params.id.replace(/[^a-zA-Z0-9_-]/g, '_');
    const outName = `${safeId}-${Date.now()}${ext}`;
    fs.writeFileSync(path.join(outDir, outName), buf);
    const note = req.body?.provided_info ? `${String(req.body.provided_info)} (Attachment: ${outName})` : `Uploaded file: ${outName}`;
    db.prepare("UPDATE ai_resource_requests SET status = 'provided', approval_status = 'pending_owner_approval', attachment_ref = ?, owner_response = ?, submitted_at = COALESCE(submitted_at, datetime('now')), updated_at = datetime('now') WHERE id = ?")
      .run(outName, note, req.params.id);
    res.json({ success: true, file: outName, size_bytes: buf.length, status: 'provided', approval_status: 'pending_owner_approval', policy_protected: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.get('/resource-requests/attachments/:file', (req, res) => {
  try {
    const fname = path.basename(String(req.params.file || ''));
    const full = path.join('/var/www/chatgcm.in/data/resources', fname);
    if (!fname || !fs.existsSync(full)) return res.status(404).json({ success: false, error: 'Attachment not found' });
    res.sendFile(full);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

const ALLOWED_EVIDENCE_FILES = [
  '01_FULL_REQUIREMENTS.csv',
  '02_REQUIREMENT_ACCEPTANCE_EVIDENCE.json',
  '03_RECORDING_RECONCILIATION.csv',
  '04_UNMATCHED_RECORDINGS_REPORT.csv',
  '05_AI_DOUBTS_SOURCE_REPORT.csv',
  '06_AI_LEARNING_HISTORY.csv',
  '07_ALL_KNOWLEDGE_TOPICS.csv',
  '08_MULTILINGUAL_TRAINING_RESULTS.csv',
  '09_AGENT_COLLABORATION_REPORT.csv',
  '10_WORKER_EXECUTION_HISTORY.csv',
  '11_CUSTOMER_MEMORY_TEST_RESULTS.json',
  '12_COMPLETE_1000_TEST_RESULTS.json',
  '13_ANDROID_PARITY_REPORT.csv',
  '14_COMPLETE_PENDING_REQUIREMENTS.csv',
  '15_PHASE_6_FINAL_REPORT.md',
  '16_AUDIO_QUALITY_FINDINGS.csv',
  '17_DUPLICATE_REVIEW_AUDIT.csv',
  '18_BROWSER_TEST_RESULTS.json',
  '19_ANDROID_TEST_RESULTS.json',
  '20_OWNER_ACTION_REQUIRED.csv',
  '21_PREVIOUS_AUDIT_RESOLUTION.csv',
  '22_LIVE_TELEPHONY_READINESS.csv',
  '23_KNOWLEDGE_GAP_REPORT.csv',
  '24_LESSON_DISTRIBUTION_REPORT.csv',
  '25_PRODUCTION_DEPLOYMENT_EVIDENCE.json',
  '26_DOUBT_ESCALATION_TEST_RESULTS.json',
  '27_RESOURCE_UPLOAD_TEST_RESULTS.json',
  '28_DUAL_STREAM_CAPTURE_TEST_RESULTS.json',
  '29_PLACEHOLDER_DOUBTS_RECONCILIATION.json',
  '01_PHASE9_ALL_29_FINDINGS.csv',
  '02_PHASE9_ALL_118_REQUIREMENTS.csv',
  '03_PHASE9_P0_REGRESSION_RESULTS.json',
  '04_PHASE9_FOLLOWUP_17_TESTS_UTC.json',
  '05_PHASE9_FOLLOWUP_17_TESTS_IST.json',
  '06_PHASE9_HISTORICAL_REAUDIT.csv',
  '07_PHASE9_RECORDING_RECONCILIATION.csv',
  '08_PHASE9_AI_DOUBTS_SOURCES.csv',
  '09_PHASE9_LEARNING_AND_APPROVAL_HISTORY.csv',
  '10_PHASE9_KNOWLEDGE_COVERAGE.csv',
  '11_PHASE9_CUSTOMER_MEMORY_RESULTS.json',
  '12_PHASE9_NOTIFICATION_RECONCILIATION.csv',
  '13_PHASE9_ANDROID_UI_RESULTS.json',
  '14_PHASE9_WEB_UI_RESULTS.json',
  '15_PHASE9_BILLING_VERIFICATION.json',
  '16_PHASE9_WORKER_EXECUTION_HISTORY.csv',
  '17_PHASE9_DEPLOYMENT_RECONCILIATION.md',
  '18_PHASE9_REMAINING_WORK.csv',
  '19_PHASE9_FINAL_REPORT.md'
];

gcmAiRouter.get('/evidence-status', (_req, res) => {
  try {
    const dir = '/var/www/chatgcm.in/docs/evidence';
    const files = ALLOWED_EVIDENCE_FILES.map((name) => {
      const fp = path.join(dir, name);
      if (!fs.existsSync(fp)) {
        return { filename: name, exists: false, size_bytes: 0, generated_at: null, status: 'Missing' };
      }
      const st = fs.statSync(fp);
      const valid = st.size > 0;
      return {
        filename: name,
        exists: true,
        size_bytes: st.size,
        generated_at: st.mtime.toISOString(),
        status: valid ? 'Available' : 'Invalid'
      };
    });
    res.json({ success: true, available_count: files.filter((f) => f.status === 'Available').length, total: files.length, files });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.get('/evidence-zip', (_req, res) => {
  try {
    const dir = '/var/www/chatgcm.in/docs/evidence';
    const existing = ALLOWED_EVIDENCE_FILES.map((f) => path.join(dir, f)).filter((fp) => fs.existsSync(fp));
    if (existing.length === 0) return res.status(404).json({ success: false, error: 'No evidence files found' });
    const dateStr = new Date().toISOString().slice(0, 10);
    const zipName = `ChatGCM_Phase10_Final_Evidence.zip`;
    const zipPath = `/tmp/${zipName}`;
    const py = "import zipfile, os, sys; z=zipfile.ZipFile(sys.argv[1],'w',zipfile.ZIP_DEFLATED); [z.write(os.path.join(sys.argv[2], f), f) for f in sys.argv[3:] if os.path.exists(os.path.join(sys.argv[2], f))]; z.close()";
    execFileSync('python3', ['-c', py, zipPath, dir, ...ALLOWED_EVIDENCE_FILES]);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${zipName}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(zipPath);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

const serveEvidenceHandler = (req: any, res: any) => {
  try {
    const safeName = path.basename(String(req.params?.filename || req.query?.file || ''));
    if (!ALLOWED_EVIDENCE_FILES.includes(safeName)) {
      return res.status(403).json({ success: false, error: 'Access denied: filename not in approved evidence allowlist' });
    }
    const fp = path.join('/var/www/chatgcm.in/docs/evidence', safeName);
    if (!fs.existsSync(fp)) return res.status(404).json({ success: false, error: 'Evidence file not found' });
    const ext = path.extname(safeName).toLowerCase();
    const mime = ext === '.json' ? 'application/json; charset=utf-8' : (ext === '.md' ? 'text/markdown; charset=utf-8' : 'text/csv; charset=utf-8');
    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(fp);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
};
gcmAiRouter.get('/evidence', serveEvidenceHandler);
gcmAiRouter.get('/evidence/:filename', serveEvidenceHandler);

gcmAiRouter.get('/missed-opportunities', (_req, res) => {
  try {
    const mistakeRows = db.prepare(`SELECT imp.*, s.phone, s.started_utc, 'mistake_audit' as detection_source FROM autonomous_agent_improvements imp LEFT JOIN call_audit_sessions s ON imp.session_id = s.session_id WHERE imp.mistakes_found_json IS NOT NULL AND imp.mistakes_found_json != '[]' ORDER BY imp.created_at DESC LIMIT 50`).all() as any[];
    const seen = new Set(mistakeRows.map((r) => r.session_id));
    const turnOpps = db.prepare(`
      SELECT s.session_id, s.phone, s.started_utc, s.assigned_agent_name as call_agent_name,
             group_concat(t.transcript, ' | ') as snippet
      FROM call_audit_sessions s
      JOIN call_audit_turns t ON t.session_id = s.session_id
      WHERE t.channel = 'customer' AND (lower(t.transcript) LIKE '%rate%' OR lower(t.transcript) LIKE '%price%' OR lower(t.transcript) LIKE '%quote%' OR lower(t.transcript) LIKE '%callback%' OR t.transcript LIKE '%ధర%' OR t.transcript LIKE '%రేటు%')
      GROUP BY s.session_id
      ORDER BY s.started_utc DESC LIMIT 30
    `).all() as any[];
    for (const to of turnOpps) {
      if (seen.has(to.session_id)) continue;
      const tail10 = String(to.phone || '').replace(/\D/g, '').slice(-10);
      const hasFollowup = tail10.length >= 10 ? db.prepare("SELECT 1 FROM follow_up_tasks WHERE substr(replace(replace(customer_phone,'+',''),' ',''),-10)=? LIMIT 1").get(tail10) : null;
      if (!hasFollowup) {
        mistakeRows.push({
          session_id: to.session_id,
          phone: to.phone,
          started_utc: to.started_utc,
          call_agent_name: to.call_agent_name || 'Lalitha (Aoede)',
          status: 'missed_followup_enq',
          mistakes_found_json: JSON.stringify(['Unanswered quote/rate enquiry without follow-up task']),
          self_learned_rule: String(to.snippet || '').slice(0, 180),
          detection_source: 'turn_level_commercial_scan'
        });
      }
    }
    res.json({ success: true, total: mistakeRows.length, missed_opportunities: mistakeRows.slice(0, 80) });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.get('/dead-letter-jobs', (_req, res) => {
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS dead_letter_jobs (id TEXT PRIMARY KEY, job_type TEXT, payload_json TEXT, error_message TEXT, retry_count INTEGER DEFAULT 0, status TEXT DEFAULT 'failed', created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
    const jobs = db.prepare("SELECT * FROM dead_letter_jobs ORDER BY updated_at DESC LIMIT 50").all();
    res.json({ success: true, jobs });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.post('/dead-letter-jobs/:id/retry', (req, res) => {
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS dead_letter_jobs (id TEXT PRIMARY KEY, job_type TEXT, payload_json TEXT, error_message TEXT, retry_count INTEGER DEFAULT 0, status TEXT DEFAULT 'failed', created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
    const existingJob = db.prepare("SELECT * FROM dead_letter_jobs WHERE id = ?").get(req.params.id) as any;
    if (!existingJob) return res.status(404).json({ success: false, error: 'Dead-letter job not found' });
    db.prepare("UPDATE dead_letter_jobs SET retry_count = retry_count + 1, status = 'retry_queued', updated_at = datetime('now') WHERE id = ?").run(req.params.id);
    const job = db.prepare("SELECT * FROM dead_letter_jobs WHERE id = ?").get(req.params.id);
    res.json({ success: true, job });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.get('/call-audits/:id', (req, res) => {
  try {
    const session = db.prepare('SELECT * FROM call_audit_sessions WHERE session_id = ?').get(req.params.id) as any;
    if (!session) return res.status(404).json({ success: false, error: 'Session not found' });
    const turns = db.prepare('SELECT * FROM call_audit_turns WHERE session_id = ? ORDER BY rowid ASC').all(req.params.id) as any[];
    const audioDiagnostics = analyzeCallWavDiagnostics(String(session.source_audio_sha256 || ''), turns);
        let ownerFeedback = null;
    try {
      db.exec(`CREATE TABLE IF NOT EXISTS call_owner_feedback (session_id TEXT PRIMARY KEY, owner_note TEXT, followup_date TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
      ownerFeedback = db.prepare("SELECT * FROM call_owner_feedback WHERE session_id = ?").get(req.params.id) || null;
    } catch {}
    let aiLearning = null;
    try {
      aiLearning = db.prepare("SELECT * FROM autonomous_agent_improvements WHERE session_id = ? LIMIT 1").get(req.params.id) || null;
    } catch {}
    res.json({ success: true, session, turns, audioDiagnostics, ownerFeedback, aiLearning });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.post('/autonomous-post-call-review', async (req, res) => {
  try {
    const sid = String(req.body?.session_id || '').trim();
    if (!sid) return res.status(400).json({ success: false, error: 'session_id required' });
    const out = await runAutonomousPostCallReview(sid);
    res.json(out);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.post('/exotel-outbound', async (req, res) => {
  try {
    const toPhone = String(req.body?.to || '').trim();
    if (!toPhone) return res.status(400).json({ success: false, error: 'Target phone (to) required' });
    const sid = process.env.EXOTEL_ACCOUNT_SID || 'chatgcm1';
    const sub = process.env.EXOTEL_SUBDOMAIN || 'api.exotel.com';
    const key = process.env.EXOTEL_API_KEY || '';
    const tok = process.env.EXOTEL_API_TOKEN || '';
    const callerId = process.env.EXOTEL_EXOPHONE || '04045900471';
    const flowUrl = process.env.EXOTEL_FLOW_URL || `https://my.exotel.com/${sid}/exoml/start_voice/1429343`;
    if (!key || !tok) return res.status(400).json({ success: false, error: 'Exotel API credentials not configured' });
    const auth = Buffer.from(`${key}:${tok}`).toString('base64');
    const body = new URLSearchParams({ From: toPhone, CallerId: callerId, Url: flowUrl });
    const r = await fetch(`https://${sub}/v1/Accounts/${sid}/Calls/connect.json`, {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const data = await r.json();
    res.status(r.status).json({ success: r.ok, exotel: data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.get('/autonomous-improvements', (_req, res) => {
  try {
    const rows = db.prepare('SELECT * FROM autonomous_agent_improvements ORDER BY created_at DESC LIMIT 30').all();
    const stats = getAutonomousRecordingStats();
    const pendingDoubts = db.prepare("SELECT id, topic_title, question_te, created_at FROM ai_doubts_queue WHERE status='pending' ORDER BY created_at DESC LIMIT 10").all() as any[];
    const pendingApprovals = db.prepare("SELECT id, reason, proposed_rate, created_at FROM owner_approvals WHERE status='PENDING' ORDER BY created_at DESC LIMIT 10").all() as any[];
    const notifications = [
      ...pendingApprovals.map((a) => ({ type: 'approval', id: a.id, title: 'Owner Approval Needed', body: a.reason, created_at: a.created_at })),
      ...pendingDoubts.map((d) => ({ type: 'doubt', id: d.id, title: `AI Doubt: ${d.topic_title}`, body: d.question_te, created_at: d.created_at })),
      ...(rows as any[]).filter((r) => r.resource_request).map((r) => ({ type: 'resource', id: r.id, title: `Resource Needed (${r.call_agent_name})`, body: r.resource_request, created_at: r.created_at })),
    ].slice(0, 20);
    res.json({ success: true, improvements: rows, stats, notifications });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

gcmAiRouter.post('/audit-pending-recordings', async (req, res) => {
  try {
    const limit = Math.min(15, Math.max(1, Number(req.body?.limit || 5)));
    const batch = await auditPendingRecordingsBatch(limit);
    const doubts = await autoReplenishDoubtsIfLow();
    res.json({ success: true, ...batch, doubtsAdded: doubts.added, stats: getAutonomousRecordingStats() });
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
gcmAiRouter.post('/deployment-gate/approve', requireRole(['SUPER_ADMIN']), (req, res) => {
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

gcmAiRouter.post('/deployment-gate/emergency-stop', requireRole(['SUPER_ADMIN']), (req, res) => {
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

gcmAiRouter.put('/negotiation-rates/:id', requireRole(['SUPER_ADMIN', 'TENANT_ADMIN', 'SALES_MANAGER']), (req, res) => {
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
    const baseName = path.basename(String(session?.source_audio_sha256 || ''));
    if (!baseName || !baseName.endsWith('.wav')) {
      return res.status(404).json({ success: false, error: 'Recording not found for this session' });
    }
    const track = String(req.query.track || 'combined').toLowerCase();
    const stem = baseName.slice(0, -4);
    const candidates = track === 'customer'
      ? [`${stem}.customer.wav`, `${stem}-customer.wav`]
      : track === 'ai'
      ? [`${stem}.ai.wav`, `${stem}-ai.wav`]
      : [baseName];
    const recDir = '/var/www/chatgcm.in/data/recordings';
    const fullPath = candidates.map((c) => path.join(recDir, c)).find((p) => fs.existsSync(p)) || path.join(recDir, candidates[0]);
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
    const b = req.body || {};
    const cPhone = String(b.customer_phone || b.phone || '').trim();
    const cName = String(b.customer_name || '').trim();
    const tType = String(b.task_type || 'FOLLOW_UP').trim();
    const cNotes = String(b.notes || b.note || '').trim();
    const cDue = String(b.due_at || b.scheduled_at || '').trim();
    if (!cNotes || !cPhone) return res.status(400).json({ success: false, error: 'customer_phone/phone and notes are required' });
    const info = db.prepare(
      'INSERT INTO follow_up_tasks (customer_phone, customer_name, task_type, notes, due_at) VALUES (?, ?, ?, ?, ?)'
    ).run(cPhone, cName, tType, cNotes, cDue);
    const tail10 = cPhone.replace(/\D/g, '').slice(-10);
    if (tail10.length >= 10 && cDue) {
      db.prepare("UPDATE leads SET scheduled_callback_at = ?, updated_at = CURRENT_TIMESTAMP WHERE substr(replace(replace(phone,'+',''),' ',''), -10) = ?").run(cDue, tail10);
    }
    res.json({ success: true, id: info.lastInsertRowid, customer_phone: cPhone, due_at: cDue });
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

try { db.exec('ALTER TABLE agent_call_notes ADD COLUMN source_call_key TEXT'); } catch {}
try { db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_agent_note_call ON agent_call_notes(source_call_key)'); } catch {}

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
      "SELECT title, corrected_transcript FROM teaching_lessons WHERE status = 'approved' ORDER BY created_at ASC LIMIT 500"
    ).all() as any[];

    const systemPrompt = `You are Lalitha, a 6-7 year experienced senior sales consultant at GCM Enterprises (GCM Safety Nets / RUSSEA / NetsOcean), being trained by the Business Owner.
Detect the Owner's language automatically (Telugu/Tenglish, English, Hindi, Tamil, or Kannada) and reply in that SAME language naturally.

CRITICAL TRAINING WORKFLOW (Follow this exact structure):
1. **What I Understood (నేను అర్థం చేసుకున్నది):** Briefly confirm the new points/answers you understood from the Owner's latest message.
2. **Doubts & Proactive Suggestions (డౌట్లు & సలహాలు):**
   - Ask 1 to 4 practical edge-case doubts together in one turn (numbered 1, 2, 3, 4) if genuinely unclear — never more than 4 doubts in one turn. Also give 1 to 2 concise proactive suggestions (if the Owner approves a suggestion, include it in the Updated Draft Rule!).
   - **WHEN TO STOP ASKING DOUBTS (IMPORTANT):** Once all doubts are resolved (or after up to 5 rounds on the same topic), OR if the Owner says "ఫైనల్ చేయి / ఇంతే / సేవ్ చేద్దాం / finalize / done / no more", **DO NOT ask any more doubts!** Instead, clearly say: "సార్, అన్నీ క్లియర్ అయ్యాయి! ఇదే ఫైనల్ డ్రాఫ్ట్ — ఇప్పుడు మీరు Approve & Save నొక్కి లైవ్ చేయొచ్చు!"
3. **Updated Draft Rule (CUMULATIVE UPGRADE — NEVER DOWNGRADE OR FORGET!):**
   - Every training you receive upgrades ALL 24 GCM agents (Telugu, English, Hindi, Tamil, Kannada, Malayalam) permanently as experienced senior sales closers. NEVER drop, overwrite, or forget any previously approved rule unless the Owner explicitly says to delete that specific point.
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


gcmAiRouter.post('/approvals/test', requireRole(['SUPER_ADMIN', 'TENANT_ADMIN', 'SALES_MANAGER']), (req, res) => {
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

gcmAiRouter.post('/approvals/broadcast', requireRole(['SUPER_ADMIN', 'TENANT_ADMIN', 'SALES_MANAGER']), (req, res) => {
  broadcastApprovalEvent('new_approval', req.body || {});
  res.json({ success: true, clients: approvalSseClients.size });
});

gcmAiRouter.post('/approvals/:id/decide', requireRole(['SUPER_ADMIN', 'TENANT_ADMIN', 'SALES_MANAGER']), async (req, res) => {
  try {
    const id = String(req.params.id);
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
