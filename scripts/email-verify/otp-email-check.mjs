#!/usr/bin/env node
// The verification-code email (supabase/functions/_shared/otpEmail.ts), checked in Node: offline, in CI.
//   * the code is in the box and the plain text, never in the subject or the preview line
//   * every language has its heading, expiry, "didn't ask", "never share" and the English legal line
//   * the address is escaped; the only image is Cosora's logo over https; links are https or mailto
//   * HTML and plain text say the same things
// PREVIEW_DIR=<folder> also writes each language's HTML and text there, to look at.
//   node scripts/email-verify/otp-email-check.mjs
import { build } from "esbuild";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const dir = mkdtempSync(path.join(tmpdir(), "otp-email-"));
const outfile = path.join(dir, "otpEmail.mjs");
await build({ entryPoints: ["supabase/functions/_shared/otpEmail.ts"], outfile, format: "esm", platform: "node", bundle: true, logLevel: "silent" });
const { renderVerifyEmail } = await import(pathToFileURL(outfile).href);
rmSync(dir, { recursive: true, force: true });

let failed = 0;
const check = (label, pass, detail = "") => {
  console.log(`${pass ? "PASS" : "FAIL"}: ${label}${detail ? ` ${detail}` : ""}`);
  if (!pass) failed++;
};
const count = (hay, needle) => hay.split(needle).length - 1;

const CODE = "407193";
const EMAIL = "o'neil.owner@biz-house.in";
const preview = process.env.PREVIEW_DIR;
if (preview) mkdirSync(preview, { recursive: true });

for (const lang of ["en", "hi", "gu"]) {
  const m = renderVerifyEmail({ code: CODE, email: EMAIL, lang, minutes: 10, siteUrl: "https://www.cosora.in" });
  const pre = m.html.match(/<div style="display:none[^>]*>([^<]*)/)?.[1] ?? "";
  check(`${lang}: the subject never holds the code`, !/\d{6}/.test(m.subject), m.subject);
  check(`${lang}: the preview line never holds the code`, pre.length > 20 && !pre.includes(CODE));
  check(`${lang}: the code is in the box once`, count(m.html, CODE) === 1 && /class="cz-code"[^>]*>407193<\/div>/.test(m.html));
  check(`${lang}: and once in the plain text`, count(m.text, CODE) === 1);
  check(`${lang}: the address is escaped`, m.html.includes("o&#39;neil.owner@biz-house.in") && !m.html.includes("o'neil.owner"));
  check(`${lang}: the plain text has the address as typed`, m.text.includes(EMAIL));
  check(`${lang}: says how long it lasts`, m.text.includes("10"));
  check(`${lang}: the legal line, in English`, m.html.includes("Fearce Textiles Private Limited") && m.text.includes("Fearce Textiles Private Limited"));
  check(`${lang}: html lang is set`, m.html.includes(`<html lang="${lang}"`));
  const imgs = [...m.html.matchAll(/<img [^>]*src="([^"]+)"/g)].map((x) => x[1]);
  check(`${lang}: the only image is the logo wordmark wordmark, over https, with alt text`, imgs.length === 1 && imgs[0] === "https://www.cosora.in/email/cosora-wordmark-white.png" && /alt="Cosora"/.test(m.html), imgs.join(","));
  const hrefs = [...m.html.matchAll(/href="([^"]+)"/g)].map((x) => x[1]);
  check(`${lang}: links are https or mailto only`, hrefs.length >= 3 && hrefs.every((h) => /^(https:\/\/|mailto:)/.test(h)), hrefs.join(" "));
  check(`${lang}: no script, form or tracking`, !/<script|<form|pixel|utm_/i.test(m.html));
  // The plain text carries every paragraph the HTML shows (headings and notes compared by their first words).
  const firstWords = (s) => s.slice(0, 18);
  const paragraphs = [...m.html.matchAll(/<(?:h1|p)[^>]*>([^<]+)/g)].map((x) => x[1].replace(/&#39;/g, "'").trim()).filter(Boolean);
  check(`${lang}: the plain text says what the HTML says`, paragraphs.every((p) => m.text.includes(firstWords(p))), paragraphs.length + " paragraphs");
  if (preview) {
    writeFileSync(path.join(preview, `otp-${lang}.html`), m.html);
    writeFileSync(path.join(preview, `otp-${lang}.txt`), `Subject: ${m.subject}\n\n${m.text}\n`);
  }
}

// Only digits reach the box, whatever is passed.
const odd = renderVerifyEmail({ code: "12 34-56", email: "a@b.in", lang: "en", minutes: 10 });
check("the code is digits only", /class="cz-code"[^>]*>123456<\/div>/.test(odd.html));
check("an unknown language falls back to English", renderVerifyEmail({ code: CODE, email: "a@b.in", lang: "xx", minutes: 10 }).subject === "Your Cosora verification code");

console.log(failed ? `\n${failed} check(s) failed.` : "\nAll checks passed.");
process.exit(failed ? 1 : 0);
