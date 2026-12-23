/**
 * A seller's new business name waits for Cosora, and the old one stays live until it is approved (Mitra, 2026-12-23;
 * migrations 20261223160000 and 20261223170000). Every step goes through the API signed in as that person: the first
 * draft was "tested" as a database superuser, which hid that a real admin's approval changed nothing.
 */
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test, type Browser } from "@playwright/test";
import { ADMIN_URL, BUYER_URL, clientAs, freshAccount, service, signedInContext, sql, stack, watchErrors } from "./stack";

const stamp = Date.now().toString(36);
type Account = Awaited<ReturnType<typeof freshAccount>>;
const made: string[] = [];

async function seller(prefix: string, opts: Parameters<typeof freshAccount>[1] = { seller: true }): Promise<{ a: Account; db: SupabaseClient }> {
  const a = await freshAccount(`bn-${prefix}`, opts);
  made.push(a.id);
  const db = createClient(stack().API, stack().ANON, { auth: { persistSession: false } });
  await db.auth.setSession({ access_token: a.session.access_token, refresh_token: a.session.refresh_token });
  return { a, db };
}
const liveName = (id: string) => sql(`select brand_name from public.vendor_profiles where id = '${id}'`);
const pendingId = (id: string) => sql(`select id from admin.brand_name_requests where vendor_id = '${id}' and status = 'pending'`);

async function pageAs(browser: Browser, a: Account, viewport = { width: 390, height: 844 }) {
  const ctx = await browser.newContext({ viewport });
  const key = `sb-${new URL(stack().API).hostname.split(".")[0]}-auth-token`;
  await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [key, JSON.stringify(a.session)]);
  return ctx.newPage();
}

test.afterAll(() => {
  if (!made.length) return;
  const ids = made.map((i) => `'${i}'`).join(",");
  sql(`delete from admin.review_reports where reporter_id in (${ids});
       delete from admin.bunny_upload_slots where vendor_id in (${ids});
       delete from public.vendor_contracts where vendor_id in (${ids});
       delete from auth.users where id in (${ids});`);
});

test("the live name moves only when staff approve the request they read", async () => {
  const { a, db } = await seller("api");
  const old = liveName(a.id);

  const direct = await db.from("vendor_profiles").update({ brand_name: "Straight In" }).eq("id", a.id);
  expect(direct.error?.message).toContain("changes once Cosora approves");
  expect((await db.from("vendor_profiles").update({ brand_name: null }).eq("id", a.id)).error?.code).toBe("42501");
  // Anything else on the profile still saves.
  expect((await db.from("vendor_profiles").update({ about: "We weave." }).eq("id", a.id)).error).toBeNull();

  expect((await db.rpc("request_brand_name_change", { p_name: " x " })).error?.message).toContain("2 to 120");
  expect((await db.rpc("request_brand_name_change", { p_name: old })).error?.message).toContain("already your business name");
  const asked = await db.rpc("request_brand_name_change", { p_name: `  First   Pick ${stamp} ` });
  expect(asked.data).toMatchObject({ status: "pending", new_name: `First Pick ${stamp}` });
  const first = pendingId(a.id);
  expect(liveName(a.id)).toBe(old);

  // Another name replaces the waiting one and takes a new id; the same name again keeps its place.
  await db.rpc("request_brand_name_change", { p_name: `Second Pick ${stamp}` });
  const second = pendingId(a.id);
  expect(second).not.toBe(first);
  await db.rpc("request_brand_name_change", { p_name: `Second Pick ${stamp}` });
  expect(pendingId(a.id)).toBe(second);

  // Nobody but staff sees or decides.
  const buyer = await clientAs("buyer");
  const moderator = await clientAs("moderator");
  for (const who of [db, buyer, moderator]) {
    expect((await who.rpc("admin_brand_name_queue", {})).error?.code).toBe("42501");
    expect((await who.rpc("admin_brand_name_decide", { p_request: second, p_approve: true })).error?.code).toBe("42501");
  }
  expect((await buyer.rpc("my_brand_name_request")).data).toBeNull();
  const visitor = createClient(stack().API, stack().ANON, { auth: { persistSession: false } });
  expect((await visitor.rpc("request_brand_name_change", { p_name: "Nobody" })).error).not.toBeNull();

  const admin = await clientAs("admin");
  const queue = await admin.rpc("admin_brand_name_queue", { p_limit: 100 });
  expect(queue.data.find((r: { id: string }) => r.id === second)).toMatchObject({ live_name: old, new_name: `Second Pick ${stamp}`, same_name: 0 });
  // A screen left open on the first name can't approve the second.
  expect((await admin.rpc("admin_brand_name_decide", { p_request: first, p_approve: true })).error?.message).toBe("not_pending");
  expect(liveName(a.id)).toBe(old);

  expect((await admin.rpc("admin_brand_name_decide", { p_request: second, p_approve: true })).error).toBeNull();
  expect(liveName(a.id)).toBe(`Second Pick ${stamp}`);
  expect((await buyer.from("vendor_profiles").select("brand_name").eq("id", a.id).single()).data?.brand_name).toBe(`Second Pick ${stamp}`);
  expect(sql(`select kind || '|' || audience from public.notifications where profile_id = '${a.id}' and kind like 'registration_name%'`)).toBe("registration_name_approved|seller");
  expect(sql(`select count(*) from admin.audit_log where target_table = 'public.vendor_profiles' and target_id = '${a.id}' and changes -> 'brand_name' ->> 'to' = 'Second Pick ${stamp}'`)).toBe("1");
  expect((await admin.rpc("admin_brand_name_decide", { p_request: second, p_approve: true })).error?.message).toBe("not_pending");
});

test("a refusal needs a reason, keeps the name and is logged", async () => {
  const { a, db } = await seller("no");
  const old = liveName(a.id);
  await db.rpc("request_brand_name_change", { p_name: "Local Textiles" });
  const support = await clientAs("support");
  const row = ((await support.rpc("admin_brand_name_queue", { p_limit: 100 })).data as { id: string; vendor_id: string; same_name: number }[]).find((r) => r.vendor_id === a.id)!;
  expect(row.same_name).toBeGreaterThan(0); // the stack's own "Local Textiles"
  expect((await support.rpc("admin_brand_name_decide", { p_request: row.id, p_approve: false, p_reason: "  " })).error?.message).toContain("needs a reason");
  expect((await support.rpc("admin_brand_name_decide", { p_request: row.id, p_approve: false, p_reason: "Another seller's name." })).error).toBeNull();
  expect(liveName(a.id)).toBe(old);
  expect((await db.rpc("my_brand_name_request")).data).toMatchObject({ status: "refused", reason: "Another seller's name." });
  expect(sql(`select count(*) from admin.audit_log where target_table = 'admin.brand_name_requests' and target_id = '${row.id}' and reason = 'Another seller''s name.'`)).toBe("1");
});

test("a registration waiting for approval keeps the name that was sent; one not sent yet is free", async () => {
  const { a, db } = await seller("reg");
  sql(`update public.vendor_profiles set onboarding_complete = false where id = '${a.id}'`);
  expect((await db.from("vendor_profiles").update({ brand_name: "Free To Change" }).eq("id", a.id)).error).toBeNull();
  expect(liveName(a.id)).toBe("Free To Change");
  sql(`insert into public.vendor_contracts (vendor_id, signed_name, agreement_version) values ('${a.id}', 'Test', 'test');
       insert into public.vendor_registrations (id, vendor_id, country_code, status, result) values ('${randomUUID()}', '${a.id}', 'AE', 'pending_review', '{}');`);
  expect((await db.from("vendor_profiles").update({ brand_name: "Swapped In Review" }).eq("id", a.id)).error?.code).toBe("42501");
  expect((await db.rpc("request_brand_name_change", { p_name: "Swapped In Review" })).error?.message).toContain("Finish your seller registration");
  expect(liveName(a.id)).toBe("Free To Change");
});

test("a video names only a Bunny id issued to its seller, and an id never changes from a browser", async () => {
  const { a, db } = await seller("vid");
  const other = await seller("vid2");
  const [mine, theirs] = [randomUUID(), randomUUID()];
  sql(`insert into admin.bunny_upload_slots (vendor_id, bunny_video_id) values ('${a.id}', '${mine}'), ('${other.a.id}', '${theirs}');
       insert into public.vendor_contracts (vendor_id, signed_name, agreement_version) values ('${a.id}', 'Test', 'test');`);
  const row = (guid: string, host = "vz-0977f502-156.b-cdn.net") => ({
    vendor_id: a.id, category: "Apparel", provider: "bunny", bunny_video_id: guid, status: "draft",
    video_url: `https://${host}/${guid}/play_480p.mp4`, thumbnail_url: `https://${host}/${guid}/thumbnail.jpg`,
  });
  expect((await db.from("product_videos").insert(row(theirs))).error?.message).toContain("wasn't uploaded from your account");
  expect((await db.from("product_videos").insert(row(mine, "vz-mine.b-cdn.net"))).error?.message).toContain("must be uploaded to Cosora");
  const ok = await db.from("product_videos").insert(row(mine)).select("id").single();
  expect(ok.error).toBeNull();
  expect((await db.from("product_videos").update({ bunny_video_id: theirs }).eq("id", ok.data!.id)).error?.message).toContain("wasn't uploaded from your account");
  expect((await db.from("product_videos").update({ id: randomUUID() }).eq("id", ok.data!.id)).error?.message).toContain("id can't be changed");

  // The reported review: its author can't move it out of reach, so staff's removal removes it.
  const author = await seller("rev", { seller: false });
  const review = await author.db.from("reviews").insert({ vendor_id: a.id, buyer_id: author.a.id, rating: 1, body: "Reported words" }).select("id").single();
  expect(review.error).toBeNull();
  const id = review.data!.id as string;
  expect((await db.rpc("report_review", { p_kind: "store", p_review_id: id, p_reason: sql("select code from admin.review_report_reasons where active limit 1"), p_note: null })).data).toBe("reported");
  expect((await author.db.from("reviews").update({ id: randomUUID() }).eq("id", id)).error?.code).toBe("42501");
  expect((await author.db.from("reviews").update({ body: "Edited words" }).eq("id", id)).error).toBeNull();
  const admin = await clientAs("admin");
  const reports = sql(`select id from admin.review_reports where review_id = '${id}'`).split("\n");
  expect((await admin.rpc("admin_review_report_decide", { p_kind: "store", p_review_id: id, p_action: "remove", p_note: "test", p_report_ids: reports })).error).toBeNull();
  expect((await service().from("reviews").select("id").eq("buyer_id", author.a.id)).data).toEqual([]);
});

test("both screens: ask, wait with the old name, approve; ask again, refuse, withdraw", async ({ browser }) => {
  test.setTimeout(150_000);
  const { a } = await seller("ui");
  const old = liveName(a.id);
  const next = `Surat Loom House ${stamp}`;
  const page = await pageAs(browser, a);
  const errors = watchErrors(page);
  await page.goto(`${BUYER_URL}/business-profile?focus=business-name`);
  const card = page.getByTestId("business-name-card");
  await expect(card).toContainText(old, { timeout: 30_000 });

  const ask = async (name: string) => {
    await card.getByRole("button", { name: "Change business name" }).click();
    const sheet = page.getByRole("dialog", { name: "Change business name" });
    await expect(sheet.getByRole("button", { name: "Send for approval" })).toBeDisabled();
    await sheet.getByLabel("New business name").fill(name);
    await sheet.getByRole("button", { name: "Send for approval" }).click();
    await expect(sheet).toHaveCount(0);
  };
  // Back closes the sheet and stays on the page.
  await card.getByRole("button", { name: "Change business name" }).click();
  await expect(page.getByRole("dialog", { name: "Change business name" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog", { name: "Change business name" })).toHaveCount(0);
  await expect(card).toBeVisible();

  await ask(next);
  await expect(page.getByTestId("business-name-pending")).toContainText(next);
  await page.reload();
  await expect(page.getByTestId("business-name-pending")).toContainText(next, { timeout: 30_000 });
  await expect(page.locator("h1")).toHaveText(old);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("seller-waiting.png") });

  const adminCtx = await signedInContext(browser, "admin", { width: 1280, height: 900 });
  const admin = await adminCtx.newPage();
  await admin.goto(`${ADMIN_URL}/registrations?tab=names`);
  const row = admin.getByTestId("brand-name-row").filter({ hasText: next });
  await expect(row).toContainText(old, { timeout: 30_000 });
  await admin.screenshot({ path: test.info().outputPath("admin-queue.png") });
  await row.getByRole("button", { name: "Approve" }).click();
  await expect(row).toHaveCount(0);
  expect(liveName(a.id)).toBe(next);
  await page.reload();
  await expect(page.locator("h1")).toHaveText(next, { timeout: 30_000 });
  await expect(page.getByTestId("business-name-pending")).toHaveCount(0);

  await ask("Someone Elses Mill");
  await admin.reload();
  const again = admin.getByTestId("brand-name-row").filter({ hasText: "Someone Elses Mill" });
  await again.getByRole("button", { name: "Refuse" }).click();
  await admin.getByRole("textbox").fill("Send us the trademark papers.");
  await admin.getByRole("button", { name: "Refuse the name" }).click();
  await expect(again).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("business-name-refused")).toContainText("Send us the trademark papers.", { timeout: 30_000 });
  await expect(page.locator("h1")).toHaveText(next);
  await page.screenshot({ path: test.info().outputPath("seller-refused.png") });

  await ask("Changed My Mind");
  await page.getByTestId("business-name-pending").getByRole("button", { name: "Withdraw" }).click();
  await expect(page.getByTestId("business-name-pending")).toHaveCount(0);
  expect(pendingId(a.id)).toBe("");
  expect(errors).toEqual([]);
  await adminCtx.close();
});
