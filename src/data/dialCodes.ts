// The international calling code of every country and territory in `countries.ts`, by ISO code, so a phone field
// can show the code itself once the country is picked (seller registration, 2026-12-08: outside India the seller
// had to type it). Digits only, no "+". Places that share a code use the shared one: the NANP countries are "1"
// (their area code is part of the number people write), Kazakhstan "7", the Channel Islands and the Isle of Man
// "44", Åland "358", Svalbard "47", Vatican City "39", Western Sahara "212". The uninhabited territories take the
// code their administering country assigns (Mitra, 2026-12-08: a code for every country): Antarctica and Heard &
// McDonald Islands "672" (Australia's external territories), Bouvet Island "47". A code missing from this list
// falls back to asking for the whole number with its code.

export const DIAL_CODES: Readonly<Record<string, string>> = {
  AQ: "672", BV: "47", HM: "672",
  AF: "93", AX: "358", AL: "355", DZ: "213", AS: "1", AD: "376", AO: "244", AI: "1", AG: "1", AR: "54",
  AM: "374", AW: "297", AU: "61", AT: "43", AZ: "994", BS: "1", BH: "973", BD: "880", BB: "1", BY: "375",
  BE: "32", BZ: "501", BJ: "229", BM: "1", BT: "975", BO: "591", BA: "387", BW: "267", BR: "55", IO: "246",
  VG: "1", BN: "673", BG: "359", BF: "226", BI: "257", KH: "855", CM: "237", CA: "1", CV: "238", BQ: "599",
  KY: "1", CF: "236", TD: "235", CL: "56", CN: "86", CX: "61", CC: "61", CO: "57", KM: "269", CG: "242",
  CD: "243", CK: "682", CR: "506", CI: "225", HR: "385", CU: "53", CW: "599", CY: "357", CZ: "420", DK: "45",
  DJ: "253", DM: "1", DO: "1", EC: "593", EG: "20", SV: "503", GQ: "240", ER: "291", EE: "372", SZ: "268",
  ET: "251", FK: "500", FO: "298", FJ: "679", FI: "358", FR: "33", GF: "594", PF: "689", TF: "262", GA: "241",
  GM: "220", GE: "995", DE: "49", GH: "233", GI: "350", GR: "30", GL: "299", GD: "1", GP: "590", GU: "1",
  GT: "502", GG: "44", GN: "224", GW: "245", GY: "592", HT: "509", HN: "504", HK: "852", HU: "36", IS: "354",
  IN: "91", ID: "62", IR: "98", IQ: "964", IE: "353", IM: "44", IL: "972", IT: "39", JM: "1", JP: "81",
  JE: "44", JO: "962", KZ: "7", KE: "254", KI: "686", XK: "383", KW: "965", KG: "996", LA: "856", LV: "371",
  LB: "961", LS: "266", LR: "231", LY: "218", LI: "423", LT: "370", LU: "352", MO: "853", MG: "261", MW: "265",
  MY: "60", MV: "960", ML: "223", MT: "356", MH: "692", MQ: "596", MR: "222", MU: "230", YT: "262", MX: "52",
  FM: "691", MD: "373", MC: "377", MN: "976", ME: "382", MS: "1", MA: "212", MZ: "258", MM: "95", NA: "264",
  NR: "674", NP: "977", NL: "31", NC: "687", NZ: "64", NI: "505", NE: "227", NG: "234", NU: "683", NF: "672",
  KP: "850", MK: "389", MP: "1", NO: "47", OM: "968", PK: "92", PW: "680", PS: "970", PA: "507", PG: "675",
  PY: "595", PE: "51", PH: "63", PN: "64", PL: "48", PT: "351", PR: "1", QA: "974", RE: "262", RO: "40",
  RU: "7", RW: "250", WS: "685", SM: "378", ST: "239", SA: "966", SN: "221", RS: "381", SC: "248", SL: "232",
  SG: "65", SX: "1", SK: "421", SI: "386", SB: "677", SO: "252", ZA: "27", GS: "500", KR: "82", SS: "211",
  ES: "34", LK: "94", BL: "590", SH: "290", KN: "1", LC: "1", MF: "590", PM: "508", VC: "1", SD: "249",
  SR: "597", SJ: "47", SE: "46", CH: "41", SY: "963", TW: "886", TJ: "992", TZ: "255", TH: "66", TL: "670",
  TG: "228", TK: "690", TO: "676", TT: "1", TN: "216", TR: "90", TM: "993", TC: "1", TV: "688", UM: "1", VI: "1",
  UG: "256", UA: "380", AE: "971", GB: "44", US: "1", UY: "598", UZ: "998", VU: "678", VA: "39", VE: "58",
  VN: "84", WF: "681", EH: "212", YE: "967", ZM: "260", ZW: "263",
};

/** "AE" → "971"; null for a place with no calling code of its own (or an unknown code). */
export function dialCodeFor(countryCode: string | null | undefined): string | null {
  return (countryCode && DIAL_CODES[countryCode]) || null;
}

/** The flag emoji for an ISO code ("AE" → 🇦🇪). Kosovo (XK) has no standard flag and shows its letters. */
export function flagFor(countryCode: string): string {
  if (!/^[A-Z]{2}$/.test(countryCode) || countryCode === "XK") return countryCode;
  return String.fromCodePoint(...[...countryCode].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

// Countries whose numbers keep their leading 0 after the country code (Italy's landlines: +39 06 …). Everywhere
// else a leading 0 is the trunk prefix used inside the country and is dropped ("050 123 4567" in the UAE is
// +971 50 123 4567).
const KEEPS_LEADING_ZERO = /^(IT|SM|VA)$/;

/**
 * What a phone field shows next to the country code: the national number only. A number pasted with its code
 * ("+971 50 123 4567", "00971 50 …") loses the code, since the field already shows it. Digits, spaces, brackets
 * and hyphens are kept as typed.
 */
export function nationalNumberInput(raw: string, dial: string): string {
  const cleaned = raw.replace(/[^\d+\s()-]/g, "");
  const t = cleaned.trim();
  if (t.startsWith("+") || t.startsWith("00")) {
    let digits = t.replace(/\D/g, "");
    if (t.startsWith("00")) digits = digits.slice(2);
    if (digits.startsWith(dial)) digits = digits.slice(dial.length);
    return digits.slice(0, 15);
  }
  return cleaned.slice(0, 20);
}

/** The national number with its country code, as "+<code><digits>", for `normalisePhone()` to check. */
export function withDialCode(national: string, dial: string, countryCode: string): string {
  let digits = national.replace(/\D/g, "");
  if (!KEEPS_LEADING_ZERO.test(countryCode)) digits = digits.replace(/^0+/, "");
  return digits ? `+${dial}${digits}` : "";
}
