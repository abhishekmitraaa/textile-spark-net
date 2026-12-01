import { useLayoutEffect } from "react";
import { entrancesOn } from "@/lib/entrance";

/*
 * A public page's HTML carries its first screen, drawn by the build from the app's own components
 * (scripts/route-pages.mjs; phone speed, 2026-12-01), so a phone shows the page while the script downloads. It is a
 * picture with working links: the app renders beside it, unseen, and takes its place once the page is ready.
 * index.html shows it only to a signed-out English visitor on the route it was drawn for.
 */
const wasDrawn = typeof document !== "undefined"
  && document.getElementById("first-screen") !== null
  && !document.documentElement.classList.contains("no-first-screen");

/**
 * The visitor is already looking at this page's drawn first screen: its CSS entrances have played there, and must not
 * play again when the app takes its place. False when the build draws the page, and after the first tap or move.
 */
export function entrancesPlayed(): boolean {
  return wasDrawn && !entrancesOn();
}

export function removeFirstScreen(): void {
  if (typeof document !== "undefined") document.getElementById("first-screen")?.remove();
}

/**
 * Takes the drawn first screen away in the same frame as the page appears. Rendered inside the pages' <Suspense>,
 * before them: its effect runs only once the page itself has been drawn, and before the page's own layout effects.
 */
export function FirstScreenGone() {
  useLayoutEffect(removeFirstScreen, []);
  return null;
}
