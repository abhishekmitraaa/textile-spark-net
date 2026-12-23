import { errorMessage } from "@/lib/errorMessage";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { m as motion, AnimatePresence } from "framer-motion";
import {
  LayoutDashboard,
  Package,
  Megaphone,
  Upload,
  Settings,
  HelpCircle,
  LogOut,
  X,
  Users,
  Crown,
  FileText,
  UserCircle,
  ShoppingBag,
  Factory,
  ClipboardList,
  TrendingUp,
  Truck,
  History,
  Building2,
  MessageCircle,
  Sparkles,
  Wrench,
  Briefcase,
  Camera,
  Receipt,
  BookOpen,
  BellRing,
  Globe2,
  KanbanSquare,
  Headset,
  Eye,
  ShieldCheck,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMinWidth } from "@/hooks/useMinWidth";
import { isOverOverlay } from "@/hooks/useBackCloses";
import { useOverlayCloses } from "@/hooks/useOverlayCloses";
import { useUserRole } from "@/contexts/UserRoleContext";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "@/lib/toast";
import { useVendorPlan } from "@/lib/queries/vendorPlan";
import { useVendorEntitlements } from "@/lib/queries/entitlements";
import { tierStyle, isUnlimited } from "@/lib/plan";
import { useT } from "@/lib/i18n";
import { RoleSwitcher } from "./RoleSwitcher";
import { useDisplayRole } from "@/contexts/DisplaySideContext";

type NavItem = {
  name: string;
  href: string;
  icon: LucideIcon;
  /**
   * Served by a different app behind a Vercel rewrite (see vercel.json), not by
   * this SPA's router. Must render as a real anchor: a react-router <Link> would
   * be handled client-side and fall through to the "*" NotFound route.
   */
  external?: boolean;
};

// Buyer navigation (Clothing Brands)
const buyerNavigation: NavItem[] = [
  { name: "New Arrivals", href: "/home/new-arrivals", icon: ShoppingBag },
  { name: "For You", href: "/home/for-you", icon: Sparkles },
  { name: "Service Vendors", href: "/services", icon: Wrench },
  { name: "Freelancers", href: "/freelancers", icon: Briefcase },
  { name: "Post Requirement", href: "/requirement/post-requirement", icon: FileText },
  { name: "Recently Viewed", href: "/recently-viewed", icon: History },
  { name: "Cosora Studio", href: "/cosora-studio", icon: Camera },
  { name: "My Quotes", href: "/requirement/my-quotes", icon: ClipboardList },
  { name: "Chats", href: "/chats", icon: MessageCircle },
  { name: "Blogs", href: "/blogs", icon: BookOpen, external: true },
];

// Seller navigation (Manufacturers)
const sellerNavigation: NavItem[] = [
  { name: "Dashboard", href: "/seller-home", icon: LayoutDashboard },
  { name: "My Products", href: "/products", icon: Package },
  { name: "Upload Product", href: "/upload", icon: Upload },
  // Plain words (Mitra, 2026-12-23, option A): Leads is buyers' requirements to quote on, My quotes the quotes sent, in
  // that order; "Chats" as the bottom bar and the page say.
  { name: "Leads", href: "/leads", icon: Users },
  { name: "My quotes", href: "/quotes", icon: ClipboardList },
  { name: "Chats", href: "/chat", icon: MessageCircle },
  { name: "Advertisements", href: "/advertisements", icon: Megaphone },
  { name: "Cosora Studio", href: "/cosora-studio", icon: Camera },
  { name: "Analytics", href: "/analytics", icon: TrendingUp },
  { name: "Plans & billing", href: "/subscription", icon: Crown },
  // Billing: every payment made to Cosora, the printable bill for each, and the
  // delivery state of any physical certificate ordered. Sits below Subscription
  // because that is the page most payments originate from.
  { name: "My Payments", href: "/my-payments", icon: Receipt },
  { name: "Blogs", href: "/blogs", icon: BookOpen, external: true },
];

// Pages that belong to a plan (subscriptions P6): added after the item named, only for a
// vendor the database says the feature is theirs.
const LEAD_ALERTS: NavItem = { name: "Lead alerts", href: "/lead-alerts", icon: BellRing };
const OVERSEAS_LEADS: NavItem = { name: "Overseas leads", href: "/overseas-leads", icon: Globe2 };
const CRM: NavItem = { name: "CRM", href: "/crm", icon: KanbanSquare };
const VISIBILITY: NavItem = { name: "Visibility", href: "/visibility", icon: Eye };

/** Seller pages reached from a menu entry without sitting under its address: that entry stays lit on them (2026-12-23). */
const OPENED_FROM: Record<string, string> = {
  "/business-profile": "/my-store",
  "/business-profile-score": "/my-store",
  "/add-social-links": "/my-store",
  "/reviews": "/my-store",
  "/old-advertisements": "/advertisements",
  "/competitor-ads": "/advertisements",
};

/** Is `item` where the person is? Its own page, a page under it (/crm/follow-ups lit nothing), or one opened from it. */
const isHere = (item: { href: string }, pathname: string, items: { href: string }[]) =>
  pathname === item.href ||
  (!items.some((i) => i.href === pathname) && (pathname.startsWith(`${item.href}/`) || OPENED_FROM[pathname] === item.href));

interface DashboardSidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

export const DashboardSidebar = ({ isOpen, onClose }: DashboardSidebarProps) => {
  const location = useLocation();
  const navigate = useNavigate();
  // Below Tailwind's lg (1024 px) the menu opens over the page, as on a phone (vendor check 2026-12-23): between 768 and
  // 1023 px it was drawn always open while the page had no room kept for it (DashboardLayout pads at lg), so it covered
  // the left third of every page on a tablet with no way to close it. useMinWidth answers on the first render too.
  const isMobile = !useMinWidth(1024);
  // Open over the page, the menu closes with the phone's Back and with Escape: Back left the page under it (vendor check
  // 2026-12-23). A link out of it replaces the menu's history entry (isOverOverlay), so Back from there returns here.
  useOverlayCloses(isMobile && isOpen, onClose);
  const role = useDisplayRole();
  const { user, profile, signOut } = useAuth();
  // Seller-side plan chip in the bottom user area (sourced from the same hook
  // that drives enforcement — not fetched separately).
  const { data: vplan } = useVendorPlan(role === "seller" ? user?.id : undefined);
  const t = useT();
  const homeHref = role === "buyer" ? "/home/new-arrivals" : "/seller-home";
  const secondaryNav =
    role === "buyer"
      ? [
          { name: "My Profile", href: "/profile", icon: UserCircle },
          // Buyer settings (account & security). Pointed at /profile until the
          // page existed (2026-09-23); /settings is the vendor's page.
          { name: "Settings", href: "/profile/settings", icon: Settings },
          { name: "Help & Support", href: "/help", icon: HelpCircle },
        ]
      : [
          { name: "My Store", href: "/my-store", icon: Building2 },
          // Documents, the Supplier Agreement and their review (SH-001): nothing on the seller side linked here.
          { name: "Documents (KYC)", href: "/kyc", icon: ShieldCheck },
          { name: "Settings", href: "/settings", icon: Settings },
          { name: "Help & Support", href: "/help", icon: HelpCircle },
        ];

  // Same bug as /my-store had: navigating home does not end a session. The
  // vendor pressed "Sign Out", landed on the marketing page, pressed Back and
  // was still signed in.
  const handleSignOut = async () => {
    try {
      await signOut();
    } catch (err) {
      toast.error("Couldn't sign you out", {
        description: errorMessage(err),
      });
      return;
    }
    navigate("/");
  };

  // Select navigation based on role
  const { data: entitlements } = useVendorEntitlements(role === "seller" ? user?.id : undefined);
  const navigation = role === "buyer"
    ? buyerNavigation
    : sellerNavigation.flatMap((item) => (item.href === "/leads"
        ? [item, ...(entitlements?.features.lead_alerts ? [LEAD_ALERTS] : []), ...(entitlements?.features.overseas_leads ? [OVERSEAS_LEADS] : []),
           ...(entitlements?.features.crm_pipeline ? [CRM] : [])]
        : item.href === "/advertisements"
          ? [item, ...(entitlements?.features.visibility_page ? [VISIBILITY] : [])]
          : [item]));
  // Account manager (subscriptions P9): first under Support, for a vendor whose plan includes one.
  const supportNav = role !== "buyer" && entitlements?.features.am_page
    ? [{ name: "Account manager", href: "/account-manager", icon: Headset }, ...secondaryNav]
    : secondaryNav;

  // On desktop, sidebar is always visible
  const shouldShow = !isMobile || isOpen;

  return (
    <>
      {/* Mobile overlay */}
      <AnimatePresence>
        {isMobile && isOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[55] bg-foreground/50 backdrop-blur-sm"
            onClick={onClose}
          />
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <aside
        // Closed on a phone, it is out of the tab order and hidden from screen readers (review L-81): `invisible` once
        // the slide has finished (visibility is part of the transition), and aria-hidden.
        aria-hidden={isMobile && !isOpen ? true : undefined}
        className={cn(
          "fixed left-0 top-0 flex h-screen w-72 flex-col bg-sidebar transition-[transform,visibility] duration-300 ease-in-out lg:w-64",
          // On a phone the open menu sits above the bottom bar (z-50), so Sign Out and the plan chip can be tapped (SH-029).
          // On a laptop it stays at z-50, under dialogs and sheets, which portal in later and cover it.
          isMobile
            ? isOpen
              ? "z-[60] translate-x-0"
              : "z-[60] -translate-x-full invisible"
            : "z-50 translate-x-0"
        )}
      >
        {/* Logo */}
        <div className="flex h-14 items-center justify-between border-b border-sidebar-border px-4 lg:h-16">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => { if (isMobile) onClose(); navigate(homeHref, { replace: isOverOverlay() }); }}
              aria-label={`Go to ${role === "buyer" ? "buyer" : "seller"} homepage`}
              className="inline-flex items-center rounded-md transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {/* On a white plate: the red wordmark on the dark menu read poorly, and "For Sellers" not at all (2026-12-14). */}
              <span className="rounded-xl bg-white px-2.5 py-1 shadow-[0_6px_16px_-10px_rgb(0_0_0/0.6)]">
                <img
                  src="/cosora-seller-logo.svg"
                  alt="Cosora For Sellers"
                  className="block h-7 w-auto object-contain lg:h-8"
                  draggable={false}
                />
              </span>
            </button>
          </div>
          {isMobile && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close menu"
              className="rounded-lg p-2 text-sidebar-foreground/60 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground"
            >
              <X size={20} />
            </button>
          )}
        </div>

        {/* One scroll for the switch, the menu and Support (vendor check 2026-12-23). The menu used to scroll on its own
            between them: on a 900 px laptop only half of "Advertisements" showed, and Analytics, Subscription and My
            Payments sat out of sight with nothing to say the list went on; on a phone they didn't show at all. */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {/* Role Switcher */}
        <div className="border-b border-sidebar-border p-3 lg:p-4">
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-sidebar-foreground/50">
            {t("Switch Mode")}
          </p>
          <RoleSwitcher variant="mobile" />
        </div>

        {/* Main navigation */}
        <nav className="space-y-1 p-3 lg:p-4">
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-sidebar-foreground/50">
            {t(role === "buyer" ? "Buyer Menu" : "Seller Menu")}
          </p>
          {navigation.map((item) => {
            // "Chats" stays lit inside an open thread (/chats/:id), which is
            // shared by both sides and so can't match either hub href exactly.
            const isActive =
              isHere(item, location.pathname, navigation) ||
              (item.icon === MessageCircle && location.pathname.startsWith("/chats/"));
            const itemClass = cn(
              "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200 lg:py-2.5",
              isActive
                ? "bg-gradient-to-r from-brand-vendor to-brand-vendor-deep text-white shadow-[0_8px_20px_-10px_rgb(var(--brand-vendor)/0.9)]"
                : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground"
            );
            const itemBody = (
              <>
                <item.icon size={20} className="shrink-0 transition-transform duration-200 group-hover:scale-110" />
                <span>{t(item.name)}</span>
              </>
            );

            // A different app serves this path through a rewrite, so it needs a
            // real document request rather than client-side routing.
            if (item.external) {
              return (
                <a
                  key={item.name}
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={isMobile ? onClose : undefined}
                  className={itemClass}
                >
                  {itemBody}
                </a>
              );
            }

            return (
              <Link
                key={item.name}
                to={item.href}
                replace={isOverOverlay()}
                onClick={isMobile ? onClose : undefined}
                className={itemClass}
              >
                {itemBody}
              </Link>
            );
          })}
        </nav>

        {/* Secondary navigation */}
        <div className="border-t border-sidebar-border p-3 lg:p-4">
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-sidebar-foreground/50">
            {t("Support")}
          </p>
          {supportNav.map((item) => {
            const isActive = isHere(item, location.pathname, supportNav);
            return (
              <Link
                key={item.name}
                to={item.href}
                replace={isOverOverlay()}
                onClick={isMobile ? onClose : undefined}
                className={cn(
                  "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200",
                  isActive
                    ? "bg-sidebar-accent text-sidebar-foreground"
                    : "text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-foreground"
                )}
              >
                <item.icon size={20} className="shrink-0" />
                <span>{t(item.name)}</span>
              </Link>
            );
          })}
        </div>

        </div>

        {/* User section — name + plan tier (seller). The account's own name or nothing (review M-62: it invented "Fashion
            Brand", "Verified Buyer" and "CB"); signed out it offers Sign in, not Sign out. */}
        <div className="border-t border-sidebar-border p-3 lg:p-4">
          {!user ? (
            <Link
              to="/login"
              onClick={isMobile ? onClose : undefined}
              className="flex items-center justify-center rounded-lg bg-sidebar-accent px-3 py-2.5 text-sm font-semibold text-sidebar-foreground"
            >
              {t("Sign in")}
            </Link>
          ) : (() => {
            const displayName = profile?.full_name?.trim() || "";
            const initials = displayName.split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
            const planId = vplan?.effective_plan_id;
            const style = tierStyle(planId);
            const cap = vplan?.limits.product_cap ?? -1;
            const used = vplan?.usage.products_used ?? 0;
            const usageLine = vplan
              ? isUnlimited(cap) ? (used === 1 ? "1 product" : `${used} products`) : `${used}/${cap} products used`
              : (role === "buyer" ? "Buyer account" : "Seller account");
            return (
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-vendor to-brand-vendor-deep ring-2 ring-white/10 lg:h-10 lg:w-10">
                  <span className="text-xs font-semibold text-white lg:text-sm">
                    {initials || <UserCircle size={16} aria-hidden />}
                  </span>
                </div>
                <div className="flex-1 overflow-hidden">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-sm font-medium text-sidebar-foreground">{displayName || t("Your account")}</p>
                    {role === "seller" && vplan && (
                      <Link
                        to="/subscription"
                        className={cn(
                          "inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold",
                          style.onDark,
                        )}
                        title={`${vplan.plan.name} plan`}
                      >
                        {(planId === "gold" || planId === "vip") && <Crown size={10} className="shrink-0" />}
                        {vplan.plan.name}
                      </Link>
                    )}
                  </div>
                  <p className="truncate text-xs text-sidebar-foreground/60">{usageLine}</p>
                </div>
                <button
                  onClick={handleSignOut}
                  title="Sign Out"
                  aria-label="Sign out"
                  className="rounded-lg p-2 text-sidebar-foreground/60 transition-colors hover:bg-accent/20 hover:text-accent"
                >
                  <LogOut size={18} />
                </button>
              </div>
            );
          })()}
        </div>
      </aside>
    </>
  );
};
