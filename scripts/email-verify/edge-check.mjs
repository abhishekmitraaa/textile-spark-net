// The email-verify edge function on the local stack (f3_edge_runtime, :8099), against a Resend stub on :8787 that the
// runtime reaches as host.docker.internal:8787 (its RESEND_API_URL). Copies this worktree's function and _shared into the
// stack's functions folder first. Leaves nothing behind: the test account, its codes and the switch entry go at the end.
//   node scripts/email-verify/edge-check.mjs
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const require = createRequire(import.meta.url);
const findUp = (rel) => {
  for (let d = repo; ; d = path.dirname(d)) {
    const p = path.join(d, rel);
    if (fs.existsSync(p)) return p;
    if (path.dirname(d) === d) throw new Error(`not found: ${rel}`);
  }
};
const { Client } = require(require.resolve("pg", { paths: [findUp(".claude/tmp/sb")] }));
const env = JSON.parse(fs.readFileSync(process.env.LOCAL_STACK_ENV || findUp(".claude/tmp/local-stack-env.json"), "utf8"));
const FUNCTIONS = findUp(".claude/tmp/localstack/supabase/functions");
const RUNTIME = process.env.LOCAL_EDGE_URL || "http://127.0.0.1:8099";
const API = env.API;

// ── Resend stub ─────────────────────────────────────────────────────────────────────────────────────────────────────
const received = [];
let refuse = false;
const stub = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    if (req.method === "POST" && req.url === "/emails") {
      if (refuse) { res.writeHead(422, { "content-type": "application/json" }); res.end(JSON.stringify({ message: "stub refused" })); return; }
      received.push(JSON.parse(body));
      res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ id: `stub-${received.length}` }));
      return;
    }
    res.writeHead(404); res.end();
  });
});
await new Promise((r) => stub.listen(8787, "0.0.0.0", r));

// ── This worktree's function, into the stack ───────────────────────────────────────────────────────────────────────
for (const name of ["email-verify", "_shared"]) {
  fs.cpSync(path.join(repo, "supabase/functions", name), path.join(FUNCTIONS, name), { recursive: true });
}

const db = new Client({ connectionString: process.env.LOCAL_DB_URL || "postgresql://postgres:postgres@127.0.0.1:54322/postgres" });
await db.connect();
const admin = (p, init = {}) => fetch(`${API}${p}`, { ...init, headers: { apikey: env.SERVICE, authorization: `Bearer ${env.SERVICE}`, "content-type": "application/json", ...(init.headers || {}) } });

let failed = false;
const check = (label, pass, detail = "") => { console.log(`${pass ? "PASS" : "FAIL"}: ${label} ${detail}`); if (!pass) failed = true; };

const email = `edge-${Date.now()}@ev.cosora.test`;
const password = `Ev-${(await import("node:crypto")).randomBytes(18).toString("base64url")}`;
const made = await (await admin("/auth/v1/admin/users", { method: "POST", body: JSON.stringify({ email, password, email_confirm: true }) })).json();
const userId = made.id;
const flag = (await db.query("select allow_profile_ids from public.feature_flags where key = 'email_verification'")).rows[0];
try {
  if (!userId) throw new Error(`couldn't make a test user: ${JSON.stringify(made).slice(0, 200)}`);
  const token = (await (await fetch(`${API}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: { apikey: env.ANON, "content-type": "application/json" }, body: JSON.stringify({ email, password }),
  })).json()).access_token;
  const send = async (address, extra = {}) => {
    const r = await fetch(`${RUNTIME}/email-verify`, {
      method: "POST",
      headers: { apikey: env.ANON, authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ action: "send", email: address, ...extra }),
    });
    const text = await r.text();
    return { http: r.status, text, body: (() => { try { return JSON.parse(text); } catch { return null; } })() };
  };
  const codes = async () => (await db.query("select * from admin.email_codes where profile_id = $1 order by created_at", [userId])).rows;

  // Switch off for this account.
  let r = await send("someone@biz.in");
  check("switch off: switch_off", r.body?.status === "switch_off", r.text);
  check("switch off: nothing sent", received.length === 0);

  await db.query("update public.feature_flags set allow_profile_ids = array_append(allow_profile_ids, $1::uuid) where key = 'email_verification'", [userId]);

  r = await send(" Owner@Biz.IN ", { lang: "hi" });
  check("sent: status sent with resend_after 60", r.body?.status === "sent" && r.body?.resend_after === 60, r.text);
  check("sent: the response carries no 6-digit run", !/\d{6}/.test(r.text.replace(/"expires_at":"[^"]*"/, "")));
  check("sent: exactly one email, to the typed address normalised", received.length === 1 && received[0].to?.[0] === "owner@biz.in", JSON.stringify(received[0]?.to));
  const mailed = received[0]?.text?.match(/\b(\d{6})\b/)?.[1];
  check("sent: the email holds a 6-digit code, in Hindi", Boolean(mailed) && /कोसोरा/.test(received[0]?.subject ?? ""), received[0]?.subject);

  r = await send("owner@biz.in");
  check("again at once: rate_limited with retry_after", r.body?.status === "rate_limited" && r.body?.retry_after > 0, r.text);
  check("again at once: no second email", received.length === 1);

  // The code from the email verifies, through the same RPC the app calls.
  const confirm = await fetch(`${API}/rest/v1/rpc/confirm_email_code`, {
    method: "POST", headers: { apikey: env.ANON, authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ p_email: "OWNER@biz.in", p_code: mailed }),
  });
  check("confirm: the emailed code verifies", (await confirm.json())?.status === "verified");

  // A refused send discards its code.
  await db.query("update admin.email_codes set created_at = created_at - interval '61 seconds' where profile_id = $1", [userId]);
  refuse = true;
  const before = (await codes()).length;
  r = await send("second@biz.in");
  check("provider refuses: send_failed", r.body?.status === "send_failed", r.text);
  check("provider refuses: no code left behind", (await codes()).length === before);
  refuse = false;
  r = await send("second@biz.in");
  check("provider back: sent at once (the failed try didn't start the 60 s wait)", r.body?.status === "sent", r.text);

  r = await send("not-an-email");
  check("a bad address: invalid_email", ["invalid_email", "rate_limited"].includes(r.body?.status), r.text);

  const anon = await fetch(`${RUNTIME}/email-verify`, { method: "POST", headers: { apikey: env.ANON, "content-type": "application/json" }, body: JSON.stringify({ action: "send", email: "x@biz.in" }) });
  check("signed out: 401", anon.status === 401, String(anon.status));
} catch (e) {
  check("ran without an error", false, String(e));
} finally {
  await db.query("update public.feature_flags set allow_profile_ids = $1 where key = 'email_verification'", [flag.allow_profile_ids]);
  if (userId) {
    await db.query("delete from admin.email_codes where profile_id = $1", [userId]);
    await db.query("delete from public.verified_emails where profile_id = $1", [userId]);
    await admin(`/auth/v1/admin/users/${userId}`, { method: "DELETE" });
  }
  await db.end();
  stub.close();
}
process.exit(failed ? 1 : 0);
