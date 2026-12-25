# 10 — Sarvam end-of-year hackathon: gap analysis (Disha vs uncDoIt)

> Created 30 Nov 2026. Purpose: compare Disha with a similar hackathon-winning project and list what Disha should add/fix before a Sarvam end-of-year hackathon submission.
> Evidence basis: Disha code/docs in this repo (`README.md`, `Docs/*`, `apps/*`, `packages/*`, `evals/*`) and uncDoIt public repo (`https://github.com/AsmaSid11/uncDoIt`, README + `backend/API.md` + `backend/app/main.py` + `extension/manifest.json` + `extension/content.js`, fetched 30 Nov 2026).
> Tagging: **[observed]** = seen in code/docs; **[judgement]** = product/submission recommendation; **[unknown]** = cannot confirm (including Sarvam's actual judging rubric).

## 1. What uncDoIt did well (why it reads like a winner)

**[observed]** From uncDoIt README/code:

- **Instant pitch clarity.** One-line value prop: "A GPS for the web" + "11 Indian languages" + one-step-at-a-time walkthrough. Problem/solution fits in one screen.
- **Demo is obvious.** 6-step usage flow, works on "any website" story (PAN form / Amazon / banking portal examples), clear before/after user action.
- **Low-friction setup.** Two prerequisites, copy-paste backend run commands, load-unpacked extension, `.env` with two keys, health/docs endpoints.
- **End-to-end voice in the happy path.** User types goal (or voice bridge exists), backend returns next instruction + base64 TTS audio, extension plays audio automatically and shows a Play/Pause fallback.
- **Auto-advance UX.** Watches click/type/scroll completion and advances after the user follows the highlight; survives page navigation via session checkpoint (`sessionStorage`).
- **Simple architecture story.** One diagram, one API call per step, explicit request/response examples in `backend/API.md`.
- **Submission packaging.** Winner badge, team, license, tech stack table, supported-language table, screenshots-ready structure (README makes the demo easy to understand even without running).
- **Language proof is concrete.** 11 named languages with codes; language auto-detected from query.

**[judgement]** For hackathons, uncDoIt wins on clarity, demoability, and "works now" feeling, even though its engineering is simpler/riskier than Disha.

## 2. Where Disha is already stronger than uncDoIt

**[observed]**

- **Safety/privacy by design.** Sensitive-field redaction before snapshot/logging (`packages/shared/src/safety.ts`, `apps/extension/src/page/redaction.ts`), no submit/pay/CAPTCHA/OTP/Aadhaar/PAN handling, explicit refusal behavior, safety scan scripts.
- **Grounded reliability.** Live DOM snapshot is source of truth; flow cards are hints; stale-turn cancellation; bridge timeouts; structured zod contracts across extension/web/shared.
- **Real voice-runtime architecture.** Bolna Web Call + STT/TTS/VAD/turn-taking + session minting + WS bridge + strong reasoner separation (`Docs/02`, `apps/web/server.ts`, `apps/web/lib/bridge-hub.ts`).
- **Evaluation discipline.** Telemetry schema, SLO targets, fixture evals, bake-off scaffolding, deterministic scans (`packages/shared/src/telemetry.ts`, `evals/*`).
- **Offline/local fallback.** Mock portal, demo console, talk track, dashboard, Docker quick start.
- **Engineering quality.** Monorepo TypeScript, 51 test files, typed contracts, build/lint/test/scan scripts.

**[judgement]** Disha has more substance. The main gap is not "can it be engineered" but "can judges understand, trust, and feel it in 2 minutes?"

## 3. Gaps Disha should close for Sarvam submission

Priority: **P0 = must do before submission**, **P1 = strong differentiator**, **P2 = nice to have**.

### P0 — Submission clarity and demo proof

| Gap | Disha current state [observed] | uncDoIt reference [observed] | What to add/fix |
|---|---|---|---|
| No single winning README story | Root has no top-level product README; main story is spread across `Docs/README.md` + many docs. | One README carries problem, solution, architecture, setup, usage, languages, team, license. | Add a top-level `README.md` (or make root README the submission front page) with 30-second pitch, 60-second demo GIF/video, 3-step setup, architecture diagram, supported languages, safety limits, live vs fixture evidence. |
| No visual proof | Screenshots/video listed as TODO in `Docs/06-build-plan.md`; eval says video/cold-start pending. | README is demo-oriented and easy to visualize; usage is concrete. | Record a 60–120s demo video + 4 screenshots: side panel, page highlight, Hinglish interruption/recovery, safety refusal. Put assets in `Docs/assets/` and embed in README. |
| Setup is heavier than it looks | Needs web server + extension build/load + Bolna keys for live voice; Docker helps web only (`DOCKER.md`). | Simple backend + extension load. | Add a "judge quickstart" section with 2 paths: (A) no-keys local UI demo (`docker compose up --build`, open `/` and `/mock-portal`), (B) full live voice demo (env vars + extension). Make path A work in <2 minutes. |
| Product name/positioning is split | "Disha" in docs, package names `@disha/*`, but submission identity not packaged. | Strong name + tagline + winner context. | Pick one tagline for Sarvam: e.g. "Disha — voice GPS for Indian government portals" / "Sarvam-powered voice guide for public websites". Use consistently in README, demo page, panel. |
| "Why Sarvam" is buried | Sarvam is used (Bulbul/Saaras, language matrix) but the hackathon-facing value is not centered. | Explicitly shows Gemini + Sarvam roles. | Add a "Built with Sarvam" section: which Sarvam models/components are used, why they matter for Indian languages, and what fallback exists. Keep claims verifiable. |

### P0 — Product feel in demo

| Gap | Disha current state [observed] | uncDoIt reference [observed] | What to add/fix |
|---|---|---|---|
| No obvious "play voice" proof in UI story | Reduced captions approved; voice depends on Bolna live call; no simple audio playback artifact in README. | Returns `audio_base64` and plays instruction audio; Play/Pause fallback. | For demo mode, add a visible "Voice playing / Replay last instruction" state and capture it on video. If live TTS unavailable, show a canned demo clip or explicit "text-only fallback" label. |
| Auto-advance / next-step feel is less crisp | Page change detection exists, but the submission doesn't showcase "I clicked, it moved on" as the hero moment. | Explicit auto-advance on click/type/scroll and checkpoint resume. | Make the demo script show: instruction -> user click -> automatic next highlight. Add a visible step counter/progress and "watching for your click" state in panel/video. |
| Onboarding is technical | Extension + backend + Bolna IDs/keys + agent config. | Enter goal in popup and start. | Add a first-run checklist UI in side panel: backend reachable, session mint configured, extension connected, mic permission, active tab supported. Show green/red status. |

### P1 — Technical credibility / differentiation

| Gap | Disha current state [observed] | uncDoIt reference [observed] | What to add/fix |
|---|---|---|---|
| Public API/demo contract not packaged | APIs exist but no single submission-facing API doc like uncDoIt's `API.md`. | Clear endpoint table + request/response examples. | Add `Docs/api.md` (or root `API.md`) for `/api/bolna-session`, `/api/page/*`, `/api/page-plan`, `/api/trace`, `/bridge` WS protocol, with sample payloads and safety notes. |
| Language claim is easy to misread | Matrix is nuanced (ASR/TTS/captions-only) but subtle. | Simple 11-language table. | Add a "Language support" table in README with columns: UI language, STT, TTS, status (`deep-tested`/`smoke`/`text-only`), evidence. Keep the honest "not all 22 voiced" line. |
| Evidence is strong but hidden | Eval/scan artifacts exist in `evals/` and scripts. | Winner badge/social proof visible. | Add an "Evidence" section: test count, safety scans, fixture eval summary, and clearly labeled pending live evidence. Link to `evals/step16-rehearsal.md`, `step17-safety.md`, `step18-demo.md`. |
| No simple hosted/public demo URL story | Docker/local run exists; no public deployment noted. | Local run; still easy. | If possible, deploy web demo (mock portal + dashboard + talk track) to a public URL; keep secrets server-side. If not, provide a 1-command local demo and a video. |
| Flow-card text encoding corruption | `apps/web/data/grounding/flow-cards.json` contains mojibake in Hindi/Bengali hints/say strings. | N/A. | Fix encoding to UTF-8, add a test that approved flow cards round-trip as valid Unicode and contain expected scripts/labels. |

### P1 — Sarvam-hackathon positioning

| Gap | Why it matters [judgement] | What to add/fix |
|---|---|---|
| Sarvam value proposition not front-and-center | Sarvam judges will likely care about meaningful Indian-language voice use. | Make Sarvam usage the headline: Sarvam STT/TTS choices, Hinglish/Bengali handling, voice-first accessibility, real public-service use case. |
| "Next billion users" framing is less emotional than uncDoIt | uncDoIt frames the user pain sharply. | Add a 20-second story: citizen on a government portal, language barrier, OTP fear, Disha points and speaks in their language without taking control. |
| Accessibility story is underexposed | Product has accessibility intent but not showcased. | Demo large highlight, spoken instruction, type-instead fallback, reduced-motion/static ring, no-sensitive-field rule. Add an accessibility checklist in README. |
| Impact surface is narrow in demo proof | Only 2 approved flows; UIDAI not fully live-proven. | Keep scope honest, but show generalization carefully: "works on any supported page by live DOM snapshot; verified flows = X, Y". Add one more safe public demo flow if time permits. |

### P2 — Polish

- Add `LICENSE` file (uncDoIt has GPL-3.0; Disha currently has no root license file observed). Pick license intentionally.
- Add `CONTRIBUTING` / "how to verify" commands in root README (`npm run typecheck`, `npm run test`, `npm run build`, scans).
- Add a short architecture GIF or diagram image (current diagram is ASCII in docs).
- Add a "known limits" block near top (not buried): no live captions, no form filling, live evidence pending for some metrics.
- Clean stale placeholders (`Docs/README.md` still has paste-here problem statement/judging criteria).
- Fix root metadata inconsistencies (root package has `@eslint/js@^10` / `eslint@^10` while `apps/web` uses eslint 9; lockfile present but `node_modules` absent) before a clean judge install.

## 4. Sarvam-focused submission checklist

**[unknown]** Sarvam's exact rubric, deadline, required form, and judging weights were not available in this repo. Confirm them from the official hackathon page/portal before final submission.

Use this checklist once the rubric is known:

- [ ] Paste Sarvam problem statement, judging criteria, and required deliverables into `Docs/README.md` (replace placeholders).
- [ ] Map each judging criterion to one concrete artifact (demo moment, metric, code path, doc).
- [ ] Put Sarvam integration in the first 30 seconds of the demo/video.
- [ ] Show one full success flow end-to-end (voice -> highlight -> user click -> next step).
- [ ] Show one safety moment (OTP/Aadhaar refusal) and one recovery moment (interruption / not found).
- [ ] Show language support honestly (Hindi/English/Hinglish + Bengali smoke if stable; otherwise label as smoke).
- [ ] Publish repo with clean root README, setup, demo video, screenshots, and license.
- [ ] Do not claim: auto-submit, captcha solving, 22-language voice quality, live SLOs without measurement, or full UIDAI crawl.
- [ ] Run before submit: `npm run typecheck && npm run lint && npm run test && npm run build && npm run scan:client-bundle --workspace @disha/web && npm run scan:trace-log --workspace @disha/web && npm run scan:safety --workspace @disha/web && npm run scan:demo --workspace @disha/web`.

## 5. Suggested 2-minute Sarvam demo script (Disha)

1. **0:00–0:15 — Problem.** "Government portals are hard; language and UI jargon block citizens." Show UIDAI/mock portal.
2. **0:15–0:45 — Core win.** Speak in Hindi/Hinglish: "Aadhaar update status check karna hai". Disha highlights the right control and speaks the instruction.
3. **0:45–1:05 — Trust.** User clicks; next step appears. Point out "live page snapshot, not hardcoded selector".
4. **1:05–1:25 — Safety.** Ask for OTP/Aadhaar help; Disha refuses to read/type and guides safely.
5. **1:25–1:45 — Sarvam/India angle.** Show language chip / Bengali or Hinglish support and explain Sarvam STT/TTS + fallback honesty.
6. **1:45–2:00 — Close.** "Voice GPS for public services" + what's verified + what's next (more approved flows, richer captions).

## 6. Minimum docs to add next

- `README.md` (root) — submission front page.
- `Docs/api.md` — endpoint/WS contract for judges/teammates.
- `Docs/assets/` — screenshots + demo thumbnail.
- `Docs/demo-script-Sarvam.md` — timed script + fallback lines.
- `LICENSE` — explicit license.

These are packaging/docs additions; they should not weaken Disha's existing safety rules or claim boundaries.
