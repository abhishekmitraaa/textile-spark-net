import { useState, useEffect, useRef } from "react";
import { useNavigate, useLocation, Navigate } from "react-router-dom";
import { m as motion } from "framer-motion";
import { AlertCircle, Loader2, MessageSquareOff } from "lucide-react";
import { toast } from "@/lib/toast";
import { useUserRole } from "@/contexts/UserRoleContext";
import { cn } from "@/lib/utils";
import CosoraLogo from "@/components/CosoraLogo";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { useAuth } from "@/contexts/AuthContext";
import { errorMessage } from "@/lib/errorMessage";
import { clearAuthStart, finishAuthFlow } from "@/lib/authHistory";
import { applyPendingSignupProfile } from "@/lib/queries/signupProfile";
import { maskPhone } from "@/lib/auth/phone";
import { sendOtp, verifyOtp, OTP_LENGTH, type SendOtpResult } from "@/lib/auth/otp";

// ─────────────────────────────────────────────────────────────
// Step 2 of mobile + OTP sign-in / signup: enter the code.
//
// Restored from the pre-email OtpVerify.tsx (same layout: masked number,
// "Not You?", expiry timer, Previous/Next bar lifted above the keyboard). What
// changed is everything that used to be fake:
//   - the old screen accepted ANY six digits and navigated with no session;
//     now the code goes through verifyOtp() in src/lib/auth/otp.ts, and only a
//     real Supabase session moves you on;
//   - it always said "You will receive an OTP", even though nothing was ever
//     sent. Now it shows that line and the expiry timer only when the server
//     accepted the send. Otherwise it says SMS delivery is not live.
//   - with no navigation state it fell back to a hardcoded number; now it goes
//     back to sign-in.
// ─────────────────────────────────────────────────────────────

export interface OtpVerifyState {
  /** National digits as typed, for display. */
  phone: string;
  countryCode: string;
  /** E.164, what the seam is called with. */
  e164: string;
  /** What the send on the previous screen actually did. */
  delivery: SendOtpResult;
  /** Present when this came from Register.tsx: the account being created. */
  signup?: { role: "buyer" | "seller"; data: Record<string, string> };
}

const RESEND_SECONDS = 57;

// Height of the on-screen keyboard (number pad), via the VisualViewport API.
// Lets us lift a fixed bottom action bar above the keyboard so it stays
// visible/tappable while the user is entering the OTP.
function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const kb = window.innerHeight - vv.height - vv.offsetTop;
      setInset(kb > 24 ? kb : 0); // ignore tiny deltas (URL bar, etc.)
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}

const OtpVerify = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { setRole } = useUserRole();
  const state = location.state as OtpVerifyState | null;

  const [delivery, setDelivery] = useState<SendOtpResult | null>(state?.delivery ?? null);
  const [otp, setOtp] = useState("");
  const [timer, setTimer] = useState(state?.delivery.status === "sent" ? RESEND_SECONDS : 0);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Signed in, but the profile couldn't be read even after retrying: where to go isn't known, so ask (audit item 6).
  const [landingFailed, setLandingFailed] = useState<string | null>(null);
  const { signOut, session, profile: signedInProfile, loading, awaitProfile, chooseRole } = useAuth();
  // Already signed in when this screen opens (back into it after signing in): go to the account's place, once.
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current || loading) return;
    if (!session) { arrived.current = true; return; }
    if (!signedInProfile) return;
    arrived.current = true;
    const home = signedInProfile.active_role === "seller" ? "/seller-home" : "/home/new-arrivals";
    navigate(signedInProfile.onboarded ? home : "/auth/role-selection", { replace: true });
  }, [loading, session, signedInProfile, navigate]);
  const keyboardInset = useKeyboardInset();

  useEffect(() => {
    if (timer <= 0) return;
    const id = setInterval(() => setTimer(t => Math.max(t - 1, 0)), 1000);
    return () => clearInterval(id);
  }, [timer]);

  // Arrived without a number (typed the URL, or reloaded and lost the state):
  // there is nothing to verify, so go back and ask for it.
  if (!state?.e164 || !delivery) return <Navigate to="/auth/login" replace />;

  const sent = delivery.status === "sent";
  const isComplete = otp.length === OTP_LENGTH;

  const handleResend = async () => {
    if (resending) return;
    setResending(true);
    setError(null);
    const next = await sendOtp(state.e164, { signupData: state.signup?.data });
    setResending(false);
    setDelivery(next);
    setOtp("");
    if (next.status === "sent") {
      setTimer(RESEND_SECONDS);
      toast.success("A new code is on its way");
    } else if (next.status === "error") {
      setError(next.message);
    }
    // not_live: the notice below already says it, and no toast claims otherwise.
  };

  const handleNext = async () => {
    if (!isComplete || verifying) return;
    setVerifying(true);
    setError(null);

    const result = await verifyOtp(state.e164, otp, {
      delivery: delivery.status,
      signupData: state.signup?.data,
    });
    if (result.status !== "verified") {
      setVerifying(false);
      setError(result.message);
      return;
    }

    // A real session exists now. Finish what signup captured (brand name).
    // It is idempotent and never throws, so the same call serves returning
    // users as well.
    await applyPendingSignupProfile(result.user);

    await land(result.user.id);
  };

  // Route by the profile row, as every other sign-in path does. A read that fails (after its retries) used to count
  // as "no profile" and sent a returning buyer to role selection; now it stops here with Retry, and the side is set
  // only once the profile is known.
  const land = async (uid: string) => {
    setVerifying(true);
    setLandingFailed(null);
    // The profile the sign-in itself is loading, not a second read of it (review L-64).
    const profile = await awaitProfile(uid);
    if (!profile) {
      setVerifying(false);
      setLandingFailed(uid);
      return;
    }

    let activeRole: "buyer" | "seller" = profile.active_role === "seller" ? "seller" : "buyer";
    // An account that hadn't finished signing up keeps the role picked on Register this time (review L-63):
    // handle_new_user() applies the signup role only when the account is created, so its old role used to win.
    // A finished account (a submitted seller registration counts) keeps its own.
    if (!profile.onboarded && state.signup && state.signup.role !== activeRole) {
      try {
        await chooseRole(state.signup.role, uid);
        activeRole = state.signup.role;
      } catch (e) {
        toast.error("Couldn't save your role", { description: errorMessage(e) });
      }
    }
    setVerifying(false);
    setRole(activeRole);

    if (!profile.onboarded) {
      // The next step replaces this screen, so back never returns to the code. From Register the role is already
      // chosen (handle_new_user applied it from the signup metadata): a buyer goes on to Sub-role (D4; it used to go
      // straight to Home, past the steps), a seller to the registration. From Login a new number picks its role first.
      if (state.signup && activeRole === "seller") {
        // The seller registration keeps its own history (Onboarding.tsx); no rewind is waiting for it.
        clearAuthStart();
        navigate("/onboarding", { replace: true });
      } else if (state.signup) navigate("/auth/sub-role", { replace: true });
      else navigate("/auth/role-selection", { replace: true });
      return;
    }
    // A returning account: back to where sign-in started, replaced by Home (audit item 8).
    await finishAuthFlow(navigate, activeRole === "seller" ? "/seller-home" : "/home/new-arrivals");
  };

  const back = state.signup ? "/register" : "/auth/login";

  return (
    <main className="min-h-screen bg-white flex flex-col px-6 pt-10 pb-28">
      {/* COSORA wordmark */}
      <div className="flex justify-center mb-10">
        <CosoraLogo height={30} />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="flex-1 flex flex-col items-center max-w-sm mx-auto w-full text-center"
      >
        <h1 className="sr-only">Enter your sign-in code</h1>
        {sent ? (
          <p className="text-sm text-gray-600 leading-relaxed">
            You will receive an OTP (One Time Password) on your mobile number
          </p>
        ) : (
          <p className="text-sm text-gray-600 leading-relaxed">Enter the OTP (One Time Password) for</p>
        )}
        <div className="flex items-center justify-center gap-2 mt-2 mb-6">
          <span className="text-sm font-bold text-gray-900">{maskPhone(state.phone, state.countryCode)}</span>
          <button onClick={() => navigate(back, { replace: true })} className="text-sm font-semibold text-brand-buyer-deep hover:underline">
            Not You?
          </button>
        </div>

        {/* Delivery is not live: say so, before anyone waits for an SMS. */}
        {delivery.status === "not_live" && (
          <div
            data-testid="otp-delivery-not-live"
            className="mb-6 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-left"
          >
            <MessageSquareOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <p className="text-xs text-gray-700">
              <span className="font-semibold">No code was sent.</span> {delivery.message}
            </p>
          </div>
        )}
        {/* Dummy OTP: nothing was sent and any 6 digits sign in. Say exactly that. */}
        {delivery.status === "test_mode" && (
          <div
            data-testid="otp-test-mode"
            className="mb-6 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-left"
          >
            <MessageSquareOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <p className="text-xs text-gray-700">
              <span className="font-semibold">Test mode.</span> {delivery.message}
            </p>
          </div>
        )}
        {delivery.status === "error" && !error && (
          <div className="mb-6 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-left">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
            <p className="text-xs text-gray-700">We couldn't send a code: {delivery.message}</p>
          </div>
        )}

        {/* OTP boxes */}
        <InputOTP
          maxLength={OTP_LENGTH}
          value={otp}
          onChange={(v) => { setOtp(v.replace(/\D/g, "")); setError(null); }}
          inputMode="numeric"
          autoFocus
          containerClassName="justify-center mb-4"
          aria-label="One-time code"
        >
          <InputOTPGroup className="gap-2">
            {Array.from({ length: OTP_LENGTH }).map((_, i) => (
              <InputOTPSlot
                key={i}
                index={i}
                className={cn(
                  // Whole boxes: only some of their sides were drawn (buyer check, 2026-12-22).
                  "h-12 w-10 rounded-lg border-2 text-lg font-bold first:rounded-l-lg first:border-l-2 last:rounded-r-lg",
                  otp[i] ? "border-brand-buyer-deep text-gray-900" : "border-gray-300 text-gray-400",
                )}
              />
            ))}
          </InputOTPGroup>
        </InputOTP>

        {landingFailed && (
          <div className="mb-3 w-full rounded-lg border border-red-200 bg-red-50 p-3 text-left" role="alert">
            <p className="text-sm font-semibold text-gray-900">We couldn't load your account</p>
            <p className="mt-0.5 text-xs text-gray-600">You're signed in. Check your connection and try again.</p>
            <div className="mt-2.5 flex gap-2">
              <button type="button" onClick={() => void land(landingFailed)} disabled={verifying}
                className="px-4 py-2 rounded-lg bg-brand-buyer-deep text-white text-xs font-bold disabled:opacity-60">
                Retry
              </button>
              <button type="button" onClick={async () => { await signOut(); setLandingFailed(null); navigate("/auth/login", { replace: true }); }}
                className="px-4 py-2 rounded-lg border border-gray-300 text-xs font-semibold text-gray-700">
                Sign out
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="mb-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-left">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
            <p className="text-xs text-gray-700">{error}</p>
          </div>
        )}

        {/* Timer: only a code that was really sent can expire. In test mode
            there is nothing to resend. */}
        {delivery.status !== "test_mode" && <p className="text-xs text-gray-400 mb-1">
          {sent && timer > 0
            ? <>The OTP will expire in <span className="font-semibold text-gray-600">{timer} seconds</span></>
            : (
              <button onClick={handleResend} disabled={resending} className="font-semibold text-brand-buyer-deep hover:underline disabled:opacity-60">
                {resending ? "Sending…" : sent ? "Resend OTP" : "Try sending the code again"}
              </button>
            )}
        </p>}
      </motion.div>

      {/* Bottom nav buttons — pinned, and lifted above the keyboard when it opens */}
      <div
        data-testid="otp-action-bar"
        className="fixed left-0 right-0 bottom-0 z-30 bg-white/95 backdrop-blur border-t border-gray-100 px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] transition-[transform] duration-150 ease-out"
        style={{ transform: keyboardInset ? `translateY(-${keyboardInset}px)` : undefined }}
      >
        <div className="flex gap-3 max-w-sm mx-auto w-full">
          <button
            onClick={() => navigate(back, { replace: true })}
            className="flex-1 py-3.5 bg-gray-100 text-gray-600 text-sm font-bold rounded-xl hover:bg-gray-200 transition-colors"
          >
            Previous
          </button>
          <button
            onClick={handleNext}
            disabled={!isComplete || verifying}
            className="flex-1 py-3.5 bg-brand-buyer-deep hover:bg-brand-buyer-deeper disabled:bg-gray-200 disabled:text-gray-400 text-white text-sm font-bold rounded-xl transition-colors flex items-center justify-center gap-2"
          >
            {verifying && <Loader2 className="h-4 w-4 animate-spin" />}
            {verifying ? "Verifying…" : "Next"}
          </button>
        </div>
      </div>
    </main>
  );
};

export default OtpVerify;
