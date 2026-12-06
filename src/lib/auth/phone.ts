// ─────────────────────────────────────────────────────────────
// Phone-number helpers shared by the mobile + OTP sign-in (Login.tsx), the
// mobile + OTP signup (Register.tsx) and the code-entry screen (OtpVerify.tsx).
// Pure — no network. Sending and verifying codes lives in ./otp.ts only.
// ─────────────────────────────────────────────────────────────

export interface CountryCode {
  flag: string;
  code: string;
  name: string;
  /** Digits in a mobile number after the country code, without a leading 0. */
  digits: number;
}

// The list the original OTP login shipped with, unchanged. India first: it is
// the default. Each country takes its own number length (2026-10-19): the field
// took exactly 10 digits everywhere, so a Hong Kong (8), Australian or Thai (9)
// number couldn't be entered, and an 11-digit Chinese one was cut to a different
// number. Sign-in itself is unchanged; otp-dev-verify accepts any E.164 length.
export const COUNTRY_CODES: CountryCode[] = [
  { flag: "🇮🇳", code: "+91",  name: "India",          digits: 10 },
  { flag: "🇨🇳", code: "+86",  name: "China",          digits: 11 },
  { flag: "🇹🇼", code: "+886", name: "Taiwan",         digits: 9 },
  { flag: "🇯🇵", code: "+81",  name: "Japan",          digits: 10 },
  { flag: "🇺🇸", code: "+1",   name: "United States",  digits: 10 },
  { flag: "🇭🇰", code: "+852", name: "Hong Kong",      digits: 8 },
  { flag: "🇦🇺", code: "+61",  name: "Australia",      digits: 9 },
  { flag: "🇨🇦", code: "+1",   name: "Canada",         digits: 10 },
  { flag: "🇻🇳", code: "+84",  name: "Vietnam",        digits: 9 },
  { flag: "🇬🇧", code: "+44",  name: "United Kingdom", digits: 10 },
  { flag: "🇹🇭", code: "+66",  name: "Thailand",       digits: 9 },
  { flag: "🇦🇷", code: "+54",  name: "Argentina",      digits: 10 },
];

/** India's length, the default when no country is given. */
export const PHONE_DIGITS = 10;

/** How many digits the field takes for this country. */
export function phoneDigitsFor(country?: Pick<CountryCode, "digits"> | null): number {
  return country?.digits ?? PHONE_DIGITS;
}

/**
 * What the phone field stores: the national number, capped at the country's length (buyer sign-up audit item 9).
 * People paste or type numbers as they write them: "+91 99113 11001", "991-131-1001", "09911311001". So: digits
 * only; the country code dropped when it is exactly a full number with its code in front ("91" + 10 digits); leading
 * zeros dropped (a trunk prefix, never part of the number); then capped. A 10-digit number that happens to start with
 * "91" is left alone, and an accidental 11th digit is cut, not read as a country code.
 */
export function cleanPhoneDigits(raw: string, country?: (Pick<CountryCode, "digits"> & Partial<Pick<CountryCode, "code">>) | null): string {
  const cap = phoneDigitsFor(country);
  let digits = raw.replace(/\D/g, "");
  const cc = (country?.code ?? "").replace(/\D/g, "");
  if (cc === "54") return argentineNational(digits, cap).slice(0, cap);
  if (cc && digits.length === cc.length + cap && digits.startsWith(cc)) digits = digits.slice(cc.length);
  else if (cc && digits.length === cc.length + 1 + cap && digits.startsWith(cc + "0")) digits = digits.slice(cc.length);
  digits = digits.replace(/^0+/, "");
  return digits.slice(0, cap);
}

/**
 * An Argentine mobile's 10 digits (area code + number) from the ways it is written (2026-12-07; buyer ToDo "Argentina's
 * phone numbers"): "9 11 1234 5678" and "+54 9 11 1234 5678" (the 9 is the mobile marker used when dialling from
 * abroad), "011 15 1234 5678" (the trunk 0 and the local "15" after the area code). Text messages go to the 10 digits
 * alone (E.164 +541112345678), and no area code starts with 9, so a leading 9 is always the marker. The local 15 is only
 * removed from a full-length written number (12 digits), where it sits right after a 2-digit area code (11) or a 3- or
 * 4-digit one; it can't be told apart in a number typed one digit at a time, which is already cut at 10.
 */
function argentineNational(digits: string, cap: number): string {
  let d = digits;
  if (d.startsWith("54") && d.length > cap) d = d.slice(2); // the country code, written in front
  d = d.replace(/^0+/, ""); // the trunk prefix
  if (d.startsWith("9")) d = d.slice(1); // the mobile marker
  if (d.length === cap + 2) {
    if (d.startsWith("11")) {
      if (d.slice(2, 4) === "15") d = d.slice(0, 2) + d.slice(4);
    } else {
      for (const at of [3, 4]) {
        if (d.slice(at, at + 2) === "15") { d = d.slice(0, at) + d.slice(at + 2); break; }
      }
    }
  }
  return d;
}

/** A whole number for this country: exactly its length. */
export function isCompletePhone(digits: string, country?: Pick<CountryCode, "digits"> | null): boolean {
  return digits.length === phoneDigitsFor(country);
}

/** "+91" + "9876543210" → "+919876543210" (E.164, what the auth API takes). The field already capped the length. */
export function toE164(countryCode: string, digits: string): string {
  return `${countryCode}${digits.replace(/\D/g, "")}`;
}

/** "+91-9876XXXXX", as the original OTP screen showed it. */
export function maskPhone(digits: string, countryCode: string): string {
  if (digits.length < 4) return `${countryCode}${digits}`;
  return `${countryCode}-${digits.slice(0, 4)}XXXXX`;
}
