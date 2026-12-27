import { readdir, readFile } from "node:fs/promises";
import { extname, join, relative, resolve } from "node:path";

const root = resolve(process.cwd());
const clientDir = join(root, ".next", "static");
const scanExtensions = new Set([".js", ".mjs", ".css", ".html", ".map", ".json"]);

const needles = [
  { label: "BOLNA_API_KEY", value: "BOLNA_API_KEY" },
  { label: "BOLNA_AGENT_ID", value: "BOLNA_AGENT_ID" },
  { label: "PAGE_PLAN_API_KEY", value: "PAGE_PLAN_API_KEY" },
  { label: "PAGE_PLAN_ENDPOINT", value: "PAGE_PLAN_ENDPOINT" },
  { label: "PAGE_PLAN_MODEL", value: "PAGE_PLAN_MODEL" },
  { label: "SARVAM_API_KEY", value: "SARVAM_API_KEY" },
  { label: "SARVAM_BASE_URL", value: "SARVAM_BASE_URL" },
  { label: "SARVAM_CHAT_MODEL", value: "SARVAM_CHAT_MODEL" },
  { label: "SARVAM_STT_MODEL", value: "SARVAM_STT_MODEL" },
  { label: "SARVAM_TTS_MODEL", value: "SARVAM_TTS_MODEL" },
  { label: "SARVAM_TTS_VOICE", value: "SARVAM_TTS_VOICE" },
];

for (const name of [
  "BOLNA_API_KEY",
  "BOLNA_AGENT_ID",
  "PAGE_PLAN_API_KEY",
  "SARVAM_API_KEY",
]) {
  const value = process.env[name];
  if (value && value.length >= 8) {
    needles.push({ label: `env:${name}`, value });
  }
}

async function walk(dir, files = []) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(path, files);
    } else if (scanExtensions.has(extname(entry.name))) {
      files.push(path);
    }
  }
  return files;
}

let files;
try {
  files = await walk(clientDir);
} catch {
  console.error("No client bundle found. Run `npm run build --workspace @disha/web` first.");
  process.exit(1);
}

const matches = [];
for (const file of files) {
  const contents = await readFile(file, "utf8");
  for (const needle of needles) {
    if (contents.includes(needle.value)) {
      matches.push({ file: relative(root, file), label: needle.label });
    }
  }
}

if (matches.length > 0) {
  console.error("Client bundle contains a forbidden server-only identifier:");
  for (const match of matches) {
    console.error(`  ${match.file}: ${match.label}`);
  }
  process.exit(1);
}

console.log(
  `Client bundle scan clean: ${files.length} files in .next/static; checked ${needles.length} patterns.`,
);
