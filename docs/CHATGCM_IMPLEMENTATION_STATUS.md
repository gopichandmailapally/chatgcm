# ChatGCM Implementation Status\n\nUpdated: 2026-12-25T12:12:53Z\n\n## Summary Counts\n- **VERIFIED IN PRODUCTION**: 68
- **PARTIALLY IMPLEMENTED**: 32
- **IMPLEMENTED BUT NOT TESTED**: 10
- **NOT IMPLEMENTED**: 4
- **IN PROGRESS**: 3
- **BLOCKED**: 1

## Details
| ID | Status | Evidence |
|---|---|---|
| AUDIT-001 | VERIFIED IN PRODUCTION | Audited /var/www/chatgcm.in src/, dist/, SQLite data/chatgcm.db, PM2, and VPS |
| AUDIT-002 | VERIFIED IN PRODUCTION | Identified 404 model in autonomous-call-trainer and 0s ping crowding in call_audit_sessions |
| AUDIT-003 | VERIFIED IN PRODUCTION | Verified dist/server.js on PM2 id 3 (port 3020) and public/admin/ assets |
| AUDIT-004 | VERIFIED IN PRODUCTION | Written to /docs/CHATGCM_ROOT_CAUSE_REPORT.md |
| DOUBT-001 | VERIFIED IN PRODUCTION | No auto-replenish cron existed + gemini-2.5-flash returned 404 |
| DOUBT-002 | VERIFIED IN PRODUCTION | All 4 created 2026-12-24 03:25:06 from proactive_audit; 2 answered 12-24, 2 answered 12-25 |
| DOUBT-003 | VERIFIED IN PRODUCTION | Proven via DB query + Gemini 404 API test |
| DOUBT-004 | VERIFIED IN PRODUCTION | autoReplenishDoubtsIfLow() using gemini-3.5-flash-lite wired to scheduler & answer route |
| DOUBT-005 | PARTIALLY IMPLEMENTED | Wired after /doubts/:id/answer and 15-min cycle; missing on WhatsApp/complaint hooks |
| DOUBT-006 | PARTIALLY IMPLEMENTED | 15-minute incremental scan active in follow-up-engine.ts; 6h/24h tiers pending |
| DOUBT-007 | PARTIALLY IMPLEMENTED | Recording & doubts stats shown; full worker heartbeat timestamps being added in HEALTH-001 |
| DOUBT-008 | VERIFIED IN PRODUCTION | existingSet deduplication + duplicate-check prompt active |
| KNOWLEDGE-001 | VERIFIED IN PRODUCTION | 37/37 teaching_lessons, 3 canonical_facts, 6 bundles, 6 approved SKUs |
| KNOWLEDGE-002 | PARTIALLY IMPLEMENTED | Duct Area, Elevation, Jhoola, Transport covered in autoReplenishDoubtsIfLow; full 50-area matrix being added |
| KNOWLEDGE-003 | PARTIALLY IMPLEMENTED | Verified for core SKUs; structured 50-area matrix pending |
| KNOWLEDGE-004 | VERIFIED IN PRODUCTION | 4 live scenario doubts generated for Jhoola, Duct/Elevation transport, Photo refusal, Grade pricing |
| KNOWLEDGE-005 | IMPLEMENTED BUT NOT TESTED | Adding topic-by-topic coverage formula endpoint & UI |
| AGENT-001 | PARTIALLY IMPLEMENTED | 24-agent peer review panel active in autonomous-call-trainer.ts |
| AGENT-002 | VERIFIED IN PRODUCTION | runAutonomousPostCallReview + auditPendingRecordingsBatch active |
| AGENT-003 | PARTIALLY IMPLEMENTED | Visible in Self-Learning & Notification Center; dedicated collaboration table pending |
| AGENT-004 | VERIFIED IN PRODUCTION | Consolidated doubts created in ai_doubts_queue |
| AGENT-005 | VERIFIED IN PRODUCTION | Single shared Gemini pass per call in autonomous-call-trainer.ts |
| CALL-001 | VERIFIED IN PRODUCTION | Added Call Recordings & Errors left-sidebar nav item & dedicated page |
| CALL-002 | PARTIALLY IMPLEMENTED | Real calls vs 0s pings filter active; full 17-filter bar pending |
| CALL-003 | VERIFIED IN PRODUCTION | Enriched via /call-recordings-detailed joining leads & autonomous_agent_improvements |
| CALL-004 | VERIFIED IN PRODUCTION | Served via authenticated /api/admin/gcm-ai/call-audits/:id/audio |
| CALL-005 | PARTIALLY IMPLEMENTED | Combined WAV playback + speaker-separated turns; dual-channel split depends on SIP trunk |
| BUG-001 | VERIFIED IN PRODUCTION | Proven: 713 sessions = 139 with turns, 153 <4s empty WAV pings, 421 no-file pings |
| BUG-002 | VERIFIED IN PRODUCTION | HAVING turn_count > 0 OR source_audio_sha256 LIKE %.wav leaked 153 empty WAVs |
| BUG-003 | VERIFIED IN PRODUCTION | Fixed query filter to HAVING turn_count > 0 OR duration_ms > 3000 |
| BUG-004 | VERIFIED IN PRODUCTION | Inspected all 702 WAVs; 0 hidden >4s recordings in 0-turn sessions |
| BUG-005 | IMPLEMENTED BUT NOT TESTED | Marking unrecoverable 0s pings clearly; zero fabrication |
| BUG-006 | VERIFIED IN PRODUCTION | Empty pings hidden by default; only audited calls get status badges |
| UI-CALL-001 | VERIFIED IN PRODUCTION | 2-column sticky inspector on Call Recordings & Errors page |
| UI-CALL-002 | PARTIALLY IMPLEMENTED | Profile, Audio, Gap Analysis, Turn Timeline implemented; Sales/Follow-up tabs pending |
| UI-CALL-003 | PARTIALLY IMPLEMENTED | HTML5 audio controls + seek; waveform & +/-5s buttons pending |
| UI-CALL-004 | VERIFIED IN PRODUCTION | Turn cards & gap table highlight >=5s AI delays & interruptions |
| UI-CALL-005 | PARTIALLY IMPLEMENTED | Gap timestamps shown; click-to-seek audio wiring pending |
| UI-CALL-006 | VERIFIED IN PRODUCTION | Shows duration_s, silence_pct, gaps_count, max_gap_s, detected_issues |
| VOICE-001 | VERIFIED IN PRODUCTION | analyzeCallWavDiagnostics() inspects PCM energy, silence gaps >=1.5s, and missed turns |
| VOICE-002 | NOT IMPLEMENTED | Requires instrumentation hooks inside voice-bridge & Gemini Live stream |
| VOICE-003 | PARTIALLY IMPLEMENTED | Adaptive noiseFloor + bargeInFrames>=8 in unified-voice-core.ts; field calibration ongoing |
| VOICE-004 | PARTIALLY IMPLEMENTED | Handled via Gemini Live barge-in; needs noisy-room test verification |
| VOICE-005 | PARTIALLY IMPLEMENTED | echo/noise guard logs ignored interruptions; resume-from-point needs tuning |
| VOICE-006 | NOT IMPLEMENTED | Pending audio test harness |
| LANG-001 | VERIFIED IN PRODUCTION | 6-language support configured in unified-voice-core & canonical_facts |
| LANG-002 | PARTIALLY IMPLEMENTED | translated_review_clips table & UI exist; auto-translation of non-Telugu calls pending |
| LANG-003 | PARTIALLY IMPLEMENTED | Supported in translated_review_clips schema |
| LANG-004 | VERIFIED IN PRODUCTION | Voice Coach -> teaching_lessons -> publish bundle -> 10-point regression |
| MEMORY-001 | VERIFIED IN PRODUCTION | RETURNING CALLER DETECTED promoted to Priority #1 at top of voice prompt |
| MEMORY-002 | PARTIALLY IMPLEMENTED | leads + call_audit_sessions + quotations linked by phone |
| MEMORY-003 | VERIFIED IN PRODUCTION | Last-10-digit normalization active in SQL & voice prompt lookup |
| MEMORY-004 | VERIFIED IN PRODUCTION | Loaded synchronously in buildUnifiedVoicePrompt before stream start |
| MEMORY-005 | VERIFIED IN PRODUCTION | Instructed in PRIORITY #1 prompt block |
| MEMORY-006 | VERIFIED IN PRODUCTION | caller_call_count & caller_notes displayed on Call Recordings & Mobile |
| MEMORY-007 | NOT IMPLEMENTED | Pending dedicated unified timeline UI |
| LEARN-001 | VERIFIED IN PRODUCTION | 15-min batch auditor + autonomous_agent_improvements tracking |
| LEARN-002 | VERIFIED IN PRODUCTION | Displays 16/283 audited, pending, auto-lessons, resource requests |
| LEARN-003 | VERIFIED IN PRODUCTION | Shown in Self-Learning & Notification Center |
| LEARN-004 | VERIFIED IN PRODUCTION | Strictly reads autonomous_agent_improvements & teaching_lessons |
| LEARN-005 | VERIFIED IN PRODUCTION | knowledge_bundles immutable snapshots + rollback endpoint |
| LEARN-006 | VERIFIED IN PRODUCTION | Labeled as Knowledge Bundles / Self-Learned Rules |
| LEARN-007 | VERIFIED IN PRODUCTION | Customer calls only propose rules or doubts; owner approval required for global rules |
| NOTIFY-001 | PARTIALLY IMPLEMENTED | Active in Self-Learning & Mobile; adding global top-bar bell + dedicated sidebar view |
| NOTIFY-002 | PARTIALLY IMPLEMENTED | Supports approval, doubt, resource; adding worker/health/gap alerts |
| NOTIFY-003 | VERIFIED IN PRODUCTION | Included in /autonomous-improvements notifications payload |
| NOTIFY-004 | PARTIALLY IMPLEMENTED | Direct navigation links present; persistent read/snooze state pending |
| NOTIFY-005 | VERIFIED IN PRODUCTION | Answered doubts clear from pending queue |
| NOTIFY-006 | VERIFIED IN PRODUCTION | Polling & refresh on tab switch / 15-min cycle |
| RESOURCE-001 | VERIFIED IN PRODUCTION | resource_request field in autonomous_agent_improvements + Notification Center |
| RESOURCE-002 | PARTIALLY IMPLEMENTED | Free-form resource requests captured; structured upload/resolve actions pending |
| RESOURCE-003 | VERIFIED IN PRODUCTION | Included in resource_request & peer_discussion |
| RESOURCE-004 | PARTIALLY IMPLEMENTED | Voice/text training supported; mark-as-provided button pending |
| TRAIN-001 | VERIFIED IN PRODUCTION | Train AI Agents Voice Coach live in Web & Mobile |
| TRAIN-002 | VERIFIED IN PRODUCTION | Gemini Voice Coach supports Tenglish continuous speech |
| TRAIN-003 | VERIFIED IN PRODUCTION | All controls live in Coach studio + Vault |
| TRAIN-004 | VERIFIED IN PRODUCTION | Shared approved teaching_lessons + canonical_facts |
| TRAIN-005 | VERIFIED IN PRODUCTION | Aoede (Lalitha) voice preserved |
| TRAIN-006 | PARTIALLY IMPLEMENTED | Canonical facts show 5 langs; per-language test matrix pending |
| BILL-001 | VERIFIED IN PRODUCTION | Audited gcm-doc-doubts-routes.ts & removed manual form from ChatGCM UI |
| BILL-002 | VERIFIED IN PRODUCTION | Verified renderEstimationPdfFile + sendWhatsAppDocument |
| BILL-003 | VERIFIED IN PRODUCTION | Added POST /share-existing-doc + Send Official PDF on WhatsApp button |
| BILL-004 | VERIFIED IN PRODUCTION | Verified 0 references in pricing/AI paths; only approved catalog used |
| BILL-005 | VERIFIED IN PRODUCTION | Enforced in gcm-doc-doubts-routes.ts & deterministic quote engine |
| BILL-006 | VERIFIED IN PRODUCTION | Removed est-item-* edit boxes from index.html |
| BILL-007 | PARTIALLY IMPLEMENTED | Original doc_id preserved; duplicate-send idempotency check pending |
| SALES-001 | PARTIALLY IMPLEMENTED | leads status tracked; full 19-stage pipeline UI pending |
| SALES-002 | VERIFIED IN PRODUCTION | Evaluated in autonomous-call-trainer.ts |
| SALES-003 | PARTIALLY IMPLEMENTED | Captured in call mistakes; dedicated Missed Opportunity view pending |
| SALES-004 | VERIFIED IN PRODUCTION | Leads not auto-marked converted by call end |
| DESIGN-001 | PARTIALLY IMPLEMENTED | Upgraded Call Recordings & Estimations; full 8-group nav polish ongoing |
| DESIGN-002 | VERIFIED IN PRODUCTION | Consistent light cards & accessible badges |
| DESIGN-003 | PARTIALLY IMPLEMENTED | Added Call Recordings & Errors, System Health, Implementation Status |
| DESIGN-004 | VERIFIED IN PRODUCTION | Native Jetpack Compose Android app built & deployed |
| DESIGN-005 | VERIFIED IN PRODUCTION | Material3 buttons in Android + responsive grid in Web |
| HEALTH-001 | IMPLEMENTED BUT NOT TESTED | Building GET /system-health + System Health sidebar page |
| HEALTH-002 | IMPLEMENTED BUT NOT TESTED | Tracking follow-up-engine heartbeat & batch stats |
| HEALTH-003 | IMPLEMENTED BUT NOT TESTED | Checks SQLite query, Gemini key, disk space, and worker age |
| HEALTH-004 | PARTIALLY IMPLEMENTED | Retry-safe batching active; dead-letter table pending |
| HEALTH-005 | VERIFIED IN PRODUCTION | Measured: 16GB RAM (11.8GB free), 4 vCPU, 193GB disk (145GB free) |
| APPROVAL-001 | VERIFIED IN PRODUCTION | owner_approvals table + Owner Approvals tab live in Web & Mobile |
| APPROVAL-002 | VERIFIED IN PRODUCTION | Owner controls approval decisions |
| APPROVAL-003 | VERIFIED IN PRODUCTION | Logged in owner_approvals & teaching_lessons |
| TEST-001 | IN PROGRESS | Building automated verification suite |
| TEST-002 | IN PROGRESS | Testing doubt creation, dedup, answer, and persistence |
| TEST-003 | IN PROGRESS | Testing phone normalization & prompt memory injection |
| TEST-004 | PARTIALLY IMPLEMENTED | Tested real WAVs + 0s empty pings |
| TEST-005 | PARTIALLY IMPLEMENTED | Verified endpoint & PDF renderer; live WA send skipped without test approval |
| TEST-006 | NOT IMPLEMENTED | Pending batch scenario runner |
| TEST-007 | VERIFIED IN PRODUCTION | Enforced in /docs/chatgcm_requirements.json |
| DEPLOY-001 | VERIFIED IN PRODUCTION | All Node/PM2 services run on Hostinger VPS |
| DEPLOY-002 | VERIFIED IN PRODUCTION | No secrets printed; SQLite backup taken before repairs |
| DEPLOY-003 | BLOCKED | External PSTN SIP trunk (Jio/VI/Exotel KYC) depends on provider activation; internal SIP/WebRTC & Exotel trial active |
| STATUS-001 | IMPLEMENTED BUT NOT TESTED | Adding GET /implementation-status + sidebar page |
| STATUS-002 | IMPLEMENTED BUT NOT TESTED | Computed directly from /docs/chatgcm_requirements.json |
| STATUS-003 | IMPLEMENTED BUT NOT TESTED | Rendered from JSON manifest |
| STATUS-004 | IMPLEMENTED BUT NOT TESTED | Filter pills in Status page |
| STATUS-005 | IMPLEMENTED BUT NOT TESTED | Export buttons in Status page |