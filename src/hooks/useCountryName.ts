import { useEffect, useState } from "react";
import { isInternationalSupplier } from "@/lib/queries/products";

/**
 * A seller's country in the reader's language, for a registered seller outside India; undefined otherwise, and while
 * the country list loads. Only such a store loads the list (7 KB; phone speed, 2026-12-01).
 */
export function useCountryName(code: string | null | undefined, lang: string): string | undefined {
  const [name, setName] = useState<string>();
  useEffect(() => {
    let current = true;
    setName(undefined);
    if (isInternationalSupplier(code)) {
      import("@/data/countries").then((m) => { if (current) setName(m.countryName(code, lang)); }).catch(() => undefined);
    }
    return () => { current = false; };
  }, [code, lang]);
  return name;
}
