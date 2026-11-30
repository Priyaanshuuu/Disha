import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const webDir = process.cwd();
const rootDir = resolve(webDir, "..", "..");

const expectedCardIds = [
  "uidai-check-update-status",
  "mock-check-status",
];

const surfacePaths = [
  "apps/web/app/page.tsx",
  "apps/web/app/demo/talk-track/page.tsx",
  "apps/web/app/mock-portal/page.tsx",
  "apps/web/app/mock-portal/details/page.tsx",
  "apps/web/lib/demo-content.ts",
];

const forbiddenSurfacePatterns = [
  { label: "external URL", value: /https?:\/\//i },
  { label: "network fetch", value: /\bfetch\s*\(/ },
  { label: "WebSocket client", value: /\bnew\s+WebSocket\s*\(/ },
  { label: "browser debugger hook", value: /devtools/i },
];

const videoExtensions = new Set([
  ".mp4",
  ".webm",
  ".mov",
  ".m4v",
  ".avi",
  ".mkv",
]);
const skippedVideoDirectories = new Set([
  "node_modules",
  ".next",
  ".git",
  "dist",
  "build",
]);

function fromRoot(relativePath) {
  return resolve(rootDir, relativePath);
}

async function pathExists(path) {
  try {
    await readFile(path);
    return true;
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

async function findVideoFiles(directory, output = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (skippedVideoDirectories.has(entry.name)) {
        continue;
      }
      await findVideoFiles(join(directory, entry.name), output);
    } else if (
      entry.isFile() &&
      videoExtensions.has(entry.name.slice(entry.name.lastIndexOf(".")).toLowerCase())
    ) {
      output.push(join(directory, entry.name));
    }
  }
  return output;
}

const failures = [];
const cardText = await readFile(
  fromRoot("apps/web/data/grounding/flow-cards.json"),
  "utf8",
);
const cards = JSON.parse(cardText);
const cardIds = cards.map((card) => card.id);
if (JSON.stringify(cardIds) !== JSON.stringify(expectedCardIds)) {
  failures.push(`approved cards must be ${expectedCardIds.join(", ")}; got ${cardIds.join(", ")}`);
}

const demoText = await readFile(fromRoot("apps/web/lib/demo-content.ts"), "utf8");
for (const cardId of expectedCardIds) {
  if (!demoText.includes(`cardId: "${cardId}"`)) {
    failures.push(`demo content is missing cardId ${cardId}`);
  }
}
if (!demoText.includes("pending-live-evidence")) {
  failures.push("demo content must expose pending-live-evidence status");
}

for (const relativePath of surfacePaths) {
  const path = fromRoot(relativePath);
  if (!(await pathExists(path))) {
    failures.push(`missing demo surface ${relativePath}`);
    continue;
  }
  const text = await readFile(path, "utf8");
  for (const pattern of forbiddenSurfacePatterns) {
    if (pattern.value.test(text)) {
      failures.push(`${relativePath}: ${pattern.label}`);
    }
  }
}

if (!(await pathExists(fromRoot("evals/step18-demo.md")))) {
  failures.push("missing evals/step18-demo.md");
}

const videoFiles = await findVideoFiles(rootDir);

if (failures.length > 0) {
  console.error("Demo readiness scan failed:");
  for (const failure of failures) {
    console.error(`  ${failure}`);
  }
  process.exit(1);
}

console.log(
  `Demo readiness scan clean: ${cardIds.length} approved flow cards, ` +
    `${expectedCardIds.length} demo flows, ${surfacePaths.length} local surfaces, ` +
    `${forbiddenSurfacePatterns.length} offline checks with 0 hits.`,
);
console.log(
  `Pending live evidence: recorded video ${videoFiles.length > 0 ? `asset(s) found (${videoFiles.length})` : "MISSING"}, ` +
    `2 full cold-start runs MISSING, hosted-agent voice/interruption proof MISSING, ` +
    `live judge Q&A check MISSING.`,
);
