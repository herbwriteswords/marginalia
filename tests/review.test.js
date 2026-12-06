import assert from "node:assert/strict";
import test from "node:test";
import { formatGap, intervalLabel, reconcileCards, schedule } from "../js/review.js";

const now = Date.parse("2026-06-01T12:00:00.000Z");
const note = { id: "note-1", bookId: "book-1", body: "" };

test("creates a stable card and deletes one that disappeared", () => {
  const first = reconcileCards(note, [], { takeaways: ["A clear sentence."], highlights: ["keep"] }, now);
  assert.equal(first.length, 2);
  assert.equal(first[0].kind, "takeaway");
  assert.equal(first[0].reps, 0);
  first[0].dirty = false;
  const again = reconcileCards(note, first, { takeaways: ["A clear sentence."], highlights: [] }, now + 1000);
  const live = again.filter((card) => !card.deletedAt);
  assert.equal(live.length, 1);
  assert.equal(live[0].id, first[0].id);
  assert.equal(live[0].dirty, false);
  assert.equal(again.find((card) => card.kind === "highlight").deletedAt != null, true);
});

test("schedules again, good, and easy", () => {
  const card = { ease: 2.5, intervalDays: 0, reps: 0, lapses: 0, dueAt: new Date(now).toISOString() };
  const again = schedule(card, "again", now);
  assert.equal(new Date(again.dueAt).getTime() - now, 10 * 60 * 1000);
  assert.equal(again.lapses, 1);
  const good = schedule(card, "good", now);
  assert.equal(new Date(good.dueAt).getTime() - now, 86400000);
  assert.equal(good.reps, 1);
  const easy = schedule(card, "easy", now);
  assert.equal(new Date(easy.dueAt).getTime() - now, 4 * 86400000);
  assert.equal(intervalLabel(card, "good", now), "1 day");
  assert.equal(formatGap(10 * 60 * 1000), "10 min");
});
