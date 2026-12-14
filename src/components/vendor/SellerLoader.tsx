import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

// The seller side's loading screen (2026-12-14): a swatch of fabric weaving itself, the Cosora seller logo, and a line
// saying Cosora is taking care of the seller's business. Seller side only: the buyer side keeps its own loading states.
//
// Plain SVG and CSS (index.css, "Seller loader"), no animation library: the route fallback in App.tsx is in the first
// script. prefers-reduced-motion shows the woven swatch still.

const THREADS = [0, 1, 2, 3, 4, 5];
const PITCH = 10;
const WIDTH = 6;
const at = (i: number) => 2 + i * PITCH;

/** Six warp threads, six weft rows shuttling left and right, and the warp crossing over every other one. */
function Loom({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 60 60" width={size} height={size} aria-hidden="true" focusable="false" className="block">
      {THREADS.map((i) => (
        <rect key={`w${i}`} className="seller-loom-warp" x={at(i)} y={0} width={WIDTH} height={60} />
      ))}
      {/* Each row shuttles in from alternate sides, one after another. */}
      {THREADS.map((j) => (
        <rect
          key={`f${j}`}
          className={cn("seller-loom-row", j % 2 === 0 ? "seller-loom-weft" : "seller-loom-weft-deep")}
          data-dir={j % 2 === 0 ? "ltr" : "rtl"}
          style={{ animationDelay: `${j * 0.3}s` }}
          x={0} y={at(j)} width={60} height={WIDTH} rx={3}
        />
      ))}
      {/* Where the warp passes over a row: the warp's colour, so the cloth reads as woven. With no row under it yet,
          it is part of the warp thread and shows nothing of its own. */}
      {THREADS.flatMap((j) => THREADS.filter((i) => (i + j) % 2 === 0).map((i) => (
        <rect key={`o${i}-${j}`} className="seller-loom-warp" x={at(i)} y={at(j) - 0.5} width={WIDTH} height={WIDTH + 1} />
      )))}
    </svg>
  );
}

interface SellerLoaderProps {
  /** What is opening, in the seller's words ("Getting your dashboard ready"). Only ever what is true of the page. */
  context?: string;
  /** "screen" fills the viewport (a page's code loading), "page" the content area, "inline" a card. */
  variant?: "screen" | "page" | "inline";
  /** Stays invisible for a moment, so a load that finishes in a frame or two flashes nothing. */
  delayed?: boolean;
  className?: string;
}

export function SellerLoader({ context, variant = "page", delayed = false, className }: SellerLoaderProps) {
  // Past 8 s, say so: a slow connection is the likely reason, and the seller should know the page hasn't stuck.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setSlow(true), 8000);
    return () => window.clearTimeout(t);
  }, []);

  if (variant === "inline") {
    return (
      <div role="status" aria-live="polite" data-delayed={delayed || undefined}
        className={cn("seller-loader flex items-center justify-center gap-3 py-8", className)}>
        <span className="seller-loom-tile flex h-11 w-11 shrink-0 items-center justify-center rounded-xl">
          <Loom size={26} />
        </span>
        <span className="text-left">
          <span className="block text-sm font-semibold text-brand-ink">{context ?? "Taking care of your business"}</span>
          {slow && <span className="block text-xs text-muted-foreground">Still working on it. A slow connection can take a little longer.</span>}
        </span>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      data-delayed={delayed || undefined}
      className={cn(
        "seller-loader flex flex-col items-center justify-center px-6 text-center",
        variant === "screen" ? "seller-loader-screen min-h-[100dvh]" : "min-h-[55vh] py-12",
        className,
      )}
    >
      <span className="seller-loom-tile flex h-[88px] w-[88px] items-center justify-center rounded-[26px]">
        <Loom size={56} />
      </span>
      <img
        src="/cosora-seller-logo.svg"
        alt="Cosora For Sellers"
        draggable={false}
        className="mt-6 block h-9 w-auto select-none"
      />
      <p className="mt-4 text-base font-semibold text-brand-ink">Taking care of your business</p>
      {context && <p className="mt-1 text-sm text-muted-foreground">{context}</p>}
      <p className={cn("mt-3 max-w-xs text-xs text-muted-foreground transition-opacity duration-500", slow ? "opacity-100" : "opacity-0")}
        aria-hidden={!slow}>
        Still working on it. A slow connection can take a little longer.
      </p>
    </div>
  );
}

/** What a seller page is, for the loader while its code loads (App.tsx's route fallback). Undefined: no line. */
const ROUTE_CONTEXT: Array<[string[], string]> = [
  [["/seller-home"], "Getting your dashboard ready"],
  [["/products", "/upload", "/upload-video", "/upload-catalogue"], "Opening your products"],
  [["/leads", "/lead-alerts", "/overseas-leads"], "Opening your leads"],
  [["/crm"], "Opening your CRM"],
  [["/quotes"], "Opening your quotes"],
  [["/analytics"], "Opening your analytics"],
  [["/advertisements", "/old-advertisements", "/competitor-ads", "/visibility"], "Opening your ads"],
  [["/subscription", "/my-payments"], "Opening your plan and payments"],
  [["/my-store", "/business-profile", "/business-profile-score", "/add-social-links"], "Opening your store"],
  [["/kyc"], "Opening your documents"],
  [["/reviews"], "Opening your reviews"],
  [["/settings"], "Opening your settings"],
  [["/chat", "/chats"], "Opening your messages"],
  [["/onboarding"], "Opening your registration"],
];

export function sellerRouteContext(pathname: string): string | undefined {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  for (const [bases, line] of ROUTE_CONTEXT) {
    if (bases.some((b) => path === b || path.startsWith(`${b}/`))) return line;
  }
  return undefined;
}
