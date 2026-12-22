import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useDisplayRole } from "@/contexts/DisplaySideContext";
import { useSwitchRole } from "@/hooks/useSwitchRole";
import CosoraLogo from "@/components/CosoraLogo";
import { useT } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { CURRENCIES } from "@/lib/profileStore";
import { errorMessage } from "@/lib/errorMessage";
import { useCurrencySetting } from "@/hooks/useCurrencySetting";
import { isOverOverlay } from "@/hooks/useBackCloses";

/** The buyer top bar's menu. Loaded by its first tap (LazyModals; phone speed, 2026-12-01). */
export default function BuyerMenuDrawer({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  // The side this frame draws (review L-70), so the switch shows Buyer on a buyer page from the first render.
  const role = useDisplayRole();
  const switchRole = useSwitchRole();
  const t = useT();
  // The same setting as Regional Settings (MPF-11). This picker used to be an
  // uncontrolled <select> that saved nothing.
  const currency = useCurrencySetting();

  const menuItems: { label: string; href: string; external?: boolean }[] = [
    { label: "Home",              href: "/home/new-arrivals" },
    // The phone reaches Categories from its bottom bar; a laptop, which has none, from here (2026-12-05).
    { label: "Categories",        href: "/categories" },
    { label: "Post Requirement",  href: "/requirement/post-requirement" },
    { label: "Browse Products",   href: "/search/results" },
    { label: "Video Close-Ups",   href: "/video-closeups" },
    { label: "Recently Viewed",   href: "/recently-viewed" },
    { label: "My Quotes",         href: "/requirement/my-quotes" },
    { label: "Chats & Calls",     href: "/chats" },
    { label: "Service Vendors",   href: "/services" },
    { label: "Freelancers",       href: "/freelancers" },
    { label: "Saved Products",    href: "/saved" },
    // Served by the cosora-blogs app through a rewrite (vercel.json), not by
    // this router, so it is a plain link.
    { label: "Blogs",             href: "/blogs", external: true },
  ];

  // A dialog (review L-10): focus moves in and stays, Escape and the backdrop close it, and a screen reader hears
  // "Menu, dialog". It was a pair of positioned divs. Above the phone's bottom bar (z-50), as before.
  return (
    <Sheet open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent side="left" overlayClassName="z-[70] bg-black/40" className="z-[71] flex w-72 flex-col gap-0 bg-white p-0 sm:max-w-none" aria-describedby={undefined}>
            <SheetTitle className="sr-only">{t("Menu")}</SheetTitle>
            <div className="flex items-center justify-between px-5 py-4 pr-12 border-b border-gray-100">
              <CosoraLogo height={19} />
            </div>

            {/* Switch mode */}
            <div className="px-5 py-3 border-b border-gray-100">
              <div className="flex bg-gray-100 rounded-full p-1">
                <button
                  onClick={() => { if (role !== "buyer") { onClose(); switchRole("buyer"); } }}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-full transition-colors ${role === "buyer" ? "bg-white text-brand-buyer-deep shadow-sm" : "text-gray-500"}`}
                >
                  {t("Buyer")}
                </button>
                <button
                  onClick={() => { onClose(); switchRole("seller"); }}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-full transition-colors ${role === "seller" ? "bg-white text-brand-vendor shadow-sm" : "text-gray-500"}`}
                >
                  {t("Seller")}
                </button>
              </div>
            </div>

            {/* One scroll for the list, the currency and the links: on a short phone the last items sat behind the currency
                box (buyer check, 2026-12-22). */}
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
            <div className="flex-1 shrink-0 basis-auto py-2">
              {menuItems.map(item => (
                item.external ? (
                  <a
                    key={item.label}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={onClose}
                    className="w-full flex items-center justify-between px-5 py-3 hover:bg-gray-50 transition-colors text-left"
                  >
                    <span className="text-sm text-gray-800">{t(item.label)}</span>
                    <ChevronRight className="w-4 h-4 text-gray-300" />
                  </a>
                ) : (
                // A link, so it opens in a new tab too. It takes the place of the menu's own history entry, so back from
                // where it leads is the page the menu was opened on.
                <Link
                  key={item.label}
                  to={item.href}
                  replace={isOverOverlay()}
                  onClick={onClose}
                  className="w-full flex items-center justify-between px-5 py-3 hover:bg-gray-50 transition-colors text-left"
                >
                  <span className="text-sm text-gray-800">{t(item.label)}</span>
                  <ChevronRight className="w-4 h-4 text-gray-300" />
                </Link>
                )
              ))}
            </div>

            {/* Currency */}
            <div className="shrink-0 px-5 py-3 border-t border-gray-100">
              <p className="text-xs text-gray-400 mb-1.5">{t("Default Currency")}</p>
              <select
                className="w-full text-sm border border-gray-200 rounded-lg px-2.5 py-2 focus:outline-none disabled:opacity-60"
                value={currency.value}
                disabled={!currency.ready}
                onChange={async (e) => {
                  const c = e.target.value;
                  try {
                    await currency.save(c);
                    toast.success(`${c} saved`, { description: "Prices convert for display only. Vendors are paid in ₹ INR." });
                  } catch (err) {
                    toast.error("Couldn't save", { description: errorMessage(err) });
                  }
                }}
              >
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <p className="mt-1.5 text-[11px] text-gray-400">{t("Converts prices for display only. Payments stay in ₹ INR.")}</p>
            </div>

            {/* Support */}
            <div className="shrink-0 px-5 py-3 border-t border-gray-100">
              <Link to="/profile" replace={isOverOverlay()} onClick={onClose} className="text-sm text-gray-700 block py-2">{t("My Profile")}</Link>
              <Link to="/profile/help" replace={isOverOverlay()} onClick={onClose} className="text-sm text-gray-700 block py-2">{t("Help & Support")}</Link>
            </div>
            </div>
      </SheetContent>
    </Sheet>
  );
}
