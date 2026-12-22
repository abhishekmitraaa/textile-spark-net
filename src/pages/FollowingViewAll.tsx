import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import CosoraLogo from "@/components/CosoraLogo";
import NewBrandsCarousel from "@/components/buyer/NewBrandsCarousel";
import BrandAvatar from "@/components/buyer/BrandAvatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { type Brand } from "@/lib/followingStore";
import { useFollowing, useNewBrandSuggestions } from "@/lib/queries/follows";
import { ArrowLeft, BadgeCheck, Bookmark, Check, Eye, EyeOff, Flag, MoreVertical, Search, UserMinus } from "lucide-react";
import { useStepBack } from "@/hooks/useStepBack";

// ─────────────────────────────────────────────────────────────
// Following → View All
// Brand management list: search the brands you follow, Unfollow / Hide / Unhide / Report. Hidden brands are listed
// here with Unhide (Mitra, 2026-11-19, review M-08: Hide is a saved mute).
// Shares state with the Following feed via the following store.
// ─────────────────────────────────────────────────────────────

function BrandRow({ brand, onUnfollow, onToggleHidden }: { brand: Brand; onUnfollow: (b: Brand) => void; onToggleHidden: (b: Brand) => void }) {
  const navigate = useNavigate();
  return (
    <div className="flex items-center gap-3 py-3">
      <Link to={`/vendor/${brand.id}`} tabIndex={-1} aria-hidden className="shrink-0">
        <span className="relative block">
          <BrandAvatar name={brand.name} logo={brand.logo} className="w-12 h-12 text-sm" />
          <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-brand-buyer flex items-center justify-center">
            <Check className="w-2.5 h-2.5 text-white" />
          </span>
        </span>
      </Link>

      <Link to={`/vendor/${brand.id}`} className="min-w-0 flex-1 text-left">
        <div className="flex items-center gap-1.5">
          <span className="text-sm font-bold text-gray-900 truncate">{brand.name}</span>
          {brand.verified && (
            <span className="inline-flex items-center gap-0.5 text-[9px] font-bold text-brand-buyer bg-brand-buyer/10 px-1.5 py-0.5 rounded-full shrink-0">
              <BadgeCheck className="w-3 h-3" /> TrustedSEAL
            </span>
          )}
          {brand.isHidden && (
            <span className="inline-flex items-center gap-0.5 text-[9px] font-bold text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded-full shrink-0">
              <EyeOff className="w-3 h-3" /> Hidden
            </span>
          )}
        </div>
        {/* One line: the handle is the same city as the location (buyer check, 2026-12-22: "Surat … Surat"). */}
        <p className="text-xs text-gray-500 truncate">
          {brand.location} · Followers {brand.followers} · items {brand.items}
        </p>
      </Link>

      <DropdownMenu>
        <DropdownMenuTrigger className="shrink-0 p-1 text-gray-400 hover:text-gray-700 focus:outline-none" aria-label="More options">
          <MoreVertical className="w-4 h-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-36">
          <DropdownMenuItem
            onClick={() => onUnfollow(brand)}
            className="gap-2 text-sm"
          >
            <UserMinus className="w-4 h-4" /> Unfollow
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onToggleHidden(brand)} className="gap-2 text-sm">
            {brand.isHidden ? <><Eye className="w-4 h-4" /> Unhide</> : <><EyeOff className="w-4 h-4" /> Hide</>}
          </DropdownMenuItem>
          {/* The real report form, about this seller, as on their store page (2026-10-19: this only showed a toast;
              nothing reached Cosora). */}
          <DropdownMenuItem
            onClick={() => navigate(/^[0-9a-f-]{36}$/i.test(brand.id) ? `/report-fraud?entity_type=vendor&entity_id=${brand.id}` : "/report-fraud")}
            className="gap-2 text-sm"
          >
            <Flag className="w-4 h-4" /> Report
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

const FollowingViewAll = () => {
  const navigate = useNavigate();
  const goBack = useStepBack("/home/followings");
  const { allBrands, follow, unfollow, hide, unhide, signedIn, isLoading, isError, refetch } = useFollowing();
  const [query, setQuery] = useState("");

  const followed = useMemo(() => allBrands.filter((b) => b.isFollowing), [allBrands]);
  // Suggestions from the database, marked with what this buyer follows now (see Following.tsx).
  const { data: suggestions = [] } = useNewBrandSuggestions();
  const discoverable = useMemo(() => {
    const following = new Set(followed.map((b) => b.id));
    return suggestions.map((b) => ({ ...b, isFollowing: following.has(b.id) }));
  }, [suggestions, followed]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return followed;
    return followed.filter(
      (b) => b.name.toLowerCase().includes(q) || b.handle.toLowerCase().includes(q) || b.location.toLowerCase().includes(q)
    );
  }, [followed, query]);

  return (
    <div className="min-h-screen bg-white">
      {/* Header: logo + bookmark */}
      <div className="sticky top-0 z-30 bg-white border-b border-gray-100">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center gap-3">
          <button onClick={goBack} aria-label="Go back" className="-ml-1 p-1">
            <ArrowLeft className="w-5 h-5 text-gray-700" />
          </button>
          <Link to="/home/followings" className="flex-1">
            <CosoraLogo height={22} />
          </Link>
          <Link to="/search" aria-label="Search" className="p-1.5">
            <Search className="w-5 h-5 text-gray-700" />
          </Link>
          <Link to="/saved" aria-label="Saved" className="p-1.5">
            <Bookmark className="w-5 h-5 text-gray-700" />
          </Link>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 pt-4 pb-24">
        {/* Looking for New Brands? */}
        <div className="mb-4">
          <NewBrandsCarousel brands={discoverable} onFollow={(b) => follow(b.id, b.name)} />
        </div>

        {/* Search */}
        <div className="flex items-center gap-2 bg-gray-100 rounded-full px-3.5 py-2.5">
          <Search className="w-4 h-4 text-gray-400 shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search for brand you follow."
            className="flex-1 min-w-0 bg-transparent text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none"
          />
        </div>

        {/* Following count: only once known (review M-11: signed out, loading and a failed read showed "Following 0"). */}
        <h1 className="text-sm font-bold text-gray-900 mt-4 mb-1">
          {signedIn && !isLoading && !isError ? `Following ${followed.length}` : "Following"}
        </h1>

        {/* List */}
        {!signedIn && !isLoading ? (
          <p className="py-10 text-center text-sm text-gray-500">
            <Link to="/login" className="font-semibold text-brand-buyer hover:underline">Sign in</Link> to see the brands you follow.
          </p>
        ) : isLoading ? (
          <p className="py-10 text-center text-sm text-gray-400" role="status">Loading your followings…</p>
        ) : isError ? (
          <div className="py-10 text-center text-sm text-gray-500" role="alert">
            Couldn't load the brands you follow.{" "}
            <button onClick={refetch} className="font-semibold text-brand-buyer hover:underline">Retry</button>
          </div>
        ) : filtered.length > 0 ? (
          <div className="divide-y divide-gray-100">
            {filtered.map((b) => (
              <BrandRow
                key={b.id}
                brand={b}
                onUnfollow={(x) => unfollow(x.id, x.name)}
                onToggleHidden={(x) => (x.isHidden ? unhide(x.id, x.name) : hide(x.id, x.name))}
              />
            ))}
          </div>
        ) : (
          <p className="py-10 text-center text-sm text-gray-400">
            {query ? `No followed brands match "${query}"` : "You aren't following any brands yet."}
          </p>
        )}

        {/* End-of-list marker */}
        {filtered.length > 0 && !query && (
          <p className="py-5 text-center text-xs text-gray-400">That's every brand you follow.</p>
        )}
      </div>

      <MobileBottomNav />
    </div>
  );
};

export default FollowingViewAll;
