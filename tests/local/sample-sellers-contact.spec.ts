import { test, expect } from "@playwright/test";
import { BUYER_URL, contextWithSession, freshAccount, service, sql, stack, watchErrors } from "./stack";
import { createClient } from "@supabase/supabase-js";

/**
 * Sample sellers take chats, calls and requests (2026-12-02, migration 20261202130000): no popup says they don't.
 * Any buyer can review them and their listings too (2026-12-03, migration 20261203090000). Only signed in: signed out,
 * Write a Review asks the visitor to sign in before they type anything (2026-12-03). Needs the local sample
 * sellers (scripts/samples/seed-sample-listings.sql).
 */
const sample = () => {
  const [product, vendor] = sql(`select p.id || '|' || p.vendor_id from public.products p
    join admin.sample_vendors s on s.vendor_id = p.vendor_id where p.status = 'live' order by p.id limit 1`).split("|");
  return { product, vendor };
};

const asUser = (token: string) =>
  createClient(stack().API, stack().ANON, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } });

test("a buyer can chat with, send a request to and review a sample seller and its listing", async () => {
  const { product, vendor } = sample();
  const buyer = await freshAccount("samplechat");
  const db = asUser(buyer.session.access_token);
  const [a, b] = [buyer.id, vendor].sort();

  const conv = await db.from("conversations").insert({ user_a: a, user_b: b }).select("id").single();
  expect(conv.error).toBeNull();
  const msg = await db.from("messages").insert({ conversation_id: conv.data!.id, sender_id: buyer.id, kind: "text", body: "Is this in stock?" });
  expect(msg.error).toBeNull();

  const rfq = await db.from("rfqs").insert({ buyer_id: buyer.id, vendor_id: vendor, product_id: product, title: "Sample request" }).select("id").single();
  expect(rfq.error).toBeNull();

  const call = await db.rpc("call_vendor_contact", { p_vendor_id: vendor });
  expect(call.error).toBeNull();
  expect(call.data?.[0]?.phone ?? null).toBeNull();

  const review = await db.from("reviews").insert({ vendor_id: vendor, buyer_id: buyer.id, rating: 5 });
  expect(review.error).toBeNull();
  const productReview = await db.from("product_reviews").insert({ product_id: product, buyer_id: buyer.id, rating: 3 });
  expect(productReview.error).toBeNull();
  expect(sql(`select reviews_count from public.vendor_profiles where id = '${vendor}'`)).not.toBe("0");
  expect(sql(`select reviews_count from public.products where id = '${product}'`)).not.toBe("0");

  await service().from("reviews").delete().eq("buyer_id", buyer.id);
  await service().from("product_reviews").delete().eq("buyer_id", buyer.id);
  await service().from("conversations").delete().eq("id", conv.data!.id);
  await service().from("rfqs").delete().eq("id", rfq.data!.id);
});

for (const where of ["product", "store"] as const) {
  test(`${where} page: a buyer writes a review of a sample ${where === "product" ? "listing" : "seller"}`, async ({ browser }) => {
    const { product, vendor } = sample();
    const buyer = await freshAccount(`samplerev${where}`);
    const ctx = await contextWithSession(browser, buyer.session, { width: 390, height: 844 }, true);
    const page = await ctx.newPage();
    const problems = watchErrors(page);
    const words = `Checked on the ${where} page ${buyer.id.slice(0, 8)}`;

    await page.goto(`${BUYER_URL}/${where === "product" ? `product/${product}` : `vendor/${vendor}`}`);
    if (where === "product") await page.getByRole("button", { name: "reviews", exact: true }).click();
    await page.getByRole("button", { name: "Write a Review" }).first().click();
    const form = page.getByRole("dialog", { name: "Write a Review" });
    await form.getByRole("button", { name: "4 stars" }).click();
    await form.locator("textarea").fill(words);
    await form.getByRole("button", { name: "Submit Review" }).click();
    await expect(form).toHaveCount(0);
    await expect(page.getByText(words).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Edit your Review" }).first()).toBeVisible();
    expect(problems).toEqual([]);

    await service().from(where === "product" ? "product_reviews" : "reviews").delete().eq("buyer_id", buyer.id);
    await ctx.close();
  });
}

for (const where of ["product", "store"] as const) {
  test(`${where} page: signed out, Write a Review asks to sign in and remembers the page`, async ({ browser }) => {
    const { product, vendor } = sample();
    const path = `/${where === "product" ? `product/${product}` : `vendor/${vendor}`}`;
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    const problems = watchErrors(page);

    await page.goto(`${BUYER_URL}${path}`);
    if (where === "product") await page.getByRole("button", { name: "reviews", exact: true }).click();
    await page.getByRole("button", { name: "Write a Review" }).first().click();
    const prompt = page.getByRole("listitem").filter({ hasText: "Sign in to write a review" });
    await expect(prompt).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Write a Review" })).toHaveCount(0);

    // The store page has its own Sign in under Contact Details: this is the prompt's.
    await prompt.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/login/);
    // Signing in brings a buyer back to this page (lib/returnTo.ts).
    await expect.poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem("cosora.returnTo") ?? "{}").path)).toBe(path);
    expect(problems).toEqual([]);
    await ctx.close();
  });
}

test("product page: Chat opens the options and Call opens the chat", async ({ browser }) => {
  const { product, vendor } = sample();
  const buyer = await freshAccount("sampleui");
  const ctx = await contextWithSession(browser, buyer.session, { width: 390, height: 844 }, true);
  const page = await ctx.newPage();
  const problems = watchErrors(page);

  await page.goto(`${BUYER_URL}/product/${product}`);
  await page.getByRole("button", { name: "Chat", exact: true }).first().click();
  await expect(page.getByText(/taking enquiries|isn't taking calls/i)).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: /contact this vendor/i })).toBeVisible();
  await page.getByRole("button", { name: /Chat Directly/ }).click();
  await expect(page).toHaveURL(new RegExp(`/chats/${vendor}`));

  await page.goto(`${BUYER_URL}/product/${product}`);
  await page.getByRole("button", { name: "Call Now" }).first().click();
  await expect(page).toHaveURL(new RegExp(`/chats/${vendor}`));
  await expect(page.getByText(/taking enquiries|isn't taking calls/i)).toHaveCount(0);

  expect(problems).toEqual([]);
  await ctx.close();
});

test("store page: Chat goes to the chat", async ({ browser }) => {
  const { vendor } = sample();
  const buyer = await freshAccount("samplestore");
  const ctx = await contextWithSession(browser, buyer.session, { width: 390, height: 844 });
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/vendor/${vendor}`);
  await page.getByRole("button", { name: "Chat", exact: true }).first().click();
  await expect(page).toHaveURL(new RegExp(`/chats/${vendor}`));
  await expect(page.getByText(/monitor/i).first()).toBeVisible();
  await ctx.close();
});
