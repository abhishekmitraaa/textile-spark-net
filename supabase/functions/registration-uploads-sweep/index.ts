// Supabase Edge Function: registration-uploads-sweep
//
// Deletes registration uploads that nothing uses, 30 days after they were uploaded (Mitra, 2026-11-29: "yes add a
// cleanup"; migration 20261129100000_registration_uploads_sweep.sql says what counts as unused and why). Posted to by
// the daily pg_cron job `registration-uploads-sweep` with the service-role key from Vault.
//
//   1. registration_uploads_sweep_due() lists what may go (at most 51 rows, oldest first).
//   2. More than MAX_PER_RUN due: nothing is deleted and the run is recorded as "braked". So many unused files at
//      once means something is wrong (a renamed column the check can't see, a bug), and a person should look first.
//   3. Otherwise each file is deleted through the Storage API (a row deleted from storage.objects strands the file),
//      after checking again that its path is inside one of the registration folders.
//   4. registration_uploads_sweep_record() logs the run in admin.registration_upload_sweeps.
//
// Body { "dry_run": true } lists and records without deleting. The handler requires a service_role JWT on top of the
// platform's verify_jwt gate (supabase/config.toml). Platform secrets only: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
// No imports, like support-sweep.

const MAX_PER_RUN = 50;
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const ALLOWED: Record<string, RegExp> = {
  "product-images": new RegExp(`^${UUID}/(office|onboarding-product)/[^/]+$`),
  "business-docs": new RegExp(`^${UUID}/(kyc|contract)/[^/]+$`),
  catalogues: new RegExp(`^${UUID}/[^/]+\\.pdf$`),
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "content-type": "application/json" } });
}

// Reads the `role` claim WITHOUT verifying the signature. Sound only because config.toml sets verify_jwt = true for
// this function, so the platform has already checked the token.
function jwtRole(authHeader: string | null): string | null {
  if (!authHeader?.startsWith("Bearer ")) return null;
  const parts = authHeader.slice(7).split(".");
  if (parts.length !== 3) return null;
  try {
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)))?.role ?? null;
  } catch {
    return null;
  }
}

interface Due {
  bucket: string;
  name: string;
  bytes: number;
  uploaded_at: string;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (jwtRole(req.headers.get("Authorization")) !== "service_role") {
    return json({ error: "service_role_required" }, 403);
  }

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !key) return json({ error: "server_misconfigured" }, 500);
  const headers = { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" };

  let dryRun = false;
  try {
    const body = await req.json();
    dryRun = body?.dry_run === true;
  } catch { /* empty body: a real run */ }

  const rpc = async <T>(name: string, args: Record<string, unknown>): Promise<T> => {
    const res = await fetch(`${url}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(args) });
    if (!res.ok) throw new Error(`${name} answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return (await res.json()) as T;
  };
  const record = (status: string, found: number, files: Due[], detail?: string) =>
    rpc<number>("registration_uploads_sweep_record", {
      p_status: status, p_dry_run: dryRun, p_found: found, p_files: files, p_detail: detail ?? null,
    }).catch((e) => console.error(`[registration-uploads-sweep] could not record the run: ${String(e).slice(0, 200)}`));

  let due: Due[];
  try {
    due = await rpc<Due[]>("registration_uploads_sweep_due", { p_limit: MAX_PER_RUN + 1 });
  } catch (e) {
    await record("error", 0, [], `list: ${String(e)}`);
    return json({ status: "error", step: "list", detail: String(e).slice(0, 300) }, 502);
  }

  if (due.length === 0) {
    await record("none", 0, []);
    return json({ status: "none", found: 0 });
  }
  if (due.length > MAX_PER_RUN) {
    await record("braked", due.length, due, `more than ${MAX_PER_RUN} files due at once: nothing deleted`);
    return json({ status: "braked", found: due.length, deleted: 0 });
  }

  const outside = due.filter((f) => !(ALLOWED[f.bucket]?.test(f.name) ?? false));
  if (outside.length > 0) {
    await record("error", due.length, outside, "paths outside the registration folders: nothing deleted");
    return json({ status: "error", step: "check", outside: outside.length }, 500);
  }
  if (dryRun) {
    await record("dry_run", due.length, due);
    return json({ status: "dry_run", found: due.length, files: due });
  }

  const deleted: Due[] = [];
  const failures: string[] = [];
  for (const bucket of Object.keys(ALLOWED)) {
    const files = due.filter((f) => f.bucket === bucket);
    if (!files.length) continue;
    const res = await fetch(`${url}/storage/v1/object/${bucket}`, {
      method: "DELETE",
      headers,
      body: JSON.stringify({ prefixes: files.map((f) => f.name) }),
    });
    if (!res.ok) {
      failures.push(`${bucket}: storage delete ${res.status}: ${(await res.text()).slice(0, 160)}`);
      continue;
    }
    // Storage answers with the objects it removed: only those count as deleted.
    const gone = new Set(((await res.json()) as { name?: string }[]).map((o) => o.name));
    for (const f of files) {
      if (gone.has(f.name)) deleted.push(f);
      else failures.push(`${bucket}/${f.name}: not removed`);
    }
  }

  const status = failures.length ? "partial" : "ok";
  await record(status, due.length, deleted, failures.length ? failures.join("; ") : undefined);
  for (const f of failures) console.warn(`[registration-uploads-sweep] ${f}`);
  return json({ status, found: due.length, deleted: deleted.length, failures });
});
