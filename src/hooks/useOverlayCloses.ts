import { useEffect, useRef } from "react";
import { useBackCloses } from "@/hooks/useBackCloses";

/**
 * A home-made sheet or menu (one that isn't a Radix dialog) closes like the others: with the phone's Back
 * (useBackCloses) and with Escape. Vendor check 2026-12-23: the review QR sheet and a product's "More actions" menu
 * stayed open on both.
 */
export function useOverlayCloses(open: boolean, onClose: () => void): void {
  useBackCloses(open, onClose);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close.current(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
}
