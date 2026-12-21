import { Link } from "react-router-dom";
import { MailWarning } from "lucide-react";
import { useEmailVerification } from "@/lib/queries/emailVerification";

/**
 * Seller Home's reminder for a business email that isn't verified (email verification, Mitra 2026-12-21, option B).
 * While the switch is on, Cosora emails only verified addresses, so an unverified business email gets nothing from
 * Cosora. Nothing is blocked by it. It opens the Contact Details sheet, where the email has its Verify button.
 */
export function EmailUnverifiedAlert({ ownerEmail }: { ownerEmail: string | null | undefined }) {
  const v = useEmailVerification();
  const email = (ownerEmail ?? "").trim();
  if (!v.ready || !v.on || !email || v.isVerified(email)) return null;
  return (
    <div role="status" data-testid="email-unverified"
      className="flex flex-col gap-3 rounded-2xl border border-brand-vendor/25 bg-brand-vendor/[0.05] p-4 sm:flex-row sm:items-center lg:p-5">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-vendor/10">
        <MailWarning className="h-5 w-5 text-brand-vendor" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-foreground">Verify your email to get emails from Cosora</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Cosora only emails verified addresses. Tap Verify email to get a 6-digit code at{" "}
          <span data-no-translate className="font-medium break-words">{email}</span>
        </p>
      </div>
      <Link to="/business-profile?focus=contact"
        className="inline-flex h-10 shrink-0 items-center justify-center rounded-full bg-brand-vendor px-4 text-sm font-semibold text-white hover:bg-brand-vendor-deep">
        Verify email
      </Link>
    </div>
  );
}
