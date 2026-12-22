/**
 * Shared helpers for the local-stack specs (plan P7). Everything here refuses to run unless
 * the Supabase API is on this machine: these specs write freely, so they must never reach
 * production.
 *
 * The stack's keys and the test accounts come from the JSON file that
 * scripts/local-stack/bootstrap.mjs writes (LOCAL_STACK_ENV, default
 * .claude/tmp/local-stack-env.json).
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import type { Browser, BrowserContext, Page } from "@playwright/test";

export interface LocalStack {
  API: string;
  ANON: string;
  SERVICE: string;
  PASSWORD: string;
  ids: Record<string, string>;
  accounts: { key: string; email: string; name: string }[];
}

let cached: LocalStack | null = null;
export function stack(): LocalStack {
  if (cached) return cached;
  const file = process.env.LOCAL_STACK_ENV ?? ".claude/tmp/local-stack-env.json";
  const s = JSON.parse(readFileSync(file, "utf8")) as LocalStack;
  assertLocal(s.API);
  cached = s;
  return s;
}

export function assertLocal(url: string): void {
  const host = new URL(url).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") {
    throw new Error(`Refusing to run: ${url} is not a local Supabase stack.`);
  }
}

export const BUYER_URL = process.env.LOCAL_BUYER_URL ?? "http://localhost:8090";
export const ADMIN_URL = process.env.LOCAL_ADMIN_URL ?? "http://localhost:5184";

export function email(key: string): string {
  const a = stack().accounts.find((x) => x.key === key);
  if (!a) throw new Error(`no local account "${key}"`);
  return a.email;
}

/** Service-role client for setup and checks. Local only. */
export function service(): SupabaseClient {
  const s = stack();
  return createClient(s.API, s.SERVICE, { auth: { persistSession: false } });
}

const sessions = new Map<string, Session>();
export async function sessionFor(key: string): Promise<Session> {
  const hit = sessions.get(key);
  if (hit && (hit.expires_at ?? 0) * 1000 > Date.now() + 60_000) return hit;
  const s = stack();
  const db = createClient(s.API, s.ANON, { auth: { persistSession: false } });
  const { data, error } = await db.auth.signInWithPassword({ email: email(key), password: s.PASSWORD });
  if (error || !data.session) throw new Error(`${key}: ${error?.message ?? "no session"}`);
  sessions.set(key, data.session);
  return data.session;
}

/** A client signed in as one of the local accounts. */
export async function clientAs(key: string): Promise<SupabaseClient> {
  const s = stack();
  const session = await sessionFor(key);
  const db = createClient(s.API, s.ANON, { auth: { persistSession: false } });
  await db.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
  return db;
}

const storageKey = () => `sb-${new URL(stack().API).hostname.split(".")[0]}-auth-token`;

/** A browser context already signed in as `key` (the session goes into localStorage). */
export async function signedInContext(browser: Browser, key: string, viewport = { width: 390, height: 900 }): Promise<BrowserContext> {
  const session = await sessionFor(key);
  const ctx = await browser.newContext({ viewport });
  await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [storageKey(), JSON.stringify(session)]);
  return ctx;
}

/**
 * A brand-new account for one spec run, so a flow that changes an account for good
 * (registering as a seller, buying a plan) starts clean every time. Local only.
 * `seller: true` also gives it a vendor profile, as a finished registration would.
 * `onboarded: false` leaves sign-up unfinished. An onboarded account has accepted the current Terms too
 * (accept_buyer_terms' record), unless `terms: false`: an account onboarded before Terms were recorded.
 */
export async function freshAccount(
  prefix: string,
  { seller = false, onboarded = true, terms = true }: { seller?: boolean; onboarded?: boolean; terms?: boolean } = {},
): Promise<{ id: string; email: string; session: Session }> {
  const s = stack();
  const email = `${prefix}-${Date.now().toString(36)}@cosora.test`;
  const { data, error } = await service().auth.admin.createUser({
    email, password: s.PASSWORD, email_confirm: true,
    user_metadata: { active_role: seller ? "seller" : "buyer", full_name: `${prefix} test` },
  });
  if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
  const id = data.user.id;
  if (onboarded) {
    sql(`update public.profiles set onboarded = true where id = '${id}';`);
    if (terms) {
      sql(`update public.profiles set terms_version = public.buyer_terms_version(), terms_accepted_at = now() where id = '${id}';
           insert into public.terms_acceptances (profile_id, terms_version, source) values ('${id}', public.buyer_terms_version(), 'signup');`);
    }
  }
  if (seller) {
    sql(`insert into public.vendor_profiles (id, brand_name, city, country, business_type, onboarding_complete)
         values ('${id}', '${prefix} Textiles', 'Surat', 'India', 'Manufacturer', true) on conflict (id) do nothing;`);
  }
  const anon = createClient(s.API, s.ANON, { auth: { persistSession: false } });
  const signedIn = await anon.auth.signInWithPassword({ email, password: s.PASSWORD });
  if (signedIn.error || !signedIn.data.session) throw new Error(`${email}: ${signedIn.error?.message}`);
  return { id, email, session: signedIn.data.session };
}

/**
 * Put an account on, or take it off, a feature switch's list (subscriptions P0). Plan
 * checkouts are closed unless `subscription_checkout` is on for the account, so a spec
 * that buys a plan lists its fresh seller first.
 */
export function allowFeature(key: string, id: string): void {
  sql(`update public.feature_flags set allow_profile_ids = array(select distinct unnest(allow_profile_ids || '{${id}}'::uuid[]))
        where key = '${key}';`);
}
export function disallowFeature(key: string, id: string): void {
  sql(`update public.feature_flags set allow_profile_ids = array_remove(allow_profile_ids, '${id}'::uuid) where key = '${key}';`);
}

/**
 * Every feature switch off for one spec file, and back as it was after (2026-12-18, subscription pass T-2).
 *
 * The per-phase specs (subscriptions-p0…p13, plans-and-refunds) test a switch the way it was built: on for the accounts
 * on its list, off for everyone else, with the seller-registration gate off. Production has every switch on, and so does
 * a stack another run has set like it; there those specs failed on what they were never testing ("open for everyone",
 * "Finish your seller registration first"). They call this in beforeAll and restoreSwitches() in afterAll. What a seller
 * on each plan gets with production's switches is tests/local/subscription-pass-2026-12-18.spec.ts.
 *
 * The switches' state is kept in a file beside the stack's keys, so a worker restarted after a failed test restores the
 * state from before the spec, not the "all off" it found. It flips the switches for everyone on the stack: another run
 * using the stack at the same time sees them off.
 */
function switchesFile(): string {
  return join(dirname(process.env.LOCAL_STACK_ENV ?? ".claude/tmp/local-stack-env.json"), "switches-before-spec.json");
}
export function switchesOff(): void {
  const file = switchesFile();
  if (!existsSync(file)) {
    writeFileSync(file, sql(`select coalesce(json_agg(json_build_object('k', key, 'e', enabled)), '[]') from public.feature_flags`));
  }
  sql(`update public.feature_flags set enabled = false where enabled`);
}
export function restoreSwitches(): void {
  const file = switchesFile();
  if (!existsSync(file)) return;
  const rows = JSON.parse(readFileSync(file, "utf8")) as { k: string; e: boolean }[];
  for (const r of rows) sql(`update public.feature_flags set enabled = ${r.e} where key = '${r.k.replace(/'/g, "''")}'`);
  rmSync(file);
}

/**
 * The dummy sign-in code (otp-dev-verify) for a spec that signs in through the phone screens. The stack's own edge
 * runtime has a fixed function list, so the function is served by `f3_edge_runtime` on :8099 (copy
 * supabase/functions/otp-dev-verify into the stack's functions folder first: scripts/local-stack/README.md).
 */
export async function routeDummyOtp(ctx: BrowserContext): Promise<void> {
  const target = process.env.LOCAL_OTP_URL ?? "http://localhost:8099/otp-dev-verify";
  await ctx.route("**/functions/v1/otp-dev-verify", async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
          "access-control-allow-methods": "POST, OPTIONS",
        },
      });
      return;
    }
    const res = await route.fetch({ url: target });
    await route.fulfill({ response: res, headers: { ...res.headers(), "access-control-allow-origin": "*" } });
  });
}

/** A browser context signed in with a session from freshAccount(). */
export async function contextWithSession(browser: Browser, session: Session, viewport = { width: 390, height: 900 }, phone = false): Promise<BrowserContext> {
  // `phone`: a touch screen, so `pointer: coarse` rules apply as they do on a handset.
  const ctx = await browser.newContext({ viewport, ...(phone ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [storageKey(), JSON.stringify(session)]);
  return ctx;
}

/** Collect page errors so a spec can assert the page ran clean. */
export function watchErrors(page: Page): string[] {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`pageerror ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource|favicon/.test(m.text())) problems.push(`console ${m.text().slice(0, 200)}`);
  });
  return problems;
}

/** Run SQL as postgres inside the local database container; returns the unaligned output. */
export function sql(query: string): string {
  assertLocal(stack().API);
  const container = process.env.LOCAL_DB_CONTAINER ?? "supabase_db_localstack";
  return execFileSync("docker", ["exec", "-i", container, "psql", "-U", "postgres", "-At", "-v", "ON_ERROR_STOP=1"], {
    input: query,
    encoding: "utf8",
  }).trim();
}

/**
 * Support's rollout, with the test list the specs assume: local-buyer and local-vendor
 * on it, everyone else off it (the role simulation empties the list when it runs).
 */
export function setRollout(rollout: "off" | "staff" | "all"): void {
  const { ids } = stack();
  sql(`update public.support_settings set rollout = '${rollout}',
         test_profile_ids = array['${ids.buyer}', '${ids.vendor}']::uuid[];`);
}

/** Support hours open all week, so a spec isn't at the mercy of the clock. */
export function openAllHours(): void {
  sql(`update public.support_hours set is_open = true, open_time = '00:00', close_time = '23:59';`);
}

export function restoreHours(): void {
  sql(`update public.support_hours set is_open = weekday between 1 and 5,
         open_time = case when weekday between 1 and 5 then time '10:00' end,
         close_time = case when weekday between 1 and 5 then time '19:00' end;`);
}

/** Remove every support request a spec's account created (local only; the append-only guard is bypassed on purpose).
    Other people's stay: hand-made test data is kept (2026-12-22, it used to empty the table). */
export function clearSupport(): void {
  sql(`set cosora.support_scrub = 'on';
       set storage.allow_delete_query = 'true';
       delete from public.support_tickets t where not exists (
         select 1 from auth.users u where u.id = t.requester_id and coalesce(u.email, '') not like '%@cosora.test');
       delete from admin.fraud_findings;
       delete from storage.objects where bucket_id = 'support-attachments'
         and split_part(name, '/', 1) not in (select id::text from public.support_tickets);`);
}

// ── The listing form's closed sections and its one-line multi-choices (2026-12-20) ──

/** Opens every closed section ("Specifications", "Description"…) of the listing form or registration's first product. */
export async function openSections(page: Page): Promise<void> {
  const closed = page.locator('section > h3 > button[aria-expanded="false"]');
  await page.locator("section > h3 > button[aria-expanded]").first().waitFor({ timeout: 30_000 });
  while (await closed.count()) await closed.first().click();
}

/** One of those sections by its title. */
export const formSection = (page: Page, title: RegExp | string) =>
  page.locator("section").filter({ has: page.getByRole("heading", { name: title }) }).first();

/** Picks answers of a question that takes several: opens its dropdown, ticks them, closes it. */
export async function pickMulti(page: Page, id: string, options: readonly string[]): Promise<void> {
  await page.locator(`#${id}`).click();
  for (const o of options) await page.getByRole("checkbox", { name: o, exact: true }).click();
  await page.keyboard.press("Escape");
}
