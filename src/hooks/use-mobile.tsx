import * as React from "react";

const MOBILE_BREAKPOINT = 768;

const MOBILE_QUERY = `(max-width: ${MOBILE_BREAKPOINT - 1}px)`;

/**
 * True below 768 px, from the first render (performance audit 2026-11-29, Notifications profile): it used to start as
 * false and read `window.innerWidth` after the first render, so on a phone every user rendered the desktop variant
 * first and then again, and the read forced a layout of the whole page. `matchMedia` answers the same question
 * (`max-width: 767px` is `innerWidth < 768`) without a layout.
 */
export function useIsMobile() {
  const [isMobile, setIsMobile] = React.useState(
    () => typeof window !== "undefined" && window.matchMedia(MOBILE_QUERY).matches,
  );

  React.useEffect(() => {
    const mql = window.matchMedia(MOBILE_QUERY);
    const onChange = () => setIsMobile(mql.matches);
    mql.addEventListener("change", onChange);
    onChange();
    return () => mql.removeEventListener("change", onChange);
  }, []);

  return isMobile;
}

const DESKTOP_BREAKPOINT = 1024; // Tailwind's `lg`

/**
 * True from Tailwind's `lg` up. Use it only where the JS side has to agree with
 * the `lg:` classes — e.g. a master-detail page where a row either selects a
 * pane (desktop) or navigates to its own route (mobile). Plain responsive
 * styling should stay in CSS.
 */
export function useIsDesktop() {
  const [isDesktop, setIsDesktop] = React.useState(
    () => typeof window !== "undefined" && window.innerWidth >= DESKTOP_BREAKPOINT,
  );

  React.useEffect(() => {
    const mql = window.matchMedia(`(min-width: ${DESKTOP_BREAKPOINT}px)`);
    const onChange = () => setIsDesktop(mql.matches);
    mql.addEventListener("change", onChange);
    onChange();
    return () => mql.removeEventListener("change", onChange);
  }, []);

  return isDesktop;
}
