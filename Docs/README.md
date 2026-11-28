# Disha — a voice-first, multilingual guide for Indian government websites

> Working title. Prepared 28 Nov 2026 for the Scaler × Wispr Flow hackathon (*India Runs on Voice*), Round 2.
> Written to be read by you **and** by an AI coding tool (Codex / Cursor / Claude Code).
>
> Tags used in these notes:
> **[verified]** = read in official docs or on the official hackathon page on 28 Nov 2026.
> **[judgement]** = my engineering opinion, so test it.
> **[unverified]** = I could not confirm it. Check before relying on it.

---

## 0. Two checks before you write any code

**1. Deadline.** The official hackathon page lists Round 2 like this: problem statement live **27 Nov**, build submission **29 Nov**, shortlist **2 Dec**, finale on campus **13 Dec** [verified]. A cached copy of the same page showed 30 Nov, and the press coverage says 29 Nov. If you were planning for 3 days, open your dashboard now and read the exact cut-off *time*. `06-build-plan.md` has a ~36-hour plan and a 3-day plan.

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

---

## 3. Architecture at a glance

```
  Citizen's Chrome                                       Cloud
 ┌─────────────────────────────────┐          ┌──────────────────────────────┐
 │ Any government website          │          │ LiveKit Cloud (WebRTC)       │
 │   ▲ highlight / scroll / read   │          │   ▲ mic audio   ▲ RPC calls  │
 │ Content script  (eyes + hands)  │          │   │             │            │
 │   ▲ chrome.runtime messages     │          │ Agent worker (Python)        │
 │ Side panel  (voice + UI)  ──────┼─WebRTC──▶│   Sarvam STT  (Saaras v4)    │
 │   mic, captions, language chip  │          │   LLM (tool calling)         │
 └─────────────────────────────────┘          │   Sarvam TTS  (Bulbul)       │
                                              └──────────────────────────────┘
  Token server (tiny): signs LiveKit JWTs so no secret lives in the extension
```

How one turn flows:

1. The user speaks. The side panel streams mic audio to LiveKit.
2. The agent's STT turns speech into text (partial text arrives while the user is still speaking).
3. The LLM decides what to do and calls **page tools** (`find_elements`, `highlight`, ...). Each tool is an RPC from the agent back to the side panel, which forwards it to the content script on the page.
4. The reply text is sent to TTS and streamed back as audio, while the page shows the highlight.
5. If the user speaks while Disha is talking, speech stops at once and the new turn begins.

---

## 4. Key decisions

| Decision | Choice | Why | Fallback |
|---|---|---|---|
| Form factor | Chrome MV3 extension: **side panel + content script** | Works on any site without cooperation. The side panel survives page reloads, which government sites do constantly. | A script embedded in a hosted mock portal for judges |
| Voice framework | **LiveKit Agents (Python)** | VAD, turn-taking and interruption are built in. The agent can call functions in the browser over RPC. You already built ElevateBox on LiveKit, so the mental model and the "two LLMs, one fast and one for thinking" pattern carry over. | Gemini Live API called straight from the side panel |
| Speech to text | **Sarvam Saaras v4 (realtime)** | 22 Indian languages plus English, automatic language detection, code-mixed speech, partial transcripts [verified] | Browser Web Speech API for Hindi / English |
| Text to speech | **Sarvam Bulbul v4-flash** (v3 for Malayalam / Odia) | Indian voices, streaming | Browser speech synthesis, or captions only |
| Turn-taking | Sarvam server VAD + `turn_detection="stt"` | LiveKit's turn-detection model covers Hindi but not Tamil, Telugu, Bengali and other Indic languages [verified] | Silero VAD + LiveKit model for Hindi only |
| Page understanding | Compact **element map + tools**, never a full DOM dump | LiveKit RPC payloads are limited to 15 KiB [verified]; smaller context is faster and hallucinates less | Screenshots (skip in the 36-hour plan) |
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
| `06-build-plan.md` | Hour-by-hour plan, milestones, cut list, submission pack, kickoff prompt | Right now |
| `07-sources.md` | Links, what each is good for, and what I could not verify | When you need to check a claim |

---

## 6. Using these files with an AI coding tool

Put the folder in your repo as `/docs`. Then dictate (with Wispr Flow) or paste:

```text
You are helping me build "Disha" for a hackathon with a hard deadline.
Read README.md and every file in /docs first. Follow 06-build-plan.md one milestone at a time.
Rules: keep to the scope in README section 2; ask before adding features.
TypeScript for the extension, Python for the LiveKit agent. No secrets inside the extension.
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

---

## 8. What you can honestly claim in the demo

- "Works on any government site *we tested*", not "any site".
- "Understands Hindi, English and Hinglish live, plus <languages you personally verified>."
- "Interrupt-able" only after you have tested it on your own mic and speakers.
- "Guides, never submits."

Overclaiming is the fastest way to lose a live demo.
