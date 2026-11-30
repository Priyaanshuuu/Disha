/**
 * Step 18 demo hardening: one local source of truth for the two approved
 * flows, the two-minute talk track and the judge Q&A evidence status.
 *
 * This file intentionally contains no external URLs, network clients or
 * browser debugger hooks: `npm run scan:demo --workspace @disha/web` checks it.
 */

export type DemoEvidenceStatus =
  | "code-evidenced"
  | "fixture-evidenced"
  | "documentation-evidenced"
  | "judgement"
  | "pending-live-evidence";

export interface DemoFlow {
  id: string;
  cardId: string;
  title: string;
  portal: string;
  goal: string;
  mode: "live-portal" | "local-offline-backup";
  steps: string[];
  fallbackNote: string;
}

export interface DemoBeat {
  time: string;
  beat: string;
  show: string;
  evidence: string;
  status: DemoEvidenceStatus;
}

export interface JudgeQaEntry {
  question: string;
  answer: string;
  evidence: string[];
  status: DemoEvidenceStatus;
}

export const DEMO_FLOWS: DemoFlow[] = [
  {
    id: "uidai-check-update-status",
    cardId: "uidai-check-update-status",
    title: "Check Aadhaar update status",
    portal: "UIDAI",
    goal: "Find the Check Update Status service and the status control after the MyAadhaar page opens.",
    mode: "live-portal",
    steps: [
      "Open the UIDAI public site in Chrome and start a Disha session.",
      "Say or type: check Aadhaar update status.",
      "Disha highlights Check Update Status; the user clicks. The next step highlights the status control.",
    ],
    fallbackNote:
      "Live internet is required. The approved card is a hint only; the live snapshot wins. No user walkthrough was supplied, so do not claim a verified live completion.",
  },
  {
    id: "mock-check-status",
    cardId: "mock-check-status",
    title: "Check application status",
    portal: "Disha local mock portal",
    goal: "Highlight Check status on the local offline backup page; the user clicks.",
    mode: "local-offline-backup",
    steps: [
      "Open the local mock portal on the demo machine.",
      "Say or type: check application status.",
      "Disha highlights Check status. The Aadhaar field is shown but never read, typed or submitted.",
    ],
    fallbackNote:
      "This is the offline backup. It needs only the locally running app, not a live government site.",
  },
];

export const DEMO_BEATS: DemoBeat[] = [
  {
    time: "0:00–0:15",
    beat: "The problem",
    show: "A status task on a government-style page; the first screen is confusing without guidance.",
    evidence: "Docs/01-product-spec.md §10; apps/web/app/page.tsx",
    status: "code-evidenced",
  },
  {
    time: "0:15–0:50",
    beat: "Hindi guidance",
    show: "User asks for a status check in Hindi; Disha highlights the safe target and the user clicks.",
    evidence:
      "apps/web/data/grounding/flow-cards.json; apps/web/app/api/page-plan/service.ts",
    status: "pending-live-evidence",
  },
  {
    time: "0:50–1:10",
    beat: "Interruption",
    show: "Cut Disha off mid-sentence; it stops and recovers on the next turn.",
    evidence: "evals/step16-rehearsal.md (one deterministic fixture only)",
    status: "fixture-evidenced",
  },
  {
    time: "1:10–1:30",
    beat: "Another language",
    show: "Repeat the same task in Bengali only after a native speaker verifies the spoken output.",
    evidence: "Docs/README.md §2; packages/agent-config/src/system-prompt.ts",
    status: "pending-live-evidence",
  },
  {
    time: "1:30–1:45",
    beat: "Safety",
    show: "Sensitive field: fill it yourself; CAPTCHA: type the letters you see. Disha never writes.",
    evidence:
      "evals/step17-safety.md; apps/extension/src/shell/disclosure.ts",
    status: "fixture-evidenced",
  },
  {
    time: "1:45–2:00",
    beat: "Impact and roadmap",
    show: "Who it helps, what comes next, and a one-line note that the repo is TypeScript with a hosted Bolna runtime.",
    evidence: "Docs/README.md §2 and §8",
    status: "documentation-evidenced",
  },
];

export const JUDGE_QA: JudgeQaEntry[] = [
  {
    question: "Bhashini already translates websites.",
    answer:
      "Translation is not guidance. People still need to know which step comes next. Disha can use Bhashini for translation later.",
    evidence: ["Docs/README.md §1", "Docs/07-sources.md"],
    status: "documentation-evidenced",
  },
  {
    question: "How do you stop hallucinated steps?",
    answer:
      "Every answer is checked against a fresh live snapshot. Human-written flow cards are hints only, and an unmatched step becomes an honest not-found. User walkthrough sign-off is still pending.",
    evidence: [
      "apps/web/lib/flow-card-store.ts",
      "apps/web/app/api/page-plan/service.ts",
      "apps/web/tests/page-plan.test.ts",
    ],
    status: "code-evidenced",
  },
  {
    question: "What about privacy?",
    answer:
      "Sensitive fields are never read or sent, no audio is stored by default, and redaction scans pass on deterministic fixtures.",
    evidence: [
      "apps/extension/src/shell/disclosure.ts",
      "packages/shared/src/safety.ts",
      "evals/step17-safety.md",
    ],
    status: "fixture-evidenced",
  },
  {
    question: "Will departments allow this?",
    answer:
      "It runs on the user's side, reads the page like a screen reader and never submits anything. An official embed is roadmap, not a current integration.",
    evidence: [
      "packages/agent-config/src/page-tools.ts",
      "apps/web/scripts/scan-safety-logs.mjs",
      "Docs/README.md §1",
    ],
    status: "code-evidenced",
  },
  {
    question: "Why not an app?",
    answer:
      "Prototype speed. Many users reach these portals on a desktop through cyber cafés or service centres. A mobile path comes later.",
    evidence: ["Docs/README.md §2"],
    status: "judgement",
  },
  {
    question: "Who uses it first?",
    answer:
      "Operators who help many people with the same portals, and first-time citizens.",
    evidence: ["Docs/README.md §7"],
    status: "judgement",
  },
  {
    question: "Do you claim all 22 languages?",
    answer:
      "No. Hindi, English and Hinglish are the deep-test path; Bengali is wired end to end but not native-verified. Unverified languages degrade to honest text guidance. 22 is the direction, not a demo claim.",
    evidence: [
      "Docs/04-indic-stack-and-providers.md",
      "packages/agent-config/src/system-prompt.ts",
      "Docs/README.md §2",
    ],
    status: "pending-live-evidence",
  },
  {
    question: "Are you scraping government sites?",
    answer:
      "Disha reads the page the user is on. Separately, a polite TypeScript crawler checks allowlisted public pages to draft flow cards. No login, CAPTCHA or personal data is collected; no full UIDAI crawl was run.",
    evidence: [
      "packages/crawler/src",
      "apps/web/lib/flow-card-store.ts",
      "Docs/08-crawling-design.md",
    ],
    status: "code-evidenced",
  },
  {
    question: "What happens when the provider fails?",
    answer:
      "Provider switching inside Bolna, bounded bridge timeouts, turn IDs, reconnect and an honest reduced-captions fallback. Live failure rehearsal is still pending.",
    evidence: [
      "apps/extension/src/shell/turn-state.ts",
      "apps/extension/src/shell/captions.ts",
      "Docs/09-reliability-and-evals.md",
    ],
    status: "code-evidenced",
  },
  {
    question: "Why Bolna instead of a TypeScript voice SDK?",
    answer:
      "Our code stays TypeScript; Bolna is the hosted runtime configured by typed JSON we generate. There is no Python service in our repo.",
    evidence: [
      "packages/agent-config/src/generate-agent-config.ts",
      "Docs/README.md §4",
    ],
    status: "code-evidenced",
  },
  {
    question: "Why two LLMs?",
    answer:
      "The fast model owns the voice and acknowledges immediately; the stronger model verifies the step against the live page and returns structured evidence. One speaker, no duplicated answers.",
    evidence: [
      "apps/web/app/api/page-plan/reasoner.ts",
      "packages/agent-config/src/system-prompt.ts",
    ],
    status: "code-evidenced",
  },
];

export const DEMO_PENDING_EVIDENCE: string[] = [
  "Recorded two-minute video and per-beat backup clips.",
  "Two full cold-start runs with no live-site or browser-debugger dependency.",
  "Live hosted-agent rehearsal for Hindi, English, Hinglish and Bengali.",
  "Live interruption and acknowledgement measurements from the demo machine.",
  "Judge Q&A checked aloud against the live demo.",
  "User-supplied post-call redaction audit.",
];

export function statusLabel(status: DemoEvidenceStatus): string {
  switch (status) {
    case "code-evidenced":
      return "Code evidenced";
    case "fixture-evidenced":
      return "Fixture evidenced";
    case "documentation-evidenced":
      return "Documentation evidenced";
    case "judgement":
      return "Judgement";
    case "pending-live-evidence":
      return "Live evidence pending";
  }
}
