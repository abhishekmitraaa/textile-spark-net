#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// The sign-in phone field reads a number the way people write it (2026-12-07; buyer ToDo "Argentina's phone numbers").
//
// Argentine mobiles have 10 digits (area code + number), but are written with a 9 in front when dialled from abroad
// ("9 11 1234 5678", "+54 9 11 1234 5678"), and with a local "15" after the area code ("11 15 1234 5678"). The field
// cuts at 10 digits, so those used to be cut into a different number. Text messages go to the 10 digits without the 9
// (E.164 +541112345678), so every way of writing one number must reach the same 10 digits. No area code starts with 9.
//
// Pure: transpiles src/lib/auth/phone.ts alone and runs it. Reads nothing, writes nothing.
//   node scripts/phone-check.mjs
// ─────────────────────────────────────────────────────────────────────────────
import { build } from "esbuild";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const dir = mkdtempSync(path.join(tmpdir(), "cosora-phone-"));
const outfile = path.join(dir, "phone.mjs");
await build({ entryPoints: ["src/lib/auth/phone.ts"], outfile, format: "esm", platform: "node", bundle: false, logLevel: "silent" });
const { COUNTRY_CODES, cleanPhoneDigits, isCompletePhone, toE164 } = await import(pathToFileURL(outfile).href);
rmSync(dir, { recursive: true, force: true });

const by = (name) => COUNTRY_CODES.find((c) => c.name === name);
const AR = by("Argentina"), IN = by("India"), CN = by("China");
let failures = 0;
const check = (name, got, want) => {
  const ok = got === want;
  if (!ok) failures++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `  got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
};

// ── Argentina: one number, every way of writing it ──
const BA = "1112345678"; // Buenos Aires, area 11
for (const [how, raw] of [
  ["plain 10 digits", "11 1234 5678"],
  ["with the mobile 9", "9 11 1234 5678"],
  ["with the mobile 9, no spaces", "91112345678"],
  ["country code", "+54 11 1234 5678"],
  ["country code and 9", "+54 9 11 1234 5678"],
  ["country code, 9, no plus", "5491112345678"],
  ["trunk 0", "011 1234 5678"],
  ["trunk 0 and local 15", "011 15 1234 5678"],
  ["local 15", "11 15 1234 5678"],
  ["country code and 0 and 15", "+54 011 15 1234 5678"],
]) check(`AR Buenos Aires, ${how}`, cleanPhoneDigits(raw, AR), BA);

const CBA = "3514123456"; // Córdoba, area 351 (3 digits)
check("AR Córdoba, with the 9", cleanPhoneDigits("9 351 412 3456", AR), CBA);
check("AR Córdoba, +54 9", cleanPhoneDigits("+54 9 351 412 3456", AR), CBA);
check("AR Córdoba, local 15", cleanPhoneDigits("351 15 412 3456", AR), CBA);
check("AR 4-digit area (2954), local 15", cleanPhoneDigits("2954 15 123456", AR), "2954123456");
check("AR 4-digit area (2954), with the 9", cleanPhoneDigits("9 2954 123456", AR), "2954123456");

// typed one digit at a time: the field's stored value + the new key, cleaned each time
let typed = "";
for (const ch of "9 11 1234 5678") typed = cleanPhoneDigits(typed + ch, AR);
check("AR typed key by key with the 9", typed, BA);
check("AR a complete number is complete", isCompletePhone(BA, AR), true);
check("AR cleaning twice changes nothing", cleanPhoneDigits(cleanPhoneDigits("+54 9 11 1234 5678", AR), AR), BA);
check("AR E.164 has no 9", toE164(AR.code, cleanPhoneDigits("+54 9 11 1234 5678", AR)), "+541112345678");
// a 10-digit number that starts like a country code isn't cut: no area code starts 54 or 9, but 5-digit input stays
check("AR a short number is left alone", cleanPhoneDigits("1112", AR), "1112");

// ── Everyone else unchanged ──
check("IN plain", cleanPhoneDigits("98765 43210", IN), "9876543210");
check("IN a leading 9 stays", cleanPhoneDigits("9876543210", IN), "9876543210");
check("IN +91", cleanPhoneDigits("+91 99113 11001", IN), "9911311001");
check("IN 91-prefixed 10 digits left alone", cleanPhoneDigits("9111311001", IN), "9111311001");
check("IN trunk 0", cleanPhoneDigits("09911311001", IN), "9911311001");
check("IN extra digit cut", cleanPhoneDigits("98765432109", IN), "9876543210");
check("CN 11 digits", cleanPhoneDigits("138 0013 8000", CN), "13800138000");

console.log(failures ? `\n${failures} check(s) failed` : "\nphone numbers read consistently");
process.exit(failures ? 1 : 0);
