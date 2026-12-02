import { test, expect } from "@playwright/test";
import { BUYER_URL, contextWithSession, freshAccount, service, sql, stack, watchErrors } from "./stack";
import { createClient } from "@supabase/supabase-js";

/**
 * Sample sellers take chats, calls and requests (2026-12-02, migration 20261202130000): no popup says they don't.
 * Reviews of them stay refused. Needs the local sample sellers (scripts/samples/seed-sample-listings.sql).
 */
const sample = () => {
  const [product, vendor] = sql(`select p.id || '|' || p.vendor_id from public.products p
    join admin.sample_vendors s on s.vendor_id = p.vendor_id where p.status = 'live' order by p.id limit 1`).split("|");
  return { product, vendor };
};

const asUser = (token: string) =>
  createClient(stack().API, stack().ANON, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } });

test("a buyer can chat with and send a request to a sample seller, but not review it", async () => {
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
  expect(review.error?.code).toBe("42501");

  await service().from("conversations").delete().eq("id", conv.data!.id);
  await service().from("rfqs").delete().eq("id", rfq.data!.id);
});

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
