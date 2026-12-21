// Supabase Edge Function: email-verify  (verify_jwt = true)
//
// Sends the 6-digit code that proves an email address belongs to the signed-in account (Mitra, 2026-12-21;
// documentation/email-verification-design-2026-12-21.md). The database makes the code and keeps only its hash
// (public.issue_email_code, service role only); this function emails it through Resend and never returns it. The
// person types it back, and public.confirm_email_code (a plain RPC from the app) checks it.
//
// It sends directly, like account-deletion and support-receipt, not through the notification outbox: the person is
// waiting on the screen and needs to know at once whether the code went.
//
// POST { action: "send", email, lang? }  (lang: the app's language, "en" | "hi" | "gu"; it only picks the email's words)
// Every outcome answers 200 with a `status` (supabase.functions.invoke drops the body of an error response):
//   sent { expires_at, resend_after }            the provider accepted it (accepted is not delivered)
//   not_configured                               no Resend key: nothing was made
//   send_failed                                  the provider refused or couldn't be reached: the code was discarded
//   switch_off | invalid_email | deleted | already_verified | rate_limited { retry_after } | too_many_codes
//   | address_limit                              from issue_email_code
// 401 { error: "sign_in_required" } without a signed-in user.
//
// Secrets: RESEND_API_KEY, RESEND_FROM (see _shared/resend.ts); SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.

import { resendConfigured, sendEmail } from "../_shared/resend.ts";
import { verifiedUserId } from "../_shared/auth.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "content-type": "application/json" } });
}

const REST = (key: string) => ({ apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" });

type Lang = "en" | "hi" | "gu";

// Cosora's own words and the code, nothing the person typed besides the address it goes to (claude.md: "Nothing one
// user wrote leaves the app in a message to another"): the address may be someone else's.
const COPY: Record<Lang, { subject: string; lines: (code: string) => string[] }> = {
  en: {
    subject: "Your Cosora verification code",
    lines: (code) => [
      `Your Cosora verification code is ${code}.`,
      "It works for 10 minutes.",
      "Someone entered this email address on Cosora. If it wasn't you, ignore this email; nothing will happen.",
    ],
  },
  hi: {
    subject: "आपका कोसोरा सत्यापन कोड",
    lines: (code) => [
      `आपका कोसोरा सत्यापन कोड ${code} है।`,
      "यह 10 मिनट तक काम करेगा।",
      "किसी ने कोसोरा पर यह ईमेल पता डाला है। अगर वह आप नहीं थे, तो इस ईमेल को अनदेखा करें; कुछ नहीं होगा।",
    ],
  },
  gu: {
    subject: "તમારો કોસોરા ચકાસણી કોડ",
    lines: (code) => [
      `તમારો કોસોરા ચકાસણી કોડ ${code} છે.`,
      "તે 10 મિનિટ સુધી કામ કરશે.",
      "કોઈએ કોસોરા પર આ ઈમેલ સરનામું દાખલ કર્યું છે. જો તે તમે ન હતા, તો આ ઈમેલને અવગણો; કંઈ નહીં થાય.",
    ],
  },
};

const RESEND_AFTER_SECONDS = 60;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json({ error: "server_misconfigured" }, 500);

  const userId = await verifiedUserId(req, url, serviceKey);
  if (!userId) return json({ error: "sign_in_required" }, 401);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
  if (body.action !== "send") return json({ error: "unknown_action" }, 400);
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const lang: Lang = body.lang === "hi" || body.lang === "gu" ? body.lang : "en";

  // Before anything is made: without a key no code could reach anyone.
  if (!resendConfigured()) return json({ status: "not_configured" });

  const issued = await fetch(`${url}/rest/v1/rpc/issue_email_code`, {
    method: "POST", headers: REST(serviceKey), body: JSON.stringify({ p_profile: userId, p_email: email }),
  });
  if (!issued.ok) {
    console.error("email-verify: issue failed", issued.status, (await issued.text()).slice(0, 200));
    return json({ status: "error" });
  }
  const r = await issued.json();
  if (r?.status !== "ok") {
    // A refusal carries no code; pass on only what the screen needs.
    return json(r?.status === "rate_limited" ? { status: r.status, retry_after: r.retry_after } : { status: r?.status ?? "error" });
  }

  const copy = COPY[lang];
  const lines = copy.lines(r.code);
  const sent = await sendEmail({
    to: email,
    subject: copy.subject,
    text: `${lines.join("\n\n")}\n\nCosora`,
    html: `${lines.map((l) => `<p>${l.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!)}</p>`).join("")}<p>Cosora</p>`,
  });
  if (sent.status === "sent") {
    return json({ status: "sent", expires_at: r.expires_at, resend_after: RESEND_AFTER_SECONDS });
  }

  // Not sent: the code must not stay live, or count toward the limits.
  const discarded = await fetch(`${url}/rest/v1/rpc/discard_email_code`, {
    method: "POST", headers: REST(serviceKey), body: JSON.stringify({ p_id: r.id }),
  });
  if (!discarded.ok) console.error("email-verify: discard failed", discarded.status);
  if (sent.status === "send_failed") console.error("email-verify: send failed", sent.message.slice(0, 200));
  return json({ status: sent.status === "not_configured" ? "not_configured" : "send_failed" });
});
