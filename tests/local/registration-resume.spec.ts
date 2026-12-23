/**
 * A seller registration left part-way continues where it was left (Mitra, 2026-12-13;
 * documentation/registration-resume-plan-2026-12-13.md). Local stack only, switches as production has them.
 *
 *     LOCAL_BUYER_URL=http://localhost:8095 LOCAL_ADMIN_URL=http://localhost:5185 \
 *       npx playwright test -c playwright.local.config.ts tests/local/registration-resume.spec.ts
 */
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { cleanup, flagsLikeProduction, look, restoreFlags, seller, sellerContext, watch, type Who } from "./vendor-ft-fixtures";
import { BUYER_URL, freshAccount, sql, stack } from "./stack";

test.describe.configure({ mode: "serial" });

let half: Who;

test.beforeAll(async () => {
  cleanup();
  flagsLikeProduction();
  // Signed up as a seller, registration not sent: no vendor row, not onboarded.
  half = await freshAccount("vft-resume", { onboarded: false });
  sql(`update public.profiles set active_role = 'seller', full_name = 'Ravi Mehta' where id = '${half.id}';`);
});

test.afterAll(() => {
  if (process.env.VFT_KEEP !== "1") cleanup();
  restoreFlags();
});

const draft = (id: string) => sql(`select step || '|' || (answers ->> 'businessName') || '|' || coalesce(answers ->> 'city', '')
                                   from public.seller_registration_drafts where vendor_id = '${id}'`);

test("the answers are saved as they are given", async ({ browser }) => {
  const ctx = await sellerContext(browser, half, true);
  const page = await ctx.newPage();
  const errs = watch(page);
  await page.goto(`${BUYER_URL}/onboarding`);
  await page.getByRole("button", { name: "Start registration" }).click();
  await page.getByPlaceholder("Business name").fill("Shree Looms");
  await page.locator("#mobile").fill("9876543210");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByPlaceholder("Area / Sector / Locality*").fill("Udhna Udyog Nagar");
  await page.getByPlaceholder("City").fill("Surat");
  await expect.poll(() => draft(half.id), { timeout: 15_000 }).toBe("3|Shree Looms|Surat");
  expect(errs).toEqual([]);
  await ctx.close();
});

test("back on cosora.in signed in: Join as a seller opens Seller Home, which offers to continue", async ({ browser }) => {
  const ctx = await sellerContext(browser, half, false);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/`);
  await page.getByRole("link", { name: /Join as a seller/ }).click();
  await expect(page).toHaveURL(/\/seller-home$/);
  const card = page.getByTestId("registration-progress");
  await expect(card.getByRole("heading", { name: "Continue your registration" })).toBeVisible();
  await expect(card.getByText("Business address")).toHaveClass(/font-semibold/);
  await ctx.close();
});

test("no dashboard before the registration is sent: seller pages go to Seller Home", async ({ browser }) => {
  const ctx = await sellerContext(browser, half, true);
  const page = await ctx.newPage();
  for (const path of ["/products", "/upload", "/leads", "/advertisements", "/subscription", "/my-store", "/kyc"]) {
    await page.goto(`${BUYER_URL}${path}`);
    await expect(page, path).toHaveURL(/\/seller-home$/);
  }
  // Settings and the shared pages stay open.
  await page.goto(`${BUYER_URL}/settings`);
  await expect(page).toHaveURL(/\/settings$/);
  await page.goto(`${BUYER_URL}/help`);
  await expect(page).toHaveURL(/\/help$/);
  await ctx.close();
});

for (const phone of [true, false]) {
  test(`look: Seller Home before the registration is sent (${phone ? "phone" : "desktop"})`, async ({ browser }) => {
    const ctx = await sellerContext(browser, half, phone);
    const page = await ctx.newPage();
    const issues = await look(page, "/seller-home", "resume_seller-home", phone, (p) => p.getByTestId("registration-progress").waitFor());
    expect.soft(issues.filter((i) => ["overflow", "brokenWord", "clipped", "overlap", "coral"].includes(i.kind))).toEqual([]);
    await ctx.close();
  });
}

test("another device: Continue opens the form where it was left, with the answers in", async ({ browser }) => {
  const ctx = await sellerContext(browser, half, true);
  const page = await ctx.newPage();
  const errs = watch(page);
  await page.goto(`${BUYER_URL}/seller-home`);
  await page.getByTestId("registration-continue").click();
  await expect(page.getByTestId("registration-resumed")).toBeVisible();
  await expect(page.getByPlaceholder("City")).toHaveValue("Surat");
  await expect(page.getByPlaceholder("Area / Sector / Locality*")).toHaveValue("Udhna Udyog Nagar");
  await page.screenshot({ path: "../../.claude/tmp/vft-shots/resume_onboarding-phone.png" });
  // Back walks the steps: the business name is in.
  await page.goBack();
  await expect(page.getByPlaceholder("Business name")).toHaveValue("Shree Looms");
  expect(errs).toEqual([]);
  await ctx.close();
});

test("a draft past the photos step reopens at the photos, whose files aren't kept", async ({ browser }) => {
  sql(`update public.seller_registration_drafts set step = 8 where vendor_id = '${half.id}'`);
  const ctx = await sellerContext(browser, half, true);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/onboarding`);
  await expect(page.getByText("Step 5 of 8")).toBeVisible();
  await expect(page.getByTestId("registration-resumed")).toBeVisible();
  await ctx.close();
});

test("nobody else can read or write the draft", async () => {
  const other = await freshAccount("vft-resume-other");
  const s = stack();
  const as = createClient(s.API, s.ANON, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${other.session.access_token}` } } });
  const read = await as.from("seller_registration_drafts").select("answers").eq("vendor_id", half.id);
  expect(read.data ?? []).toEqual([]);
  const write = await as.from("seller_registration_drafts").upsert({ vendor_id: half.id, step: 2, answers: { businessName: "Hijack" } });
  expect(write.error).not.toBeNull();
  expect(draft(half.id).split("|")[1]).toBe("Shree Looms");
  const anon = createClient(s.API, s.ANON, { auth: { persistSession: false } });
  expect((await anon.from("seller_registration_drafts").select("vendor_id")).error).not.toBeNull();
});

test("same tab: leaving at once and coming back keeps the last thing typed, and never writes blanks over it", async ({ browser }) => {
  const who = await freshAccount("vft-resume-tab", { onboarded: false });
  sql(`update public.profiles set active_role = 'seller' where id = '${who.id}';`);
  const ctx = await sellerContext(browser, who, true);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/seller-home`);
  await page.getByTestId("registration-continue").click();
  await page.getByRole("button", { name: "Start registration" }).click();
  await page.getByPlaceholder("Business name").fill("Same Tab Mills");
  await page.locator("#mobile").fill("9876543211");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByPlaceholder("City").fill("Erode");
  // Out of the form inside the app, with no wait for the one-second save.
  await page.getByText("Help?").first().click();
  await page.getByRole("button", { name: "Leave", exact: true }).click();
  // Wait for Help itself: while its file loads the form is still on screen, and Back would never have left it.
  await expect(page.getByRole("heading", { name: "Help & Support" }).first()).toBeVisible();
  await expect(page.getByPlaceholder("City")).toHaveCount(0);
  await page.goBack();
  await expect(page.getByTestId("registration-resumed")).toBeVisible();
  await expect(page.getByPlaceholder("City")).toHaveValue("Erode");
  await page.waitForTimeout(1500);
  expect(draft(who.id)).toBe("3|Same Tab Mills|Erode");
  await ctx.close();
});

test("registered: the draft goes, and the dashboard opens", async ({ browser }) => {
  // What submit_vendor_registration() leaves behind: a registered seller with a signed agreement.
  sql(`insert into public.vendor_profiles (id, brand_name, city, country, business_type, onboarding_complete)
       values ('${half.id}', 'Shree Looms', 'Surat', 'India', 'Manufacturer', true)
       on conflict (id) do update set onboarding_complete = true;
       insert into public.vendor_contracts (vendor_id, signed_name, agreement_version) values ('${half.id}', 'Ravi Mehta', 'v1');
       update public.profiles set onboarded = true where id = '${half.id}';`);
  expect(sql(`select count(*) from public.seller_registration_drafts where vendor_id = '${half.id}'`)).toBe("0");
  const ctx = await sellerContext(browser, half, false);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/products`);
  await expect(page).toHaveURL(/\/products$/);
  await page.goto(`${BUYER_URL}/seller-home`);
  await expect(page.getByTestId("registration-progress")).toHaveCount(0);
  await ctx.close();
});

test("a registered seller is never sent away", async ({ browser }) => {
  const reg = await seller("resume-registered", "basic");
  const ctx = await sellerContext(browser, reg, true);
  const page = await ctx.newPage();
  for (const path of ["/products", "/leads", "/advertisements"]) {
    await page.goto(`${BUYER_URL}${path}`);
    await expect(page, path).toHaveURL(new RegExp(`${path}$`));
  }
  await ctx.close();
});
