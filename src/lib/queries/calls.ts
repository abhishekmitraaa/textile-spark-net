import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { supportChatHref } from "@/lib/supportContact";
import { toast } from "@/lib/toast";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { openCallNumber } from "@/lib/callStore";
import { isOverOverlay } from "@/hooks/useBackCloses";
import { errorMessage } from "@/lib/errorMessage";
import type { CallRecord } from "@/lib/chatData";
import { SAMPLE_CONTACT_COPY, SAMPLE_IDS_QUERY } from "@/lib/samples";

// ─────────────────────────────────────────────────────────────
// Click-to-call.
//
// `useCallVendor()` returns a handler that asks call_vendor_contact() for the
// vendor's number, opens the phone's native dialer pre-filled with it (via a
// `tel:` URL — a web app cannot auto-place a call), logs the outgoing call
// through log_call(), and falls back to opening the chat thread when the vendor
// has no number. Signed in only: a vendor's number is private.
//
// `useCalls()` reads the signed-in buyer's real call history, grouped
// Today / Yesterday / <date> for the Messages hub Calls tab. `useCallCount()`
// counts the same rows for the Profile page's Calls stat.
// ─────────────────────────────────────────────────────────────

const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
const isMobile = () =>
  typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

// Place a call: on mobile open the native dialer; on desktop (where tel: is a
// no-op) surface the number on screen. Shared by every call site.
export function placeCall(name: string, phone: string) {
  if (isMobile()) {
    window.location.href = telHref(phone);
  } else {
    openCallNumber({ name, phone });
  }
}

// Deterministic demo number for entities that aren't real DB vendors
// (freelancers / service vendors are static seed data with no stored phone).
export function demoPhone(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  const first = 9 - (h % 3); // 7, 8 or 9
  const rest = String(h).padStart(9, "0").slice(0, 9);
  const d = `${first}${rest}`;
  return `+91 ${d.slice(0, 5)} ${d.slice(5)}`;
}

// ─────────────────────────────────────────────────────────────
// Moderation gate for click-to-call.
//
// Locking a chat is pointless if either party can just phone the other — the
// number is one tap away on the vendor profile. So the same three facts that
// stop a message stop a call, checked HERE rather than at each call site:
// VendorProfile alone has two "Call Now" buttons, and the next surface to add
// one would silently miss the check.
//
// Unlike messaging, placing a call is a `tel:` URL, not a write, so no policy can
// stop the dial itself. What the database guards is the number: a buyer's phone
// is released only by call_buyer_contact() (useCallBuyer below) and a vendor's
// only by call_vendor_contact() (admin completion Phase 4 made a vendor's phone
// and WhatsApp private). Both apply these same three rules server-side and
// refuse with the reason code. callGate() is the client's copy of the rules,
// for deciding what a contact card may render before anyone asks for a number
// (useContactGate). It re-reads the data on every attempt rather than trusting
// anything cached.
// ─────────────────────────────────────────────────────────────

// Why the gate said no. The gate reports the REASON and each surface writes its
// own sentence: "calling is paused" is the right thing to tell someone who
// tapped Call, and the wrong thing to tell someone reading a contact card.
// "blocked": either of the two blocked the other (chat_blocks, 2026-10-18); a block stops every way of
// reaching the other person, numbers included (20261018160200).
/** `check_failed`: a read the gate needs failed, so it can't say the contact is allowed (review L-31). */
export type CallBlockReason = "caller_suspended" | "target_suspended" | "under_review" | "blocked" | "check_failed";

// Null means "go ahead". A nullable value rather than an { ok } discriminated
// union on purpose: this project compiles with `strict: false`, so
// strictNullChecks is off and TS will not narrow a boolean-literal discriminant
// — `if (!gate.ok)` leaves the union unnarrowed and every field access errors.
export type CallBlock = CallBlockReason | null;

export interface BlockCopy {
  title: string;
  description?: string;
  /** Offer "Contact support": a chat about their own account (Help & Support P3e). */
  support?: boolean;
}

/** Toast a refusal; a suspended caller gets a "Contact support" button. */
export function toastBlock(copy: BlockCopy, navigate: (to: string) => void) {
  toast.error(copy.title, {
    description: copy.description,
    action: copy.support ? { label: "Contact support", onClick: () => navigate(supportChatHref({ category: "account" })) } : undefined,
  });
}

// Someone tried to place a call. Wording unchanged from before the reason-code
// refactor — this is what the Call Now button has always said.
const CALL_BLOCK_COPY: Record<CallBlockReason, BlockCopy> = {
  caller_suspended: { title: "Calling is unavailable", description: "Your account is suspended. Contact support to resolve this.", support: true },
  // The other account's status isn't named (review L-89): suspended or deleted reads the same.
  target_suspended: { title: "Calling is unavailable", description: "This account can't be contacted right now." },
  under_review: { title: "This chat is under review — calling is paused", description: "Our team will follow up." },
  blocked: { title: "Calling is unavailable", description: "One of you has blocked the other." },
  check_failed: { title: "Couldn't check right now", description: "Check your connection and try again." },
};

// Someone is looking at a contact card. Same three reasons, phrased as "why
// can't I see this" rather than "why can't I call".
const CONTACT_BLOCK_COPY: Record<CallBlockReason, BlockCopy> = {
  caller_suspended: { title: "Contact details aren't available", description: "Your account is suspended. Contact support to resolve this.", support: true },
  target_suspended: { title: "Contact details aren't available", description: "This account can't be contacted right now." },
  under_review: { title: "This chat is under review", description: "Contact details aren't available right now. Our team will follow up." },
  blocked: { title: "Contact details aren't available", description: "One of you has blocked the other." },
  check_failed: { title: "Contact details didn't load", description: "Check your connection and try again." },
};

export async function callGate(meId: string | undefined, otherId: string): Promise<CallBlock> {
  // A visitor reaches nobody: every way to contact someone asks them to sign in first, and the database decides then
  // (call_vendor_contact). Nothing is read for them, because account_status is not visitor-readable once migration
  // 20261114100500 is applied (buyer sign-up audit item 14a).
  if (!meId) return null;
  // One answer from the database (review L-89, contact_check()): the caller's own suspension, or whether the other
  // account can be reached at all, never the other's status (account_status isn't readable to other accounts).
  // A read that fails is "couldn't check", never "allowed" (review L-31). The database refuses a blocked or suspended
  // contact on its own; this only decides what the screen says.
  const { data: verdict, error: checkError } = await supabase.rpc("contact_check" as never, { p_other: otherId } as never);
  if (checkError) return "check_failed";
  if (verdict === "caller_suspended") return "caller_suspended";
  if (verdict === "target_unavailable") return "target_suspended";
  // Anything but "ok" (signed out by now, or an answer this build doesn't know) is "couldn't check" (review L-31).
  if (verdict !== "ok") return "check_failed";

  // A plain SELECT on the canonical (sorted) pair — deliberately NOT
  // ensureConversation(), which would CREATE a row as a side effect of merely
  // checking whether calling is allowed.
  if (meId) {
    const [a, b] = [meId, otherId].sort();
    const { data: conv, error: convError } = await supabase
      .from("conversations")
      .select("status")
      .eq("user_a", a)
      .eq("user_b", b)
      .maybeSingle();
    if (convError) return "check_failed";
    if (conv?.status === "under_review") {
      return "under_review";
    }
    // A block either way: no number, no WhatsApp, no call (the server refuses them too).
    const { data: blockState, error: blockError } = await supabase.rpc("chat_block_state", { p_other: otherId });
    if (blockError) return "check_failed";
    const block = (blockState ?? {}) as { blocked_by_me?: boolean; blocked_me?: boolean };
    if (block.blocked_by_me || block.blocked_me) {
      return "blocked";
    }
  }

  return null;
}

/**
 * The same gate, as reactive state, for surfaces that must decide what to
 * RENDER rather than what to do on click — a phone number printed on the page
 * is exactly as much of a leak as a dial button, so both consult one rule.
 *
 * `loading` starts true and matters: a caller that renders real contact details
 * while this resolves would flash the number before hiding it, which defeats
 * the point entirely. Callers must render nothing (or a skeleton) until false.
 *
 * React Query, matching useCalls() below rather than a bespoke useEffect.
 *
 * Returns copy already resolved for the contact-card context, not the raw
 * reason: consumers stay dumb renderers and never have to know the reason codes
 * exist, which keeps the wording for a given reason in one place instead of
 * drifting across every page that grows a contact card.
 */
export function useContactGate(otherId: string | undefined): { loading: boolean; blocked: BlockCopy | null } {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["contact-gate", user?.id ?? null, otherId ?? null],
    queryFn: () => callGate(user?.id, otherId as string),
    enabled: Boolean(otherId),
    // Moderation state is the kind of thing that must not be served stale from
    // a previous mount — a lock applied a minute ago has to be respected now.
    staleTime: 0,
  });

  return {
    loading: Boolean(otherId) && query.isPending,
    blocked: query.data ? CONTACT_BLOCK_COPY[query.data] : null,
  };
}

// ─────────────────────────────────────────────────────────────
// A vendor's phone and WhatsApp (admin completion Phase 4, Mitra 2026-09-27).
//
// Both are private columns. call_vendor_contact() hands them to a signed-in,
// active account under callGate's three rules, and limits the reveal: 30
// different vendors an hour and 100 a day per account. A vendor already revealed
// that day is served again without counting. A refusal is a 42501 whose message
// is the reason code.
//
// Every reveal of one vendor to one viewer uses one cache entry, so a Call Now
// tap, a WhatsApp tap and the contact card share an answer instead of asking
// again.
// ─────────────────────────────────────────────────────────────

export interface VendorNumbers {
  phone: string | null;
  whatsapp: string | null;
  brandName: string | null;
}

/** Why the server refused a reveal. Anything else (network, an unexpected error) is thrown. */
export type VendorContactRefusal = CallBlockReason | "rate_limited" | "not_signed_in" | "not_a_vendor";

// Nullable fields rather than a discriminated union: strictNullChecks is off
// (see CallBlock above), so a union would not narrow.
export interface VendorContactResult {
  numbers: VendorNumbers | null;
  refusal: VendorContactRefusal | null;
}

const REFUSALS: ReadonlySet<string> = new Set<VendorContactRefusal>([
  "caller_suspended", "target_suspended", "under_review", "blocked", "rate_limited", "not_signed_in", "not_a_vendor",
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A reveal stays on screen for the page's life. A tap on Call Now asks again
// (staleTime 0), because moderation can change between two taps.
const REVEAL_STALE_MS = 10 * 60_000;

const vendorContactKey = (viewerId: string | null | undefined, vendorId: string | null | undefined) =>
  ["vendor-contact", viewerId ?? null, vendorId ?? null] as const;

async function fetchVendorContact(vendorId: string): Promise<VendorContactResult> {
  // A demo or slug id names no vendor, and would only fail on the uuid cast.
  if (!UUID_RE.test(vendorId)) return { numbers: null, refusal: "not_a_vendor" };
  const { data, error } = await supabase.rpc("call_vendor_contact", { p_vendor_id: vendorId });
  if (error) {
    if (REFUSALS.has(error.message)) return { numbers: null, refusal: error.message as VendorContactRefusal };
    throw error;
  }
  const row = data?.[0];
  return {
    numbers: { phone: row?.phone ?? null, whatsapp: row?.whatsapp ?? null, brandName: row?.brand_name ?? null },
    refusal: null,
  };
}

// A refused tap on Call Now. The moderation reasons keep the words the button
// has always used.
const CALL_REFUSAL_COPY: Record<VendorContactRefusal, BlockCopy> = {
  ...CALL_BLOCK_COPY,
  rate_limited: {
    title: "Contact numbers are limited right now",
    description: "You've opened many sellers' numbers in a short time. Try again later, or message the seller in chat.",
  },
  not_signed_in: { title: "Sign in to call sellers", description: "Contact numbers are shared with signed-in Cosora accounts." },
  not_a_vendor: { title: "Calling is unavailable", description: "This account isn't a seller on Cosora." },
};

/** The same refusals, worded for a contact card or a WhatsApp tap. */
export const CONTACT_REFUSAL_COPY: Record<VendorContactRefusal, BlockCopy> = {
  ...CONTACT_BLOCK_COPY,
  rate_limited: {
    title: "Contact numbers are limited right now",
    description: "You've viewed many sellers' numbers in a short time. Try again later, or message this seller in chat.",
  },
  not_signed_in: { title: "Sign in to see contact numbers", description: "Contact numbers are shared with signed-in Cosora accounts." },
  not_a_vendor: { title: "Contact numbers aren't available for this seller" },
};

/**
 * A vendor's numbers for a contact card. Nothing is fetched on render: a reveal
 * counts against the viewer's hourly limit, so it runs only when they ask —
 * `reveal()`, or a Call Now or WhatsApp tap, which fill the same cache entry.
 */
export function useVendorContact(vendorId: string | undefined) {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: vendorContactKey(user?.id, vendorId),
    queryFn: () => fetchVendorContact(vendorId as string),
    enabled: false,
    staleTime: REVEAL_STALE_MS,
    gcTime: 30 * 60_000,
    retry: false,
  });
  const { refetch } = query;
  const reveal = useCallback(() => {
    void refetch();
  }, [refetch]);
  return {
    numbers: query.data?.numbers ?? null,
    refusal: query.data?.refusal ?? null,
    /** errorMessage() of a failed reveal that wasn't a refusal. */
    failed: query.error ? errorMessage(query.error) : null,
    revealing: query.isFetching,
    reveal,
  };
}

/**
 * A reveal for a tap: the cached answer when there is a fresh one, otherwise a
 * new one. `fresh` skips the cache. Throws when the request itself fails.
 */
export function useRevealVendorContact() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useCallback(
    (vendorId: string, fresh = false) =>
      qc.fetchQuery({
        queryKey: vendorContactKey(user?.id, vendorId),
        queryFn: () => fetchVendorContact(vendorId),
        staleTime: fresh ? 0 : REVEAL_STALE_MS,
      }),
    [user?.id, qc],
  );
}

export function useCallVendor() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const reveal = useRevealVendorContact();

  return useCallback(
    async (vendorId: string, productContext?: string) => {
      // A sample seller (2026-11-24) has no number and takes no chats: say so, and dial nothing. Asked on the tap:
      // every card uses this hook, and each kept its own subscription to the list (phone speed, 2026-12-01).
      const samples = await qc.fetchQuery(SAMPLE_IDS_QUERY).catch(() => [] as string[]);
      if (samples.includes(vendorId)) {
        toast.info(SAMPLE_CONTACT_COPY.title, { description: SAMPLE_CONTACT_COPY.description });
        return;
      }
      // A vendor's number is shared with signed-in accounts only.
      if (!user) {
        const copy = CALL_REFUSAL_COPY.not_signed_in;
        toast.info(copy.title, { description: copy.description, action: { label: "Sign in", onClick: () => navigate("/login") } });
        return;
      }

      // One server call decides: callGate's three rules, the reveal limit, and
      // the number. Asked afresh on every tap, because moderation can change
      // between two taps. A refused tap reveals nothing, logs nothing and opens
      // no chat.
      let result: VendorContactResult;
      try {
        result = await reveal(vendorId, true);
      } catch (e) {
        toast.error("Couldn't get the seller's number", { description: errorMessage(e) });
        return;
      }
      if (result.refusal) {
        const copy = CALL_REFUSAL_COPY[result.refusal];
        toastBlock(copy, navigate);
        return;
      }
      const phone = result.numbers?.phone ?? null;

      if (!phone) {
        // Keep Call Now useful: open the chat thread instead.
        toast("No phone number on file", { description: "Opening chat instead." });
        // From an overlay (Video Closeups), replace its history entry so back returns to the page.
        navigate(`/chats/${vendorId}`, { replace: isOverOverlay() });
        return;
      }

      // Log the outgoing call through log_call() (MPF-2), the only write path to
      // `calls`: clients hold no INSERT/UPDATE/DELETE on it. The server sets
      // buyer_id, direction and created_at, checks the caller is active and the
      // target is a vendor, and rate-limits. Logging is best-effort on purpose:
      // the dial below goes ahead either way, and a refused or rate-limited log
      // only means this tap isn't counted.
      void supabase
        .rpc("log_call", { p_vendor_id: vendorId, p_product_context: productContext ?? null })
        .then(({ data, error }) => {
          if (!error && (data as { status?: string } | null)?.status === "logged") {
            void qc.invalidateQueries({ queryKey: ["calls", user.id] });
          }
        });

      // Mobile → dial; desktop → show the number on screen.
      placeCall(result.numbers?.brandName ?? "vendor", phone);
    },
    [user, navigate, qc, reveal],
  );
}

// The mirror image of useCallVendor, for a vendor ringing the buyer behind an
// RFQ. Buyers have no vendor_profiles row, so the number is profiles.phone.
//
// That column is not client-selectable (MPF-3): the number comes from
// call_buyer_contact(), which applies callGate's three rules ON THE SERVER, plus
// the relationship this button implies (the caller has quoted on one of this
// buyer's RFQs). A refusal is a 42501 whose message is the reason code; the copy
// is the same as callGate's.
//
// Deliberately does NOT log to `calls`: the only write path, log_call(), records
// a call BY the signed-in user TO a vendor (buyer_id = auth.uid()), and here
// auth.uid() is the *vendor*. Logging vendor-initiated calls needs its own
// server function, which is out of scope for this hook.
const NO_RFQ_RELATIONSHIP_COPY: BlockCopy = {
  title: "Calling is unavailable",
  description: "You can call a buyer after you've quoted on one of their requests.",
};

// call_buyer_contact's own refusals (security audit F02): a registered seller, at most 30 different
// buyers an hour (100 a day), and each buyer's number to at most 20 sellers a day.
const BUYER_CONTACT_REFUSAL_COPY: Record<string, BlockCopy> = {
  not_a_vendor: {
    title: "Calling is unavailable",
    description: "Finish your seller registration to call buyers.",
  },
  rate_limited: {
    title: "Buyer numbers are limited right now",
    description: "You've opened many buyers' numbers in a short time. Try again later, or message the buyer in chat.",
  },
  buyer_limited: {
    title: "This buyer's number isn't available right now",
    description: "Many sellers have asked for it today. Message the buyer in chat instead.",
  },
};

export function useCallBuyer() {
  const navigate = useNavigate();

  return useCallback(
    async (buyerId: string) => {
      if (!buyerId) {
        toast("Buyer unavailable", { description: "This quote has no buyer on file." });
        return;
      }

      // Only fires on click, not per render.
      const { data: rows, error } = await supabase.rpc("call_buyer_contact", { p_buyer_id: buyerId });
      if (error) {
        const copy =
          Object.prototype.hasOwnProperty.call(CALL_BLOCK_COPY, error.message)
            ? CALL_BLOCK_COPY[error.message as CallBlockReason]
            : error.message === "no_rfq_relationship"
              ? NO_RFQ_RELATIONSHIP_COPY
              : Object.prototype.hasOwnProperty.call(BUYER_CONTACT_REFUSAL_COPY, error.message)
                ? BUYER_CONTACT_REFUSAL_COPY[error.message]
                : { title: "Couldn't get the buyer's number", description: errorMessage(error) };
        toastBlock(copy, navigate);
        return;
      }
      const p = rows?.[0];
      const phone = p?.phone ?? null;

      if (!phone) {
        // Same fallback as useCallVendor: keep the button useful.
        toast("No phone number on file", { description: "Opening chat instead." });
        navigate(`/chats/${buyerId}`);
        return;
      }

      placeCall(p?.full_name ?? "buyer", phone);
    },
    [navigate],
  );
}

// ─────────────────────────────────────────────────────────────

function dayGroup(d: Date): string {
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  if (day === startToday) return "Today";
  if (day === startToday - 86_400_000) return "Yesterday";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

interface RawCall { id: string; vendor_id: string; buyer_id: string; direction: string; product_context: string | null; created_at: string }

/**
 * The Calls tab (SH-106, 2026-11-17). A buyer sees the calls they placed; a seller sees the calls buyers placed to them,
 * as incoming (a buyer's outgoing call is the vendor's inbound one; claude.md "Missed calls cannot be measured"). It
 * used to filter buyer_id = me for both, so a seller saw only calls they had made as a buyer. The last 200, newest first.
 */
async function fetchCalls(userId: string, side: "buyer" | "vendor"): Promise<{ group: string; calls: CallRecord[] }[]> {
  const { data, error } = await supabase
    .from("calls")
    .select("id, vendor_id, buyer_id, direction, product_context, created_at")
    .eq(side === "vendor" ? "vendor_id" : "buyer_id", userId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  const rows = (data ?? []) as RawCall[];
  const otherOf = (r: RawCall) => (side === "vendor" ? r.buyer_id : r.vendor_id);

  const otherIds = Array.from(new Set(rows.map(otherOf)));
  const meta = new Map<string, { name: string; avatar: string | null }>();
  for (let i = 0; i < otherIds.length; i += 100) {
    const ids = otherIds.slice(i, i + 100);
    const [{ data: vendors }, { data: profiles }] = await Promise.all([
      side === "buyer" ? supabase.from("vendor_profiles").select("id, brand_name").in("id", ids) : Promise.resolve({ data: [] as { id: string; brand_name: string | null }[] }),
      supabase.from("profiles").select("id, full_name, avatar_url").in("id", ids),
    ]);
    const vmap = new Map((vendors ?? []).map((x) => [x.id, x.brand_name]));
    const pmap = new Map((profiles ?? []).map((x) => [x.id, x]));
    for (const id of ids) {
      const name = side === "buyer" ? vmap.get(id) ?? "Vendor" : pmap.get(id)?.full_name ?? "Buyer";
      meta.set(id, { name: name || (side === "buyer" ? "Vendor" : "Buyer"), avatar: pmap.get(id)?.avatar_url ?? null });
    }
  }

  // Rows are already newest-first; group while preserving that order.
  const order: string[] = [];
  const byGroup = new Map<string, CallRecord[]>();
  for (const r of rows) {
    const created = new Date(r.created_at);
    const g = dayGroup(created);
    if (!byGroup.has(g)) { byGroup.set(g, []); order.push(g); }
    const other = otherOf(r);
    const m = meta.get(other);
    byGroup.get(g)!.push({
      id: r.id,
      // The other person on the call (for a seller, the buyer): what the row opens and calls back.
      vendorId: other,
      name: m?.name ?? (side === "vendor" ? "Buyer" : "Vendor"),
      avatar: m?.avatar ?? null,
      direction: side === "vendor" ? "incoming" : ((r.direction as CallRecord["direction"]) ?? "outgoing"),
      time: created.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }),
      group: g,
      rfqProduct: r.product_context ?? "Enquiry",
    });
  }
  return order.map((g) => ({ group: g, calls: byGroup.get(g)! }));
}

export function useCalls(side: "buyer" | "vendor" = "buyer") {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["calls", user?.id, side],
    queryFn: () => fetchCalls(user!.id, side),
    enabled: Boolean(user?.id),
  });
}

// The buyer's own call count, so it always matches the Calls tab list above.
// Filtered on buyer_id explicitly, NOT left to RLS (the same rule as the Quotes
// and Chats counts in useProfileStats): calls_select also admits
// `vendor_id = auth.uid()` and `is_admin()`, so a bare count would add calls
// made TO a vendor and, for an admin, every call on the platform. Keyed under
// ["calls", userId] so the invalidation in useCallVendor refreshes it the
// moment a call is logged.
export function useCallCount() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["calls", user?.id, "count"],
    queryFn: async (): Promise<number> => {
      const { count, error } = await supabase
        .from("calls")
        .select("*", { count: "exact", head: true })
        .eq("buyer_id", user!.id);
      if (error) throw error;
      return count ?? 0;
    },
    enabled: Boolean(user?.id),
  });
}
