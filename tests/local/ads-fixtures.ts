/**
 * Accounts for the ads specs, on an e-mail domain of each spec's own. Not @cosora.test: the local stack is shared with
 * other sessions, and every local spec run's global-setup (tidy-leftovers.sql) steps those accounts out of the feeds and
 * archives their campaigns, half-way through these specs the first time (2026-12-18).
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import type { Plan, Who } from "./vendor-ft-fixtures";
import { sql, stack } from "./stack";

export function adsAccounts(DOMAIN: string) {
  /** Every row this spec's accounts own, by cleanup.sql's rule, for this spec's domain. */
  function cleanup(): void {
    sql(readFileSync("scripts/vendor-feature-test/cleanup.sql", "utf8").replaceAll("'vft-%@cosora.test'", `'%@${DOMAIN}'`));
  }

  /** An account that finished sign-up (onboarded, Terms accepted), on this spec's own e-mail domain. */
  async function account(tag: string, role: "buyer" | "seller"): Promise<string> {
    const s = stack();
    const email = `${tag}-${Date.now().toString(36)}@${DOMAIN}`;
    const admin = createClient(s.API, s.SERVICE, { auth: { persistSession: false } });
    const { data, error } = await admin.auth.admin.createUser({
      email, password: s.PASSWORD, email_confirm: true, user_metadata: { active_role: role, full_name: `${tag} test` },
    });
    if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
    const id = data.user.id;
    sql(`update public.profiles set onboarded = true, terms_version = public.buyer_terms_version(), terms_accepted_at = now() where id = '${id}';
         insert into public.terms_acceptances (profile_id, terms_version, source) values ('${id}', public.buyer_terms_version(), 'signup');`);
    return email;
  }

  async function signIn(email: string): Promise<Who> {
    const s = stack();
    const anon = createClient(s.API, s.ANON, { auth: { persistSession: false } });
    const signedIn = await anon.auth.signInWithPassword({ email, password: s.PASSWORD });
    if (signedIn.error || !signedIn.data.session) throw new Error(`${email}: ${signedIn.error?.message}`);
    return { id: signedIn.data.user!.id, email, session: signedIn.data.session };
  }

  /** A buyer who finished sign-up, with these interests (IT, Software & SaaS is the fixtures' listings' category). */
  async function buyer(tag: string, interests = "it-software"): Promise<Who> {
    const who = await signIn(await account(tag, "buyer"));
    sql(`insert into public.buyer_profiles (id, preferred_categories) values ('${who.id}', '{${interests}}')
         on conflict (id) do update set preferred_categories = excluded.preferred_categories;`);
    return who;
  }

  /** A registered seller (as vendor-ft-fixtures' seller(), on this spec's own e-mail domain). */
  async function seller(tag: string, plan: Plan = "free", opts: { pan?: boolean } = {}): Promise<Who> {
    const email = await account(tag, "seller");
    const id = sql(`select id from auth.users where email = '${email}'`).trim();
    sql(`insert into public.vendor_profiles (id, brand_name, city, country, business_type, onboarding_complete)
           values ('${id}', '${tag} Textiles', 'Surat', 'India', 'Manufacturer', true) on conflict (id) do nothing;
         update public.vendor_profiles set state = 'Gujarat', owner_name = 'Adt ${tag}',
           about = 'We weave cotton and linen fabric in Surat.' where id = '${id}';
         insert into public.vendor_contracts (vendor_id, signed_name, agreement_version) values ('${id}', 'Adt ${tag}', 'v1');`);
    if (plan !== "free") {
      sql(`insert into public.vendor_subscriptions (vendor_id, plan_id, billing_cycle, status, current_period_start, current_period_end)
           values ('${id}', '${plan}', 'monthly', 'active', now() - interval '2 days', now() + interval '28 days');`);
    }
    if (opts.pan) {
      sql(`insert into public.vendor_documents (vendor_id, doc_type, file_url) values ('${id}', 'pan', '${id}/kyc/pan.jpg');
           set session_replication_role = replica;
           update public.vendor_documents set verified = true, reviewed_at = now() where vendor_id = '${id}' and doc_type = 'pan';
           set session_replication_role = origin;`);
    }
    return signIn(email);
  }

  return { cleanup, buyer, seller, signIn };
}
