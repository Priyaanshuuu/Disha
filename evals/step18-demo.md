# Step 18 — Demo hardening evidence

> 30 Nov 2026. Evidence status: **PARTIAL**. Gate status: **Step 18 approved by the user on 30 Nov 2026**. Code, local fallback, talk track and evidence matrix are deterministic artifacts. Recorded video, two full cold-start runs, live hosted-agent rehearsal and live judge Q&A checking are **not** evidenced here and are not made live claims by the approval.

## Two approved flows

Source: `apps/web/data/grounding/flow-cards.json`, mirrored in `apps/web/lib/demo-content.ts`.

| Card | Portal | Goal | Mode |
|---|---|---|---|
| `uidai-check-update-status` | UIDAI | Check Aadhaar update status | Live portal; card is a hint, live snapshot wins |
| `mock-check-status` | Disha local mock portal | Check application status | Local offline backup |

No third flow is claimed. The UIDAI approval notes that no user walkthrough was supplied. The mock portal is the backup when a live site, network or provider is unavailable.

## Offline backup

- `apps/web/app/page.tsx` is the local demo console: two approved flows, a link to the offline mock portal, a link to the talk track, and the list of missing evidence.
- `apps/web/app/mock-portal/page.tsx` is the local status page. It has no form and no submission; the Aadhaar field is labelled as user-only.
- `apps/web/app/mock-portal/details/page.tsx` fixes the previous dead link and is explicitly labelled “not an approved third flow”.
- `apps/web/app/layout.tsx` uses system fonts and Disha metadata, removing the default Next.js starter copy and external font fetch.
- All demo links use `next/link` with `prefetch={false}`.

## Talk track and judge Q&A

`apps/web/lib/demo-content.ts` is the single source of truth for:

- six two-minute beats from `Docs/01-product-spec.md §10`, each with an evidence path and an explicit status;
- eleven judge Q&A entries from `Docs/README.md §7`, each mapped to code, fixture, documentation, judgement or pending-live-evidence status;
- the six unmet evidence items also shown in the panel.

`apps/web/app/demo/talk-track/page.tsx` renders the beat sheet and Q&A matrix locally. It tells the presenter to say “pending” for anything whose status is `pending-live-evidence`. The README claim boundaries are not weakened; this artifact checks the answers against the repo rather than inventing live proof.

## Deterministic checks

- `npm run scan:demo --workspace @disha/web` verifies exactly two approved cards, both mirrored in demo content, five local surfaces present, and zero external URLs, network fetches, WebSocket clients or browser-debugger hooks in those surfaces.
- `apps/web/tests/demo-content.test.ts` asserts card parity, six evidence-labelled beats, eleven Q&A entries, and that missing evidence stays visible.
- `apps/web/tests/demo-pages.test.tsx` renders the console, talk track, mock portal and details page; it asserts the offline link, sensitive-field note, no `<form>` and the pending-evidence list.

## Validation evidence (30 Nov 2026)

| Command | Result |
|---|---|
| `npm run typecheck` | 5/5 successful |
| `npm run lint` | 5/5 successful, 0 warnings |
| `npm run test` | 5/5 successful; **229 tests in 51 files**: `@disha/agent-config` 17/17 (3 files), `@disha/crawler` 19/19 (6), `@disha/shared` 50/50 (13), `@disha/extension` 86/86 (17), `@disha/web` 57/57 (12) |
| `npm run build` | 2/2 successful; compiled in 2.7 s; 19 static pages generated |
| `npm run build --workspace @disha/extension` | rebuilt `dist` successfully |
| Extension `dist` secret scan | 5 files, 5 patterns, 0 hits |
| `npm run scan:client-bundle --workspace @disha/web` | clean: 12 files, 5 patterns |
| `npm run scan:trace-log --workspace @disha/web` | clean: 101 lines, 5 patterns, 0 sensitive hits |
| `npm run scan:safety --workspace @disha/web` | clean: 372 log lines in 3 files, 5 value patterns, 0 sensitive hits, 0 recorded write actions; 30 extension source files, 0 write-action calls |
| `npm run scan:demo --workspace @disha/web` | clean: 2 approved cards, 2 demo flows, 5 local surfaces, 4 offline checks, 0 hits; all live evidence marked MISSING |

### Local browser smoke (not a full demo)

The in-app browser loaded `http://127.0.0.1:3000/` twice as two fresh tabs. Both loads showed the demo console and both approved flows, with zero console errors and zero non-local network requests. A local navigation then reached `/mock-portal`, `/mock-portal/details` and `/demo/talk-track`; all rendered the expected text with zero console errors and zero non-local network requests.

A production-server start on port 3000 failed with `EADDRINUSE` because a local server was already running; the browser checks used that running local server. These are **local page smoke checks**, not two full cold-start demos: no Chrome extension reload, hosted Bolna call, microphone, live government site or user-supplied video was involved.

## Live evidence still required

- Recorded two-minute video plus per-beat backup clips.
- Two full cold-start demo runs with no live-site or browser-debugger dependency.
- Live hosted-agent rehearsal for Hindi, English, Hinglish and Bengali with native verification.
- Live interruption and acknowledgement measurements.
- Judge Q&A checked aloud against the live demo.
- User-supplied post-call redaction audit.

Until those exist, the honest claim is: **the local demo path, fallback page, talk track and question matrix are implemented and deterministic checks pass; the full cold-start demo, recorded video and live judge claims are not yet proven.**
