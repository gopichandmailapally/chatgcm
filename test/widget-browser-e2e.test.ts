import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import puppeteer, { Browser } from 'puppeteer';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatgcm-widget-e2e-'));
process.env.NODE_ENV = 'test';
process.env.DB_DIR = tmpDir;
process.env.ADMIN_API_KEY = 'TestMasterAdminKey_AtLeast32Chars_9876543210';
process.env.DOCUMENT_SIGNING_SECRET = 'TestDocSigningSecret_32Chars_123456';

const { app } = await import('../src/server.js');
const { db } = await import('../src/db/database.js');

let apiServer: http.Server;
let apiBase = '';
let siteServer: http.Server;
let siteBase = '';
let browser: Browser;

const SUPPORTED_TENANTS = [
  'nettingteam',
  'gcmsafetynets',
  'netsocean',
  'gcminvisiblegrills',
  'russea',
  'gcm-enterprises'
];

test.before(async () => {
  await new Promise<void>((resolve) => {
    apiServer = app.listen(0, '127.0.0.1', () => {
      const addr = apiServer.address() as any;
      apiBase = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  // Cross-origin website host serving an HTML page that loads the widget script
  await new Promise<void>((resolve) => {
    siteServer = http.createServer((req, res) => {
      const url = new URL(req.url || '/', 'http://localhost');
      const websiteId = url.searchParams.get('tenant') || 'gcmsafetynets';
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><body>
        <h1>Test Storefront: ${websiteId}</h1>
        <script src="${apiBase}/widget/chat-gcm-widget.js" data-website-id="${websiteId}" data-api-url="${apiBase}"></script>
      </body></html>`);
    });
    siteServer.listen(0, 'localhost', () => {
      const addr = siteServer.address() as any;
      siteBase = `http://localhost:${addr.port}`;
      resolve();
    });
  });

  browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
  });
});

test.after(async () => {
  if (browser) await browser.close();
  await new Promise<void>((resolve) => apiServer.close(() => resolve()));
  await new Promise<void>((resolve) => siteServer.close(() => resolve()));
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('Widget CORS allows X-Chat-Session-Secret from authorized tenant origin', async () => {
  const res = await fetch(`${apiBase}/api/chat`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://gcmsafetynets.in',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'Content-Type, X-Chat-Session-Secret'
    }
  });
  assert.ok(res.status === 200 || res.status === 204);
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://gcmsafetynets.in');
  const allowHeaders = (res.headers.get('access-control-allow-headers') || '').toLowerCase();
  assert.ok(allowHeaders.includes('x-chat-session-secret'), `Missing x-chat-session-secret in ${allowHeaders}`);
});

test('Widget E2E across all 6 supported websites: multi-turn, page refresh continuity, legacy migration, expiration, and privacy', async () => {
  // 1. Verify all 6 supported tenant widgets render and complete a cross-origin message
  for (const tenant of SUPPORTED_TENANTS) {
    const page = await browser.newPage();
    await page.goto(`${siteBase}/?tenant=${tenant}`, { waitUntil: 'networkidle0' });
    await page.waitForSelector('#gcm-toggle-btn');
    await page.click('#gcm-toggle-btn');
    await page.waitForSelector('#gcm-input', { visible: true });

    await page.type('#gcm-input', 'balcony net 15 x 6');
    await page.click('#gcm-chat-form button[type="submit"]');
    await page.waitForFunction(() => document.querySelectorAll('.gcm-msg.assistant').length >= 2 && !document.getElementById('gcm-typing'), { timeout: 15000 });

    const storedSecret = await page.evaluate((t) => localStorage.getItem('gcm_chat_secret_' + t), tenant);
    const storedSess = await page.evaluate((t) => localStorage.getItem('gcm_chat_session_' + t), tenant);
    assert.ok(storedSecret && storedSecret.length >= 32, `Expected sessionSecret stored for ${tenant}`);
    assert.ok(storedSess, `Expected sessionId stored for ${tenant}`);

    // Unauthenticated history read without X-Chat-Session-Secret must still be rejected (403)
    const unauthHist = await fetch(`${apiBase}/api/chat/history/${encodeURIComponent(storedSess!)}`);
    assert.equal(unauthHist.status, 403);

    await page.close();
  }

  // 2. Second message + page refresh continuity on gcmsafetynets
  const page = await browser.newPage();
  await page.goto(`${siteBase}/?tenant=gcmsafetynets`, { waitUntil: 'networkidle0' });
  await page.click('#gcm-toggle-btn');
  await page.type('#gcm-input', 'Hello, I need pigeon net');
  await page.click('#gcm-chat-form button[type="submit"]');
  await page.waitForFunction(() => document.querySelectorAll('.gcm-msg.assistant').length >= 2 && !document.getElementById('gcm-typing'), { timeout: 15000 });

  // Second message in same session
  await page.type('#gcm-input', '15 x 6 in Hyderabad');
  await page.click('#gcm-chat-form button[type="submit"]');
  await page.waitForFunction(() => document.querySelectorAll('.gcm-msg.assistant').length >= 3 && !document.getElementById('gcm-typing'), { timeout: 15000 });

  const sessionBeforeReload = await page.evaluate(() => localStorage.getItem('gcm_chat_session_gcmsafetynets'));

  // Reload page and confirm history is restored seamlessly
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.querySelectorAll('.gcm-msg.user').length >= 2, { timeout: 15000 });
  const sessionAfterReload = await page.evaluate(() => localStorage.getItem('gcm_chat_session_gcmsafetynets'));
  assert.equal(sessionAfterReload, sessionBeforeReload);

  // 3. Legacy pre-Phase-1 session migration (existing sessionId in DB with NULL session_secret_hash, no secret in localStorage)
  const legacyId = 'SESS-LEGACY-MIGRATE';
  db.prepare(`INSERT OR REPLACE INTO conversations (id, session_id, website_id, channel, messages, session_secret_hash) VALUES ('CONV-LEG', ?, 'gcmsafetynets', 'web', '[{"role":"user","content":"old"}]', NULL)`).run(legacyId);
  await page.evaluate((lid) => {
    localStorage.setItem('gcm_chat_session_gcmsafetynets', lid);
    localStorage.removeItem('gcm_chat_secret_gcmsafetynets');
  }, legacyId);
  await page.reload({ waitUntil: 'networkidle0' });
  await page.click('#gcm-toggle-btn');
  await page.type('#gcm-input', 'balcony net 10 x 5');
  await page.click('#gcm-chat-form button[type="submit"]');
  await page.waitForFunction(() => document.querySelectorAll('.gcm-msg.assistant').length >= 2 && !document.getElementById('gcm-typing'), { timeout: 15000 });
  const migratedSession = await page.evaluate(() => localStorage.getItem('gcm_chat_session_gcmsafetynets'));
  const migratedSecret = await page.evaluate(() => localStorage.getItem('gcm_chat_secret_gcmsafetynets'));
  assert.notEqual(migratedSession, legacyId);
  assert.ok(migratedSecret && migratedSecret.length >= 32);

  // 4. Expired session rotation (force session_expires_at in the past)
  db.prepare(`UPDATE conversations SET session_expires_at = 1000 WHERE session_id = ?`).run(migratedSession);
  await page.type('#gcm-input', 'invisible grill rate');
  await page.click('#gcm-chat-form button[type="submit"]');
  await page.waitForFunction(() => document.querySelectorAll('.gcm-msg.assistant').length >= 3 && !document.getElementById('gcm-typing'), { timeout: 15000 });
  const rotatedSession = await page.evaluate(() => localStorage.getItem('gcm_chat_session_gcmsafetynets'));
  assert.notEqual(rotatedSession, migratedSession);

  await page.close();
});
