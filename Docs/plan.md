# Disha x Sarvam plan (Plan B — full realtime)

> Written 26 Dec 2026 for the Sarvam Year-End Hackathon build.  
> Inputs: Disha codebase (`8451034` local state), uncDoIt review (`https://github.com/AsmaSid11/uncDoIt`), Sarvam docs fetched 26 Dec 2026 (`docs.sarvam.ai`), and the user note: **1,100 Sarvam credits available**.
> 
> Decision: **Plan B selected (no holding back).** Build the full realtime Sarvam voice loop. Keep a minimal REST fallback only for reliability/demo recovery.
> 
> Labels: **[verified]** = checked in code/docs now. **[estimate]** = rough planning math, confirm on dashboard. **[decision]** = chosen.

## 0. Goal

Make Disha the safest, most demo-ready voice guide for Indian government portals:

- User says a task in Hindi/English/Hinglish (and selected Indic languages).
- Disha reads the live page (redacted), finds the right control, highlights it, and speaks one short next step.
- User acts; Disha advances automatically.
- User can interrupt mid-speech; Disha stops and listens.
- Sensitive data is filled only by the user (OTP, Aadhaar, PAN, password, card/CVV, credentials, personal identifiers).
- Disha can perform non-sensitive actions for the user (click controls/buttons, navigate, select options, submit non-sensitive forms) when confidence is high; sensitive fields must still be user-filled.
- Sarvam powers the runtime AI stack (STT + LLM + TTS).

## 1. Sarvam capabilities to use (verified)

| Need | Sarvam product | Verified facts | Use in Disha |
|---|---|---|---|
| Realtime STT | `saaras:v4` WS `wss://api.sarvam.ai/speech-to-text-realtime/ws` | Real `transcript.partial/final`, VAD params in ms, `language_code=auto`, `endpointing=vad|manual`, `keyterms`, `config.update`, ping, structured errors. Odia code is `or-IN` on realtime (`od-IN` elsewhere). | Primary live microphone input + barge-in signal. |
| STT fallback | `saaras:v4` REST `/speech-to-text` | 22 Indic + English, auto language, modes incl. `transcribe/codemix`, `keyterms`. | Push-to-talk/fallback when WS fails. |
| Planner/brain | `sarvam-105b-conversations` via `POST /v1/chat/completions` | OpenAI-style messages, JSON schema/JSON object, tool calling, streaming. Recommended for real-time conversational/voice-agent workloads. | Decide next page action from redacted snapshot; return strict JSON. |
| TTS | `bulbul:v4-flash` REST `/text-to-speech` | 200+ voices, 11 langs, 2500 chars, base64 audio. | Fallback/simple synthesis. |
| Streaming TTS | Bulbul WS `wss://api.sarvam.ai/text-to-speech/ws?model=bulbul:v4-flash` | Persistent connection, `config/text/flush/ping`, audio chunks base64. **No server cancel**; on barge-in stop playback and close socket. | Primary low-latency speech output. |

Auth/pricing [verified]:
- Use `api-subscription-key`; keep key server-side (`SARVAM_API_KEY`) only.
- Exhausted credits => `402`; rate limit => `429`.
- Paygo: STT ₹0.49/min, Bulbul v4 flash ₹2.00/1k chars, 105B chat ₹10/1M input + ₹25/1M output.
- User budget: **1,100 credits** (treat as ~₹1,100 value; confirm in dashboard).

## 2. Current Disha blockers to fix first (verified)

- Redaction/sensitive classification over-matches Aadhaar/PAN/card labels (`apps/extension/src/page/redaction.ts`, `dom.ts`) — can hide real targets.
- Safety classifier over-refuses normal guidance (`packages/shared/src/safety.ts`).
- No auto-advance after user action/page change (`page_state` stored but not acted on).
- Current runtime is Bolna + OpenAI + Soniox (hi/en) + partial Sarvam (`packages/agent-config/*`, `apps/web/app/api/bolna-session/*`).
- Side panel has dev clutter; "Type instead" local-only; fixed Bolna agent id.
- No root README/.env.example/LICENSE; manifest runs on all URLs.

These are fixed before/alongside Plan B; otherwise realtime voice will just fail faster.

## 3. Plan B architecture (chosen)

```text
Browser extension
  mic PCM chunks + page snapshot events + click/page-change events
        |  WSS/HTTPS to Disha backend (no Sarvam key in browser)
        v
Disha backend (Next.js/Node realtime voice service)
  ┌─ STT session (Sarvam WS saaras:v4) ───────────────────────┐
  │  partial/final transcripts + vad.speech_start/end          │
  └──────────────────────────┬─────────────────────────────────┘
                             v
                    Turn/state controller
                (turnId, cancel, dedupe, safety)
                             |
                             v
                    Sarvam 105B-conversations planner
                 (snapshot + goal + step context => JSON)
                             |
                             v
                    Sarvam Bulbul v4-flash WS
                  (text -> audio chunks -> browser)
                             |
                             v
Browser plays audio + highlights target
  ^                      |
  |                      +-- auto-advance on click/page signature change
  +-- barge-in: speech_start => stop local audio + close TTS WS + cancel turn
```

### Design rules

- **Server owns Sarvam keys and sessions.** Extension never talks to Sarvam directly.
- **One active turn at a time per session.** New speech cancels old turn (`turnId`).
- **Snapshot is source of truth.** Planner may only target candidate IDs present in latest snapshot.
- **Safety before action.** Sensitive values are never read/typed/submitted by Disha; user fills them. Disha may execute non-sensitive clicks/actions.
- **Barge-in is physical.** Stop local playback immediately; close Bulbul WS; ignore late planner/TTS events.
- **Fallback is silent but ready.** If realtime WS fails, switch to REST STT/TTS without changing UI contract.

## 4. Realtime turn flow

1. Panel opens voice session (`/api/voice/session` or WS `/voice`).
2. Backend opens Sarvam STT WS (`language_code=auto`, `model=saaras:v4`, `endpointing=vad`, tuned VAD, keyterms).
3. Browser streams mic audio chunks to backend -> forwarded as STT `audio_input`.
4. STT emits `transcript.partial`: UI shows live caption; if assistant is speaking, treat as possible barge-in signal.
5. STT emits `vad.speech_start` while TTS playing: backend sends `interrupt`; browser stops audio and clears queue; backend closes TTS WS and cancels active turn.
6. STT emits `transcript.final`: backend creates new `turnId`, snapshots current page (or uses latest fresh snapshot), runs safety/planner.
7. Planner (105B-conversations, JSON schema) returns:
   ```json
   {"targetId":"e12","confidence":0.91,"action":"click","say":"Check Aadhaar Status पर टैप करें।","lang":"hi-IN","evidence":"link: Check Aadhaar Status","notFound":false}
   ```
8. Backend validates target exists and is visible. If target/action is sensitive data entry, Disha asks user to fill it and does not type it. Non-sensitive actions (including submit/click) may be executed by Disha.
9. Backend opens/uses Bulbul WS, sends `config`, then `text`, then `flush`; streams audio chunks to browser.
10. Browser plays chunks; on click/page signature change sends event; backend plans next step automatically.
11. On `end`/timeout/error, close sockets cleanly and expose reconnect.

## 5. Step-by-step implementation

### Phase 0 — Blockers (must be green first)

1. **Redaction fix.**
   - Redact secret values, not labels. 
   - `isSensitiveField` only for actual inputs/secret fields (password/otp/aadhaar/pan/card/cvv etc.), not normal links.
   - Keep Aadhaar/PAN/card number value masking in text.
   - Tests: "Download Aadhaar" visible; typed Aadhaar/PAN/OTP value redacted.

2. **Safety fix.**
   - Refuse only read/type/share/submit secret intents.
   - Allow locate/check/download/status guidance.
   - Add fixtures from real Hindi/Hinglish/English requests.

3. **Auto-advance foundation.**
   - Content script emits `element_clicked` (for highlighted target) and `page_signature_changed`.
   - Background/panel dedupes by stepId+reason.
   - Advance on blur/Enter for non-sensitive fields; never per keystroke.

4. **Repo hygiene.**
   - Root README, `.env.example`, LICENSE decision.
   - Demo domains only in manifest (or clear demo profile).
   - Clean `npm ci && npm run build` check.

### Phase 1 — Sarvam backend core

5. **Sarvam server client (`apps/web/lib/sarvam.ts`).**
   - Env: `SARVAM_API_KEY`, `SARVAM_API_BASE=https://api.sarvam.ai`.
   - Helpers: STT REST, chat completions, TTS REST, WS URL builders.
   - Timeout, retry (429/5xx), request-id logging, cost counters.

6. **Planner on Sarvam 105B-conversations.**
   - Replace planner provider with Sarvam chat completions.
   - Strict JSON schema response.
   - Prompt constraints: pick existing candidate id only; 1-2 short sentences; no secrets; never auto-fill sensitive fields; non-sensitive actions may be executed.
   - Files: `apps/web/app/api/page-plan/contract.ts`, `reasoner.ts`, `service.ts`.

7. **Voice API routes.**
   - `POST /api/voice/stt` (REST fallback).
   - `POST /api/voice/tts` (REST fallback).
   - `GET/WS /api/voice/stream` (or custom server WS path) for realtime session.

### Phase 2 — Realtime STT

8. **STT WS session manager.**
   - Open Sarvam realtime WS per user session.
   - Config: `model=saaras:v4`, `language_code=auto` (or selected), `endpointing=vad`, `stream_type=fast`.
   - VAD start: `threshold=0.3`, `silence_duration_ms=500-800`, `min_speech_duration_ms=150-250` (tune in tests).
   - Send keyterms: Aadhaar, PAN, OTP, status, download, login, certificate, update, mobile, address.

9. **Audio ingress.**
   - Browser captures mic (16k mono PCM/linear16 chunks, ~100ms).
   - Send to backend WS; backend forwards to Sarvam as `audio_input`.
   - Keepalive ping during silence.

10. **Transcript handling.**
    - On `transcript.partial`: update caption/status.
    - On `transcript.final`: start planning turn.
    - On error/close: log code, reconnect with backoff, fallback to REST.

### Phase 3 — Realtime TTS + barge-in

11. **Bulbul WS output.**
    - On plan ready, open TTS WS (`model=bulbul:v4-flash`, `send_completion_event=true`).
    - Config with mapped `language_code` (hi-IN/en-IN/bn-IN/...), selected speaker, `mp3/wav`, 22050Hz.
    - Send short `say` text, `flush`, stream audio chunks to browser.

12. **Barge-in.**
    - Triggers: STT `vad.speech_start` or final/partial with user speech while assistant speaking.
    - Actions (all required): browser stops playback now; browser clears queued chunks; backend closes TTS WS; backend marks turn cancelled; planner result ignored if stale.
    - Cooldown/debounce to avoid echo false positives.

13. **Playback UX.**
    - States: idle/listening/thinking/speaking/waiting-for-click/interrupted/error.
    - Visible step card + replay + stop.

### Phase 4 — Planner + page loop

14. **Planner contract (strict).**
    - Input: goal, language, latest snapshot, current URL, last step, visible history summary.
    - Output JSON schema: `targetId`, `confidence`, `say`, `lang`, `evidence`, `notFound`, optional `actionType`.
    - Reject unknown targetId/sensitive target/low confidence.

15. **Auto-advance loop.**
    - After highlight spoken, wait for click/page change.
    - On event, fetch fresh snapshot and plan next step with `lastStep=completed`.
    - Deduplicate same signature+step.

16. **Type mode + manual controls.**
    - Type box uses same planner/safety pipeline.
    - Buttons: Start/Stop mic, Replay, Next, Stop.

## 6. Reliability

| Failure | Detection | Recovery |
|---|---|---|
| STT WS drop | close/error/1006/1011 | Reconnect with exponential backoff + jitter; fallback to REST STT. |
| No STT audio timeout | 1008 inactivity | Send ping/audio keepalive; reconnect. |
| Planner bad JSON/unknown id | schema/lookup fail | Safe notFound response; no highlight. |
| TTS WS drop | close/error | Retry once; fallback to REST TTS. |
| Barge-in race | stale turnId/audio seq | Ignore stale chunks/results. |
| Credits exhausted | 402 | Surface clear banner; disable paid calls; keep manual demo mode. |
| Rate limit | 429 | Backoff, retry budgeted. |
| Sensitive data entry request | safety classifier / sensitive field | Disha does not type/read; instructs user to fill. |
| Non-sensitive action request | planner confidence + target validation | Disha may click/submit/select; confirm/log action. |
| Page drift | signature changed | Re-snapshot before planning. |

Observability (redacted): request IDs, WS close codes, STT/planner/TTS latency, turnId, cancel reason, confidence, notFound reason, estimated credits used. No secrets, no form values.

## 7. Testing

### Automated (every change)

- `npm run typecheck`
- `npm run lint`
- `npm run test`
- `npm run build`

Required new tests:
- redaction: visible labels preserved, secret values redacted.
- safety: normal status queries allowed; OTP/Aadhaar/password fill/read refused.
- planner: schema enforcement, unknown targetId rejection, sensitive target rejection.
- turn controller: stale turn drop, barge-in cancel, dedupe.
- WS handlers: reconnect/backoff/402/429 handling.

### Manual realtime (real Sarvam key)

1. Speak Hindi task -> partial transcript appears -> final -> highlight + TTS.
2. Speak Hinglish -> correct action.
3. Interrupt while speaking -> audio stops within ~300-700ms perceived.
4. Click highlighted element -> next step auto-advances.
5. Ask for OTP/Aadhaar entry -> refusal.
6. Kill WS/network blip -> reconnect/fallback.

### 10-run reliability gate

- 10 scripted runs on demo flow.
- Pass target: >=8/10 complete without manual rescue.
- Record: STT ok, plan ok, target ok, TTS ok, auto-advance ok, barge-in ok, latency.

## 8. Credit budget (1,100 credits)

Rough paygo estimate (confirm dashboard): STT ₹0.49/min, TTS ₹2/1k chars, 105B ₹10/1M input + ₹25/1M output.

| Scenario | Estimate |
|---|---:|
| 200 realtime voice turns (10s avg STT) | ~₹16 STT |
| 200 planner calls (2k in / 150 out) | ~₹5.5 LLM |
| 200 TTS replies (120 chars avg) | ~₹48 TTS |
| Debug/retries (x2) | ~₹139 |
| **Total** | **~₹209** |

1,100 credits are enough. Guardrails: short replies, max_tokens cap, cache repeated demo TTS, no idle open mics, stop sessions on panel close.

## 9. Demo script (Plan B)

1. Open portal + Disha panel (readiness green).
2. Say: "Mujhe Aadhaar update status check karna hai."
3. Live caption appears; Disha highlights correct control and speaks.
4. User clicks; Disha auto-advances to next step.
5. Interrupt with "ruko" mid-speech; Disha stops and listens.
6. Ask "OTP bata do?"; Disha refuses safely.
7. Close with: Sarvam STT + Sarvam 105B + Sarvam Bulbul, all in real time.

## 10. Definition of done

- Realtime STT partials/finals working.
- Realtime/streamed TTS speaking.
- Barge-in cancels audio and stale turns.
- Auto-advance works after user action.
- Planner uses Sarvam 105B-conversations with strict JSON.
- Safety + redaction block secret leakage but allow normal guidance.
- >=8/10 reliability runs pass on demo flow.
- README/video clearly show Plan B Sarvam-native flow.
