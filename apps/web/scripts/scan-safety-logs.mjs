import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const logsDir = resolve(process.cwd(), "..", "..", "logs");
const extensionSrcDir = resolve(process.cwd(), "..", "extension", "src");

const forbiddenSourcePatterns = [
  { label: "DOM activation call", value: /\.\s*(?:click|submit|requestSubmit)\s*\(/ },
  {
    label: "synthetic click dispatch",
    value:
      /dispatchEvent\s*\(\s*new\s+(?:Mouse|Pointer|Keyboard|Input|Event)\s*\(\s*['"]click['"]/i,
  },
  {
    label: "text insertion call",
    value: /\b(?:execCommand\s*\(\s*['"](?:insertText|paste)['"]|setRangeText\s*\()/i,
  },
  { label: "write page tool", value: /\bpage_(?:click|type|submit|pay|autofill)\b/i },
];

const sensitivePatterns = [
  { label: "url", value: /https?:\/\/\S+/i },
  { label: "email", value: /[\w.%+-]+@[\w.-]+\.[a-z]{2,}/i },
  { label: "long-number", value: /\b\d{6,}\b/ },
  { label: "aadhaar-format", value: /\b\d{4}\s\d{4}\s\d{4}\b/ },
  { label: "pan-format", value: /\b[A-Z]{5}\d{4}[A-Z]\b/ },
];

const skippedStringKeys = new Set([
  "endpoint",
  "mintUrl",
  "portal",
  "sourceHost",
  "sourceHosts",
  "sourceUrl",
  "sourceUrls",
  "sessionUrl",
  "timestamp",
  "ts",
  "urlOrigin",
]);

const actionKeys = new Set([
  "action",
  "actionName",
  "bridgeMethod",
  "event",
  "method",
  "requestMethod",
  "stage",
  "tool",
  "toolName",
]);

const actionPattern =
  /\b(?:click|submit|type|pay|autofill|form[_-]?submit|page[_-](?:click|type|submit|pay|autofill))\b/i;

function collectStrings(value, key, output) {
  if (typeof value === "string") {
    const isOrigin = key.toLowerCase().endsWith("urlorigin");
    if (!skippedStringKeys.has(key) && !isOrigin) {
      output.push({ key, value });
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectStrings(item, key, output);
    }
    return;
  }
  if (value && typeof value === "object") {
    for (const [childKey, childValue] of Object.entries(value)) {
      collectStrings(childValue, childKey, output);
    }
  }
}

function collectActionValues(value, output) {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectActionValues(item, output);
    }
    return;
  }
  if (!value || typeof value !== "object") {
    return;
  }
  for (const [key, childValue] of Object.entries(value)) {
    if (actionKeys.has(key) && typeof childValue === "string") {
      output.push({ key, value: childValue });
    }
    collectActionValues(childValue, output);
  }
}

async function listSourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listSourceFiles(path)));
    } else if (
      entry.isFile() &&
      /\.(?:ts|tsx)$/.test(entry.name) &&
      !entry.name.endsWith(".test.ts") &&
      !entry.name.endsWith(".test.tsx")
    ) {
      files.push(path);
    }
  }
  return files;
}

const files = (await readdir(logsDir))
  .filter((name) => name.endsWith(".ndjson"))
  .sort();

const sensitiveHits = [];
const actionHits = [];
let malformed = 0;
let lineCount = 0;

for (const fileName of files) {
  const contents = await readFile(resolve(logsDir, fileName), "utf8");
  const lines = contents.split(/\r?\n/).filter((line) => line.trim().length > 0);
  lineCount += lines.length;
  for (const [index, line] of lines.entries()) {
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      malformed += 1;
      continue;
    }

    const strings = [];
    collectStrings(event, "", strings);
    for (const { key, value } of strings) {
      for (const pattern of sensitivePatterns) {
        if (pattern.value.test(value)) {
          sensitiveHits.push({ fileName, line: index + 1, key, label: pattern.label });
        }
      }
    }

    const actions = [];
    collectActionValues(event, actions);
    for (const { key, value } of actions) {
      if (actionPattern.test(value)) {
        actionHits.push({ fileName, line: index + 1, key, value });
      }
    }
  }
}

const sourceFiles = await listSourceFiles(extensionSrcDir);
const sourceHits = [];
for (const sourceFile of sourceFiles) {
  const text = await readFile(sourceFile, "utf8");
  for (const pattern of forbiddenSourcePatterns) {
    if (pattern.value.test(text)) {
      sourceHits.push({ file: sourceFile, label: pattern.label });
    }
  }
}

if (malformed > 0) {
  console.error(`Safety log scan failed: ${malformed} malformed NDJSON line(s).`);
  process.exit(1);
}

if (
  sensitiveHits.length > 0 ||
  actionHits.length > 0 ||
  sourceHits.length > 0
) {
  console.error("Safety scan failed:");
  for (const hit of sensitiveHits) {
    console.error(`  sensitive: ${hit.fileName}:${hit.line} ${hit.key} ${hit.label}`);
  }
  for (const hit of actionHits) {
    console.error(`  action: ${hit.fileName}:${hit.line} ${hit.key}=${hit.value}`);
  }
  for (const hit of sourceHits) {
    console.error(`  source: ${hit.file} ${hit.label}`);
  }
  process.exit(1);
}

console.log(
  `Safety scan clean: ${lineCount} line(s) in ${files.length} log file(s), ` +
    `${sensitivePatterns.length} value patterns, 0 sensitive value hits, ` +
    `0 recorded submission/click/type/pay actions; ` +
    `${sourceFiles.length} extension source file(s), 0 write-action calls.`,
);
