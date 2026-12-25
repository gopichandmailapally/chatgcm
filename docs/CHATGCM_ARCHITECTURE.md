# ChatGCM Architecture

Updated: 2026-12-25T12:12:53Z
- **Backend:** Node.js v22.23.2 (`--experimental-sqlite`), Express + TypeScript (`src/` -> `dist/server.js`), PM2 process `chat-gcm` (port `3020`).
- **Database:** SQLite (`data/chatgcm.db`, 55+ tables).
- **Voice Engine:** Gemini Live (`gemini-2.5-flash-native-audio-preview`), Exotel WebSocket (`exotel-voice-stream.ts`), Asterisk AudioSocket (`asterisk-audiosocket-bridge.ts`), `unified-voice-core.ts` (adaptive noiseFloor + barge-in).
- **AI Analysis & Doubts:** Gemini `gemini-3.5-flash-lite` via `autonomous-call-trainer.ts`.
- **Billing Bridge:** Server-to-server `gcm.enterprises` bridge + PDFKit `renderEstimationPdfFile` + WhatsApp Cloud API.
- **Frontend:** Web Admin (`public/admin/index.html`, `app.js`) & Native Android Jetpack Compose (`ChatGCM.apk`).
- **VPS Capacity:** 15,987 MB RAM (11,865 MB available), 4 vCPU, 193 GB Disk (145 GB free), `ffprobe` & `ffmpeg` installed.
