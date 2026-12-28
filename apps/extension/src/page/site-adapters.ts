export interface SiteAdapter {
  match: RegExp;
  name: string;
  knownFlows: string[];
}

export const SITE_ADAPTERS: SiteAdapter[] = [
  { match: /uidai\.gov\.in|myaadhaar\.uidai\.gov\.in|tathya\.uidai\.gov\.in/i, name: "UIDAI Aadhaar", knownFlows: ["download-eaadhaar", "check-aadhaar-status", "update-address", "verify-aadhaar", "login"] },
  { match: /indus\.sarvam\.ai/i, name: "Sarvam Indus Dashboard", knownFlows: ["create-api-key", "manage-api-keys", "copy-api-key", "billing", "login"] },
  { match: /sarvam\.ai/i, name: "Sarvam", knownFlows: ["create-api-key", "get-api-key", "docs", "login"] },
  { match: /sarathi\.parivahan\.gov\.in/i, name: "Sarathi Parivahan", knownFlows: ["learner-license", "dl-renewal", "appointment-booking"] },
  { match: /parivahan\.gov\.in/i, name: "Parivahan", knownFlows: ["vehicle-services", "dl-services"] },
  { match: /passportindia\.gov\.in/i, name: "Passport Seva", knownFlows: ["apply-passport", "appointment-booking", "track-status"] },
  { match: /irctc\.co\.in/i, name: "IRCTC", knownFlows: ["book-ticket", "login", "pnr-status"] },
  { match: /india\.gov\.in/i, name: "India.gov.in", knownFlows: ["find-service", "status-check"] },
];

function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ").trim();
}

export function matchSiteAdapter(url: string): SiteAdapter | null {
  for (const a of SITE_ADAPTERS) if (a.match.test(url)) return a;
  return null;
}

export function detectFlow(rawQuery: string | null | undefined, url: string, knownFlows: string[]): string | null {
  const hay = `${norm(rawQuery ?? "")} ${norm(url)}`;
  const rules: Array<{ flow: string; keys: string[] }> = [
    { flow: "create-api-key", keys: ["create api key", "generate api key", "new api key", "add api key", "api key"] },
    { flow: "manage-api-keys", keys: ["manage api key", "api keys", "key management"] },
    { flow: "download-eaadhaar", keys: ["download aadhaar", "eaadhaar", "e aadhaar", "download e aadhaar"] },
    { flow: "check-aadhaar-status", keys: ["status", "check status", "aadhaar status"] },
    { flow: "update-address", keys: ["update address", "address update"] },
    { flow: "verify-aadhaar", keys: ["verify aadhaar", "verify"] },
    { flow: "login", keys: ["login", "sign in"] },
    { flow: "dl-renewal", keys: ["renew dl", "dl renewal", "renew driving"] },
    { flow: "learner-license", keys: ["learner", "learner licence", "learner license"] },
    { flow: "apply-passport", keys: ["apply passport", "new passport"] },
    { flow: "track-status", keys: ["track status", "track application"] },
  ];
  for (const r of rules) {
    if (!knownFlows.includes(r.flow)) continue;
    if (r.keys.some((k) => hay.includes(k))) return r.flow;
  }
  // URL/path hints
  if (knownFlows.includes("create-api-key") && /key-management|api-keys?/i.test(url)) return "create-api-key";
  if (knownFlows.includes("download-eaadhaar") && /download|eaadhaar/i.test(url)) return "download-eaadhaar";
  if (knownFlows.includes("login") && /login|signin/i.test(url)) return "login";
  return null;
}

export function classifyActionTag(rawQuery: string | null | undefined, knownFlows: string[] = []): string | null {
  const q = norm(rawQuery ?? "");
  if (!q) return null;
  if (knownFlows.includes("create-api-key") && /(create|generate|add|make).*(api key|key)/.test(q)) return "create-api-key";
  if (knownFlows.includes("download-eaadhaar") && /(download).*(aadhaar|eaadhaar)/.test(q)) return "download-eaadhaar";
  if (knownFlows.includes("login") && /\b(login|sign in)\b/.test(q)) return "login";
  if (/\b(check|track).*(status)\b/.test(q)) return "check-status";
  if (/\bdownload\b/.test(q)) return "download";
  if (/\b(click|press|open|select|choose)\b/.test(q)) return "click";
  return null;
}
