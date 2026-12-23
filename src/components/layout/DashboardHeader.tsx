import { Bell, Search, Menu, Sparkles, Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { RoleSwitcher } from "./RoleSwitcher";
import { useUserRole } from "@/contexts/UserRoleContext";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { Button } from "@/components/ui/button";
import { useUnreadCount } from "@/lib/queries/notifications";
import { useAuth } from "@/contexts/AuthContext";
import { useMyStoreName } from "@/lib/queries/vendorStore";
import { useDisplayRole } from "@/contexts/DisplaySideContext";

interface DashboardHeaderProps {
  onMenuClick: () => void;
}

const buyerTabs = [
  { name: "New Arrivals", href: "/home/new-arrivals", accent: true },
  // Each tab at its page's one address (review L-101): "Trends" and "Followings" both opened For You through an alias.
  { name: "Trends", href: "/home/trends" },
  { name: "Services", href: "/services" },
  { name: "Freelancers", href: "/freelancers" },
  { name: "Followings", href: "/home/followings" },
];

export const DashboardHeader = ({ onMenuClick }: DashboardHeaderProps) => {
  const role = useDisplayRole();
  const isMobile = useIsMobile();
  const location = useLocation();
  const navigate = useNavigate();
  const unread = useUnreadCount("seller");
  // A seller searches their own products (Products reads ?q= and focuses its box); the buyer side keeps /search.
  const openSearch = () => navigate(role === "buyer" ? "/search" : "/products?q=");
  const { user } = useAuth();
  const store = useMyStoreName(role === "seller" ? user?.id : undefined).data;
  const homeHref = role === "buyer" ? "/home/new-arrivals" : "/seller-home";

  return (
    <header
      className={cn(
        "sticky top-0 z-30 border-b backdrop-blur supports-[backdrop-filter]:bg-background/70",
        role === "seller"
          // The seller bar: a thin line of the seller colour along its top, and a border tinted to match (2026-12-14).
          ? "border-brand-vendor/10 bg-background/90 shadow-[0_1px_0_rgb(var(--brand-vendor)/0.04),0_8px_24px_-20px_rgb(var(--brand-vendor)/0.45)] before:absolute before:inset-x-0 before:top-0 before:h-[3px] before:bg-gradient-to-r before:from-brand-vendor before:via-brand-vendor/70 before:to-brand-vendor/20 before:content-['']"
          : "border-border bg-background/95",
      )}
    >
      {/* Main header row */}
      <div className="flex h-14 items-center justify-between gap-2 px-4 lg:h-16 lg:px-6">
        {/* min-w-0 + flex-1: a long store name truncates instead of pushing the bell off a 360 px screen (2026-12-12). */}
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {/* Mobile menu button */}
          <button
            onClick={onMenuClick}
            aria-label="Open menu"
            className={cn(
              "-ml-1.5 rounded-lg p-2.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground lg:hidden",
              role === "seller" && "rounded-full text-brand-ink/70 hover:bg-brand-vendor/10 hover:text-brand-vendor",
            )}
          >
            <Menu size={22} />
          </button>

          {/* Mobile logo + vendor info */}
          {isMobile && (
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => navigate(homeHref)}
                aria-label={`Go to ${role === "buyer" ? "buyer" : "seller"} homepage`}
                className="inline-flex items-center rounded-md transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <img
                  src="/cosora-seller-logo.svg"
                  alt="Cosora For Sellers"
                  className="block h-8 w-auto object-contain sm:h-9"
                  draggable={false}
                />
              </button>
              {/* The seller's own name and city; nothing while loading or when the store has no name yet. */}
              {role === "seller" && store?.brandName && (
                <div className="flex min-w-0 items-center gap-1" data-no-translate>
                  {/* leading-snug: at leading-none the clip that shortens a long name also cut the tails of g, y and p (2026-12-23). */}
                  <span className="min-w-0 truncate text-sm font-semibold leading-snug text-brand-ink">{store.brandName}</span>
                  {store.city && <span className="shrink-0 text-xs text-muted-foreground">• {store.city}</span>}
                </div>
              )}
            </div>
          )}

          {/* Desktop Role Switcher */}
          <div className="hidden lg:block">
            <RoleSwitcher variant="desktop" />
          </div>

          {/* Search - hidden on mobile, shown on tablet+ */}
          <div className="relative hidden sm:block">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              placeholder={role === "buyer" ? "Search for items or brands..." : "Search your products"}
              readOnly
              onClick={openSearch}
              onKeyDown={(e) => { if (e.key === "Enter") openSearch(); }}
              aria-label={role === "buyer" ? "Search for items or brands" : "Search your products"}
              className="w-48 cursor-pointer pl-10 md:w-64"
            />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-3">
          {/* Mobile search */}
          <button
            onClick={openSearch}
            aria-label={role === "buyer" ? "Search for items or brands" : "Search your products"}
            className={cn(
              "rounded-lg p-2.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground sm:hidden",
              role === "seller" && "rounded-full text-brand-ink/70 hover:bg-brand-vendor/10 hover:text-brand-vendor",
            )}
          >
            <Search size={20} />
          </button>

          {/* Bookmark / save icon */}
          {isMobile && role === "buyer" && (
            <button className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">
              <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M17 3H7a2 2 0 00-2 2v16l7-3 7 3V5a2 2 0 00-2-2z" />
              </svg>
            </button>
          )}

          {/* Hamburger / grid for mobile buyer */}
          {isMobile && role === "buyer" && (
            <button className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">
              <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
          )}

          {/* Seller CTA */}
          {role === "seller" && (
            <Link to="/upload">
              <Button size="sm" className="hidden gap-1.5 bg-gradient-to-br from-brand-vendor to-brand-vendor-deep text-white shadow-[0_6px_16px_-8px_rgb(var(--brand-vendor)/0.9)] hover:opacity-95 sm:inline-flex">
                <Plus className="h-4 w-4" aria-hidden />
                New Product
              </Button>
            </Link>
          )}

          {/* Notifications bell (single) */}
          <button
            onClick={() => navigate("/notifications")}
            aria-label={`Notifications${unread > 0 ? `, ${unread} unread` : ""}`}
            className={cn(
              "relative -mr-1.5 rounded-lg p-2.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground",
              role === "seller" && "rounded-full text-brand-ink/70 hover:bg-brand-vendor/10 hover:text-brand-vendor",
            )}
          >
            <Bell size={20} />
            {/* The real unread count on either side; the buyer side used to show a dot that was always there. */}
            {unread > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none text-white ring-2 ring-background">
                {unread > 9 ? "9+" : unread}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Buyer mobile horizontal tabs */}
      {role === "buyer" && isMobile && (
        <div className="overflow-x-auto scrollbar-none border-t border-border/40">
          <div className="flex items-center gap-0 px-2 min-w-max">
            {buyerTabs.map((tab) => {
              const isActive = location.pathname === tab.href;
              return (
                <Link
                  key={tab.name}
                  to={tab.href}
                  className={cn(
                    "relative flex items-center gap-1.5 whitespace-nowrap px-3 py-2.5 text-sm font-medium transition-colors",
                    isActive
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {tab.accent && (
                    <Sparkles className="h-3 w-3 text-accent fill-accent" />
                  )}
                  <span className={cn(tab.accent && isActive ? "text-accent" : "")}>
                    {tab.name}
                  </span>
                  {isActive && (
                    <span
                      className={cn(
                        "absolute bottom-0 left-2 right-2 h-0.5 rounded-full",
                        tab.accent ? "bg-accent" : "bg-foreground"
                      )}
                    />
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
};
