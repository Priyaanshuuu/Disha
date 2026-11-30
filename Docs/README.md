# Disha — a voice-first, multilingual guide for Indian government websites

> Working title. Prepared 28 Nov 2026 for the Scaler × Wispr Flow hackathon (*India Runs on Voice*), Round 2.
> **Revised 29 Nov 2026 for the Bolna-based build: TypeScript in our code, hosted Bolna voice runtime, Next.js backend, Chrome side panel, live + offline crawling.** Earlier LiveKit design was replaced after researching Bolna's Web Call SDK and Indic providers. Research is in `07-sources.md`; execution protocol is in `steps.md`.
> Written to be read by you **and** by an AI coding tool (Codex / Cursor / Claude Code).
>
> Tags used in these notes:
> **[verified]** = read in official docs or on the official hackathon page on 28–29 Nov 2026.
> **[judgement]** = my engineering opinion, so test it.
> **[unverified]** = I could not confirm it. Check before relying on it.
> Where an official source and a secondary source disagree, the discrepancy is spelled out rather than hidden.

---

## 0. Two checks before you write any code

**1. Deadline — historical context only.** The official hackathon page lists Round 2 like this: problem statement live **27 Nov**, build submission **29 Nov**, shortlist **2 Dec**, finale on campus **13 Dec** [verified]. A cached copy showed 30 Nov and press coverage says 29 Nov. The exact cut-off time is still behind your dashboard and must be pasted below. **Current instruction: time is not the constraint.** Do not compress or cut steps to satisfy the old two-day framing; `steps.md` controls the order and `06-build-plan.md §4` is now a degradation order for real capability failures, not a clock-driven cut list. Scope is still **more than a bare MVP** (interruption, safety, crawl grounding, telemetry, honest fallbacks), but it does not try to ship auto-fill, 22-language demo quality or a published extension.

**2. Problem statement and judging criteria.** In Round 2 *everyone gets the same problem statement*, and the judging criteria are published inside the round details [verified]. Both sit behind your login, so I could not read them. Paste them here and check that your demo story answers them:

- Problem statement: `<paste here>`
- Judging criteria: `<paste here>`
- What to submit (link / video / repo / form): `<paste here>`

If the statement is about something other than "guide me through a government website" (for example grievance filing), keep the engine described below and change only the demo story. The engine can guide *any* multi-step task on *any* site.

---

## 1. What we are building

A **Chrome extension with a side panel**. The citizen opens a government website, opens Disha, and says in their own language what they want to do:

> "मुझे देखना है कि मेरा PAN आधार से लिंक है या नहीं।"

Disha reads the live page, finds the next thing to click, **highlights it on the screen**, and tells the user in their language what to do and why. The user clicks. Disha notices the page changed and gives the next step. The user can interrupt at any time ("ruko, wo button nahi dikh raha"), and Disha stops talking and fixes the problem.

Hard rules:

- Disha **guides**; the user clicks.
- Disha never submits a form, never pays, never solves a captcha, and never touches Aadhaar / OTP / password / PAN fields.
- Disha says "I can't find that on this page" instead of guessing.

### Where this sits among things that already exist

| What exists | What it does | Gap Disha fills |
|---|---|---|
| Bhashini web translation plugin | Translates a site's text into Indian languages when the site owner installs it [verified] | Translation is not the same as knowing which button to press. It also needs the site owner. |
| NIC "Jigyasa" | A plug-in conversational layer that a government site integrates (Oct 2025) [verified] | Each department must integrate it. Disha works from the user's side on any site. |
| Jugalbandi (OpenNyAI / AI4Bharat) | WhatsApp assistant that answers questions about schemes, by voice or text [verified] | Answers information questions. It does not walk you through a portal. |
| Ordinary chatbots | Answer in text | They cannot see your screen. |

---

## 2. Verdict: is the scope realistic?

**A focused prototype: yes. A general "works on every government site" agent: no.**

What is realistic, and enough to impress:

- A side-panel assistant you talk to in Hindi, English and mixed Hinglish, plus one or two more Indian languages.
- It reads the live page, finds the right button / menu / field, **highlights it**, and explains the next step in your language.
- You can interrupt it mid-sentence and it recovers.
- It walks **one to three pre-tested flows** end to end, and gives honest "not found" answers everywhere else.

What is *not* in the current demo scope (call it roadmap):

- Auto-filling forms, solving captchas, handling OTP or Aadhaar steps. This is also undesirable (see `05`).
- A mobile app or mobile browser. Chrome extensions do not run on mobile Chrome.
- 22 languages at demo quality. Speech recognition covers them, but speech *output* voices cover fewer (see `04`).
- Chrome Web Store publishing. Review takes time. Ship a zip, install steps and a demo video.

Confidence [judgement]: the core loop (talk → page-aware answer → highlight) can work with focused effort **if** we use hosted Bolna for the voice runtime and keep our own source TypeScript. Confidence is low if we add auto-clicking, many sites or many languages.

**Language scope, made explicit.** Bolna lets us mix providers per language: **Soniox** for native code-switching in Hindi/English/Hinglish, **Sarvam `saaras:v4`** for Bengali and its other 11 exposed Indic languages plus keyterms, and other Bolna transcribers for the rest. Speech *output* covers roughly 10–11 languages through Bulbul voices [verified — `04-indic-stack-and-providers.md`]. The build deep-tests Hindi, English and Hinglish, smoke-tests **Bengali** (chosen 30 Nov 2026; live samples still pending), and degrades unverified languages to honest text-only guidance. "All 22 eventually" is the product direction, not a demo claim.

**Code-language note.** We use **hosted Bolna, not self-hosted Bolna core**, so **no Python enters our codebase**. Our extension, backend, bridge, typed agent config and background reasoner are all TypeScript. The voice engine itself is a hosted runtime configured by typed JSON we generate from TS — not a TypeScript source file we own. This distinction is deliberate and should be stated to judges.

---

## 3. Architecture at a glance

```
  Citizen's Chrome                                      Hosted / backend
 ┌────────────────────────────────┐        ┌───────────────────────────────────┐
 │ Any government website         │        │ Bolna hosted voice runtime        │
 │  Content script (eyes + hands) │        │  Web Call audio  ◄──► side panel  │
 │  - redacted element map        │        │  Fast/front LLM (only voice out)  │
 │  - highlight / scroll / tip    │◄──WS───│  Strong reasoner runs in Next.js  │
 │ Side panel (@bolna/web-call)   │        │  Custom functions → Next.js APIs  │
 │ mic, orb, caption disclosure  │        └───────────────┬───────────────────┘
 └───────────────┬────────────────┘                        │ HTTPS
                 │ HTTPS                     ┌─────────────▼───────────────────┐
        ┌────────▼─────────────┐              │ Next.js App Router (TypeScript) │
        │ /api/bolna-session   │◄─────────────│ - page-tool bridge + WS hub     │
        │ /api/page/*          │              │ - /api/page-plan strong reasoner│
        │ /api/page-plan       │              │ - flows, crawl, dashboard, mock │
        └──────────────────────┘              └─────────────────────────────────┘
  TypeScript in our repo; no Python. Provider keys stay server-side. Flow cards
  from the offline crawler are hints; the live snapshot is the source of truth.
```

How one turn flows:

1. The user speaks. `@bolna/web-call` sends mic audio to the hosted Bolna agent over WebRTC.
2. Bolna transcribes with **Soniox** for Hindi/English/Hinglish, or Sarvam/another provider for other languages.
3. Bolna's fast/front LLM calls a custom function such as `page_plan` or `page_snapshot`. The function is an HTTP call to **Next.js**, which relays it over a WebSocket to the side panel and then to the content script.
4. The **strong reasoner** in Next.js reads the redacted live snapshot plus approved flow cards and returns zod-validated step JSON: `{ targetId, confidence, evidence, sayHi, sayEn }`. Low confidence → honest "not found".
5. The fast/front LLM speaks only that verified result; the page shows the highlight. `pre_call_message` provides a sub-300 ms acknowledgement while reasoning runs.
6. If the user interrupts, Bolna's engine/VAD stops playback; the client ducks audio locally, invalidates the old turn ID, cancels pending page work and clears stale highlights, then starts the new turn [implemented 30 Nov 2026; live 10-interruption drill pending].

Page-plan diagnostics are written as redacted newline-delimited JSON to `logs/agent-events.ndjson` (git-ignored) and to the server console with the `[disha-agent-log]` prefix. Each request/response pair records the live snapshot metadata, approved crawl-card metadata when present, drift codes, and the exact `sayHi` / `sayEn` / `sayBn` text returned to Bolna. It never records credentials, raw snapshot text, OTP fields or full source URLs. The Bolna function route now attaches an approved card when the live URL/hint matches one; when the card is stale, its selector hints are stripped and `X-Disha-Card-Drift` reports the reason. The live snapshot still wins.

Step 15 grounding uses two demo portals chosen on 30 Nov 2026: **UIDAI** (`uidai.gov.in`) for a real public-page flow and the **local mock portal** (`/mock-portal`) as the offline backup. UIDAI's public robots file and sitemap were observed, and the UIDAI card was hand-written from labels actually seen on the public homepage; no full automated crawl of UIDAI was executed and no second real portal is claimed. `/dashboard` shows approved cards, drafts, crawled-page provenance and diffs.

---

## 4. Key decisions

| Decision | Choice | Why | Fallback |
|---|---|---|---|
| Code language | **TypeScript in our repo; no Python** | Extension, Next.js, typed config and reasoner share schemas. Hosted Bolna means we never self-host its Python core. | None — locked |
| Voice runtime | **Hosted Bolna agent** + `@bolna/web-call` v3 in the side panel | Browser WebRTC audio with AEC/NS/AGC, TURN, ephemeral single-use sessions; strong multilingual provider choice [verified 29 Nov 2026]. No agent worker in our repo. | Recorded demo / Gemini Live API (roadmap) |
| Backend | **Next.js App Router** | `/api/bolna-session` mints sessions, `/api/page/*` are Bolna custom-function targets, WS hub relays to the panel, plus flows, crawl, dashboard and mock portal. No secret in the extension. | A small Express service |
| Speech to text | **Soniox multilingual** for Hindi/English/Hinglish; **Sarvam `saaras:v4`** for Bengali + its other 11 exposed Indic languages and keyterms | Soniox has native code-switching and per-token language ID; Sarvam v4 is the strongest Indi-focused option on Bolna [verified 29 Nov 2026]. The generator now switches providers by language [implemented 30 Nov 2026]. | Other Bolna transcribers per language → text-only |
| Text to speech | **Sarvam Bulbul v4 Flash / v3** inside Bolna | Indian voices, streaming; use v3 for Malayalam/Odia [verified 29 Nov 2026]. | Another Bolna TTS provider → captions-only with disclosure |
| Turn-taking | **Bolna engine settings**: VAD, endpointing, interruption handling; Web Audio local-speech ducking in panel | Bolna handles turn detection in its runtime; we tune and measure rather than reimplement [verified]. The SDK has no local mic-level event, so ducking uses a second silent mic stream [implemented]. | Push-to-talk button |
| Two-tier reasoning | **Fast/front LLM speaks; strong reasoner in Next.js returns zod JSON** | Fast acknowledgement via `pre_call_message`, verified step from strong model. Only one TTS owner avoids races [judgement]. | Single LLM with longer replies |
| Page understanding | Compact **redacted element map** over HTTP/WS bridge, never raw DOM | Smaller context is faster and hallucinates less. The bridge is our own TS code. | Screenshots (explicitly cut) |
| Crawling | **Live snapshot + polite offline crawl of 2–3 portals** | Live DOM handles logged-in state and drift; offline crawl builds hand-verified flow cards. Cards are hints, never authority. | Hand-written flow cards + mock portal if crawling is blocked |
| Reliability | Timeouts, turn IDs, reconnect, state machine, custom metrics, recorded evals | Reliability prioritised over features; see `09-reliability-and-evals.md`. | Captions-only mode with an honest apology |
| Captions | **Reduced scope approved 30 Nov 2026:** no live transcript event | SDK exposes state, media permission, call start/end, error and volume only [verified]; no data channel enabled. | Audio + highlighted tooltip only, disclosed |
| Language policy | Provider mix on **input**, ~10–11 on **output**, text-only elsewhere | ASR coverage exceeds TTS coverage. Never claim 22 at demo quality. | Nearest available voice with explicit disclosure |
| Autonomy | Guide-first. Only harmless auto-actions (scroll, open a menu) with confirmation | OTP, captcha and login steps need the human; trust | None |
| Demo | 2–3 pre-tested flows + a backup video | Live government sites are slow, change layout, and show captchas | Local mock portal |

---

## 5. Doc map

| File | What is inside | Read it when |
|---|---|---|
| `01-product-spec.md` | Users, UX, conversation design, requirements, demo script | Before designing screens |
| `02-voice-pipeline-design.md` | VAD, turn-taking, ASR, language handling, LLM, TTS, interruption, latency budget, fallbacks | Before touching the agent |
| `03-extension-and-page-guidance-design.md` | Extension structure, mic permission, page snapshot, tools, highlighting, safety rules | Before touching the extension |
| `04-indic-stack-and-providers.md` | Language coverage, provider comparison, code-mixing, costs, bake-off plan | Before choosing providers or languages |
| `05-challenges-and-risks.md` | Everything that can go wrong, with mitigations | Before the demo and when stuck |
| `06-build-plan.md` | Ordered milestones mapped to `steps.md`, degradation order, submission pack, scope guardrails | For the full build shape |
| `07-sources.md` | Links, what each is good for, and what I could not verify | When you need to check a claim |
| `08-crawling-design.md` | Live page reading + polite offline crawler, flow cards, data model, legal limits | Before touching the crawler or flow cards |
| `09-reliability-and-evals.md` | State machine, SLOs, fallbacks, observability, tests and rehearsals | Before touching reliability logic |
| `steps.md` | Ordered build steps and the analyze → validate → approve protocol | **Before writing any code; one step at a time** |
| `DOCKER.md` (repo root) | One-command Docker/Compose startup | When cloning the repo for a quick demo |
| `Disha-Submission-Pack.pdf` (repo root) | Submission-ready PDF summary with evidence labels and claim boundaries | When submitting or explaining the project |
| `Docs/Disha-Submission-Pack.html` | Editable print source for the submission PDF | When updating the submission pack |

---

## 6. Using these files with an AI coding tool

Put the folder in your repo as `/docs`. Then dictate (with Wispr Flow) or paste:

```text
You are helping me build "Disha" for a hackathon with a hard deadline.
Read README.md and every file in /docs first, especially steps.md.
Work through steps.md ONE STEP AT A TIME. Never start the next step without my approval.
For the current step: analyze it, implement it, then validate it with real commands/tests
(typecheck, unit/integration tests, browser checks where possible). Report the evidence.
If validation cannot be run, mark it BLOCKED and ask me; do not claim success.
Rules: TypeScript only in our repo. Hosted Bolna voice runtime, no Python, no self-hosted core.
No secrets inside the extension; provider keys stay server-side.
Commit after each approved step, then give me a short manual test and wait for "approved".
```

Keep a short clip or screenshots of you building by voice. The hackathon's whole premise is building by talking [verified], and a similar Wispr hackathon scored "how you used voice to build" as part of judging [verified for that event only; this event's criteria are [unverified]].

---

## 7. Pitch angle and likely judge questions

Pitch in one line: **"Government portals are built for people who already know the process. Disha is a voice guide that sits on top of any portal and points at the button, in your language."**

Why it matches the theme: the hackathon's theme is "Build for India. In your language." and one track is civic services [verified].

| Likely question | Short answer |
|---|---|
| "Bhashini already translates websites." | Translation is not guidance. People still don't know *which* step comes next. Disha can use Bhashini for translation later. |
| "How do you stop hallucinated steps?" | Answers are grounded in the live page through tools, plus a few human-written flow cards drafted from observed public labels. User walkthrough sign-off is still pending. If it can't find something it says so. |
| "What about privacy?" | Sensitive fields are never read or sent. No audio is stored by default. DPDP Rules were notified in Nov 2025 with an 18-month phase-in [verified]. |
| "Will departments allow this?" | It runs on the user's side, reads the page like a screen reader, and never submits anything. The roadmap offers an official embed. |
| "Why not an app?" | Prototype speed. Many users reach these portals on a desktop through cyber cafés or service centres [judgement — validate]. A mobile path comes later. |
| "Who uses it first?" | Operators who help many people with the same portals, and first-time citizens. [judgement] |
| "Do you claim all 22 languages?" | We use a provider mix inside Bolna: Soniox for Hindi/English/Hinglish code-switching, Sarvam v4 for Bengali and the other 11 Indic languages it exposes there, others where verified. Voices cover about 10–11. Bengali is wired end to end but not native-verified until live samples land. Where there is no voice, Disha shows the step in text and says so. 22 is the direction, not the demo claim. |
| "Are you scraping government sites?" | We read the page the user is on, like a screen reader. Separately, a polite TypeScript crawler checks robots.txt and sitemaps for allowlisted public portals to draft flow cards; user walkthrough sign-off is still pending. No login, CAPTCHA or personal data is collected. No full UIDAI crawl was run for this demo. See `08-crawling-design.md`. |
| "What happens when the provider fails?" | Provider switching inside Bolna, bounded bridge timeouts, turn IDs, reconnect, and an honest captions-only mode. Reliability is measured, not hoped for — see `09-reliability-and-evals.md`. |
| "Why Bolna instead of a TypeScript voice SDK?" | We keep every line of *our* code in TypeScript; Bolna is the hosted runtime, configured by typed JSON we generate. No Python service is in our repo. It also gives us Sarvam v4 and Soniox code-switching without reimplementing telephony/WebRTC. |
| "Why two LLMs?" | The fast model owns the voice and acknowledges immediately; the stronger model verifies the step against the live page and returns structured evidence. One speaker, no duplicated answers. |

Evidence status for each answer is in `evals/step18-demo.md` and on the local `/demo/talk-track` page. Live Q&A checking is still pending; do not turn a code, fixture or judgement status into a live claim.

---

## 8. What you can honestly claim in the demo

- "Works on any government site *we tested*", not "any site". Offline crawl coverage is a handful of portals, not the whole web.
- "Understands Hindi, English and Hinglish live, plus Bengali as a wired smoke-test pending live verification." Say "22 languages on speech input" only if you have checked the model card, and never imply 22 speaking voices.
- "Interrupt-able" only after you have tested it on your own mic and speakers (target ≥8/10 in rehearsals).
- "Guides, never submits." Sensitive fields are never read or sent.
- "Grounded in the live page" — flow cards from the crawler are hints that are always re-verified against the current page.
- "Fast acknowledgement" only after the sub-300 ms ack path is measured; never imply the verified answer arrives that fast unless measured.
- Step 16 trace/eval p50/p95 numbers are **fixture** results until ten recorded rehearsals and a redacted live trace log exist; do not present them as demo measurements.
- Step 17 adversarial results are deterministic script fixtures, not a live voice attack replay. Say "the safety rules and scans pass" until you have a hosted-agent rehearsal with real OTP/CAPTCHA/login attempts and a user-supplied post-call log audit.
- Step 18 demo console, offline mock portal, talk track and Q&A matrix are local deterministic artifacts. Say "the local demo path and scans pass" until you have a recorded video, two full cold-start runs and a live judge Q&A check; do not claim the demo was validated twice.
- "No Python in our stack" means our repo; Bolna is a hosted runtime we configure from TypeScript.

Overclaiming is the fastest way to lose a live demo.
