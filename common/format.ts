/** € 89.95 style price for the viewer and editor. */
export function format_price(amount: number | null | undefined, currency = "EUR", locale = "en-GB") {
  if (amount == null) return "";
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(amount);
}

/** "5 min ago", "2 h ago", "3 d ago". */
export function time_ago(date: Date | number, now = Date.now()) {
  const s = Math.round((now - new Date(date).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

/** 1536000 -> "1.5 MB" */
export function format_bytes(bytes: number) {
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

/** "11 Nov 2026, 14:05" in the reader's locale and time zone. */
export function format_date_time(iso: string | Date) {
  return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
