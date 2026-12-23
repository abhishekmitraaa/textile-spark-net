import { useBackCloses } from "@/hooks/useBackCloses";

/**
 * A home-made sheet or menu (one that isn't a Radix dialog) closes like the others: with the phone's Back and with
 * Escape. useBackCloses answers both, the overlay on top first; this had its own Escape listener beside it, which closed
 * a sheet and the menu over it at once (2026-12-23). The seller pages keep this name.
 */
export function useOverlayCloses(open: boolean, onClose: () => void): void {
  useBackCloses(open, onClose);
}
