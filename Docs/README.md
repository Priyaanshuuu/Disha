# Docs

## Current docs

| File | Purpose |
|---|---|
| `plan.md` | **Plan B (selected):** realtime Sarvam execution plan (Saaras STT + Sarvam 105B-conversations + Bulbul TTS), action policy, budget, reliability/testing. |
| `step-step.md` | Approval-gated implementation checklist (one step at a time, test/run/report, wait for approval). |
| `10-sarvam-submission-gap-analysis.md` | Gap analysis vs uncDoIt and Sarvam-submission packaging checklist. |

## Current runtime (implemented)

- **Planner:** Sarvam `sarvam-105b-conversations` via web backend (`/api/page-plan`).
- **STT:** REST `/api/voice/stt` (default/reliable). Realtime WS `/ws/voice-stt` exists as best-effort.
- **TTS:** REST `/api/voice/tts` (default/reliable). Realtime WS `/ws/voice-tts` exists as best-effort.
- **Grounding:** live DOM snapshot (redacted, capped) + knowledge flow cards (`packages/agent-config/flows`, selected in web planner).
- **Action policy:** Disha can highlight and execute validated non-sensitive actions (click/select/navigate/submit non-sensitive). Sensitive fields (OTP/Aadhaar/PAN/password/card/CVV/IDs) are user-filled only.

## Quick run (demo)

1. Set `apps/web/.env.local`:
   - `SARVAM_API_KEY=...`
   - optional: `SARVAM_CHAT_MODEL`, `SARVAM_STT_MODEL`, `SARVAM_TTS_MODEL`, `SARVAM_TTS_VOICE`
2. Start web backend:
   ```powershell
   npm run dev --workspace @disha/web
   ```
3. Build/load extension (`apps/extension/dist`) as unpacked extension in Chrome.
4. Open `http://localhost:3000/mock-portal` (or a public govt page like `https://uidai.gov.in/en`).
5. Open Disha side panel, set backend origin to `http://localhost:3000`, use **Ask by voice** or type.

## Known limits

- Disha does **not** receive full raw DOM/HTML; it receives a redacted snapshot (candidates + extracted text, size-capped). Complex/dynamic pages can be missed.
- Realtime Sarvam WS STT/TTS is not the default path yet (protocol/streaming tuning needed). REST STT/TTS is the stable demo path.
- Works best on known/simple/public flows; not guaranteed on complex logged-in apps (e.g. Gmail).
- Disha will not auto-fill/read secrets or submit sensitive flows.

## Planner payload (new optional fields)
-  + '' + userIntent + '' + : { rawQuery, actionTag? } - explicit user command.
-  + '' + site + '' + : { name, match, knownFlows? } - matched site adapter (small registry).
-  + '' + low + '' + : detected flow or null.
- Sensitive fields remain redacted; values are not included in snapshots/logs.
