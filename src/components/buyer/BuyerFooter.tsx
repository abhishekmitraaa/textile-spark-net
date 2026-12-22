import { Suspense } from "react";
import { useLocation } from "react-router-dom";
import { lazyExtra } from "@/lib/lazyPage";

// Loaded after the page (the first script has a budget: scripts/perf/budget.json); a public page's HTML already carries
// it. A file that can't be fetched leaves the page without a foot, never without the page.
const BuyerFooterLinks = lazyExtra(() => import("./BuyerFooterLinks"));

/**
 * The foot of every public buyer page (buyer check, 2026-12-22): the main sections as real links, then who runs Cosora.
 * Trends, Sale, Video Close-Ups, Services and Freelancers were reachable only from a tab or the menu, so a search engine
 * found few ways to them, and a visitor at the end of a long page had none. Not on an account's own pages: they are
 * tasks, and nothing on them is for search.
 *
 * It sits under a page at least a screen tall (its frames see to that), so it never shows while the page is loading and
 * then jumps away.
 */
const PUBLIC_PAGE = /^\/(home\/(new-arrivals|trends|sale)|categories|cosora-studio|search\/results|product\/|vendor\/|services|freelancers)/;

/** Whether this address ends with the footer, for a frame that leaves less space under such a page. */
export const hasBuyerFooter = (pathname: string) => PUBLIC_PAGE.test(pathname);

export function BuyerFooter() {
  const { pathname } = useLocation();
  if (!hasBuyerFooter(pathname)) return null;
  // The space it will take, so the page doesn't grow under someone who is already at its end.
  return (
    <Suspense fallback={<div className="min-h-[640px] lg:min-h-[360px]" />}>
      <BuyerFooterLinks />
    </Suspense>
  );
}
