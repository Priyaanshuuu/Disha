# Disha Plan B â€” step-by-step execution (Sarvam realtime)

> Purpose: execute **Plan B** from `Docs/plan.md` in small, approved increments.
> Rule: **one step at a time**. Do not start the next step until the current step is implemented, tested, reported with evidence, and explicitly approved by the user.

## Status (as of 2026-12-28)

- Step 0-8: approved/completed.
- Step 9: approved (REST STT/TTS default; realtime WS code present but best-effort).
- Step 10: approved (Bolna runtime path removed/stubbed; Sarvam runtime active).
- Step 11: approved (knowledge flow cards + auto flow-card grounding added).
- Step 12: approved (logging/safe planner fallback hardening).
- Step 13: in progress (docs/demo packaging).

## Working protocol (applies to every step)

1. **Analyze** the step: confirm files, current behavior, and risks.
2. **Implement** only that step (no opportunistic refactors).
3. **Test/run** the required commands for that step. If a command cannot run, mark it **BLOCKED** with the exact error/output.
4. **Report evidence**: files changed, commands run, pass/fail counts, what remains unverified.
5. **Ask for approval**: give a short manual check. Wait for `approved`.
6. **Commit only after approval** (unless user asks otherwise).

## Global guardrails

- Keep Sarvam key server-side only (`SARVAM_API_KEY` in env, never in extension/client bundle/logs).
- Never read/type/submit sensitive data: OTP, Aadhaar, PAN, password, card/CVV, credentials, personal IDs. User fills all sensitive fields.
- Disha may execute non-sensitive actions (click/select/navigate/submit non-sensitive forms) after target validation and with clear logging/confirmation where appropriate.
- Redact secret values before logs/snapshots/model prompts; do not erase useful page labels.
- Snapshot is source of truth; planner may only target IDs present in the latest snapshot.
- No live claim without evidence (no "works" unless tested).

## Prebuilt vs migrate

Already present (reuse): page snapshot/redaction pipeline, bridge hub/runtime, page-plan reasoner/service, shared zod schemas, safety classifier, telemetry, extension shell/panel, mock portal, tests.

Needs migration for Plan B:
- Bolna session mint / Bolna agent config / Bolna Web Call path -> Sarvam STT + Sarvam 105B-conversations + Sarvam Bulbul TTS.
- Bolna-specific voice assumptions in panel/voice layer -> Disha voice session state machine.
- "Type instead" local-only UI -> real backend plan/voice path.
- Static page guidance -> realtime turn loop + auto-advance + barge-in.

## Baseline commands (run when relevant)

From repo root (`C:\Users\Priyanshu Sinha\Desktop\Disha`):

```powershell
npm run typecheck
npm run lint
npm run test
npm run build
```

Targeted commands (preferred during a step):

```powershell
npm run test --workspace @disha/shared
npm run test --workspace @disha/web
npm run test --workspace @disha/extension
npm run test --workspace @disha/agent-config
npm run scan:client-bundle --workspace @disha/web
npm run scan:trace-log --workspace @disha/web
npm run scan:safety --workspace @disha/web
npm run scan:demo --workspace @disha/web
```

---

## Step 0 â€” Baseline audit + branch/setup

**Goal:** confirm current baseline before migration.

**Work:**
- Read current status: git status/log, key Bolna/Sarvam touchpoints, failing assumptions.
- Confirm env template needs (`SARVAM_API_KEY`, model names, demo backend URL).
- Capture baseline test/build status.

**Files (expected):** none required; optional notes only if requested.

**Run:**
```powershell
git status --short
npm run typecheck
npm run test
npm run build
```

**Pass criteria:**
- Baseline is known (pass/fail recorded with exact failing tests if any).
- No code changes yet.

**Manual check:** review baseline report.

**Approval gate:** "Step 0 approved".

---

## Step 1 â€” Fix redaction (labels visible, secrets redacted)

**Goal:** normal page labels like "Download Aadhaar"/"Check Aadhaar Status" remain usable; secret values are redacted.

**Work:**
- Change redaction to remove/mask secret values, not whole useful labels.
- Make sensitive-field classification apply to real secret inputs/fields (password/OTP/Aadhaar/PAN/card/CVV), not ordinary links/buttons.
- Keep Aadhaar/PAN/card number masking in text.
- Preserve snapshot candidate usefulness for planner.

**Files (likely):**
- `apps/extension/src/page/redaction.ts`
- `apps/extension/src/page/dom.ts`
- `apps/extension/src/page/build-snapshot.ts` (only if needed)
- `apps/extension/src/page/redaction.test.ts`
- `apps/extension/src/page/dom.test.ts` / fixture tests as needed

**Run:**
```powershell
npm run test --workspace @disha/extension
npm run typecheck
```

**Pass criteria:**
- Tests prove visible Aadhaar/PAN/status labels remain in candidates/text where appropriate.
- Tests prove secret values are redacted/masked.
- No sensitive input value leaks into snapshot text/name.

**Manual check:** open mock portal / fixture page and confirm target labels are readable.

**Approval gate:** "Step 1 approved".

---

## Step 2 â€” Fix safety over-refusal + action policy

**Goal:** allow normal guidance and non-sensitive actions; block sensitive data entry/reading only.

**Work:**
- Tighten classifier to intent = read/type/share/solve secret/sensitive-field value.
- Do not refuse plain locate/check/download/status/help requests.
- Allow non-sensitive actions (click/select/navigate/submit) via planner action mode; require target validation.
- Never auto-fill sensitive fields; prompt user to fill them.
- Keep deterministic refusal text for sensitive-data requests.
- Ensure page-plan service blocks sensitive target IDs for auto-fill/auto-read.

**Files (likely):**
- `packages/shared/src/safety.ts`
- `packages/shared/src/safety.test.ts`
- `apps/web/app/api/page-plan/service.ts` (only if needed)
- `apps/web/tests/page-plan.test.ts`

**Run:**
```powershell
npm run test --workspace @disha/shared
npm run test --workspace @disha/web
npm run typecheck
```

**Pass criteria:**
- "Mujhe Aadhaar status dekhna hai" / "PAN Aadhaar link status" style queries are guided.
- "Mera Aadhaar number bhar do" / "OTP batao" / "password type karo" are refused for auto-fill/read (user must fill).
- Non-sensitive click/submit actions can be planned/executed.
- Sensitive live candidate still cannot be auto-filled.

**Manual check:** try 3 benign + 3 refusal prompts through page-plan tests/route.

**Approval gate:** "Step 2 approved".

---

## Step 3 â€” Add Sarvam server config + client wrapper

**Goal:** one server-side Sarvam integration layer for STT/LLM/TTS.

**Work:**
- Add env config: `SARVAM_API_KEY`, optional base/model/voice defaults.
- Create Sarvam client wrapper with timeout, 402/429/5xx handling, request-id logging, redaction.
- Add model/constants: `saaras:v4`, `sarvam-105b-conversations`, `bulbul:v4-flash`.
- Add cost/usage estimator hooks (chars/tokens/audio seconds).

**Files (likely):**
- `apps/web/lib/sarvam.ts` (new)
- `apps/web/lib/env.ts` or existing config location (new/fit repo style)
- `apps/web/tests/*sarvam*.test.ts` (new)
- `.env.example` (new at root)

**Run:**
```powershell
npm run test --workspace @disha/web
npm run typecheck
npm run scan:client-bundle --workspace @disha/web
```

**Pass criteria:**
- No Sarvam key reference in extension/client bundle.
- Wrapper handles 402/429/5xx cleanly.
- Unit tests cover request shape/auth header selection.

**Manual check:** missing-key error is clear and safe.

**Approval gate:** "Step 3 approved".

---

## Step 4 â€” Migrate planner to Sarvam 105B-conversations

**Goal:** page planning uses Sarvam, not OpenAI endpoint.

**Work:**
- Replace reasoner provider call with Sarvam chat completions.
- Use strict JSON schema/object response.
- Keep existing safety, stale-turn, target-exists, sensitive-target rejection.
- Keep fallback `notFound` on invalid model output.

**Files (likely):**
- `apps/web/app/api/page-plan/contract.ts`
- `apps/web/app/api/page-plan/reasoner.ts`
- `apps/web/app/api/page-plan/service.ts`
- `apps/web/app/api/page-plan/route.ts` (if response fields change)
- `apps/web/tests/page-plan.test.ts`

**Run:**
```powershell
npm run test --workspace @disha/web
npm run typecheck
```

**Live smoke (only if key available):**
```powershell
# run web server and hit page-plan with a fixture snapshot
npm run dev --workspace @disha/web
```

**Pass criteria:**
- Planner returns valid schema with real snapshot target.
- Unknown targetId / sensitive target / invalid JSON => safe notFound/refusal.
- No OpenAI-specific requirement remains for planner path.

**Manual check:** one real Sarvam planner call on mock snapshot.

**Approval gate:** "Step 4 approved".

---

## Step 5 â€” Add Sarvam STT/TTS REST fallback routes

**Goal:** reliable non-realtime voice endpoints before WS complexity.

**Work:**
- Add `POST /api/voice/stt` (multipart audio -> Sarvam `saaras:v4`).
- Add `POST /api/voice/tts` (text+lang -> Bulbul `v4-flash` audio).
- Add language mapping and Odia code note (`or-IN` realtime WS, `od-IN` REST/TTS as applicable).
- Add keyterms for govt-portal words.

**Files (likely):**
- `apps/web/app/api/voice/stt/route.ts` (new)
- `apps/web/app/api/voice/tts/route.ts` (new)
- `apps/web/lib/sarvam.ts`
- `apps/web/tests/*voice*.test.ts`

**Run:**
```powershell
npm run test --workspace @disha/web
npm run typecheck
```

**Live smoke (key required):**
- Send small sample audio to STT.
- Send short Hindi/English text to TTS and confirm audio plays.

**Pass criteria:**
- STT returns transcript + language.
- TTS returns playable audio.
- Errors map to safe 4xx/5xx/402/429 responses.

**Manual check:** play one TTS output locally.

**Approval gate:** "Step 5 approved".

---

## Step 6 â€” Panel voice session (REST path, end-to-end)

**Goal:** user can speak/type -> Disha plans -> Disha speaks/highlights/acts using Sarvam REST path.

**Work:**
- Replace Bolna call-start dependency with Disha voice session flow.
- Push-to-talk recording in panel; send audio to `/api/voice/stt`.
- Send transcript + snapshot to page-plan; speak result via `/api/voice/tts`.
- Add action executor for non-sensitive targets: click/select/navigate/submit (validated target only). 
- For sensitive fields, never type; highlight and instruct user to fill manually.
- Wire "Type instead" to same plan pipeline.
- Keep UI states simple: idle/listening/thinking/speaking/acting/waiting/error.

**Files (likely):**
- `apps/extension/src/side-panel/App.tsx`
- `apps/extension/src/voice/*` (replace/refactor)
- `apps/extension/src/shell/*` (message wiring)
- `apps/extension/src/page/*` (action executor)
- `apps/web/app/api/page/*` (only if needed)
- tests in extension/web.

**Run:**
```powershell
npm run test --workspace @disha/extension
npm run test --workspace @disha/web
npm run typecheck
```

**Manual check:** on mock portal, typed/spoken request can highlight and execute a non-sensitive click; sensitive input is only highlighted/instructed.

**Approval gate:** "Step 6 approved".

---

## Step 7 â€” Auto-advance + action loop

**Goal:** after Disha executes a non-sensitive action (or user completes a required sensitive step), Disha moves to next step automatically.

**Work:**
- Detect action-executed, highlighted element click, and page signature change.
- Dedupe by `sessionId + stepId + reason`.
- On advance trigger: fetch fresh snapshot -> plan next step -> speak/highlight/act.
- Input rule: sensitive fields are user-filled; advance on blur/Enter when non-empty, never per keystroke.
- Non-sensitive buttons/links/submits can be auto-clicked by Disha when validated.
- Keep manual Next/Replay/Stop controls.

**Files (likely):**
- `apps/extension/src/page/change-detection.ts`
- `apps/extension/src/shell/content.ts`
- `apps/extension/src/shell/background.ts`
- `apps/extension/src/side-panel/App.tsx`
- related tests.

**Run:**
```powershell
npm run test --workspace @disha/extension
npm run typecheck
```

**Manual check:** on mock portal, Disha clicks a non-sensitive control and automatically advances; for a sensitive input it waits for user.

**Approval gate:** "Step 7 approved".

---

## Step 8 â€” Realtime STT WS (Plan B core)

**Goal:** live partial/final transcripts from Sarvam realtime STT.

**Work:**
- Backend WS session manager to Sarvam `speech-to-text-realtime/ws`.
- Browser mic capture -> 16k mono PCM chunks (~100ms) -> backend -> Sarvam `audio_input`.
- Handle `transcript.partial`, `transcript.final`, VAD events, errors, 1008 keepalive.
- Reconnect/backoff; fallback to REST STT.

**Files (likely):**
- `apps/web/server.ts` or dedicated voice WS module
- `apps/web/lib/voice-session.ts` (new)
- `apps/extension/src/voice/*`
- tests.

**Run:**
```powershell
npm run test --workspace @disha/web
npm run test --workspace @disha/extension
npm run typecheck
```

**Manual check:** speak and see partial captions updating live.

**Approval gate:** "Step 8 approved".

---

## Step 9 â€” Realtime TTS WS + barge-in

**Goal:** streamed speech output with real interruption.

**Work:**
- Bulbul WS TTS (`send_completion_event=true`), config/text/flush flow.
- Stream audio chunks to browser playback queue.
- Barge-in on `vad.speech_start` or user speech while speaking:
  - stop playback immediately
  - clear queued audio
  - close TTS WS
  - cancel active turn (`turnId`)
  - ignore stale results
- Add echo/debounce guard.

**Files (likely):**
- `apps/web/lib/voice-session.ts`
- `apps/extension/src/voice/*`
- `apps/extension/src/side-panel/App.tsx`
- tests for turn cancellation.

**Run:**
```powershell
npm run test --workspace @disha/web
npm run test --workspace @disha/extension
npm run typecheck
```

**Manual check:** interrupt mid-sentence ("ruko/stop") and confirm audio stops quickly and new request is heard.

**Approval gate:** "Step 9 approved".

---

## Step 10 â€” Remove Bolna path / clean runtime

**Goal:** Sarvam is the real runtime path; Bolna code is removed or fully gated.

**Work:**
- Remove/disable Bolna session routes, agent-config runtime dependency, Bolna env/docs from active path.
- Update panel labels/copy from Bolna to Sarvam/Disha voice session.
- Remove dev clutter from default UI (keep debug behind toggle).
- Update env example and docs.

**Files (likely):**
- `apps/web/app/api/bolna-session/*` (remove/gate)
- `packages/agent-config/*` (retire or archive if unused)
- `apps/extension/src/side-panel/App.tsx`
- `README`/Docs/env files

**Run:**
```powershell
npm run typecheck
npm run test
npm run build
npm run scan:client-bundle --workspace @disha/web
```

**Pass criteria:**
- No active runtime dependency on Bolna.
- No secret leaks in bundle.

**Manual check:** full demo works with only Sarvam env configured.

**Approval gate:** "Step 10 approved".

---

## Step 11 â€” Knowledge layer & flow grounding

**Goal:** Dishaâ€™s next-step guidance comes from trusted task knowledge, then maps to the live page.

**Work:**
- Add curated **flow cards** for 2-3 approved flows (domain/URL patterns, task, ordered steps, target hints, sensitive checkpoints).
- Add a small **knowledge service**: `intent + page URL/title (+ language) -> relevant flow steps/snippets`.
- Retrieval priority: flow cards / trusted official docs first; optional YouTube transcript only for explanation (never for execution).
- Pass retrieved step context into `/api/page-plan`; planner still selects the real DOM target from the live snapshot.
- Keep panel flow: inspect -> "What do you want?" -> voice/text -> knowledge + plan -> highlight/action/speak.
- Add source/confidence trace logs (what knowledge was used, why).

**Files (likely):**
- `packages/agent-config/flows/*` (new/updated flow cards)
- `apps/web/lib/knowledge/*` (new)
- `apps/web/app/api/page-plan/*`
- `apps/web/lib/session-grounding.ts` (or replacement)
- `apps/extension/src/side-panel/App.tsx` (only if UI/copy needed)
- tests in web/extension.

**Run:**
```powershell
npm run test --workspace @disha/web
npm run test --workspace @disha/extension
npm run typecheck
```

**Pass criteria:**
- For supported flows, Disha returns grounded next-step guidance (not guess-only).
- Planner still validates against live snapshot before highlight/click.
- On unknown pages, system falls back safely to snapshot-only guidance.

**Manual check:** ask for a supported flow and confirm the suggested step matches the flow card + visible page target.

**Approval gate:** "Step 11 approved".

---

## Step 12 â€” Reliability hardening

**Goal:** demo survives common failures.

**Work:**
- Handle 402/429/5xx with user-safe messages and retries/backoff.
- Reconnect WS on close codes (1006/1011/1008) with jitter.
- Add credit/cost counters and request-id logging.
- Ensure stale turn/audio drops are deterministic.
- Add fallback to REST STT/TTS when WS unavailable.

**Files (likely):**
- `apps/web/lib/sarvam.ts`
- `apps/web/lib/voice-session.ts`
- `apps/extension/src/voice/*`
- telemetry/log tests.

**Run:**
```powershell
npm run test
npm run typecheck
npm run build
npm run scan:trace-log --workspace @disha/web
npm run scan:safety --workspace @disha/web
```

**Manual check:** force network interruption and confirm recovery/fallback.

**Approval gate:** "Step 12 approved".
---

## Step 13 â€” Final demo, docs, and evidence

**Goal:** submission-ready package.

**Work:**
- Root `README.md` with Sarvam stack, setup, demo video, language table, safety boundaries.
- Update `Docs/plan.md` status and create demo script/evidence notes.
- Record 10-run reliability sheet (>=8/10 target).
- Record final 2-min demo video.

**Run:**
```powershell
npm run typecheck
npm run lint
npm run test
npm run build
npm run scan:client-bundle --workspace @disha/web
npm run scan:trace-log --workspace @disha/web
npm run scan:safety --workspace @disha/web
npm run scan:demo --workspace @disha/web
```

**Pass criteria:**
- All required checks pass.
- 10-run sheet and video evidence exist.
- README clearly states: Sarvam Saaras STT + Sarvam 105B-conversations + Bulbul v4-flash TTS.

**Manual check:** full cold-start demo twice.

**Approval gate:** "Step 13 approved - ready to submit".

---

## Step report template (use after every step)

```md
## Step N report
- Status: done / blocked / partial
- Changes:
  - <file>
- Commands run:
  - `<command>` -> pass/fail (key result)
- Evidence:
  - <test counts / logs / screenshot note>
- Not verified:
  - <remaining risk>
- Manual check for approval:
  - <what user should do>
```

