
// ─────────────────────────────────────────────────────────────
// Notifications — view model, and the DEV-ONLY sample feed.
//
// WHAT IS REAL AND WHAT IS NOT:
//
//   Real, from the `notifications` table, read by `useNotifications({ side })` in src/lib/queries/notifications.ts.
//   Every kind below is written by a SECURITY DEFINER function in the database: moderation and account events,
//   KYC and registration, listings, plans and payments, ads and certificates, lead alerts, the CRM and the account
//   manager, Help & Support, and (since 2026-12-02, switch `buyer_activity_notices`) a buyer's activity notices: quotes
//   on their requirements, sellers' messages and review replies, a requirement closing, and new listings from sellers
//   they follow (migration 20261202120100).
//
//   Each row carries an audience (`buyer`, `seller`, `account` or `staff`) set by the database from its kind
//   (`admin.notification_audience`, migration 20261202120000). `KIND_META[kind].audience` must say the same:
//   `node scripts/notification-kinds-check.mjs` compares them.
//
//   NOT real: the `SEED` below. It is a design fixture for the seller page in development, and it is `[]` in a
//   production build: an empty feed must render as genuinely empty rather than quietly showing fabricated business
//   events.
//
// This module keeps the VIEW MODEL (`VendorNotification`, tone/group/icon
// mapping) and the dev seed. It no longer owns state: read/dismiss now go to
// the database, so localStorage would only be a second, disagreeing copy.
// ─────────────────────────────────────────────────────────────

/**
 * Which filter tab a notification belongs to. The seller page's tabs are requirements, quotes, payments and updates;
 * the buyer page's chips are quotes, messages, requirements, following and updates ("Account").
 */
export type NotifGroup = "requirements" | "quotes" | "messages" | "following" | "payments" | "updates";

/** Who a notice is for: the same four values as `notifications.audience` in the database. */
export type NotifAudience = "buyer" | "seller" | "account" | "staff";

export type NotifType =
  | "requirement" // new buyer RFQ in the vendor's domain
  | "quote" // status change on a quote the vendor sent
  | "lead" // a direct buyer inquiry landed in the vendor dashboard
  | "message" // new chat message from a buyer
  | "ad" // advertisement performance / budget
  | "review" // a buyer left a review
  | "payment" // order won / payment received / invoice
  | "system"; // profile score, verification, subscription, policy

// A restrained, meaning-first colour system (not one hue per type). Brand blue
// is the primary accent and dominates; the others fire only when they carry
// real state, so the eye is drawn to money and to things needing attention.
export type NotifTone =
  | "brand" // a new business opportunity (requirement / lead)
  | "positive" // something was won / money arrived (quote accepted, payment)
  | "warning" // needs the vendor's attention (ad budget running low)
  | "neutral"; // informational (message, review, ad stats, account updates)

/** Structured detail shown as chips on a "requirement" notification. */
export interface RequirementMeta {
  category: string;
  location: string;
  quantity: string;
  budget: string;
  deadline: string;
}

export interface VendorNotification {
  id: string;
  type: NotifType;
  tone: NotifTone;
  group: NotifGroup;
  title: string;
  body: string;
  /** ISO timestamp — seeded relative to first load, then persisted. */
  createdAt: string;
  read: boolean;
  /** Where the card / CTA navigates; null when the notice has nowhere to send the reader (no action button). */
  href: string | null;
  actionLabel: string;
  requirement?: RequirementMeta;
  /** The body holds a user's words (a seller's brand name, the buyer's requirement title): never translated. */
  bodyIsUserText?: boolean;
}

// minutes-ago → ISO, evaluated once at module init so the seeded feed reads
// as "just now / 2h ago / yesterday" the first time it's opened.
const ago = (mins: number) => new Date(Date.now() - mins * 60_000).toISOString();

const SEED: VendorNotification[] = [
  {
    id: "n-req-1",
    type: "requirement",
    tone: "brand",
    group: "requirements",
    title: "New requirement in Cotton Fabrics",
    body: "A buyer in Bengaluru is sourcing combed cotton poplin, 120 GSM, in solid dyed colours. It matches your catalogue.",
    createdAt: ago(8),
    read: false,
    href: "/leads",
    actionLabel: "Quote now",
    requirement: {
      category: "Cotton Fabrics",
      location: "Bengaluru, KA",
      quantity: "5,000 m",
      budget: "₹2,40,000",
      deadline: "Closes in 3 days",
    },
  },
  {
    id: "n-req-2",
    type: "requirement",
    tone: "brand",
    group: "requirements",
    title: "New requirement in Knitwear",
    body: "A retail brand needs oversized fleece hoodies, 320 GSM, in a custom Pantone. Looking for TradeSEAL vendors.",
    createdAt: ago(52),
    read: false,
    href: "/leads",
    actionLabel: "Quote now",
    requirement: {
      category: "Knitwear",
      location: "Tiruppur, TN",
      quantity: "2,500 pcs",
      budget: "₹8,75,000",
      deadline: "Closes in 5 days",
    },
  },
  {
    id: "n-quote-1",
    type: "quote",
    tone: "positive",
    group: "quotes",
    title: "Your quote was accepted",
    body: "Meridian Apparel accepted your quote of ₹1,95,000 for 3,000 m viscose crepe. Confirm the order to get started.",
    createdAt: ago(95),
    read: false,
    href: "/quotes",
    actionLabel: "View quote",
  },
  {
    id: "n-lead-1",
    type: "lead",
    tone: "brand",
    group: "quotes",
    title: "New lead from Anaya Exports",
    body: "A sourcing manager viewed your store and requested a callback about linen blends for their SS26 line.",
    createdAt: ago(140),
    read: false,
    href: "/leads",
    actionLabel: "Open lead",
  },
  {
    id: "n-req-3",
    type: "requirement",
    tone: "brand",
    group: "requirements",
    title: "New requirement in Denim",
    body: "A buyer in Delhi is sourcing 12 oz stretch denim for a private-label jeans run. Sampling is required.",
    createdAt: ago(210),
    read: true,
    href: "/leads",
    actionLabel: "Quote now",
    requirement: {
      category: "Denim",
      location: "Delhi, DL",
      quantity: "4,200 m",
      budget: "₹6,30,000",
      deadline: "Closes in 6 days",
    },
  },
  {
    id: "n-msg-1",
    type: "message",
    tone: "neutral",
    group: "quotes",
    title: "New message from Meridian Apparel",
    body: "\"Can you share the lab-dip turnaround for the accepted quote? We'd like to lock the delivery date.\"",
    createdAt: ago(320),
    read: true,
    href: "/chat",
    actionLabel: "Reply",
  },
  {
    id: "n-pay-1",
    type: "payment",
    tone: "positive",
    group: "payments",
    title: "Payment received: ₹1,95,000",
    body: "The advance for order #CS-4821 (viscose crepe, 3,000 m) has been credited. Your Total Order Value is updated.",
    createdAt: ago(1_100),
    read: true,
    href: "/quotes",
    actionLabel: "View order",
  },
  {
    id: "n-ad-1",
    type: "ad",
    tone: "neutral",
    group: "updates",
    title: "Your ad reached 5,240 buyers",
    body: "The \"Premium Cotton Poplin\" campaign got 5,240 impressions and 312 store visits this week, up 28%.",
    createdAt: ago(1_460),
    read: true,
    href: "/advertisements",
    actionLabel: "View campaign",
  },
  {
    id: "n-review-1",
    type: "review",
    tone: "neutral",
    group: "updates",
    title: "New 5-star review",
    body: "Anaya Exports rated you 5 stars: \"Consistent GSM and on-time dispatch. We will reorder.\"",
    createdAt: ago(2_050),
    read: true,
    href: "/reviews",
    actionLabel: "See review",
  },
  {
    id: "n-sys-1",
    type: "system",
    tone: "neutral",
    group: "updates",
    title: "Your Profile Score rose to 78%",
    body: "Adding your GST and 4 new product photos boosted your visibility. Reach 90% to appear in more buyer searches.",
    createdAt: ago(2_880),
    read: true,
    href: "/business-profile-score",
    actionLabel: "Improve profile",
  },
  {
    id: "n-ad-2",
    type: "ad",
    tone: "warning",
    group: "updates",
    title: "Ad budget running low",
    body: "The \"Knit Fleece Hoodies\" campaign has 12% of its budget left. Top up to keep appearing in buyer searches.",
    createdAt: ago(4_320),
    read: true,
    href: "/advertisements",
    actionLabel: "Top up budget",
  },
  {
    id: "n-sys-2",
    type: "system",
    tone: "neutral",
    group: "updates",
    title: "TradeSEAL verification approved",
    body: "Your business is now TradeSEAL verified. The badge is live on your store and boosts buyer trust.",
    createdAt: ago(7_200),
    read: true,
    href: "/my-store",
    actionLabel: "View store",
  },
];

/**
 * Sample notifications for local development and Playwright runs only — `[]` in
 * a production build, so the page shows the user's REAL notifications and
 * nothing else.
 *
 * `import.meta.env.DEV` is statically replaced by Vite, so SEED is tree-shaken
 * out of the production bundle entirely.
 */
export function devOnlySampleNotifications(): VendorNotification[] {
  return import.meta.env.DEV ? SEED : [];
}

// ─────────────────────────────────────────────────────────────
// Mapping the real rows onto the view model.
// ─────────────────────────────────────────────────────────────

/**
 * `kind` is un-CHECKed in SQL on purpose, so this is a lookup with a FALLBACK,
 * never an exhaustive Record. A kind shipped by a newer migration than this
 * bundle renders as a neutral system notice instead of throwing.
 */
type KindMeta = {
  type: NotifType;
  tone: NotifTone;
  group: NotifGroup;
  actionLabel: string;
  /** Where this kind sends the vendor, when it is not a chat notification. null: nowhere in this app. */
  href?: string | null;
  /** Which bell shows it; must equal admin.notification_audience(kind) in the database. */
  audience: NotifAudience;
  /** The body is a user's words (a seller's brand name, the buyer's own requirement title). */
  bodyIsUserText?: boolean;
};

// Tabs (SH-035): "requirements" = buyer requirements (a seller's lead alerts, a buyer's own requirement reviewed or
// closing); "quotes" = quotes on a buyer's requirement; "messages" = sellers writing to a buyer (messages, review
// replies); "following" = new listings from sellers a buyer follows; "payments" = plans, refunds, autopay and payment
// incidents; "updates" = everything else (the buyer page calls it "Account"). A page hides a tab with nothing in it.
const KIND_META: Record<string, KindMeta> = {
  account_suspended:   { type: "system",  tone: "warning",  group: "updates", actionLabel: "Contact support", href: "/help/chat?category=account", audience: "account" },
  // Help & Support (plan P3e): what Cosora Support's functions send through support_notify().
  support_reply:       { type: "message", tone: "neutral",  group: "updates", actionLabel: "See the reply",   href: "/help/requests", audience: "account" },
  support_status:      { type: "system",  tone: "neutral",  group: "updates", actionLabel: "See the request", href: "/help/requests", audience: "account" },
  support_callback:    { type: "system",  tone: "neutral",  group: "updates", actionLabel: "See the request", href: "/help/requests", audience: "account" },
  support_receipt:     { type: "system",  tone: "positive", group: "updates", actionLabel: "See the request", href: "/help/requests", audience: "account" },
  account_reinstated:  { type: "system",  tone: "positive", group: "updates", actionLabel: "Go to dashboard", audience: "account" },
  chat_locked:         { type: "message", tone: "warning",  group: "updates", actionLabel: "Open chat", audience: "account" },
  chat_resumed:        { type: "message", tone: "positive", group: "updates", actionLabel: "Open chat", audience: "account" },
  // KYC verdicts, written by set_vendor_document_verified(). `system` is the
  // documented type for "profile score, verification, subscription, policy".
  // A rejection carries the reviewer's reason in `body` and is the one the
  // vendor has to act on, so it is a warning that links to the document list;
  // an approval is positive and goes to the same place to show the new status.
  kyc_approved:        { type: "system",  tone: "positive", group: "updates", actionLabel: "View KYC",   href: "/kyc", audience: "seller" },
  // Written when a registration is submitted (admin.registration_received_notice, 2026-11-16).
  registration_received: { type: "system", tone: "neutral", group: "updates", actionLabel: "View KYC", href: "/kyc", audience: "seller" },
  kyc_rejected:        { type: "system",  tone: "warning",  group: "updates", actionLabel: "Re-check KYC", href: "/kyc", audience: "seller" },
  // A review of the reader's that Cosora removed (admin_review_report_decide, 2026-10-13).
  review_removed:      { type: "system",  tone: "warning",  group: "updates", actionLabel: "My reviews", href: "/profile/reviews", audience: "buyer" },
  // Plans (2026-10-02): a paid downgrade starting, and the 7-day money-back guarantee.
  subscription_changed:  { type: "payment", tone: "neutral",  group: "payments", actionLabel: "See your plan", href: "/subscription", audience: "seller" },
  subscription_canceled: { type: "payment", tone: "warning",  group: "payments", actionLabel: "See your plan", href: "/subscription", audience: "seller" },
  refund_requested:      { type: "payment", tone: "neutral",  group: "payments", actionLabel: "See your payments", href: "/my-payments", audience: "seller" },
  refund_processed:      { type: "payment", tone: "positive", group: "payments", actionLabel: "See your payments", href: "/my-payments", audience: "seller" },
  // Autopay trouble and its two-days-before notice (subscriptions P3 and P4).
  autopay:               { type: "payment", tone: "neutral",  group: "payments", actionLabel: "See your plan", href: "/subscription", audience: "seller" },
  // The plan's last days (subscriptions P4): reminders before the end and the grace
  // notice, the lapse to Free, and listings paused or brought back by the plan's limit.
  plan_expiring:         { type: "payment", tone: "warning",  group: "payments", actionLabel: "Renew your plan", href: "/subscription", audience: "seller" },
  plan_lapsed:           { type: "payment", tone: "warning",  group: "payments", actionLabel: "Choose a plan", href: "/subscription", audience: "seller" },
  // A payment that needs Cosora's attention. Only super and finance admins get it, and it lives in Cosora-Admin
  // (its body says so), so there is nothing to open here.
  billing_incident:      { type: "payment", tone: "warning",  group: "payments", actionLabel: "", href: null, audience: "staff" },
  // The embedding pipeline's health alert to Cosora admins (record_embedding_pipeline_health). Staff only: System
  // Health in Cosora-Admin is where it is read.
  system:                { type: "system", tone: "warning",  group: "updates", actionLabel: "", href: null, audience: "staff" },
  listings_paused:       { type: "system", tone: "warning",  group: "updates", actionLabel: "Choose listings", href: "/products?status=paused", audience: "seller" },
  listings_resumed:      { type: "system", tone: "positive", group: "updates", actionLabel: "See your products", href: "/products", audience: "seller" },
  // Cosora's review of a seller's content (admin.content_decision_notice, 2026-10-21; product moderation).
  product_approved:      { type: "system", tone: "positive", group: "updates", actionLabel: "See your products", href: "/products?status=active", audience: "seller" },
  product_rejected:      { type: "system", tone: "warning",  group: "updates", actionLabel: "See what to change", href: "/products?status=rejected", audience: "seller" },
  product_removed:       { type: "system", tone: "warning",  group: "updates", actionLabel: "See your products", href: "/products", audience: "seller" },
  product_flagged:       { type: "system", tone: "warning",  group: "updates", actionLabel: "See your products", href: "/products", audience: "seller" },
  product_reinstated:    { type: "system", tone: "positive", group: "updates", actionLabel: "See your products", href: "/products", audience: "seller" },
  video_approved:        { type: "system", tone: "positive", group: "updates", actionLabel: "See your videos", href: "/upload-video", audience: "seller" },
  video_rejected:        { type: "system", tone: "warning",  group: "updates", actionLabel: "See your videos", href: "/upload-video", audience: "seller" },
  catalogue_approved:    { type: "system", tone: "positive", group: "updates", actionLabel: "See your catalogues", href: "/upload-catalogue", audience: "seller" },
  catalogue_rejected:    { type: "system", tone: "warning",  group: "updates", actionLabel: "See your catalogues", href: "/upload-catalogue", audience: "seller" },
  // Seller registration (2026-11-13): the decision, and a premises photo Cosora didn't approve.
  registration_approved: { type: "system", tone: "positive", group: "updates", actionLabel: "View KYC", href: "/kyc", audience: "seller" },
  // The form itself, which shows Cosora's reason at its top; /kyc never said what to change (2026-12-23).
  registration_rejected: { type: "system", tone: "warning",  group: "updates", actionLabel: "See what to change", href: "/onboarding", audience: "seller" },
  // A new business name decided by Cosora (admin_brand_name_decide, 2026-12-23).
  registration_name_approved: { type: "system", tone: "positive", group: "updates", actionLabel: "See your profile", href: "/business-profile?focus=business-name", audience: "seller" },
  registration_name_refused: { type: "system", tone: "warning", group: "updates", actionLabel: "See your profile", href: "/business-profile?focus=business-name", audience: "seller" },
  premises_photo_rejected: { type: "system", tone: "warning", group: "updates", actionLabel: "See your photos", href: "/business-profile?focus=office-pictures", audience: "seller" },
  // Account deletion (Phase 2 of the My Profile brief): the request and its cancellation.
  account_deletion_scheduled: { type: "system", tone: "warning", group: "updates", actionLabel: "See the request", href: "/profile/help", audience: "account" },
  account_deletion_cancelled: { type: "system", tone: "neutral", group: "updates", actionLabel: "See your account", href: "/profile", audience: "account" },
  // A buyer's requirement that suits this vendor (subscriptions P6).
  lead_match:            { type: "requirement", tone: "brand", group: "requirements", actionLabel: "Open my leads", href: "/leads", audience: "seller" },
  // A buyer's requirement reviewed by Cosora (2026-10-17): approved and live, or not approved with the reason.
  rfq_review:            { type: "requirement", tone: "neutral", group: "requirements", actionLabel: "Open My Quotes", href: "/requirement/my-quotes", audience: "buyer" },
  // A CRM follow-up that is due (subscriptions P8).
  crm_follow_up:         { type: "system", tone: "warning",  group: "updates", actionLabel: "Open follow-ups", href: "/crm/follow-ups", audience: "seller" },
  // From the vendor's account manager or team (subscriptions P9): a message, a missed call, a VIP note.
  account_manager_message: { type: "message", tone: "neutral", group: "updates", actionLabel: "Open", href: "/account-manager", audience: "seller" },
  account_manager_note:    { type: "system",  tone: "positive", group: "updates", actionLabel: "Open", href: "/account-manager", audience: "seller" },
  // A buyer's activity (2026-12-02, migration 20261202120100). The row's own link wins over these: the quote notices
  // open the requirement on My Quotes, a message the chat, a listing notice the seller's store.
  quote_received:          { type: "quote", tone: "brand", group: "quotes", actionLabel: "See the quote", href: "/requirement/my-quotes", audience: "buyer", bodyIsUserText: true },
  quote_revised:           { type: "quote", tone: "neutral", group: "quotes", actionLabel: "See the quote", href: "/requirement/my-quotes", audience: "buyer", bodyIsUserText: true },
  chat_message:            { type: "message", tone: "brand", group: "messages", actionLabel: "Reply", href: "/chats", audience: "buyer", bodyIsUserText: true },
  review_reply:            { type: "review", tone: "neutral", group: "messages", actionLabel: "See the reply", href: "/profile/reviews", audience: "buyer", bodyIsUserText: true },
  rfq_closing:             { type: "requirement", tone: "warning", group: "requirements", actionLabel: "Extend deadline", href: "/requirement/my-quotes", audience: "buyer", bodyIsUserText: true },
  followed_new_listings:   { type: "lead", tone: "neutral", group: "following", actionLabel: "See the store", href: "/home/followings", audience: "buyer", bodyIsUserText: true },
  followed_listings_digest: { type: "lead", tone: "neutral", group: "following", actionLabel: "Open Following", href: "/home/followings", audience: "buyer", bodyIsUserText: true },
};

const FALLBACK_META: KindMeta = {
  type: "system",
  tone: "neutral",
  group: "updates",
  actionLabel: "View",
  // The database shows a kind it doesn't know on both sides (admin.notification_audience's else).
  audience: "account",
  // No href: an unknown kind has no known destination, so it falls through to
  // the conversation_id rule like every kind did before.
};

// Kinds built by concatenation in the database: 'ad_' || decision (approve, reject, pause, resume, suspend,
// request changes…) and 'certificate_' || status. Every one of them is about the seller's campaigns or certificate,
// The campaigns are listed on Your Campaigns, a certificate's delivery under My Payments › Certificate orders: both
// notices opened the ad builder instead (vendor check 2026-12-23).
const AD_META: KindMeta = { type: "ad", tone: "neutral", group: "updates", actionLabel: "See your campaigns", href: "/old-advertisements", audience: "seller" };
const CERTIFICATE_META: KindMeta = { type: "system", tone: "neutral", group: "updates", actionLabel: "See your certificate", href: "/my-payments?tab=certificates", audience: "seller" };

/** The view metadata for a kind, exported for scripts/notification-kinds-check.mjs. */
export function notificationKindMeta(kind: string): KindMeta & { known: boolean } {
  const exact = KIND_META[kind];
  if (exact) return { ...exact, known: true };
  if (kind.startsWith("ad_")) {
    const warning = /(reject|suspend|paus|changes|refund)/.test(kind);
    return { ...AD_META, tone: warning ? "warning" : kind === "ad_approved" ? "positive" : "neutral", known: true };
  }
  if (kind.startsWith("certificate_")) return { ...CERTIFICATE_META, known: true };
  return { ...FALLBACK_META, known: false };
}

/** Shape of one row from `notifications`. Structural, to avoid a circular import. */
export interface RawNotification {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  conversation_id: string | null;
  read: boolean;
  created_at: string;
  /** The row's own destination, a path on Cosora (checked by the database). */
  link?: string | null;
}

/** A row's link is used only when it is a path on Cosora (the database checks the same; this is belt and braces). */
const safeLink = (link: string | null | undefined): string | null =>
  link && /^\/[A-Za-z0-9/_?=&.%-]*$/.test(link) && !link.startsWith("//") ? link : null;

/** A support notice names its request ("We've recorded your feedback CS-001338."): open that one, not the list. */
const supportRequestHref = (row: RawNotification): string | null => {
  const ticket = row.kind.startsWith("support_") ? /\bCS-\d+\b/.exec(row.body ?? "")?.[0] : undefined;
  return ticket ? `/help/requests/${ticket}` : null;
};

/**
 * The database titles a document's verdict with the document's code ("Your BUSINESS_REGISTRATION document was verified").
 * The reader gets its name (2026-12-23); rows written before read the same way.
 */
const KYC_TITLES: Record<string, [verified: string, attention: string]> = {
  pan: ["Your PAN card was verified", "Your PAN card needs attention"],
  gst: ["Your GST certificate was verified", "Your GST certificate needs attention"],
  cin: ["Your CIN was verified", "Your CIN needs attention"],
  aadhaar: ["Your Aadhaar was verified", "Your Aadhaar needs attention"],
  business_registration: ["Your business registration was verified", "Your business registration needs attention"],
  catalog: ["Your catalogue was verified", "Your catalogue needs attention"],
  tax_id: ["Your tax ID was verified", "Your tax ID needs attention"],
  owner_id: ["The owner's ID was verified", "The owner's ID needs attention"],
};
function noticeTitle(title: string): string {
  const m = /^Your ([A-Z_]+) document (was verified|needs attention)$/.exec(title);
  const names = m && KYC_TITLES[m[1].toLowerCase()];
  return names ? names[m[2] === "was verified" ? 0 : 1] : title;
}

export function toVendorNotification(row: RawNotification): VendorNotification {
  const meta = notificationKindMeta(row.kind);
  return {
    id: row.id,
    type: meta.type,
    tone: meta.tone,
    group: meta.group,
    title: noticeTitle(row.title),
    body: row.body ?? "",
    createdAt: row.created_at,
    read: row.read,
    // Kind-specific destination first (KYC verdicts go to /kyc). Otherwise
    // conversation_id is the OTHER end of the link: /chat is the hub, and the
    // thread route keys on the other participant rather than the conversation,
    // so a row without one lands on the hub instead of a broken deep link.
    // A kind with nowhere to go has no action at all (SH-034): it used to fall through to /notifications, the page
    // the reader is already on, pushed onto itself.
    // A row's own link (a quote's requirement, a seller's chat, a followed store) wins over the kind's.
    href: safeLink(row.link) ?? supportRequestHref(row) ?? (meta.href === null ? null : meta.href ?? (row.conversation_id ? "/chat" : null)),
    actionLabel: meta.actionLabel,
    bodyIsUserText: meta.bodyIsUserText ?? false,
  };
}
