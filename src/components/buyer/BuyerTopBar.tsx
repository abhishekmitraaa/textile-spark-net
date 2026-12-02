import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BuyerMenuDrawer } from "@/components/buyer/LazyModals";
import { Search, Bookmark, MoreVertical, Bell, MessageCircle } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useUnreadCount } from "@/lib/queries/notifications";
import CosoraLogo from "@/components/CosoraLogo";
import { useT } from "@/lib/i18n";
import { useDisplayCurrency } from "@/contexts/DisplayCurrencyContext";
import { ConvertedPriceNote } from "@/components/buyer/ConvertedPriceNote";
import { useOverlayState } from "@/hooks/useBackCloses";
import { badgeLabel, useChatUnread } from "@/lib/queries/chatUnread";

export default function BuyerTopBar() {
  const navigate = useNavigate();
  const { user } = useAuth();
  // Mounted only where the phone's bottom bar is hidden: a second useChatUnread opens a second live channel (code
  // review of L-14).
  const isLaptop = useMinWidth(1024);
  const t = useT();
  const [drawerOpen, setDrawerOpen] = useOverlayState(); // Back closes the drawer (review M-29)
  const { active: converting } = useDisplayCurrency();

  return (
    <>
      <div className="sticky top-0 z-30 bg-white border-b border-gray-100 px-4 lg:px-6">
        <div className="flex items-center gap-3 py-3 max-w-2xl lg:max-w-6xl mx-auto">
          {/* Logo */}
          <button onClick={() => navigate("/home/new-arrivals")} className="shrink-0" aria-label={t("Cosora home")}>
            <CosoraLogo height={20} />
          </button>

          {/* Search bar — mx-auto centers it within the remaining flex space
              instead of just growing flex-1 and stopping at max-w-md, which
              left a large dead gap on the right on wide desktop viewports
              and made the whole header read as left-pinned. */}
          <button
            onClick={() => navigate("/search")}
            className="flex-1 min-w-0 flex items-center gap-2 bg-gray-100 rounded-full px-3.5 lg:px-4 py-2 lg:py-2.5 text-left max-w-md mx-auto"
          >
            <Search className="w-4 h-4 text-gray-400 shrink-0" />
            <span className="text-sm text-gray-400 truncate">{t("Search for items or brands")}</span>
          </button>

          {/* Notifications, for a signed-in buyer (2026-10-17: a requirement's review is told here). */}
          {user && <BuyerBell onOpen={() => navigate("/notifications")} />}

          {/* Chats with their unread count on a laptop, where the phone's bottom bar (which carries it) is hidden
              (review L-14). The count is useChatUnread's, so the two can't disagree. */}
          {user && isLaptop && <ChatsButton onOpen={() => navigate("/chats")} />}

          {/* Bookmark */}
          <button onClick={() => navigate("/saved")} className="p-1.5 shrink-0" aria-label={t("Saved products")}>
            <Bookmark className="w-5 h-5 text-gray-700" />
          </button>

          {/* 3-dot menu */}
          <button onClick={() => setDrawerOpen(true)} className="p-1.5 shrink-0" aria-label={t("Menu")} aria-haspopup="dialog" aria-expanded={drawerOpen}>
            <MoreVertical className="w-5 h-5 text-gray-700" />
          </button>
        </div>
      </div>
      {/* Only while prices are converted (MPF-11): nothing renders for INR. */}
      {converting && (
        <div className="px-4 lg:px-6 pt-2">
          <ConvertedPriceNote className="max-w-2xl lg:max-w-6xl mx-auto" />
        </div>
      )}

      <BuyerMenuDrawer isOpen={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </>
  );
}

/** The bell with the unread count; its own component so the notifications query runs only when signed in. */
function BuyerBell({ onOpen }: { onOpen: () => void }) {
  const unread = useUnreadCount("buyer");
  return (
    <button onClick={onOpen} aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} data-testid="buyer-bell" className="relative p-1.5 shrink-0">
      <Bell className="w-5 h-5 text-gray-700" />
      {unread > 0 && (
        <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-buyer px-1 text-[9px] font-bold text-white tabular-nums">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </button>
  );
}

function ChatsButton({ onOpen }: { onOpen: () => void }) {
  const t = useT();
  const unread = useChatUnread().total;
  const label = badgeLabel(unread);
  return (
    <button
      onClick={onOpen}
      aria-label={label ? `${t("Chats")}, ${unread} ${t("unread")}` : t("Chats")}
      className="relative flex p-1.5 shrink-0"
    >
      <MessageCircle className="w-5 h-5 text-gray-700" />
      {label && (
        <span aria-hidden="true" className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-brand-buyer text-white text-[10px] font-bold leading-4 text-center">
          {label}
        </span>
      )}
    </button>
  );
}

/** True while the window is at least `px` wide (Tailwind's lg is 1024). */
function useMinWidth(px: number): boolean {
  const query = `(min-width: ${px}px)`;
  const [matches, setMatches] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return matches;
}
