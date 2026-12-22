#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// Buyer pages, the parts that need no browser (buyer check, 2026-12-22), and the seller pages' titles (vendor check,
// 2026-12-23).
//
//  • src/lib/seo.ts: every row is a real route; a page open to search engines has its own title and description, short
//    enough to be shown whole; the sitemap lists only pages that are open to them; an unknown page is noindex.
//  • Prices are grouped the Indian way and read back to the same number; an MOQ says "MOQ" once; colours typed in one
//    box are one chip each.
//
// Offline: bundles the files and runs them. Reads nothing, writes nothing.   node scripts/buyer-pages-check.mjs
// ─────────────────────────────────────────────────────────────────────────────
import { build } from "esbuild";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { routeTable } from "./lib/route-table.mjs";

const dir = mkdtempSync(path.join(tmpdir(), "cosora-pages-"));
const load = async (file) => {
  const outfile = path.join(dir, `${path.basename(file, ".ts")}.mjs`);
  await build({ entryPoints: [file], outfile, format: "esm", platform: "node", bundle: true, logLevel: "silent" });
  return import(pathToFileURL(outfile).href);
};
const { seoFor, clip, NOT_FOUND } = await load("src/lib/seo.ts");
const { priceText, priceNumber, budgetRangeText } = await load("src/lib/currency.ts");
const { moqLabel } = await load("src/lib/moq.ts");
const { splitColours } = await load("src/lib/colours.ts");
const { routeSide } = await load("src/lib/sellerRoutes.ts");
const { displayPhone } = await load("src/lib/contactPhone.ts");
rmSync(dir, { recursive: true, force: true });

let failures = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failures++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `  got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
};

// ── What search engines read ──
const routes = new Set(routeTable().map((r) => r.path));
const rows = [...readFileSync("src/lib/seo.ts", "utf8").matchAll(/^ {2}"(\/[^"]*)": \{/gm)].map((m) => m[1]);
const open = rows.filter((p) => seoFor(p).index);
check("the table was read", rows.length > 30 && open.length > 10, true);
check("every row is a route", rows.filter((p) => !routes.has(p)), []);
check("titles are 60 characters or fewer", open.filter((p) => seoFor(p).title.length > 60), []);
check("descriptions are 160 characters or fewer", open.filter((p) => seoFor(p).description.length > 160), []);
const repeated = (key) => open.filter((p, i) => open.some((q, j) => j < i && seoFor(q)[key] === seoFor(p)[key]));
check("no title is used twice", repeated("title"), []);
check("no description is used twice", repeated("description"), []);
const sitemap = [...readFileSync("api/sitemap.ts", "utf8").matchAll(/\{ path: "([^"]+)", priority/g)].map((m) => m[1]);
check("the sitemap was read", sitemap.length > 10, true);
check("the sitemap lists only pages open to search engines", sitemap.filter((p) => !p.startsWith("/blogs") && !seoFor(p).index), []);
check("an account page is closed to search engines", [seoFor("/profile/edit").index, seoFor("/chats/abc").index], [false, false]);
check("the not-found page is closed to search engines", [NOT_FOUND.index, NOT_FOUND.canonical], [false, null]);
// Seller pages (vendor check, 2026-12-23): each has its own tab title, and none is open to search engines.
const sellerRoutes = [...routes].filter((p) => !p.includes("*") && routeSide(p) === "seller");
check("the seller pages were read", sellerRoutes.length > 25, true);
check("every seller page has its own title", sellerRoutes.filter((p) => seoFor(p).title === "Cosora"), []);
check("no seller page is open to search engines", sellerRoutes.filter((p) => seoFor(p).index), []);
check("the robots file closes every seller page", (() => {
  const dis = [...readFileSync("public/robots.txt", "utf8").matchAll(/^Disallow: (\S+)/gm)].map((m) => m[1]);
  return sellerRoutes.filter((p) => p !== "/seller/blogs" && !p.startsWith("/seller/blogs/") && !dis.some((d) => p === d || p.startsWith(d)));
})(), []);
check("an Indian mobile reads in groups", displayPhone("+919824100231"), "+91 98241 00231");
check("another number is left as saved", displayPhone("+44 20 7946 0958"), "+44 20 7946 0958");
check("a page's address is its own", seoFor("/categories/").canonical, "https://www.cosora.in/categories");
check("a product's address is left to the product", seoFor("/product/abc").canonical, null);
check("a long name is cut at a word", clip("Women's chikankari cotton kurta set", 20), "Women's chikankari…");

// ── Prices ──
for (const [value, text] of [[0, "₹0"], [390, "₹390"], [1850, "₹1,850"], [90000, "₹90,000"], [120000, "₹1,20,000"],
  [12345678, "₹1,23,45,678"], [12.5, "₹12.50"], [1234.5, "₹1,234.50"]]) {
  check(`price ${value}`, priceText("₹", value), text);
  check(`"${text}" read back`, priceNumber(text), value);
}
check("a listing without a price sorts as 0", priceNumber("Price on request"), 0);
check("a budget range is grouped too", budgetRangeText(1500, 120000), "₹1,500–₹1,20,000");

// ── Minimum order and colours ──
check("MOQ label added", moqLabel("100 pieces"), "MOQ: 100 pieces");
check("MOQ label not doubled", moqLabel("MOQ: 100 pieces"), "MOQ: 100 pieces");
check("no MOQ, no label", moqLabel(null), "");
check("colours typed in one box", splitColours(["White, pink", "PINK", "navy/red"]), ["White", "Pink", "Navy", "Red"]);

console.log(failures ? `\n${failures} FAILED` : "\nall passed");
process.exit(failures ? 1 : 0);
