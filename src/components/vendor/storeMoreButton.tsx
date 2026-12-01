import { lazy, Suspense, useState } from "react";
import { MoreVertical } from "lucide-react";

const StoreMoreMenu = lazy(() => import("./StoreMoreMenu"));

/** The 3-dot button's own properties, the same before and after the menu loads. */
export const STORE_MORE_BUTTON = {
  "aria-label": "More",
  "data-testid": "vendor-more-menu",
  className: "flex h-8 w-8 items-center justify-center rounded-full bg-black/30 text-white backdrop-blur hover:bg-black/45 transition-colors",
  children: <MoreVertical className="h-4 w-4" />,
} as const;

/**
 * The store's 3-dot button. Its menu loads on the first tap and opens as soon as it has (phone speed, 2026-12-01): the
 * menu library was 17 KB of every store visit.
 */
export function StoreMoreButton({ vendorId }: { vendorId: string }) {
  const [opened, setOpened] = useState(false);
  const button = <button {...STORE_MORE_BUTTON} aria-haspopup="menu" onClick={() => setOpened(true)} />;
  return opened ? <Suspense fallback={button}><StoreMoreMenu vendorId={vendorId} /></Suspense> : button;
}
