import { hashString, nowIso } from "./util.js";
import { plainTakeaway } from "./markdown.js";

const DAY = 86400000;
const MINUTE = 60000;

export function reconcileCards(note, existing, extracted, now = Date.now()) {
  const stamp = nowIso(now);
  const wanted = [];
  for (const raw of extracted.takeaways || []) {
    const text = plainTakeaway(raw);
    if (text) wanted.push({ kind: "takeaway", text });
  }
  for (const raw of extracted.highlights || []) {
    const text = String(raw || "").trim();
    if (text) wanted.push({ kind: "highlight", text });
  }

  const seen = new Set();
  const next = [];
  for (const item of wanted) {
    const id = `c_${hashString(`${note.id}|${item.kind}|${item.text}`)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const prev = existing.find((card) => card.id === id);
    if (prev && !prev.deletedAt) {
      const bookChanged = (prev.bookId || null) !== (note.bookId || null);
      next.push({
        ...prev,
        bookId: note.bookId || null,
        text: item.text,
        kind: item.kind,
        dirty: Boolean(prev.dirty || bookChanged),
        updatedAt: bookChanged ? stamp : prev.updatedAt,
      });
    } else {
      next.push({
        id,
        noteId: note.id,
        bookId: note.bookId || null,
        kind: item.kind,
        text: item.text,
        ease: prev?.ease ?? 2.5,
        intervalDays: 0,
        reps: 0,
        lapses: prev?.lapses ?? 0,
        dueAt: stamp,
        createdAt: prev?.createdAt || stamp,
        updatedAt: stamp,
        deletedAt: null,
        dirty: true,
      });
    }
  }

  for (const card of existing) {
    if (!seen.has(card.id) && !card.deletedAt) {
      next.push({ ...card, deletedAt: stamp, updatedAt: stamp, dirty: true });
    }
  }
  return next;
}

export function schedule(card, grade, now = Date.now()) {
  let ease = clamp(Number(card.ease) || 2.5, 1.3, 3);
  let intervalDays = Number(card.intervalDays) || 0;
  let reps = Number(card.reps) || 0;
  let lapses = Number(card.lapses) || 0;
  let due = now + 10 * MINUTE;

  if (grade === "again") {
    lapses += 1;
    reps = 0;
    intervalDays = 0;
    ease = clamp(ease - 0.2, 1.3, 3);
    due = now + 10 * MINUTE;
  } else if (grade === "good") {
    if (reps === 0) intervalDays = 1;
    else if (reps === 1) intervalDays = 3;
    else intervalDays = Math.max(intervalDays + 1, Math.round(intervalDays * ease));
    reps += 1;
    ease = clamp(ease + 0.05, 1.3, 2.8);
    intervalDays = Math.min(365, intervalDays);
    due = now + intervalDays * DAY;
  } else {
    if (reps === 0) intervalDays = 4;
    else if (reps === 1) intervalDays = 7;
    else intervalDays = Math.max(intervalDays + 1, Math.round(intervalDays * ease * 1.3));
    reps += 1;
    ease = clamp(ease + 0.15, 1.3, 3);
    intervalDays = Math.min(365, intervalDays);
    due = now + intervalDays * DAY;
  }

  return {
    ...card,
    ease: round2(ease),
    intervalDays,
    reps,
    lapses,
    dueAt: new Date(due).toISOString(),
    updatedAt: new Date(now).toISOString(),
    dirty: true,
  };
}

export function intervalLabel(card, grade, now = Date.now()) {
  const next = schedule(card, grade, now);
  return formatGap(timeBetween(next.dueAt, now));
}

export function formatGap(ms) {
  const minutes = Math.max(1, Math.round(ms / MINUTE));
  if (minutes < 90) return `${minutes} min`;
  const hours = Math.round(ms / (60 * MINUTE));
  if (hours < 20) return hours <= 1 ? "1 hour" : `${hours} hours`;
  const days = Math.max(1, Math.round(ms / DAY));
  return days === 1 ? "1 day" : `${days} days`;
}

function timeBetween(iso, now) {
  return Math.max(0, new Date(iso).getTime() - now);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round2(value) {
  return Math.round(value * 100) / 100;
}
