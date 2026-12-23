import { errorMessage } from "@/lib/errorMessage";
import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supportChatHref } from "@/lib/supportContact";
import { motion, useReducedMotion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { ChevronLeft, Check, Clock, FileText, ExternalLink, ShieldCheck, AlertTriangle, Loader2, XCircle, Upload } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useMyVendorProfile } from "@/lib/queries/vendorStore";
import {
  resubmitKycDocument, submitCatalogue, catalogueFileProblem, addPanDocument, panProblem, BUSINESS_REGISTRATION_KINDS, CATALOGUE_ACCEPT,
  KYC_FILE_TYPES, MAX_CATALOGUE_FILES, MAX_KYC_BYTES, type BusinessRegistrationKind,
  addGstDocument, gstProblem, addOverseasDocument, type OwnerIdKind,
} from "@/lib/queries/vendorOnboarding";
import { supabase } from "@/lib/supabase";
import { useSellerRegistration } from "@/lib/queries/sellerRegistration";
import { SUPPLIER_AGREEMENT_CLAUSES, SUPPLIER_AGREEMENT_VERSION } from "@/lib/supplierAgreement";
import { Checkbox } from "@/components/ui/checkbox";
import { useQuery } from "@tanstack/react-query";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  useMyVendorDocuments, DOC_TYPE_LABELS, signedKycUrl, isRejected,
  KYC_URL_TTL_SECONDS, type VendorDocumentRow,
} from "@/lib/queries/vendorDocuments";
import { useStepBack } from "@/hooks/useStepBack";
import { useBackCloses, useOverlayState } from "@/hooks/useBackCloses";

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

// ─────────────────────────────────────────────────────────────
// /kyc — what Cosora holds for this vendor and where each document stands.
//
// Split out of the old "KYC & Payments" nav row, which pointed at
// /subscription. /subscription is billing: it does no KYC, shows no document
// and cannot tell a vendor why they are not verified yet. This page reads
// vendor_documents directly, so "In review" means a real unverified row and
// "Verified" means an admin actually verified it.
// ─────────────────────────────────────────────────────────────

/**
 * The documents registration collects (the Seller Registration FAQ's list, since
 * 2026-10-02): PAN card, GST certificate (when registered for GST), a business
 * registration, the owner's masked Aadhaar, and a product catalogue, for which a
 * listed product can stand in. A seller registered before then can add the missing
 * ones here. Any other type on file (a legacy CIN row) still renders after these.
 */
const COLLECTED_DOC_TYPES = ["pan", "gst", "business_registration", "aadhaar", "catalog"] as const;
/** Outside India (2026-11-13): the business's registration, its tax ID if it has one, the owner's passport or ID. */
const COLLECTED_OVERSEAS_DOC_TYPES = ["business_registration", "tax_id", "owner_id", "catalog"] as const;
/**
 * Types a seller can add here when they never gave one (the PAN since 2026-11-13, onboarding audit #33; GST and the
 * overseas set since 2026-12-08, when the registration's documents step became skippable).
 */
type AddableType = "pan" | "gst" | "business_registration" | "aadhaar" | "catalog" | "tax_id" | "owner_id";
const ADDABLE: readonly string[] = ["pan", "gst", "business_registration", "aadhaar", "catalog", "tax_id", "owner_id"];

/**
 * "View document" — mints a signed URL for THIS document only, at the moment
 * it is asked for.
 *
 * Deliberately not resolved on mount for every row: `business-docs` is private
 * and a signed URL is a bearer token for five minutes, so loading the page
 * should not hand out credentials for documents nobody opened. The trade is one
 * short spinner on the first click, which is the right way round.
 */
function ViewDocumentButton({ doc }: { doc: VendorDocumentRow }) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);

  const open = async () => {
    if (!doc.fileUrl || loading) return;
    setLoading(true);
    // Opened at once, filled in once the address is ready: an iPhone blocks a tab opened after a wait (as quote files).
    const tab = window.open("", "_blank");
    const { url, error } = await signedKycUrl(doc.fileUrl, KYC_URL_TTL_SECONDS);
    setLoading(false);
    if (!url) {
      tab?.close();
      // A missing object or an RLS refusal renders as a message, never as a
      // broken tab or a dead <img>.
      toast.error("File unavailable", {
        description: error ?? "This document could not be opened. Contact support if it persists.",
        action: { label: "Contact support", onClick: () => navigate(supportChatHref({ category: "vendor_kyc", entityType: "kyc", entityId: doc.id })) },
      });
      return;
    }
    if (tab) { tab.opener = null; tab.location.href = url; } else window.location.href = url;
  };

  return (
    <button
      onClick={open}
      disabled={loading}
      className="flex min-h-9 items-center gap-1 rounded-full border border-gray-200 px-3 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60"
    >
      {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <ExternalLink className="h-3 w-3" />}
      {loading ? "Opening…" : "View"}
    </button>
  );
}

/** Same limits the onboarding upload copy states: "jpeg, png or pdf formats up to 5MB". */
const KYC_TYPES = KYC_FILE_TYPES;

/**
 * "Upload a replacement" — only on a REJECTED document (Master Prompt 8, Phase 3).
 *
 * The new scan becomes a new vendor_documents row; the guard trigger makes it
 * unreviewed, so it goes back into the admin's queue as "awaiting review", and
 * the rejected row and its file are removed (resubmitKycDocument →
 * replaceVendorDocuments, the same one-active-document rule onboarding uses).
 * The rejection itself stays on record in the vendor's kyc_rejected
 * notification.
 */
function ReplaceDocumentButton({ vendorId, doc }: { vendorId: string; doc: VendorDocumentRow }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const label = DOC_TYPE_LABELS[doc.docType] ?? doc.docType;

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!KYC_TYPES.test(file.type)) {
      toast.error("Use a JPEG, PNG or PDF", { description: `${file.name} is not one of those formats.` });
      return;
    }
    if (file.size > MAX_KYC_BYTES) {
      toast.error("That file is over 5 MB", { description: "Scan or export it at a lower resolution and try again." });
      return;
    }
    setBusy(true);
    try {
      // A replacement keeps what went with the file (a registration's kind and number).
      await resubmitKycDocument(vendorId, doc.docType, file, doc.detail);
      await qc.invalidateQueries({ queryKey: ["vendor_documents"] });
      void qc.invalidateQueries({ queryKey: ["vendor_dashboard"] }); // Seller Home's review states (review M-66)
      toast.success(`${label} sent for review`, { description: "Our team reviews submissions within 3–5 days." });
    } catch (err) {
      toast.error(`Couldn't upload your ${label}`, { description: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        onClick={() => input.current?.click()}
        disabled={busy}
        className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-brand-vendor px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-brand-vendor-deep disabled:opacity-60"
      >
        {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Upload className="h-3 w-3" />}
        {busy ? "Uploading…" : `Upload a replacement ${label}`}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,application/pdf"
        className="hidden"
        aria-label={`Replacement ${label} file`}
        onChange={onFile}
      />
    </>
  );
}

/**
 * "Add" on a document the seller never gave (2026-10-02): a business registration
 * (its kind, number and certificate), the owner's masked Aadhaar (with consent), or
 * catalogue files. The same upload and row rules as onboarding; the new rows go
 * into review like any other.
 */
function AddDocumentButton({ vendorId, type, currentPan = "", gstin = "", country = "IN" }: {
  vendorId: string; type: AddableType;
  /** For the PAN: the number already on the profile (kept as it is), and a GSTIN it must match. */
  currentPan?: string; gstin?: string;
  /** The seller's registered country: outside India a registration is the foreign kind, and IDs carry the country. */
  country?: string;
}) {
  const overseas = country !== "IN";
  const qc = useQueryClient();
  const [panNumber, setPanNumber] = useState(currentPan);
  const [holderName, setHolderName] = useState("");
  const [address, setAddress] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  useBackCloses(open, () => { if (!busy) setOpen(false); });
  const [kind, setKind] = useState<BusinessRegistrationKind | "">("");
  const [number, setNumber] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [consent, setConsent] = useState(false);
  const [gstNumber, setGstNumber] = useState("");
  const [idKind, setIdKind] = useState<OwnerIdKind | "">("");
  const input = useRef<HTMLInputElement | null>(null);
  const kindInfo = BUSINESS_REGISTRATION_KINDS.find((k) => k.id === kind);
  const numberOk = !kindInfo ? false : kindInfo.numberRequired ? Boolean(kindInfo.pattern?.test(number.trim().toUpperCase())) : true;
  const label = DOC_TYPE_LABELS[type] ?? type;
  // A PAN on file is the number (the field isn't shown then). It may load after this button first rendered, so it is
  // read here rather than copied into state once (the copy stayed empty and kept "Send for review" disabled).
  const pan = currentPan || panNumber;
  const panIssue = type === "pan" ? panProblem({ number: pan, holderName, address, currentPan, gstin }) : null;
  const gstIssue = type === "gst" ? gstProblem({ number: gstNumber, currentPan, currentGstin: gstin }) : null;
  const typedNumber = number.trim().length;
  const ready = files.length > 0 && (
    type === "catalog" ? true
      : type === "pan" ? !panIssue
      : type === "gst" ? !gstIssue
      : type === "aadhaar" ? consent
      : type === "owner_id" ? idKind !== ""
      : type === "tax_id" ? typedNumber >= 2 && typedNumber <= 40
      : overseas ? typedNumber >= 1 && typedNumber <= 60
      : kind !== "" && numberOk);

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (type === "catalog") {
      const keep = [...files];
      for (const f of picked) {
        const problem = catalogueFileProblem(f);
        if (problem) { toast.error("That file can't be used for your catalogue", { description: problem }); continue; }
        if (keep.length >= MAX_CATALOGUE_FILES) { toast.error(`Up to ${MAX_CATALOGUE_FILES} catalogue files.`); break; }
        keep.push(f);
      }
      setFiles(keep);
      return;
    }
    const f = picked[0];
    if (!f) return;
    if (!KYC_TYPES.test(f.type)) { toast.error("Use a JPEG, PNG or PDF", { description: `${f.name} is not one of those formats.` }); return; }
    if (f.size > MAX_KYC_BYTES) { toast.error("That file is over 5 MB", { description: "Scan or export it at a lower resolution and try again." }); return; }
    setFiles([f]);
  };

  const submit = async () => {
    setBusy(true);
    try {
      if (type === "catalog") {
        await submitCatalogue(vendorId, files);
      } else if (type === "pan") {
        await addPanDocument(vendorId, { number: pan, holderName, address, file: files[0], currentPan, gstin });
        await qc.invalidateQueries({ queryKey: ["vendor_profile", "mine", vendorId] });
      } else if (type === "gst") {
        await addGstDocument(vendorId, { number: gstNumber, file: files[0], currentPan, currentGstin: gstin });
        await qc.invalidateQueries({ queryKey: ["vendor_profile", "mine", vendorId] });
      } else if (type === "aadhaar") {
        await resubmitKycDocument(vendorId, "aadhaar", files[0], { masked: true, consent_at: new Date().toISOString() });
      } else if (overseas || type === "tax_id" || type === "owner_id") {
        await addOverseasDocument(vendorId, type as "business_registration" | "tax_id" | "owner_id",
          { file: files[0], country, number, idKind: idKind || undefined });
      } else {
        const n = number.trim().toUpperCase();
        await resubmitKycDocument(vendorId, "business_registration", files[0], { kind, ...(n ? { number: n } : {}) });
      }
      await qc.invalidateQueries({ queryKey: ["vendor_documents"] });
      void qc.invalidateQueries({ queryKey: ["vendor_dashboard"] }); // Seller Home's review states (review M-66)
      setOpen(false);
      setFiles([]);
      toast.success(`${label} sent for review`, { description: "Our team reviews submissions within 3–5 days." });
    } catch (err) {
      toast.error("Couldn't add that document", { description: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-full bg-brand-vendor px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-brand-vendor-deep"
      >
        <Upload className="h-3 w-3" /> Add
      </button>
      <Dialog open={open} onOpenChange={(v) => { if (!busy) setOpen(v); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {type === "pan" ? "Add your PAN"
                : type === "gst" ? "Add your GST certificate"
                : type === "tax_id" ? "Add your business's tax ID"
                : type === "owner_id" ? "Add the owner's passport or national ID"
                : type === "aadhaar" ? "Add your masked Aadhaar" : type === "catalog" ? "Add your product catalogue" : "Add your business registration"}
            </DialogTitle>
            <DialogDescription>
              {type === "pan"
                ? "Enter the details as they're printed on the PAN card, then upload the card."
                : type === "gst"
                ? "Enter your GSTIN, then upload the GST registration certificate."
                : type === "tax_id"
                ? "Only if your business has one: enter the number, then upload the document that shows it."
                : type === "owner_id"
                ? "Upload the owner's passport or national ID card, showing the name and photo."
                : overseas && type === "business_registration"
                ? "Enter the registration number, then upload the certificate your country issued for the business."
                : type === "aadhaar"
                ? "Upload a masked Aadhaar, where only the last 4 digits show. You can download one from myAadhaar (uidai.gov.in)."
                : type === "catalog"
                  ? `A PDF, Excel or CSV file, or photos of your range, up to ${MAX_CATALOGUE_FILES} files.`
                  : "Choose the registration your business has, then upload its certificate."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {type === "pan" && (
              <>
                <div className="space-y-1">
                  <Label htmlFor="kyc-pan-number" className="text-xs">PAN number</Label>
                  {currentPan ? (
                    // A number is already on file: it stays. Changing it goes through support.
                    <p id="kyc-pan-number" className="text-sm font-medium text-gray-900" data-no-translate>{currentPan}</p>
                  ) : (
                    <Input id="kyc-pan-number" value={panNumber} maxLength={10} placeholder="ABCDE1234F"
                      onChange={(e) => setPanNumber(e.target.value.toUpperCase())} />
                  )}
                </div>
                <div className="space-y-1">
                  <Label htmlFor="kyc-pan-name" className="text-xs">Name on the PAN card</Label>
                  <Input id="kyc-pan-name" value={holderName} maxLength={120} onChange={(e) => setHolderName(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="kyc-pan-address" className="text-xs">Address</Label>
                  <Input id="kyc-pan-address" value={address} maxLength={300} onChange={(e) => setAddress(e.target.value)} />
                </div>
                {/* Said once the number is complete, so it doesn't nag while the seller types. */}
                {panIssue && panNumber.trim().length >= 10 && <p className="text-xs text-red-600">{panIssue}</p>}
              </>
            )}
            {type === "gst" && (
              <div className="space-y-1">
                <Label htmlFor="kyc-gst-number" className="text-xs">GSTIN</Label>
                <Input id="kyc-gst-number" value={gstNumber} maxLength={15} placeholder="24ABCDE1234F1Z5"
                  onChange={(e) => setGstNumber(e.target.value.toUpperCase())} />
                {/* Said once the number is complete (or when a PAN is needed first), so it doesn't nag. */}
                {gstIssue && (gstNumber.trim().length >= 15 || !currentPan) && <p className="text-xs text-red-600">{gstIssue}</p>}
              </div>
            )}
            {(type === "tax_id" || (overseas && type === "business_registration")) && (
              <div className="space-y-1">
                <Label htmlFor="kyc-os-number" className="text-xs">
                  {type === "tax_id" ? "Tax ID" : "Registration number"}
                </Label>
                <Input id="kyc-os-number" value={number} maxLength={type === "tax_id" ? 40 : 60}
                  onChange={(e) => setNumber(e.target.value.toUpperCase())} />
              </div>
            )}
            {type === "owner_id" && (
              <Select value={idKind} onValueChange={(v) => setIdKind(v as OwnerIdKind)}>
                <SelectTrigger aria-label="Kind of ID"><SelectValue placeholder="Choose the kind of ID" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="passport">Passport</SelectItem>
                  <SelectItem value="national_id">National ID card</SelectItem>
                </SelectContent>
              </Select>
            )}
            {type === "business_registration" && !overseas && (
              <>
                <Select value={kind} onValueChange={(v) => { setKind(v as BusinessRegistrationKind); setNumber(""); }}>
                  <SelectTrigger aria-label="Business registration"><SelectValue placeholder="Choose a registration" /></SelectTrigger>
                  <SelectContent>
                    {BUSINESS_REGISTRATION_KINDS.map((k) => <SelectItem key={k.id} value={k.id}>{k.label}</SelectItem>)}
                  </SelectContent>
                </Select>
                {kindInfo && (
                  <div className="space-y-1">
                    <Label htmlFor="kyc-reg-number" className="text-xs">{kindInfo.numberLabel}</Label>
                    <Input id="kyc-reg-number" value={number} maxLength={60} placeholder={kindInfo.placeholder}
                      onChange={(e) => setNumber(e.target.value.toUpperCase())} />
                    {number.trim() && !numberOk && kindInfo.patternHint && <p className="text-xs text-red-600">{kindInfo.patternHint}</p>}
                  </div>
                )}
              </>
            )}
            <Button type="button" variant="outline" className="w-full" onClick={() => input.current?.click()}>
              <Upload className="mr-1 h-4 w-4" /> {files.length ? "Choose different files" : "Choose a file"}
            </Button>
            {files.map((f) => <p key={f.name} className="truncate text-xs text-gray-600" data-no-translate>{f.name}</p>)}
            {type === "aadhaar" && (
              <label className="flex items-start gap-2 text-xs leading-5 text-gray-700">
                <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                <span>
                  I agree to share my masked Aadhaar with Cosora to verify who runs this business. It is stored privately,
                  only Cosora's team can open it, and it is deleted if I delete my account.
                </span>
              </label>
            )}
            <input
              ref={input}
              type="file"
              multiple={type === "catalog"}
              accept={type === "catalog" ? CATALOGUE_ACCEPT : "image/jpeg,image/png,application/pdf"}
              className="hidden"
              aria-label={`${label} file`}
              onChange={pick}
            />
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button onClick={() => void submit()} disabled={busy || !ready}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Send for review"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** How many live or in-review products the seller has: a product stands in for a catalogue. */
function useMyProductCount(vendorId: string | undefined) {
  return useQuery({
    queryKey: ["my_product_count", vendorId],
    enabled: Boolean(vendorId),
    queryFn: async () => {
      const { count, error } = await supabase
        .from("products").select("id", { count: "exact", head: true })
        .eq("vendor_id", vendorId!).in("status", ["live", "under_review"]);
      if (error) throw error;
      return count ?? 0;
    },
  });
}

const REG_KIND_LABELS = Object.fromEntries(BUSINESS_REGISTRATION_KINDS.map((k) => [k.id, k.label])) as Record<string, string>;

/**
 * A seller registered before the agreement existed (or by a registration that failed half-way, before 2026-11-13)
 * has no Supplier Agreement on file, and may not publish while seller_registration_required is on. They sign it
 * here: a typed signature, which is complete evidence (signed name + version + time + the tick).
 */
function SignAgreementCard({ onSigned }: { onSigned: () => void }) {
  const [name, setName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useOverlayState();
  const sign = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("sign_supplier_agreement", { p_signed_name: name.trim(), p_signature_path: null });
    setBusy(false);
    if (error) {
      toast.error("Couldn't record your signature", { description: errorMessage(error) });
      return;
    }
    toast.success("Supplier Agreement signed");
    onSigned();
  };
  return (
    <section aria-labelledby="sign-agreement-title" className="rounded-2xl border border-brand-vendor/30 bg-white p-4 shadow-sm space-y-3">
      <h2 id="sign-agreement-title" className="text-sm font-semibold text-gray-900">Sign the Supplier Agreement</h2>
      <p className="text-xs text-gray-500">
        Your registration has no signed agreement on file. Sign it to add listings, videos, catalogues, ads and quotes.
      </p>
      <button type="button" onClick={() => setOpen(true)} className="text-xs font-semibold text-brand-vendor underline underline-offset-2">
        Read the Supplier Agreement
      </button>
      <div className="space-y-1">
        <Label htmlFor="sign-name" className="text-xs">Your full name</Label>
        <Input id="sign-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
      </div>
      <label className="flex items-start gap-2 text-xs text-gray-700">
        <Checkbox checked={agreed} onCheckedChange={(v) => setAgreed(!!v)} className="mt-0.5" />
        <span>I agree to comply with Cosora's Supplier Agreement (version {SUPPLIER_AGREEMENT_VERSION}).</span>
      </label>
      <Button onClick={() => void sign()} disabled={busy || !agreed || name.trim().length < 2} className="w-full rounded-full">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Sign the agreement"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[80vh]">
          <DialogHeader>
            <DialogTitle>Cosora Supplier Agreement</DialogTitle>
            <DialogDescription>Version {SUPPLIER_AGREEMENT_VERSION}</DialogDescription>
          </DialogHeader>
          {/* English only: the record names this wording (claude.md, Supplier Agreement). */}
          <div data-no-translate className="max-h-[56vh] space-y-3 overflow-y-auto text-sm leading-6">
            {SUPPLIER_AGREEMENT_CLAUSES.map((c) => <p key={c}>{c}</p>)}
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}

const Kyc = () => {
  const navigate = useNavigate();
  const goBack = useStepBack("/seller-home");
  const reduced = useReducedMotion();
  const { user } = useAuth();
  const { data: store } = useMyVendorProfile(user?.id);
  const { data: docs, isLoading } = useMyVendorDocuments(user?.id);

  const { data: productCount = 0 } = useMyProductCount(user?.id);
  const qc = useQueryClient();
  const { data: registration } = useSellerRegistration(user?.id);
  const needsAgreement = registration?.status === "registered" && !registration.contractSigned;
  const submitted = docs ?? [];
  // A catalogue can be several files (one row each); every other type is one row.
  const catalogs = submitted.filter((d) => d.docType === "catalog");
  const byType = new Map(submitted.filter((d) => d.docType !== "catalog").map((d) => [d.docType, d]));
  const reg = byType.get("business_registration");
  // Outside India the registration's documents are another set (2026-11-13), added here since 2026-12-08.
  const country = store?.countryCode ?? "IN";
  const overseas = country !== "IN";
  const collected: readonly string[] = overseas ? COLLECTED_OVERSEAS_DOC_TYPES : COLLECTED_DOC_TYPES;
  const ownerId = byType.get("owner_id");
  // What the seller gave with each document, so a row can say more than "supplied".
  const numbers: Record<string, string> = {
    pan: store?.pan ?? "",
    gst: store?.gstin ?? "",
    cin: store?.cin ?? "",
    business_registration: reg
      ? [REG_KIND_LABELS[String(reg.detail.kind ?? "")], reg.detail.number ? String(reg.detail.number) : ""].filter(Boolean).join(" · ")
      : "",
    aadhaar: byType.has("aadhaar") ? "Masked copy" : "",
    tax_id: byType.get("tax_id")?.detail.number ? String(byType.get("tax_id")!.detail.number) : "",
    owner_id: ownerId ? (ownerId.detail.kind === "national_id" ? "National ID card" : ownerId.detail.kind === "passport" ? "Passport" : "") : "",
    catalog: catalogs.length ? `${catalogs.length} file${catalogs.length === 1 ? "" : "s"}` : "",
  };
  // GST and an overseas tax ID are optional (registering without GST is allowed, Seller Registration FAQ): never
  // counted as missing, but addable, since a seller who skipped the documents step may well have one (2026-12-08).
  const optional = (t: string) => (t === "gst" && !store?.gstin) || t === "tax_id";
  const productStandsIn = catalogs.length === 0 && productCount > 0;
  const missing = (overseas
    ? [!reg, !ownerId, catalogs.length === 0 && productCount === 0]
    : [!byType.has("pan"), !reg, !byType.has("aadhaar"), catalogs.length === 0 && productCount === 0]
  ).filter(Boolean).length;

  const verifiedCount = submitted.filter((d) => d.verified).length;
  const rejectedCount = submitted.filter(isRejected).length;
  const allVerified = submitted.length > 0 && verifiedCount === submitted.length;

  return (
    <DashboardLayout>
      <motion.div
        className="max-w-2xl mx-auto pb-8 space-y-4"
        variants={reduced ? {} : page}
        initial="hidden"
        animate="show"
      >
        {/* Header */}
        <motion.div variants={section} className="flex items-center gap-3">
          <motion.button whileTap={TAP} transition={TAP_T} onClick={goBack}
            aria-label="Back" className="-ml-2 flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-gray-100">
            <ChevronLeft className="w-5 h-5 text-gray-600" />
          </motion.button>
          <div>
            <h1 className="text-base font-bold text-gray-900 leading-none">KYC</h1>
            <p className="text-xs text-gray-400 mt-0.5">Verify your business documents</p>
          </div>
        </motion.div>

        {needsAgreement && (
          <motion.div variants={section}>
            <SignAgreementCard onSigned={() => {
              void qc.invalidateQueries({ queryKey: ["seller_registration", user?.id] });
              void qc.invalidateQueries({ queryKey: ["vendor_dashboard"] }); // review M-66
            }} />
          </motion.div>
        )}

        {/* Status band */}
        <motion.div variants={section} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          <div className="flex items-start gap-3">
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              store?.isVerified ? "bg-green-50" : rejectedCount > 0 ? "bg-red-50" : "bg-brand-vendor/10"
            }`}>
              <ShieldCheck className={`h-5 w-5 ${
                store?.isVerified ? "text-green-600" : rejectedCount > 0 ? "text-red-500" : "text-brand-vendor"
              }`} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-gray-900">
                {store?.isVerified
                  ? "Your business is verified"
                  : rejectedCount > 0
                    ? "Action needed on your documents"
                    // Not "in progress" while documents are still to come (vendor check 2026-12-23: a seller who had
                    // skipped them all read "Verification in progress").
                    : missing > 0
                      ? "Documents needed"
                      // 5 of 5 verified still read "Verification in progress" (2026-12-23).
                      : allVerified
                        ? "Your documents are verified"
                        : "Verification in progress"}
              </p>
              <p className="mt-0.5 text-xs text-gray-500">
                {store?.isVerified
                  ? "Buyers see the verified badge on your storefront and listings."
                  : rejectedCount > 0
                    ? `${rejectedCount} document${rejectedCount === 1 ? " was" : "s were"} rejected. See the reason below and upload a replacement.`
                    : missing === 1
                      ? "1 document is missing. Add it below and our team reviews it within 3–5 days."
                    : missing > 1
                      ? `${missing} documents are missing. Add them below and our team reviews them within 3–5 days.`
                      : allVerified
                        ? "There is nothing more to send. If a document changes, contact Help & Support."
                        : `${verifiedCount} of ${submitted.length} document${submitted.length === 1 ? "" : "s"} verified. Our team reviews submissions within 3–5 days.`}
              </p>
            </div>
          </div>
        </motion.div>

        {/* Documents */}
        {/* Keyed apart (2026-12-14): without keys React reused the skeleton's element for the list, which kept the
            skeleton's hidden state (opacity 0) when the documents arrived before its entrance ran, so the list
            never appeared. */}
        {isLoading ? (
          <motion.div key="documents-loading" variants={section} className="space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-[70px] animate-pulse rounded-2xl bg-gray-100" />
            ))}
          </motion.div>
        ) : (
          <motion.div key="documents" variants={listContainer} className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
            {/* Collected types always shown (so a missing PAN reads as an
                action), plus any other type this vendor genuinely has on file. */}
            {[
              ...collected,
              ...[...byType.keys()].filter((t) => !collected.includes(t)),
            ].map((type) => {
              // The catalogue's files share one row: rejected if any is, verified if all are.
              const doc = type === "catalog"
                ? (catalogs.find(isRejected) ?? catalogs.find((d) => !d.verified) ?? catalogs[0])
                : byType.get(type);
              const number = numbers[type];
              const rejected = doc ? isRejected(doc) : false;
              const notNeeded = !doc && type === "catalog" && productStandsIn;
              const isOptional = !doc && optional(type);
              const addable = !doc && !notNeeded && ADDABLE.includes(type);
              return (
                <motion.div variants={listItem} key={type}
                  className="border-b border-gray-100 px-4 py-4 last:border-0">
                  {/* On a phone the actions sit under the name (2026-12-14): beside it, "Business registration" broke
                      mid-word and the detail line was cut short. */}
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-50">
                        <FileText className="h-5 w-5 text-gray-500" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-900">{DOC_TYPE_LABELS[type] ?? type}</p>
                        <p className="truncate text-xs text-gray-400">
                          {isOptional && type === "gst" ? (store?.pan ? "Only if you're registered for GST" : "Only if you're registered for GST. Add your PAN first")
                            : isOptional && type === "tax_id" ? "Only if your business has one"
                            : type === "catalog" && productStandsIn ? "Your listed products stand in for a catalogue"
                            : number ? number : doc ? "Supplied at registration" : "Not provided"}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2 pl-[52px] sm:pl-0">
                      {type !== "catalog" && doc?.fileUrl && <ViewDocumentButton doc={doc} />}
                      {addable && user?.id && !(type === "gst" && !store?.pan) && (
                        <AddDocumentButton vendorId={user.id} type={type as AddableType}
                          currentPan={store?.pan ?? ""} gstin={store?.gstin ?? ""} country={country} />
                      )}
                      {isOptional ? (
                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-500">
                          Optional
                        </span>
                      ) : notNeeded ? (
                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-500">
                          Not needed
                        </span>
                      ) : !doc ? (
                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-500">
                          Not submitted
                        </span>
                      ) : (type === "catalog" ? catalogs.every((d) => d.verified) : doc.verified) ? (
                        <span className="flex items-center gap-1 rounded-full bg-green-50 px-2 py-0.5 text-[10px] font-semibold text-green-600">
                          <Check className="h-3 w-3" /> Verified
                        </span>
                      ) : rejected ? (
                        <span className="flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-600">
                          <XCircle className="h-3 w-3" /> Rejected
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 rounded-full bg-brand-vendor/10 px-2 py-0.5 text-[10px] font-semibold text-brand-vendor">
                          <Clock className="h-3 w-3" /> In review
                        </span>
                      )}
                    </div>
                  </div>

                  {/* The catalogue's files, each one viewable. */}
                  {type === "catalog" && catalogs.length > 0 && (
                    <ul className="mt-2 space-y-1 pl-[52px]">
                      {catalogs.map((c) => (
                        <li key={c.id} className="flex items-center justify-between gap-2">
                          <span className="truncate text-[11px] text-gray-600" data-no-translate>{String(c.detail.name ?? "Catalogue file")}</span>
                          {c.fileUrl && <ViewDocumentButton doc={c} />}
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* The moderator's note, the same way /upload-video surfaces
                      one on a rejected clip. A vendor rejected without a reason
                      cannot fix anything. */}
                  {rejected && doc && (
                    <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500" />
                        <p className="text-[11px] leading-4 text-gray-700">
                          <span className="font-semibold">Rejected:</span>{" "}
                          {doc.rejectionReason?.trim()
                            ? doc.rejectionReason
                            : "No reason was recorded. Contact support and we'll tell you what to re-submit."}
                        </p>
                      </div>
                      {/* A rejected Aadhaar's file is deleted at the rejection (migration 20261206130000). */}
                      {type === "aadhaar" && !doc.fileUrl && (
                        <p className="ml-5 mt-1 text-[11px] leading-4 text-gray-600">
                          We deleted the copy you sent. Upload a new masked Aadhaar.
                        </p>
                      )}
                      <Link
                        to={supportChatHref({ category: "vendor_kyc", entityType: "kyc", entityId: doc.id })}
                        className="ml-5 text-[11px] font-semibold text-brand-vendor underline"
                      >
                        Contact support
                      </Link>
                      {user?.id && (type === "catalog" || type === "aadhaar"
                        // A new catalogue replaces the whole set; a new Aadhaar needs the consent again.
                        ? <div className="mt-2"><AddDocumentButton vendorId={user.id} type={type} /></div>
                        : <ReplaceDocumentButton vendorId={user.id} doc={doc} />)}
                    </div>
                  )}
                </motion.div>
              );
            })}
          </motion.div>
        )}

        {/* Honest note about what this page can and cannot do. A REJECTED
            document can be replaced on its row (Master Prompt 8, Phase 3), and
            since 2026-10-02 a missing business registration, masked Aadhaar or
            catalogue can be added on its row, and since 2026-11-13 a missing
            PAN. Changing a PAN or GST number on file still goes through support. */}
        <motion.div variants={section} className="flex items-start gap-2 rounded-2xl border border-gray-100 bg-gray-50 p-4">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />
          <p className="text-xs leading-5 text-gray-600">
            Documents are collected during seller registration and verified by the Cosora team. If one is missing, add it
            on its row; if one is rejected, upload a replacement and it goes back into review. To change your PAN or GST
            number, contact support from{" "}
            <button onClick={() => navigate(supportChatHref({ category: "vendor_kyc" }))} className="font-semibold text-brand-vendor underline">
              Help &amp; Support
            </button>
            .
          </p>
        </motion.div>
      </motion.div>
    </DashboardLayout>
  );
};

export default Kyc;
