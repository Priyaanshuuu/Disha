import { build } from "esbuild";
import { copyFile, mkdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const fromRoot = (path) => join(scriptsDir, "..", path);
const outDir = fromRoot("dist");

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

const shared = {
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "chrome120",
  define: { "process.env.NODE_ENV": '"production"' },
  logLevel: "info",
};

await build({
  ...shared,
  entryPoints: [fromRoot("src/background/index.ts")],
  outfile: `${outDir}/background.js`,
});

await build({
  ...shared,
  entryPoints: [fromRoot("src/content/index.ts")],
  outfile: `${outDir}/content.js`,
});

await build({
  ...shared,
  jsx: "automatic",
  entryPoints: [fromRoot("src/side-panel/index.tsx")],
  outfile: `${outDir}/side-panel.js`,
});

await copyFile(fromRoot("manifest.json"), `${outDir}/manifest.json`);
await copyFile(fromRoot("side-panel.html"), `${outDir}/side-panel.html`);
