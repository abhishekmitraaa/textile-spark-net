// The screenshots on the seller's ad builder (src/assets/ad-placements, AdPlacementShot.tsx): where each ad type shows
// on the buyer side, the spot outlined in the seller blue. LOCAL STACK ONLY: it adds test campaigns ("SHOT <type>",
// six per type, on live listings with a photo), shows one type at a time, and deletes them at the end.
// Run from the repo root with the buyer app on :8097 pointed at the local stack (VITE_SUPABASE_URL/ANON_KEY):
//   node scripts/ad-placements/shoot.cjs <outDir> [type...]
// Then shrink each to 480 px wide (JPEG ~76) into src/assets/ad-placements/<type>.jpg, and check FOCUS in
// AdPlacementShot.tsx (where the outlined spot starts) if a page moved it.
const { execFileSync } = require("child_process");
const path = require("path");
const fs = require("fs");
const { chromium } = require("playwright");

const BASE = process.env.SHOOT_BASE || "http://localhost:8097";
const ENV = JSON.parse(fs.readFileSync(path.resolve(process.env.LOCAL_STACK_ENV || ".claude/tmp/local-stack-env.json"), "utf8"));
async function session() {
  const r = await fetch(ENV.API + "/auth/v1/token?grant_type=password", {
    method: "POST", headers: { apikey: ENV.ANON, "content-type": "application/json" },
    body: JSON.stringify({ email: "local-buyer@cosora.test", password: ENV.PASSWORD }),
  });
  if (!r.ok) throw new Error("sign-in " + r.status);
  return await r.json();
}
const SPECS = {
  openListing:     { url: "/home/new-arrivals", heading: "Featured products" },
  searchListing:   { url: "/search", heading: "Featured products" },
  featuredProduct: { url: "/search/results?q=shirt", heading: "Featured products" },
  wholesalerPick:  { url: "/home/trends", heading: "Featured products" },
  storePromotion:  { url: "/home/new-arrivals", heading: "Brand Picks" },
  brandAd:         { url: "/home/followings", heading: "Looking for New Brands?", signedIn: true },
};

function sql(q) {
  return execFileSync("docker", ["exec", "-i", "supabase_db_localstack", "psql", "-U", "postgres", "-At", "-v", "ON_ERROR_STOP=1"], { input: q }).toString();
}
const TYPES = ["openListing", "searchListing", "featuredProduct", "wholesalerPick", "storePromotion", "brandAd"];
function seed() {
  sql(`set session_replication_role = replica;
delete from advertisements where title like 'SHOT %';
with picks as (
  select p.id, p.vendor_id, row_number() over (order by md5(p.id::text)) n
  from products p
  where p.status = 'live' and exists (select 1 from product_images i where i.product_id = p.id)
    and p.vendor_id in (select id from profiles where account_status = 'active')
), types as (select t, ord from unnest(array['${TYPES.join("','")}']) with ordinality u(t, ord))
insert into advertisements (vendor_id, product_id, title, placement, starts_at, ends_at, status)
select pk.vendor_id, pk.id, 'SHOT ' || ty.t, ty.t, now() - interval '1 day', now() + interval '30 days', 'draft'
from types ty join picks pk on pk.n between (ty.ord - 1) * 6 + 1 and ty.ord * 6;`);
}
function activate(type) {
  sql(`set session_replication_role = replica; update advertisements set status = case when placement = '${type}' then 'active' else 'draft' end where title like 'SHOT %';`);
}

(async () => {
  const out = process.argv[2];
  const only = process.argv.slice(3);
  if (!out) throw new Error("usage: node scripts/ad-placements/shoot.cjs <outDir> [type...]");
  fs.mkdirSync(out, { recursive: true });
  seed();
  const browser = await chromium.launch();
  for (const [type, spec] of Object.entries(SPECS)) {
    if (only.length && !only.includes(type)) continue;
    activate(type);
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    // Don't count anything: the impression and engagement logs are not part of the picture.
    await ctx.route(/rpc\/(log_|ad_impression|ad_click|increment_)/, (r) => r.fulfill({ status: 204, body: "" }));
    if (spec.signedIn) {
      const sess = await session();
      await ctx.addInitScript((v) => localStorage.setItem("sb-127-auth-token", v), JSON.stringify(sess));
    }
    const page = await ctx.newPage();
    await page.goto(BASE + spec.url, { waitUntil: "domcontentloaded" });
    const h = page.locator("h2", { hasText: spec.heading }).first();
    // The slot can sit down the feed: scroll until it exists.
    for (let i = 0; i < 40 && (await h.count()) === 0; i++) {
      await page.mouse.wheel(0, 700);
      await page.waitForTimeout(600);
    }
    await h.waitFor({ timeout: 30000 });
    // The slot: the heading's nearest ancestor tall enough to hold its cards.
    const slot = await h.evaluateHandle((el) => {
      let s = el;
      while (s.parentElement && s.getBoundingClientRect().height < 180) s = s.parentElement;
      return s;
    });
    if (spec.signedIn) {
      // The carousel shows one brand at a time: bring the first paid slide into view, once the campaigns are in.
      await page.waitForFunction((el) => [...el.querySelectorAll(".snap-x > * span")].some((x) => x.textContent.trim() === "Ad"), slot, { timeout: 20000 }).catch(() => {});
      const moved = await slot.evaluate((el) => {
        const track = el.querySelector(".snap-x");
        if (!track) return "no track";
        const ad = [...track.children].find((c) => [...c.querySelectorAll("span")].some((x) => x.textContent.trim() === "Ad"));
        if (!ad) return "no ad slide among " + track.children.length;
        track.style.scrollSnapType = "none";
        track.scrollLeft = ad.offsetLeft - track.firstElementChild.offsetLeft;
        return "ad slide " + [...track.children].indexOf(ad);
      });
      console.log(type, moved);
      await page.waitForTimeout(800);
    }
    await slot.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 300));
    await page.waitForTimeout(500);
    await slot.evaluate((el) => {
      el.style.position = "relative";
      el.style.zIndex = "30";
      el.style.background = "#fff";
      el.style.outline = "3px solid #256fef";
      el.style.outlineOffset = "4px";
      el.style.borderRadius = "10px";
      el.style.boxShadow = "0 0 0 4px #fff, 0 0 0 100vmax rgba(15, 23, 42, 0.42)";
    });
    await page.waitForFunction((el) => [...el.querySelectorAll("img")].every((i) => i.complete && i.naturalWidth > 0), slot, { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(800);
    const box = await slot.boundingBox();
    const clip = { x: 0, y: 0, width: 390, height: Math.min(Math.ceil(box.y + box.height + 18), 844) };
    const file = path.join(out, `${type}.jpg`);
    await page.screenshot({ path: file, type: "jpeg", quality: 76, clip });
    console.log(type, spec.url, JSON.stringify(clip), fs.statSync(file).size);
    await ctx.close();
  }
  sql(`set session_replication_role = replica; delete from advertisements where title like 'SHOT %';`);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
