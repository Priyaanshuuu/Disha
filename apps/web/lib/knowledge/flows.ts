import type { FlowCard } from "@disha/shared";

export const FLOW_CARDS: FlowCard[] = [
  {
    id: "mock-portal-status",
    portal: "localhost mock portal",
    goal: "Check application status on the local demo portal",
    languageHints: ["en", "hi", "bn"],
    steps: [
      {
        intent: "Find the status check button on the mock portal",
        match: { nameIncludes: ["Check status"], role: "button" },
        selectorHints: [],
        sensitive: false,
        say: { "hi-IN": "Check status button dabaiye.", "en-IN": "Press the Check status button." },
      },
      {
        intent: "Aadhaar number field (user fills)",
        match: { nameIncludes: ["Aadhaar number"], role: "textbox" },
        selectorHints: [],
        sensitive: true,
        say: {
          "hi-IN": "Aadhaar number aap khud bhariye. Main ise type nahi karungi.",
          "en-IN": "Please enter the Aadhaar number yourself. I won’t type it.",
        },
      },
    ],
    sourceUrls: ["http://localhost:3000/mock-portal"],
    crawledAt: "2026-12-28T00:00:00.000Z",
    approvedBy: "disha-team",
    approvedAt: "2026-12-28T00:00:00.000Z",
  },
  {
    id: "uidai-home",
    portal: "uidai.gov.in",
    goal: "Find common Aadhaar services on UIDAI website",
    languageHints: ["en", "hi"],
    steps: [
      {
        intent: "Open My Aadhaar or Aadhaar services section",
        match: { nameIncludes: ["My Aadhaar", "Aadhaar Services"], role: "link" },
        selectorHints: [],
        sensitive: false,
        say: {
          "hi-IN": "My Aadhaar ya Aadhaar services link par click kariye.",
          "en-IN": "Click the My Aadhaar or Aadhaar services link.",
        },
      },
      {
        intent: "Find login or download option",
        match: { nameIncludes: ["Login", "Download Aadhaar"], role: "link" },
        selectorHints: [],
        sensitive: false,
        say: {
          "hi-IN": "Login ya Download Aadhaar option par click kariye.",
          "en-IN": "Click Login or Download Aadhaar.",
        },
      },
      {
        intent: "Aadhaar number/OTP fields are user-filled",
        match: { nameIncludes: ["Aadhaar", "OTP"] },
        selectorHints: [],
        sensitive: true,
        say: {
          "hi-IN": "Aadhaar number ya OTP aap khud bhariye. Main secret details nahi bharungi.",
          "en-IN": "Please fill Aadhaar number or OTP yourself. I won’t enter secret details.",
        },
      },
    ],
    sourceUrls: ["https://uidai.gov.in/en", "https://myaadhaar.uidai.gov.in/"],
    crawledAt: "2026-12-28T00:00:00.000Z",
    approvedBy: "disha-team",
    approvedAt: "2026-12-28T00:00:00.000Z",
  },
  {
    id: "generic-gov-status",
    portal: "generic government portal",
    goal: "Find status/check/download actions on a government portal",
    languageHints: ["en", "hi", "bn"],
    steps: [
      {
        intent: "Find status or check status button",
        match: { nameIncludes: ["Check status", "Track status", "Status"] },
        selectorHints: [],
        sensitive: false,
        say: { "hi-IN": "Status ya Check status option par click kariye.", "en-IN": "Click the Status or Check status option." },
      },
      {
        intent: "Find login button",
        match: { nameIncludes: ["Login", "Sign in"] },
        selectorHints: [],
        sensitive: false,
        say: { "hi-IN": "Login ya Sign in button par click kariye.", "en-IN": "Click Login or Sign in." },
      },
    ],
    sourceUrls: ["https://uidai.gov.in/en"],
    crawledAt: "2026-12-28T00:00:00.000Z",
    approvedBy: "disha-team",
    approvedAt: "2026-12-28T00:00:00.000Z",
  },
];
