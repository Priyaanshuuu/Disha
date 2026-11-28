# 02 — Voice pipeline design (TypeScript / Node.js)

> Revised 28 Nov 2026. This replaces the Python/Sarvam-realtime plan in the original README.
> Tags: `[verified]` = checked in official docs on 28 Nov 2026; `[judgement]` = engineering opinion; `[unverified]` = check before relying on it.
> Research links and exact quotes are in `07-sources.md`.

## 1. Why this design

The product's hardest requirement is not "speak and listen" — it is **reliable turn-taking in Hindi, English and Hinglish, on a laptop with speakers**, while reading a live page. So the pipeline is built around explicit boundaries, observable stages and graceful degradation.

Locked stack: `@livekit/agents` (Node.js) + `@livekit/agents-plugin-sarvam` + `@livekit/agents-plugin-silero` + a free-tier LLM, all TypeScript. LiveKit Cloud **Build** plan is $0 with hard caps [verified].

```
Browser mic (side panel)
   │ Opus over WebRTC, echoCancellation + noiseSuppression on
   ▼
LiveKit room ──► AgentSession (Node.js)
   │
   ├─ Silero VAD (bundled inference VAD) ──► speech start/stop
   ├─ TurnDetector v1 (cloud) + v1-mini (local fallback) ──► end of turn
   ├─ Adaptive interruption model ──► barge-in vs backchannel
   ├─ Sarvam STT saaras:v3 / codemix ──► partial + final transcript
   ├─ LLM (tool calling) ──► page tools over LiveKit RPC ──► side panel ──► content script
   └─ Sarvam TTS bulbul:v3 ──► streamed audio ──► browser playback
```

## 2. Session construction (shape, not final code)

```typescript
// apps/agent — illustrative; verify exact field names against the installed SDK
const session = new voice.AgentSession({
  vad: await silero.VAD.load(),
  stt: new stt.FallbackAdapter(
    new sarvam.STT({
      model: 'saaras:v3',          // Node plugin does NOT support v4
      mode: 'codemix',             // Hindi + English words in one utterance
      languageCode: 'unknown',     // auto-detect; returns language_probability
      highVadSensitivity: true,
    }),
    inference.STT({ model: '<inference-provider>/<model>' }), // paid credits, last resort
  ),
  llm: new llm.FallbackAdapter(/* primary free-tier model, backup model */),
  tts: new tts.FallbackAdapter(
    new sarvam.TTS({
      model: 'bulbul:v3',          // Node default is v2 — set explicitly
      targetLanguageCode: 'hi-IN', // set by the language router per turn
      speaker: 'shubh',            // v3-compatible speaker
    }),
  ),
  turnHandling: {
    turnDetection: new inference.TurnDetector({ localFallback: true }),
    endpointing: { mode: 'dynamic', minDelay: 300, maxDelay: 2500 }, // ms in Node
    interruption: { mode: 'adaptive' },
  },
});
```

Notes [verified]:
- The Node plugin's STT models are `saaras:v3` (default) and legacy `saarika:v2.5`; `saaras:v4` is Python-only. STT output modes include `codemix`, `translit`, `transcribe`, `translate`, `verbatim`.
- Sarvam **realtime** STT (`STTRealtime`, server VAD, partial transcripts) is **Python-only** and requires a subscription that includes realtime access. Realtime streams do not reconnect after a socket failure. We deliberately do not use it.
- `streaming: false` on the Node STT switches to VAD + non-streaming REST `recognize()` calls; useful if WebSocket streaming proves flaky on the demo network.
- The Node TTS plugin accepts `bulbul:v2` and `bulbul:v3`; v4 Flash has the same REST contract but is not a plugin option yet, so it is an upgrade, not part of the two-day build.
- Node endpointing values are **milliseconds**; Python uses seconds. Do not copy Python examples verbatim.

## 3. Turn-taking, VAD and barge-in

### 3.1 Start of turn
- Bundled Silero VAD is auto-provisioned by `AgentSession`; passing our own instance is optional. Defaults: min speech 0.05 s, min silence 0.55 s, activation threshold 0.5 [verified]. Leave defaults initially; tune only after recording real mic tests.
- Browser mic constraints: `echoCancellation: true`, `noiseSuppression: true`, `autoGainControl: true`. Open-speaker barge-in is unreliable without AEC; headphones are the fallback advice [judgement].

### 3.2 End of turn
- Use `TurnDetector` (multimodal: meaning + acoustics + the agent's last question) rather than silence-only. It is built into the SDK (Node ≥ 1.10.0) [verified].
- With the detector, endpointing defaults tighten to 300–2500 ms; dynamic mode adapts within that range to the speaker's pause statistics [verified].
- Per-language confidence: `unlikelyThreshold` can be overridden per language code. Languages where the detector is weak fall back to `turnDetection: 'vad'` (pure speech start/stop) [judgement — measure before switching].
- Do **not** use `turnDetection: 'stt'` with Sarvam legacy STT. That mode is documented for providers with strong built-in end-of-utterance signals such as Deepgram Flux and AssemblyAI [verified].

### 3.3 Interruption (barge-in)
Sequence on detected interruption:

1. Adaptive interruption model distinguishes a real "रुको / stop" from backchannels like "हाँ, ठीक" [verified: language-agnostic model, may be stronger in English].
2. Stop TTS playback immediately and **cancel** the queued speech handle. Do not drain the utterance.
3. Invalidate in-flight tool results tied to the old turn.
4. Locally duck the browser audio gain in the same frame (client-side, before the server round trip) — this is F14, promoted to P0.
5. Re-read `page.snapshot`, then answer the new utterance with short text.

Metrics: `InterruptionMetrics` records detection delay, interruptions vs backchannels, and request count [verified]. Target: stop within ~1 s, ≥8/10 in rehearsals.

### 3.4 Failed/partial detection
- If the detector times out (~1 s), the session commits the turn anyway; the full v1 model falling back to local `v1-mini` keeps turn detection alive without a cloud round trip [verified].
- If the user pauses mid-sentence, dynamic endpointing should hold the turn open up to 2500 ms. If it still cuts off, increase `maxDelay` rather than switching providers.
- If the user never speaks after the mic opens, close the turn after a hard timeout and return to `idle` with a "मैं सुन रहा हूँ" prompt.

## 4. ASR details

| Concern | Approach |
|---|---|
| Language detection | `languageCode: 'unknown'`; read `language_probability` and show the detected language in the chip before locking it |
| Code mixing | `mode: 'codemix'` keeps English words in Latin script and Indic words in native script — matches how people actually name buttons |
| Domain words | Node v3 STT has no keyterm prompting (v4-only [verified]); mitigate with flow-card vocabulary in the LLM prompt and exact-label matching on the page |
| Partial output | Forward partial transcripts to grey captions; only final text goes to the LLM |
| Provider failure | `stt.FallbackAdapter` switches on error; subscribe to `stt_availability_changed` on the adapter (not the session) to drive the dev overlay [verified] |
| Last resort | Captions-only / type-instead mode with an honest spoken apology; never invent a transcript |

## 5. Language router

Capability matrix lives in `packages/shared` and is served to the agent via the Next.js `/api/flows` route.

| Stage | Coverage |
|---|---|
| STT input | 22 Indian languages + English, auto-detect [verified] |
| TTS output | `bulbul:v3`: 11 languages (10 Indian + English); v4 Flash: 10–11 depending on source [verified, discrepancy noted in `07-sources.md`] |
| TurnDetector | Per-language thresholds; fall back to VAD-only where weak [judgement] |

Policy per turn:
1. STT returns language + confidence. If confidence is below the agreed threshold, ask one clarifying question ("क्या आप हिंदी में बोल रहे हैं?") instead of guessing.
2. Reply in the detected language. For Hinglish, speak Hindi with English button labels kept verbatim in quotes.
3. If TTS has a voice, set `targetLanguageCode` and pick a compatible speaker.
4. If TTS has no voice, **do not** silently speak another language. Show the instruction as a large caption and say once, in the nearest supported language, "मैं इसे टेक्स्ट में दिखा रहा हूँ" — then continue in text. This is an explicit product decision, not a bug.
5. The user can override with the language chip; lock the chip after first confirmed turn to avoid flip-flopping between Hindi and English.

## 6. TTS details

- Set `model: 'bulbul:v3'` explicitly in Node (default is v2) [verified].
- Use sentence chunking so first audio arrives before the whole reply is synthesised.
- `tts.FallbackAdapter` must **not** switch providers mid-utterance — the backup would repeat audio the user already heard; the utterance ends early and the fallback applies to the next one [verified].
- On barge-in, cancel synthesis and playback; a stale chunk arriving after interruption is a bug, not "background noise".
- Never read numbers from sensitive documents aloud. Captions follow the same redaction rules as RPC payloads.

## 7. Latency budget (from the product spec)

| Stage | Target | Measured by |
|---|---:|---|
| VAD + endpointing | 300–500 ms | `ChatMessage.metrics` / sim trace |
| STT final transcript | ≤ 300 ms | per-plugin `metrics_collected` |
| LLM first token | ≤ 400 ms | `llm_node_ttft` |
| TTS first audio | ≤ 250 ms | `tts_node_ttfb` |
| Network + playout | ≤ 150 ms | `playback_latency` |
| **End of speech → first audio** | **p50 ≤ 1.4 s, p95 ≤ 2.5 s** | `e2e_latency`; audio simulations also report caller-perceived latency |

Adapted from Sarvam's published cascaded-pipeline targets and the existing spec [verified + judgement]. Track p50/p95 per language, not just an overall average: Hindi, English and Hinglish behave differently.

## 8. Failure modes and required behaviour

| Failure | Required behaviour |
|---|---|
| Mic blocked / permission denied | Red banner in panel, type-instead still works, no silent retry loop |
| STT WebSocket drops | FallbackAdapter switches provider; dev overlay marks primary unavailable; recover by probing in background |
| Provider quota exhausted (free hard cap) | Degrade to text-only with disclosure; do not burn the remaining credits on retries |
| TurnDetector cloud request fails | Local `v1-mini` takes over for the session |
| TTS fails mid-sentence | Stop cleanly, show caption, resume with fallback on next turn |
| RPC timeout (>3 s) | Say "मुझे इस पेज पर वो चीज़ नहीं मिल रही" and ask one question; never fabricate a selector |
| Network blip | Panel reconnects and re-registers RPC methods; agent rejoins room; state resets to `idle` |

## 9. Acceptance tests before M3 is called done

1. Hindi utterance with mixed English button name → `codemix` transcript contains both scripts.
2. Detect language auto-chip: Hindi, English, one Hinglish sample.
3. Interrupt mid-sentence 10 times on laptop speakers → ≥8 immediate stops, no stale audio after stop.
4. "हाँ-हाँ" backchannel while agent speaks → agent continues; "रुको" → agent stops.
5. Kill STT provider in dev → fallback speaks the next turn; overlay shows unavailable/recovered.
6. Record p50 and p95 of end-of-speech → first audio for 10 turns; write numbers into `09-reliability-and-evals.md` results table.
