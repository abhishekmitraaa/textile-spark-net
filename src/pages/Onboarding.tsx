import { errorMessage } from "@/lib/errorMessage";
import { SUPPORT_PHONE } from "@/lib/supportContact";
import { useState, useEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft, ArrowRight, ChevronRight, Menu, MessageCircle, MapPin, Upload as UploadIcon,
  Check, CheckCircle2, Building2, FileText, Package, FileSignature,
  X, Info, AlertCircle, Search, PenLine, Tag, Clock, Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import StateSelect from "@/components/StateSelect";
import PincodeStateNote from "@/components/PincodeStateNote";
import { usePincodeState } from "@/hooks/usePincodeState";
import { afterOverlay, useOverlayState } from "@/hooks/useBackCloses";
import { Progress } from "@/components/ui/progress";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerFooter, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { CategoryDropdowns } from "@/components/upload/CategoryDropdowns";
import { OptionalSection } from "@/components/upload/OptionalSection";
import { AddBusinessCategoriesModal } from "@/components/vendor/AddBusinessCategoriesModal";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { toast } from "@/lib/toast";
import { useAuth } from "@/contexts/AuthContext";
import { useUserRole } from "@/contexts/UserRoleContext";
import { useProfileFull } from "@/lib/queries/profile";
import {
  uploadRegistrationFiles, submitVendorRegistration, cleanupRegistrationUploads, emptyUploads, isServerRefusal,
  registrationFilesSignature,
  BUSINESS_REGISTRATION_KINDS, KYC_FILE_TYPES, MAX_KYC_BYTES,
  CATALOGUE_ACCEPT, MAX_CATALOGUE_FILES, catalogueFileProblem, type BusinessRegistrationKind,
  type OwnerIdKind, type RegistrationPayload, type UploadedFiles,
} from "@/lib/queries/vendorOnboarding";
import { SUPPLIER_AGREEMENT_CLAUSES, SUPPLIER_AGREEMENT_VERSION } from "@/lib/supplierAgreement";
import { isValidGstin, isValidPan, normaliseTaxId, panOfGstin } from "@/lib/taxIds";
import {
  normalisePhone, isValidEmail, normaliseWebsite, validateRegistration, REGISTRATION_ERROR_TEXT,
} from "@/lib/registrationValidation";
import { fetchMySellerRegistration, useSellerRegistration } from "@/lib/queries/sellerRegistration";
import { useFeatureFlag } from "@/lib/queries/featureFlags";
import { useMyVendorProfile } from "@/lib/queries/vendorStore";
import { resolveCategoryId, resolveParentCategoryId, resolveSubcategoryId } from "@/lib/queries/products";
import { DynamicFormFields } from "@/components/upload/DynamicFormFields";
import { useVocabulary } from "@/lib/queries/attributeDefinitions";
import { getCategoryById, getFieldsForCategory, getOptionalCategoryFields } from "@/data/sellerCategories";
import { answeredCount, isAnswered, splitAsked, unitOptionsFor } from "@/lib/uploadForm";
import { listingColumns } from "@/lib/listingColumns";
import { COUNTRIES } from "@/data/countries";
import { dialCodeFor, flagFor, nationalNumberInput, withDialCode } from "@/data/dialCodes";
import { PRIMARY_TYPES, CAPABILITIES } from "@/data/vendorTypes";
import { stateByCode, stateCodeFor } from "@/data/indiaStates";
import { RegistrationPending } from "@/components/vendor/RegistrationPending";
import { pictureProblem } from "@/lib/queries/premisesPhotos";
import { useQueryClient } from "@tanstack/react-query";
import { finishAuthFlow, hasAuthStart } from "@/lib/authHistory";
import { MarketingOptIn } from "@/components/MarketingOptIn";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { saveMarketingOptIns, type MarketingChoice } from "@/lib/marketingConsent";
import { addressAt, bestPosition, type GpsFix } from "@/lib/sellerLocation";
import { deleteRegistrationDraft, saveRegistrationDraft, useRegistrationDraft, type DraftAnswers } from "@/lib/queries/registrationDraft";
import { EmailVerify } from "@/components/EmailVerify";
import { useVendorTheme } from "@/hooks/useVendorTheme";

// The help button reaches Cosora Support's number, SUPPORT_PHONE (the company's since 2026-11-24); it used to open
// wa.me/918821826465, which isn't Cosora's support line.
const SUPPORT_WHATSAPP_URL = `https://wa.me/${SUPPORT_PHONE.replace(/\D/g, "")}`;

/** A picked picture held in the browser until submit, with a preview that lives only in this tab. */
interface HeldImage { file: File; preview: string }

/**
 * Where the form is, stored in the browser's history entry (2026-11-14): each step, and the contract screen, is its
 * own entry, so the phone's back button walks the steps like the on-screen Back. `onboardingVisit` ties the entry to
 * this mount: an entry from an earlier visit (kept by a reload) has none of its answers. `guard` is the entry before
 * step 1, where back from step 1 lands and is asked before leaving.
 */
interface StepEntry { onboardingVisit: string; onboardingStep: number; contract?: boolean; guard?: boolean }

// 1 overview · 2 details · 3 address · 4 owner · 5 category · 6 images
// · 7 documents · 8 product · 9 contract
const TOTAL_STEPS = 9;
/** "Step 5 of 8": the opening screen (step 1 here) isn't counted, so the number is the one on Seller Home's list (2026-12-23). */
const stepCount = (step: number) => `Step ${step - 1} of ${TOTAL_STEPS - 1}`;

const SIZES = ["XS", "S", "M", "L", "XL", "XXL", "Free Size"];

const onboardingMenuLinks = [
  { label: "Cosora FAQ", href: "/help" },
  { label: "About Us", href: "/blogs/about" },
  { label: "Terms and conditions", href: "/terms" },
  { label: "Report Fraud", href: "/report-fraud" },
];

const menuLinkClass =
  "flex items-center justify-between rounded-xl border border-brand-border px-3 py-2 text-sm font-medium text-brand-ink transition-colors hover:bg-[#f5f5f5]";

/**
 * The Cosora menu sheet's links, rendered from three different headers in this
 * file. Extracted so the /blogs special case lives in one place.
 *
 * /blogs is the Journal app, a separate deployment reverse-proxied onto this
 * origin. Same origin, but outside this router: a react-router <Link> would
 * navigate client side, match nothing, and render the 404 screen.
 */
function OnboardingMenuLinks({ onLeave }: { onLeave?: (to: string) => (e: React.MouseEvent) => void }) {
  return (
    <nav className="mt-4 space-y-2">
      {onboardingMenuLinks.map((item) =>
        item.href.startsWith("/blogs") ? (
          <a key={item.label} href={item.href} className={menuLinkClass} onClick={onLeave?.(item.href)}>
            {item.label}
            <ChevronRight className="h-4 w-4 text-brand-ink/60" />
          </a>
        ) : (
          <Link key={item.label} to={item.href} className={menuLinkClass} onClick={onLeave?.(item.href)}>
            {item.label}
            <ChevronRight className="h-4 w-4 text-brand-ink/60" />
          </Link>
        ),
      )}
    </nav>
  );
}

/**
 * The upload control shared by every KYC document except PAN, whose block also
 * carries the guidelines dialog and a larger dropzone.
 *
 * One row per document, never an <img> grid: these accept PDFs, and rendering a
 * PDF as an image paints a broken-image glyph. Says "awaiting review" rather
 * than anything resembling a verdict — this app cannot verify a document and
 * must not imply it has.
 */
function KycDocumentUpload({
  label, attached, name, onPick, onRemove, hint = "jpeg, png or pdf up to 5MB",
}: {
  label: string;
  attached: boolean;
  name: string;
  onPick: () => void;
  onRemove: () => void;
  hint?: string;
}) {
  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={onPick}
        className="block w-full rounded-xl border-2 border-dashed border-brand-border bg-[#f5f5f5] px-4 py-5 text-center disabled:opacity-60"
      >
        <UploadIcon className="mx-auto h-6 w-6 text-brand-vendor" />
        <p className="mt-2 text-sm font-semibold text-brand-vendor">
          {attached ? `Replace ${label}` : `Upload ${label}`}
        </p>
        <p className="mt-1 text-xs text-brand-ink/70">{hint}</p>
      </button>
      {attached && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-brand-border bg-white px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-vendor/10">
              <FileText className="h-4 w-4 text-brand-vendor" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-brand-ink">{name || label}</p>
              <p className="text-[10px] text-brand-ink/60">Attached · uploaded when you submit</p>
            </div>
          </div>
          <button
            type="button"
            aria-label={`Remove ${label}`}
            className="shrink-0 rounded-full p-1 text-brand-ink/60 hover:bg-[#f5f5f5]"
            onClick={onRemove}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function Onboarding() {
  useVendorTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, loading: authLoading, chooseRole, profile } = useAuth();
  const { setRole, setVendorRegistered } = useUserRole();
  // Set only from the history entry (the effect below); move with goToStep() / goPrev().
  const [currentStep, setCurrentStep] = useState(1);
  // The furthest step reached in this visit: past step 1 there are answers that only this page holds.
  const [furthestStep, setFurthestStep] = useState(1);

  // Vendor registration is complete: flag it (so future Buyer→Seller switches
  // skip onboarding) and flip the active role to seller before leaving.
  const finishVendorRegistration = () => {
    setVendorRegistered(true);
    setRole("seller");
  };

  // Step 2
  const [businessName, setBusinessName] = useState("");
  const [mobile, setMobile] = useState("");
  // "Buyers can WhatsApp me": the mobile becomes the store's WhatsApp number (what buyers tap).
  const [whatsappOptIn, setWhatsappOptIn] = useState(true);
  // Cosora's own WhatsApp updates and the offers by WhatsApp and email start ticked at registration (Mitra, 2026-12-09:
  // "pre tick the promotions tick boxes", after being told that India's DPDP Act and WhatsApp's opt-in policy count only
  // a tick the person gives; accepted risk in securityflags.md). The seller can untick each; what is submitted is
  // recorded (set_contact_consent, saveMarketingOptIns with "signup"). Checkout and Settings still start unticked.
  const [whatsappUpdates, setWhatsappUpdates] = useState(true);
  const [offers, setOffers] = useState<MarketingChoice>({ whatsapp: true, email: true });
  const [sameContact, setSameContact] = useState(true);
  const [primaryContact, setPrimaryContact] = useState("");
  const [hasWebsite, setHasWebsite] = useState(false);
  const [websiteUrl, setWebsiteUrl] = useState("");

  // Step 3
  const [building, setBuilding] = useState("");
  const [floor, setFloor] = useState("");
  const [area, setArea] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  // The state from an Indian pincode, as buyers get it (Mitra, 2026-12-23; usePincodeState): never the city.
  const { onPincode, filledByPincode } = usePincodeState(state, setState);
  const [pincode, setPincode] = useState("");
  const [landmark, setLandmark] = useState("");
  const [locLoading, setLocLoading] = useState(false);
  // Where the phone said the seller is (Use current location), shown on the map until the address is typed over.
  const [gpsPoint, setGpsPoint] = useState<GpsFix | null>(null);

  // Step 4
  const [ownerName, setOwnerName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [country, setCountry] = useState("IN");
  const [ownerSuccess, setOwnerSuccess] = useState(false);

  // Step 5 — business categories (vendor_profiles.category)
  const [businessCategories, setBusinessCategories] = useState<string[]>([]);
  const [categoriesModalOpen, setCategoriesModalOpen] = useState(false);
  // What the business is (Ranking F2): one type, any capabilities.
  // Several, in the order picked; the first is the primary type (Mitra, 2026-12-09: "the business type should multi
  // select").
  const [businessTypes, setBusinessTypes] = useState<string[]>([]);
  const [capabilities, setCapabilities] = useState<string[]>([]);

  // Step 6 — premises photos. Holds PUBLIC STORAGE URLS, not blob: URLs:
  // these are uploaded as they are picked so they survive a reload and mean
  // something to everyone else.
  // These close with the phone's Back, which used to leave the step under them (2026-12-23).
  const [businessImagePickerOpen, setBusinessImagePickerOpen] = useOverlayState();
  const [businessImageGuidelinesOpen, setBusinessImageGuidelinesOpen] = useOverlayState();
  // Held until submit (nothing uploads on pick, so an abandoned form leaves nothing in storage).
  const [businessImages, setBusinessImages] = useState<HeldImage[]>([]);

  // Step 7 — KYC. `checked` means "the format is well-formed and it has been
  // queued for review", never "verified": nothing in this app can verify a PAN.
  const [pan, setPan] = useState("");
  const [panStatus, setPanStatus] = useState<"idle" | "invalid" | "submitted">("idle");
  const [panNameStatus, setPanNameStatus] = useState<"idle" | "invalid" | "submitted">("idle");
  const [hasGstin, setHasGstin] = useState(false);
  const [gstin, setGstin] = useState("");
  const [panFullName, setPanFullName] = useState("");
  const [panAddress, setPanAddress] = useState("");
  // KYC scans are held here as File objects and uploaded only when the
  // registration is submitted (Master Prompt 8, Phase 4). They used to upload
  // the moment a file was picked, under the user's own id, so a buyer who
  // abandoned onboarding left an identity document in business-docs with no
  // vendor profile and no page that could show or delete it.
  const [panDocumentFile, setPanDocumentFile] = useState<File | null>(null);
  const [panDocumentName, setPanDocumentName] = useState("");
  // GST certificate and certificate of incorporation. These used to be numbers
  // with no document behind them — vendor_documents wrote file_url: null for
  // both, so an admin approved or rejected a string the vendor typed.
  const [gstDocumentFile, setGstDocumentFile] = useState<File | null>(null);
  const [gstDocumentName, setGstDocumentName] = useState("");
  // The rest of the Seller Registration FAQ's list (2026-10-02): a business
  // registration (its kind, number and certificate; a certificate of incorporation's
  // number is the CIN), the owner's masked Aadhaar with their consent, and a product
  // catalogue, which a first product in step 8 can stand in for.
  const [regKind, setRegKind] = useState<BusinessRegistrationKind | "">("");
  const [regNumber, setRegNumber] = useState("");
  const [regDocumentFile, setRegDocumentFile] = useState<File | null>(null);
  const [regDocumentName, setRegDocumentName] = useState("");
  const [aadhaarFile, setAadhaarFile] = useState<File | null>(null);
  const [aadhaarFileName, setAadhaarFileName] = useState("");
  const [aadhaarConsent, setAadhaarConsent] = useState(false);
  const [catalogueFiles, setCatalogueFiles] = useState<File[]>([]);
  // Sellers outside India: the business's registration, its tax ID if it has one, the owner's photo ID.
  const [osRegNumber, setOsRegNumber] = useState("");
  const [osRegFile, setOsRegFile] = useState<File | null>(null);
  const [osHasTax, setOsHasTax] = useState(false);
  const [osTaxNumber, setOsTaxNumber] = useState("");
  const [osTaxFile, setOsTaxFile] = useState<File | null>(null);
  const [osIdKind, setOsIdKind] = useState<OwnerIdKind>("passport");
  const [osIdFile, setOsIdFile] = useState<File | null>(null);
  const [panGuidelinesOpen, setPanGuidelinesOpen] = useOverlayState();
  const [documentsSuccess, setDocumentsSuccess] = useState(false);
  // Skipped for now (Mitra, 2026-12-08): the registration goes without identity documents, which are added on /kyc
  // later; Seller Home says which are missing. Next with the documents filled in undoes it.
  const [documentsSkipped, setDocumentsSkipped] = useState(false);
  const [skipAsk, setSkipAsk] = useState(false);

  // Step 8 — first product. Also public storage URLs.
  const [productImages, setProductImages] = useState<HeldImage[]>([]);
  const [productName, setProductName] = useState("");
  const [price, setPrice] = useState("");
  const [unit, setUnit] = useState("piece");
  const [moq, setMoq] = useState("");
  // The listing form's own questions (Mitra, 2026-12-09: "make sure the category I am selecting I only get all the
  // attributes of that product category"): the category, its sub-category, and that sub-category's questions.
  const [category, setCategory] = useState<string | null>(null);
  const [subCategory, setSubCategory] = useState<string | null>(null);
  const [subType, setSubType] = useState<string | null>(null);
  const [productValues, setProductValues] = useState<Record<string, string | string[]>>({});
  // Skipped (Mitra, 2026-12-09: "Adding a product is also skipable"): no first product, catalogue or not.
  const [productSkipped, setProductSkipped] = useState(false);
  // The questions super admins edit (public.attribute_definitions), or the code list if they can't be read: Upload's.
  const { vocabulary } = useVocabulary();
  const [productSuccess, setProductSuccess] = useState(false);

  // Step 9
  const [contractStage, setContractStage] = useState<"overview" | "contract">("overview");
  const [contractName, setContractName] = useState("");
  const [manualSignatureDataUrl, setManualSignatureDataUrl] = useState<string | null>(null);
  const [signatureDrawerOpen, setSignatureDrawerOpen] = useState(false);
  const [agreementModalOpen, setAgreementModalOpen] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Blocks the success screen when the registration could not be saved. An
  // 8-step form that shows "Welcome to Cosora" while having written nothing is
  // worse than an error — the vendor believes they are registered.
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showWelcome, setShowWelcome] = useState(false);
  const [showPendingResult, setShowPendingResult] = useState(false);
  // One id per form session: a retry of the same submit is answered from the first (submit_vendor_registration).
  const submissionId = useRef<string>(crypto.randomUUID());
  const attempts = useRef(0);
  // While a field is focused (the keyboard is up on a phone) the floating help button covered the form.
  const [fieldFocused, setFieldFocused] = useState(false);
  useEffect(() => {
    const isField = (t: EventTarget | null) =>
      t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT");
    const onIn = (e: FocusEvent) => { if (isField(e.target)) setFieldFocused(true); };
    const onOut = () => setFieldFocused(false);
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => { document.removeEventListener("focusin", onIn); document.removeEventListener("focusout", onOut); };
  }, []);
  // The files sent with a submit whose reply was lost: the next Submit sends the same ones again (same submission
  // id), so nothing is uploaded twice and nothing in use is removed. Kept only while the picked files are unchanged.
  const lastUploads = useRef<{ up: UploadedFiles; sig: string } | null>(null);
  const queryClient = useQueryClient();
  const overseasFlag = useFeatureFlag("overseas_seller_registration");
  const overseasOn = overseasFlag === true;
  const { data: registration } = useSellerRegistration(user?.id);
  const rejected = registration?.status === "rejected";
  // Picked Seller by mistake (Mitra, 2026-11-19, review M-60: "Allow switch back"): until a registration is submitted,
  // the account can become a buyer again. Onboarded buyers go Home; a new account goes on with buyer sign-up.
  const canBeBuyer = Boolean(user) && registration?.status === "none";
  const [becomingBuyer, setBecomingBuyer] = useState(false);
  const becomeBuyer = async () => {
    if (becomingBuyer) return;
    setBecomingBuyer(true);
    try {
      await chooseRole("buyer");
      setRole("buyer");
      navigate(profile?.onboarded ? "/home/new-arrivals" : "/auth/sub-role", { replace: true });
    } catch (e) {
      toast.error("Couldn't switch to buyer", { description: errorMessage(e) });
      setBecomingBuyer(false);
    }
  };
  // Read for every seller, not only a sent-back one: the business name typed at sign-up is saved on the store, and the
  // form started with it blank (vendor check 2026-12-23).
  const { data: myStore } = useMyVendorProfile(user?.id);
  const businessImageInputRef = useRef<HTMLInputElement | null>(null);
  const businessCameraInputRef = useRef<HTMLInputElement | null>(null);
  const panDocumentInputRef = useRef<HTMLInputElement | null>(null);
  const gstDocumentInputRef = useRef<HTMLInputElement | null>(null);
  const regDocumentInputRef = useRef<HTMLInputElement | null>(null);
  const aadhaarInputRef = useRef<HTMLInputElement | null>(null);
  const catalogueInputRef = useRef<HTMLInputElement | null>(null);
  const osRegInputRef = useRef<HTMLInputElement | null>(null);
  const osTaxInputRef = useRef<HTMLInputElement | null>(null);
  const osIdInputRef = useRef<HTMLInputElement | null>(null);
  const signatureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const signatureStrokeRef = useRef<{ x: number; y: number }[][]>([]);
  const signatureIsDrawingRef = useRef(false);

  useEffect(() => {
    if (ownerName.trim()) {
      setContractName(ownerName);
    }
  }, [ownerName]);

  useEffect(() => {
    if (!signatureDrawerOpen) return;
    const frame = window.requestAnimationFrame(syncSignatureCanvasSize);
    return () => window.cancelAnimationFrame(frame);
  }, [signatureDrawerOpen]);


  useEffect(() => {
    if (sameContact) setPrimaryContact(mobile);
  }, [sameContact, mobile]);

  // ── KYC checks ────────────────────────────────────────────────
  // These are FORMAT checks and nothing more. There is no PAN lookup service
  // wired to this app, so the only honest outcomes are "that isn't a PAN" and
  // "queued for a human to verify". vendor_documents.verified stays false until
  // an admin flips it; showing a green "Verified" here would be the app
  // vouching for a document nobody has looked at.
  // The same checks as /subscription and the database (src/lib/taxIds.ts,
  // trg_vendor_profiles_tax_ids): both values are printed on tax invoices, so a
  // mistyped one is stopped here and not saved for someone to find later.
  const panValue = normaliseTaxId(pan);
  const gstinValue = normaliseTaxId(gstin);
  const panValid = isValidPan(panValue);
  const gstinProblem: string | null =
    !hasGstin || !gstinValue
      ? null
      : !isValidGstin(gstinValue)
        ? "That GSTIN isn't valid. Check it against your GST certificate."
        : panValid && panOfGstin(gstinValue) !== panValue
          ? "The GSTIN doesn't match the PAN above. A GSTIN contains the PAN it was issued for."
          : null;

  const checkPanFormat = () => setPanStatus(panValid ? "submitted" : "invalid");

  const checkPanName = () => {
    const name = panFullName.trim();
    // A name has no checkable format beyond "looks like a name" — letters,
    // spaces and the punctuation Indian entity names actually use.
    setPanNameStatus(name.length >= 3 && /^[A-Za-z][A-Za-z\s.&'()-]*$/.test(name) ? "submitted" : "invalid");
  };

  // ── Files ─────────────────────────────────────────────────────
  // Nothing uploads when it is picked (2026-11-13): an abandoned form used to leave premises and product photos in
  // the public bucket, referenced by nothing. Pictures are held here with an in-tab preview (never saved anywhere)
  // and uploaded at submit, with the documents, by uploadRegistrationFiles().
  const holdPictures = (picked: File[], room: number): HeldImage[] => {
    const held: HeldImage[] = [];
    for (const f of picked) {
      if (held.length >= room) {
        toast.error("That's as many pictures as this step takes.");
        break;
      }
      const problem = pictureProblem(f);
      if (problem) {
        toast.error(problem.title, { description: problem.description });
        continue;
      }
      held.push({ file: f, preview: URL.createObjectURL(f) });
    }
    return held;
  };
  const dropHeld = (setter: React.Dispatch<React.SetStateAction<HeldImage[]>>, preview: string) => {
    URL.revokeObjectURL(preview);
    setter((list) => list.filter((i) => i.preview !== preview));
  };
  // Previews live only in this tab: release them when the page goes.
  const heldRef = useRef<HeldImage[]>([]);
  heldRef.current = [...businessImages, ...productImages];
  useEffect(() => () => heldRef.current.forEach((i) => URL.revokeObjectURL(i.preview)), []);

  const MAX_PREMISES_PHOTOS = 12;
  const handleBusinessImageFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = ""; // let the same file be re-picked
    if (picked.length === 0) return;
    setBusinessImageGuidelinesOpen(false);
    setBusinessImagePickerOpen(false);
    const held = holdPictures(picked, MAX_PREMISES_PHOTOS - businessImages.length);
    if (held.length) setBusinessImages((current) => [...current, ...held]);
  };

  /**
   * One KYC file-pick handler for all document types.
   *
   * Picking only ATTACHES the file, checked against the "jpeg, png or pdf, up to
   * 5MB" the copy promises. Nothing is uploaded until submit, where every scan
   * goes through `uploadKycDocument()`: the one function that enforces the
   * `business-docs` bucket and the `${vendorId}/kyc/…` path that
   * `business_docs_owner_select` keys on.
   */
  const KYC_TYPES = KYC_FILE_TYPES;
  const makeKycFileHandler = (
    label: string,
    setFile: (v: File | null) => void,
    setName: (v: string) => void,
  ) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!KYC_TYPES.test(file.type)) {
      toast.error(`Use a JPEG, PNG or PDF for ${label}`, { description: `${file.name} is not one of those formats.` });
      return;
    }
    if (file.size > MAX_KYC_BYTES) {
      toast.error(`That file for ${label} is over 5 MB`, { description: "Scan or export it at a lower resolution and try again." });
      return;
    }
    setFile(file);
    setName(file.name);
  };
  const noName = () => undefined;

  const handlePanDocumentFile = makeKycFileHandler("your PAN", setPanDocumentFile, setPanDocumentName);
  const handleGstDocumentFile = makeKycFileHandler("your GST certificate", setGstDocumentFile, setGstDocumentName);
  const handleRegDocumentFile = makeKycFileHandler("your business registration", setRegDocumentFile, setRegDocumentName);
  const handleAadhaarFile = makeKycFileHandler("your masked Aadhaar", setAadhaarFile, setAadhaarFileName);
  const handleOsRegFile = makeKycFileHandler("your registration certificate", setOsRegFile, noName);
  const handleOsTaxFile = makeKycFileHandler("your tax registration", setOsTaxFile, noName);
  const handleOsIdFile = makeKycFileHandler("the owner's ID", setOsIdFile, noName);

  // Catalogue files: PDF, Excel, CSV or images, up to 5 (vendorOnboarding.ts).
  const handleCatalogueFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = "";
    const keep = [...catalogueFiles];
    for (const f of picked) {
      const problem = catalogueFileProblem(f);
      if (problem) {
        toast.error("That file can't be used for your catalogue", { description: problem });
        continue;
      }
      if (keep.length >= MAX_CATALOGUE_FILES) {
        toast.error(`Up to ${MAX_CATALOGUE_FILES} catalogue files.`);
        break;
      }
      keep.push(f);
    }
    setCatalogueFiles(keep);
  };
  // The first PDF also goes on the store's catalogue section, through review (the Free plan's one catalogue).
  const cataloguePdf = catalogueFiles.find((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name)) ?? null;
  const regKindInfo = BUSINESS_REGISTRATION_KINDS.find((k) => k.id === regKind);
  const regNumberValid = !regKindInfo
    ? false
    : regKindInfo.numberRequired
      ? Boolean(regKindInfo.pattern?.test(regNumber.trim().toUpperCase()))
      : true;

  const MAX_PRODUCT_IMAGES = 6;
  const handleProductImageFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = "";
    if (picked.length === 0) return;
    const held = holdPictures(picked, MAX_PRODUCT_IMAGES - productImages.length);
    if (held.length) setProductImages((current) => [...current, ...held]);
  };

  const toggleChip = (val: string, list: string[], setter: (l: string[]) => void) => {
    setter(list.includes(val) ? list.filter((x) => x !== val) : [...list, val]);
  };

  // ── The steps are history entries (2026-11-14) ──
  // The phone's back button used to leave the whole form: the steps were React state only, so back went to the page
  // before /onboarding, with no warning, and every answer was gone. Now a visit starts with two entries, a guard and
  // step 1, and every step after that is pushed (positions: guard 0, step n at n, the contract screen at 10). Back and
  // forward walk the steps; the on-screen Back is the same move (navigate(-1)). Back from step 1 lands on the guard,
  // which asks before leaving once anything was answered, and simply carries on back when nothing was.
  const visit = useRef<string | null>(null);
  const firstKey = useRef<string | null>(null);
  // React Router's index of the guard entry in the tab's history (window.history.state.idx), for the jump back on submit.
  const guardIdx = useRef<number | null>(null);
  const settling = useRef(false);
  const leaving = useRef(false);
  const finishing = useRef(false);
  const homeOnArrival = useRef(false);
  const [leaveAsk, setLeaveAsk] = useState<null | { to: string | -1 }>(null);
  const here = location.pathname + location.search;
  const entry = location.state as Partial<StepEntry> | null;
  const entryOf = (step: number, extra: Partial<StepEntry> = {}): StepEntry =>
    ({ onboardingVisit: visit.current as string, onboardingStep: step, ...extra });

  const goToStep = (step: number, extra: Partial<StepEntry> = {}) => {
    // A second tap before the page moved (a double tap on a success screen) must not push the same step twice.
    if (entry?.onboardingVisit === visit.current && entry?.onboardingStep === step && !entry?.guard
      && Boolean(entry?.contract) === Boolean(extra.contract)) return;
    setFurthestStep((f) => Math.max(f, step));
    // On the guard (the step behind it was left), put step 1 back first so every step keeps its place after the guard.
    if (entry?.guard) navigate(here, { state: entryOf(1) });
    navigate(here, { state: entryOf(step, extra) });
  };
  const goPrev = () => {
    if (currentStep > 1 || contractStage === "contract") navigate(-1);
  };

  useEffect(() => {
    if (visit.current === null) {
      visit.current = crypto.randomUUID();
      firstKey.current = location.key;
      settling.current = true;
      navigate(here, { replace: true, state: entryOf(1, { guard: true }) });
      guardIdx.current = typeof window.history.state?.idx === "number" ? window.history.state.idx : null;
      navigate(here, { state: entryOf(1) });
      return;
    }
    if (location.key === firstKey.current) return; // still the entry this visit replaced; the new ones are on their way
    if (entry?.onboardingVisit !== visit.current) {
      // An entry from before this visit (an earlier visit's steps, kept by a reload): its answers are gone. Carry on back.
      navigate(-1);
      return;
    }
    setCurrentStep(entry.onboardingStep ?? 1);
    setContractStage(entry.contract ? "contract" : "overview");
    setOwnerSuccess(false); setDocumentsSuccess(false); setProductSuccess(false);
    setSignatureDrawerOpen(false); setAgreementModalOpen(false);
    if (!entry.guard) {
      settling.current = false;
      leaving.current = false;
      setLeaveAsk(null);
      return;
    }
    // The guard.
    if (settling.current) return; // the replace and the push of a new visit, seen one at a time
    if (finishing.current) {
      // Registered: the welcome (or waiting) screen stands here, and Seller Home will take this entry's place.
      if (homeOnArrival.current) navigate("/seller-home", { replace: true });
      return;
    }
    if (leaving.current || furthestStep < 2) {
      leaving.current = true;
      navigate(-1);
      return;
    }
    setLeaveAsk({ to: -1 });
  }, [location.key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Every step opens at its top, where it says what it is and whether it can be skipped (2026-12-20): the steps share one
  // address, so the page used to stay as far down as the button just tapped.
  useEffect(() => { window.scrollTo({ top: 0, left: 0 }); }, [currentStep, contractStage]);

  // Skip the documents step: what was entered there is cleared (so nothing half-filled is kept or sent), the catalogue
  // stays, and the form moves to the first product.
  const skipDocuments = () => {
    setSkipAsk(false);
    setPan(""); setPanStatus("idle"); setPanNameStatus("idle"); setPanFullName(""); setPanAddress("");
    setPanDocumentFile(null); setPanDocumentName("");
    setHasGstin(false); setGstin(""); setGstDocumentFile(null); setGstDocumentName("");
    setRegKind(""); setRegNumber(""); setRegDocumentFile(null); setRegDocumentName("");
    setAadhaarFile(null); setAadhaarFileName(""); setAadhaarConsent(false);
    setOsRegNumber(""); setOsRegFile(null); setOsHasTax(false); setOsTaxNumber(""); setOsTaxFile(null); setOsIdFile(null);
    setDocumentsSkipped(true);
    // Once the question's own history entry is gone, so step 8 follows step 7.
    afterOverlay(() => goToStep(8));
  };

  const goNext = () => {
    if (currentStep === 4 && !ownerSuccess) { setOwnerSuccess(true); return; }
    if (currentStep === 7 && !documentsSuccess) { setDocumentsSuccess(true); return; }
    if (currentStep === 8 && !productSuccess) { setProductSuccess(true); return; }
    if (currentStep < TOTAL_STEPS) goToStep(currentStep + 1);
  };

  // Prefill from what the buyer already gave at signup (name, email, business
  // name, phone verified via OTP, address) so the vendor never re-types it.
  // Only fills blank fields, so it never clobbers anything typed here.
  const { data: prefill } = useProfileFull(user?.id);
  useEffect(() => {
    // A registration sent back refills from what the seller gave last time (below), not from the buyer profile.
    if (!prefill || rejected) return;
    const brand = myStore?.brandName?.trim() || prefill.businessName;
    if (brand) setBusinessName((v) => v || brand);
    if (prefill.fullName) setOwnerName((v) => v || prefill.fullName);
    if (prefill.email) setOwnerEmail((v) => v || prefill.email);
    if (prefill.street) setArea((v) => v || prefill.street);
    const cityGuess = prefill.businessCity || prefill.city;
    if (cityGuess) setCity((v) => v || cityGuess);
    if (prefill.phone) {
      const local = prefill.phone.replace(/\D/g, "").slice(-10);
      if (local.length === 10) setMobile((v) => v || local);
    }
  }, [prefill, rejected, myStore?.brandName]);

  // A registration Cosora asked to change: what the seller gave last time, so they fix it rather than retype it
  // (review L-65: the PAN, GSTIN and WhatsApp choice were left out, and the buyer profile's name and address could
  // win over the registration's). Once, when the store arrives; a saved value replaces what the buyer profile put in.
  // Files aren't refilled (they are attached again).
  const refilled = useRef(false);
  useEffect(() => {
    // Waits for the overseas switch too (code review): refilled before it loaded, an overseas seller kept India.
    if (!rejected || !myStore || overseasFlag === undefined || refilled.current) return;
    refilled.current = true;
    const code = COUNTRIES.find((c) => c.name === myStore.country)?.code;
    if (code && (code === "IN" || overseasOn)) setCountry(code);
    const put = (setter: (v: string) => void, value: string | null | undefined) => { if (value) setter(value); };
    put(setBusinessName, myStore.brandName);
    put(setArea, myStore.area);
    put(setCity, myStore.city);
    put(setState, myStore.state);
    put(setPincode, myStore.postalCode);
    put(setBuilding, myStore.addressLine);
    put(setLandmark, myStore.landmark);
    put(setOwnerName, myStore.ownerName);
    put(setOwnerEmail, myStore.ownerEmail);
    if (myStore.website) { setHasWebsite(true); setWebsiteUrl(myStore.website); }
    if (myStore.phone) {
      // The field holds the national number: the country code is shown beside it (2026-12-08).
      const dial = code === "IN" ? "91" : dialCodeFor(code);
      setMobile(dial ? myStore.phone.replace(new RegExp(`^\\+${dial}`), "") : myStore.phone);
    }
    setWhatsappOptIn(Boolean(myStore.whatsapp));
    if (myStore.businessTypes.length) setBusinessTypes(myStore.businessTypes);
    else if (myStore.primaryType) setBusinessTypes([myStore.primaryType]);
    if (myStore.capabilities?.length) setCapabilities(myStore.capabilities);
    if (myStore.category?.length) setBusinessCategories(myStore.category);
    if (myStore.pan) setPan(myStore.pan.toUpperCase());
    if (myStore.gstin) { setHasGstin(true); setGstin(myStore.gstin.toUpperCase()); }
  }, [rejected, myStore, overseasOn, overseasFlag]);

  // ── A registration left part-way (Mitra, 2026-12-13; documentation/registration-resume-plan-2026-12-13.md) ──
  // The typed answers are kept on the account as they are given, so the seller continues where they left it, on any
  // device. Files never are (documents and photos upload at Submit), so a return opens no later than the business
  // photos step, with every typed answer in place. Only for a registration never submitted: one Cosora sent back
  // refills from the store above.
  const resumable = Boolean(user) && registration?.status === "none";
  const draftQuery = useRegistrationDraft(user?.id, resumable);
  const draftRestored = useRef(false);
  const [resumedOn, setResumedOn] = useState<string | null>(null);
  const draftAnswers: DraftAnswers = {
    businessName, mobile, whatsappOptIn, whatsappUpdates, offers, sameContact, primaryContact, hasWebsite, websiteUrl,
    building, floor, area, city, state, pincode, landmark, gpsPoint, ownerName, ownerEmail, country,
    businessCategories, businessTypes, capabilities,
    pan, hasGstin, gstin, panFullName, panAddress, regKind, regNumber, osRegNumber, osHasTax, osTaxNumber, osIdKind,
    documentsSkipped, productName, price, unit, moq, category, subCategory, subType, productValues, productSkipped,
  };
  const draftJson = JSON.stringify(draftAnswers);
  const lastSaved = useRef<string | null>(null);
  const savedStep = useRef(0);
  useEffect(() => {
    // Only once the draft is known, and read on this visit: a failed read, or an old "no draft" kept in this tab from
    // before, must not let the autosave below write blanks over a saved draft.
    if (draftRestored.current || !resumable || !draftQuery.isSuccess || !draftQuery.isFetchedAfterMount || visit.current === null) return;
    draftRestored.current = true;
    const d = draftQuery.data;
    if (!d) return;
    const a = d.answers;
    const str = (k: string, set: (v: string) => void) => { if (typeof a[k] === "string") set(a[k] as string); };
    const bool = (k: string, set: (v: boolean) => void) => { if (typeof a[k] === "boolean") set(a[k] as boolean); };
    const list = (k: string, set: (v: string[]) => void) => {
      if (Array.isArray(a[k])) set((a[k] as unknown[]).filter((x): x is string => typeof x === "string"));
    };
    const strOrNull = (k: string, set: (v: string | null) => void) => {
      if (typeof a[k] === "string" || a[k] === null) set(a[k] as string | null);
    };
    str("businessName", setBusinessName); str("mobile", setMobile); bool("whatsappOptIn", setWhatsappOptIn);
    bool("whatsappUpdates", setWhatsappUpdates);
    if (a.offers && typeof a.offers === "object") {
      const o = a.offers as Partial<MarketingChoice>;
      setOffers((cur) => ({ whatsapp: typeof o.whatsapp === "boolean" ? o.whatsapp : cur.whatsapp, email: typeof o.email === "boolean" ? o.email : cur.email }));
    }
    bool("sameContact", setSameContact); str("primaryContact", setPrimaryContact); bool("hasWebsite", setHasWebsite);
    str("websiteUrl", setWebsiteUrl); str("building", setBuilding); str("floor", setFloor); str("area", setArea);
    str("city", setCity); str("state", setState); str("pincode", setPincode); str("landmark", setLandmark);
    const g = a.gpsPoint as GpsFix | null | undefined;
    if (g && typeof g === "object" && Number.isFinite((g as GpsFix).lat) && Number.isFinite((g as GpsFix).lng)) setGpsPoint(g);
    str("ownerName", setOwnerName); str("ownerEmail", setOwnerEmail);
    if (typeof a.country === "string" && (a.country === "IN" || overseasOn)) setCountry(a.country);
    list("businessCategories", setBusinessCategories); list("businessTypes", setBusinessTypes); list("capabilities", setCapabilities);
    str("pan", setPan); bool("hasGstin", setHasGstin); str("gstin", setGstin); str("panFullName", setPanFullName);
    str("panAddress", setPanAddress);
    if (typeof a.regKind === "string") setRegKind(a.regKind as BusinessRegistrationKind | "");
    str("regNumber", setRegNumber); str("osRegNumber", setOsRegNumber); bool("osHasTax", setOsHasTax);
    str("osTaxNumber", setOsTaxNumber);
    if (a.osIdKind === "passport" || a.osIdKind === "national_id") setOsIdKind(a.osIdKind as OwnerIdKind);
    bool("documentsSkipped", setDocumentsSkipped);
    str("productName", setProductName); str("price", setPrice); str("unit", setUnit); str("moq", setMoq);
    strOrNull("category", setCategory); strOrNull("subCategory", setSubCategory); strOrNull("subType", setSubType);
    if (a.productValues && typeof a.productValues === "object" && !Array.isArray(a.productValues)) {
      setProductValues(a.productValues as Record<string, string | string[]>);
    }
    bool("productSkipped", setProductSkipped);
    setResumedOn(d.updatedAt);
    // Back walks the steps as on a first visit: each one up to where they left off is its own entry.
    const target = Math.min(d.step, 6);
    for (let k = 2; k <= target; k++) navigate(here, { state: entryOf(k) });
    if (target > 1) setFurthestStep((f) => Math.max(f, target));
  }, [resumable, draftQuery.isSuccess, draftQuery.isFetchedAfterMount, draftQuery.data, location.key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Saved a second after the last change, once the seller is past the first screen, until the registration is sent.
  // What is still waiting goes at once when the form is left or the phone switches to another app.
  const pendingSave = useRef<(() => void) | null>(null);
  useEffect(() => {
    pendingSave.current = null;
    if (!resumable || !user || !draftRestored.current || furthestStep < 2 || showWelcome || showPendingResult || submitting) return;
    if (lastSaved.current === draftJson && savedStep.current === furthestStep) return;
    const accountId = user.id;
    const save = () => {
      pendingSave.current = null;
      const answers = JSON.parse(draftJson) as DraftAnswers;
      // This tab's copy too, so Seller Home and a return to the form show it without waiting.
      queryClient.setQueryData(["registration_draft", accountId], { step: furthestStep, answers, updatedAt: new Date().toISOString() });
      saveRegistrationDraft(accountId, furthestStep, answers)
        .then(() => { lastSaved.current = draftJson; savedStep.current = furthestStep; })
        .catch(() => { /* the next change tries again; the form itself is unaffected */ });
    };
    pendingSave.current = save;
    const t = window.setTimeout(save, 1000);
    return () => window.clearTimeout(t);
  }, [draftJson, furthestStep, resumable, user, showWelcome, showPendingResult, submitting]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const flush = () => { if (document.visibilityState === "hidden") pendingSave.current?.(); };
    document.addEventListener("visibilitychange", flush);
    return () => {
      document.removeEventListener("visibilitychange", flush);
      pendingSave.current?.();
    };
  }, []);

  // The phone's position, as precise as it gets, and the address at it (src/lib/sellerLocation.ts, 2026-12-09):
  // OpenStreetMap's road and locality, else BigDataCloud's town. It fills area, city, state and PIN where they are
  // blank or still hold what an earlier tap filled in (a typed city stays), a state only when it is one of the list's
  // (onboarding audit #9), and the map shows the exact point until the address is typed over.
  const autoFilled = useRef<{ area?: string; city?: string; state?: string; pincode?: string }>({});
  const handleUseCurrentLocation = async () => {
    if (!("geolocation" in navigator)) {
      toast.error("Location isn't supported on this device");
      return;
    }
    setLocLoading(true);
    try {
      const fix = await bestPosition();
      setGpsPoint(fix);
      const found = await addressAt(fix.lat, fix.lng);
      const matchedState = found ? stateByCode(stateCodeFor(found.state)) : null;
      const postcode = (found?.postcode ?? "").replace(/\D/g, "").slice(0, 6);
      const mine = (key: keyof typeof autoFilled.current, value: string) => (current: string) =>
        !current.trim() || current === autoFilled.current[key] ? value : current;
      if (found?.area) setArea(mine("area", found.area));
      if (found?.city) setCity(mine("city", found.city));
      if (matchedState) setState(mine("state", matchedState.name));
      if (postcode.length === 6) setPincode(mine("pincode", postcode));
      autoFilled.current = {
        area: found?.area, city: found?.city, state: matchedState?.name, pincode: postcode.length === 6 ? postcode : undefined,
      };
     
      const metres = Math.max(1, Math.round(fix.accuracy));
      if (found) {
        toast.success(`Location set: ${[found.area, found.city].filter(Boolean).join(", ")}`, {
          description: matchedState
            ? `Accurate to about ${metres} m. Check the address and add your shop or building number.`
            : `Accurate to about ${metres} m. Choose your state from the list.`,
        });
      } else {
        toast.error("Couldn't look up your address", { description: `Accurate to about ${metres} m. The map shows where you are; type the address below.` });
      }
    } catch (err) {
      const denied = typeof err === "object" && err !== null && (err as GeolocationPositionError).code === 1;
      toast.error(denied ? "Location permission denied: allow it or enter your address" : "Couldn't get your location");
    } finally {
      setLocLoading(false);
    }
  };

  // ── The submit ────────────────────────────────────────────────
  // One database call writes the whole registration or nothing (submit_vendor_registration). The payload is
  // checked first (registrationValidation.ts, the same rules), then the files upload, then the call. A refusal
  // removes this attempt's uploads only once the database confirms nothing was saved; a retry after a reply that
  // never arrived asks the database first, so it can't register twice or strand a second set of files.
  const buildPayload = (up: UploadedFiles | null, categoryId: string | null): RegistrationPayload => {
    const file = (path: string | undefined, has: boolean) => (up ? path ?? "" : has ? "pending" : "");
    const regNo = regNumber.trim().toUpperCase();
    const catalogue = up ? up.catalogue : catalogueFiles.map((c) => ({ path: "pending", name: c.name, mime: c.type }));
    const catalogue_pdf = up ? up.cataloguePdf ?? null : cataloguePdf ? { url: "pending", title: "pending" } : null;
    return {
      business_name: businessName.trim(),
      country_code: country,
      business_phone: businessPhoneE164 ?? "",
      whatsapp: whatsappOptIn ? mobileE164 : null,
      website: websiteValue,
      whatsapp_updates: whatsappUpdates,
      address: {
        line: [building, floor].map((v) => v.trim()).filter(Boolean).join(", ") || null,
        area: area.trim(),
        city: city.trim(),
        state: india ? stateByCode(stateCodeFor(state))?.name ?? state : state.trim() || null,
        postal_code: pincode.trim(),
        landmark: landmark.trim() || null,
      },
      owner: { name: ownerName.trim(), email: ownerEmail.trim() },
      primary_type: businessTypes[0] ?? "",
      business_types: businessTypes,
      capabilities,
      categories: businessCategories,
      premises_photos: up ? up.premises : businessImages.map(() => "pending"),
      documents: documentsSkipped
        ? { skipped: true, registration: null, catalogue, catalogue_pdf }
        : india
        ? {
            pan: { number: panValue, holder_name: panFullName.trim(), address: panAddress.trim(), path: file(up?.pan, !!panDocumentFile) },
            gst: hasGstin && gstinValue ? { number: gstinValue, path: file(up?.gst, !!gstDocumentFile) } : null,
            registration: regKind ? { kind: regKind, number: regNo || null, path: file(up?.registration, !!regDocumentFile) } : null,
            aadhaar: aadhaarFile && aadhaarConsent ? { path: file(up?.aadhaar, true) } : null,
            catalogue,
            catalogue_pdf,
          }
        : {
            registration: osRegFile ? { kind: "foreign_registration", number: osRegNumber.trim().toUpperCase(), path: file(up?.registration, true) } : null,
            tax_id: osHasTax && osTaxFile ? { number: osTaxNumber.trim(), path: file(up?.taxId, true) } : null,
            owner_id: osIdFile ? { kind: osIdKind, path: file(up?.ownerId, true) } : null,
            catalogue,
            catalogue_pdf,
          },
      product: hasProduct
        ? {
            name: productName.trim(),
            price: price.trim() ? Number(price) : null,
            unit,
            moq: moq.trim() ? Number(moq) : null,
            category_id: categoryId,
            ...productColumns,
            images: up ? up.productImages : productImages.map(() => "pending"),
          }
        : null,
      contract: {
        signed_name: contractName.trim(),
        signature_path: up ? up.signature ?? null : null,
        agreement_version: SUPPLIER_AGREEMENT_VERSION,
      },
    };
  };

  // Unsent answers: anything past the first screen (also after going back to it), until the registration is saved.
  const unsentAnswers = furthestStep > 1 && !showWelcome && !showPendingResult;
  useEffect(() => {
    if (!unsentAnswers) return;
    const warn = (e: BeforeUnloadEvent) => {
      if (leaving.current) return; // already asked ("Leave")
      e.preventDefault(); e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsentAnswers]);

  /** A link out of the form (the logo, Help, the menu, sign in): asks first while there are unsent answers. */
  const leaveTo = (to: string) => (e: React.MouseEvent) => {
    if (!unsentAnswers) return;
    e.preventDefault();
    setLeaveAsk({ to });
  };
  const stayHere = () => {
    const ask = leaveAsk;
    setLeaveAsk(null);
    if (ask?.to === -1) navigate(1); // back to step 1, the entry after the guard
  };
  const leaveNow = () => {
    const ask = leaveAsk;
    setLeaveAsk(null);
    if (!ask) return;
    leaving.current = true;
    if (ask.to === -1) navigate(-1);
    else if (ask.to.startsWith("/blogs")) window.location.assign(ask.to); // the Journal app, outside this router
    else navigate(ask.to);
  };
  const leaveDialog = (
    <Dialog open={leaveAsk !== null} onOpenChange={(open) => { if (!open) stayHere(); }}>
      <DialogContent className="rounded-2xl border border-brand-border bg-white p-5">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold text-brand-ink">Leave your registration?</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-brand-ink/80">
          {resumable
            ? "Your answers are kept, so you can continue later from Seller Home. Photos and documents you attached aren't: attach them again when you come back."
            : "Your answers are saved only when you submit on the last step. If you leave now, they're lost and you start again."}
        </p>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row-reverse">
          <Button type="button" className="rounded-full bg-brand-vendor text-white" onClick={stayHere}>
            Stay and continue
          </Button>
          <Button type="button" variant="outline" className="rounded-full" onClick={leaveNow}>
            Leave
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );

  const finishSubmit = (status: "registered" | "pending_review") => {
    if (user) void deleteRegistrationDraft(user.id).catch(() => { /* removed by the database once registered */ });
    void queryClient.invalidateQueries({ queryKey: ["registration_draft", user?.id] });
    void queryClient.invalidateQueries({ queryKey: ["seller_registration", user?.id] });
    void queryClient.invalidateQueries({ queryKey: ["vendor_dashboard"] }); // review M-66
    if (status === "pending_review") setShowPendingResult(true);
    else {
      finishVendorRegistration(); // saved now, whether or not the welcome screen is tapped
      setShowWelcome(true);
    }
    // Go back to this visit's guard entry (step n sits n entries after it, the contract screen 10): the welcome screen
    // stands there and Seller Home replaces it. Seller Home's back used to land on /onboarding, which sent the seller
    // straight back to Seller Home; now it goes to the page before the registration.
    finishing.current = true;
    const idx = window.history.state?.idx;
    const depth = typeof idx === "number" && guardIdx.current !== null
      ? idx - guardIdx.current
      : currentStep + (contractStage === "contract" ? 1 : 0);
    if (depth > 0) navigate(-depth);
  };
  // The welcome screen's tap: Seller Home takes the guard entry's place (once the jump back above has landed there).
  const goToSellerHome = () => {
    // A new account came here from sign-up: go back over the sign-in pages too, so Back from Seller Home leaves for the
    // page before signing in instead of walking through Login and the sign-up steps (review M-57).
    if (hasAuthStart()) { void finishAuthFlow(navigate, "/seller-home"); return; }
    if (entry?.onboardingVisit === visit.current && entry?.guard) navigate("/seller-home", { replace: true });
    else homeOnArrival.current = true;
  };

  const submitContract = async () => {
    if (!agreed || !contractName.trim()) return toast.error("Complete the name and agreement to continue");
    if (!manualSignatureDataUrl) return toast.error("Sign the agreement to continue", { description: "Tap the signature box and draw your signature." });

    // No session, no registration. This used to be `if (user) { ...save... }`
    // followed by an unconditional success screen: a signed-out vendor filled
    // in eight steps, saw "Welcome to Cosora", and had written nothing
    // anywhere. Block here and keep them on this step instead.
    if (!user) {
      const msg = "You're signed out, so this registration can't be saved. Sign in or create an account, then submit again — your answers stay on this page.";
      setSubmitError(msg);
      toast.error("Sign in to finish registering", { description: msg });
      return;
    }

    const fail = (msg: string) => {
      setSubmitError(`We couldn't save your registration: ${msg}`);
      toast.error("Couldn't save your registration", { description: msg });
    };
    setSubmitting(true);
    setSubmitError(null);
    try {
      if (attempts.current > 0) {
        // The last reply may have been lost after the database saved it.
        const r = await fetchMySellerRegistration().catch(() => null);
        if (r && r.latestSubmission === submissionId.current && (r.status === "registered" || r.status === "pending")) {
          finishSubmit(r.status === "pending" ? "pending_review" : "registered");
          return;
        }
      }
      attempts.current += 1;
      const problem = validateRegistration(buildPayload(null, null));
      if (problem) {
        fail(REGISTRATION_ERROR_TEXT[problem.key] ?? problem.key);
        return;
      }
      // The sub-category picked, else the main category, as Upload resolves them; the old name match only when that row
      // isn't seeded. With no category picked there is none: Edit asks for it later (2026-12-20).
      const categoryId = hasProduct && productCategory
        ? (productSub ? await resolveSubcategoryId(productCategory.name, productSub.name) : await resolveParentCategoryId(productCategory.name))
          ?? (await resolveCategoryId(productSub?.name, productCategory.name, productName))
        : null;
      // Skipped documents: none of the identity files is uploaded, whatever was picked before skipping.
      const docs = !documentsSkipped;
      const files = {
        pan: docs && india ? panDocumentFile : null,
        gst: docs && india && hasGstin ? gstDocumentFile : null,
        registration: !docs ? null : india ? regDocumentFile : osRegFile,
        aadhaar: docs && india && aadhaarConsent ? aadhaarFile : null,
        taxId: docs && !india && osHasTax ? osTaxFile : null,
        ownerId: docs && !india ? osIdFile : null,
        catalogue: catalogueFiles,
        cataloguePdf,
        signature: manualSignatureDataUrl,
        premises: businessImages.map((i) => i.file),
        productImages: hasProduct ? productImages.map((i) => i.file) : [],
      };
      const sig = registrationFilesSignature(files);
      const reuse = lastUploads.current !== null && lastUploads.current.sig === sig;
      const up = reuse ? lastUploads.current!.up : emptyUploads();
      // Whether the submit reached the database: before that, nothing this attempt uploaded can be in use.
      let sent = false;
      try {
        if (!reuse) await uploadRegistrationFiles(user.id, files, up);
        sent = true;
        const result = await submitVendorRegistration(submissionId.current, buildPayload(up, categoryId));
        lastUploads.current = null;
        // The registration is saved by now; a refused opt-in mustn't look like a failed registration.
        try {
          await saveMarketingOptIns(offers, "signup");
        } catch {
          toast.error("Couldn't save your choice about offers", { description: "You can switch offers on in Settings." });
        }
        finishSubmit(result.status);
      } catch (err) {
        // Remove the uploads only when nothing can have been saved with them: the submit never left, or the
        // database refused it (the transaction rolled back). A lost reply keeps them: the registration may have
        // committed, and the retry asks the database first (review #6).
        const refused = isServerRefusal(err);
        if (!sent || refused) {
          await cleanupRegistrationUploads(up, submissionId.current);
          lastUploads.current = null;
        } else {
          lastUploads.current = { up, sig };
        }
        // A refusal is final for this submission: the next Submit is a new one (review #7).
        if (refused) {
          submissionId.current = crypto.randomUUID();
          attempts.current = 0;
        }
        fail(errorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const businessInfoComplete = currentStep > 4;
  const overviewSteps = [
    {
      label: "Business information",
      step: 2,
      helper: "Edit details >",
      icon: Building2,
      state: "done",
    },
    {
      label: "Business documents",
      step: 7,
      helper: documentsSkipped ? "Skipped: add them later from Seller Home" : "Continue >",
      icon: FileText,
      state: businessInfoComplete ? "done" : "locked",
    },
    {
      label: "Your first product",
      step: 8,
      helper: "Category, Products.",
      icon: Package,
      state: currentStep > 8 ? "done" : "locked",
    },
    {
      label: "Supplier agreement",
      step: 9,
      helper: "",
      icon: FileSignature,
      state: currentStep >= TOTAL_STEPS ? "active" : "locked",
    },
  ];
  // The seller signs by hand (2026-12-17): a signature made from the typed name no longer counts as one.
  const signed = Boolean(manualSignatureDataUrl);
  const canSubmitContract = contractName.trim().length > 0 && signed && agreed && !submitting;
  const syncSignatureCanvasSize = () => {
    const canvas = signatureCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scale = window.devicePixelRatio || 1;
    canvas.width = Math.max(rect.width * scale, 1);
    canvas.height = Math.max(rect.height * scale, 1);
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, rect.width, rect.height);
    context.strokeStyle = "#256fef";
    context.lineWidth = 2.8;
    context.lineJoin = "round";
    context.lineCap = "round";
    signatureStrokeRef.current.forEach((stroke) => {
      if (stroke.length < 2) return;
      context.beginPath();
      context.moveTo(stroke[0].x, stroke[0].y);
      stroke.slice(1).forEach((point) => context.lineTo(point.x, point.y));
      context.stroke();
    });
  };
  const getCanvasPoint = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = signatureCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  };
  const startDrawingSignature = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const point = getCanvasPoint(event);
    if (!point) return;
    signatureIsDrawingRef.current = true;
    signatureStrokeRef.current.push([point]);
    const canvas = signatureCanvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    canvas.setPointerCapture(event.pointerId);
    syncSignatureCanvasSize();
  };
  const drawSignatureStroke = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!signatureIsDrawingRef.current) return;
    const point = getCanvasPoint(event);
    if (!point) return;
    const stroke = signatureStrokeRef.current[signatureStrokeRef.current.length - 1];
    const last = stroke[stroke.length - 1];
    stroke.push(point);
    // Only the new segment: resizing the canvas and redrawing every stroke on each move lagged on cheap phones.
    // The pen was set up by syncSignatureCanvasSize() when this stroke started.
    const context = signatureCanvasRef.current?.getContext("2d");
    if (!context || !last) return;
    context.beginPath();
    context.moveTo(last.x, last.y);
    context.lineTo(point.x, point.y);
    context.stroke();
  };
  const endDrawingSignature = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!signatureIsDrawingRef.current) return;
    signatureIsDrawingRef.current = false;
    const canvas = signatureCanvasRef.current;
    if (canvas?.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
  };
  const clearSignatureCanvas = () => {
    signatureStrokeRef.current = [];
    const canvas = signatureCanvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const rect = canvas.getBoundingClientRect();
    context.clearRect(0, 0, rect.width, rect.height);
  };
  const saveManualSignature = () => {
    const canvas = signatureCanvasRef.current;
    if (!canvas) return;
    if (signatureStrokeRef.current.length === 0) {
      // Nothing drawn: the pad stays open (there is no signature made from the name any more).
      toast.error("Draw your signature first", { description: "Use your finger or mouse in the box." });
      return;
    }
    setManualSignatureDataUrl(canvas.toDataURL("image/png"));
    setSignatureDrawerOpen(false);
  };

  // ── What each step needs (the same rules the database applies: registrationValidation.ts) ──
  const india = country === "IN";
  // Digits are cleaned before any length is taken: pasting "+91 98765 43210" used to keep "9198765".
  // Outside India the country code is shown beside the field (2026-12-08), so the field holds the national number
  // and the code is added here. A place with no code of its own (Antarctica…) still takes the whole number.
  const dial = india ? null : dialCodeFor(country);
  const withCode = (raw: string) => (dial ? withDialCode(raw, dial, country) : raw);
  const mobileE164 = normalisePhone(withCode(mobile), country);
  const businessPhoneE164 = sameContact ? mobileE164 : normalisePhone(withCode(primaryContact), country);
  const websiteValue = hasWebsite ? normaliseWebsite(websiteUrl) : null;
  const websiteInvalid = hasWebsite && websiteUrl.trim().length > 0 && !websiteValue;
  const canContinueStep2 =
    businessName.trim().length >= 2 &&
    mobileE164 !== null &&
    businessPhoneE164 !== null &&
    (!hasWebsite || websiteValue !== null);
  // State and pincode are required in India: `state` gives ranking and ad reach its state code, `postal_code` makes
  // an address deliverable. A state is one of the list's (StateSelect); City is required everywhere.
  const pincodeValid = india ? /^[1-9]\d{5}$/.test(pincode) : /^[A-Za-z0-9][A-Za-z0-9 -]{1,9}$/.test(pincode.trim());
  // What the embedded map should actually point at. Pincode first — it is the
  // most precise thing this form has — then the city/state the vendor typed.
  const mapQuery = gpsPoint
    ? `${gpsPoint.lat.toFixed(6)},${gpsPoint.lng.toFixed(6)}`
    : pincodeValid
    ? [pincode, city, state].filter(Boolean).join(", ")
    : [city, state].filter((v) => v && v.trim()).join(", ");
  const canAddAddress =
    area.trim().length > 0 &&
    city.trim().length >= 2 &&
    (india ? stateCodeFor(state) !== null : state.trim().length <= 80) &&
    pincodeValid;
  const ownerEmailInvalid = ownerEmail.trim().length > 0 && !isValidEmail(ownerEmail);
  const canSaveOwner = ownerName.trim().length >= 2 && isValidEmail(ownerEmail);
  // Categories can be skipped for now (Mitra, 2026-12-09); a business type can't.
  const canSkipCategories = businessTypes.length > 0;
  const canContinueCategories = canSkipCategories && businessCategories.length > 0;
  const canUploadBusinessImages = businessImages.length > 0;
  // Step 7 can be skipped as a whole (Mitra, 2026-12-08: skipDocuments); filled in, it needs everything. India: the Seller Registration FAQ's documents (2026-10-02): the PAN card with the name
  // and address on it; the GST certificate when registered for GST; a business registration, with its number where
  // it has a fixed format; the owner's masked Aadhaar with their consent. Overseas (2026-11-13): the business's
  // registration certificate and number, its tax ID when it has one, and the owner's passport or national ID.
  // The catalogue can wait for step 8, where a first product can stand in for it.
  const canSubmitPanDocuments = india
    ? panValid &&
      panFullName.trim().length >= 3 &&
      panAddress.trim().length >= 5 &&
      panDocumentFile !== null &&
      (!hasGstin || (gstinValue.length > 0 && gstinProblem === null && gstDocumentFile !== null)) &&
      regKind !== "" && regNumberValid && regDocumentFile !== null &&
      aadhaarFile !== null && aadhaarConsent
    : osRegNumber.trim().length > 0 && osRegFile !== null && osIdFile !== null &&
      (!osHasTax || (osTaxNumber.trim().length >= 2 && osTaxFile !== null));
  // What still stops step 7's Next, in the order the step asks for it (vendor check 2026-12-23: a greyed Next at the
  // bottom said nothing, and the reason could be a screen higher up).
  const docsProblem: string | null = canSubmitPanDocuments ? null : !india
    ? "Add every document above to continue, or skip this step for now."
    : !panValid ? "Enter your PAN and press Check."
    : panFullName.trim().length < 3 ? "Enter the name exactly as it is on your PAN."
    : panAddress.trim().length < 5 ? "Enter the full address of your registered business."
    : panDocumentFile === null ? "Attach a photo or PDF of your PAN."
    : hasGstin && gstinValue.length === 0 ? "Enter your GSTIN, or choose No under GST."
    : hasGstin && gstinProblem !== null ? gstinProblem
    : hasGstin && gstDocumentFile === null ? "Attach your GST certificate."
    : regKind === "" ? "Choose your business registration."
    : !regNumberValid ? "Check the registration number."
    : regDocumentFile === null ? "Attach your registration certificate."
    : aadhaarFile === null ? "Attach the owner's masked Aadhaar."
    : "Tick the box to share the masked Aadhaar with Cosora.";
  // Step 8: a catalogue from step 7, or a first product. A name and a photo are all a product needs (Mitra, 2026-12-20:
  // "sirf product picture important hai aur naam"); the price, MOQ, category and its questions can be added later from
  // Products. What is typed is still checked.
  const priceValid = price.trim() === "" || (Number(price) > 0 && Number(price) <= 10_000_000);
  const moqValid = moq.trim() === "" || (Number.isInteger(Number(moq)) && Number(moq) >= 1);
  const productCategory = category ? getCategoryById(category, vocabulary) : null;
  const productSub = productCategory && subCategory ? productCategory.subCategories.find((s) => s.id === subCategory) ?? null : null;
  // MOQ is asked with the price, so the category's own MOQ question isn't asked twice.
  const { details: productFields, optional: productOptionalFields } = splitAsked(
    category && subCategory ? getFieldsForCategory(category, subCategory, vocabulary).filter((f) => f.id !== "moq") : [],
    category && subCategory ? getOptionalCategoryFields(category, subCategory, vocabulary).filter((f) => f.id !== "moq") : [],
  );
  const productColumns = listingColumns(productValues, [...productFields, ...productOptionalFields].map((f) => f.id), {
    subType, subCategoryId: subCategory, subTypeFields: productFields,
  });
  const unitChoices = unitOptionsFor(category, productCategory?.type, unit);
  const productStarted = productName.trim() !== "" || productImages.length > 0 || price.trim() !== "" || moq.trim() !== ""
    || category !== null || Object.values(productValues).some((v) => isAnswered(v));
  const productReady = productName.trim().length >= 2 && productImages.length > 0 && priceValid && moqValid;
  // A skipped product is never sent, whatever was filled in; Next on a finished one undoes the skip.
  const hasProduct = !productSkipped && productReady;
  const productProblem = !productStarted || productReady ? null
    : !priceValid ? "Enter a price above zero, or leave it blank."
    : !moqValid ? "The minimum order is a whole number, or leave it blank."
    : productImages.length === 0 ? "Add a photo of the product."
    : "Add the product's name.";
  const canFinishProducts = productReady || (catalogueFiles.length > 0 && !productStarted);

  if (showPendingResult) return <RegistrationPending />;

  // A registration is saved to the seller's account, so it starts signed in: a signed-out visitor used to fill all nine
  // steps, read "your answers stay on this page", and lose every one of them on the way to sign in (2026-11-18 review,
  // H-07). Sign-in itself is unchanged; this only asks first.
  if (!authLoading && !user) {
    return (
      <div className="vendor-shell flex min-h-screen flex-col bg-white">
        <header className="border-b border-brand-border">
          <div className="mx-auto flex max-w-2xl items-center px-4 py-3">
            <Link to="/" className="block">
              <img src="/cosora-seller-logo.svg" alt="Cosora For Sellers" className="block h-9 w-auto object-contain sm:h-10" draggable={false} />
            </Link>
          </div>
        </header>
        <main className="mx-auto flex w-full max-w-sm flex-1 flex-col items-center justify-center gap-4 px-6 py-10 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-vendor/10">
            <Building2 className="h-8 w-8 text-brand-vendor" />
          </div>
          <h1 className="text-xl font-semibold text-brand-ink">Sign in to register your business</h1>
          <p className="text-sm text-muted-foreground">
            Your registration is saved to your Cosora account. Sign in, or create an account, and then fill it in.
          </p>
          <Button asChild className="h-11 w-full rounded-full bg-brand-vendor text-white hover:bg-brand-vendor/90">
            {/* As a seller: the role step started on Buyer, so a seller who didn't notice signed up as one (vendor check 2026-12-23). */}
            <Link to="/register?as=seller">Create an account</Link>
          </Button>
          <Button asChild variant="outline" className="h-11 w-full rounded-full border-brand-border text-brand-ink">
            <Link to="/login">Sign in</Link>
          </Button>
        </main>
      </div>
    );
  }

  if (showWelcome) {
    // A screen with no button and no hint used to stand here until tapped anywhere (SH-001): now it says what happens
    // next and has one way on.
    // Only what was sent (review L-66): a registration with a catalogue and no product was promised a listing.
    const nextSteps = [
      documentsSkipped
        ? { Icon: FileText, text: "Upload your business documents from KYC. Seller Home reminds you until they're in." }
        : { Icon: FileText, text: "Your documents are checked in 3–5 days" },
      ...(hasProduct ? [{ Icon: Package, text: "Your first listing goes live after review (24–48 hours)" }] : []),
      ...(catalogueFiles.length > 0 ? [{ Icon: Package, text: "Your catalogue is reviewed before buyers see it" }] : []),
      ...(businessImages.length > 0 ? [{ Icon: Building2, text: "Your premises photo is reviewed before buyers see it" }] : []),
    ];
    return (
      <div className="vendor-shell fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#f0fdf4] px-6 py-10 text-center">
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.25 }}
          className="flex w-full max-w-sm flex-col items-center gap-4"
        >
          <div className="flex h-24 w-24 items-center justify-center rounded-full bg-brand-success shadow-lg shadow-brand-success/25">
            <Check className="h-12 w-12 text-white" />
          </div>
          <div className="space-y-1">
            <p className="text-xl font-semibold text-brand-ink">The Good Times Start Now.</p>
            <p className="text-xl font-semibold text-brand-ink">Welcome to Cosora</p>
          </div>
          <div className="w-full rounded-2xl border border-brand-border bg-white p-4 text-left">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">What happens next</p>
            <ul className="mt-2 space-y-2.5">
              {nextSteps.map(({ Icon, text }) => (
                <li key={text} className="flex items-start gap-2.5 text-sm text-brand-ink">
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-brand-vendor" />
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          </div>
          <Button
            type="button"
            onClick={goToSellerHome}
            autoFocus
            className="h-11 w-full rounded-full bg-brand-vendor text-white hover:bg-brand-vendor/90"
          >
            Go to Seller Home <ArrowRight className="ml-1 h-4 w-4" />
          </Button>
        </motion.div>
      </div>
    );
  }

  if (currentStep === TOTAL_STEPS) {
    if (contractStage === "overview") {
      return (
        <div className="vendor-shell min-h-screen bg-[#ffffff] pb-24">
          <header className="sticky top-0 z-50 border-b border-brand-border bg-[#ffffff]/95 backdrop-blur">
            <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
              <Link to="/" className="block" onClick={leaveTo("/")}>
                <img
                  src="/cosora-seller-logo.svg"
                  alt="Cosora For Sellers"
                  className="block h-9 w-auto object-contain sm:h-10"
                  draggable={false}
                />
              </Link>
              <div className="flex items-center gap-2">
                {!user && (
                <Link to="/login" onClick={leaveTo("/login")}>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 rounded-md border-brand-border px-3 text-xs text-brand-ink hover:bg-[#f5f5f5]"
                  >
                    Login
                  </Button>
                </Link>
                )}
                <Sheet>
                  <SheetTrigger asChild>
                    <button
                      type="button"
                      className="flex h-8 w-8 items-center justify-center rounded-md border border-brand-border text-brand-ink transition-colors hover:bg-[#f5f5f5]"
                      aria-label="Open menu"
                    >
                      <Menu className="h-5 w-5" />
                    </button>
                  </SheetTrigger>
                  <SheetContent side="right" className="w-72 border-l border-brand-border bg-[#ffffff] p-4">
                    <SheetHeader>
                      <SheetTitle className="text-left text-base font-semibold text-brand-ink">
                        Cosora Menu
                      </SheetTitle>
                    </SheetHeader>
                    <OnboardingMenuLinks onLeave={leaveTo} />
                  </SheetContent>
                </Sheet>
              </div>
            </div>
          </header>

          <main className="mx-auto max-w-2xl px-4 pt-3">
            {/* Step 9 had no way back: a mistake spotted here could only be fixed by the phone's back, which lost everything. */}
            <button type="button" onClick={goPrev} className="-ml-2 mb-1 flex min-h-10 items-center gap-1 px-2 text-sm text-brand-ink">
              <ArrowLeft className="h-4 w-4" /> Back
            </button>
            <div className="rounded-[1.75rem] bg-[#f5f5f5] p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-vendor">{`Step ${TOTAL_STEPS - 1} of ${TOTAL_STEPS - 1} · Last step`}</p>
              {/* Plain words (Mitra, 2026-12-23): "Partner contract checkpoint", "unlocked", "e-signature screen". */}
              <h1 className="mt-2 text-2xl font-bold text-brand-ink">Sign the supplier agreement</h1>
              <p className="mt-2 text-sm text-brand-ink">
                {documentsSkipped || (productSkipped && !hasProduct)
                  ? "What you skipped can be added after you register. Sign the supplier agreement to send your registration."
                  : "Read the agreement, then sign it to send your registration."}
              </p>

              <div className="mt-5 space-y-3">
                {overviewSteps.map((item, index) => {
                  const Icon = item.icon;
                  const isActive = index === 3;
                  // A skipped step said "Completed" with a tick (vendor check 2026-12-23).
                  const skipped = (index === 1 && documentsSkipped) || (index === 2 && productSkipped && !hasProduct);
                  return (
                    <div
                      key={item.label}
                      className={cn(
                        "flex items-center gap-3 rounded-2xl border bg-white p-4 shadow-sm transition-all",
                        isActive ? "border-brand-vendor ring-1 ring-brand-vendor/20" : "border-brand-border",
                      )}
                    >
                      <div className={cn(
                        "flex h-11 w-11 items-center justify-center rounded-full border",
                        isActive ? "border-brand-vendor bg-brand-vendor/10 text-brand-vendor" : "border-brand-vendor bg-brand-vendor/10 text-brand-vendor",
                      )}>
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-brand-ink">{item.label}</p>
                        <p className={cn("text-xs", isActive ? "text-brand-vendor" : skipped ? "text-amber-700" : "text-brand-success")}>
                          {isActive ? "Ready to sign"
                            : skipped ? (index === 1 ? "Skipped: add them later from KYC" : "Skipped: add products later from Products")
                            : "Completed"}
                        </p>
                      </div>
                      {/* A tick only on what's done: the unsigned contract had one too (vendor check 2026-12-23). */}
                      {isActive ? <ChevronRight className="h-5 w-5 text-brand-vendor" /> : skipped ? null : <Check className="h-5 w-5 text-brand-success" />}
                    </div>
                  );
                })}
              </div>

              <div className="mt-5 rounded-2xl border border-brand-border bg-white p-4">
                <div className="flex items-center gap-2 text-sm font-medium text-brand-ink">
                  <FileSignature className="h-4 w-4 text-brand-vendor" />
                  Your agreement
                </div>
                <p className="mt-2 text-sm text-[#6b7280]">
                  Read it and sign with your finger or mouse.
                </p>
                <Button
                  type="button"
                  className="mt-4 w-full rounded-full bg-brand-vendor text-white font-semibold"
                  onClick={() => goToStep(TOTAL_STEPS, { contract: true })}
                >
                  Read and sign
                </Button>
              </div>
            </div>
          </main>

          <button
            type="button"
            onClick={() => window.open(SUPPORT_WHATSAPP_URL, "_blank")}
            className={cn("fixed bottom-6 right-6 z-40 hidden h-12 w-12 items-center justify-center rounded-full bg-brand-success text-white shadow-lg lg:flex", fieldFocused && "lg:hidden")}
            aria-label="WhatsApp help"
          >
            <MessageCircle className="h-5 w-5" />
          </button>
          {leaveDialog}
        </div>
      );
    }

    return (
      <div className="vendor-shell min-h-screen bg-[#ffffff] pb-28">
        <header className="sticky top-0 z-50 border-b border-brand-border bg-[#ffffff]/95 backdrop-blur">
          <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
            <Link to="/" className="block" onClick={leaveTo("/")}>
              <img
                src="/cosora-seller-logo.svg"
                alt="Cosora For Sellers"
                className="block h-9 w-auto object-contain sm:h-10"
                draggable={false}
              />
            </Link>
            <div className="flex items-center gap-2">
              {!user && (
              <Link to="/login" onClick={leaveTo("/login")}>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 rounded-md border-brand-border px-3 text-xs text-brand-ink hover:bg-[#f5f5f5]"
                >
                  Login
                </Button>
              </Link>
              )}
              <Sheet>
                <SheetTrigger asChild>
                  <button
                    type="button"
                    className="flex h-8 w-8 items-center justify-center rounded-md border border-brand-border text-brand-ink transition-colors hover:bg-[#f5f5f5]"
                    aria-label="Open menu"
                  >
                    <Menu className="h-5 w-5" />
                  </button>
                </SheetTrigger>
                <SheetContent side="right" className="w-72 border-l border-brand-border bg-[#ffffff] p-4">
                  <SheetHeader>
                    <SheetTitle className="text-left text-base font-semibold text-brand-ink">
                      Cosora Menu
                    </SheetTitle>
                  </SheetHeader>
                  <OnboardingMenuLinks onLeave={leaveTo} />
                </SheetContent>
              </Sheet>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-2xl px-4 pt-3">
          <button type="button" onClick={goPrev} className="-ml-2 mb-1 flex min-h-10 items-center gap-1 px-2 text-sm text-brand-ink">
            <ArrowLeft className="h-4 w-4" /> Back
          </button>
          <div className="rounded-[1.75rem] border border-brand-border bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-vendor">Supplier agreement</p>
                <h1 className="mt-1 text-2xl font-bold text-brand-ink">Your signature</h1>
                <p className="mt-2 text-sm text-[#6b7280]">Sign below with your finger or mouse, as you sign on paper.</p>
              </div>
              <div className="rounded-full bg-[#f0fdf4] px-3 py-1 text-xs font-medium text-brand-success">Final step</div>
            </div>

            <div className="mt-5 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="contract-name" className="text-sm font-medium text-brand-ink">
                  Your Full Name
                </Label>
                <Input
                  id="contract-name"
                  value={contractName}
                  onChange={(e) => setContractName(e.target.value)}
                  className="h-12 rounded-xl border-brand-border focus-visible:border-brand-vendor focus-visible:ring-brand-vendor"
                  placeholder="Enter your full name"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Label className="text-sm font-medium text-brand-ink">Your E-Signature</Label>
                    {/* The app's only tooltip: its provider lives here, not around the whole app (speed plan 3.9). */}
                    <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[#6b7280] transition-colors hover:bg-[#f5f5f5] hover:text-brand-vendor"
                          aria-label="What is an e-signature?"
                        >
                          <Info className="h-4 w-4" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-[220px] text-xs">
                        Drawn by you. It records that you agreed to the Supplier Agreement.
                      </TooltipContent>
                    </Tooltip>
                    </TooltipProvider>
                  </div>
                </div>
                {/* Tapping the box opens the signing pad; a drawn signature shows here, and can be signed again. */}
                <button
                  type="button"
                  data-testid="signature-box"
                  onClick={() => {
                    signatureStrokeRef.current = [];
                    setSignatureDrawerOpen(true);
                  }}
                  className={cn(
                    "flex min-h-24 w-full items-center justify-center rounded-xl border p-4 transition-colors",
                    manualSignatureDataUrl
                      ? "border-brand-border bg-[#f8fafc]"
                      : "border-dashed border-brand-vendor/50 bg-brand-vendor/5 hover:bg-brand-vendor/10",
                  )}
                  aria-label={manualSignatureDataUrl ? "Sign again" : "Tap to sign"}
                >
                  {manualSignatureDataUrl ? (
                    <img src={manualSignatureDataUrl} alt="Your signature" className="h-16 w-full object-contain object-left" />
                  ) : (
                    <span className="inline-flex items-center gap-2 text-sm font-semibold text-brand-vendor">
                      <PenLine className="h-4 w-4" /> Tap to sign
                    </span>
                  )}
                </button>
                {manualSignatureDataUrl && (
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm text-brand-ink">Want to change the signature?</p>
                    <button
                      type="button"
                      onClick={() => {
                        signatureStrokeRef.current = [];
                        setSignatureDrawerOpen(true);
                      }}
                      className="inline-flex items-center gap-1 text-sm font-medium text-brand-vendor underline underline-offset-2"
                    >
                      Sign again
                      <PenLine className="h-4 w-4" />
                    </button>
                  </div>
                )}
                <p className="text-xs leading-5 text-[#6b7280]">
                  When you press Submit, your signature is recorded as your agreement to Cosora's Supplier Agreement
                </p>
              </div>

              <div className="flex items-start gap-3 rounded-2xl border border-brand-border bg-white p-4">
                <Checkbox
                  id="supplier-agreement"
                  checked={agreed}
                  onCheckedChange={(value) => setAgreed(!!value)}
                  className="mt-1 border-brand-border data-[state=checked]:border-brand-vendor data-[state=checked]:bg-brand-vendor"
                />
                <Label htmlFor="supplier-agreement" className="cursor-pointer text-sm leading-6 text-brand-ink">
                  I agree to comply with Cosora's{" "}
                  <button
                    type="button"
                    onClick={() => setAgreementModalOpen(true)}
                    className="text-brand-vendor underline underline-offset-2"
                  >
                    Supplier Agreement
                  </button>
                </Label>
              </div>

              {submitError && (
                <div className="flex items-start gap-2 rounded-2xl border border-brand-vendor/40 bg-brand-vendor/5 p-4">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-brand-vendor" />
                  <div className="space-y-2">
                    <p className="text-sm font-semibold text-brand-ink">Registration not saved</p>
                    <p className="text-sm text-brand-ink">{submitError}</p>
                    {!user && (
                      <Link to="/login" className="inline-block text-sm font-semibold text-brand-vendor underline underline-offset-2" onClick={leaveTo("/login")}>
                        Go to sign in
                      </Link>
                    )}
                  </div>
                </div>
              )}

              <Button
                type="button"
                onClick={submitContract}
                disabled={!canSubmitContract}
                className="h-12 w-full rounded-full bg-brand-vendor font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? "Saving your registration…" : "Submit"}
              </Button>
            </div>
          </div>
        </main>

        <button
          type="button"
          onClick={() => window.open(SUPPORT_WHATSAPP_URL, "_blank")}
          className={cn("fixed bottom-6 right-6 z-40 hidden h-12 w-12 items-center justify-center rounded-full bg-brand-success text-white shadow-lg lg:flex", fieldFocused && "lg:hidden")}
          aria-label="WhatsApp help"
        >
          <MessageCircle className="h-5 w-5" />
        </button>

        <Drawer
          open={signatureDrawerOpen}
          onOpenChange={(open) => {
            // Closing without saving keeps the saved signature (it used to be deleted). "Change" opens a blank pad.
            setSignatureDrawerOpen(open);
            if (open) setTimeout(syncSignatureCanvasSize, 0);
          }}
        >
          <DrawerContent className="border-brand-border bg-white">
            <DrawerHeader className="space-y-2 px-4 pt-4 text-left">
              <DrawerTitle className="text-base font-semibold text-brand-ink">Draw your signature</DrawerTitle>
              <p className="text-sm text-[#6b7280]">Use your finger or mouse to draw a signature that matches your legal name.</p>
            </DrawerHeader>
            <div className="px-4 pb-4">
              <div className="rounded-2xl border border-brand-border bg-white p-3">
                {/* data-vaul-no-drag is load-bearing, not a hint. This canvas
                    lives inside a vaul Drawer, which reads a pointer drag
                    across its content as swipe-to-dismiss. `touch-none` stops
                    that for a finger; the browser ignores touch-action for a
                    MOUSE, so on desktop the first stroke dismissed the drawer
                    and the drawing was lost with no error. A desktop vendor
                    could not draw a signature at all. */}
                <canvas
                  ref={signatureCanvasRef}
                  data-vaul-no-drag
                  width={320}
                  height={220}
                  className="h-56 w-full touch-none rounded-xl bg-white"
                  onPointerDown={startDrawingSignature}
                  onPointerMove={drawSignatureStroke}
                  onPointerUp={endDrawingSignature}
                  onPointerLeave={endDrawingSignature}
                />
              </div>
            </div>
            <DrawerFooter className="gap-3 px-4 pb-4">
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={clearSignatureCanvas}
                  className="text-sm font-medium text-brand-vendor underline underline-offset-2"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => setSignatureDrawerOpen(false)}
                  className="text-sm font-medium text-[#6b7280]"
                >
                  Close
                </button>
              </div>
              <Button
                type="button"
                onClick={saveManualSignature}
                className="h-12 w-full rounded-full bg-brand-vendor font-semibold text-white"
              >
                Save Signature
              </Button>
            </DrawerFooter>
          </DrawerContent>
        </Drawer>

        {leaveDialog}
        <Dialog open={agreementModalOpen} onOpenChange={setAgreementModalOpen}>
          <DialogContent className="max-h-[80vh] rounded-2xl border border-brand-border bg-white p-5">
            <DialogHeader>
              <DialogTitle className="text-base font-semibold text-brand-ink">Cosora Supplier Agreement</DialogTitle>
            </DialogHeader>
            {/* Rendered from the SAME constant whose version is written to
                vendor_contracts.agreement_version, so the record always names
                the wording the vendor actually read. For that reason the
                clauses stay in English whatever the app language: a Hindi or
                Gujarati rendering would be wording the record doesn't name, and
                no translation of it has been reviewed (2026-09-26). */}
            <div data-no-translate className="mt-4 max-h-[56vh] space-y-3 overflow-y-auto text-sm leading-6 text-brand-ink">
              {SUPPLIER_AGREEMENT_CLAUSES.map((clause) => <p key={clause}>{clause}</p>)}
              <p className="pt-1 text-xs text-brand-ink/60">Version {SUPPLIER_AGREEMENT_VERSION}</p>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  if (currentStep === 4 && ownerSuccess) {
    return (
      <BusinessInfoSuccessScreen
        text="Business information added"
        onContinue={() => goToStep(5)}
      />
    );
  }

  const isBusinessInfoStep = currentStep >= 2 && currentStep <= 4;

  return (
    <div className="vendor-shell min-h-screen bg-background pb-32">
      {isBusinessInfoStep ? (
        // One way of showing progress from the first step to the last (Mitra, 2026-12-23): steps 2–4 showed three dots
        // of their own, then "Step 5 of 9" began, so a seller couldn't tell how far along they were.
        <header className="sticky top-0 z-50 border-b border-brand-border bg-[#ffffff]">
          <div className="mx-auto max-w-2xl px-4 py-3">
            <div className="mb-2 flex items-center justify-between">
              <button type="button" onClick={goPrev} className="-my-2 -ml-2 flex min-h-10 items-center gap-1 px-2 text-sm text-brand-ink">
                <ArrowLeft className="h-4 w-4" /> Back
              </button>
              <span className="flex items-center gap-3">
                <span className="text-sm font-medium text-brand-ink">{stepCount(currentStep)}</span>
                <Link to="/help" className="-my-2 -mr-2 px-2 py-2.5 text-sm font-medium text-brand-vendor" onClick={leaveTo("/help")}>
                  Help?
                </Link>
              </span>
            </div>
            <Progress value={((currentStep - 1) / (TOTAL_STEPS - 1)) * 100} className="h-2 [&>div]:bg-brand-vendor" />
          </div>
        </header>
      ) : (
        <header className="sticky top-0 z-50 border-b border-brand-border bg-[#ffffff]/95 backdrop-blur">
          <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
            <Link to="/" className="block" onClick={leaveTo("/")}>
              <img
                src="/cosora-seller-logo.svg"
                alt="Cosora For Sellers"
                className="block h-9 w-auto object-contain sm:h-10"
                draggable={false}
              />
            </Link>
            <div className="flex items-center gap-2">
              {!user && (
              <Link to="/login" onClick={leaveTo("/login")}>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 rounded-md border-brand-border px-3 text-xs text-brand-ink hover:bg-[#f5f5f5]"
                >
                  Login
                </Button>
              </Link>
              )}
              <Sheet>
                <SheetTrigger asChild>
                  <button
                    type="button"
                    className="flex h-8 w-8 items-center justify-center rounded-md border border-brand-border text-brand-ink transition-colors hover:bg-[#f5f5f5]"
                    aria-label="Open menu"
                  >
                    <Menu className="h-5 w-5" />
                  </button>
                </SheetTrigger>
                <SheetContent side="right" className="w-72 border-l border-brand-border bg-[#ffffff] p-4">
                  <SheetHeader>
                    <SheetTitle className="text-left text-base font-semibold text-brand-ink">
                      Cosora Menu
                    </SheetTitle>
                  </SheetHeader>
                  <OnboardingMenuLinks onLeave={leaveTo} />
                </SheetContent>
              </Sheet>
            </div>
          </div>
        </header>
      )}

      {/* Progress */}
      {currentStep > 4 && (
        <div className="sticky top-16 z-40 border-b bg-background/95 p-4 backdrop-blur">
          <div className="max-w-2xl mx-auto">
            <div className="flex items-center justify-between mb-2">
              <button onClick={goPrev} disabled={currentStep === 1} className="-my-2 -ml-2 flex min-h-10 items-center gap-1 px-2 text-sm text-brand-ink disabled:opacity-30">
                <ArrowLeft className="w-4 h-4" /> Back
              </button>
              <span className="flex items-center gap-3">
                <span className="text-sm font-medium text-brand-ink">{stepCount(currentStep)}</span>
                <Link to="/help" className="-my-2 -mr-2 px-2 py-2.5 text-sm font-medium text-brand-vendor lg:hidden" onClick={leaveTo("/help")}>Help?</Link>
              </span>
            </div>
            <Progress value={((currentStep - 1) / (TOTAL_STEPS - 1)) * 100} className="h-2 [&>div]:bg-brand-vendor" />
          </div>
        </div>
      )}

      <main className="max-w-2xl mx-auto p-4">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentStep + "-" + (ownerSuccess ? "owner" : documentsSuccess ? "docs" : productSuccess ? "product" : "main")}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.25 }}
          >
            {/* STEP 1 */}
            {resumedOn && currentStep < TOTAL_STEPS && (
              <div role="status" data-testid="registration-resumed" className="mb-4 flex items-start gap-2 rounded-2xl border border-brand-vendor/30 bg-brand-vendor/5 p-3 text-sm text-brand-ink">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-brand-vendor" />
                <p>
                  Welcome back. Your answers from{" "}
                  {new Date(resumedOn).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} are filled in.
                  Photos and documents aren't kept, so attach them again.
                </p>
              </div>
            )}
            {currentStep === 1 && (
              <div className="space-y-6">
                {canBeBuyer && (
                  <p className="rounded-2xl border border-brand-border bg-[#f8f9fb] px-4 py-3 text-sm text-brand-ink">
                    Here to buy, not to sell?{" "}
                    <button
                      type="button"
                      onClick={() => void becomeBuyer()}
                      disabled={becomingBuyer}
                      className="font-semibold text-brand-vendor hover:underline disabled:opacity-60"
                    >
                      {becomingBuyer ? "Switching…" : "I'm a buyer, not a seller"}
                    </button>
                  </p>
                )}
                {rejected && (
                  <div role="alert" className="flex items-start gap-2 rounded-2xl border border-brand-vendor/40 bg-brand-vendor/5 p-4">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-brand-vendor" />
                    <div className="space-y-1 text-sm text-brand-ink">
                      <p className="font-semibold">Cosora asked for changes to your registration</p>
                      {registration?.reason && <p data-no-translate>{registration.reason}</p>}
                      <p className="text-xs text-brand-ink/70">Your details are filled in. Attach your documents again and submit.</p>
                    </div>
                  </div>
                )}
                {/* Drawn by the app, never a picture with words in it (review M-70). The wording is Mitra's (2026-12-17). */}
                <div className="w-full rounded-2xl bg-gradient-to-b from-[#0b1f4a] to-brand-vendor px-5 py-6 text-center text-white">
                  <h1 className="text-lg font-bold">Get started, it takes only 10 minutes</h1>
                  <p className="mt-1.5 text-sm text-white/85">0% commission, get sales across the globe.</p>
                </div>

                <div className="space-y-3">
                  {overviewSteps.map((item) => {
                    const Icon = item.icon;
                    const isLocked = item.state === "locked";
                    const iconStyle = isLocked
                      ? "bg-[#f5f5f5] text-brand-border border-brand-border"
                      : "bg-brand-vendor/10 text-brand-vendor border-brand-vendor/30";
                    const labelStyle = isLocked ? "text-brand-border" : "text-brand-ink";
                    const helperStyle = isLocked ? "text-brand-border" : "text-brand-vendor";

                    // A row that isn't locked opens its step ("Edit details >" looked like a link and did nothing).
                    return (
                      <button
                        type="button"
                        key={item.label}
                        disabled={isLocked}
                        onClick={() => goToStep(item.step)}
                        className="flex w-full items-center gap-3 rounded-xl border border-brand-border bg-white p-4 text-left shadow-sm disabled:cursor-default"
                      >
                        <div className={cn("h-10 w-10 rounded-full border flex items-center justify-center", iconStyle)}>
                          <Icon className="h-5 w-5" />
                        </div>
                        <div className="flex-1">
                          <p className={cn("text-sm font-semibold", labelStyle)}>{item.label}</p>
                          {item.helper && <p className={cn("text-xs", helperStyle)}>{item.helper}</p>}
                        </div>
                      </button>
                    );
                  })}

                  <Dialog>
                    <DialogTrigger asChild>
                      <button
                        type="button"
                        className="flex w-full items-center justify-between rounded-xl border border-brand-border bg-white p-4 text-left text-sm font-medium text-brand-ink shadow-sm"
                      >
                        Documents required for registration
                        <ChevronRight className="h-4 w-4 text-brand-ink/70" />
                      </button>
                    </DialogTrigger>
                    <DialogContent className="rounded-2xl border border-brand-border bg-white p-5">
                      <DialogHeader>
                        <DialogTitle className="text-sm font-semibold text-brand-ink">
                          Please be ready with the following for a smooth registration
                        </DialogTitle>
                      </DialogHeader>
                      <div className="mt-4 space-y-3 text-sm text-brand-ink">
                        {/* This list must name only what the form actually takes
                            (step 7, and step 8 for the product). Since 2026-10-02
                            it is the Seller Registration FAQ's list. */}
                        {(india ? [
                          "PAN card",
                          "GST certificate and GSTIN, if registered for GST",
                          "Business registration: Udyam (MSME), incorporation certificate, shop licence or partnership deed",
                          "Masked Aadhaar of the owner",
                          "A product catalogue (PDF, Excel or images), or your first product",
                          "Primary information",
                        ] : [
                          "Your business's registration certificate and its number",
                          "Your business tax ID, if it has one (EIN, VAT number, TRN or similar)",
                          "The owner's passport or national ID card",
                          "A product catalogue (PDF, Excel or images), or your first product",
                          "Primary information",
                        ]).map((item) => (
                          <div key={item} className="flex items-center gap-2">
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-success">
                              <Check className="h-3 w-3 text-white" />
                            </span>
                            <span>{item}</span>
                          </div>
                        ))}
                      </div>
                      <DialogClose asChild>
                        <Button className="mt-5 w-full rounded-full bg-brand-vendor text-white">Okay</Button>
                      </DialogClose>
                    </DialogContent>
                  </Dialog>
                </div>

                <Button onClick={goNext} className="w-full rounded-full bg-brand-vendor text-white font-semibold hover:bg-brand-vendor-deep">
                  {businessInfoComplete ? "Continue" : "Start registration"}
                </Button>
              </div>
            )}

            {/* STEP 2 */}
            {currentStep === 2 && (
              <div className="space-y-6">
                <h1 className="text-2xl font-bold text-brand-ink">Business Details</h1>

                {/* The country decides the address and the documents the form asks for (2026-11-13). Sellers outside
                    India can register only while the overseas_seller_registration switch allows the account. */}
                <div className="space-y-2">
                  <Label htmlFor="registered-country" className="text-sm font-medium text-brand-ink">Registered country*</Label>
                  <select
                    id="registered-country"
                    value={country}
                    onChange={(e) => { setCountry(e.target.value); setMobile(""); setPrimaryContact(""); setState(""); setPincode(""); }}
                    className="flex h-10 w-full rounded-xl border border-brand-border bg-background px-3 text-sm focus-visible:outline-none focus-visible:border-brand-vendor focus-visible:ring-1 focus-visible:ring-brand-vendor"
                  >
                    {(overseasOn ? COUNTRIES : COUNTRIES.filter((c) => c.code === "IN")).map((c) => (
                      <option key={c.code} value={c.code} data-no-translate>{c.name}</option>
                    ))}
                  </select>
                  {!overseasOn && (
                    <p className="text-xs text-brand-ink/70">Registration is open to businesses in India.</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label className="text-sm font-medium text-brand-ink">Business name*</Label>
                  <p className="text-xs text-brand-ink/70">Customers will see this name on Cosora</p>
                  <Input
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="Business name"
                    maxLength={120}
                    className="rounded-xl border-brand-border focus-visible:border-brand-vendor focus-visible:ring-brand-vendor"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="mobile" className="text-sm font-medium text-brand-ink">Mobile number*</Label>
                  <div className="flex items-center gap-2">
                    {india && (
                      <span className="flex h-11 items-center rounded-xl border border-brand-border px-3 text-sm text-brand-ink">🇮🇳 +91</span>
                    )}
                    {/* Every other country shows its own code the same way (2026-12-08); the seller types only the
                        number, and a number pasted with its code loses the code. */}
                    {dial && (
                      <span data-no-translate className="flex h-11 shrink-0 items-center rounded-xl border border-brand-border px-3 text-sm text-brand-ink">{flagFor(country)} +{dial}</span>
                    )}
                    {/* No maxLength: it cut a pasted number BEFORE the digits were cleaned, so "+91 98765 43210"
                        became 9198765. The digits are cleaned first, then capped. */}
                    <Input
                      id="mobile"
                      value={mobile}
                      onChange={(e) => {
                        if (dial) { setMobile(nationalNumberInput(e.target.value, dial)); return; }
                        if (!india) { setMobile(e.target.value.replace(/[^\d+\s()-]/g, "").slice(0, 22)); return; }
                        let d = e.target.value.replace(/\D/g, "");
                        if (d.length > 10 && d.startsWith("91")) d = d.slice(2);
                        else if (d.length > 10 && d.startsWith("0")) d = d.slice(1);
                        setMobile(d.slice(0, 10));
                      }}
                      placeholder={india || dial ? "Mobile number" : "+971 50 123 4567"}
                      className="h-11 flex-1 rounded-xl border-brand-border focus-visible:border-brand-vendor focus-visible:ring-brand-vendor"
                      inputMode={india ? "numeric" : "tel"}
                    />
                  </div>
                  <p className="text-xs text-brand-ink/70">
                    {india || dial ? "Cosora reaches you on this number." : "Include your country code, for example +971 50 123 4567."}
                  </p>
                  {mobile.trim() !== "" && mobileE164 === null && (
                    <p className="text-xs text-brand-vendor">
                      {india
                        ? "Enter all 10 digits of your mobile number."
                        : dial
                          ? "Enter your whole mobile number. The country code is added for you."
                          : "Enter the whole number, starting with + and your country code."}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label className="text-sm font-medium text-brand-ink">Business phone number*</Label>
                  <p className="text-xs text-brand-ink/70">Buyers who tap Call on your store reach this number. A landline with its STD code is fine.</p>
                  <div className="flex items-center gap-2">
                    <Checkbox id="same" checked={sameContact} onCheckedChange={(v) => setSameContact(!!v)} />
                    <Label htmlFor="same" className="cursor-pointer text-sm text-brand-ink">Business number is the same as my mobile</Label>
                  </div>
                  {!sameContact && (
                    <>
                      <div className="flex items-center gap-2">
                        {dial && (
                          <span data-no-translate className="flex h-10 shrink-0 items-center rounded-xl border border-brand-border px-3 text-sm text-brand-ink">{flagFor(country)} +{dial}</span>
                        )}
                        <Input
                          value={primaryContact}
                          onChange={(e) => setPrimaryContact(dial ? nationalNumberInput(e.target.value, dial) : e.target.value.replace(/[^\d+\s()-]/g, "").slice(0, 22))}
                          placeholder="Business phone number"
                          className="flex-1 rounded-xl border-brand-border focus-visible:border-brand-vendor focus-visible:ring-brand-vendor"
                          inputMode="tel"
                        />
                      </div>
                      {primaryContact.trim() !== "" && businessPhoneE164 === null && (
                        <p className="text-xs text-brand-vendor">
                          {india
                            ? "Enter a 10-digit number, or a landline with its STD code (for example 0261 2345678)."
                            : dial
                              ? "Enter the whole number, with its area code. The country code is added for you."
                              : "Enter the whole number, starting with + and the country code."}
                        </p>
                      )}
                    </>
                  )}
                </div>

                <div className="space-y-3 rounded-2xl border border-brand-border p-3">
                  <div className="flex items-start gap-2">
                    <Checkbox id="wa" checked={whatsappOptIn} onCheckedChange={(v) => setWhatsappOptIn(!!v)} className="mt-0.5" />
                    <Label htmlFor="wa" className="cursor-pointer text-sm text-brand-ink">Buyers can WhatsApp me on my mobile</Label>
                  </div>
                  {/* Cosora's own messages need a recorded opt-in: never pre-ticked (set_contact_consent). */}
                  <div className="flex items-start gap-2">
                    <Checkbox id="wa-updates" checked={whatsappUpdates} onCheckedChange={(v) => setWhatsappUpdates(!!v)} className="mt-0.5" />
                    <Label htmlFor="wa-updates" className="cursor-pointer text-sm text-brand-ink">Send me Cosora updates on WhatsApp</Label>
                  </div>
                  <MarketingOptIn value={offers} onChange={setOffers} idPrefix="seller-offers" className="border-t border-brand-border pt-3" />
                </div>

                <div className="space-y-2">
                  <Label className="text-sm font-medium text-brand-ink">Website</Label>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setHasWebsite(true)}
                      className={cn(
                        "rounded-full border px-4 py-1.5 text-sm",
                        hasWebsite ? "border-brand-vendor text-brand-vendor" : "border-brand-border text-brand-ink",
                      )}
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      onClick={() => setHasWebsite(false)}
                      className={cn(
                        "rounded-full border px-4 py-1.5 text-sm",
                        !hasWebsite ? "border-brand-vendor text-brand-vendor" : "border-brand-border text-brand-ink",
                      )}
                    >
                      None
                    </button>
                  </div>
                  {hasWebsite && (
                    <>
                      <Input
                        value={websiteUrl}
                        onChange={(e) => setWebsiteUrl(e.target.value)}
                        placeholder="https://yourwebsite.com"
                        maxLength={200}
                        className="rounded-xl border-brand-border focus-visible:border-brand-vendor focus-visible:ring-brand-vendor"
                      />
                      {websiteInvalid && (
                        <p className="text-xs text-brand-vendor">Enter your website's address, like yourbusiness.com, or choose None.</p>
                      )}
                    </>
                  )}
                </div>

                <Button
                  onClick={goNext}
                  disabled={!canContinueStep2}
                  className="w-full rounded-full bg-brand-vendor text-white font-semibold hover:bg-brand-vendor-deep disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Next
                </Button>
              </div>
            )}

            {/* STEP 3 */}
            {currentStep === 3 && (
              <div className="space-y-6">
                <h1 className="text-2xl font-bold text-brand-ink">Business Address</h1>

                <div className="space-y-3">
                  {/* The search box that stood here searched nothing; the map follows the address typed below. */}
                  <div className="relative overflow-hidden rounded-2xl border border-brand-border">
                    {/* Follows what the vendor has actually typed. It was
                        hardcoded to `q=Delhi%20NCR`, so a Surat mill filling in
                        this form was shown a map of Delhi — the same invented
                        content removed everywhere else, in the step that
                        collects the address. No city yet, no map. */}
                    {mapQuery ? (
                      <iframe
                        title="Business location"
                        className="h-56 w-full"
                        src={`https://maps.google.com/maps?q=${encodeURIComponent(mapQuery)}&t=&z=${gpsPoint ? 17 : 13}&ie=UTF8&iwloc=&output=embed`}
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-56 w-full flex-col items-center justify-center gap-2 bg-[#f5f5f5] px-6 text-center">
                        <MapPin className="h-6 w-6 text-brand-border" />
                        <p className="text-xs text-brand-ink/60">
                          Enter your city or pincode below and the map will find you.
                        </p>
                      </div>
                    )}
                    {/* Only over a map: over the empty box it sat on top of its own words (vendor check 2026-12-23). */}
                    {mapQuery && (
                      <div className="pointer-events-none absolute inset-0">
                        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
                          <div className="mb-2 rounded-full bg-white px-3 py-1 text-xs font-medium text-brand-ink shadow">
                            {gpsPoint ? "Where you are now" : "Your business area, from the address below"}
                          </div>
                          <div className="flex items-center justify-center">
                            <div className="h-10 w-10 rounded-full bg-brand-vendor/15 flex items-center justify-center">
                              <MapPin className="h-6 w-6 text-brand-vendor" />
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={handleUseCurrentLocation}
                      disabled={locLoading}
                      className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-medium text-brand-ink shadow disabled:opacity-70"
                    >
                      <MapPin className="h-4 w-4 text-brand-vendor" />
                      {locLoading ? "Locating…" : "Use current location"}
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl border border-brand-border bg-white p-4 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-brand-ink">Complete business address</h3>
                    <button
                      type="button"
                      aria-label="Clear the address"
                      className="text-brand-ink/70"
                      onClick={() => {
                        setBuilding(""); setArea(""); setLandmark(""); setCity(""); setState(""); setPincode("");
                        setGpsPoint(null);
                      }}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="onboarding-building" className="text-sm font-medium text-brand-ink">Shop no. / building no. (optional)</Label>
                    <Input
                      id="onboarding-building"
                      value={building}
                      onChange={(e) => setBuilding(e.target.value)}
                      placeholder="Shop no. / building no. (optional)"
                      className="rounded-xl border-brand-border focus-visible:border-brand-vendor focus-visible:ring-brand-vendor"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="onboarding-floor" className="text-sm font-medium text-brand-ink">Floor / tower (optional)</Label>
                    <Input
                      id="onboarding-floor"
                      value={floor}
                      onChange={(e) => setFloor(e.target.value)}
                      placeholder="Floor / tower (optional)"
                      className="rounded-xl border-brand-border focus-visible:border-brand-vendor focus-visible:ring-brand-vendor"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="onboarding-area" className="text-sm font-medium text-brand-ink">Area / Sector / Locality*</Label>
                    <Input
                      id="onboarding-area"
                      value={area}
                      onChange={(e) => { setArea(e.target.value); setGpsPoint(null); }}
                      placeholder="Area / Sector / Locality*"
                      className="rounded-xl border-brand-border focus-visible:border-brand-vendor focus-visible:ring-brand-vendor"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="onboarding-city" className="text-sm font-medium text-brand-ink">City*</Label>
                      <Input
                        id="onboarding-city"
                        value={city}
                        onChange={(e) => { setCity(e.target.value); setGpsPoint(null); }}
                        placeholder="City"
                        className="rounded-xl border-brand-border focus-visible:border-brand-vendor focus-visible:ring-brand-vendor"
                      />
                    </div>
                    {india ? (
                      <div className="space-y-1">
                        <Label htmlFor="onboarding-state" className="text-sm font-medium text-brand-ink">State*</Label>
                        {/* One list for every state field (Ranking F2): a state is picked, never typed. */}
                        <StateSelect
                          id="onboarding-state"
                          value={state}
                          onChange={(v) => { setState(v); }}
                          className="flex h-10 w-full rounded-xl border border-brand-border bg-background px-3 text-sm focus-visible:outline-none focus-visible:border-brand-vendor focus-visible:ring-1 focus-visible:ring-brand-vendor"
                        />
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <Label htmlFor="onboarding-region" className="text-sm font-medium text-brand-ink">State or region</Label>
                        <Input
                          id="onboarding-region"
                          value={state}
                          onChange={(e) => { setState(e.target.value.slice(0, 80)); }}
                          placeholder="State, province or region"
                          className="rounded-xl border-brand-border focus-visible:border-brand-vendor focus-visible:ring-brand-vendor"
                        />
                      </div>
                    )}
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="onboarding-pincode" className="text-sm font-medium text-brand-ink">{india ? "Pincode*" : "Postal code*"}</Label>
                    <Input
                      id="onboarding-pincode"
                      value={pincode}
                      onChange={(e) => {
                        const next = india ? e.target.value.replace(/\D/g, "").slice(0, 6) : e.target.value.slice(0, 10);
                        setPincode(next);
                        if (india) onPincode(next);
                        setGpsPoint(null);
                      }}
                      placeholder={india ? "6-digit pincode" : "Postal code"}
                      inputMode={india ? "numeric" : "text"}
                      className="rounded-xl border-brand-border focus-visible:border-brand-vendor focus-visible:ring-brand-vendor"
                    />
                    {pincode.length > 0 && !pincodeValid && (
                      <p className="text-xs text-red-600">{india ? "Enter all 6 digits of your pincode." : "Enter your postal code (letters, digits, spaces or dashes)."}</p>
                    )}
                    {india && filledByPincode && <PincodeStateNote />}
                  </div>
                  <div className="space-y-1">
                    <Label className="text-sm font-medium text-brand-ink">Add any nearby landmark (optional)</Label>
                    <Input
                      value={landmark}
                      onChange={(e) => setLandmark(e.target.value)}
                      placeholder="Add any nearby landmark (optional)"
                      className="rounded-xl border-brand-border focus-visible:border-brand-vendor focus-visible:ring-brand-vendor"
                    />
                  </div>
                  <p className="text-xs text-brand-vendor">
                    Please ensure that this address is the same as mentioned on your licence
                  </p>
                  {/* One button (Mitra, 2026-12-09): it checks the address, keeps it and moves on. It was "Add business address",
                      then "Save business address". */}
                  <Button
                    type="button"
                    onClick={() => {
                      if (!canAddAddress) return;
                      goNext();
                    }}
                    disabled={!canAddAddress}
                    className="w-full rounded-full bg-brand-vendor text-white font-semibold hover:bg-brand-vendor-deep disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Save business address
                  </Button>
                  {gpsPoint && (
                    <p className="text-[11px] text-brand-ink/60" data-no-translate>
                      Address lookup © OpenStreetMap contributors
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* STEP 4 */}
            {currentStep === 4 && !ownerSuccess && (
              <div className="space-y-6">
                <div>
                  <h1 className="text-2xl font-bold text-brand-ink">Owner details</h1>
                  <p className="mt-1 text-xs text-brand-ink/70">
                    Cosora will use these details for all business communications and updates
                  </p>
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-brand-ink">Full name*</Label>
                  <Input
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="Full name"
                    maxLength={120}
                    className="rounded-xl border-brand-border focus-visible:border-brand-vendor focus-visible:ring-brand-vendor"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-brand-ink">Email address*</Label>
                  <EmailVerify email={ownerEmail}>
                    <Input
                      type="email"
                      value={ownerEmail}
                      onChange={(e) => setOwnerEmail(e.target.value)}
                      placeholder="name@company.com"
                      maxLength={254}
                      aria-invalid={ownerEmailInvalid}
                      className={cn(
                        "rounded-xl border-brand-border focus-visible:border-brand-vendor focus-visible:ring-brand-vendor",
                        ownerEmailInvalid && "border-brand-vendor",
                      )}
                    />
                  </EmailVerify>
                  {ownerEmailInvalid && (
                    <p className="text-xs text-brand-vendor">Enter a working email address, like name@business.com.</p>
                  )}
                </div>
                <Button
                  onClick={goNext}
                  disabled={!canSaveOwner}
                  className="w-full rounded-full bg-brand-vendor text-white font-semibold hover:bg-brand-vendor-deep disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Save
                </Button>
              </div>
            )}

            {/* STEP 5 — BUSINESS CATEGORY
                Writes vendor_profiles.category. Without it a finished vendor
                is invisible to every category search on the platform, which is
                why this step exists at all: the column was only reachable from
                /business-profile, after registration, if the vendor happened to
                find it. Same component as /business-profile — one picker, one
                list of categories, no drift. */}
            {currentStep === 5 && (
              <div className="space-y-6">
                {/* The header already shows the seller logo; a second one here said For Sellers twice (vendor check 2026-12-23). */}

                <div className="space-y-2">
                  <h1 className="text-2xl font-bold text-brand-ink">What kind of business are you?</h1>
                </div>

                {/* Ranking F2's type and capabilities: the storefront's "Business Type" reads the type, and ranking
                    will. States served and monthly capacity are added on Business Profile. */}
                <div className="space-y-2">
                  <p id="business-type" className="text-sm font-medium text-brand-ink">Business type*</p>
                  <p className="text-xs text-brand-ink/70">Pick every one that fits. The first you pick is shown first on your store.</p>
                  <div role="group" aria-labelledby="business-type" className="flex flex-wrap gap-2">
                    {PRIMARY_TYPES.map((t) => {
                      const on = businessTypes.includes(t.value);
                      return (
                        <button
                          key={t.value}
                          type="button"
                          aria-pressed={on}
                          onClick={() => toggleChip(t.value, businessTypes, setBusinessTypes)}
                          className={cn(
                            "rounded-full border px-3 py-1.5 text-sm",
                            on ? "border-brand-vendor bg-brand-vendor text-white" : "border-brand-border bg-white text-brand-ink",
                          )}
                        >
                          {t.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-sm font-medium text-brand-ink">What you offer (optional)</p>
                  <div className="flex flex-wrap gap-2">
                    {CAPABILITIES.map((c) => {
                      const on = capabilities.includes(c.value);
                      return (
                        <button
                          key={c.value}
                          type="button"
                          aria-pressed={on}
                          onClick={() => toggleChip(c.value, capabilities, setCapabilities)}
                          className={cn(
                            "rounded-full border px-3 py-1.5 text-sm",
                            on ? "border-brand-vendor bg-brand-vendor text-white" : "border-brand-border bg-white text-brand-ink",
                          )}
                        >
                          {c.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {businessCategories.length === 0 && (
                  <SkipStepCard
                    title="Categories can wait"
                    text={canSkipCategories
                      ? "Skip them now and add them later from Business Profile."
                      : "Choose your business type above first. Then you can skip the categories."}
                    onSkip={() => goToStep(6)}
                    disabled={!canSkipCategories}
                  />
                )}

                <div className="space-y-1">
                  <p className="text-sm font-medium text-brand-ink">Business categories (optional)</p>
                  <p className="text-sm font-normal text-brand-ink/80">
                    Buyers see these on your storefront. Pick every one that describes what you make, trade or provide.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setCategoriesModalOpen(true)}
                  className="w-full rounded-2xl border-2 border-dashed border-brand-border bg-[#f5f5f5] px-4 py-10 text-center"
                >
                  <Tag className="mx-auto h-10 w-10 text-brand-vendor" />
                  <p className="mt-3 font-semibold text-brand-vendor">
                    {businessCategories.length > 0 ? "Edit business categories" : "Add business categories"}
                  </p>
                  <p className="mt-1 text-xs text-brand-ink/70">Manufacturer, wholesaler, retailer, services and more</p>
                </button>

                {businessCategories.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-bold uppercase tracking-wide text-brand-ink/70">
                      Selected ({businessCategories.length})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {businessCategories.map((cat) => (
                        <span key={cat} className="flex items-center gap-1.5 rounded-full bg-brand-vendor px-3 py-1.5 text-xs font-medium text-white">
                          {cat}
                          <button
                            type="button"
                            aria-label={`Remove ${cat}`}
                            onClick={() => setBusinessCategories((prev) => prev.filter((c) => c !== cat))}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <Button
                  onClick={() => goToStep(6)}
                  disabled={!canContinueCategories}
                  className="w-full rounded-full bg-brand-vendor text-white font-semibold hover:bg-brand-vendor-deep disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Next
                </Button>
                {/* Mitra, 2026-12-09: categories can wait; Business Profile asks for them later. */}
                {businessCategories.length === 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => goToStep(6)}
                    disabled={!canSkipCategories}
                    className={cn(SKIP_BUTTON, "disabled:cursor-not-allowed disabled:opacity-50")}
                  >
                    Skip categories for now
                  </Button>
                )}
                {businessCategories.length === 0 && !canSkipCategories && (
                  <p className="text-xs text-brand-ink/70">Choose your business type first.</p>
                )}

                <AddBusinessCategoriesModal
                  isOpen={categoriesModalOpen}
                  onClose={() => setCategoriesModalOpen(false)}
                  categories={businessCategories}
                  onCategoriesChange={setBusinessCategories}
                />
              </div>
            )}

            {/* STEP 6 — BUSINESS IMAGES */}
            {currentStep === 6 && (
              <div className="space-y-6">
                {/* The header already shows the seller logo; a second one here said For Sellers twice (vendor check 2026-12-23). */}

                <div className="space-y-2">
                  <h1 className="text-2xl font-bold text-brand-ink">Add business images</h1>
                  <p className="text-sm font-normal text-brand-ink">
                    Add an entrance image of your business along with interior images, for your Cosora page.
                  </p>
                </div>

                {businessImages.length === 0 && (
                  <SkipStepCard
                    title="No photos ready? Skip this step"
                    text="You can add them later from Business Profile."
                    onSkip={() => goToStep(7)}
                  />
                )}

                <button
                  type="button"
                  className="w-full rounded-2xl border-2 border-dashed border-brand-border bg-[#f5f5f5] px-4 py-10 text-center"
                  onClick={() => setBusinessImagePickerOpen(true)}
                >
                  <UploadIcon className="mx-auto h-10 w-10 text-brand-vendor" />
                  <p className="mt-3 font-semibold text-brand-vendor">Add business images</p>
                  <p className="mt-1 text-xs text-brand-ink/70">JPEG, PNG or WebP, up to 12 photos. Large photos are made smaller for you.</p>
                </button>

                <Dialog open={businessImagePickerOpen} onOpenChange={setBusinessImagePickerOpen}>
                  <DialogContent className="rounded-2xl border border-brand-border bg-white p-5">
                    <DialogHeader>
                      <DialogTitle className="text-base font-semibold text-brand-ink">Select images</DialogTitle>
                    </DialogHeader>
                    <div className="mt-4 grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        className="flex h-24 flex-col items-center justify-center rounded-xl bg-[#f5f5f5] text-brand-ink"
                        onClick={() => businessCameraInputRef.current?.click()}
                      >
                        <UploadIcon className="h-6 w-6 text-brand-vendor" />
                        <span className="mt-2 text-sm font-medium">Camera</span>
                      </button>
                      <button
                        type="button"
                        className="flex h-24 flex-col items-center justify-center rounded-xl bg-[#f5f5f5] text-brand-ink"
                        onClick={() => businessImageInputRef.current?.click()}
                      >
                        <UploadIcon className="h-6 w-6 text-brand-vendor" />
                        <span className="mt-2 text-sm font-medium">Browse</span>
                      </button>
                    </div>
                    {/* The nine grey squares that used to sit here were a
                        drawing of a device photo gallery — not a picker, not
                        clickable, not the vendor's photos. Removed: the two
                        buttons above open the real file picker. */}
                    <Button className="mt-4 w-full rounded-full bg-brand-vendor text-white font-semibold" onClick={() => setBusinessImagePickerOpen(false)}>
                      Done
                    </Button>
                  </DialogContent>
                </Dialog>

                <Dialog open={businessImageGuidelinesOpen} onOpenChange={setBusinessImageGuidelinesOpen}>
                  <DialogContent className="rounded-2xl border border-brand-border bg-white p-5">
                    <DialogHeader>
                      <DialogTitle className="text-base font-semibold text-brand-ink">Image upload guidelines</DialogTitle>
                    </DialogHeader>
                    <div className="mt-4 space-y-3">
                      {[
                        {
                          text: "A clear entrance image of your business is required, showing only your business.",
                          type: "check",
                        },
                        {
                          text: "The entrance image should not show a closed shutter; otherwise, it will be rejected.",
                          type: "cross",
                        },
                        {
                          text: "Submit clear HD photos of your business interiors. Ensure they are authentic and not stock images.",
                          type: "check",
                        },
                        {
                          text: "Blurry, clipped, low-quality photos, or those with human elements will be rejected.",
                          type: "cross",
                        },
                      ].map((item) => (
                        <div key={item.text} className="grid grid-cols-[88px_1fr] gap-3 rounded-xl border border-brand-border p-2">
                          <div className="relative h-20 overflow-hidden rounded-lg bg-gradient-to-br from-[#dbeafe] to-[#f5f5f5]">
                            <div className={cn("absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full", item.type === "check" ? "bg-brand-success" : "bg-brand-vendor") }>
                              {item.type === "check" ? <Check className="h-3.5 w-3.5 text-white" /> : <X className="h-3.5 w-3.5 text-white" />}
                            </div>
                          </div>
                          <p className="text-sm text-brand-ink">{item.text}</p>
                        </div>
                      ))}
                    </div>
                    <Button
                      className="mt-4 w-full rounded-full bg-brand-vendor text-white font-semibold"
                      onClick={() => {
                        setBusinessImageGuidelinesOpen(false);
                        setBusinessImagePickerOpen(true);
                      }}
                    >
                      Upload now
                    </Button>
                  </DialogContent>
                </Dialog>

                <button
                  type="button"
                  className="text-sm text-brand-vendor underline"
                  onClick={() => setBusinessImageGuidelinesOpen(true)}
                >
                  Guidelines to upload business images
                </button>

                {businessImages.length > 0 && (
                  <div className="grid grid-cols-3 gap-2">
                    {businessImages.map((img, i) => (
                      <div key={img.preview} className="relative aspect-square overflow-hidden rounded-xl border border-brand-border">
                        <img src={img.preview} alt={`Business photo ${i + 1}`} className="h-full w-full object-cover" />
                        <button
                          type="button"
                          className="absolute right-1 top-1 rounded-full bg-white p-1 shadow"
                          aria-label="Remove photo"
                          onClick={() => dropHeld(setBusinessImages, img.preview)}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <p className="text-xs text-brand-ink/70">
                  Photos upload when you submit. Cosora's team checks them before buyers see them on your store.
                </p>

                <Button
                  onClick={() => goToStep(7)}
                  disabled={!canUploadBusinessImages}
                  className="w-full rounded-full bg-brand-vendor text-white font-semibold hover:bg-brand-vendor-deep disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Next
                </Button>
                {/* Mitra, 2026-12-17: the business photos can wait; Business Profile takes them later. */}
                {businessImages.length === 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => goToStep(7)}
                    className={SKIP_BUTTON}
                  >
                    Skip photos for now
                  </Button>
                )}

                <input
                  ref={businessImageInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  className="hidden"
                  aria-label="Business images"
                  onChange={handleBusinessImageFiles}
                />
                {/* A phone opens its camera for this one; a computer opens the file picker. */}
                <input
                  ref={businessCameraInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  className="hidden"
                  aria-label="Take a business photo"
                  onChange={handleBusinessImageFiles}
                />
              </div>
            )}

            {/* STEP 7 — BUSINESS DOCUMENTS */}
            {currentStep === 7 && !documentsSuccess && (
              <div className="space-y-6 pb-14">
                <div className="flex items-center justify-between">
                  <div className="h-8 w-8" />
                  <h1 className="text-2xl font-bold text-brand-ink">Business documents</h1>
                  <span className="rounded-full bg-[#f5f5f5] px-3 py-1 text-sm text-brand-ink">{india ? "India" : "Outside India"}</span>
                </div>

                <SkipStepCard
                  title="Documents not with you? Skip this step"
                  text={india
                    ? "You can register now and upload them later from KYC. Seller Home reminds you until they're in."
                    : "You can send your registration now and upload them later from KYC. Cosora approves it once they're in and checked."}
                  onSkip={() => setSkipAsk(true)}
                />

                {india ? (<>
                <div>
                  <h3 className="text-lg font-semibold text-brand-ink">PAN details</h3>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="pan-number" className="text-sm font-medium text-brand-ink">PAN number*</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="pan-number"
                      value={pan}
                      onChange={(e) => { setPan(e.target.value.toUpperCase()); setPanStatus("idle"); }}
                      placeholder="ABCDE1234F"
                      maxLength={10}
                      className={cn(
                        "h-11 rounded-xl border-brand-border focus-visible:border-brand-vendor focus-visible:ring-brand-vendor",
                        panStatus === "submitted" && "border-brand-vendor",
                        panStatus === "invalid" && "border-brand-vendor",
                      )}
                    />
                    {panStatus === "submitted" ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap text-sm font-medium text-brand-vendor">
                        <Check className="h-4 w-4" /> Format looks right
                      </span>
                    ) : panStatus === "invalid" ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap text-sm font-medium text-brand-vendor">
                        <AlertCircle className="h-4 w-4" /> Check the format
                      </span>
                    ) : (
                      <Button type="button" variant="outline" className="rounded-full border-brand-vendor text-brand-vendor" onClick={checkPanFormat}>
                        Check
                      </Button>
                    )}
                  </div>
                  {(panStatus === "invalid" || (panValue.length >= 10 && !panValid)) && (
                    <p className="text-xs text-brand-vendor">A PAN is 5 letters, 4 digits, then 1 letter — for example ABCDE1234F.</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="pan-full-name" className="text-sm font-medium text-brand-ink">Full name as per PAN*</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="pan-full-name"
                      value={panFullName}
                      onChange={(e) => setPanFullName(e.target.value)}
                      placeholder="Name exactly as printed on the PAN card"
                      className={cn(
                        "h-11 rounded-xl border-brand-border focus-visible:border-brand-vendor focus-visible:ring-brand-vendor",
                        panNameStatus === "invalid" && "border-brand-vendor",
                        panNameStatus === "submitted" && "border-brand-vendor",
                      )}
                    />
                    {panNameStatus === "invalid" ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap text-sm font-medium text-brand-vendor">
                        <AlertCircle className="h-4 w-4" /> Check the name
                      </span>
                    ) : panNameStatus === "submitted" ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap text-sm font-medium text-brand-vendor">
                        <Check className="h-4 w-4" /> Format looks right
                      </span>
                    ) : (
                      <Button type="button" variant="outline" className="rounded-full border-brand-vendor text-brand-vendor" onClick={checkPanName}>
                        Check
                      </Button>
                    )}
                  </div>
                  {panNameStatus === "invalid" && (
                    <p className="text-xs text-brand-vendor">Enter the name exactly as shown on your PAN card.</p>
                  )}
                </div>

                {/* Says out loud what actually happens to these documents.
                    The form previously rendered a green "Verified" tick from a
                    regex and a 1.2s timer, which is the app vouching for a
                    document nobody had looked at. */}
                <div className="flex items-start gap-2 rounded-2xl border border-brand-border bg-[#f5f5f5] p-3">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-vendor" />
                  <p className="text-xs leading-5 text-brand-ink">
                    Cosora checks the format here. A member of our team reviews your documents, usually within 3–5 days, and
                    each approved document shows as verified on your KYC page.
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="pan-address" className="text-sm font-medium text-brand-ink">Full address of your registered business*</Label>
                  <Input
                    id="pan-address"
                    value={panAddress}
                    onChange={(e) => setPanAddress(e.target.value)}
                    className="h-11 rounded-xl border-brand-border focus-visible:border-brand-vendor focus-visible:ring-brand-vendor"
                  />
                </div>

                <div className="space-y-3 rounded-2xl border border-brand-border p-4">
                  <button
                    type="button"
                    className="block w-full rounded-2xl border-2 border-dashed border-brand-border bg-[#f5f5f5] px-4 py-10 text-center disabled:opacity-60"
                    onClick={() => panDocumentInputRef.current?.click()}
                  >
                    <UploadIcon className="mx-auto h-10 w-10 text-brand-vendor" />
                    <p className="mt-3 font-semibold text-brand-vendor">
                      {panDocumentFile ? "Replace your PAN" : "Upload your PAN"}
                    </p>
                    <p className="mt-1 text-xs text-brand-ink/70">jpeg, png or pdf formats up to 5MB</p>
                  </button>
                  <button type="button" className="text-sm text-brand-vendor underline" onClick={() => setPanGuidelinesOpen(true)}>
                    Guidelines to upload PAN
                  </button>
                  {/* One document, one row. The old grid rendered every pick as
                      an <img> — which paints a broken-image glyph for the PDF
                      the copy above invites — and none of them were uploaded
                      anywhere, so vendor_documents.file_url was always null. */}
                  {panDocumentFile && (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-brand-border bg-white px-3 py-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-vendor/10">
                          <FileText className="h-4 w-4 text-brand-vendor" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-brand-ink">{panDocumentName || "PAN document"}</p>
                          <p className="text-[10px] text-brand-ink/60">Attached · uploaded when you submit</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label="Remove PAN document"
                        className="shrink-0 rounded-full p-1 text-brand-ink/60 hover:bg-[#f5f5f5]"
                        onClick={() => { setPanDocumentFile(null); setPanDocumentName(""); }}
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                  <Dialog open={panGuidelinesOpen} onOpenChange={setPanGuidelinesOpen}>
                    <DialogContent className="rounded-2xl border border-brand-border bg-white p-5">
                      <DialogHeader>
                        <DialogTitle className="text-base font-semibold text-brand-ink">Image upload guidelines</DialogTitle>
                      </DialogHeader>
                      <div className="mt-4 space-y-3">
                        {[
                          "Click a clear image. Make sure all details are visible.",
                          "Image should not be blurry",
                          "Image should not be zoomed in or cropped",
                        ].map((item, index) => (
                          <div key={item} className="grid grid-cols-[88px_1fr] gap-3 rounded-xl border border-brand-border p-2">
                            <div className="relative h-20 overflow-hidden rounded-lg bg-gradient-to-br from-[#dbeafe] to-[#f5f5f5]">
                              <div className={cn("absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full", index === 0 ? "bg-brand-success" : "bg-brand-vendor") }>
                                {index === 0 ? <Check className="h-3.5 w-3.5 text-white" /> : <X className="h-3.5 w-3.5 text-white" />}
                              </div>
                            </div>
                            <p className="text-sm text-brand-ink">{item}</p>
                          </div>
                        ))}
                      </div>
                      <Button
                        className="mt-4 w-full rounded-full bg-brand-vendor text-white font-semibold"
                        onClick={() => {
                          setPanGuidelinesOpen(false);
                          panDocumentInputRef.current?.click();
                        }}
                      >
                        Upload now
                      </Button>
                    </DialogContent>
                  </Dialog>
                </div>

                <div className="space-y-2">
                  <h4 className="text-sm font-semibold text-brand-ink">GST details (if applicable)</h4>
                  <p className="text-xs text-brand-ink/70">This should be linked to the PAN provided earlier for tax calculations</p>
                  <div className="flex items-center gap-4">
                    <Label className="flex items-center gap-2 text-sm font-medium text-brand-ink">
                      <input type="radio" name="gst" checked={hasGstin} onChange={() => setHasGstin(true)} /> Yes
                    </Label>
                    <Label className="flex items-center gap-2 text-sm font-medium text-brand-ink">
                      <input type="radio" name="gst" checked={!hasGstin} onChange={() => setHasGstin(false)} /> No
                    </Label>
                  </div>
                  {hasGstin && (
                    <>
                      <Input
                        value={gstin}
                        onChange={(e) => setGstin(e.target.value.toUpperCase())}
                        placeholder="GSTIN"
                        maxLength={15}
                        aria-invalid={gstinProblem !== null}
                        className={cn(
                          "h-11 rounded-xl border-brand-border focus-visible:border-brand-vendor focus-visible:ring-brand-vendor",
                          gstinProblem !== null && "border-red-500",
                        )}
                      />
                      {gstinProblem !== null && <p className="text-xs text-red-600">{gstinProblem}</p>}
                      <KycDocumentUpload
                        label="GST certificate"
                        attached={gstDocumentFile !== null}
                        name={gstDocumentName}
                        onPick={() => gstDocumentInputRef.current?.click()}
                        onRemove={() => { setGstDocumentFile(null); setGstDocumentName(""); }}
                      />
                    </>
                  )}
                </div>

                {/* Business registration (Seller Registration FAQ: "Business
                    registration (or MSME/Udyam)"). Every business has one of these;
                    a company's or LLP's is the certificate of incorporation, whose
                    number is the CIN or LLPIN. */}
                <div className="space-y-2">
                  <h4 className="text-sm font-semibold text-brand-ink">Business registration*</h4>
                  <p className="text-xs text-brand-ink/70">
                    Choose the one your business has. Proprietors usually have a Udyam (MSME) certificate or a shop licence.
                  </p>
                  <Select value={regKind} onValueChange={(v) => { setRegKind(v as BusinessRegistrationKind); setRegNumber(""); }}>
                    <SelectTrigger id="reg-kind" aria-label="Business registration" className="h-11 rounded-xl border-brand-border">
                      <SelectValue placeholder="Choose a registration" />
                    </SelectTrigger>
                    <SelectContent>
                      {BUSINESS_REGISTRATION_KINDS.map((k) => <SelectItem key={k.id} value={k.id}>{k.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  {regKindInfo && (
                    <>
                      <Label htmlFor="reg-number" className="text-xs font-medium text-brand-ink">{regKindInfo.numberLabel}</Label>
                      <Input
                        id="reg-number"
                        value={regNumber}
                        onChange={(e) => setRegNumber(e.target.value.toUpperCase())}
                        placeholder={regKindInfo.placeholder}
                        maxLength={60}
                        className={cn(
                          "h-11 rounded-xl border-brand-border focus-visible:border-brand-vendor focus-visible:ring-brand-vendor",
                          regNumber.trim() && !regNumberValid && "border-brand-vendor",
                        )}
                      />
                      {regNumber.trim() && !regNumberValid && regKindInfo.patternHint && (
                        <p className="text-xs text-brand-vendor">{regKindInfo.patternHint}</p>
                      )}
                      <KycDocumentUpload
                        label="registration certificate"
                        attached={regDocumentFile !== null}
                        name={regDocumentName}
                        onPick={() => regDocumentInputRef.current?.click()}
                        onRemove={() => { setRegDocumentFile(null); setRegDocumentName(""); }}
                      />
                    </>
                  )}
                </div>

                {/* The owner's Aadhaar, MASKED only (Seller Registration FAQ:
                    "Aadhar card"). The number is never asked for or kept; see
                    submit_vendor_registration(). */}
                <div className="space-y-2">
                  <h4 className="text-sm font-semibold text-brand-ink">Masked Aadhaar of the owner*</h4>
                  <p className="text-xs text-brand-ink/70">
                    Upload a masked Aadhaar, where only the last 4 digits show. You can download one from myAadhaar
                    (uidai.gov.in). Don't upload a copy with all 12 digits.
                  </p>
                  <KycDocumentUpload
                    label="masked Aadhaar"
                    attached={aadhaarFile !== null}
                    name={aadhaarFileName}
                    onPick={() => aadhaarInputRef.current?.click()}
                    onRemove={() => { setAadhaarFile(null); setAadhaarFileName(""); }}
                  />
                  <Label className="flex items-start gap-2 text-xs font-normal leading-5 text-brand-ink">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={aadhaarConsent}
                      onChange={(e) => setAadhaarConsent(e.target.checked)}
                    />
                    <span>
                      I agree to share my masked Aadhaar with Cosora to verify who runs this business. It is stored
                      privately, only Cosora's team can open it, and it is deleted if I delete my account.
                    </span>
                  </Label>
                </div>

                </>) : (
                  /* Sellers outside India (2026-11-13): their country's documents, and Cosora approves the registration. */
                  <div className="space-y-5">
                    <div className="space-y-1">
                      <h3 className="text-lg font-semibold text-brand-ink">Business registration*</h3>
                      <p className="text-xs text-brand-ink/70">
                        The certificate your country issued when the business was registered: a trade licence, a company
                        registration or similar.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="os-reg-number" className="text-sm font-medium text-brand-ink">Registration number*</Label>
                      <Input
                        id="os-reg-number"
                        value={osRegNumber}
                        onChange={(e) => setOsRegNumber(e.target.value.toUpperCase())}
                        maxLength={60}
                        className="h-11 rounded-xl border-brand-border focus-visible:border-brand-vendor focus-visible:ring-brand-vendor"
                      />
                    </div>
                    <KycDocumentUpload
                      label="registration certificate"
                      attached={osRegFile !== null}
                      name={osRegFile?.name ?? ""}
                      onPick={() => osRegInputRef.current?.click()}
                      onRemove={() => setOsRegFile(null)}
                    />

                    <div className="space-y-2">
                      <h4 className="text-sm font-semibold text-brand-ink">Tax registration (if your business has one)</h4>
                      <p className="text-xs text-brand-ink/70">For example an EIN, a VAT number or a TRN.</p>
                      <div className="flex items-center gap-4">
                        <Label className="flex items-center gap-2 text-sm font-medium text-brand-ink">
                          <input type="radio" name="tax" checked={osHasTax} onChange={() => setOsHasTax(true)} /> Yes
                        </Label>
                        <Label className="flex items-center gap-2 text-sm font-medium text-brand-ink">
                          <input type="radio" name="tax" checked={!osHasTax} onChange={() => setOsHasTax(false)} /> No
                        </Label>
                      </div>
                      {osHasTax && (
                        <>
                          <Input
                            id="os-tax-number"
                            value={osTaxNumber}
                            onChange={(e) => setOsTaxNumber(e.target.value.toUpperCase())}
                            placeholder="Tax ID"
                            maxLength={40}
                            className="h-11 rounded-xl border-brand-border focus-visible:border-brand-vendor focus-visible:ring-brand-vendor"
                          />
                          <KycDocumentUpload
                            label="tax registration"
                            attached={osTaxFile !== null}
                            name={osTaxFile?.name ?? ""}
                            onPick={() => osTaxInputRef.current?.click()}
                            onRemove={() => setOsTaxFile(null)}
                          />
                        </>
                      )}
                    </div>

                    <div className="space-y-2">
                      <h4 className="text-sm font-semibold text-brand-ink">Owner's photo ID*</h4>
                      <select
                        id="os-id-kind"
                        aria-label="Kind of photo ID"
                        value={osIdKind}
                        onChange={(e) => setOsIdKind(e.target.value as OwnerIdKind)}
                        className="flex h-10 w-full rounded-xl border border-brand-border bg-background px-3 text-sm"
                      >
                        <option value="passport">Passport</option>
                        <option value="national_id">National ID card</option>
                      </select>
                      <KycDocumentUpload
                        label="owner's ID"
                        attached={osIdFile !== null}
                        name={osIdFile?.name ?? ""}
                        onPick={() => osIdInputRef.current?.click()}
                        onRemove={() => setOsIdFile(null)}
                      />
                    </div>

                    <div className="flex items-start gap-2 rounded-2xl border border-brand-border bg-[#f5f5f5] p-3">
                      <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-vendor" />
                      <p className="text-xs leading-5 text-brand-ink">
                        Cosora's team checks these documents and approves your registration, usually within 3–5 days.
                        You can look around your seller pages meanwhile; listings open once you're approved.
                      </p>
                    </div>

                    <input ref={osRegInputRef} type="file" accept="image/jpeg,image/png,application/pdf" className="hidden"
                      aria-label="Registration certificate file" onChange={handleOsRegFile} />
                    <input ref={osTaxInputRef} type="file" accept="image/jpeg,image/png,application/pdf" className="hidden"
                      aria-label="Tax ID file" onChange={handleOsTaxFile} />
                    <input ref={osIdInputRef} type="file" accept="image/jpeg,image/png,application/pdf" className="hidden"
                      aria-label="Owner ID file" onChange={handleOsIdFile} />
                  </div>
                )}

                {/* The product catalogue, or a first product in the next step
                    (Andy, 2026-10-02: "instead of the catalog, they can also just
                    post 1 product"). */}
                <div className="space-y-2">
                  <h4 className="text-sm font-semibold text-brand-ink">Product catalogue</h4>
                  <p className="text-xs text-brand-ink/70">
                    {`A PDF, Excel or CSV file, or photos of your range, up to ${MAX_CATALOGUE_FILES} files. No catalogue? Add your first product in the next step instead.`}
                  </p>
                  <p className="text-xs text-brand-ink/70">
                    Your first PDF also goes on your store's catalogue section once Cosora has reviewed it (the Free plan
                    includes 1 PDF catalogue). The other files are kept for Cosora's team.
                  </p>
                  <button
                    type="button"
                    onClick={() => catalogueInputRef.current?.click()}
                    disabled={catalogueFiles.length >= MAX_CATALOGUE_FILES}
                    className="block w-full rounded-xl border-2 border-dashed border-brand-border bg-[#f5f5f5] px-4 py-5 text-center disabled:opacity-60"
                  >
                    <UploadIcon className="mx-auto h-6 w-6 text-brand-vendor" />
                    <p className="mt-2 text-sm font-semibold text-brand-vendor">Upload catalogue files</p>
                    <p className="mt-1 text-xs text-brand-ink/70">pdf, xlsx, csv up to 10MB · jpeg, png up to 5MB</p>
                  </button>
                  {catalogueFiles.map((f, i) => (
                    <div key={`${f.name}-${i}`} className="flex items-center justify-between gap-3 rounded-xl border border-brand-border bg-white px-3 py-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-vendor/10">
                          <FileText className="h-4 w-4 text-brand-vendor" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-brand-ink" data-no-translate>{f.name}</p>
                          <p className="text-[10px] text-brand-ink/60">Attached · uploaded when you submit</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove ${f.name}`}
                        className="shrink-0 rounded-full p-1 text-brand-ink/60 hover:bg-[#f5f5f5]"
                        onClick={() => setCatalogueFiles(catalogueFiles.filter((_, j) => j !== i))}
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>

                {docsProblem && <p className="text-xs font-medium text-red-600" role="status">{docsProblem}</p>}
                <Button
                  onClick={() => { setDocumentsSkipped(false); setDocumentsSuccess(true); }}
                  disabled={!canSubmitPanDocuments}
                  className="w-full rounded-full bg-brand-vendor text-white font-semibold hover:bg-brand-vendor-deep disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Next
                </Button>

                {/* Skip for now (Mitra, 2026-12-08). Asks first: whatever was entered on this step isn't sent. */}
                <Button type="button" variant="outline" onClick={() => setSkipAsk(true)} className={SKIP_BUTTON}>
                  Skip documents for now
                </Button>
                <ConfirmDialog
                  open={skipAsk}
                  title="Skip your documents for now?"
                  body={india
                    ? "Your registration is sent without them, and anything you entered on this step is cleared. Upload them later from KYC: Cosora checks them in 3–5 days, and paid ad campaigns need your PAN approved first."
                    : "Your registration is sent without them, and anything you entered on this step is cleared. Cosora approves your registration only after you've uploaded them from KYC and they're checked."}
                  confirmLabel="Skip for now"
                  onCancel={() => setSkipAsk(false)}
                  onConfirm={skipDocuments}
                />

                {/* "Vendor ID: 21935326" was here — a constant, the same for
                    every vendor, and not any id this system issues. */}

                <input
                  ref={panDocumentInputRef}
                  type="file"
                  accept="image/jpeg,image/png,application/pdf"
                  className="hidden"
                  aria-label="PAN file"
                  onChange={handlePanDocumentFile}
                />
                <input
                  ref={gstDocumentInputRef}
                  type="file"
                  accept="image/jpeg,image/png,application/pdf"
                  className="hidden"
                  aria-label="GST certificate file"
                  onChange={handleGstDocumentFile}
                />
                <input
                  ref={regDocumentInputRef}
                  type="file"
                  accept="image/jpeg,image/png,application/pdf"
                  className="hidden"
                  aria-label="Business registration certificate file"
                  onChange={handleRegDocumentFile}
                />
                <input
                  ref={aadhaarInputRef}
                  type="file"
                  accept="image/jpeg,image/png,application/pdf"
                  className="hidden"
                  aria-label="Masked Aadhaar file"
                  onChange={handleAadhaarFile}
                />
                <input
                  ref={catalogueInputRef}
                  type="file"
                  multiple
                  accept={CATALOGUE_ACCEPT}
                  className="hidden"
                  aria-label="Catalogue files"
                  onChange={handleCatalogueFiles}
                />
              </div>
            )}
            {currentStep === 7 && documentsSuccess && (
              <BusinessInfoSuccessScreen text="Business documents added" onContinue={() => goToStep(8)} />
            )}

            {/* STEP 8 — FIRST PRODUCT */}
            {currentStep === 8 && !productSuccess && (
              <div className="space-y-5">
                <div className="space-y-1">
                  <h1 className="text-2xl font-bold text-brand-ink">Add your first product</h1>
                  <p className="text-sm text-brand-ink/80">A photo and a name are enough. Add the rest now or later.</p>
                </div>
                {!productStarted && (
                  <SkipStepCard
                    title="Not ready to add a product? Skip this step"
                    text="You can add products any time from Products."
                    onSkip={() => { setProductSkipped(true); goToStep(TOTAL_STEPS); }}
                  />
                )}
                <div className="space-y-2">
                  <Label>Product photos* (up to {MAX_PRODUCT_IMAGES})</Label>
                  <label
                    className={cn(
                      "block rounded-xl border-2 border-dashed border-brand-border bg-[#f5f5f5] p-6 text-center hover:bg-[#eef0f3]",
                      productImages.length >= MAX_PRODUCT_IMAGES ? "cursor-not-allowed opacity-60" : "cursor-pointer",
                    )}
                  >
                    <UploadIcon className="w-6 h-6 mx-auto text-brand-ink mb-2" />
                    <p className="text-sm">
                      {productImages.length >= MAX_PRODUCT_IMAGES ? `${MAX_PRODUCT_IMAGES} images added` : "Click to add photos"}
                    </p>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      className="hidden"
                      aria-label="Product images"
                      disabled={productImages.length >= MAX_PRODUCT_IMAGES}
                      onChange={handleProductImageFiles}
                    />
                  </label>
                  {productImages.length > 0 && (
                    <div className="grid grid-cols-3 gap-2">
                      {productImages.map((img, i) => (
                        /* The "Remove BG" / "Crop" / "Rotate" buttons that used
                           to live in this overlay had no handlers at all — three
                           icons that did nothing on hover. Remove is the one
                           action that was real, so it is the one that stayed. */
                        <div key={img.preview} className="relative aspect-square rounded-lg overflow-hidden border group">
                          <img src={img.preview} alt={`Product image ${i + 1}`} className="w-full h-full object-cover" />
                          <button
                            type="button"
                            aria-label="Remove image"
                            onClick={() => dropHeld(setProductImages, img.preview)}
                            className="absolute right-1 top-1 rounded-full bg-white p-1.5 shadow"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="space-y-2"><Label htmlFor="product-name">Product / Service Name*</Label><Input id="product-name" value={productName} onChange={(e) => setProductName(e.target.value)} /></div>

                {/* Everything else is closed until tapped, and none of it is needed (Mitra, 2026-12-20). */}
                <OptionalSection
                  title="Price and minimum order"
                  hint="Left blank, buyers see &quot;Price on request&quot;"
                  filled={(price.trim() ? 1 : 0) + (moq.trim() ? 1 : 0)}
                >
                  <div className="space-y-4">
                    {/* Half and half: at a third, the unit read "Per..." on a phone (vendor check 2026-12-23). */}
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-2"><Label htmlFor="product-price">Price (₹)</Label><Input id="product-price" type="number" min="0.01" step="0.01" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
                      <div className="space-y-2">
                        <Label htmlFor="product-unit">Unit</Label>
                        <Select value={unit} onValueChange={setUnit}>
                          <SelectTrigger id="product-unit"><SelectValue /></SelectTrigger>
                          <SelectContent>{unitChoices.map((u) => <SelectItem key={u.value} value={u.value}>{u.label}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div className="space-y-2"><Label htmlFor="product-moq">Minimum order</Label><Input id="product-moq" type="number" min="1" step="1" inputMode="numeric" value={moq} onChange={(e) => setMoq(e.target.value)} /></div>
                  </div>
                </OptionalSection>

                {/* The category, then only its own questions: a machine is asked machine questions (2026-12-09). */}
                <OptionalSection
                  title="Category and details"
                  hint="Helps the right buyers find it"
                  filled={(category ? 1 : 0) + (subCategory ? 1 : 0) + answeredCount([...productFields, ...productOptionalFields], productValues)}
                >
                  <div className="space-y-5">
                    <CategoryDropdowns
                      category={category}
                      subCategory={subCategory}
                      onCategory={(id) => {
                        if (id === category) return;
                        setCategory(id); setSubCategory(null); setSubType(null); setProductValues({});
                      }}
                      onSubCategory={(id) => {
                        if (id === subCategory) return;
                        setSubCategory(id); setSubType(null); setProductValues({});
                      }}
                    />
                    {productFields.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-sm font-medium text-brand-ink">
                          {productCategory?.type === "service" ? "Service details" : productCategory?.type === "freelancer" ? "Profile details" : "Specifications"}
                        </p>
                        <DynamicFormFields
                          fields={productFields}
                          values={productValues}
                          onChange={(id, v) => setProductValues((prev) => ({ ...prev, [id]: v }))}
                        />
                      </div>
                    )}
                    {productOptionalFields.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-sm font-medium text-brand-ink">More details</p>
                        <DynamicFormFields
                          fields={productOptionalFields}
                          values={productValues}
                          onChange={(id, v) => setProductValues((prev) => ({ ...prev, [id]: v }))}
                        />
                      </div>
                    )}
                  </div>
                </OptionalSection>
                {productProblem ? (
                  <p className="text-xs font-medium text-red-600" role="status">{productProblem}</p>
                ) : !canFinishProducts && (
                  <p className="text-xs text-brand-ink/70">
                    Add a photo and a name to continue, or skip it for now.
                  </p>
                )}
                <Button
                  onClick={() => { setProductSkipped(false); goNext(); }}
                  disabled={!canFinishProducts}
                  className="w-full bg-brand-vendor text-white rounded-full font-semibold hover:bg-brand-vendor-deep disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Next
                </Button>
                {/* Mitra, 2026-12-09: the first product can wait; it is added later from Products. */}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => { setProductSkipped(true); goToStep(TOTAL_STEPS); }}
                  className={SKIP_BUTTON}
                >
                  Skip the product for now
                </Button>
              </div>
            )}
            {currentStep === 8 && productSuccess && (
              <SuccessScreen
                text="First product added. It's sent with your registration."
                onContinue={() => {
                  setManualSignatureDataUrl(null);
                  goToStep(TOTAL_STEPS);
                }}
              />
            )}
          </motion.div>
        </AnimatePresence>

        {/* The OTP dialog stood here. It asked for a code nothing had sent
            and accepted any six digits — see the phone field in step 2. */}

        {/* Nav. The documents (step 7) have their own "Skip documents for now" (2026-12-08); the product (step 8)
            has its own "Skip the product for now" (2026-12-09). */}
        {currentStep > 4 && currentStep < TOTAL_STEPS && !documentsSuccess && !productSuccess && (
          <div className="flex items-center justify-between mt-8">
            <Button variant="outline" onClick={goPrev}><ArrowLeft className="w-4 h-4 mr-1" /> Previous</Button>
            {/* No Skip: it stepped round the categories and premises photos the next screens rely on. */}
          </div>
        )}
      </main>

      {!showWelcome && (
        // Not on a phone: there it sat over fields, photos and Skip buttons on every step (vendor check 2026-12-23). Each
        // step's bar has a Help link instead.
        <button
          type="button"
          onClick={() => window.open(SUPPORT_WHATSAPP_URL, "_blank")}
          className={cn("fixed bottom-6 right-6 z-40 hidden h-12 w-12 items-center justify-center rounded-full bg-brand-success text-white shadow-lg lg:flex", fieldFocused && "lg:hidden")}
          aria-label="WhatsApp help"
        >
          <MessageCircle className="h-5 w-5" />
        </button>
      )}
      {leaveDialog}
    </div>
  );
}

/** A step's own "Skip … for now", full width under Next. */
const SKIP_BUTTON = "h-11 w-full rounded-full border-2 border-brand-vendor bg-white font-semibold text-brand-vendor hover:bg-brand-vendor/5 hover:text-brand-vendor";

/**
 * A step that can be skipped says so at its top, with the button (Mitra, 2026-12-20: "make it more evident and not small
 * at the bottom"). The step's "Skip … for now" under Next stays, for a seller who has scrolled past this.
 */
function SkipStepCard({ title, text, onSkip, disabled = false }: {
  title: string; text: string; onSkip: () => void; disabled?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-brand-vendor/30 bg-brand-vendor/5 p-4 sm:flex-row sm:items-center sm:justify-between" data-testid="skip-step">
      <div className="min-w-0">
        <p className="text-base font-semibold text-brand-ink">{title}</p>
        <p className="mt-0.5 text-sm text-brand-ink/80">{text}</p>
      </div>
      <Button
        type="button"
        onClick={onSkip}
        disabled={disabled}
        className="h-11 shrink-0 rounded-full bg-brand-vendor px-6 font-semibold text-white hover:bg-brand-vendor-deep disabled:cursor-not-allowed disabled:opacity-50"
      >
        Skip this step <ArrowRight className="ml-1.5 h-4 w-4" />
      </Button>
    </div>
  );
}

function BusinessInfoSuccessScreen({ text, onContinue }: { text: string; onContinue: () => void }) {
  useEffect(() => {
    const t = setTimeout(onContinue, 1800);
    return () => clearTimeout(t);
  }, [onContinue]);

  return (
    <div
      className="vendor-shell fixed inset-0 z-50 flex items-center justify-center bg-[#f0fdf4]"
      onClick={onContinue}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") onContinue();
      }}
    >
      <div className="flex flex-col items-center px-6 text-center">
        <div className="flex h-24 w-24 items-center justify-center rounded-full bg-brand-success">
          <Check className="h-12 w-12 text-white" />
        </div>
        <p className="mt-4 text-xl font-semibold text-brand-ink">{text}</p>
      </div>
    </div>
  );
}

function SuccessScreen({ text, onContinue }: { text: string; onContinue: () => void }) {
  useEffect(() => {
    const t = setTimeout(onContinue, 1600);
    return () => clearTimeout(t);
  }, [onContinue]);
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <motion.div
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ type: "spring", stiffness: 200, damping: 15 }}
        className="w-20 h-20 rounded-full bg-brand-success/15 flex items-center justify-center mb-4"
      >
        <CheckCircle2 className="w-12 h-12 text-brand-success" />
      </motion.div>
      <h3 className="text-2xl font-bold mb-1">{text} ✓</h3>
      <p className="text-sm text-brand-ink">Continuing...</p>
    </div>
  );
}
