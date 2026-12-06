import { analyze } from "./markdown.js";
import { endOfToday, noteTitle } from "./util.js";

export function alive(list) {
  return (list || []).filter((item) => item && !item.deletedAt);
}

export function activeBooks(state) {
  return alive(state.books).sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
}

export function activeNotes(state) {
  return alive(state.notes);
}

export function bookById(state, id) {
  if (!id || id === "ideas") return null;
  return activeBooks(state).find((book) => book.id === id) || null;
}

export function noteById(state, id) {
  return state.notes.find((note) => note.id === id && !note.deletedAt) || null;
}

export function inIdeas(state, note) {
  return !note?.bookId || !bookById(state, note.bookId);
}

export function notesIn(state, space) {
  return activeNotes(state)
    .filter((note) => (space === "ideas" ? inIdeas(state, note) : note.bookId === space))
    .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
}

export function bookName(state, note) {
  const book = bookById(state, note?.bookId);
  return book ? book.title : "Ideas";
}

export function resolveNote(state, title, preferBookId = null) {
  const key = String(title || "").trim().toLowerCase();
  if (!key) return null;
  const matches = activeNotes(state).filter((note) => noteTitle(note).toLowerCase() === key);
  if (!matches.length) return null;
  return (
    matches.find((note) => (note.bookId || null) === (preferBookId || null)) ||
    matches.find((note) => inIdeas(state, note)) ||
    matches[0]
  );
}

export function knownTitles(state) {
  return new Set(activeNotes(state).map((note) => noteTitle(note).toLowerCase()));
}

export function backlinks(state, note) {
  const key = noteTitle(note).toLowerCase();
  return activeNotes(state).filter((other) => {
    if (other.id === note.id) return false;
    return analyze(other.body || "").links.some((link) => link.toLowerCase() === key);
  });
}

export function excerpt(body) {
  const lines = String(body || "").split("\n");
  for (const original of lines) {
    let line = original.trim();
    if (!line || /^(:::|```)/.test(line) || /^\[!takeaway\]/i.test(line)) continue;
    line = line
      .replace(/^>\s?/, "")
      .replace(/^#{1,3}\s+/, "")
      .replace(/^!!\s+/, "")
      .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, title, alias) => alias || title)
      .replace(/==([^=]+)==/g, "$1")
      .replace(/[*_`]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!line) continue;
    return line.length > 120 ? `${line.slice(0, 117)}…` : line;
  }
  return "Empty note";
}

export function matchNotes(state, query, limit = 6) {
  const q = String(query || "").trim().toLowerCase();
  const notes = activeNotes(state);
  if (!q) {
    return [...notes]
      .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")))
      .slice(0, limit);
  }
  return notes
    .map((note) => {
      const title = noteTitle(note).toLowerCase();
      let score = 0;
      if (title.startsWith(q)) score = 3;
      else if (title.includes(q)) score = 2;
      else return null;
      return { note, score };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || noteTitle(a.note).localeCompare(noteTitle(b.note)))
    .slice(0, limit)
    .map((item) => item.note);
}

export function searchNotes(state, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) {
    return [...activeNotes(state)]
      .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")))
      .slice(0, 8)
      .map((note) => ({ note, snippet: excerpt(note.body), inTitle: false, recent: true }));
  }
  const results = [];
  for (const note of activeNotes(state)) {
    const title = noteTitle(note);
    const body = note.body || "";
    const haystack = `${title}\n${body}`.toLowerCase();
    const at = haystack.indexOf(q);
    if (at < 0) continue;
    const inTitle = title.toLowerCase().includes(q);
    const bodyAt = body.toLowerCase().indexOf(q);
    let snippet = excerpt(body);
    if (bodyAt >= 0) {
      const start = Math.max(0, bodyAt - 36);
      const slice = body.slice(start, bodyAt + q.length + 70).replace(/\s+/g, " ").trim();
      snippet = `${start > 0 ? "…" : ""}${slice}`;
    }
    results.push({ note, snippet, inTitle, recent: false });
  }
  results.sort((a, b) => Number(b.inTitle) - Number(a.inTitle) || String(b.note.updatedAt || "").localeCompare(String(a.note.updatedAt || "")));
  return results.slice(0, 40);
}

export function cardIsVisible(state, card, { highlights = false, book = "all" } = {}) {
  if (!card || card.deletedAt) return false;
  if (card.kind === "highlight" && !highlights) return false;
  const note = noteById(state, card.noteId);
  if (!note) return false;
  if (book === "all") return true;
  if (book === "ideas") return inIdeas(state, note);
  return note.bookId === book;
}

export function dueCards(state, now = Date.now()) {
  const end = endOfToday(now);
  return state.cards
    .filter((card) => {
      if (!cardIsVisible(state, card, { highlights: state.includeHighlights, book: state.reviewBook })) return false;
      return new Date(card.dueAt).getTime() <= end;
    })
    .sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt) || a.id.localeCompare(b.id));
}

export function reviewPool(state, now = Date.now()) {
  if (state.reviewPractice) {
    return state.cards
      .filter((card) => cardIsVisible(state, card, { highlights: state.includeHighlights, book: state.reviewBook }))
      .sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt) || a.id.localeCompare(b.id));
  }
  return dueCards(state, now);
}

export function dueCount(state, now = Date.now()) {
  const end = endOfToday(now);
  return state.cards.filter((card) => {
    if (!cardIsVisible(state, card, { highlights: false, book: "all" })) return false;
    return new Date(card.dueAt).getTime() <= end;
  }).length;
}

export function takeawayCount(state, noteIds) {
  const ids = noteIds instanceof Set ? noteIds : new Set(noteIds);
  return state.cards.filter((card) => !card.deletedAt && card.kind === "takeaway" && ids.has(card.noteId)).length;
}
