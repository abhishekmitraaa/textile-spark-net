import { useCallback, useSyncExternalStore } from "react";

/** True while the window is at least `px` wide (Tailwind's lg is 1024). */
export function useMinWidth(px: number): boolean {
  const query = `(min-width: ${px}px)`;
  const subscribe = useCallback((changed: () => void) => {
    const mq = window.matchMedia(query);
    mq.addEventListener("change", changed);
    return () => mq.removeEventListener("change", changed);
  }, [query]);
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}
