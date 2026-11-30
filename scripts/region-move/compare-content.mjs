// Region move: compare content-fingerprint.sql's output.  node compare-content.mjs <prod.json> <copy.json>
// prod.json: `supabase db query --linked -f … --output-format json`; copy.json: psql -qtA. Exits 1 on any difference.
import { readFileSync } from "node:fs";
const [pp, cp] = process.argv.slice(2);
const raw = JSON.parse(readFileSync(pp, "utf8")); const row = Array.isArray(raw) ? raw[0] : raw.rows[0];
const p = typeof row.fp === "string" ? JSON.parse(row.fp) : row.fp, m = JSON.parse(readFileSync(cp, "utf8").trim());
const keys = [...new Set([...Object.keys(p), ...Object.keys(m)])].sort(), bad = keys.filter((k) => p[k] !== m[k]);
console.log(`${keys.length - bad.length}/${keys.length} tables have identical contents`);
for (const k of bad) console.log(`  DIFF ${k}: production ${String(p[k]).split(":")[0]} rows, copy ${String(m[k]).split(":")[0]} rows`);
process.exit(bad.length ? 1 : 0);
