# 07 — Sources, claims and gaps

> Research pass: **28–29 Nov 2026**. Links were read through web search/fetch on those dates; re-check anything marked `[unverified]` before relying on it.
> Tags match README: `[verified]` = read on an official docs/product page; `[judgement]` = engineering inference; `[unverified]` = could not confirm.
> The LiveKit section is kept as **historical context** because the earlier design was replaced; it is not the current stack.

## 1. Bolna Web Call SDK (current browser transport)

| Source | Good for | Claim it supports |
|---|---|---|
| https://www.bolna.ai/docs/developer-resources/sdks/web-call | Browser SDK overview | `@bolna/web-call` v3.0.1 provides WebRTC Opus audio, AEC/NS/AGC on by default, TURN included, and render-your-own-UI [verified] |
| https://www.bolna.ai/docs/developer-resources/sdks/web-call-api | Methods, events, session flow | `start()`, `stop()`, `setMuted()`, `isMuted()`, `getState()`, `getRunId()`; events `state-change`, `media-permission`, `call-start`, `call-end`, `error`, `volume-level` [verified] |
| https://www.bolna.ai/docs/developer-resources/sdks/web-call-templates | UI templates | Example patterns for browser call UI; no transcript event documented [verified] |
| https://www.bolna.ai/docs/sdks/web-call | Older path | Shows v3.0.0 beta / available on request; conflicts with the newer v3.0.1 npm path — **verify account access** `[unverified]` |
| https://www.npmjs.com/package/@bolna/web-call | Package version | v3.0.1 referenced in newer docs and installed in `@disha/extension` [verified 30 Nov 2026]; shipped code posts `{ user_data }` to `sessionUrl` and exposes the six documented events |

Security fact: the browser never holds a `bn-` Bolna API key. Next.js `/api/bolna-session` mints a short-lived, single-use session (~120 s TTL) [verified]. `userData` is passed through session minting and substituted into the agent prompt/welcome message [verified].

**Caption gap resolved by scope decision:** no documented or source-visible in-call transcript/caption event was found in the six Web Call SDK events. Post-call transcripts/recordings are available in the execution record [verified]. The user approved reduced captions on 30 Nov 2026; see `02 §6` and Step 12 of `steps.md`.

## 2. Bolna tools, platform and providers

| Source | Good for | Claim it supports |
|---|---|---|
| https://www.bolna.ai/docs/agent-setup/tools-tab | Tools configuration | Custom functions can be added to an agent [verified] |
| https://www.bolna.ai/docs/tool-calling/custom-function-schema | Schema shape | OpenAI-style function schema plus `key: "custom_task"` [verified] |
| https://www.bolna.ai/docs/tool-calling/custom-function-calls | Runtime behaviour | Bolna calls an HTTP endpoint during the call; usable as our page-tool bridge [verified] |
| https://www.bolna.ai/docs/platform-concepts.md | Pipeline and engine | STT → LLM → TTS under 600 ms claim; Engine tab controls latency, interruption and hangup; execution record has transcript/recording [verified as platform claim] |
| https://www.bolna.ai/docs/sarvam-transcriber | Sarvam STT in Bolna | `endpointing`, `vad_threshold`, `vad_prefix_padding_ms`; default endpointing 250 ms; no `mode` field, so `transcribe` mode can return English in native script [verified] |
| https://www.bolna.ai/docs/sarvam-transcriber | Sarvam language limits | 12 codes through Bolna — `en`, `hi`, `bn`, `ta`, `te`, `gu`, `kn`, `ml`, `mr`, `pa`, `od`, `as`; others fail with `400 Provided language: ... is not available for the model: ...` [verified] |
| https://www.bolna.ai/docs/sarvam-voice | Sarvam TTS in Bolna | Bulbul v4 Flash covers 9 codes; Bulbul v3 covers 11; Malayalam/Odia require `bulbul:v3`; both `voice` and `voice_id` are required [verified] |
| https://www.bolna.ai/docs/soniox | Code-switching STT | `stt-rt-v6` newest model, multilingual auto-detect, per-token language ID, semantic endpoint detection, web calls at 16 kHz [verified] |
| https://www.bolna.ai/docs/api-reference/agent/v2/create | Create Agent API | `POST /v2/agent` body shape, plain language codes, `tools_config`, `tasks`, `agent_prompts`, and provider/model validation [verified] |
| https://www.bolna.ai/docs/tool-calling/custom-function-schema | Custom function schema | `name`, `description`, `parameters`, `key: "custom_task"`, `value.{method,url,param,headers?}`, optional `pre_call_message` [verified] |
| https://www.bolna.ai/docs/api-reference/agent/v2/create | Create Agent OpenAPI | `api_tools.tools` is an array of function objects; `tools_params` is keyed by tool name and holds execution configs only. A JSON-string `tools` produced live `400 {"message":"string indices must be integers"}` [verified] |
| https://www.bolna.ai/docs/api-reference/voice/get_all | Voice catalog | Live lookup completed on 29 Nov 2026; demo pair recorded as `Simran (Customer) [code-mixed]` / `simran_enhi_customer` for Sarvam `bulbul:v4-flash` [verified] |

`pre_call_message` on a custom function is the immediate acknowledgement channel used by the two-tier LLM design [verified from docs]. The unauthenticated create-agent dry-run, live voice catalog lookup, and authenticated create/delete check are complete [verified 29 Nov 2026].

## 3. Sarvam direct API (capability context, not our runtime path)

| Source | Good for | Claim it supports |
|---|---|---|
| https://docs.sarvam.ai/api/api-guides-tutorials/models/saaras | Saaras modes | 23 languages, modes including `transcribe`, `translit`, `codemix`; keyterm prompting; auto-detect with probability [verified] |
| https://www.sarvam.ai/blogs/introducing-saaras-v4 | Quality | LID error 2.9% top-10 / 5.22% all-22; <150 ms time-to-first-token [verified as blog claim] |
| https://docs.sarvam.ai/api/getting-started/models | Coverage | Saaras v4 = 23 languages; Bulbul v3 = 11; v4 Flash = 10 on this page [verified] |
| https://www.sarvam.ai/blogs/bulbul-v4-flash | v4 Flash performance | <250 ms time-to-first-audio, "11 languages", 83 voices [verified as blog claim] |
| https://docs.sarvam.ai/api/getting-started/pricing and https://www.sarvam.ai/api-pricing | Cost | ₹100 signup credits; STT ₹0.49/min; Bulbul v3 ₹3/1k chars; v4 Flash ₹2/1k chars [verified] |
| https://docs.sarvam.ai/api/speech-to-text/faq | Practical limits | 30 s REST cap, WebSocket streaming guidance, 16 kHz mono [verified] |

Discrepancy: v4 Flash languages are listed as 10 on the models page and 11 in the launch blog. Quote neither as certain. Bolna TTS limits are the ones that govern the build.

## 4. Extension, page reading and crawling

| Source | Good for | Claim it supports |
|---|---|---|
| https://playwright.dev/docs/chrome-extensions | MV3 testing | Extensions need persistent context; MV3 workers suspend after ~30 s idle [verified] |
| https://www.npmjs.com/package/@crxjs/vite-plugin and https://crxjs.dev/concepts/content/ | Build tooling | CRXJS supports Vite 3–8 and HMR for side panel/content scripts; content scripts are isolated-JS but not CSS-isolated [verified] |
| https://github.com/graybearo/chrome-extension-side-panel | Side panel pattern | `setPanelBehavior`, tab-aware panel, typed messaging [verified — community starter] |
| https://github.com/MaxwellCohen/visual-screen-reader | AX tree via CDP | `chrome.debugger` + `Accessibility.getFullAXTree` works but needs `debugger` permission and shows a banner [verified — community project] |
| https://www.scrapeless.com/en/blog/accessibility-tree-web-scraping | Token cost | Role-filtered interactive tree is far smaller than raw HTML/AX tree [verified as a one-page measurement] |
| https://docs.firecrawl.dev/features/crawl | Hosted crawl behaviour | Sitemap include/skip/only, depth limits, robots respected unless overridden [verified] |
| https://mark1russell7.github.io/crawler/guide/compare/ | Tool comparison | Crawlee is TS, Apache-2.0, supports `respectRobotsTxtFile` [verified as comparison compiled from project docs] |
| https://kgi.georgetown.edu/wp-content/uploads/2026/11/Automated-Web-Content-Access-A-Technical-Primer-Final.pdf | RFC 9309 context | robots.txt is a published request, not access authorization [verified] |

We choose **Crawlee + Playwright in TypeScript** for the offline hint crawl, and live DOM reading for truth.

## 5. Earlier LiveKit research (historical only)

These sources supported the **superseded** LiveKit Agents Node.js design. They are retained so the decision trail is honest and so we can compare trade-offs if Bolna Web Call access fails.

| Source | What it established |
|---|---|
| https://docs.livekit.io/reference/agents-js/ | `@livekit/agents` TypeScript SDK and RPC tool forwarding [verified] |
| https://github.com/livekit/agents-js/blob/main/AGENTS.md | Audio In → VAD → STT → LLM → TTS pipeline; `FallbackAdapter`; plugins [verified — repo doc] |
| https://docs.livekit.io/reference/agents-js/modules/plugins_agents_plugin_sarvam.html | Node plugin uses `saaras:v3` with `codemix`; TTS `bulbul:v2`/`v3` [verified] |
| https://docs.livekit.io/agents/models/stt/sarvam/ | Realtime STT is Python-only; Node has legacy STT [verified] |
| https://docs.livekit.io/agents/logic/turns/ | TurnDetector, `stt` EOT mode for strong-EOT providers [verified] |
| https://docs.livekit.io/agents/logic/turns/adaptive-interruption-handling/ | Adaptive barge-in vs backchannel [verified] |
| https://docs.livekit.io/testing/observability/data/ | `ChatMessage.metrics` with `e2e_latency`, TTFT, TTFB [verified] |
| https://docs.livekit.io/transport/data/rpc/ | 15 KiB RPC payload limit; default 10 s timeout [verified] |
| https://livekit.com/pricing | Build plan free caps [verified at the time] |

Why replaced: Bolna gives a browser Web Call SDK, strong Indic provider mix and config-driven runtime while keeping **our** source TypeScript. The costs are a custom page-tool bridge, no live transcript event and less fine-grained built-in metrics. See `steps.md` Step 12 and `09-reliability-and-evals.md`.

## 6. What I could not verify

- **Exact Round 2 cut-off time, problem statement and judging criteria** — behind the hackathon login.
- **Whether this event scores "how you used voice to build"** — verified only for a different Wispr hackathon.
- **Bolna Web Call account access and exact installed SDK version** — older docs path conflicts with newer one.
- **Exact list of the 12 Sarvam languages available through Bolna** — must be recorded before Step 14.
- **Whether Bolna support can expose a live transcript/data event for web calls** — Step 12.
- **Exact generated config field names for transcriber, engine, `pre_call_message` and custom functions** — verify in account/API before Step 3.
- **Bolna/Soniox passthrough pricing and rate limits** — check before the bake-off.
- **Bulbul v4 Flash language count** — 10 vs 11 discrepancy.
- **Whether chosen demo portals' ToS permit automated crawling** — check manually before Step 15; hand-written cards if unclear.
