import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

// Isolated temp environment BEFORE importing app/db
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatgcm-sec-test-'));
const privateEstDir = path.join(tmpDir, 'private_estimations');
fs.mkdirSync(privateEstDir, { recursive: true });

process.env.NODE_ENV = 'test';
process.env.DB_DIR = tmpDir;
process.env.PRIVATE_ESTIMATIONS_DIR = privateEstDir;
process.env.ADMIN_API_KEY = 'TestMasterAdminKey_AtLeast32Chars_9876543210';
process.env.DOCUMENT_SIGNING_SECRET = 'TestDocSigningSecret_32Chars_123456';
process.env.WHATSAPP_VERIFY_TOKEN = 'test_wa_verify_secret_token_999';
process.env.WHATSAPP_APP_SECRET = 'test_wa_app_secret_hmac_999';

const { app } = await import('../src/server.js');
const { db } = await import('../src/db/database.js');
const { createSignedDocumentUrl } = await import('../src/crm/pdf-generator.js');
const { ensureOtpSessionTables } = await import('../src/api/auth-otp-service.js');

let server: http.Server;
let baseUrl = '';

async function req(
  method: string,
  urlPath: string,
  opts: { headers?: Record<string, string>; body?: any; rawBody?: string } = {}
): Promise<{ status: number; bodyText: string; json: any; headers: http.IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, baseUrl);
    const headers: Record<string, string> = { ...(opts.headers || {}) };
    let payload: string | undefined;
    if (opts.rawBody !== undefined) {
      payload = opts.rawBody;
      if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
    } else if (opts.body !== undefined) {
      payload = JSON.stringify(opts.body);
      if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
    }
    const r = http.request(url, { method, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const bodyText = Buffer.concat(chunks).toString('utf8');
        let json: any = null;
        try { json = JSON.parse(bodyText); } catch {}
        resolve({ status: res.statusCode || 0, bodyText, json, headers: res.headers });
      });
    });
    r.on('error', reject);
    if (payload !== undefined) r.write(payload);
    r.end();
  });
}

function createApiToken(userId: string, username: string, role: string, tenantId: string | null): string {
  const rawToken = 'tok_' + crypto.randomBytes(20).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  db.prepare(`
    INSERT OR REPLACE INTO admin_users (id, username, password_hash, salt, display_name, role, tenant_id, is_active)
    VALUES (?, ?, 'test_hash_unused', 'test_salt', ?, ?, ?, 1)
  `).run(userId, username, username, role, tenantId);
  db.prepare(`
    INSERT INTO admin_api_tokens (id, user_id, token_hash, role, tenant_id, name, expires_at)
    VALUES (?, ?, ?, ?, ?, 'test', datetime('now', '+1 day'))
  `).run('T-' + crypto.randomBytes(6).toString('hex'), userId, tokenHash, role, tenantId);
  return rawToken;
}

function createOtpSession(userId: string, username: string, role: string): { rawToken: string; tokenHash: string } {
  ensureOtpSessionTables();
  const rawToken = 'sess_' + crypto.randomBytes(20).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const now = Math.floor(Date.now() / 1000);
  db.prepare(`
    INSERT INTO admin_sessions (token_hash, token_preview, user_id, username, role, display_name, platform, device_id, device_label, expires_at, last_active_at)
    VALUES (?, ?, ?, ?, ?, ?, 'web', 'dev1', 'Test Browser', ?, ?)
  `).run(tokenHash, rawToken.slice(0, 8), userId, username, role, username, now + 3600, now);
  return { rawToken, tokenHash };
}

test.before(async () => {
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  // Seed two isolated tenants + leads + quotations + whatsapp conversations
  db.prepare(`INSERT OR IGNORE INTO websites (id, domain, brand_name, primary_phone, primary_email, allowed_categories) VALUES ('tenant-alpha', 'alpha.example.com', 'Alpha', '9000000001', 'alpha@example.com', '["nets"]')`).run();
  db.prepare(`INSERT OR IGNORE INTO websites (id, domain, brand_name, primary_phone, primary_email, allowed_categories) VALUES ('tenant-beta', 'beta.example.com', 'Beta', '9000000002', 'beta@example.com', '["nets"]')`).run();
  db.prepare(`INSERT OR REPLACE INTO leads (id, website_id, customer_name, phone, stage) VALUES ('LEAD-A1', 'tenant-alpha', 'Alice Alpha', '919000000001', 'NEW')`).run();
  db.prepare(`INSERT OR REPLACE INTO leads (id, website_id, customer_name, phone, stage) VALUES ('LEAD-B1', 'tenant-beta', 'Bob Beta', '919000000002', 'NEW')`).run();
  db.prepare(`INSERT OR REPLACE INTO quotations (id, quote_number, lead_id, website_id, project_name, subtotal, taxable_amount, gst_amount, grand_total, status) VALUES ('Q-A1', 'EST-2026-A1', 'LEAD-A1', 'tenant-alpha', 'Alpha Net', 8475, 8475, 1525, 10000, 'SENT')`).run();
  db.prepare(`INSERT OR REPLACE INTO quotations (id, quote_number, lead_id, website_id, project_name, subtotal, taxable_amount, gst_amount, grand_total, status) VALUES ('Q-B1', 'EST-2026-B1', 'LEAD-B1', 'tenant-beta', 'Beta Net', 16949, 16949, 3051, 20000, 'SENT')`).run();
  db.prepare(`INSERT OR REPLACE INTO conversations (id, session_id, website_id, channel, messages) VALUES ('CONV-WA-B1', 'WA-919000000002', 'tenant-beta', 'whatsapp', '[{"role":"user","content":"secret beta"}]')`).run();
  db.prepare(`INSERT OR REPLACE INTO conversations (id, session_id, website_id, channel, messages) VALUES ('CONV-WA-A1', 'WA-919000000001', 'tenant-alpha', 'whatsapp', '[{"role":"user","content":"hello alpha"}]')`).run();
});

test.after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

// ── SEC-01: Authentication Security ──────────────────────────────────────────
test('SEC-01: Rejects hardcoded master key, staff tokens, default passwords, legacy PINs, and query tokens', async () => {
  const r1 = await req('GET', '/api/admin/stats', { headers: { 'X-Admin-Key': 'gcm_master_admin_secret_2026_secure' } });
  assert.equal(r1.status, 401);

  const r2 = await req('GET', '/api/admin/stats', { headers: { Authorization: 'Bearer GCM_TOKEN_VENKATESH_COMMERCIAL' } });
  assert.equal(r2.status, 401);

  const r3 = await req('GET', '/api/admin/stats', { headers: { Authorization: 'Bearer GCM_TOKEN_RAMESH_FIELD' } });
  assert.equal(r3.status, 401);

  // Query-string token must be rejected
  const r4 = await req('GET', `/api/admin/stats?key=${process.env.ADMIN_API_KEY}`);
  assert.equal(r4.status, 401);

  // Default seeded passwords & legacy PINs must fail
  const r5 = await req('POST', '/api/admin/login', { body: { username: 'gopichand', password: 'Gcm@2026#Admin' } });
  assert.equal(r5.status, 401);
  const r6 = await req('POST', '/api/admin/login', { body: { username: 'gopichand', password: '99224' } });
  assert.equal(r6.status, 401);

  // Valid configured master key succeeds
  const rOk = await req('GET', '/api/admin/stats', { headers: { 'X-Admin-Key': process.env.ADMIN_API_KEY! } });
  assert.equal(rOk.status, 200);
  assert.equal(rOk.json.success, true);
});

// ── SEC-02: Role-Based Access Control ────────────────────────────────────────
test('SEC-02: Enforces RBAC on pricing, knowledge, deployment gate, approvals, and session revocation', async () => {
  const agentToken = createApiToken('usr_agent_alpha', 'agent_alpha', 'SALES_AGENT', 'tenant-alpha');
  const otherSess = createOtpSession('usr_other_user', 'other_user', 'TENANT_ADMIN');
  const ownSess = createOtpSession('usr_agent_alpha', 'agent_alpha', 'SALES_AGENT');

  // Agent cannot modify pricing
  const p1 = await req('POST', '/api/admin/pricing/update', {
    headers: { Authorization: `Bearer ${agentToken}` },
    body: { productId: 'X', field: 'price', newValue: 1 }
  });
  assert.equal(p1.status, 403);

  // Agent cannot review/publish knowledge or deployment gate
  const p2 = await req('POST', '/api/admin/gcm-ai/lessons/L1/review', {
    headers: { Authorization: `Bearer ${agentToken}` },
    body: { status: 'approved' }
  });
  assert.equal(p2.status, 403);

  const p3 = await req('POST', '/api/admin/gcm-ai/bundles/publish', {
    headers: { Authorization: `Bearer ${agentToken}` },
    body: {}
  });
  assert.equal(p3.status, 403);

  const p4 = await req('POST', '/api/admin/gcm-ai/deployment-gate/approve', {
    headers: { Authorization: `Bearer ${agentToken}` },
    body: { regression_run_id: 'REG-1' }
  });
  assert.equal(p4.status, 403);

  const p5 = await req('POST', '/api/admin/gcm-ai/approvals/APR-1/decide', {
    headers: { Authorization: `Bearer ${agentToken}` },
    body: { decision: 'APPROVED' }
  });
  assert.equal(p5.status, 403);

  // Agent cannot list other users' sessions or revoke them
  const devList = await req('GET', '/api/admin/devices', { headers: { Authorization: `Bearer ${agentToken}` } });
  assert.equal(devList.status, 200);
  assert.ok(devList.json.devices.every((d: any) => d.user_id === 'usr_agent_alpha'));

  const revOther = await req('POST', '/api/admin/devices/revoke', {
    headers: { Authorization: `Bearer ${agentToken}` },
    body: { token_hash: otherSess.tokenHash }
  });
  assert.equal(revOther.status, 403);

  const revAll = await req('POST', '/api/admin/devices/revoke', {
    headers: { Authorization: `Bearer ${agentToken}` },
    body: { all: true }
  });
  assert.equal(revAll.status, 403);

  // Agent CAN revoke their own session
  const revOwn = await req('POST', '/api/admin/devices/revoke', {
    headers: { Authorization: `Bearer ${agentToken}` },
    body: { token_hash: ownSess.tokenHash }
  });
  assert.equal(revOwn.status, 200);

  // SUPER_ADMIN can access deployment gate (returns 400 on missing regression_run_id, NOT 403)
  const adminGate = await req('POST', '/api/admin/gcm-ai/deployment-gate/approve', {
    headers: { 'X-Admin-Key': process.env.ADMIN_API_KEY! },
    body: {}
  });
  assert.equal(adminGate.status, 400);
});

// ── SEC-03: Multi-Tenant Isolation ───────────────────────────────────────────
test('SEC-03: Enforces server-side tenant isolation across CRM, WhatsApp, and unbound accounts', async () => {
  const alphaAdmin = createApiToken('usr_tadmin_alpha', 'tadmin_alpha', 'TENANT_ADMIN', 'tenant-alpha');
  const unboundUser = createApiToken('usr_unbound', 'unbound', 'TENANT_ADMIN', null);

  // Unbound non-SUPER_ADMIN must fail closed
  const uRes = await req('GET', '/api/crm/leads', { headers: { Authorization: `Bearer ${unboundUser}` } });
  assert.equal(uRes.status, 403);

  // Spoofed query/header tenant must be rejected
  const spoof1 = await req('GET', '/api/crm/leads?websiteId=tenant-beta', { headers: { Authorization: `Bearer ${alphaAdmin}` } });
  assert.equal(spoof1.status, 403);
  const spoof2 = await req('GET', '/api/crm/leads', { headers: { Authorization: `Bearer ${alphaAdmin}`, 'X-Website-Id': 'tenant-beta' } });
  assert.equal(spoof2.status, 403);

  // List leads returns only tenant-alpha leads
  const ownLeads = await req('GET', '/api/crm/leads', { headers: { Authorization: `Bearer ${alphaAdmin}` } });
  assert.equal(ownLeads.status, 200);
  assert.ok(ownLeads.json.leads.some((l: any) => l.id === 'LEAD-A1'));
  assert.ok(!ownLeads.json.leads.some((l: any) => l.id === 'LEAD-B1'));

  // Cross-tenant quotation read & lead mutation blocked
  const qCross = await req('GET', '/api/crm/quotations/Q-B1', { headers: { Authorization: `Bearer ${alphaAdmin}` } });
  assert.equal(qCross.status, 403);

  const mutCross = await req('PATCH', '/api/crm/leads/LEAD-B1/stage', {
    headers: { Authorization: `Bearer ${alphaAdmin}` },
    body: { stage: 'LOST' }
  });
  assert.equal(mutCross.status, 403);

  // Cross-tenant WhatsApp conversation read blocked, own tenant allowed
  const waCross = await req('GET', '/api/whatsapp/conversations/919000000002', { headers: { Authorization: `Bearer ${alphaAdmin}` } });
  assert.equal(waCross.status, 403);

  const waOwn = await req('GET', '/api/whatsapp/conversations/919000000001', { headers: { Authorization: `Bearer ${alphaAdmin}` } });
  assert.equal(waOwn.status, 200, JSON.stringify(waOwn.json));
});

// ── SEC-04: WhatsApp Webhook Security ────────────────────────────────────────
test('SEC-04: Enforces webhook verify token fail-closed, HMAC-SHA256 raw-body signature, replay protection, and no verifyToken disclosure', async () => {
  // Legacy verify tokens rejected
  const w1 = await req('GET', '/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=gcm_whatsapp_verify_2026&hub.challenge=CHAL1');
  assert.equal(w1.status, 403);

  // Configured verify token accepted
  const wOk = await req('GET', `/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${process.env.WHATSAPP_VERIFY_TOKEN}&hub.challenge=CHAL_OK`);
  assert.equal(wOk.status, 200);
  assert.equal(wOk.bodyText, 'CHAL_OK');

  // /status requires auth and does not expose verifyToken
  const stUnauth = await req('GET', '/api/whatsapp/status');
  assert.equal(stUnauth.status, 401);
  const stAuth = await req('GET', '/api/whatsapp/status', { headers: { 'X-Admin-Key': process.env.ADMIN_API_KEY! } });
  assert.equal(stAuth.status, 200);
  assert.equal(stAuth.json.verifyToken, undefined);

  // POST /webhook without signature or bad signature rejected
  const rawPayload = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });
  const pNoSig = await req('POST', '/api/whatsapp/webhook', { rawBody: rawPayload });
  assert.equal(pNoSig.status, 401);

  const pBadSig = await req('POST', '/api/whatsapp/webhook', {
    rawBody: rawPayload,
    headers: { 'X-Hub-Signature-256': 'sha256=' + '0'.repeat(64) }
  });
  assert.equal(pBadSig.status, 403);

  // Valid HMAC-SHA256 signature accepted once, replay deduplicated
  const validSig = 'sha256=' + crypto.createHmac('sha256', process.env.WHATSAPP_APP_SECRET!).update(rawPayload).digest('hex');
  const pOk = await req('POST', '/api/whatsapp/webhook', {
    rawBody: rawPayload,
    headers: { 'X-Hub-Signature-256': validSig }
  });
  assert.equal(pOk.status, 200);
  assert.equal(pOk.bodyText, 'EVENT_RECEIVED');

  const pReplay = await req('POST', '/api/whatsapp/webhook', {
    rawBody: rawPayload,
    headers: { 'X-Hub-Signature-256': validSig }
  });
  assert.equal(pReplay.status, 200);
  assert.equal(pReplay.bodyText, 'DUPLICATE_IGNORED');
});

// ── SEC-05: Customer Conversation Privacy ────────────────────────────────────
test('SEC-05: Protects /api/chat/history/:sessionId and session appends with cryptographic sessionSecret', async () => {
  // Seed a web chat session with a known secret hash directly
  const sessionId = 'CHAT-SEC05-TEST';
  const secret = 'cust_secret_token_987654321';
  const secretHash = crypto.createHash('sha256').update(secret).digest('hex');
  db.prepare(`
    INSERT OR REPLACE INTO conversations (id, session_id, website_id, channel, messages, session_secret_hash)
    VALUES ('CONV-C1', ?, 'tenant-alpha', 'web', '[{"role":"user","content":"private quote"}]', ?)
  `).run(sessionId, secretHash);

  // Unauthenticated read must fail
  const hUnauth = await req('GET', `/api/chat/history/${sessionId}`);
  assert.equal(hUnauth.status, 403);

  // Wrong secret must fail
  const hWrong = await req('GET', `/api/chat/history/${sessionId}`, { headers: { 'X-Chat-Session-Secret': 'wrong_secret' } });
  assert.equal(hWrong.status, 403);

  // Cross-tenant admin must fail
  const betaAdmin = createApiToken('usr_tadmin_beta', 'tadmin_beta', 'TENANT_ADMIN', 'tenant-beta');
  const hCross = await req('GET', `/api/chat/history/${sessionId}`, { headers: { Authorization: `Bearer ${betaAdmin}` } });
  assert.equal(hCross.status, 403);

  // Appending to existing session without secret must fail
  const appendUnauth = await req('POST', '/api/chat', { body: { sessionId, message: 'inject' } });
  assert.equal(appendUnauth.status, 403);

  // Valid customer sessionSecret succeeds and redacts session_secret_hash
  const hOk = await req('GET', `/api/chat/history/${sessionId}`, { headers: { 'X-Chat-Session-Secret': secret } });
  assert.equal(hOk.status, 200);
  assert.equal(hOk.json.conversation.session_secret_hash, undefined);
  assert.equal(hOk.json.messages[0].content, 'private quote');
});

// ── SEC-06: PDF & Billing Privacy ────────────────────────────────────────────
test('SEC-06: Blocks public /estimations/ static access and enforces signed expiring tokens + tenant auth for PDFs', async () => {
  const docId = 'EST-2026-SEC06';
  const pdfPath = path.join(privateEstDir, `${docId}.pdf`);
  fs.writeFileSync(pdfPath, '%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
  db.prepare(`INSERT OR REPLACE INTO quotations (id, quote_number, lead_id, website_id, project_name, subtotal, taxable_amount, gst_amount, grand_total, status) VALUES ('Q-SEC06', ?, 'LEAD-A1', 'tenant-alpha', 'Alpha Private PDF', 4237, 4237, 763, 5000, 'SENT')`).run(docId);

  // Legacy static path blocked
  const pubStatic = await req('GET', `/estimations/${docId}.pdf`);
  assert.equal(pubStatic.status, 403);

  // Signed URL without valid signature or expired blocked
  const signedUrl = createSignedDocumentUrl(docId, '919000000001', baseUrl, 300);
  const parsed = new URL(signedUrl);
  assert.ok(parsed.pathname.startsWith('/api/documents/signed/'));

  const badSig = await req('GET', `${parsed.pathname}?exp=${parsed.searchParams.get('exp')}&r=${parsed.searchParams.get('r')}&sig=tampered`);
  assert.equal(badSig.status, 403);

  const expiredUrl = createSignedDocumentUrl(docId, '919000000001', baseUrl, 60);
  const expParsed = new URL(expiredUrl);
  const pastExp = Math.floor(Date.now() / 1000) - 10;
  const expiredCheck = await req('GET', `${expParsed.pathname}?exp=${pastExp}&r=${expParsed.searchParams.get('r')}&sig=${expParsed.searchParams.get('sig')}`);
  assert.equal(expiredCheck.status, 403);

  // Valid signed URL streams PDF with private cache control
  const okSigned = await req('GET', `${parsed.pathname}${parsed.search}`);
  assert.equal(okSigned.status, 200);
  assert.match(okSigned.bodyText, /^%PDF-1\.4/);
  assert.equal(okSigned.headers['cache-control'], 'private, no-store');

  // Authenticated cross-tenant PDF fetch blocked; owning tenant allowed
  const betaAdmin = createApiToken('usr_tadmin_beta2', 'tadmin_beta2', 'TENANT_ADMIN', 'tenant-beta');
  const alphaAdmin = createApiToken('usr_tadmin_alpha2', 'tadmin_alpha2', 'TENANT_ADMIN', 'tenant-alpha');

  const unauthPdf = await req('GET', `/api/documents/${docId}/pdf`);
  assert.equal(unauthPdf.status, 401);

  const crossPdf = await req('GET', `/api/documents/${docId}/pdf`, { headers: { Authorization: `Bearer ${betaAdmin}` } });
  assert.equal(crossPdf.status, 403);

  const ownPdf = await req('GET', `/api/documents/${docId}/pdf`, { headers: { Authorization: `Bearer ${alphaAdmin}` } });
  assert.equal(ownPdf.status, 200);
  assert.match(ownPdf.bodyText, /^%PDF-1\.4/);
});
