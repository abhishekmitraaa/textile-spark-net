#!/usr/bin/env node
/**
 * Self-host the site's six font families (performance audit 2026-11-29, R-7; speed plan D-5).
 *
 *   node scripts/fonts/self-host-fonts.mjs
 *
 * Asks Google Fonts for the same families and weights index.html used to load, keeps the latin and latin-ext faces
 * (Cosora's Hindi and Gujarati text was never in these fonts: it shows in the device's own fonts), downloads them to
 * src/assets/fonts/ and writes src/styles/fonts.css. Vite fingerprints the files into /assets, so they are cached
 * for a year and come over the site's own connection: no fonts.googleapis.com / fonts.gstatic.com on the first
 * paint. A browser downloads a face only when a page uses it.
 *
 * The rupee sign has its own file per face (phone speed, 2026-12-01). It is in Google's latin-ext range, so every page
 * with a price downloaded the whole latin-ext file of each family (63 KB for Open Sans and Roboto) for one character.
 * Cut from the latin-ext file with fontTools: needs Python with `pip install fonttools brotli`.
 *
 * Licences: Barlow Condensed, Dancing Script, DM Sans, Open Sans and Playfair Display are SIL Open Font License 1.1;
 * Roboto is Apache 2.0. Both allow self-hosting. Re-run to refresh; commit the files it writes.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, readdirSync, unlinkSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FONT_DIR = path.join(ROOT, "src/assets/fonts");
const CSS_OUT = path.join(ROOT, "src/styles/fonts.css");
// The URL index.html loaded until 2026-11-29.
const URL_ =
  "https://fonts.googleapis.com/css2?family=Barlow+Condensed:ital,wght@0,700;0,800;1,700;1,800&family=Dancing+Script:wght@400;500;600;700&family=DM+Sans:ital,opsz,wght@0,9..40,300;0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700&family=Open+Sans:wght@300;400;500;600;700;800&family=Playfair+Display:wght@400;500;600;700&family=Roboto:wght@300;400;500;700;900&display=swap";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const KEEP = new Set(["latin", "latin-ext"]);

const css = await (await fetch(URL_, { headers: { "User-Agent": UA } })).text();
const blocks = [...css.matchAll(/\/\*\s*([a-z-]+)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g)];
if (!blocks.length) throw new Error("no @font-face blocks in Google's answer");

mkdirSync(FONT_DIR, { recursive: true });
mkdirSync(path.dirname(CSS_OUT), { recursive: true });
for (const f of readdirSync(FONT_DIR)) if (f.endsWith(".woff2")) unlinkSync(path.join(FONT_DIR, f));

// Google's latin-ext range without the rupee sign.
const withoutRupee = (range) => {
  if (!range.includes("U+20AD-20C4")) throw new Error(`unexpected latin-ext range: ${range}`);
  return range.replace("U+20AD-20C4", "U+20AD-20B8, U+20BA-20C4");
};

const seen = new Map(); // url -> file name (variable fonts repeat one file for every weight)
const rupeeFile = new Map(); // latin-ext file -> its rupee-only file
const out = [];
for (const [, subset, body] of blocks) {
  if (!KEEP.has(subset)) continue;
  const get = (prop) => body.match(new RegExp(`${prop}:\\s*([^;]+);`))?.[1].trim();
  const family = get("font-family").replace(/['"]/g, "");
  const style = get("font-style");
  const weight = get("font-weight");
  const range = get("unicode-range");
  const url = body.match(/url\((https:[^)]+\.woff2)\)/)?.[1];
  if (!url) throw new Error(`no woff2 for ${family} ${weight} ${subset}`);
  const fileFor = (name) =>
    `${family.toLowerCase().replace(/\s+/g, "-")}-${style}-${weight.replace(/\s+/g, "_")}-${name}.woff2`;
  let file = seen.get(url);
  if (!file) {
    file = fileFor(subset);
    const buf = Buffer.from(await (await fetch(url, { headers: { "User-Agent": UA } })).arrayBuffer());
    writeFileSync(path.join(FONT_DIR, file), buf);
    seen.set(url, file);
    if (subset === "latin-ext") {
      const rupee = fileFor("rupee");
      execFileSync("python", [
        "-m", "fontTools.subset", path.join(FONT_DIR, file), "--unicodes=U+20B9", "--flavor=woff2",
        "--layout-features=", "--no-hinting", "--name-IDs=", `--output-file=${path.join(FONT_DIR, rupee)}`,
      ], { stdio: "inherit" });
      // A family without the character keeps none: the browser then uses the next font in the list, as before.
      const has = execFileSync("python", [
        "-c", "import sys; from fontTools.ttLib import TTFont; print(0x20B9 in (TTFont(sys.argv[1]).getBestCmap() or {}))",
        path.join(FONT_DIR, rupee),
      ], { encoding: "utf8" }).trim() === "True";
      if (has) rupeeFile.set(file, rupee);
      else { unlinkSync(path.join(FONT_DIR, rupee)); console.log(`${family} ${weight} ${style}: no rupee sign`); }
    }
  }
  const face = (file, name, faceRange) => out.push(`/* ${family} ${style} ${weight}, ${name} */
@font-face {
  font-family: '${family}';
  font-style: ${style};
  font-weight: ${weight};
  font-display: swap;
  src: url(../assets/fonts/${file}) format('woff2');
  unicode-range: ${faceRange};
}`);
  face(file, subset, subset === "latin-ext" ? withoutRupee(range) : range);
  if (rupeeFile.has(file)) face(rupeeFile.get(file), "rupee", "U+20B9");
}
writeFileSync(CSS_OUT, `/* GENERATED by scripts/fonts/self-host-fonts.mjs (performance audit 2026-11-29, R-7). Don't edit by hand. */\n\n${out.join("\n\n")}\n`);
console.log(`${out.length} faces, ${seen.size} files -> src/assets/fonts/, src/styles/fonts.css`);
