import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatgcm-devmon-'));
process.env.NODE_ENV = 'test';
process.env.DB_DIR = tmpDir;
process.env.ADMIN_API_KEY = 'TestMasterAdminKey_AtLeast32Chars_9876543210';
process.env.DOCUMENT_SIGNING_SECRET = 'TestDocSigningSecret_32Chars_123456';
process.env.WHATSAPP_VERIFY_TOKEN = 'test_wa_verify_secret_token_999';
process.env.WHATSAPP_APP_SECRET = 'test_wa_app_secret_hmac_999';

const { app } = await import('../src/server.js');
const { db } = await import('../src/db/database.js');

let server: http.Server;
let baseUrl = '';

test.before(async () => {
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;
      resolve();
    });
  });
});

test.after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function createToken(userId: string, role: string, tenantId: string | null): string {
  const raw = 'dm_' + crypto.randomBytes(16).toString('hex');
  const hash = crypto.createHash('sha256').update(raw).digest('hex');
  db.prepare(`INSERT OR REPLACE INTO admin_users (id, username, password_hash, salt, display_name, role, tenant_id, is_active) VALUES (?, ?, 'x', 's', ?, ?, ?, 1)`).run(userId, userId, userId, role, tenantId);
  db.prepare(`INSERT INTO admin_api_tokens (id, user_id, token_hash, role, tenant_id, name) VALUES (?, ?, ?, ?, ?, 'dm')`).run('T-' + crypto.randomBytes(4).toString('hex'), userId, hash, role, tenantId);
  return raw;
}

test('GET /api/admin/dev-monitor enforces RBAC, returns live reconciliation data, and never exposes secrets', async () => {
  const unauth = await fetch(`${baseUrl}/api/admin/dev-monitor`);
  assert.equal(unauth.status, 401);

  const agentTok = createToken('usr_dm_agent', 'SALES_AGENT', 'gcm-enterprises');
  const agentRes = await fetch(`${baseUrl}/api/admin/dev-monitor`, {
    headers: { Authorization: `Bearer ${agentTok}` }
  });
  assert.equal(agentRes.status, 403);

  const auditorTok = createToken('usr_dm_auditor', 'AUDITOR', 'gcm-enterprises');
  const okRes = await fetch(`${baseUrl}/api/admin/dev-monitor`, {
    headers: { Authorization: `Bearer ${auditorTok}` }
  });
  assert.equal(okRes.status, 200);
  const bodyText = await okRes.text();
  const data = JSON.parse(bodyText);

  assert.equal(data.success, true);
  assert.equal(data.health.dbHealthy, true);
  assert.equal(data.indicators.databaseHealth, 'GREEN');
  assert.equal(data.versions.androidVersionName, '3.23.0');
  assert.ok(data.tracker.totalItems >= 18);

  // Must never leak secrets
  assert.equal(bodyText.includes(process.env.ADMIN_API_KEY!), false);
  assert.equal(bodyText.includes(process.env.DOCUMENT_SIGNING_SECRET!), false);
  assert.equal(bodyText.includes(process.env.WHATSAPP_APP_SECRET!), false);
});
