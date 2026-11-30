# 02 — Voice pipeline design (hosted Bolna + TypeScript)

> Revised 29 Nov 2026. This **replaces** the LiveKit Agents Node.js design. We studied Bolna after the earlier docs were written; the Web Call SDK and provider mix change the architecture.
> Tags: `[verified]` = checked in official docs on 29 Nov 2026; `[judgement]` = engineering opinion; `[unverified]` = check before relying on it.
> Sources are in `07-sources.md`. Execution order is in `steps.md`.

## 1. Why this design

The product's hardest requirement is reliable, page-grounded turn-taking in Hindi, English and Hinglish on a laptop with speakers. That is now split cleanly:

- **Bolna hosted runtime** owns audio transport, VAD/endpointing, interruption, STT, TTS and the speaking LLM.
- **Our TypeScript code** owns the page, the bridge, the typed agent config, and the strong background reasoner.
- **No Python** is in our repo: we use hosted Bolna, not self-hosted Bolna core.

```text
Side panel (@bolna/web-call) ──WebRTC audio──► Hosted Bolna agent
        │                                      │
        │ WebSocket to Next.js                 ├─ STT: Soniox / Sarvam / other
        ▼                                      ├─ engine: VAD + endpointing + interruption
Next.js bridge (TypeScript)                    ├─ fast/front LLM (ONLY TTS owner)
  ├─ /api/bolna-session (mint)                 └─ custom functions → Next.js
  ├─ /api/page_snapshot / highlight / scroll
  ├─ /api/page_plan (strong reasoner)
  └─ WS hub keyed by disha_session_id
        ▲
        │ chrome.runtime
Content script: redacted live snapshot + highlight overlay
```

## 2. Typed config, not Python

Agent behaviour is configured in Bolna, but we generate and validate that config from TypeScript in `packages/agent-config/src/generate-agent-config.ts`. It is git-versioned and tested. We do **not** rely on hand-only dashboard edits. The unauthenticated live check is `npm run dry-run:bolna`; it must reach `POST /v2/agent` and fail only as `401 access token not provided`. With a server-side `BOLNA_API_KEY` in the gitignored `.env.local`, `npm run voice-catalog:bolna` prints current Sarvam `name` / `voice_id` pairs without logging the key. `npm run create-check:bolna` creates one temporary real agent, verifies `201`, verifies `agent_id` and `state`, accepts `version_id` when the account returns it, then deletes the agent.

The source of truth is `packages/shared/src/schemas/bolna-config.ts`, which now mirrors the documented `POST /v2/agent` request shape [verified 29 Nov 2026]:

```text
agent_config.agent_name
agent_config.agent_welcome_message
agent_config.tasks[].task_type = "conversation"
agent_config.tasks[].toolchain.pipelines = [["transcriber","llm","synthesizer"]]
agent_config.tasks[].tools_config.transcriber
agent_config.tasks[].tools_config.llm_agent.llm_config
agent_config.tasks[].tools_config.synthesizer.provider_config
agent_config.tasks[].tools_config.input / output
agent_config.tasks[].tools_config.api_tools
agent_prompts.task_1.system_prompt
```

Bolna custom functions follow the OpenAI-style schema plus `key: "custom_task"` and `value: { method, url, param, headers? }`. `pre_call_message` is the spoken acknowledgement while our Next.js route runs [verified]. In `api_tools`, `tools` is an **array** of those full function objects and `tools_params` is a name-keyed map containing only each function's `value` execution config [verified from live HTTP 400 + OpenAPI `type: array`]. The docs prose saying "JSON string" is stale.

Step 10 exposes exactly five functions to the front LLM: `page_plan`, `page_snapshot`, `page_highlight`, `page_scroll` and `page_describe`. Only `page_plan` has the acknowledgement "एक सेकंड, मैं पेज देख रहा हूँ…" / "One moment, let me look at the page." and only it calls the strong reasoner. Context variables defined in the prompt are auto-substituted into functions, so `{{disha_session_id}}` is defined in the system prompt and mapped into every call; Bolna cannot mint a fresh per-turn value, so `turn_id` is optional and the Next.js route resolves it [verified 29 Nov 2026].

Bolna-side engine settings we tune [verified]:
- `endpointing` in milliseconds; docs default is 500 ms. Use 400–500 ms for hesitant/elderly speakers, 100–150 ms for fast scripts.
- `vad_threshold` and `vad_prefix_padding_ms` apply regardless of transcriber.
- Web calls use `freeswitch` input/output with `linear16`; the exact account SDK version remains Step 3 verification.
- Voice IDs are catalog-specific. The verified Step 3 demo pair is `Simran (Customer) [code-mixed]` / `simran_enhi_customer` on Sarvam `bulbul:v4-flash` [verified from live catalog, 29 Nov 2026].

## 3. Provider choice

| Need | Primary | Why | Notes |
|---|---|---|---|
| Hindi/English/Hinglish STT | **Soniox multilingual** `stt-rt-v6` (or v5) | Native code-switching, per-token language ID, semantic endpoint detection, web calls at 16 kHz [verified] | Generator emits Soniox for `hi`/`en` [implemented 30 Nov 2026] |
| Indic STT with domain terms | **Sarvam `saaras:v4`** in Bolna | Keyterms + context, realtime, auto language detection [verified] | Generator emits Sarvam for the chosen Step 14 language `bn`; other exposed languages remain pending [implemented] |
| Other Indian languages | Other Bolna transcribers | Provider mix gives broader coverage | Verify per language in the bake-off |
| TTS | **Bulbul v4 Flash** where available, **Bulbul v3** for Malayalam/Odia | Indian voices; v4 Flash has 222 voices, v3 has 16 and covers all 11 Bulbul languages [verified] | v4 Flash follows the *script* of the text; keep prompt language and voice aligned |
| Fast LLM | A cheap/fast Bolna-supported tool-calling model | Owns short replies and speaking | Must follow `sayHi` / `sayEn` / `sayBn` verbatim from the reasoner |
| Strong reasoner | Our own Next.js TS route, any strong model | Reads snapshot + flow card, returns structured step | Not a Bolna agent; no audio |

**Code-mixing note:** Bolna's Sarvam transcriber has no `mode` field and transcribes in `transcribe` mode, so English words can return in native script. Soniox is our Hinglish primary precisely because it handles code-switching natively [verified].

## 4. Two-tier reasoning (fast voice + strong verifier)

This is the key latency design. It is **one speaking agent plus one background reasoner**, not two agents talking over each other.

```text
User: "मुझे PAN status चाहिए"
  → Bolna transcribes
  → front LLM calls page_plan custom function
      → pre_call_message speaks: "एक सेकंड, मैं पेज देख रहा हूँ…"   (<300 ms ack)
      → Next.js /api/page-plan:
          snapshot + approved flow card + language + turnId
          → strong model → zod JSON
      → { targetId, confidence, evidence, sayHi, sayEn, notFound? }
  → front LLM speaks sayHi/sayEn only, page highlights targetId
```

Strong-reasoner output contract:

```ts
type PlanResult = {
  turnId: string;
  targetId?: string;     // MUST exist in the live snapshot
  confidence: number;    // 0..1
  evidence: string;      // label/role/near-text from the snapshot, not prose
  sayHi: string;
  sayEn: string;
  notFound?: boolean;
};
```

Rules:
- Only the **front LLM** emits TTS. The strong reasoner returns data only.
- `sayHi` and `sayEn` are short, exact instruction strings. The front LLM must not rewrite button labels.
- Low confidence or `notFound` → honest "मुझे यह विकल्प इस पेज पर नहीं दिख रहा" + one question.
- Cache `PlanResult` by `(url, signature, intent)` so a repeated step does not re-call the strong model.
- If a `turnId` is stale after interruption, discard the result and never highlight.

## 5. Turn-taking, VAD and barge-in

- Start of turn: Web Call SDK requests mic with AEC/NS/AGC on by default [verified]. The SDK's `volume-level` is the **remote/agent** level, so F14 ducking uses a second silent `getUserMedia` stream through Web Audio: sustained local speech (180 ms onset, 420 ms release) while the agent is loud ducks the SDK audio element to 0.18 [implemented 30 Nov 2026].
- End of turn: Bolna engine + transcriber endpointing. The generator now derives `endpointing` from the language capability profile (`patient` → 450 ms for Hindi, `standard` → 300 ms for English) and accepts an explicit `endpointingMs` override [implemented].
- Interruption: Bolna stops playback; the panel ducks audio, emits a coalesced `barge-in`, invalidates the current turn ID, ignores late panel snapshots, clears the page highlight, and calls `POST /api/page/cancel` so pending page tools fail with `INTERRUPTED` and late replies are dropped [implemented]. Bolna still owns actual TTS stop; the client cannot stop speech without hanging up.
- Backchannel policy: `"हाँ-हाँ"`, `"हाँ जी"`, `"ok"` and `"yes"` are prompt/STT hints for continuation; `"रुको"`, `"रुकिए"`, `"stop"` and `"wait"` are immediate-stop hints. Step 12 already proved there is no in-call transcript event, so this is prompt/config-level guidance, not a browser-side classifier. Deterministic phrase tests pass; the live `"रुको"` vs `"हाँ-हाँ"` drill is still pending [honest gap].
- If endpointing cuts speech mid-sentence, increase `endpointing`; do not add a second turn detector.
- A hard per-turn timeout (~10 s) returns to idle with an honest message.

## 6. Captions: explicit gap

`@bolna/web-call` exposes only these events [verified]: `state-change`, `media-permission`, `call-start`, `call-end`, `error`, `volume-level`. **There is no documented or source-visible in-call transcript event.** The installed v3.0.1 source and upstream `src/call.ts` / `src/events.ts` emit no caption payload and never enable a WebRTC data channel. Transcripts are available in the post-call execution record.

Step 11 wraps those six events in `apps/extension/src/voice`. One SDK instance is created per call because SIP credentials are single-use; `start()` is invoked directly in the panel's click handler, and the wrapper subscribes before starting. `state-change` drives `connecting` / `ringing` / `listening` / `idle` / `ended`, `call-start` confirms the connected run, `call-end` reports its reason, `error` keeps a sticky honest failure state, and `volume-level` drives the orb scale. The generated config remains the only source of agent behaviour; the panel never receives a Bolna key [implemented 30 Nov 2026; session mint verified with `BOLNA_AGENT_ID`, and the user confirmed a working live call in their own browser with mic permission].

Options, in order of preference:
1. Test whether Bolna support can expose a transcript/data-channel event for web calls `[unverified]`. Official docs and installed/upstream SDK source show no such event or enabled data channel, so this is not available now.
2. Run a separate browser STT path for user captions only; disclose if Hindi quality is poor `[not chosen]`.
3. **Chosen and user-approved 30 Nov 2026:** reduce scope honestly to audio + highlighted tooltip + `volume-level` orb, with no live word-by-word captions. F2 is not green as live captions.

Do not claim live captions. The side panel displays this disclosure in Hindi and English.

## 7. Latency budget

| Stage | Target | Measured by |
|---|---:|---|
| User stop → `pre_call_message` ack | p50 <300 ms | client event timestamps |
| STT final | ≤300 ms | Bolna call debug page / webhook timing |
| Strong reasoner + bridge | ≤600 ms typical | Next.js server timing |
| Front LLM first token | ≤400 ms | Bolna debug / manual trace |
| TTS first audio | ≤250 ms | Bolna debug / manual trace |
| **Stop → verified answer + highlight** | **p50 ≤1.4 s, p95 ≤2.5 s** | end-to-end trace in `09` |

The ack reduces *perceived* latency. The verified answer still depends on the strong reasoner; we must track both numbers separately.

## 8. Failure modes

| Failure | Required behaviour |
|---|---|
| Mic blocked | Red banner, type-instead still works, no retry loop |
| Session mint fails | SDK `mint_failed`; show "call unavailable", do not retry forever |
| `at_capacity` | "All lines busy, try again shortly" |
| `page_plan` timeout (>3 s) | Ack already played; say honest not-found + one question |
| Bridge WS disconnected | Panel reconnects and re-registers `disha_session_id`; call continues if audio is alive |
| Strong reasoner returns unknown `targetId` | Discard, log drift, honest not-found |
| Interrupt during reasoning | Discard `turnId`, cancel highlight, re-snapshot |
| TTS fails | Stop cleanly, caption the text, resume next turn |
| Balance-low / quota exhausted | Degrade to text-only with disclosure, keep recorded demo ready |

## 9. Acceptance tests before the voice loop is called done

1. Hinglish utterance with an English button name → Soniox transcript keeps the Latin-script label.
2. Hindi utterance → `sayHi` is spoken verbatim; no translated button label. Bengali utterance → `sayBn` is spoken verbatim [fixture ready; live sample pending].
3. Interrupt 10 times on laptop speakers → ≥8 clean stops, no stale audio [user accepted Step 13 without numbers].
4. "हाँ-हाँ" does not stop the agent; "रुको" does.
5. Kill `/api/page-plan` in dev → ack still plays; honest not-found follows; no invented target.
6. Record ack p50 and answer p50/p95 for 10 turns in `09-reliability-and-evals.md`.
7. Confirm no Python source was added to the repo.
