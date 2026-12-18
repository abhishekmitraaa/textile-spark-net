/** The signed-in account at start, read from supabase-js's own storage (its default key), without waiting for a refresh. */
export function storedUserId(): string {
  try {
    const host = new URL(import.meta.env.VITE_SUPABASE_URL as string).hostname.split(".")[0];
    const raw = localStorage.getItem(`sb-${host}-auth-token`);
    const id = raw ? (JSON.parse(raw) as { user?: { id?: unknown } }).user?.id : undefined;
    return typeof id === "string" && id ? id : "anon";
  } catch {
    return "anon";
  }
}
