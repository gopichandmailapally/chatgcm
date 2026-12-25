# ChatGCM — Permanent Development, GitHub Synchronization, CI/CD & Live Verification Protocol

**Project:** ChatGCM (`https://www.chatgcm.in`)  
**Repository:** `gopichandmailapally/chatgcm`  
**Platforms:** Web, Backend (TypeScript/Express/SQLite), Android (Kotlin/Jetpack Compose), AI, Voice, WhatsApp  
**Independent Reviewer:** ChatGPT  

This protocol is permanent and mandatory for every development, testing, CI/CD, and release task on ChatGCM.

---

## 1. Mandatory Automatic GitHub Synchronization
- Every completed development update (backend, frontend, Android Kotlin/Compose, Gradle, DB schemas/migrations, AI prompts/rules, voice, WhatsApp, CRM, workers, tests, scripts, sanitized templates, docs, and trackers) must be committed and pushed to GitHub.
- Do not leave completed changes exclusively on a local machine, Antigravity workspace, or VPS.
- Verify remote synchronization (`git ls-remote` / `git rev-parse HEAD`) after every push.
- Ensure `.gitignore` never excludes legitimate application source directories.
- **Never commit:** production passwords, API secrets, SSH keys, `.env*` secrets, Android `.jks`/`.keystore` signing keys, `local.properties`, customer databases (`data/`, `*.sqlite`), private recordings, auth tokens, or confidential logs.

## 2. Automated CI/CD Pipeline
- Every push and pull request triggers `.github/workflows/ci.yml`:
  1. Dependency installation (`npm ci`)
  2. TypeScript compilation & type checking (`npm run build`)
  3. Secret & dependency audit (`git grep` + `npm audit`)
  4. Unified regression suite (`npm test` — Phase 1 security, hardening, AI governance, workforce/guardrails, calculators/pricing, caller memory, follow-ups, mocked WhatsApp, private PDF delivery, and browser widget E2E)
  5. Build manifest generation (`build-manifest.json` bound to exact `GITHUB_SHA`)
  6. Android clean build, unit tests, lint, and SHA-256 checksum artifact generation
- Do not merge failing builds into `main`.

## 3. Automatic Staging Deployment
- Validated development builds deploy automatically to `staging.chatgcm.in` via `.github/workflows/deploy.yml` using isolated staging databases, test accounts, mocked providers, and synthetic customer fixtures.
- Staging must never send unintended customer messages, calls, payment requests, or notifications.

## 4. Production Deployment Policy
- Production deployment (`main` -> Hostinger VPS) requires all mandatory tests, independent review, and explicit owner approval.
- Deploy the exact validated build artifact; do not rebuild unrelated versions directly on production.
- **Pre-deploy:** Verify SQLite & `.env` backup, record current deployed SHA, validate environment variables, validate DB migration compatibility, and prepare rollback.
- **Post-deploy:** Verify `/health`, frontend assets, startup, DB connectivity, background worker health, deployed commit identity, and smoke checks. Roll back immediately if verification fails.

## 5. Android Automatic Build and Release
- Keep complete Android source in `android/` on GitHub.
- Maintain `versionName` and `versionCode` in `android/app/build.gradle.kts`, record source Git SHA, and publish SHA-256 checksums for APK/AAB artifacts.
- Keep release keystores and passwords strictly outside GitHub.

## 6. Development & Deployment Monitor + Version Reconciliation
- The authenticated Admin Panel exposes a read-only **Development & Deployment Monitor** backed by `GET /api/admin/dev-monitor`.
- Status indicators (`GREEN`, `YELLOW`, `RED`, `GREY`) are derived dynamically from runtime checks, `build-manifest.json`, Git/CI metadata, DB health, worker history, and `docs/MASTER_ISSUE_AND_REQUIREMENTS_TRACKER.json` — never hardcoded.

## 7. Authoritative Master Issue & Requirements Tracker
- Maintain `docs/MASTER_ISSUE_AND_REQUIREMENTS_TRACKER.json` covering all 118 original requirements, all 18 ChatGPT audit findings, Phase 1 security fixes, Phase 1B corrections, and newly discovered issues.
- Supported statuses: `NOT STARTED`, `IN PROGRESS`, `IMPLEMENTED`, `BUILD FAILED`, `TEST FAILED`, `TEST PASSED`, `STAGING VERIFIED`, `DEPLOYED`, `PRODUCTION VERIFIED`, `BLOCKED`, `REOPENED`.
- Automatically reopen issues when regression tests fail. Never mark an item `PRODUCTION VERIFIED` solely because code exists.

## 8. Continuous Improvement Cycle
`DEVELOP -> COMMIT -> PUSH -> BUILD -> TEST -> DEPLOY TO STAGING -> VERIFY -> CORRECT -> RETEST -> APPROVE -> DEPLOY TO PRODUCTION -> VERIFY PRODUCTION -> REPORT -> REPEAT`

Never hide failed tests, fabricate evidence, remove requirements, weaken assertions, or classify external blockers as completed.
