/**
 * The app's routes and the HTML file each one is served (phone speed, 2026-12-01). Shared by scripts/spa-routes.mjs,
 * which keeps vercel.json's rewrites equal to it, and scripts/route-pages.mjs, which writes the files.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../src/App.tsx");

/** Is this rewrite destination one of the app's own page files? `/index.html` was every route's until 2026-12-01. */
export const isAppPage = (destination) => destination === "/index.html" || destination.startsWith("/app-pages/");

/** "/product/:id" → "/app-pages/product-id.html" */
export function routePage(route) {
  const name = route.split("/").filter(Boolean).map((s) => s.replace(/^:/, "").toLowerCase()).join("-");
  if (!/^[a-z0-9-]+$/.test(name) || name === "app") throw new Error(`route-table: can't name a page file for ${route}`);
  return `/app-pages/${name}.html`;
}

/** Every <Route> in App.tsx with the lazily loaded pages its element draws: [{ path, pages: ["src/pages/Landing.tsx"] }]. */
export function routeTable() {
  const src = readFileSync(APP, "utf8");
  const lazy = new Map(
    [...src.matchAll(/const (\w+) = lazyPage\(\(\) => import\("\.\/(pages\/\w+)"\)/g)].map((m) => [m[1], `src/${m[2]}.tsx`]),
  );
  const routes = [...src.matchAll(/<Route path="([^"]+)" element=\{(.+)\} \/>/g)]
    .filter(([, route]) => route !== "*")
    .map(([, route, element]) => ({
      path: route,
      pages: [...new Set([...element.matchAll(/<(\w+)/g)].map((m) => lazy.get(m[1])).filter(Boolean))],
    }));
  const files = new Map();
  for (const r of routes.filter((x) => x.path !== "/")) {
    const file = routePage(r.path);
    if (files.has(file)) throw new Error(`route-table: ${files.get(file)} and ${r.path} would share ${file}`);
    files.set(file, r.path);
  }
  return routes;
}
