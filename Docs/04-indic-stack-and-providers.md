# 04 — Bolna providers, Indic coverage and limits

> Revised 29 Nov 2026. `[verified]` = checked in official Bolna/Sarvam/Soniox docs on 28–29 Nov 2026; `[judgement]` = engineering opinion; `[unverified]` = confirm in the account/docs before relying on it.
> This doc replaced the earlier LiveKit-plugin provider matrix. Exact links are in `07-sources.md`.

## 1. The runtime map

```text
@bolna/web-call (browser) → hosted Bolna agent
  ├─ transcriber: Soniox multilingual / Sarvam saaras:v4 / other Bolna provider
  ├─ engine: endpointing + interruption
  ├─ front LLM: tool calling, only TTS owner
  └─ custom functions → Next.js → strong reasoner + page bridge
```

| Layer | Choice | Why | Note |
|---|---|---|---|
| Hinglish STT | **Soniox multilingual** | Native code-switching, per-token language ID, semantic endpoint detection [verified] | Use the multilingual option, not a single-language model |
| Indic STT | **Sarvam `saaras:v4`** inside Bolna | Strong Indian-language model, keyterms [verified] | Bolna exposes only **12 Indian languages** for Sarvam; other Indic codes fail agent creation with `400 Provided language: ... is not available for the model: ...` [verified] |
| Remaining Indic STT | Another Bolna-supported transcriber | Provider mix gives broader coverage | Must be verified language by language `[unverified]` |
| TTS | **Bulbul v4 Flash** where available; **Bulbul v3** where needed | Indian voices inside Bolna [verified] | Use **v3 for Malayalam and Odia**; v4 Flash follows the script written in the text [verified] |
| Front LLM | Fast tool-calling model in Bolna config | Speaks short, verified instructions | Must preserve exact button labels |
| Strong reasoner | Our Next.js TypeScript route | Returns zod JSON, never audio | Not part of Bolna runtime |

## 2. Capability matrix

One matrix lives in `packages/shared/language.ts` and is shared by the extension chip, typed config generator and Next.js API.

```ts
type LanguageCapability = {
  code: string;                 // Bolna/plain code, e.g. hi, en — verify per provider
  label: string;                // native-script label for the chip
  sttProvider: 'soniox' | 'sarvam' | 'other' | 'none';
  sttVerified: boolean;
  ttsProvider: 'bulbul-v4-flash' | 'bulbul-v3' | 'other' | 'none';
  ttsSpeaker?: string;
  endpointingProfile?: 'fast' | 'standard' | 'patient';
  verifiedByNativeSpeaker: boolean;
  captionsOnly: boolean;        // true when no trustworthy voice exists
};
```

Rules:

- Bolna provider configs use plain language codes such as `hi` / `en`, not automatically the BCP-47 strings from direct Sarvam docs `[verified for Bolna config convention; verify each provider]`.
- Direct Sarvam docs use codes like `hi-IN`, `en-IN` and `od-IN` (Odia is `od-IN`, not `or-IN`). Do not assume the same code works inside Bolna.
- The exact list of the 12 Sarvam languages available through Bolna is **not yet recorded here** `[unverified]`; Step 14 must record it from the account/docs.
- Deep test: Hindi, English and Hinglish. Smoke test two or three more with a native speaker. Everything else starts as text-only until verified.

## 3. Code mixing

Indic users say things like "मुझे 'Link Aadhaar Status' पर क्लिक करना है". Two things must survive:

1. **Transcript fidelity.** Soniox keeps code-switching and identifies language per token. Bolna's Sarvam transcriber has **no `mode` field** and transcribes in `transcribe` mode, so English words may come back in native script [verified]. This is why Soniox is primary for Hinglish and Sarvam is used where its Indic coverage/keyterms matter.
2. **Reply fidelity.** Hindi in Devanagari, exact on-screen labels in quotes. The front LLM prompt must forbid translating or romanising button labels.

Saaras v4 keyterms are useful for scheme names, department names and brand names. If keyterms are not available in the chosen Bolna transcriber configuration, put flow-card vocabulary into the prompt and match labels literally in the snapshot `[unverified until checked in account]`.

## 4. Cost and quota reality

Time is not our constraint, but cost and rate limits still are.

| Service | What to expect | What to do |
|---|---|---|
| Bolna | Calls deduct from a wallet by duration, provider cost and platform fee; low balance shows `balance-low` [verified] | Watch the wallet during rehearsals; end calls explicitly |
| Sarvam | Direct API gives ₹100 signup credit then pay-as-you-go; STT ₹0.49/min, Bulbul v3 ₹3/1k chars, v4 Flash ₹2/1k chars [verified] | Keep probes short; record credits in pre-work |
| Soniox / other transcribers | Pricing/rate limits vary by Bolna passthrough `[unverified]` | Check account before the bake-off |
| LLM | Both the front model and the strong reasoner consume tokens | Cache `page_plan` by `(url, signature, intent)` |

There is **no LiveKit Build free-tier assumption** in this plan. Do not repeat the old 1,000-minute claim.

## 5. Fallback matrix

| Need | Primary | Secondary | Honest terminal behaviour |
|---|---|---|---|
| Hinglish STT | Soniox multilingual | Sarvam v4 or another Bolna transcriber | Type instead / captions-only |
| Indic STT | Sarvam v4 within its 12 languages | Soniox or other provider | Text-only with disclosure |
| TTS | Bulbul v4 Flash | Bulbul v3 (required for Malayalam/Odia) | Captions-only with disclosure |
| Endpointing | Provider semantic endpointing where available | Bolna engine `endpointing` 400–500 ms | Push-to-talk |
| Front LLM | Fast tool-calling model on Bolna | Another supported model in config | "अभी उत्तर नहीं दे पा रहा" + stop |
| Strong reasoner | Our Next.js route | Cached previous verified plan | Honest not-found + one question |
| Live captions | No documented Web Call transcript event | Separate caption path / support request | Explicitly reduced captions; needs approval |

## 6. Bake-off plan (Step 14)

Use the same 10 utterances for every candidate:

| Utterance set | What it tests |
|---|---|
| 3 pure Hindi task requests | Script, entity preservation ('आधार', 'पैन') |
| 3 Hinglish requests with English button names | Code-switching and Latin-script label preservation |
| 2 English task requests | Baseline latency |
| 2 noisy / soft-spoken samples | Endpointing and STT robustness |

Record: transcript accuracy, label preservation, first-partial/final timings, VAD/endpointing behaviour, TTS naturalness from one native speaker. Write the winners into `language.ts` and update README claims. Do not use real personal data on live portals.

## 7. Honest claims after the bake-off

- "Hindi, English and Hinglish live, plus <verified languages>" — use this in the pitch.
- "Provider mix across Bolna" — not "Sarvam alone covers everything".
- "Speech input for the tested languages; speech output for the verified voices only."
- "Interrupt-able" only after the 10-attempt laptop-speaker test in `09-reliability-and-evals.md`.
- Never say "22 Indian languages with voice" from the demo.
