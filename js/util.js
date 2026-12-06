export const BOOK_COLORS = [
  { id: "marigold", hex: "#e0a045" },
  { id: "sienna", hex: "#d4784a" },
  { id: "forest", hex: "#6ea57a" },
  { id: "sea", hex: "#5aa8a2" },
  { id: "ink", hex: "#7f96c4" },
  { id: "plum", hex: "#b08ccc" },
  { id: "wine", hex: "#d16d86" },
  { id: "clay", hex: "#c9846a" },
];

export const BOOK_EMOJI = ["📖", "📕", "📗", "📘", "📙", "🦉", "🌿", "☕", "🌙", "✒️", "🕯️", "🧭", "🐚", "🪶", "✨", "🎭", "🗺️", "🍷"];

export const IDEAS_COLOR = "#a89880";

export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function nowIso(ms = Date.now()) {
  return new Date(ms).toISOString();
}

export function timeValue(value) {
  if (!value) return 0;
  const trimmed = String(value).trim().replace(/(\.\d{3})\d+/, "$1");
  const n = Date.parse(trimmed);
  return Number.isFinite(n) ? n : 0;
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function debounce(fn, ms) {
  let timer = 0;
  const wrapped = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
  wrapped.cancel = () => clearTimeout(timer);
  wrapped.flush = (...args) => {
    clearTimeout(timer);
    fn(...args);
  };
  return wrapped;
}

export function ago(iso, now = Date.now()) {
  if (!iso) return "";
  const then = timeValue(iso);
  if (!then) return "";
  const seconds = (now - then) / 1000;
  if (seconds < 45) return "Just now";
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))}m ago`;
  if (seconds < 86400) return `${Math.max(1, Math.round(seconds / 3600))}h ago`;
  if (seconds < 86400 * 10) return `${Math.max(1, Math.round(seconds / 86400))}d ago`;
  return new Date(then).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function endOfToday(now = Date.now()) {
  const date = new Date(now);
  date.setHours(23, 59, 59, 999);
  return date.getTime();
}

export function hashString(value) {
  let hash = 2166136261;
  const text = String(value);
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function noteTitle(note) {
  const title = (note?.title || "").trim();
  return title || "Untitled";
}

export function safeColor(hex) {
  return /^#[0-9a-fA-F]{6}$/.test(hex || "") ? hex.toLowerCase() : "#e0a045";
}

export function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ""));
}

export function downloadBlob(blob, filename) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}
