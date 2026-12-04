import { getLang, type Lang } from "@/lib/i18n";

/**
 * Days and times in a chat thread, on India time like every time on Cosora (2026-12-04). A thread used to open with one
 * "Today" pill, so a chat weeks old said "Today" above its first message; each day now has its own label.
 */
const LOCALES: Record<Lang, string> = { en: "en-IN", hi: "hi-IN", gu: "gu-IN" };
const DAY_KEY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }); // YYYY-MM-DD
const TIME = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
const DATES = new Map<string, Intl.DateTimeFormat>();

/** The India-time calendar day of a moment, "2026-12-04". A message not yet saved (no time) is today's. */
export function chatDayKey(iso: string | undefined, now = new Date()): string {
  return DAY_KEY.format(iso ? new Date(iso) : now);
}

/** "Today", "Yesterday" (translated like any page text), else the date in the reader's language: "Tue, 25 Nov", with
 *  the year when it isn't this year. */
export function chatDayLabel(iso: string | undefined, now = new Date()): string {
  const day = chatDayKey(iso, now);
  const today = chatDayKey(undefined, now);
  if (day === today) return "Today";
  if (day === chatDayKey(undefined, new Date(now.getTime() - 86_400_000))) return "Yesterday";
  const lang = getLang();
  const withYear = day.slice(0, 4) !== today.slice(0, 4);
  const key = `${lang}|${withYear}`;
  let f = DATES.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(LOCALES[lang] ?? "en-IN", {
      timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}),
    });
    DATES.set(key, f);
  }
  return f.format(new Date(`${day}T12:00:00+05:30`));
}

/** A message's time, "03:41 PM", India time. */
export function chatTime(iso: string): string {
  return TIME.format(new Date(iso));
}
