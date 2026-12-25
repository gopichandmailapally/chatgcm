import http from 'node:http';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import dotenv from 'dotenv';
import { initDatabase } from './db/database.js';
import { chatRouter } from './api/chat-routes.js';
import { crmRouter } from './api/crm-routes.js';
import { calculatorRouter } from './api/calculator-routes.js';
import { adminRouter } from './api/admin-routes.js';
import crypto from 'node:crypto';
import { db } from './db/database.js';
import { handleAdminLoginWithOtp, handleVerifyOtp, handleResendOtp, handleForgotRequest, handleForgotReset, handleProfileRequestOtp, handleProfileUpdatePassword, handleProfileUpdateCredentials, ensureOtpSessionTables } from './api/auth-otp-service.js';
import { gcmAiRouter } from './api/gcm-ai-routes.js';
import { whatsappRouter } from './api/whatsapp-routes.js';
import { attachExotelVoiceStreamServer } from './voice/exotel-voice-stream.js';
import { startFollowUpScheduler } from './cron/follow-up-engine.js';
import { requireAuth, requireRole, requireTenantScope, extractAndVerifyToken } from './middleware/auth.js';
import { getPrivateEstimationPdfPath, verifySignedDocumentToken } from './crm/pdf-generator.js';
import { seedGcmAiGovernanceDefaults } from './ai/gcm-ai-governance.js';

dotenv.config({ path: '/var/www/chatgcm.in/.env' });
dotenv.config();

// 1. Initialize Master Database & GCM-AI Governance Defaults
initDatabase();
seedGcmAiGovernanceDefaults();

export const app = express();
const PORT = process.env.PORT ? Number(process.env.PORT) : 3020;

// 2. Multi-Tenant Strict CORS Configuration
const ALLOWED_ORIGIN_PATTERNS = [
  /^https?:\/\/(?:[a-zA-Z0-9-]+\.)*chatgcm\.in(?::\d+)?$/,
  /^https?:\/\/(?:[a-zA-Z0-9-]+\.)*gcm\.enterprises(?::\d+)?$/,
  /^https?:\/\/(?:[a-zA-Z0-9-]+\.)*gcmsafetynets\.in(?::\d+)?$/,
  /^https?:\/\/(?:[a-zA-Z0-9-]+\.)*gcminvisiblegrills\.com(?::\d+)?$/,
  /^https?:\/\/(?:[a-zA-Z0-9-]+\.)*nettingteam\.com(?::\d+)?$/,
  /^https?:\/\/(?:[a-zA-Z0-9-]+\.)*netsocean\.com(?::\d+)?$/,
  /^https?:\/\/(?:[a-zA-Z0-9-]+\.)*russea\.in(?::\d+)?$/,
  /^https?:\/\/(?:[a-zA-Z0-9-]+\.)*zenxa\.in(?::\d+)?$/,
  /^https?:\/\/localhost(?::\d+)?$/,
  /^https?:\/\/127\.0\.0\.1(?::\d+)?$/
];

app.use(cors({
  origin: (origin, callback) => {
    // Allow non-browser agents, curl, mobile apps, or local scripts (where origin is undefined)
    if (!origin) return callback(null, true);
    const isAllowed = ALLOWED_ORIGIN_PATTERNS.some(pattern => pattern.test(origin));
    if (isAllowed) {
      callback(null, true);
    } else {
      callback(null, false);
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Admin-Key', 'X-API-Key', 'X-Bridge-Token', 'X-Website-Id', 'X-Chat-Session-Secret']
}));

app.use(express.json({
  limit: '25mb',
  verify: (req: any, _res, buf) => {
    req.rawBody = buf;
  }
}));
app.use(express.urlencoded({ extended: true }));

// 3. Block direct unauthenticated access to legacy public/estimations PDFs (SEC-06)
app.use('/estimations', (_req, res) => {
  res.status(403).json({ success: false, error: 'Forbidden: Estimation PDFs require authentication or a valid signed token.' });
});

// Static Assets (Command Center Dashboard, Widget JS, Demo)
const publicDir = process.env.PUBLIC_DIR || (fs.existsSync('/var/www/chatgcm.in/public') ? '/var/www/chatgcm.in/public' : path.resolve(process.cwd(), 'public'));
if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir, {
    setHeaders: (res, filePath) => {
      if (filePath.includes("/admin/")) {
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
        res.setHeader("Pragma", "no-cache");
      }
    }
  }));
}

// 4. Public API Routes (Customer Chat & WhatsApp Webhook)
app.use('/api/chat', chatRouter);
app.use('/api/whatsapp', whatsappRouter);
app.use('/api/chat/whatsapp-webhook', whatsappRouter); // convenient alias
app.use('/api/calc', calculatorRouter);

// 4B. Public Authentication Endpoint for Staff & Owner Command Center
app.post('/api/admin/login', handleAdminLoginWithOtp);
app.post('/api/admin/verify-otp', handleVerifyOtp);
app.post('/api/admin/resend-otp', handleResendOtp);
app.post('/api/admin/forgot-request', handleForgotRequest);
app.post('/api/admin/forgot-reset', handleForgotReset);
app.post('/api/admin/profile/request-otp', requireAuth, handleProfileRequestOtp);
app.post('/api/admin/profile/update-password', requireAuth, handleProfileUpdatePassword);
app.post('/api/admin/profile/update-credentials', requireAuth, handleProfileUpdateCredentials);

app.post('/api/admin/logout', (req, res) => {
  try {
    ensureOtpSessionTables();
    const auth = String(req.headers.authorization || '');
    const tok = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (tok) {
      const h = crypto.createHash('sha256').update(tok).digest('hex');
      db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(h);
    }
  } catch {}
  res.json({ success: true });
});

app.get('/api/admin/devices', requireAuth, (req, res) => {
  ensureOtpSessionTables();
  const now = Math.floor(Date.now() / 1000);
  db.prepare('DELETE FROM admin_sessions WHERE expires_at IS NOT NULL AND expires_at < ?').run(now);
  const isSuperAdmin = req.user?.role === 'SUPER_ADMIN';
  const devices = isSuperAdmin
    ? db.prepare('SELECT token_hash, token_preview, user_id, username, role, display_name, platform, device_id, device_label, ip_address, expires_at, last_active_at, created_at FROM admin_sessions ORDER BY last_active_at DESC').all()
    : db.prepare('SELECT token_hash, token_preview, user_id, username, role, display_name, platform, device_id, device_label, ip_address, expires_at, last_active_at, created_at FROM admin_sessions WHERE user_id = ? ORDER BY last_active_at DESC').all(req.user!.id);
  res.json({ success: true, devices });
});

app.post('/api/admin/devices/revoke', requireAuth, (req, res) => {
  ensureOtpSessionTables();
  const { token_hash, all } = req.body || {};
  const isSuperAdmin = req.user?.role === 'SUPER_ADMIN';
  if (all) {
    if (!isSuperAdmin) {
      res.status(403).json({ success: false, error: 'Forbidden: Only SUPER_ADMIN can revoke all users\' sessions.' });
      return;
    }
    db.prepare('DELETE FROM admin_sessions').run();
  } else if (token_hash) {
    const targetHash = String(token_hash);
    if (!isSuperAdmin) {
      const targetRow = db.prepare('SELECT user_id FROM admin_sessions WHERE token_hash = ?').get(targetHash) as any;
      if (targetRow && targetRow.user_id !== req.user!.id) {
        res.status(403).json({ success: false, error: 'Forbidden: Cannot revoke another user\'s session.' });
        return;
      }
      db.prepare('DELETE FROM admin_sessions WHERE token_hash = ? AND user_id = ?').run(targetHash, req.user!.id);
    } else {
      db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(targetHash);
    }
  }
  res.json({ success: true });
});

// 4C. Private Estimation & Billing Document Endpoints (SEC-06)
app.get('/api/documents/signed/:docId', (req, res) => {
  const docId = String(req.params.docId || '').trim();
  const exp = Number(req.query.exp || 0);
  const sig = String(req.query.sig || '').trim();
  const recipient = String(req.query.r || '').trim();
  if (!docId || !exp || !sig || !verifySignedDocumentToken(docId, exp, sig, recipient)) {
    res.status(403).json({ success: false, error: 'Forbidden: Invalid or expired document signature.' });
    return;
  }
  const pdfPath = getPrivateEstimationPdfPath(docId);
  if (!pdfPath || !fs.existsSync(pdfPath)) {
    res.status(404).json({ success: false, error: 'Document not found.' });
    return;
  }
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(pdfPath);
});

app.get('/api/documents/:docId/pdf', requireAuth, requireTenantScope, (req, res) => {
  const docId = String(req.params.docId || '').trim();
  if (req.user?.role !== 'SUPER_ADMIN') {
    const q = db.prepare('SELECT website_id FROM quotations WHERE quote_number = ? OR id = ? LIMIT 1').get(docId, docId) as any;
    if (q && q.website_id && q.website_id !== req.user?.tenantId) {
      res.status(403).json({ success: false, error: 'Forbidden: Cross-tenant document access denied.' });
      return;
    }
  }
  const pdfPath = getPrivateEstimationPdfPath(docId);
  if (!pdfPath || !fs.existsSync(pdfPath)) {
    res.status(404).json({ success: false, error: 'Document not found.' });
    return;
  }
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(pdfPath);
});

// 5. Protected Administrative & CRM Routes (Enforces Authentication & RBAC Tenant Scope)
app.use('/api/crm', requireAuth, requireTenantScope, crmRouter);
app.use('/api/admin/gcm-ai', requireAuth, requireTenantScope, gcmAiRouter);
app.use('/api/admin', requireAuth, requireTenantScope, adminRouter);

// Disable legacy demo.html storefront — redirect to login portal
app.get('/demo.html', (_req, res) => {
  res.redirect(302, '/login.html');
});

// Root landing page (Phase 13: Serves public landing page, not redirecting to /admin/)
app.get('/', (req, res) => {
  const indexPath = path.join(publicDir, 'index.html');
  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.json({
      status: 'online',
      service: 'Chat GCM — Centralized Multi-Tenant AI Sales & Operations Platform',
      version: '1.2.0'
    });
  }
});

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'online',
    service: 'Chat GCM AI Sales Brain & Omnichannel Engine',
    version: '1.2.0',
    whatsappWebhook: 'https://chatgcm.in/api/whatsapp/webhook',
    timestamp: new Date().toISOString()
  });
});

// 5. Start Background Autonomous Schedulers (Only in runtime mode, not during testing)
if (process.env.NODE_ENV !== 'test') {
  startFollowUpScheduler(15);
}

// 6. Start Web Server (Only in runtime mode, not during testing)
if (process.env.NODE_ENV !== 'test') {
  const server = http.createServer(app);
  attachExotelVoiceStreamServer(server);
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`=======================================================`);
    console.log(`🚀 Chat GCM AI Sales Brain & Omnichannel Engine Online`);
    console.log(`📡 API Server:         http://localhost:${PORT}`);
    console.log(`📊 Command Center:     http://localhost:${PORT}/admin/`);
    console.log(`📱 WhatsApp Webhook:   http://localhost:${PORT}/api/whatsapp/webhook`);
    console.log(`💬 Live Website Demo:  http://localhost:${PORT}/demo.html`);
    console.log(`🧩 Embeddable Widget:  http://localhost:${PORT}/widget/chat-gcm-widget.js`);
    console.log(`=======================================================`);
  });
}
