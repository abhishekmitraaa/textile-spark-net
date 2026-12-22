// ─────────────────────────────────────────────────────────────
// Display currency (Phase 20 of the My Profile brief, 2026-09-24, MPF-11).
//
// A buyer's Regional Settings currency (₹ INR, $ USD, € EUR, £ GBP) converts the
// INR prices the buyer app DISPLAYS, using the daily rates in public.fx_rates
// (the fx-rates-refresh edge function, from the ECB's euro reference rates via
// Frankfurter).
//
// DISPLAY ONLY. Every price is set, quoted, paid, settled and invoiced in INR:
// vendor payment terms, Cosora's own plans and GST invoices do not change. So a
// converted figure is always marked "≈", and the page says so
// (ConvertedPriceNote). Amounts a buyer types (an RFQ budget) stay INR.
//
// With INR chosen, nothing chosen, or no rates yet, every call site gets back the
// exact INR text it rendered before this existed (DisplayCurrencyContext).
// ─────────────────────────────────────────────────────────────

export type CurrencyCode = "INR" | "USD" | "EUR" | "GBP";
const CODES: readonly CurrencyCode[] = ["INR", "USD", "EUR", "GBP"];

/** "$ USD", the form Regional Settings stores, → "USD". Unset or unknown → INR. */
export function currencyCodeOf(setting: string | null | undefined): CurrencyCode {
  const code = (setting ?? "").trim().split(/\s+/).pop()?.toUpperCase();
  return CODES.includes(code as CurrencyCode) ? (code as CurrencyCode) : "INR";
}

/** A price's own currency as the app stores it ("₹" on products and quotes). */
export function isInrSymbol(currency: string | null | undefined): boolean {
  const c = (currency ?? "₹").trim().toUpperCase();
  return c === "₹" || c === "INR" || c === "RS" || c === "RS.";
}

export interface FxRates {
  /** Units of each currency per rupee; INR is 1. */
  rates: Partial<Record<CurrencyCode, number>>;
  /** The day the source published these rates (YYYY-MM-DD). */
  ratesDate: string;
  /** When Cosora last refreshed them. */
  updatedAt: string;
}

/**
 * A listing, ad or quote price as stored: "₹500", or "₹12.50" when it has paise (2026-10-19: every price was
 * rounded to whole rupees, so ₹12.50 showed as ₹13). Grouped the Indian way since 2026-12-22 ("₹90,000", "₹1,20,000"):
 * a long price without commas has to be counted digit by digit.
 */
export function priceText(currency: string, value: number): string {
  const amount = Number.isInteger(value) ? String(value) : value.toFixed(2);
  return currency + amount.replace(/\B(?=(\d\d)*\d{3}(\.|$))/g, ",");
}

/** The number in a price as shown ("₹1,20,000" → 120000, "₹12.50" → 12.5), 0 when there is none ("Price on request"). */
export function priceNumber(text: string | null | undefined): number {
  return Number(/\d[\d,]*(?:\.\d+)?/.exec(text ?? "")?.[0].replace(/,/g, "") ?? 0);
}

/**
 * A requirement's budget per unit, without the "/unit" (2026-12-12). One end missing or 0 reads "Up to ₹200" /
 * "From ₹100"; equal ends read as one price ("₹25", never "₹25–₹25"); neither reads null, so the caller shows nothing.
 * "Up to {0}" and "From {0}" are in external-strings.json → computed.
 */
export function budgetRangeText(min: number | null | undefined, max: number | null | undefined, currency = "₹"): string | null {
  const lo = min != null && min > 0 ? Number(min) : null;
  const hi = max != null && max > 0 ? Number(max) : null;
  if (lo == null && hi == null) return null;
  if (lo == null) return `Up to ${priceText(currency, hi!)}`;
  if (hi == null) return `From ${priceText(currency, lo)}`;
  if (lo === hi) return priceText(currency, lo);
  return `${priceText(currency, Math.min(lo, hi))}–${priceText(currency, Math.max(lo, hi))}`;
}

/**
 * An amount in `currency`. INR is formatINR's exact shape (en-IN grouping, no
 * paise), and formatINR now calls this. Other currencies show cents, since a
 * converted unit price is often a few dollars.
 */
export function formatCurrency(amount: number, currency: CurrencyCode): string {
  // Kept: building one is slow, and a page of cards asks for the same one many times (phone speed, 2026-12-01).
  let format = formatters.get(currency);
  if (!format) {
    format = new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
      style: "currency", currency, maximumFractionDigits: currency === "INR" ? 0 : 2,
    });
    formatters.set(currency, format);
  }
  return format.format(amount);
}
const formatters = new Map<CurrencyCode, Intl.NumberFormat>();

/**
 * `amountInInr` shown in `currency`, or null when there is no rate for it.
 * Plain formatting: the "≈" and the display-only note are the caller's job.
 */
export function formatInCurrency(amountInInr: number, currency: CurrencyCode, fx?: FxRates | null): string | null {
  if (!Number.isFinite(amountInInr)) return null;
  if (currency === "INR") return formatCurrency(amountInInr, "INR");
  const rate = fx?.rates[currency];
  if (!rate || !Number.isFinite(rate)) return null;
  return formatCurrency(amountInInr * rate, currency);
}

/** "24 Sep": the day a set of rates was published (a YYYY-MM-DD date). */
export function formatRateDate(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
}

// "₹450", "₹ 450", "₹1,200.50": the app's own INR price text.
const INR_AMOUNT = /₹\s?(\d[\d,]*(?:\.\d+)?)/g;

/**
 * Every ₹ amount in `text` converted, "≈" before the first:
 * "₹5,000 - ₹50,000" → "≈ $52.11 - $521.05". Unchanged if nothing matches or a
 * rate is missing.
 */
export function convertInrText(text: string, currency: CurrencyCode, fx?: FxRates | null): string {
  if (currency === "INR" || typeof text !== "string") return text;
  let first = true;
  let failed = false;
  const out = text.replace(INR_AMOUNT, (whole, n: string) => {
    const converted = formatInCurrency(Number(n.replace(/,/g, "")), currency, fx);
    if (converted == null) { failed = true; return whole; }
    const s = first ? `≈ ${converted}` : converted;
    first = false;
    return s;
  });
  return failed ? text : out;
}

/**
 * What a buyer reads for a listing without a price (2026-12-20: a listing needs only a photo and a name, so its price
 * may come later). Never "₹0" and never a bare dash.
 */
export const PRICE_ON_REQUEST = "Price on request";

/** Sorts by price, lowest (1) or highest (-1) first; a listing without one (0) goes last either way, as the database sorts. */
export const byPrice = (dir: 1 | -1) => (a: { priceValue: number }, b: { priceValue: number }) =>
  Number(!(a.priceValue > 0)) - Number(!(b.priceValue > 0)) || dir * (a.priceValue - b.priceValue);
