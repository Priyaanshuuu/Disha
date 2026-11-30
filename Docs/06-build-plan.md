# 06 — Build plan (ordered and approval-gated)

> Revised 29 Nov 2026. The earlier "two-day / ~32-hour" framing is kept only as historical hackathon context; the current instruction is **time is not the constraint**.
> **Execution order and the approval gate are controlled by `steps.md`.** This file says what each step contains, not permission to run ahead.

## 0. Definition of done: "more than an MVP"

**MVP** = talk → page-aware answer → highlight.

We add:

- interruption with cancel-and-recover, Bolna engine tuning and client ducking;
- safety/redaction and honest "not found";
- 2–3 verified flows backed by a polite offline crawl and hand-checked flow cards;
- language chip with a provider capability matrix and honest text-only degradation;
- immediate acknowledgement plus verified answer from the two-tier LLM design;
- per-turn telemetry, dev overlay and a recorded eval set;
- mock portal + backup video.

We explicitly **do not** add: auto-fill, OTP/CAPTCHA solving, mobile, 22-language voice quality, Chrome Web Store publishing, screenshot grounding, self-hosted Bolna/Python.

## 1. Pre-work (before Step 1)

- [ ] Paste Round 2 problem statement and judging criteria into `README.md §0`.
- [ ] Read the exact cut-off **time** in the hackathon dashboard if one applies.
- [x] Demo portals chosen 30 Nov 2026: **UIDAI** (real, public pages; `uidai.gov.in`) and the **local mock portal** (offline backup). A second real portal was not selected; do not claim one.
- [ ] Create/verify accounts: **Bolna** (with Web Call access), **Sarvam**, **Soniox or Bolna's multilingual transcriber**, chosen front LLM and strong reasoner provider. Record credits/limits.
- [x] Demo flows confirmed 30 Nov 2026: **UIDAI → Check Aadhaar update status** and **local mock → Check application status**. A third flow is not claimed.
- [ ] Confirm the Web Call SDK version available to the account; the older `/docs/sdks/web-call` path mentions v3.0.0 beta, the newer developer-resources path says v3.0.1 `[unverified]`.
- [ ] Create the monorepo: pnpm workspaces + Turborepo, strict TypeScript, `apps/extension`, `apps/web`, `packages/shared`, `packages/agent-config`, `packages/crawler`, `packages/evals`. **No `apps/agent` runtime.**

## 2. Milestones mapped to `steps.md`

| Milestone | Steps | Build | Acceptance test |
|---|---|---|---|
| **M0 Foundations** | 1–3 | Workspace, shared zod contracts, language matrix, typed Bolna config generator | Root typecheck/lint/test pass; generated config validates; no secret in extension bundle |
| **M1 Page layer** | 4–5 | Content script snapshot + redaction, signature detection, Shadow DOM overlay, scroll/tooltip | Correct highlight on mock portal and one real portal; zero sensitive values in payloads |
| **M2 Extension shell** | 6 | MV3 right-docked panel, background worker, states, consent, type-instead fallback | Unpacked extension loads; panel opens; states render; no console errors |
| **M3 Backend + bridge** | 7–8 | `/api/bolna-session`, WS hub keyed by `disha_session_id`, `turnId`, reconnect, timeouts | Two-panel routing test; stale `turnId` ignored; disconnect/reconnect works |
| **M4 Reasoning + functions** | 9–10 | `/api/page-plan` strong reasoner, Bolna custom functions with `pre_call_message` | Found / not-found / drift fixtures pass; each function returns through the bridge |
| **M5 Voice loop** | 11 | `@bolna/web-call` client, event → UI state mapping, clean call end | Real short call; mic permission; state transitions observed; call ends cleanly |
| **M6 Captions decision** | 12 | Transcript event investigation or approved reduced-caption path | Reduced captions explicitly approved 30 Nov 2026; F2 status updated honestly |
| **M7 Interruption + languages** | 13–14 | Ducking, stale-turn cancel, endpointing tuning, provider bake-off | Steps 13–14 implementation + deterministic tests passed 30 Nov 2026; Step 13 ≥8/10 laptop-speaker stops user-accepted without numbers; Step 14 live samples/native TTS verdict still pending before provider matrix is updated from results |
| **M8 Grounding + reliability** | 15–16 | Crawler/flow cards, per-turn trace, dev overlay, recorded eval set | ≥9/10 flow completion; p50/p95 recorded; redaction log scan clean |
| **M9 Safety + demo** | 17–18 | Adversarial safety script, disclosures, mock portal, backup video, judge Q&A | Cold-start demo twice with no live-site dependency; all claims evidenced |

Do not begin a milestone until the previous step is approved in `steps.md`.

## 3. AI coding tool loop

Replace the old "one milestone at a time" prompt with the one in `README.md §6`, which says:

```text
Work through steps.md ONE STEP AT A TIME...
I analyze, implement, validate with real commands/tests, report evidence,
then wait for "approved". If validation cannot be run, mark BLOCKED.
```

The three-line manual test format is still useful after a step is approved:

1. Load the extension and open a portal → side panel opens on the right.
2. Say/hit "highlight the status link" → orange ring appears on the correct link.
3. Focus an OTP field and request a snapshot → no field value appears in the panel, logs or network payload.

## 4. Degradation order if a capability is unavailable

This is no longer a clock-driven cut list; it is the order in which we honestly reduce scope when a provider or browser capability fails.

1. Missing Web Call transcript event → reduced-captions disclosure (approved 30 Nov 2026).
2. Bulbul v4 Flash unavailable → Bulbul v3; Malayalam/Odia stay on v3.
3. Third portal unavailable → two portals.
4. Dashboard polish unavailable → JSON flow cards edited by hand.
5. Multi-language voice unavailable → captions-only for everything except Hindi/English/Hinglish.
6. Semantic endpointing unavailable → Bolna engine endpointing 400–500 ms; push-to-talk if needed.
7. Recorded evals unavailable for a provider → do not claim that provider.

**Never cut:** redaction, honest not-found, cancel-on-interruption, mock portal, backup video, server-side session minting, typed config/validation.

## 5. Submission pack

- [ ] Extension zip built from a clean `pnpm build` (no dev keys, no `.env`).
- [ ] README with 5-line install: unzip → `chrome://extensions` → developer mode → load unpacked → pin icon.
- [x] Local demo console, offline mock fallback and talk-track/Q&A evidence matrix: `/`, `/mock-portal`, `/mock-portal/details`, `/demo/talk-track` (deterministic artifacts; no video claimed).
- [ ] 2-minute demo video plus per-beat backup clips from `01-product-spec.md §10` and `evals/step18-demo.md`.
- [ ] Repo link with `Docs/` included and commit history per approved step.
- [ ] One-page note: problem statement answered, judging criteria mapped to evidence, known limits stated plainly.
- [ ] Screenshots of panel, highlight, language chip, crawl dashboard, dev latency overlay.
- [ ] Explicit note on captions status and on "TypeScript in our repo, hosted Bolna runtime, no Python source".

## 6. Scope guardrails for the AI agent

- Ask before adding any feature not in `steps.md`.
- Never change safety rules in `03 §7` or claims in `README.md §8` without explicit approval.
- If Bolna's actual API/config differs from the documented shape, stop and report the mismatch; do not invent fields.
- Prefer an honest failure over a confident guess, especially for element selection.
