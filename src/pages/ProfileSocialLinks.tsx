import { errorMessage } from "@/lib/errorMessage";
import { useEffect, useState } from "react";
import { normaliseSocialLink } from "@/lib/socialLinks";
import { useNavigate } from "react-router-dom";
import { toast } from "@/lib/toast";
import {
  ArrowLeft, Facebook, Twitter, Linkedin, Youtube, Instagram, Link2,
  Check, ExternalLink, Share2,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { ProfileSignedOut } from "@/components/buyer/ProfileEditKit";
import { useProfileState, updateSocial, type SocialLinks } from "@/lib/profileStore";
import { useAuth } from "@/contexts/AuthContext";
import { useSettings, saveSetting } from "@/lib/queries/profile";
import { useStepBack } from "@/hooks/useStepBack";

function SettingsHeader({ title }: { title: string }) {
  const navigate = useNavigate();
  // Back and a finished save go back to where the page was opened from, else /profile (review M-48: they pushed
  // /profile, so Back from there came back here, and round again).
  const goBack = useStepBack("/profile");
  return (
    <div className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-gray-100">
      <div className="max-w-2xl lg:max-w-5xl mx-auto px-4 py-3 flex items-center gap-3">
        <button onClick={() => goBack()} aria-label="Back" className="-ml-1 p-1 rounded-lg hover:bg-gray-100 transition-colors">
          <ArrowLeft className="w-5 h-5 text-gray-700" />
        </button>
        <h1 className="text-base font-bold text-gray-900">{title}</h1>
      </div>
    </div>
  );
}

// Each channel gets a brand-tinted icon tile, a label + short hint, a live
// "Added" state, and a quick "open in new tab" affordance once a value exists.
const CHANNELS: {
  key: keyof SocialLinks;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  tint: string;
  placeholder: string;
}[] = [
  { key: "facebook",  label: "Facebook",     hint: "Business Page",     icon: Facebook,  color: "text-[#1877F2]", tint: "bg-[#1877F2]/10",   placeholder: "facebook.com/yourpage" },
  { key: "x",         label: "X (Twitter)",  hint: "Business profile",  icon: Twitter,   color: "text-gray-900",  tint: "bg-gray-900/[0.06]", placeholder: "@username" },
  { key: "linkedin",  label: "LinkedIn",     hint: "Company Page",      icon: Linkedin,  color: "text-[#0A66C2]", tint: "bg-[#0A66C2]/10",   placeholder: "linkedin.com/company/name" },
  { key: "youtube",   label: "YouTube",      hint: "Channel",           icon: Youtube,   color: "text-[#FF0000]", tint: "bg-[#FF0000]/10",   placeholder: "youtube.com/@channel" },
  { key: "instagram", label: "Instagram",    hint: "Profile",           icon: Instagram, color: "text-[#E4405F]", tint: "bg-[#E4405F]/10",   placeholder: "instagram.com/handle" },
  { key: "other",     label: "Other",        hint: "Any other link",    icon: Link2,     color: "text-gray-500",  tint: "bg-gray-100",       placeholder: "https://..." },
];

const inputCls = "w-full rounded-xl border border-gray-300 bg-white pl-3.5 pr-9 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-brand-buyer focus:ring-2 focus:ring-brand-buyer/15 transition-all disabled:bg-gray-50";

function normalizeUrl(v: string) {
  const t = v.trim();
  if (!t) return "";
  if (/^https?:\/\//i.test(t)) return t;
  return `https://${t.replace(/^@/, "")}`;
}

/** What is saved: the seller's link rules (normaliseSocialLink, src/lib/socialLinks.ts), so a seller's buyer card
 *  shows each link under its own platform (review M-50; the code review of batch 3 found an "Instagram" box saving
 *  "@cosora.in" as https://cosora.in, and any address passing as Facebook). "" when empty, null when it doesn't fit. */
// The seller rules turn an @handle into an address for X and Instagram; a buyer's Facebook and YouTube boxes take one
// too (they did before, code review of batch 4).
const BUYER_HANDLE_BASE: Partial<Record<keyof SocialLinks, string>> = {
  facebook: "https://facebook.com/",
  youtube: "https://youtube.com/@",
};
function savedLink(key: keyof SocialLinks, v: string): string | null {
  const t = v.trim();
  if (!t) return "";
  const base = BUYER_HANDLE_BASE[key];
  if (base && /^@?[A-Za-z0-9_.-]{1,50}$/.test(t) && (t.startsWith("@") || !t.includes("."))) {
    return normaliseSocialLink(key, base + t.replace(/^@/, ""));
  }
  return normaliseSocialLink(key, t);
}

const ProfileSocialLinks = () => {
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  // Nothing is saved over a read that hasn't arrived or failed (review M-49): the form would hold defaults.
  const settingsQuery = useSettings(user?.id);
  const settings = settingsQuery.data;
  const settingsUnknown = Boolean(user) && !settings;
  const { social } = useProfileState();
  const [draft, setDraft] = useState<SocialLinks>(social);
  const [saving, setSaving] = useState(false);

  // Load the signed-in user's saved links once, when they first arrive (2026-12-03). The boxes take no text until then:
  // they used to, and the saved links then replaced whatever had been typed, as did any later re-read of the settings.
  const [seededFor, setSeededFor] = useState<string | null>(null);
  useEffect(() => {
    if (!user || !settings || seededFor === user.id) return;
    setDraft(settings.social);
    setSeededFor(user.id);
  }, [user, settings, seededFor]);
  const ready = Boolean(user) && seededFor === user?.id;

  const set = (key: keyof SocialLinks, v: string) => setDraft((d) => ({ ...d, [key]: v }));

  const connectedCount = CHANNELS.filter((c) => (draft[c.key] || "").trim().length > 0 && savedLink(c.key, draft[c.key] || "") !== null).length;

  const onSave = async () => {
    if (settingsUnknown || !ready) return;
    if (saving) return;
    setSaving(true);
    try {
      if (user) {
        const keys = Object.keys(draft) as (keyof SocialLinks)[];
        // Only a box the buyer changed is judged: one saved before these rules is kept as it was (the seller's buyer
        // card leaves it out), and doesn't block saving the others.
        const stored = (settings?.social ?? {}) as Partial<SocialLinks>;
        const changed = (k: keyof SocialLinks) => (draft[k] || "").trim() !== (stored[k] || "").trim();
        const bad = keys.filter((k) => changed(k) && savedLink(k, draft[k] || "") === null);
        if (bad.length) {
          const label = CHANNELS.find((c) => c.key === bad[0])?.label ?? "this";
          toast.error(`Check the ${label} link`, {
            description: bad[0] === "other"
              ? "Enter a website address, like yourbrand.com. Social profiles go in their own boxes."
              : `Enter the link to your ${label} page, or your @handle.`,
          });
          return;
        }
        const links = Object.fromEntries(keys.map((k) => [k, changed(k) ? savedLink(k, draft[k] || "") ?? "" : stored[k] ?? ""])) as unknown as SocialLinks;
        await saveSetting(user.id, "social", links);
        setDraft(links);
        queryClient.invalidateQueries({ queryKey: ["profile_settings", user.id] });
      } else {
        updateSocial(draft);
      }
      toast.success("Social links updated");
    } catch (e) {
      toast.error("Couldn't save", { description: errorMessage(e) });
    } finally {
      setSaving(false);
    }
  };

  // Signed out there is nothing to save to (review L-50): it used to save in this browser only and say "saved".
  if (!authLoading && !user) {
    return (
      <div className="min-h-screen bg-gray-50">
        <SettingsHeader title="Social media links" />
        <ProfileSignedOut message="Sign in to add your social media links." />
        <MobileBottomNav />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <SettingsHeader title="Social media links" />
      {settingsQuery.isError && !settings && (
        <div role="alert" className="mx-auto mt-3 max-w-2xl rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Couldn't load your saved settings, so nothing can be changed yet.{" "}
          <button onClick={() => void settingsQuery.refetch()} className="font-semibold underline">Retry</button>
        </div>
      )}
      <div className="max-w-2xl lg:max-w-5xl mx-auto px-4 pt-4 pb-28">
        {/* Intro */}
        <div className="rounded-2xl border border-gray-200 bg-white p-4 flex items-start gap-3">
          <span className="w-10 h-10 rounded-xl bg-brand-buyer/10 grid place-items-center shrink-0">
            <Share2 className="w-5 h-5 text-brand-buyer" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-gray-900">Connect your social profiles</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Sellers you write to in a chat see these links on your buyer card.{" "}
              {!ready && !settingsQuery.isError
                ? "Loading your saved links…"
                : connectedCount > 0
                ? `${connectedCount} of ${CHANNELS.length} added.`
                : "All fields are optional."}
            </p>
          </div>
        </div>

        {/* Channels */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {CHANNELS.map(({ key, label, hint, icon: Icon, color, tint, placeholder }) => {
            const value = (draft[key] || "").trim();
            // "Added" only for something that will save as this channel's link (buyer check, 2026-12-22: any text got it).
            const filled = value.length > 0 && savedLink(key, value) !== null;
            return (
              <div
                key={key}
                className="rounded-2xl border border-gray-200 bg-white p-4 transition-colors hover:border-gray-300 focus-within:border-brand-buyer/60"
              >
                <div className="flex items-center gap-2.5 mb-2.5">
                  <span className={`w-9 h-9 rounded-xl grid place-items-center shrink-0 ${tint}`}>
                    <Icon className={`w-[18px] h-[18px] ${color}`} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-gray-900 leading-tight truncate">{label}</p>
                    <p className="text-[11px] text-gray-400 truncate">{hint}</p>
                  </div>
                  {filled && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-green-50 text-green-600 text-[10px] font-bold px-2 py-0.5 shrink-0">
                      <Check className="w-3 h-3" /> Added
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    className={inputCls}
                    value={draft[key]}
                    disabled={!ready}
                    onChange={(e) => set(key, e.target.value)}
                    placeholder={placeholder}
                    aria-label={label}
                  />
                  {filled && (
                    <a
                      href={normalizeUrl(value)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${label} in a new tab`}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-brand-buyer transition-colors"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Action bar */}
        <div className="mt-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <p className="text-xs text-gray-500">
            {connectedCount === 0
              ? "No links added yet."
              : `${connectedCount} link${connectedCount > 1 ? "s" : ""} ready to save.`}
          </p>
          <button
            onClick={onSave}
            disabled={saving || settingsUnknown || !ready}
            className="w-full sm:w-auto sm:min-w-[220px] py-3 px-6 rounded-xl bg-brand-buyer hover:bg-brand-buyer/90 text-white text-sm font-bold transition-colors active:scale-[0.99] disabled:opacity-60"
          >
            {saving ? "Saving…" : "Update Social Links"}
          </button>
        </div>
      </div>
      <MobileBottomNav />
    </div>
  );
};

export default ProfileSocialLinks;
