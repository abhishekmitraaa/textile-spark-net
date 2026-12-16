import { useEffect, useState } from "react";
import CosoraLogo from "@/components/CosoraLogo";
import { cn } from "@/lib/utils";

// The buyer side's loading screen (2026-12-16): the Cosora logo, a needle running a line of stitches under it, and a
// line about sourcing beneath. Buyer side only: sellers have their own (src/components/vendor/SellerLoader.tsx).
//
// Plain SVG and CSS (index.css, "Buyer loader"), no animation library: the route fallback in App.tsx is in the first
// script. prefers-reduced-motion shows the stitches still and keeps one line.

/**
 * Cosora's own lines, not quotations of anyone: nothing here is attributed to a person. Each is a plain sentence so the
 * translation catalogues key it as written (the quote marks are drawn separately).
 */
export const BUYER_LOADER_QUOTES = [
  "Every great collection begins with the right fabric.",
  "Quality is woven in, one thread at a time.",
  "The right supplier is worth the search.",
  "Great style starts long before it reaches the shelf.",
  "Good sourcing is the quiet strength of every great store.",
  "Good fabric speaks for itself.",
] as const;

// Each loader that opens takes the next line, starting from a random one, so two pages in a row rarely repeat.
let nextQuote = -1;
function takeQuote(): number {
  if (nextQuote < 0) nextQuote = typeof window === "undefined" ? 0 : Math.floor(Math.random() * BUYER_LOADER_QUOTES.length);
  const i = nextQuote;
  nextQuote = (nextQuote + 1) % BUYER_LOADER_QUOTES.length;
  return i;
}

/**
 * A row of ten running stitches (8 px, 13 px apart: index.css draws them) put down one at a time, with the needle
 * leading them. One timeline for the whole row, so it fades out together before the next row starts.
 */
function Stitch() {
  return (
    <span className="relative block h-4 w-[133px]" aria-hidden="true">
      <span className="buyer-stitch-line absolute left-1 top-[9px] h-[2.4px] w-[125px]" />
      <svg viewBox="-1 -9 10 10" width={10} height={10} focusable="false" className="buyer-needle absolute left-[3px] top-px block overflow-visible">
        <line x1={0} y1={0} x2={8} y2={-8} strokeWidth={1.4} strokeLinecap="round" />
        <circle cx={6.6} cy={-6.6} r={1} fill="none" strokeWidth={0.9} />
      </svg>
    </span>
  );
}

interface BuyerLoaderProps {
  /** "screen" fills the viewport (a page's code loading), "page" the content area under the buyer's bars. */
  variant?: "screen" | "page";
  /** What is loading, in the buyer's words ("Loading your interests…"). Only ever what is true of the page. */
  context?: string;
  /** Stays invisible for a moment, so a load that finishes in a frame or two flashes nothing. */
  delayed?: boolean;
  className?: string;
}

export function BuyerLoader({ variant = "page", context, delayed = false, className }: BuyerLoaderProps) {
  const [quote, setQuote] = useState(takeQuote);
  // Past 8 s, say so: a slow connection is the likely reason, and the buyer should know the page hasn't stuck.
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setSlow(true), 8000);
    // A long wait moves on to the next line every few seconds; with reduced motion the first line stays.
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const r = still ? undefined : window.setInterval(() => setQuote(takeQuote()), 4500);
    return () => {
      window.clearTimeout(t);
      if (r) window.clearInterval(r);
    };
  }, []);

  return (
    <div
      role="status"
      aria-live="polite"
      data-delayed={delayed || undefined}
      className={cn(
        "buyer-loader flex flex-col items-center justify-center px-6 text-center",
        variant === "screen" ? "buyer-loader-screen min-h-[100dvh]" : "min-h-[55vh] py-12",
        className,
      )}
    >
      <span className="sr-only">Loading</span>
      <CosoraLogo height={variant === "screen" ? 40 : 34} className="buyer-loader-logo" />
      <div className="mt-4">
        <Stitch />
      </div>
      <figure className="mt-6 max-w-[19rem]" aria-hidden="true">
        <blockquote key={quote} className="buyer-loader-quote font-display text-[17px] italic leading-snug text-brand-ink">
          <span className="buyer-loader-mark" aria-hidden="true">“</span>
          {BUYER_LOADER_QUOTES[quote]}
          <span className="buyer-loader-mark" aria-hidden="true">”</span>
        </blockquote>
      </figure>
      {context && <p className="mt-4 text-sm text-muted-foreground">{context}</p>}
      <p className={cn("mt-3 max-w-xs text-xs text-muted-foreground transition-opacity duration-500", slow ? "opacity-100" : "opacity-0")}
        aria-hidden={!slow}>
        Still working on it. A slow connection can take a little longer.
      </p>
    </div>
  );
}
