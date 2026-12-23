import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useBackCloses } from "@/hooks/useBackCloses";

/**
 * Asks before something that can't be undone (Seller Home audit SH-070, SH-074: a video or catalogue was deleted on one
 * tap). `open` is driven by the caller; Cancel, Escape, the phone's Back and a tap outside call `onCancel`. An
 * `onConfirm` that leaves for another page or step does it in `afterOverlay()`, once this dialog's own entry is gone.
 */
export function ConfirmDialog({
  open, title, body, confirmLabel, onConfirm, onCancel,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useBackCloses(open, onCancel);
  return (
    <AlertDialog open={open} onOpenChange={(o) => { if (!o) onCancel(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{body}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} className="bg-red-600 text-white hover:bg-red-700">
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
