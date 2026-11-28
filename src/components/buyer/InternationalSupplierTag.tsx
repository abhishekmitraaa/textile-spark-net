import { Globe } from "lucide-react";
import { cn } from "@/lib/utils";
import { isInternationalSupplier } from "@/lib/queries/products";

// ─────────────────────────────────────────────────────────────
// "International supplier" (Mitra, 2026-11-13, D10): shown for a registered seller outside India, on product
// cards and on the store. The code comes from registeredCountry() / feed_products' vendor_country_code, so a
// seller still waiting for Cosora's approval shows no label, matching the Supplier location filter.
// ─────────────────────────────────────────────────────────────

interface Props {
  countryCode: string | null | undefined;
  /**
   * The country's name to add ("International supplier · United Arab Emirates"): the store header, which looks it up
   * with `countryName()` from data/countries.ts in the reader's language. Passed in so the country list stays out of
   * the first script, where this tag is (product cards; performance audit 2026-11-29, R-9).
   */
  countryName?: string;
  className?: string;
}

export default function InternationalSupplierTag({ countryCode, countryName: country, className }: Props) {
  if (!isInternationalSupplier(countryCode)) return null;
  return (
    <span
      data-testid="international-supplier"
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-full bg-brand-vendor/10 px-1.5 py-0.5 font-semibold text-brand-vendor",
        className,
      )}
    >
      <Globe className="h-3 w-3 shrink-0" aria-hidden />
      <span className="truncate">International supplier</span>
      {country && <span className="truncate" data-no-translate> · {country}</span>}
    </span>
  );
}
