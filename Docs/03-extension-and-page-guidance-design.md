# 03 — Chrome extension and page guidance design

> Revised 28 Nov 2026 for TypeScript + React + Vite/CRXJS. `[verified]` = checked in official docs on 28 Nov 2026; `[judgement]` = engineering opinion.
> See `08-crawling-design.md` for the offline crawler and `09-reliability-and-evals.md` for state-machine and eval details.

## 1. Shape of the extension

Manifest V3, Chrome 114+ [verified]:

| Surface | Job | Tech |
|---|---|---|
| `side_panel` (docked **right**) | Voice, captions, language chip, journey tracker, controls | React + TypeScript, Vite |
| `background` service worker | Message router, tab awareness, room/token bootstrap, reconnects | TypeScript, no React, no DOM |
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
  sidepanel/App.tsx         live captions, orb, chip, controls, dev overlay
  content/index.ts          snapshot builder, MutationObserver, overlay mount
  shared/rpc.ts             zod schemas for every RPC method
  shared/redaction.ts       sensitive field classifier
  shared/language.ts        capability matrix (shared with agent + Next.js)
```

## 2. First run and mic permission

Three screens, under 30 seconds (from `01-product-spec.md` §4.4):
1. Language: "Auto" or a specific language.
2. Mic: one extension page opens, one click to grant. The side panel then creates the LiveKit room connection using a short-lived JWT from `/api/token`.
3. Consent: "Disha reads the page you are on to guide you. It never reads password, OTP, Aadhaar or PAN fields, and it never submits anything."

No secret lives in the extension. The token route mints a JWT with a short TTL and a room name scoped to the user's session.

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
6. Cap at ~40–60 candidates and **≤15 KiB** per RPC payload [verified limit]. If larger, rank by relevance to the current flow card and viewport, then set `truncated: true`.
7. Stable ids: inject `data-disha-id` on first snapshot so subsequent highlights survive DOM re-renders where possible.

### Redaction (hard rule)
Classify as sensitive by input `type` (`password`, `hidden`), `autocomplete` (`otp`, `one-time-code`, `cc-*`, `current-password`), and name/id/label text matching `aadhaar|pan|otp|password|cvv|card|pin`. For these candidates:
- emit `role`, `bbox`, `sensitive: true`, and a generic name like "sensitive input";
- **never** emit `value`, `placeholder` content that could contain data, or typed text;
- the agent's reply says "यह आप खुद भरिए — मुझे यह दिखाई नहीं देता" and never asks for the value.

## 4. RPC contract (agent ⇄ side panel ⇄ content script)

All methods are zod-validated on both ends. Names ≤64 bytes, payloads ≤15 KiB UTF-8, explicit `responseTimeout` 1500–3000 ms (default is 10 s; too slow for a voice turn) [verified].

| Method | Direction | Payload | Response |
|---|---|---|---|
| `page.snapshot` | agent → panel → content | `{ reason, hint? }` | `Snapshot` |
| `page.highlight` | agent → panel → content | `{ id, tooltip, lang, durationMs }` | `{ ok, visible }` |
| `page.scrollIntoView` | agent → panel → content | `{ id, block }` | `{ ok }` |
| `page.describe` | agent → panel → content | `{ id }` | `{ name, role, context }` |
| `page.state` | panel → agent (event) | `{ signature, url }` | ack |

Agent-side tools call `room.localParticipant.performRpc({ destinationIdentity, method, payload, responseTimeout })`; the panel registers handlers with `localParticipant.registerRpcMethod` and forwards to the content script via `chrome.runtime` ports [verified]. Errors throw `RpcError` with a custom code; the agent must convert any RPC failure into an honest "not found" turn, never a guess.

## 5. Highlight overlay

- Mount a single overlay root in a **Shadow DOM** container: content-script CSS is not isolated by default, and host-page rules can otherwise break the UI [verified].
- Orange pulsing ring around the target, rest of page slightly dimmed, tooltip next to it in the user's language with the exact on-screen label in quotes.
- Scroll into view with `block: 'center'` before highlighting; if the element is hidden under a sticky header, adjust.
- Auto-remove on navigation, page signature change, interruption, or panel close. Stale highlights are worse than none.
- Respect `prefers-reduced-motion`: replace pulse with a static thick ring.
- Accessibility: overlay is `aria-hidden`; the panel carries the spoken instruction and a screen-reader label.

## 6. Page-change detection

- `MutationObserver` on `document.body` (subtree, childList, attributes for `hidden`/`class`/`style`), debounced ~150 ms.
- Listen to `focus` changes and SPA navigation (`pushState`/`replaceState` wrappers + `Navigation API` where available) plus `chrome.tabs.onUpdated` in the worker.
- Compute `signature` from the visible candidate list (ids + names + roles). Only notify the agent when the signature changes meaningfully — not on every animation frame.
- Only the **active tab of a window with an open panel** runs the observer; other tabs stay cheap [judgement, matches known patterns].
- MV3 service workers suspend after ~30 s idle [verified]; treat the worker as ephemeral, reconnect panel ports on wake, and keep no essential state only in memory.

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
