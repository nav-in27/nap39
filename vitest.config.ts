import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  test: {
    environment: "node",
    include: [
      "src/lib/scheduler/**/*.test.ts",
      "src/lib/gamification/**/*.test.ts",
      "src/lib/parsers/__tests__/pyq.test.ts",
      "src/lib/llm/__tests__/rate-limit.test.ts",
    ],
  },
});
