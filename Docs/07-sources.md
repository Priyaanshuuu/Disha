# 07 — Sources, claims and gaps

> Research pass: **28 Nov 2026**. Links were read through web search/fetch on that date; re-check anything marked `[unverified]` before relying on it.
> Tags match the README: `[verified]` = read on an official docs/product page; `[judgement]` = engineering inference; `[unverified]` = could not confirm.

## 1. LiveKit Agents (Node.js / TypeScript)

| Source | Good for | Claim it supports |
|---|---|---|
| https://docs.livekit.io/reference/agents-js/ | Core Node.js SDK, plugin list, install | `@livekit/agents` is the TypeScript distribution; voice pipeline and RPC tool forwarding are supported [verified] |
| https://github.com/livekit/agents-js/blob/main/AGENTS.md | Monorepo layout, internal state machine, plugin inventory | Voice pipeline Audio In → VAD → STT → LLM → TTS → Audio Out; `FallbackAdapter` for STT/TTS/LLM; plugins for sarvam, silero, livekit (EOU), etc. [verified — repo doc] |
| https://www.npmjs.com/package/@livekit/agents-plugin-sarvam | Package version/licence | `@livekit/agents-plugin-sarvam` 1.10.1+, Apache-2.0, updated 18 Nov 2026 [verified] |
| https://docs.livekit.io/reference/agents-js/modules/plugins_agents_plugin_sarvam.html | Node plugin parameters | STT `saaras:v3` default, `codemix` mode, 22 languages, `languageCode: 'unknown'`; TTS `bulbul:v2`/`v3`; `streaming: false` option [verified] |
| https://docs.livekit.io/agents/models/stt/sarvam/ | Realtime vs legacy split | `STTRealtime` is **Python-only**, needs a realtime subscription, uses server VAD, does not reconnect after socket failure; Node has only legacy `STT` [verified] |
| https://docs.livekit.io/agents/models/tts/sarvam/ | TTS configuration | `bulbul:v3` recommended; set target language explicitly; Node default is v2; speaker `shubh` for v3 [verified] |
| https://docs.livekit.io/agents/logic/turns/ | Turn modes | TurnDetector is the default recommendation; `"stt"` is for providers with strong built-in EOT (Deepgram Flux, AssemblyAI) [verified] |
| https://docs.livekit.io/reference/agents/turn-handling-options/ | Endpointing details | Node values are **ms**; dynamic endpointing; 300/2500 ms defaults with detector; per-language `unlikelyThreshold` [verified] |
| https://docs.livekit.io/agents/logic/turns/turn-detector/ | Detector fallback | Built into SDK (Node ≥1.10.0); `v1` cloud, `v1-mini` local CPU fallback, `localFallback: true` [verified] |
| https://docs.livekit.io/agents/logic/turns/vad/ | Silero plugin | CPU-only, min silence 0.55 s default, 16 kHz [verified] |
| https://docs.livekit.io/agents/logic/turns/adaptive-interruption-handling/ | Barge-in vs backchannel | Node ≥1.2.0; enabled by default with LiveKit Cloud creds; self-hosted set `mode: 'adaptive'`; language-agnostic; metrics available [verified] |
| https://docs.livekit.io/agents/logic/fallback-strategies/ | Failover behaviour | FallbackAdapter works in Node for STT/TTS/LLM; TTS does not switch mid-utterance; availability events fire on the adapter [verified] |
| https://docs.livekit.io/testing/observability/data/ | Metrics | per-plugin `metrics_collected`, `ChatMessage.metrics` with `e2e_latency`, `llm_node_ttft`, `tts_node_ttfb`, `playback_latency` [verified] |
| https://docs.livekit.io/testing/simulations/ and https://docs.livekit.io/testing/ | Evals | Text sims on every PR, audio sims nightly, pass rate default 0.75, WER/CER/turn-taking/latency metrics [verified] |
| https://docs.livekit.io/transport/data/rpc/ | RPC limits | 15 KiB UTF-8 payload, method names ≤64 bytes, default response timeout 10 s, typed errors [verified] |
| https://docs.livekit.io/agents/logic/tools/forwarding/ | Agent → browser tools | `performRpc` from agent, `registerRpcMethod` in frontend, `ToolError` on failure [verified] |

## 2. Pricing and free tiers

| Source | Good for | Claim it supports |
|---|---|---|
| https://livekit.com/pricing | Build plan limits | $0/mo, 1,000 agent minutes, 5 concurrent sessions, 5,000 WebRTC minutes, $2.50 inference credits [verified] |
| https://docs.livekit.io/deploy/admin/quotas-and-limits/ | Hard-cap behaviour | Free allowances are hard caps; free projects share allowances; 7,500 turn-detection and 40,000 adaptive-interruption requests [verified] |
| https://docs.livekit.io/transport/self-hosting/ | Self-host alternative | Framework and media server are open source; custom observability via OpenTelemetry [verified] |
| https://docs.sarvam.ai/api/getting-started/pricing and https://www.sarvam.ai/api-pricing | Sarvam cost | ₹100 signup credits; STT ₹0.49/min; Bulbul v3 ₹3/1k chars; v4 Flash ₹2/1k chars [verified] |
| https://docs.sarvam.ai/api/getting-started/models | Model coverage | Saaras v4 = 23 languages; Bulbul v3 = 11; v4 Flash = 10 on this page [verified] |
| https://www.sarvam.ai/blogs/bulbul-v4-flash | v4 Flash performance | <250 ms time-to-first-audio, "11 languages", 83 voices [verified as a blog claim] |

**Discrepancy to re-check:** the models page lists 10 v4 Flash languages while the launch blog says 11. We use `bulbul:v3` in the Node plugin, so this does not block the build; do not quote a single number as certain.

## 3. Sarvam ASR details

| Source | Good for | Claim it supports |
|---|---|---|
| https://docs.sarvam.ai/api/api-guides-tutorials/models/saaras | Saaras v4 modes and limits | 23 languages, five modes (transcribe, translate, verbatim, translit, codemix), keyterm prompting, auto-detect with probability [verified] |
| https://www.sarvam.ai/blogs/introducing-saaras-v4 | Quality | LID error 2.9% top-10 / 5.22% all-22; <150 ms time-to-first-token; robust to code mixing/noise [verified as blog claim] |
| https://docs.sarvam.ai/api/speech-to-text/faq | Practical limits | 30 s cap on REST, WebSocket streaming guidance, 16 kHz mono [verified] |

Keyterms are v4-only; our Node plugin uses v3, so we compensate in the LLM prompt. This is why `04` includes a bake-off.

## 4. Extension and page reading

| Source | Good for | Claim it supports |
|---|---|---|
| https://playwright.dev/docs/chrome-extensions | MV3 testing | Extensions need persistent context; MV3 workers suspend after ~30 s idle [verified] |
| https://www.npmjs.com/package/@crxjs/vite-plugin and https://crxjs.dev/concepts/content/ | Build tooling | CRXJS supports Vite 3–8, HMR for side panel and content scripts; content scripts are isolated-JS but **not** CSS-isolated [verified] |
| https://github.com/graybearo/chrome-extension-side-panel | Side panel pattern | `setPanelBehavior`, tab-aware panel, typed messaging [verified — community starter] |
| https://github.com/MaxwellCohen/visual-screen-reader | AX tree via CDP | `chrome.debugger` + `Accessibility.getFullAXTree` works but shows a banner, conflicts with DevTools, and needs `debugger` permission [verified — community project] |
| https://www.scrapeless.com/en/blog/accessibility-tree-web-scraping | Token cost of AX trees | Measured example: raw HTML 9,824 tokens, full AX 5,951, role-filtered interactive 742 [verified as a measurement on one page] |
| https://dev.to/uy2010cctv/how-i-built-a-100-local-first-chrome-mv3-extension-to-convert-any-webpage-into-clean-markdown-lce | Live DOM principle | Walk the live DOM rather than re-fetching the URL; misses hydration/auth otherwise [verified as author's approach] |

Chrome side panels dock on the right [verified from Chrome extension docs / community starters]. A left-side in-page widget would be a separate overlay and is roadmap.

## 5. Crawling

| Source | Good for | Claim it supports |
|---|---|---|
| https://docs.firecrawl.dev/features/crawl | Hosted crawl behaviour | Sitemap include/skip/only, depth limits, robots respected unless Enterprise override [verified] |
| https://mark1russell7.github.io/crawler/guide/compare/ | Tool comparison | Crawlee (TS, Apache-2.0, `respectRobotsTxtFile`), Crawl4AI robots off by default, Firecrawl AGPL self-host [verified as a comparison compiled from project docs] |
| https://kgi.georgetown.edu/wp-content/uploads/2026/11/Automated-Web-Content-Access-A-Technical-Primer-Final.pdf | RFC 9309 context | robots.txt is a published request, not access authorization; standardised in 2022 [verified] |
| https://blog.gcrawlai.com/check-if-website-allows-scraping-robots-txt/ | Politeness workflow | Check access controls, ToS, official API, personal data, copyright; honour 429 and `Retry-After` [verified as guidance] |
| https://spider.cloud/blog/is-web-scraping-legal-robots-txt-survey/ | Risk context | Survey of robots.txt among top domains; many name AI crawlers or disallow [verified as a survey, not legal advice] |

We choose **Crawlee + Playwright in TypeScript** because it is free, in-stack, and can be configured to respect robots.txt. No legal conclusion is drawn from robots.txt alone.

## 6. Open-source voice alternatives (researched, not chosen for the 2-day build)

- https://github.com/katipally/openlive — local Whisper/Kokoro/Silero pipeline with barge-in; demonstrates a no-cloud path [verified — repo README].
- https://github.com/mrigankad/Sakura-Voice — Indian-language modular voice agent with Sarvam or offline mode [verified — repo README].
- https://github.com/HemantBK/AI-Voice-Assistant — fully OSS pipeline with built-in eval harness; Hindi WER caveats are documented there [verified — repo README].
- https://github.com/euron-sde-team/euron-open-voice-os — self-hosted Pipecat + Next.js dashboard, WER benchmarks showing local Whisper Hindi/Marathi is weak [verified — repo README].

**Judgement:** these are good post-hackathon options, but local Indic STT quality and ops cost make them the wrong primary for two days.

## 7. What I could not verify

- **Exact Round 2 cut-off time, problem statement and judging criteria** — behind the hackathon login. Must be pasted into `README.md §0`.
- **Whether this event scores "how you used voice to build"** — only verified for a different Wispr hackathon.
- **Free-tier LLM rate limits** for the chosen provider — check on signup.
- **LiveKit TurnDetector quality per Indic language** — the old "Hindi only" claim in the original README could not be confirmed; per-language thresholds + VAD fallback are a conservative design, not a measured result.
- **Exact `turnHandling.interruption` field shape in the installed SDK version** — docs describe the mode but the Node snippet was partial. Verify against the installed package before writing session config.
- **Bulbul v4 Flash language count** — 10 vs 11 discrepancy noted above.
- **Whether any chosen demo portal's ToS permits automated crawling** — check manually for each portal before M5; use hand-written cards if unclear.
