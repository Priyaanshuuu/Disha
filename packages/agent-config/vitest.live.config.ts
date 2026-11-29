import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/dry-run.live.ts"],
    testTimeout: 30_000,
  },
});
