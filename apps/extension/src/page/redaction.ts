export const SENSITIVE_FIELD_NAME = "sensitive input";

const ASCII_SENSITIVE_LABEL =
  /\b(?:aadhaar(?:\s*(?:number|no|card))?|aadhar(?:\s*(?:number|no|card))?|pan(?:\s*(?:card|number|no))?|otp(?:\s*code)?|one[-\s]?time(?:\s*(?:password|code))?|password\w*|passcode\w*|cvv\w*|cvc\w*|card\s*(?:number|no)|credit\s*card|debit\s*card|pin(?:\s*code)?|security\s*code)\b/i;
const DEVANAGARI_SENSITIVE_LABEL =
  /आधार\s*(?:नंबर|संख्या|कार्ड)?|पैन\s*(?:नंबर|संख्या|कार्ड)?|ओटीपी|वन[-\s]?टाइम|पासवर्ड|सीवीवी|कार्ड\s*नंबर|पिन/u;

const AADHAAR_VALUE = /\b\d{4}\s?\d{4}\s?\d{4}\b/g;
const PAN_VALUE = /\b[A-Z]{5}\d{4}[A-Z]\b/g;
const CARD_VALUE = /\b(?:\d[ -]?){13,19}\b/g;
const SECRET_VALUE_AFTER_LABEL =
  /\b(otp|one[-\s]?time(?:\s*(?:password|code))?|password|passcode|cvv|cvc|pin|security\s*code|ओटीपी|पासवर्ड|सीवीवी|पिन)\b([^\dA-Za-z]{0,12})([A-Za-z0-9-]{4,})/giu;
const AUTOCOMPLETE_SENSITIVE = /(?:^|\s)(?:otp|one-time-code|current-password|new-password|cc-)/i;

function hasSensitiveLabel(value: string): boolean {
  return (
    ASCII_SENSITIVE_LABEL.test(value.toLowerCase()) ||
    DEVANAGARI_SENSITIVE_LABEL.test(value)
  );
}

export interface SensitiveFieldSignals {
  type?: string;
  autocomplete?: string;
  name?: string;
  id?: string;
  label?: string;
  ariaLabel?: string;
  title?: string;
  placeholder?: string;
  /** When false, label-based matches do not mark normal links/buttons as secret fields. */
  control?: boolean;
}

/**
 * Classifies a field without reading its value. Typed text and placeholders
 * are never copied into a snapshot, and even a safe-looking field is downgraded
 * to a generic name when one of these signals is present.
 */
export function isSensitiveField(signals: SensitiveFieldSignals): boolean {
  const type = signals.type?.trim().toLowerCase();
  if (type === "password" || type === "hidden") {
    return true;
  }

  if (AUTOCOMPLETE_SENSITIVE.test(signals.autocomplete ?? "")) {
    return true;
  }

  // Non-control elements (links/buttons/headings) may mention Aadhaar/PAN in labels
  // without being secret-entry fields. Only form controls are label-classified.
  if (signals.control === false) {
    return false;
  }

  return [
    signals.name,
    signals.id,
    signals.label,
    signals.ariaLabel,
    signals.title,
    signals.placeholder,
  ].some((value) => hasSensitiveLabel(value ?? ""));
}

/** Removes secret values from text before it leaves the page. Labels are preserved. */
export function redactText(value: string): string {
  return value
    .replace(SECRET_VALUE_AFTER_LABEL, (_match, label: string, gap: string) => `${label}${gap}[redacted]`)
    .replace(AADHAAR_VALUE, "[redacted]")
    .replace(PAN_VALUE, "[redacted]")
    .replace(CARD_VALUE, "[redacted]")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function redactCandidateName(name: string, role: string): string {
  const safe = redactText(name);
  if (!safe || safe === "[redacted]") {
    return role;
  }
  return safe.slice(0, 120);
}
