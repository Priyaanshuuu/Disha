/** Step 13 phrase policy. This is prompt/config-level guidance, not a browser
 * transcript classifier: the Web Call SDK exposes no in-call transcript event. */

export const BACKCHANNEL_PHRASES = [
  "हाँ-हाँ",
  "हाँ जी",
  "हाँ",
  "haan",
  "ok",
  "okay",
  "yes",
] as const;

export const STOP_PHRASES = ["रुको", "रुकिए", "stop", "wait", "रुक जाओ"] as const;

export type InterruptionPhraseKind = "backchannel" | "stop" | "none";

function normalize(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[-–—]/g, " ")
    .replace(/[\s,]+/g, " ")
    .replace(/\s+/g, " ");
}

function containsPhrase(text: string, phrase: string): boolean {
  return (
    text === phrase ||
    text.startsWith(`${phrase} `) ||
    text.endsWith(` ${phrase}`) ||
    text.includes(` ${phrase} `)
  );
}

export function classifyInterruptionPhrase(
  phrase: string,
): InterruptionPhraseKind {
  const text = normalize(phrase);
  if (!text) {
    return "none";
  }
  if (STOP_PHRASES.some((stop) => containsPhrase(text, normalize(stop)))) {
    return "stop";
  }
  if (
    BACKCHANNEL_PHRASES.some((item) =>
      containsPhrase(text, normalize(item)),
    )
  ) {
    return "backchannel";
  }
  return "none";
}
