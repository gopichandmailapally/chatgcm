# ChatGCM Root Cause Report (Evidence-Based)

Updated: 2026-12-25T12:12:53Z

1. **Why only 4 AI doubts appeared & stopped at 0:** All 4 original doubts (`DOUBT-1798082706763-386`, `30`, `493`, `173`) were seeded in one batch at `2026-12-24 03:25:06` (`source=proactive_audit`). No automated replenishment existed in `follow-up-engine.ts` or `/doubts/:id/answer`. When we added `autoReplenishDoubtsIfLow()`, `gemini-2.5-flash` returned HTTP `404 NOT_FOUND`; switching to `gemini-3.5-flash-lite` immediately generated 4 new scenario doubts.
2. **Why recordings showed 0s / 0 turns:** `call_audit_sessions` has 713 rows: 139 have actual conversation turns, 153 are `<4s` empty SIP/ring WAVs, and 421 have no audio file. The old query used `HAVING turn_count > 0 OR s.source_audio_sha256 LIKE %.wav` ordered by `created_at DESC LIMIT 50`, flooding the top 50 rows with empty 0s WAVs.
3. **Why Clean/Smooth appeared:** Completed calls without deep gap/error inspection were labeled generically; replaced with `analyzeCallWavDiagnostics()` (duration, silence %, gap >=1.5s table, missed turns).
4. **Why returning customers were not recognized consistently:** `RETURNING CALLER MEMORY` sat at the bottom of `buildUnifiedVoicePrompt`; promoted to `PRIORITY #1` at the very top with last-10-digit normalization.
5. **Billing integration:** Confirmed `gcm.enterprises` bridge (`GCM_BRIDGE_URL`) & `renderEstimationPdfFile()` work; manual duplicate edit boxes removed from ChatGCM UI and replaced with direct `POST /share-existing-doc`.
6. **Pricing isolation (`BILL-004`):** Grep across `src/` confirmed zero references to `credit_book`, `khata`, or `purchase_price` in customer quotation paths.
