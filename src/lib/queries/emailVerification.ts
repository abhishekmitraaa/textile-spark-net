import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { getLang } from "@/lib/i18n";

// ─────────────────────────────────────────────────────────────
// Email verification by code (Mitra, 2026-12-21; documentation/email-verification-design-2026-12-21.md).
//
// The database decides everything: whether the switch is on for this account, whether Cosora can send email at all,
// and which of the account's addresses are verified (a code, or its confirmed Google or email sign-in). The browser
// asks once per page (my_email_verification) and compares the typed address with that list. Sending goes through the
// email-verify edge function; the code itself never reaches the browser. Verifying never blocks a form.
// ─────────────────────────────────────────────────────────────

/** The form an address is compared and stored in: trimmed, lower-case. */
export function normaliseEmail(s: string | null | undefined): string {
  return (s ?? "").trim().toLowerCase();
}

/** The shape the database accepts (issue_email_code checks it again): a plain address, no display name or list. */
export function looksLikeEmail(s: string): boolean {
  const e = normaliseEmail(s);
  return e.length <= 254 && /^[a-z0-9._%+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(e) && !e.endsWith(".invalid");
}

interface VerificationState {
  switch_on: boolean;
  email_live: boolean;
  verified: string[];
}

export const emailVerificationKey = (userId: string | undefined) => ["email_verification", userId] as const;

async function fetchVerification(): Promise<VerificationState> {
  const { data, error } = await supabase.rpc("my_email_verification" as never);
  if (error) {
    // Before the migration the function doesn't exist: the feature reads off.
    if ((error as { code?: string }).code === "PGRST202") return { switch_on: false, email_live: false, verified: [] };
    throw error;
  }
  const d = (data ?? {}) as Partial<VerificationState>;
  return { switch_on: Boolean(d.switch_on), email_live: Boolean(d.email_live), verified: Array.isArray(d.verified) ? d.verified : [] };
}

export interface EmailVerification {
  /** The account's answer has loaded. */
  ready: boolean;
  /** Show the Verify button: the switch is on for this account and Cosora can send email. */
  on: boolean;
  isVerified: (email: string) => boolean;
  refresh: () => Promise<unknown>;
}

export function useEmailVerification(): EmailVerification {
  const { user } = useAuth();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: emailVerificationKey(user?.id),
    queryFn: fetchVerification,
    enabled: Boolean(user),
    staleTime: 60_000,
  });
  const verified = new Set(q.data?.verified ?? []);
  return {
    ready: q.isSuccess,
    on: Boolean(q.data?.switch_on && q.data?.email_live),
    isVerified: (email) => verified.has(normaliseEmail(email)),
    refresh: () => qc.invalidateQueries({ queryKey: emailVerificationKey(user?.id) }),
  };
}

export type SendStatus =
  | "sent" | "not_configured" | "send_failed" | "switch_off" | "invalid_email" | "deleted" | "already_verified"
  | "rate_limited" | "too_many_codes" | "address_limit" | "error";

export interface SendResult {
  status: SendStatus;
  expires_at?: string;
  resend_after?: number;
  retry_after?: number;
}

export async function sendEmailCode(email: string): Promise<SendResult> {
  const { data, error } = await supabase.functions.invoke("email-verify", {
    body: { action: "send", email: normaliseEmail(email), lang: getLang() },
  });
  if (error) throw error;
  return (data ?? { status: "error" }) as SendResult;
}

export type ConfirmStatus = "verified" | "no_code" | "expired" | "locked" | "invalid" | "switch_off";

export interface ConfirmResult {
  status: ConfirmStatus;
  attempts_left?: number;
}

export async function confirmEmailCode(email: string, code: string): Promise<ConfirmResult> {
  const { data, error } = await supabase.rpc("confirm_email_code" as never, { p_email: normaliseEmail(email), p_code: code } as never);
  if (error) throw error;
  return data as unknown as ConfirmResult;
}
