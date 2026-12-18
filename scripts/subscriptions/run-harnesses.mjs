#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// Every subscription SQL harness, against the LOCAL stack (subscriptions review VS-T1, 2026-12-05).
//
// Each harness in scripts/subscriptions/*.sql runs its cases inside one transaction and raises at the end, so nothing
// is kept; it prints one line per case with PASS or FAIL. This runs them all in the local database container and fails
// when any case fails or a harness prints no case at all. It never connects to production: it only talks to the
// container (LOCAL_DB_CONTAINER, default supabase_db_localstack) through `docker exec`.
//
//   node scripts/subscriptions/run-harnesses.mjs            every harness
//   node scripts/subscriptions/run-harnesses.mjs p6 p11     the ones whose names start with these
//
// The offline edge-function checks (discount-flow-check, autopay-flow-check, notification-dispatch-check) run in CI.
// ─────────────────────────────────────────────────────────────────────────────

import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const container = process.env.LOCAL_DB_CONTAINER ?? "supabase_db_localstack";
const only = process.argv.slice(2);
const files = readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .filter((f) => only.length === 0 || only.some((o) => f.startsWith(o)))
  .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));

let failed = 0;
const rows = [];
for (const f of files) {
  // The P-series harnesses report their cases in the error they raise to roll back (stderr); the newer ones print
  // them (stdout). psql exits 0 either way, so both streams are read.
  const run = spawnSync("docker", ["exec", "-i", container, "psql", "-U", "postgres", "-At"], {
    // Every switch off inside the harness's own transaction (subscription pass 2026-12-18, T-1): the harnesses test
    // each switch on for the accounts they list and off for the rest, with the registration gate off. A stack set like
    // production (every switch on) failed them on what they don't test. The transaction is rolled back, so the stack's
    // switches are never changed. A harness that ends its own transaction (rollback) ends this one with it.
    input: Buffer.concat([
      Buffer.from("begin;\nupdate public.feature_flags set enabled = false where enabled;\n"),
      readFileSync(path.join(dir, f)),
      Buffer.from("\nrollback;\n"),
    ]),
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const out = `${run.stdout ?? ""}${run.stderr ?? ""}${run.error ? String(run.error) : ""}`;
  const pass = (out.match(/\bPASS\b/g) ?? []).length;
  const fails = out.split("\n").filter((l) => /\bFAIL\b/.test(l));
  const broken = /could not connect|No such container|is not running/i.test(out);
  const ok = !broken && pass > 0 && fails.length === 0;
  if (!ok) failed++;
  rows.push({ harness: f, pass, fail: fails.length, result: ok ? "ok" : broken ? "no database" : "FAILED" });
  for (const l of fails) console.log(`  ${f}: ${l.trim()}`);
}
console.table(rows);
if (failed) {
  console.error(`${failed} harness(es) failed.`);
  process.exit(1);
}
console.log(`ALL ${files.length} SUBSCRIPTION HARNESSES PASS`);
