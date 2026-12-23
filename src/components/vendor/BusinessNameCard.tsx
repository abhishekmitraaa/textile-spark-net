import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Clock, Pencil } from "lucide-react";
import { EditSheet, editFieldClass } from "@/components/vendor/EditSheet";
import { useBackCloses } from "@/hooks/useBackCloses";
import { errorMessage } from "@/lib/errorMessage";
import {
  brandNameRequestKey, requestBrandNameChange, useBrandNameRequest, withdrawBrandNameChange,
} from "@/lib/queries/brandNameRequest";
import { toast } from "@/lib/toast";

const NAME_MAX = 120;
/** A refusal stays on the page this long, or until the seller asks again. */
const REFUSAL_SHOWN_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * The Business Profile's name row (Mitra, 2026-12-23: a new name goes to Cosora for review, and the old one stays on
 * the platform until it's accepted). The page shows it to registered sellers only.
 */
export function BusinessNameCard({ accountId, name }: { accountId: string | undefined; name: string }) {
  const qc = useQueryClient();
  const { data: request, error, refetch } = useBrandNameRequest(accountId);
  const [editing, setEditing] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);

  const pending = request?.status === "pending";
  const refused = request?.status === "refused" && request.decidedAt !== null
    && Date.now() - Date.parse(request.decidedAt) < REFUSAL_SHOWN_MS;

  const withdraw = async () => {
    setWithdrawing(true);
    try {
      await withdrawBrandNameChange();
      await qc.invalidateQueries({ queryKey: brandNameRequestKey(accountId) });
    } catch (e) {
      toast.error("Couldn't withdraw the new name", { description: errorMessage(e) });
    } finally {
      setWithdrawing(false);
    }
  };

  return (
    <div data-testid="business-name-card">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-bold text-gray-900">Business name</h2>
        <button type="button" onClick={() => setEditing(true)} aria-label="Change business name"
          className="-my-1.5 -mr-2 flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-brand-vendor hover:bg-brand-vendor/10">
          Edit <Pencil className="h-3 w-3" />
        </button>
      </div>
      <p className="break-words text-sm text-gray-700" data-no-translate>{name}</p>

      {error && (
        <button type="button" onClick={() => void refetch()} className="mt-2 text-xs font-semibold text-red-600 underline">
          Couldn't check your name change. Try again
        </button>
      )}

      {pending && (
        <div className="mt-3 rounded-xl bg-brand-vendor/5 p-3" data-testid="business-name-pending">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-brand-vendor">
            <Clock className="h-3.5 w-3.5 shrink-0" /> <span>Waiting for Cosora's approval</span>
          </p>
          <p className="mt-1 break-words text-sm font-semibold text-gray-900" data-no-translate>{request.newName}</p>
          <div className="mt-1 flex items-end justify-between gap-3">
            <p className="text-xs text-gray-600">Buyers see your current name until it's approved.</p>
            <button type="button" onClick={() => void withdraw()} disabled={withdrawing}
              className="-my-1.5 shrink-0 rounded-lg px-2 py-1.5 text-xs font-semibold text-gray-700 underline disabled:opacity-50">
              Withdraw
            </button>
          </div>
        </div>
      )}

      {refused && (
        <div className="mt-3 rounded-xl bg-red-50 p-3" data-testid="business-name-refused">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-red-700">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> <span>Your new business name wasn't approved</span>
          </p>
          <p className="mt-1 break-words text-sm font-semibold text-gray-900" data-no-translate>{request.newName}</p>
          <p className="mt-1 break-words text-xs text-red-700" data-no-translate>{request.reason}</p>
        </div>
      )}

      {editing && (
        <ChangeNameSheet
          initial={pending ? request.newName : name}
          onClose={() => setEditing(false)}
          onSend={async (next) => {
            const saved = await requestBrandNameChange(next);
            qc.setQueryData(brandNameRequestKey(accountId), saved);
          }}
        />
      )}
    </div>
  );
}

function ChangeNameSheet({ initial, onClose, onSend }: {
  initial: string; onClose: () => void; onSend: (name: string) => Promise<void>;
}) {
  useBackCloses(true, onClose);
  const [value, setValue] = useState(initial);
  const [sending, setSending] = useState(false);
  const next = value.trim().replace(/\s+/g, " ");
  const canSend = next.length >= 2 && next !== initial && !sending;

  const send = async () => {
    if (!canSend) return;
    setSending(true);
    try {
      await onSend(next);
      toast.success("New name sent for approval");
      onClose();
    } catch (e) {
      toast.error("Couldn't send the new name", { description: errorMessage(e) });
    } finally {
      setSending(false);
    }
  };

  return (
    <EditSheet
      title="Change business name"
      onClose={onClose}
      footer={
        <button type="button" onClick={() => void send()} disabled={!canSend}
          className="w-full rounded-xl bg-brand-vendor py-3 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
          {sending ? "Sending…" : "Send for approval"}
        </button>
      }
    >
      <div className="mb-4 flex items-center gap-2 rounded-lg bg-brand-vendor/5 px-3 py-2">
        <AlertTriangle className="h-4 w-4 shrink-0 text-brand-vendor" />
        <p className="text-xs text-gray-700">Cosora checks every new name. Buyers see your current name until it's approved.</p>
      </div>
      <label className="block">
        <span className="mb-1 block text-xs font-semibold text-gray-700">New business name</span>
        {/* 16 px on a phone, so iOS doesn't zoom the page. */}
        <input value={value} maxLength={NAME_MAX} autoFocus onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) void send(); }}
          className={`${editFieldClass} text-base sm:text-sm`} />
      </label>
    </EditSheet>
  );
}
