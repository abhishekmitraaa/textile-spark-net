#!/usr/bin/env node
// node scripts/webhook-retry-check.mjs: the real subscription-webhook, run locally against a stand-in database. An
// event the database couldn't save must be answered 5xx and left unfinished, or Razorpay never sends it again
// (2026-11-30: a refund or dispute refused by the region move's freeze was answered 200). Nothing leaves this machine.
import { build } from "esbuild";
import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SECRET = "local-test-secret";
const ENV = { RAZORPAY_WEBHOOK_SECRET: SECRET, SUPABASE_URL: "http://db.invalid", SUPABASE_SERVICE_ROLE_KEY: "local" };
let handler, db, calls;
globalThis.Deno = { serve: (h) => { handler = h; }, env: { get: (k) => ENV[k] } };
globalThis.fetch = async (url) => {
  const fn = String(url).match(/^http:\/\/db\.invalid\/rest\/v1\/rpc\/([a-z_]+)$/)?.[1];
  if (!fn) throw new Error(`unexpected request: ${url}`);
  calls.push(fn);
  const a = db[fn] ?? { status: 200, body: null };
  if (a === "down") throw new TypeError("connection refused");
  return new Response(JSON.stringify(a.body), { status: a.status });
};

const REFUSED = { status: 405, body: { code: "25006", message: "read-only" } };
const ok = (body) => ({ status: 200, body });
const fresh = { payment_event_record: ok({ duplicate: false }) };
const EVENTS = {
  refund: { event: "refund.processed", payload: { refund: { entity: { id: "rfnd_1", payment_id: "pay_1", amount: 5000 } } } },
  refundFailed: { event: "refund.failed", payload: { refund: { entity: { id: "rfnd_1", payment_id: "pay_1", amount: 5000 } } } },
  dispute: { event: "payment.dispute.created", payload: { dispute: { entity: { id: "disp_1", payment_id: "pay_1", amount: 5000 } } } },
  captured: { event: "payment.captured", payload: { payment: { entity: { id: "pay_1", order_id: "order_1" } } } },
};

let fail = 0;
async function check(name, evt, answers, want, badSignature = false) {
  db = answers; calls = [];
  const raw = JSON.stringify(evt);
  const sig = createHmac("sha256", badSignature ? "wrong" : SECRET).update(raw).digest("hex");
  const res = await handler(new Request("http://local/", { method: "POST", body: raw, headers: { "x-razorpay-signature": sig, "x-razorpay-event-id": "evt_1" } }));
  const text = await res.text();
  const finished = calls.includes("payment_event_finish");
  const outcome = (() => { try { return JSON.parse(text).outcome; } catch { return undefined; } })();
  const good = res.status === want.status && finished === want.finished && (want.outcome === undefined || outcome === want.outcome);
  if (!good) fail++;
  console.log(`${good ? "ok  " : "FAIL"} ${name}${good ? "" : ` (answered ${res.status}, finished=${finished}, ${text.slice(0, 90)})`}`);
}

const dir = mkdtempSync(path.join(tmpdir(), "webhook-retry-check-"));
try {
  const outfile = path.join(dir, "webhook.mjs");
  await build({ entryPoints: ["supabase/functions/subscription-webhook/index.ts"], outfile, format: "esm", platform: "node", bundle: true, logLevel: "silent" });
  await import(pathToFileURL(outfile).href);
  const retry = { status: 500, finished: false };
  // The database refuses or can't be reached: Razorpay must be asked to send it again.
  await check("refund processed, database refuses", EVENTS.refund, { ...fresh, subscription_refund_event: REFUSED }, retry);
  await check("refund processed, database down", EVENTS.refund, { ...fresh, subscription_refund_event: "down" }, retry);
  await check("refund failed, database refuses", EVENTS.refundFailed, { ...fresh, subscription_refund_event: REFUSED }, retry);
  await check("dispute, database refuses", EVENTS.dispute, { ...fresh, billing_dispute_event: REFUSED }, retry);
  await check("dispute, database down", EVENTS.dispute, { ...fresh, billing_dispute_event: "down" }, retry);
  await check("everything refused (a frozen database)", EVENTS.refund, { payment_event_record: REFUSED, subscription_refund_event: REFUSED, payment_event_finish: REFUSED }, retry);
  await check("payment captured, database refuses", EVENTS.captured, { ...fresh, subscription_fulfil: REFUSED }, retry);
  // Saved, or genuinely not ours: finished, and not sent again.
  await check("refund matched", EVENTS.refund, { ...fresh, subscription_refund_event: ok({ matched: true, invoice_id: "i" }) }, { status: 200, finished: true, outcome: "refund.processed" });
  await check("refund not ours", EVENTS.refund, { ...fresh, subscription_refund_event: ok({ matched: false }) }, { status: 200, finished: true, outcome: "not_ours" });
  await check("dispute recorded", EVENTS.dispute, { ...fresh, billing_dispute_event: ok("11111111-1111-4111-8111-111111111111") }, { status: 200, finished: true, outcome: "incident_opened" });
  await check("resent after the database came back", EVENTS.refund, { payment_event_record: ok({ duplicate: true, outcome: null }), subscription_refund_event: ok({ matched: true }) }, { status: 200, finished: true, outcome: "refund.processed" });
  await check("already handled: not handled twice", EVENTS.refund, { payment_event_record: ok({ duplicate: true, outcome: "refund.processed" }) }, { status: 200, finished: false, outcome: "refund.processed" });
  await check("wrong signature", EVENTS.refund, fresh, { status: 400, finished: false }, true);
} finally { rmSync(dir, { recursive: true, force: true }); }
console.log(fail ? `${fail} FAILED` : "all passed");
process.exit(fail ? 1 : 0);
