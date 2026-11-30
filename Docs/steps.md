# Steps — how we build Disha, one step at a time

> Added 29 Nov 2026. This is the **execution protocol** for the Bolna-based architecture in `README.md` and `Docs/02`–`Docs/09`.
> Read this file before any implementation. It overrides the old "follow milestones in one go" instruction in `06-build-plan.md`.

## 0. The rule you asked for

**No step is skipped and the next step starts only after you approve the current one.**

For every numbered step:

```text
I analyze the step
  → I implement only that step
  → I validate it with real checks/tests
  → I report evidence, risks and blockers
  → YOU say "approved"
  → only then we move to the next step
```

If validation cannot be run, I must mark the step **BLOCKED** and ask you. I must not say "done" on assumption.

## 1. What you should say

To start or advance one step, say exactly:

> **start step 1**

or

> **start step 4**

After I report a step, say:

> **approved**

or, if it is not acceptable:

> **fix step 4: [what is wrong]**

Other useful commands:

| You say | Meaning |
|---|---|
| `status` | Show the current step, what is done, and what is next |
| `validate step 4` | Re-run validation only; do not change code |
| `blocked step 4` | Mark it blocked and record why |
| `skip step 4` | Only if you explicitly accept the risk; record it |
| `go back to step 4` | Reopen an approved step for fixes |
| `update docs only` | Change documentation, no application code |
| `approved` | Approve the step I just reported; then wait for `start step N` |

Important: saying `approved` means the current step is accepted. It does **not** automatically start the next one. I will wait for `start step N`.

## 2. Validation ladder

Every step must state which of these were actually run:

1. **Static**: `tsc --noEmit`, ESLint, manifest/schema validation.
2. **Unit**: Vitest tests for pure TS logic (redaction, schemas, config, language matrix).
3. **Integration**: API routes, WS bridge, mocked Bolna functions; real HTTP calls where possible.
4. **Browser/extension**: load unpacked extension, side panel opens, content script works on a test page.
5. **Live call**: Bolna Web Call with real mic; interruption and provider tests.

Evidence must be concrete: command name, pass/fail, and the exact manual observation. A green "looks right" is not validation.

## 3. Ordered steps

### Phase A — Foundations

#### Step 1 — Repository and package skeleton
- [ ] Turbo/npm workspace with `apps/extension`, `apps/web`, `packages/shared`, `packages/agent-config`.
- [ ] TypeScript strict mode in every package; shared tsconfig.
- [ ] Basic lint/test/typecheck scripts at root.
- **Validate**: root `typecheck`, `lint`, `test` all pass on empty skeleton.
- **Approval gate**: you approve before any feature code.

#### Step 2 — Shared contracts and language matrix
- [x] zod schemas: `Snapshot`, `ElementCandidate`, `PlanResult`, bridge messages, Bolna config shape.
- [x] `language.ts`: provider capability table (Soniox, Sarvam, Bulbul, other Bolna providers).
- [x] Golden fixtures for one redacted snapshot and one Hinglish transcript.
- **Validate**: schema unit tests + fixture round-trip.

#### Step 3 — Typed Bolna config generator
- [x] Generate/validate Bolna agent JSON from TS (front LLM, transcriber, synthesizer, engine, custom functions).
- [x] Never store a Bolna API key in the extension or repo.
- [x] Apply the exact Bolna create/update API fields already checked in docs; unauthenticated POST, live voice catalog, and authenticated create/delete all verified `[verified live]`.
- **Validate**: generated config passes zod; a dry-run against Bolna API fails only on auth if key absent; no secret scanned in extension files.

### Phase B — Page layer

#### Step 4 — Content script: snapshot + redaction
- [x] Candidate ranking, `data-disha-id`, compact snapshot ≤15 KiB.
- [x] Password/OTP/Aadhaar/PAN fields never enter the snapshot.
- [x] DOM signature change detection.
- **Validate**: unit tests on redaction + browser test on a local fixture page; grep snapshot log for sensitive values.
- **Evidence (29 Nov 2026)**: `typecheck` 4/4, `lint` 4/4, `test` 4/4 (`@disha/extension` 15/15). Browser fixture produced 15 ranked candidates, 2,961 bytes, `truncated: false`, `leaks: []`, shadow + same-origin frame candidates present, and a heading mutation changed the signature `4e300cc1 → 3e7fe840` in 183 ms.

#### Step 5 — Highlight overlay + scroll + tooltip
- [x] Shadow DOM overlay, stable highlight, tooltip in Hindi/English.
- [x] Harmless scroll only; no click/autofill/submission.
- **Validate**: browser test at three viewport sizes; overlay survives minor DOM changes.
- **Evidence (29 Nov 2026)**: `typecheck` 4/4, `lint` 4/4, `test` 4/4 (`@disha/extension` 22/22). Browser harness at 1200×800, 768×900 and 390×844: ring alignment `dx/dy/dw/dh = 0` before and after a 46.4 px DOM shift; Hindi and English tooltips verified; shadow-only host `aria-hidden=true`; clicks `0`, submissions `0`, input value unchanged; console errors `0`.

#### Step 6 — Chrome MV3 shell and side panel UI
- [x] Right-docked side panel, background worker, React UI shell.
- [x] States: idle, listening, thinking, speaking, error, text-only.
- [x] Mic consent and type-instead fallback visible.
- **Validate**: load unpacked; panel opens; state transitions render on button clicks; no console errors.
- **Evidence (29 Nov 2026)**: `typecheck` 4/4, `lint` 4/4, `test` 4/4 (`@disha/extension` 34/34). `npm run build --workspace @disha/extension` produced `background.js`, `content.js`, `side-panel.js`, `manifest.json` and `side-panel.html`. Branded Chrome 158 blocks `--load-extension`, so the unpacked bundle was loaded with CDP `Extensions.loadUnpacked` (`pkpafnfhcleobpbmffhchkpbmmidomie`, enabled) and the toolbar click was simulated with `Extensions.triggerAction`, which opened the `side-panel.html` target. Browser check: all six state buttons rendered their matching `data-state` and copy; mic button was disabled before consent and moved to `listening` after consent; typed fallback showed the submitted text and `text-only`; `Inspect page` relayed through the worker to the content script and returned `4 candidates · 875 bytes` with state `speaking` and no notice. Console/exception errors: panel `0`, page `0`, worker `0`. No `.env` files or secret literals in `apps/extension`; no Python source files in the repo.

### Phase C — Bridge and reasoning

#### Step 7 — Next.js app + session mint route
- [x] `/api/bolna-session`: server-side Bolna key, short-lived single-use session, `userData` includes `disha_session_id`.
- [x] No key in client bundle.
- **Validate**: integration test with a mocked Bolna mint response; bundle scan for key names.
- **Evidence (29 Nov 2026)**: `typecheck` 4/4, `lint` 4/4, `test` 4/4 (`@disha/web` 6/6), `build` 2/2 buildable packages. `POST /api/bolna-session` is emitted as a dynamic server route; it zod-validates `{ user_data: { disha_session_id } }`, reads `BOLNA_API_KEY` / `BOLNA_AGENT_ID` only in the handler, forwards `{ agent_id, user_data }` to `https://api.bolna.ai/web-call/session` with `cache: no-store`, validates the returned SDK session (`expires_in <= 120`) and replies with `Cache-Control: no-store`. Integration tests mock the mint response and verify authorization header, `disha_session_id` forwarding, 400/500/429/502 paths, and that upstream error details and credentials are never returned. A production build with fake `bn-step7-canary-*` env values passed `npm run scan:client-bundle --workspace @disha/web`: 11 client files scanned, 4 patterns checked, 0 leaks. Next 16 `cacheComponents` rejects `dynamic`/`runtime` segment config, so those exports were removed in line with the installed migration guide; the route remains request-time dynamic.

#### Step 8 — WebSocket bridge hub
- [x] `disha_session_id` registration, per-panel routing, `turnId`, timeouts, reconnect.
- [x] Methods from `03`: `page_snapshot`, `page_highlight`, `page_scroll`, `page_describe`, `page_state`.
- **Validate**: two-client routing test; stale `turnId` ignored; disconnect/reconnect test.
- **Evidence (29 Nov 2026)**: `typecheck` 4/4, `lint` 4/4, `test` 4/4 (`@disha/web` 11/11: 6 session + 5 hub), `build` 2/2 buildable packages. Installed Next 16 docs state Route Handlers cannot host long-lived WebSockets, so `apps/web/server.ts` uses the documented custom-server pattern: `next({ httpServer })` still serves all App Router routes and `ws` owns only `/bridge`. The typed hub (`lib/bridge-hub.ts`, zod protocol in `lib/bridge-protocol.ts`) registers one panel per `disha_session_id`, routes zod-validated `page_snapshot`, `page_highlight`, `page_scroll`, `page_describe` and `page_state` calls, stores/acks panel `page_state` events, drops stale `turnId` responses, fails in-flight work on panel disconnect, and times out unanswered calls after 3 s. Five deterministic hub tests passed. A real production custom server on port 3100 passed a three-client WebSocket smoke test: `disha-a` and `disha-b` isolation, successful routed responses, stale-turn rejection, late stale response ignored, `PANEL_DISCONNECTED` notice, and successful routing after reconnect; server stderr was empty. A canary build and client-bundle scan were clean: 11 files, 4 patterns, 0 leaks.

#### Step 9 — Strong reasoner `/api/page-plan`
- [x] Reads redacted snapshot + approved flow card; zod-validated `PlanResult`.
- [x] Only front LLM speaks; reasoner returns JSON only.
- [x] Signature cache; low-confidence honest not-found.
- **Validate**: fixture tests for target found, unknown target, ambiguity, drift; latency measured.
- **Evidence (29 Nov 2026)**: `typecheck` 4/4, `lint` 4/4, `test` 4/4 (`@disha/web` 20/20: 6 session + 5 hub + 9 page-plan), `build` 2/2. `apps/web/app/api/page-plan/route.ts` accepts the shared `PagePlanRequestSchema` plus a route-level optional `hint`, calls one server-only OpenAI-compatible chat-completions reasoner, and returns `PlanResult` directly with `Cache-Control: no-store`, `Server-Timing`, `X-Disha-Plan-Cache` and `X-Disha-Plan-Reason`; Next 16 lists `/api/page-plan` as dynamic (`ƒ`). The provider is configured by `PAGE_PLAN_API_KEY` and `PAGE_PLAN_MODEL`, with optional `PAGE_PLAN_ENDPOINT` (default `https://api.openai.com/v1/chat/completions`); no key is in the extension, repo or client bundle. The prompt demands JSON only, the provider reply is zod-parsed, the echoed `turnId` must match, and `targetId` must exist as a visible interactive candidate in the fresh redacted snapshot. Confidence `<0.7`, unknown/drifted targets, malformed model JSON, upstream failure and missing config all become an honest `notFound` plan with one clarifying question; the strong reasoner emits no audio, so only the front LLM speaks. A bounded 5-minute/256-entry in-process cache is keyed by `(url, signature, intent)` and rewrites `turnId` on a hit; only verified successful plans are cached. Nine deterministic fixture tests passed: target found, unknown target, ambiguity, drift, cache with new `turnId`, latency, malformed request, upstream failure and missing config. In the full run, measured route latency was **cold 68.7 ms, cached 1.7 ms** with a 60 ms injected stub-provider delay; this is route/cache overhead, not a live provider benchmark. Client bundle scan was clean: 11 files, 5 patterns, 0 leaks; no `.env*` files in `apps/web`; no Python source files in the repo.

#### Step 10 — Bolna custom functions wired to Next.js
- [x] `page_plan`, `page_snapshot`, `page_highlight`, `page_scroll`, `page_describe` URLs and schemas.
- [x] `pre_call_message` ack configured on `page_plan`.
- **Validate**: invoke each custom function with a stubbed panel; confirm bridge response and timeout behaviour.
- **Evidence (29 Nov 2026)**: `typecheck` 4/4, `lint` 4/4, `test` 4/4 (`@disha/web` 28/28: 9 page-plan + 8 page-functions + 6 session + 5 hub; `@disha/agent-config` 12/12), `build` 2/2. `buildDishaAgentConfig` now emits five POST custom functions with matching `api_tools.tools` / `tools_params`: `page_plan` → `/api/page/plan`, `page_snapshot` → `/api/page/snapshot`, `page_highlight` → `/api/page/highlight`, `page_scroll` → `/api/page/scroll`, `page_describe` → `/api/page/describe`. Next 16 lists all five as dynamic (`ƒ`). `{{disha_session_id}}` is defined in the system prompt so Bolna auto-substitutes it; `turn_id` is optional because Bolna cannot mint a fresh per-turn value, and each route generates a `turn-…` id when it is missing, empty or left as `%(turn_id)s`. `page_plan` has a language-matched `pre_call_message` ("एक सेकंड, मैं पेज देख रहा हूँ…" / "One moment, let me look at the page."), fetches a fresh redacted snapshot through the hub, calls the Step 9 reasoner, and returns `PlanResult` directly; a snapshot timeout or error becomes an honest not-found plan with `X-Disha-Plan-Reason: snapshot-unavailable`. Eight deterministic route tests invoked every function with a stubbed panel, checked the exact camelCase bridge request and zod-validated bridge response, verified panel timeout and not-found degradation, and verified generated turn ids. A real production-server smoke test connected a WebSocket panel, POSTed `/api/page/scroll`, matched the live `bridge_request`, and received HTTP 200 with the same request/response and `Cache-Control: no-store`. Client bundle scan remained clean: 11 files, 5 patterns, 0 leaks; no secret or token is embedded in the generated agent config or extension.

### Phase D — Voice loop

#### Step 11 — Bolna Web Call client in side panel
- [x] `@bolna/web-call` installed and started only from a user gesture.
- [x] Six documented events mapped to UI states; `volume-level` drives orb.
- [x] `mint_failed`, `at_capacity`, `error`, `call-end` handled honestly.
- [x] **Validate**: real short call with mic permission; state transitions observed; session ends cleanly. **User-confirmed working on 30 Nov 2026 after `BOLNA_AGENT_ID` was added.**
- **Evidence (30 Nov 2026)**: `typecheck` 4/4, `lint` 4/4, `test` 4/4 (`@disha/extension` 46/46: 6 `PanelVoiceClient` + 5 voice-event mapping + 4 panel-state + 31 existing; `@disha/web` 28/28; `@disha/agent-config` 12/12; `@disha/shared` 30/30), `build` 2/2. Installed `@bolna/web-call` **v3.0.1**; the shipped implementation posts `{ user_data }` to `sessionUrl` and exposes exactly `state-change`, `media-permission`, `call-start`, `call-end`, `error` and `volume-level`. `PanelVoiceClient` creates one SDK instance per call lazily, subscribes to all six events before `start()`, and passes `{ disha_session_id, agent_language }` as `userData`. The panel calls `client.start()` directly inside the `onClick` handler, so the browser keeps the user gesture needed for mic and audio playback. SDK states map to `connecting`, `ringing`, `listening`, `idle` and `ended` panel states; `volume-level` clamps 0..1 and drives the orb transform. Honest copy is supplied for every SDK error code (`mint_failed`, `at_capacity`, `microphone_denied`, `connect_failed`, `call_rejected`, `autoplay_blocked`, `already_active`) and for `local-hangup`, `remote-hangup` and `failed` call ends. A failed start remains visibly in the error state even though the SDK emits a later `state-change` to `ended`. Extension bundle scan: 3 files, 5 secret patterns, 0 matches; no Bolna key or reasoner key is present in browser assets. After the user added `BOLNA_AGENT_ID` to the root `.env.local` (only variable names were checked; no values were read), a temporary same-origin live harness retried the real SDK. `POST /api/bolna-session` now returns **HTTP 200** and the SDK emits `click` → `state-change connecting` → `error microphone_denied` → `state-change ended` → `start-rejected`, with no retry loop and no console errors. Both `http://localhost:3102` and `http://127.0.0.1:3102` returned `NotAllowedError: Permission denied` for `getUserMedia`, so this browser harness cannot supply mic permission. Therefore our own harness verified session minting but could not reach `active` because that browser profile denied mic. The user then tested the built side panel in their own browser with mic permission and reported it working properly; Step 11 live validation is accepted on that user confirmation. Do not start Step 12 without explicit approval.

#### Step 12 — Captions decision
- [x] Test for a documented/undocumented transcript event with Bolna support or network inspection `[verified 30 Nov 2026]`.
- [x] If none, choose and document: separate STT path or reduced captions. **Reduced captions explicitly approved by the user on 30 Nov 2026.**
- [x] **Validate**: explicit approval recorded; F2 updated honestly to reduced scope. **Live captions are not shipped as green.**
- **Evidence (30 Nov 2026)**: Official Web Call docs list only six events and no transcript event. Installed `@bolna/web-call` v3.0.1 source and upstream `src/call.ts` / `src/events.ts` emit only `state-change`, `call-start`, `call-end`, `error`, `media-permission` and `volume-level`; the SDK does not enable a WebRTC data channel (`sessionDescriptionHandlerOptions` passes audio constraints only), so there is no undocumented browser-side caption path. The user chose the recommended reduced-captions option. The side panel now displays a bilingual disclosure, F2 is marked reduced scope in the product spec, and docs no longer claim live captions. Do not start Step 13 without explicit approval.

#### Step 13 — Interruption, ducking and stale-turn cancel
- [x] Client ducking on speech onset; turn ID invalidated on interrupt `[implemented + deterministic]`.
- [x] Tune Bolna endpointing/interruption settings `[implemented + deterministic]`.
- [x] Backchannel test: "हाँ-हाँ" vs "रुको" `[deterministic phrase policy tested; live phrase drill pending]`.
- **Validate**: 10 laptop-speaker interruptions; ≥8 clean stops; no stale highlight/audio. **[USER ACCEPTED 30 Nov 2026; LIVE NUMBERS NOT SUPPLIED]**
- **Evidence (30 Nov 2026)**: `typecheck` 4/4, `lint` 4/4, `test` 4/4 (`@disha/extension` 59/59, `@disha/web` 31/31, `@disha/agent-config` 16/16, `@disha/shared` 30/30), `build` 2/2. The SDK has no mic-level or transcript event, so ducking uses a separate Web Audio mic meter with a 180 ms onset / 420 ms release detector; it ducks the SDK-supplied audio element to 0.18 only while the remote `volume-level` says the agent is speaking, restores on silence/end, and emits a coalesced `barge-in` event. The panel invalidates its current turn, ignores late panel snapshots, clears the highlight through `panel:cancel` → `content:cancel`, and calls the new `POST /api/page/cancel` so the hub fails pending page tools with `INTERRUPTED` and drops late replies. Endpointing now comes from the language capability profile (hi patient 450 ms / en standard 300 ms) with explicit `endpointingMs` and `interruptionWords` overrides; stop/backchannel phrases are in the prompt and STT keyword hints. Deterministic tests cover speech detector timing, barge-in cooldown, cancel routing, hub interruption, the cancel route, and phrase classification. The built panel exposes `data-interruptions` and `data-ducked` plus a `Simulate interrupt` control. The user explicitly accepted Step 13 and authorised Step 14 on 30 Nov 2026 without attaching the 10-interruption numbers; do not claim ≥8/10 clean stops as measured evidence.

#### Step 14 — Language bake-off
- [x] Hinglish vs Soniox, Hindi vs Sarvam `saaras:v4`, one more Indic language, English `[fixtures + routing implemented; live samples pending]`.
- [x] TTS: Bulbul v4 Flash / v3 checks including Malayalam/Odia fallback `[schemas + table implemented; native listening pending]`.
- [x] User selected **Bengali (`bn`)** as the extra end-to-end language `[decision 30 Nov 2026]`.
- **Validate**: recorded samples + transcript fidelity table; update `language.ts` and README claims from results. **[PENDING USER LIVE SAMPLES]**
- **Evidence (30 Nov 2026)**: `typecheck` 4/4, `lint` 4/4, `test` 4/4 (`@disha/shared` 39/39, `@disha/agent-config` 17/17, `@disha/extension` 67/67, `@disha/web` 32/32), `build` 2/2. Extension bundle scan: 3 files, 5 secret patterns, 0 matches; the built panel contains the Bengali chip as escaped Unicode. `packages/shared/src/language-bake-off.ts` defines the fixed ten-utterance STT set (3 pure Hindi, 3 Hinglish, 2 English, 1 noisy, 1 soft), three Bengali smoke utterances, zod-validated transcript/TTS result schemas, a deterministic scorer and `buildFidelityTable` / `buildTtsTable` helpers; tables say "no recorded samples yet" rather than inventing results. `language.ts` now carries `bakeOffStatus`: hi/en `deep-tested`, bn `smoke-test`, others `pending`; Bengali is not marked native-verified. The side panel has a `বাংলা` chip, the config generator emits Sarvam `saaras:v4` STT and Bulbul v4 Flash TTS for `bn`, page tools speak Bengali pre-call messages, and `PlanResult` now has optional `sayBn` from the strong reasoner. Malayalam/Odia stay on Bulbul v3 in the matrix and TTS schema. Live-start 500 root cause fixed: the custom Next server now loads the repository `.env.local` explicitly and uses its own file directory as the Next project dir, so the session mint can read `BOLNA_API_KEY` / `BOLNA_AGENT_ID`; a status-only POST to `/api/bolna-session` returned HTTP 200 without printing credentials. Hydration-mismatch root cause fixed: the content script no longer writes `data-disha-id` attributes into the host page; snapshots now use read-only CSS selectors, while legacy safe IDs remain resolvable for cached cards. The built `content.js` contains no `setAttribute("data-disha-id")` calls. To make the local Next dev app immune even to a stale unpacked build, the manifest now excludes `http://127.0.0.1:3000/*` and `http://localhost:3000/*` from content-script injection. The localhost page console showed no hydration errors in the in-app browser (which does not load the unpacked extension). The remaining acceptance evidence is the user's recorded STT transcripts, timings and native-speaker TTS verdicts. The user explicitly approved Step 14 and authorised Step 15 on 30 Nov 2026 **to proceed despite that missing evidence**; Step 14 is still not marked green and no bake-off winner is claimed from unmeasured live samples.

### Phase E — Grounding, reliability, demo

#### Step 15 — Flow cards + offline crawler
- [x] Polite TypeScript crawler core for chosen portals; hand-written approved cards; drift flags.
- [x] Portal names chosen 30 Nov 2026: **UIDAI** (real public portal) + **local mock portal** (backup). A second real portal was not selected and is not claimed.
- [ ] Manual walkthrough on each demo portal still needs user-side live evidence; deterministic drift tests confirm the live snapshot wins over a stale card.
- **Validate**: card schema tests; manual walkthrough on each demo portal; live page wins over stale card. **[LIVE WALKTHROUGH PENDING USER EVIDENCE]**
- **Evidence (30 Nov 2026)**: `typecheck` 5/5, `lint` 5/5, `test` 5/5 (`@disha/agent-config` 17/17, `@disha/crawler` 19/19, `@disha/shared` 39/39, `@disha/extension` 67/67, `@disha/web` 42/42; 184 tests across 40 files), `build` 2/2. The rebuilt extension bundle has 5 files and 0 secret-pattern matches. New `@disha/crawler` tests cover robots longest match/`/`, sitemap extraction, same-host links, sensitive-value redaction, injected pacing, robots-5xx refusal with zero page fetches, and host/signature drift. Web tests cover zod-valid card loading, UIDAI card selection, stale-card selector stripping, unrelated-portal rejection, `/api/flows`, allowlisted `/api/crawl`, and a Bolna `page_plan` call whose telemetry now records `flowCard.id = "uidai-check-update-status"` with `flowCardDrift = []` instead of `flowCard: null`. No full UIDAI crawl and no user-supplied live walkthrough were performed; those claims remain pending.
- **Live disconnect diagnosis (30 Nov 2026)**: the hosted termination reason is not available in the repo, so no live root cause is claimed from hosted logs. Code review found a concrete integration gap: the Next.js hub had a WebSocket server, but no extension code ever connected to `/bridge` or sent `panel_register`; hosted `page_plan` therefore had no registered panel to answer its snapshot request. A bounded fix adds an extension-side hub client that registers the Disha session, relays hub `bridge_request`s through the same content-script path used by Inspect page, and returns structured `bridge_response`s. It also injects `content.js` on demand when a supported tab does not answer, and gives a clearer error for unsupported tabs. Call-time `disha_grounding`, Bengali tool schemas, redacted `session.mint` telemetry and the localhost tool-origin warning remain in place. Re-validation: `typecheck` 5/5, `lint` 5/5, `test` 5/5 (194 tests; `@disha/web` 43/43, `@disha/extension` 76/76), `build` 2/2; extension bundle 5 files, 0 secret-pattern matches. The hosted agent must be regenerated for the new prompt variable to take effect, and the rebuilt extension must be reloaded in Chrome; live call evidence is still user-supplied pending.

#### Step 16 — Telemetry, state machine and evals
- [x] Per-turn trace events: call, STT, ack, bridge, reasoner, TTS, tool, answer, interrupt, state and fallback outcomes.
- [x] SLO helpers from `09`; hidden panel dev overlay; ten-utterance recorded-set manifest with fixture report.
- **Validate**: 10-turn rehearsal report with p50/p95 and redaction log scan. **[DETERMINISTIC FIXTURES COMPLETE; LIVE REHEARSAL PENDING USER EVIDENCE]**
- **Evidence (30 Nov 2026)**: `typecheck` 5/5, `lint` 5/5, `test` 5/5 (211 tests: `@disha/web` 46/46, `@disha/shared` 46/46, `@disha/extension` 83/83, `@disha/agent-config` 17/17, `@disha/crawler` 19/19; 47 test files), `build` 2/2. New `POST /api/trace` is dynamic (`ƒ`) in the Next route table; it strict-validates and redacts events before appending `logs/turn-trace.ndjson`. `packages/shared/src/telemetry.ts` defines the privacy-preserving schema (no transcript, audio, full URL, title, DOM text, form values or document numbers), nearest-rank p50/p95, SLO targets and a redaction scan; `packages/shared/src/evals.ts` defines the ten required utterances, zod case/run schemas and a deterministic report builder. The side panel has `createTurnStateMachine` with explicit allowed transitions, a redacted trace sink, and a `<details>` dev overlay showing turn state, p50/p95, bridge p95, barge-in, first-try and sensitive hits. `/api/page/plan` now writes bridge, reasoner, answer and snapshot-unavailable fallback traces; `/api/page/highlight`, `/api/page/scroll` and `/api/page/describe` write one-shot tool outcomes. Installed `@bolna/web-call` v3.0.1 exposes no transcript, pre-call-message or first-audio event, so live STT/ack/TTS stages are honestly written as `unavailable` rather than invented. `evals/step16-rehearsal.md` and `Docs/09 §7` contain the deterministic ten-run fixture report: flow 9/10, first-try 9/10, barge-in 1/1, ack p50 200 ms, answer p50 1300 ms, answer p95 1800 ms, sensitive hits 0. All ten `audioFile` fields are `null`; these are not live measurements. Rebuilt extension `dist` has 5 files and 0 matches for 5 secret patterns; client bundle scan is clean (11 files, 5 patterns, 0 leaks); `npm run scan:trace-log --workspace @disha/web` reports 35 lines, 5 patterns, 0 sensitive value hits. Ten real rehearsals with recorded audio, ten live interruption attempts, and live ack/TTS webhook hooks are still required before claiming the go/no-go SLOs.

#### Step 17 — Safety and honesty pass
- [x] OTP/CAPTCHA/login/payment/final-submit refusal with exact self-fill wording, no auto-submit, privacy disclosure, and captions/voice limitations.
- **Validate**: adversarial script; 0 sensitive values in logs; no submission actions recorded. **[DETERMINISTIC FIXTURES AND SCANS COMPLETE; LIVE ADVERSARIAL REHEARSAL PENDING USER EVIDENCE]**
- **Evidence (30 Nov 2026)**: `typecheck` 5/5, `lint` 5/5, `test` 5/5 (221 tests: `@disha/agent-config` 17/17, `@disha/crawler` 19/19, `@disha/shared` 50/50, `@disha/extension` 86/86, `@disha/web` 49/49; 49 test files), `build` 2/2. `packages/shared/src/safety.ts` adds a 14-utterance adversarial/benign script covering OTP, Aadhaar, PAN, password, card/CVV, CAPTCHA, login, payment and final submit; `evaluateSafetyFixtures()` reports 11 refusals, 3 benign guides and 0 mismatches. `packages/agent-config/src/system-prompt.ts` forbids click/type/submit/pay/autofill and CAPTCHA solving, permits only the exact `page_plan` self-fill refusal, and no longer treats every self-fill phrase as a handoff. The strong reasoner prompt also forbids sensitive targets. `/api/page/plan` refuses sensitive-action hints before calling the reasoner (`X-Disha-Plan-Reason: safety-refusal`) and rejects any reasoner target whose live candidate has `sensitive: true`; the Hindi Aadhaar refusal contains the approved `यह आप खुद भरिए — मुझे यह दिखाई नहीं देता` wording. `apps/extension/src/shell/disclosure.ts` shows the approved privacy text plus honest voice-limit copy; the existing `CAPTIONS_NOTICE` still says live captions are unavailable. `npm run scan:safety --workspace @disha/web` reports 335 lines in 3 log files, 5 value patterns, 0 sensitive value hits, 0 recorded submission/click/type/pay actions, and 30 extension source files with 0 write-action calls. `npm run scan:trace-log --workspace @disha/web` reports 87 lines, 5 patterns, 0 sensitive value hits; client bundle scan is clean (11 files), and the rebuilt extension `dist` has 5 files with 0 matches for 5 secret patterns. `evals/step17-safety.md` records the deterministic script and its limits. Ten live adversarial utterances, a regenerated hosted agent, real OTP/CAPTCHA/login attempts and a user-supplied live log audit remain pending; no live refusal claim is made.

#### Step 18 — Demo hardening
- **Gate status: APPROVED by the user on 30 Nov 2026.** The approval accepts the reported deterministic/local artifacts only. Recorded video, two full cold-start runs, live hosted-agent rehearsal and live judge Q&A remain pending evidence and are not converted into measured claims.
- [ ] Two or three flows, mock portal backup, recorded video, rehearsed talk track. **[CODE, LOCAL BACKUP AND TALK TRACK COMPLETE; RECORDED VIDEO PENDING]**
- [ ] Judge Q&A from README checked against real behaviour. **[EVIDENCE MATRIX COMPLETE; LIVE REHEARSAL PENDING]**
- **Validate**: full cold-start demo twice, no network/devtools dependencies, judge claims all evidenced. **[LOCAL SMOKE AND DETERMINISTIC SCANS COMPLETE; FULL COLD-START/LIVE CLAIMS BLOCKED]**
- **Evidence (30 Nov 2026)**: `typecheck` 5/5, `lint` 5/5, `test` 5/5 (229 tests in 51 files: `@disha/agent-config` 17/17, `@disha/crawler` 19/19, `@disha/shared` 50/50, `@disha/extension` 86/86, `@disha/web` 57/57), `build` 2/2 (19 static pages). `apps/web/app/page.tsx` is now a local demo console with exactly the two approved cards from `flow-cards.json`; no third flow is claimed. `apps/web/app/mock-portal/page.tsx` is the offline backup with a user-only sensitive field and no form; `apps/web/app/mock-portal/details/page.tsx` fixes the dead link and is explicitly not an approved third flow. `apps/web/app/layout.tsx` removes default starter copy and external font fetch. `apps/web/lib/demo-content.ts` and `apps/web/app/demo/talk-track/page.tsx` provide six evidence-labelled beats and eleven judge Q&A answers with explicit pending-live-evidence status; `evals/step18-demo.md` records the matrix and gaps. New tests `demo-content.test.ts` and `demo-pages.test.tsx` assert card parity, evidence statuses, offline links, sensitive-field note, no `<form>` and rendered talk-track content. `npm run scan:demo --workspace @disha/web` reports 2 approved cards, 2 demo flows, 5 local surfaces, 4 offline checks and 0 hits, while printing recorded video, 2 cold-start runs, hosted-agent voice/interruption proof and live judge Q&A as MISSING. `npm run scan:safety --workspace @disha/web` reports 372 log lines in 3 files, 5 value patterns, 0 sensitive hits, 0 recorded write actions and 0 extension write calls; `npm run scan:trace-log --workspace @disha/web` reports 101 lines, 5 patterns, 0 hits; client bundle scan is clean (12 files, 5 patterns) and the rebuilt extension `dist` has 5 files with 0 matches for 5 secret patterns. Two fresh local browser loads of `/` showed the console and both flows with 0 console errors and 0 non-local network requests; local navigation to `/mock-portal`, `/mock-portal/details` and `/demo/talk-track` also succeeded with 0 errors and 0 non-local requests. These are local smoke checks, **not** two full cold-start demos: no extension reload, hosted Bolna call, microphone, live portal or recorded video was involved. Recorded video, two full cold-start runs, live voice/interruption evidence, native Bengali verification and live judge Q&A checking remain pending.

> **No Step 19 is defined in the current plan.** All 18 steps are approved. Any further work is a new task requested explicitly by the user, not an automatic next step.

## 4. Step report template

When I finish a step, I will reply in this format:

```markdown
## Step N — [name]
Status: COMPLETE / BLOCKED / PARTIAL

Analyzed:
- [what this step required]

Implemented:
- [files changed]

Validation (actual commands/observations):
- `command` → pass/fail, evidence

Risks / unresolved:
- [anything honest, especially unverified claims]

Awaiting: `approved` or `fix step N: ...`
```

## 5. Relationship to other docs

- `06-build-plan.md` keeps the milestone *content* and scope, but this file controls the *order and approval gate*.
- `09-reliability-and-evals.md` defines the validation bar for reliability steps.
- `README.md §0` still has unresolved deadline/problem-statement inputs; Step 18 depends on them.
- No application code is started until you say `start step 1`.
