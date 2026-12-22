const SEP = " — ";

/** A requirement's title: the product first, then its category (Mitra, 2026-12-22: a cut-off line still says what is wanted). */
export function requirementTitle(productName: string, category: string | null | undefined): string {
  const name = productName.trim();
  return (category && category !== name ? `${name}${SEP}${category}` : name).slice(0, 120);
}

/**
 * How a list shows a requirement: the product as the heading, its category in small text under it. Reads titles written
 * before 2026-12-22 too ("Category — Product"). A title in the buyer's own words is the heading as it stands.
 */
export function requirementHeading(r: { title: string; productName: string }): { name: string; category: string | null } {
  const name = r.productName.trim();
  if (name && r.title.startsWith(name + SEP)) return { name, category: r.title.slice(name.length + SEP.length).trim() || null };
  const at = r.title.indexOf(SEP);
  // The old form was cut at 120 characters, so its second half may be only the start of the product's name.
  const rest = at > 0 ? r.title.slice(at + SEP.length) : "";
  if (rest && name.startsWith(rest)) return { name, category: r.title.slice(0, at) };
  return { name: r.title, category: null };
}
