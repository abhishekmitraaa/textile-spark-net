/**
 * Layout probe for the seller-side feature test (documentation/vendor-feature-test-2026-12-12.md).
 *
 * Measures one rendered page and lists what a person would see as broken or cramped:
 *   - overflow:   the page is wider than the screen, or an element runs past the right edge unclipped;
 *   - brokenWord: one word split over two lines ("DAY / S", "1,70 / 0"), the sign of a squashed column;
 *   - clipped:    text cut off by overflow: hidden without an ellipsis;
 *   - tap:        on a touch screen, a button, link or field smaller than 40 px in either direction;
 *   - overlap:    two controls drawn over each other;
 *   - coral:      the buyer's coral (rgb 239 77 98) as a text, background or border colour on a seller page.
 * The probe can't judge taste; screenshots are taken beside it for that.
 */
import type { Page } from "@playwright/test";

export interface ProbeIssue { kind: string; what: string }

export async function probe(page: Page, opts: { touch: boolean; minTap?: number }): Promise<ProbeIssue[]> {
  return page.evaluate(({ touch, minTap }) => {
    const out: { kind: string; what: string }[] = [];
    const vw = document.documentElement.clientWidth;
    const label = (el: Element) => {
      const t = (el.getAttribute("aria-label") || (el as HTMLElement).innerText || el.getAttribute("placeholder") || "")
        .replace(/\s+/g, " ").trim().slice(0, 50);
      const cls = (el.getAttribute("class") || "").split(" ").slice(0, 3).join(".");
      return `${el.tagName.toLowerCase()}${cls ? "." + cls : ""} "${t}"`;
    };
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      const cs = getComputedStyle(el);
      return cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05;
    };
    const clippedByAncestor = (el: Element) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const cs = getComputedStyle(p);
        if (/(hidden|auto|scroll|clip)/.test(cs.overflowX)) return true;
        if (cs.position === "fixed") return false;
      }
      return false;
    };

    if (document.documentElement.scrollWidth > vw + 1) out.push({ kind: "overflow", what: `page ${document.documentElement.scrollWidth}px on ${vw}px` });

    const main = document.querySelector("main") ?? document.body;
    const all = Array.from(main.querySelectorAll("*")).filter(visible);
    for (const el of all) {
      const r = el.getBoundingClientRect();
      if (r.right > vw + 1 && !clippedByAncestor(el) && getComputedStyle(el).position !== "fixed") {
        out.push({ kind: "overflow", what: `${label(el)} right=${Math.round(r.right)}` });
      }
      const cs = getComputedStyle(el);
      if (el.children.length === 0 && !el.classList.contains("sr-only") && (el as HTMLElement).innerText?.trim() && /(hidden|clip)/.test(cs.overflowX)
          && cs.textOverflow !== "ellipsis" && el.scrollWidth > el.clientWidth + 2) {
        out.push({ kind: "clipped", what: label(el) });
      }
      if (cs.color === "rgb(239, 77, 98)" || cs.backgroundColor === "rgb(239, 77, 98)" || cs.borderTopColor === "rgb(239, 77, 98)") {
        out.push({ kind: "coral", what: label(el) });
      }
    }

    // A word split across lines: its characters' boxes sit on more than one line.
    const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    const seen = new Set<string>();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const parent = n.parentElement;
      if (!parent || !visible(parent)) continue;
      const pcs = getComputedStyle(parent);
      if (pcs.wordBreak === "break-all" || pcs.overflowWrap === "anywhere") continue; // ids and links wrap on purpose
      const text = n.textContent ?? "";
      const re = /[^\s\-–—/·,]{3,}/g;
      for (let m = re.exec(text); m; m = re.exec(text)) {
        const range = document.createRange();
        range.setStart(n, m.index);
        range.setEnd(n, m.index + m[0].length);
        const tops = new Set(Array.from(range.getClientRects()).filter((x) => x.width > 0).map((x) => Math.round(x.top)));
        if (tops.size > 1 && !seen.has(m[0])) { seen.add(m[0]); out.push({ kind: "brokenWord", what: `"${m[0]}" in ${label(parent)}` }); }
      }
    }

    const controls = Array.from(document.querySelectorAll("button, a[href], [role=button], input:not([type=hidden]), select, textarea, [role=tab], [role=switch], [role=checkbox], [role=radio]"))
      .filter(visible)
      .filter((el) => !el.closest("[aria-hidden=true]"));
    if (touch) {
      for (const el of controls) {
        const r = el.getBoundingClientRect();
        const t = el as HTMLInputElement;
        if (t.type === "checkbox" || t.type === "radio") continue; // judged by their label
        if (el.tagName === "A" && getComputedStyle(el).display === "inline" && el.closest("p")) continue; // a link inside a sentence
        if (Math.min(r.width, r.height) < (minTap ?? 40)) out.push({ kind: "tap", what: `${label(el)} ${Math.round(r.width)}x${Math.round(r.height)}` });
      }
    }
    for (let i = 0; i < controls.length; i++) {
      for (let j = i + 1; j < controls.length; j++) {
        const a = controls[i], b = controls[j];
        if (a.contains(b) || b.contains(a)) continue;
        // A card's whole-card link under its own buttons is the CardLinkOverlay pattern (claude.md), not an overlap.
        const cover = (el: Element) => /\babsolute\b/.test(el.getAttribute("class") ?? "") && /\binset-0\b/.test(el.getAttribute("class") ?? "");
        if (cover(a) || cover(b)) continue;
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (w > 6 && h > 6) {
          const pinned = (el: Element) => {
            for (let p: Element | null = el; p && p !== document.body; p = p.parentElement) {
              const pos = getComputedStyle(p).position;
              if (pos === "fixed" || pos === "sticky") return true;
            }
            return false;
          };
          if (pinned(a) || pinned(b)) continue; // a fixed or sticky bar over scrolled content is expected
          out.push({ kind: "overlap", what: `${label(a)} × ${label(b)}` });
        }
      }
    }
    return out;
  }, { touch: opts.touch, minTap: opts.minTap ?? 40 });
}

export const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
export const SMALL_PHONE = { viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
export const DESKTOP = { viewport: { width: 1366, height: 860 } };
