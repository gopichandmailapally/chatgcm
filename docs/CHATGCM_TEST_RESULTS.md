# ChatGCM Phase 2 Test Results

Executed: 2026-12-25T12:29:05.185Z
Total Checks: 8 | Passed: 8 | Failed: 0

- **T1-DOUBT-DEDUP** [unit] (Doubt queue >=4 pending & replenishment active): **PASS** — pending=26, new_added_this_scan=0
- **T2-MEMORY-NORM** [integration] (Repeat-caller +91/0/10-digit normalization & Priority #1): **PASS** — All 3 formats (8186891326, +918186891326, 08186891326) retrieved returning caller memory at Priority #1
- **T3-BILL-ISOLATION** [security] (No Credit Book / Khata / supplier cost in quotation routes): **PASS** — Verified 0 unauthorized pricing references
- **T4A-WAV-VALID** [audio] (Valid WAV file on disk verified with ffprobe): **PASS** — file=20261222-092058-1000-1797911458.66.wav, ffprobe_duration=36.1s
- **T4B-WAV-MISSING** [audio] (Exotel session 8dd0d3fa1f4e9ee402fe6a3221011acp correctly flagged as missing WAV): **PASS** — turns=29, wav_on_disk=false (correctly classified as streaming_only_with_turns)
- **T7-VAD-18-SCENARIOS** [synthetic_audio] (18-scenario controlled noise & barge-in VAD suite): **PASS** — 18/18 scenarios passed (0 false interrupts on fan/traffic/TV/short-spikes; deliberate loud barge-in detected)
- **T8-AUTH-HTTP-ALL** [api] (Authenticated HTTP 200 verification of all 9 admin APIs): **PASS** — 9/9 endpoints returned HTTP 200 & success:true
- **T9-1000-MULTILINGUAL-SIM** [text_simulation] (1,000 6-language business rule/rate/memory simulations (text/prompt only)): **PASS** — 1000/1000 text/prompt simulations passed across 6 languages (te/en/hi/ta/kn/ml); 0 real PSTN calls made
