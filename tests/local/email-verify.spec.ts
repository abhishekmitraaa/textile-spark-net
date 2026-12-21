/**
 * Email verification by code (2026-12-21; documentation/email-verification-design-2026-12-21.md).
 *
 * The Verify button beside an email field, the code box below it, ✓ Verified, and Seller Home's reminder, on the local
 * stack. The email-verify function runs on f3_edge_runtime (:8099); its RESEND_API_URL is a stub this spec serves on
 * :8787, which is where the codes are read from. Each test uses its own fresh account on the switch's list, so the
 * switch stays off for everyone else on the stack.
 *
 *   LOCAL_BUYER_URL=http://127.0.0.1:8095 npx playwright test -c playwright.local.config.ts tests/local/email-verify.spec.ts
 */
import { test, expect, type Browser, type BrowserContext } from "@playwright/test";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { BUYER_URL, allowFeature, contextWithSession, freshAccount, sql } from "./stack";

const mails: { to: string[]; subject: string; text: string }[] = [];
let stub: http.Server;
const made: string[] = [];
let emailLiveBefore = "";

function findUp(rel: string): string {
  for (let d = process.cwd(); ; d = path.dirname(d)) {
    const p = path.join(d, rel);
    if (fs.existsSync(p)) return p;
    if (path.dirname(d) === d) throw new Error(`not found: ${rel}`);
  }
}

test.beforeAll(async () => {
  stub = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (req.method === "POST" && req.url === "/emails") {
        mails.push(JSON.parse(body));
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ id: `stub-${mails.length}` }));
      } else { res.writeHead(404); res.end(); }
    });
  });
  await new Promise<void>((r) => stub.listen(8787, "0.0.0.0", () => r()));
  // This branch's function and helpers, into the folder f3_edge_runtime serves.
  const functions = findUp(".claude/tmp/localstack/supabase/functions");
  for (const name of ["email-verify", "_shared"]) {
    fs.cpSync(path.join("supabase/functions", name), path.join(functions, name), { recursive: true });
  }
  // Cosora can send email (the dispatcher's last report), as on production since 2026-12-21.
  emailLiveBefore = sql(`select configured::text from admin.notification_dispatcher_state`);
  sql(`update admin.notification_dispatcher_state set configured = configured || '{"email": true}'::jsonb where id`);
});

test.afterAll(async () => {
  if (emailLiveBefore) sql(`update admin.notification_dispatcher_state set configured = '${emailLiveBefore}'::jsonb where id`);
  for (const id of made) {
    sql(`update public.feature_flags set allow_profile_ids = array_remove(allow_profile_ids, '${id}'::uuid) where key = 'email_verification';
         delete from admin.email_codes where profile_id = '${id}';
         delete from public.verified_emails where profile_id = '${id}';
         delete from public.seller_registration_drafts where vendor_id = '${id}';
         delete from public.vendor_registrations where vendor_id = '${id}';
         delete from public.vendor_profiles where id = '${id}';
         delete from public.profiles where id = '${id}';
         delete from auth.users where id = '${id}';`);
  }
  await new Promise<void>((r) => stub.close(() => r()));
});

/** The browser's call to email-verify goes to f3_edge_runtime (the stack's own runtime has a fixed function list). */
async function routeEmailVerify(ctx: BrowserContext): Promise<void> {
  await ctx.route("**/functions/v1/email-verify", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
        "access-control-allow-methods": "POST, OPTIONS",
      } });
      return;
    }
    const res = await route.fetch({ url: process.env.LOCAL_EMAIL_VERIFY_URL ?? "http://127.0.0.1:8099/email-verify" });
    await route.fulfill({ response: res, headers: { ...res.headers(), "access-control-allow-origin": "*" } });
  });
}

async function account(prefix: string, opts: { seller?: boolean; on?: boolean } = {}) {
  const who = await freshAccount(prefix, { seller: opts.seller });
  made.push(who.id);
  if (opts.on !== false) allowFeature("email_verification", who.id);
  if (opts.seller) sql(`insert into public.vendor_registrations (id, vendor_id, country_code, status) values (gen_random_uuid(), '${who.id}', 'IN', 'registered');`);
  return who;
}

async function open(browser: Browser, session: Parameters<typeof contextWithSession>[1], url: string, viewport = { width: 390, height: 900 }) {
  const ctx = await contextWithSession(browser, session, viewport);
  await routeEmailVerify(ctx);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}${url}`);
  return page;
}

/** The latest code mailed to an address. */
async function codeFor(address: string): Promise<string> {
  await expect.poll(() => mails.filter((m) => m.to?.[0] === address).length, { timeout: 15_000 }).toBeGreaterThan(0);
  const m = mails.filter((x) => x.to?.[0] === address).at(-1)!;
  return m.text.match(/\b(\d{6})\b/)![1];
}

test("buyer Edit Profile: the sign-in email is verified; a new one is verified with its code; editing un-verifies it", async ({ browser }) => {
  const who = await account("ev-buyer");
  sql(`update public.profiles set email = '${who.email}' where id = '${who.id}'`);
  const page = await open(browser, who.session, "/profile/edit");
  const box = page.getByTestId("email-verify");
  const field = page.locator("#pe-email");

  // The confirmed sign-in email needs no code.
  await expect(field).toHaveValue(who.email);
  await expect(box.getByTestId("email-verified")).toBeVisible();

  const address = `ev-${Date.now().toString(36)}@shop.test`;
  await field.fill(` ${address.toUpperCase()} `);
  await expect(box.getByTestId("email-verified")).toHaveCount(0);
  await box.getByRole("button", { name: "Verify" }).click();
  await expect(box.getByText("We've sent a 6-digit code to")).toBeVisible();
  const code = await codeFor(address);
  if (process.env.EV_SHOTS) await box.screenshot({ path: `${process.env.EV_SHOTS}/buyer-code-box.png` });

  const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, "0");
  await box.getByLabel("6-digit code").fill(wrong);
  await box.getByRole("button", { name: "Confirm" }).click();
  await expect(box.getByRole("alert")).toContainText("That code isn't right");
  await expect(box.getByRole("alert")).toContainText("4");
  if (process.env.EV_SHOTS) await box.screenshot({ path: `${process.env.EV_SHOTS}/buyer-wrong-code.png` });

  await box.getByLabel("6-digit code").fill(code);
  await box.getByRole("button", { name: "Confirm" }).click();
  await expect(box.getByTestId("email-verified")).toBeVisible();
  await expect(box.getByLabel("6-digit code")).toHaveCount(0);
  if (process.env.EV_SHOTS) await page.screenshot({ path: `${process.env.EV_SHOTS}/buyer-verified.png` });

  // Saving is never held up by the field.
  await expect(page.getByRole("button", { name: /^Save/ }).first()).toBeEnabled();

  // Another address: not verified, and the button is back.
  await field.fill(`x${address}`);
  await expect(box.getByTestId("email-verified")).toHaveCount(0);
  await expect(box.getByRole("button", { name: "Verify" })).toBeEnabled();
  // Back to the verified one: ✓ again, no code needed.
  await field.fill(address);
  await expect(box.getByTestId("email-verified")).toBeVisible();

  const n = sql(`select count(*) from public.verified_emails where profile_id = '${who.id}' and email = '${address}'`);
  expect(n).toBe("1");
});

test("seller: Seller Home asks to verify the business email, Contact Details verifies it, the reminder goes (laptop)", async ({ browser }) => {
  const who = await account("ev-seller", { seller: true });
  const address = `owner-${Date.now().toString(36)}@biz.test`;
  sql(`update public.vendor_profiles set owner_email = '${address}' where id = '${who.id}'`);
  const page = await open(browser, who.session, "/seller-home", { width: 1280, height: 900 });

  const alert = page.getByTestId("email-unverified");
  await expect(alert).toContainText("Verify your email to get emails from Cosora");
  await expect(alert).toContainText(address);
  if (process.env.EV_SHOTS) await alert.screenshot({ path: `${process.env.EV_SHOTS}/seller-home-alert.png` });
  await alert.getByRole("link", { name: "Verify email" }).click();

  await expect(page).toHaveURL(/\/business-profile\?focus=contact/);
  const box = page.getByTestId("email-verify");
  await expect(box).toBeVisible();
  await box.getByRole("button", { name: "Verify" }).click();
  const code = await codeFor(address);
  await box.getByLabel("6-digit code").fill(code);
  await box.getByRole("button", { name: "Confirm" }).click();
  await expect(box.getByTestId("email-verified")).toBeVisible();

  await page.goto(`${BUYER_URL}/seller-home`);
  await expect(page.getByTestId("documents-missing").or(page.getByText("Analysis")).first()).toBeVisible();
  await expect(page.getByTestId("email-unverified")).toHaveCount(0);
  // Cosora now emails the business address.
  expect(sql(`select admin.contact_address('${who.id}', 'email')`)).toBe(address);
});

test("seller registration: the owner email has its Verify button; the code box opens below it (phone)", async ({ browser }) => {
  const who = await account("ev-reg");
  // A registration left at the owner step (seller_registration_drafts): the form opens there.
  sql(`insert into public.seller_registration_drafts (vendor_id, step, answers) values ('${who.id}', 4, '{}'::jsonb)
       on conflict (vendor_id) do update set step = 4, answers = '{}'::jsonb`);
  const page = await open(browser, who.session, "/onboarding");
  await expect(page.getByRole("heading", { name: "Owner details" })).toBeVisible({ timeout: 30_000 });
  const email = page.locator('input[type="email"]').first();
  const address = `reg-${Date.now().toString(36)}@biz.test`;
  await email.fill(address);
  const box = page.getByTestId("email-verify");
  await box.getByRole("button", { name: "Verify" }).click();
  await expect(box.getByText("We've sent a 6-digit code to")).toBeVisible();
  // The code box sits right below the field.
  const fieldBox = await email.boundingBox();
  const codeBox = await box.getByLabel("6-digit code").boundingBox();
  expect(codeBox!.y).toBeGreaterThan(fieldBox!.y + fieldBox!.height - 1);
  expect(codeBox!.y - (fieldBox!.y + fieldBox!.height)).toBeLessThan(80);
  if (process.env.EV_SHOTS) await page.screenshot({ path: `${process.env.EV_SHOTS}/registration-owner.png` });
});

test("switch off for the account: a plain field, no Verify button", async ({ browser }) => {
  const who = await account("ev-off", { on: false });
  sql(`update public.profiles set email = 'plain-${Date.now().toString(36)}@shop.test' where id = '${who.id}'`);
  const page = await open(browser, who.session, "/profile/edit");
  await expect(page.locator("#pe-email")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("email-verify")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Verify" })).toHaveCount(0);
});

test("buyer sign-up Account Information: the email has its Verify button and a code verifies it (phone)", async ({ browser }) => {
  const who = await freshAccount("ev-signup", { onboarded: false });
  made.push(who.id);
  allowFeature("email_verification", who.id);
  const page = await open(browser, who.session, "/auth/account-info");
  const field = page.locator("#ai-email");
  await expect(field).toBeVisible({ timeout: 30_000 });
  const address = `signup-${Date.now().toString(36)}@shop.test`;
  await field.fill(address);
  const box = page.getByTestId("email-verify");
  await box.getByRole("button", { name: "Verify" }).click();
  const code = await codeFor(address);
  await box.getByLabel("6-digit code").fill(code);
  await box.getByRole("button", { name: "Confirm" }).click();
  await expect(box.getByTestId("email-verified")).toBeVisible();
});
