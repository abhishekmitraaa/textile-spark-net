import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Vocabulary } from "@/data/sellerCategories";
import { useLang } from "@/lib/i18n";

/**
 * The listing form's questions for one category, which label a product's other answers on its page; null until they
 * have loaded. The questions (every category's: 33 KB) load after the product itself (phone speed, 2026-12-01): they
 * only add rows to the specifications, below the first screen. A failed read falls back to the app's own list.
 */
export function useCategoryVocabulary(categoryName: string | null | undefined): Vocabulary | null {
  const lang = useLang();
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["category_vocabulary", categoryName, lang],
    queryFn: async () => (await import("./attributeDefinitions")).loadCategoryVocabulary(qc, categoryName as string, lang),
    enabled: Boolean(categoryName),
    staleTime: 10 * 60 * 1000,
    // Rebuilt from rows already compared by their own query; its icons are components, which can't be compared.
    structuralSharing: false,
  });
  return data ?? null;
}
