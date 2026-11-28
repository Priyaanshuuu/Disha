# 05 — Challenges and risks

> Updated 28 Nov 2026 for the TypeScript/Next.js build. `[verified]` = checked in official docs on 28 Nov 2026; `[judgement]` = engineering opinion; `[unverified]` = confirm before relying on it.
> Mitigations are ordered by what to do first when time runs out.

## 1. Risk register

| Risk | Likelihood | Impact | First mitigation | Fallback |
|---|---|---|---|---|
| Live portal layout changes or session times out | High | High | Live element map + honest "not found"; never rely on a memorised selector | Mock portal + backup video |
| CAPTCHA / OTP / login mid-flow | High | High | Stop and say "यह आप खुद करिए"; never solve or read it | Skip that step in the rehearsed flow |
| Barge-in false positive on "हाँ/अच्छा" | Medium | High | Adaptive interruption model + per-turn cooldown; VAD-only if model misbehaves | Push-to-talk button |
| Barge-in missed on laptop speakers | Medium | High | Browser AEC + client-side ducking; test with speakers, not only headphones | Tell judges to use headphones |
| STT confuses script (Hindi in Urdu script, Indic in Latin) | Medium | Medium | `codemix` mode, native-speaker bake-off, entity-aware LLM prompt | Type-instead fallback |
| TTS has no voice for a detected language | High (for 11 of 22) | Medium | Capability matrix + captions-only with disclosure | Nearest voice with explicit disclosure |
| TurnDetector weak in a language | Medium | Medium | Per-language `unlikelyThreshold`, then `turnDetection: 'vad'` | Fixed endpointing 500–3000 ms |
| Latency p95 > 2.5 s | Medium | Medium | Measure per stage; shorten replies; sentence-chunk TTS; local v1-mini fallback | Accept p50 ≤1.4 s and disclose |
| RPC payload > 15 KiB | Medium | Medium | Rank candidates, cap list, send text excerpt only | Two-step snapshot (summary then detail) |
| Cross-origin iframe hides the target | Medium | Medium | Highlight the frame and say we cannot see inside | Ask user to navigate to the frame's page |
| MV3 worker suspends mid-session | Medium | Medium | Treat worker as stateless; reconnect panel port; rejoin room | Reload panel |
| Free quota exhausted during demo day | Medium | High | Track usage; short sessions; close room after each turn batch | Recorded demo / local mock |
| Crawler blocked by robots.txt / ToS | Medium | Medium | Respect the signal; use hand-written flow cards for that portal | Mock portal |
| Crawled flow card is stale | High | Medium | Live snapshot always wins; diff + timestamp in dashboard | Re-crawl or delete card |
| Sensitive value leaks into a log/transcript | Low | Critical | Redaction classifier before every snapshot and before logging; tests | Stop demo, purge logs |
| Overclaiming to judges | Medium | High | Follow `README.md §8` literally | — |
| Deadline slips | Medium | High | Cut list in `06-build-plan.md`; never cut safety or backup video | Submit video + repo |

## 2. Notes on the big ones

### Live-site drift
Government portals are the least stable part of the system. Treat every flow card as a **hypothesis** with a timestamp. At each step: snapshot → match candidate → highlight → verify the click changed the signature. If the match is weak (< agreed score), say "मुझे यह विकल्प इस पेज पर नहीं दिख रहा" and ask whether to search the whole page. This is why the crawler never gets permission to click.

### Interruption quality
This is the product's signature moment and the most likely thing to embarrass a live demo. Test on the actual laptop speakers with the actual browser tab. Record 10 attempts: 8 clean stops is the minimum claim. Watch for two distinct failures:
- **False barge-in:** agent stops on a backchannel → adaptive interruption + boundary cooldown.
- **Missed barge-in:** agent keeps talking → lower VAD threshold slightly, enable client ducking, check AEC.

### Crawling ethics and limits
`robots.txt` is RFC 9309: a published *request*, not access authorization and not a licence [verified]. Practical rules for this project:
1. Read `robots.txt` and sitemap first; honour crawl-delay and `Retry-After`.
2. Allowlist only the 2–3 public demo portals; depth ≤3, ≤100 pages, ≤1 request per 2–5 s.
3. Stop at login, 401/403, CAPTCHA or paywall. No anti-bot evasion, no proxies to hide identity.
4. Check ToS for "automated access / data mining" clauses; prefer an official API if one exists.
5. Store structure, labels and checksums — never personal data, never form values.
6. Keep a crawl log: host, date, rules applied, paths excluded, rate, approver.
7. If in doubt, do not crawl: use a hand-written flow card and the mock portal.

Crawl4AI defaults `check_robots_txt` to **False** and Firecrawl respects robots by default [verified]. We use Crawlee with `respectRobotsTxtFile` enabled, so politeness is a config default, not a hope.

### Privacy and trust
- No audio stored; no page text stored; logs carry timings and IDs only.
- Sensitive classifier runs **before** snapshot serialisation, before logging and before the LLM prompt.
- Consent screen says exactly what is read and what is never touched.
- DPDP Rules were notified in Nov 2025 with an 18-month phase-in [verified]; consent and data minimisation are good practice regardless of timeline.

### Free-tier cliffs
LiveKit's free Build allowances are hard caps — new operations fail after them, and all free projects under one account share the allowance [verified]. Sarvam gives ₹100 signup credit, then pay as you go [verified]. Assign one person to watch usage during rehearsals; close sessions explicitly; keep the recorded run ready.

## 3. Go/no-go checklist before the demo

- [ ] 3 flows completed in ≥9/10 rehearsals on the real portals.
- [ ] Barge-in ≥8/10 on laptop speakers.
- [ ] p50 end-of-speech → first audio ≤1.4 s measured, not estimated.
- [ ] Sensitive-field test passes: no value in snapshot, RPC, log or transcript.
- [ ] Mock portal and backup video verified on the demo machine, offline.
- [ ] Language chip shows detected language; unverified languages are not voiced.
- [ ] Crawler log shows robots.txt checked for every crawled portal.
- [ ] Claims in `README.md §8` match what was actually tested.
