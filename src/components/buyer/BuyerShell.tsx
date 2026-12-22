import { ReactNode, useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useUserRole } from "@/contexts/UserRoleContext";
import { routeSide } from "@/lib/sellerRoutes";
import { DisplaySide } from "@/contexts/DisplaySideContext";
import BuyerTopBar from "./BuyerTopBar";
import { OwnHeaderPage } from "./OwnHeaderPage";
import { BuyerFooter, hasBuyerFooter } from "./BuyerFooter";
import ToTopButton from "./ToTopButton";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import BuyerSignupGate from "@/components/auth/BuyerSignupGate";

interface BuyerShellProps {
  children: ReactNode;
}

/**
 * Page frame for all buyer-side routes.
 *
 * This intentionally does NOT use DashboardLayout / DashboardHeader —
 * those are vendor-branded (vendor logo, vendor sidebar, vendor search
 * copy) and rendering them on buyer pages produced a duplicate top bar
 * (DashboardHeader stacked above BuyerTopBar).
 *
 * BuyerShell owns:
 *  - BuyerTopBar (logo, search, bookmark, drawer) — sticky, one instance
 *  - Page content area with correct top/bottom padding for the fixed
 *    bottom nav on mobile
 *  - MobileBottomNav (already role-aware; reused as-is)
 *  - BuyerFooter on public pages: links to the main sections and the company lines
 *  - ToTop button (global pattern per buyer-side documentation Section 1.3:
 *    "appears on all pages when user scrolls down")
 *  - BuyerSignupGate: an account that hasn't finished buyer sign-up is sent back to it (switch buyer_signup_required)
 *
 * Desktop has no sidebar in the buyer experience by design — the
 * BuyerTopBar's drawer covers secondary navigation instead, so content
 * gets the full viewport width up to its own max-w containers.
 */
/**
 * What every buyer page needs whatever its own frame: the side the address decides and the sign-up gate. BuyerShell is
 * this plus the top bar and bottom bar; a buyer page with its own frame (Trends, Following › View All, Search, a seller's
 * store, the reel, chats, the profile pages) wraps in this (2026-11-19, review M-12, M-13: they skipped both).
 *
 * `ownHeader`: the page has only its own "← Edit profile" bar, so a laptop gets the Cosora bar above it
 * (<OwnHeaderPage>). Not for a page that already draws the bar (Trends, Search Results, chats).
 */
export function BuyerFrame({ children, ownHeader = false }: { children: ReactNode; ownHeader?: boolean }) {
  const { pathname } = useLocation();
  const { role, setRole, vendorRegistered } = useUserRole();

  // The address decides the side (SH-004): a buyer page shows the buyer menu, also after Forward from a seller page.
  // Only for a registered seller, as the switch itself (MPF-22): anyone else would be moved to the buyer side and never
  // moved back, since DashboardLayout claims the seller side for registered sellers only.
  useEffect(() => {
    if (routeSide(pathname) === "buyer" && role === "seller" && vendorRegistered) setRole("buyer");
  }, [pathname, role, vendorRegistered, setRole]);

  // Drawn as the buyer side from the first render (review L-70): until the effect above moved the role, a buyer page
  // reached by Back from the seller side drew the seller's bottom bar for a moment. The same rule as the effect.
  const buyerSide = routeSide(pathname) === "buyer" && (role === "buyer" || vendorRegistered);
  return (
    <DisplaySide side={buyerSide ? "buyer" : null}>
      <BuyerSignupGate>{ownHeader ? <OwnHeaderPage>{children}</OwnHeaderPage> : children}</BuyerSignupGate>
    </DisplaySide>
  );
}

export default function BuyerShell({ children }: BuyerShellProps) {
  const footer = hasBuyerFooter(useLocation().pathname);
  return (
    <BuyerFrame>
      <div className="min-h-screen bg-white">
        <BuyerTopBar />
        {/* A page with the footer is at least a screen tall, so the footer isn't seen before the page has loaded. */}
        <main className={footer ? "min-h-screen pb-8 lg:pb-12" : "pb-20 lg:pb-10"}>
          {children}
        </main>
        <BuyerFooter />
        <MobileBottomNav />
        <ToTopButton />
      </div>
    </BuyerFrame>
  );
}