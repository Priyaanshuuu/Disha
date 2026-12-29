# Disha — Setup, Use, Test, Deploy

Disha is a Chrome extension + local web backend that helps users understand and navigate webpages using voice/text (Sarvam AI). It can guide step-by-step and perform **safe non-sensitive actions** (highlight/click/select/navigate) with user control. It does **not** auto-fill or read sensitive data (OTP/Aadhaar/PAN/password/CVV/IDs).

## 1) What’s in this repo

- `apps/extension` — Chrome extension (side panel + content script)
- `apps/web` — Next.js backend (STT/TTS/planning APIs, Sarvam integration)
- `packages/shared` — shared schemas/types
- `packages/agent-config` — flow/agent config
- `Docs/` — plan and implementation docs

## 2) Prerequisites

- **Node.js >= 22** (repo requires Node 22+)
- **npm** (repo uses npm workspaces)
- **Google Chrome** (for extension)
- A **Sarvam API key**

## 3) Clone and install

```bash
git clone <your-repo-url>
cd Disha
npm install
```

## 4) Configure environment (backend)

Create `apps/web/.env.local`:

```env
SARVAM_API_KEY=your_sarvam_api_key_here

# Optional (defaults exist in code/config)
SARVAM_API_BASE_URL=https://api.sarvam.ai
SARVAM_CHAT_MODEL=sarvam-105b-conversations
SARVAM_STT_MODEL=saaras:v3
SARVAM_TTS_MODEL=bulbul:v3
SARVAM_TTS_VOICE=shubh
```

Notes:
- Keep `SARVAM_API_KEY` **server-side only** (`apps/web/.env.local`). Do not put it in extension code.
- `.env.local` is gitignored.

## 5) Run locally (developer)

### Start backend
```bash
npm run dev --workspace @disha/web
```
Backend runs on `http://localhost:3000` (default).

### Build extension
```bash
npm run build --workspace @disha/extension
```
Build output: `apps/extension/dist`

### Load extension in Chrome
1. Open `chrome://extensions`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked**
4. Select: `apps/extension/dist`
5. Open any webpage and click the Disha extension icon to open the side panel

## 6) How to use Disha (user flow)

1. Open a webpage (example: `https://uidai.gov.in/en` or `http://localhost:3000/mock-portal`).
2. Open Disha side panel.
3. Set **Backend origin** to `http://localhost:3000` (or your deployed backend URL).
4. Choose language: **English / हिंदी / বাংলা**.
5. Click **Inspect page**.
   - Disha reads a redacted page snapshot (not raw full HTML) and gives a brief summary of what this page is and what you can do.
6. Give a command by:
   - typing in the text box, or
   - clicking **Ask by voice** (mic permission required)
7. Disha will guide you step-by-step.
   - If a safe click is needed, it highlights the target.
   - **Auto-click safe targets** toggle:
     - OFF (default): Disha asks you to press **Confirm click**
     - ON: Disha may auto-click safe non-sensitive targets
8. For sensitive fields (OTP/Aadhaar/PAN/password/card/CVV/IDs), Disha will guide you but you must enter/fill them yourself.

## 7) How to test

### Quick manual test
1. Run backend + load extension.
2. Open `http://localhost:3000/mock-portal`.
3. Click **Inspect page**.
4. Try: `Check status` (or use voice).
5. Confirm Disha highlights/guides correctly.

### Knowledge-layer test (scripted)
```bash
npm run test --workspace @disha/web -- lib/knowledge/index.test.ts
```
This tests flow-card matching (UIDAI / Sarvam Indus / mock portal / no-match case).

### Useful console logs (for debugging)
- `[disha-debug] snapshot` — what page snapshot Disha captured
- `[disha-intent] classify` — page task vs general query + task id
- `[disha-guidance] ...` — guidance plan / reground / narrate
- `[disha-voice] ...` — STT/TTS/voice events
- `[disha-knowledge] ...` — flow-card selection (backend logs)

## 8) Safety & privacy behavior (important)

- Disha uses a **redacted, capped DOM snapshot** (structured candidates + text digest), not full raw HTML.
- Disha may auto-click only **safe, non-sensitive, visible** targets (and only with your approval setting/confirm flow).
- Disha will **not** type/read/store secrets or sensitive personal fields.
- If Disha is unsure or cannot find the requested element, it should say: **"Hey, I am not able to get it. You may check yourself."**

## 9) Deploy backend (for real use)

`apps/web` uses a custom Node server (`server.ts`) and WebSocket endpoints (best-effort). Deploy it on a Node host that supports a long-running server (Railway/Render/Fly.io/VPS).

### Typical deploy commands
```bash
npm install
npm run build --workspace @disha/web
npm run start --workspace @disha/web
```

Set the same env vars on the host (`SARVAM_API_KEY`, optional model vars).

After deploy, put your deployed backend URL in the extension panel **Backend origin** (use HTTPS in production).

## 10) Publish Chrome extension (Chrome Web Store)

### One-time developer registration
1. Open: https://chrome.google.com/webstore/devconsole/register
2. Sign in with your Google account.
3. Pay the **one-time $5 USD** developer registration fee.
4. Complete publisher account setup.

### Prepare extension package (zip)
1. Build extension:
   ```bash
   npm run build --workspace @disha/extension
   ```
2. Open `apps/extension/dist`
3. Create a ZIP of the **contents of `dist`** (manifest.json should be at ZIP root).
   - Windows (PowerShell example):
   ```powershell
   Compress-Archive -Path apps/extension/dist/* -DestinationPath disha-extension.zip -Force
   ```

### Upload & submit
1. Go to Chrome Web Store Developer Dashboard.
2. Click **New Item** and upload `disha-extension.zip`.
3. Fill listing details (name, description, screenshots, icon, category, privacy info).
4. Submit for review.

Notes:
- Google review/approval depends on Chrome Web Store policies (not guaranteed by code alone).
- Make sure your privacy policy/listing accurately describes microphone/page-access behavior.
- If using a deployed backend, use HTTPS and keep API keys on backend only.

## 11) Troubleshooting

- **No response / plan fails**: check backend is running and Backend origin is correct.
- **Voice not working**: allow microphone permission in browser/site settings.
- **Wrong language transcript**: reselect language in panel and check `[disha-voice] sending STT` / `[disha-stt]` logs.
- **Element not found / wrong click**: click **Inspect page** again, scroll so element is visible, then retry. Share `[disha-debug] snapshot` + `[disha-guidance]` logs.
- **Sensitive field**: Disha will not auto-fill; enter it manually.

## 12) Current limitations

- Disha sees a redacted/capped snapshot (not full raw DOM/HTML).
- Complex/dynamic/cross-origin iframe-heavy pages may be partially visible.
- Realtime WS STT/TTS is best-effort; REST STT/TTS is the stable default.
- Best on known/public/simple flows; complex logged-in apps may need more tuning.


## 13) Trade-offs & future improvements

- **Latency vs reliability:** REST STT/TTS is the default because it is more reliable right now; realtime WS streaming can reduce latency but needs more protocol/stream tuning.
- **Snapshot size vs understanding:** We send a redacted structured snapshot (safer and cheaper) instead of full raw DOM/screenshots. This improves privacy and speed, but can miss context on complex pages.
- **Safety vs automation:** Disha auto-clicks only safe non-sensitive targets (with approval controls) and never fills secrets. This is safer, but some steps remain manual by design.
- **Heuristic grounding vs model-heavy grounding:** Fast local grounding reduces cost/latency, but hard pages may need stronger AX/visual + model-assisted grounding.
- **Future work:** better realtime voice pipeline, lower end-to-end latency (better infra/specs), stronger page understanding (AX/iframe/visual fallback), better interruption/context memory, and broader site-flow coverage. I’ll keep improving the voice-agent experience regardless of outcome.
