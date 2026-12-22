import { Link } from "react-router-dom";
import { BuyerMenuDrawer } from "@/components/buyer/LazyModals";
import { Search, Bookmark, MoreVertical, Bell, MessageCircle, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { useUnreadCount } from "@/lib/queries/notifications";
import CosoraLogo from "@/components/CosoraLogo";
import { useT } from "@/lib/i18n";
import { useDisplayCurrency } from "@/contexts/DisplayCurrencyContext";
import { ConvertedPriceNote } from "@/components/buyer/ConvertedPriceNote";
import { useOverlayState } from "@/hooks/useBackCloses";
import { useMinWidth } from "@/hooks/useMinWidth";
import { badgeLabel, useChatUnread } from "@/lib/queries/chatUnread";

interface BuyerTopBarProps {
  /**
   * Drawn inside a page's own sticky header (Search Results, 2026-12-05), so the page keeps one sticky block: no
   * sticky or border of its own, and no converted-price note (the page shows its own).
   */
  embedded?: boolean;
  /** What the search box shows instead of the placeholder: the search the page is showing. */
  searchText?: string;
  /** With searchText: the box's X, which clears the search. */
  onClearSearch?: () => void;
  /** The page's own width (Search Results is wider on a large screen). */
  innerClassName?: string;
}

export default function BuyerTopBar({ embedded = false, searchText, onClearSearch, innerClassName }: BuyerTopBarProps = {}) {
  const { user } = useAuth();
  // Mounted only where the phone's bottom bar is hidden: a second useChatUnread opens a second live channel (code
  // review of L-14).
  const isLaptop = useMinWidth(1024);
  const t = useT();
  const [drawerOpen, setDrawerOpen] = useOverlayState(); // Back closes the drawer (review M-29)
  const { active: converting } = useDisplayCurrency();

  return (
    <>
      {/* The padding is inside the width, as on every page's own column, so the logo stands over the page's left edge. */}
      <div className={cn("bg-white", !embedded && "sticky top-0 z-30 border-b border-gray-100")}>
        <div className={cn("flex items-center gap-2 sm:gap-3 py-3 mx-auto px-4 lg:px-6", innerClassName ?? "max-w-2xl lg:max-w-6xl")}>
          {/* Every destination here is a link, so it can be opened in a new tab and a search engine can follow it. */}
          <Link to="/home/new-arrivals" className="shrink-0" aria-label={t("Cosora home")}>
            <CosoraLogo height={20} />
          </Link>

          {/* Search bar — mx-auto centers it within the remaining flex space
              instead of just growing flex-1 and stopping at max-w-md, which
              left a large dead gap on the right on wide desktop viewports
              and made the whole header read as left-pinned. */}
          <div className="relative flex-1 min-w-0 max-w-md mx-auto">
            <Link
              to="/search"
              aria-label={searchText ? `${t("Search")}: ${searchText}` : t("Search for items or brands")}
              className={cn("w-full flex items-center gap-2 bg-gray-100 rounded-full px-3.5 lg:px-4 py-2 lg:py-2.5 text-left", searchText && onClearSearch && "pr-9")}
            >
              {/* On a narrow phone the search itself needs the room. */}
              <Search className={cn("w-4 h-4 text-gray-500 shrink-0", searchText && "hidden sm:block")} />
              {searchText
                ? <span className="min-w-0 text-sm text-gray-900 truncate" data-no-translate>{searchText}</span>
                : <>
                    <span className="sm:hidden text-sm text-gray-500 truncate">{t("Search")}</span>
                    <span className="hidden sm:inline text-sm text-gray-500 truncate">{t("Search for items or brands")}</span>
                  </>}
            </Link>
            {/* Beside the box, not inside it: a button can't hold another. */}
            {searchText && onClearSearch && (
              <button
                onClick={onClearSearch} aria-label={t("Clear")}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full hover:bg-gray-200"
              >
                <X className="w-4 h-4 text-gray-400" />
              </button>
            )}
          </div>

          {/* Notifications, for a signed-in buyer (2026-10-17: a requirement's review is told here). */}
          {user && <BuyerBell />}

          {/* Chats with their unread count on a laptop, where the phone's bottom bar (which carries it) is hidden
              (review L-14). The count is useChatUnread's, so the two can't disagree. */}
          {user && isLaptop && <ChatsButton />}

          {/* Bookmark */}
          <Link to="/saved" className="p-1.5 shrink-0" aria-label={t("Saved products")}>
            <Bookmark className="w-5 h-5 text-gray-700" />
          </Link>

          {/* 3-dot menu */}
          <button onClick={() => setDrawerOpen(true)} className="p-1.5 shrink-0" aria-label={t("Menu")} aria-haspopup="dialog" aria-expanded={drawerOpen}>
            <MoreVertical className="w-5 h-5 text-gray-700" />
          </button>
        </div>
      </div>
      {/* Only while prices are converted (MPF-11): nothing renders for INR. */}
      {converting && !embedded && (
        <div className="mx-auto max-w-2xl lg:max-w-6xl px-4 lg:px-6 pt-2">
          <ConvertedPriceNote />
        </div>
      )}

      <BuyerMenuDrawer isOpen={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </>
  );
}

/** The bell with the unread count; its own component so the notifications query runs only when signed in. */
function BuyerBell() {
  const unread = useUnreadCount("buyer");
  return (
    <Link to="/notifications" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} data-testid="buyer-bell" className="relative p-1.5 shrink-0">
      <Bell className="w-5 h-5 text-gray-700" />
      {unread > 0 && (
        <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-buyer px-1 text-[9px] font-bold text-white tabular-nums">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}

function ChatsButton() {
  const t = useT();
  const unread = useChatUnread().total;
  const label = badgeLabel(unread);
  return (
    <Link
      to="/chats"
      aria-label={label ? `${t("Chats")}, ${unread} ${t("unread")}` : t("Chats")}
      className="relative flex p-1.5 shrink-0"
    >
      <MessageCircle className="w-5 h-5 text-gray-700" />
      {label && (
        <span aria-hidden="true" className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-brand-buyer text-white text-[10px] font-bold leading-4 text-center">
          {label}
        </span>
      )}
    </Link>
  );
}

/**
 * The bar at the top of a page that has its own heading bar and no room for this one on a phone (Edit profile, a
 * seller's store, the legal pages): from a laptop's width up, where there is no bottom bar either, a visitor would
 * otherwise have no way to the rest of Cosora (buyer review 2026-12-22). It scrolls away with the page, so the page's
 * own sticky heading keeps its place; its height is kept while the app loads.
 */
export function LaptopTopBar() {
  const isLaptop = useMinWidth(1024);
  return <div className="hidden lg:block min-h-[65px] bg-white border-b border-gray-100">{isLaptop && <BuyerTopBar embedded />}</div>;
}
