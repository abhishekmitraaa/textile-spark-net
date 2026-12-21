import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Loader2 } from "lucide-react";
import { toast } from "@/lib/toast";
import {
  confirmEmailCode, looksLikeEmail, normaliseEmail, sendEmailCode, useEmailVerification,
} from "@/lib/queries/emailVerification";

// ─────────────────────────────────────────────────────────────
// The Verify button beside an email field, and the code box right below it (Mitra, 2026-12-21: "a button on the right
// of that field as Verify, and when they click that, a field to fill the OTP should appear right below it").
//
// Wrap the page's own input:  <EmailVerify email={value}><input … /></EmailVerify>
// Pass the input alone (not its label or error line): the button takes the input's height.
//
// It never blocks the form: Next and Save work whatever it shows. With the switch off for the account, or while Cosora
// can't send email, it renders the input alone. Typing another address closes an open code box; a code is only ever
// confirmed for the address it was sent to.
// ─────────────────────────────────────────────────────────────

type Note =
  | { kind: "wrong"; left: number } | { kind: "expired" } | { kind: "locked" } | { kind: "stale" }
  | { kind: "wait"; seconds: number } | { kind: "today" } | { kind: "invalid" } | { kind: "send_failed" }
  | { kind: "check_failed" };

export function EmailVerify({ email, children }: { email: string; children: ReactNode }) {
  const v = useEmailVerification();
  const norm = normaliseEmail(email);
  const valid = looksLikeEmail(email);
  const verified = v.isVerified(email);

  const [pendingFor, setPendingFor] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [code, setCode] = useState("");
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const codeRef = useRef<HTMLInputElement | null>(null);

  // Another address: the open box belonged to the old one.
  useEffect(() => {
    if (pendingFor !== null && pendingFor !== norm) { setPendingFor(null); setCode(""); }
    setNote(null);
  }, [norm]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (pendingFor === null) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [pendingFor]);

  if (!v.on) return <>{children}</>;

  const open = pendingFor === norm && !verified;
  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));

  const send = async () => {
    if (!valid || sending) return;
    setSending(true);
    setNote(null);
    try {
      const r = await sendEmailCode(norm);
      if (r.status === "sent") {
        setPendingFor(norm);
        setCode("");
        setResendAt(Date.now() + (r.resend_after ?? 60) * 1000);
        setNow(Date.now());
        window.setTimeout(() => codeRef.current?.focus(), 50);
      } else if (r.status === "rate_limited") {
        const s = r.retry_after ?? 60;
        setResendAt(Date.now() + s * 1000);
        setNow(Date.now());
        setNote({ kind: "wait", seconds: s });
      } else if (r.status === "too_many_codes" || r.status === "address_limit") {
        setNote({ kind: "today" });
      } else if (r.status === "invalid_email") {
        setNote({ kind: "invalid" });
      } else if (r.status === "already_verified" || r.status === "switch_off") {
        await v.refresh();
      } else {
        setNote({ kind: "send_failed" });
      }
    } catch {
      setNote({ kind: "send_failed" });
    } finally {
      setSending(false);
    }
  };

  const confirm = async () => {
    if (code.length !== 6 || checking) return;
    setChecking(true);
    setNote(null);
    try {
      const r = await confirmEmailCode(norm, code);
      if (r.status === "verified") {
        await v.refresh();
        setPendingFor(null);
        setCode("");
        toast.success("Email verified");
      } else if (r.status === "invalid") {
        setNote({ kind: "wrong", left: r.attempts_left ?? 0 });
      } else if (r.status === "expired") {
        setNote({ kind: "expired" });
      } else if (r.status === "locked") {
        setNote({ kind: "locked" });
      } else if (r.status === "switch_off") {
        await v.refresh();
      } else {
        setNote({ kind: "stale" });
      }
    } catch {
      setNote({ kind: "check_failed" });
    } finally {
      setChecking(false);
    }
  };

  return (
    <div data-testid="email-verify">
      <div className="flex items-stretch gap-2">
        <div className="min-w-0 flex-1">{children}</div>
        {verified ? (
          <span data-testid="email-verified" className="inline-flex shrink-0 items-center gap-1 rounded-xl px-2 text-sm font-semibold text-brand-success">
            <Check className="h-4 w-4" aria-hidden /> Verified
          </span>
        ) : (
          <button
            type="button"
            onClick={send}
            disabled={!valid || sending || (open && wait > 0)}
            className="inline-flex min-w-[76px] shrink-0 items-center justify-center rounded-xl bg-brand-side px-3 text-sm font-semibold text-white hover:bg-brand-side-deep disabled:cursor-not-allowed disabled:opacity-50"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Sending" /> : "Verify"}
          </button>
        )}
      </div>

      {open && (
        <div role="group" aria-label="Verification code" className="mt-2 rounded-xl border border-brand-side/25 bg-brand-side/[0.04] p-3">
          <p className="text-xs text-gray-700">
            We've sent a 6-digit code to <span data-no-translate className="font-semibold break-all">{pendingFor}</span>
          </p>
          <div className="mt-2 flex items-stretch gap-2">
            <input
              ref={codeRef}
              inputMode="numeric"
              autoComplete="one-time-code"
              aria-label="6-digit code"
              placeholder="6-digit code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void confirm(); } }}
              className="min-w-0 flex-1 rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-base tracking-[0.3em] text-gray-900 placeholder:tracking-normal placeholder:text-gray-400 focus:border-brand-side focus:outline-none"
            />
            <button
              type="button"
              onClick={confirm}
              disabled={code.length !== 6 || checking}
              className="inline-flex min-w-[84px] shrink-0 items-center justify-center rounded-xl bg-brand-side px-3 text-sm font-semibold text-white hover:bg-brand-side-deep disabled:cursor-not-allowed disabled:opacity-50"
            >
              {checking ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Checking" /> : "Confirm"}
            </button>
          </div>
          {note && <NoteLine note={note} />}
          <p className="mt-2 text-xs text-gray-500">
            Didn't get it?{" "}
            {wait > 0 ? (
              <span>Resend in {Math.floor(wait / 60)}:{String(wait % 60).padStart(2, "0")}</span>
            ) : (
              <button type="button" onClick={send} disabled={sending} className="font-semibold text-brand-side underline disabled:opacity-50">
                Send a new code
              </button>
            )}
            {" · "}Check your Spam folder.
          </p>
        </div>
      )}
      {!open && note && <NoteLine note={note} />}
    </div>
  );
}

function NoteLine({ note }: { note: Note }) {
  return (
    <p role="alert" className="mt-1.5 text-xs font-medium text-red-600">
      {note.kind === "wrong" && (note.left === 1
        ? <>That code isn't right. 1 try left.</>
        : <>That code isn't right. Tries left: {note.left}</>)}
      {note.kind === "expired" && <>This code has expired. Send a new one.</>}
      {note.kind === "locked" && <>Too many wrong tries. Send a new code.</>}
      {note.kind === "stale" && <>This code is no longer valid. Send a new one.</>}
      {note.kind === "wait" && <>You can ask for a new code in {note.seconds} seconds.</>}
      {note.kind === "today" && <>You've asked for too many codes today. Try again tomorrow.</>}
      {note.kind === "invalid" && <>Enter a valid email address first.</>}
      {note.kind === "send_failed" && <>We couldn't send the code right now. Try again in a few minutes.</>}
      {note.kind === "check_failed" && <>We couldn't check the code. Try again.</>}
    </p>
  );
}
