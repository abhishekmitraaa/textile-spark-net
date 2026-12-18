/**
 * Fixtures for the seller-side feature test (documentation/vendor-feature-test-2026-12-12.md).
 *
 * Every account is vft-*@cosora.test; scripts/vendor-feature-test/cleanup.sql removes them and what they own. The
 * feature switches are set to production's values for the run (all on but bulk_import and careers_page) and put
 * back to what they were afterwards, so a page behaves as it does on cosora.in.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import type { Session } from "@supabase/supabase-js";
import { BUYER_URL, freshAccount, service, sql, stack } from "./stack";
import { DESKTOP, PHONE, probe, type ProbeIssue } from "./vendor-ui-probe";

export type Who = { id: string; email: string; session: Session };
export type Plan = "free" | "basic" | "silver" | "gold" | "vip";

// Ads taking turns and the cap per place (2026-12-18) wait for their release; the ads specs turn them on themselves.
// ad_personalised ships on, but does nothing while ad_rotation is off.
const PROD_OFF = new Set(["bulk_import", "careers_page", "ad_rotation", "ad_place_cap"]);
let savedFlags: string | null = null;

export function flagsLikeProduction(): void {
  if (savedFlags === null) savedFlags = sql(`select coalesce(json_agg(json_build_object('k', key, 'e', enabled)), '[]') from public.feature_flags`);
  sql(`update public.feature_flags set enabled = key not in (${[...PROD_OFF].map((k) => `'${k}'`).join(",")}) where true`);
}
export function restoreFlags(): void {
  if (savedFlags === null) return;
  const rows = JSON.parse(savedFlags) as { k: string; e: boolean }[];
  for (const r of rows) sql(`update public.feature_flags set enabled = ${r.e} where key = '${r.k}'`);
  savedFlags = null;
}

export function cleanup(): void {
  sql(readFileSync("scripts/vendor-feature-test/cleanup.sql", "utf8"));
}

/** A registered seller (signed Supplier Agreement), optionally on a paid plan, with an approved PAN when asked. */
export async function seller(tag: string, plan: Plan = "free", opts: { pan?: boolean; cycle?: "monthly" | "yearly" } = {}): Promise<Who> {
  const s = await freshAccount(`vft-${tag}`, { seller: true });
  sql(`update public.vendor_profiles set state = 'Gujarat', owner_name = 'Vft ${tag}', business_type = 'Manufacturer',
         about = 'We weave cotton and linen fabric in Surat.' where id = '${s.id}';
       insert into public.vendor_contracts (vendor_id, signed_name, agreement_version) values ('${s.id}', 'Vft ${tag}', 'v1');`);
  if (plan !== "free") {
    const days = opts.cycle === "yearly" ? 365 : 30;
    sql(`insert into public.vendor_subscriptions (vendor_id, plan_id, billing_cycle, status, current_period_start, current_period_end)
         values ('${s.id}', '${plan}', '${opts.cycle ?? "monthly"}', 'active', now() - interval '2 days', now() + interval '${days - 2} days');`);
  }
  if (opts.pan) {
    // The review columns are the admin's (vendor_documents_guard_review forces an insert unreviewed), so the
    // approval is set after, as a reviewer's decision would.
    sql(`insert into public.vendor_documents (vendor_id, doc_type, file_url) values ('${s.id}', 'pan', '${s.id}/kyc/pan.jpg');
         set session_replication_role = replica;
         update public.vendor_documents set verified = true, reviewed_at = now() where vendor_id = '${s.id}' and doc_type = 'pan';
         set session_replication_role = origin;`);
  }
  return s;
}

export function category(): { id: string; name: string } {
  const [id, name] = sql(`select id, name from public.categories where parent_id is not null order by name limit 1`).split("\n")[0].split("|");
  return { id, name };
}

const photoUrls = new Map<string, string[]>();
/** Real fabric photos from the app's own tiles, put in the seller's own Storage folder (a listing's photo must be). */
export async function photos(vendor: string): Promise<string[]> {
  if (photoUrls.has(vendor)) return photoUrls.get(vendor)!;
  const s = stack();
  const out: string[] = [];
  for (const f of readdirSync("src/assets/categories/tiles/raw-materials").filter((n) => n.endsWith(".jpg")).slice(0, 4)) {
    const path = `${vendor}/vft/${f}`;
    await service().storage.from("product-images").upload(path, readFileSync(`src/assets/categories/tiles/raw-materials/${f}`), { contentType: "image/jpeg", upsert: true });
    out.push(`${s.API}/storage/v1/object/public/product-images/${path}`);
  }
  photoUrls.set(vendor, out);
  return out;
}

export async function liveProduct(vendor: string, name: string, extra: { status?: string; price?: number } = {}): Promise<string> {
  const cat = category();
  const id = sql(`insert into public.products (vendor_id, name, status, price_value, moq, unit, category_id, description)
              values ('${vendor}', '${name.replace(/'/g, "''")}', '${extra.status ?? "live"}', ${extra.price ?? 450}, '50', 'metre',
                      '${cat.id}', 'Woven in Surat. Width 58 inches.') returning id`).split("\n")[0].trim();
  const urls = await photos(vendor);
  sql(`insert into public.product_images (product_id, url, position) values ('${id}', '${urls[Math.abs(hash(name)) % urls.length]}', 0)`);
  return id;
}
const hash = (t: string) => [...t].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0);

export async function sellerContext(browser: Browser, who: Who, phone: boolean): Promise<BrowserContext> {
  const ctx = await browser.newContext(phone ? PHONE : DESKTOP);
  const ref = "127";
  await ctx.addInitScript(([key, value]) => {
    window.localStorage.setItem(key, value);
  }, [`sb-${ref}-auth-token`, JSON.stringify(who.session)]);
  return ctx;
}

const SHOTS = process.env.VFT_SHOTS ?? "../../.claude/tmp/vft-shots";
mkdirSync(SHOTS, { recursive: true });

/** Opens a page, waits for it to settle, screenshots it and returns what the probe found. */
export async function look(page: Page, path: string, name: string, phone: boolean, ready?: (p: Page) => Promise<unknown>): Promise<ProbeIssue[]> {
  await page.goto(`${BUYER_URL}${path}`);
  await page.waitForLoadState("networkidle").catch(() => {});
  if (ready) await ready(page);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/${name}-${phone ? "phone" : "desktop"}.png`, fullPage: true });
  const issues = await probe(page, { touch: phone });
  writeFileSync(`${SHOTS}/${name}-${phone ? "phone" : "desktop"}.json`, JSON.stringify(issues, null, 1));
  return issues;
}

export function watch(page: Page): string[] {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/favicon|Failed to load resource|ERR_|net::/.test(m.text())) errs.push(`console: ${m.text().slice(0, 200)}`); });
  return errs;
}
