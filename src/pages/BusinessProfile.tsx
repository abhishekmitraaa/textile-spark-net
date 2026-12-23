import { brand as brandColour } from "@/lib/brand";
import StoreHeroBackground, { STORE_HERO_BOX } from "@/components/StoreHeroBackground";
import { errorMessage } from "@/lib/errorMessage";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import StateSelect from "@/components/StateSelect";
import { EmailVerify } from "@/components/EmailVerify";
import { EditSheet, editFieldClass as fieldClass } from "@/components/vendor/EditSheet";
import { aboutCounts, aboutLength, ABOUT_MIN_CHARS } from "@/lib/queries/vendorDashboard";
import { stateByCode, stateCodeFor } from "@/data/indiaStates";
import { contactChanges, checkContactChanges, type ContactForm } from "@/lib/contactDetails";
import { dialCodeFor, flagFor, nationalNumberInput, withDialCode } from "@/data/dialCodes";
import { BusinessTypeSheet, CapacitySheet, ServedStatesSheet } from "@/components/vendor/BusinessReachSheets";
import { capabilityLabel, categoryRootName, primaryTypeLabel } from "@/data/vendorTypes";
import { useLang, useT } from "@/lib/i18n";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { useAuth } from "@/contexts/AuthContext";
import {
  useMyVendorProfile, saveVendorProfile, uploadVendorImage,
  useVendorCapacity, saveVendorCapacity, type CapacityRow,
} from "@/lib/queries/vendorStore";
import { memberSinceLabel } from "@/lib/memberSince";
import { useVendorReviews } from "@/lib/queries/reviews";
import { useSellerRegistration } from "@/lib/queries/sellerRegistration";
import { useVendorDashboard } from "@/lib/queries/vendorDashboard";
import { useMyCatalogues, webUrl } from "@/lib/queries/catalogues";
import { useMyVideos, onThumbError } from "@/lib/queries/videos";
import { useMyProducts, type VendorProductRow } from "@/lib/queries/myProducts";
import { trustSealFromParts } from "@/lib/plan";
import {
  useMyPremisesPhotos, addPremisesPhotos, deletePremisesPhoto, countedPhotos, premisesPhotosKey,
  PREMISES_PHOTO_LIMIT, PICTURE_ACCEPT, pictureProblem, type PremisesPhoto,
} from "@/lib/queries/premisesPhotos";
import PhotoStatusBadge from "@/components/vendor/PhotoStatusBadge";
import { AddBusinessCategoriesModal } from "@/components/vendor/AddBusinessCategoriesModal";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { moqWithUnit } from "@/lib/moq";
import { BusinessNameCard } from "@/components/vendor/BusinessNameCard";

const E = [0.23, 1, 0.32, 1] as [number, number, number, number];
const TAP = { scale: 0.97 };
const TAP_T = { duration: 0.13, ease: E };

const page = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07, delayChildren: 0.04 } },
};
const section = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { ease: E, duration: 0.38 } },
};
const listContainer = {
  show: { transition: { staggerChildren: 0.055 } },
};
const listItem = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { ease: E, duration: 0.26 } },
};
import {
  AlertTriangle, ChevronDown, ChevronLeft, ChevronRight, Download, FileText, MapPin,
  MessageCircle, Package, Pencil, Phone, Play, Plus, Search, Star, Tag, Users,
  Mail, Globe, ArrowUpDown, Grid2X2, Grid3X3, X, Upload, ArrowLeft, Check, SlidersHorizontal,
} from "lucide-react";
import { useListingFilters } from "@/hooks/useListingFilters";
import { useBackCloses, useOverlayState } from "@/hooks/useBackCloses";
import { AppliedFilters, FilterSheet, TypeChips } from "@/components/filters/FilterPanels";

// The seller's own listings: its rating, seal and location are the same on every one, so they filter nothing.
const OWN_SKIP = ["supplier", "rating", "verified"] as const;

/** A listing's minimum order as buyers read it ("100 pieces"), or null when it has none. */
const minimumOrder = (p: VendorProductRow) => (/\d/.test(p.moq) ? moqWithUnit(p.moq, p.unit) : null);
import { priceText } from "@/lib/currency";
import { cdnUrl } from "@/lib/imageCdn";
import { CdnImg } from "@/components/CdnImg";
import { socialLinksForDisplay } from "@/lib/socialLinks";
import { displayPhone } from "@/lib/contactPhone";

// The store's box, a little taller on a laptop: at 3:1 a seller's 1600 × 600 banner lost its top and bottom (2026-12-18).
const HERO_BOX = STORE_HERO_BOX.replace("lg:h-64", "lg:h-72");

// ─────────────────────────────────────────────────────────────
// DATA
// ─────────────────────────────────────────────────────────────

// Office photos are vendor_premises_photos rows that Cosora reviews before buyers see them (2026-11-13,
// queries/premisesPhotos.ts); this page shows the seller every photo with its status and any rejection reason.
// The old hardcoded array carried per-photo labels ("Factory Floor", ...);
// those were decorative fiction with no way for a vendor to set them, so the
// real feature stores URLs only.
//
// Removed from this block, all of it demo data that rendered identically for
// every vendor on the platform:
//
//   DEMO_BANNER            a static banner image, rendered instead of
//                          vendor_profiles.banner_url — which the BUYER-facing
//                          /vendor/:id page has always read, so buyers could
//                          see a banner the vendor had no way to upload.
//   brandCategories        six imported KOREAN FASHION BRAND LOGOS (chuu,
//                          cherrykoko, brandi, stylenanda, styleonme, hotping)
//                          presented as this vendor's own categories. That is
//                          third-party brand IP on a vendor's storefront.
//   recommendationProducts four invented products behind a drag-to-reorder
//                          grid that persisted nothing.
//   videoProducts          five invented videos with fake durations.
//   allProducts            six invented listings, under a "Caramel Fashion"
//                          heading and a "3,538" product count.
//   ratingBreakdown        an 80/5/0/0/15 star split shown to any vendor with
//                          no reviews.
//   months / years         selects wired to useState and nothing else.
//   CATEGORY_GROUPS        moved to src/data/businessCategoryGroups.ts so
//                          /onboarding writes the same list.

// Turnover bands, same shape and same picker pattern as employeeOptions. Text,
// not a number: the vendor is asked for a range, so storing a figure would
// imply a precision nobody supplied.
const annualTurnoverOptions = [
  "Under Rs 50 Lakh", "Rs 50 Lakh - 1 Cr", "Rs 1 - 5 Cr",
  "Rs 5 - 25 Cr", "Rs 25 - 100 Cr", "Over Rs 100 Cr",
];

// The four bands the page has always listed. They now persist to
// vendor_profiles.capacity and are shown to buyers on /vendor/:id — a capacity
// only the vendor can see answers nobody's question.
const capacityOptions = [
  { key: "Small-batch",  desc: "Small-batch manufacturers (10–200 pcs per design)" },
  { key: "Medium",       desc: "Medium-scale manufacturers (200–5,000 pcs)" },
  { key: "Large",        desc: "Large-scale mass manufacturers (5,000–1 lakh+)" },
  { key: "Export-grade", desc: "Export-grade manufacturers (international compliance)" },
];

const employeeOptions = [
  "Less than 10", "10 - 100", "100 - 500",
  "500 - 1,000", "1,000 - 2,000", "2,000 - 5,000",
  "5,000 - 10,000", "More than 10,000",
];


// ─────────────────────────────────────────────────────────────
// MODALS
// ─────────────────────────────────────────────────────────────

function NumberOfEmployeesModal({ isOpen, onClose, selected, onSelect }: { isOpen: boolean; onClose: () => void; selected: string; onSelect: (v: string) => void }) {
  return (
    <RangePickerModal
      isOpen={isOpen}
      onClose={onClose}
      title="Number of Employees"
      hint="Please select the number of employees at your company"
      options={employeeOptions}
      selected={selected}
      onSelect={onSelect}
    />
  );
}

/** Single-choice range picker, in the shared EditSheet dialog (SH-053). A pick saves and closes. */
function RangePickerModal({
  isOpen, onClose, title, hint, options, selected, onSelect,
}: {
  isOpen: boolean; onClose: () => void; title: string; hint: string;
  options: string[]; selected: string; onSelect: (v: string) => void;
}) {
  if (!isOpen) return null;
  return (
    <EditSheet title={title} onClose={onClose}>
      <div className="mb-2 flex items-center gap-2 rounded-lg bg-blue-50 px-3 py-2">
        <AlertTriangle className="w-4 h-4 text-blue-500 shrink-0" />
        <p className="text-xs text-blue-700">{hint}</p>
      </div>
      <div role="radiogroup" aria-label={title} className="divide-y divide-gray-100">
        {options.map(opt => (
          <button key={opt} type="button" role="radio" aria-checked={selected === opt}
            onClick={() => { onSelect(opt); onClose(); }}
            className="flex items-center justify-between w-full py-4 text-left">
            <span className="text-sm text-gray-800">{opt}</span>
            <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-colors ${selected === opt ? "border-blue-600 bg-blue-600" : "border-gray-300"}`}>
              {selected === opt && <span className="w-2 h-2 rounded-full bg-white" />}
            </span>
          </button>
        ))}
      </div>
    </EditSheet>
  );
}

// SelectCategoryModal and AddBusinessCategoriesModal used to live here.
// They now live in src/components/vendor/AddBusinessCategoriesModal.tsx so
// /onboarding uses the SAME picker rather than a copy: both write
// vendor_profiles.category, and two copies would drift.



function LabelledInput({ label, value, onChange, placeholder, type = "text" }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-gray-700">{label}</span>
      <input type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={fieldClass} />
    </label>
  );
}

function PhoneWithCode({ label, code, value, onChange, placeholder }: { label: string; code: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-gray-700">{label}</span>
      <span className="flex items-center gap-2">
        <span data-no-translate className="flex shrink-0 items-center self-stretch rounded-xl border border-gray-200 px-3 text-sm text-gray-700">{code}</span>
        <input type="tel" inputMode="tel" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={fieldClass} />
      </span>
    </label>
  );
}

function EditAboutModal({ isOpen, onClose, initial, onSave }: { isOpen: boolean; onClose: () => void; initial: string; onSave: (about: string) => Promise<void> }) {
  const [text, setText] = useState(initial);
  const [saving, setSaving] = useState(false);
  // Re-seed whenever the sheet is reopened, so a cancelled edit doesn't persist
  // in local state and reappear next time.
  useEffect(() => { if (isOpen) setText(initial); }, [isOpen, initial]);
  if (!isOpen) return null;
  const submit = async () => {
    setSaving(true);
    try { await onSave(text.trim()); onClose(); } finally { setSaving(false); }
  };
  return (
    <EditSheet
      title="About Us"
      onClose={onClose}
      footer={
        <button onClick={submit} disabled={saving} className="w-full py-3 bg-blue-600 text-white font-bold rounded-xl disabled:opacity-50 disabled:cursor-not-allowed">
          {saving ? "Saving..." : "Save"}
        </button>
      }
    >
      <p className="text-sm text-gray-600 mb-3">Tell buyers what your business does, what you manufacture, and who you supply.</p>
      <p className={`mb-2 text-xs ${aboutCounts(text) ? "text-green-700" : "text-gray-500"}`} data-testid="about-count">
        {aboutCounts(text)
          ? "Counts toward your profile score."
          : `${aboutLength(text)} of ${ABOUT_MIN_CHARS} characters to count toward your profile score.`}
      </p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={6}
        autoFocus
        placeholder="e.g. Surat-based manufacturer focused on high-volume knitwear and denim essentials for private labels across India and the GCC."
        className={`${fieldClass} resize-none leading-relaxed`}
      />
    </EditSheet>
  );
}

// The sheet saves only what changed, checked by registration's rules (SH-041, SH-043), and won't open on details it
// couldn't read: a blank form saved over a failed read used to wipe the private fields. Outside India the state is a
// typed region (SH-042): the list holds Indian states only, so overseas sellers could never save.
function EditContactModal({ isOpen, onClose, initial, countryCode, loadError, retrying, onRetry, onSave }: {
  isOpen: boolean; onClose: () => void; initial: ContactForm; countryCode: string;
  loadError: unknown; retrying: boolean; onRetry: () => void;
  onSave: (patch: Partial<ContactForm>) => Promise<boolean>;
}) {
  // The country's code is shown beside Phone and WhatsApp, as in registration (2026-12-08): the fields hold the
  // national number, and a saved number is shown without its code. An untouched field keeps its saved value exactly.
  const cc = countryCode || "IN";
  const dial = dialCodeFor(cc);
  const shownInitial = useMemo<ContactForm>(() => {
    const national = (v: string) => (dial && v.startsWith(`+${dial}`) ? v.slice(dial.length + 1) : v);
    return { ...initial, phone: national(initial.phone), whatsapp: national(initial.whatsapp) };
  }, [initial, dial]);
  const [form, setForm] = useState<ContactForm>(shownInitial);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<{ field: keyof ContactForm; message: string } | null>(null);
  useEffect(() => { if (isOpen) { setForm(shownInitial); setProblem(null); } }, [isOpen, shownInitial]);
  if (!isOpen) return null;
  const india = cc === "IN";
  const full = (k: "phone" | "whatsapp") => {
    const v = form[k].trim();
    if (v === shownInitial[k].trim()) return initial[k];
    if (!v || !dial) return v;
    return withDialCode(v, dial, cc) || v; // no digits at all: left as typed, so the check refuses it
  };
  const set = (k: keyof ContactForm) => (v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setProblem((p) => (p?.field === k ? null : p));
  };
  const changes = contactChanges(initial, { ...form, phone: full("phone"), whatsapp: full("whatsapp") });
  const changed = Object.keys(changes).length > 0;
  const submit = async () => {
    if (!changed) { onClose(); return; }
    const checked = checkContactChanges(changes, cc, Boolean(dial));
    if (checked.ok === false) { setProblem({ field: checked.field, message: checked.message }); return; }
    setSaving(true);
    try { if (await onSave(checked.patch)) onClose(); } finally { setSaving(false); }
  };
  const hint = (k: keyof ContactForm) =>
    problem?.field === k ? <p role="alert" className="mt-1 text-xs font-medium text-red-600">{problem.message}</p> : null;
  if (loadError) {
    return (
      <EditSheet title="Contact Details" onClose={onClose} footer={<button onClick={onClose} className="w-full py-3 border border-gray-200 text-gray-700 font-bold rounded-xl">Close</button>}>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="alert">
          <p className="font-semibold">Your contact details couldn't be loaded</p>
          <p className="mt-1 text-xs text-amber-800">
            So nothing is overwritten, editing waits until they load. {errorMessage(loadError)}
          </p>
          <button onClick={onRetry} disabled={retrying} className="mt-3 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-amber-900 ring-1 ring-amber-300 disabled:opacity-60">
            {retrying ? "Trying again…" : "Try again"}
          </button>
        </div>
      </EditSheet>
    );
  }
  return (
    <EditSheet
      title="Contact Details"
      onClose={onClose}
      footer={
        <button onClick={submit} disabled={saving || !changed} className="w-full py-3 bg-blue-600 text-white font-bold rounded-xl disabled:opacity-50 disabled:cursor-not-allowed">
          {saving ? "Saving..." : changed ? "Save" : "No changes"}
        </button>
      }
    >
      <div className="space-y-3">
        <LabelledInput label="Owner name" value={form.ownerName} onChange={set("ownerName")} placeholder="Mr. R. Sharma" />
        {hint("ownerName")}
        {dial ? (
          <>
            <PhoneWithCode label="Phone number" code={`${flagFor(cc)} +${dial}`} value={form.phone} onChange={(v) => set("phone")(nationalNumberInput(v, dial))} placeholder={india ? "90110 60851" : "Phone number"} />
            {hint("phone")}
            <PhoneWithCode label="WhatsApp number" code={`${flagFor(cc)} +${dial}`} value={form.whatsapp} onChange={(v) => set("whatsapp")(nationalNumberInput(v, dial))} placeholder={india ? "90110 60851" : "WhatsApp number"} />
          </>
        ) : (
          <>
            <LabelledInput label="Phone number" value={form.phone} onChange={set("phone")} placeholder={india ? "+91 90110 60851" : "+44 20 7946 0958"} type="tel" />
            {hint("phone")}
            <LabelledInput label="WhatsApp number" value={form.whatsapp} onChange={set("whatsapp")} placeholder={india ? "+91 90110 60851" : "+44 7700 900123"} type="tel" />
          </>
        )}
        {hint("whatsapp")}
        {/* Not a <label> around it all: the Verify button and the code box sit inside (email verification, 2026-12-21). */}
        <div>
          <label htmlFor="bp-owner-email" className="mb-1 block text-xs font-semibold text-gray-700">Email address</label>
          <EmailVerify email={form.ownerEmail}>
            <input id="bp-owner-email" type="email" value={form.ownerEmail} onChange={(e) => set("ownerEmail")(e.target.value)} placeholder="you@business.in" className={fieldClass} />
          </EmailVerify>
        </div>
        {hint("ownerEmail")}
        <LabelledInput label="Website" value={form.website} onChange={set("website")} placeholder="https://yourbusiness.in" type="url" />
        {hint("website")}
        <div className="pt-1">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-500">Address</p>
          <div className="space-y-3">
            <LabelledInput label="Address line" value={form.addressLine} onChange={set("addressLine")} placeholder="2nd Floor, Umiya Nagar" />
            {hint("addressLine")}
            <LabelledInput label="Area" value={form.area} onChange={set("area")} placeholder="Ring Road" />
            {hint("area")}
            <LabelledInput label="Landmark" value={form.landmark} onChange={set("landmark")} placeholder="Opposite Udhna Depot" />
            {hint("landmark")}
            <div className="grid grid-cols-2 gap-3">
              <LabelledInput label="City" value={form.city} onChange={set("city")} placeholder="Surat" />
              {india ? (
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-gray-700">State</span>
                  <StateSelect value={form.state} onChange={set("state")} className={fieldClass} />
                </label>
              ) : (
                <LabelledInput label="State or region" value={form.state} onChange={set("state")} placeholder="Greater London" />
              )}
            </div>
            {hint("city")}
            {hint("state")}
            <LabelledInput label="Postal code" value={form.postalCode} onChange={set("postalCode")} placeholder={india ? "395002" : "SW1A 1AA"} />
            {hint("postalCode")}
          </div>
        </div>
      </div>
    </EditSheet>
  );
}

// Oldest selectable founding year. Anything earlier is vanishingly rare in this
// market and a long <select> is worse than an edge case we can handle by hand.
const EARLIEST_ESTABLISHED_YEAR = 1950;

function YearEstablishedModal({ isOpen, onClose, selected, onSave }: { isOpen: boolean; onClose: () => void; selected: number | null; onSave: (year: number) => Promise<void> }) {
  const [year, setYear] = useState(selected ? String(selected) : "");
  const [saving, setSaving] = useState(false);
  // Built per render rather than at module scope so the list stays correct if
  // the tab is left open across New Year.
  const years = useMemo(() => {
    const now = new Date().getFullYear();
    return Array.from({ length: now - EARLIEST_ESTABLISHED_YEAR + 1 }, (_, i) => now - i);
  }, []);
  useEffect(() => { if (isOpen) setYear(selected ? String(selected) : ""); }, [isOpen, selected]);
  if (!isOpen) return null;
  const submit = async () => {
    if (!year) return;
    setSaving(true);
    try { await onSave(Number(year)); onClose(); } finally { setSaving(false); }
  };
  return (
    <EditSheet
      title="Year of Establishment"
      onClose={onClose}
      footer={
        <button onClick={submit} disabled={saving || !year} className="w-full py-3 bg-blue-600 text-white font-bold rounded-xl disabled:opacity-50 disabled:cursor-not-allowed">
          {saving ? "Saving..." : "Save"}
        </button>
      }
    >
      <div className="mb-4 flex items-center gap-2 rounded-lg bg-blue-50 px-3 py-2">
        <AlertTriangle className="w-4 h-4 text-blue-500 shrink-0" />
        <p className="text-xs text-blue-700">Buyers use this to judge how established your business is.</p>
      </div>
      <label className="block">
        <span className="mb-1 block text-xs font-semibold text-gray-700">Year your business was established</span>
        <select value={year} onChange={(e) => setYear(e.target.value)} className={fieldClass} autoFocus>
          <option value="" disabled>Select a year</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </label>
    </EditSheet>
  );
}

// ─────────────────────────────────────────────────────────────
// MAIN PAGE
// ─────────────────────────────────────────────────────────────

// A stable empty list for the sheets' `initial` props (a fresh [] each render would re-run their reset).
const EMPTY: string[] = [];
const EMPTY_CAPACITY: CapacityRow[] = [];

const BusinessProfile = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { data: store, error: storeError, isFetching: storeFetching, refetch: refetchStore } = useMyVendorProfile(user?.id);
  const { data: reviewData } = useVendorReviews(user?.id);
  const { data: dashboard } = useVendorDashboard(user?.id);
  const { data: catalogues, isLoading: cataloguesLoading } = useMyCatalogues(user?.id);
  const { data: videos = [], isLoading: videosLoading } = useMyVideos(user?.id);
  const { data: myProducts = [], isLoading: productsLoading } = useMyProducts(user?.id);

  // Brand name with no invented fallback. "CARAMEL" used to stand in, which put
  // another company's name on an un-named vendor's storefront.
  const brand = store?.brandName?.trim() || "";
  const brandDisplay = brand || "Your brand";
  // A registered seller asks for a new name here; anyone else names the business on the registration form.
  const { data: registration } = useSellerRegistration(user?.id);
  const canRename = registration?.status === "registered" || registration?.status === "exempt";

  // Real ratings for this vendor. No demo bars: an empty breakdown renders an
  // empty state, not an 80/5/0/0/15 split (see the Reviews section below).
  const hasRealReviews = (reviewData?.count ?? 0) > 0;
  const reviewAvg = hasRealReviews ? reviewData!.avg : 0;
  const reviewCount = hasRealReviews ? reviewData!.count : 0;
  const reviewBars = hasRealReviews
    ? reviewData!.breakdown.map((b) => ({ stars: b.stars, percent: b.percent, color: brandColour("success") }))
    : [];

  const storeLocation = [store?.city, store?.state].filter(Boolean).join(", ");
  const storeCountry = store?.country || "India";
  const vendorTypeLabel = store?.businessType?.trim() || "";

  // The seal buyers actually see, computed by the same helper /vendor/:id and
  // every product card use — admin verification, an active paid plan, or an
  // ad-bought verification window.
  const isTrusted = trustSealFromParts(store?.isVerified, store?.planExpiresAt, store?.adVerifiedUntil);

  const productsTotal = dashboard?.productsTotal ?? 0;
  const liveProducts = useMemo(() => myProducts.filter((p) => p.status === "active"), [myProducts]);

  const [detailsOpen, setDetailsOpen]       = useState(true);
  const [editMode, setEditMode]             = useState(false);
  const [gridCols, setGridCols]             = useState<2 | 3>(2);
  const [activeVideo, setActiveVideo]       = useState<string | null>(null);
  const [businessCategories, setBusinessCategories] = useState<string[]>([]);
  const [showCategoriesModal, setShowCategoriesModal] = useState(false);
  const [showEmployeesModal, setShowEmployeesModal]   = useState(false);
  const [showAboutModal, setShowAboutModal]           = useState(false);
  const [showContactModal, setShowContactModal]       = useState(false);
  // "Business type & reach" (Ranking Part 1, F2).
  const [showTypeSheet, setShowTypeSheet]             = useState(false);
  const [showStatesSheet, setShowStatesSheet]         = useState(false);
  const [showCapacitySheet, setShowCapacitySheet]     = useState(false);
  const [showYearModal, setShowYearModal]             = useState(false);
  const [showRecommendPicker, setShowRecommendPicker] = useOverlayState();
  const [showTurnoverModal, setShowTurnoverModal] = useState(false);
  const [annualTurnover, setAnnualTurnover] = useState("");
  const [capacity, setCapacity] = useState<string[]>([]);
  const [highlight, setHighlight]                     = useState<string | null>(null);
  const [employeeCount, setEmployeeCount]   = useState("");
  const [productSearch, setProductSearch]   = useState("");
  const [filtersOpen, setFiltersOpen]       = useOverlayState();
  const [sortBy, setSortBy]                 = useState<"newest" | "price_asc" | "price_desc" | "name">("newest");
  const [uploadingBanner, setUploadingBanner]         = useState(false);
  const [recommendIds, setRecommendIds]     = useState<string[]>([]);
  const [dragIndex, setDragIndex]           = useState<number | null>(null);

  const selectedVideo = activeVideo === null ? null : videos.find((v) => v.id === activeVideo) ?? null;
  useBackCloses(selectedVideo !== null, () => setActiveVideo(null));
  // Asked before an office photo goes, as for every other delete (2026-12-23: one tap on the x removed it).
  const [photoToDelete, setPhotoToDelete] = useState<PremisesPhoto | null>(null);

  // ── Persistence ───────────────────────────────────────────────
  // Every editable field on this page funnels through here so the two cache
  // keys stay in lockstep: "vendor_profile" backs what this page renders,
  // "vendor_dashboard" backs the profile score, which most of these fields feed.
  const qc = useQueryClient();
  const persist = async (patch: Parameters<typeof saveVendorProfile>[1], successMsg: string): Promise<boolean> => {
    if (!user) { toast.error("Sign in to edit your business profile"); return false; }
    try {
      await saveVendorProfile(user.id, patch);
      qc.invalidateQueries({ queryKey: ["vendor_profile", "mine", user.id] });
      qc.invalidateQueries({ queryKey: ["vendor_dashboard", user.id] });
      toast.success(successMsg);
      return true;
    } catch (e) {
      toast.error("Couldn't save", { description: errorMessage(e) });
      return false;
    }
  };

  // Address is stored as six columns but read as one line. `landmark` used to
  // be left out of this join even though onboarding collects it and
  // saveVendorOnboarding writes it — so a vendor who typed "opposite the bus
  // depot" never saw it again anywhere in the app. It sits after the street
  // parts and before city, which is where a landmark reads naturally on an
  // Indian address.
  const fullAddress = [
    store?.addressLine, store?.area, store?.landmark,
    store?.city, store?.state, store?.postalCode,
  ]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(", ");

  // Categories and employee count are edited through modals that own their own
  // local state, so this page mirrors the profile row rather than reading it
  // directly. Hydrate once, the first time the profile lands: re-syncing on
  // every `store` change would stomp an optimistic edit with the stale
  // pre-invalidation cache value.
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (!store || hydratedRef.current) return;
    hydratedRef.current = true;
    setBusinessCategories(store.category ?? []);
    setEmployeeCount(store.employeeCount ?? "");
    setAnnualTurnover(store.annualTurnover ?? "");
    setCapacity(store.capacity ?? []);
    setRecommendIds(store.recommendedProductIds ?? []);
  }, [store]);

  // Both write straight through: the copy in AddBusinessCategoriesModal warns
  // about 24-48h moderation, but no moderation queue exists for category edits
  // anywhere in this codebase, so pretending to stage the value would be worse
  // than saving it. Optimistic with rollback, matching VendorSettings.
  const handleCategoriesChange = async (cats: string[]) => {
    const previous = businessCategories;
    setBusinessCategories(cats);
    if (!(await persist({ category: cats }, "Business categories updated"))) setBusinessCategories(previous);
  };

  const handleEmployeeSelect = async (value: string) => {
    const previous = employeeCount;
    setEmployeeCount(value);
    if (!(await persist({ employeeCount: value }, "Employee count updated"))) setEmployeeCount(previous);
  };

  const handleTurnoverSelect = async (value: string) => {
    const previous = annualTurnover;
    setAnnualTurnover(value);
    if (!(await persist({ annualTurnover: value }, "Annual turnover updated"))) setAnnualTurnover(previous);
  };

  // Capacity persists on every toggle, optimistic with rollback — the same
  // shape as categories. It used to be local state seeded to ["Medium"], so
  // every profile silently claimed a capacity the vendor never picked.
  const toggleCapacity = async (key: string) => {
    const previous = capacity;
    const next = capacity.includes(key) ? capacity.filter((k) => k !== key) : [...capacity, key];
    setCapacity(next);
    if (!(await persist({ capacity: next }, "Capacity updated"))) setCapacity(previous);
  };

  // ── Office photos ─────────────────────────────────────────────
  // The seller's own premises photos, every status (no local mirror): uploads and deletes finish by
  // invalidating the query, so the refetch is the single source of truth.
  const premises = useMyPremisesPhotos(user?.id);
  const officePhotos: PremisesPhoto[] = premises.data ?? [];
  const socialLinks = useMemo(() => socialLinksForDisplay(store?.social, store?.website), [store?.social, store?.website]);
  const approvedPhotos = officePhotos.filter((p) => p.status === "live").length;
  const photoSlotsLeft = Math.max(0, PREMISES_PHOTO_LIMIT - countedPhotos(officePhotos));
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingPhotos, setUploadingPhotos] = useState(0);
  // The strip's dot indicator tracks real scroll position rather than being a
  // fixed row of four dots that always highlighted the first one.
  const [photoPage, setPhotoPage] = useState(0);
  // Dots only while there is something to scroll to: a laptop shows every photo at once (2026-12-23).
  const photoStrip = useRef<HTMLDivElement | null>(null);
  const [photosScroll, setPhotosScroll] = useState(false);
  useEffect(() => {
    const el = photoStrip.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const seen = new ResizeObserver(() => setPhotosScroll(el.scrollWidth > el.clientWidth + 8));
    seen.observe(el);
    return () => seen.disconnect();
  }, [officePhotos.length, uploadingPhotos]);

  const handlePhotoFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = ""; // let the same file be picked again after a failure
    // The registration's rule (JPEG, PNG or WebP, any size, shrunk before upload): a file that breaks it is named and skipped.
    const files = picked.filter((f) => {
      const problem = pictureProblem(f);
      if (problem) toast.error(problem.title, { description: problem.description });
      return !problem;
    });
    if (files.length === 0) return;
    if (!user) { toast.error("Sign in to add office photos"); return; }
    if (files.length > photoSlotsLeft) {
      toast.error(photoSlotsLeft === 1 ? "You can add 1 more photo" : `You can add ${photoSlotsLeft} more photos`, {
        description: "A store shows up to 12 premises photos. Delete one to add another.",
      });
      return;
    }
    setUploadingPhotos(files.length);
    try {
      const added = await addPremisesPhotos(user.id, files, officePhotos);
      toast.success(added === 1 ? "Photo sent for review" : `${added} photos sent for review`, {
        description: "Buyers see a photo once Cosora approves it, usually within 24–48 hours.",
      });
    } catch (err) {
      toast.error("Couldn't upload photos", { description: errorMessage(err) });
    } finally {
      setUploadingPhotos(0);
      qc.invalidateQueries({ queryKey: premisesPhotosKey(user.id) });
    }
  };

  const removePhoto = async (photo: PremisesPhoto) => {
    if (!user) return;
    try {
      await deletePremisesPhoto(photo);
      toast.success("Photo deleted");
    } catch (err) {
      toast.error("Couldn't delete the photo", { description: errorMessage(err) });
    } finally {
      qc.invalidateQueries({ queryKey: premisesPhotosKey(user.id) });
      // An approved photo leaves the storefront and the profile score.
      qc.invalidateQueries({ queryKey: ["vendor_profile", "mine", user.id] });
      qc.invalidateQueries({ queryKey: ["vendor_dashboard", user.id] });
    }
  };

  // ── ?focus= deep links ────────────────────────────────────────
  // The Business Profile Score checklist links straight at the control that
  // fills each item in. Section targets scroll and flash; modal targets open
  // the sheet directly. The targets live inside the effect (they only call state setters,
  // which never change), so it still runs once per ?focus=.
  const focusHandledRef = useRef(false);
  useEffect(() => {
    const MODAL_TARGETS: Record<string, () => void> = {
      "business-category": () => setShowCategoriesModal(true),
      // Seller Home's "Verify your email" reminder (email verification, 2026-12-21).
      contact: () => setShowContactModal(true),
      employees: () => setShowEmployeesModal(true),
      "year-established": () => setShowYearModal(true),
      turnover: () => setShowTurnoverModal(true),
    };
    // "capacity" is the Capacity bands (vendor_profiles.capacity), the field the score reads (SH-049), not Monthly Capacity.
    const SECTION_TARGETS = ["business-name", "about-us", "contact-details", "office-pictures", "detailed-information", "capacity"];
    const target = searchParams.get("focus");
    if (!target || focusHandledRef.current) return;
    focusHandledRef.current = true;

    if (MODAL_TARGETS[target]) {
      MODAL_TARGETS[target]();
      return;
    }
    if (!SECTION_TARGETS.includes(target)) return;

    // "Total Employees" / "Year of Establishment" / "Business Category" live
    // inside the collapsible, so make sure it is open before scrolling.
    if (target === "detailed-information" || target === "capacity") setDetailsOpen(true);

    // Wait a frame so the section has laid out (and expanded) before measuring.
    const raf = requestAnimationFrame(() => {
      document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlight(target);
    });
    return () => cancelAnimationFrame(raf);
  }, [searchParams]);

  // Drop the highlight ring after it has been seen.
  useEffect(() => {
    if (!highlight) return;
    const t = setTimeout(() => setHighlight(null), 2400);
    return () => clearTimeout(t);
  }, [highlight]);

  const contactInitial = useMemo(
    () => ({
      ownerName: store?.ownerName ?? "",
      phone: store?.phone ?? "",
      whatsapp: store?.whatsapp ?? "",
      ownerEmail: store?.ownerEmail ?? "",
      website: store?.website ?? "",
      addressLine: store?.addressLine ?? "",
      area: store?.area ?? "",
      landmark: store?.landmark ?? "",
      city: store?.city ?? "",
      state: store?.state ?? "",
      postalCode: store?.postalCode ?? "",
    }),
    [store]
  );

  // ── Banner ────────────────────────────────────────────────────
  // vendor_profiles.banner_url has always existed, uploadVendorImage has always
  // handled it, and the BUYER-facing /vendor/:id page has always rendered it —
  // but this page painted a static DEMO_BANNER and offered no way to set one.
  // Buyers could therefore see a banner the vendor could never upload.
  const bannerInputRef = useRef<HTMLInputElement | null>(null);
  const handleBannerFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const problem = pictureProblem(file);
    if (problem) { toast.error(problem.title, { description: problem.description }); return; }
    if (!user) { toast.error("Sign in to change your banner"); return; }
    setUploadingBanner(true);
    try {
      const url = await uploadVendorImage(user.id, file, "banner");
      await persist({ bannerUrl: url }, "Banner updated");
    } catch (err) {
      toast.error("Couldn't upload the banner", { description: errorMessage(err) });
    } finally {
      setUploadingBanner(false);
    }
  };

  // ── Brand's Recommendations ───────────────────────────────────
  // A curated SUBSET of live products in a vendor-chosen order, persisted to
  // vendor_profiles.recommended_product_ids. The drag-to-reorder grid was
  // already well built; it just wrote to component state and threw the order
  // away on unmount.
  //
  // Ids are resolved against the live catalogue on every render, so a product
  // that was deleted or taken off sale simply drops out of the strip instead of
  // rendering a dangling card.
  const recommendItems = useMemo(() => {
    const byId = new Map(liveProducts.map((p) => [p.id, p]));
    return recommendIds.map((id) => byId.get(id)).filter((p): p is VendorProductRow => Boolean(p));
  }, [recommendIds, liveProducts]);

  const saveRecommendations = async (ids: string[]) => {
    const previous = recommendIds;
    setRecommendIds(ids);
    if (!(await persist({ recommendedProductIds: ids }, "Featured products updated"))) setRecommendIds(previous);
  };

  /** Moves a featured product to another place. The arrows work with a finger; dragging needs a mouse. */
  const moveRecommended = (from: number, to: number) => {
    if (from === to || to < 0 || to >= recommendItems.length) return;
    const next = recommendItems.map((p) => p.id);
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    void saveRecommendations(next);
  };

  const toggleRecommend = (id: string) => {
    const next = recommendIds.includes(id) ? recommendIds.filter((x) => x !== id) : [...recommendIds, id];
    void saveRecommendations(next);
  };

  // ── All Products ──────────────────────────────────────────────
  // Real rows for this vendor. SORT and FILTER are wired to this list — they
  // were bare <button>s with no handler, which is worse than no control.
  // The same filters buyers get on the store page (filters plan 2026-12-23): the kinds listed, their questions, Gender,
  // Price …, from the seller's listings.
  const productIds = useMemo(() => myProducts.map((p) => p.id), [myProducts]);
  const myFilters = useListingFilters({ ids: productIds, exclude: OWN_SKIP });
  const typeFacet = myFilters.facets.find((f) => f.id === "category");
  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    const rows = myProducts.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q)) return false;
      return myFilters.matches(p.id);
    });
    const priceOf = (p: VendorProductRow) => Number(p.price) || 0;
    switch (sortBy) {
      case "price_asc":  return [...rows].sort((a, b) => priceOf(a) - priceOf(b));
      case "price_desc": return [...rows].sort((a, b) => priceOf(b) - priceOf(a));
      case "name":       return [...rows].sort((a, b) => a.name.localeCompare(b.name));
      default:           return rows; // already created_at desc from the query
    }
  }, [myProducts, productSearch, myFilters, sortBy]);

  // "Cosora Member Since", derived from the real signup date rather than the
  // literal string "1 Year" every vendor used to see. The public vendor page
  // shows the same label (lib/memberSince.ts).
  const memberSince = useMemo(() => memberSinceLabel(store?.createdAt), [store?.createdAt]);

  // What the business is, where it sells and how much it makes (Ranking Part 1, F2).
  // Choosing a type also writes its label to business_type, which the header and
  // review cards show.
  const lang = useLang();
  const tr = useT();
  const { data: capacityRows = EMPTY_CAPACITY } = useVendorCapacity(user?.id);
  // Each label is translated on its own: the joined line is in no catalogue, so it stayed English in Hindi and Gujarati.
  const typeSummary = [...(store?.businessTypes?.length ? store.businessTypes : [store?.primaryType]).map(primaryTypeLabel), ...(store?.capabilities ?? []).map(capabilityLabel)]
    .filter(Boolean).map((label) => tr(label as string)).join(" · ");
  const servedSummary = (store?.servedStates ?? [])
    .map((code) => stateByCode(code))
    .map((st) => (st ? (lang === "hi" ? st.hi : lang === "gu" ? st.gu : st.name) : ""))
    .filter(Boolean).join(", ");
  const capacitySummary = capacityRows
    .map((r) => `${tr(categoryRootName(r.categoryRoot))}: ${r.monthlyCapacity.toLocaleString("en-IN")} ${tr(r.unit)}`)
    .join("; ");
  // The database sets primary_type (the first) and the joined labels from business_types.
  const saveType = (types: string[], capabilities: string[]) =>
    persist({ businessTypes: types, capabilities }, "Business type updated");
  const saveServedStates = (servedStates: string[]) => persist({ servedStates }, "States updated");
  // Registration asks only for the business type (Mitra, 2026-11-13, D4); where a seller delivers and how much they
  // make are asked for here instead, until both are in.
  const needsServedStates = Boolean(store) && (store?.servedStates ?? []).length === 0;
  const needsCapacity = Boolean(store) && capacityRows.length === 0;
  const saveCapacity = async (rows: CapacityRow[]): Promise<boolean> => {
    if (!user) { toast.error("Sign in to edit your business profile"); return false; }
    try {
      await saveVendorCapacity(user.id, rows);
      qc.invalidateQueries({ queryKey: ["vendor_capacity", user.id] });
      toast.success("Capacity updated");
      return true;
    } catch (e) {
      toast.error("Couldn't save", { description: errorMessage(e) });
      return false;
    }
  };

  const detailRows = useMemo(() => [
    { label: "Business Type",          value: typeSummary || vendorTypeLabel || "Add business type", clickable: true, onClick: () => setShowTypeSheet(true) },
    { label: "States You Serve",       value: servedSummary || "Add states you serve", clickable: true, onClick: () => setShowStatesSheet(true) },
    { label: "Monthly Capacity",       value: capacitySummary || "Add monthly capacity", clickable: true, onClick: () => setShowCapacitySheet(true) },
    // Same field as the Contact Details "owner name" row, so it has to show the
    // same empty state rather than a fabricated fallback name.
    { label: "Owner",                  value: store?.ownerName?.trim() || "Add owner name", clickable: true, onClick: () => setShowContactModal(true) },
    { label: "Total Employees",        value: employeeCount || "Add employee count", clickable: true, onClick: () => setShowEmployeesModal(true) },
    { label: "Year of Establishment",  value: store?.yearEstablished ? String(store.yearEstablished) : "Add year", clickable: true, onClick: () => setShowYearModal(true) },
    // Was the literal "1 Year" for a vendor who signed up yesterday.
    { label: "Cosora Member Since",    value: memberSince ?? "—" },
    // PAN used to fall back to "ABCPR1234D" — a plausible-looking fake PAN
    // presented to an unverified vendor as if it were their own.
    { label: "PAN",                    value: store?.pan?.trim() || "Add PAN", clickable: !store?.pan?.trim(), onClick: () => navigate("/kyc") },
    // GSTIN and CIN are collected at signup, have columns, are already read into
    // VendorStoreData — and were visible to the vendor NOWHERE in the app, while
    // GST is shown to buyers on /vendor/:id.
    { label: "GSTIN",                  value: store?.gstin?.trim() || "Not provided" },
    { label: "CIN",                    value: store?.cin?.trim() || "Not provided" },
    // Was the literal "Rs 2 - 5 Cr" with no column behind it. Now a real
    // column with a range picker, empty until the vendor sets one.
    { label: "Annual Turnover",        value: annualTurnover || "Add turnover range", clickable: true, onClick: () => setShowTurnoverModal(true) },
  ], [employeeCount, annualTurnover, vendorTypeLabel, typeSummary, servedSummary, capacitySummary, memberSince, navigate, store?.ownerName, store?.pan, store?.gstin, store?.cin, store?.yearEstablished]);

  const reduced = useReducedMotion();

  return (
    <DashboardLayout>
      <motion.div
        className="space-y-3 pb-24 max-w-2xl mx-auto lg:max-w-3xl"
        variants={reduced ? {} : page}
        initial="hidden"
        animate="show"
      >

        {/* ══════════════════════════════════════════════════════
            HERO BANNER — full background image, all info on top
        ══════════════════════════════════════════════════════ */}
        <motion.section variants={section} className="rounded-2xl overflow-hidden relative">
          {/* Background: the vendor's real banner, or the drawn default, the same box buyers see on the store
              page (2026-10-17). Never a stock photo. */}
          <div className={HERO_BOX}>
            <StoreHeroBackground bannerUrl={store?.bannerUrl} brandName={brandDisplay || "Brand"} tone="vendor" centered />

            {/* Trust seal — gated on the SAME rule the buyer side uses
                (trustSealFromParts: admin verification, an active paid plan, or
                an ad-bought verification window). It used to render
                unconditionally, so every vendor saw themselves as verified,
                including the ones buyers see no seal for at all. */}
            {/* The seal and the banner button share one row at the top: stacked, the second sat over the store name's
                faded wordmark, which the banner draws just below the top row (2026-12-12). */}
            <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
              {isTrusted ? (
                <span className="rounded-md bg-[#f59e0b] px-2.5 py-1 text-[10px] font-bold text-white tracking-wide italic lg:px-3 lg:py-1.5 lg:text-xs">
                  TrustedSEAL
                </span>
              ) : (
                <button
                  onClick={() => navigate("/advertisements")}
                  className="rounded-md bg-white/20 px-2.5 py-1 text-[10px] font-bold text-white tracking-wide backdrop-blur hover:bg-white/30 transition-colors lg:px-3 lg:py-1.5 lg:text-xs"
                >
                  Get verified
                </button>
              )}

            {/* Banner edit — replaces a 3-dot menu that opened nothing. */}
            <button
              onClick={() => bannerInputRef.current?.click()}
              disabled={uploadingBanner}
              aria-label={store?.bannerUrl ? "Change banner" : "Add banner"}
              title="Best at 1600 × 600 px. Phones show the middle of it, so keep your logo and text there."
              className="flex h-7 items-center gap-1 rounded-full bg-white/20 px-2.5 text-white backdrop-blur hover:bg-white/30 transition-colors disabled:opacity-60 lg:h-8 lg:px-3"
            >
              <Pencil className="h-3 w-3" />
              <span className="text-[10px] font-semibold lg:text-xs">{uploadingBanner ? "Uploading…" : "Banner"}</span>
            </button>
            </div>

            {/* All text content — centred at the bottom (2026-12-20, Mitra; it was on the left) */}
            {/* Phone layout unchanged; on a laptop (lg) the same block is set larger, so it reads at the banner's size
                instead of a phone's text on a wide picture (2026-12-18, Mitra). */}
            <div className="absolute bottom-0 left-0 right-0 px-4 pb-4 z-10 text-center lg:px-7 lg:pb-6">
              {/* Brand name */}
              <h1 className="line-clamp-2 break-words text-xl sm:text-2xl lg:text-4xl font-extrabold text-white tracking-wide leading-tight uppercase">
                {brandDisplay}
              </h1>

              {/* City, Country */}
              <div className="flex items-center justify-center gap-1 mt-0.5 mb-2 lg:mt-1.5 lg:mb-3">
                <MapPin className="h-3 w-3 text-white/80 shrink-0 lg:h-4 lg:w-4" />
                <span className="text-xs text-white/80 lg:text-sm">
                  {storeLocation ? `${storeLocation} · ${storeCountry}` : storeCountry}
                </span>
              </div>

              {/* Followers + All Items — real counts. Were "7,333" and "3,538". */}
              <div className="flex items-center justify-center gap-6 mb-1 lg:gap-10 lg:mb-2">
                <div>
                  <p className="text-[10px] text-white/70 uppercase tracking-wider leading-none lg:text-xs">Followers</p>
                  <p className="text-lg font-bold text-white leading-tight lg:mt-0.5 lg:text-2xl">
                    {(store?.followers ?? 0).toLocaleString("en-IN")}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-white/70 uppercase tracking-wider leading-none lg:text-xs">All Items</p>
                  <p className="text-lg font-bold text-white leading-tight lg:mt-0.5 lg:text-2xl">
                    {productsTotal.toLocaleString("en-IN")}
                  </p>
                </div>
              </div>

              {/* Vendor type */}
              {vendorTypeLabel && <p className="text-xs text-white/80 font-medium lg:text-sm">{vendorTypeLabel.split(",").map((s) => tr(s.trim())).join(", ")}</p>}
            </div>
          </div>

          {/* Office photo strip — white card below banner */}
          <div className="bg-white px-4 py-3 lg:px-7 lg:py-5">
            {/* Laptop only: a heading, so the strip isn't one lone tile on a wide white card. */}
            <div className="mb-3 hidden items-baseline justify-between gap-4 lg:flex">
              <div>
                <h2 className="text-sm font-bold text-gray-900">Business photos</h2>
                <p className="mt-0.5 text-xs text-gray-500">Buyers see your approved photos on your store.</p>
              </div>
              <span className="shrink-0 text-xs font-medium text-gray-400">{countedPhotos(officePhotos)}/{PREMISES_PHOTO_LIMIT}</span>
            </div>
            <div
              ref={photoStrip}
              className="flex gap-2.5 overflow-x-auto pb-1 scrollbar-hide"
              onScroll={(e) => {
                const el = e.currentTarget;
                // One tile and its gap (80 + 10 px on a phone, 96 + 10 on a laptop); keeps the dot in step with the tile scrolled to.
                const tile = el.firstElementChild instanceof HTMLElement ? el.firstElementChild.offsetWidth + 10 : 90;
                setPhotoPage(Math.round(el.scrollLeft / tile));
              }}
            >
              {/* Add photo button */}
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                disabled={uploadingPhotos > 0 || photoSlotsLeft === 0}
                className="flex-shrink-0 flex flex-col items-center disabled:opacity-60"
              >
                <div className="h-20 w-20 lg:h-24 lg:w-24 rounded-xl bg-gray-100 border-2 border-dashed border-gray-300 flex items-center justify-center cursor-pointer hover:bg-gray-50">
                  <Plus className="h-6 w-6 text-blue-500" />
                </div>
                <p className="mt-1 text-[10px] text-gray-400">Add Photo</p>
              </button>

              {/* Placeholder tiles while the picked files upload */}
              {Array.from({ length: uploadingPhotos }).map((_, i) => (
                <div key={`up-${i}`} className="flex-shrink-0 text-center">
                  <div className="h-20 w-20 lg:h-24 lg:w-24 animate-pulse rounded-xl bg-gray-200" />
                  <p className="mt-1 text-[10px] text-gray-400">Uploading</p>
                </div>
              ))}

              {officePhotos.map((photo, i) => (
                <div key={photo.id} className="flex-shrink-0 text-center">
                  <div className="relative h-20 w-20 lg:h-24 lg:w-24 overflow-hidden rounded-xl border border-gray-100 bg-gray-100">
                    <img src={cdnUrl(photo.url)} alt={`Office photo ${i + 1}`} className="h-full w-full object-cover" loading="lazy" />
                    <PhotoStatusBadge status={photo.status} />
                  </div>
                </div>
              ))}
            </div>
            {/* Scroll dots — one per photo, hidden entirely when there's nothing to scroll */}
            {officePhotos.length > 1 && photosScroll && (
              <div className="flex items-center justify-center gap-1 mt-2">
                {officePhotos.map((photo, i) => (
                  <span key={photo.id} className={`h-1.5 rounded-full transition-all ${i === photoPage ? "w-4 bg-blue-500" : "w-1.5 bg-gray-300"}`} />
                ))}
              </div>
            )}
          </div>
        </motion.section>

        {(needsServedStates || needsCapacity) && (
          <motion.section variants={section} data-testid="reach-nudge"
            className="rounded-2xl border border-brand-vendor/30 bg-brand-vendor/5 p-4">
            <h2 className="text-sm font-bold text-gray-900">Finish your business details</h2>
            <p className="mt-1 text-xs leading-5 text-gray-600">
              Add the states you deliver to and how much you can make each month. Your capacity stays private to you
              and Cosora.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {needsServedStates && (
                <button type="button" onClick={() => setShowStatesSheet(true)}
                  className="rounded-full bg-brand-vendor px-3 py-1.5 text-xs font-semibold text-white">
                  Add the states you deliver to
                </button>
              )}
              {needsCapacity && (
                <button type="button" onClick={() => setShowCapacitySheet(true)}
                  className="rounded-full border border-brand-vendor px-3 py-1.5 text-xs font-semibold text-brand-vendor">
                  Add how much you make each month
                </button>
              )}
            </div>
          </motion.section>
        )}

        {/* The business name: a new one goes to Cosora for review (Mitra, 2026-12-23). */}
        {canRename && (
          <motion.section id="business-name" variants={section} className={`rounded-2xl border bg-white p-4 transition-colors duration-500 ${highlight === "business-name" ? "border-blue-400 ring-2 ring-blue-200" : "border-gray-200"}`}>
            <BusinessNameCard accountId={user?.id} name={brandDisplay} />
          </motion.section>
        )}

        {/* ══════════════════════════════════════════════════════
            ABOUT US
        ══════════════════════════════════════════════════════ */}
        <motion.section id="about-us" variants={section} className={`rounded-2xl border bg-white p-4 transition-colors duration-500 ${highlight === "about-us" ? "border-blue-400 ring-2 ring-blue-200" : "border-gray-200"}`}>
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-bold text-gray-900">About Us</h2>
            <motion.button whileTap={TAP} transition={TAP_T} onClick={() => setShowAboutModal(true)} aria-label="Edit About Us" className="-my-1.5 -mr-2 flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50">
              Edit <Pencil className="h-3 w-3" />
            </motion.button>
          </div>
          {store?.about?.trim() ? (
            <p className="text-sm text-gray-600 leading-relaxed whitespace-pre-line">{store.about}</p>
          ) : (
            <button onClick={() => setShowAboutModal(true)} className="text-left text-sm text-gray-400 leading-relaxed hover:text-gray-600">
              Tell buyers what your business does
            </button>
          )}
        </motion.section>

        {/* ══════════════════════════════════════════════════════
            CONTACT DETAILS
        ══════════════════════════════════════════════════════ */}
        <motion.section id="contact-details" variants={section} className={`rounded-2xl border bg-white p-4 transition-colors duration-500 ${highlight === "contact-details" ? "border-blue-400 ring-2 ring-blue-200" : "border-gray-200"}`}>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-gray-900">Contact Details</h2>
            <motion.button whileTap={TAP} transition={TAP_T} onClick={() => setShowContactModal(true)} aria-label="Edit contact details" className="-my-1.5 -mr-2 flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50">
              Edit <Pencil className="h-3 w-3" />
            </motion.button>
          </div>
          <div className="space-y-0 divide-y divide-gray-100">
            {[
              { Icon: Users, value: store?.ownerName?.trim(), empty: "Add owner name" },
              { Icon: MapPin, value: fullAddress, empty: "Add address" },
              { Icon: Phone, value: store?.phone?.trim() ? displayPhone(store.phone) : "", empty: "Add phone number" },
            ].map(({ Icon, value, empty }, i) => (
              <div key={i} className={`flex items-start gap-3 ${i === 0 ? "pb-3" : "py-3"}`}>
                <Icon className="h-4 w-4 text-gray-400 shrink-0 mt-0.5" />
                {value ? (
                  <span className="text-sm text-gray-700">{value}</span>
                ) : (
                  <button onClick={() => setShowContactModal(true)} className="-my-1.5 py-1.5 text-left text-sm text-gray-500 hover:text-gray-700">{empty}</button>
                )}
              </div>
            ))}

            {/* WhatsApp — written at onboarding, read into VendorStoreData, and
                rendered by no vendor page until now. */}
            <div className="flex items-center justify-between py-3">
              <div className="flex items-center gap-3">
                <MessageCircle className="h-4 w-4 text-gray-400 shrink-0" />
                {store?.whatsapp?.trim() ? (
                  <span className="text-sm text-gray-700" data-no-translate>{displayPhone(store.whatsapp)}</span>
                ) : (
                  <button onClick={() => setShowContactModal(true)} className="-my-1.5 py-1.5 text-sm text-gray-500 hover:text-gray-700">
                    Add WhatsApp number
                  </button>
                )}
              </div>
              {store?.whatsapp?.trim() && (
                <span className="shrink-0 text-[10px] font-semibold text-gray-400">WhatsApp</span>
              )}
            </div>

            {/* Email */}
            <div className="flex items-center justify-between py-3">
              <div className="flex items-center gap-3">
                <Mail className="h-4 w-4 text-gray-400 shrink-0" />
                {store?.ownerEmail?.trim() ? (
                  <span className="text-sm text-gray-700 break-all">{store.ownerEmail}</span>
                ) : (
                  <button onClick={() => setShowContactModal(true)} className="-my-1.5 py-1.5 text-sm text-gray-500 hover:text-gray-700">Add email ID</button>
                )}
              </div>
              {!store?.ownerEmail?.trim() && (
                <span className="flex shrink-0 items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-500">
                  <AlertTriangle className="h-3 w-3" /> Missing Info
                </span>
              )}
            </div>

            {/* Website */}
            <div className="flex items-center justify-between py-3">
              <div className="flex items-center gap-3">
                <Globe className="h-4 w-4 text-gray-400 shrink-0" />
                {store?.website?.trim() ? (
                  <span className="text-sm text-gray-700 break-all">{store.website}</span>
                ) : (
                  <button onClick={() => setShowContactModal(true)} className="-my-1.5 py-1.5 text-sm text-gray-500 hover:text-gray-700">Add Website</button>
                )}
              </div>
              {!store?.website?.trim() && (
                <span className="flex shrink-0 items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-500">
                  <AlertTriangle className="h-3 w-3" /> Missing Info
                </span>
              )}
            </div>

            {/* Social Media: the links saved on Social Links (/add-social-links), as buyers see them on the store
                (socialLinksForDisplay). This row only ever offered "Add your social links", so a seller who had added
                them never saw them here (2026-12-18, Mitra: "those two options should be connected"). */}
            <div className="pt-3" data-testid="profile-social-links">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-gray-800">Social Media</span>
                {socialLinks.length > 0 ? (
                  <motion.button whileTap={TAP} transition={TAP_T} onClick={() => navigate("/add-social-links")}
                    aria-label="Edit social links"
                    className="-my-1.5 -mr-2 flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50">
                    Edit <Pencil className="h-3 w-3" />
                  </motion.button>
                ) : (
                  <motion.button whileTap={TAP} transition={TAP_T} onClick={() => navigate("/add-social-links")} className="-my-1.5 -mr-2 rounded-lg px-2 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50">
                    Add your social links
                  </motion.button>
                )}
              </div>
              {socialLinks.length > 0 && (
                <ul className="mt-2 space-y-2">
                  {socialLinks.map((l) => (
                    <li key={l.url} className="flex min-w-0 items-center gap-3 text-sm">
                      <span className="w-24 shrink-0 text-xs font-semibold text-gray-500">{l.label}</span>
                      <a href={l.url} target="_blank" rel="noopener noreferrer nofollow" data-no-translate
                        className="min-w-0 truncate text-gray-700 hover:text-brand-vendor hover:underline">
                        {l.url.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "")}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </motion.section>

        {/* ══════════════════════════════════════════════════════
            REVIEWS AND RATINGS
        ══════════════════════════════════════════════════════ */}
        <motion.section variants={section} className="rounded-2xl border border-gray-200 bg-white p-4">
          <h2 className="text-base font-bold text-gray-900 mb-4">Reviews and Ratings</h2>

          {/* A vendor with no reviews used to see a 4.5 average and an
              80/5/0/0/15 star split — a fabricated reputation, on their own
              profile, indistinguishable from a real one. Empty now renders
              empty, with the one action that changes it. */}
          {!hasRealReviews ? (
            <div className="py-6 text-center">
              <div className="mb-3 flex items-center justify-center gap-0.5">
                {[1, 2, 3, 4, 5].map((i) => (
                  <Star key={i} className="h-5 w-5 text-gray-200 fill-gray-200" />
                ))}
              </div>
              <p className="text-sm font-semibold text-gray-900">No reviews yet</p>
              <p className="mx-auto mt-1 max-w-xs text-sm text-gray-500">
                Share your review link to collect the first one.
              </p>
              <motion.button whileTap={TAP} transition={TAP_T} onClick={() => navigate("/reviews")}
                className="mt-3 rounded-full bg-brand-vendor px-4 py-2 text-xs font-bold text-white hover:bg-brand-vendor-deep transition-colors">
                Get reviews
              </motion.button>
            </div>
          ) : (
            <>
              {/* Score row */}
              <div className="flex items-center gap-4 mb-5">
                <div className="text-center">
                  <span className="text-4xl font-extrabold text-gray-900">{reviewAvg.toFixed(1)}</span>
                  <span className="text-base text-gray-400">/5</span>
                </div>
                <div>
                  <div className="flex items-center gap-0.5 mb-0.5">
                    {[1,2,3,4,5].map(i => (
                      <Star key={i} className={`h-5 w-5 ${i <= Math.round(reviewAvg) ? "text-yellow-400 fill-yellow-400" : "text-gray-200 fill-gray-200"}`} />
                    ))}
                  </div>
                  <p className="text-xs text-gray-500">{reviewCount === 1 ? "1 review" : `${reviewCount.toLocaleString("en-IN")} reviews`}</p>
                </div>
              </div>

              {/* Bars */}
              <motion.div variants={listContainer} className="space-y-2.5">
                {reviewBars.map(row => (
                  <motion.div variants={listItem} key={row.stars} className="flex items-center gap-3">
                    <span className="w-10 text-xs text-gray-500 shrink-0 text-right">{row.stars} Star</span>
                    <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${row.percent}%`, backgroundColor: row.color }} />
                    </div>
                    <span className="w-8 text-right text-xs text-gray-500 shrink-0">{row.percent}%</span>
                  </motion.div>
                ))}
              </motion.div>
            </>
          )}
        </motion.section>

        {/* ══════════════════════════════════════════════════════
            DETAILED INFORMATION (collapsible)
        ══════════════════════════════════════════════════════ */}
        <motion.section id="detailed-information" variants={section} className={`rounded-2xl border bg-white overflow-hidden transition-colors duration-500 ${highlight === "detailed-information" ? "border-blue-400 ring-2 ring-blue-200" : "border-gray-200"}`}>
          <motion.button whileTap={TAP} transition={TAP_T}
            className="flex w-full items-center justify-between px-4 py-3.5 text-left"
            onClick={() => setDetailsOpen(p => !p)}
          >
            <h2 className="text-sm font-bold text-gray-900">Detailed information</h2>
            <ChevronDown className={`h-4 w-4 text-gray-500 transition-transform duration-200 ${detailsOpen ? "rotate-180" : ""}`} />
          </motion.button>

          {detailsOpen && (
            <div className="border-t border-gray-100 px-4 py-4 space-y-5">
              {/* A Month and a Year select sat at the top of this section, wired
                  to useState and to nothing else: they saved nothing and
                  filtered nothing. Removed. */}

              {/* Detail rows */}
              <div className="space-y-3.5 divide-y divide-gray-50">
                {detailRows.map(row => (
                  <div key={row.label} className="flex items-center justify-between gap-4 text-sm pt-3 first:pt-0">
                    <span className="text-gray-500">{row.label}</span>
                    {row.clickable
                      ? <button onClick={row.onClick} className="-my-1.5 -mr-2 rounded-lg px-2 py-1.5 font-semibold text-blue-600 text-right hover:bg-blue-50">{row.value}</button>
                      : <span className="font-semibold text-gray-800 text-right">{row.value}</span>}
                  </div>
                ))}
              </div>

              {/* Capacity — now persisted to vendor_profiles.capacity and shown
                  to buyers on /vendor/:id. It used to be local useState seeded
                  to ["Medium"], so it recorded nothing and every profile
                  silently claimed to be a medium-scale manufacturer. An unset
                  capacity is EMPTY, not Medium. */}
              <div id="capacity" className={`rounded-xl transition-colors duration-500 ${highlight === "capacity" ? "ring-2 ring-blue-200" : ""}`}>
                <p className="text-sm font-bold text-gray-900 mb-0.5">Capacity</p>
                <p className="text-xs text-gray-400 mb-3">
                  Buyers see this on your storefront. Pick every band you can produce at.
                </p>
                <div className="space-y-2">
                  {capacityOptions.map(opt => {
                    const isSel = capacity.includes(opt.key);
                    return (
                      <button key={opt.key} onClick={() => toggleCapacity(opt.key)}
                        className={`flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${isSel ? "border-blue-500 bg-blue-50" : "border-gray-200 bg-white"}`}>
                        <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${isSel ? "border-blue-600 bg-blue-600" : "border-gray-300"}`}>
                          {isSel && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                        </span>
                        <span className={`text-xs leading-relaxed ${isSel ? "font-medium text-blue-700" : "text-gray-500"}`}>{opt.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Catalogue — real rows from `catalogues`, replacing a dropzone
                  with no <input> and no handler, and two invented PDFs
                  ("Caramel_Tshirts_2026.pdf", "Denim_Lookbook_Q2.pdf",
                  "PDF • 3.2 MB") whose Download buttons did nothing. */}
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-sm font-bold text-gray-900">Catalogue</p>
                  {(catalogues?.length ?? 0) > 0 && (
                    <button onClick={() => navigate("/upload-catalogue")} className="-my-1.5 -mr-2 rounded-lg px-2 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50">
                      Upload
                    </button>
                  )}
                </div>

                {cataloguesLoading ? (
                  <div className="space-y-2">
                    {[0, 1].map((i) => <div key={i} className="h-[52px] animate-pulse rounded-xl bg-gray-100" />)}
                  </div>
                ) : (catalogues?.length ?? 0) === 0 ? (
                  <button
                    onClick={() => navigate("/upload-catalogue")}
                    className="w-full rounded-xl border-2 border-dashed border-gray-200 p-4 text-center hover:border-blue-300 transition-colors"
                  >
                    <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-blue-50 text-blue-600">
                      <Upload className="h-4 w-4" />
                    </div>
                    <p className="text-sm font-semibold text-blue-600">Upload Catalogue PDF</p>
                    <p className="text-xs text-gray-400 mt-0.5">Your uploaded catalogues will appear here.</p>
                  </button>
                ) : (
                  <div className="space-y-2">
                    {catalogues!.map((cat) => (
                      <div key={cat.id} className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 px-3 py-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gray-100">
                            <FileText className="h-4 w-4 text-gray-500" />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-gray-800">{cat.title}</p>
                            <p className="text-[10px] text-gray-400">
                              {cat.pageCount ? `${cat.pageCount} pages · ` : ""}
                              {cat.status === "live" ? "Live" : cat.status === "under_review" ? "In review" : cat.status === "rejected" ? "Rejected" : "Draft"}
                              {` · ${cat.createdAt}`}
                            </p>
                          </div>
                        </div>
                        {webUrl(cat.fileUrl) ? (
                          <a
                            href={webUrl(cat.fileUrl) as string}
                            target="_blank"
                            rel="noreferrer"
                            className="-my-1.5 -mr-1 flex shrink-0 items-center gap-1 rounded-lg px-2 py-2 text-xs font-semibold text-blue-600 hover:bg-blue-50"
                          >
                            <Download className="h-3.5 w-3.5" /> Download
                          </a>
                        ) : (
                          <span className="shrink-0 text-[10px] text-gray-400">No file</span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Business Category */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-sm font-bold text-gray-900">Business Category</p>
                  <button onClick={() => setShowCategoriesModal(true)} className="-my-1.5 -mr-2 rounded-lg px-2 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50">Edit</button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {businessCategories.length === 0 ? (
                    <button onClick={() => setShowCategoriesModal(true)} className="text-xs text-gray-400 hover:text-gray-600">
                      Add the categories buyers should find you under
                    </button>
                  ) : (
                    businessCategories.map(cat => (
                      <span key={cat} className="rounded-full bg-blue-50 border border-blue-200 px-3 py-1 text-xs font-medium text-blue-600">{cat}</span>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </motion.section>

        {/* ══════════════════════════════════════════════════════
            OFFICE PICTURES (grid)
        ══════════════════════════════════════════════════════ */}
        <motion.section id="office-pictures" variants={section} className={`rounded-2xl border bg-white p-4 transition-colors duration-500 ${highlight === "office-pictures" ? "border-blue-400 ring-2 ring-blue-200" : "border-gray-200"}`}>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-900">Office Pictures</h2>
            {/* The profile score rewards 5 or more approved photos, so show progress toward that. */}
            {officePhotos.length > 0 && approvedPhotos < 5 && (
              <span className="text-[10px] font-medium text-gray-400">{`${approvedPhotos} of 5 approved`}</span>
            )}
          </div>
          <p className="mb-3 text-xs text-gray-500">
            Cosora checks each photo before buyers see it, usually within 24–48 hours. Up to 12 photos.
          </p>
          <motion.div variants={listContainer} className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              disabled={uploadingPhotos > 0 || photoSlotsLeft === 0}
              aria-label="Add premises photos"
              className="aspect-square rounded-xl bg-gray-100 border-2 border-dashed border-gray-300 flex items-center justify-center cursor-pointer hover:bg-gray-50 disabled:opacity-60"
            >
              <Plus className="h-7 w-7 text-blue-500" />
            </button>
            {Array.from({ length: uploadingPhotos }).map((_, i) => (
              <div key={`gup-${i}`} className="aspect-square animate-pulse rounded-xl bg-gray-200" />
            ))}
            {officePhotos.map((photo, i) => (
              <motion.div variants={listItem} key={photo.id} className="relative aspect-square overflow-hidden rounded-xl"
                data-testid="premises-photo" data-status={photo.status}>
                <img src={cdnUrl(photo.url)} alt={`Office photo ${i + 1}`} className="h-full w-full object-cover" loading="lazy" />
                <PhotoStatusBadge status={photo.status} />
                <button
                  type="button"
                  onClick={() => setPhotoToDelete(photo)}
                  aria-label={`Delete office photo ${i + 1}`}
                  className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/75"
                >
                  <X className="h-4 w-4" />
                </button>
              </motion.div>
            ))}
          </motion.div>
          {/* A rejected photo says why, so the seller can replace it: a rejection reason must reach the seller. */}
          {officePhotos.some((p) => p.status === "rejected") && (
            <ul className="mt-3 space-y-1" data-testid="premises-photo-rejections">
              {officePhotos.map((photo, i) => photo.status === "rejected" && (
                <li key={photo.id} className="text-xs text-brand-vendor">
                  <span>{`Photo ${i + 1} wasn't approved.`}</span>{" "}
                  {photo.rejectionReason && <span data-no-translate>{photo.rejectionReason}</span>}{" "}
                  <span>Delete it and add another.</span>
                </li>
              ))}
            </ul>
          )}
          {officePhotos.length === 0 && uploadingPhotos === 0 && (
            <p className="mt-3 text-xs text-gray-400">
              Add photos of your factory, sampling unit and packing area so buyers can see how you operate.
            </p>
          )}
        </motion.section>

        {/* ══════════════════════════════════════════════════════
            BRAND'S CATEGORIES (horizontal scroll)
        ══════════════════════════════════════════════════════ */}
        <motion.section variants={section} className="rounded-2xl border border-gray-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-900">Brand's Categories</h2>
            {businessCategories.length > 0 && (
              <button onClick={() => setShowCategoriesModal(true)} className="-my-1.5 -mr-2 rounded-lg px-2 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50">Edit</button>
            )}
          </div>
          {/* The real text[] the vendor sets through the shared category picker.
              This block used to render six imported Korean fashion brand logos
              (chuu, cherrykoko, brandi, stylenanda, styleonme, hotping) labelled
              "T-Shirts", "Denim", "Printing"… — other companies' brand IP
              presented as this vendor's own categories — under four hardcoded
              scroll dots that never moved. */}
          {businessCategories.length === 0 ? (
            <button
              onClick={() => setShowCategoriesModal(true)}
              className="w-full rounded-xl border-2 border-dashed border-gray-200 px-4 py-6 text-center hover:border-blue-300 transition-colors"
            >
              <Tag className="mx-auto mb-2 h-6 w-6 text-blue-500" />
              <p className="text-sm font-semibold text-blue-600">Add your business categories</p>
              <p className="mt-0.5 text-xs text-gray-400">Buyers filter by these to find suppliers like you.</p>
            </button>
          ) : (
            <div className="flex flex-wrap gap-2">
              {businessCategories.map((cat) => (
                <span key={cat} className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-600">
                  {cat}
                </span>
              ))}
            </div>
          )}
        </motion.section>

        {/* ══════════════════════════════════════════════════════
            BRAND'S RECOMMENDATIONS (draggable grid)
        ══════════════════════════════════════════════════════ */}
        <motion.section variants={section} className="rounded-2xl border border-gray-200 bg-white p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-gray-900">Brand's Recommendations</h2>
            <div className="flex items-center gap-2">
              <motion.button whileTap={TAP} transition={TAP_T} onClick={() => setShowRecommendPicker(true)}
                className="rounded-full border border-blue-500 px-3 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-50">
                Choose
              </motion.button>
              {recommendItems.length > 1 && (
                <motion.button whileTap={TAP} transition={TAP_T} onClick={() => setEditMode(p => !p)}
                  className="rounded-full border border-blue-500 px-3 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-50">
                  {editMode ? "Done" : "Reorder"}
                </motion.button>
              )}
            </div>
          </div>
          {editMode && <p className="text-xs text-gray-500 mb-3">Use the arrows to change the order. It is saved to your storefront.</p>}

          {/* Real live products, in the vendor's saved order. The drag-to-reorder
              was already well built and persisted NOTHING: four invented products
              ("Cotton T-Shirt 180 GSM", …) that reset on every reload, with a
              "Product name | SOHO" caption under each. */}
          {recommendItems.length === 0 ? (
            <button
              onClick={() => setShowRecommendPicker(true)}
              disabled={liveProducts.length === 0}
              className="w-full rounded-xl border-2 border-dashed border-gray-200 px-4 py-6 text-center hover:border-blue-300 transition-colors disabled:cursor-not-allowed disabled:hover:border-gray-200"
            >
              <Star className="mx-auto mb-2 h-6 w-6 text-blue-500" />
              <p className="text-sm font-semibold text-blue-600">Pick products to feature on your storefront</p>
              <p className="mt-0.5 text-xs text-gray-400">
                {liveProducts.length === 0
                  ? "You'll be able to feature products once one of your listings is live."
                  : `${liveProducts.length} live ${liveProducts.length === 1 ? "listing" : "listings"} to choose from.`}
              </p>
            </button>
          ) : (
            <motion.div variants={listContainer} className="grid grid-cols-3 gap-2">
              {recommendItems.map((product, idx) => (
                <motion.div variants={listItem}
                  key={product.id}
                  draggable={editMode}
                  onDragStart={() => setDragIndex(idx)}
                  onDragOver={e => e.preventDefault()}
                  onDrop={() => {
                    if (dragIndex === null) return;
                    setDragIndex(null);
                    moveRecommended(dragIndex, idx);
                  }}
                  className={`rounded-xl border border-gray-200 overflow-hidden ${editMode ? "cursor-grab active:cursor-grabbing" : ""}`}
                >
                  <div className="relative aspect-[3/4] bg-gray-100">
                    {editMode && (
                      <div className="absolute inset-x-1 top-1 z-10 flex justify-between">
                        <button type="button" onClick={() => moveRecommended(idx, idx - 1)} disabled={idx === 0}
                          aria-label={`Move ${product.name} earlier`}
                          className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-gray-700 shadow disabled:opacity-40">
                          <ChevronLeft className="h-5 w-5" />
                        </button>
                        <button type="button" onClick={() => moveRecommended(idx, idx + 1)} disabled={idx === recommendItems.length - 1}
                          aria-label={`Move ${product.name} later`}
                          className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-gray-700 shadow disabled:opacity-40">
                          <ChevronRight className="h-5 w-5" />
                        </button>
                      </div>
                    )}
                    <img src={cdnUrl(product.image)} alt={product.name} className="h-full w-full object-cover" loading="lazy" />
                    {product.reviewsCount > 0 && (
                      <div className="absolute bottom-1.5 left-1.5 flex items-center gap-0.5 bg-white/90 rounded-full px-1.5 py-0.5">
                        <Star className="h-2.5 w-2.5 text-yellow-400 fill-yellow-400" />
                        <span className="text-[9px] font-bold text-gray-800">{product.rating.toFixed(1)}</span>
                        <span className="text-[9px] text-gray-400">| {product.reviewsCount}</span>
                      </div>
                    )}
                  </div>
                  <div className="p-1.5">
                    <p className="text-[11px] font-bold text-gray-900">
                      {product.priced ? priceText(product.currency, Number(product.price)) : "Price not set"}
                    </p>
                    <p className="text-[10px] text-gray-600 truncate" data-no-translate>{product.name}</p>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          )}
        </motion.section>

        {/* ══════════════════════════════════════════════════════
            BRAND PRODUCT VIDEOS
        ══════════════════════════════════════════════════════ */}
        <motion.section variants={section} className="rounded-2xl border border-gray-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-900">Brand Product Videos</h2>
            {videos.length > 0 && (
              <button onClick={() => navigate("/upload-video")} className="-my-1.5 -mr-2 rounded-lg px-2 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50">Upload</button>
            )}
          </div>

          {/* This vendor's real product_videos rows, via the SAME useMyVideos
              hook /upload-video uses. It was a five-item demo array with invented
              names, prices and durations, and the "+" tile went nowhere. */}
          {videosLoading ? (
            <div className="grid grid-cols-3 gap-2">
              {[0, 1, 2].map((i) => <div key={i} className="aspect-[3/4] animate-pulse rounded-xl bg-gray-100" />)}
            </div>
          ) : (
            <motion.div variants={listContainer} className="grid grid-cols-3 gap-2">
              <button
                onClick={() => navigate("/upload-video")}
                className="aspect-[3/4] rounded-xl bg-gray-100 border-2 border-dashed border-gray-300 flex flex-col items-center justify-center gap-1 cursor-pointer hover:bg-gray-50"
              >
                <Plus className="h-7 w-7 text-blue-500" />
                <span className="px-1 text-center text-[9px] text-gray-500">Add video</span>
              </button>
              {videos.slice(0, 5).map((video) => (
                <motion.button variants={listItem} whileTap={TAP} transition={TAP_T} key={video.id}
                  onClick={() => setActiveVideo(video.id)}
                  className="relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-gray-100">
                  {video.thumbnail ? (
                    <CdnImg src={video.thumbnail} alt={video.caption || "Product video"} onError={onThumbError}
                      className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
                  ) : (
                    <div className="absolute inset-0 bg-gray-200" />
                  )}
                  <div className="absolute inset-0 bg-black/25" />
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/80">
                      <Play className="h-4 w-4 text-blue-600 fill-blue-600" />
                    </div>
                  </div>
                  {/* Real moderation status, not a fake duration chip. */}
                  <span className={`absolute top-1.5 right-1.5 rounded-full px-1.5 py-0.5 text-[8px] font-semibold ${
                    video.status === "live" ? "bg-green-500 text-white"
                    : video.status === "rejected" ? "bg-red-500 text-white"
                    : "bg-black/60 text-white"
                  }`}>
                    {video.status === "live" ? "Live" : video.status === "rejected" ? "Rejected" : video.status === "draft" ? "Draft" : "In review"}
                  </span>
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-2 py-2 text-left">
                    <p className="text-[9px] font-bold text-white truncate">{video.productName || video.caption || "Untitled"}</p>
                    <p className="text-[9px] text-white/70 truncate">{video.category}</p>
                  </div>
                </motion.button>
              ))}
            </motion.div>
          )}

          {/* A rejected video is a dead end unless the vendor is told why —
              /upload-video shows the moderator's note, so this does too. */}
          {videos.some((v) => v.status === "rejected" && v.rejectionReason) && (
            <div className="mt-3 space-y-2">
              {videos.filter((v) => v.status === "rejected" && v.rejectionReason).map((v) => (
                <div key={v.id} className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500" />
                  <p className="text-[11px] leading-4 text-gray-700">
                    <span className="font-semibold">{v.productName || v.caption || "Video"} rejected:</span> {v.rejectionReason}
                  </p>
                </div>
              ))}
            </div>
          )}

          {!videosLoading && videos.length === 0 && (
            <p className="mt-3 text-xs text-gray-400">
              Short product videos show buyers your fabric and finish in a way photos can't.
            </p>
          )}
        </motion.section>

        {/* ══════════════════════════════════════════════════════
            ALL PRODUCTS — this vendor's real listings
        ══════════════════════════════════════════════════════ */}
        <motion.section variants={section} className="rounded-2xl border border-gray-200 bg-white p-4">
          {/* Header. Was the literal "Caramel Fashion" next to a page-level
              bookmark toggle that stored a boolean nothing read. */}
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-gray-900">{brandDisplay}</h2>
            <motion.button whileTap={TAP} transition={TAP_T} onClick={() => navigate("/products")}
              className="-my-1.5 -mr-2 rounded-lg px-2 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50">
              Manage listings
            </motion.button>
          </div>

          {/* Search */}
          <div className="flex items-center gap-2 rounded-xl border border-gray-200 px-3 py-2.5 mb-3">
            <Search className="h-4 w-4 text-gray-400 shrink-0" />
            <input type="text" value={productSearch} onChange={e => setProductSearch(e.target.value)}
              placeholder="Search items"
              className="flex-1 text-sm text-gray-700 placeholder-gray-400 focus:outline-none bg-transparent" />
          </div>

          {/* The kinds listed, one tap each, and the filters buyers have on the store page (2026-12-23). SORT and FILTER
              were bare <button>s with no handler once; a control that does nothing is worse than no control. */}
          <TypeChips facet={typeFacet} selections={myFilters.picks} onOnly={myFilters.setValues}
            total={myFilters.countWithout("category")} className="mb-3 -mx-4 px-4" />
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <button type="button" onClick={() => { myFilters.load(); setFiltersOpen(true); }}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors ${myFilters.active ? "border-brand-vendor bg-brand-vendor/10 text-brand-vendor" : "border-gray-200 text-gray-700 hover:border-gray-300"}`}>
              <SlidersHorizontal className="h-4 w-4" /> Filters
              {myFilters.active > 0 && <span className="rounded-full bg-brand-vendor px-1.5 text-[11px] font-bold leading-5 text-white">{myFilters.active}</span>}
            </button>
            <div className="relative">
              <select aria-label="Sort by" value={sortBy} onChange={e => setSortBy(e.target.value as typeof sortBy)}
                className="appearance-none min-h-[36px] rounded-full border border-gray-200 py-1.5 pl-7 pr-6 text-sm font-semibold text-gray-700 focus:outline-none">
                <option value="newest">Newest</option>
                <option value="price_asc">Lowest price</option>
                <option value="price_desc">Highest price</option>
                <option value="name">Name A–Z</option>
              </select>
              <ArrowUpDown className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-gray-400" />
              <ChevronDown className="pointer-events-none absolute right-1.5 top-1/2 h-3 w-3 -translate-y-1/2 text-gray-400" />
            </div>
            {(productSearch || myFilters.active > 0 || sortBy !== "newest") && (
              <button
                onClick={() => { setProductSearch(""); myFilters.clear(); setSortBy("newest"); }}
                className="flex min-h-[36px] items-center gap-1 rounded-full border border-gray-200 px-3 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                <X className="h-3 w-3" /> Clear
              </button>
            )}
            <div className="ml-auto flex items-center gap-1">
              <button onClick={() => setGridCols(2)} aria-label="Two columns"
                className={`flex h-7 w-7 items-center justify-center rounded-full border transition-colors ${gridCols === 2 ? "border-blue-500 text-blue-600" : "border-gray-200 text-gray-400"}`}>
                <Grid2X2 className="h-3.5 w-3.5" />
              </button>
              <button onClick={() => setGridCols(3)} aria-label="Three columns"
                className={`flex h-7 w-7 items-center justify-center rounded-full border transition-colors ${gridCols === 3 ? "border-blue-500 text-blue-600" : "border-gray-200 text-gray-400"}`}>
                <Grid3X3 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <AppliedFilters facets={myFilters.facets} selections={myFilters.picks} onToggle={myFilters.toggle}
            onClearFacet={myFilters.clearFacet} onClear={myFilters.clear} className="mb-3 -mx-4 px-4" />

          {/* Real count. Was "3,538" for every vendor. */}
          <p className="text-sm font-semibold text-gray-700 mb-3">
            {filteredProducts.length !== myProducts.length
              ? `${filteredProducts.length.toLocaleString("en-IN")} of ${myProducts.length.toLocaleString("en-IN")} products`
              : myProducts.length === 1 ? "1 product" : `${myProducts.length.toLocaleString("en-IN")} products`}
          </p>

          {productsLoading ? (
            <div className={`grid ${gridCols === 2 ? "grid-cols-2 gap-3" : "grid-cols-3 gap-2"}`}>
              {[0, 1, 2, 3].map((i) => <div key={i} className="aspect-[3/4] animate-pulse rounded-xl bg-gray-100" />)}
            </div>
          ) : myProducts.length === 0 ? (
            /* Empty catalogue renders empty — with the one action that fills it. */
            <div className="py-10 text-center">
              <Package className="mx-auto mb-2 h-7 w-7 text-gray-300" />
              <p className="text-sm font-semibold text-gray-900">No listings yet</p>
              <p className="mt-1 text-sm text-gray-500">Add your first product so buyers can find you.</p>
              <motion.button whileTap={TAP} transition={TAP_T} onClick={() => navigate("/upload")}
                className="mt-3 rounded-full bg-brand-vendor px-4 py-2 text-xs font-bold text-white hover:bg-brand-vendor-deep transition-colors">
                Add a product
              </motion.button>
            </div>
          ) : (
            <div className={`grid ${gridCols === 2 ? "grid-cols-2 gap-3" : "grid-cols-3 gap-2"}`}>
              {filteredProducts.map((product) => (
                /* One card shape for both densities. The per-index bookmark
                   Set<number> that used to sit on these cards reset on every
                   reload and had no meaning for a vendor on their OWN products —
                   removed. The "Call Now" button (in buyer coral, on a vendor
                   page) was a vendor calling themselves; it is now the edit
                   action a vendor actually wants on their own listing. */
                <div key={product.id} className="flex flex-col overflow-hidden rounded-xl border border-gray-200 bg-white">
                  <div className="relative aspect-[3/4] shrink-0 bg-gray-100">
                    <img src={cdnUrl(product.image)} alt={product.name} className="h-full w-full object-cover" loading="lazy" />
                    <span className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-[9px] font-semibold ${
                      product.status === "active" ? "bg-green-500 text-white"
                        : product.status === "pending" ? "bg-black/60 text-white"
                        : product.outOfStock ? "bg-orange-500 text-white"
                        : product.status === "paused" ? "bg-blue-600 text-white"
                        : product.status === "rejected" ? "bg-red-600 text-white"
                        : "bg-gray-200 text-gray-700"
                    }`}>
                      {product.status === "active" ? "Live" : product.status === "pending" ? "In review" : product.outOfStock ? "Out of stock" : product.status === "paused" ? "Paused" : product.status === "rejected" ? "Rejected" : "Draft"}
                    </span>
                    {product.reviewsCount > 0 && (
                      <div className="absolute bottom-2 left-2 flex items-center gap-0.5 rounded-full bg-white/90 px-1.5 py-0.5">
                        <Star className="h-2.5 w-2.5 fill-yellow-400 text-yellow-400" />
                        <span className="text-[9px] font-bold text-gray-800">{product.rating.toFixed(1)}</span>
                        <span className="text-[9px] text-gray-400">| {product.reviewsCount}</span>
                      </div>
                    )}
                  </div>
                  <div className={`flex flex-1 flex-col ${gridCols === 2 ? "p-2" : "px-1.5 py-1.5"}`}>
                    <p className={`font-bold leading-tight text-gray-900 ${gridCols === 2 ? "text-sm" : "text-[11px]"}`}>
                      {product.priced ? priceText(product.currency, Number(product.price)) : "Price not set"}
                    </p>
                    <p className={`mt-0.5 truncate text-gray-700 ${gridCols === 2 ? "text-xs" : "text-[10px]"}`} data-no-translate>
                      {product.name}
                    </p>
                    {minimumOrder(product) && (
                      <p className={`mt-0.5 truncate text-gray-600 ${gridCols === 2 ? "text-[11px]" : "text-[10px]"}`}>
                        {gridCols === 2 ? `Min. order: ${minimumOrder(product)}` : `Min. ${minimumOrder(product)}`}
                      </p>
                    )}
                    {product.location && (
                      <div className="mt-0.5 flex items-center gap-0.5">
                        <MapPin className="h-2.5 w-2.5 shrink-0 text-gray-500" />
                        <span className={`truncate text-gray-600 ${gridCols === 2 ? "text-[11px]" : "text-[10px]"}`}>
                          {product.location}
                        </span>
                      </div>
                    )}
                    {(product.fabric || product.gsm) && (
                      <p className={`truncate text-gray-500 ${gridCols === 2 ? "text-[11px]" : "text-[10px]"}`}>
                        {[product.fabric && `Fabric: ${product.fabric}`, product.gsm && `GSM: ${product.gsm}`].filter(Boolean).join(" | ")}
                      </p>
                    )}
                    {product.fitType && (
                      <p className={`truncate text-gray-500 ${gridCols === 2 ? "text-[11px]" : "text-[10px]"}`}>
                        Fit Type: {product.fitType}
                      </p>
                    )}
                    <button
                      onClick={() => navigate(`/upload?id=${product.id}`)}
                      className={`mt-auto flex w-full items-center justify-center gap-1.5 rounded-lg bg-brand-vendor font-bold text-white transition-colors hover:bg-brand-vendor-deep ${
                        gridCols === 2 ? "mt-2 py-2 text-xs" : "mt-1.5 py-1.5 text-[11px]"
                      }`}
                    >
                      <Pencil className={gridCols === 2 ? "h-3 w-3" : "h-2.5 w-2.5"} /> Edit
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {!productsLoading && myProducts.length > 0 && filteredProducts.length === 0 && (
            <div className="py-10 text-center text-sm text-gray-400">No products match this search</div>
          )}

          {/* A permanent "Loading more products..." line used to sit here. It
              never loaded anything: the list was a fixed six-item array. Every
              listing this vendor has is on screen, so there is nothing to page. */}
        </motion.section>

      </motion.div>

      {/* ── Video Modal ── */}
      {selectedVideo && (
        <div role="dialog" aria-modal="true" aria-label="Video" onClick={(e) => { if (e.target === e.currentTarget) setActiveVideo(null); }}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
          <div className="relative w-full max-w-sm overflow-hidden rounded-2xl bg-white">
            <button onClick={() => setActiveVideo(null)} aria-label="Close"
              className="absolute right-2 top-2 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/90">
              <X className="h-4 w-4 text-gray-800" />
            </button>
            {/* Plays the real video_url. This used to be a static thumbnail
                with a decorative play button drawn on top of it — tapping it
                did nothing, and there was no video behind it to play. */}
            <div className="relative h-72 bg-black">
              {selectedVideo.videoUrl ? (
                <video
                  src={selectedVideo.videoUrl}
                  poster={selectedVideo.thumbnail ?? undefined}
                  controls
                  autoPlay
                  playsInline
                  className="absolute inset-0 h-full w-full object-contain"
                />
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center">
                  <Play className="h-8 w-8 text-white/40" />
                  <p className="text-xs text-white/70">
                    This video is still being processed. It will be playable here shortly.
                  </p>
                </div>
              )}
            </div>
            <div className="p-4">
              <p className="text-sm font-bold text-gray-900">
                {selectedVideo.productName || selectedVideo.caption || "Untitled"}
              </p>
              <p className="mt-0.5 text-xs text-gray-500">
                {selectedVideo.category}
                {" · "}
                {selectedVideo.status === "live" ? "Live" : selectedVideo.status === "rejected" ? "Rejected" : selectedVideo.status === "draft" ? "Draft" : "In review"}
                {" · "}
                {selectedVideo.createdAt}
              </p>
              {selectedVideo.status === "rejected" && selectedVideo.rejectionReason && (
                <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-gray-700">
                  <span className="font-semibold">Rejected:</span> {selectedVideo.rejectionReason}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Which live products to feature. Selection order is the display order,
          so picking is the same gesture as ordering for a vendor who has never
          dragged anything. */}
      {showRecommendPicker && (
        <div role="dialog" aria-modal="true" aria-label="Feature products" onClick={(e) => { if (e.target === e.currentTarget) setShowRecommendPicker(false); }}
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 sm:items-center">
          <div className="flex max-h-[90dvh] w-full max-w-md flex-col rounded-t-2xl bg-white sm:rounded-2xl">
            <div className="flex items-center gap-3 border-b border-gray-100 px-5 py-4">
              <button onClick={() => setShowRecommendPicker(false)} aria-label="Close" className="-m-2 p-2">
                <ArrowLeft className="h-5 w-5 text-gray-500" />
              </button>
              <h3 className="text-base font-bold text-gray-900">Feature products</h3>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-4">
              <p className="mb-4 text-sm text-gray-600">
                Pick the live listings you want at the top of your storefront. Only live products can be featured.
              </p>
              {liveProducts.length === 0 ? (
                <p className="py-8 text-center text-sm text-gray-400">
                  You have no live listings yet. Once a product is approved it will appear here.
                </p>
              ) : (
                <div className="space-y-2">
                  {liveProducts.map((product) => {
                    const picked = recommendIds.includes(product.id);
                    const position = recommendIds.indexOf(product.id) + 1;
                    return (
                      <button
                        key={product.id}
                        onClick={() => toggleRecommend(product.id)}
                        className={`flex w-full items-center gap-3 rounded-xl border p-2 text-left transition-colors ${
                          picked ? "border-brand-vendor bg-brand-vendor/5" : "border-gray-200 hover:border-gray-300"
                        }`}
                      >
                        <img src={cdnUrl(product.image)} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-gray-900">{product.name}</p>
                          <p className="text-xs text-gray-500">{product.priced ? priceText(product.currency, Number(product.price)) : "Price not set"}{minimumOrder(product) && ` · Minimum order: ${minimumOrder(product)}`}</p>
                        </div>
                        <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                          picked ? "bg-brand-vendor text-white" : "border-2 border-gray-300 text-transparent"
                        }`}>
                          {picked ? position : ""}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="border-t border-gray-100 px-5 py-4">
              <button
                onClick={() => setShowRecommendPicker(false)}
                className="w-full rounded-xl bg-brand-vendor py-3 font-bold text-white transition-colors hover:bg-brand-vendor-deep"
              >
                Done {recommendIds.length > 0 && `(${recommendIds.length})`}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={photoToDelete !== null}
        title="Delete this photo?"
        body="It is removed from your store for good. You can add another any time."
        confirmLabel="Delete"
        onCancel={() => setPhotoToDelete(null)}
        onConfirm={() => { const photo = photoToDelete; setPhotoToDelete(null); if (photo) void removePhoto(photo); }}
      />

      <AddBusinessCategoriesModal
        isOpen={showCategoriesModal}
        onClose={() => setShowCategoriesModal(false)}
        categories={businessCategories}
        onCategoriesChange={handleCategoriesChange}
      />

      <NumberOfEmployeesModal
        isOpen={showEmployeesModal}
        onClose={() => setShowEmployeesModal(false)}
        selected={employeeCount}
        onSelect={handleEmployeeSelect}
      />

      <RangePickerModal
        isOpen={showTurnoverModal}
        onClose={() => setShowTurnoverModal(false)}
        title="Annual Turnover"
        hint="Buyers use this to gauge whether you can take their order volume."
        options={annualTurnoverOptions}
        selected={annualTurnover}
        onSelect={handleTurnoverSelect}
      />

      <EditAboutModal
        isOpen={showAboutModal}
        onClose={() => setShowAboutModal(false)}
        initial={store?.about ?? ""}
        onSave={async (about) => {
          await persist({ about }, aboutCounts(about)
            ? "About Us updated"
            : `About Us saved. It counts toward your profile score from ${ABOUT_MIN_CHARS} characters.`);
        }}
      />

      <BusinessTypeSheet
        isOpen={showTypeSheet}
        onClose={() => setShowTypeSheet(false)}
        initialTypes={store?.businessTypes ?? EMPTY}
        initialCapabilities={store?.capabilities ?? EMPTY}
        onSave={saveType}
      />
      <ServedStatesSheet
        isOpen={showStatesSheet}
        onClose={() => setShowStatesSheet(false)}
        initial={store?.servedStates ?? EMPTY}
        onSave={saveServedStates}
      />
      <CapacitySheet
        isOpen={showCapacitySheet}
        onClose={() => setShowCapacitySheet(false)}
        initial={capacityRows}
        onSave={saveCapacity}
      />

      <EditContactModal
        isOpen={showContactModal}
        onClose={() => setShowContactModal(false)}
        initial={contactInitial}
        countryCode={store?.countryCode ?? "IN"}
        loadError={storeError ?? (store === undefined ? new Error("Still loading your details.") : null)}
        retrying={storeFetching}
        onRetry={() => void refetchStore()}
        onSave={(patch) => persist(patch, "Contact details updated")}
      />

      {/* One hidden picker shared by both "+" tiles (strip and grid). */}
      <input
        ref={photoInputRef}
        type="file"
        accept={PICTURE_ACCEPT}
        multiple
        className="hidden"
        aria-label="Add premises photos"
        onChange={handlePhotoFiles}
      />

      {/* Banner picker. */}
      <input ref={bannerInputRef} type="file" accept={PICTURE_ACCEPT} className="hidden" aria-label="Banner picture" onChange={handleBannerFile} />

      {/* The listings' filters (components/filters/FilterPanels.tsx), in the seller's blue. */}
      <FilterSheet open={filtersOpen} onClose={() => setFiltersOpen(false)} subtitle="Your listings"
        facets={myFilters.facets} selections={myFilters.picks} onToggle={myFilters.toggle} onRange={myFilters.setRange}
        onClear={myFilters.clear} resultCount={filteredProducts.length} />

      <YearEstablishedModal
        isOpen={showYearModal}
        onClose={() => setShowYearModal(false)}
        selected={store?.yearEstablished ?? null}
        onSave={async (year) => { await persist({ yearEstablished: year }, "Year of establishment updated"); }}
      />
    </DashboardLayout>
  );
};

export default BusinessProfile;