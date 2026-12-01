# Phone speed: plan and results (2026-12-01)

Mitra (2026-12-01): "start optimising the phone speed now to the max". Branch `perf/phone-speed`, local only. Nothing is
released until Mitra says so. Starting point: `speed-test-mumbai-2026-11-30.md`.

## 1. What slows a phone down (measured before any change)

Live code (`1276fcc`) in a local lab, described in §4, with Lighthouse's phone limits (4× slower processor, 150 ms
latency, 1.6 Mbps).

1. **Nothing shows until about 246 KB of script has downloaded and run.** It finishes downloading at about 2.35 s, and
   the first paint comes at 3.1–4.6 s. This affects every page.
2. **Page files load in a chain.** Search and product pages find 25–30 more small files only once the main script runs
   (from 2.5 s to 3.4 s).
3. **Data is requested late.** New Arrivals makes its nine reads at 3.3 s, after a 750 ms render. Only product, store
   and typed-search pages start any reads before rendering.
4. **Files that compete with the photos:**
   - the 65 KB logo, shown about 20 px tall
   - the 63 KB extended-Latin files for Open Sans and Roboto, loaded only for `₹`. Open Sans and Barlow Condensed don't
     even contain `₹`.
   - 58 KB of filter definitions on search
   - the 30 KB animation engine
5. **Rendering happens in long, unbroken tasks.** New Arrivals has tasks of 751, 402 and 768 ms, and search has one of
   468 ms. React doesn't split up a first render or a data update by default.
6. **The landing headline starts see-through**, so it appears about 0.75 s after the first paint.

## 2. Plan

| Phase | Change | Why |
|---|---|---|
| 1 | Smaller logo, a separate `₹` font file, smaller landing and seller pictures, no fade on the landing headline | Saves 60–190 KB on many pages |
| 2 | React splits the first render into small pieces; lists update at lower priority | Shorter blocking tasks |
| 3 | Each route's HTML names its own page files, so they download alongside the main script | Removes the chain |
| 4 | Signed-out visitors' first data starts with the HTML; other pages also start their reads before rendering | Data is ready when the app starts |
| 5 | Pages that don't need each other's code stop sharing it in the first script | Smaller first download |
| 6 | Public pages' HTML carries their first screen, drawn at build time from the real components | Shows content before the script runs |
| 7 | Less work per page: things below the first screen wait, and search's filter definitions load later | Less blocking, earlier photos |

**Not planned:**
- **Server rendering of live data, or moving to Next.js.** That would be a rewrite, and the audit rejected it.
- **Anything in sign-in.** Its pages keep their behaviour, and their forms aren't drawn ahead of the script.

## 3. Rules for this work

- **The app stays the source of truth.** The early HTML is a picture of the app's own first screen, for signed-out
  visitors in English. Anyone else gets the page as it is today. If the early HTML can't be used, the page still loads
  normally.
- **No fixed copies of query addresses.** Early data addresses come from the app's own query code at build time.
- **No content is removed.** A section may appear later, but never less of it.
- **Blocking time is reported two ways.** TBT only counts work after the first paint, so an earlier first paint can
  raise TBT even when there's less work. The results also show **all** blocking time and the longest task.

## 4. How it's measured

`.claude/tmp/lab/lab.mjs` (git-ignored) runs builds side by side, taking turns, after one warm-up round that isn't
counted. It uses HTTP/2 and TLS, and the real `/api/public-data` function with a warm in-memory cache, to act like
Vercel's edge. Only read-only database functions and plain reads reach production. Everything else is answered on this
computer. Tests run on mains power, with Windows' power and sleep events checked. Live results still need checking after
release.

## 5. Results

To be added as each phase is measured.
