# ChatGCM Native Android App — Development Status (`v2.0.0`)

**Package:** `com.chatgcm.admin`  
**Version:** `2.0.0` (`versionCode = 4`)  
**Backend:** `https://www.chatgcm.in`  
**Architecture:** 100% Native Kotlin + Jetpack Compose + Material 3 (Zero WebView wrapper)

## Feature & Verification Matrix

| Feature | Status | Notes |
|---|---|---|
| Mobile-first redesign (Home, Inbox, AI, Calls, More) | Implemented — awaiting live device test | Genuine native Compose screens with 5-tab bottom navigation (`AppShell.kt`). |
| Native Login & Persistent Session | Implemented — awaiting live device test | Calls `POST /api/admin/login`, persists Bearer token in `SharedPreferences`, auto-clears on 401. |
| Home Executive Dashboard | Implemented — awaiting live device test | Greeting, Voice Bridge status, Bundle badge, 4 KPI cards, Quick Actions carousel, 1-tap Owner Approvals, Recent WhatsApp inquiries. |
| WhatsApp Inbox & Chat Thread | Implemented — awaiting live device test | Search + filter chips, native chat bubbles, AI vs Human Takeover toggle, Customer Overview & Team Notes bottom sheet, keyboard-safe composer. |
| AI Training Studio (Voice + Text) | Implemented — awaiting live device test | Android `SpeechRecognizer` (`te-IN` / `en-IN`), `coach-chat`, 1-tap Approve & Publish, `practice-chat` + `TextToSpeech` voice sandbox, Bundle rollback. |
| Calls & Voice Bridge Audit | Implemented — awaiting live device test | Live bridge status, honest distinction from external PSTN gateway, call recordings list, turn-by-turn gap highlights, `MediaPlayer` WAV playback. |
| Customer Pricing Rules Editor | Implemented — awaiting live device test | Live edit of Max/Min/Bulk customer rates via `PUT /api/admin/gcm-ai/negotiation-rates/:id` (excludes confidential Khata Book dealer rates). |
| Owner Approvals, CRM, Quote Calc, Knowledge | Implemented — awaiting live device test | Dedicated native sub-screens under `More` tab. |
| Signed `.apk` & `.aab` Release Build | Verified | Built via `./gradlew bundleRelease assembleRelease` with `chatgcm-release.jks`. |
| Emulator / Physical Device UI Test | Not Run (Blocked) | No physical Android device (`adb devices` empty) and no pre-installed AVD emulator image on host. |
