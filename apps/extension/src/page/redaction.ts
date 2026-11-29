export const SENSITIVE_FIELD_NAME = "sensitive input";

const ASCII_SENSITIVE_LABEL =
  /\b(?:aadhaar(?:number|no)?|aadhar(?:number|no)?|pan(?:card|number)?|otp(?:code)?|one[-\s]?time(?:password|code)?|password\w*|passcode\w*|cvv\w*|cvc\w*|card(?:number)?|credit\s*card|debit\s*card|pin(?:code)?)\b/i;
const DEVANAGARI_SENSITIVE_LABEL =
  /आधार|पैन|ओटीपी|वन[-\s]?टाइम|पासवर्ड|सीवीवी|कार्ड|पिन/u;

const AADHAAR_VALUE = /\b\d{4}\s?\d{4}\s?\d{4}\b/g;
const PAN_VALUE = /\b[A-Z]{5}\d{4}[A-Z]\b/g;
const CARD_VALUE = /\b(?:\d[ -]?){13,19}\b/g;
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

  return [
    signals.name,
    signals.id,
    signals.label,
    signals.ariaLabel,
    signals.title,
    signals.placeholder,
  ].some((value) => hasSensitiveLabel(value ?? ""));
}

/** Removes values that could be secrets from any text before it leaves the page. */
export function redactText(value: string): string {
  const lines = value.split(/\r?\n/).map((line) => {
    const match =
      line.match(ASCII_SENSITIVE_LABEL) ??
      line.match(DEVANAGARI_SENSITIVE_LABEL);
    return match ? `${match[0]} [redacted]` : line;
  });

  return lines
    .join("\n")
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
