# 01 — Product spec

## 1. The problem

Many Indian government portals are built around the department's process, not around the citizen's task. Typical pain: the menu names are bureaucratic, the next step is hidden in a drop-down, the page is in English, a session times out halfway, and there is a captcha or OTP in the middle. People who can't read English well, or who are new to the internet, give up or pay an agent.

**Insight:** the user usually knows *what* they want ("link PAN with Aadhaar", "check my name in the voter list"). They don't know *where to click*. Speaking is easier than reading, and pointing is easier than explaining.

## 2. Who it is for

| Persona | Situation | What they need from Disha |
|---|---|---|
| **First-time citizen** | Uses WhatsApp and YouTube, not portals. Limited English. | Talk in their language, be shown the button, be told what to prepare |
| **Operator** (cyber café / service-centre staff) [hypothesis — validate] | Does the same portals all day for many people | Speed, fewer mistakes, less explaining |
| **Older or low-vision user** | Small text is hard; typing is hard | Voice in and out, large highlight, slow speech |

## 3. Product principles

1. **Voice first.** Everything important can be done by speaking and listening. Text is a fallback.
2. **Point, don't just tell.** Every instruction that refers to the page is also highlighted on the page.
3. **Guide, don't take over.** The user clicks. Disha never submits, pays, or solves captchas.
4. **Be honest.** "I can't see that on this page" beats a confident wrong answer.
5. **Private by default.** Sensitive fields are never read, sent or stored.
6. **Short turns.** Two short sentences per reply. People are looking at the page, not listening to a lecture.

## 4. Experience

### 4.1 The side panel

```
┌────────────────────────────┐
│ Disha             [हिन्दी ▾] │  language chip: "Auto" until locked
│ Step 2 of 5  ●●○○○         │  journey tracker
├────────────────────────────┤
│ You:   PAN आधार से लिंक…    │  live captions: grey while partial, black when final
│ Disha: 'Link Aadhaar        │
│        Status' पर क्लिक     │
│        कीजिए                │
│ ↳ shown on page (orange)    │
├────────────────────────────┤
│      (  🎤  listening  )    │  mic orb; colour and pulse show the state
│ [Repeat] [Slower] [Stop]    │
│ [ Type instead … ]          │
└────────────────────────────┘
```

Chrome docks the side panel on the **right** by default [verified], which satisfies the "agent on the left or right side of the screen" requirement. A left-side floating in-page widget is roadmap, not part of the current demo scope.

### 4.2 States

| State | What the user sees | What is happening |
|---|---|---|
| Idle | Grey orb | Waiting for the user to tap the orb or say something |
| Listening | Green pulsing orb, partial captions | Mic open, speech recognition running |
| Thinking | Spinning dots + immediate short spoken acknowledgement | Strong reasoner and page tools running; `pre_call_message` ack starts this state, verified answer follows |
| Speaking | Blue waveform, captions | Text to speech playing; user can interrupt |
| Waiting for you | Orange ring on the page | Disha asked the user to click or fill something and is watching the page |
| Problem | Red banner with a plain-language message | Mic blocked, network lost, page not readable |

### 4.3 On-page highlight

- A pulsing orange ring around the element, the rest of the page slightly dimmed.
- A small tooltip next to it with the same instruction in the user's language.
- The page scrolls so the element is visible.
- If the element is inside a cross-origin frame Disha cannot read, it highlights the whole frame and says so.

### 4.4 First run (three screens, under 30 seconds)

1. Pick a language (or "Auto").
2. Allow the microphone. This opens one extension tab for one click (see `03`, section 4).
3. Short consent: "Disha reads the page you are on to guide you. It never reads password, OTP, Aadhaar or PAN fields, and it never submits anything."

### 4.5 Accessibility

Keyboard-operable panel, visible focus, a large-text toggle, high-contrast highlight, screen-reader labels on all controls.

## 5. Conversation design

Rules for what Disha says:

- Reply in the language the user is using. Hindi in Devanagari. For Hinglish speakers, reply in Hindi with English words only for button labels.
- Put the exact on-screen label in quotes, in its original script: `'Link Aadhaar Status'`.
- Say *where* it is ("upper right, in the orange circle") only after highlighting it.
- One step at a time. Never list five steps by voice.
- Ask at most one question per turn.
- Never say the numbers of sensitive documents out loud.

### Example A — Hindi *(illustrative; labels differ on real pages)*

> **User:** मुझे देखना है कि मेरा PAN आधार से लिंक है या नहीं।
> **Disha:** ठीक है, चलिए साथ में देखते हैं। मैंने स्क्रीन पर 'Link Aadhaar Status' को हाइलाइट किया है। उस पर क्लिक कीजिए।
> *(user clicks; page changes)*
> **Disha:** अब दो खाने दिख रहे हैं। इन्हें आप खुद भरिए, यह जानकारी मुझे दिखाई नहीं देती।
> *(captcha appears)*
> **Disha:** नीचे जो अक्षर दिख रहे हैं, उन्हें बगल वाले खाने में टाइप कीजिए।

### Example B — interruption

> **Disha:** ऊपर दाईं तरफ़ आपको मेन्यू में…
> **User (cutting in):** रुको, मुझे वो बटन दिख ही नहीं रहा।
> *(Disha stops mid-sentence, scrolls, re-highlights)*
> **Disha:** ठीक है, मैंने उसे स्क्रीन पर ले आया हूँ। नारंगी घेरे में देखिए।

### Example C — honest "not found"

> **Disha:** इस पेज पर मुझे 'Status' नाम का कोई विकल्प नहीं दिख रहा। शायद वह मुख्य मेन्यू में है। क्या आप होम पेज पर वापस जा सकते हैं?

### Commands Disha must understand (any language)

repeat · slower · louder · go back · I'm stuck · start over · stop · "what does this mean?" (explain the highlighted item) · switch language

## 6. Requirements

### P0 — must work in the demo

| # | Requirement |
|---|---|
| F1 | Open the side panel; one-time microphone permission flow |
| F2 | Live voice conversation with captions — **currently a gap:** Web Call SDK has no documented in-call transcript event; `steps.md` Step 12 must resolve or explicitly approve reduced captions |
| F3 | Hindi, English and code-mixed speech; automatic language detection; manual language chip |
| F4 | Read the current page and find candidate elements (tool) |
| F5 | Highlight an element, scroll it into view, show a tooltip in the user's language |
| F6 | Interruption: stop speaking when the user speaks, then recover |
| F7 | Notice the user's click or a page change, then give the next step |
| F8 | Safety: never read or send sensitive fields; never auto-click submit / pay |
| F9 | Honest "not found" answers and one clarifying question |
| F10 | Type-instead fallback |
| F14 | **Promoted to P0:** instant client-side volume ducking on barge-in; reliability is prioritised over features |
| F16 | Live element map from the current page (compact, redacted) plus a polite offline crawl of 2–3 portals producing hand-verified flow cards; live snapshot always wins over cards |
| F17 | Language capability matrix assembled from Bolna providers (Soniox + Sarvam + others), ~10–11 with speech output, honest captions-only elsewhere |
| F18 | Two-tier reasoning: fast/front LLM owns voice; strong reasoner in Next.js returns zod-validated step JSON; only one TTS owner |

### P1 — if time allows

| # | Requirement |
|---|---|
| F11 | One more Indian language end to end, including speech output |
| F12 | Extra flow cards beyond the 2–3 demo tasks |
| F13 | Hidden developer overlay showing latency per stage |
| F15 | "Repeat" and "slower" voice commands |

### P2 — roadmap, not for this deadline

Embeddable official script (the local mock portal is now a demo fallback, not roadmap) · anonymous "where users get stuck" analytics · screenshot-based grounding · mobile · official department embed.

## 7. Non-functional requirements

| Area | Target |
|---|---|
| Latency (user stops speaking → first audio) | p50 ≤ 1.4 s acceptable, ≤ 0.9 s good; p95 ≤ 2.5 s acceptable (adapted from Sarvam's cascaded-pipeline targets [verified]) |
| Barge-in | Speech stops within ~1 s of the user starting to speak |
| Reliability | Survives full page reloads; reconnects after a network blip without a manual restart |
| Privacy | No audio stored. No page text stored. Logs carry timings and IDs, not transcripts, by default |
| Performance | Page snapshot under ~50 ms on a typical page; overlay stays smooth while scrolling |
| Bridge contract | Every Bolna custom-function → Next.js → WS → panel call zod-validated, ≤15 KiB snapshot, 1.5–3 s timeout |
| Reliability SLO | Flow completion ≥9/10 rehearsals; first-try element ≥90%; barge-in ≥8/10; p50 ≤1.4 s, p95 ≤2.5 s |
| Crawl politeness | robots.txt + crawl-delay honoured; ≤1 request / 2–5 s; depth ≤3; no login, CAPTCHA or personal data |
| Language matrix | ASR 22 + English; TTS ~10–11; every gap has an explicit text-only fallback |

## 8. Non-goals

Filling forms for the user · solving captchas · handling OTP / Aadhaar / payment steps · acting without confirmation · replacing official help desks · working on mobile in this version.

## 9. Success measures for the demo

- 3 target flows completed with guidance in **9 of 10** rehearsals.
- Correct element found on the first try in at least 90% of tested steps.
- Barge-in works in at least 8 of 10 tries on your own laptop speakers.
- Median end-of-speech → first-audio under 1.4 s on your demo network.
- Every demo step is verified against the live snapshot, even when a flow card suggests it.
- No sensitive field value appears in any snapshot, bridge payload, log or recorded output.
- Recorded-set checks: WER/CER for Hindi/English/Hinglish, interruption success, and per-stage latency are measured, not guessed (see `09-reliability-and-evals.md`).

## 10. Two-minute demo script

| Time | Beat | Show |
|---|---|---|
| 0:00–0:15 | The problem | A real portal; narrate how confusing the first screen is |
| 0:15–0:50 | Hindi guidance | User speaks the task, Disha highlights, user clicks, next step appears |
| 0:50–1:10 | Interruption | Cut Disha off mid-sentence; it stops and recovers |
| 1:10–1:30 | Another language | Same task in a language you verified with a native speaker |
| 1:30–1:45 | Safety | Sensitive field: "fill this yourself, I can't see it." Captcha: "type the letters you see." |
| 1:45–2:00 | Impact and roadmap | Who it helps, what comes next, one line on building it by voice with Wispr Flow |

Record a backup of every beat. Live government sites misbehave.

## 11. Implementation pointers (added in the 28 Nov revision)

- Voice pipeline, VAD, interruptions and fallbacks: `02-voice-pipeline-design.md` and `09-reliability-and-evals.md`.
- Extension, HTTP/WS page-tool bridge, highlighting and safety: `03-extension-and-page-guidance-design.md`.
- Bolna provider matrix (Soniox/Sarvam/Bulbul) and cost limits: `04-indic-stack-and-providers.md`.
- Live page reading and the polite offline crawler: `08-crawling-design.md`.
- Ordered execution steps and approval protocol: `steps.md`.
- Research provenance: `07-sources.md`.
