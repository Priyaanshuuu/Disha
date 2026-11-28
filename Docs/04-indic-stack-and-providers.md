# 04 — Indic stack, providers and cost limits

> Revised 28 Nov 2026. `[verified]` = checked in official provider/docs pages on 28 Nov 2026; `[judgement]` = engineering opinion; `[unverified]` = confirm before relying on it.
> Exact links and quotes are in `07-sources.md`.

## 1. The key constraint: input is wider than output

Sarvam Saaras (STT) covers **22 Indian languages + English** with automatic language detection and code mixing. Speech output is narrower:

| Model | Languages | Notes |
|---|---|---|
| `saaras:v4` STT | 23 (22 Indian + Global/Indian English) | Latest, default in Python; keyterm prompting; LID error 2.9% top-10 / 5.22% all-22 [verified] |
| `saaras:v3` STT | 22 BCP-47 codes + `unknown` auto-detect | **The only Sarvam STT model in the Node plugin** [verified] |
| `bulbul:v3` TTS | 11 (10 Indian + English) | Default API model; 30+ named speakers; supported by Node plugin [verified] |
| `bulbul:v4-flash` TTS | 10 listed on models page; blog says 11 languages, 83 voices | Same request/response contract as v3; <250 ms time-to-first-audio [verified, source discrepancy] |
| `bulbul:v2` TTS | Older voices, e.g. `anushka` | Node plugin default — set `bulbul:v3` explicitly [verified] |

**Product rule:** 22 languages on *input*, roughly 10–11 with *voice*, and an honest captions-only mode for the rest. Never demo "22 voices".

## 2. Language codes and the capability matrix

Share one matrix in `packages/shared/language.ts` across the extension chip, the agent and the Next.js API. Fields per language:

```ts
type LanguageCapability = {
  code: string;            // hi-IN, en-IN, ta-IN ...
  label: string;           // native-script label for the chip
  stt: boolean;            // Saaras v3 supports 22 + English
  tts: boolean;            // Bulbul v3 supports 11
  ttsSpeaker?: string;     // v3-compatible speaker; shubh for hi-IN
  turnDetector: 'full' | 'per-language-threshold' | 'vad-only';
  verifiedByNativeSpeaker: boolean;
};
```

Codes seen in the plugin docs [verified]: `as-IN, bn-IN, brx-IN, doi-IN, en-IN, gu-IN, hi-IN, kn-IN, kok-IN, ks-IN, mai-IN, ml-IN, mni-IN, mr-IN, ne-IN, od-IN, pa-IN, sa-IN, sat-IN, sd-IN, ta-IN, te-IN, ur-IN, unknown`. Note Odia is `od-IN`, not `or-IN`.

For the two-day build:
- **Deep test:** `hi-IN`, `en-IN`, Hinglish via `codemix`.
- **Smoke test:** two or three more with a native speaker (Tamil/Telugu/Bengali are natural candidates).
- **Everything else:** enabled for STT and text replies, voice disabled unless verified.

## 3. Code mixing

Indic users frequently say things like "मुझे 'Link Aadhaar Status' पर क्लिक करना है". Two things must survive:

1. **Transcript:** `mode: 'codemix'` keeps English words in Latin script and Indic in native script [verified]. `translit` ("WhatsApp language") is useful only if we later add a Romanised UI; it is not the default.
2. **Reply:** Hindi in Devanagari, with exact on-screen labels left in English inside quotes. The LLM prompt must forbid translating button labels — the user has to find those exact strings on the page.

Saaras v4 supports `keyterms` for names/brands/domain terms, but that is v4-only and the Node plugin is v3 [verified]. Until we write a custom v4 adapter, compensate by putting flow-card vocabulary in the LLM prompt and matching labels literally in the snapshot.

## 4. Free-tier reality (checked 28 Nov 2026)

| Service | Free allowance | What happens at the cap |
|---|---|---|
| LiveKit Cloud **Build** | $0/mo; 1,000 agent-session minutes; 5 concurrent agent sessions; 1 deployment; 5,000 WebRTC participant minutes; 100 participants; $2.50 inference credits; 7,500 turn-detection requests; 40,000 adaptive-interruption requests; 100,000 observability events; 1,000 min audio recordings | **Hard cap** — new operations fail, no overage [verified]. Free projects share allowances; resets monthly. |
| Sarvam | ₹100 credits on signup; pay-as-you-go after that | STT ₹0.49/min; Bulbul v3 ₹3/1,000 chars; v4 Flash ₹2/1,000 chars [verified] |
| LLM | Free tier of the chosen provider (Gemini / Groq / OpenRouter class) | Rate limits vary — verify on signup [unverified] |
| LiveKit self-hosting | Open source, no licence fee | You pay servers/ops; observability must be wired via OpenTelemetry [verified] |

Planning numbers [judgement]: a two-minute demo repeated 20 times uses ~40 agent minutes and ~40 WebRTC minutes — well inside Build. The ₹100 Sarvam credit covers roughly 200 minutes of STT or ~33k characters of v3 TTS, enough for rehearsals if we stop long probes. Warn the demo operator not to leave a session open.

## 5. Provider alternatives (for fallback and later)

| Need | Primary | Fallback | Notes |
|---|---|---|---|
| Indic STT | Sarvam `saaras:v3` codemix | LiveKit Inference STT, then text-only | Browser Web Speech API is free but unreliable for Hindi and inconsistent across machines [judgement] |
| Indic TTS | Sarvam `bulbul:v3` | Browser `speechSynthesis`, then captions only | Browser voices vary by OS; never promise quality |
| Turn detection | LiveKit `TurnDetector` (v1 → v1-mini) | `turnDetection: 'vad'` | LiveKit's older model was Hindi-centric; the newer detector supports per-language thresholds [verified] |
| LLM | Any free-tier tool-calling model | Second provider via `llm.FallbackAdapter` | Must support function calling and short Hindi instructions |

Open-source local stack (Whisper / faster-whisper + Silero + Kokoro/Piper + Ollama) is viable as a *later* path, but local Whisper Hindi WER is substantially worse than Sarvam in published benchmarks, and it adds GPU/ops work that does not fit two days [verified benchmark + judgement]. Keep provider boundaries clean so it can be swapped later.

## 6. Bake-off plan (30–45 minutes, before M2)

Run the same 10 utterances through the candidates and record results in a table:

| Utterance set | What it tests |
|---|---|
| 3 pure Hindi task requests | Script, entity preservation ('आधार', 'पैन') |
| 3 Hinglish with English button names | `codemix` quality |
| 2 English task requests | Baseline latency |
| 2 noisy / soft-spoken samples | VAD sensitivity and STT robustness |

Score: transcript accuracy (manual), `language_probability`, first-partial latency, final latency, barge-in behaviour, TTS naturalness from one native speaker. Pick the primary and fallback; write the winner into the matrix. Do not run this on the live demo portals with real personal data.

## 7. Honest claims after the bake-off

- "Speech recognition across 22 Indian languages and English" — defensible if the model card is checked, but demo only the verified subset.
- "Hindi, English and Hinglish live, plus <verified languages>" — use this in the pitch.
- "Interrupt-able" — only after the 10-attempt mic/speaker test in `09-reliability-and-evals.md`.
- Never say "works in all Indian languages with voice".
