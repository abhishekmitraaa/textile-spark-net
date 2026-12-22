// Built for Node by scripts/route-pages.mjs, never shipped to a browser (phone speed, 2026-12-01). It draws a route's
// first screen from the app's own components, exactly as a signed-out English visitor's browser first renders it, and
// records the public reads the app starts with for that route.
import { PassThrough } from "node:stream";
import { renderToPipeableStream } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import { QueryClient } from "@tanstack/react-query";
import App from "./App";
import { proxiedUrl as proxied } from "./lib/publicData";
import { prefetchRouteData } from "./lib/routeData";
import { HOME_LD } from "./lib/structuredData";

/** Each route's title, description, canonical address and robots, and the landing page's facts (lib/seo.ts). */
export { seoFor } from "./lib/seo";
export const homeLd = HOME_LD;

export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;

/** The edge-cache address of a signed-out read, or null for anything that must go to Supabase itself. */
export const proxiedUrl = (url: string, method: string, headers: Headers, body: unknown) =>
  proxied(url, method, headers, body, supabaseUrl, import.meta.env.VITE_SUPABASE_ANON_KEY as string);

/** The route's HTML once every lazily loaded page in it has arrived. */
export function renderRoute(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let failed: unknown = null;
    const out = new PassThrough();
    const chunks: Buffer[] = [];
    out.on("data", (c: Buffer) => chunks.push(c));
    out.on("end", () => (failed ? reject(failed) : resolve(Buffer.concat(chunks).toString("utf8"))));
    const { pipe } = renderToPipeableStream(
      <App router={({ children }) => <StaticRouter location={url}>{children}</StaticRouter>} />,
      {
        onAllReady: () => pipe(out),
        onShellError: reject,
        onError: (e) => { failed = e; },
      },
    );
  });
}

/** The requests prefetchRouteData() starts for a route; the caller's fetch records them and answers with nothing. */
export async function startRouteReads(pathname: string, search: string): Promise<void> {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  prefetchRouteData(qc, pathname, search);
  // Some reads start after an import(): wait for them, and for what they start.
  for (let quiet = 0; quiet < 10; ) {
    await new Promise((r) => setTimeout(r, 20));
    quiet = qc.isFetching() ? 0 : quiet + 1;
  }
}
