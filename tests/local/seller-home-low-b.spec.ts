// Seller Home audit, Low items batch 2 (2026-11-17): end to end on the local stack.
// Plan and record: documentation/seller-home-low-fixes-plan-2026-11-17.md. Database: 20261117140000.

import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { BUYER_URL, contextWithSession, freshAccount, service, sql, stack, watchErrors } from "./stack";

const tag = Date.now().toString(36);
const made: string[] = [];

test.afterEach(() => {
  while (made.length) {
    const id = made.pop()!;
    sql(`delete from public.chat_blocks where blocker_id = '${id}' or blocked_id = '${id}';
         delete from admin.lead_alerts where vendor_id = '${id}' or rfq_id in (select id from public.rfqs where buyer_id = '${id}');
         delete from public.messages where conversation_id in (select id from public.conversations where user_a = '${id}' or user_b = '${id}');
         delete from public.conversations where user_a = '${id}' or user_b = '${id}';
         delete from public.calls where vendor_id = '${id}' or buyer_id = '${id}';
         delete from public.quotes where vendor_id = '${id}';
         delete from public.rfqs where buyer_id = '${id}' or vendor_id = '${id}';
         delete from public.reviews where vendor_id = '${id}' or buyer_id = '${id}';
         delete from admin.ad_review_log where ad_id in (select id from public.advertisements where vendor_id = '${id}');
         set session_replication_role = replica;
         delete from public.advertisements where vendor_id = '${id}';
         set session_replication_role = origin;
         delete from public.products where vendor_id = '${id}';
         delete from public.buyer_profiles where id = '${id}';
         delete from public.vendor_contracts where vendor_id = '${id}';
         delete from public.vendor_profiles where id = '${id}';
         delete from public.profiles where id = '${id}';
         delete from auth.users where id = '${id}';`);
  }
});

async function account(prefix: string, seller = true) {
  const who = await freshAccount(`${prefix}${tag}`, { seller });
  made.push(who.id);
  return who;
}

function clientFor(session: Session | null): SupabaseClient {
  const s = stack();
  return createClient(s.API, s.ANON, {
    auth: { persistSession: false },
    global: session ? { headers: { Authorization: `Bearer ${session.access_token}` } } : undefined,
  });
}

const firstId = (out: string) => out.split("\n").map((l) => l.trim()).find((l) => /^[0-9a-f-]{36}$/.test(l))!;

async function open(browser: Browser, session: Session, path: string): Promise<Page> {
  const ctx = await contextWithSession(browser, session, { width: 1280, height: 1000 });
  const p = await ctx.newPage();
  await p.goto(`${BUYER_URL}${path}`);
  return p;
}

function conversation(a: string, b: string): string {
  return firstId(sql(`insert into public.conversations (user_a, user_b)
    values (least('${a}'::uuid, '${b}'::uuid), greatest('${a}'::uuid, '${b}'::uuid)) returning id`));
}

// ── SH-083, SH-084 ──
test("a direct request and its chat are one touch; a blocked buyer's requirement leaves the alert history", async ({ browser }) => {
  const s = await account("lbrep");
  const b = await account("lbrepb", false);
  // One direct request, and the conversation it opens: one buyer, not a repeat.
  sql(`insert into public.rfqs (buyer_id, vendor_id, title, quantity, status, expires_at)
       values ('${b.id}', '${s.id}', 'LB ${tag} direct', 10, 'active', now() + interval '7 days')`);
  conversation(s.id, b.id);
  const p = await open(browser, s.session, "/analytics");
  const card = p.locator("section", { has: p.getByText("Repeat Buyers", { exact: true }) });
  await expect(card).toContainText("of 1 buyer came back more than once", { timeout: 30_000 });
  await expect(card.getByTestId("repeat-buyers-count")).toHaveText("0");
  await p.context().close();

  // SH-084: an alert about the buyer's open requirement, then a block.
  const rfq = firstId(sql(`insert into public.rfqs (buyer_id, title, quantity, status, expires_at)
       values ('${b.id}', 'LB ${tag} open', 10, 'active', now() + interval '7 days') returning id`));
  sql(`insert into admin.lead_alerts (rfq_id, vendor_id, plan_id, channels) values ('${rfq}', '${s.id}', 'free', '{app}')`);
  const db = clientFor(s.session);
  const titles = async () => ((((await db.rpc("my_lead_alerts")).data as { alerts: { title: string }[] }).alerts) ?? []).map((a) => a.title);
  expect(await titles()).toContain(`LB ${tag} open`);
  sql(`insert into public.chat_blocks (blocker_id, blocked_id) values ('${b.id}', '${s.id}')`);
  expect(await titles()).not.toContain(`LB ${tag} open`);
});

// ── SH-099 ──
test("every ad impression is recorded; the page says only what is true", async ({ browser }) => {
  const s = await account("lbads");
  const ad = firstId(sql(`set session_replication_role = replica;
    insert into public.advertisements (vendor_id, title, placement, status, starts_at, ends_at)
    values ('${s.id}', 'LB ${tag} ad', 'openListing', 'active', now(), now() + interval '7 days') returning id;
    set session_replication_role = origin;`));
  // Impressions are queued and folded in every minute (20261118110000); fold now, then read.
  const impressions = () => Number(sql(`select admin.ad_impressions_fold(); select impressions from public.advertisements where id = '${ad}'`).split("\n").pop());
  const anon = clientFor(null);
  // Every impression is recorded, with no daily cap (Mitra, 2026-11-18): 40 signed-out calls, 10 sessions, one signed in.
  for (let i = 0; i < 40; i++) await anon.rpc("ad_impression", { ad });
  expect(impressions()).toBe(40);
  for (let i = 0; i < 10; i++) await anon.rpc("ad_impression", { ad, p_session: `lb-${tag}-${i}` });
  expect(impressions()).toBe(50);
  await clientFor(s.session).rpc("ad_impression", { ad });
  expect(impressions()).toBe(51);
  // A campaign that isn't running records nothing.
  sql(`set session_replication_role = replica; update public.advertisements set status = 'paused_by_vendor' where id = '${ad}';
       set session_replication_role = origin;`);
  await anon.rpc("ad_impression", { ad });
  expect(impressions()).toBe(51);
  sql(`set session_replication_role = replica; update public.advertisements set status = 'active' where id = '${ad}';
       set session_replication_role = origin;`);

  // The X only on a draft: a submitted campaign has a review history nobody deletes.
  sql(`insert into admin.ad_review_log (ad_id, decision) values ('${ad}', 'submitted')`);
  const p = await open(browser, s.session, "/advertisements");
  const errors = watchErrors(p);
  await expect(p.getByText(`LB ${tag} ad`).first()).toBeVisible({ timeout: 30_000 });
  await expect(p.getByRole("button", { name: "Delete draft" })).toHaveCount(0);
  await expect(p.getByText("Date Range")).toHaveCount(0);
  await expect(p.getByText(/No subscriptions/)).toHaveCount(0);
  await expect(p.getByText(/Automatically finds and updates audiences/)).toHaveCount(0);
  await expect(p.getByText("Leave both empty to show your ad to every buyer.")).toBeVisible();
  expect(errors).toEqual([]);
  await p.context().close();
});

// ── SH-107 ──
test("in a chat the seller sees the buyer's small card, never while blocked; names aren't translated", async ({ browser }) => {
  const s = await account("lbchat");
  const b = await account("lbchatb", false);
  sql(`insert into public.buyer_profiles (id, company, city) values ('${b.id}', 'LB ${tag} Retail', 'Pune')
       on conflict (id) do update set company = excluded.company, city = excluded.city`);
  const conv = conversation(s.id, b.id);
  sql(`insert into public.messages (conversation_id, sender_id, body) values ('${conv}', '${b.id}', 'Hello from LB')`);

  const p = await open(browser, s.session, `/chats/${b.id}`);
  await expect(p.getByText("Hello from LB")).toBeVisible({ timeout: 30_000 });
  await p.getByRole("button", { name: "More", exact: true }).click();
  await p.getByText("View Buyer Profile").click();
  const card = p.getByTestId("buyer-card");
  await expect(card).toContainText(`LB ${tag} Retail`);
  await expect(card).toContainText("Pune");
  await expect(p).toHaveURL(new RegExp(`/chats/${b.id}`));
  await p.context().close();

  // Someone outside the conversation gets nothing; nor does someone who started a chat the buyer never answered
  // (anyone can start one); a block hides it from the seller too.
  const other = await account("lbchato", true);
  expect((await clientFor(other.session).rpc("chat_buyer_card", { p_other: b.id })).data).toEqual([]);
  const oc = conversation(other.id, b.id);
  sql(`insert into public.messages (conversation_id, sender_id, body) values ('${oc}', '${other.id}', 'Hi, who are you?')`);
  expect((await clientFor(other.session).rpc("chat_buyer_card", { p_other: b.id })).data).toEqual([]);
  sql(`insert into public.chat_blocks (blocker_id, blocked_id) values ('${b.id}', '${s.id}')`);
  expect((await clientFor(s.session).rpc("chat_buyer_card", { p_other: b.id })).data).toEqual([]);

  // The inbox keeps names and previews as written.
  sql(`delete from public.chat_blocks where blocker_id = '${b.id}'`);
  const inbox = await open(browser, s.session, "/chat");
  await expect(inbox.locator("[data-no-translate]", { hasText: "Hello from LB" }).first()).toBeAttached({ timeout: 30_000 });
  await inbox.context().close();
});

// ── SH-108, SH-109 ──
test("review stats come from the database, replies have a limit, and both pages have a heading", async ({ browser }) => {
  const s = await account("lbrev");
  const buyers = [await account("lbrev1", false), await account("lbrev2", false), await account("lbrev3", false)];
  [5, 4, 1].forEach((r, i) => sql(`insert into public.reviews (vendor_id, buyer_id, rating, body) values ('${s.id}', '${buyers[i].id}', ${r}, 'LB review ${i}')`));
  const stats = (await clientFor(null).rpc("vendor_review_stats", { p_vendor: s.id })).data as { count: number; avg: number };
  expect(stats.count).toBe(3);
  expect(Number(stats.avg)).toBe(3.3);

  const review = sql(`select id from public.reviews where vendor_id = '${s.id}' limit 1`).trim();
  const db = clientFor(s.session);
  expect((await db.rpc("reply_to_review", { review_id: review, reply: "x".repeat(2001) })).error?.message).toMatch(/2,000/);
  expect((await db.rpc("reply_to_review", { review_id: review, reply: "Thank you" })).error).toBeNull();

  const p = await open(browser, s.session, "/reviews");
  await expect(p.getByRole("heading", { level: 1, name: "Reviews" })).toBeVisible({ timeout: 30_000 });
  await expect(p.getByText("3.3").first()).toBeVisible();
  await p.goto(`${BUYER_URL}/help`);
  await expect(p.getByRole("heading", { level: 1, name: "Help & Support" })).toBeVisible({ timeout: 30_000 });
  await p.context().close();
});

// ── SH-085 ──
test("Quotes prints a price with its paise", async ({ browser }) => {
  const s = await account("lbq");
  const b = await account("lbqb", false);
  const rfq = firstId(sql(`insert into public.rfqs (buyer_id, title, quantity, status, expires_at)
       values ('${b.id}', 'LB ${tag} q', 10, 'active', now() + interval '7 days') returning id`));
  sql(`insert into public.quotes (rfq_id, vendor_id, price_per_unit) values ('${rfq}', '${s.id}', 99.5)`);
  const p = await open(browser, s.session, "/quotes");
  await expect(p.getByText("₹99.50").first()).toBeVisible({ timeout: 30_000 });
  await expect(p.getByText("₹ 99.5")).toHaveCount(0);
  await p.context().close();
});

// ── 2026-10-13 review item 3: reference images are private, and the seller sees them through a signed link ──
test("a direct request's reference image is private and shows for the seller it went to", async ({ browser }) => {
  const s = await account("lbref");
  const b = await account("lbrefb", false);
  const product = firstId(sql(`insert into public.products (vendor_id, name, status, price_value, moq)
      values ('${s.id}', 'LB ${tag} ref listing', 'live', 100, '10') returning id`));
  const buyerDb = clientFor(b.session);
  const path = `${b.id}/rfq/${crypto.randomUUID()}/0.jpg`;
  expect((await buyerDb.storage.from("rfq-attachments").upload(path, Buffer.from([0xff, 0xd8, 0xff, 0xd9]), { contentType: "image/jpeg" })).error).toBeNull();
  sql(`insert into public.rfqs (buyer_id, vendor_id, product_id, title, product_name, quantity, status, expires_at,
         customization_requested, customization_notes, customization_images)
       values ('${b.id}', '${s.id}', '${product}', 'Quote request: LB ${tag}', 'LB ${tag} ref listing', 50, 'active',
         now() + interval '7 days', true, 'Our logo on the chest', array['${path}'])`);
  // Nobody else can read it: the public URL is refused, and another seller can't sign it.
  const other = await account("lbrefo");
  expect((await clientFor(other.session).storage.from("rfq-attachments").createSignedUrl(path, 60)).error).not.toBeNull();
  const pub = await fetch(`${stack().API}/storage/v1/object/public/rfq-attachments/${path}`);
  expect(pub.ok).toBe(false);

  // Direct requests are on Leads since option A (2026-12-23); My quotes lists only the quotes sent.
  const p = await open(browser, s.session, "/leads");
  const img = p.getByRole("img", { name: "Reference 1" }).first();
  await expect(img).toBeVisible({ timeout: 30_000 });
  expect(await img.getAttribute("src")).toContain("/object/sign/rfq-attachments/");
  await p.context().close();
  sql(`delete from public.rfqs where buyer_id = '${b.id}'`);
  await service().storage.from("rfq-attachments").remove([path]);
});

// ── Seller Home audit SH-113: a Video Closeup uploads end to end (the audit couldn't: no encoder) ──
// tests/fixtures/clip-2s.webm is a real 2-second VP8 clip, made with Playwright's own ffmpeg from 48 JPEG frames.
test("a seller uploads a Video Closeup end to end, and it waits for review", async ({ browser }) => {
  const s = await account("lbvid");
  // A registered seller (claude.md: registration + a signed Supplier Agreement), so publishing isn't held.
  sql(`insert into public.vendor_contracts (vendor_id, signed_name, agreement_version) values ('${s.id}', 'LB owner', '2026-09-v1')`);
  const product = firstId(sql(`insert into public.products (vendor_id, name, status, price_value, moq)
      values ('${s.id}', 'LB ${tag} video listing', 'live', 100, '10') returning id`));
  const p = await open(browser, s.session, "/upload-video");
  // bunny-upload-url runs in the edge runtime on :8099 (the stack's own serves a fixed list); with no Bunny keys it
  // answers not_configured and the clip goes to Supabase Storage, as on production today.
  await p.context().route(/\/functions\/v1\/bunny-upload-url$/, async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*",
        "access-control-allow-headers": "authorization, x-client-info, apikey, content-type", "access-control-allow-methods": "POST, OPTIONS" } });
      return;
    }
    const res = await route.fetch({ url: `${process.env.LOCAL_EDGE_URL ?? "http://localhost:8099"}/bunny-upload-url` });
    await route.fulfill({ response: res, headers: { ...res.headers(), "access-control-allow-origin": "*" } });
  });
  await p.reload();
  const errors = watchErrors(p);
  await p.locator('input[type="file"][accept="video/mp4,video/webm"]').setInputFiles("tests/fixtures/clip-2s.webm");
  await p.getByPlaceholder(/Describe your product video closeup/).fill(`LB ${tag} close look at the weave`);
  await p.getByRole("button", { name: /Select a product/ }).click();
  await p.getByText(`LB ${tag} video listing`).last().click();
  await p.getByRole("button", { name: /Publish Video Closeup/ }).click();
  await expect.poll(() => sql(`select status || '|' || coalesce(product_id::text, '') from public.product_videos where vendor_id = '${s.id}'`),
    { timeout: 60_000 }).toBe(`under_review|${product}`);
  const url = sql(`select video_url from public.product_videos where vendor_id = '${s.id}'`).trim();
  const objects = sql(`select count(*) from storage.objects where bucket_id = 'product-videos' and name like '${s.id}/%'`);
  expect(Number(objects)).toBeGreaterThan(0);
  expect((await fetch(url)).ok).toBe(true);
  expect(errors).toEqual([]);
  await p.context().close();
  const files = sql(`select name from storage.objects where bucket_id = 'product-videos' and name like '${s.id}/%'`).split("\n").map((l) => l.trim()).filter(Boolean);
  if (files.length) await service().storage.from("product-videos").remove(files);
  sql(`delete from public.product_videos where vendor_id = '${s.id}'`);
});
