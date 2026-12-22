#!/usr/bin/env node
/**
 * Writes one HTML file per route (phone speed, 2026-12-01; documentation/phone-speed-plan-2026-12-01.md). Runs after
 * `vite build` in `npm run build`.
 *
 *   node scripts/route-pages.mjs [distDir]
 *
 * Every route used to get the same index.html, so a phone learned which files a page needs, and which data, only once
 * the first script had downloaded and run. Each route's file is the built index.html plus:
 *   1. the route's own page files as `modulepreload`, so they download beside the first script;
 *   2. the route's first public reads (`cosora-early`), which the inline script in index.html starts. They are
 *      recorded here by running the app's own prefetchRouteData() with a fetch that answers nothing;
 *   3. for the public pages in FIRST_SCREENS, the first screen itself, drawn from the app's own components by
 *      src/entry-prerender.tsx: what a signed-out English visitor's browser draws first. Pages that read data show
 *      the same loading state they always have; nothing here reads the database. The rules it uses go inline
 *      (scripts/lib/critical-css.mjs) and the whole stylesheet downloads without holding it back.
 * Every page also gets its own title, description, canonical address and robots tag (src/lib/seo.ts, 2026-12-22).
 * Where they go: dist/index.html (Landing, "/"), dist/app-pages/<route>.html (vercel.json's rewrites, kept in step by
 * scripts/spa-routes.mjs) and dist/app-pages/app.html, the page with nothing added, which becomes 404.html.
 *
 * The build stops if a page can't be drawn, names a file that isn't in dist, or a rewrite has no file: a deploy must
 * never go out half-made.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { criticalCss } from "./lib/critical-css.mjs";
import { isAppPage, routePage, routeTable } from "./lib/route-table.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.resolve(root, process.argv[2] || "dist");
const SSR_OUT = path.join(root, ".prerender");

/** Placeholders the inline script in index.html replaces with the visitor's own. Keep them equal to its copies. */
const ID = "00000000-0000-4000-8000-000000000000";
const QUERY = "cosoraearlyquery";

/**
 * Public pages drawn ahead of the script. Never a sign-in or sign-up page (their forms must be the app's own from the
 * first tap), never a page with anything of an account's own.
 */
const FIRST_SCREENS = new Set([
  "/", "/seller", "/terms", "/privacy", "/refund-policy", "/contact", "/grievance",
  "/home/new-arrivals", "/home/trends", "/home/sale", "/categories", "/search", "/search/results",
  "/product/:id", "/vendor/:id", "/services", "/freelancers", "/cosora-studio",
]);

/** Files a route's first reads load besides its page (src/lib/routeData.ts). */
const READS = { "/home/new-arrivals": "src/lib/reads/home.ts", "/home/trends": "src/lib/reads/home.ts", "/home/sale": "src/lib/reads/home.ts", "/search": "src/lib/reads/home.ts", "/categories": "src/lib/reads/categories.ts" };

/**
 * A font a first screen can't wait for (src/assets/fonts). Landing's condensed headline is much wider in a phone's own
 * font, so the page jumped when Barlow Condensed arrived after the app. Only where that is so: fonts compete with the
 * scripts, and every other page's text keeps its shape.
 */
const FIRST_FONTS = { "/": ["barlow-condensed-italic-800-latin"] };

/**
 * The sign-in forms start see-through and appear only once the animation engine has loaded (src/App.tsx), so their HTML
 * names it too. Elsewhere it would only compete with the page's own files.
 */
const ENGINE = "src/lib/motionFeatures.ts";
const NEEDS_ENGINE = new Set(["/login", "/auth/login", "/register", "/auth/otp-verify"]);

const fail = (message) => {
  console.error(`route-pages: ${message}`);
  process.exit(1);
};
const MANIFEST = path.join(dist, "route-manifest.json");
if (!existsSync(MANIFEST)) fail(`${MANIFEST} not found. Run vite build first.`);
const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
const html = readFileSync(path.join(dist, "index.html"), "utf8");
const ROUTE_MARK = "<!--cosora-route-->", ROOT_MARK = '<div id="root"></div>';
for (const mark of [ROUTE_MARK, ROOT_MARK, "</head>"]) if (html.split(mark).length !== 2) fail(`index.html should have ${mark} exactly once`);

const STYLESHEET = /<link rel="stylesheet" crossorigin href="(\/assets\/index-[\w-]+\.css)">/g;
const sheets = [...html.matchAll(STYLESHEET)];
if (sheets.length !== 1) fail(`index.html should have one stylesheet, found ${sheets.length}`);
const [sheetTag, sheetHref] = sheets[0];
const sheet = readFileSync(path.join(dist, sheetHref), "utf8");

// ── 1. Each page's files ──
function closure(key, seen = new Set()) {
  if (seen.has(key)) return seen;
  if (!manifest[key]) fail(`${key} isn't in the build's manifest`);
  seen.add(key);
  for (const k of manifest[key].imports ?? []) closure(k, seen);
  return seen;
}
/** A page's key. One that another file also imports directly (ChatThread) is listed by its file name instead. */
function pageKey(module) {
  if (manifest[module]) return module;
  const name = path.basename(module, path.extname(module));
  const found = Object.keys(manifest).filter((k) => !manifest[k].src && manifest[k].isDynamicEntry && manifest[k].name === name);
  if (found.length !== 1) fail(`${module} isn't in the build's manifest`);
  return found[0];
}
const entryKey = Object.keys(manifest).find((k) => manifest[k].isEntry);
if (!entryKey) fail("no entry in the build's manifest");
const inFirstScript = closure(entryKey);
function pageFiles(modules) {
  const js = new Set(), css = new Set();
  for (const key of new Set(modules.flatMap((m) => [...closure(pageKey(m))]))) {
    if (inFirstScript.has(key)) continue;
    js.add(manifest[key].file);
    for (const f of manifest[key].css ?? []) css.add(f);
  }
  return { js: [...js], css: [...css] };
}

// ── 2 and 3. The app, built for Node ──
execFileSync(process.execPath, [
  path.join(root, "node_modules/vite/bin/vite.js"), "build", "--ssr", "src/entry-prerender.tsx",
  "--outDir", SSR_OUT, "--emptyOutDir", "--logLevel", "error",
], { cwd: root, stdio: ["ignore", "ignore", "inherit"] });

// What the app touches while it loads and draws. Nothing is stored and nothing leaves this computer.
const storage = () => {
  const m = new Map();
  return {
    getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k),
    clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; },
  };
};
globalThis.localStorage = storage();
globalThis.sessionStorage = storage();
let asked = [];
globalThis.fetch = async (input) => {
  asked.push(typeof input === "string" ? input : String(input?.url ?? input));
  return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
};
// React says useLayoutEffect does nothing when drawing on a server, which is the point: the browser runs it.
const consoleError = console.error;
console.error = (...args) => { if (!/useLayoutEffect does nothing on the server/.test(String(args[0]))) consoleError(...args); };

const app = await import(pathToFileURL(path.join(SSR_OUT, "entry-prerender.js")).href);

const supabaseUrl = app.supabaseUrl.replace(/\/+$/, "");
const siteConfig = `${supabaseUrl}/storage/v1/object/public/site-config/site.json`;
/** The address the browser app would use for a recorded request, or null if it mustn't start early. */
function earlyAddress(url, method, headers, body) {
  if (url === siteConfig) return url;
  return app.proxiedUrl(url, method, headers, body);
}

/**
 * Reads whose addresses are made from another read's answer. Each step answers one read (`from`) with two made-up rows;
 * the app then asks for an address holding both their ids, and that is the next read's template. `group` is how many
 * ids the app puts in one address (fetchCatalogueByIds in src/lib/queries/products.ts).
 */
const A = "aaaaaaaa-0000-4000-8000-00000000000a", B = "bbbbbbbb-0000-4000-8000-00000000000b";
const C = "cccccccc-0000-4000-8000-00000000000c", D = "dddddddd-0000-4000-8000-00000000000d";
const CHAINS = {
  "/search/results": [
    { from: /[?&]p=rpc%2Fsearch_products&/, field: "id", ids: [A, B], group: 100, when: "embedding_used" },
    { from: /[?&]p=products%3F/, field: "vendor_id", ids: [C, D], group: 100 },
  ],
};

async function earlyReads(route) {
  const chain = CHAINS[route] ?? [];
  const found = new Set([siteConfig]);
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : String(input?.url ?? input);
    const early = earlyAddress(url, (init?.method ?? "GET").toUpperCase(), new Headers(init?.headers), init?.body);
    if (early) found.add(early);
    const step = early && chain.find((s) => s.from.test(early));
    const rows = step ? step.ids.map((v) => ({ id: v, [step.field]: v, ...(step.when ? { [step.when]: true } : {}) })) : [];
    return new Response(JSON.stringify(rows), { status: 200, headers: { "content-type": "application/json" } });
  };
  const pathname = route.replace(/:\w+/g, ID);
  await app.startRouteReads(pathname, route === "/search/results" ? `?q=${QUERY}` : "");

  // Fold each chained address into the read it follows, last step first.
  let next;
  for (const step of [...chain].reverse()) {
    const [first, second] = step.ids;
    const follows = [...found].filter((u) => u.includes(first) && u.includes(second));
    if (follows.length !== 1) fail(`${route}: expected one read after ${step.from}, found ${follows.length}`);
    const [url] = follows;
    const join = url.slice(url.indexOf(first) + first.length, url.indexOf(second));
    const template = url.replace(first + join + second, "{ids}");
    if (join.length > 12 || template.includes(first) || template.includes(second)) fail(`${route}: can't make an address from ${url}`);
    found.delete(url);
    next = { field: step.field, join, group: step.group, url: template, ...(step.when ? { when: step.when } : {}), ...(next ? { then: next } : {}) };
  }
  return [...found].map((url) => (next && chain[0].from.test(url) ? { url, then: next } : url));
}

const attr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const anyHost = process.env.VITE_PUBLIC_DATA_PROXY === "on" ? '\n    <meta name="cosora-early-host" content="any" />' : "";
const proxyOff = process.env.VITE_PUBLIC_DATA_PROXY === "off";

async function firstScreen(route) {
  globalThis.fetch = async () => new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
  globalThis.localStorage.clear();
  const url = route.replace(/:\w+/g, ID);
  const drawn = await app.renderRoute(url).catch((e) => fail(`${route} couldn't be drawn: ${e?.stack ?? e}`));
  const text = drawn.replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (/Something went wrong on this page/.test(text)) fail(`${route} drew the error message`);
  if (/<template|<script/i.test(drawn)) fail(`${route} has a part that wasn't ready when it was drawn`);
  if (text.length < 20) fail(`${route} drew almost nothing: "${text}"`);
  for (const [, file] of drawn.matchAll(/["(]\/(assets\/[^"')\s]+)/g)) {
    if (!existsSync(path.join(dist, file))) fail(`${route} uses /${file}, which isn't in the build`);
  }
  return drawn
    // Ids would repeat the app's own while both are on the page; nothing in a still picture needs them.
    .replace(/ id="[^"]*"/g, "")
    // Nothing may take what someone types, by tap, by keyboard or by itself: it would be lost when the app takes over
    // (/search focuses its box). Links keep working. The first of two attributes with one name wins.
    .replace(/ autofocus(="[^"]*")?/gi, "")
    .replace(/<(input|textarea)\b/g, '<$1 readonly tabindex="-1"')
    .replace(/<(button|select)\b/g, '<$1 tabindex="-1"');
}

/** The page with its own title, description, address and robots (src/lib/seo.ts), in place of the landing page's. */
function withWords(page, route) {
  const { title, description, index, canonical } = app.seoFor(route);
  const once = (text, pattern, value) => {
    if ((text.match(new RegExp(pattern.source, "g")) ?? []).length !== 1) fail(`index.html should have ${pattern} exactly once`);
    return text.replace(pattern, () => value);
  };
  const content = (name) => new RegExp(`<meta ${name} content="[^"]*" />`);
  let text = once(page, /<title>[^<]*<\/title>/, `<title>${attr(title)}</title>`);
  text = once(text, content('name="description"'), `<meta name="description" content="${attr(description)}" />`);
  text = once(text, content('property="og:title"'), `<meta property="og:title" content="${attr(title)}" />`);
  text = once(text, content('property="og:description"'), `<meta property="og:description" content="${attr(description)}" />`);
  // A product's or a store's address is known only to the page: no address is better than the landing page's.
  text = once(text, content('property="og:url"'), [
    canonical ? `<meta property="og:url" content="${attr(canonical)}" />\n    <link rel="canonical" href="${attr(canonical)}" />` : "",
    index ? "" : '<meta name="robots" content="noindex, follow" />',
    // Data, not code: the content security policy's script hashes don't apply to it.
    ...(route === "/" ? app.homeLd.map((o) => `<script type="application/ld+json" data-page-ld>${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`) : []),
  ].filter(Boolean).join("\n    "));
  return text;
}

const out = path.join(dist, "app-pages");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, "app.html"), html.replace(ROUTE_MARK, ""));

let drawnCount = 0, readCount = 0, landing = "";
const written = new Set(["/app-pages/app.html"]);
const routes = routeTable();
for (const known of [...FIRST_SCREENS, ...NEEDS_ENGINE]) if (!routes.some((r) => r.path === known)) fail(`${known} in FIRST_SCREENS or NEEDS_ENGINE isn't a route`);
for (const { path: route, pages } of routes) {
  const { js, css } = pageFiles([...pages, ...(READS[route] ? [READS[route]] : []), ...(NEEDS_ENGINE.has(route) ? [ENGINE] : [])]);
  for (const f of [...js, ...css]) if (!existsSync(path.join(dist, f))) fail(`${route} names /${f}, which isn't in the build`);
  const reads = proxyOff ? [siteConfig] : await earlyReads(route);
  readCount += reads.length - 1;
  const head = `<meta name="cosora-route" content="${attr(route)}" />
    <meta name="cosora-early" content="${attr(JSON.stringify(reads))}" />${anyHost}`;
  const files = [
    ...js.map((f) => `    <link rel="modulepreload" crossorigin href="/${f}">`),
    ...css.map((f) => `    <link rel="stylesheet" crossorigin href="/${f}">`),
  ].join("\n");
  let body = ROOT_MARK, styles = sheetTag;
  if (FIRST_SCREENS.has(route)) {
    const drawn = await firstScreen(route);
    const critical = criticalCss(sheet, drawn);
    if (!/--brand-buyer/.test(critical) || critical.length < 4000) fail(`${route}: its inline styles look wrong (${critical.length} bytes)`);
    body = `<div id="first-screen">${drawn}</div>${ROOT_MARK}`;
    // src/main.tsx turns the preload into the stylesheet, and waits for it, before the app's first render.
    const fonts = (FIRST_FONTS[route] ?? []).map((name) => {
      const face = (sheet.match(/@font-face\s*\{[^}]*\}/g) ?? []).find((f) => new RegExp(`/assets/${name}-[\\w-]{8}\\.woff2`).test(f));
      const file = face?.match(/\/assets\/[\w.-]+\.woff2/)?.[0];
      if (!file || !existsSync(path.join(dist, file))) fail(`${route}: font ${name} isn't in the build`);
      return { face, file };
    });
    styles = `${fonts.map((f) => `<link rel="preload" as="font" type="font/woff2" crossorigin href="${f.file}">
    `).join("")}<style>${fonts.map((f) => f.face).join("")}${critical}</style>
    <link rel="preload" as="style" crossorigin href="${sheetHref}" data-app-css>
    <noscript>${sheetTag}</noscript>`;
    drawnCount++;
  }
  const page = withWords(html, route).replace(ROUTE_MARK, () => head).replace(sheetTag, () => styles)
    .replace("</head>", () => `${files ? `${files}\n  ` : ""}</head>`).replace(ROOT_MARK, () => body);
  if (route === "/") landing = page;
  else {
    writeFileSync(path.join(dist, routePage(route)), page);
    written.add(routePage(route));
  }
}

const { rewrites } = JSON.parse(readFileSync(path.join(root, "vercel.json"), "utf8"));
const unserved = rewrites.filter((r) => isAppPage(r.destination) && !written.has(r.destination));
if (unserved.length) fail(`rewrites with no page file: ${unserved.map((r) => `${r.source} -> ${r.destination}`).join(", ")}`);

// Last, so a run that stopped can be run again on the same build.
if (!landing) fail("no route for /");
writeFileSync(path.join(dist, "index.html"), landing);
rmSync(MANIFEST, { force: true });
rmSync(SSR_OUT, { recursive: true, force: true });
console.log(`route-pages: ${routes.length} pages written, ${drawnCount} with their first screen, ${readCount} early reads`);
process.exit(0);
