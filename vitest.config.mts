import { defineConfig } from "vitest/config";

// The edge runtime is the closest match to where Convex functions run.
export default defineConfig({
  test: {
    environment: "edge-runtime",
    include: ["convex/**/*.test.ts", "src/**/*.test.ts"],
  },
});
