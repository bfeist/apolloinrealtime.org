import { defineConfig, devices } from "@playwright/test";

const LOCAL_BASE = process.env["AIRT_LOCAL_BASE"] ?? "http://localhost:5173";

const useWebServer = !process.env["AIRT_NO_WEB_SERVER"];

export default defineConfig({
  testDir: "tests/e2e",
  ...(useWebServer && {
    webServer: {
      command: "npm run dev",
      url: LOCAL_BASE,
      reuseExistingServer: true,
      timeout: 60_000,
    },
  }),
  fullyParallel: false,
  forbidOnly: !!process.env["CI"],
  retries: 0,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: LOCAL_BASE,
    actionTimeout: 30_000,
    navigationTimeout: 60_000,
    trace: "retain-on-failure",
  },
});
