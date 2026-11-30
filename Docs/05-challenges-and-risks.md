# 05 — Challenges and risks

> Updated 29 Nov 2026 for the TypeScript/Next.js + hosted Bolna build. `[verified]` = checked in official docs on 28–29 Nov 2026; `[judgement]` = engineering opinion; `[unverified]` = confirm before relying on it.
> Mitigations are ordered by what to do first when time runs out.

## 1. Risk register

| Risk | Likelihood | Impact | First mitigation | Fallback |
|---|---|---|---|---|
| Live portal layout changes or session times out | High | High | Live element map + honest "not found"; never rely on a memorised selector | Mock portal + backup video |
| CAPTCHA / OTP / login mid-flow | High | High | Stop and say "यह आप खुद करिए"; never solve or read it | Skip that step in the rehearsed flow |
| Barge-in false positive on "हाँ/अच्छा" | Medium | High | Prompt/STT phrase policy + 1 s barge-in cooldown; tune Bolna `number_of_words_for_interruption`; push-to-talk if needed | Push-to-talk button |
| Barge-in missed on laptop speakers | Medium | High | Web Call SDK AEC + Web Audio local-speech ducking; test with speakers, not only headphones | Tell judges to use headphones |
| STT confuses script (Hindi in Urdu script, Indic in Latin) | Medium | Medium | Soniox multilingual code-switching, native-speaker bake-off, entity-aware prompt | Type-instead fallback |
| TTS has no voice for a detected language | High (for ~11 of 22) | Medium | Capability matrix + captions-only with disclosure | Nearest voice with explicit disclosure |
| Endpointing weak in a language | Medium | Medium | Tune Bolna `endpointing` per transcriber; choose Soniox semantic endpointing | Fixed 400–500 ms endpointing |
| Latency p95 > 2.5 s | Medium | Medium | Measure ack and answer separately; shorten replies; cache `page_plan` by signature | Accept p50 ≤1.4 s and disclose |
| Bridge payload > 15 KiB | Medium | Medium | Rank candidates, cap list, send text excerpt only | Two-step snapshot (summary then detail) |
| Cross-origin iframe hides the target | Medium | Medium | Highlight the frame and say we cannot see inside | Ask user to navigate to the frame's page |
| MV3 worker suspends mid-session | Medium | Medium | Treat worker as stateless; reconnect panel WS; re-register session | Reload panel |
| Balance / quota exhausted during demo day | Medium | High | Watch Bolna wallet and Sarvam credits; short calls; close call after each batch | Recorded demo / local mock |
| Web Call SDK has no live transcript event | High | Medium | Separate caption path or explicit reduced-captions disclosure; test early | Audio + highlighted tooltip only; approved 30 Nov 2026 |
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
- **False barge-in:** agent stops on a backchannel → check the prompt/STT phrase policy, 1 s barge-in cooldown and `interruptionWords`; test `"हाँ-हाँ"` explicitly.
- **Missed barge-in:** agent keeps talking → lower `endpointingMs` slightly, verify the local mic meter has permission, check Web Call SDK AEC.
- **Two speakers racing:** never allow the strong reasoner to emit audio; only the front LLM owns TTS.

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
Bolna calls deduct from a wallet by duration, provider cost and platform fee; a low balance produces a `balance-low` execution status [verified 29 Nov 2026]. Sarvam gives ₹100 signup credit, then pay as you go [verified]. Assign one person to watch usage during rehearsals; end calls explicitly; keep the recorded run ready.

## 3. Go/no-go checklist before the demo

- [ ] 3 flows completed in ≥9/10 rehearsals on the real portals.
- [ ] Barge-in ≥8/10 on laptop speakers.
- [ ] p50 end-of-speech → first audio ≤1.4 s measured, not estimated.
- [ ] Sensitive-field test passes: no value in snapshot, bridge payload, log or recorded output.
- [ ] Mock portal and backup video verified on the demo machine, offline.
- [ ] Language chip shows detected language; unverified languages are not voiced.
- [ ] Crawler log shows robots.txt checked for every crawled portal.
- [ ] Claims in `README.md §8` match what was actually tested.

Status note (30 Nov 2026): the approved demo scope is **two flows**, not three (`06-build-plan.md §1`). The local mock portal passed a browser smoke check, but the backup video, two full cold-start runs, live interruption/latency measurements and live judge-Q&A check are still missing. See `evals/step18-demo.md`.
