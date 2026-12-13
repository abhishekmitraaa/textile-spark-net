import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

// ─────────────────────────────────────────────────────────────
// A seller registration left part-way (Mitra, 2026-12-13; documentation/registration-resume-plan-2026-12-13.md).
//
// The typed answers are kept on the account (public.seller_registration_drafts, the owner's row only), so the seller
// continues on any device. Files never are: documents and photos are uploaded only at Submit. The database deletes the
// draft when the seller becomes registered, when the account is deleted, and after 180 days untouched.
// ─────────────────────────────────────────────────────────────

export type DraftAnswers = Record<string, unknown>;

export interface RegistrationDraft {
  step: number;
  answers: DraftAnswers;
  updatedAt: string;
}

const TABLE = "seller_registration_drafts" as never;

export async function fetchRegistrationDraft(accountId: string): Promise<RegistrationDraft | null> {
  const { data, error } = await supabase
    .from(TABLE)
    .select("step, answers, updated_at")
    .eq("vendor_id" as never, accountId as never)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as { step: number; answers: DraftAnswers | null; updated_at: string };
  return { step: Number(row.step) || 1, answers: row.answers ?? {}, updatedAt: row.updated_at };
}

export async function saveRegistrationDraft(accountId: string, step: number, answers: DraftAnswers): Promise<void> {
  const { error } = await supabase
    .from(TABLE)
    .upsert({ vendor_id: accountId, step: Math.min(9, Math.max(1, Math.round(step))), answers } as never, { onConflict: "vendor_id" });
  if (error) throw error;
}

export async function deleteRegistrationDraft(accountId: string): Promise<void> {
  const { error } = await supabase.from(TABLE).delete().eq("vendor_id" as never, accountId as never);
  if (error) throw error;
}

export function useRegistrationDraft(accountId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ["registration_draft", accountId],
    queryFn: () => fetchRegistrationDraft(accountId as string),
    enabled: Boolean(accountId) && enabled,
    staleTime: 0,
  });
}

/** The registration's steps, in words, for "Continue your registration" (Onboarding.tsx's order). */
export const REGISTRATION_STEP_NAMES = [
  "Getting started", "Business details", "Business address", "Owner details", "Business type and categories",
  "Business photos", "Business documents", "First product", "Supplier Agreement",
] as const;
