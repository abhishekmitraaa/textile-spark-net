/**
 * Plain words on the seller side, option A (Mitra, 2026-12-23: "do option A for the plain words";
 * documentation/plain-words-plan-2026-12-23.md). Local stack only; needs the buyer app.
 *   * The menu reads Leads, My quotes, Chats, Plans & billing; Leads lists requirements, My quotes only the quotes sent.
 *   * A quote card says "Requirement no.", "MOQ" and "Delivery time", never RFQ or Lead time ("MOQ" stays: Mitra, the same day).
 *   * A phone is asked to add photos, a PDF or a video, not to drag them.
 *   * Accepting a quote the seller revised after the buyer looked matches nothing (20261223110000, updated_at).
 */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { BUYER_URL, contextWithSession, freshAccount, sql, stack } from "./stack";

const tag = Date.now().toString(36);
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
const id = (out: string) => out.match(UUID)![0];

function clientFor(session: { access_token: string }): SupabaseClient {
  const s = stack();
  return createClient(s.API, s.ANON, {
    global: { headers: { Authorization: `Bearer ${session.access_token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function openAs(browser: Browser, session: Session, path: string, width = 1280): Promise<Page> {
  const ctx = await contextWithSession(browser, session, { width, height: width < 600 ? 860 : 900 }, width < 600);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}${path}`);
  return page;
}

test("the seller menu says Leads, My quotes, Chats and Plans & billing, in that order", async ({ browser }) => {
  const seller = await freshAccount(`pwm${tag}`, { seller: true });
  const page = await openAs(browser, seller.session, "/seller-home");
  const menu = page.getByRole("navigation").filter({ hasText: "Leads" }).first();
  await expect(menu.getByRole("link", { name: "My quotes" })).toBeVisible({ timeout: 30_000 });
  for (const gone of ["Quote Requests", "Messages", "Subscription"]) {
    await expect(menu.getByRole("link", { name: gone, exact: true })).toHaveCount(0);
  }
  await expect(menu.getByRole("link", { name: "Chats", exact: true })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Plans & billing", exact: true })).toBeVisible();
  const order = await menu.getByRole("link").allInnerTexts();
  const at = (name: string) => order.findIndex((t) => t.trim() === name);
  expect(at("Leads")).toBeGreaterThan(-1);
  expect(at("Leads")).toBeLessThan(at("My quotes"));
  expect(at("My quotes")).toBeLessThan(at("Chats"));
  await page.context().close();
});

test("Leads lists the requirement; My quotes lists only the quote sent, in plain words", async ({ browser }) => {
  test.setTimeout(120_000);
  const buyer = await freshAccount(`pwb${tag}`);
  const seller = await freshAccount(`pws${tag}`, { seller: true });
  const image = `${stack().API}/storage/v1/object/public/product-images/${buyer.id}/rfq/${tag}/0.jpg`;
  const quoted = id(sql(`insert into public.rfqs (buyer_id, title, product_name, quantity, status, expires_at, image)
    values ('${buyer.id}', 'PW ${tag} polo shirts', 'PW ${tag} polo shirts', 300, 'active', now() + interval '7 days', '${image}')
    returning id`));
  sql(`insert into public.rfqs (buyer_id, title, product_name, quantity, status, expires_at)
    values ('${buyer.id}', 'PW ${tag} open denim', 'PW ${tag} open denim', 500, 'active', now() + interval '7 days')`);
  const { error } = await clientFor(seller.session).from("quotes")
    .insert({ rfq_id: quoted, vendor_id: seller.id, price_per_unit: 210, moq: 150, lead_time: "20 days" });
  expect(error).toBeNull();

  const page = await openAs(browser, seller.session, "/leads");
  await expect(page.getByText(`PW ${tag} open denim`).first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "Quotes you've sent" }).click();
  await expect(page).toHaveURL(/\/quotes$/);

  await expect(page.getByRole("heading", { level: 1, name: "My quotes" })).toBeVisible();
  await expect(page.getByText(`PW ${tag} polo shirts`).first()).toBeVisible({ timeout: 30_000 });
  // The requirements are Leads' job now: the open one isn't listed here.
  await expect(page.getByText(`PW ${tag} open denim`)).toHaveCount(0);
  await expect(page.getByText(`Requirement no. ${quoted.slice(0, 8).toUpperCase()}`)).toBeVisible();
  await expect(page.getByText("MOQ: 150").first()).toBeVisible();
  await expect(page.getByText("Delivery time: 20 days").first()).toBeVisible();
  const main = (await page.locator("main").innerText()).replace(/\s+/g, " ");
  expect(main).not.toMatch(/\bRFQs?\b|[Mm]inimum order|Lead Time/);

  // The quote's own sheet says the same.
  await page.getByRole("button", { name: /View quote/ }).first().click();
  const sheet = page.getByTestId("quote-detail");
  await expect(sheet).toContainText("MOQ");
  await expect(sheet).toContainText("Delivery time");
  await expect(sheet).not.toContainText("Minimum order");
  await page.keyboard.press("Escape");

  await page.getByRole("link", { name: "See buyer requirements" }).first().click();
  await expect(page).toHaveURL(/\/leads$/);
  await page.context().close();
});

test("a phone is asked to add photos, a PDF and a video, not to drag them", async ({ browser }) => {
  const seller = await freshAccount(`pwp${tag}`, { seller: true });
  const page = await openAs(browser, seller.session, "/upload-video", 390);
  await expect(page.getByText("Choose a video")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Drag & drop your video")).toBeHidden();
  await page.goto(`${BUYER_URL}/upload-catalogue`);
  const choose = page.getByText("Choose a PDF");
  const locked = page.getByTestId("catalogue-form-locked");
  await expect(choose.or(locked)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Drag & drop your catalogue")).toBeHidden();
  await page.context().close();
});

test("Reviews' headings are plain words", async ({ browser }) => {
  const seller = await freshAccount(`pwr${tag}`, { seller: true });
  const page = await openAs(browser, seller.session, "/reviews");
  for (const h of ["Your rating", "Ask for reviews", "Reply to reviews"]) {
    await expect(page.getByRole("heading", { name: h, exact: true })).toBeVisible({ timeout: 30_000 });
  }
  await expect(page.getByText(/Get Ratings|Respond To Reviews|Rate My Business/)).toHaveCount(0);
  await page.context().close();
});

test("accepting a quote the seller revised after the buyer looked matches nothing", async () => {
  const buyer = await freshAccount(`pwab${tag}`);
  const seller = await freshAccount(`pwas${tag}`, { seller: true });
  const rfq = id(sql(`insert into public.rfqs (buyer_id, title, quantity, status, expires_at)
    values ('${buyer.id}', 'PW ${tag} accept', 50, 'active', now() + interval '7 days') returning id`));
  const sdb = clientFor(seller.session);
  const bdb = clientFor(buyer.session);
  expect((await sdb.from("quotes").insert({ rfq_id: rfq, vendor_id: seller.id, price_per_unit: 99 })).error).toBeNull();
  // What the buyer saw.
  const seen = (await bdb.from("quotes").select("*").eq("rfq_id", rfq).single()).data!;
  // The seller changes their message and changes it back: the terms read the same, updated_at doesn't.
  await sdb.from("quotes").update({ comment: "x" }).eq("id", seen.id);
  await sdb.from("quotes").update({ comment: seen.comment }).eq("id", seen.id);
  const accept = (updatedAt: string | null) => {
    let q = bdb.from("quotes").update({ status: "accepted" }).eq("id", seen.id).eq("currency", seen.currency)
      .eq("price_per_unit", seen.price_per_unit);
    q = updatedAt == null ? q.is("updated_at", null) : q.eq("updated_at", updatedAt);
    return q.select("id");
  };
  expect((await accept(seen.updated_at)).data).toHaveLength(0);
  const now = (await bdb.from("quotes").select("updated_at").eq("id", seen.id).single()).data!;
  expect((await accept(now.updated_at)).data).toHaveLength(1);
});

// 20261223110000, through the Storage API as the app uses it: a quote's file stays as the buyer saw it.
test("a quote's photo or PDF can't be removed or replaced once the quote names it", async () => {
  const buyer = await freshAccount(`pwfb${tag}`);
  const seller = await freshAccount(`pwfs${tag}`, { seller: true });
  const rfq = id(sql(`insert into public.rfqs (buyer_id, title, quantity, status, expires_at)
    values ('${buyer.id}', 'PW ${tag} file', 50, 'active', now() + interval '7 days') returning id`));
  const db = clientFor(seller.session);
  const path = `${seller.id}/${rfq}/${crypto.randomUUID()}.pdf`;
  const pdf = (text: string) => new Blob([`%PDF-1.4\n% ${text}\n`], { type: "application/pdf" });
  // A quote can't name a file that isn't there.
  const early = await db.from("quotes").insert({ rfq_id: rfq, vendor_id: seller.id, price_per_unit: 10, file_path: path, file_name: "a.pdf" });
  expect(early.error?.message).toMatch(/Upload the file before saving the quote/);
  expect((await db.storage.from("quote-files").upload(path, pdf("first"), { contentType: "application/pdf" })).error).toBeNull();
  expect((await db.from("quotes").insert({ rfq_id: rfq, vendor_id: seller.id, price_per_unit: 10, file_path: path, file_name: "a.pdf" })).error).toBeNull();
  // Not removed, not overwritten.
  await db.storage.from("quote-files").remove([path]);
  expect(sql(`select count(*) from storage.objects where bucket_id = 'quote-files' and name = '${path}'`)).toContain("1");
  const over = await db.storage.from("quote-files").upload(path, pdf("second"), { contentType: "application/pdf", upsert: true });
  expect(over.error).not.toBeNull();
  const kept = await (await db.storage.from("quote-files").download(path)).data!.text();
  expect(kept).toContain("first");
});
