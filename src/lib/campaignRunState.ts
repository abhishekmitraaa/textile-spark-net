// ─────────────────────────────────────────────────────────────
// Phase 8.1 — what a campaign is actually doing, in words a vendor can act on.
//
// "Paused" alone never told a vendor whether they could resume it themselves.
// The state model now distinguishes paused_by_vendor from paused_by_admin, and
// this module is where that distinction turns into something readable: a label,
// a tone, a sentence saying WHY, and whether the vendor can do anything about it.
//
// Dependency-free (no React, no supabase; adSlots.ts is data only), so importing it from a component file cannot trip
// react-refresh/only-export-components.
// ─────────────────────────────────────────────────────────────

import { AD_SLOTS, BADGE_AD_TYPES, type AdSlot } from "./adSlots";

export type RunTone = "live" | "waiting" | "stopped" | "attention";

export interface CampaignLike {
  status: string;
  startsAt?: string | null;
  endsAt?: string | null;
  /** When the current pause began (advertisements.paused_at). */
  pausedAt?: string | null;
  /** The comma-joined placements; a seal placement keeps running while paused. */
  placement?: string | null;
  moderationReason?: string | null;
  moderatedAt?: string | null;
  /** Views so far (advertisements.impressions); absent when the caller doesn't have them. */
  impressions?: number;
}

export interface RunState {
  /** Short label for a badge. */
  label: string;
  tone: RunTone;
  /** One sentence explaining the state. Never empty. */
  reason: string;
  /** True when the campaign is being served to buyers right now. */
  serving: boolean;
  /** What the vendor can do from here, if anything. */
  action: "none" | "pause" | "resume" | "edit_and_resubmit";
}

function fmt(d: string | null | undefined): string | null {
  if (!d) return null;
  const t = new Date(d);
  if (Number.isNaN(t.getTime())) return null;
  return t.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/**
 * Note the ORDER of checks. A campaign whose ends_at has passed reads as
 * finished even if its stored status still says 'active' — the sweep runs every
 * five minutes, and for those few minutes the row and the truth disagree. The
 * read path already stopped serving it, so claiming "live" here would be the
 * dashboard lying about something the buyer side had already stopped doing.
 */
/**
 * An admin's reason as stored, "<code> <note>" (ad_apply_decision), in words: the code's label (from
 * ad_reason_labels()) and the note, if any. Anything that doesn't start with a known code is shown as written.
 */
export function moderationReasonText(raw: string | null | undefined, labels: Record<string, string> = {}): string | null {
  const text = raw?.trim();
  if (!text) return null;
  const m = /^([a-z_]+)(?:\s+([\s\S]*))?$/.exec(text);
  if (!m || !labels[m[1]]) return text;
  const note = m[2]?.trim();
  return note ? `${labels[m[1]]} — ${note}` : labels[m[1]];
}

const SEAL_PLACEMENTS = ["trustedSeal", "verifiedCertificate"];
const PAUSED = ["paused_by_vendor", "paused_by_admin", "paused"];

/**
 * Types that put something on Cosora's buyer pages (2026-12-18, ten-of-every-type test): a slot that renders, or the
 * Trusted Seal's badge. The rest have nothing in the app: the ones the Cosora team runs outside it, the printed
 * certificate, and the banners whose slot is deferred. A live campaign made only of those is running, but it isn't
 * "being shown to buyers" in the app, so its line doesn't say so. Read from adSlots.ts (dependency-free too), so a new
 * slot or type can't leave this behind.
 */
const SLOT_PLACEMENTS: ReadonlySet<string> = new Set<string>(
  (Object.values(AD_SLOTS) as AdSlot[]).filter((s) => !s.deferred).flatMap((s) => [...s.types]),
);
const IN_APP_PLACEMENTS: ReadonlySet<string> = new Set<string>([...SLOT_PLACEMENTS, ...BADGE_AD_TYPES]);

/** True when the campaign has a placement buyers meet in the app (an empty placement counts as in-app, as before). */
export function showsInApp(placement: string | null | undefined): boolean {
  const ps = (placement ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  return ps.length === 0 || ps.some((p) => IN_APP_PLACEMENTS.has(p));
}

/**
 * A campaign of badges only (the Trusted Seal, the Verified Certificate): nothing in it is a card a buyer can view or
 * click, so its line shows no impressions, clicks or daily price (2026-12-23: a certificate read "₹1/day · 0 clicks").
 */
export function isBadgeCampaign(placement: string | null | undefined): boolean {
  const ps = (placement ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  return ps.length > 0 && ps.every((p) => SEAL_PLACEMENTS.includes(p));
}

/** Trusted Seal and Verified Certificate: the badge stays on the profile while paused, so the days keep running. */
export function isSealCampaign(placement: string | null | undefined): boolean {
  return (placement ?? "").split(",").some((p) => SEAL_PLACEMENTS.includes(p.trim()));
}

/**
 * A paused campaign holds its remaining days when the pause began before its end date and it isn't a seal:
 * resume_ad_campaign() adds the paused time back (migration 20261116110300). The sweep's rule, mirrored.
 */
export function holdsDays(c: CampaignLike): boolean {
  if (!PAUSED.includes(c.status) || !c.pausedAt || isSealCampaign(c.placement)) return false;
  const paused = new Date(c.pausedAt).getTime();
  if (Number.isNaN(paused)) return false;
  const ends = c.endsAt ? new Date(c.endsAt).getTime() : NaN;
  return Number.isNaN(ends) || paused < ends;
}

/** How many days were paid for: the length of the window, which starts when Cosora approves the campaign. */
function daysBooked(c: CampaignLike): number | null {
  if (!c.startsAt || !c.endsAt) return null;
  const days = Math.round((new Date(c.endsAt).getTime() - new Date(c.startsAt).getTime()) / 86_400_000);
  return Number.isFinite(days) && days > 0 ? days : null;
}

export function runStateOf(c: CampaignLike, now: Date = new Date(), reasonLabels: Record<string, string> = {}): RunState {
  const s = c.status;
  const ends = c.endsAt ? new Date(c.endsAt) : null;
  const starts = c.startsAt ? new Date(c.startsAt) : null;
  const why = moderationReasonText(c.moderationReason, reasonLabels);

  if (s === "archived") {
    return { label: "Archived", tone: "stopped", reason: "This campaign has been archived.", serving: false, action: "none" };
  }
  if (s === "rejected") {
    return {
      label: "Not approved", tone: "attention",
      reason: why ? `Not approved: ${why}` : "This campaign was not approved and will not run.",
      serving: false, action: "none",
    };
  }
  if (s === "suspended") {
    return {
      label: "Suspended", tone: "attention",
      reason: why ? `Suspended pending review: ${why}` : "Suspended pending review by Cosora.",
      serving: false, action: "none",
    };
  }
  if (s === "changes_requested") {
    return {
      label: "Changes needed", tone: "attention",
      reason: why ? `Changes needed before this can run: ${why}` : "Cosora asked for changes before this campaign can run.",
      serving: false, action: "edit_and_resubmit",
    };
  }
  if (s === "pending_review") {
    const since = fmt(c.moderatedAt) ?? null;
    const n = daysBooked(c);
    // The days that were paid for start at approval (SH-088), so time in review costs the seller nothing.
    const booked = (lead: string) => `${lead} Your paid time (${n} day${n === 1 ? "" : "s"}) starts when it is approved.`;
    return {
      label: "Waiting for review", tone: "waiting",
      reason: since
        ? (n ? booked(`Paid and waiting for Cosora to review it, since ${since}.`) : `Paid and waiting for Cosora to review it, since ${since}.`)
        : (n ? booked("Paid and waiting for Cosora to review it.") : "Paid and waiting for Cosora to review it. Payment does not publish a campaign."),
      serving: false, action: "none",
    };
  }
  if (holdsDays(c)) {
    if (s === "paused_by_admin") {
      return {
        label: "Paused by Cosora", tone: "attention",
        reason: why ? `Paused by Cosora: ${why}. Its remaining days are kept.` : "Paused by Cosora. Its remaining days are kept. Contact support to resume it.",
        serving: false, action: "none",
      };
    }
    return {
      label: "Paused", tone: "stopped",
      reason: "You paused this campaign. Its remaining days are kept until you resume.",
      serving: false, action: "resume",
    };
  }
  if (s === "expired" || s === "ended" || (ends && ends.getTime() <= now.getTime())) {
    const on = fmt(c.endsAt);
    return {
      label: "Finished", tone: "stopped",
      reason: on ? `This campaign finished its run on ${on}.` : "This campaign has finished its run.",
      serving: false, action: "none",
    };
  }
  if (s === "paused_by_admin") {
    return {
      label: "Paused by Cosora", tone: "attention",
      reason: why ? `Paused by Cosora: ${why}` : "Paused by Cosora. Contact support to resume it.",
      // Deliberately not "resume": resume_ad_campaign refuses a vendor here,
      // and offering a button that always fails is worse than offering none.
      serving: false, action: "none",
    };
  }
  if (s === "paused_by_vendor" || s === "paused") {
    return {
      label: "Paused", tone: "stopped",
      reason: isSealCampaign(c.placement)
        ? "You paused this campaign. The seal's days keep running while it is paused."
        : "You paused this campaign.",
      serving: false, action: "resume",
    };
  }
  if (s === "scheduled") {
    const on = fmt(c.startsAt);
    return {
      label: "Scheduled", tone: "waiting",
      reason: on ? `Approved. Starts on ${on}.` : "Approved and scheduled to start.",
      serving: false, action: "pause",
    };
  }
  if (s === "active") {
    if (starts && starts.getTime() > now.getTime()) {
      const on = fmt(c.startsAt);
      return {
        label: "Scheduled", tone: "waiting",
        reason: on ? `Approved. Starts on ${on}.` : "Approved and scheduled to start.",
        serving: false, action: "pause",
      };
    }
    const on = fmt(c.endsAt);
    if (!showsInApp(c.placement)) {
      return {
        label: "Live", tone: "live",
        reason: on ? `Running until ${on}.` : "Running.",
        serving: false, action: "pause",
      };
    }
    // Running a day and nobody has seen it: "being shown to buyers" would not be true (2026-12-18). An ad is shown only
    // to buyers it suits, in the states it reaches, so a narrow one can wait for its first. Only for a card in a slot:
    // the Trusted Seal is a badge, whose views nobody counts.
    const hasCard = (c.placement ?? "").split(",").some((p) => SLOT_PLACEMENTS.has(p.trim()));
    if (c.impressions === 0 && hasCard && starts && now.getTime() - starts.getTime() > 86_400_000) {
      return {
        label: "Live", tone: "live",
        reason: on ? `Running until ${on}. No buyer has seen it yet.` : "Running. No buyer has seen it yet.",
        serving: true, action: "pause",
      };
    }
    return {
      label: "Live", tone: "live",
      reason: on ? `Running and being shown to buyers until ${on}.` : "Running and being shown to buyers.",
      serving: true, action: "pause",
    };
  }
  if (s === "budget_exhausted") {
    // Unreachable by construction: pricing is flat-rate/prepaid and there are no
    // budget columns. Handled anyway so a future metered phase cannot make this
    // fall through to the "Draft" default and read as something it is not.
    return { label: "Budget spent", tone: "stopped", reason: "This campaign has spent its budget.", serving: false, action: "none" };
  }
  return {
    label: "Draft", tone: "stopped",
    reason: "Not submitted yet. A campaign goes live only after payment and Cosora's review.",
    serving: false, action: "none",
  };
}
