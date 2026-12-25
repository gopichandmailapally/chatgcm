import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatgcm-reg-'));
const privateEstDir = path.join(tmpDir, 'private_estimations');
fs.mkdirSync(privateEstDir, { recursive: true });

process.env.NODE_ENV = 'test';
process.env.DB_DIR = tmpDir;
process.env.PRIVATE_ESTIMATIONS_DIR = privateEstDir;
process.env.ADMIN_API_KEY = 'TestMasterAdminKey_AtLeast32Chars_9876543210';
process.env.DOCUMENT_SIGNING_SECRET = 'TestDocSigningSecret_32Chars_123456';
process.env.WHATSAPP_VERIFY_TOKEN = 'test_wa_verify_secret_token_999';
process.env.WHATSAPP_APP_SECRET = 'test_wa_app_secret_hmac_999';

const { initDatabase, db, recordIdempotency, recordMessageReceipt, getMessageReceiptsByPhone } = await import('../src/db/database.js');
const { calculateCricketNetting } = await import('../src/calculators/cricket-net-calculator.js');
const { calculateTurnkeyBoxCricketBOQ } = await import('../src/calculators/turnkey-box-calculator.js');
const { calculateSafetyNetInstallation } = await import('../src/calculators/balcony-safety-calculator.js');
const { calculateInstalledSafetyNet, calculateUnifiedTurfEstimate } = await import('../src/pricing/universal-pricing-engine.js');
const { createSignedDocumentUrl, verifySignedDocumentToken, getPrivateEstimationPdfPath } = await import('../src/crm/pdf-generator.js');
const { app } = await import('../src/server.js');

initDatabase();

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('Calculator & Pricing Suite: Cricket, Turnkey Box, Balcony Safety, and Turf math are deterministic', () => {
  const cricket = calculateCricketNetting({ lengthFt: 100, widthFt: 50, heightFt: 25 });
  assert.ok(cricket.sideNettingSft > 0);
  assert.ok(cricket.roofNettingSft > 5000); // includes 8% camber
  assert.equal(cricket.totalNettingSft, cricket.sideNettingSft + cricket.roofNettingSft);

  const turnkey = calculateTurnkeyBoxCricketBOQ({ lengthFt: 100, widthFt: 50, heightFt: 25 });
  assert.equal(turnkey.turfSystem.turfAreaSft, 5200);
  assert.ok(turnkey.grandTotal > 0);

  const balcony = calculateSafetyNetInstallation({ serviceType: 'balcony_safety_net', sections: [{ name: 'Balcony', lengthFt: 15, heightFt: 6 }] });
  assert.equal(balcony.totalActualSft, 90);

  const installed = calculateInstalledSafetyNet('2.0mm_45mm', 90);
  assert.ok(installed.totalAmount > 0);

  const turf = calculateUnifiedTurfEstimate({ turfSft: 5000, turfRatePerSft: 85 });
  assert.ok(turf.grandTotal > 0);
});

test('Caller Memory & Follow-Up Regression: Persists caller profile, history, and follow-up schedule in isolated DB', () => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS caller_memory (
      phone TEXT PRIMARY KEY,
      customer_name TEXT,
      preferred_language TEXT DEFAULT 'te',
      last_product TEXT,
      last_summary TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  db.prepare(`INSERT OR REPLACE INTO caller_memory (phone, customer_name, preferred_language, last_product, last_summary) VALUES (?, ?, ?, ?, ?)`)
    .run('919888877777', 'Srinivas', 'te', 'Invisible Grills', 'Asked for 15x6 balcony quote');

  const row = db.prepare('SELECT * FROM caller_memory WHERE phone = ?').get('919888877777') as any;
  assert.equal(row.customer_name, 'Srinivas');
  assert.equal(row.last_product, 'Invisible Grills');

  const ins = db.prepare(`INSERT INTO follow_up_tasks (customer_phone, customer_name, task_type, notes, due_at, status) VALUES ('919888877777', 'Srinivas', 'FOLLOW_UP', 'Send revised quote', datetime('now', '+1 day'), 'PENDING')`).run();
  const fu = db.prepare(`SELECT * FROM follow_up_tasks WHERE id = ?`).get(ins.lastInsertRowid) as any;
  assert.equal(fu.status, 'PENDING');
  assert.equal(fu.customer_phone, '919888877777');
});

test('WhatsApp Integration (Mocked Provider): Webhook signature, idempotency, and receipt tracking', async () => {
  const srv = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => srv.once('listening', resolve));
  const port = (srv.address() as any).port;
  try {
    const wamid = 'wamid.TEST_MOCK_' + Date.now();
    assert.equal(recordIdempotency(wamid, '919777766666'), true);
    assert.equal(recordIdempotency(wamid, '919777766666'), false); // duplicate prevented

    recordMessageReceipt(wamid, '919777766666', 'delivered');
    const receipts = getMessageReceiptsByPhone('919777766666');
    assert.ok(receipts.some((r: any) => r.wamid === wamid && r.status === 'delivered'));

    const payload = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ value: { statuses: [{ id: wamid, recipient_id: '919777766666', status: 'read', timestamp: String(Math.floor(Date.now() / 1000)) }] } }] }]
    });
    const sig = 'sha256=' + crypto.createHmac('sha256', process.env.WHATSAPP_APP_SECRET!).update(payload).digest('hex');
    const res = await fetch(`http://127.0.0.1:${port}/api/whatsapp/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig, Connection: 'close' },
      body: payload
    });
    assert.equal(res.status, 200);
    assert.equal(await res.text(), 'EVENT_RECEIVED');
  } finally {
    srv.closeAllConnections?.();
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
});

test('PDF Generation & Private Delivery: Stores PDF outside public dir and validates signed URLs', async () => {
  const docId = 'EST-REG-2026-001';
  const pdfPath = getPrivateEstimationPdfPath(docId)!;
  assert.ok(pdfPath.startsWith(path.resolve(privateEstDir)));
  fs.writeFileSync(pdfPath, '%PDF-1.4\n%%EOF\n');

  const signed = createSignedDocumentUrl(docId, '919777766666', 'http://127.0.0.1:3020', 120);
  const parsed = new URL(signed);
  assert.equal(
    verifySignedDocumentToken(
      docId,
      Number(parsed.searchParams.get('exp')),
      parsed.searchParams.get('sig')!,
      parsed.searchParams.get('r')!
    ),
    true
  );
});
