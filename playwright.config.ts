import { defineConfig, devices } from "@playwright/test";

/**
 * There was no config in this repo until now — `tests/new-arrivals.spec.ts`
 * compensated by probing ports 8080–8085 itself and failing if none answered.
 * That works for one spec and stops working the moment a second one needs a
 * different base URL, a screenshot directory, or an auth fixture.
 *
 * `webServer` is deliberately NOT used. Both apps in this workspace are
 * long-running dev servers a human usually already has open, and letting
 * Playwright start and kill them makes a test run stomp on that. Start them
 * yourself:
 *     textile-spark-net:  npm run dev          (localhost:8080)
 *     Cosora-Admin:       npm run dev          (localhost:5174)
 *
 * Screenshots land in `test-results/screenshots/` and are referenced by path
 * from documentation/test.md — evidence has to be a file someone can open, not
 * a description of a file.
 */
/**
 * Specs that create accounts, change rows or upload files in the database they are pointed at. CI points at the live
 * one and runs on every push and pull request, so CI leaves these out (2026-12-03, when the test sign-ins were first
 * given to it). Run them by hand, or set E2E_ALLOW_WRITES=1. A new spec that writes belongs here.
 */
const WRITES_TO_THE_DATABASE = [
  "admin-chat-moderation", "admin-log", "admins-manager", "chat-pipeline", "display-currency", "faqs-admin-editable",
  "faqs-snapshot", "faqs-support-write", "language-follows-account", "mp12-sourcing-loop", "mp4-phase1-register",
  "mp5-phase4-confirmation-link", "mp8-kyc-reupload", "mp8-product-detail-controls", "profile-contact-privacy",
  "profile-data-export", "profile-edit-routes", "profile-regional-honesty", "profile-save-diff", "reviews-pipeline",
  "video-closeups-bunny",
].map((name) => `**/${name}.spec.ts`);
const leaveOutWrites = Boolean(process.env.CI) && process.env.E2E_ALLOW_WRITES !== "1";

export default defineConfig({
  testDir: "./tests",
  // tests/local/ runs against the Docker copy of the database (playwright.local.config.ts), never here: CI picked
  // them up and failed on their local-only setup (2026-11-27).
  testIgnore: ["local/**", ...(leaveOutWrites ? WRITES_TO_THE_DATABASE : [])],
  // The chat specs drive two browser contexts against one shared database and
  // flip moderation state on fixture rows. Running them in parallel would have
  // one spec's suspension land in the middle of another's assertion.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  // The HTML report lives OUTSIDE test-results/: Playwright 1.60 reports a
  // configuration error when the report folder is inside the tests output
  // folder (the report step would wipe artifacts). playwright-report/ is
  // already gitignored.
  reporter: [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: process.env.BUYER_APP_URL ?? "http://localhost:8080",
    screenshot: "only-on-failure",
    video: "off",
    trace: "retain-on-failure",
    actionTimeout: 15_000,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
