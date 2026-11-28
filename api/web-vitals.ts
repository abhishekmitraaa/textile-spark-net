/**
 * POST /api/web-vitals: one page load's speed from a visitor's browser (performance audit 2026-11-29, R-3).
 *
 * The app (src/lib/analytics/webVitalsReport.ts) sends one small JSON row with navigator.sendBeacon when the tab is
 * hidden. A beacon can't carry Supabase's headers, so it comes to the site's own origin, and this passes it to
 * web_vitals_ingest() with the public anon key. The database checks every field again and keeps a site-wide ceiling;
 * this only keeps honest mistakes and other sites' pages out (the same host rule as csp-report.ts).
 *
 * Nothing about the sender is forwarded: no IP, no user agent, no cookie, no token. Always answers 204: a browser does
 * nothing useful with an error here.
 */

type Req = {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  on?(event: string, cb: (chunk?: unknown) => void): void;
};
type Res = {
  setHeader(name: string, value: string): void;
  status(code: number): Res;
  end(): void;
};

const MAX_BODY = 4 * 1024;
const FIELDS = ["route", "lang", "side", "form", "tier", "conn", "nav", "build", "lcp", "inp", "cls", "fcp", "ttfb"];

const COSORA_HOST = /(^|\.)cosora\.in$/;
const DEPLOYMENT_HOSTS = new Set(
  [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]
    .filter((h): h is string => Boolean(h))
    .map((h) => h.toLowerCase()),
);

/** True when the request came from one of our own pages (Origin, else Referer). */
export function fromOwnPage(headers: Req["headers"]): boolean {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const from = first(headers.origin) || first(headers.referer) || "";
  try {
    const host = new URL(from).hostname.toLowerCase();
    return COSORA_HOST.test(host) || DEPLOYMENT_HOSTS.has(host);
  } catch {
    return false;
  }
}

/** The row with only the known fields, each a short string or a finite number; null when it isn't a row. */
export function cleanRow(raw: unknown): Record<string, string | number> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, string | number> = {};
  for (const k of FIELDS) {
    const v = (raw as Record<string, unknown>)[k];
    if (typeof v === "string" && v.length <= 80) out[k] = v;
    else if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
  }
  return typeof out.route === "string" ? out : null;
}

async function readBody(req: Req): Promise<string | null> {
  if (typeof req.body === "string") return req.body.length <= MAX_BODY ? req.body : null;
  if (req.body && typeof req.body === "object" && !(req.body instanceof Uint8Array)) return JSON.stringify(req.body);
  if (req.body instanceof Uint8Array) return req.body.length <= MAX_BODY ? Buffer.from(req.body).toString("utf8") : null;
  const chunks: Buffer[] = [];
  let size = 0;
  await new Promise<void>((resolve) => {
    if (!req.on) return resolve();
    req.on("data", (c) => {
      const b = Buffer.isBuffer(c) ? c : Buffer.from(String(c));
      size += b.length;
      if (size <= MAX_BODY) chunks.push(b);
    });
    req.on("end", () => resolve());
    req.on("error", () => resolve());
  });
  return chunks.length && size <= MAX_BODY ? Buffer.concat(chunks).toString("utf8") : null;
}

export default async function handler(req: Req, res: Res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.status(req.method === "OPTIONS" ? 204 : 405).end();
    return;
  }
  try {
    const url = process.env.VITE_SUPABASE_URL;
    const key = process.env.VITE_SUPABASE_ANON_KEY;
    const text = fromOwnPage(req.headers) ? await readBody(req) : null;
    const row = text ? cleanRow(JSON.parse(text)) : null;
    if (row && url && key) {
      await fetch(`${url.replace(/\/+$/, "")}/rest/v1/rpc/web_vitals_ingest`, {
        method: "POST",
        headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ p_rows: [row] }),
      });
    }
  } catch {
    // Malformed or oversized rows are dropped.
  }
  res.status(204).end();
}
