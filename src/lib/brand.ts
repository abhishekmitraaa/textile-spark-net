/**
 * The five brand colours as CSS colour strings that follow the site theme (admin
 * completion Phase 9). The channels live in index.css (--brand-*) and are replaced by
 * the theme saved in Cosora-Admin (SiteThemeApplier).
 *
 * Tailwind classes use the `brand-*` colours (`bg-brand-buyer/10`); this is for inline
 * styles. `alpha255` is the old two-digit hex alpha (`${CORAL}1a` becomes
 * `brand("buyer", 0x1a)`), so the rendered colour is exactly what it was.
 *
 * Not for a <canvas> or anything else that doesn't resolve CSS variables.
 */
export type BrandToken = "vendor" | "buyer" | "success" | "border" | "ink";

export function brand(token: BrandToken, alpha255?: number): string {
  return alpha255 === undefined
    ? `rgb(var(--brand-${token}))`
    : `rgb(var(--brand-${token}) / ${alpha255 / 255})`;
}

/** Cosora's default channels, for brandHex() outside a browser or before the theme loads. */
const DEFAULT_CHANNELS: Record<BrandToken, string> = {
  vendor: "37 111 239", buyer: "239 77 98", success: "20 174 92", border: "208 212 220", ink: "54 54 54",
};

/**
 * A brand colour as #rrggbb, read from the theme in force, for the few places that can't take a CSS variable (a
 * third-party widget such as Razorpay's checkout).
 */
export function brandHex(token: BrandToken): string {
  let channels = DEFAULT_CHANNELS[token];
  if (typeof document !== "undefined") {
    const live = getComputedStyle(document.documentElement).getPropertyValue(`--brand-${token}`).trim();
    if (/^\d{1,3}\s+\d{1,3}\s+\d{1,3}$/.test(live)) channels = live;
  }
  return "#" + channels.split(/\s+/).map((c) => Math.min(255, Number(c)).toString(16).padStart(2, "0")).join("");
}
