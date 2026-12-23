import { registrationErrorText } from "@/lib/registrationErrors";

/**
 * The human-readable message of anything a `catch` can receive.
 *
 * Supabase does NOT throw `Error`s: `const { error } = await supabase…; if
 * (error) throw error;` throws a PostgrestError / StorageError / AuthError-shaped
 * PLAIN OBJECT (`error instanceof Error === false`, verified against
 * @supabase/supabase-js 2.110). The pattern this replaces —
 * `e instanceof Error ? e.message : String(e)` — therefore rendered
 * "[object Object]" for every database refusal, in 42 toasts: a vendor refused
 * by the lead cap, or quoting a closed request, was never told why. Found by
 * the Master Prompt 12 Part F Playwright run (tests/mp12-sourcing-loop.spec.ts).
 *
 * Order: a real Error's message; an object's string `message` (Postgrest,
 * Storage, Auth, Functions errors); a string as-is; anything else stringified.
 */
export function errorMessage(e: unknown): string {
  const m = rawMessage(e);
  // The browser's and supabase-js's own words for a request that got no answer. A seller was told "Edge Function
  // returned a non-2xx status code" (2026-12-23).
  if (/^(TypeError: )?(Failed to fetch|Load failed|NetworkError when|Failed to send a request to the Edge)/.test(m)) return "Check your connection and try again.";
  if (/^(Edge Function returned a non-2xx|Relay Error invoking)/.test(m)) return "Cosora couldn't do that just now. Try again in a minute.";
  // Seller registration refuses with a key (submit_vendor_registration); the seller reads a sentence.
  return registrationErrorText(m) ?? m;
}

function rawMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "object" && e !== null && "message" in e) {
    const m = (e as { message: unknown }).message;
    if (typeof m === "string" && m) return m;
  }
  if (typeof e === "string") return e;
  return String(e);
}
