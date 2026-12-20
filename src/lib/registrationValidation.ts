// ─────────────────────────────────────────────────────────────
// Seller registration: the payload, its checks, and what each refusal means (2026-11-13).
//
// The database decides (submit_vendor_registration, migration 20261113100100). This file is the courtesy copy so
// the form can stop a mistake before anything uploads, and the one place a refusal key becomes a sentence.
// Pure: no network, no React. scripts/registration-validation-check.mjs runs it on the database harness's cases.
// ─────────────────────────────────────────────────────────────
import { isValidGstin, isValidPan, normaliseTaxId, panOfGstin } from "@/lib/taxIds";
import { stateCodeFor } from "@/data/indiaStates";
import { PRIMARY_TYPES, CAPABILITIES } from "@/data/vendorTypes";
import { COUNTRIES } from "@/data/countries";

/** The Supplier Agreement version the database accepts (src/lib/supplierAgreement.ts holds the same value). */
export const REGISTRATION_AGREEMENT_VERSION = "2026-12-v2";

/** The kinds of business registration an Indian seller gives (vendor_documents.detail.kind). */
export type BusinessRegistrationKind = "udyam" | "incorporation" | "shop_establishment" | "partnership" | "other";

export const BUSINESS_REGISTRATION_KINDS: {
  id: BusinessRegistrationKind;
  label: string;
  numberLabel: string;
  numberRequired: boolean;
  placeholder: string;
  /** A format check only: nothing here can look a number up. */
  pattern?: RegExp;
  patternHint?: string;
}[] = [
  {
    id: "udyam", label: "Udyam (MSME) registration certificate", numberLabel: "Udyam registration number",
    numberRequired: true, placeholder: "UDYAM-GJ-01-0000001",
    pattern: /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/, patternHint: "A Udyam number looks like UDYAM-GJ-01-0000001.",
  },
  {
    id: "incorporation", label: "Certificate of incorporation (company or LLP)", numberLabel: "CIN or LLPIN",
    numberRequired: true, placeholder: "U17110GJ2015PTC012345",
    pattern: /^([LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}|[A-Z]{3}-\d{4})$/,
    patternHint: "A CIN has 21 characters (for example U17110GJ2015PTC012345); an LLPIN looks like AAA-1234.",
  },
  { id: "shop_establishment", label: "Shop and establishment licence", numberLabel: "Licence number (optional)", numberRequired: false, placeholder: "" },
  { id: "partnership", label: "Partnership deed", numberLabel: "Registration number, if registered (optional)", numberRequired: false, placeholder: "" },
  { id: "other", label: "Other business registration", numberLabel: "Registration number (optional)", numberRequired: false, placeholder: "" },
];

export type OwnerIdKind = "passport" | "national_id";

/** What submit_vendor_registration() takes. File fields hold storage paths (private) or public URLs. */
export interface RegistrationPayload {
  business_name: string;
  country_code: string;
  business_phone: string;
  whatsapp: string | null;
  website: string | null;
  whatsapp_updates: boolean;
  address: { line: string | null; area: string; city: string; state: string | null; postal_code: string; landmark: string | null };
  owner: { name: string; email: string };
  primary_type: string;
  /** Every type picked, first = primary_type (2026-12-09). An older app sent primary_type alone. */
  business_types?: string[];
  capabilities: string[];
  categories: string[];
  premises_photos: string[];
  documents: {
    /**
     * The seller skipped the documents step (Mitra, 2026-12-08): no identity document is sent, and none may be. They
     * are added later on /kyc; Seller Home says which are missing. The catalogue is unaffected.
     */
    skipped?: boolean;
    pan?: { number: string; holder_name: string; address: string; path: string } | null;
    gst?: { number: string; path: string } | null;
    registration: { kind: BusinessRegistrationKind | "foreign_registration"; number: string | null; path: string } | null;
    aadhaar?: { path: string } | null;
    tax_id?: { number: string; path: string } | null;
    owner_id?: { kind: OwnerIdKind; path: string } | null;
    catalogue: { path: string; name: string; mime: string }[];
    catalogue_pdf: { url: string; title: string } | null;
  };
  product: {
    /** A name and a photo are all it needs (2026-12-20); null is "no price yet". */
    name: string; price: number | null; unit: string; moq: number | null; category_id: string | null;
    fabric: string | null; gsm: string | null; sizes: string[]; colour: string | null; images: string[];
    /** The listing form's other columns and answers (2026-12-09), as Upload writes them. */
    fit_type?: string | null; gender?: string | null; neck_type?: string | null; sleeve_type?: string | null;
    collar_type?: string | null; country_of_origin?: string | null; location?: string | null;
    pattern?: string[]; occasion?: string[]; waist_sizes?: string[]; lengths?: string[];
    attributes?: Record<string, unknown>;
  } | null;
  contract: { signed_name: string; signature_path: string | null; agreement_version: string };
}

export { REGISTRATION_ERROR_TEXT, registrationErrorText } from "@/lib/registrationErrors";


/**
 * A phone number as E.164, or null. Digits are cleaned BEFORE any length is checked (pasting "+91 98765 43210"
 * into a 10-character box used to store 9198765). India: a 10-digit number, a leading 0 or 91 dropped, landlines
 * with their STD code allowed. Elsewhere: the full international number with its "+", 8 to 15 digits, not +91.
 */
export function normalisePhone(raw: string, countryCode: string): string | null {
  const trimmed = (raw ?? "").trim();
  let digits = trimmed.replace(/\D/g, "");
  if (countryCode === "IN") {
    if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
    else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
    return /^[1-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
  }
  if (!trimmed.startsWith("+") || digits.startsWith("91")) return null;
  return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
}

export function isValidEmail(value: string): boolean {
  const v = (value ?? "").trim();
  return v.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s.]{2,}$/.test(v);
}

/** A website as an https:// address, or null when it isn't one. http:// is upgraded; a bare host gets https://. */
export function normaliseWebsite(value: string): string | null {
  let v = (value ?? "").trim();
  if (!v) return null;
  v = v.replace(/^http:\/\//i, "https://");
  if (!/^https:\/\//i.test(v)) v = `https://${v}`;
  return v.length <= 200 && /^https:\/\/[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+(:\d{1,5})?(\/\S*)?$/.test(v) ? v : null;
}

const text = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim();
const len = (v: string | null | undefined, min: number, max: number) => text(v).length >= min && text(v).length <= max;

export interface RegistrationProblem { field: string; key: string }

/** The first problem with a payload (the same order the database checks in), or null. */
export function validateRegistration(p: RegistrationPayload): RegistrationProblem | null {
  const bad = (field: string, key: string): RegistrationProblem => ({ field, key });
  const india = p.country_code === "IN";
  if (!COUNTRIES.some((c) => c.code === p.country_code)) return bad("country_code", "invalid_country");
  if (!len(p.business_name, 2, 120)) return bad("business_name", "invalid_business_name");
  if (!p.business_phone || (india ? !/^\+91\d{10}$/.test(p.business_phone) : !/^\+[1-9]\d{7,14}$/.test(p.business_phone) || p.business_phone.startsWith("+91"))) {
    return bad("business_phone", "invalid_phone");
  }
  if (p.whatsapp && !/^\+[1-9]\d{7,14}$/.test(p.whatsapp)) return bad("whatsapp", "invalid_whatsapp");
  if (p.website && normaliseWebsite(p.website) !== p.website) return bad("website", "invalid_website");
  if (!len(p.owner.name, 2, 120)) return bad("owner.name", "invalid_owner_name");
  if (!isValidEmail(p.owner.email)) return bad("owner.email", "invalid_email");
  if (!len(p.address.area, 1, 120)) return bad("address.area", "invalid_address");
  if (!len(p.address.city, 2, 80)) return bad("address.city", "invalid_city");
  if (india) {
    if (!stateCodeFor(p.address.state ?? "")) return bad("address.state", "invalid_state");
    if (!/^[1-9]\d{5}$/.test(text(p.address.postal_code))) return bad("address.postal_code", "invalid_postal_code");
  } else {
    if (text(p.address.state).length > 80) return bad("address.state", "invalid_state");
    if (!/^[A-Za-z0-9][A-Za-z0-9 -]{1,9}$/.test(text(p.address.postal_code))) return bad("address.postal_code", "invalid_postal_code");
  }
  const types = Array.isArray(p.business_types) ? [...new Set(p.business_types)] : p.primary_type ? [p.primary_type] : [];
  if (types.length < 1 || types.length > 6 || types.some((t) => !PRIMARY_TYPES.some((k) => k.value === t))) {
    return bad("primary_type", "invalid_primary_type");
  }
  if (p.capabilities.some((c) => !CAPABILITIES.some((k) => k.value === c))) return bad("capabilities", "invalid_capability");
  const cats = p.categories.map(text).filter(Boolean);
  // None is fine (2026-12-09): categories can be added on Business Profile later.
  if (cats.length > 20 || cats.some((c) => c.length > 80)) return bad("categories", "invalid_categories");
  // None is fine (Mitra, 2026-12-17): the business photos can be added on Business Profile later.
  if (p.premises_photos.length > 12) return bad("premises_photos", "premises_photo_limit");

  const d = p.documents;
  if (d.skipped) {
    if (d.pan || d.gst || d.registration || d.aadhaar || d.tax_id || d.owner_id) return bad("documents", "invalid_registration");
  } else if (india) {
    if (d.tax_id || d.owner_id) return bad("documents", "invalid_registration");
    if (!d.pan || !d.registration || !d.aadhaar) return bad("documents", "missing_document");
    const pan = normaliseTaxId(d.pan.number);
    if (!isValidPan(pan) || !len(d.pan.holder_name, 3, 120) || !len(d.pan.address, 5, 300)) return bad("documents.pan", "invalid_pan");
    if (d.gst) {
      const gstin = normaliseTaxId(d.gst.number);
      if (!isValidGstin(gstin)) return bad("documents.gst", "invalid_gstin");
      if (panOfGstin(gstin) !== pan) return bad("documents.gst", "gstin_pan_mismatch");
    }
    const kind = BUSINESS_REGISTRATION_KINDS.find((k) => k.id === d.registration?.kind);
    const number = text(d.registration.number).toUpperCase();
    if (!kind || (kind.numberRequired && !kind.pattern?.test(number)) || number.length > 60) {
      return bad("documents.registration", "invalid_registration");
    }
  } else {
    if (d.pan || d.gst || d.aadhaar) return bad("documents", "invalid_registration");
    if (!d.registration || !d.owner_id) return bad("documents", "missing_document");
    if (d.registration.kind !== "foreign_registration" || !len(d.registration.number, 1, 60)
        || !["passport", "national_id"].includes(d.owner_id.kind)
        || (d.tax_id && !len(d.tax_id.number, 2, 40))) {
      return bad("documents.registration", "invalid_registration");
    }
  }
  if (d.catalogue.length > 5) return bad("documents.catalogue", "invalid_file");

  if (p.product) {
    const pr = p.product;
    if (!len(pr.name, 2, 140) || (pr.price !== null && (!(pr.price > 0) || pr.price > 10_000_000))
        || (pr.moq != null && (!Number.isInteger(pr.moq) || pr.moq < 1 || pr.moq > 10_000_000))
        || pr.images.length < 1 || pr.images.length > 6 || pr.sizes.length > 40) {
      return bad("product", "invalid_product");
    }
    const texts = [pr.fit_type, pr.gender, pr.neck_type, pr.sleeve_type, pr.collar_type, pr.country_of_origin, pr.location];
    const lists = [pr.pattern, pr.occasion, pr.waist_sizes, pr.lengths];
    if (texts.some((t) => t != null && (typeof t !== "string" || t.length > 80))
        || lists.some((l) => l != null && (!Array.isArray(l) || l.length > 40))
        || (pr.attributes != null && (typeof pr.attributes !== "object" || Array.isArray(pr.attributes)))) {
      return bad("product", "invalid_product");
    }
  }
  // Neither a first product nor a catalogue is needed (2026-12-09).
  if (!len(p.contract.signed_name, 2, 120) || p.contract.agreement_version !== REGISTRATION_AGREEMENT_VERSION) {
    return bad("contract", "invalid_contract");
  }
  return null;
}
