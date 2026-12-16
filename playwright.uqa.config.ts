import { defineConfig, devices } from "@playwright/test";
// Upload-route QA run (2026-12-16): the local stack only (stack.ts refuses anything else); no admin panel needed.
export default defineConfig({
  testDir: "./tests/local",
  testMatch: /upload-qa\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  timeout: 180_000,
  expect: { timeout: 15_000 },
  use: { baseURL: process.env.LOCAL_BUYER_URL, screenshot: "off", video: "off", trace: "off", actionTimeout: 15_000 },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
