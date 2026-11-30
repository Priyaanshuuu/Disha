# 09 — Reliability system design and evals

> Revised 29 Nov 2026. Reliability is prioritised over features.
> `[verified]` = checked in official docs on 28–29 Nov 2026; `[judgement]` = engineering opinion; `[unverified]` = confirm before relying on it.
> Companion docs: `02-voice-pipeline-design.md` (components), `03-extension-and-page-guidance-design.md` (bridge), `05-challenges-and-risks.md` (risk register).

## 1. SLOs (the numbers we will report)

| Metric | Target | Where measured |
|---|---:|---|
| Flow completion | ≥9/10 rehearsals per target flow | manual rehearsal sheet |
| First-try element found | ≥90% of tested steps | snapshot/`page_plan` log |
| Barge-in success | ≥8/10 on laptop speakers | recorded interruption test |
| Stop after barge-in | <1 s from user speech onset | client timestamps + manual stopwatch |
| **Stop → acknowledgement** | **p50 <300 ms** | `pre_call_message` event + client timestamp |
| Stop → verified answer + highlight | p50 ≤1.4 s, p95 ≤2.5 s | end-to-end trace below |
| Snapshot build | <50 ms typical | `performance.now()` in content script |
| Bridge custom-function round trip | p95 <600 ms typical | Next.js server timing |
| Sensitive value leakage | 0 occurrences | redaction unit tests + log scan |
| Reconnect after blip | automatic, no manual restart | network-throttle rehearsal |

The acknowledgement number measures *perceived* responsiveness. The verified answer number measures correctness. Never merge them into one claim.

## 2. Conversation state machine

```text
        ┌──────────────────────────────────────────────┐
        ▼                                              │
     IDLE ──mic/tap──► LISTENING ──turn committed──► THINKING
      ▲                   │  ▲                           │ ack + plan
      │                   │  │ barge-in                  ▼
      │                   │  └──────────► SPEAKING ◄── verified reply
      │                   │                 │  ▲
      │                   │                 │  └── barge-in: cancel speech + stale turnId
      │                   ▼                 ▼
      └──────── WAITING_FOR_CLICK ◄── highlight shown
                     │ page signature changed → THINKING (next step)
                     └── timeout / not found → IDLE + honest message

     PROBLEM (red banner) ── mic blocked / mint failed / bridge lost / page unreadable
                         ──► IDLE on recovery
```

Rules:

- Turn authority lives in **our TypeScript state machine** keyed by `disha_session_id` + `turnId`. Bolna Web Call call state (`state-change`) is an input, not the only source of truth.
- Every transition is logged with timestamp and IDs, never a transcript.
- Barge-in from `SPEAKING` or `THINKING` invalidates `turnId`; late bridge results are discarded and no highlight is applied [implemented 30 Nov 2026 via panel turn reset, `content:cancel` and `POST /api/page/cancel`]. A coalesced local-mic detector drives ducking; live 10-interruption drill is still pending.
- Only one TTS owner: the front LLM. The strong reasoner never speaks.
- A page-signature change while `SPEAKING` is queued once until the turn ends.
- `PROBLEM` never retries forever: three failed attempts → honest message and stop.

## 3. Fallback chain

| Component | Primary | Secondary | Terminal behaviour |
|---|---|---|---|
| Browser transport | `@bolna/web-call` WebRTC | Reconnect call / reload panel | Recorded demo |
| Session mint | `/api/bolna-session` | Retry once with backoff | "Call unavailable", no infinite loop |
| Page bridge | WS hub keyed by `disha_session_id` | Panel re-registers on reconnect; 3 s timeout | Honest not-found; stale `turnId` results discarded |
| Hinglish STT | Soniox multilingual | Sarvam v4 / other Bolna transcriber | Type instead |
| Indic STT | Sarvam v4 within 12 languages; Bengali wired as Step 14 smoke-test | Soniox / other provider | Captions-only with disclosure until native-verified |
| Endpointing | Provider semantic endpointing | Bolna engine 400–500 ms | Push-to-talk |
| Front LLM | Fast tool-calling model on Bolna | Alternate model in typed config | "अभी उत्तर नहीं दे पा रहा" |
| Strong reasoner | `/api/page-plan` | Cached plan for same signature/intent | Honest not-found + one question |
| TTS | Bulbul v4 Flash | Bulbul v3 (required for Malayalam/Odia) | Captions-only + disclosure |
| Page data | Fresh redacted snapshot | Approved flow-card hints | "not found" + one question |
| Crawler | robots/sitemap-compliant TypeScript core in `packages/crawler` | Hand-written flow cards from observed public labels | Mock portal |
| Captions | No documented SDK transcript event | Separate STT path or reduced captions | Reduced captions approved 30 Nov 2026 |

There is **no `FallbackAdapter`** in this architecture. Provider fallback is achieved by typed config variants plus our bridge/state machine. Do not import LiveKit fallback code.

Timeouts: page tools 1.5–3 s; hard turn timeout ~10 s; page-change debounce 150 ms. Retry only idempotent reads. Never retry `page_highlight` as if it were harmless twice? It is idempotent, but a stale `turnId` must still be discarded. Never auto-submit, auto-fill or click.

## 4. Observability (privacy-preserving)

Per turn, record:

- `disha_session_id`, Bolna `runId`, `turnId`, state transitions with timestamps;
- ack timestamp (`pre_call_message` fired) and stop→ack duration;
- transcriber/provider used and detected language where available (post-call record may be needed);
- bridge method, success/failure, payload size, duration;
- `page_plan` confidence, target id, evidence string, cache hit/miss;
- page signature before/after and match score;
- interruption vs backchannel decision and detection delay;
- TTS first-audio timestamp from Bolna debug/webhook or manual trace;
- fallback events and final outcome.

**Our logs never store** audio, full transcripts, page text, form values or document numbers. Keep IDs, timings and short evidence strings from the redacted snapshot only.

Honesty note: Bolna's execution record may contain post-call transcripts/recordings depending on account settings [verified]. Review retention settings and disclose this in the consent text. "No audio stored" means **our** systems, not necessarily the hosted runtime.

Surfaces:

- hidden dev overlay in the panel showing current state and last-turn timings;
- structured logs in Next.js and extension background, keyed by `disha_session_id` and `turnId`;
- Bolna call debug/execution record for provider-level timing and transcript audit;
- eval report file written at Step 16, pasted into README only if claims are met.

## 5. Testing lifecycle

| Stage | Tool | Frequency | What it catches |
|---|---|---|---|
| Unit | Vitest in `packages/shared`, `packages/agent-config`, `apps/web` | every step | redaction, zod schemas, config validation, language matrix, state transitions |
| Integration | Playwright against mock portal | every relevant step | snapshot, highlight, scroll, page-change detection, MV3 reload |
| Bridge integration | Mock Bolna function calls + two WS clients | every relevant step | routing, `turnId`, timeout, reconnect |
| Voice smoke | Real short Web Call with scripted utterances | every voice step | media permission, state events, call end, basic STT/TTS |
| Recorded set | Local audio files + replay | before each rehearsal | exact mic/speaker setup used in demo |
| Interruption drill | 10 scripted barge-ins | before demo | ≥8/10 clean stops, no stale audio/highlight |
| Rehearsal | Human runs the 2-minute script | ≥10 times | everything above together |

LiveKit Agent Simulations are gone with the old stack. Do not claim simulation results we did not run. If we want scripted voice evals later, they must be built on recorded Web Call sessions plus our own trace.

## 6. Recorded eval set (Step 16)

Create 10 utterances:

1. 3 Hindi task requests, one with an English button label.
2. 3 Hinglish requests with code mixing.
3. 2 English requests.
4. 1 soft/noisy utterance.
5. 1 interruption phrase: "रुको, wo button nahi dikh raha".

For each, store: audio file, expected transcript, expected language, expected intent, expected first element. Score:

- WER/CER against expected transcript (manual corrections noted);
- exact button label preserved in Latin script;
- language detection correct;
- first element correct on first try;
- ack p50 and answer p50/p95 from trace;
- interruption stops speech within 1 s.

## 7. Results table (Step 16 deterministic fixtures)

> These are **fixture** numbers, not a live Bolna rehearsal. `audioFile` is `null` for all ten cases until the demo laptop/mic setup is recorded. Full per-run detail: `evals/step16-rehearsal.md`.

| Run | Case | Flow success | First-try element | Barge-in | Ack ms | Answer ms | Notes |
|---:|---|---:|---:|---:|---:|---:|---|
| 1 | hi-status-en-label | yes | yes | — | 120 | 900 | English label preserved |
| 2 | hi-address | yes | yes | — | 140 | 1000 | Hindi |
| 3 | hi-mobile | yes | yes | — | 160 | 1100 | Hindi |
| 4 | hinglish-status | yes | yes | — | 180 | 1200 | Code mixing |
| 5 | hinglish-address | yes | yes | — | 200 | 1300 | Code mixing |
| 6 | hinglish-name | yes | no | — | 220 | 1400 | Fixture first-try miss |
| 7 | en-status | yes | yes | — | 240 | 1500 | English |
| 8 | en-address | yes | yes | — | 260 | 1600 | English |
| 9 | soft-noisy | no | yes | — | 280 | 1700 | Fixture flow failure |
| 10 | interrupt-hinglish | yes | yes | 700 ms | 300 | 1800 | Single interruption fixture |

Aggregate fixture result: flow completion **9/10**, first-try element **9/10**, barge-in **1/1** under 1 s, ack p50 **200 ms**, answer p50 **1300 ms**, answer p95 **1800 ms**, mean transcript error rate **0.03**, Latin label preservation **9/10**, language correctness **10/10**, sensitive value hits **0**.

Do not paste these fixture numbers into `Docs/README.md §8` as live evidence. The ≥8/10 barge-in SLO needs ten real interruption attempts; ack and TTS timing need a Bolna webhook/debug hook that the installed Web Call SDK does not expose. If a future metric fails, report the actual number rather than hiding it.

## 8. Go/no-go gate

Ship the demo only if all of these are true:

- [ ] Each target flow completed ≥9/10.
- [ ] Barge-in ≥8/10 on the actual demo laptop and speakers.
- [ ] Ack p50 <300 ms and answer p50 ≤1.4 s / p95 ≤2.5 s measured.
- [ ] Zero sensitive values in snapshots, bridge payloads, logs or recorded output (`npm run scan:safety --workspace @disha/web` and `npm run scan:trace-log --workspace @disha/web` are clean on deterministic fixtures; live post-call audit still pending).
- [ ] Deliberate failure fired a fallback or an honest not-found; no invented target. The 14-utterance Step 17 script passes deterministically; live adversarial refusal through the hosted agent is still pending.
- [ ] Network blip recovered without manual restart.
- [ ] Captions status is either live-validated or explicitly approved as reduced.
- [ ] Mock portal and backup video verified offline.
- [ ] Claims in `README.md §8` match measured numbers.

If a gate fails, apply the degradation order in `06-build-plan.md §4` and re-run the affected gate; do not add new features.
