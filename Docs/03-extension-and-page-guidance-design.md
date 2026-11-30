# 03 — Chrome extension and page guidance design

> Revised 29 Nov 2026 for TypeScript + React + Vite/CRXJS + Bolna bridge. `[verified]` = checked in official docs on 28–29 Nov 2026; `[judgement]` = engineering opinion.
> See `08-crawling-design.md` for the offline crawler and `09-reliability-and-evals.md` for state-machine and eval details.

## 1. Shape of the extension

Manifest V3, Chrome 114+ [verified]:

| Surface | Job | Tech |
|---|---|---|
| `side_panel` (docked **right**) | Voice, reduced-caption disclosure, language chip, journey tracker, controls | React + TypeScript, Vite |
| `background` service worker | Message router, tab awareness, session bootstrap, reconnects | TypeScript, no React, no DOM |
| Content script (`isolated` world) | Reads live DOM, detects changes, owns the highlight overlay | TypeScript + Shadow DOM overlay |
| Mock portal page | Backup demo when a real portal misbehaves | Next.js route in `apps/web` |

Build tooling: Vite + `@crxjs/vite-plugin` (supports Vite 3–8 and HMR for side panel and content scripts) [verified]. Manifest is the source of truth (`defineManifest` gives typed config).

Permissions (least privilege):
- `sidePanel`, `storage`, `activeTab`, `scripting`.
- Host permissions limited to the 2–3 demo portals plus `https://*/*` only if the "works on any site we tested" story needs it; prefer explicit allowlist for the demo build.
- **No** `debugger` permission: `chrome.debugger` + CDP `Accessibility.getFullAXTree` gives a real accessibility tree but shows a permanent yellow "being debugged" banner, conflicts with DevTools, and triggers heavy Web Store review warnings [verified]. We derive an AX-like map from the DOM instead.

```
src/
  background/index.ts       sidePanel.setPanelBehavior, tab ports, reconnect
  sidepanel/App.tsx         reduced-caption disclosure, orb, chip, controls, dev overlay
  content/index.ts          snapshot builder, MutationObserver, overlay mount
  shared/bridge.ts          zod schemas for every page-tool method
  shared/redaction.ts       sensitive field classifier
  shared/language.ts        capability matrix (shared with Bolna config + Next.js)
```

## 2. First run and mic permission

Three screens, under 30 seconds (from `01-product-spec.md` §4.4):
1. Language: "Auto" or a specific language.
2. Mic: one extension page opens, one click to grant. The side panel calls `/api/bolna-session`, receives a short-lived single-use session from Next.js, and starts `BolnaWebCall.start()` from that click.
3. Consent: "Disha reads the page you are on to guide you. It never reads password, OTP, Aadhaar or PAN fields, and it never submits anything."

No secret lives in the extension. The Next.js route holds the Bolna API key server-side and returns an ephemeral session (~120 s TTL, single use). The panel also opens a WebSocket to the Next.js bridge using a `disha_session_id` passed into Bolna via `userData`.

Step 7 implements the mint handler in `apps/web/app/api/bolna-session/route.ts` with schemas in `session.ts`. The panel-generated `disha-{uuid}` id is validated before any upstream call; Bolna receives `{ agent_id, user_data }` from server-only env vars, and the response is accepted only when it matches the documented Web Call `Session` shape with `expires_in <= 120` [verified 29 Nov 2026]. Errors are sanitized and carry `Cache-Control: no-store`. A production build with fake canary credentials produced a dynamic route and a clean client-bundle scan, so no key name or value reached browser assets.

Step 11 adds a user-editable Next.js backend origin (default `http://localhost:3000`) to the side panel and passes `disha_session_id` plus `agent_language` into the SDK's `userData`. The session endpoint is reached through `sessionUrl`, so the browser holds only the short-lived minted session, never `BOLNA_API_KEY` or `BOLNA_AGENT_ID`. The existing `<all_urls>` host permission covers the local or deployed backend; no extension manifest secret was added [implemented 30 Nov 2026]. The root env file now has `BOLNA_AGENT_ID`, and a live retry verified that `POST /api/bolna-session` returns HTTP 200. The user confirmed a working live call in their own browser with mic permission, so the harness-only mic denial is not a product blocker. Step 15 also passes the active `page_url` / `page_title` into `userData`; `POST /api/bolna-session` resolves an approved card into `disha_grounding` before the hosted agent starts, and the system prompt treats it as labels only. This requires regenerating the hosted agent and does not replace the live `page_plan` target check. When the configured backend origin is localhost, the panel warns because Bolna's cloud cannot reach a local page-tool URL. The background worker now connects to the same backend origin over `ws(s):///bridge`, sends `panel_register` for the panel's `disha_session_id`, and answers hub requests through the content-script relay; it injects `content.js` on demand for supported tabs and refuses unsupported pages with a clear error [implemented 30 Nov 2026].

## 3. Live page snapshot (the "element map")

The content script never sends raw HTML. It sends a compact, redacted, ranked list of candidates.

```ts
type Candidate = {
  id: string;          // stable internal id, e.g. "el-17"
  role: string;        // button | link | textbox | combobox | checkbox | tab | heading ...
  name: string;        // accessible name / visible label, trimmed
  selector: string;    // data-disha-id preferred, else robust CSS path
  frame?: string;      // same-origin iframe path
  visible: boolean;    // getComputedStyle + bounding rect + occlusion approximation
  bbox: [x, y, w, h];
  interactive: boolean;
  sensitive: boolean;  // never send value; label only if safe
};
type Snapshot = {
  url: string; title: string; ts: number;
  signature: string;   // hash of visible structure — detects page changes
  candidates: Candidate[];
  text: string;        // short innerText excerpt, redacted
  truncated: boolean;
};
```

Extraction rules:
1. Walk the live DOM — do **not** `fetch(location.href)`. Re-fetching misses client-side hydration and logged-in state [verified pattern].
2. Filter like an assistive tech would: keep interactive roles plus headings and a short text excerpt. Full AX trees are wasteful — role-filtered interactive nodes are roughly 742 tokens versus ~5,951 for a full tree in a measured example [verified]. We approximate this from the DOM: `button`, `a[href]`, `input`, `select`, `textarea`, `[role]`, `[tabindex]`, headings, labels.
3. Skip `script`, `style`, `noscript`, hidden nodes, `aria-hidden` subtrees, and obvious nav/footer noise where safe.
4. Prefer accessible names: `aria-label`, `aria-labelledby`, associated `<label>`, `title`, then visible text.
5. Shadow DOM: recurse into open shadow roots. Same-origin iframes: include with a frame path. Cross-origin frames: emit a single `frame` candidate and tell the user we cannot see inside.
6. Cap at ~40–60 candidates and **≤15 KiB** per bridge payload [judgement; our budget, keep it small even though HTTP/WS allows more]. If larger, rank by relevance to the current flow card and viewport, then set `truncated: true`.
7. Stable ids: inject `data-disha-id` on first snapshot so subsequent highlights survive DOM re-renders where possible.

### Redaction (hard rule)
Classify as sensitive by input `type` (`password`, `hidden`), `autocomplete` (`otp`, `one-time-code`, `cc-*`, `current-password`), and name/id/label text matching `aadhaar|pan|otp|password|cvv|card|pin`. For these candidates:
- emit `role`, `bbox`, `sensitive: true`, and a generic name like "sensitive input";
- **never** emit `value`, `placeholder` content that could contain data, or typed text;
- the agent's reply says "यह आप खुद भरिए — मुझे यह दिखाई नहीं देता" and never asks for the value.

Step 4 implements this as DOM-free modules in `apps/extension/src/page`: `dom.ts` walks the live DOM, open shadow roots and same-origin frames; `redaction.ts` classifies fields and scrubs text; `build-snapshot.ts` ranks, caps and hashes the snapshot; `change-detection.ts` debounces meaningful mutations and history changes. The browser fixture is `apps/extension/tests/page-snapshot.fixture.html` with entry `page-snapshot-entry.ts`; bundle it with esbuild and serve it locally for the browser check [verified 29 Nov 2026].

## 4. Page-tool bridge contract (Bolna ⇄ Next.js ⇄ side panel ⇄ content script)

Bolna cannot call into the side panel directly. Its **custom functions** call our Next.js HTTP API; Next.js relays the request over a WebSocket to the correct panel; the panel forwards it to the content script via `chrome.runtime` ports. This replaces LiveKit RPC.

All methods are zod-validated on both ends. Snapshots stay ≤15 KiB UTF-8, every call has a 1500–3000 ms timeout, and a `turnId` is included so stale results are discarded after interruption.

| Method | Direction | Payload | Response |
|---|---|---|---|
| `page_snapshot` | Bolna function → Next.js → panel → content | `{ disha_session_id, turnId, reason, hint? }` | `Snapshot` |
| `page_highlight` | Bolna function → Next.js → panel → content | `{ disha_session_id, turnId, id, tooltip, lang, durationMs }` | `{ ok, visible }` |
| `page_scroll` | Bolna function → Next.js → panel → content | `{ disha_session_id, turnId, id, block }` | `{ ok }` |
| `page_describe` | Bolna function → Next.js → panel → content | `{ disha_session_id, turnId, id }` | `{ name, role, context }` |
| `page_plan` | Bolna function → Next.js strong reasoner | `{ disha_session_id, turnId, language, snapshot, flowCard? }` | `{ targetId, confidence, evidence, sayHi, sayEn, notFound? }` |
| `page_state` | panel → Next.js (event) | `{ disha_session_id, signature, url }` | ack |

Rules:
- `disha_session_id` is generated in the panel and passed to Bolna as `userData`; it keys the WS hub.
- Only `page_plan` may call the strong reasoning model. It returns **structured JSON only**, never prose and never a selector absent from the live snapshot.
- `page_plan` has `pre_call_message` in the Bolna function config, e.g. "एक सेकंड, मैं पेज देख रहा हूँ…", so the user hears an immediate acknowledgement.
- Any bridge failure becomes an honest "not found" + one clarifying question in the front LLM. Never fabricate a target.
- A `turnId` mismatch or an explicit cancel means the user interrupted; discard the result and do not update the highlight.

Step 8 implements the hub in `apps/web/lib/bridge-hub.ts` behind the zod protocol in `lib/bridge-protocol.ts`. Because Next.js Route Handlers cannot host long-lived WebSockets [installed Next 16 docs, verified 29 Nov 2026], `apps/web/server.ts` is a documented custom server: it passes its `httpServer` to `next()` for normal App Router handling and upgrades only `/bridge` to `ws`. A panel registers once per `disha_session_id`; a newer `turnId` marks earlier in-flight calls stale, a panel disconnect fails their pending work, and a reconnect can register the same session again. All five Step 8 methods are routed, panel `page_state` events are stored and acked, and unanswered calls expire after 3 s [verified 29 Nov 2026].

Step 9 implements `page_plan` separately as the HTTP reasoner in `apps/web/app/api/page-plan`. The request is the shared `PagePlanRequestSchema` plus an optional short `hint`; the response is `PlanResult` directly, not a bridge envelope. The server prompt asks one JSON object only, validates the provider response with the shared schema, rejects a stale echoed `turnId`, and confirms every returned `targetId` against the fresh redacted snapshot before the front LLM may speak it. Low confidence, drift, model failure and missing config all return the same honest not-found instruction with one question. The bounded signature cache keys on `(url, signature, intent)` and replaces `turnId` on a hit [verified 29 Nov 2026].

Step 10 wires the five Bolna custom functions to `apps/web/app/api/page/{plan,snapshot,highlight,scroll,describe}`. Route Handlers and the custom WebSocket server now share one hub through `apps/web/lib/bridge-runtime.ts`, so an HTTP function call reaches the registered panel without a second hub instance. Function payloads are snake_case and zod-validated; converters emit the camelCase bridge schema. `{{disha_session_id}}` is auto-substituted from Bolna `user_data`, while `turn_id` is optional and resolved server-side when Bolna cannot supply a fresh value. `page_plan` fetches the live redacted snapshot through `page_snapshot`, calls the Step 9 reasoner and returns `PlanResult` directly; it has a spoken pre-call acknowledgement, and any snapshot failure becomes an honest not-found plan. The generated tool list contains only these five read/highlight/scroll/describe/plan functions: the agent never clicks, submits or types for the caller [verified 29 Nov 2026].

Step 13 adds an explicit interruption path alongside turn supersession. The panel's barge-in handler sends `panel:cancel` to the background worker, which relays `content:cancel` to clear any active overlay, and posts `POST /api/page/cancel` with the Disha session id. `BridgeHub.cancelSession()` bumps the session sequence, fails every pending request with `INTERRUPTED`, and makes any late reply drop on sequence mismatch. The panel also clears its current turn id and refuses late `page_snapshot` responses [implemented 30 Nov 2026; deterministic tests passed]. An in-flight strong-reasoner HTTP call cannot be aborted by the browser-side signal; its page-tool replies are fenced at the hub, and the live drill must still confirm no stale spoken instruction.

## 5. Highlight overlay

- Mount a single overlay root in a **Shadow DOM** container: content-script CSS is not isolated by default, and host-page rules can otherwise break the UI [verified].
- Orange pulsing ring around the target, rest of page slightly dimmed, tooltip next to it in the user's language with the exact on-screen label in quotes.
- Scroll into view with `block: 'center'` before highlighting; if the element is hidden under a sticky header, adjust.
- Auto-remove on navigation, page signature change, interruption, or panel close. Stale highlights are worse than none.
- Respect `prefers-reduced-motion`: replace pulse with a static thick ring.
- Accessibility: overlay is `aria-hidden`; the panel carries the spoken instruction and a screen-reader label.

Step 5 implements this with `find-element.ts` (safe internal ids plus document-relative rects), `scroll.ts` (sticky-header-aware scroll only), and `highlight.ts` (single Shadow DOM overlay, language-aware tooltip, tracker that re-finds the target on mutation/scroll/resize). The fixture is `apps/extension/tests/highlight.fixture.html` with harness `highlight-viewports.html` and entry `highlight-entry.ts`; bundle with esbuild and serve locally for the three-viewport browser check [verified 29 Nov 2026]. That check exposed and fixed an iframe-coordinate bug: an overlay inside a frame must stop its rect conversion at its own document rather than adding the parent frame offset.

## 6. Page-change detection

- `MutationObserver` on `document.body` (subtree, childList, attributes for `hidden`/`class`/`style`), debounced ~150 ms.
- Listen to `focus` changes and SPA navigation (`pushState`/`replaceState` wrappers + `Navigation API` where available) plus `chrome.tabs.onUpdated` in the worker.
- Compute `signature` from the visible candidate list (ids + names + roles). Only notify the Next.js bridge / strong reasoner when the signature changes meaningfully — not on every animation frame.
- Only the **active tab of a window with an open panel** runs the observer; other tabs stay cheap [judgement, matches known patterns].
- MV3 service workers suspend after ~30 s idle [verified]; treat the worker as ephemeral, reconnect panel ports on wake, and keep no essential state only in memory.

Step 6 adds the MV3 shell in `apps/extension/src/shell`: `background.ts` owns the panel port, active-tab context and zod-validated bridge relay; `content.ts` wires the Step 4 snapshot API and Step 5 highlight/scroll API to the same bridge contract; `side-panel/App.tsx` renders the six UI states with explicit mic consent and a type-instead fallback. The panel reconnects its port after a worker wake and treats a disconnected port as a no-op rather than throwing. The UI is bundled with esbuild into `apps/extension/dist` and the manifest uses `side_panel.default_path` plus `setPanelBehavior({ openPanelOnActionClick: true })` for right-docked panel opening [verified 29 Nov 2026]. Branded Chrome 158 ignores `--load-extension`, so browser validation used CDP `Extensions.loadUnpacked` and `Extensions.triggerAction`; the action click opened `side-panel.html`, all six states rendered, mic consent gated the voice button, typed fallback worked, and `Inspect page` returned a live snapshot through the worker with zero console errors.

## 7. Safety rules (non-negotiable)

1. Never auto-click submit, pay, verify, or solve a CAPTCHA.
2. Never read or transmit sensitive field values (see §3).
3. Never type into a form on the user's behalf in this version.
4. Never guess: if `page.snapshot` has no plausible candidate, say so and ask one question.
5. Never keep audio or page text after the session; logs hold timings and IDs only.
6. Every highlight is reversible and visually obvious; the user is always in control of the click.

## 8. Performance and testing

- Snapshot target <50 ms on a typical page; measure with `performance.now()` and expose in the dev overlay.
- Overlay must not thrash layout; use `transform`/`opacity` animations only.
- Tests: unit tests for redaction classifier and selector stability; browser tests with Playwright against the mock portal; manual checks on 2 real portals for highlight accuracy and cross-origin iframe honesty.
- After install/update, tell the user to refresh open tabs so the content script injects.
