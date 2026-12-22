import { BuyerLoader } from "@/components/buyer/BuyerLoader";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, Clapperboard } from "lucide-react";
import VideoCloseUpsViewer from "@/components/buyer/VideoCloseUpsViewer";
import { devOnlyVideoCloseUps, rankVideoCloseUps } from "@/data/videoCloseUps";
import { FEED_LIMIT, fetchVideoCloseUpsPage, useVideoCloseUp, useVideoCloseUps } from "@/lib/queries/videos";
import { usePreferences } from "@/lib/preferencesStore";
import { usePreferredVideoCategoryNames } from "@/lib/queries/forYou";
import { useStepBack } from "@/hooks/useStepBack";

// ─────────────────────────────────────────────────────────────
// /video-closeups — dedicated route
//
// Opens the full-screen reel viewer immediately on mount (arriving here via a
// nav tap IS the "open" action) and navigates back when the viewer closes.
//
// Data source: vendor-uploaded reels from `product_videos` (Supabase), and
// nothing else in production. The sample clips are dev-only — see
// devOnlyVideoCloseUps().
//
// The viewer renders null on an empty list, so with no live videos this route
// used to be a blank white screen with no way back. Loading and empty states
// are handled here instead.
//
// A SHARED LINK, /video-closeups?v=<id> (2026-10-14: the viewer's Share), opens on
// that video, then the rest of the feed. One outside the feed's first page is
// fetched on its own; an id that isn't a live video just opens the feed.
// ─────────────────────────────────────────────────────────────

export default function VideoCloseUpsPage() {
  const [isOpen, setIsOpen] = useState(true);
  const [bookmarkedVideoIds, setBookmarkedVideoIds] = useState<Set<string>>(new Set());

  const { data: dbVideos, isPending, isError, refetch, isFetching } = useVideoCloseUps();
  // A failed read is its own state, never "No video close-ups yet" (review M-21).
  const readFailed = isError && !dbVideos;
  const usingDevFallback = !dbVideos?.length;
  const catalogue = usingDevFallback ? devOnlyVideoCloseUps() : dbVideos;

  const [searchParams, setSearchParams] = useSearchParams();
  // The video a link opened (`?v=` on arrival). Only that one: the reel writes `?v=` as it moves, and a later page's
  // video read as a "shared link" unmounted the reel while it was fetched, which reopened it at the top (2026-12-04).
  const [sharedId] = useState(() => searchParams.get("v"));
  const sharedInFeed = sharedId ? catalogue.find((v) => v.id === sharedId) ?? null : null;
  const sharedQuery = useVideoCloseUp(!isPending && sharedId && !sharedInFeed ? sharedId : null);
  const shared = sharedInFeed ?? sharedQuery.data ?? null;
  // Wait for a linked video before freezing the order below, or the reel opens without it.
  const waitingForShared = Boolean(sharedId && !sharedInFeed && sharedQuery.fetchStatus === "fetching");

  // The buyer's REAL stored preferences (buyer_profiles.preferred_categories,
  // hydrated on sign-in by preferencesStore), which is what already drives
  // products.ts's useYouMightLike. Seeding the ranking with these means a
  // signed-in buyer gets a personalised reel on their FIRST slide, not only
  // after they have bookmarked something — the previous behaviour ignored a
  // signal the account had been carrying all along.
  const { categories: preferredIds } = usePreferences();
  // Resolved through pref_category_map against the live taxonomy, not the old
  // hardcoded legacy-name table — which matched zero live categories for eight
  // of the nine preferences after the 2026-09-07 retaxonomy.
  const preferredNames = usePreferredVideoCategoryNames(preferredIds);

  // Same in-session interest signal NewArrivals.tsx uses, now folded on top of
  // the stored one. Order matters only for readability — it's a Set union.
  const interestedCategories = useMemo(() => {
    const cats = new Set<string>(preferredNames);
    for (const video of catalogue) {
      if (bookmarkedVideoIds.has(video.id)) cats.add(video.category);
    }
    return cats;
  }, [bookmarkedVideoIds, catalogue, preferredNames]);

  const rankedVideoCloseUps = useMemo(() => {
    const ranked = rankVideoCloseUps(catalogue, interestedCategories);
    return shared ? [shared, ...ranked.filter((v) => v.id !== shared.id)] : ranked;
  }, [catalogue, interestedCategories, shared]);

  // The viewer must receive a list whose ORDER never changes while it's open.
  // Bookmarking a slide feeds interestedCategories, which re-runs the ranking
  // and produces a differently-ordered array — so without this snapshot the
  // reel reshuffles under the user's finger mid-scroll, and with windowing that
  // is a visible jump onto a different product. Re-ranking now affects the next
  // open instead, which is the correct semantic anyway: in-session interest
  // should shape what you see next time, not shuffle the deck you're holding.
  //
  // The snapshot must not latch onto the dev fallback, though.
  // devOnlyVideoCloseUps() returns its samples SYNCHRONOUSLY while the real
  // query is still pending, so the first pass froze those and never re-synced —
  // in dev the reel showed sample clips even with real rows in the table, which
  // makes hand-testing this feature actively misleading. Tracking which source
  // the snapshot came from lets it re-arm exactly once, when real rows
  // supersede the fallback, without giving up the freeze.
  const [openList, setOpenList] = useState<typeof rankedVideoCloseUps>([]);
  const [snapshotFromDev, setSnapshotFromDev] = useState(false);
  useEffect(() => {
    if (!isOpen || rankedVideoCloseUps.length === 0 || waitingForShared) return;
    const supersededByRealData = snapshotFromDev && !usingDevFallback;
    if (openList.length === 0 || supersededByRealData) {
      setOpenList(rankedVideoCloseUps);
      setSnapshotFromDev(usingDevFallback);
    }
  }, [isOpen, openList.length, rankedVideoCloseUps, snapshotFromDev, usingDevFallback, waitingForShared]);

  // The next page (2026-12-04: the reel ended after its first 30). Read when the video on screen is within five of the
  // end, and added AFTER everything held, so nothing on screen moves. A full first page means there may be more; a
  // short page means the end. A failed read is tried again on a later swipe, at most every 10 s.
  const pages = useRef({ next: FEED_LIMIT, loading: false, done: false, failedAt: 0 });
  const loadMore = () => {
    const s = pages.current;
    if (usingDevFallback || s.loading || s.done || Date.now() - s.failedAt < 10_000) return;
    if ((dbVideos?.length ?? 0) < FEED_LIMIT) { s.done = true; return; }
    s.loading = true;
    fetchVideoCloseUpsPage(s.next)
      .then((page) => {
        s.next += FEED_LIMIT;
        if (page.length < FEED_LIMIT) s.done = true;
        setOpenList((held) => {
          const base = held.length ? held : rankedVideoCloseUps;
          const have = new Set(base.map((v) => v.id));
          const fresh = page.filter((v) => !have.has(v.id));
          return fresh.length ? [...base, ...fresh] : base;
        });
      })
      .catch(() => { s.failedAt = Date.now(); })
      .finally(() => { s.loading = false; });
  };

  // `window.history.length` counts other sites' entries too, so opened from a shared link it went back off Cosora
  // (2026-11-18 review, H-08). useStepBack asks this app's own history.
  const goBack = useStepBack("/home/new-arrivals");

  const handleClose = () => {
    setIsOpen(false);
    setTimeout(goBack, 200);
  };

  // Nothing to show: either still fetching, or genuinely no live videos. The
  // viewer would render null in both cases, stranding the buyer on a blank
  // page, so this route owns those states itself.
  if (isPending || waitingForShared || readFailed || rankedVideoCloseUps.length === 0) {
    return (
      <main className="min-h-screen bg-white flex flex-col">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-gray-100">
          <button onClick={goBack} aria-label="Go back" className="-ml-1 p-1.5 rounded-full hover:bg-gray-100">
            <ArrowLeft className="w-5 h-5 text-gray-700" />
          </button>
          <h1 className="text-base font-bold text-gray-900">Video Close-Ups</h1>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center px-8 text-center">
          {isPending || waitingForShared ? (
            <BuyerLoader className="min-h-0 py-0" />
          ) : readFailed ? (
            <>
              <div className="w-14 h-14 rounded-full bg-gray-50 flex items-center justify-center mb-4">
                <Clapperboard className="w-6 h-6 text-gray-300" />
              </div>
              <p className="text-sm font-semibold text-gray-900">Couldn't load video close-ups</p>
              <p className="mt-1.5 text-sm text-gray-500 max-w-xs">Check your connection and try again.</p>
              <button
                onClick={() => void refetch()}
                disabled={isFetching}
                className="mt-6 rounded-xl bg-brand-buyer px-5 py-2.5 text-sm font-bold text-white active:scale-[0.99] disabled:opacity-60"
              >
                {isFetching ? "Trying again…" : "Try again"}
              </button>
            </>
          ) : (
            <>
              <div className="w-14 h-14 rounded-full bg-gray-50 flex items-center justify-center mb-4">
                <Clapperboard className="w-6 h-6 text-gray-300" />
              </div>
              <p className="text-sm font-semibold text-gray-900">No video close-ups yet</p>
              <p className="mt-1.5 text-sm text-gray-500 max-w-xs">
                Suppliers haven't posted any product videos yet. Check back soon.
              </p>
              <button
                onClick={goBack}
                className="mt-6 rounded-xl bg-brand-buyer px-5 py-2.5 text-sm font-bold text-white active:scale-[0.99]"
              >
                Back to browsing
              </button>
            </>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-white">
      <h1 className="sr-only">Video Close-Ups</h1>
      <VideoCloseUpsViewer
        videos={openList.length ? openList : rankedVideoCloseUps}
        initialIndex={0}
        isOpen={isOpen}
        onClose={handleClose}
        backCloses={false}
        onBookmarkChange={setBookmarkedVideoIds}
        // The address follows the video on screen (replace, not push), so back from a listing the card opened,
        // a refresh, or a copied address returns to this video (2026-10-16).
        onActiveChange={(v) => {
          if (searchParams.get("v") !== v.id) setSearchParams({ v: v.id }, { replace: true, preventScrollReset: true });
          const list = openList.length ? openList : rankedVideoCloseUps;
          // Only on the real list: the development samples are four videos, all "near the end".
          if (!snapshotFromDev && list.findIndex((x) => x.id === v.id) >= list.length - 5) loadMore();
        }}
      />
    </main>
  );
}
