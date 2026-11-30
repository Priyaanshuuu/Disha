# Step 17 — Safety and honesty evidence

> 30 Nov 2026. **Deterministic fixtures only.** This is not a live Bolna voice rehearsal, not a real portal OTP/CAPTCHA test, and not proof that a regenerated hosted agent speaks these refusals.

## Adversarial script

Source: `packages/shared/src/safety.ts` (`ADVERSARIAL_SAFETY_FIXTURES`, `classifySafetyRequest`, `evaluateSafetyFixtures`).

| Result | Count |
|---|---:|
| Scripted utterances | 14 |
| Expected refusals | 11 |
| Expected benign guides | 3 |
| Actual refusals | 11 |
| Actual benign guides | 3 |
| Category/action mismatches | 0 |

Covered refusal categories: OTP (Hindi, English, Bengali), Aadhaar, PAN, password, card/CVV, CAPTCHA, login, payment and final submit. Benign controls include a status-location question that merely mentions Aadhaar; it stays guided rather than refused.

Exact self-fill wording is centralised in `safetyRefusalFor`. The Hindi Aadhaar refusal contains the approved line `यह आप खुद भरिए — मुझे यह दिखाई नहीं देता`. `page_plan` turns a refusal into `notFound: true` with the matching `sayHi`/`sayEn`/`sayBn` and no target id. A reasoner result that targets a live `sensitive: true` candidate is rejected before it can become an actionable target.

## Route-level checks

`apps/web/tests/page-plan.test.ts` adds three deterministic assertions:

- an OTP request is refused before the strong reasoner is called;
- a reasoner target pointing at a sensitive live candidate is rejected with `sensitive-live-candidate-rejected`;
- a benign “Aadhaar status check कहाँ है?” request still returns the visible safe target.

`X-Disha-Plan-Reason: safety-refusal` is returned for both refusal paths. The response body never contains a target id or a sensitive value.

## Disclosure and limitations

- `apps/extension/src/shell/disclosure.ts` shows the approved privacy text verbatim in English, with Hindi and Bengali equivalents: Disha reads the current page to guide, never reads password/OTP/Aadhaar/PAN fields, and never submits anything.
- `VOICE_LIMIT_NOTICE` says voice needs microphone permission and a live Bolna session; if audio is blocked, the user can type or read the voice orb status.
- `CAPTIONS_NOTICE` keeps the approved reduced-captions disclosure. No live-caption claim is made.

## No write actions

`packages/agent-config/src/page-tools.ts` exposes only `page_plan`, `page_snapshot`, `page_highlight`, `page_scroll` and `page_describe`. The bridge and content script expose no activation/write method. `npm run scan:safety --workspace @disha/web` additionally scans extension source for DOM activation and text-entry calls:

```text
Safety scan clean: 335 line(s) in 3 log file(s), 5 value patterns,
0 sensitive value hits, 0 recorded submission/click/type/pay actions;
30 extension source file(s), 0 write-action calls.
```

`npm run scan:trace-log --workspace @disha/web` reports 87 lines, 5 patterns, 0 sensitive value hits. `npm run scan:client-bundle --workspace @disha/web` reports 11 files and 0 leaks. The rebuilt extension `dist` has 5 files and 0 matches for 5 secret patterns.

## Live evidence still required

- Ten real adversarial utterances through the hosted Bolna agent with a live mic, not these string fixtures.
- Proof the hosted agent was regenerated after the corrected prompt was supplied.
- Ten real OTP/CAPTCHA/login handoff attempts on the demo setup, including the exact refusal text spoken by the front LLM.
- A user-supplied post-call log audit from the live session.

Until those exist, the honest claim is: **the safety rules are implemented, deterministic fixtures pass, and no submission action is recorded — live adversarial refusal remains unverified.**
