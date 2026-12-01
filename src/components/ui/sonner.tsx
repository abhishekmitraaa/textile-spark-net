import { lazy, Suspense, useEffect, useState } from "react";
import { onToastWaiting } from "@/lib/toast";
import { whenIdleOrTouched } from "@/lib/whenReady";

const SonnerToaster = lazy(() => import("./sonner-toaster"));

/**
 * Where toasts appear. The toaster loads once the page is idle or touched, so a message about a lost connection can
 * still be shown without one, or at once when a message is waiting (src/lib/toast.ts; phone speed, 2026-12-01).
 */
export function Toaster() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    whenIdleOrTouched(() => setOn(true));
    return onToastWaiting(() => setOn(true));
  }, []);
  return on ? <Suspense fallback={null}><SonnerToaster /></Suspense> : null;
}
