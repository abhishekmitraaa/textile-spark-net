import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { usePageMetaOverride } from "@/lib/pageMeta";

/**
 * Keeps the tab's title, the description, the canonical address, the link preview and the robots tag true to the page
 * on screen. The page's HTML already carries its own (scripts/route-pages.mjs); this is for moving on from it, so the
 * table loads after the page, never with the first script.
 */
export default function PageMeta() {
  const { pathname } = useLocation();
  const override = usePageMetaOverride();
  useEffect(() => {
    let gone = false;
    void Promise.all([import("@/lib/seo"), pathname === "/" ? import("@/lib/structuredData") : null]).then(([seo, ld]) => {
      if (gone) return;
      const { jsonLd, ...said } = override ?? {};
      seo.applyPageMeta({ ...seo.seoFor(pathname), ...said }, jsonLd ?? ld?.HOME_LD ?? []);
    }).catch(() => { /* A replaced deploy's file: the page keeps the words it has. */ });
    return () => { gone = true; };
  }, [pathname, override]);
  return null;
}
