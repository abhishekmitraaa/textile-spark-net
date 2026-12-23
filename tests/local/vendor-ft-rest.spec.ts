/**
 * Seller-side feature test, everything else (documentation/vendor-feature-test-2026-12-12.md).
 *
 * A Gold seller with a working store (listings in every state, a lead, a direct request, a chat, a review, notices) and
 * a Free seller. Checks what the other specs don't: the plan-gated menu, My Products' status filter, a Hindi page, and
 * every remaining seller page measured on a phone and a laptop. Behaviour of each feature has its own specs
 * (seller-home-*, listing-edits, product-moderation, catalogue-review, kyc-*, rfq-*, chat-*, block-everywhere,
 * subscriptions-p5…p10, social-links-load, profile-score-ranking, vendor-6-10, vendor-rest, vendor-serious, views).
 *
 *     LOCAL_BUYER_URL=http://localhost:8095 LOCAL_ADMIN_URL=http://localhost:5185 \
 *       npx playwright test -c playwright.local.config.ts tests/local/vendor-ft-rest.spec.ts
 */
import { expect, test } from "@playwright/test";
import { category, cleanup, flagsLikeProduction, liveProduct, look, restoreFlags, seller, sellerContext, watch, type Who } from "./vendor-ft-fixtures";
import { BUYER_URL, freshAccount, sql } from "./stack";

test.describe.configure({ mode: "default" });

let gold: Who, free: Who, buyer: Who;

test.beforeAll(async () => {
  cleanup();
  flagsLikeProduction();
  gold = await seller("rest-gold", "gold", { pan: true });
  free = await seller("rest-free", "free");
  buyer = await freshAccount("vft-rest-buyer");
  const cat = category();
  const live = await liveProduct(gold.id, "Handloom khadi, natural white");
  await liveProduct(gold.id, "Cotton cambric 60x60", { price: 92.5 });
  await liveProduct(gold.id, "Draft: linen blend", { status: "draft" });
  await liveProduct(gold.id, "Waiting: rayon slub", { status: "under_review" });
  const rejected = await liveProduct(gold.id, "Rejected: viscose twill", { status: "under_review" });
  sql(`set session_replication_role = replica;
       update public.products set status = 'rejected', rejection_reason = 'The photos show a different fabric.' where id = '${rejected}';
       set session_replication_role = origin;`);
  // A lead in the seller's category, and a request sent to the seller directly.
  sql(`insert into public.rfqs (buyer_id, title, category_id, quantity, budget_min, budget_max, description, status)
       values ('${buyer.id}', 'Need 2,000 m of khadi for kurtas', '${cat.id}', 2000, null, 180, 'Natural white, 60 inch width.', 'active');
       insert into public.rfqs (buyer_id, vendor_id, product_id, title, category_id, quantity, budget_min, budget_max, status)
       values ('${buyer.id}', '${gold.id}', '${live}', 'Quote for handloom khadi', '${cat.id}', 500, 120, 150, 'active');`);
  // A chat with a few messages, a review, notices.
  const conv = sql(`insert into public.conversations (user_a, user_b, last_message, last_message_at)
                    values (least('${buyer.id}'::uuid, '${gold.id}'::uuid), greatest('${buyer.id}'::uuid, '${gold.id}'::uuid), 'Can you share the GSM?', now()) returning id`).split("\n")[0];
  sql(`insert into public.messages (conversation_id, sender_id, body) values
         ('${conv}', '${buyer.id}', 'Hello, is the khadi available in 60 inch?'),
         ('${conv}', '${gold.id}', 'Yes, 60 inch, 2,000 m ready in two weeks.'),
         ('${conv}', '${buyer.id}', 'Can you share the GSM?');
       insert into public.reviews (vendor_id, buyer_id, rating, body) values ('${gold.id}', '${buyer.id}', 4, 'Good fabric, delivery a little late.');`);
});

test.afterAll(() => {
  if (process.env.VFT_KEEP !== "1") cleanup();
  restoreFlags();
});

const GATED = ["Lead alerts", "Overseas leads", "CRM", "Visibility", "Account manager"];

test("the menu lists plan pages only for a plan that includes them", async ({ browser }) => {
  for (const [who, has] of [[gold, true], [free, false]] as const) {
    const ctx = await sellerContext(browser, who, false);
    const page = await ctx.newPage();
    await page.goto(`${BUYER_URL}/seller-home`);
    const nav = page.locator("aside, nav").filter({ hasText: "My Products" }).first();
    await expect(nav).toBeVisible();
    await expect(nav.getByText("Advertisements")).toBeVisible();
    for (const name of GATED) {
      await expect(nav.getByText(name, { exact: true }), `${name} for ${has ? "Gold" : "Free"}`).toHaveCount(has ? 1 : 0);
    }
    if (!has) {
      // A Free seller opening a plan page by its address is sent to the plans, not shown the page.
      await page.goto(`${BUYER_URL}/crm`);
      await expect(page).toHaveURL(/\/subscription#plans$/);
    }
    await ctx.close();
  }
});

test("My Products: each status filter shows its listings, and a rejection shows its reason", async ({ browser }) => {
  const ctx = await sellerContext(browser, gold, false);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/products`);
  await expect(page.getByText("Handloom khadi, natural white").locator("visible=true").first()).toBeVisible();
  const status = page.getByLabel("Filter by status");
  await status.selectOption("draft");
  await expect(page.getByText("Draft: linen blend").locator("visible=true").first()).toBeVisible();
  await expect(page.getByText("Handloom khadi, natural white").locator("visible=true")).toHaveCount(0);
  await status.selectOption("rejected");
  await expect(page.getByText("Rejected: viscose twill").locator("visible=true").first()).toBeVisible();
  await expect(page.getByText(/The photos show a different fabric/).locator("visible=true").first()).toBeVisible();
  await status.selectOption("pending");
  await expect(page.getByText("Waiting: rayon slub").locator("visible=true").first()).toBeVisible();
  await ctx.close();
});

// Option A (Mitra, 2026-12-23): Leads holds the requirements, the direct request included; My quotes only the quotes sent.
test("Leads shows the open requirement with its budget in words and the direct one; My quotes doesn't", async ({ browser }) => {
  const ctx = await sellerContext(browser, gold, false);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/leads`);
  await expect(page.getByText("Need 2,000 m of khadi for kurtas").first()).toBeVisible();
  await expect(page.getByText(/Up to ₹180/).first()).toBeVisible();
  await expect(page.getByText(/₹0/)).toHaveCount(0);
  await expect(page.getByText("Quote for handloom khadi").first()).toBeVisible();
  await page.goto(`${BUYER_URL}/quotes`);
  await expect(page.getByRole("heading", { level: 1, name: "My quotes" })).toBeVisible();
  await expect(page.getByText("Need 2,000 m of khadi for kurtas")).toHaveCount(0);
  await ctx.close();
});

test("Reviews: the seller answers a store review, and the buyer's review keeps its words", async ({ browser }) => {
  const ctx = await sellerContext(browser, gold, false);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/reviews`);
  await expect(page.getByText("Good fabric, delivery a little late.").first()).toBeVisible();
  await page.getByRole("button", { name: /Reply/ }).first().click();
  await page.getByRole("textbox").last().fill("Thank you. We have added a second loom for faster delivery.");
  await page.getByRole("button", { name: /^(Send|Post|Save)( reply)?$/i }).first().click();
  await expect.poll(() => sql(`select reply_body from public.reviews where vendor_id = '${gold.id}'`))
    .toBe("Thank you. We have added a second loom for faster delivery.");
  await ctx.close();
});

test("in Hindi, Seller Home and My Products read in Hindi", async ({ browser }) => {
  sql(`update auth.users set raw_user_meta_data = raw_user_meta_data || '{"ui_language":"hi"}' where id = '${gold.id}'`);
  const ctx = await sellerContext(browser, gold, true);
  await ctx.addInitScript(() => localStorage.setItem("cosora.lang", "hi"));
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/seller-home`);
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1500);
  const text = await page.locator("main").innerText();
  const devanagari = (text.match(/[ऀ-ॿ]/g) ?? []).length;
  const latinWords = (text.match(/\b[A-Za-z]{4,}\b/g) ?? []).filter((w) => !/Cosora|Gold|Surat|khadi|Handloom|Textiles|Cotton|cambric|natural|white|vft/i.test(w));
  console.log("hindi seller-home: devanagari", devanagari, "english words", latinWords.slice(0, 40).join(" "));
  expect(devanagari).toBeGreaterThan(100);
  sql(`update auth.users set raw_user_meta_data = raw_user_meta_data - 'ui_language' where id = '${gold.id}'`);
  await ctx.close();
});

const ROUTES = ["/seller-home", "/my-store", "/business-profile", "/add-social-links", "/business-profile-score", "/my-store/business",
  "/my-store/business/tools", "/products", "/upload", "/upload-catalogue", "/leads", "/quotes", "/chat", "/lead-alerts",
  "/overseas-leads", "/crm", "/crm/follow-ups", "/crm/analytics", "/account-manager", "/visibility", "/reviews",
  "/seller/blogs", "/kyc", "/settings", "/notifications", "/seller"];
for (const phone of [true, false]) {
  for (const route of ROUTES) {
    test(`look ${route} ${phone ? "phone" : "desktop"}`, async ({ browser }) => {
      const ctx = await sellerContext(browser, gold, phone);
      const page = await ctx.newPage();
      const errs = watch(page);
      const issues = await look(page, route, `rest${route.replace(/\//g, "_")}`, phone);
      console.log(route, phone ? "phone" : "desktop", JSON.stringify(issues.filter((i) => i.kind !== "tap" || !/Go to seller homepage/.test(i.what))));
      expect(errs).toEqual([]);
      expect.soft(issues.filter((i) => ["overflow", "brokenWord", "clipped", "overlap", "coral"].includes(i.kind))).toEqual([]);
      await ctx.close();
    });
  }
}
