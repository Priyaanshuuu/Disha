# 06 — Two-day build plan (~32 focused hours + buffer)

> Revised 28 Nov 2026. Planning against the **29 Nov** submission with an exact cut-off time to be confirmed in the dashboard (`README.md §0`).
> Follow one milestone at a time. Commit after each, then run its 3-line manual test. Do not start the next milestone until the acceptance test passes.

## 0. Definition of done: "more than an MVP"

**MVP** = talk → page-aware answer → highlight.

We add, in the same two days:
- interruption with cancel-and-recover, adaptive barge-in and client ducking;
- safety/redaction and honest "not found";
- 2–3 verified flows backed by a polite offline crawl and hand-checked flow cards;
- language chip with a capability matrix and honest text-only degradation;
- per-turn telemetry, dev overlay and a recorded eval set;
- mock portal + backup video.

We explicitly **do not** add: auto-fill, OTP/CAPTCHA solving, mobile, 22-language voice quality, Chrome Web Store publishing, screenshot grounding.

## 1. Pre-work (30 minutes, before M0)

- [ ] Paste Round 2 problem statement and judging criteria into `README.md §0`.
- [ ] Read the exact cut-off **time** in the hackathon dashboard.
- [ ] Pick 2 demo portals (plus one backup) and write their URLs here: `<portal A>`, `<portal B>`, `<backup>`.
- [ ] Create/free-tier accounts: LiveKit Cloud, Sarvam, chosen LLM provider. Record remaining credits.
- [ ] Confirm the two demo flow names and write them here: `<flow 1>`, `<flow 2>`, `<flow 3>`.
- [ ] Create the monorepo: pnpm workspaces + Turborepo, strict TypeScript, `apps/extension`, `apps/web`, `apps/agent`, `packages/shared`, `packages/crawler`, `packages/evals`.

## 2. Milestones

| # | Hours | Build | Acceptance test |
|---|---:|---|---|
| **M0 Skeleton** | 2 | Next.js app with `/api/token` signing short-lived LiveKit JWTs; extension manifest + side panel boots; Node agent worker connects to the room | Panel shows "Disha connected"; no secret in extension bundle; room token expires |
| **M1 Page tools** | 3 | Content script snapshot builder, redaction classifier, zod RPC schemas, `page.snapshot/highlight/scrollIntoView/describe`, Shadow DOM overlay | Highlight the right button on the mock portal and one real portal; a password/OTP/Aadhaar field produces no value in any payload |
| **M2 Voice loop** | 4 | Mic → LiveKit → Sarvam `codemix` STT → LLM with page tools → `bulbul:v3` TTS; grey/final captions | Say the Hindi task; correct element highlighted; spoken instruction matches `01-product-spec.md` conversation rules |
| **M3 Turn-taking** | 3 | TurnDetector + local fallback, dynamic endpointing, adaptive interruption, cancel in-flight turn, client ducking | Interrupt mid-sentence ≥8/10 on laptop speakers; speech stops <1 s; no stale audio after stop |
| **M4 Safety & honesty** | 2 | Sensitive-field script, "not found" + one clarifying question, language chip, type-instead fallback | Sensitive step says "fill this yourself"; unknown button yields honest not-found, not a guess |
| **M5 Offline crawl** | 3 | Crawlee + Playwright crawler, robots/sitemap, 2 portals, flow-card schema, Next.js dashboard list, `/api/flows` | A hand-approved flow card drives step 1; crawl log records robots rules, rate and timestamp |
| **M6 Reliability hardening** | 3 | STT/TTS/LLM FallbackAdapters, RPC timeouts, reconnect/rejoin, state machine, dev metrics overlay | Kill STT provider mid-session → next turn speaks via fallback; disconnect network → panel reconnects; overlay shows stage timings |
| **M7 Languages** | 2 | Capability matrix in `packages/shared`, auto-detect chip lock, Hindi/English/Hinglish deep test, 2 smoke languages, captions-only policy | Detected language locks chip; a TTS-unsupported language produces text + disclosure, never a wrong voice |
| **M8 Evals** | 3 | Recorded audio set, WER/CER spot checks, 10 rehearsals, text simulations, latency table | Flows ≥9/10; barge-in ≥8/10; p50 ≤1.4 s recorded in `09-reliability-and-evals.md` |
| **M9 Demo polish** | 3 | Mock portal fallback, backup video for each beat, pitch line, judge Q&A from `README.md §7` | Two-minute script runs end to end with no live-site dependency |
| **M10 Submission + docs** | 2 | Zip, install steps, video, final doc consistency pass | Submission pack complete; all claims match `README.md §8` |
| **Buffer** | 3 | Fix only the worst observed failure; no new features | Re-run M8 acceptance |

Total: ~32 focused hours + 3 h buffer. Two working days at ~16–17 focused hours each is tight but possible if scope is held.

## 3. After each milestone (AI coding tool loop)

```text
Implement only this milestone. Use TypeScript for everything.
Follow README.md §4 decisions, 03 for the extension/RPC, 02 and 09 for voice logic,
08 for crawling. No secrets in the extension. Do not add features outside the milestone.
When done: commit, then give me exactly three manual test steps and the expected result.
Stop and wait for my "go" before the next milestone.
```

Manual test format example (M1):
1. Load the extension and open a portal → side panel opens on the right.
2. Say/hit "highlight the status link" → orange ring appears on the correct link.
3. Focus an OTP field and request a snapshot → no field value appears in the panel, logs or network payload.

## 4. Cut list (apply in this order if behind)

1. Bulbul v4 Flash / custom TTS adapter → stay on `bulbul:v3`.
2. Third portal → keep two.
3. Dashboard polish → JSON flow cards edited by hand.
4. Multi-language smoke → captions-only disclosure for everything except Hindi/English/Hinglish.
5. Adaptive interruption → VAD-only with push-to-talk button.
6. Text simulations → recorded rehearsals only.

**Never cut:** redaction, honest not-found, cancel-on-interruption, mock portal, backup video, token signing outside the extension.

## 5. Submission pack (M10 checklist)

- [ ] Extension zip built from a clean `pnpm build` (no dev keys, no `.env`).
- [ ] README with 5-line install: unzip → `chrome://extensions` → developer mode → load unpacked → pin icon.
- [ ] 2-minute demo video, plus per-beat backup clips listed in `01-product-spec.md §10`.
- [ ] Repo link with `docs/` folder included and commit history per milestone.
- [ ] One-page note: problem statement answered, judging criteria mapped to evidence, known limits stated plainly.
- [ ] Screenshots of the panel, the highlight, the language chip, and the crawl dashboard.

## 6. Scope guardrails for the AI agent

- Ask before adding any feature not in the milestone table.
- Never change the safety rules in `03 §7` or the claim list in `README.md §8` without explicit approval.
- If a provider's API differs from the documented shape, stop and report the mismatch rather than inventing an API.
- Prefer an honest failure over a confident guess — especially for element selection.
