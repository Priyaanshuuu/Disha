# Step 16 — 10-turn rehearsal report

> Status: **deterministic fixture report**. This is not a live Bolna rehearsal and not proof of the demo SLOs. Live audio files and user-side call evidence are still pending.

## Recorded set

The Step 16 manifest is TypeScript-first in `packages/shared/src/evals.ts`. It contains ten utterances:

1. three Hindi task requests, one with an English on-screen label;
2. three Hinglish requests with code mixing;
3. two English requests;
4. one soft/noisy Hindi-English request;
5. one interruption phrase: `रुको, wo button nahi dikh raha`.

All `audioFile` fields are `null` until the exact demo laptop, mic and speaker setup is recorded. No recorded voice evidence is claimed here.

## Deterministic 10-run fixture result

| Metric | Result | SLO from `Docs/09` | Status |
|---|---:|---:|---|
| Cases | 10 | 10 | fixture only |
| Flow completion | 9/10 | ≥9/10 | fixture pass |
| First-try element | 9/10 | ≥90% | fixture pass |
| Barge-in stop | 1/1 under 1 s | ≥8/10 | **not proven**; only one interruption case |
| Ack p50 | 200 ms | <300 ms | fixture pass; Bolna SDK does not expose this live |
| Verified answer p50 | 1300 ms | ≤1400 ms | fixture pass |
| Verified answer p95 | 1800 ms | ≤2500 ms | fixture pass |
| Mean transcript error rate | 0.03 | no fixed threshold | recorded |
| Latin label preservation | 9/10 | exact label required | fixture pass |
| Language correctness | 10/10 | correct language | fixture pass |
| Sensitive value hits | 0 | 0 | fixture pass |

## Per-run fixture table

| Run | Case | Flow | First try | Barge-in | Ack ms | Answer ms | Notes |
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

## Redaction scan (deterministic)

`npm run scan:trace-log --workspace @disha/web` scanned `logs/turn-trace.ndjson`: **35 lines, 5 patterns, 0 sensitive value hits**. The patterns cover URLs, emails, long digit runs, Aadhaar-style `dddd dddd dddd` and PAN-style `ABCDE1234F`. This scan is repeatable but only covers the deterministic fixture/test events written so far; it is not a live rehearsal audit.

## Live evidence still required

- Ten real rehearsals on the demo laptop with recorded audio files.
- Ten real interruption attempts before claiming ≥8/10.
- Live ack timing from a Bolna pre-call-message hook or webhook; the installed `@bolna/web-call` v3.0.1 SDK exposes no transcript or pre-call-message event, so the panel writes `ack` as `unavailable` on live calls.
- Live TTS first-audio timing from Bolna debug or webhook; the panel writes `tts` as `unavailable` on live calls.
- Redaction scan of the live `logs/turn-trace.ndjson` after those rehearsals.

No README claim should use these fixture numbers as live results.
