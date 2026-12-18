import { useSyncExternalStore } from "react";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "just now", "5m ago", "2h ago", "3d ago", then "Mar 4" / "Mar 4, 2025". */
export function relativeTime(ts: number, now: number): string {
  if (!now) return shortDate(ts, now);
  const diff = Math.max(0, now - ts);
  if (diff < MINUTE) return "just now";
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)}m ago`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)}h ago`;
  if (diff < 7 * DAY) return `${Math.floor(diff / DAY)}d ago`;
  return shortDate(ts, now);
}

export function shortDate(ts: number, now: number): string {
  const d = new Date(ts);
  const sameYear = now && new Date(now).getFullYear() === d.getFullYear();
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

export function fullDate(ts: number): string {
  return new Date(ts).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

// A shared minute-resolution clock, so relative times stay pure during render and tick over.
function currentMinute() {
  return Math.floor(Date.now() / MINUTE) * MINUTE;
}

function subscribeMinute(onChange: () => void) {
  const id = window.setInterval(onChange, 30_000);
  return () => window.clearInterval(id);
}

/** Current time rounded to the minute (0 on the server). Re-renders when the minute changes. */
export function useNow(): number {
  return useSyncExternalStore(subscribeMinute, currentMinute, () => 0);
}
