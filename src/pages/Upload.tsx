import { errorMessage } from "@/lib/errorMessage";
import { useState, useRef, useEffect } from "react";
import { shrinkImage } from "@/lib/shrinkImage";
import {
  LISTING_PHOTO_ACCEPT, LISTING_PHOTO_MAX_SIDE, isListingPhotoType, missingRequired,
  parseUploadDraft, uploadDraftKey, draftHasAnswers, type UploadDraft, splitAsked, subTypeAnswer, unitOptionsFor, nameExampleFor,
  answeredCount,
} from "@/lib/uploadForm";
import { formValuesFromListing, listingColumns } from "@/lib/listingColumns";
import { PinnedBar } from "@/components/PinnedBar";
import { usePageMeta } from "@/lib/pageMeta";
import { OptionalSection } from "@/components/upload/OptionalSection";
import { CategoryDropdowns } from "@/components/upload/CategoryDropdowns";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { supabase } from "@/lib/supabase";
import { fileExt } from "@/lib/fileExt";
import { useAuth } from "@/contexts/AuthContext";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { resolveCategoryId, resolveParentCategoryId, resolveSubcategoryId, sellerIdsForCategoryId } from "@/lib/queries/products";
import { useProductForEdit, updateProduct } from "@/lib/queries/myProducts";
import { useVendorPlan } from "@/lib/queries/subscriptions";
import { capReached, isUnlimited } from "@/lib/plan";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";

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
import { Upload as UploadIcon, X, Image, Check, ArrowLeft, ArrowRight, ChevronLeft, ChevronDown, Video, FileText } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/toast";
import { CategorySelector } from "@/components/upload/CategorySelector";
import { SubCategorySelector } from "@/components/upload/SubCategorySelector";
import { DynamicFormFields } from "@/components/upload/DynamicFormFields";
import { getCategoryById, getFieldsForCategory, getOptionalCategoryFields, getSubCategoryById } from "@/data/sellerCategories";
import { useVocabulary } from "@/lib/queries/attributeDefinitions";
import { createProductVideo, validateVideoFile, type VideoProbe } from "@/lib/queries/videos";
import { checkPdf, fileSizeLabel, uploadProductDocuments, MAX_PDFS } from "@/lib/queries/productDocuments";
import { Progress } from "@/components/ui/progress";
import { cdnUrl } from "@/lib/imageCdn";

// Shown on the Pricing step only for a garment whose Details fields have no size field of their own. Since
// 2026-10-17 every garment sub-category has its own set (data/sizeCharts.ts), so this is a safety net; it is no
// longer offered for jeans (they have waist sizes), bedsheets, bags, trims or machinery. In edit mode, where the
// category steps are skipped, the listing's own sub-category decides (sellerIdsForCategoryId).
const FALLBACK_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "XXXL", "Free Size"];
const GARMENT_CATEGORY = "apparel-home";

/**
 * The upload taxonomy exposes colour under three different field shapes:
 * `colors` as a multiselect (string[]), `colors` as free text ("20+ colors"),
 * and `color` as a single select. `products.colour` is one text value, so a
 * multiselect keeps only its first pick. DynamicFormFields warns the vendor
 * when that truncation is about to happen.
 */
function resolveColour(values: Record<string, string | string[]>): string | null {
  const raw = values["colors"] ?? values["color"];
  // Every colour picked reaches buyers since 2026-12-16 (upload QA M8): the page shows them all.
  if (Array.isArray(raw)) return raw.length ? raw.join(", ") : null;
  return (raw as string) || null;
}

type Step = "category" | "subcategory" | "details" | "images" | "pricing";

/** A photo on the form: one the listing already has (`rowId`), or a newly picked File. */
type PickedImage = { src: string; rowId?: string; file?: File };
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const ALL_STEPS: { id: Step; label: string }[] = [
  { id: "category", label: "Category" },
  { id: "subcategory", label: "Sub-category" },
  { id: "details", label: "Details" },
  { id: "images", label: "Images" },
  { id: "pricing", label: "Pricing" },
];

const Upload = () => {
  const reduced = useReducedMotion();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const editId = searchParams.get("id");
  usePageMeta(editId ? { title: "Edit a Product | Cosora" } : null);
  const isEdit = Boolean(editId);
  const { data: editing } = useProductForEdit(editId ?? undefined);
  const { data: vplan } = useVendorPlan(user?.id);
  // Product-cap gate: how many listing slots the vendor's plan allows vs. used
  // (under_review + live, computed live by get_vendor_plan). Only blocks NEW
  // listings — editing an existing product and saving drafts are always allowed.
  const productCap = vplan?.limits.product_cap ?? -1;
  const productsUsed = vplan?.usage.products_used ?? 0;
  const productCapReached = !isEdit && capReached(productsUsed, productCap);
  // An edit starts at Details: the listing has its category, or Details asks it (asksCategory).
  const steps = isEdit ? ALL_STEPS.filter((s) => s.id !== "category" && s.id !== "subcategory") : ALL_STEPS;
  const [submitting, setSubmitting] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const location = useLocation();
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedSubCategory, setSelectedSubCategory] = useState<string | null>(null);
  const [selectedSubType, setSelectedSubType] = useState<string | null>(null);
  // The steps are history entries (SH-060): each step after the first is pushed with its name in the entry's state, so
  // the phone's Back goes one step back instead of leaving /upload, and a refresh stays on the step. A step whose
  // earlier answers aren't there (a refresh that lost them) falls back to the first step that still needs answering.
  const firstStep: Step = isEdit ? "details" : "category";
  const wantedStep = (location.state as { uploadStep?: Step } | null)?.uploadStep;
  const currentStep: Step = (() => {
    const s = wantedStep && steps.some((x) => x.id === wantedStep) ? wantedStep : firstStep;
    if (isEdit) return s;
    const i = ALL_STEPS.findIndex((x) => x.id === s);
    if (i >= 1 && !selectedCategory) return "category";
    return s;
  })();
  const setCurrentStep = (s: Step) => {
    if (s === currentStep) return;
    navigate(location.pathname + location.search, { state: { uploadStep: s } });
  };
  // Each step opens at its top (2026-12-20): the steps share one address, so the page stayed as far down as before.
  const shownStep = useRef(currentStep);
  useEffect(() => {
    if (shownStep.current === currentStep) return;
    shownStep.current = currentStep;
    window.scrollTo({ top: 0, left: 0 });
  }, [currentStep]);
  // Required answers not given on the step being left, shown under the buttons (SH-054).
  const [stepProblem, setStepProblem] = useState<string[]>([]);
  // The listing's photos in display order. One list for both kinds (2026-10-21): a photo the listing already
  // has carries its product_images row id; a newly picked one carries its File, uploaded on submit. Two
  // parallel arrays (previews and Files) fell out of step in edit mode, so removing an existing photo dropped
  // a new one instead.
  const [images, setImages] = useState<PickedImage[]>([]);
  // Real files since 2026-10-17 (only their names were kept, and nothing uploaded). A video becomes a Video
  // Closeup tagged to this listing (same upload, moderation and player); a PDF goes to product-files.
  const [videoFiles, setVideoFiles] = useState<{ file: File; probe: VideoProbe }[]>([]);
  const [pdfFiles, setPdfFiles] = useState<File[]>([]);
  const [mediaProgress, setMediaProgress] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [formValues, setFormValues] = useState<Record<string, string | string[]>>({});
  const [productName, setProductName] = useState("");
  const [productDescription, setProductDescription] = useState("");
  const [sku, setSku] = useState("");
  const [price, setPrice] = useState("");
  const [unit, setUnit] = useState("");
  // Whether this listing accepts customization requests. Drives whether the
  // buyer's Request Quotation form shows its customization section at all.
  const [customizationAvailable, setCustomizationAvailable] = useState(false);

  // A new listing's typed answers are kept in this tab (sessionStorage) until it is saved or started over, so a
  // refresh or an accidental Back doesn't lose them (SH-060). Photos, videos and PDFs can't be kept: they're picked again.
  const draftRestored = useRef(false);
  // Saving starts only after the restore has rendered: in the same pass it would store the still-empty form over the draft.
  const [draftReady, setDraftReady] = useState(false);
  const [restoredDraft, setRestoredDraft] = useState(false);
  useEffect(() => {
    if (isEdit || !user || draftRestored.current) return;
    draftRestored.current = true;
    let d: UploadDraft | null = null;
    try { d = parseUploadDraft(window.sessionStorage.getItem(uploadDraftKey(user.id))); } catch { d = null; }
    setDraftReady(true);
    if (!draftHasAnswers(d) || !d) return;
    setSelectedCategory(d.selectedCategory);
    setSelectedSubCategory(d.selectedSubCategory);
    setSelectedSubType(d.selectedSubType);
    setFormValues(d.formValues);
    setProductName(d.productName);
    setProductDescription(d.productDescription);
    setSku(d.sku);
    setPrice(d.price);
    setUnit(d.unit);
    setCustomizationAvailable(d.customizationAvailable);
    setRestoredDraft(true);
  }, [isEdit, user]);
  const clearDraft = () => {
    if (!user) return;
    try { window.sessionStorage.removeItem(uploadDraftKey(user.id)); } catch { /* storage unavailable: nothing kept */ }
  };
  const startOver = () => {
    clearDraft();
    setSelectedCategory(null); setSelectedSubCategory(null); setSelectedSubType(null);
    setFormValues({}); setProductName(""); setProductDescription(""); setSku(""); setPrice(""); setUnit("");
    setCustomizationAvailable(false); setImages([]); setVideoFiles([]); setPdfFiles([]);
    setRestoredDraft(false); setStepProblem([]);
    navigate(location.pathname + location.search, { replace: true, state: null });
  };

  // Prefill the form from the loaded product when editing.
  useEffect(() => {
    if (!editing) return;
    setProductName(editing.name);
    setProductDescription(editing.description ?? "");
    setPrice(editing.price_value != null ? String(editing.price_value) : "");
    setImages(editing.imageRows.map((r) => ({ src: r.url, rowId: r.id })));
    setCustomizationAvailable(editing.customization_available);
    setUnit(editing.unit ?? "");
    setSku(typeof editing.attributes?.sku === "string" ? editing.attributes.sku : "");
    // Every answer the listing has, as the form's own values: Details asks the category's questions on an edit too
    // (2026-12-20), and what isn't changed is written straight back.
    setFormValues((prev) => ({ ...prev, ...formValuesFromListing(editing) }));
    setEditHydrated(true);
  }, [editing]);

  // Keep the new listing's answers as they change (after any restore has run).
  useEffect(() => {
    if (isEdit || !user || !draftReady) return;
    const d: UploadDraft = {
      v: 1, selectedCategory, selectedSubCategory, selectedSubType, formValues, productName, productDescription,
      sku, price, unit, customizationAvailable,
    };
    try {
      if (draftHasAnswers(d)) window.sessionStorage.setItem(uploadDraftKey(user.id), JSON.stringify(d));
      else window.sessionStorage.removeItem(uploadDraftKey(user.id));
    } catch { /* storage unavailable: the form still works, it just isn't kept */ }
  }, [isEdit, user, draftReady, selectedCategory, selectedSubCategory, selectedSubType, formValues, productName, productDescription,
      sku, price, unit, customizationAvailable]);

  // Picked files can't be kept: ask before the tab closes or reloads with some waiting to be saved.
  const filesWaiting = images.some((i) => i.file) || videoFiles.length > 0 || pdfFiles.length > 0;
  useEffect(() => {
    if (!filesWaiting || submitting) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [filesWaiting, submitting]);

  const currentStepIndex = steps.findIndex((s) => s.id === currentStep);
  const progress = ((currentStepIndex + 1) / steps.length) * 100;

  // The questions super admins edit (public.attribute_definitions, Ranking F3), or the code list if they can't be read.
  const { vocabulary } = useVocabulary();
  const category = selectedCategory ? getCategoryById(selectedCategory, vocabulary) : null;
  const dynamicFields = selectedCategory ? getFieldsForCategory(selectedCategory, selectedSubCategory || undefined, vocabulary) : [];
  // Subcategory is passed so the category-level fallbacks skip anything the
  // subcategory already asks — see getOptionalCategoryFields.
  const optionalFields = selectedCategory
    ? getOptionalCategoryFields(selectedCategory, selectedSubCategory || undefined, vocabulary)
    : [];
  // Details' two closed sections: the sub-category's questions, then the category-wide ones.
  const { details: detailsFields, optional: optionalOnly } = splitAsked(dynamicFields, optionalFields);

  // Apparel-style categories already render a "sizes" size-selector among their
  // dynamic Details fields, writing to formValues.sizes. Only fall back to the
  // generic selector on the Pricing step when the category has no size field of
  // its own (and always in edit mode, where the Details step is skipped).
  const hasDynamicSizes = [...dynamicFields, ...optionalFields].some((f) => f.id === "sizes" || f.id === "waistSizes");
  const selectedSizes = (formValues["sizes"] as string[] | undefined) ?? [];
  // Edit mode: the listing's own category and sub-category, so its own questions and sizes are asked.
  const [editSeller, setEditSeller] = useState<{ categoryId: string; subCategoryId: string | null } | null>(null);
  // Whether that lookup has answered (or there was none to make): what the form saves depends on it, so the edit's
  // starting point is taken only once it has.
  const [editSellerDone, setEditSellerDone] = useState(false);
  useEffect(() => {
    if (!isEdit || !editing) return;
    if (!editing.category_id) { setEditSellerDone(true); return; }
    let live = true;
    void sellerIdsForCategoryId(editing.category_id)
      .then((r) => {
        if (!live) return;
        setEditSeller(r);
        if (r) { setSelectedCategory(r.categoryId); setSelectedSubCategory(r.subCategoryId); }
      })
      .catch(() => { /* the generic choices stay */ })
      .finally(() => { if (live) setEditSellerDone(true); });
    return () => { live = false; };
  }, [isEdit, editing]);
  // A listing saved without a category, or under the main one alone, is asked for it here (2026-12-20).
  const asksCategory = isEdit && editSellerDone && Boolean(editing) && (editSeller ? !editSeller.subCategoryId : !editing?.category_id);
  const editSub = editSeller?.subCategoryId ? getSubCategoryById(editSeller.categoryId, editSeller.subCategoryId, vocabulary) : undefined;
  const editSizeField = editSub?.fields?.find((f) => f.id === "sizes" && f.type === "size-selector");
  // Product, service or freelancer: the Pricing step and the save follow it (a service has no colour, sizes or
  // customisation switch). In edit mode the listing's own category decides.
  const listingCategory = category ?? (editSeller ? getCategoryById(editSeller.categoryId, vocabulary) ?? null : null);
  const isProductListing = (listingCategory?.type ?? "product") === "product";
  const unitChoices = unitOptionsFor(listingCategory?.id, listingCategory?.type, unit);
  // The Pricing step shows a colour only where the category asks one, and its customisation switch only where Details
  // didn't ask it (a listing in one of the old categories): one answer, asked once (upload QA L2, L4).
  const asksColour = [...dynamicFields, ...optionalFields].some((f) => f.id === "colors" || f.id === "color");
  const asksCustomization = dynamicFields.some((f) => f.id === "customizationAvailable");

  // The listing's columns as the form now has them: one mapping for every listing writer (lib/listingColumns.ts;
  // registration's first product uses it too): the columns, gender in the filter's words, every colour, and
  // `attributes` for the rest. MOQ is apart: a new listing and an edit save a blank one differently.
  const listingFields = () => {
    const cols = listingColumns(formValues, [...detailsFields, ...optionalOnly].map((f) => f.id), {
      subType: selectedSubType,
      subCategoryId: selectedSubCategory,
      subTypeFields: detailsFields,
    });
    // Empty selection persists as NULL rather than {}, so "no value specified" and "value explicitly cleared" read
    // the same downstream.
    const list = (a: string[]): string[] | null => (a.length > 0 ? a : null);
    const attributes = cols.attributes;
    if (sku.trim()) attributes.sku = sku.trim();
    return {
      name: productName,
      description: productDescription || null,
      price_value: price ? Number(price) : null,
      fabric: cols.fabric,
      gsm: cols.gsm,
      fit_type: cols.fit_type,
      gender: cols.gender,
      sizes: list(cols.sizes),
      colour: cols.colour,
      pattern: list(cols.pattern),
      occasion: list(cols.occasion),
      neck_type: cols.neck_type,
      sleeve_type: cols.sleeve_type,
      collar_type: cols.collar_type,
      country_of_origin: cols.country_of_origin,
      waist_sizes: list(cols.waist_sizes),
      lengths: list(cols.lengths),
      location: cols.location,
      attributes,
      // One answer: the Details question where it was asked, else (an edit) the Pricing step's switch.
      customization_available: isProductListing
        && (asksCustomization ? formValues["customizationAvailable"] === "true" : customizationAvailable),
      unit: unit || null,
    };
  };
  // Undefined leaves the saved one as it is: only a changed minimum is written, an emptied one as none.
  const editMoq = (): string | null | undefined => {
    const now = typeof formValues["moq"] === "string" ? formValues["moq"].trim() : "";
    return now === (editing?.moq ?? "").trim() ? undefined : now || null;
  };

  // An edit goes back to review only when something in it changed (2026-12-17: Save Changes on an untouched listing
  // used to send it to review all the same). What the save would write, and the photos and files, are compared with
  // the same taken once the listing has loaded into the form.
  const [editHydrated, setEditHydrated] = useState(false);
  const editFingerprint = isEdit && editing
    ? JSON.stringify([listingFields(), editMoq() ?? null, editMoq() === undefined, asksCategory && [selectedCategory, selectedSubCategory], images.map((i) => i.rowId ?? "new"), videoFiles.length, pdfFiles.length])
    : null;
  const [editBaseline, setEditBaseline] = useState<string | null>(null);
  useEffect(() => {
    if (editBaseline === null && editHydrated && editSellerDone && editFingerprint) setEditBaseline(editFingerprint);
  }, [editBaseline, editHydrated, editSellerDone, editFingerprint]);
  const editUnchanged = editBaseline !== null && editFingerprint === editBaseline;
  // The same without the price and its unit (Mitra, 2026-12-23: "the change in pricing doesnt have to go under the
  // review"): when only those changed, a live listing stays live (the database agrees: admin.listing_edit_rereview).
  const noPricing = (f: ReturnType<typeof listingFields>) => ({ ...f, price_value: null, unit: null });
  const editFingerprintNoPrice = isEdit && editing
    ? JSON.stringify([noPricing(listingFields()), editMoq() ?? null, editMoq() === undefined, asksCategory && [selectedCategory, selectedSubCategory], images.map((i) => i.rowId ?? "new"), videoFiles.length, pdfFiles.length])
    : null;
  const [editBaselineNoPrice, setEditBaselineNoPrice] = useState<string | null>(null);
  useEffect(() => {
    if (editBaselineNoPrice === null && editHydrated && editSellerDone && editFingerprintNoPrice) setEditBaselineNoPrice(editFingerprintNoPrice);
  }, [editBaselineNoPrice, editHydrated, editSellerDone, editFingerprintNoPrice]);
  const onlyPriceChanged = !editUnchanged && editBaselineNoPrice !== null && editFingerprintNoPrice === editBaselineNoPrice;
  // The chips the Pricing step offers, or null for none: the edited listing's own set; else, for a garment
  // without a size field, the generic letters. What's already chosen always stays visible.
  const pricingSizeBase: string[] | null = isEdit
    ? editSizeField?.options ?? (editSeller && editSeller.categoryId !== GARMENT_CATEGORY ? null : FALLBACK_SIZES)
    : !hasDynamicSizes && category?.id === GARMENT_CATEGORY ? FALLBACK_SIZES : null;
  const pricingSizes = pricingSizeBase
    ? [...pricingSizeBase, ...selectedSizes.filter((sz) => !pricingSizeBase.includes(sz))]
    : selectedSizes.length ? selectedSizes : null;
  const toggleSize = (size: string) =>
    handleFieldChange(
      "sizes",
      selectedSizes.includes(size) ? selectedSizes.filter((s) => s !== size) : [...selectedSizes, size],
    );

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  // Add real image Files (from drop or the file picker), capped at 6 photos in all. Storage takes pictures of
  // at most 10 MB (the bucket's limit since 2026-10-21), so a bigger one is refused here, with the reason.
  const addImageFiles = (files: File[]) => {
    // JPEG, PNG and WebP only (SH-058): BMP, TIFF and SVG passed `image/*` and the bucket refused them at Publish.
    const wrongType = files.filter((f) => f.type.startsWith("image/") && !isListingPhotoType(f.type));
    if (wrongType.length) toast.error("Add JPEG, PNG or WebP photos", { description: `${wrongType.map((f) => f.name).join(", ")} can't be used.` });
    const imgs = files.filter((f) => isListingPhotoType(f.type));
    const tooBig = imgs.filter((f) => f.size > MAX_IMAGE_BYTES);
    if (tooBig.length) toast.error(tooBig.length === 1 ? "This photo is over 10 MB" : "Some photos are over 10 MB", { description: "Add a smaller photo." });
    const fit = imgs.filter((f) => f.size <= MAX_IMAGE_BYTES);
    if (fit.length === 0) return;
    setImages((prev) => [...prev, ...fit.map((file) => ({ src: URL.createObjectURL(file), file }))].slice(0, 6));
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files?.length) addImageFiles(Array.from(e.dataTransfer.files));
  };

  const onPickImages = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) addImageFiles(Array.from(e.target.files));
    e.target.value = "";
  };

  const removeImage = (index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index));
  };

  // Each file is checked before it's accepted: a video the reel couldn't play, or a "PDF" that isn't one, is
  // refused here with the reason rather than after the listing is saved.
  const pickVideos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, Math.max(0, 3 - videoFiles.length));
    e.target.value = "";
    for (const file of files) {
      try {
        const probe = await validateVideoFile(file);
        setVideoFiles((prev) => [...prev, { file, probe }].slice(0, 3));
      } catch (err) {
        toast.error((err as Error).message, { description: (err as { detail?: string }).detail });
      }
    }
  };
  const pickPdfs = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, Math.max(0, MAX_PDFS - pdfFiles.length));
    e.target.value = "";
    for (const file of files) {
      try {
        await checkPdf(file);
        setPdfFiles((prev) => [...prev, file].slice(0, MAX_PDFS));
      } catch (err) {
        toast.error((err as Error).message, { description: "Add a PDF of at most 10 MB." });
      }
    }
  };

  const handleFieldChange = (fieldId: string, value: string | string[]) => {
    setFormValues((prev) => ({ ...prev, [fieldId]: value }));
  };

  const missingOn = (step: Step, publishing: boolean) =>
    missingRequired(step, { productName, photos: images.length, publishing, isProduct: isProductListing });

  const canProceed = () => {
    switch (currentStep) {
      case "category":
        return !!selectedCategory;
      case "subcategory":
        return true; // optional since 2026-12-20
      case "details":
        return missingOn("details", false).length === 0;
      case "images":
        return true;
      case "pricing":
        return true;
      default:
        return false;
    }
  };

  const goToNextStep = () => {
    const missing = missingOn(currentStep, false);
    if (missing.length) { setStepProblem(missing); return; }
    setStepProblem([]);
    const idx = steps.findIndex((s) => s.id === currentStep);
    if (idx < steps.length - 1) {
      setCurrentStep(steps[idx + 1].id);
    }
  };

  // The on-screen Previous is the same move as the phone's Back when this step was pushed; otherwise it pushes the step before.
  const goToPreviousStep = () => {
    setStepProblem([]);
    const idx = steps.findIndex((s) => s.id === currentStep);
    if (idx <= 0) return;
    if (wantedStep === currentStep) navigate(-1);
    else setCurrentStep(steps[idx - 1].id);
  };

  // Upload newly picked image Files to the product-images bucket under the vendor's own folder and return
  // their public URLs, in order. Every file gets a name of its own (2026-10-21): the name used to be its
  // index from 0, so a photo added while editing overwrote the listing's cover at <uid>/<pid>/0. Storage
  // also refuses to overwrite a picture a listing uses (migration 20261021100000), so no upsert.
  // Each photo is shrunk to 1600 px first, like every other upload (SH-061): 6 × 10 MB originals were served to buyers.
  // `stored` collects the paths written, so a failed Publish can remove them again (SH-058).
  const uploadImages = async (productId: string, files: File[], stored: string[] = []): Promise<string[]> => {
    const urls: string[] = [];
    for (const file of files) {
      let body: Blob = file;
      let ext = fileExt(file.name, "jpg");
      try {
        // JPEG, so the server can make the card thumbnail (product-thumbs reads JPEG and PNG, not WebP; review H-12).
        const shrunk = await shrinkImage(file, LISTING_PHOTO_MAX_SIDE, "jpeg");
        body = shrunk.blob;
        ext = shrunk.ext;
      } catch {
        // Couldn't be re-encoded here: the original goes up as it is (it is a JPEG, PNG or WebP under 10 MB).
      }
      const path = `${user!.id}/${productId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from("product-images").upload(path, body, { contentType: body.type || file.type || undefined });
      if (error) throw error;
      stored.push(path);
      urls.push(supabase.storage.from("product-images").getPublicUrl(path).data.publicUrl);
    }
    return urls;
  };

  // The edit form's photos, saved: rows the vendor removed are deleted (then their files), new files are
  // uploaded, and every photo's position follows the form's order. Removing or reordering a live listing's
  // photos sends it back to review (trg_product_images_rereview), as adding one always did.
  const saveEditedImages = async (productId: string) => {
    const before = editing?.imageRows ?? [];
    const keptIds = new Set(images.flatMap((i) => (i.rowId ? [i.rowId] : [])));
    const removed = before.filter((r) => !keptIds.has(r.id));
    const newFiles = images.flatMap((i) => (i.file ? [i.file] : []));
    if (removed.length === 0 && newFiles.length === 0
        && images.every((img, k) => img.rowId === before[k]?.id && before[k]?.position === k)) {
      return; // nothing changed
    }

    if (removed.length > 0) {
      const { data, error } = await supabase.from("product_images").delete()
        .eq("product_id", productId).in("id", removed.map((r) => r.id)).select("id");
      if (error) throw error;
      if ((data ?? []).length !== removed.length) throw new Error("Some photos couldn't be removed. Reload and try again.");
      // The rows are gone, so the files are no listing's now: remove the ones in this vendor's own folder
      // (not a photo linked from elsewhere, nor a second row's copy). A failure here only leaves a file behind.
      const base = supabase.storage.from("product-images").getPublicUrl("").data.publicUrl;
      const stillUsed = new Set(before.filter((r) => keptIds.has(r.id)).map((r) => r.url));
      const paths = removed.map((r) => r.url)
        .filter((u) => u.startsWith(`${base}${user!.id}/`) && !stillUsed.has(u))
        .map((u) => decodeURIComponent(u.slice(base.length)));
      if (paths.length) {
        const { error: rmErr } = await supabase.storage.from("product-images").remove(paths);
        if (rmErr) console.warn("[Upload] removed photos left in storage:", rmErr.message);
      }
    }

    const newUrls = await uploadImages(productId, newFiles);
    let next = 0;
    const order = images.map((img) => (img.file ? { url: newUrls[next++] } : { rowId: img.rowId! }));
    // Kept rows move to their place first; their positions can only shrink or swap, and position isn't unique.
    for (const [k, slot] of order.entries()) {
      if (!slot.rowId) continue;
      const was = before.find((r) => r.id === slot.rowId);
      if (was && was.position === k) continue;
      const { error } = await supabase.from("product_images").update({ position: k }).eq("id", slot.rowId);
      if (error) throw error;
    }
    const inserts = order.flatMap((slot, k) => (slot.url ? [{ product_id: productId, url: slot.url, position: k }] : []));
    if (inserts.length > 0) {
      const { error } = await supabase.from("product_images").insert(inserts);
      if (error) throw error;
    }
  };

  // Driven by the two action buttons: "Save as Draft" → draft (hidden),
  // "Publish" / "Save Changes" → under_review (queued for moderation).
  const handleSubmit = async (intent: "draft" | "review", e?: React.FormEvent) => {
    e?.preventDefault();
    if (submitting) return;

    // Services and freelancers are listings like any other since 2026-12-16 (upload QA H1): they used to be told
    // "submitted, pending review" while nothing was written, so a service seller had no listing, no embedding and no
    // lead alerts. They go to review and the buyer feeds the same way.
    if (!user) {
      toast.error("Sign in as a vendor to publish", { description: "Use the dev switcher (bottom-left) to sign in as Demo Vendor." });
      return;
    }
    // Nothing changed: nothing is written, so the listing keeps its place (a live one stays live). Publishing a draft
    // or resubmitting a rejected listing is a change of its own and still goes to review.
    const keepsStatus = intent === "review"
      ? editing?.status === "live" || editing?.status === "under_review" || editing?.status === "paused"
      : editing?.status === "draft";
    if (isEdit && editUnchanged && keepsStatus) {
      toast.info("No changes to save", { description: "Your listing stays as it is." });
      navigate("/products");
      return;
    }
    // Only the name, and a product's photo to publish, are needed (Mitra, 2026-12-20). A listing already out without a
    // photo can still be edited.
    const missingName = missingOn("details", false);
    if (missingName.length) {
      toast.error("Add the product name first");
      setStepProblem(missingName);
      setCurrentStep("details");
      return;
    }
    const missingPhoto = intent === "review" && (!isEdit || editing?.status === "draft") ? missingOn("images", true) : [];
    if (missingPhoto.length) {
      toast.error("Add a photo before publishing", { description: "Or use Save as Draft to finish it later." });
      setStepProblem(missingPhoto);
      setCurrentStep("images");
      return;
    }
    // Plan product-cap: block publishing a NEW listing beyond the vendor's cap
    // (drafts and edits are unaffected — a draft doesn't occupy a listing slot).
    // The form stays as it is (SH-059): it used to jump to /subscription and throw every answer away.
    if (intent === "review" && productCapReached) {
      toast.error("Product limit reached", {
        description: `Your plan allows ${productCap} listed products. Save this one as a draft now, and publish it after you upgrade.`,
      });
      return;
    }

    setSubmitting(true);
    try {
      // Respect the 24–48h moderation rule: a submitted listing is
      // 'under_review' (buyers can't see it yet); an explicit draft stays hidden.
      const nextStatus = intent === "draft" ? "draft" : "under_review";
      const pausedEdit = isEdit && editing?.status === "paused" && nextStatus === "under_review";
      // A live listing with only a new price stays live: nothing to review (2026-12-23).
      const livePriceEdit = isEdit && editing?.status === "live" && nextStatus === "under_review" && onlyPriceChanged;
      const fields = listingFields();
      const str = (id: string): string | null => {
        const v = formValues[id];
        return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
      };

      if (isEdit && editId) {
        // Edit: update the row, then the photos as the form now has them (saveEditedImages).
        const newCategory = asksCategory && selectedCategory ? await pickedCategoryId() : null;
        await updateProduct(editId, {
          ...fields,
          ...(newCategory ? { category_id: newCategory } : {}),
          moq: editMoq(),
          // A paused listing (over the plan's limit, subscriptions P4) stays paused: sending
          // it to review would count against the limit that paused it. The database marks
          // the edit, so it goes through review when the plan has room for it again.
          status: pausedEdit || livePriceEdit ? undefined : nextStatus,
        });
        await saveEditedImages(editId);
        await uploadMedia(editId, subNameForMedia());
        clearDraft();
        queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["vendor_dashboard"] }); // Seller Home's counts (SH-015)
        toast.success(livePriceEdit ? "Price updated" : "Product updated", {
          description: livePriceEdit
            ? "Your listing stays live with the new price."
            : pausedEdit && editing?.pausedBySeller
              ? "It stays out of stock until you show it again from Products."
              : pausedEdit
                ? "This listing is paused. It goes through review when your plan has room for it again."
                : nextStatus === "under_review" ? "Resubmitted for review (24–48h)." : "Saved as draft.",
        });
        navigate("/products");
        return;
      }

      const subName = pickedSubName();
      const category_id = await pickedCategoryId();

      // Photos first, then the listing (SH-058): the row used to be written first, so a failed photo left a listing
      // with no pictures holding a plan slot, and the still-filled form invited a second Publish. A failure now removes
      // the listing (if it was written) and every photo uploaded, and the form stays for another try.
      const productId = crypto.randomUUID();
      const storedPaths: string[] = [];
      let rowWritten = false;
      const undo = async () => {
        if (rowWritten) {
          const { error: delErr } = await supabase.from("products").delete().eq("id", productId);
          if (delErr) console.warn("[Upload] couldn't remove the half-saved listing:", delErr.message);
        }
        if (storedPaths.length) {
          const { error: rmErr } = await supabase.storage.from("product-images").remove(storedPaths);
          if (rmErr) console.warn("[Upload] photos left in storage:", rmErr.message);
        }
      };
      let urls: string[];
      try {
        urls = await uploadImages(productId, images.flatMap((i) => (i.file ? [i.file] : [])), storedPaths);
      } catch (e) {
        await undo();
        throw e;
      }

      const { data: inserted, error } = await supabase
        .from("products")
        .insert({
          id: productId,
          vendor_id: user.id,
          ...fields,
          currency: "₹",
          category_id,
          // Left blank, it stays blank ("Not specified" to buyers): it used to be saved as "2" (SH-055).
          moq: str("moq"),
          status: nextStatus,
        })
        .select("id")
        .single();
      if (error) { await undo(); throw error; }
      rowWritten = true;

      if (urls.length > 0) {
        const { error: imgErr } = await supabase
          .from("product_images")
          .insert(urls.map((url, position) => ({ product_id: inserted.id, url, position })));
        if (imgErr) { await undo(); throw imgErr; }
      }
      clearDraft();
      await uploadMedia(inserted.id, subName ?? category?.name ?? null);

      // Refresh any cached product lists so the vendor's Products page and the
      // buyer feed reflect the new row immediately.
      queryClient.invalidateQueries({ queryKey: ["products"] });
        queryClient.invalidateQueries({ queryKey: ["vendor_dashboard"] }); // Seller Home's counts (SH-015)

      toast.success(nextStatus === "draft" ? "Saved as draft" : "Product submitted for review", {
        description: nextStatus === "draft"
          ? "Only you can see it — publish it anytime from Products."
          : "It becomes visible to buyers once approved (24–48h).",
      });
      navigate("/products");
    } catch (err) {
      toast.error("Upload failed", { description: errorMessage(err) });
    } finally {
      setSubmitting(false);
      setMediaProgress(null);
    }
  };

  // The sub-category's name on an edit.
  const subNameForMedia = () => (pickedSubName() ?? editSub?.name ?? null);

  const pickedSubName = () =>
    selectedSubCategory ? category?.subCategories.find((s) => s.id === selectedSubCategory)?.name : undefined;
  // The sub-category the seller picked; without one, the main category itself (2026-12-20: it can be added later).
  // resolveCategoryId is only a fallback for a taxonomy row that isn't seeded: it guesses from words.
  const pickedCategoryId = async () => {
    const sub = pickedSubName();
    return (sub ? await resolveSubcategoryId(category?.name, sub) : await resolveParentCategoryId(category?.name))
      ?? (await resolveCategoryId(sub, category?.name, productName));
  };

  // Videos and PDFs, after the listing row exists. A failure here doesn't undo the saved listing: it says which
  // file didn't go, so the vendor can add it again from Edit.
  const uploadMedia = async (productId: string, categoryName: string | null) => {
    if (!user) return;
    const failed: string[] = [];
    for (const [i, { file, probe }] of videoFiles.entries()) {
      setMediaProgress(`Uploading video ${i + 1} of ${videoFiles.length}…`);
      try {
        await createProductVideo(user.id, {
          file,
          thumbnail: probe.poster ?? null,
          caption: productName.slice(0, 150),
          productId,
          category: categoryName ?? undefined,
          durationSeconds: Math.round(probe.durationSeconds),
          videoWidth: probe.width,
          videoHeight: probe.height,
          onProgress: (f) => setMediaProgress(`Uploading video ${i + 1} of ${videoFiles.length}… ${Math.round(f * 100)}%`),
        });
      } catch (err) {
        failed.push(`${file.name} (${errorMessage(err)})`);
      }
    }
    if (pdfFiles.length) {
      setMediaProgress("Uploading PDFs…");
      try {
        const { count } = await supabase.from("product_documents").select("*", { count: "exact", head: true }).eq("product_id", productId);
        await uploadProductDocuments(user.id, productId, pdfFiles, count ?? 0);
      } catch (err) {
        failed.push(`${pdfFiles.map((f) => f.name).join(", ")} (${errorMessage(err)})`);
      }
    }
    if (videoFiles.length) queryClient.invalidateQueries({ queryKey: ["product_videos"] });
    if (pdfFiles.length) queryClient.invalidateQueries({ queryKey: ["product_documents", productId] });
    if (failed.length) {
      toast.error("Some files didn't upload", { description: `${failed.join(", ")}. Your listing is saved; add them again from Edit.` });
    }
  };

  const handleCategorySelect = (categoryId: string) => {
    setSelectedCategory(categoryId);
    setSelectedSubCategory(null);
    setSelectedSubType(null);
    setFormValues({});
  };

  const handleSubCategorySelect = (subCategoryId: string) => {
    setSelectedSubCategory(subCategoryId);
    setSelectedSubType(null);
  };

  // A "product type" that a Details question asks fills that answer (upload QA M9): it used to be asked twice, and the
  // two answers could disagree ("Type: Tote Bag", "Bag Type: Backpack").
  const handleSubTypeSelect = (subType: string) => {
    setSelectedSubType(subType);
    if (!selectedCategory || !selectedSubCategory) return;
    const hit = subTypeAnswer(getFieldsForCategory(selectedCategory, selectedSubCategory, vocabulary), subType);
    if (hit) setFormValues((prev) => ({ ...prev, [hit.key]: hit.option }));
  };

  return (
    <DashboardLayout registrationBanner>
      <motion.div variants={reduced ? {} : page} initial="hidden" animate="show">
      {/* Page header */}
      <motion.div
        variants={section}
        className="mb-4 lg:mb-6"
      >
        <Link
          to="/products"
          className="mb-1 -mt-2 inline-flex min-h-10 items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground lg:mb-2"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Products
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          {isEdit ? "Edit Product" : category?.type === "service" ? "Add Service" : category?.type === "freelancer" ? "Add Profile" : "Upload Product"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {isEdit ? "Update your listing details, images, and pricing" : category ? `Adding to: ${category.name}` : "Select a category to get started"}
        </p>
        {/* A change to a live listing goes back to review, but for its price (2026-12-23): the database decides
            (admin.listing_edit_rereview), so say so before the seller saves. */}
        {isEdit && editing?.status === "live" && (
          <p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900" data-testid="edit-rereview-note">
            This listing is live. A new price goes live at once. If you change anything else, saving sends it back to review: buyers won't see it until it's approved (24–48h).
          </p>
        )}
      </motion.div>

      {restoredDraft && (
        <motion.div variants={section} className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-4 py-2.5 text-sm" data-testid="upload-draft-restored">
          <span className="text-muted-foreground">We kept what you typed before. Add the photos, videos and PDFs again.</span>
          <button type="button" onClick={startOver} className="font-semibold text-accent hover:underline">Start over</button>
        </motion.div>
      )}

      {/* Plan product-cap notice */}
      {productCapReached && (
        <motion.div variants={section} className="mb-6">
          <Link
            to="/subscription"
            className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3"
          >
            <span className="text-sm font-semibold text-amber-800">
              You've used all {productCap} product listings on your current plan. You can still save drafts — upgrade to publish more.
            </span>
            <span className="shrink-0 text-sm font-bold text-amber-900">Upgrade →</span>
          </Link>
        </motion.div>
      )}

      {/* Progress bar */}
      <motion.div variants={section} className="mb-6">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-muted-foreground">
            Step {currentStepIndex + 1} of {steps.length}
          </span>
          <span className="text-xs font-medium text-accent">
            {steps[currentStepIndex].label}
          </span>
        </div>
        <Progress value={progress} className="h-2" />
        <div className="mt-2 hidden justify-between sm:flex">
          {steps.map((step, index) => (
            <motion.button
              key={step.id}
              type="button"
              whileTap={TAP}
              transition={TAP_T}
              onClick={() => {
                if (index <= currentStepIndex || (index === currentStepIndex + 1 && canProceed())) {
                  setStepProblem([]);
                  setCurrentStep(step.id);
                }
              }}
              className={cn(
                "text-xs transition-colors",
                index <= currentStepIndex
                  ? "font-medium text-accent"
                  : "text-muted-foreground"
              )}
            >
              {step.label}
            </motion.button>
          ))}
        </div>
      </motion.div>

      <motion.form variants={section} onSubmit={(e) => handleSubmit("review", e)}>
        <AnimatePresence mode="wait">
          {/* Step 1: Category Selection */}
          {currentStep === "category" && (
            <motion.div
              key="category"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="rounded-xl border border-border bg-card p-4 lg:p-6"
            >
              <h2 className="mb-4 text-lg font-semibold text-card-foreground">
                What are you listing?
              </h2>
              <CategorySelector
                selectedCategory={selectedCategory}
                onSelectCategory={handleCategorySelect}
              />
            </motion.div>
          )}

          {/* Step 2: Sub-category Selection */}
          {currentStep === "subcategory" && selectedCategory && (
            <motion.div
              key="subcategory"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="rounded-xl border border-border bg-card p-4 lg:p-6"
            >
              <h2 className="mb-1 text-lg font-semibold text-card-foreground">
                Select Sub-category <span className="text-sm font-medium text-muted-foreground">(optional)</span>
              </h2>
              <p className="mb-4 text-xs text-muted-foreground">It helps the right buyers find you. You can add it later.</p>
              <SubCategorySelector
                categoryId={selectedCategory}
                selectedSubCategory={selectedSubCategory}
                onSelectSubCategory={handleSubCategorySelect}
                selectedSubType={selectedSubType}
                onSelectSubType={handleSubTypeSelect}
              />
            </motion.div>
          )}

          {/* Step 3: Product/Service Details */}
          {currentStep === "details" && (
            <motion.div
              key="details"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-4 lg:space-y-6"
            >
              {/* The name is all this step needs; the rest waits in closed sections (Mitra, 2026-12-20). */}
              <div className="rounded-xl border border-border bg-card p-4 lg:p-6">
                <div className="space-y-2">
                  <Label htmlFor="name">
                    {category?.type === "service" ? "Service Name" : category?.type === "freelancer" ? "Profile Title" : "Product Name"}
                    <span className="ml-1 text-destructive">*</span>
                  </Label>
                  <Input
                    id="name"
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder={nameExampleFor(category?.id, category?.type)}
                  />
                </div>
              </div>

              <div>
                <h2 className="text-sm font-semibold text-foreground">Add more details</h2>
                <p className="text-xs text-muted-foreground">None of this is needed to publish. Fill it in now, or later from Edit.</p>
              </div>

              {asksCategory && (
                <OptionalSection
                  title="Category"
                  hint="Buyers browse by category, so this listing is easier to find with one"
                  filled={(selectedCategory ? 1 : 0) + (selectedSubCategory ? 1 : 0)}
                >
                  <CategoryDropdowns
                    category={selectedCategory}
                    subCategory={selectedSubCategory}
                    onCategory={(id) => { setSelectedCategory(id); setSelectedSubCategory(null); }}
                    onSubCategory={setSelectedSubCategory}
                  />
                </OptionalSection>
              )}

              <OptionalSection
                title="Description"
                hint="What it is, what sets it apart, and your SKU"
                filled={(productDescription.trim() ? 1 : 0) + (sku.trim() ? 1 : 0)}
              >
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="description">Description</Label>
                    <Textarea
                      id="description"
                      value={productDescription}
                      onChange={(e) => setProductDescription(e.target.value)}
                      maxLength={1000}
                      placeholder={
                        category?.type === "service"
                          ? "Describe your service, capabilities, and what sets you apart..."
                          : "Describe your product, specifications, and unique features..."
                      }
                      className="min-h-[100px]"
                    />
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Use buyer-friendly language and highlight differentiators.</span>
                      <span>{productDescription.length}/1000</span>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sku">SKU / Reference ID</Label>
                    <Input
                      id="sku"
                      value={sku}
                      onChange={(e) => setSku(e.target.value)}
                      placeholder="e.g., FCT-001"
                    />
                  </div>
                </div>
              </OptionalSection>

              {/* The sub-category's own questions */}
              {detailsFields.length > 0 && (
                <OptionalSection
                  title={category?.type === "service" ? "Service Details" : category?.type === "freelancer" ? "Profile Details" : "Specifications"}
                  hint="What buyers filter and compare by"
                  filled={answeredCount(detailsFields, formValues)}
                >
                  <DynamicFormFields fields={detailsFields} values={formValues} onChange={handleFieldChange} />
                </OptionalSection>
              )}

              {/* The category-wide ones */}
              {optionalOnly.length > 0 && (
                <OptionalSection title="Additional specifications" filled={answeredCount(optionalOnly, formValues)}>
                  <DynamicFormFields fields={optionalOnly} values={formValues} onChange={handleFieldChange} />
                </OptionalSection>
              )}
            </motion.div>
          )}

          {/* Step 4: Images */}
          {currentStep === "images" && (
            <motion.div
              key="images"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="rounded-xl border border-border bg-card p-4 lg:p-6"
            >
              <h2 className="mb-4 text-lg font-semibold text-card-foreground">
                {category?.type === "service" ? "Portfolio Images" : category?.type === "freelancer" ? "Profile & Work Samples" : "Product Images"}
                {isProductListing && <span className="ml-1 text-destructive">*</span>}
              </h2>
              <div
                className={cn(
                  "relative rounded-lg border-2 border-dashed p-6 text-center transition-all lg:p-8",
                  dragActive
                    ? "border-accent bg-accent/5"
                    : "border-border hover:border-accent/50"
                )}
                onDragEnter={handleDrag}
                onDragLeave={handleDrag}
                onDragOver={handleDrag}
                onDrop={handleDrop}
              >
                <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-secondary lg:mb-4 lg:h-12 lg:w-12">
                  <UploadIcon className="h-5 w-5 text-muted-foreground lg:h-6 lg:w-6" />
                </div>
                {/* A phone has nothing to drag (plain words, 2026-12-23). */}
                <p className="mb-1 text-sm font-medium text-foreground lg:mb-2">
                  <span className="lg:hidden">Add photos</span>
                  <span className="hidden lg:inline">Drag and drop images here</span>
                </p>
                <p className="mb-3 text-xs text-muted-foreground lg:mb-4">
                  JPG, PNG, WebP, MP4, PDF up to 10MB (max 6 images, 3 videos, 3 PDFs)
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept={LISTING_PHOTO_ACCEPT}
                    multiple
                    className="hidden"
                    onChange={onPickImages}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => imageInputRef.current?.click()}
                  >
                    <Image className="mr-2 h-4 w-4" />
                    Browse Images
                  </Button>
                  <label className="inline-flex cursor-pointer items-center rounded-md border border-border bg-background px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent/5">
                    <input
                      type="file"
                      accept="video/mp4,video/webm"
                      multiple
                      className="hidden"
                      data-testid="product-video-input"
                      onChange={pickVideos}
                    />
                    <Video className="mr-2 h-4 w-4" />
                    Add Video
                  </label>
                  <label className="inline-flex cursor-pointer items-center rounded-md border border-border bg-background px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent/5">
                    <input
                      type="file"
                      accept="application/pdf"
                      multiple
                      className="hidden"
                      data-testid="product-pdf-input"
                      onChange={pickPdfs}
                    />
                    <FileText className="mr-2 h-4 w-4" />
                    Add PDF
                  </label>
                </div>
              </div>

              {images.length > 0 && (
                <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6 lg:gap-4">
                  {images.map(({ src, rowId }, index) => (
                    <motion.div
                      key={rowId ?? src}
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="group relative aspect-square overflow-hidden rounded-lg border border-border"
                    >
                      <img
                        src={cdnUrl(src)}
                        alt={`Image ${index + 1}`}
                        className="h-full w-full object-cover"
                      />
                      {index === 0 && (
                        <span className="absolute bottom-1 left-1 rounded bg-accent px-1 py-0.5 text-[8px] font-medium text-accent-foreground lg:px-1.5 lg:text-[10px]">
                          Main
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => removeImage(index)}
                        aria-label={`Remove image ${index + 1}`}
                        className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-destructive text-destructive-foreground"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </motion.div>
                  ))}
                </div>
              )}

              {(videoFiles.length > 0 || pdfFiles.length > 0) && (
                <div className="mt-4 space-y-3">
                  {videoFiles.length > 0 && (
                    <div>
                      <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Videos</p>
                      <p className="mb-2 text-xs text-muted-foreground">Each goes to Cosora's review as a Video Closeup of this listing, and shows on the listing once approved.</p>
                      <div className="flex flex-wrap gap-2">
                        {videoFiles.map(({ file, probe }, index) => (
                          <span key={`${file.name}-${index}`} className="inline-flex items-center rounded-full border border-border bg-muted px-3 py-1 text-xs text-foreground">
                            <Video className="mr-1 h-3 w-3 text-accent" />
                            {file.name} · {Math.round(probe.durationSeconds)}s
                            <button type="button" aria-label={`Remove ${file.name}`} onClick={() => setVideoFiles((prev) => prev.filter((_, i) => i !== index))} className="ml-1.5 text-muted-foreground hover:text-foreground">
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {pdfFiles.length > 0 && (
                    <div>
                      <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">PDFs</p>
                      <div className="flex flex-wrap gap-2">
                        {pdfFiles.map((file, index) => (
                          <span key={`${file.name}-${index}`} className="inline-flex items-center rounded-full border border-border bg-muted px-3 py-1 text-xs text-foreground">
                            <FileText className="mr-1 h-3 w-3 text-accent" />
                            {file.name} · {fileSizeLabel(file.size)}
                            <button type="button" aria-label={`Remove ${file.name}`} onClick={() => setPdfFiles((prev) => prev.filter((_, i) => i !== index))} className="ml-1.5 text-muted-foreground hover:text-foreground">
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          )}

          {/* Step 5: Pricing */}
          {currentStep === "pricing" && (
            <motion.div
              key="pricing"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="grid gap-4 lg:grid-cols-2 lg:gap-6"
            >
              <div className="rounded-xl border border-border bg-card p-4 lg:p-6">
                <h2 className="mb-4 text-lg font-semibold text-card-foreground">
                  Pricing
                </h2>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="price">
                      {category?.type === "service" ? "Starting Price" : "Price per Unit"}
                      <span className="ml-1 font-normal text-muted-foreground">(optional)</span>
                    </Label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                        ₹
                      </span>
                      <Input
                        id="price"
                        type="number"
                        className="pl-7"
                        value={price}
                        onChange={(e) => setPrice(e.target.value)}
                        placeholder="0.00"
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">Left blank, buyers see "Price on request".</p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="unit">Unit</Label>
                    <Select value={unit} onValueChange={setUnit}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select unit" />
                      </SelectTrigger>
                      <SelectContent>
                        {unitChoices.map((u) => (
                          <SelectItem key={u.value} value={u.value}>{u.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Sizes + customization. Both drive the buyer's product-scoped
                    Request Quotation form: sizes populate its size/quantity rows,
                    and the toggle decides whether it offers customization at all. */}
                {isProductListing && (hasDynamicSizes || pricingSizes || asksColour || (isEdit && resolveColour(formValues)) || !asksCustomization) && <div className="mt-6 space-y-4 border-t border-border pt-6">
                  {!hasDynamicSizes && pricingSizes && (
                    <div className="space-y-2">
                      <Label>{editSizeField?.label ?? "Available sizes"}</Label>
                      <div className="flex flex-wrap gap-2">
                        {pricingSizes.map((size) => {
                          const isSelected = selectedSizes.includes(size);
                          return (
                            <button
                              key={size}
                              type="button"
                              onClick={() => toggleSize(size)}
                              className={cn(
                                "flex h-10 min-w-[40px] items-center justify-center rounded-lg border px-3 text-sm font-medium transition-all",
                                isSelected
                                  ? "border-accent bg-accent text-accent-foreground"
                                  : "border-border bg-card text-foreground hover:border-accent/50 hover:bg-accent/5",
                              )}
                            >
                              {size}
                              {isSelected && <Check className="ml-1 h-3 w-3" />}
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {selectedSizes.length > 0
                          ? `Selected: ${selectedSizes.join(", ")}`
                          : "Optional. Buyers pick from these when requesting a quotation."}
                      </p>
                    </div>
                  )}

                  {hasDynamicSizes && (
                    <div className="space-y-1">
                      <Label>Available sizes</Label>
                      <p className="text-xs text-muted-foreground">
                        {selectedSizes.length > 0
                          ? `${selectedSizes.join(", ")} (set in Details)`
                          : "None selected. Go back to Details to choose sizes."}
                      </p>
                    </div>
                  )}

                  {(asksColour || (isEdit && resolveColour(formValues))) && <div className="space-y-1">
                    <Label>Colour</Label>
                    <p className="text-xs text-muted-foreground">
                      {resolveColour(formValues) ?? "Not set. Buyers see no colour on this listing."}
                    </p>
                  </div>}

                  {!asksCustomization && <div className="flex items-start justify-between gap-4">
                    <div className="space-y-0.5">
                      <Label htmlFor="customization">Customization available</Label>
                      <p className="text-xs text-muted-foreground">
                        Let buyers send custom design notes and reference images with a quote request.
                      </p>
                    </div>
                    <Switch
                      id="customization"
                      checked={customizationAvailable}
                      onCheckedChange={setCustomizationAvailable}
                    />
                  </div>}
                </div>}
              </div>

              <div className="space-y-4 lg:space-y-6">
                {/* Summary */}
                <div className="rounded-xl border border-accent/30 bg-accent/5 p-4 lg:p-6">
                  <h3 className="mb-3 text-sm font-semibold text-foreground">
                    Listing Summary
                  </h3>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between gap-3">
                      <span className="shrink-0 text-muted-foreground">Category</span>
                      <span className="min-w-0 text-right font-medium text-foreground">{category?.name}</span>
                    </div>
                    {selectedSubCategory && (
                      <div className="flex justify-between gap-3">
                        <span className="shrink-0 text-muted-foreground">Sub-category</span>
                        <span className="min-w-0 text-right font-medium text-foreground">
                          {category?.subCategories.find((s) => s.id === selectedSubCategory)?.name}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between gap-3">
                      <span className="shrink-0 text-muted-foreground">Name</span>
                      <span className="min-w-0 break-words text-right font-medium text-foreground" data-no-translate>
                        {productName || "—"}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Images</span>
                      <span className="font-medium text-foreground">{images.length}/6</span>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {stepProblem.length > 0 && (
          <p role="alert" className="mt-6 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-2.5 text-sm text-destructive" data-testid="upload-step-problem">
            {stepProblem[0] === "Product photo" ? "Add at least one product photo to publish." : "Add the product name to continue."}
          </p>
        )}

        {/* The category steps' Continue stays on screen (Mitra, 2026-12-20): it was under the whole list, a long scroll
            after the pick. */}
        {(currentStep === "category" || currentStep === "subcategory") ? (
          <PinnedBar sidebar>
            <div className="flex items-center gap-3">
              {currentStep === "subcategory" && (
                <button
                  type="button"
                  onClick={goToPreviousStep}
                  aria-label="Previous"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-border bg-background text-foreground"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
              )}
              <div className="min-w-0 flex-1" aria-live="polite">
                {category ? (
                  <>
                    <p className="text-[11px] text-muted-foreground">Selected</p>
                    <p className="truncate text-sm font-bold text-foreground">
                      <span>{category.name}</span>
                      {currentStep === "subcategory" && selectedSubCategory && (
                        <span className="font-medium text-muted-foreground">{" · "}<span>{pickedSubName()}</span></span>
                      )}
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground">Pick a category to continue</p>
                )}
              </div>
              <button
                type="button"
                onClick={goToNextStep}
                disabled={!canProceed()}
                className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-md bg-brand-vendor px-6 text-sm font-semibold text-white transition-colors hover:bg-brand-vendor-deep disabled:cursor-not-allowed disabled:opacity-50"
              >
                Continue
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </PinnedBar>
        ) : (<>
        {/* Navigation buttons */}
        {/* On the last step the two save buttons take their own full-width row on a phone (2026-12-14): beside
            Previous they ran past a 360 px screen. */}
        <motion.div variants={section} className="mt-6 flex flex-wrap items-center justify-between gap-3 sm:flex-nowrap sm:gap-4">
          <motion.button
            type="button"
            whileTap={TAP}
            transition={TAP_T}
            onClick={goToPreviousStep}
            disabled={currentStepIndex === 0}
            className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent/5 disabled:opacity-50"
          >
            <ChevronLeft className="h-4 w-4" />
            Previous
          </motion.button>

          <div className={currentStep === "pricing" ? "flex w-full gap-2 sm:w-auto" : "flex gap-2"}>
            {currentStep === "pricing" ? (
              <>
                <motion.button type="button" onClick={() => handleSubmit("draft")} whileTap={TAP} transition={TAP_T} disabled={submitting} className="inline-flex flex-1 items-center justify-center whitespace-nowrap rounded-md border border-border bg-background px-4 py-2.5 sm:flex-none sm:px-6 text-sm font-medium text-foreground transition-colors hover:bg-accent/5 disabled:opacity-60">
                  {submitting ? "Saving…" : "Save as Draft"}
                </motion.button>
                <motion.button type="submit" whileTap={TAP} transition={TAP_T} disabled={submitting} className="inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md bg-brand-vendor px-4 py-2.5 sm:flex-none sm:px-6 text-sm font-semibold text-white transition-colors hover:bg-brand-vendor-deep disabled:opacity-60">
                  <Check className="h-4 w-4 shrink-0" />
                  {mediaProgress ?? (isEdit ? (submitting ? "Saving…" : "Save Changes") : submitting ? "Publishing…" : "Publish")}
                </motion.button>
              </>
            ) : (
              <motion.button
                type="button"
                whileTap={TAP}
                transition={TAP_T}
                onClick={goToNextStep}
                className="inline-flex items-center justify-center gap-2 rounded-md bg-brand-vendor px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-vendor-deep disabled:opacity-50"
              >
                Continue
                <motion.span whileHover={{ x: 3 }} transition={{ ease: E, duration: 0.2 }}>
                  <ArrowRight className="h-4 w-4" />
                </motion.span>
              </motion.button>
            )}
          </div>
        </motion.div>
        </>)}
      </motion.form>
      </motion.div>
    </DashboardLayout>
  );
};

export default Upload;
