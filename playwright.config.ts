import { defineConfig, devices } from "@playwright/test";
export default defineConfig({ testDir: "./tests/e2e", fullyParallel: false, timeout: 45000,
  use: { baseURL: process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3000", trace: "retain-on-failure" },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"], channel: "msedge" } }, { name: "mobile", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium", channel: "msedge" } }],
  reporter: [["list"], ["html", { open: "never" }]] });
