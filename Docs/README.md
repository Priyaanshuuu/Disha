# Disha — a voice-first, multilingual guide for Indian government websites

> Working title. Prepared 28 Nov 2026 for the Scaler × Wispr Flow hackathon (*India Runs on Voice*), Round 2.
> **Revised 28 Nov 2026 for the agreed build stack: TypeScript everywhere, Next.js backend, Chrome side panel, live + offline crawling.** Research behind the revision is in `07-sources.md`.
> Written to be read by you **and** by an AI coding tool (Codex / Cursor / Claude Code).
>
> Tags used in these notes:
> **[verified]** = read in official docs or on the official hackathon page on 28 Nov 2026.
> **[judgement]** = my engineering opinion, so test it.
> **[unverified]** = I could not confirm it. Check before relying on it.
> Where an official source and a secondary source disagree, the discrepancy is spelled out rather than hidden.

---

## 0. Two checks before you write any code

**1. Deadline.** The official hackathon page lists Round 2 like this: problem statement live **27 Nov**, build submission **29 Nov**, shortlist **2 Dec**, finale on campus **13 Dec** [verified]. A cached copy of the same page showed 30 Nov, and the press coverage says 29 Nov. We are planning against the **29 Nov cut-off — roughly two days from this revision**. Open your dashboard now and read the exact cut-off *time*. `06-build-plan.md` has the ~32-hour milestone plan plus a cut list. This is deliberately **more than a bare MVP** (interruption, safety, crawl grounding, telemetry, honest fallbacks), but it does not try to ship auto-fill, 22-language demo quality or a published extension.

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

## 2. Verdict: can this be built in the time you have?

**A focused prototype: yes. A general "works on every government site" agent: no.**

What is realistic, and enough to impress:

- A side-panel assistant you talk to in Hindi, English and mixed Hinglish, plus one or two more Indian languages.
- It reads the live page, finds the right button / menu / field, **highlights it**, and explains the next step in your language.
- You can interrupt it mid-sentence and it recovers.
- It walks **one to three pre-tested flows** end to end, and gives honest "not found" answers everywhere else.

What is *not* realistic in this window (cut it, call it roadmap):

- Auto-filling forms, solving captchas, handling OTP or Aadhaar steps. This is also undesirable (see `05`).
- A mobile app or mobile browser. Chrome extensions do not run on mobile Chrome.
- 22 languages at demo quality. Speech recognition covers them, but speech *output* voices cover fewer (see `04`).
- Chrome Web Store publishing. Review takes time. Ship a zip, install steps and a demo video.

Confidence [judgement]: the core loop (talk → page-aware answer → highlight) can work in about 24 focused build hours **if** you reuse your LiveKit experience and keep to the scope above. Confidence is low if you add auto-clicking, many sites or many languages.

**Language scope, made explicit.** Speech *input* can cover all 22 Indian languages plus English through Sarvam Saaras; speech *output* covers roughly 10–11 languages through Bulbul voices [verified — `04-indic-stack-and-providers.md`]. So the two-day build deep-tests Hindi, English and Hinglish, smoke-tests two or three more languages, and degrades the rest to honest text-only guidance. "All 22 eventually" is the product direction, not a demo claim.

---

## 3. Architecture at a glance

```
  Citizen's Chrome                                       Cloud
 ┌─────────────────────────────────┐          ┌──────────────────────────────┐
 │ Any government website          │          │ LiveKit Cloud (WebRTC)       │
 │   ▲ highlight / scroll / read   │          │   ▲ mic audio   ▲ RPC calls  │
 │ Content script  (eyes + hands)  │          │   │             │            │
 │   ▲ chrome.runtime messages     │          │ Agent worker (Node.js + TS)  │
 │ Side panel  (voice + UI)  ──────┼─WebRTC──▶│   Sarvam STT  (Saaras v3)    │
 │   mic, captions, language chip  │          │   LLM (tool calling)         │
 └─────────────────────────────────┘          │   Sarvam TTS  (Bulbul)       │
                                              └──────────────────────────────┘
  Next.js backend: signs LiveKit JWTs, serves flow cards, triggers crawls,
  hosts the dashboard and mock portal. No secret lives in the extension.
  Crawler (TypeScript): polite robots/sitemap crawl → element maps + flow cards.
  Everything above the browser is TypeScript; see 03 and 08 for internals.
```

How one turn flows:

1. The user speaks. The side panel streams mic audio to LiveKit.
2. The agent's STT turns speech into text (partial text arrives while the user is still speaking).
3. The LLM decides what to do and calls **page tools** (`page.snapshot`, `page.highlight`, ...). Each tool is a LiveKit RPC (≤15 KiB) from the agent to the side panel, which forwards it to the content script. Hand-verified **flow cards** from the offline crawler are hints; the live snapshot is always the source of truth.
4. The reply text is sent to TTS and streamed back as audio, while the page shows the highlight.
5. If the user speaks while Disha is talking, adaptive interruption + VAD stop speech at once, cancel the in-flight turn, re-read the page and start the new turn.

---

## 4. Key decisions

| Decision | Choice | Why | Fallback |
|---|---|---|---|
| Language | **TypeScript everywhere** | Extension, Next.js backend and the agent worker share types, RPC contracts and the language matrix. Reuses your LiveKit mental model without a second language. | None — this is a locked decision |
| Form factor | Chrome MV3 extension: **right-side panel + content script** | Works on any site without cooperation; the panel survives the reloads government sites do constantly. Chrome docks the side panel on the right [verified]. | A script embedded in a hosted mock portal for judges; a left-side floating widget is roadmap |
| Backend | **Next.js App Router** | Token signing, flow-card API, crawl triggers, dashboard and mock portal in one deployable app. No secret in the extension. | A small Express service |
| Voice framework | **LiveKit Agents for Node.js** (`@livekit/agents`) | VAD, turn-taking, interruption, FallbackAdapter, RPC tool forwarding and metrics are built in; supports plugins for Sarvam and Silero [verified] | Gemini Live API called straight from the side panel (roadmap) |
| Speech to text | **Sarvam plugin STT, `saaras:v3`, `mode: 'codemix'`, `languageCode: 'unknown'`** | 22 Indic languages + English, auto-detect with confidence, Roman/Hinglish output; Node plugin is the only TS path [verified]. `saaras:v4` and realtime STT are Python-only. | LiveKit Inference STT via FallbackAdapter → text-only mode |
| Text to speech | **Sarvam Bulbul `bulbul:v3` set explicitly** (Node default is v2) | Indian voices, streaming; supported by the Node plugin [verified]. Bulbul v4 Flash is cheaper but not in the Node plugin yet. | Browser speech synthesis, or honest captions-only with disclosure |
| Turn-taking | **TurnDetector (`v1` + local `v1-mini` fallback) + Silero VAD; adaptive interruption** | Multimodal end-of-turn beats silence-only; per-language thresholds and local fallback cover weak languages; adaptive interruption separates "रुको" from "uh-huh" [verified]. `"stt"` mode is for Deepgram Flux class EOT providers, not Sarvam legacy. | `turnDetection: 'vad'` for uncovered languages; push-to-talk as last resort |
| Page understanding | Compact **element map + tools**, never a full DOM dump | LiveKit RPC payloads are limited to 15 KiB [verified]; smaller context is faster and hallucinates less | Screenshots (explicitly cut) |
| Crawling | **Live snapshot + polite offline crawl of 2–3 portals** | Live DOM handles logged-in state and drift; offline crawl builds hand-verified flow cards and site maps [judgement]. Flow cards are hints, never authority. | Hand-written flow cards + mock portal if crawling is blocked |
| Reliability | FallbackAdapter, timeouts, state machine, per-turn metrics, Agent Simulations | Reliability is prioritised over features; see `09-reliability-and-evals.md` | Captions-only mode with an honest apology |
| Language policy | 22 on **input**, ~10–11 on **output**, text-only elsewhere | ASR coverage exceeds TTS coverage [verified]. Never claim 22 at demo quality. | Nearest available voice with an explicit disclosure |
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
| `06-build-plan.md` | ~32-hour, two-day milestone plan, cut list, submission pack, kickoff prompt | Right now |
| `07-sources.md` | Links, what each is good for, and what I could not verify | When you need to check a claim |
| `08-crawling-design.md` | Live page reading + polite offline crawler, flow cards, data model, legal limits | Before touching the crawler or flow cards |
| `09-reliability-and-evals.md` | State machine, SLOs, fallbacks, observability, tests and rehearsals | Before touching the agent's turn logic |

---

## 6. Using these files with an AI coding tool

Put the folder in your repo as `/docs`. Then dictate (with Wispr Flow) or paste:

```text
You are helping me build "Disha" for a hackathon with a hard deadline.
Read README.md and every file in /docs first. Follow 06-build-plan.md one milestone at a time.
Rules: keep to the scope in README section 2; ask before adding features.
TypeScript everywhere: Chrome MV3 extension, Next.js backend, Node.js LiveKit agent.
Follow 08-crawling-design.md for page/crawler work and 09-reliability-and-evals.md for turn logic.
No secrets inside the extension; provider keys stay server-side.
Commit after each milestone, then give me a 3-line manual test.
Start with Milestone 0 and stop when its acceptance test passes.
```

Keep a short clip or screenshots of you building by voice. The hackathon's whole premise is building by talking [verified], and a similar Wispr hackathon scored "how you used voice to build" as part of judging [verified for that event only; this event's criteria are [unverified]].

---

## 7. Pitch angle and likely judge questions

Pitch in one line: **"Government portals are built for people who already know the process. Disha is a voice guide that sits on top of any portal and points at the button, in your language."**

Why it matches the theme: the hackathon's theme is "Build for India. In your language." and one track is civic services [verified].

| Likely question | Short answer |
|---|---|
| "Bhashini already translates websites." | Translation is not guidance. People still don't know *which* step comes next. Disha can use Bhashini for translation later. |
| "How do you stop hallucinated steps?" | Answers are grounded in the live page through tools, plus a few hand-checked flow cards. If it can't find something it says so. |
| "What about privacy?" | Sensitive fields are never read or sent. No audio is stored by default. DPDP Rules were notified in Nov 2025 with an 18-month phase-in [verified]. |
| "Will departments allow this?" | It runs on the user's side, reads the page like a screen reader, and never submits anything. The roadmap offers an official embed. |
| "Why not an app?" | Prototype speed. Many users reach these portals on a desktop through cyber cafés or service centres [judgement — validate]. A mobile path comes later. |
| "Who uses it first?" | Operators who help many people with the same portals, and first-time citizens. [judgement] |
| "Do you claim all 22 languages?" | Speech recognition covers 22; voices cover about 10–11. Where there is no voice, Disha shows the step in text and says so. 22 is the direction, not the demo claim. |
| "Are you scraping government sites?" | We read the page the user is on, like a screen reader. Separately, a polite crawler checks robots.txt and sitemaps for a few public portals to pre-build hand-checked flow cards. No login, CAPTCHA or personal data is collected. See `08-crawling-design.md`. |
| "What happens when the provider fails?" | STT/TTS/LLM fallbacks, local turn-detection fallback, and an honest captions-only mode. Reliability is designed, not hoped for — see `09-reliability-and-evals.md`. |

---

## 8. What you can honestly claim in the demo

- "Works on any government site *we tested*", not "any site". Offline crawl coverage is a handful of portals, not the whole web.
- "Understands Hindi, English and Hinglish live, plus <languages you personally verified>." Say "22 languages on speech input" only if you have checked the model card, and never imply 22 speaking voices.
- "Interrupt-able" only after you have tested it on your own mic and speakers (target ≥8/10 in rehearsals).
- "Guides, never submits." Sensitive fields are never read or sent.
- "Grounded in the live page" — flow cards from the crawler are hints that are always re-verified against the current page.

Overclaiming is the fastest way to lose a live demo.
