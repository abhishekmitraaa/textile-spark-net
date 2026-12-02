import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { m as motion, useReducedMotion } from "framer-motion";
import { BadgeCheck, Check, ChevronRight, Crown, MapPin, Plus, Star, Store } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import BrandAvatar from "@/components/buyer/BrandAvatar";
import { ThumbImg } from "@/components/buyer/CardPhotos";
import { ConvertedPriceNote } from "@/components/buyer/ConvertedPriceNote";
import InternationalSupplierTag from "@/components/buyer/InternationalSupplierTag";
import { useDisplayCurrency } from "@/contexts/DisplayCurrencyContext";
import { useUrlState } from "@/hooks/useUrlState";
import { entrance } from "@/lib/entrance";
import { useT } from "@/lib/i18n";
import { sealTierFromParts, trustSealFromParts, type SealTier } from "@/lib/plan";
import { useFollowing } from "@/lib/queries/follows";
import { SEARCH_BRANDS_KEY, useSearchBrandCards, type SearchBrandFacts } from "@/lib/queries/searchBrands";
import { cn } from "@/lib/utils";

// ─────────────────────────────────────────────────────────────
// The Brands tab of search results (redesigned 2026-12-02): the sellers whose listings matched, in the order their
// best match ranked. Each card leads with the matched photos, then says who the seller is and what is counted about
// them in the database (search_brand_cards). A number that isn't known, or is zero, isn't shown.
//
// Phone and tablet: a photo mosaic over the seller. Laptop: the seller on the left, the matched listings on the right.
// ─────────────────────────────────────────────────────────────

export interface BrandProduct { id: string; name: string; priceValue: number; image: string }

/** A seller as the result rows know them. */
export interface BrandResult {
  id: string;
  name: string;
  location: string;
  verified: boolean;
  sealTier: SealTier | null;
  countryCode: string | null;
  products: BrandProduct[];
}

/** A seller as a card shows them: the database's facts where they have arrived, else the result rows alone. */
interface BrandView extends BrandResult {
  logo: string | null;
  since: number | null;
  facts: SearchBrandFacts | null;
  factsPending: boolean;
}

function viewOf(b: BrandResult, facts: SearchBrandFacts | undefined, pending: boolean): BrandView {
  if (!facts) {
    // A listing with no place reads "India" in the rows; that isn't the seller's address.
    return { ...b, location: b.location === "India" ? "" : b.location, logo: null, since: null, facts: null, factsPending: pending };
  }
  const city = facts.city?.trim() ?? "";
  const state = facts.state?.trim() ?? "";
  const since = facts.memberSince ? new Date(facts.memberSince).getFullYear() : NaN;
  return {
    ...b,
    name: facts.brandName?.trim() || b.name,
    location: [city, state.toLowerCase() === city.toLowerCase() ? "" : state].filter(Boolean).join(", "),
    verified: trustSealFromParts(facts.isVerified, facts.planExpiresAt, facts.adVerifiedUntil),
    sealTier: sealTierFromParts(facts.isVerified, facts.planId, facts.planExpiresAt, facts.adVerifiedUntil),
    countryCode: facts.countryCode,
    logo: facts.logoUrl,
    since: Number.isFinite(since) ? since : null,
    facts,
    factsPending: false,
  };
}

// One formatter each for the whole list (phone speed, 2026-12-01).
const COUNT = new Intl.NumberFormat("en-IN");
const PAISE = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** A stored price in rupees: "₹1,200", or "₹310.50" when it has paise. */
const rupees = (n: number) => `₹${(Number.isInteger(n) ? COUNT : PAISE).format(n)}`;

function useMinWidth(px: number): boolean {
  const query = `(min-width: ${px}px)`;
  return useSyncExternalStore(
    (changed) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", changed);
      return () => media.removeEventListener("change", changed);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

// ── Pieces ──

function SellerAvatar({ brand, className }: { brand: BrandView; className: string }) {
  return (
    <Link to={`/vendor/${brand.id}`} tabIndex={-1} aria-hidden="true" className="shrink-0 self-start rounded-full bg-white ring-4 ring-white">
      <BrandAvatar name={brand.name} logo={brand.logo} className={cn("border border-gray-200", className)} />
    </Link>
  );
}

function SellerName({ brand, className }: { brand: BrandView; className?: string }) {
  return (
    <h3 className={cn("min-w-0 font-semibold text-gray-900", className)}>
      <Link to={`/vendor/${brand.id}`} data-no-translate className="block truncate hover:underline">{brand.name}</Link>
    </h3>
  );
}

/** The Trust Seal, the Gold or VIP plan in force, and the overseas label; nothing for a seller with none. */
function Badges({ brand, tiers, className }: { brand: BrandView; tiers: boolean; className?: string }) {
  const t = useT();
  const tier = tiers && (brand.sealTier === "gold" || brand.sealTier === "vip") ? brand.sealTier : null;
  const overseas = !!brand.countryCode && brand.countryCode !== "IN";
  if (!brand.verified && !tier && !overseas) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {brand.verified && (
        <span data-testid="brand-seal" className="inline-flex items-center gap-1 rounded-full bg-brand-buyer/10 py-0.5 pl-1.5 pr-2 text-[11px] font-semibold text-brand-buyer-deep">
          <BadgeCheck className="h-3.5 w-3.5" aria-hidden /> {t("Trust Seal")}
        </span>
      )}
      {tier && (
        <span data-testid="brand-tier" className={cn("inline-flex items-center gap-1 rounded-full py-0.5 pl-1.5 pr-2 text-[11px] font-semibold",
          tier === "vip" ? "bg-gray-900 text-amber-300" : "bg-amber-100 text-amber-800")}>
          <Crown className="h-3 w-3" aria-hidden /> {tier === "vip" ? "VIP" : t("Gold")}
        </span>
      )}
      <InternationalSupplierTag countryCode={brand.countryCode} className="py-0.5 pl-1.5 pr-2 text-[11px]" />
    </div>
  );
}

function PlaceAndSince({ brand, className }: { brand: BrandView; className?: string }) {
  const t = useT();
  if (!brand.location && !brand.since) return null;
  return (
    <p data-testid="brand-meta" className={cn("flex flex-col gap-0.5 text-xs text-gray-500", className)}>
      {brand.location && (
        <span className="flex min-w-0 items-center gap-1">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-gray-400" aria-hidden />
          <span className="truncate">{brand.location}</span>
        </span>
      )}
      {brand.since && (
        <span className={cn("flex items-center gap-1", brand.location && "pl-[18px]")}>
          <span>{t("On Cosora since")}</span> <span>{brand.since}</span>
        </span>
      )}
    </p>
  );
}

/** Reviews, live listings and followers, counted from rows. Each only when above zero. */
function Facts({ brand, className }: { brand: BrandView; className?: string }) {
  const t = useT();
  if (brand.factsPending) {
    return <div data-testid="brand-facts-loading" aria-hidden className={cn("h-4 w-40 animate-pulse rounded bg-gray-100", className)} />;
  }
  const f = brand.facts;
  if (!f) return null;
  const items: ReactNode[] = [];
  if (f.reviewCount > 0 && f.reviewAvg != null) {
    items.push(
      <span key="rating" data-testid="brand-rating" className="inline-flex items-center gap-1">
        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden />
        <strong className="font-semibold text-gray-900">{f.reviewAvg.toFixed(1)}</strong>
        <span>({COUNT.format(f.reviewCount)} <span>{t(f.reviewCount === 1 ? "review" : "reviews")}</span>)</span>
      </span>,
    );
  }
  if (f.liveCount > 0) {
    items.push(
      <span key="listings" data-testid="brand-listings">
        <strong className="font-semibold text-gray-900">{COUNT.format(f.liveCount)}</strong>{" "}
        <span>{t(f.liveCount === 1 ? "listing" : "listings")}</span>
      </span>,
    );
  }
  if (f.followers > 0) {
    items.push(
      <span key="followers" data-testid="brand-followers">
        <strong className="font-semibold text-gray-900">{COUNT.format(f.followers)}</strong>{" "}
        <span>{t(f.followers === 1 ? "follower" : "followers")}</span>
      </span>,
    );
  }
  if (!items.length) return null;
  return (
    <div data-testid="brand-facts" className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500", className)}>
      {items}
    </div>
  );
}

/** What the matched listings cost, lowest to highest; nothing when none of them states a price. */
function PriceRange({ products, className }: { products: BrandProduct[]; className?: string }) {
  const { show } = useDisplayCurrency();
  const t = useT();
  const prices = products.map((p) => p.priceValue).filter((n) => n > 0);
  if (!prices.length) return null;
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const text = (n: number) => show(n, rupees(n));
  return (
    <p data-testid="brand-price" className={cn("flex flex-wrap items-baseline gap-x-2", className)}>
      <span className="text-base font-bold tabular-nums text-gray-900">
        {low === high ? text(low) : <>{text(low)} <span className="font-medium text-gray-400">–</span> {text(high)}</>}
      </span>
      <span className="text-xs text-gray-500">{t("for matching listings")}</span>
    </p>
  );
}

interface FollowProps { following: boolean; onToggle: () => Promise<void> }

function Actions({ brand, following, onToggle, className }: FollowProps & { brand: BrandView; className?: string }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onToggle();
    } finally {
      setBusy(false);
    }
  };
  const button = "flex h-12 lg:h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-sm font-bold transition-colors";
  return (
    <div className={cn("gap-2", className)}>
      <Link to={`/vendor/${brand.id}`} className={cn(button, "border border-gray-300 text-gray-900 hover:border-gray-400 hover:bg-gray-50")}>
        <Store className="h-4 w-4 shrink-0" aria-hidden /> {t("Visit store")}
      </Link>
      <button type="button" data-testid="brand-follow" onClick={toggle} disabled={busy} aria-pressed={following}
        className={cn(button, "border disabled:opacity-60",
          following ? "border-brand-buyer/30 bg-brand-buyer/5 text-brand-buyer-deep hover:bg-brand-buyer/10"
            : "border-brand-buyer bg-brand-buyer text-white hover:bg-brand-buyer/90")}>
        {following ? <Check className="h-4 w-4 shrink-0" aria-hidden /> : <Plus className="h-4 w-4 shrink-0" aria-hidden />}
        {t(following ? "Following" : "Follow")}
      </button>
    </div>
  );
}

const PHOTO = "absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]";

/** The first three matched photos: one large and two stacked, or halves, or one across. Each opens its listing. */
function Mosaic({ products }: { products: BrandProduct[] }) {
  const t = useT();
  const shown = products.slice(0, 3);
  return (
    <div data-testid="brand-mosaic" className={cn("relative grid h-44 gap-0.5",
      shown.length === 3 ? "grid-cols-3 grid-rows-2" : shown.length === 2 ? "grid-cols-2" : "grid-cols-1")}>
      {shown.map((p, i) => (
        <Link key={p.id} to={`/product/${p.id}`} aria-label={p.name} data-no-translate
          className={cn("group relative overflow-hidden bg-gray-100", shown.length === 3 && i === 0 && "col-span-2 row-span-2")}>
          <ThumbImg src={p.image} alt="" loading="lazy" decoding="async" draggable={false} className={cn(PHOTO, "object-[center_25%]")} />
        </Link>
      ))}
      <span data-testid="brand-matching" className="pointer-events-none absolute bottom-2 right-2 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
        <span>{COUNT.format(products.length)}</span> <span>{t("matching")}</span>
      </span>
    </div>
  );
}

/** The laptop card's right side: matched listings with their names and prices, then how many more there are. */
function Tiles({ brand, slots }: { brand: BrandView; slots: number }) {
  const { show } = useDisplayCurrency();
  const t = useT();
  const shown = brand.products.slice(0, slots);
  const more = brand.products.length - shown.length;
  return (
    <div data-testid="brand-tiles" className="grid min-w-0 grid-cols-4 content-center gap-3 xl:grid-cols-6">
      {shown.map((p) => (
        <Link key={p.id} to={`/product/${p.id}`} data-testid="brand-tile" className="group min-w-0">
          <span className="relative block aspect-[4/5] overflow-hidden rounded-lg bg-gray-100">
            <ThumbImg src={p.image} alt="" loading="lazy" decoding="async" draggable={false} className={PHOTO} />
          </span>
          <span data-no-translate className="mt-2 block truncate text-xs text-gray-700 group-hover:text-gray-900">{p.name}</span>
          {p.priceValue > 0 && (
            <span className="block truncate text-[13px] font-bold tabular-nums text-gray-900">{show(p.priceValue, rupees(p.priceValue))}</span>
          )}
        </Link>
      ))}
      {more === 0 && (brand.facts?.liveCount ?? 0) > brand.products.length && (
        <Link to={`/vendor/${brand.id}`} data-testid="brand-all" className="group min-w-0">
          <span className="flex aspect-[4/5] flex-col items-center justify-center gap-1 rounded-lg border border-gray-200 bg-gray-50 px-2 text-center transition-colors group-hover:border-gray-300 group-hover:bg-gray-100">
            <span className="mb-1 flex h-10 w-10 items-center justify-center rounded-full bg-white text-gray-700 shadow-sm">
              <ChevronRight className="h-5 w-5" aria-hidden />
            </span>
            <span className="text-xs font-semibold text-gray-900">{t("See the store")}</span>
            <span className="text-[11px] text-gray-500"><span>{COUNT.format(brand.facts!.liveCount)}</span> <span>{t("listings")}</span></span>
          </span>
        </Link>
      )}
      {more > 0 && (
        <Link to={`/vendor/${brand.id}`} data-testid="brand-more" className="group min-w-0">
          <span className="relative flex aspect-[4/5] flex-col items-center justify-center overflow-hidden rounded-lg bg-gray-900 text-white">
            <ThumbImg src={brand.products[slots].image} alt="" loading="lazy" decoding="async" draggable={false} className={cn(PHOTO, "opacity-35")} />
            <span className="relative text-2xl font-bold tabular-nums">+{COUNT.format(more)}</span>
            <span className="relative flex items-center gap-0.5 text-xs font-semibold">
              {t("more")} <ChevronRight className="h-3.5 w-3.5" aria-hidden />
            </span>
          </span>
        </Link>
      )}
    </div>
  );
}

// ── The card ──

const CARD = "overflow-hidden rounded-2xl border border-gray-200 bg-white transition-shadow hover:shadow-[0_8px_30px_-12px_rgba(0,0,0,0.18)]";

function StackedCard({ brand, tiers, ...follow }: FollowProps & { brand: BrandView; tiers: boolean }) {
  return (
    <article data-testid="brand-card" data-vendor={brand.id} className={cn(CARD, "flex h-full flex-col")}>
      <Mosaic products={brand.products} />
      <div className="flex flex-1 flex-col px-4 pb-4">
        <div className="flex items-start gap-3">
          <div className="relative z-10 -mt-6 flex">
            <SellerAvatar brand={brand} className="h-14 w-14 text-base" />
          </div>
          <div className="min-w-0 flex-1 pt-2.5">
            <SellerName brand={brand} className="text-[15px] leading-5" />
            <PlaceAndSince brand={brand} className="mt-1" />
          </div>
        </div>
        <Badges brand={brand} tiers={tiers} className="mt-3" />
        <Facts brand={brand} className="mt-3" />
        <div className="mt-auto">
          <PriceRange products={brand.products} className="mt-3 border-t border-gray-100 pt-3" />
          <Actions brand={brand} {...follow} className="mt-3 grid grid-cols-2" />
        </div>
      </div>
    </article>
  );
}

function WideCard({ brand, tiers, slots, ...follow }: FollowProps & { brand: BrandView; tiers: boolean; slots: number }) {
  return (
    <article data-testid="brand-card" data-vendor={brand.id}
      className={cn(CARD, "grid grid-cols-[272px_minmax(0,1fr)] gap-6 p-5 xl:grid-cols-[300px_minmax(0,1fr)]")}>
      <div className="flex min-w-0 flex-col">
        <div className="flex items-start gap-3.5">
          <SellerAvatar brand={brand} className="h-14 w-14 text-base" />
          <div className="min-w-0 flex-1 pt-0.5">
            <SellerName brand={brand} className="text-base leading-6" />
            <PlaceAndSince brand={brand} className="mt-0.5" />
          </div>
        </div>
        <Badges brand={brand} tiers={tiers} className="mt-3" />
        <Facts brand={brand} className="mt-3" />
        <div className="mt-auto">
          <PriceRange products={brand.products} className="mt-3 border-t border-gray-100 pt-3" />
          <Actions brand={brand} {...follow} className="mt-3 grid grid-cols-2" />
        </div>
      </div>
      <Tiles brand={brand} slots={slots} />
    </article>
  );
}

// ── The tab ──

const LIST = "grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-1 lg:gap-4";

export function BrandResultsSkeleton() {
  const bar = "animate-pulse rounded bg-gray-100";
  return (
    <div data-testid="brand-skeleton" role="status" aria-label="Loading">
      <div className={cn(bar, "mb-4 h-4 w-48")} />
      <div className={LIST}>
        {[0, 1].map((i) => (
          <div key={i} className="overflow-hidden rounded-2xl border border-gray-200 lg:grid lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-6 lg:p-5 xl:grid-cols-[300px_minmax(0,1fr)]">
            <div className="h-44 animate-pulse bg-gray-100 lg:hidden" />
            <div className="space-y-3 p-4 lg:p-0">
              <div className="flex items-center gap-3">
                <div className="h-14 w-14 shrink-0 animate-pulse rounded-full bg-gray-100" />
                <div className={cn(bar, "h-4 w-36")} />
              </div>
              <div className={cn(bar, "h-3 w-44")} />
              <div className={cn(bar, "h-3 w-32")} />
              <div className="grid grid-cols-2 gap-2 pt-2">
                <div className="h-12 animate-pulse rounded-xl bg-gray-100" />
                <div className="h-12 animate-pulse rounded-xl bg-gray-100" />
              </div>
            </div>
            <div className="hidden grid-cols-4 content-center gap-3 lg:grid xl:grid-cols-6">
              {[0, 1, 2, 3, 4, 5].map((j) => <div key={j} className={cn("aspect-[4/5] animate-pulse rounded-lg bg-gray-100", j > 3 && "hidden xl:block")} />)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const listContainer = { show: { transition: { staggerChildren: 0.04 } } };
const listItem = { hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0, transition: { duration: 0.26 } } };

/** The sellers for a result set: the count, the Trust Seal filter and a card each, in the results' own order. */
export default function BrandResults({ brands, query, tiers }: { brands: BrandResult[]; query: string; tiers: boolean }) {
  const t = useT();
  const reduced = useReducedMotion();
  const laptop = useMinWidth(1024);
  const large = useMinWidth(1280);
  const queryClient = useQueryClient();
  // "Trust Seal" narrows the list and keeps the results' order; it is in the address, so Back keeps it.
  const [filter, setFilter] = useUrlState<"" | "seal">("bf", "", ["", "seal"]);
  const { facts, isPending } = useSearchBrandCards(brands.map((b) => b.id));
  // The account's real follows. Signed out, follow() asks the visitor to sign in.
  const { allBrands: followed, follow, unfollow } = useFollowing();
  const followedIds = new Set(followed.map((b) => b.id));
  const toggle = async (id: string) => {
    const done = await (followedIds.has(id) ? unfollow(id) : follow(id));
    // The card's follower count is counted in the database: read it again.
    if (done) await queryClient.invalidateQueries({ queryKey: [SEARCH_BRANDS_KEY] });
  };

  const all = brands.map((b) => viewOf(b, facts.get(b.id), isPending(b.id)));
  const sealed = all.filter((b) => b.verified);
  const list = filter === "seal" ? sealed : all;
  const chips = [["", "All"], ["seal", "Trust Seal"]] as const;

  return (
    <section data-testid="brand-results">
      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between lg:mb-4">
        <h2 data-testid="brand-count" className="min-w-0 text-sm text-gray-500 lg:text-base">
          <strong className="font-bold text-gray-900">{list.length}</strong>{" "}
          {query ? (
            <>
              <span>{t(list.length === 1 ? "seller makes" : "sellers make")}</span>{" "}
              <span data-no-translate className="font-semibold text-gray-900">"{query}"</span>
            </>
          ) : <span>{t(list.length === 1 ? "seller" : "sellers")}</span>}
        </h2>
        {(sealed.length > 0 || filter === "seal") && (
          <div className="flex shrink-0 gap-2" role="group" aria-label={t("Filter sellers")}>
            {chips.map(([key, label]) => (
              <button key={key || "all"} type="button" onClick={() => setFilter(key)} aria-pressed={filter === key}
                className={cn("inline-flex items-center gap-1 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
                  filter === key ? "border-brand-buyer bg-brand-buyer text-white" : "border-gray-200 bg-white text-gray-700 hover:border-gray-300")}>
                {key === "seal" && <BadgeCheck className="h-3.5 w-3.5" aria-hidden />}
                {t(label)}
              </button>
            ))}
          </div>
        )}
      </div>
      <ConvertedPriceNote className="mb-3" />
      {list.length === 0 ? (
        <div className="rounded-2xl border border-gray-200 px-4 py-8 text-center">
          <p className="text-sm font-semibold text-gray-700">{t("No sellers with the Trust Seal in these results")}</p>
          <button type="button" onClick={() => setFilter("")} className="mt-3 rounded-xl border border-gray-300 px-5 py-2.5 text-sm font-bold text-gray-900">
            {t("Show all sellers")}
          </button>
        </div>
      ) : (
        <motion.ul key={`${query}|${filter}`} variants={reduced ? {} : listContainer} initial={entrance()} animate="show" className={LIST}>
          {list.map((b) => {
            const props = { brand: b, tiers, following: followedIds.has(b.id), onToggle: () => toggle(b.id) };
            return (
              <motion.li key={b.id} variants={reduced ? {} : listItem} className="min-w-0">
                {laptop ? <WideCard {...props} slots={large ? 5 : 3} /> : <StackedCard {...props} />}
              </motion.li>
            );
          })}
        </motion.ul>
      )}
    </section>
  );
}
