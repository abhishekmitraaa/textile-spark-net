import { test, expect, type Browser, type BrowserContext, type Page, type CDPSession } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Session } from "@supabase/supabase-js";
import { BUYER_URL, sessionFor, sql, stack } from "./stack";

/**
 * Every page fits its screen (2026-12-02, documentation/buyer-five-fixes-plan-2026-12-02.md section 2). On a phone a
 * page wider than the screen slides sideways and fixed sheets are cut off: a long web address in a product
 * description made /product/:id 670 px wide on a 390 px phone.
 *
 * Every <Route> in App.tsx (scripts/lib/route-table.mjs), signed out, as a buyer, and as a seller on seller pages, at
 * 360 × 800 and 390 × 844 phones (isMobile + hasTouch: only then does the browser widen the page to fit what overflows,
 * which a desktop window at phone width never shows), a 768 × 1024 touch tablet and a 1440 × 900 desktop. Per page:
 *   - window.innerWidth, visualViewport.width, documentElement.scrollWidth and clientWidth are the screen's width (with
 *     isMobile, innerWidth itself grows when content overflows, so scrollWidth <= clientWidth alone can pass falsely);
 *   - scrollTo(200, y) leaves scrollX at 0;
 *   - no element or text runs past either edge unless something between it and the page clips it;
 *   - on a touch screen every visible field is at least 16 px (iOS zooms into smaller ones).
 * index.css's overflow-x: clip safety net is switched off (html[data-noclip]) so it can't hide a page that is too wide.
 * Report: test-results/overflow-sweep.json (OVERFLOW_REPORT). OVERFLOW_ROUTES=/product/:id,/search narrows a run.
 */

interface Viewport { name: string; width: number; height: number; mobile: boolean; touch: boolean }
const VIEWPORTS: Viewport[] = [
  { name: "phone-360", width: 360, height: 800, mobile: true, touch: true },
  { name: "phone-390", width: 390, height: 844, mobile: true, touch: true },
  { name: "tablet-768", width: 768, height: 1024, mobile: false, touch: true },
  { name: "desktop-1440", width: 1440, height: 900, mobile: false, touch: false },
];
type Mode = "signed-out" | "buyer" | "seller";
const CONCURRENCY = Number(process.env.OVERFLOW_CONCURRENCY ?? 4);
const REPORT = process.env.OVERFLOW_REPORT ?? "test-results/overflow-sweep.json";
/** SWEEP_TRACE=1 prints each step of each page as it starts, to find where a stalled run is stuck. */
const trace = (msg: string) => { if (process.env.SWEEP_TRACE === "1") console.log(`TRACE ${new Date().toISOString().slice(11, 23)} heap=${Math.round(process.memoryUsage().heapUsed / 1048576)}MB rss=${Math.round(process.memoryUsage().rss / 1048576)}MB ${msg}`); };

interface Visit { route: string; url: string }
interface Result {
  mode: Mode; viewport: string; route: string; url: string; finalUrl?: string; ok: boolean;
  metrics?: Record<string, number | boolean>; offenders?: string[]; fields?: string[]; culprit?: string[]; error?: string;
}
const results: Result[] = [];
const skipped: { route: string; why: string }[] = [];

// --- routes and their parameters --------------------------------------------------------------------------------

interface RouteRow { path: string; pages: string[] }
async function routes(): Promise<RouteRow[]> {
  const mod = await import("../../scripts/lib/route-table.mjs");
  return (mod.routeTable() as RouteRow[]).filter((r) => r.path !== "*");
}

const isSellerRoute = (r: RouteRow) =>
  r.pages.some((p) => /DashboardLayout/.test(readFileSync(path.join(process.cwd(), p), "utf8")));

const one = (q: string) => sql(q).split("\n")[0]?.trim() ?? "";

/** A link on a list page, for routes whose ids live in the app's own data (services, freelancers, blogs, guides). */
async function firstLink(browser: Browser, listPath: string, prefix: string): Promise<string | null> {
  const ctx = await browser.newContext();
  try {
    const page = await ctx.newPage();
    await page.goto(`${BUYER_URL}${listPath}`);
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
    const href = await page.locator(`a[href^="${prefix}"]`).first().getAttribute("href", { timeout: 10_000 }).catch(() => null);
    return href;
  } finally {
    await ctx.close();
  }
}

let visits: Visit[] | null = null;
let sellerVisits: Visit[] | null = null;
async function plan(browser: Browser): Promise<void> {
  if (visits) return;
  trace("plan");
  const ids = stack().ids;
  const sampleProduct = one(`select p.id from public.products p join admin.sample_vendors s on s.vendor_id = p.vendor_id
    where p.status = 'live' order by p.id limit 1`);
  const sampleVendor = one(`select vendor_id from admin.sample_vendors order by vendor_id limit 1`);
  let folder = one(`select id from public.saved_folders where buyer_id = '${ids.buyer}' order by created_at limit 1`);
  if (!folder) folder = one(`insert into public.saved_folders (buyer_id, name) values ('${ids.buyer}', 'Sweep folder') returning id`);
  const ticket = one(`select ticket_no from public.support_tickets where requester_id = '${ids.buyer}' order by created_at limit 1`);
  const invoice = one(`select id from public.subscription_invoices where vendor_id = '${ids.vendor}' order by created_at limit 1`);
  const order = one(`select order_id from public.ad_orders where vendor_id = '${ids.vendor}' order by created_at limit 1`);
  const links: Record<string, string | null> = {
    "/services/:vendorId": await firstLink(browser, "/services", "/services/"),
    "/freelancers/:id": await firstLink(browser, "/freelancers", "/freelancers/"),
    "/seller/blogs/:blogId": await firstLink(browser, "/seller/blogs", "/seller/blogs/"),
    "/help/guides/:slug": await firstLink(browser, "/help", "/help/guides/"),
  };
  const params: Record<string, string[]> = {
    "/product/:id": [`/product/${sampleProduct}`],
    "/vendor/:id": [`/vendor/${sampleVendor}`, `/vendor/${ids.vendor}`],
    "/chats/:vendorId": [`/chats/${ids.vendor}`],
    "/saved/:collectionId": [`/saved/${folder}`],
    "/cosora-studio/:id": ["/cosora-studio/1"],
  };
  if (ticket) params["/help/requests/:ticketNo"] = [`/help/requests/${ticket}`];
  if (invoice) params["/subscription/invoice/:id"] = [`/subscription/invoice/${invoice}`];
  if (order) params["/my-payments/receipt/:orderId"] = [`/my-payments/receipt/${order}`];
  for (const [route, href] of Object.entries(links)) if (href) params[route] = [href];

  const only = process.env.OVERFLOW_ROUTES?.split(",").map((s) => s.trim()).filter(Boolean);
  const all = (await routes()).filter((r) => !only || only.includes(r.path));
  const expand = (r: RouteRow): Visit[] => {
    if (!r.path.includes(":")) return [{ route: r.path, url: r.path }];
    const urls = params[r.path];
    if (!urls) {
      if (!skipped.some((s) => s.route === r.path)) skipped.push({ route: r.path, why: "no id for its parameter in the local stack" });
      return [];
    }
    return urls.map((url) => ({ route: r.path, url }));
  };
  trace("plan done");
  visits = all.flatMap(expand);
  sellerVisits = all.filter(isSellerRoute).flatMap(expand);
}

// --- one page ---------------------------------------------------------------------------------------------------

const storageKey = () => `sb-${new URL(stack().API).hostname.split(".")[0]}-auth-token`;

async function contextFor(browser: Browser, vp: Viewport, session: Session | null): Promise<BrowserContext> {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    ...(vp.mobile ? { isMobile: true, deviceScaleFactor: 3 } : {}),
    ...(vp.touch ? { hasTouch: true } : {}),
  });
  await ctx.addInitScript(() => document.documentElement.setAttribute("data-noclip", ""));
  if (session) await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [storageKey(), JSON.stringify(session)]);
  return ctx;
}

/** Runs in the page: the width checks. `vw` is the screen's width as set. */
function measure(vw: number) {
  const tol = 1;
  const de = document.documentElement;
  const metrics = {
    innerWidth: window.innerWidth,
    visualViewport: Math.round(window.visualViewport?.width ?? window.innerWidth),
    scrollWidth: de.scrollWidth,
    clientWidth: de.clientWidth,
    scrollX: 0,
    coarse: matchMedia("(pointer: coarse)").matches,
  };
  const y = window.scrollY;
  window.scrollTo(200, y);
  metrics.scrollX = window.scrollX;
  window.scrollTo(0, y);

  const sel = (el: Element) => {
    const parts: string[] = [];
    let e: Element | null = el;
    while (e && e !== document.body && parts.length < 5) {
      const cls = typeof (e as HTMLElement).className === "string"
        ? (e as HTMLElement).className.trim().split(/\s+/).filter(Boolean).slice(0, 3).map((c) => "." + c).join("") : "";
      parts.unshift(e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + cls);
      e = e.parentElement;
    }
    return parts.join(" > ");
  };
  const hiddenByAncestor = (el: Element) =>
    Boolean(el.closest('[aria-hidden="true"], [inert], [data-state="closed"]'));
  const positioned = (s: CSSStyleDeclaration) => s.position !== "static" || s.transform !== "none" || s.filter !== "none";
  /** Is anything between `el` and the page clipping it (an overflow box that contains it, or clip / clip-path)? */
  const clipped = (el: Element): boolean => {
    let s = getComputedStyle(el);
    if (s.clip !== "auto" && s.clip !== "") return true;
    let escaping = s.position === "absolute";
    if (s.position === "fixed") return false;
    for (let p = el.parentElement; p && p !== de; p = p.parentElement) {
      const ps = getComputedStyle(p);
      if (escaping && !positioned(ps)) continue; // an absolute box isn't contained by a static ancestor
      if (ps.overflowX !== "visible" || ps.clipPath !== "none" || (ps.clip !== "auto" && ps.clip !== "")) return true;
      if (ps.position === "fixed") return false;
      escaping = ps.position === "absolute" ? true : positioned(ps) ? false : escaping;
      s = ps;
    }
    return false;
  };
  const offenders: string[] = [];
  const past = (l: number, r: number) => r > vw + tol || l < -tol;
  for (const el of Array.from(document.body.querySelectorAll("*"))) {
    if (offenders.length >= 25) break;
    const b = el.getBoundingClientRect();
    if (b.width === 0 && b.height === 0) continue;
    if (!past(b.left, b.right)) continue;
    const s = getComputedStyle(el);
    if (s.visibility === "hidden" || s.display === "none" || hiddenByAncestor(el)) continue;
    // A fixed drawer slid wholly off the screen is closed, not too wide.
    if (s.position === "fixed" && (b.left >= vw - tol || b.right <= tol)) continue;
    if (clipped(el)) continue;
    // The toast library's list box is 16 px wider than a phone (its own mobile CSS). It paints nothing and doesn't widen
    // the page; the toasts inside it are measured.
    if (el.matches("[data-sonner-toaster]")) continue;
    // Report the outermost box only: its children follow it out.
    const parent = el.parentElement;
    if (parent && parent !== document.body && !parent.matches("[data-sonner-toaster]")) {
      const pb = parent.getBoundingClientRect();
      if (past(pb.left, pb.right) && !clipped(parent) && !hiddenByAncestor(parent)) continue;
    }
    offenders.push(`${sel(el)} [${Math.round(b.left)}, ${Math.round(b.right)}]`);
  }
  // Text that runs out of its box (a long word): its element's box can be in bounds while the text isn't.
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = walker.nextNode(); n && offenders.length < 25; n = walker.nextNode()) {
    if (!n.textContent?.trim() || !n.parentElement) continue;
    range.selectNodeContents(n);
    const b = range.getBoundingClientRect();
    if ((b.width === 0 && b.height === 0) || !past(b.left, b.right)) continue;
    const s = getComputedStyle(n.parentElement);
    if (s.visibility === "hidden" || hiddenByAncestor(n.parentElement)) continue;
    if (s.position === "fixed" && (b.left >= vw - tol || b.right <= tol)) continue;
    if (clipped(n.parentElement) || getComputedStyle(n.parentElement).overflowX !== "visible") continue;
    offenders.push(`${sel(n.parentElement)} #text "${n.textContent.trim().slice(0, 40)}" [${Math.round(b.left)}, ${Math.round(b.right)}]`);
  }

  const fields: string[] = [];
  if (metrics.coarse) {
    for (const el of Array.from(document.querySelectorAll("input, textarea, select"))) {
      const type = (el as HTMLInputElement).type;
      if (/^(checkbox|radio|range|file|color|hidden|submit|button|image|reset)$/.test(type)) continue;
      const b = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      if (b.width === 0 || b.height === 0 || s.visibility === "hidden" || hiddenByAncestor(el)) continue;
      const size = parseFloat(s.fontSize);
      if (size < 16) fields.push(`${sel(el)} ${size}px`);
    }
  }
  return { metrics, offenders, fields };
}

/** Runs in the page when it is too wide but no box was named: hide subtrees until it fits, and name the path. */
async function bisect(vw: number) {
  const tick = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const wide = () => document.documentElement.scrollWidth > vw + 1 || window.innerWidth > vw + 1;
  const trail: string[] = [];
  let node: Element = document.body;
  for (let depth = 0; depth < 30 && wide(); depth++) {
    let found: HTMLElement | null = null;
    for (const c of Array.from(node.children) as HTMLElement[]) {
      const prev = c.style.display;
      c.style.display = "none";
      await tick();
      const fits = !wide();
      c.style.display = prev;
      await tick();
      if (fits) { found = c; break; }
    }
    if (!found) break;
    trail.push(found.tagName.toLowerCase() + (typeof found.className === "string" ? "." + found.className.trim().split(/\s+/).slice(0, 3).join(".") : ""));
    node = found;
  }
  return trail;
}

async function check(page: Page, vp: Viewport, visit: Visit): Promise<Omit<Result, "mode" | "viewport">> {
  try {
    trace(`START ${visit.url} goto`);
    await page.goto(`${BUYER_URL}${visit.url}`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    trace(`${visit.url} networkidle`);
    await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
    trace(`${visit.url} scroll`);
    // Scroll to the bottom, so what waits for useAfterFirstPaint or a scroll is drawn too.
    await page.evaluate(async () => {
      for (let i = 0; i < 40; i++) {
        const before = window.scrollY;
        window.scrollBy(0, Math.max(300, window.innerHeight * 0.8));
        await new Promise((r) => setTimeout(r, 120));
        if (window.scrollY === before) break;
      }
    });
    trace(`${visit.url} wait`);
    await page.waitForTimeout(800);
    trace(`${visit.url} measure`);
    const m = await page.evaluate(measure, vp.width);
    const vw = vp.width;
    const tooWide = m.metrics.innerWidth > vw + 1 || m.metrics.visualViewport > vw + 1 || m.metrics.scrollWidth > vw + 1
      || m.metrics.clientWidth > vw + 1 || m.metrics.scrollX !== 0;
    if (tooWide && m.offenders.length === 0) trace(`${visit.url} bisect`);
    const culprit = tooWide && m.offenders.length === 0 ? await page.evaluate(bisect, vw) : undefined;
    trace(`END ${visit.url}`);
    return {
      route: visit.route, url: visit.url, finalUrl: new URL(page.url()).pathname,
      ok: !tooWide && m.offenders.length === 0 && m.fields.length === 0,
      metrics: m.metrics, offenders: m.offenders, fields: m.fields, culprit,
    };
  } catch (e) {
    trace(`END ${visit.url} error`);
    return { route: visit.route, url: visit.url, ok: false, error: String(e).slice(0, 300) };
  }
}

async function sweep(browser: Browser, mode: Mode, vp: Viewport, list: Visit[]): Promise<Result[]> {
  const session = mode === "signed-out" ? null : await sessionFor(mode === "buyer" ? "buyer" : "vendor");
  const ctx = await contextFor(browser, vp, session);
  const queue = [...list];
  const out: Result[] = [];
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
    const page = await ctx.newPage();
    for (let v = queue.shift(); v; v = queue.shift()) out.push({ mode, viewport: vp.name, ...(await check(page, vp, v)) });
    await page.close();
  }));
  await ctx.close();
  return out;
}

const describe = (r: Result) => r.error
  ? `${r.url}: ${r.error}`
  : [
    `${r.url}${r.finalUrl && r.finalUrl !== r.url ? ` (→ ${r.finalUrl})` : ""}: innerWidth ${r.metrics?.innerWidth}, `
      + `scrollWidth ${r.metrics?.scrollWidth}, scrollX after scrollTo(200) ${r.metrics?.scrollX}`,
    ...(r.offenders ?? []).map((o) => `    past the edge: ${o}`),
    ...(r.fields ?? []).map((f) => `    field under 16 px: ${f}`),
    ...(r.culprit?.length ? [`    widest path: ${r.culprit.join(" > ")}`] : []),
  ].join("\n");

test.describe.configure({ mode: "serial" });

test.afterAll(() => {
  mkdirSync(path.dirname(REPORT), { recursive: true });
  const failed = results.filter((r) => !r.ok);
  writeFileSync(REPORT, JSON.stringify({
    generatedAt: new Date().toISOString(),
    viewports: VIEWPORTS,
    visits: results.length,
    failed: failed.length,
    skipped,
    failures: failed,
    results,
  }, null, 2));
});

for (const mode of ["signed-out", "buyer", "seller"] as Mode[]) {
  for (const vp of VIEWPORTS) {
    test(`every page fits: ${mode}, ${vp.name}`, async ({ browser }) => {
      test.setTimeout(45 * 60_000);
      await plan(browser);
      const list = mode === "seller" ? sellerVisits! : visits!;
      const out = await sweep(browser, mode, vp, list);
      results.push(...out);
      const failed = out.filter((r) => !r.ok);
      expect(failed.map(describe).join("\n"), `${failed.length} of ${out.length} pages too wide or with small fields`).toBe("");
    });
  }
}

// --- swipes leave the stage still -------------------------------------------------------------------------------

async function touchSwipe(cdp: CDPSession, page: Page, x0: number, x1: number, y: number, stage: string) {
  const boxes: { x: number; width: number }[] = [];
  const scrolls: number[] = [];
  const point = (x: number) => [{ x, y, id: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(x0) });
  const steps = 12;
  for (let i = 1; i <= steps; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point(x0 + ((x1 - x0) * i) / steps) });
    await page.waitForTimeout(16);
    const b = await page.locator(stage).first().boundingBox();
    if (b) boxes.push({ x: b.x, width: b.width });
    scrolls.push(await page.evaluate(() => window.scrollX));
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  return { boxes, scrolls };
}

const phone = VIEWPORTS[1];

test("product gallery: a swipe changes the photo and the stage stays where it is", async ({ browser }) => {
  const product = one(`select p.id from public.products p
    where p.status = 'live' and (select count(*) from public.product_images i where i.product_id = p.id) > 1 order by p.id limit 1`);
  test.skip(!product, "no live listing with two photos in the local stack");
  const ctx = await contextFor(browser, phone, null);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/product/${product}`);
  const stage = page.locator("[data-gallery-stage]");
  await expect(stage).toBeVisible();
  const before = await stage.boundingBox();
  const activeDot = () => page.locator('button[aria-label^="Slide "].w-5').getAttribute("aria-label");
  const dotBefore = await activeDot();
  const cdp = await ctx.newCDPSession(page);
  const y = before!.y + before!.height / 2;
  const { boxes, scrolls } = await touchSwipe(cdp, page, 300, 80, y, "[data-gallery-stage]");
  for (const b of boxes) expect(Math.abs(b.x - before!.x)).toBeLessThan(1);
  expect(scrolls.every((s) => s === 0)).toBe(true);
  await expect.poll(activeDot).not.toBe(dotBefore);
  expect(await page.evaluate(() => [window.scrollX, window.innerWidth])).toEqual([0, phone.width]);
  await ctx.close();
});

test("New Arrivals hero: a swipe changes the slide and the stage stays where it is", async ({ browser }) => {
  const ctx = await contextFor(browser, phone, null);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/home/new-arrivals`);
  const stage = page.locator("[data-hero-stage]");
  await expect(stage).toBeVisible();
  await page.waitForTimeout(500);
  const before = await stage.boundingBox();
  const counter = () => page.locator("section[aria-roledescription=carousel] footer").innerText();
  const cdp = await ctx.newCDPSession(page);
  const y = before!.y + before!.height / 2;
  const at = await counter();
  const { boxes, scrolls } = await touchSwipe(cdp, page, 300, 80, y, "[data-hero-stage]");
  for (const b of boxes) expect(Math.abs(b.x - before!.x)).toBeLessThan(1);
  expect(scrolls.every((s) => s === 0)).toBe(true);
  await expect.poll(counter).not.toBe(at);
  await ctx.close();
});

// --- the photo viewer -------------------------------------------------------------------------------------------

test("product photos open full screen, zoom and close with Back", async ({ browser }) => {
  const product = one(`select p.id from public.products p join admin.sample_vendors s on s.vendor_id = p.vendor_id
    where p.status = 'live' order by p.id limit 1`);
  const ctx = await contextFor(browser, phone, null);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/product/${product}`);
  await page.getByRole("button", { name: "View photo full screen" }).tap();
  const viewer = page.getByRole("dialog", { name: "Photo viewer" });
  await expect(viewer).toBeVisible();
  await expect(viewer.locator("img")).toBeVisible();
  const shots = process.env.OVERFLOW_SHOTS;
  if (shots) await page.screenshot({ path: path.join(shots, "photo-viewer-1x.png") });

  const stage = viewer.locator("[data-photo-viewer-stage]");
  await viewer.getByRole("button", { name: "Zoom in" }).tap();
  await expect(viewer.getByText("2×")).toBeVisible();
  await expect.poll(() => stage.evaluate((el) => el.scrollWidth > el.clientWidth + 10)).toBe(true);
  if (shots) await page.screenshot({ path: path.join(shots, "photo-viewer-2x.png") });
  await viewer.getByRole("button", { name: "Zoom out" }).tap();
  await expect(viewer.getByText("1×")).toBeVisible();

  // A double tap zooms too.
  const b = (await stage.boundingBox())!;
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  await page.waitForTimeout(80);
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  await expect(viewer.getByText("2×")).toBeVisible();

  // The page under it never got wider.
  expect(await page.evaluate(() => [window.scrollX, window.innerWidth])).toEqual([0, phone.width]);

  await page.goBack();
  await expect(viewer).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/product/${product}`));
  await ctx.close();
});
