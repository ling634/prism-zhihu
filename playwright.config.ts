import { defineConfig, devices } from "@playwright/test";
const baseURL = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3000";
const local = ["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname);
export default defineConfig({ testDir: "./tests/e2e", fullyParallel: false, timeout: 45000,
  use: { baseURL, trace: "retain-on-failure", launchOptions: { args: ["--no-proxy-server"] } },
  webServer: local ? { command: `npm run ${process.env.PRISM_E2E_DEV ? "dev" : "start"} -- --port ${new URL(baseURL).port || "3000"}`, url: baseURL, reuseExistingServer: true, timeout: 120000, env: { NEXT_TELEMETRY_DISABLED: "1" } } : undefined,
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 }, channel: "msedge" } }, { name: "mobile", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium", channel: "msedge" } }],
  reporter: [["list"], ["html", { open: "never" }]] });
