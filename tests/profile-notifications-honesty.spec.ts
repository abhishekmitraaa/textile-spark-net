import { test, expect } from "@playwright/test";
import { hasCredentials, demoPasswordFor } from "../scripts/lib/test-credentials.mjs";
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readEnvText } from "./support/envFile";

/**
 * /profile/notifications says the switches are saved preferences, not live
 * delivery (2026-09-23). Nothing sends email or push from them yet, so the page
 * must not promise "get notified" or "instant alerts". The switches still load
 * the buyer's saved choices.
 *
 * ACCOUNT: demo-buyer@cosora.dev. Read-only: nothing is saved. Requires
 * `npm run dev` on :8080.
 */

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = Object.fromEntries(
  readEnvText(REPO_ROOT)
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
);
const SUPABASE_URL = env.VITE_SUPABASE_URL;
const ANON = env.VITE_SUPABASE_ANON_KEY;
const STORAGE_KEY = `sb-${new URL(SUPABASE_URL).hostname.split(".")[0]}-auth-token`;
const SHOTS = path.join(REPO_ROOT, "screenshots");
const BUYER = "demo-buyer@cosora.dev";

test.skip(!hasCredentials("DEMO_BUYER_PASSWORD"), "set DEMO_BUYER_PASSWORD in .env (see .env.example)");

test("notification switches are presented as saved preferences, and still load the saved choices", async ({ browser }) => {
  const db = createClient(SUPABASE_URL, ANON, { auth: { persistSession: false } });
  const { data: auth, error } = await db.auth.signInWithPassword({ email: BUYER, password: demoPasswordFor(BUYER) });
  if (error) throw new Error(`login failed: ${error.message}`);
  const { data: bp } = await db.from("buyer_profiles").select("notifications").eq("id", auth.user.id).single();
  const saved = (bp?.notifications ?? {}) as Record<string, boolean>;

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  await ctx.addInitScript(([k, v]) => window.localStorage.setItem(k as string, v as string), [STORAGE_KEY, JSON.stringify(auth.session)] as const);
  const page = await ctx.newPage();
  await page.goto("/profile/notifications", { waitUntil: "networkidle" });

  await expect(page.getByRole("note")).toContainText("aren’t live yet");
  await expect(page.getByText("Saved for when Cosora starts sending email")).toBeVisible();
  await expect(page.getByText("Saved for when browser and app notifications launch")).toBeVisible();
  const body = await page.locator("body").innerText();
  for (const overclaim of ["Instant alerts", "Get notified"]) {
    expect(body, `"${overclaim}" implies live delivery`).not.toContain(overclaim);
  }

  // Wording changed, loading did not: each preference switch shows the saved value. (Offers by email and WhatsApp are
  // consent switches of their own since 2026-11-24, in place of "Newsletter & Tips".)
  const preferences: [string, string][] = [
    ["New Quote Received", "emailNewQuote"], ["New Messages", "emailNewMessages"], ["RFQ Updates", "emailRfqUpdates"],
    ["Quote Notifications", "pushQuote"], ["Message Alerts", "pushMessages"],
  ];
  for (const [label, key] of preferences) {
    const row = page.locator("div.flex.items-start").filter({ has: page.getByText(label, { exact: true }) });
    await expect(row.getByRole("switch"), label).toHaveCount(1);
    if (typeof saved[key] === "boolean") await expect(row.getByRole("switch"), label).toHaveAttribute("data-state", saved[key] ? "checked" : "unchecked");
  }
  await page.screenshot({ path: path.join(SHOTS, "profile-notifications-honesty.png") });
  await ctx.close();
});

/**
 * MPF-12 (2026-09-25): the same honesty everywhere the switches, or a summary of
 * them, appear. All three read NOTIFICATION_DELIVERY_LIVE (lib/notificationDelivery.ts).
 *   /profile          the Notifications row says "Not live yet", not "On" / "Off";
 *   /settings         Vendor Settings: which choices are emailed today and "Not live
 *                     yet" on the rest (the amber note while Cosora can't send email),
 *                     and the switches still load the vendor's saved choices;
 *   /seller-home      the RFQ card points to Leads instead of offering alerts.
 * Read-only. Tracking RPCs are answered in the browser.
 */
const TRACKING = /\/rest\/v1\/rpc\/(log_engagement_event|ad_impression|ad_click|increment_product_view|increment_video_view|increment_product_enquiry)(\?|$)/;
const VENDOR = "demo-vendor@cosora.dev";

test("MPF-12: /profile, Vendor Settings and the seller home don't imply live delivery", async ({ browser }) => {
  test.skip(!hasCredentials("DEMO_VENDOR_PASSWORD"), "set DEMO_VENDOR_PASSWORD in .env");
  const open = async (email: string) => {
    const db = createClient(SUPABASE_URL, ANON, { auth: { persistSession: false } });
    const { data, error } = await db.auth.signInWithPassword({ email, password: demoPasswordFor(email) });
    if (error) throw new Error(`login failed: ${error.message}`);
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
    await ctx.addInitScript(([k, v]) => window.localStorage.setItem(k as string, v as string), [STORAGE_KEY, JSON.stringify(data.session)] as const);
    await ctx.route(TRACKING, (r) => r.fulfill({ status: 204 }));
    return { db, uid: data.user.id, ctx, page: await ctx.newPage() };
  };

  // Buyer: the /profile row.
  {
    const { ctx, page } = await open(BUYER);
    await page.goto("/profile", { waitUntil: "networkidle" });
    // The row in the page, not the top bar's bell.
    const row = page.getByRole("button", { name: /^Notifications/ }).and(page.locator(':not([data-testid="buyer-bell"])'));
    await expect(row).toContainText("Not live yet");
    await expect(row).not.toContainText(/\bOn\b|\bOff\b/);
    await ctx.close();
  }

  // Vendor: Settings, then the seller home.
  const { db, uid, ctx, page } = await open(VENDOR);
  const { data: vp } = await db.from("vendor_profiles").select("notifications").eq("id", uid).single();
  const saved = (vp?.notifications ?? {}) as Record<string, boolean>;
  await page.goto("/settings", { waitUntil: "networkidle" });
  const section = page.locator("section").filter({ hasText: "Notifications" }).first();
  // Email is live since 2026-12-21: the page says what is emailed and tags the choices nothing is sent on yet
  // (2026-12-23). Where Cosora can't send email, the old note stands.
  const { data: ch } = await db.rpc("my_contact_channels");
  const channels = ch as { delivery_on?: boolean; email_live?: boolean } | null;
  if (channels?.delivery_on && channels.email_live) {
    await expect(section.getByText(/Choose what Cosora emails you about/)).toBeVisible();
    await expect(section.getByText(/Nothing is sent today/)).toHaveCount(0);
    for (const label of ["New messages", "Ad status changes", "Product moderation"]) {
      const row = section.locator("div.flex.items-start").filter({ has: page.getByRole("switch", { name: label }) }).first();
      await expect(row, label).toContainText("Not live yet");
    }
  } else {
    await expect(section.getByRole("note")).toContainText("aren’t live yet");
    await expect(section.getByText("Saved for when Cosora starts sending email")).toBeVisible();
  }
  await expect(section.getByText("Saved for when browser and app notifications launch")).toBeVisible();
  await expect(section.getByText("Choose what you'd like to be notified about.")).toHaveCount(0);
  // Nine saved preferences, and the two offers consent switches (WhatsApp, email; 2026-11-24).
  await expect(section.getByRole("switch")).toHaveCount(11);
  if (typeof saved.emailNewRfq === "boolean") {
    const rfqRow = section.locator("div.flex.items-start").filter({ has: page.getByRole("switch", { name: "New requirements" }) }).first();
    await expect(rfqRow.getByRole("switch")).toHaveAttribute("data-state", saved.emailNewRfq ? "checked" : "unchecked");
  }
  await section.screenshot({ path: path.join(SHOTS, "mpf12-vendor-settings-notifications.png") });

  await page.goto("/seller-home", { waitUntil: "domcontentloaded" });
  // The card (Seller Home, 2026-11-16) names only a channel that is going out: never email or push (review L-79).
  const card = page.getByTestId("alerts-card");
  await expect(card).toBeVisible({ timeout: 20_000 });
  await expect(card).not.toContainText(/e-?mail|push/i);
  await expect(card.getByRole("link", { name: /View Leads|Set up lead alerts/ })).toBeVisible();
  await expect(page.getByText("Get notified for matching RFQs")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Set Alerts" })).toHaveCount(0);
  await ctx.close();
});
