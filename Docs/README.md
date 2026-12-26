# Docs

## Current docs

| File | Purpose |
|---|---|
| `plan.md` | **Plan B (selected):** full realtime Sarvam execution plan (Saaras WS STT + Sarvam 105B-conversations + Bulbul WS TTS), action policy, budget, reliability/testing. |
| `step-step.md` | Approval-gated implementation checklist (one step at a time, test/run/report, wait for approval). |
| `10-sarvam-submission-gap-analysis.md` | Gap analysis vs uncDoIt and Sarvam-submission packaging checklist. |

## Action policy (current)

- Sensitive data is **user-only**: OTP, Aadhaar, PAN, passwords, card/CVV, credentials, personal IDs.
- Disha may execute **non-sensitive** actions after target validation: click, select, navigate, submit non-sensitive forms.
- Disha must never auto-fill or read sensitive fields.

## Notes

- Plan B uses Sarvam as runtime AI stack: `saaras:v4` STT, `sarvam-105b-conversations` planner, `bulbul:v4-flash` TTS.
- Old planning/eval markdown files were removed during cleanup.
