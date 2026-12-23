/**
 * Before any local spec runs: the Supabase stack must be on this machine, and both dev
 * servers must be pointed at it. A dev server started from a normal .env would point at
 * production, so its Supabase URL is read back from the module Vite serves.
 * A built app (`vite preview`) serves no modules: its address is read from its entry script,
 * and any hosted Supabase address there refuses the run (2026-12-23).
 */
import { readFileSync } from "node:fs";
import { ADMIN_URL, BUYER_URL, assertLocal, sql, stack } from "./stack";

async function servedSupabaseUrl(base: string): Promise<string> {
  const res = await fetch(`${base}/src/lib/supabase.ts`);
  if (!res.ok) throw new Error(`${base} isn't serving the app (HTTP ${res.status}). Start it as scripts/local-stack/README.md says.`);
  const text = await res.text();
  const url = text.match(/"VITE_SUPABASE_URL":\s*"([^"]+)"/)?.[1] ?? (await builtSupabaseUrl(base, text));
  if (!url) throw new Error(`${base}: couldn't read VITE_SUPABASE_URL from the served app.`);
  return url;
}

async function builtSupabaseUrl(base: string, html: string): Promise<string | undefined> {
  const entry = html.match(/<script type="module"[^>]*\ssrc="([^"]+)"/)?.[1];
  if (!entry) return undefined;
  const js = await (await fetch(new URL(entry, base))).text();
  // A hosted project first: assertLocal() then refuses it.
  return (js.match(/https:\/\/[a-z0-9]{20}\.supabase\.(?:co|in)/) ?? js.match(/http:\/\/(?:127\.0\.0\.1|localhost):\d+/))?.[0];
}

export default async function globalSetup(): Promise<void> {
  const s = stack();
  const health = await fetch(`${s.API}/auth/v1/health`, { headers: { apikey: s.ANON } }).catch(() => null);
  if (!health?.ok) throw new Error(`The local stack at ${s.API} isn't answering. Run the stack first.`);
  for (const base of [BUYER_URL, ADMIN_URL]) {
    const url = await servedSupabaseUrl(base);
    assertLocal(url);
    if (url.replace(/\/$/, "") !== s.API.replace(/\/$/, "")) {
      throw new Error(`${base} points at ${url}, not the local stack ${s.API}.`);
    }
  }
  // Earlier runs' fixtures step out of the review queues, so this run's own are on the first page.
  sql(readFileSync("scripts/local-stack/tidy-leftovers.sql", "utf8"));
}
