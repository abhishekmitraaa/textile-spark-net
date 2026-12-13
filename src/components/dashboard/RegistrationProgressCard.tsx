import { Link } from "react-router-dom";
import { ArrowRight, Check, ClipboardList, Loader2, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { REGISTRATION_STEP_NAMES, useRegistrationDraft } from "@/lib/queries/registrationDraft";
import { cn } from "@/lib/utils";

/**
 * Seller Home before the registration is submitted (Mitra, 2026-12-13): no dashboard yet, only the registration, with
 * how far the seller got when they left it part-way (public.seller_registration_drafts). Continue opens the form where
 * they left off; files aren't kept, so it says so.
 */
export function RegistrationProgressCard({ accountId }: { accountId: string }) {
  const { data: draft, isPending } = useRegistrationDraft(accountId);
  if (isPending) {
    return (
      <div className="flex justify-center py-16" role="status" aria-label="Loading">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const step = draft ? Math.min(Math.max(draft.step, 1), REGISTRATION_STEP_NAMES.length) : 0;
  const saved = draft ? new Date(draft.updatedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : null;

  return (
    <div className="mx-auto max-w-xl py-8" data-testid="registration-progress">
      <div className="rounded-2xl border border-brand-vendor/20 bg-white p-5 shadow-sm sm:p-7">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-vendor/10">
            {draft ? <ClipboardList className="h-5 w-5 text-brand-vendor" /> : <Store className="h-5 w-5 text-brand-vendor" />}
          </span>
          <div className="min-w-0">
            <h1 className="text-lg font-semibold text-foreground">
              {draft ? "Continue your registration" : "Start selling on Cosora"}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {draft
                ? "Your dashboard opens once you submit your registration. Your answers are kept; attach your photos and documents again."
                : "Register your business to list products, get buyer requirements and send quotes. Your dashboard opens once you submit."}
            </p>
            {saved && <p className="mt-1 text-xs text-muted-foreground">Last saved {saved}</p>}
          </div>
        </div>

        {draft && (
          <ol className="mt-5 space-y-2" aria-label="Registration steps">
            {REGISTRATION_STEP_NAMES.slice(1).map((name, i) => {
              const n = i + 2;
              const done = n < step;
              const here = n === step;
              return (
                <li key={n} className="flex items-center gap-2.5 text-sm">
                  <span className={cn(
                    "flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
                    done ? "bg-brand-vendor text-white" : here ? "border-2 border-brand-vendor text-brand-vendor" : "border border-gray-300 text-gray-400",
                  )}>
                    {done ? <Check className="h-3 w-3" strokeWidth={3} /> : n - 1}
                  </span>
                  <span className={cn(done ? "text-gray-500" : here ? "font-semibold text-foreground" : "text-gray-500")}>{name}</span>
                </li>
              );
            })}
          </ol>
        )}

        <Button asChild className="mt-6 h-11 w-full rounded-xl bg-brand-vendor text-white hover:bg-brand-vendor-deep sm:w-auto sm:px-8">
          <Link to="/onboarding" data-testid="registration-continue">
            {draft ? "Continue registration" : "Register as a seller"} <ArrowRight className="ml-1 h-4 w-4" />
          </Link>
        </Button>
      </div>
    </div>
  );
}
