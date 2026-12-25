import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const suites = [
  { name: 'Phase 1 Security (SEC-01..SEC-06)', args: ['tsx', '--test', 'test/phase1-security.test.ts'] },
  { name: 'Security Hardening', args: ['tsx', '--test', 'test/security-hardening.test.ts'] },
  { name: 'AI Governance (10-point regression)', args: ['tsx', 'test/gcm-ai-governance.test.ts'] },
  { name: 'Workforce & Guardrails', args: ['tsx', '--test', 'test/workforce-and-guardrails.test.ts'] },
  { name: 'Calculator, Memory, Follow-up, WhatsApp & PDF Regression', args: ['tsx', '--test', 'test/regression-suite.test.ts'] },
  { name: 'Development & Deployment Monitor API & RBAC', args: ['tsx', '--test', 'test/dev-monitor.test.ts'] },
  { name: 'Website Chat Widget Browser E2E (6 Tenants)', args: ['tsx', '--test', 'test/widget-browser-e2e.test.ts'] }
];

const results = [];
let hasFailure = false;

for (const suite of suites) {
  const isolatedDbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatgcm-suite-db-'));
  const isolatedPdfDir = path.join(isolatedDbDir, 'private_estimations');
  fs.mkdirSync(isolatedPdfDir, { recursive: true });

  console.log(`\n▶ Running: ${suite.name}`);
  const start = Date.now();
  const res = spawnSync('npx', suite.args, {
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DB_DIR: isolatedDbDir,
      PRIVATE_ESTIMATIONS_DIR: isolatedPdfDir,
      ADMIN_API_KEY: process.env.ADMIN_API_KEY || 'TestMasterAdminKey_AtLeast32Chars_9876543210',
      DOCUMENT_SIGNING_SECRET: process.env.DOCUMENT_SIGNING_SECRET || 'TestDocSigningSecret_32Chars_123456',
      WHATSAPP_VERIFY_TOKEN: process.env.WHATSAPP_VERIFY_TOKEN || 'test_wa_verify_secret_token_999',
      WHATSAPP_APP_SECRET: process.env.WHATSAPP_APP_SECRET || 'test_wa_app_secret_hmac_999'
    }
  });
  const durationMs = Date.now() - start;
  fs.rmSync(isolatedDbDir, { recursive: true, force: true });

  const passed = res.status === 0;
  if (!passed) hasFailure = true;
  results.push({ suite: suite.name, passed, exitCode: res.status ?? 1, durationMs });
}

const reportDir = path.resolve(process.cwd(), 'artifacts');
fs.mkdirSync(reportDir, { recursive: true });
fs.writeFileSync(
  path.join(reportDir, 'regression-report.json'),
  JSON.stringify(
    {
      commit: process.env.GITHUB_SHA || 'local',
      timestamp: new Date().toISOString(),
      totalSuites: results.length,
      passedSuites: results.filter((r) => r.passed).length,
      failedSuites: results.filter((r) => !r.passed).length,
      results
    },
    null,
    2
  )
);

console.log('\n====================================================');
console.log('Regression Summary:');
for (const r of results) {
  console.log(`${r.passed ? '✅ PASS' : '❌ FAIL'} | ${r.suite} (${r.durationMs}ms)`);
}
console.log('====================================================');

if (hasFailure) process.exit(1);
