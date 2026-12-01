/**
 * The rules of the built stylesheet that a drawn first screen uses (phone speed, 2026-12-01). They go inline in that
 * page's HTML, so it can be shown without waiting for the whole stylesheet (24 KB), which competed with the page's
 * scripts. The whole stylesheet downloads beside them and is applied before the app appears (src/main.tsx).
 *
 * Kept, in the stylesheet's own order: rules for elements and the theme's variables, and rules whose every class is on
 * the page. Left out: @font-face (a font would compete with the scripts; it starts with the full stylesheet, as it
 * always has; one that only names the device's own fonts is kept), states nothing can be in before the app (hover, focus, active…), and keyframes no kept rule uses.
 */
import postcss from "postcss";

const CLASS = /\.((?:\\[0-9a-fA-F]{1,6}\s?|\\.|[\w-]|[^\x00-\x7F])+)/g;
const unescape = (s) =>
  s.replace(/\\([0-9a-fA-F]{1,6})\s?|\\(.)/g, (_, hex, char) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : char));
const STATE = /:(?:hover|focus|focus-visible|focus-within|active|disabled|checked|visited|target|autofill|-webkit-autofill|open)\b|::(?:selection|-moz-selection|file-selector-button|-webkit-scrollbar)/;

export function criticalCss(css, html) {
  const classes = new Set(
    [...html.matchAll(/\sclass="([^"]*)"/g)].flatMap((m) => m[1].replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&gt;/g, ">").replace(/&lt;/g, "<").split(/\s+/)),
  );
  const used = (selector) => !STATE.test(selector) && [...selector.matchAll(CLASS)].every((m) => classes.has(unescape(m[1])));
  const root = postcss.parse(css);
  root.walkComments((c) => c.remove());
  root.walkAtRules(/^(font-face|charset|import)$/, (r) => {
    if (!(r.name === "font-face" && !r.toString().includes("url("))) r.remove();
  });
  root.walkRules((rule) => {
    if (rule.parent?.type === "atrule" && /keyframes$/.test(rule.parent.name)) return;
    const kept = rule.selectors.filter(used);
    if (kept.length) rule.selectors = kept;
    else rule.remove();
  });
  const values = [];
  root.walkDecls(/^(animation|animation-name|--tw-.*)$/, (d) => { values.push(d.value); });
  root.walkDecls(/^animation/, (d) => { values.push(d.value); });
  const animations = values.join(" ");
  root.walkAtRules(/keyframes$/, (r) => { if (!new RegExp(`(^|[\\s,])${r.params}([\\s,]|$)`).test(animations)) r.remove(); });
  // Empty @media and @supports blocks, innermost first.
  for (let removed = true; removed;) {
    removed = false;
    root.walkAtRules((r) => {
      if (r.nodes && r.nodes.length === 0) {
        r.remove();
        removed = true;
      }
    });
  }
  const out = root.toString();
  if (/<\/style/i.test(out)) throw new Error("critical-css: the stylesheet contains </style");
  return out;
}
