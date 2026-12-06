import { isUuid, nowIso, uid } from "./util.js";

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function concat(chunks) {
  const length = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function u16(value) {
  const bytes = new Uint8Array(2);
  new DataView(bytes.buffer).setUint16(0, value, true);
  return bytes;
}

function u32(value) {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value >>> 0, true);
  return bytes;
}

async function deflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function inflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function encodeZip(files) {
  const entries = [];
  for (const [name, content] of Object.entries(files)) {
    const raw = typeof content === "string" ? textEncoder.encode(content) : content;
    let method = 0;
    let data = raw;
    if (raw.length > 48) {
      try {
        const compressed = await deflateRaw(raw);
        if (compressed.length < raw.length) {
          method = 8;
          data = compressed;
        }
      } catch {
        method = 0;
        data = raw;
      }
    }
    entries.push({ name, raw, data, method, crc: crc32(raw) });
  }
  return packZip(entries);
}

function packZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const entry of entries) {
    const name = textEncoder.encode(entry.name);
    const local = concat([
      u32(0x04034b50),
      u16(20),
      u16(0x0800),
      u16(entry.method),
      u16(0),
      u16(0),
      u32(entry.crc),
      u32(entry.data.length),
      u32(entry.raw.length),
      u16(name.length),
      u16(0),
      name,
      entry.data,
    ]);
    locals.push(local);
    centrals.push(
      concat([
        u32(0x02014b50),
        u16(20),
        u16(20),
        u16(0x0800),
        u16(entry.method),
        u16(0),
        u16(0),
        u32(entry.crc),
        u32(entry.data.length),
        u32(entry.raw.length),
        u16(name.length),
        u16(0),
        u16(0),
        u16(0),
        u16(0),
        u32(0),
        u32(offset),
        name,
      ]),
    );
    offset += local.length;
  }
  const centralBlob = concat(centrals);
  const eocd = concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(entries.length),
    u16(entries.length),
    u32(centralBlob.length),
    u32(offset),
    u16(0),
  ]);
  return concat([...locals, centralBlob, eocd]);
}

export async function decodeZip(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  const min = Math.max(0, u8.length - 22 - 65536);
  for (let i = u8.length - 22; i >= min; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("This file is not a zip backup.");
  const count = view.getUint16(eocd + 10, true);
  let pointer = view.getUint32(eocd + 16, true);
  const files = {};
  for (let n = 0; n < count; n += 1) {
    if (pointer + 46 > u8.length || view.getUint32(pointer, true) !== 0x02014b50) {
      throw new Error("Could not read this zip.");
    }
    const method = view.getUint16(pointer + 10, true);
    const crc = view.getUint32(pointer + 16, true);
    const compSize = view.getUint32(pointer + 20, true);
    const nameLen = view.getUint16(pointer + 28, true);
    const extraLen = view.getUint16(pointer + 30, true);
    const commentLen = view.getUint16(pointer + 32, true);
    const localOffset = view.getUint32(pointer + 42, true);
    const name = textDecoder.decode(u8.subarray(pointer + 46, pointer + 46 + nameLen));
    pointer += 46 + nameLen + extraLen + commentLen;
    const nameLength = view.getUint16(localOffset + 26, true);
    const extraLength = view.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + nameLength + extraLength;
    const compressed = u8.subarray(start, start + compSize);
    let raw;
    if (method === 0) raw = compressed;
    else if (method === 8) raw = await inflateRaw(compressed);
    else throw new Error("This zip uses compression Marginalia cannot read. Try the JSON file instead.");
    if (crc32(raw) !== crc) throw new Error("This backup looks damaged.");
    files[name] = raw;
  }
  return files;
}

export function slug(value) {
  const text = String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
  return text || "note";
}

export function buildBackupPayload(books, notes, cards, exportedAt = nowIso()) {
  const clean = (rows, fields) =>
    rows
      .filter((row) => row && !row.deletedAt)
      .map((row) => {
        const next = {};
        for (const field of fields) next[field] = row[field] ?? null;
        return next;
      });
  return {
    app: "marginalia",
    version: 1,
    exportedAt,
    books: clean(books, ["id", "title", "author", "emoji", "color", "createdAt", "updatedAt"]),
    notes: clean(notes, ["id", "bookId", "title", "body", "createdAt", "updatedAt"]),
    cards: clean(cards, [
      "id",
      "noteId",
      "bookId",
      "kind",
      "text",
      "ease",
      "intervalDays",
      "reps",
      "lapses",
      "dueAt",
      "createdAt",
      "updatedAt",
    ]),
  };
}

export function noteToMarkdown(note, book) {
  const tags = [];
  const lines = [
    "---",
    `title: ${yaml(note.title || "Untitled")}`,
    `book: ${yaml(book?.title || "Ideas")}`,
    `updated: ${note.updatedAt || ""}`,
    "---",
    "",
    note.body || "",
    "",
  ];
  return lines.join("\n");
}

function yaml(value) {
  return JSON.stringify(String(value ?? ""));
}

export async function buildBackupZip(books, notes, cards) {
  const payload = buildBackupPayload(books, notes, cards);
  const files = {
    "README.txt":
      "Marginalia backup\n\n" +
      "marginalia.json is the file the app imports.\n" +
      "The notes folder is a readable copy, one Markdown file per note.\n",
    "marginalia.json": JSON.stringify(payload, null, 2),
  };
  const used = new Set();
  for (const note of payload.notes) {
    const book = payload.books.find((item) => item.id === note.bookId);
    const folder = slug(book?.title || "ideas");
    let name = `${folder}/${slug(note.title || "untitled")}.md`;
    if (used.has(name)) name = `${folder}/${slug(note.title || "untitled")}-${note.id.slice(0, 8)}.md`;
    used.add(name);
    files[`notes/${name}`] = noteToMarkdown(note, book);
  }
  return encodeZip(files);
}

export async function parseBackup(bytes, filename = "") {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const name = String(filename || "").toLowerCase();
  let jsonText = "";
  if (name.endsWith(".json") || data[0] === 0x7b) {
    jsonText = textDecoder.decode(data);
  } else {
    const files = await decodeZip(data);
    const key = Object.keys(files).find((item) => item.toLowerCase().endsWith("marginalia.json"));
    if (!key) throw new Error("This zip has no marginalia.json file.");
    jsonText = textDecoder.decode(files[key]);
  }
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("This backup could not be read.");
  }
  return normalizeBackup(parsed);
}

export function normalizeBackup(data) {
  if (!data || data.app !== "marginalia" || Number(data.version) !== 1) {
    throw new Error("This file is not a Marginalia backup.");
  }
  if (!Array.isArray(data.books) || !Array.isArray(data.notes) || !Array.isArray(data.cards)) {
    throw new Error("This backup is missing books, notes, or review cards.");
  }
  const bookIds = new Map();
  const noteIds = new Map();
  const books = data.books.map((book) => {
    const id = remap(book?.id, bookIds);
    return {
      id,
      title: String(book?.title || "Untitled book").trim() || "Untitled book",
      author: String(book?.author || ""),
      emoji: String(book?.emoji || "📖"),
      color: /^#[0-9a-fA-F]{6}$/.test(book?.color || "") ? book.color : "#e0a045",
      createdAt: stamp(book?.createdAt),
      updatedAt: stamp(book?.updatedAt),
      deletedAt: book?.deletedAt ? stamp(book.deletedAt) : null,
      dirty: true,
    };
  });
  const notes = data.notes.map((note) => {
    const id = remap(note?.id, noteIds);
    const bookId = note?.bookId ? bookIds.get(note.bookId) || (isUuid(note.bookId) ? note.bookId : null) : null;
    return {
      id,
      bookId,
      title: String(note?.title || ""),
      body: String(note?.body || ""),
      createdAt: stamp(note?.createdAt),
      updatedAt: stamp(note?.updatedAt),
      deletedAt: note?.deletedAt ? stamp(note.deletedAt) : null,
      dirty: true,
    };
  });
  const cards = data.cards
    .map((card) => {
      const noteId = card?.noteId ? noteIds.get(card.noteId) || (isUuid(card.noteId) ? card.noteId : null) : null;
      if (!noteId || !card?.text) return null;
      const bookId = card?.bookId ? bookIds.get(card.bookId) || (isUuid(card.bookId) ? card.bookId : null) : null;
      return {
        id: isUuid(card.id) || /^c_[0-9a-f]+$/i.test(card?.id || "") ? card.id : uid(),
        noteId,
        bookId,
        kind: card.kind === "highlight" ? "highlight" : "takeaway",
        text: String(card.text),
        ease: Number(card.ease) || 2.5,
        intervalDays: Number(card.intervalDays) || 0,
        reps: Number(card.reps) || 0,
        lapses: Number(card.lapses) || 0,
        dueAt: stamp(card.dueAt),
        createdAt: stamp(card.createdAt),
        updatedAt: stamp(card.updatedAt),
        deletedAt: card.deletedAt ? stamp(card.deletedAt) : null,
        dirty: true,
      };
    })
    .filter(Boolean);
  return { books, notes, cards };
}

function remap(id, map) {
  const key = String(id || "");
  if (map.has(key)) return map.get(key);
  const next = isUuid(key) ? key : uid();
  map.set(key, next);
  return next;
}

function stamp(value) {
  const date = new Date(value || Date.now());
  if (Number.isNaN(date.getTime())) return nowIso();
  return date.toISOString();
}
