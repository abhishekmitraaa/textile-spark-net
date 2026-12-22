import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { m as motion, AnimatePresence } from "framer-motion";
import { Globe, ChevronDown, X, Loader2, AlertCircle } from "lucide-react";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import CosoraLogo from "@/components/CosoraLogo";
import { useAuth } from "@/contexts/AuthContext";
import { Link } from "react-router-dom";
import { useLang, LANG_OPTIONS, type Lang } from "@/lib/i18n";
import { chooseLang } from "@/lib/languagePreference";
import { COUNTRY_CODES, cleanPhoneDigits, isCompletePhone, toE164, type CountryCode } from "@/lib/auth/phone";
import { sendOtp } from "@/lib/auth/otp";
import type { OtpVerifyState } from "@/pages/OtpVerify";
import { historyIndex, markAuthStart, takeAuthLanding } from "@/lib/authHistory";
import { useBackCloses } from "@/hooks/useBackCloses";

// ─────────────────────────────────────────────────────────────
// DATA
// ─────────────────────────────────────────────────────────────

// Only the languages that actually have dictionaries. This list used to name
// all 15 from the product spec, but 13 of them had no translations at all, so
// choosing one silently did nothing — the single biggest reason the language
// feature read as broken. Sourced from i18n.ts so it can never drift again.
const LANGUAGES = LANG_OPTIONS;


// ─────────────────────────────────────────────────────────────
// LANGUAGE SELECTOR MODAL
// ─────────────────────────────────────────────────────────────

function LanguageModal({
  isOpen, onClose, selected, onSelect,
}: { isOpen: boolean; onClose: () => void; selected: Lang; onSelect: (l: Lang) => void }) {
  useBackCloses(isOpen, onClose);
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50"
          onClick={onClose}
        >
          <motion.div
            initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }}
            onClick={e => e.stopPropagation()}
            role="dialog" aria-modal="true"
            className="w-full max-w-md bg-white rounded-t-2xl sm:rounded-2xl max-h-[70vh] flex flex-col"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
              <h3 className="text-base font-bold text-gray-900">Language</h3>
              <button onClick={onClose} aria-label="Close" className="-m-2 p-2"><X className="w-5 h-5 text-gray-400" /></button>
            </div>
            <div className="overflow-y-auto py-2">
              {LANGUAGES.map(lang => (
                <button
                  key={lang.code}
                  onClick={() => { onSelect(lang.code); onClose(); }}
                  className="w-full flex items-center justify-between px-5 py-3 hover:bg-gray-50 transition-colors text-left"
                >
                  {/* Language names stay as written, in every UI language. */}
                  <span data-no-translate className={cn("text-sm", selected === lang.code ? "text-brand-buyer-deep font-semibold" : "text-gray-700")}>
                    {lang.label}
                    {lang.native !== lang.label && <span className="ml-2 text-gray-400">{lang.native}</span>}
                  </span>
                  {selected === lang.code && <span className="text-brand-buyer-deep">✓</span>}
                </button>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ─────────────────────────────────────────────────────────────
// COUNTRY CODE MODAL
// ─────────────────────────────────────────────────────────────

function CountryModal({
  isOpen, onClose, onSelect,
}: { isOpen: boolean; onClose: () => void; onSelect: (c: CountryCode) => void }) {
  useBackCloses(isOpen, onClose);
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50"
          onClick={onClose}
        >
          <motion.div
            initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }}
            onClick={e => e.stopPropagation()}
            role="dialog" aria-modal="true"
            className="w-full max-w-md bg-white rounded-t-2xl sm:rounded-2xl max-h-[70vh] flex flex-col"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
              <h3 className="text-base font-bold text-gray-900">Country</h3>
              <button onClick={onClose} aria-label="Close" className="-m-2 p-2"><X className="w-5 h-5 text-gray-400" /></button>
            </div>
            <div className="overflow-y-auto py-2">
              {COUNTRY_CODES.map((c, i) => (
                <button
                  key={c.name + i}
                  onClick={() => { onSelect(c); onClose(); }}
                  className="w-full flex items-center gap-3 px-5 py-3 hover:bg-gray-50 transition-colors text-left"
                >
                  <span className="text-sm text-gray-700 flex-1">{c.name}</span>
                  <span className="text-sm text-gray-400">({c.code})</span>
                </button>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ─────────────────────────────────────────────────────────────
// MAIN PAGE
// ─────────────────────────────────────────────────────────────

const Login = () => {
  const navigate = useNavigate();
  const { signInWithGoogle, session, profile, loading } = useAuth();
  // The history entry this sign-in started on: finishing it goes back here (lib/authHistory.ts, audit item 8).
  const startIdx = useRef(historyIndex());
  // Already signed in (a bookmark, or back into this page): go to the account's place instead, once, on arrival.
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current) return;
    // A sign-in or sign-up that just finished went back to this entry: finish its landing (lib/authHistory.ts).
    const landing = takeAuthLanding();
    if (landing) { arrived.current = true; navigate(landing, { replace: true }); return; }
    if (loading) return;
    if (!session) { arrived.current = true; return; }
    if (!profile) return;
    arrived.current = true;
    const home = profile.active_role === "seller" ? "/seller-home" : "/home/new-arrivals";
    navigate(profile.onboarded ? home : "/auth/role-selection", { replace: true });
  }, [loading, session, profile, navigate]);
  const lang = useLang();
  const [googleLoading, setGoogleLoading] = useState(false);
  // Selecting a language here switches the whole app. Signed out, it is
  // remembered for this tab and saved to the account at sign-in
  // (languagePreference.ts).
  const handleSelectLang = (l: Lang) => { void chooseLang(l); };
  const [langModalOpen, setLangModalOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [selectedCountry, setSelectedCountry] = useState(COUNTRY_CODES[0]);
  const [countryModalOpen, setCountryModalOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhone(cleanPhoneDigits(e.target.value, selectedCountry));
    setError(null);
  };

  const handleGoogle = async () => {
    setGoogleLoading(true);
    try {
      // Redirects to Google; the session is picked up automatically on return.
      await signInWithGoogle();
    } catch (err) {
      setGoogleLoading(false);
      toast.error("Google sign-in unavailable", {
        description: err instanceof Error ? err.message : "Enable the Google provider in Supabase Auth settings.",
      });
    }
  };

  /**
   * Mobile number + OTP is the primary sign-in, and also how a new number
   * becomes an account (the code screen routes a first-time number to role
   * selection).
   *
   * The original version of this handler was a `setTimeout(400)` that checked
   * the number against a hardcoded Set, "signed in" with no session, or sent
   * you to a code screen that accepted any six digits. Now the send goes
   * through the one OTP seam (src/lib/auth/otp.ts), and the code screen is told
   * what the send actually did. While SMS delivery is not live, that screen
   * says no code was sent. Nobody is locked out: Google and guest browsing stay
   * below.
   */
  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCompletePhone(phone, selectedCountry) || sending) return;
    setSending(true);
    setError(null);

    const e164 = toE164(selectedCountry.code, phone);
    const delivery = await sendOtp(e164);
    setSending(false);

    // A plain failure (bad number, rate limit) stays on this screen. "sent",
    // "test_mode" (the dummy OTP) and "not_live" continue: the code screen
    // tells them apart honestly.
    if (delivery.status === "error") { setError(delivery.message); return; }

    const state: OtpVerifyState = { phone, countryCode: selectedCountry.code, e164, delivery };
    markAuthStart(startIdx.current);
    navigate("/auth/otp-verify", { state });
  };

  return (
    <div className="min-h-screen bg-white flex flex-col">
      {/* ── Top bar: language selector ── */}
      <div className="flex justify-end px-4 pt-4">
        <button
          onClick={() => setLangModalOpen(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-200 rounded-full text-xs font-medium text-gray-600 hover:bg-gray-50 transition-colors"
        >
          <Globe className="w-3.5 h-3.5" />
          <span data-no-translate>{LANG_OPTIONS.find((l) => l.code === lang)?.native ?? "English"}</span>
          <ChevronDown className="w-3 h-3 text-gray-400" />
        </button>
      </div>

      {/* ── Main content ── */}
      <main className="flex-1 flex items-center justify-center px-6 py-8">
        <h1 className="sr-only">Sign in to Cosora</h1>
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="w-full max-w-sm"
        >
          {/* COSORA wordmark */}
          <div className="flex justify-center mb-12">
            <CosoraLogo height={38} />
          </div>

          <form onSubmit={handleSendCode} className="space-y-4">
            {/* Phone input row */}
            <div className="flex items-center gap-2 border border-gray-300 rounded-xl px-2 py-1 focus-within:border-brand-buyer-deep transition-colors">
              <button
                type="button"
                onClick={() => setCountryModalOpen(true)}
                aria-label={`Country code ${selectedCountry.code}, ${selectedCountry.name}. Change`}
                className="flex items-center gap-1 px-2 py-2.5 shrink-0 border-r border-gray-200"
              >
                {/* No flag emoji: Windows shows its two letters ("IN") instead of a flag. */}
                <span className="text-sm text-gray-700">{selectedCountry.code}</span>
                <ChevronDown className="w-3 h-3 text-gray-400" />
              </button>
              <input
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder="Phone Number"
                aria-label="Phone Number"
                value={phone}
                onChange={handlePhoneChange}
                autoFocus
                className="flex-1 py-2.5 text-sm text-gray-900 placeholder-gray-400 focus:outline-none bg-transparent"
              />
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
                <p className="text-xs text-gray-700">{error}</p>
              </div>
            )}

            {/* Send Code button */}
            <button
              type="submit"
              disabled={!isCompletePhone(phone, selectedCountry) || sending}
              className="w-full py-3.5 bg-brand-buyer-deep hover:bg-brand-buyer-deeper disabled:bg-gray-200 disabled:text-gray-400 text-white text-sm font-bold rounded-xl transition-colors flex items-center justify-center gap-2"
            >
              {sending && <Loader2 className="h-4 w-4 animate-spin" />}
              {sending ? "Sending…" : "Send Code"}
            </button>
          </form>

          {/* Divider */}
          <div className="flex items-center gap-3 my-5">
            <div className="flex-1 h-px bg-gray-200" />
            <span className="text-xs text-gray-400">Or continue with</span>
            <div className="flex-1 h-px bg-gray-200" />
          </div>

          {/* Google */}
          <button
            type="button"
            onClick={handleGoogle}
            disabled={googleLoading}
            className="w-full flex items-center justify-center gap-3 py-3 border border-gray-300 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60 transition-colors"
          >
            {googleLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : (
            <svg className="h-4 w-4" viewBox="0 0 24 24">
              <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
              <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
              <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
              <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
            </svg>
            )}
            {googleLoading ? "Connecting…" : "Google"}
          </button>

          <p className="mt-5 text-center text-sm text-gray-500">
            New to Cosora?{" "}
            <Link to="/register" state={{ authStartIdx: startIdx.current }} className="font-semibold text-brand-buyer-deep hover:underline">
              Create an account
            </Link>
          </p>

          {/* Explore as Guest */}
          <div className="text-center mt-3">
            <button
              onClick={() => navigate("/home/new-arrivals")}
              className="text-sm text-gray-500 hover:text-gray-700 transition-colors"
            >
              Explore as Guest
            </button>
          </div>
        </motion.div>
      </main>

      <LanguageModal
        isOpen={langModalOpen}
        onClose={() => setLangModalOpen(false)}
        selected={lang}
        onSelect={handleSelectLang}
      />
      <CountryModal
        isOpen={countryModalOpen}
        onClose={() => setCountryModalOpen(false)}
        onSelect={(c) => { setSelectedCountry(c); setPhone((p) => cleanPhoneDigits(p, c)); }}
      />
    </div>
  );
};

export default Login;