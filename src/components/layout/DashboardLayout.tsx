import { ReactNode, useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useSellerRegistration } from "@/lib/queries/sellerRegistration";
import { useUserRole } from "@/contexts/UserRoleContext";
import { routeSide } from "@/lib/sellerRoutes";
import { DashboardSidebar } from "./DashboardSidebar";
import { DashboardHeader } from "./DashboardHeader";
import { MobileBottomNav } from "./MobileBottomNav";
import { RegistrationBanner } from "@/components/vendor/RegistrationBanner";
import { DisplaySide } from "@/contexts/DisplaySideContext";

interface DashboardLayoutProps {
  children: ReactNode;
  /**
   * "full-screen" locks the content area to exactly the space under the header,
   * drops the padding, and hides the mobile bottom nav — for pages that own
   * their own scrolling and need to sit flush against the bottom edge (the chat
   * thread, whose composer bar is pinned there). Everything else uses "default".
   */
  variant?: "default" | "full-screen";
  /** The publishing pages (upload, video, catalogue, ads, leads, quotes) show why a seller can't publish yet (SH-002). */
  registrationBanner?: boolean;
}

export const DashboardLayout = ({ children, variant = "default", registrationBanner = false }: DashboardLayoutProps) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const fullScreen = variant === "full-screen";
  const { pathname } = useLocation();
  const { role, setRole, vendorRegistered } = useUserRole();
  const { user } = useAuth();
  // Until the registration is submitted only Seller Home opens on the seller side (Mitra, 2026-12-13): it shows the
  // registration and how far it got. Settings stays open. Help, notifications and chats are shared pages, never gated.
  // Only while registration is required for the account (the seller_registration_required switch). A registered seller
  // is never asked about, and the page never waits for the answer: waiting mounted it late, and links into a section
  // (/business-profile#capacity) missed it.
  const needsRegistration = routeSide(pathname) === "seller" && !vendorRegistered
    && pathname !== "/seller-home" && pathname !== "/settings";
  const registration = useSellerRegistration(needsRegistration ? user?.id : undefined);
  const gated = needsRegistration && Boolean(user) && registration.data?.gateOn === true && registration.data.status === "none";

  // The address decides the side (SH-004): Back to a seller page after switching to Buyer shows the seller menu, not
  // this page inside the buyer's. Only for a registered seller (the switch's own rule); shared pages keep the side.
  useEffect(() => {
    if (routeSide(pathname) === "seller" && role === "buyer" && vendorRegistered) setRole("seller");
  }, [pathname, role, vendorRegistered, setRole]);

  // Portalled dialogs live on <body>, outside this shell: give them the vendor colours too (SH-005).
  useEffect(() => {
    document.body.classList.add("vendor-theme");
    return () => document.body.classList.remove("vendor-theme");
  }, []);

  if (gated) return <Navigate to="/seller-home" replace />;

  return (
    <DisplaySide side={routeSide(pathname) === "seller" ? "seller" : null}>
    {/* seller-canvas: a breath of the seller colour behind the page, so its white cards stand off it (2026-12-14). */}
    <div className="vendor-shell seller-canvas min-h-screen">
      <DashboardSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* Main content area */}
      <div className="lg:pl-64">
        <DashboardHeader onMenuClick={() => setSidebarOpen(true)} />
        <main
          className={
            fullScreen
              // -1px accounts for the header's bottom border, so the page is
              // exactly the viewport and nothing scrolls behind the composer.
              ? "h-[calc(100dvh-3.5rem-1px)] overflow-hidden lg:h-[calc(100dvh-4rem-1px)]"
              // The phone's bottom bar is measured (--bottom-nav-h): a fixed 5rem left the last buttons of a page
              // (Upload's Publish, Continue) under the bar wherever the phone's text is larger (2026-12-17).
              : "min-h-[calc(100vh-3.5rem)] p-4 pb-[calc(var(--bottom-nav-h,5rem)+1.5rem)] lg:pb-0 lg:min-h-[calc(100vh-4rem)] lg:p-6"
          }
        >
          {/* Why this seller can't publish yet: on the publishing pages only; Seller Home has Getting started. */}
          {!fullScreen && registrationBanner && <RegistrationBanner />}
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      {!fullScreen && <MobileBottomNav />}
    </div>
    </DisplaySide>
  );
};
