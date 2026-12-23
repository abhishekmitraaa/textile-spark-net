/**
 * The seller's signed-in pages, checked like a customer on a phone and a laptop (Mitra, 2026-12-23;
 * documentation/vendor-signed-in-check-2026-12-23.md). Local stack only; needs the buyer app.
 *   * Business Profile: "Edit" on a listing opens that listing, the featured order changes with a finger, an office photo
 *     is deleted only after asking, a rejected listing says so.
 *   * The phone's Back closes a sheet, a menu or a question, and leaves the page where it was.
 *   * Chats: one name, the monitoring notice always in view, one Back from the menu's links.
 *   * Settings says which emails go out; the registration's step number is the one on Seller Home.
 *   * Half-filled forms: social links, an ad's cost; the menu's lit entry; the box with a buyer's number.
 */
import { expect, test, type Browser, type Page } from "@playwright/test";
import type { Session } from "@supabase/supabase-js";
import { BUYER_URL, contextWithSession, freshAccount, sql } from "./stack";
import { liveProduct, seller as sellerOnPlan } from "./vendor-ft-fixtures";

const tag = Date.now().toString(36);

async function openAs(browser: Browser, session: Session, path: string, width = 390): Promise<Page> {
  const ctx = await contextWithSession(browser, session, { width, height: width < 600 ? 844 : 900 }, width < 600);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}${path}`);
  return page;
}

/** Opens something over the page, presses the phone's Back and checks only that closed. */
async function backCloses(page: Page, open: () => Promise<void>, over: () => ReturnType<Page["locator"]>): Promise<void> {
  const at = page.url();
  await open();
  await expect(over()).toBeVisible();
  await page.goBack();
  await expect(over()).toBeHidden();
  expect(page.url()).toBe(at);
}

test("Business Profile: Edit opens the listing, the order changes by tapping, a photo is deleted only after asking", async ({ browser }) => {
  test.setTimeout(120_000);
  const seller = await freshAccount(`vsib${tag}`, { seller: true });
  const names = ["Alpha poplin", "Bravo twill", "Charlie denim"].map((n) => `${n} ${tag}`);
  const ids: string[] = [];
  for (const n of names) ids.push(await liveProduct(seller.id, n));
  const turnedDown = await liveProduct(seller.id, `Delta voile ${tag}`, { status: "rejected" });
  sql(`update public.vendor_profiles set recommended_product_ids = array['${ids.join("','")}']::uuid[] where id = '${seller.id}'`);
  sql(`insert into public.vendor_premises_photos (vendor_id, url, status)
       values ('${seller.id}', (select url from public.product_images where product_id = '${ids[0]}' limit 1), 'live')`);

  const page = await openAs(browser, seller.session, "/business-profile");
  const featured = page.locator("section").filter({ has: page.getByRole("heading", { name: "Brand's Recommendations" }) }).last();
  await featured.getByRole("button", { name: "Reorder" }).tap({ timeout: 30_000 });
  await expect(featured.getByRole("button", { name: `Move ${names[0]} earlier` })).toBeDisabled();
  await featured.getByRole("button", { name: `Move ${names[0]} later` }).tap();
  await expect.poll(() => sql(`select recommended_product_ids[1] from public.vendor_profiles where id = '${seller.id}'`)).toBe(ids[1]);

  // One tap on the x used to delete it for good.
  await page.getByRole("button", { name: "Delete office photo 1" }).tap();
  const ask = page.getByRole("alertdialog", { name: "Delete this photo?" });
  await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: "Cancel" }).tap();
  await expect(ask).toBeHidden();
  expect(sql(`select count(*) from public.vendor_premises_photos where vendor_id = '${seller.id}'`)).toBe("1");
  await page.getByRole("button", { name: "Delete office photo 1" }).tap();
  await ask.getByRole("button", { name: "Delete" }).tap();
  await expect.poll(() => sql(`select count(*) from public.vendor_premises_photos where vendor_id = '${seller.id}'`)).toBe("0");

  const cards = page.locator("section").filter({ has: page.getByRole("button", { name: "Manage listings" }) }).last();
  await expect(cards.getByText("4 products", { exact: true })).toBeVisible();
  const rejected = cards.locator("div.rounded-xl").filter({ hasText: `Delta voile ${tag}` }).last();
  await expect(rejected.getByText("Rejected", { exact: true })).toBeVisible();
  // It opened a blank "Upload Product" form (/upload?edit=, which nothing reads).
  await rejected.getByRole("button", { name: "Edit" }).tap();
  await expect(page).toHaveURL(new RegExp(`/upload\\?id=${turnedDown}$`));
  await expect(page.getByRole("heading", { name: "Edit Product", level: 1 })).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveTitle("Edit a Product | Cosora");
  await page.context().close();
});

test("the phone's Back closes what is over the page, and only that", async ({ browser }) => {
  test.setTimeout(150_000);
  const seller = await freshAccount(`vsik${tag}`, { seller: true });
  await liveProduct(seller.id, `Back poplin ${tag}`);
  const page = await openAs(browser, seller.session, "/seller-home");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible({ timeout: 30_000 });
  const button = (name: string | RegExp) => page.getByRole("button", { name }).filter({ visible: true }).first();
  const go = async (path: string, ready: () => ReturnType<Page["locator"]>) => {
    await page.goto(`${BUYER_URL}${path}`);
    await expect(ready()).toBeVisible({ timeout: 30_000 });
  };

  await go("/business-profile", () => button("Edit contact details"));
  await backCloses(page, () => button("Edit contact details").tap(), () => page.getByRole("dialog", { name: "Contact Details" }));
  // Two deep: the list of categories, then the sheet under it.
  await button(/Add your business categories|Add the categories buyers/).tap();
  await button("Add categories").tap();
  await expect(page.getByPlaceholder("Search categories...")).toBeVisible();
  await page.goBack();
  await expect(page.getByPlaceholder("Search categories...")).toBeHidden();
  await expect(page.getByText("Selected Categories")).toBeVisible();
  await page.goBack();
  await expect(page.getByText("Selected Categories")).toBeHidden();
  await expect(page).toHaveURL(/\/business-profile$/);

  await go("/my-store", () => button("Share App"));
  await backCloses(page, () => button("Share App").tap(), () => page.getByRole("dialog", { name: "Share App" }));
  await go("/my-store/business/tools", () => button(/^Get Reviews/));
  await backCloses(page, () => button(/^Get Reviews/).tap(), () => page.getByRole("dialog", { name: "Get Reviews" }));
  await go("/upload-video", () => button("Select a product"));
  await backCloses(page, () => button("Select a product").tap(), () => button(new RegExp(`Back poplin ${tag}`)));
  await go("/products", () => button("More actions"));
  await backCloses(page, async () => { await button("More actions").tap(); await button("Delete").tap(); },
    () => page.getByRole("alertdialog", { name: "Delete this listing?" }));
  await page.context().close();
});

test("a chat keeps the monitoring notice in view, and one Back leaves the page its menu opened", async ({ browser }) => {
  test.setTimeout(120_000);
  const seller = await freshAccount(`vsic${tag}`, { seller: true });
  const buyer = await freshAccount(`vsid${tag}`);
  const [a, b] = [seller.id, buyer.id].sort();
  const conv = sql(`insert into public.conversations (user_a, user_b) values ('${a}', '${b}') returning id`).split("\n")[0].trim();
  sql(`insert into public.messages (conversation_id, sender_id, kind, body, created_at)
       select '${conv}', '${buyer.id}', 'text', 'Line ' || g || ' ${tag}', now() - make_interval(mins => 60 - g) from generate_series(1, 30) g`);
  const page = await openAs(browser, seller.session, "/chat");
  await expect(page.getByRole("heading", { name: "Chats", level: 1 })).toBeVisible({ timeout: 30_000 });
  await page.goto(`${BUYER_URL}/chats/${buyer.id}`);
  await expect(page.getByText(`Line 30 ${tag}`)).toBeInViewport({ timeout: 30_000 });
  await expect(page.getByTestId("chat-monitoring")).toBeInViewport();
  await expect(page.getByTestId("chat-monitoring")).toContainText("Cosora will be monitoring the messages in this chat");

  await page.getByRole("button", { name: "More", exact: true }).tap();
  await page.getByRole("button", { name: "Get help with this chat" }).tap();
  await expect(page).toHaveURL(/\/help/);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/chats/${buyer.id}`));
  // The menu's own entry is gone: the next Back leaves the chat.
  await expect(page.getByTestId("chat-monitoring")).toBeVisible({ timeout: 30_000 });
  await page.goBack();
  await expect(page).toHaveURL(/\/chat$/);
  await page.context().close();
});

test("Settings says which emails go out, and tags the choices nothing is sent on yet", async ({ browser }) => {
  const seller = await freshAccount(`vsis${tag}`, { seller: true });
  const page = await openAs(browser, seller.session, "/settings", 1280);
  // The local stack's dispatcher reports email ready (its test provider); the switches are the stack's own.
  await page.route("**/rest/v1/rpc/my_contact_channels", (r) => r.fulfill({ json: {
    delivery_on: true, email: "s*****@example.com", whatsapp: null, sms: null, email_live: true, whatsapp_live: false, sms_live: false,
    consent: { whatsapp: false, sms: false } } }));
  await page.reload();
  await expect(page.getByText(/Choose what Cosora emails you about/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Nothing is sent today/)).toHaveCount(0);
  const row = (label: string) => page.locator("div.flex.items-start").filter({ has: page.getByRole("switch", { name: label }) }).first();
  await expect(row("New messages")).toContainText("Not live yet");
  await expect(row("Plan expiry reminders")).not.toContainText("Not live yet");
  await expect(row("New requirements")).toContainText("Emails about new requirements come with the Basic plan and above.");
  await page.context().close();
});

test("a new seller reads one story about the documents, the plan and the catalogue", async ({ browser }) => {
  test.setTimeout(120_000);
  const seller = await freshAccount(`vsif${tag}`, { seller: true });
  sql(`update public.vendor_profiles set country_code = 'IN' where id = '${seller.id}';
       insert into public.vendor_contracts (vendor_id, signed_name, agreement_version) values ('${seller.id}', 'Vsi', 'v1');
       insert into public.vendor_documents (vendor_id, doc_type, file_url) values ('${seller.id}', 'pan', '${seller.id}/kyc/pan.jpg');
       insert into public.notifications (profile_id, kind, title, body, audience)
         values ('${seller.id}', 'kyc_approved', 'Your BUSINESS_REGISTRATION document was verified', 'Thanks.', 'seller');`);
  const page = await openAs(browser, seller.session, "/seller-home");
  await expect(page.getByTestId("documents-missing")).toContainText("3 business documents are missing", { timeout: 30_000 });
  // It read "Your documents are being checked" beside the three still to send.
  await expect(page.getByTestId("getting-started")).toContainText("1 document is being checked");

  await page.goto(`${BUYER_URL}/notifications`);
  await expect(page.getByText("Your business registration was verified")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/BUSINESS_REGISTRATION/)).toHaveCount(0);

  await page.goto(`${BUYER_URL}/subscription`);
  await expect(page.getByText("Ads not included")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("No ad targeting")).toHaveCount(0);
  await page.context().close();
});

test("the registration counts its steps as Seller Home does", async ({ browser }) => {
  test.setTimeout(120_000);
  const who = await freshAccount(`vsir${tag}`);
  sql(`update public.profiles set active_role = 'seller' where id = '${who.id}'`);
  const page = await openAs(browser, who.session, "/onboarding");
  await page.getByRole("button", { name: "Start registration", exact: true }).tap({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Business Details", level: 1 })).toBeVisible();
  await expect(page.getByText("Step 1 of 8")).toBeVisible();
  await expect(page.locator("main")).toHaveCount(1);
  await page.context().close();
});

test("half-filled forms: a wrong link isn't ticked, an ad's cost lines up, and the menu stays lit on a page under it", async ({ browser }) => {
  test.setTimeout(150_000);
  const seller = await sellerOnPlan(`vsih${tag}`, "silver", { pan: true });
  const product = `Echo canvas ${tag}`;
  await liveProduct(seller.id, product);

  // Any text used to get the green tick and count as connected.
  const page = await openAs(browser, seller.session, "/add-social-links");
  const box = page.getByRole("main").getByRole("textbox").first();
  await box.fill("not a link", { timeout: 30_000 });
  await expect(page.getByText(/of \d+ platforms connected/)).toHaveCount(0);
  await box.fill("https://facebook.com/echocanvas");
  await expect(page.getByText(/^1 of \d+ platforms connected$/)).toBeVisible();

  // The cost of an ad: every line starts at the same place, and on a phone the amount has its own line.
  await page.goto(`${BUYER_URL}/advertisements`);
  await page.getByRole("button", { name: new RegExp(product) }).first().tap({ timeout: 30_000 }); // an Open Listing Ad for 7 days is chosen already
  const gst = page.getByTestId("campaign-gst");
  await expect(gst).toBeVisible();
  const lefts = await gst.locator("xpath=..").evaluate((ul) => [...ul.querySelectorAll("li > span:first-child, li > span:first-child > span:first-child")].map((el) => {
    const range = document.createRange(); range.selectNodeContents(el); return Math.round(range.getBoundingClientRect().left);
  }));
  expect(new Set(lefts).size, `line starts: ${lefts}`).toBe(1);
  const rows = await page.getByText("Estimated Cost:").locator("xpath=..").evaluate((d) => [...d.children].map((c) => Math.round(c.getBoundingClientRect().top)));
  expect(new Set(rows).size, `tops: ${rows}`).toBe(3);

  // The laptop's menu: Reviews opens from My Store, and nothing was lit there.
  const wide = await openAs(browser, seller.session, "/reviews", 1280);
  const lit = async (name: string) => wide.getByRole("link", { name, exact: true }).first().evaluate((a) => /(^| )(bg-sidebar-accent|bg-gradient-to-r)( |$)/.test(a.className));
  await expect(wide.getByRole("link", { name: "My Store", exact: true }).first()).toBeVisible({ timeout: 30_000 });
  expect(await lit("My Store")).toBe(true);
  expect(await lit("Leads")).toBe(false);
  await wide.context().close();
  await page.context().close();
});

test("a buyer's number on a laptop is in the seller's blue and reads in groups", async ({ browser }) => {
  test.setTimeout(120_000);
  const seller = await freshAccount(`vsic${tag}`, { seller: true });
  const buyer = await freshAccount(`vsicb${tag}`);
  sql(`update public.vendor_profiles set onboarding_complete = true where id = '${seller.id}';
       update public.profiles set phone = '+919876501234', full_name = 'Vsi Caller' where id = '${buyer.id}'`);
  const rfq = sql(`insert into public.rfqs (buyer_id, title, product_name, quantity, status)
                   values ('${buyer.id}', 'Canvas ${tag}', 'Canvas ${tag}', 500, 'active') returning id`).split("\n")[0];
  sql(`insert into public.quotes (rfq_id, vendor_id, price_per_unit, moq, status) values ('${rfq}', '${seller.id}', 120, '100', 'pending');
       insert into public.conversations (user_a, user_b) values (least('${seller.id}', '${buyer.id}')::uuid, greatest('${seller.id}', '${buyer.id}')::uuid)`);
  const page = await openAs(browser, seller.session, `/chats/${buyer.id}`, 1280);
  await page.getByRole("button", { name: /^Call/ }).first().click({ timeout: 30_000 });
  const box = page.getByTestId("call-number");
  await expect(box.getByRole("link", { name: "+91 98765 01234" })).toBeVisible();
  const [copy, blue] = await Promise.all([
    box.getByRole("button", { name: "Copy number" }).evaluate((b) => getComputedStyle(b).backgroundColor),
    page.evaluate(() => `rgb(${getComputedStyle(document.documentElement).getPropertyValue("--brand-vendor").trim().split(/\s+/).join(", ")})`),
  ]);
  expect(copy).toBe(blue);

  // Registration and the seller landing page have no seller frame: their pop-ups and field rings were the buyer's coral.
  await page.goto(`${BUYER_URL}/seller`);
  await expect(page.locator("body")).toHaveClass(/vendor-theme/);
  await page.context().close();
});
