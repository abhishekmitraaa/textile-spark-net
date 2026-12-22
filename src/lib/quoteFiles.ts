import { supabase } from "@/lib/supabase";

/**
 * The photo or PDF a seller sends with a quote (Mitra, 2026-12-23, seller suggestion 8). One per quote, in the private
 * `quote-files` bucket under the seller's own folder; whoever may read the quote may read the file
 * (quote_file_read_allowed(), migration 20261223100000), through a short-lived signed address.
 */
export const QUOTE_FILE_BUCKET = "quote-files";

/** The quote form's answers (components/vendor/QuoteFormFields.tsx). */
export interface QuoteFormState {
  price: string;
  moq: string;
  leadTime: string;
  comment: string;
  file: File | null;
}

export const EMPTY_QUOTE_FORM: QuoteFormState = { price: "", moq: "", leadTime: "", comment: "", file: null };
export const QUOTE_FILE_ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";
const MAX_BYTES = 10 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };

/** Why a file can't go with a quote, in words for the seller, or null when it can. */
export function quoteFileProblem(file: File): string | null {
  if (!TYPES[file.type]) return "Choose a photo (JPEG, PNG or WebP) or a PDF.";
  if (file.size > MAX_BYTES) return "The file is over 10 MB. Choose a smaller one.";
  return null;
}

/** The file's name as the buyer sees it: kept short, the path left out. */
export function quoteFileName(file: File): string {
  const name = file.name.replace(/[\\/]/g, " ").trim() || `quote.${TYPES[file.type] ?? "file"}`;
  return name.length > 120 ? `${name.slice(0, 100)}…${name.slice(-15)}` : name;
}

/** Uploads the file into the seller's folder and returns its path in the bucket. */
export async function uploadQuoteFile(vendorId: string, rfqId: string, file: File): Promise<string> {
  const path = `${vendorId}/${rfqId}/${crypto.randomUUID()}.${TYPES[file.type] ?? "bin"}`;
  const { error } = await supabase.storage.from(QUOTE_FILE_BUCKET).upload(path, file, { contentType: file.type });
  if (error) throw error;
  return path;
}

/** Removes a file that never made it onto a quote (the quote failed to save). A failure only leaves a file behind. */
export async function removeQuoteFile(path: string): Promise<void> {
  const { error } = await supabase.storage.from(QUOTE_FILE_BUCKET).remove([path]);
  if (error) console.warn("[quoteFiles] left in storage:", error.message);
}

/** A five-minute address for the file, for the seller who sent it, the buyer it went to, or Cosora's staff. */
export async function quoteFileUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from(QUOTE_FILE_BUCKET).createSignedUrl(path, 300);
  if (error || !data?.signedUrl) throw error ?? new Error("The file couldn't be opened");
  return data.signedUrl;
}
