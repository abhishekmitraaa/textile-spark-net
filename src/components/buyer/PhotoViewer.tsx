import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Minus, Plus, X } from "lucide-react";
import { CdnImg } from "@/components/CdnImg";
import { useBackCloses } from "@/hooks/useBackCloses";
import { cn } from "@/lib/utils";

/**
 * A product's photos full screen, to look closely (2026-12-02). Pages no longer zoom (index.html's viewport tag), so this
 * is where a buyer zooms: double-tap, + and −, or a two-finger pinch steps through 1×–3×, and a zoomed photo pans by
 * ordinary scrolling. Swipe or the arrows change the photo while it isn't zoomed. Back closes it (useBackCloses).
 * Loaded on the first tap through LazyModals.
 */
export interface PhotoViewerProps {
  open: boolean;
  onClose: () => void;
  photos: string[];
  /** The photo it opens on. */
  index: number;
  /** Drawn over the photo (the product page's watermark). */
  overlay?: ReactNode;
}

const MIN = 1;
const MAX = 3;
const DOUBLE_TAP_MS = 300;
const TAP_SLOP_PX = 10;
const SWIPE_PX = 50;

const clamp = (n: number) => Math.min(MAX, Math.max(MIN, n));

export default function PhotoViewer({ open, onClose, photos, index, overlay }: PhotoViewerProps) {
  const [at, setAt] = useState(index);
  const [scale, setScale] = useState(1);
  // The shown photo's width ÷ height, once it has loaded.
  const [ratio, setRatio] = useState<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  // The point (in the scroller's box) to keep still while the scale changes, and the scale before the change.
  const focus = useRef<{ x: number; y: number; from: number } | null>(null);
  const total = photos.length;

  useBackCloses(open, onClose);

  useEffect(() => {
    if (open) { setAt(index); setScale(1); }
  }, [open, index]);

  // The page under it doesn't scroll while it is open.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  const zoomTo = useCallback((next: number, x?: number, y?: number) => {
    const el = scroller.current;
    setScale((from) => {
      const to = clamp(next);
      if (el && to !== from) focus.current = { x: x ?? el.clientWidth / 2, y: y ?? el.clientHeight / 2, from };
      return to;
    });
  }, []);

  // Keep the focal point under the finger (or the middle) when the scale changes.
  useLayoutEffect(() => {
    const el = scroller.current;
    const f = focus.current;
    if (!el || !f) return;
    focus.current = null;
    const ratio = scale / f.from;
    el.scrollLeft = (el.scrollLeft + f.x) * ratio - f.x;
    el.scrollTop = (el.scrollTop + f.y) * ratio - f.y;
  }, [scale]);

  const show = useCallback((i: number) => {
    if (total === 0) return;
    setAt(((i % total) + total) % total);
    setScale(1);
  }, [total]);

  // Keys on a computer: arrows change the photo, + and − zoom. Escape is the dialog's own (Back closes it too).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight" && scale === 1) show(at + 1);
      else if (e.key === "ArrowLeft" && scale === 1) show(at - 1);
      else if (e.key === "+" || e.key === "=") zoomTo(scale + 1);
      else if (e.key === "-") zoomTo(scale - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, at, scale, show, zoomTo, onClose]);

  // Touch: a two-finger pinch zooms (the browser's own pinch is off); one finger pans a zoomed photo natively, and on an
  // unzoomed one a sideways swipe changes the photo. A non-passive listener, so the pinch can stop the page's gesture.
  const gesture = useRef<{ dist: number; scale: number } | null>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const lastTap = useRef(0);
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  useEffect(() => {
    const el = scroller.current;
    if (!open || !el) return;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const mid = (t: TouchList) => {
      const r = el.getBoundingClientRect();
      return { x: (t[0].clientX + t[1].clientX) / 2 - r.left, y: (t[0].clientY + t[1].clientY) / 2 - r.top };
    };
    const onStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        gesture.current = { dist: dist(e.touches), scale: scaleRef.current };
        swipe.current = null;
      } else if (e.touches.length === 1) {
        swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }
    };
    const onMove = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !gesture.current) return;
      e.preventDefault();
      const m = mid(e.touches);
      zoomTo(gesture.current.scale * (dist(e.touches) / gesture.current.dist), m.x, m.y);
    };
    const onEnd = (e: TouchEvent) => {
      if (gesture.current) {
        if (e.touches.length < 2) gesture.current = null;
        return;
      }
      const s = swipe.current;
      swipe.current = null;
      if (!s || e.changedTouches.length === 0) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      if (Math.abs(dx) < TAP_SLOP_PX && Math.abs(dy) < TAP_SLOP_PX) {
        // A double tap steps the zoom: 1× → 2× → 3× → 1×, centred where it was tapped.
        const now = Date.now();
        if (now - lastTap.current < DOUBLE_TAP_MS) {
          lastTap.current = 0;
          const r = el.getBoundingClientRect();
          const cur = scaleRef.current;
          zoomTo(cur >= MAX ? MIN : Math.floor(cur) + 1, t.clientX - r.left, t.clientY - r.top);
          e.preventDefault();
        } else {
          lastTap.current = now;
        }
        return;
      }
      if (scaleRef.current === 1 && Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
        setAt((i) => ((i + (dx < 0 ? 1 : -1)) % total + total) % total);
      }
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd, { passive: false });
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
    };
  }, [open, total, zoomTo]);

  const src = photos[Math.min(at, Math.max(total - 1, 0))];
  useEffect(() => setRatio(null), [src]);

  if (!open || total === 0 || typeof document === "undefined") return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Photo viewer"
      data-photo-viewer=""
      className="fixed inset-0 z-[200] flex flex-col bg-black text-white"
    >
      <div className="relative z-10 flex shrink-0 items-center justify-between gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2">
        <span className="min-w-[3.5rem] text-sm font-medium tabular-nums" aria-live="polite">
          {at + 1} / {total}
        </span>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => zoomTo(scale - 1)} disabled={scale <= MIN} aria-label="Zoom out"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 transition-colors hover:bg-white/20 disabled:opacity-40">
            <Minus className="h-5 w-5" />
          </button>
          <span className="w-10 text-center text-sm tabular-nums">{Math.round(scale * 10) / 10}×</span>
          <button type="button" onClick={() => zoomTo(scale + 1)} disabled={scale >= MAX} aria-label="Zoom in"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 transition-colors hover:bg-white/20 disabled:opacity-40">
            <Plus className="h-5 w-5" />
          </button>
        </div>
        <button type="button" onClick={onClose} aria-label="Close photo viewer" autoFocus
          className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 transition-colors hover:bg-white/20">
          <X className="h-5 w-5" />
        </button>
      </div>

      <div
        ref={scroller}
        data-photo-viewer-stage=""
        className={cn("relative min-h-0 flex-1 overscroll-contain", scale > 1 ? "overflow-auto" : "overflow-hidden")}
        // Unzoomed, every gesture is ours (swipe, double tap, pinch); zoomed, one finger scrolls the photo natively.
        style={{ touchAction: scale > 1 ? "pan-x pan-y" : "none" }}
        onDoubleClick={(e) => {
          // A mouse's double click; touch double taps are handled above.
          const r = e.currentTarget.getBoundingClientRect();
          zoomTo(scale >= MAX ? MIN : Math.floor(scale) + 1, e.clientX - r.left, e.clientY - r.top);
        }}
      >
        <div className="flex items-center justify-center" style={{ width: `${scale * 100}%`, height: `${scale * 100}%`, containerType: "size" }}>
          {/* The photo's own box, so the overlay covers the photo and not the black around it. */}
          <div className="relative shrink-0"
            style={ratio ? { width: `min(100cqw, 100cqh * ${ratio})`, height: `min(100cqh, 100cqw / ${ratio})` } : { width: "100%", height: "100%" }}>
            <CdnImg key={src} src={src} alt={`Photo ${at + 1} of ${total}`} draggable={false}
              onLoad={(e) => { const i = e.currentTarget; if (i.naturalWidth && i.naturalHeight) setRatio(i.naturalWidth / i.naturalHeight); }}
              className="absolute inset-0 h-full w-full select-none object-contain" />
            {overlay}
          </div>
        </div>
      </div>

      {total > 1 && (
        <div className="relative z-10 flex shrink-0 items-center justify-center gap-6 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button type="button" onClick={() => show(at - 1)} aria-label="Previous photo"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 transition-colors hover:bg-white/20">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button type="button" onClick={() => show(at + 1)} aria-label="Next photo"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 transition-colors hover:bg-white/20">
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      )}
    </div>,
    document.body,
  );
}
