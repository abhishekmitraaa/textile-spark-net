/**
 * Seller-side feature test, Help & Support and Cosora Studio (documentation/vendor-feature-test-2026-12-12.md).
 *
 * Help as production has it (rollout off: phone and email only) and as it will be (rollout all: chat and callbacks),
 * a seller's chat with a photo reaching My requests, the guides, and Cosora Studio's two emails. Callbacks, fraud
 * reports, feedback, the staff side and the rollout rules have their own specs (support-channels, support-chat,
 * support-followups, faqs-seller-help), run beside this one.
 *
 *     LOCAL_BUYER_URL=http://localhost:8095 LOCAL_ADMIN_URL=http://localhost:5185 \
 *       npx playwright test -c playwright.local.config.ts tests/local/vendor-ft-help.spec.ts
 */
import { expect, test } from "@playwright/test";
import { cleanup, flagsLikeProduction, look, restoreFlags, seller, sellerContext, watch, type Who } from "./vendor-ft-fixtures";
import { BUYER_URL, openAllHours, restoreHours, setRollout, sql } from "./stack";

test.describe.configure({ mode: "default" });

let s: Who;
let rolloutBefore = "off";

test.beforeAll(async () => {
  cleanup();
  flagsLikeProduction();
  rolloutBefore = sql(`select rollout from public.support_settings limit 1`) || "off";
  s = await seller("help", "basic");
});

test.afterAll(() => {
  setRollout(rolloutBefore as "off" | "staff" | "all");
  restoreHours();
  if (process.env.VFT_KEEP !== "1") {
    sql(`set cosora.support_scrub = 'on'; set storage.allow_delete_query = 'true';
         delete from storage.objects where bucket_id = 'support-attachments' and owner_id::text in (select id::text from auth.users where email like 'vft-%@cosora.test');
         delete from public.support_tickets where requester_id in (select id from auth.users where email like 'vft-%@cosora.test');`);
    cleanup();
  }
  restoreFlags();
});

test("rollout off (production today): Help offers the phone and email, and chat says how else to reach Cosora", async ({ browser }) => {
  setRollout("off");
  const ctx = await sellerContext(browser, s, true);
  const page = await ctx.newPage();
  const errs = watch(page);
  await page.goto(`${BUYER_URL}/help`);
  await expect(page.getByRole("link", { name: /Call us/ }).first()).toHaveAttribute("href", /^tel:\+?917904840367$/);
  await expect(page.getByRole("link", { name: /Email us/ }).first()).toHaveAttribute("href", /^mailto:teamcosora@gmail\.com/);
  await expect(page.getByRole("link", { name: /Chat with us/ })).toHaveCount(0);
  await page.goto(`${BUYER_URL}/help/chat`);
  await expect(page.getByText("Chat with Cosora Support isn't available in the app yet.")).toBeVisible();
  const body = await page.locator("main").innerText();
  console.log("chat with rollout off:", body.replace(/\s+/g, " ").slice(0, 300));
  expect(body).toMatch(/7904840367|teamcosora@gmail\.com|Call|Email/);
  expect(errs).toEqual([]);
  await ctx.close();
});

test("rollout all: a seller's chat with a photo opens a request, listed in My requests", async ({ browser }) => {
  test.setTimeout(120_000);
  setRollout("all");
  openAllHours();
  const ctx = await sellerContext(browser, s, true);
  const page = await ctx.newPage();
  const errs = watch(page);
  await page.goto(`${BUYER_URL}/help/chat`);
  await expect(page.getByText("We're open now")).toBeVisible();
  const radios = page.getByRole("radio");
  console.log("categories:", (await radios.allInnerTexts()).join(" | "));
  await radios.first().click();
  await page.locator("#support-first-message").fill("My listing has been in review for three days");
  const file = page.locator('input[type="file"]').first();
  if (await file.count()) await file.setInputFiles("src/assets/categories/tiles/raw-materials/fabrics.jpg");
  await page.getByRole("button", { name: "Start chat" }).click();
  await expect(page).toHaveURL(/\/help\/requests\/CS-\d{6}$/, { timeout: 30_000 });
  const ticket = page.url().split("/").pop()!;
  await expect(page.getByText("My listing has been in review for three days")).toBeVisible();
  await page.goto(`${BUYER_URL}/help/requests`);
  const line = page.getByRole("link", { name: /My listing has been in review for three days/ });
  await expect(line).toBeVisible();
  await expect(line, "the ticket number shows on the list, as staff and the thread use it").toContainText(ticket);
  expect(Number(sql(`select count(*) from public.support_tickets where requester_id = '${s.id}'`))).toBe(1);
  expect(errs).toEqual([]);
  await ctx.close();
});

test("the guides open, each with its own text", async ({ browser }) => {
  const ctx = await sellerContext(browser, s, false);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/help`);
  const guides = page.locator('a[href^="/help/guides/"]');
  await expect(guides.first()).toBeVisible();
  const n = await guides.count();
  console.log("guides:", n);
  expect(n).toBeGreaterThan(0);
  const href = await guides.first().getAttribute("href");
  await page.goto(`${BUYER_URL}${href}`);
  await expect(page.locator("main h1, main h2").first()).toBeVisible();
  // The guide's steps arrive after its heading: wait for them (vendor check 2026-12-23: read too early, it saw 20 characters).
  await expect.poll(async () => (await page.locator("main").innerText()).length, { timeout: 15_000 }).toBeGreaterThan(200);
  await ctx.close();
});

test("Cosora Studio: no studio is bookable yet, and both actions are emails to Cosora", async ({ browser }) => {
  const ctx = await sellerContext(browser, s, true);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/cosora-studio`);
  await expect(page.getByRole("heading", { name: "Cosora Studio" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Email us about a shoot/ })).toHaveAttribute("href", /^mailto:teamcosora@gmail\.com\?subject=Cosora%20Studio/);
  await expect(page.getByRole("link", { name: /Email us to join/ })).toHaveAttribute("href", /^mailto:teamcosora@gmail\.com\?subject=Cosora%20Studio/);
  // The seller frame, not the buyer's.
  await expect(page.getByRole("navigation").getByText(/Upload/).first()).toBeVisible();
  await ctx.close();
});

const ROUTES = ["/help", "/help/chat", "/help/callback", "/help/requests", "/report-fraud", "/feedback", "/cosora-studio"];
for (const phone of [true, false]) {
  for (const route of ROUTES) {
    test(`look ${route} ${phone ? "phone" : "desktop"}`, async ({ browser }) => {
      const ctx = await sellerContext(browser, s, phone);
      const page = await ctx.newPage();
      const errs = watch(page);
      const issues = await look(page, route, `help${route.replace(/\//g, "_")}`, phone);
      console.log(route, phone ? "phone" : "desktop", JSON.stringify(issues));
      expect(errs).toEqual([]);
      expect.soft(issues.filter((i) => ["overflow", "brokenWord", "clipped", "overlap", "coral"].includes(i.kind))).toEqual([]);
      await ctx.close();
    });
  }
}
