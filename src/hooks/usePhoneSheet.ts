import { useSyncExternalStore } from "react";

/**
 * Where a pop-up is a bottom sheet (components/buyer/PhoneSheet.tsx): a narrow screen, or a touch screen narrower
 * than a laptop (a phone on its side, a foldable, a small tablet, "Desktop site"). A width alone gave those the
 * centred desktop dialog (2026-12-02).
 */
export const PHONE_SHEET_QUERY = "(max-width: 767px), (pointer: coarse) and (max-width: 1023px)";

function subscribe(onChange: () => void) {
  const list = window.matchMedia(PHONE_SHEET_QUERY);
  list.addEventListener("change", onChange);
  return () => list.removeEventListener("change", onChange);
}

/** Right from the first render: a sheet opened by a tap must not start as a dialog and then change. */
export function usePhoneSheet(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(PHONE_SHEET_QUERY).matches, () => false);
}
