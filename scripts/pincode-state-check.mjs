#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// A typed pincode fills the right state, and nothing when it can't be sure (buyer check, 2026-12-22).
//
// Runs src/lib/pincodeState.ts itself against known pincodes in every state, the towns that share a sorting district with
// another state, and the ones that must stay empty. Offline.
//   node scripts/pincode-state-check.mjs
// ─────────────────────────────────────────────────────────────────────────────
import { build } from "esbuild";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const dir = mkdtempSync(path.join(tmpdir(), "cosora-pincode-"));
const outfile = path.join(dir, "pincode.mjs");
await build({
  stdin: { contents: 'export { stateForPincode } from "@/lib/pincodeState"; export { INDIA_STATES } from "@/data/indiaStates"; export * from "@/data/pincodeStates";', resolveDir: process.cwd(), loader: "ts" },
  alias: { "@": path.resolve("src") }, outfile, format: "esm", platform: "node", bundle: true, logLevel: "silent",
});
const { stateForPincode, INDIA_STATES, DISTRICT_STATES, SHARED_DISTRICTS, LEFT_OUT } = await import(pathToFileURL(outfile).href);
rmSync(dir, { recursive: true, force: true });

let failures = 0;
const check = async (pin, want, what) => {
  const got = await stateForPincode(pin);
  const ok = got === want;
  if (!ok) failures++;
  console.log(`${ok ? "ok  " : "FAIL"} ${pin || "(empty)"} ${what}${ok ? "" : `: got ${got}, want ${want}`}`);
};

for (const [pin, state, what] of [
  ["110001", "Delhi", "Connaught Place"], ["400001", "Maharashtra", "Mumbai"], ["395003", "Gujarat", "Surat"],
  ["641601", "Tamil Nadu", "Tiruppur"], ["560001", "Karnataka", "Bengaluru"], ["500001", "Telangana", "Hyderabad"],
  ["520001", "Andhra Pradesh", "Vijayawada"], ["700001", "West Bengal", "Kolkata"], ["302001", "Rajasthan", "Jaipur"],
  ["141001", "Punjab", "Ludhiana"], ["122001", "Haryana", "Gurugram"], ["201301", "Uttar Pradesh", "Noida"],
  ["221001", "Uttar Pradesh", "Varanasi"], ["248001", "Uttarakhand", "Dehradun"], ["171001", "Himachal Pradesh", "Shimla"],
  ["190001", "Jammu and Kashmir", "Srinagar"], ["194101", "Ladakh", "Leh"], ["682001", "Kerala", "Kochi"],
  ["452001", "Madhya Pradesh", "Indore"], ["492001", "Chhattisgarh", "Raipur"], ["800001", "Bihar", "Patna"],
  ["834001", "Jharkhand", "Ranchi"], ["751001", "Odisha", "Bhubaneswar"], ["781001", "Assam", "Guwahati"],
  ["793001", "Meghalaya", "Shillong"], ["795001", "Manipur", "Imphal"], ["796001", "Mizoram", "Aizawl"],
  ["797001", "Nagaland", "Kohima"], ["799001", "Tripura", "Agartala"], ["791111", "Arunachal Pradesh", "Itanagar"],
  ["737101", "Sikkim", "Gangtok"], ["403001", "Goa", "Panaji"], ["744101", "Andaman and Nicobar Islands", "Port Blair"],
  // A sorting district shared by two states.
  ["160017", "Chandigarh", "Chandigarh"], ["160055", "Punjab", "Mohali"], ["605001", "Puducherry", "Puducherry"],
  ["362001", "Gujarat", "Junagadh"], ["362520", "Dadra and Nagar Haveli and Daman and Diu", "Diu"],
  ["396210", "Dadra and Nagar Haveli and Daman and Diu", "Daman"], ["682555", "Lakshadweep", "Kavaratti"],
  ["249401", "Uttarakhand", "Haridwar"], ["247667", "Uttarakhand", "Roorkee"], ["247001", "Uttar Pradesh", "Saharanpur"],
  // Nothing to be sure of.
  ["", null, "nothing typed"], ["1100", null, "not finished"], ["010001", null, "no pincode starts with 0"],
  ["900056", null, "the Army's post"], ["533464", null, "Yanam, inside Andhra Pradesh"], ["999999", null, "not a pincode"],
  ["396230", null, "Silvassa's edge with Gujarat"],
]) await check(pin, state, what);

const codes = new Set([...Object.keys(DISTRICT_STATES), ...Object.values(SHARED_DISTRICTS).flatMap((s) => Object.keys(s))]);
const missing = INDIA_STATES.filter((s) => !codes.has(s.code)).map((s) => s.name);
if (missing.length) { failures++; console.log(`FAIL no pincodes for ${missing.join(", ")}`); } else console.log("ok   every state and union territory has pincodes");
const twice = Object.values(DISTRICT_STATES).join(" ").split(" ").filter((d, i, all) => all.indexOf(d) !== i || SHARED_DISTRICTS[d]);
if (twice.length) { failures++; console.log(`FAIL listed twice: ${twice.join(", ")}`); } else console.log("ok   no district is listed twice");
console.log(`${LEFT_OUT.split(" ").length} pincodes left for the person to pick`);
console.log(failures ? `\n${failures} failed` : "\nAll good");
process.exit(failures ? 1 : 0);
