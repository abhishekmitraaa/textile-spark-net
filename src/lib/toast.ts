import type { toast as SonnerToast } from "sonner";

// The messages that slide in ("Saved", "Couldn't send"). The library that draws them (~10 KB) loads once the page is
// idle, or when the first message is asked for, instead of in every visit's first script (phone speed, 2026-12-01).
// Import `toast` from here, never from "sonner". A message asked for before the library has arrived is kept and shown,
// in order, as soon as it has (src/components/ui/sonner.tsx).

type Title = Parameters<typeof SonnerToast>[0];
type Options = Parameters<typeof SonnerToast>[1];
type Kind = "message" | "success" | "error" | "info" | "warning";
export interface PendingToast { kind: Kind; title: Title; options: Options }

let show: ((t: PendingToast) => void) | null = null;
let wake: (() => void) | null = null;
const waiting: PendingToast[] = [];

function send(kind: Kind, title: Title, options: Options): void {
  const t = { kind, title, options };
  if (show) {
    show(t);
    return;
  }
  waiting.push(t);
  wake?.();
}

/** The Toaster's loader: called when a message is waiting (at once, if one already is). */
export function onToastWaiting(load: () => void): () => void {
  wake = load;
  if (waiting.length) load();
  return () => { if (wake === load) wake = null; };
}

/** The Toaster is on screen: show what was waiting, then every later message straight away. */
export function connectToasts(draw: (t: PendingToast) => void): () => void {
  show = draw;
  for (const t of waiting.splice(0)) draw(t);
  return () => { if (show === draw) show = null; };
}

const of = (kind: Kind) => (title: Title, options?: Options) => send(kind, title, options);

export const toast = Object.assign(of("message"), {
  message: of("message"),
  success: of("success"),
  error: of("error"),
  info: of("info"),
  warning: of("warning"),
});
