// Two codes asked for at the same moment must not both go out (the rule: a limit that counts rows is checked under a
// lock, and a test of it forces the overlap). Session A issues a code and holds its transaction open; session B asks
// for another for the same account and must wait, then answer rate_limited. Local stack only; leaves nothing behind.
//   node scripts/email-verify/race.mjs
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { Client } = require(require.resolve("pg", { paths: ["../../.claude/tmp/sb", "../../../.claude/tmp/sb", ".claude/tmp/sb"] }));

const DB = process.env.LOCAL_DB_URL || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const a = new Client({ connectionString: DB });
const b = new Client({ connectionString: DB });
const admin = new Client({ connectionString: DB });
await Promise.all([a.connect(), b.connect(), admin.connect()]);

const asService = "select set_config('request.jwt.claims', '{\"role\":\"service_role\"}', true), set_config('request.jwt.claim.role', 'service_role', true)";
const user = (await admin.query(`insert into auth.users (id, email, email_confirmed_at, aud, role, raw_user_meta_data, is_sso_user, is_anonymous,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  values (gen_random_uuid(), 'race-' || left(gen_random_uuid()::text, 8) || '@phone.cosora.invalid', now(), 'authenticated', 'authenticated',
    '{}'::jsonb, false, false, now(), now(), '', '', '', '') returning id`)).rows[0].id;
const flagBefore = (await admin.query("select enabled, allow_profile_ids from public.feature_flags where key = 'email_verification'")).rows[0];
await admin.query("update public.feature_flags set allow_profile_ids = array_append(allow_profile_ids, $1::uuid) where key = 'email_verification'", [user]);

let failed = false;
const check = (label, pass, detail = "") => { console.log(`${pass ? "PASS" : "FAIL"}: ${label} ${detail}`); if (!pass) failed = true; };
try {
  await a.query("begin"); await a.query(asService);
  const first = (await a.query("select public.issue_email_code($1, 'race@biz.in') r", [user])).rows[0].r;
  check("A: the first code is issued", first.status === "ok");

  await b.query("begin"); await b.query(asService);
  let settled = false;
  const second = b.query("select public.issue_email_code($1, 'race@biz.in') r", [user]).then((x) => { settled = true; return x.rows[0].r; });
  await new Promise((r) => setTimeout(r, 700));
  check("B: waits while A holds its transaction", settled === false);
  await a.query("commit");
  const r2 = await second;
  await b.query("commit");
  check("B: then answers rate_limited, not a second code", r2.status === "rate_limited", JSON.stringify(r2));
  const n = (await admin.query("select count(*)::int n from admin.email_codes where profile_id = $1", [user])).rows[0].n;
  check("only one code exists", n === 1, `(${n})`);
} finally {
  await admin.query("update public.feature_flags set allow_profile_ids = $1 where key = 'email_verification'", [flagBefore.allow_profile_ids]);
  await admin.query("delete from admin.email_codes where profile_id = $1", [user]);
  await admin.query("delete from public.profiles where id = $1", [user]).catch(() => {});
  await admin.query("delete from auth.users where id = $1", [user]);
  await Promise.all([a.end(), b.end(), admin.end()]);
}
process.exit(failed ? 1 : 0);
