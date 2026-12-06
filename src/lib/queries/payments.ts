import { supabase } from "@/lib/supabase";
import { brandHex } from "@/lib/brand";

// ─────────────────────────────────────────────────────────────
// Razorpay checkout for vendor ad purchases.
//
// Flow: create-order (server computes the amount) → Razorpay Checkout →
// verify-payment (server verifies the signature and publishes the campaigns).
// Until the RAZORPAY_* secrets are set, create-order returns {configured:false}
// and the caller falls back to the simulated checkout. See the edge functions
// in supabase/functions/razorpay-*.
// ─────────────────────────────────────────────────────────────

export interface AdItem {
  productId: string;
  title: string;
  imageUrl: string | null;
}

export interface AdSpec {
  placementIds: string[];
  days: number;
  items: AdItem[];
  campaignLabel?: string;
  // Real targeting (persisted on the campaign row by the edge functions).
  // targetCategories = categories.id[]; filters buyer-side ad serving where a
  // category context exists (e.g. product page). targetCities = the older,
  // plan-limited location keys, still sent where state targeting is off.
  targetCategories?: string[];
  targetCities?: string[];
  // Subscriptions P5: the states the ad reaches (india_states codes) and, on VIP,
  // countries outside India. The server holds both to the vendor's plan.
  targetStates?: string[];
  targetCountries?: string[];
  /** Direct Broadcast's messages per listing; the server clamps it (10 to 10,000). */
  messages?: number;
}

// Why the server wouldn't take an ad's reach (admin.ad_reach's reasons), in the vendor's words.
const AD_REACH_TEXT: Record<string, string> = {
  no_ads_on_plan: "Your plan can't run ad campaigns. Upgrade to a paid plan to advertise.",
  choose_state: "Choose the state this ad should reach, then try again.",
  too_many_states: "This ad targets more states than your plan reaches. Remove some, or upgrade your plan.",
  countries_need_vip: "Reaching buyers outside India is part of the VIP plan.",
  unknown_state: "One of the states chosen for this ad isn't recognised. Choose it again.",
};
export function adReachRefusal(reason: string | undefined): string {
  return AD_REACH_TEXT[reason ?? ""] ?? "We couldn't check what your plan lets this ad reach. Nothing was charged. Please try again in a minute.";
}

export interface OrderResult {
  configured: boolean;
  orderId?: string;
  keyId?: string;
  amount?: number; // paise
  currency?: string;
  /** A code took the order to ₹0: there is no Razorpay order to pay. */
  free?: boolean;
  /** Set when the discount code was refused (DiscountReason). Nothing was created. */
  discountReason?: string;
}

// Ask the server to create a Razorpay order. The full spec is recorded in a
// server-side intent (ad_orders); the amount is computed server-side, and so is
// any discount: the browser only names the code.
export async function createRazorpayOrder(spec: AdSpec, discountCode?: string): Promise<OrderResult> {
  const { data, error } = await supabase.functions.invoke("razorpay-create-order", { body: { spec, discountCode } });
  if (error) throw error;
  if (!data) return { configured: false };
  // Order matters. `not_configured` is the ONLY response that may fall back to
  // the simulated checkout — it means no keys are set yet. Every other error
  // (order_failed, intent_failed, ...) means the gateway IS live and the charge
  // failed, so it must surface. Testing `!data.configured` first would swallow
  // those into the demo branch and publish the campaigns for free.
  if (data.error === "not_configured") return { configured: false };
  // A refused code stops the purchase here, with nothing created and nothing held.
  if (data.error === "discount") return { configured: true, discountReason: data.reason ?? "unavailable" };
  // The plan doesn't let the ad reach what was chosen: nothing was created or charged (P5).
  if (data.error === "ad_reach") throw new Error(adReachRefusal(data.reason));
  // Refusals with words for the seller (not registered, a listing that isn't live, SH-095/096) say them.
  if (data.error) throw new Error(String(data.message || data.detail || data.error));
  if (!data.configured) return { configured: false };
  return {
    configured: true, orderId: data.orderId, keyId: data.keyId, amount: data.amount, currency: data.currency,
    free: Boolean(data.free),
  };
}

interface RazorpayHandlerResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}
/** What Checkout hands back for a Razorpay subscription (autopay, subscriptions P3). */
export interface RazorpaySubscriptionResponse {
  razorpay_payment_id: string;
  razorpay_subscription_id: string;
  razorpay_signature: string;
}
interface RazorpayOptions {
  key: string;
  /** A one-off order, or… */
  order_id?: string;
  /** …a Razorpay subscription (autopay): Checkout sets up the mandate and takes its first payment. */
  subscription_id?: string;
  amount?: number;
  currency?: string;
  name: string;
  description?: string;
  theme?: { color?: string };
  prefill?: { name?: string; email?: string; contact?: string };
  /** Seconds before Checkout closes itself. */
  timeout?: number;
  // Checkout answers with the order's fields or the subscription's, by which id it was given.
  handler: (r: RazorpayHandlerResponse & RazorpaySubscriptionResponse) => void;
  modal?: { ondismiss?: () => void };
}
interface RazorpayInstance { open: () => void }
declare global {
  interface Window { Razorpay?: new (opts: RazorpayOptions) => RazorpayInstance }
}

let scriptPromise: Promise<void> | null = null;
function loadRazorpayScript(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve();
    s.onerror = () => { scriptPromise = null; reject(new Error("Could not load Razorpay")); };
    document.body.appendChild(s);
  });
  return scriptPromise;
}

export interface CheckoutOpts {
  keyId: string;
  orderId: string;
  amount?: number;
  name?: string;
  description?: string;
  prefill?: { name?: string; email?: string; contact?: string };
  /** Seconds before Checkout closes itself; set when a discount code's use is held for the order. */
  timeout?: number;
}

// Opens Razorpay Checkout; resolves with the payment fields, rejects with
// Error("dismissed") if the buyer closes it.
export async function openRazorpayCheckout(opts: CheckoutOpts): Promise<RazorpayHandlerResponse> {
  // Loaded first, outside the promise: an async executor swallows a throw instead of rejecting.
  await loadRazorpayScript();
  const Razorpay = window.Razorpay;
  if (!Razorpay) throw new Error("Razorpay unavailable");
  return new Promise((resolve, reject) => {
    let done = false;
    const rzp = new Razorpay({
      key: opts.keyId,
      order_id: opts.orderId,
      amount: opts.amount,
      currency: "INR",
      name: opts.name || "Cosora",
      description: opts.description,
      // Razorpay wants a hex: the seller colour from the site theme (every Razorpay checkout is a seller's).
      theme: { color: brandHex("vendor") },
      prefill: opts.prefill,
      ...(opts.timeout ? { timeout: opts.timeout } : {}),
      handler: (r) => { done = true; resolve(r); },
      modal: { ondismiss: () => { if (!done) reject(new Error("dismissed")); } },
    });
    rzp.open();
  });
}

/**
 * Opens Razorpay Checkout for a Razorpay subscription (autopay, subscriptions P3): the
 * vendor approves the mandate and pays its first amount in one step. Resolves with the
 * payment, subscription and signature; rejects with Error("dismissed") if it is closed.
 */
export async function openRazorpaySubscriptionCheckout(opts: {
  keyId: string; subscriptionId: string; name?: string; description?: string;
  prefill?: { name?: string; email?: string; contact?: string };
}): Promise<RazorpaySubscriptionResponse> {
  await loadRazorpayScript();
  const Razorpay = window.Razorpay;
  if (!Razorpay) throw new Error("Razorpay unavailable");
  return new Promise((resolve, reject) => {
    let done = false;
    const rzp = new Razorpay({
      key: opts.keyId,
      subscription_id: opts.subscriptionId,
      name: opts.name || "Cosora",
      description: opts.description,
      theme: { color: brandHex("vendor") },
      prefill: opts.prefill,
      handler: (r) => { done = true; resolve(r); },
      modal: { ondismiss: () => { if (!done) reject(new Error("dismissed")); } },
    });
    rzp.open();
  });
}

/**
 * What razorpay-verify-payment answers for an order.
 *   retry   nothing was written (the database was briefly unreachable); the same call can
 *           be made again, and the order is still waiting.
 *   blocked the payment went through but nothing could be published (the plan can't run these
 *           ads, or `reason: "refused"`: the database turned them down); the order is in refund review.
 *   already the order was not waiting: Razorpay's own notice handled it first.
 * What the page says for each is `paidAdOutcome()` / `freeAdOutcome()` in `@/lib/adPaymentOutcome`.
 */
export interface AdPublishAnswer { ok: boolean; count?: number; error?: string; retry?: boolean; already?: boolean; blocked?: boolean; refundFlagged?: boolean; reason?: string }

/** Asks once, and twice more a moment apart while the answer is "try again". */
async function askToPublish(body: Record<string, unknown>): Promise<AdPublishAnswer> {
  let answer: AdPublishAnswer = { ok: false, error: "no_response" };
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 1500 * attempt));
    const { data, error } = await supabase.functions.invoke("razorpay-verify-payment", { body });
    if (error) throw error;
    answer = (data as AdPublishAnswer | null) ?? { ok: false, error: "no_response" };
    if (!answer.retry) break;
  }
  return answer;
}

// Live: server verifies the signature and publishes the recorded intent
// (spec/vendor come from the server, not the client).
export async function verifyRazorpayPayment(input: {
  orderId: string; paymentId: string; signature: string;
}): Promise<AdPublishAnswer> {
  return askToPublish({ orderId: input.orderId, paymentId: input.paymentId, signature: input.signature });
}

// A code took this order to ₹0, so there was no Razorpay checkout: the server
// fulfils it only if the order is the caller's, costs ₹0 and its code's use
// confirms.
export async function publishFreeAdOrder(orderId: string): Promise<AdPublishAnswer> {
  return askToPublish({ orderId, free: true });
}

// Demo (no gateway configured): publish the campaigns server-side from the spec.
// The server still owns the insert (clients can't create active ads directly),
// and applies a code through the same reservation a live order would.
export async function publishDemoAds(
  spec: AdSpec, discountCode?: string,
): Promise<{ ok: boolean; count?: number; error?: string; reason?: string; message?: string }> {
  const { data, error } = await supabase.functions.invoke("razorpay-verify-payment", {
    body: { demo: true, spec, discountCode },
  });
  if (error) throw error;
  return data ?? { ok: false, error: "no_response" };
}
