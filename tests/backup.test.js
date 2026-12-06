import assert from "node:assert/strict";
import test from "node:test";
import { buildBackupZip, decodeZip, encodeZip, normalizeBackup, parseBackup } from "../js/backup.js";

test("round-trips a compressed zip with unicode names", async () => {
  const files = {
    "notes/café.md": "A line about coffee — and a longer sentence so the zip compresses it properly.",
    "marginalia.json": JSON.stringify({ hello: "世界", notes: ["one", "two", "three", "four"] }),
  };
  const zipped = await encodeZip(files);
  assert.equal(zipped[0], 0x50);
  assert.equal(zipped[1], 0x4b);
  const decoded = await decodeZip(zipped);
  assert.equal(new TextDecoder().decode(decoded["notes/café.md"]), files["notes/café.md"]);
  assert.equal(new TextDecoder().decode(decoded["marginalia.json"]), files["marginalia.json"]);
});

test("backup zip imports back to the same notes", async () => {
  const books = [
    {
      id: "6f4e1c2a-8b33-4a1e-9c71-0a11b0c4d101",
      title: "Frankenstein",
      author: "Mary Shelley",
      emoji: "🕯️",
      color: "#b08ccc",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-02-01T00:00:00.000Z",
      deletedAt: null,
    },
  ];
  const notes = [
    {
      id: "6f4e1c2a-8b33-4a1e-9c71-0a11b0c4d201",
      bookId: books[0].id,
      title: "Responsibility",
      body: ":::takeaway\nMaking something and leaving it is a kind of violence.\n:::",
      createdAt: "2026-01-02T00:00:00.000Z",
      updatedAt: "2026-02-02T00:00:00.000Z",
      deletedAt: null,
    },
  ];
  const cards = [
    {
      id: "c_abc12345",
      noteId: notes[0].id,
      bookId: books[0].id,
      kind: "takeaway",
      text: "Making something and leaving it is a kind of violence.",
      ease: 2.5,
      intervalDays: 3,
      reps: 2,
      lapses: 0,
      dueAt: "2026-03-01T00:00:00.000Z",
      createdAt: "2026-01-02T00:00:00.000Z",
      updatedAt: "2026-02-02T00:00:00.000Z",
      deletedAt: null,
    },
  ];
  const zip = await buildBackupZip(books, notes, cards);
  const parsed = await parseBackup(zip, "marginalia.zip");
  assert.equal(parsed.notes[0].title, "Responsibility");
  assert.equal(parsed.notes[0].bookId, books[0].id);
  assert.equal(parsed.cards[0].id, "c_abc12345");
  assert.equal(parsed.cards[0].reps, 2);
  assert.equal(parsed.books[0].emoji, "🕯️");
});

test("rejects a file that is not a backup", () => {
  assert.throws(() => normalizeBackup({ app: "other", version: 1, books: [], notes: [], cards: [] }), /not a Marginalia backup/);
});
