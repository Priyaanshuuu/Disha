# 08 — Crawling design: live page reading + polite offline crawl

> Added 28 Nov 2026, revised 29 Nov 2026 for the Bolna architecture. `[verified]` = checked in official docs on 28–29 Nov 2026; `[judgement]` = engineering opinion; `[unverified]` = confirm before relying on it.
> This document answers "how does the crawling of the agent work?" There are **two different mechanisms**, and conflating them is the main design mistake to avoid.

## 1. Two layers, two jobs

| Layer | Runs where | When | Authority | Job |
|---|---|---|---|---|
| **A. Live page reading** | Content script in the user's tab | Every turn | **Source of truth** | See exactly what the user sees now, including logged-in state and client-rendered UI |
| **B. Offline polite crawl** | Next.js API + Crawlee/Playwright worker | Manually triggered / scheduled | **Hint only** | Pre-build site maps, element maps and hand-verified flow cards for 2–3 demo portals |

The strong reasoner may use a flow card to know *what to look for*, but it must confirm the target against a fresh `page.snapshot` before returning a `targetId`. If the card and the live page disagree, the live page wins.

Why both [judgement]:
- A crawler without a logged-in session cannot see most citizen-facing after-login steps.
- A live-only agent has no memory of a portal's structure and wastes turns searching.
- Government pages change constantly; offline data decays fast. A diff on refresh tells us when a card is stale.

## 2. Layer A — live page reading

Described fully in `03-extension-and-page-guidance-design.md`. Summary of the contract used by the crawler/flow-card layer:

```ts
Snapshot = {
  url, title, ts,
  signature,        // hash of visible structure
  candidates: [{ id, role, name, selector, frame?, visible, bbox, interactive, sensitive }],
  text,             // short redacted excerpt
  truncated,
};
```

Rules that matter for crawling:
1. Read the **live DOM**, never `fetch(location.href)` — re-fetching misses hydration and authenticated state [verified pattern].
2. AX-like filtering: interactive roles + headings + short text; full AX trees are ~8× more expensive than role-filtered nodes [verified measurement].
3. Sensitive fields are classified before serialisation; values are never emitted.
4. Cross-origin iframes: one frame candidate and an honest "cannot see inside" message.
5. Every step is verified by comparing a new snapshot signature after the user clicks.

## 3. Layer B — offline polite crawler

### 3.1 Pipeline

```
Trigger (Next.js /api/crawl, manual button in dashboard)
   │
   ├─ 1. Load allowlist: only the 2–3 demo portals (*.gov.in where applicable)
   ├─ 2. GET robots.txt (RFC 9309) → parse groups, disallows, crawl-delay, sitemap
   │      5xx/timeout → pause, do NOT crawl; 404 → no rules, continue with checks
   ├─ 3. Discover URLs: sitemap first (`sitemap: only/include`), then shallow link BFS
   │      depth ≤3, ≤100 pages/site, strip tracking query params
   ├─ 4. Pre-flight per URL: skip disallowed, login, 401/403, CAPTCHA, personal-data pages
   ├─ 5. Fetch politely: ≤1 request / 2–5 s per host, honour crawl-delay and Retry-After
   ├─ 6. Render with Playwright for JS-heavy pages (Crawlee PlaywrightCrawler, TS)
   ├─ 7. Extract: same Candidate/Snapshot shape as Layer A + page text + form metadata + screenshot hash
   ├─ 8. Diff vs previous crawl → changed / unchanged / removed
   └─ 9. Store with provenance, expose /api/flows and dashboard review
```

Tool choice: **Crawlee** (TypeScript, Apache-2.0, `respectRobotsTxtFile`) + Playwright, run from `packages/crawler` [verified]. Crawl4AI defaults robots-check off and Firecrawl is a hosted/AGPL service; neither fits the free, in-stack requirement as well [verified comparison]. No anti-bot evasion, no proxy rotation to hide identity.

### 3.2 Extraction per page

Reuse the same extractor as the content script where possible (shared `packages/shared/snapshot.ts`) so offline and live maps have identical semantics.

Additional offline-only fields:
```ts
type CrawledPage = {
  url: string;
  crawledAt: string;
  httpStatus: number;
  robotsRule: string;          // which group matched
  signature: string;           // structure hash for diffing
  candidates: Candidate[];     // same schema as live
  headings: string[];
  forms: [{ name, fieldCount, sensitiveFieldCount, submitLabel }];
  links: string[];             // for site map
  screenshotHash?: string;     // no image stored; screenshots are explicitly out of scope
  diff: 'new' | 'changed' | 'unchanged';
};
```

Store only structure and labels. **Never** store form values, names, IDs, Aadhaar/PAN/OTP data, or screenshots of filled forms.

### 3.3 Flow cards (human-verified playbooks)

A flow card is the bridge between the crawler and the voice agent.

```ts
type FlowCard = {
  id: string;                    // e.g. 'pan-aadhaar-status'
  portal: string;
  goal: string;                  // user task in plain language
  languageHints: string[];       // words users say in hi/en/Hinglish
  steps: [{
    intent: string;              // "find the Link Aadhaar Status link"
    match: { nameIncludes?: string[]; role?: string; nearText?: string };
    selectorHints: string[];     // from crawler, lower priority than live match
    expectedNextSignature?: string;
    sensitive: boolean;          // true → user does it alone
    say: { 'hi-IN': string; 'en-IN': string };
  }];
  sourceUrls: string[];
  crawledAt: string;
  approvedBy: string;            // a human clicked "approve"
  approvedAt: string;
};
```

Rules:
- Cards are generated as **drafts** by the crawler and must be approved in the Next.js dashboard before the agent can use them.
- `match` is semantic (role + label + nearby text); `selectorHints` are only a tiebreaker. A stale selector must not break a step.
- Each card records the crawl timestamp and source URLs. If the live signature differs from `expectedNextSignature`, log a drift event and fall back to free-form live search.
- Sensitive steps are flagged; the agent says "fill this yourself" and does not read or write them.
- For the demo build: **2–3 cards**, hand-checked end to end. More cards are P1.

### 3.4 Storage and API

Minimal, free-tier-friendly storage:

| Data | Store | Reason |
|---|---|---|
| Crawled pages + diffs | JSON files in repo or SQLite/Postgres if already available | Small, inspectable, no new service |
| Flow cards | JSON + version in git; served by Next.js `/api/flows` | Reviewable via PR, easy rollback |
| Crawl log | Append-only JSONL | Provenance for robots rules, rate, approver |

Next.js surfaces:
- `POST /api/crawl` — trigger a crawl for an allowlisted portal (protected by a local/dev token).
- `GET /api/flows` — agent fetches approved cards at session start.
- `/dashboard` — list crawled pages, diffs, drafts and approve/reject buttons.

### 3.5 Politeness and legal constraints (non-negotiable)

1. Parse and obey `robots.txt` (RFC 9309). A `Disallow` is treated as "no". 5xx/timeout → pause and retry later [verified guidance].
2. Start from the declared sitemap where present; BFS only if needed.
3. Pace by **total host load**, not per worker: ten workers with 10 s delays still send ~1 req/s.
4. Honour `Retry-After` on 429; lower the rate after any 429.
5. Stop at login walls, 401/403, CAPTCHA and paywalls. No credential use, no anti-bot evasion [verified guidance].
6. Check ToS for "automated access / data mining" clauses before the first full run. Prefer an official API if one exists.
7. robots.txt is a request, not authorization or a licence [verified]; when in doubt, **do not crawl** — write the card by hand from a page the user visited.
8. No personal data collected or retained; no filling forms; no clicking submit.
9. Keep a crawl log with host, date, matched robot group, excluded paths, rate and approver.

## 4. Failure modes

| Failure | Behaviour |
|---|---|
| robots.txt disallows the portal | No crawl. Hand-written card + live-only guidance. Record the reason. |
| Sitemap missing | Shallow BFS from homepage with depth ≤3 and strict allowlist. |
| JS-only page renders empty | Playwright wait for network idle + selector wait; if still empty, mark `unreadable` and skip. |
| Page drift detected | Flag card stale in dashboard; reasoner ignores selector hints and searches live candidates. |
| Logged-in step | Crawler cannot see it; the live layer handles it; card marks the step `sensitive: true` and instructs the user. |
| Rate limit / 429 | Back off per `Retry-After`, then reduce global rate for that host. |
| Crawler finds a plausible button but live snapshot has none | Honest "not found" + one clarifying question. Never invent a click. |
| Cross-origin iframe target | Highlight frame, say we cannot see inside, ask user to navigate. |

## 5. Acceptance tests for M5

1. Run `/api/crawl` against `<portal A>`; log shows robots.txt fetched, matched group, sitemap used, and ≤1 request / 2–5 s.
2. Dashboard lists pages with `new/changed/unchanged` diffs and timestamps; no form values appear anywhere in storage.
3. One approved flow card drives step 1 of a live demo, and the highlight comes from the live snapshot, not the stored selector.
4. Change a button label on the mock portal → card is flagged stale; agent still finds the button by live label search or says "not found".
5. Point the crawler at a portal with `Disallow: /` → it refuses and logs the reason; no requests to disallowed paths.

## 6. What is deliberately out of scope

- Full-web crawling or indexing more than 2–3 portals.
- Screenshot-based grounding or visual element detection.
- Auto-clicking, form filling, CAPTCHA solving, login with user credentials.
- Legal determination of scraping rights — this doc gives engineering guardrails, not legal advice.
- A vector database. A small, reviewable JSON card set is more reliable than semantic search over a stale corpus.
