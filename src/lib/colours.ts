/** Swatches for the colours sellers name. One not listed has no dot: a grey one read as the colour grey. */
export const COLOUR_SWATCH: Record<string, string> = {
  beige: "#E8D5B7", black: "#1A1A1A", blue: "#2471A3", brown: "#7B4A2B", burgundy: "#6D1A36", charcoal: "#36454F",
  coral: "#FF7F6B", cream: "#FFF6DC", gold: "#D4AF37", green: "#2D6A4F", grey: "#9E9E9E", gray: "#9E9E9E",
  indigo: "#3F3D8F", ivory: "#FFFFF0", khaki: "#C3B091", lavender: "#C8B6E2", maroon: "#7F1D3A", mint: "#A8E6CF",
  mustard: "#D8A31A", navy: "#1B2A4A", "navy blue": "#1B2A4A", olive: "#6B7A3D", orange: "#E67E22", peach: "#FFCBA4",
  pink: "#EC7FA9", purple: "#7D3C98", red: "#C0392B", rust: "#B7410E", silver: "#C0C0C0", "sky blue": "#87CEEB",
  tan: "#D2B48C", teal: "#1F8A8A", turquoise: "#40C9C0", white: "#F5F5F5", wine: "#722F37", yellow: "#F1C40F",
};

/**
 * The colours of a listing, one each (buyer check, 2026-12-22). A seller who typed "White, pink" in one box gave two
 * colours; the page showed one grey chip named "White, pink", and a quote request could only ask for both.
 */
export function splitColours(listed: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of listed.flatMap((c) => c.split(/[,/;|]/))) {
    const c = raw.replace(/\s+/g, " ").trim();
    if (!c || seen.has(c.toLowerCase())) continue;
    seen.add(c.toLowerCase());
    out.push(c[0].toUpperCase() + c.slice(1));
  }
  return out;
}
