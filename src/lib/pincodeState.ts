import { stateByCode } from "@/data/indiaStates";

/**
 * The state an Indian pincode is in, or null when it isn't known for certain: fewer than six digits, the Army's post, or
 * a pincode on a state line. A state only: a pincode is never turned into a city (claude.md). The list
 * (src/data/pincodeStates.ts, 6 KB) loads the first time it's asked.
 */
export async function stateForPincode(pincode: string): Promise<string | null> {
  const pin = pincode.trim();
  if (!/^[1-8]\d{5}$/.test(pin)) return null;
  const { DISTRICT_STATES, SHARED_DISTRICTS, LEFT_OUT } = await import("@/data/pincodeStates");
  if (LEFT_OUT.split(" ").includes(pin)) return null;
  const district = pin.slice(0, 3);
  const last = pin.slice(3);
  const shared = SHARED_DISTRICTS[district];
  const code = shared
    ? Object.keys(shared).find((c) => shared[c].split(" ").includes(last))
    : Object.keys(DISTRICT_STATES).find((c) => DISTRICT_STATES[c].split(" ").includes(district));
  return stateByCode(code)?.name ?? null;
}
