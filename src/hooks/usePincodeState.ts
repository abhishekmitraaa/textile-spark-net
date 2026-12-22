import { useCallback, useRef, useState } from "react";
import { stateForPincode } from "@/lib/pincodeState";

/**
 * Fills a form's state from the Indian pincode typed in it (Mitra, 2026-12-22). Call `onPincode` with each change of the
 * pincode field. A complete, known pincode sets the state; the person can change it. Changing the pincode takes back a
 * state filled this way, never one they picked. When the pincode isn't known for certain, the state is left to them.
 */
export function usePincodeState(state: string, setState: (state: string) => void) {
  const [filled, setFilled] = useState("");
  const latest = useRef("");

  const onPincode = useCallback((pincode: string) => {
    latest.current = pincode;
    if (filled && state === filled) setState("");
    setFilled("");
    stateForPincode(pincode).then(
      (found) => {
        if (!found || latest.current !== pincode) return;
        setState(found);
        setFilled(found);
      },
      () => { /* The list didn't load: the person picks the state, as before. */ },
    );
  }, [filled, state, setState]);

  return { onPincode, filledByPincode: filled !== "" && state === filled };
}
