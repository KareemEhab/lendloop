import { defineConfig, devices } from "@playwright/test";

const PORT = 3200;

// Chromium only, against the production build. `npm run test:e2e` builds the
// app first, then this starts it and stops it again afterwards.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  reporter: "list",
  use: { baseURL: `http://localhost:${PORT}` },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
