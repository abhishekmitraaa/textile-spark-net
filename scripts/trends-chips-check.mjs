#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// "Every Trends chip gives the sponsored rail a real category." (2026-12-06)
//
// The chips on /home/trends are editorial ("Long Dress", "Cargo"), so each names the categories row its sponsored
// rail targets (`category` in src/pages/Trends.tsx). On 2026-09-13 four of the six named nothing, and the rail ran
// with no category context. This reads the chips, resolves each name with the app's own rule
// (src/lib/categoryByName.ts) against the categories table, and fails unless every chip lands on a top-level
// category, the level listings are filed under. It also checks the rule's tie-break: a name used at two levels
// ("Winter Wear") resolves to the top-level row.
//
// Reads production's categories with the anon key (public, read-only); nothing is written.
//
//   node scripts/trends-chips-check.mjs
// ─────────────────────────────────────────────────────────────────────────────
import { build } from "esbuild";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
if (existsSync(path.join(root, ".env"))) {
  for (const line of readFileSync(path.join(root, ".env"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*(VITE_SUPABASE_URL|VITE_SUPABASE_(?:ANON|PUBLISHABLE)_KEY)\s*=\s*"?([^"]*)"?\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}
const url = process.env.VITE_SUPABASE_URL;
const key = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) {
  console.error("Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (or run from a checkout with .env).");
  process.exit(2);
}

let failures = 0;
const fail = (msg) => { failures++; console.log(`FAIL  ${msg}`); };
const pass = (msg) => console.log(`ok    ${msg}`);

// The rule, transpiled alone (the module is import-free on purpose).
const dir = mkdtempSync(path.join(tmpdir(), "cosora-trends-"));
const outfile = path.join(dir, "categoryByName.mjs");
let pickCategoryId;
try {
  await build({
    entryPoints: [path.join(root, "src/lib/categoryByName.ts")],
    outfile, format: "esm", platform: "node", bundle: false, logLevel: "silent",
  });
  ({ pickCategoryId } = await import(pathToFileURL(outfile).href));
} catch (e) {
  fail(`src/lib/categoryByName.ts must exist and export pickCategoryId (${e.message.split("\n")[0]})`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

// The chips, read from the page: each `id: "…"` entry of CATEGORIES with its `category: "…"`.
const src = readFileSync(path.join(root, "src/pages/Trends.tsx"), "utf8");
const block = src.slice(src.indexOf("const CATEGORIES"), src.indexOf("];", src.indexOf("const CATEGORIES")));
const chips = [...block.matchAll(/\{\s*id:\s*"([^"]+)"[\s\S]*?(?=\n  \{\s*\n\s*id:|$)/g)].map((m) => ({
  id: m[1],
  category: m[0].match(/\bcategory:\s*"([^"]+)"/)?.[1] ?? null,
}));
if (chips.length < 6) fail(`expected the six Trends chips, read ${chips.length}`);

const res = await fetch(`${url}/rest/v1/categories?select=id,name,parent_id`, {
  headers: { apikey: key, Authorization: `Bearer ${key}` },
});
if (!res.ok) { console.error(`categories read failed: ${res.status}`); process.exit(2); }
const cats = await res.json();
const byId = new Map(cats.map((c) => [c.id, c]));

if (pickCategoryId) {
  // Tie-break, on synthetic rows: the top-level row wins whatever the order.
  const tie = [
    { id: "child", name: "Winter Wear", parent_id: "p" },
    { id: "top", name: "Winter Wear", parent_id: null },
  ];
  pickCategoryId(tie, ["winter wear"]) === "top"
    ? pass("a name at two levels resolves to the top-level row")
    : fail("a name at two levels must resolve to the top-level row");
  pickCategoryId(tie, ["Nothing", null, ""]) === null
    ? pass("no match is null")
    : fail("no match must be null");

  for (const chip of chips) {
    if (!chip.category) { fail(`chip "${chip.id}" names no category`); continue; }
    const id = pickCategoryId(cats, [chip.category]);
    const row = id ? byId.get(id) : null;
    if (!row) fail(`chip "${chip.id}": "${chip.category}" matches no category`);
    else if (row.parent_id) fail(`chip "${chip.id}": "${chip.category}" resolved to a sub-category`);
    else pass(`chip "${chip.id}" → ${row.name}`);
  }
}

console.log(failures ? `\n${failures} failure(s)` : "\nall Trends chips resolve");
process.exit(failures ? 1 : 0);
