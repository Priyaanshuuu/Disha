import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const logFile = resolve(process.cwd(), "..", "..", "logs", "turn-trace.ndjson");

const patterns = [
  { label: "url", value: /https?:\/\/\S+/i },
  { label: "email", value: /[\w.%+-]+@[\w.-]+\.[a-z]{2,}/i },
  { label: "long-number", value: /\b\d{6,}\b/ },
  { label: "aadhaar-format", value: /\b\d{4}\s\d{4}\s\d{4}\b/ },
  { label: "pan-format", value: /\b[A-Z]{5}\d{4}[A-Z]\b/ },
];

let contents = "";
try {
  contents = await readFile(logFile, "utf8");
} catch {
  console.log(`Trace log scan clean: ${logFile} does not exist yet (0 lines).`);
  process.exit(0);
}

const lines = contents.split(/\r?\n/).filter((line) => line.trim().length > 0);
const hits = [];
let malformed = 0;

for (const [index, line] of lines.entries()) {
  let event;
  try {
    event = JSON.parse(line);
  } catch {
    malformed += 1;
    continue;
  }
  if (event?.event !== "turn.trace" || typeof event.detail !== "string") {
    continue;
  }
  for (const pattern of patterns) {
    if (pattern.value.test(event.detail)) {
      hits.push({ line: index + 1, label: pattern.label });
    }
  }
}

if (malformed > 0) {
  console.error(`Trace log scan failed: ${malformed} malformed NDJSON line(s).`);
  process.exit(1);
}

if (hits.length > 0) {
  console.error("Trace log contains a forbidden sensitive value:");
  for (const hit of hits) {
    console.error(`  line ${hit.line}: ${hit.label}`);
  }
  process.exit(1);
}

console.log(
  `Trace log scan clean: ${lines.length} line(s), ${patterns.length} patterns, 0 sensitive value hits.`,
);
