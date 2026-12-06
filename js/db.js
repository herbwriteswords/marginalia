const DB_NAME = "marginalia";
const DB_VERSION = 1;

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("books")) {
        const books = db.createObjectStore("books", { keyPath: "id" });
        books.createIndex("updatedAt", "updatedAt");
      }
      if (!db.objectStoreNames.contains("notes")) {
        const notes = db.createObjectStore("notes", { keyPath: "id" });
        notes.createIndex("bookId", "bookId");
        notes.createIndex("updatedAt", "updatedAt");
      }
      if (!db.objectStoreNames.contains("cards")) {
        const cards = db.createObjectStore("cards", { keyPath: "id" });
        cards.createIndex("noteId", "noteId");
        cards.createIndex("dueAt", "dueAt");
      }
      if (!db.objectStoreNames.contains("meta")) {
        db.createObjectStore("meta", { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error("Could not open the notes database."));
    };
  });
  return dbPromise;
}

function withStore(store, mode, run) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(store, mode);
        let result;
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error || new Error("Could not save your notes."));
        tx.onabort = () => reject(tx.error || new Error("Could not save your notes."));
        try {
          const request = run(tx.objectStore(store));
          if (request) {
            request.onsuccess = () => {
              result = request.result;
            };
            request.onerror = () => reject(request.error);
          }
        } catch (error) {
          reject(error);
        }
      }),
  );
}

export function getAll(store) {
  return withStore(store, "readonly", (objectStore) => objectStore.getAll());
}

export function put(store, value) {
  return withStore(store, "readwrite", (objectStore) => objectStore.put(value));
}

export function putMany(store, values) {
  return withStore(store, "readwrite", (objectStore) => {
    for (const value of values) objectStore.put(value);
  });
}

export async function getMeta(key) {
  const row = await withStore("meta", "readonly", (objectStore) => objectStore.get(key));
  return row ? row.value : undefined;
}

export function setMeta(key, value) {
  return withStore("meta", "readwrite", (objectStore) => objectStore.put({ key, value }));
}

export async function loadLibrary() {
  const [books, notes, cards, seeded, theme] = await Promise.all([
    getAll("books"),
    getAll("notes"),
    getAll("cards"),
    getMeta("seeded"),
    getMeta("theme"),
  ]);
  return {
    books: books || [],
    notes: notes || [],
    cards: cards || [],
    seeded: Boolean(seeded),
    theme: theme || null,
  };
}
