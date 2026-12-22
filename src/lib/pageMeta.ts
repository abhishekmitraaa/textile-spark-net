import { useEffect, useSyncExternalStore } from "react";
import type { Seo } from "@/lib/seo";

/**
 * The words in the browser's tab, a search result and a link preview (buyer check, 2026-12-22). `<PageMeta>` writes the
 * route's row of src/lib/seo.ts; a page that knows more (a product's name, a store's city) says it here while it is on
 * screen. Fields left out keep the route's own.
 */
export type PageMetaValue = Partial<Seo> & {
  /** Facts for search engines (src/lib/structuredData.ts). */
  jsonLd?: object[];
};

let current: PageMetaValue | null = null;
const listeners = new Set<() => void>();
const set = (next: PageMetaValue | null) => { current = next; listeners.forEach((l) => l()); };

/** Null while the page is still finding out. */
export function usePageMeta(value: PageMetaValue | null): void {
  const key = value ? JSON.stringify(value) : "";
  useEffect(() => {
    if (!key) return;
    const mine = JSON.parse(key) as PageMetaValue;
    set(mine);
    return () => { if (current === mine) set(null); };
  }, [key]);
}

export function usePageMetaOverride(): PageMetaValue | null {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => current, () => null);
}
