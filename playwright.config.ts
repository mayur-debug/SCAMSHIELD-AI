import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 120000,
  expect: { timeout: 20000 },
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:4173", trace: "retain-on-failure" },
  projects: [
    { name: "edge", use: { ...devices["Desktop Edge"], channel: "msedge" } },
  ],
  webServer: {
    command: "node scripts/serve-web.mjs",
    url:
      "http://127.0.0.1:4173" + (process.env.SCAMSHIELD_BASE_PATH ?? "") + "/",
    reuseExistingServer: false,
    timeout: 30000,
  },
});
