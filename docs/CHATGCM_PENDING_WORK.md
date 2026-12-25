# ChatGCM Pending Work (Generated from Manifest)

Total Non-Verified: 20 / 118

- **CALL-002** [`PARTIALLY IMPLEMENTED`]: Dedicated views/filters (All, With Issues, Repeat Callers, 0s Pings, etc.) — Real calls vs 0s pings filter active; full 17-filter bar pending
- **CALL-005** [`PARTIALLY IMPLEMENTED`]: Separate customer/AI tracks or speaker-labeled playback — Combined WAV playback + speaker-separated turns; dual-channel split depends on SIP trunk
- **UI-CALL-002** [`PARTIALLY IMPLEMENTED`]: Structured detail sections (Profile, Info, Audio, Transcript, Quality, Timeline) — Profile, Audio, Gap Analysis, Turn Timeline implemented; Sales/Follow-up tabs pending
- **VOICE-003** [`PARTIALLY IMPLEMENTED`]: Fix false interruption from background noise — Adaptive noiseFloor + bargeInFrames>=8 in unified-voice-core.ts; field calibration ongoing
- **VOICE-004** [`PARTIALLY IMPLEMENTED`]: Genuine interruption context preservation — Handled via Gemini Live barge-in; needs noisy-room test verification
- **VOICE-005** [`PARTIALLY IMPLEMENTED`]: False interruption recovery without restarting script — echo/noise guard logs ignored interruptions; resume-from-point needs tuning
- **LANG-002** [`PARTIALLY IMPLEMENTED`]: Original transcript + Telugu & English translations in review — translated_review_clips table & UI exist; auto-translation of non-Telugu calls pending
- **LANG-003** [`PARTIALLY IMPLEMENTED`]: Cross-language mistake explanation for Telugu owner — Supported in translated_review_clips schema
- **NOTIFY-004** [`PARTIALLY IMPLEMENTED`]: Notification actions (read, resolve, answer, open recording) — Direct navigation links present; persistent read/snooze state pending
- **RESOURCE-002** [`PARTIALLY IMPLEMENTED`]: Support all resource request types — Free-form resource requests captured; structured upload/resolve actions pending
- **RESOURCE-004** [`PARTIALLY IMPLEMENTED`]: Owner actions (upload, text, voice, approve, mark provided) — Voice/text training supported; mark-as-provided button pending
- **TRAIN-006** [`PARTIALLY IMPLEMENTED`]: Per-language publication & verification status — Canonical facts show 5 langs; per-language test matrix pending
- **BILL-007** [`PARTIALLY IMPLEMENTED`]: Duplicate send & integrity safeguards — Original doc_id preserved; duplicate-send idempotency check pending
- **SALES-001** [`PARTIALLY IMPLEMENTED`]: Complete customer journey stage tracking — leads status tracked; full 19-stage pipeline UI pending
- **SALES-003** [`PARTIALLY IMPLEMENTED`]: Missed sales opportunity review — Captured in call mistakes; dedicated Missed Opportunity view pending
- **DESIGN-001** [`PARTIALLY IMPLEMENTED`]: Audit & upgrade ChatGCM admin UI — Upgraded Call Recordings & Estimations; full 8-group nav polish ongoing
- **DESIGN-003** [`PARTIALLY IMPLEMENTED`]: Structured left-side navigation — Added Call Recordings & Errors, System Health, Implementation Status
- **HEALTH-004** [`PARTIALLY IMPLEMENTED`]: Recovery mechanisms (retries, backoff, dead-letter, alerts) — Retry-safe batching active; dead-letter table pending
- **TEST-005** [`PARTIALLY IMPLEMENTED`]: Mandatory billing & WhatsApp integration test — Verified endpoint & PDF renderer; live WA send skipped without test approval
- **DEPLOY-003** [`BLOCKED`]: Disclose external SIP trunk status without blocking independent modules — External PSTN SIP trunk (Jio/VI/Exotel KYC) depends on provider activation; internal SIP/WebRTC & Exotel trial active
