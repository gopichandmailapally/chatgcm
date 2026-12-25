# ChatGCM — Phase 1B Remediation Tracker & Production Readiness

Branch: `fix/phase1-security-remediation`

---

## 1. Phase 1 (`SEC-01` – `SEC-06`) Acceptance Matrix

| Finding | Implemented in Source | Automated Tests Executed | Status | Production Config / Owner Action Pending |
|---|---|---|---|---|
| **SEC-01** Authentication Security | `src/middleware/auth.ts`, `src/api/auth-otp-service.ts`, `src/db/database.ts` | `test/phase1-security.test.ts`, `test/security-hardening.test.ts` | Code & Tests Verified | Rotate `ADMIN_API_KEY` (>=32 chars), provision `INITIAL_OWNER_PASSWORD` / owner credentials, revoke active sessions, optional Git history scrub |
| **SEC-02** Role-Based Access Control | `src/server.ts`, `src/api/admin-routes.ts`, `src/api/crm-routes.ts`, `src/api/gcm-ai-routes.ts` | `test/phase1-security.test.ts`, `test/security-hardening.test.ts` | Code & Tests Verified | Verify staff role assignments in production `admin_users` / `admin_credentials` |
| **SEC-03** Multi-Tenant Isolation | `src/middleware/auth.ts`, `src/api/crm-routes.ts`, `src/api/admin-routes.ts`, `src/api/whatsapp-routes.ts` | `test/phase1-security.test.ts`, `test/security-hardening.test.ts` | Code & Tests Verified | Ensure all non-`SUPER_ADMIN` staff accounts have non-null `tenant_id` |
| **SEC-04** WhatsApp Webhook Security | `src/server.ts`, `src/api/whatsapp-routes.ts` | `test/phase1-security.test.ts`, `test/regression-suite.test.ts` | Code & Tests Verified (Mocked Provider) | Set `WHATSAPP_VERIFY_TOKEN` & `WHATSAPP_APP_SECRET` in Hostinger `.env`; verify live Meta webhook delivery |
| **SEC-05** Customer Conversation Privacy | `src/api/chat-routes.ts`, `public/widget/chat-gcm-widget.js`, `src/server.ts` | `test/phase1-security.test.ts`, `test/widget-browser-e2e.test.ts` | Code & Browser E2E Verified | Deploy updated widget JS + backend together on `chatgcm.in` |
| **SEC-06** PDF & Billing Privacy | `src/crm/pdf-generator.ts`, `src/server.ts` | `test/phase1-security.test.ts`, `test/regression-suite.test.ts` | Code & Tests Verified | Set `DOCUMENT_SIGNING_SECRET`, migrate legacy `public/estimations/*.pdf` to `data/private_estimations/` |

---

## 2. Consolidated 18-Finding Master Audit Tracker

| ID | Category | Finding Summary | Phase | Status | Next-Phase Action |
|---|---|---|---|---|---|
| **F01 / SEC-01** | Security | Hardcoded credentials, default passwords, fallback PINs, query tokens | Phase 1 / 1B | **Remediated (Branch)** | Production credential rotation & session revocation |
| **F02 / SEC-02** | Security | Missing RBAC on pricing, knowledge, gates, approvals, session revocation | Phase 1 / 1B | **Remediated (Branch)** | Audit production user roles |
| **F03 / SEC-03** | Security | Missing server-side multi-tenant enforcement & unbound tenant bypass | Phase 1 / 1B | **Remediated (Branch)** | Verify production `tenant_id` bindings |
| **F04 / SEC-04** | Security | Missing WhatsApp raw-body HMAC verification & verify-token disclosure | Phase 1 / 1B | **Remediated (Branch)** | Set `WHATSAPP_APP_SECRET` & live Meta ping |
| **F05 / SEC-05** | Security | Unauthenticated `/api/chat/history/:sessionId` & session hijacking | Phase 1 / 1B | **Remediated (Branch)** | Deploy widget + backend contract together |
| **F06 / SEC-06** | Security | Public static `public/estimations/*.pdf` exposure | Phase 1 / 1B | **Remediated (Branch)** | Migrate existing PDFs to `data/private_estimations/` |
| **F07** | Compatibility | Website chat widget missing `X-Chat-Session-Secret` & CORS header | Phase 1B | **Remediated (Branch)** | Verified via Puppeteer E2E across 6 tenants |
| **F08** | Governance Test | `test/gcm-ai-governance.test.ts` stale Telugu greeting expectation | Phase 1B | **Remediated (Branch)** | Aligned with approved human-natural greeting |
| **F09** | CI / QA | Unified regression runner & GitHub Actions CI missing | Phase 1B | **Remediated (Branch)** | Monitor CI run on GitHub PR |
| **F10** | Android | Android source completeness, Gradle wrapper/SDK parity & release signing hygiene | **Phase 2** | **Open** | Complete Android source audit, unit/Compose UI tests & CI APK build |
| **F11** | Database / SQL | Caller memory SQL column mismatches (`whatsapp_number`, schema parity) | **Phase 2** | **Partially Mitigated** | Full SQL schema audit across `lead-service.ts`, `whatsapp-routes.ts`, `voice/*` |
| **F12** | Database | Formal versioned database migrations instead of ad-hoc `ALTER TABLE` | **Phase 2** | **Open** | Implement transactional migration runner with rollback safety |
| **F13** | Reliability | Follow-up scheduler reliability, idempotency & retry backoff | **Phase 2** | **Open** | Harden `follow-up-engine.ts` locking & delivery audit |
| **F14** | Billing / PDF | Official `gcm.enterprises` PDF fidelity & headless print reliability | **Phase 2** | **Open** | Verify live `gcm.enterprises` bridge rendering & fallback parity |
| **F15** | AI Accuracy | Deterministic vs LLM guardrail consistency & multilingual scenario coverage | **Phase 2** | **Open** | Expand deterministic + multilingual regression coverage |
| **F16** | Voice | Exotel / SIP trunk live PSTN voice integration, barge-in & WAV capture | **Phase 2 / Ext** | **Blocked (Exotel KYC)** | Resume live PSTN testing once Exotel KYC & virtual number activate |
| **F17** | Operations | Documentation consistency across Web, API, DB & Android trackers | **Phase 2** | **In Progress** | Consolidate docs under `docs/` after Phase 2 |
| **F18** | Deployment | Production readiness, secret rotation, backup & rollback verification | **Phase 1B / Cutover** | **Checklist Ready** | Requires explicit owner approval before production cutover |

---

## 3. Production Readiness & Cutover Checklist (Do Not Execute Without Owner Approval)

1. **Backups & Rollback Snapshot:**
   - Take full backup of `/var/www/chatgcm.in/data/gcm_master.sqlite` and `/var/www/chatgcm.in/.env`.
   - Record current production Git commit SHA and PM2 process state (`pm2 save`).
2. **Environment Configuration (`/var/www/chatgcm.in/.env`):**
   - Set strong `ADMIN_API_KEY` (`>= 32` random characters).
   - Set `DOCUMENT_SIGNING_SECRET` (`>= 32` random characters).
   - Set `WHATSAPP_VERIFY_TOKEN` and `WHATSAPP_APP_SECRET` (from Meta App Dashboard).
   - Ensure `PRIVATE_ESTIMATIONS_DIR=/var/www/chatgcm.in/data/private_estimations`.
3. **Credential Rotation & Session Revocation:**
   - Rotate owner/staff passwords in `admin_credentials` (no legacy PINs or default passwords remain active).
   - Clear `admin_sessions` (`DELETE FROM admin_sessions;`) to force fresh OTP-verified login after cutover.
   - Verify all non-`SUPER_ADMIN` accounts in `admin_users` have valid `tenant_id` values.
4. **Private PDF Migration:**
   - Create `/var/www/chatgcm.in/data/private_estimations` with `chmod 750`.
   - Move existing PDFs from `/var/www/chatgcm.in/public/estimations/*.pdf` to `/var/www/chatgcm.in/data/private_estimations/`.
5. **Deploy & Post-Deployment Verification:**
   - Merge approved PR to `main`, `npm ci && npm run build`, restart PM2.
   - Verify `/health` returns `200`.
   - Verify `/estimations/test.pdf` returns `403`.
   - Verify `GET /api/admin/stats` rejects legacy key (`401`) and accepts rotated `ADMIN_API_KEY` (`200`).
   - Verify website chat widget multi-turn & page refresh on `chatgcm.in`.
   - Verify Meta WhatsApp webhook signature validation with a live webhook test.
6. **Rollback Plan:**
   - If any critical issue occurs: `git checkout <previous_sha> && npm run build && pm2 restart all`, and restore SQLite backup if schema changes were applied.
