// Region move: compare scripts/region-move/fingerprint.sql's output from production and from the copy (runbook step 6).
//   node scripts/region-move/compare-fingerprints.mjs <prod.json> <copy.json> [--exact-rows]
// prod.json is `supabase db query --linked -f fp-prod.sql --output-format json`; copy.json is psql -tA output.
// Exits 1 on any difference. Row counts must match exactly with --exact-rows (the move dumps during the write freeze);
// without it (a rehearsal, production still working) differing tables are listed but don't fail.
import { readFileSync } from "node:fs";
const [prodPath, copyPath, flag] = process.argv.slice(2);
const p0 = JSON.parse(readFileSync(prodPath, "utf8"));
const row = Array.isArray(p0) ? p0[0] : (p0.rows ?? [])[0];
const prod = typeof row.fp === "string" ? JSON.parse(row.fp) : row.fp;
const copy = JSON.parse(readFileSync(copyPath, "utf8").trim());
const canon = (v) => (v && typeof v === "object" ? JSON.stringify(Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]]))) : JSON.stringify(v));
let bad = 0;
for (const k of Object.keys(prod).sort()) {
  if (k === "row_counts") continue;
  const same = canon(prod[k]) === canon(copy[k]);
  if (!same) bad++;
  console.log(`${same ? "same" : "DIFF"} ${k.padEnd(20)} ${same ? canon(prod[k]).slice(0, 90) : `prod ${canon(prod[k]).slice(0, 200)} | copy ${canon(copy[k]).slice(0, 200)}`}`);
}
const tables = Object.keys(prod.row_counts).sort();
const rowDiffs = tables.filter((t) => prod.row_counts[t] !== copy.row_counts?.[t]);
console.log(`row counts: ${tables.length - rowDiffs.length}/${tables.length} tables equal`);
for (const t of rowDiffs) console.log(`  ${t}: prod ${prod.row_counts[t]} copy ${copy.row_counts?.[t]}`);
if (flag === "--exact-rows" && rowDiffs.length) bad++;
console.log(bad ? `FAIL: ${bad} difference(s)` : "PASS");
process.exit(bad ? 1 : 0);
