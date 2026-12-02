/**
 * Every built page carries the viewport tag that stops pages zooming (2026-12-02, index.html). Each route has its own
 * HTML file (scripts/route-pages.mjs), so a build step that rewrote the head could drop it from some pages only.
 * Run after `npm run build`.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const WANT = "width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover";

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith(".html") ? [path.join(dir, e.name)] : [],
  );

if (!existsSync("dist/index.html") || !existsSync("dist/app-pages")) {
  console.error("viewport-meta-check: build first (npm run build).");
  process.exit(1);
}

const files = ["dist/index.html", "dist/404.html", ...walk("dist/app-pages")];
const bad = files.filter((f) => {
  const tags = readFileSync(f, "utf8").match(/<meta[^>]+name="viewport"[^>]*>/g) ?? [];
  return tags.length !== 1 || !tags[0].includes(`content="${WANT}"`);
});

if (bad.length) {
  console.error(`viewport-meta-check: ${bad.length} of ${files.length} pages lack the tag:\n  ${bad.slice(0, 20).join("\n  ")}`);
  process.exit(1);
}
console.log(`viewport-meta-check: ${files.length} pages carry the tag.`);
