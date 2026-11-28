# 09 — Reliability system design and evals

> Added 28 Nov 2026. Reliability is prioritised over features in this build.
> `[verified]` = checked in official docs on 28 Nov 2026; `[judgement]` = engineering opinion.
> Companion docs: `02-voice-pipeline-design.md` (components), `05-challenges-and-risks.md` (risk register).

## 1. SLOs (the numbers we will report)

| Metric | Target | Where measured |
|---|---:|---|
| Flow completion | ≥9/10 rehearsals per target flow | manual rehearsal sheet |
| First-try element found | ≥90% of tested steps | snapshot match log |
| Barge-in success | ≥8/10 on laptop speakers | recorded interruption test |
| Stop after barge-in | <1 s from user speech onset | `InterruptionMetrics.detection_delay` + manual stopwatch |
| End-of-speech → first audio | p50 ≤1.4 s, p95 ≤2.5 s | `ChatMessage.metrics.e2e_latency` + audio sims |
| Snapshot build | <50 ms typical | `performance.now()` in content script |
| Sensitive value leakage | 0 occurrences | redaction unit tests + log scan |
| Reconnect after blip | automatic, no manual restart | network-throttle rehearsal |

Adapted from `01-product-spec.md §7/§9` and Sarvam's cascaded-pipeline targets [verified + judgement].

## 2. Conversation state machine

```
        ┌──────────────────────────────────────────────┐
        ▼                                              │
     IDLE ──mic/tap──► LISTENING ──turn committed──► THINKING
      ▲                   │  ▲                           │
      │                   │  │ barge-in                  ▼
      │                   │  └──────────► SPEAKING ◄── reply ready
      │                   │                 │  ▲
      │                   │                 │  └── barge-in: cancel speech + handle
      │                   ▼                 ▼
      └──────── WAITING_FOR_CLICK ◄── highlight shown
                     │ page signature changed → THINKING (next step)
                     └── timeout / not found → IDLE + honest message
                     
     PROBLEM (red banner) ── mic blocked / network lost / page unreadable ──► IDLE on recovery
```

Rules:
- Only one state is authoritative; it lives in the **agent**, mirrored to the panel for UI.
- Every transition is logged with a timestamp and a session ID, never a transcript.
- Barge-in is allowed from `SPEAKING` and `WAITING_FOR_CLICK`; it cancels tool calls and speech handles belonging to the old turn.
- A page signature change while `SPEAKING` is ignored until the turn ends, then processed once — prevents double steps.
- `PROBLEM` never silently retries forever: three failed attempts → honest message and stop.

## 3. Fallback chain

| Component | Primary | Secondary | Terminal behaviour |
|---|---|---|---|
| Transport | LiveKit Cloud Build | self-hosted LiveKit (roadmap) | recorded demo |
| STT | Sarvam `saaras:v3` codemix | LiveKit Inference STT | captions-only / type-instead |
| Turn detection | TurnDetector v1 | local `v1-mini` | `turnDetection: 'vad'`; then push-to-talk |
| Interruption | adaptive model | VAD-only | push-to-talk button |
| LLM | free-tier tool-calling model | second provider via FallbackAdapter | "I can't answer right now" |
| TTS | Bulbul v3 | browser `speechSynthesis` | honest captions-only |
| Page data | live snapshot | approved flow card hints | "not found" + one question |
| Crawler | sitemap + robots-compliant crawl | hand-written cards | mock portal |

FallbackAdapter behaviour to respect [verified]:
- Switch STT on any provider error (no partial-output guard).
- Never switch TTS mid-utterance — audio already heard cannot be unheard; finish early and use fallback on the next turn.
- For LLM, do not restart a response after text/tool calls have streamed; fall back on the next turn.
- Subscribe to `*_availability_changed` on the adapter instance, not on `AgentSession`, to drive the dev overlay.

Timeouts: RPC 1.5–3 s (default 10 s is too slow [verified]); provider calls bounded; hard turn timeout ~10 s; page-change debounce 150 ms. Retries only for idempotent reads (`page.snapshot`, TTS synthesis before playback). No retry on actions.

## 4. Observability (privacy-preserving)

Per turn, record:
- state transitions with timestamps;
- stage latencies: VAD end, STT final, LLM TTFT, TTS TTFB, playback start, `e2e_latency`;
- provider used and whether a fallback fired;
- RPC method, success/failure, payload size, duration;
- page signature before/after, element id matched and match score;
- interruption events: interruption vs backchannel, detection delay.

Never record: audio, full transcripts, page text, form values, detected document numbers. Keep session IDs and timings only [verified LiveKit metrics support the latency fields].

Surfaces:
- hidden dev overlay in the panel (toggle via keyboard shortcut) showing the current stage and last-turn timings;
- structured console logs in the agent worker;
- LiveKit Agent insights if using Cloud, with transcript retention disabled in line with the privacy promise;
- eval report file written at M8.

## 5. Testing lifecycle

| Stage | Tool | Frequency | What it catches |
|---|---|---|---|
| Unit | Vitest in `packages/shared` and `apps/agent` | every commit | redaction classifier, zod schemas, selector stability, state transitions |
| Integration | Playwright against mock portal | every PR | snapshot, highlight, scroll, page-change detection, MV3 reload |
| Voice unit | scripted STT/TTS mocks | every PR | language router, fallback wiring, cancellation |
| Agent Simulations (text) | LiveKit simulations | every PR / a few runs | flow logic, tool calls, "not found" behaviour, prompt regressions |
| Agent Simulations (audio) | LiveKit simulations with scripted barge-ins | nightly / pre-demo | turn-taking, interruption, WER/CER, perceived latency |
| Recorded set | local audio files + replay | before each rehearsal | the exact mic/speaker setup used in the demo |
| Rehearsal | human runs the 2-minute script | ≥10 times | everything above, together |

LiveKit Agent Simulations report p50/p95/p99 caller-perceived latency, turn-taking failures, interruption handling, WER/CER and entity recall [verified]. Free-plan concurrency limits apply, so keep text runs small and rely on the recorded set for the final rehearsals.

## 6. Recorded eval set (build at M8)

Create 10 utterances:
1. 3 Hindi task requests (including one with an English button label).
2. 3 Hinglish requests with code mixing.
3. 2 English requests.
4. 1 soft/noisy utterance.
5. 1 interruption phrase ("रुको, wo button nahi dikh raha").

For each, store: audio file, expected transcript, expected language, expected intent, expected first element. Score:
- WER/CER against expected transcript (manual correction allowed, note it);
- language detection correct;
- first element correct on first try;
- interruption stops speech within 1 s (for item 5);
- e2e latency from trace.

## 7. Results table (fill during M8)

| Run | Flow success | First-try element | Barge-in | p50 / p95 | Notes |
|---|---:|---:|---:|---:|---|
| 1 | | | | | |
| 2 | | | | | |
| 3 | | | | | |
| …10 | | | | | |

Aggregate and paste the final numbers into `README.md §8` claims only if they meet the SLOs. If a metric fails, state the actual number rather than hiding it.

## 8. Go/no-go gate

Ship the demo only if all of these are true:
- [ ] Each of the 3 target flows completed ≥9/10.
- [ ] Barge-in ≥8/10 on the actual demo laptop and speakers.
- [ ] p50 ≤1.4 s, p95 ≤2.5 s measured.
- [ ] Zero sensitive values in snapshots, RPC payloads, logs or transcripts.
- [ ] Fallback fired successfully in a deliberate failure test.
- [ ] Network blip recovered without a manual restart.
- [ ] Mock portal and backup video verified offline.
- [ ] Claims in `README.md §8` match the measured numbers.

If a gate fails, apply the cut list in `06-build-plan.md` and re-run the affected gate; do not add new features.
