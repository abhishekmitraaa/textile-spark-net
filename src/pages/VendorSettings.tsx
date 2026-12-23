import { brand } from "@/lib/brand";
import { errorMessage } from "@/lib/errorMessage";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { toast } from "@/lib/toast";
import { useQueryClient } from "@tanstack/react-query";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/contexts/AuthContext";
import {
  useMyVendorProfile,
  useVendorSettings,
  saveVendorSetting,
  DEFAULT_VENDOR_NOTIFICATIONS,
  type VendorNotificationSettings,
} from "@/lib/queries/vendorStore";
import { useLang, LANG_OPTIONS, type Lang } from "@/lib/i18n";
import { chooseLangAndReload } from "@/lib/languagePreference";
import { cn } from "@/lib/utils";
import { NOTIFICATION_DELIVERY_LIVE } from "@/lib/notificationDelivery";
import LoadFailed from "@/components/LoadFailed";
import { useFeatureFlag } from "@/lib/queries/featureFlags";
import { setContactConsent, useContactChannels } from "@/lib/queries/contactChannels";
import { useLeadAlerts } from "@/lib/queries/leadAlerts";
import {
  ChevronLeft, ChevronRight, Building2, Mail, Smartphone,
  ShieldCheck, Phone, LogOut, Headphones, FileText, MessageCircle,
} from "lucide-react";
import { MarketingConsentSwitches } from "@/components/MarketingConsentSwitches";
import { displayPhone } from "@/lib/contactPhone";

// Vendor accent (blue), matching the rest of the vendor app — never the buyer red.
const ACCENT = brand("vendor");

const E = [0.23, 1, 0.32, 1] as [number, number, number, number];
const TAP = { scale: 0.97 };
const TAP_T = { duration: 0.13, ease: E };

const page = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07, delayChildren: 0.04 } },
};
const section = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { ease: E, duration: 0.38 } },
};

// ─────────────────────────────────────────────────────────────
// Notification rows — plain-language description of what each toggle controls.
// Honest by design: a row says "emailed" only where a sender reads its switch and email is live. Today that is two:
// emailNewRfq (lead_alert, lead_digest) and emailPlanExpiry (plan_expiring, plan_grace), the `email_switch` of
// admin.notification_templates. The rest are saved choices and carry "Not live yet" (seller check 2026-12-23: the page
// said "Nothing is sent today" above a plan reminder that is). A new sender takes its row out of SAVED_ONLY.
// ─────────────────────────────────────────────────────────────
const EMAIL_ROWS: { key: keyof VendorNotificationSettings; label: string; description: string }[] = [
  { key: "emailNewRfq",        label: "New requirements",        description: "When a buyer posts a requirement in your categories" },
  { key: "emailNewMessage",    label: "New messages",            description: "When a buyer messages you about a product or quote" },
  { key: "emailAdStatus",      label: "Ad status changes",       description: "When an ad is approved, rejected, or taken down" },
  { key: "emailPlanExpiry",    label: "Plan expiry reminders",   description: "Ahead of your subscription's renewal date" },
  { key: "emailProductStatus", label: "Product moderation",      description: "When a product goes live or needs changes" },
];
/** Email switches no sender reads yet: saved for when one does. */
const SAVED_ONLY = new Set<keyof VendorNotificationSettings>(["emailNewMessage", "emailAdStatus", "emailProductStatus"]);

const PUSH_ROWS: { key: keyof VendorNotificationSettings; label: string; description: string }[] = [
  { key: "pushNewRfq",     label: "New requirements",        description: "When a matching requirement is posted" },
  { key: "pushNewMessage", label: "New messages",            description: "When a buyer messages you" },
  { key: "pushNewLead",    label: "New leads",               description: "When a new buyer enquiry reaches your dashboard" },
];

// ── Small building blocks (Row-with-divide-y card pattern) ──

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-gray-400">{children}</p>;
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      {children}
    </div>
  );
}

function NavRow({
  icon: Icon, label, description, onClick,
}: { icon: React.ElementType; label: string; description?: string; onClick: () => void }) {
  return (
    <motion.button whileTap={TAP} transition={TAP_T} onClick={onClick}
      className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50 transition-colors text-left">
      <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ backgroundColor: brand("vendor", 0x1a) }}>
        <Icon className="w-5 h-5" style={{ color: ACCENT }} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-gray-900">{label}</p>
        {description && <p className="text-xs text-gray-400 mt-0.5">{description}</p>}
      </div>
      <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
    </motion.button>
  );
}

function InfoRow({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3.5">
      <div className="w-10 h-10 rounded-xl bg-gray-100 flex items-center justify-center shrink-0">
        <Icon className="w-5 h-5 text-gray-500" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-gray-400">{label}</p>
        <p className="text-sm font-semibold text-gray-900 truncate">{value || "Not added yet"}</p>
      </div>
    </div>
  );
}

function ToggleRow({
  label, description, checked, onChange, disabled = false, soon = false,
}: {
  label: string; description: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean;
  /** Nothing is sent on this switch yet. */
  soon?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4 px-4 py-3.5">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-semibold text-gray-900">
          <span>{label}</span>
          {soon && <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-600">Not live yet</span>}
        </p>
        <p className="text-xs text-gray-500 mt-0.5">{description}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} aria-label={label} className="data-[state=checked]:bg-brand-vendor mt-0.5 shrink-0" />
    </div>
  );
}

function SubgroupHeader({ icon: Icon, label }: { icon: React.ElementType; label: string }) {
  return (
    <div className="flex items-center gap-2 px-4 pt-4 pb-1">
      <Icon className="w-3.5 h-3.5 text-gray-400" />
      <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">{label}</span>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// PAGE
// ─────────────────────────────────────────────────────────────

const VendorSettings = () => {
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const qc = useQueryClient();
  const { user, signOut } = useAuth();
  const { data: profile } = useMyVendorProfile(user?.id);
  const { data: settings, isError: settingsFailed, refetch: refetchSettings } = useVendorSettings(user?.id);
  const lang = useLang();

  // Notification prefs held in local state, seeded from the DB. Toggling saves
  // optimistically (flip now, revert + toast if the write fails).
  const [notif, setNotif] = useState<VendorNotificationSettings>(DEFAULT_VENDOR_NOTIFICATIONS);
  useEffect(() => { if (settings) setNotif(settings.notifications); }, [settings]);

  // Where Cosora reaches this seller, and the WhatsApp opt-in (subscriptions P2). Shown only
  // once delivery is switched on for the account (the notification_delivery switch).
  const { data: channels } = useContactChannels(Boolean(user));
  // Plan reminders are the first of these switches a sender reads (subscriptions P4): where
  // delivery and the plan lifecycle are both on for the account, and Cosora can send email at all (VS-H3), its row
  // says what is sent.
  const lifecycleOn = useFeatureFlag("subscription_lifecycle") === true;
  const emailLive = Boolean(channels?.live.email);
  const planRemindersLive = Boolean(channels?.deliveryOn) && lifecycleOn && emailLive;
  // Cosora emails this account at all: the rows then say which ones, instead of "nothing is sent today".
  const emailing = Boolean(channels?.deliveryOn) && emailLive;
  // New requirements are emailed by the plan: as they come (Gold, VIP), each morning (Basic, Silver), or not (Free).
  const { data: alerts } = useLeadAlerts(user?.id);
  const leadEmail = (["email", "digest"] as const).find((c) => alerts?.channels.includes(c) && alerts.liveChannels.includes(c)) ?? null;
  const emailDescription = (r: { key: keyof VendorNotificationSettings; description: string }) => {
    if (r.key === "emailPlanExpiry" && planRemindersLive) {
      return "Emailed 7, 4, 2 and 1 days before your plan ends, and on the day. Off stops the emails, not the notices in your bell.";
    }
    if (r.key === "emailNewRfq" && emailing && alerts) {
      if (leadEmail === "email") return "Emailed when a buyer posts a requirement in your categories.";
      if (leadEmail === "digest") return "Emailed each morning when buyers have posted requirements in your categories.";
      if (alerts.channels.length === 0) return "Emails about new requirements come with the Basic plan and above.";
    }
    return r.description;
  };
  const [waBusy, setWaBusy] = useState(false);
  const toggleWhatsApp = async (v: boolean) => {
    setWaBusy(true);
    try {
      await setContactConsent("whatsapp", v);
      await qc.invalidateQueries({ queryKey: ["contact_channels"] });
      toast.success(v ? "WhatsApp alerts on" : "WhatsApp alerts off");
    } catch (e) {
      toast.error("Couldn't save", { description: errorMessage(e) });
    } finally {
      setWaBusy(false);
    }
  };

  const toggleNotif = async (key: keyof VendorNotificationSettings, v: boolean) => {
    if (!user) { toast.error("Sign in to change notification settings"); return; }
    // Saving over settings that never loaded would store the defaults (review M-49).
    if (!settings) { toast.error("Your settings haven't loaded yet"); return; }
    const prev = notif;
    const next = { ...notif, [key]: v };
    setNotif(next); // optimistic
    try {
      await saveVendorSetting(user.id, "notifications", next);
      qc.invalidateQueries({ queryKey: ["vendor_settings", user.id] });
    } catch (e) {
      setNotif(prev); // revert on failure
      toast.error("Couldn't save", { description: errorMessage(e) });
    }
  };

  // The language follows the account and is applied at sign-in on any device
  // (languagePreference.ts). This page used to apply vendor_profiles.regional
  // .language on open, and a vendor who had never saved one got the default,
  // English, over the language they had picked. That column is no longer read.
  const changeLang = async (code: Lang) => {
    try {
      await chooseLangAndReload(code); // switches the UI at once, saves, then reloads the page
    } catch (e) {
      toast.error("Couldn't save your language to your account", { description: errorMessage(e) });
    }
  };

  const handleLogout = async () => {
    try {
      await signOut();
      toast.success("Logged out");
      navigate("/");
    } catch (e) {
      toast.error("Couldn't log out", { description: errorMessage(e) });
    }
  };

  return (
    <DashboardLayout>
      <motion.div
        className="max-w-3xl mx-auto pb-10"
        variants={reduced ? {} : page}
        initial="hidden"
        animate="show"
      >
        {/* Header */}
        <motion.div variants={section} className="flex items-center gap-3 mb-5">
          <motion.button whileTap={TAP} transition={TAP_T} onClick={() => navigate(-1)}
            aria-label="Back" className="-ml-2 flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-gray-100">
            <ChevronLeft className="w-5 h-5 text-gray-600" />
          </motion.button>
          <div>
            <h1 className="text-base font-bold text-gray-900 leading-none">Settings</h1>
            <p className="text-xs text-gray-400 mt-0.5">Manage your account and preferences</p>
          </div>
        </motion.div>

        <div className="space-y-6">
          {/* ── 1. Business ── */}
          <motion.section variants={section} className="space-y-2">
            <SectionLabel>Business</SectionLabel>
            <Card>
              <NavRow
                icon={Building2}
                label="Business Profile"
                description="Edit your brand, address, and verification details"
                onClick={() => navigate("/business-profile")}
              />
            </Card>
          </motion.section>

          {/* ── 2. Notifications ── */}
          <motion.section variants={section} className="space-y-2">
            <SectionLabel>Notifications</SectionLabel>
            <Card>
              {NOTIFICATION_DELIVERY_LIVE ? (
                <p className="px-4 pt-4 text-xs text-gray-500">
                  Choose what you'd like to be notified about.
                </p>
              ) : emailing ? (
                <p className="px-4 pt-4 text-xs text-gray-500">
                  Choose what Cosora emails you about. A choice marked “Not live yet” is saved for when it starts.
                </p>
              ) : (
                <p role="note" className="mx-4 mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-700">
                  Email and push notifications aren&rsquo;t live yet. Your choices here are saved and will apply when they launch. Nothing is sent today.
                </p>
              )}

              {/* A failed read says so; the switches wait for the saved choices (review M-49). */}
              {settingsFailed && (
                <div className="px-4 pt-3">
                  <LoadFailed label="Couldn't load your settings" onRetry={() => void refetchSettings()} />
                </div>
              )}

              <SubgroupHeader icon={Mail} label="Email" />
              {!NOTIFICATION_DELIVERY_LIVE && !emailing && (
                <p className="px-4 text-xs text-gray-400">Saved for when Cosora starts sending email</p>
              )}
              <div className="divide-y divide-gray-100">
                {EMAIL_ROWS.map((r) => (
                  <ToggleRow key={r.key} label={r.label} description={emailDescription(r)} soon={emailing && SAVED_ONLY.has(r.key)}
                    checked={notif[r.key]} onChange={(v) => toggleNotif(r.key, v)} disabled={!settings} />
                ))}
              </div>

              <div className="border-t border-gray-100" />

              {/* Offers (Mitra, 2026-11-24): marketing consent, recorded the moment a switch changes. It replaced
                  "Selling tips & updates", which nothing sent and nothing recorded as consent. */}
              <div className="px-4 py-4">
                <MarketingConsentSwitches accent="vendor" />
              </div>

              <div className="border-t border-gray-100" />

              <SubgroupHeader icon={Smartphone} label="Push" />
              {!NOTIFICATION_DELIVERY_LIVE && (
                <p className="px-4 text-xs text-gray-400">Saved for when browser and app notifications launch</p>
              )}
              <div className="divide-y divide-gray-100">
                {PUSH_ROWS.map((r) => (
                  <ToggleRow key={r.key} label={r.label} description={r.description}
                    checked={notif[r.key]} onChange={(v) => toggleNotif(r.key, v)} disabled={!settings} />
                ))}
              </div>

              {channels?.deliveryOn && (
                <div data-testid="whatsapp-alerts">
                  <div className="border-t border-gray-100" />
                  <SubgroupHeader icon={MessageCircle} label="WhatsApp" />
                  <ToggleRow
                    label="WhatsApp alerts"
                    description={channels.whatsapp
                      ? `Cosora may send account, billing and lead alerts to ${channels.whatsapp}. You can turn this off any time.`
                      : "Add a WhatsApp or phone number to your business profile to get alerts on WhatsApp."}
                    soon={!channels.live.whatsapp}
                    checked={channels.consent.whatsapp}
                    disabled={waBusy || (!channels.whatsapp && !channels.consent.whatsapp)}
                    onChange={toggleWhatsApp}
                  />
                  <p className="px-4 pb-1 text-xs text-gray-500" data-testid="email-destination">
                    {/* Only what Cosora can send today (VS-H3): without an email provider nothing is emailed. */}
                    {!channels.email
                      ? "Add an email to your business profile to get invoices by email."
                      : !emailLive
                        ? `Cosora doesn't send email yet. Invoices and receipts are on your Plans & billing page; once email starts they go to ${channels.email}.`
                        : planRemindersLive
                          ? `Invoices, payment receipts and plan reminders are emailed to ${channels.email}.`
                          : `Invoices and payment receipts are emailed to ${channels.email}.`}
                  </p>
                </div>
              )}
              <div className="h-2" />
            </Card>
          </motion.section>

          {/* ── 3. Language ── */}
          <motion.section variants={section} className="space-y-2">
            <SectionLabel>Language</SectionLabel>
            <Card>
              <div className="p-4">
                <p className="text-xs text-gray-500 mb-3">
                  Sets the app language on this device and saves it to your account.
                </p>
                <div className="overflow-x-auto -mx-2 px-2">
                  <div className="flex gap-2 min-w-max">
                    {LANG_OPTIONS.map((l) => (
                      <motion.button key={l.code} whileTap={TAP} transition={TAP_T} onClick={() => changeLang(l.code)}
                        className={cn(
                          "px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all",
                          lang === l.code
                            ? "border-2 border-brand-vendor text-brand-vendor bg-brand-vendor/10"
                            : "border border-gray-300 text-gray-700 hover:bg-gray-50"
                        )}>
                        <span data-no-translate>{l.native}</span>
                      </motion.button>
                    ))}
                  </div>
                </div>
              </div>
            </Card>
          </motion.section>

          {/* ── 4 + 5. Security · Help & Legal (side-by-side on desktop) ── */}
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Security */}
            <motion.section variants={section} className="space-y-2">
              <SectionLabel>Security</SectionLabel>
              <Card>
                <div className="divide-y divide-gray-100">
                  <InfoRow icon={Mail} label="Registered email" value={profile?.ownerEmail ?? ""} />
                  <InfoRow icon={Phone} label="Registered phone" value={profile?.phone ? displayPhone(profile.phone) : ""} />
                  <motion.button whileTap={TAP} transition={TAP_T} onClick={handleLogout}
                    className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50 transition-colors text-left">
                    <div className="w-10 h-10 rounded-xl bg-gray-100 flex items-center justify-center shrink-0">
                      <LogOut className="w-5 h-5 text-gray-500" />
                    </div>
                    <span className="text-sm font-semibold text-gray-900">Log Out</span>
                  </motion.button>
                </div>
              </Card>
              <p className="px-1 text-[11px] text-gray-400 flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" /> Cosora uses OTP sign-in, so there's no password to manage.
              </p>
            </motion.section>

            {/* Help & Legal */}
            <motion.section variants={section} className="space-y-2">
              <SectionLabel>Help &amp; Legal</SectionLabel>
              <Card>
                <div className="divide-y divide-gray-100">
                  <NavRow icon={Headphones} label="Help Center"
                    description="Guides, FAQs, and support" onClick={() => navigate("/help")} />
                  <NavRow icon={FileText} label="Terms & Privacy"
                    description="How Cosora works and handles your data" onClick={() => navigate("/terms")} />
                </div>
              </Card>
            </motion.section>
          </div>
        </div>
      </motion.div>
    </DashboardLayout>
  );
};

export default VendorSettings;
