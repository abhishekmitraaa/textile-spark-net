import { useEffect } from "react";

/**
 * Seller colours for everything on <body> while a seller page shows: its dialogs and sheets (drawn outside the page), and
 * the ring a field gets while it is typed in. DashboardLayout calls it; a seller page without that frame (registration,
 * the seller landing page, a printed bill) calls it itself. Without it those rings and ticks were the buyer's coral
 * (seller check, 2026-12-23).
 */
export function useVendorTheme() {
  useEffect(() => {
    document.body.classList.add("vendor-theme");
    return () => document.body.classList.remove("vendor-theme");
  }, []);
}
