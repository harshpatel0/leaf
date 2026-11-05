/** "8:50 pm" or "20:50", following the phone's own clock setting. */
export function formatClock(epochMs: number): string {
  return new Date(epochMs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase();
}

/** "just now" / "25min ago" / "3h ago" / "2 days ago" - Ratio's compact relative time. */
export function formatAgo(epochMs: number, now: number): string {
  const minutes = Math.floor((now - epochMs) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? '1 day ago' : `${days} days ago`;
}

/** Ratio's card stamp: "20:50, 25min ago". */
export function formatStamp(epochMs: number, now: number): string {
  return `${formatClock(epochMs)}, ${formatAgo(epochMs, now)}`;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "Monday, 12" */
export function formatWeekdayDate(epochMs: number): string {
  const d = new Date(epochMs);
  return `${WEEKDAYS[d.getDay()]}, ${d.getDate()}`;
}

/** "Mon" */
export function formatShortWeekday(epochMs: number): string {
  return WEEKDAYS[new Date(epochMs).getDay()].slice(0, 3);
}

/** 5 -> "05" */
export const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** Clamp to 0..1. */
export const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
