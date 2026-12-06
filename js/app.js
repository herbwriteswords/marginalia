import { buildBackupZip, parseBackup } from "./backup.js";
import { loadLibrary, put, setMeta } from "./db.js";
import { buildGraph, ForceGraph } from "./graph.js";
import { analyze, linkContext, renderMarkdown, replaceWikilink } from "./markdown.js";
import {
  bookById,
  dueCards,
  inIdeas,
  knownTitles,
  matchNotes,
  noteById,
  resolveNote,
  reviewPool,
} from "./model.js";
import {
  backlinksHtml,
  mainHtml,
  modalHtml,
  paneHtml,
  searchResultsHtml,
  sidebarHtml,
  suggestHtml,
  tabbarHtml,
} from "./render.js";
import { formatGap, reconcileCards, schedule } from "./review.js";
import { buildSeed } from "./seed.js";
import {
  currentSession,
  initSync,
  onAuth,
  readConfig,
  signInWithMagicLink,
  signInWithPassword,
  signOut,
  signUpWithPassword,
  syncNow,
  watchSync,
} from "./sync.js";
import { debounce, downloadBlob, noteTitle, nowIso, timeValue, uid } from "./util.js";

const state = {
  books: [],
  notes: [],
  cards: [],
  route: { name: "library" },
  theme: "system",
  appearance: "light",
  online: navigator.onLine,
  graphFilter: "all",
  paneOpen: true,
  reviewBook: "all",
  includeHighlights: false,
  reviewPractice: false,
  session: [],
  sessionDirty: true,
  search: "",
  noteMode: "write",
  saving: false,
  focusTitle: false,
  focusSearch: false,
  suggestIndex: 0,
  modal: null,
  pendingImport: null,
  sync: {
    configured: false,
    status: "disabled",
    email: "",
    message: "",
    messageTone: "info",
    lastAt: null,
  },
};

let mainGraph = null;
let miniGraph = null;
let booted = false;

const saveBodySoon = debounce(() => {
  const captured = captureEditor();
  if (captured) void persistCaptured(captured, { rename: false });
}, 450);

const commitTitleSoon = debounce(() => {
  const captured = captureEditor();
  if (captured) void persistCaptured(captured, { rename: true });
}, 700);

const queueSync = debounce(() => {
  void runSync();
}, 1800);

function resolvedTheme() {
  if (state.theme === "dark" || state.theme === "light") return state.theme;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyTheme() {
  document.documentElement.dataset.theme = state.theme || "system";
  state.appearance = resolvedTheme();
  const meta = document.getElementById("theme-color");
  if (meta) meta.setAttribute("content", state.appearance === "dark" ? "#12110f" : "#f3eee6");
  try {
    localStorage.setItem("marginalia-theme", state.theme);
  } catch {
    /* private mode */
  }
}

function parseRoute() {
  const path = (location.hash || "#/").replace(/^#/, "").split("?")[0];
  const parts = path.split("/").filter(Boolean);
  if (!parts.length) return { name: "library" };
  if (parts[0] === "ideas") return { name: "book", bookId: "ideas" };
  if (parts[0] === "book" && parts[1]) return { name: "book", bookId: decodeURIComponent(parts[1]) };
  if (parts[0] === "note" && parts[1]) return { name: "note", noteId: decodeURIComponent(parts[1]) };
  if (["graph", "review", "search", "settings"].includes(parts[0])) return { name: parts[0] };
  return { name: "library" };
}

function go(hash) {
  if (location.hash === hash) {
    onHash();
    return;
  }
  location.hash = hash;
}

function titleFor() {
  if (state.route.name === "note") {
    const note = noteById(state, state.route.noteId);
    return note ? `${noteTitle(note)} · Marginalia` : "Marginalia";
  }
  if (state.route.name === "book") {
    if (state.route.bookId === "ideas") return "Ideas · Marginalia";
    const book = bookById(state, state.route.bookId);
    return book ? `${book.title} · Marginalia` : "Marginalia";
  }
  const names = { library: "Library", graph: "Graph", review: "Review", search: "Search", settings: "Settings" };
  return `${names[state.route.name] || "Library"} · Marginalia`;
}

function render() {
  applyTheme();
  if (state.route.name === "review" && state.sessionDirty) {
    rebuildSession();
    state.sessionDirty = false;
  }
  renderSidebar();
  renderTabs();
  renderMain();
  renderPane();
  renderModal();
  document.title = titleFor();
  if (!booted) {
    booted = true;
    setTimeout(() => {
      document.body.dataset.booted = "1";
    }, 700);
  }
}

function renderSidebar() {
  const sidebar = document.getElementById("sidebar");
  const scroller = sidebar.querySelector(".side-scroll");
  const scroll = scroller ? scroller.scrollTop : 0;
  sidebar.innerHTML = sidebarHtml(state);
  const next = sidebar.querySelector(".side-scroll");
  if (next) next.scrollTop = scroll;
}

function renderTabs() {
  document.getElementById("tabbar").innerHTML = tabbarHtml(state);
}

function renderMain() {
  const main = document.getElementById("main");
  if (state.route.name === "note") {
    const body = document.getElementById("note-body");
    if (body && body.dataset.id === state.route.noteId) {
      const label = document.getElementById("save-state");
      if (label && document.activeElement !== document.getElementById("note-title")) {
        label.textContent = state.saving ? "Saving…" : "Saved on this device";
      }
      return;
    }
  }
  if (state.route.name === "graph" && mainGraph && document.getElementById("graph-canvas")) {
    syncGraphChrome();
    return;
  }
  destroyMainGraph();
  const focusId = document.activeElement?.id;
  main.innerHTML = mainHtml(state);
  if (state.route.name === "graph") mountMainGraph();
  if (state.route.name === "note") afterNote();
  if (state.route.name === "search") {
    const input = document.getElementById("search-input");
    if (state.focusSearch || focusId === "search-input") {
      input?.focus();
      const length = input?.value.length || 0;
      input?.setSelectionRange(length, length);
      state.focusSearch = false;
    }
  }
}

function renderPane() {
  const pane = document.getElementById("pane");
  const app = document.getElementById("app");
  const wide = window.matchMedia("(min-width: 1180px)").matches;
  const note = state.route.name === "note" ? noteById(state, state.route.noteId) : null;
  const show = Boolean(wide && state.paneOpen && note);
  app.classList.toggle("has-pane", show);
  if (!show) {
    pane.hidden = true;
    destroyMini();
    pane.innerHTML = "";
    pane.dataset.noteId = "";
    return;
  }
  pane.hidden = false;
  const space = inIdeas(state, note) ? "ideas" : note.bookId;
  if (pane.dataset.noteId !== note.id || !miniGraph) {
    pane.dataset.noteId = note.id;
    pane.innerHTML = paneHtml(state, note);
    const canvas = document.getElementById("mini-graph");
    miniGraph = new ForceGraph(canvas, graphHandlers());
    miniGraph.setData(buildGraph(state.notes, state.books, space), note.id);
  } else {
    const title = document.getElementById("pane-title");
    if (title) title.textContent = bookNameSafe(note);
    miniGraph.setData(buildGraph(state.notes, state.books, space), note.id);
  }
}

function bookNameSafe(note) {
  const book = bookById(state, note.bookId);
  return book ? book.title : "Ideas";
}

function renderModal() {
  const root = document.getElementById("modal-root");
  const key = state.modal ? `${state.modal.type}:${state.modal.id || state.modal.book?.id || state.modal.title || ""}` : "";
  if (root.dataset.key === key) return;
  root.dataset.key = key;
  root.innerHTML = modalHtml(state);
  if (state.modal?.autofocus) {
    state.modal.autofocus = false;
    const field = root.querySelector("input, textarea, button");
    field?.focus();
    if (field?.select && field.id === "book-title") field.select();
  }
}

function destroyMainGraph() {
  mainGraph?.destroy();
  mainGraph = null;
}

function destroyMini() {
  miniGraph?.destroy();
  miniGraph = null;
}

function graphHandlers() {
  return {
    onOpen: (node) => go(`#/note/${node.id}`),
    onCreate: (node) => {
      void (async () => {
        const note = await createNote({
          title: node.createTitle || node.title,
          bookId: node.createBookId || null,
          body: "",
        });
        state.focusTitle = true;
        state.noteMode = "write";
        go(`#/note/${note.id}`);
      })();
    },
  };
}

function mountMainGraph() {
  const canvas = document.getElementById("graph-canvas");
  if (!canvas) return;
  mainGraph = new ForceGraph(canvas, graphHandlers());
  syncGraphChrome();
}

function syncGraphChrome() {
  const model = buildGraph(state.notes, state.books, state.graphFilter);
  document.querySelectorAll("[data-graph-filter]").forEach((button) => {
    button.classList.toggle("on", button.dataset.graphFilter === state.graphFilter);
  });
  const count = document.getElementById("graph-count");
  const notes = model.nodes.filter((node) => !node.ghost).length;
  if (count) count.textContent = `${notes} ${notes === 1 ? "note" : "notes"} · ${model.edges.length} ${model.edges.length === 1 ? "link" : "links"}`;
  mainGraph?.setData(model, null);
}

function afterNote() {
  const note = noteById(state, state.route.noteId);
  if (note) note._committedTitle = note.title || "";
  updatePreview();
  updateBacklinks();
  const toolbar = document.getElementById("toolbar");
  toolbar?.addEventListener("mousedown", (event) => {
    if (event.target.closest("button")) event.preventDefault();
  });
  if (state.focusTitle) {
    const title = document.getElementById("note-title");
    title?.focus();
    title?.select();
    state.focusTitle = false;
  }
}

function updatePreview() {
  const preview = document.getElementById("note-preview");
  const body = document.getElementById("note-body");
  if (!preview) return;
  const html = renderMarkdown(body?.value || "", { titles: knownTitles(state) });
  preview.innerHTML = html || `<p class="placeholder">Your note will show here as you write.</p>`;
}

function updateBacklinks() {
  const slot = document.getElementById("backlinks");
  const note = noteById(state, document.getElementById("note-body")?.dataset.id || state.route.noteId);
  if (!slot || !note) return;
  slot.innerHTML = backlinksHtml(state, note);
}

function updateSuggest() {
  const field = document.getElementById("note-body");
  const box = document.getElementById("link-suggest");
  if (!field || !box) return;
  const context = linkContext(field.value, field.selectionStart);
  if (!context) {
    box.hidden = true;
    box.innerHTML = "";
    state.suggestIndex = 0;
    return;
  }
  const matches = matchNotes(state, context.query, 6);
  if (!matches.length) {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }
  state.suggestIndex = Math.min(state.suggestIndex, matches.length - 1);
  box.hidden = false;
  box.innerHTML = suggestHtml(matches, state, state.suggestIndex);
}

function captureEditor() {
  const body = document.getElementById("note-body");
  const title = document.getElementById("note-title");
  if (!body) return null;
  return { id: body.dataset.id, body: body.value, title: title?.value ?? "" };
}

async function persistCaptured(captured, { rename = false } = {}) {
  const note = state.notes.find((item) => item.id === captured.id && !item.deletedAt);
  if (!note) return;
  const title = captured.title.replace(/\s+/g, " ").trim();
  const body = captured.body;
  const titleChanged = title !== (note.title || "");
  const bodyChanged = body !== (note.body || "");
  if (!titleChanged && !bodyChanged && !rename) {
    state.saving = false;
    return;
  }
  const previous = note._committedTitle ?? note.title ?? "";
  if (!titleChanged && !bodyChanged) {
    note._committedTitle = title;
    state.saving = false;
    return;
  }
  note.title = title;
  note.body = body;
  note.updatedAt = nowIso();
  note.dirty = true;
  if (rename && previous && title && previous.toLowerCase() !== title.toLowerCase()) {
    for (const other of state.notes) {
      if (other.deletedAt) continue;
      const nextBody = replaceWikilink(other.body || "", previous, title);
      if (nextBody === (other.body || "")) continue;
      other.body = nextBody;
      other.updatedAt = note.updatedAt;
      other.dirty = true;
      if (other.id === note.id) {
        note.body = nextBody;
        const field = document.getElementById("note-body");
        if (field && field.dataset.id === note.id) field.value = nextBody;
      } else {
        await put("notes", other);
        await persistCards(other);
      }
    }
  }
  if (rename || !note._committedTitle) note._committedTitle = title;
  const book = bookById(state, note.bookId);
  if (book) {
    book.updatedAt = note.updatedAt;
    book.dirty = true;
    await put("books", book);
  }
  await put("notes", note);
  await persistCards(note);
  state.saving = false;
  const label = document.getElementById("save-state");
  if (label) label.textContent = "Saved on this device";
  updatePreview();
  updateBacklinks();
  queueSync();
}

async function persistCards(note) {
  const existing = state.cards.filter((card) => card.noteId === note.id);
  const next = reconcileCards(note, existing, analyze(note.body || ""));
  state.cards = state.cards.filter((card) => card.noteId !== note.id).concat(next);
  for (const card of next) {
    const prev = existing.find((item) => item.id === card.id);
    const changed = !prev || prev.deletedAt !== card.deletedAt || prev.bookId !== card.bookId || prev.text !== card.text || card.dirty;
    if (changed) await put("cards", card);
  }
  state.sessionDirty = true;
}

async function createNote({ title = "", bookId = null, body = "" }) {
  const note = {
    id: uid(),
    bookId: bookId && bookId !== "ideas" ? bookId : null,
    title,
    body,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    deletedAt: null,
    dirty: true,
  };
  state.notes.push(note);
  await put("notes", note);
  if (body) await persistCards(note);
  const book = bookById(state, note.bookId);
  if (book) {
    book.updatedAt = note.updatedAt;
    book.dirty = true;
    await put("books", book);
  }
  queueSync();
  return note;
}

async function seedLibrary() {
  const seeded = buildSeed();
  state.books.push(...seeded.books);
  state.notes.push(...seeded.notes);
  await Promise.all(seeded.books.map((book) => put("books", book)));
  for (const note of seeded.notes) {
    await put("notes", note);
    await persistCards(note);
  }
  await setMeta("seeded", true);
}

function rebuildSession() {
  const pool = state.reviewPractice ? reviewPool(state) : dueCards(state);
  state.session = pool.map((card) => card.id);
}

function toast(message) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.dataset.show = "1";
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    el.dataset.show = "0";
  }, 3200);
}

function onHash() {
  saveBodySoon.cancel();
  commitTitleSoon.cancel();
  const captured = captureEditor();
  state.route = parseRoute();
  if (state.route.name === "review") state.sessionDirty = true;
  if (state.route.name === "search") state.focusSearch = true;
  render();
  if (captured) void persistCaptured(captured, { rename: true });
}

function bindEvents() {
  document.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;
    onAction(target.dataset.action, target, event).catch((error) => {
      toast(error?.message || "Something went wrong.");
    });
  });
  document.addEventListener("submit", (event) => {
    if (event.target.id === "book-form") {
      event.preventDefault();
      void saveBookForm();
    }
  });
  document.addEventListener("input", (event) => {
    if (event.target.id === "note-body") {
      state.saving = true;
      const label = document.getElementById("save-state");
      if (label) label.textContent = "Saving…";
      updatePreview();
      updateSuggest();
      saveBodySoon();
    } else if (event.target.id === "note-title") {
      state.saving = true;
      const label = document.getElementById("save-state");
      if (label) label.textContent = "Saving…";
      const id = state.route.noteId;
      const side = document.querySelector(`[data-side-note="${CSS.escape(id)}"] .side-note-title`);
      if (side) side.textContent = event.target.value.trim() || "Untitled";
      commitTitleSoon();
    } else if (event.target.id === "search-input") {
      state.search = event.target.value;
      const results = document.getElementById("search-results");
      if (results) results.innerHTML = searchResultsHtml(state);
    } else if (event.target.id === "book-move") {
      void moveNote(event.target.value);
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && state.modal) {
      state.modal = null;
      state.pendingImport = null;
      render();
      return;
    }
    if (event.target.id === "note-title" && event.key === "Enter") {
      event.preventDefault();
      document.getElementById("note-body")?.focus();
      return;
    }
    if (event.target.id === "note-body") {
      const box = document.getElementById("link-suggest");
      const buttons = box && !box.hidden ? [...box.querySelectorAll("button")] : [];
      if (buttons.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
        event.preventDefault();
        const delta = event.key === "ArrowDown" ? 1 : -1;
        state.suggestIndex = (state.suggestIndex + delta + buttons.length) % buttons.length;
        updateSuggest();
        return;
      }
      if (buttons.length && (event.key === "Enter" || event.key === "Tab")) {
        event.preventDefault();
        applySuggestion(buttons[Math.min(state.suggestIndex, buttons.length - 1)].dataset.title);
        return;
      }
      if (event.key === "Escape" && box && !box.hidden) {
        box.hidden = true;
        return;
      }
    }
    const typing = document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (event.key === "/" && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      state.focusSearch = true;
      go("#/search");
    }
  });
  document.addEventListener("focusout", (event) => {
    if (event.target.id === "note-title") {
      commitTitleSoon.cancel();
      const captured = captureEditor();
      if (captured) void persistCaptured(captured, { rename: true });
    }
  });
  document.addEventListener("click", (event) => {
    if (event.target.id === "note-body") updateSuggest();
  });
  document.getElementById("note-body");
  document.addEventListener("keyup", (event) => {
    if (event.target.id === "note-body" && event.key === "Escape") return;
    if (event.target.id === "note-body") updateSuggest();
  });
  document.addEventListener("change", (event) => {
    if (event.target.id === "import-file" && event.target.files?.[0]) {
      const file = event.target.files[0];
      event.target.value = "";
      void importFile(file);
    }
    if (event.target.id === "book-move") void moveNote(event.target.value);
  });
  window.addEventListener("hashchange", onHash);
  window.addEventListener("online", () => {
    state.online = true;
    render();
    void runSync();
  });
  window.addEventListener("offline", () => {
    state.online = false;
    render();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      const captured = captureEditor();
      if (captured) void persistCaptured(captured, { rename: true });
    }
  });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (state.theme === "system") {
      applyTheme();
      render();
      mainGraph?.draw();
      miniGraph?.draw();
    }
  });
  window.matchMedia("(min-width: 1180px)").addEventListener("change", () => render());
}

async function onAction(action, target) {
  if (action === "stop") return;
  if (action === "close-modal") {
    state.modal = null;
    state.pendingImport = null;
    render();
    return;
  }
  if (action === "open-ideas") return go("#/ideas");
  if (action === "open-book") return go(`#/book/${encodeURIComponent(target.dataset.id)}`);
  if (action === "open-note") return go(`#/note/${encodeURIComponent(target.dataset.id)}`);
  if (action === "back") return goBack();
  if (action === "new-book") {
    state.modal = { type: "book", book: null, autofocus: true };
    render();
    return;
  }
  if (action === "edit-book") {
    const book = bookById(state, target.dataset.id);
    if (!book) return;
    state.modal = { type: "book", book: { ...book }, autofocus: true };
    render();
    return;
  }
  if (action === "new-note") {
    const bookId = target.dataset.book || (state.route.name === "book" ? state.route.bookId : "ideas");
    const note = await createNote({ bookId });
    state.focusTitle = true;
    state.noteMode = "write";
    go(`#/note/${note.id}`);
    return;
  }
  if (action === "ask-delete-note") {
    const note = noteById(state, target.dataset.id);
    if (!note) return;
    state.modal = {
      type: "confirm",
      title: `Delete “${noteTitle(note)}”?`,
      body: "The note and its review cards will leave your shelf. If you’re signed in, that deletion syncs too.",
      confirmLabel: "Delete note",
      confirmAction: "delete-note",
      id: note.id,
      autofocus: true,
    };
    render();
    return;
  }
  if (action === "delete-note") {
    await deleteNote(target.dataset.id);
    return;
  }
  if (action === "ask-delete-book") {
    const book = bookById(state, target.dataset.id);
    if (!book) return;
    state.modal = {
      type: "confirm",
      title: `Delete “${book.title}”?`,
      body: "Notes in this book will be removed. If you’re signed in, that deletion syncs too.",
      confirmLabel: "Delete book",
      confirmAction: "delete-book",
      id: book.id,
      autofocus: true,
    };
    render();
    return;
  }
  if (action === "delete-book") {
    await deleteBook(target.dataset.id);
    return;
  }
  if (action === "mode") {
    state.noteMode = target.dataset.mode === "read" ? "read" : "write";
    const split = document.querySelector(".note-split");
    if (split) split.dataset.mode = state.noteMode;
    document.querySelectorAll("[data-action='mode']").forEach((button) => {
      button.classList.toggle("on", button.dataset.mode === state.noteMode);
    });
    if (state.noteMode === "write") document.getElementById("note-body")?.focus();
    return;
  }
  if (action === "format") {
    applyFormat(target.dataset.format);
    return;
  }
  if (action === "suggest-link") {
    applySuggestion(target.dataset.title);
    return;
  }
  if (action === "open-link") {
    await openLink(target.dataset.title);
    return;
  }
  if (action === "search-tag") {
    state.search = `#${target.dataset.tag}`;
    state.focusSearch = true;
    go("#/search");
    return;
  }
  if (action === "toggle-theme") {
    await setTheme(state.appearance === "dark" ? "light" : "dark");
    return;
  }
  if (action === "set-theme") {
    await setTheme(target.dataset.theme);
    return;
  }
  if (action === "graph-filter") {
    state.graphFilter = target.dataset.id || "all";
    if (state.route.name !== "graph") go("#/graph");
    else if (mainGraph) syncGraphChrome();
    else render();
    return;
  }
  if (action === "open-full-graph") {
    const note = noteById(state, state.route.noteId);
    state.graphFilter = note ? (inIdeas(state, note) ? "ideas" : note.bookId) : "all";
    go("#/graph");
    return;
  }
  if (action === "toggle-pane") {
    state.paneOpen = !state.paneOpen;
    render();
    return;
  }
  if (action === "review-book") {
    state.reviewBook = target.dataset.id || "all";
    state.sessionDirty = true;
    render();
    return;
  }
  if (action === "toggle-highlights") {
    state.includeHighlights = !state.includeHighlights;
    state.sessionDirty = true;
    render();
    return;
  }
  if (action === "toggle-practice") {
    state.reviewPractice = !state.reviewPractice;
    state.sessionDirty = true;
    render();
    return;
  }
  if (action === "grade") {
    await gradeCard(target.dataset.grade);
    return;
  }
  if (action === "export-backup") {
    await exportBackup();
    return;
  }
  if (action === "pick-import") {
    document.getElementById("import-file")?.click();
    return;
  }
  if (action === "import-merge") {
    await applyImport("merge");
    return;
  }
  if (action === "import-replace") {
    await applyImport("replace");
    return;
  }
  if (action === "magic-link") return void authAction("magic");
  if (action === "password-sign-in") return void authAction("sign-in");
  if (action === "password-sign-up") return void authAction("sign-up");
  if (action === "sign-out") {
    try {
      await signOut();
      state.sync.email = "";
      state.sync.status = "signed-out";
      state.sync.message = "";
      toast("Signed out. Notes stay on this device.");
      render();
    } catch (error) {
      toast(error.message);
    }
    return;
  }
  if (action === "sync-now") {
    await runSync({ manual: true });
  }
}

function goBack() {
  if (state.route.name === "note") {
    const note = noteById(state, state.route.noteId);
    if (note?.bookId && bookById(state, note.bookId)) go(`#/book/${note.bookId}`);
    else go("#/ideas");
    return;
  }
  go("#/");
}

async function saveBookForm() {
  const form = document.getElementById("book-form");
  if (!form) return;
  const data = new FormData(form);
  const title = String(data.get("title") || "").trim();
  if (!title) {
    toast("A book needs a title.");
    return;
  }
  const custom = String(data.get("emojiCustom") || "").trim();
  const emoji = [...(custom || String(data.get("emoji") || "📖"))].slice(0, 4).join("") || "📖";
  const color = String(data.get("color") || "#e0a045");
  const author = String(data.get("author") || "").trim();
  const existing = state.modal?.book?.id ? bookById(state, state.modal.book.id) : null;
  if (existing) {
    existing.title = title;
    existing.author = author;
    existing.emoji = emoji;
    existing.color = color;
    existing.updatedAt = nowIso();
    existing.dirty = true;
    await put("books", existing);
    toast("Book saved");
  } else {
    const book = {
      id: uid(),
      title,
      author,
      emoji,
      color,
      createdAt: nowIso(),
      updatedAt: nowIso(),
      deletedAt: null,
      dirty: true,
    };
    state.books.push(book);
    await put("books", book);
    state.modal = null;
    queueSync();
    go(`#/book/${book.id}`);
    return;
  }
  state.modal = null;
  queueSync();
  render();
}

async function deleteNote(id) {
  const note = state.notes.find((item) => item.id === id);
  if (!note) return;
  const stamp = nowIso();
  note.deletedAt = stamp;
  note.updatedAt = stamp;
  note.dirty = true;
  await put("notes", note);
  for (const card of state.cards.filter((item) => item.noteId === id && !item.deletedAt)) {
    card.deletedAt = stamp;
    card.updatedAt = stamp;
    card.dirty = true;
    await put("cards", card);
  }
  state.modal = null;
  state.sessionDirty = true;
  queueSync();
  toast("Note deleted");
  if (note.bookId && bookById(state, note.bookId)) go(`#/book/${note.bookId}`);
  else go("#/ideas");
}

async function deleteBook(id) {
  const book = state.books.find((item) => item.id === id);
  if (!book) return;
  const stamp = nowIso();
  book.deletedAt = stamp;
  book.updatedAt = stamp;
  book.dirty = true;
  await put("books", book);
  for (const note of state.notes.filter((item) => item.bookId === id && !item.deletedAt)) {
    note.deletedAt = stamp;
    note.updatedAt = stamp;
    note.dirty = true;
    await put("notes", note);
    for (const card of state.cards.filter((item) => item.noteId === note.id && !item.deletedAt)) {
      card.deletedAt = stamp;
      card.updatedAt = stamp;
      card.dirty = true;
      await put("cards", card);
    }
  }
  state.modal = null;
  state.sessionDirty = true;
  queueSync();
  toast("Book deleted");
  go("#/");
}

async function moveNote(value) {
  const note = noteById(state, state.route.noteId);
  if (!note) return;
  const bookId = value || null;
  if ((note.bookId || null) === bookId) return;
  note.bookId = bookId;
  note.updatedAt = nowIso();
  note.dirty = true;
  await put("notes", note);
  await persistCards(note);
  queueSync();
  const back = document.querySelector(".text-back span");
  const book = bookById(state, note.bookId);
  if (back) back.textContent = book ? book.title : "Ideas";
  render();
}

async function openLink(title) {
  saveBodySoon.cancel();
  const captured = captureEditor();
  if (captured) await persistCaptured(captured, { rename: true });
  const current = noteById(state, state.route.noteId);
  const found = resolveNote(state, title, current?.bookId ?? null);
  if (found) {
    go(`#/note/${found.id}`);
    return;
  }
  const note = await createNote({ title: title.trim(), bookId: current?.bookId ?? null, body: "" });
  state.focusTitle = false;
  state.noteMode = "write";
  go(`#/note/${note.id}`);
}

function applySuggestion(title) {
  const field = document.getElementById("note-body");
  if (!field || !title) return;
  const context = linkContext(field.value, field.selectionStart);
  if (!context) return;
  const insert = `[[${title}]]`;
  field.value = field.value.slice(0, context.start) + insert + field.value.slice(field.selectionStart);
  const caret = context.start + insert.length;
  field.setSelectionRange(caret, caret);
  field.focus();
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

function applyFormat(format) {
  const field = document.getElementById("note-body");
  if (!field) return;
  const start = field.selectionStart;
  const end = field.selectionEnd;
  const value = field.value;
  const selected = value.slice(start, end);
  let next = value;
  let caretStart = start;
  let caretEnd = end;
  const wrap = (before, after, placeholder) => {
    const inner = selected || placeholder;
    next = value.slice(0, start) + before + inner + after + value.slice(end);
    caretStart = start + before.length;
    caretEnd = caretStart + inner.length;
  };
  if (format === "bold") wrap("**", "**", "bold");
  else if (format === "italic") wrap("*", "*", "italic");
  else if (format === "highlight") wrap("==", "==", "keep this line");
  else if (format === "link") wrap("[[", "]]", "Note title");
  else if (format === "takeaway") wrap("\n:::takeaway\n", "\n:::\n", "What you want to remember");
  else if (format === "heading") {
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    next = `${value.slice(0, lineStart)}## ${value.slice(lineStart)}`;
    caretStart = caretEnd = start + 3;
  } else if (format === "list" || format === "quote") {
    const prefix = format === "list" ? "- " : "> ";
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    const lineEnd = value.indexOf("\n", end);
    const stop = lineEnd === -1 ? value.length : lineEnd;
    const block = value.slice(lineStart, stop).split("\n").map((line) => (line.startsWith(prefix) ? line : prefix + line)).join("\n");
    next = value.slice(0, lineStart) + block + value.slice(stop);
    caretStart = lineStart;
    caretEnd = lineStart + block.length;
  }
  field.value = next;
  field.focus();
  field.setSelectionRange(caretStart, caretEnd);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

async function gradeCard(grade) {
  const id = state.session[0];
  const card = state.cards.find((item) => item.id === id);
  if (!card) return;
  const next = schedule(card, grade);
  Object.assign(card, next);
  await put("cards", card);
  state.session.shift();
  if (grade === "again") state.session.splice(Math.min(state.session.length, 2), 0, id);
  queueSync();
  const gap = formatGap(new Date(next.dueAt).getTime() - Date.now());
  toast(grade === "again" ? "Again in 10 min" : `Next review in ${gap}`);
  render();
}

async function setTheme(theme) {
  state.theme = theme === "light" || theme === "dark" ? theme : "system";
  applyTheme();
  await setMeta("theme", state.theme);
  render();
  mainGraph?.draw();
  miniGraph?.draw();
}

async function exportBackup() {
  try {
    const captured = captureEditor();
    if (captured) await persistCaptured(captured, { rename: true });
    const bytes = await buildBackupZip(state.books, state.notes, state.cards);
    downloadBlob(new Blob([bytes], { type: "application/zip" }), `marginalia-${new Date().toISOString().slice(0, 10)}.zip`);
    toast("Backup downloaded");
  } catch (error) {
    toast(error.message || "Could not make a backup.");
  }
}

async function importFile(file) {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const data = await parseBackup(bytes, file.name);
    state.pendingImport = data;
    state.modal = {
      type: "import",
      autofocus: true,
      counts: {
        books: data.books.filter((book) => !book.deletedAt).length,
        notes: data.notes.filter((note) => !note.deletedAt).length,
      },
    };
    render();
  } catch (error) {
    toast(error.message || "Could not read that file.");
  }
}

async function applyImport(mode) {
  const incoming = state.pendingImport;
  if (!incoming) return;
  const stamp = nowIso();
  if (mode === "replace") {
    const ids = {
      books: new Set(incoming.books.map((row) => row.id)),
      notes: new Set(incoming.notes.map((row) => row.id)),
      cards: new Set(incoming.cards.map((row) => row.id)),
    };
    for (const name of ["books", "notes", "cards"]) {
      for (const row of state[name]) {
        if (!ids[name].has(row.id) && !row.deletedAt) {
          row.deletedAt = stamp;
          row.updatedAt = stamp;
          row.dirty = true;
          await put(name, row);
        }
      }
    }
    for (const row of [...incoming.books, ...incoming.notes, ...incoming.cards]) row.updatedAt = stamp;
  }
  await mergeRows("books", incoming.books);
  await mergeRows("notes", incoming.notes);
  await mergeRows("cards", incoming.cards);
  for (const note of state.notes.filter((item) => !item.deletedAt)) await persistCards(note);
  state.pendingImport = null;
  state.modal = null;
  state.sessionDirty = true;
  queueSync();
  toast(mode === "replace" ? "Replaced the notes on this device" : "Merged the backup");
  render();
}

async function mergeRows(store, rows) {
  for (const row of rows) {
    const list = state[store];
    const local = list.find((item) => item.id === row.id);
    if (!local) {
      list.push(row);
      await put(store, row);
    } else if (timeValue(row.updatedAt) >= timeValue(local.updatedAt)) {
      Object.assign(local, row);
      await put(store, local);
    }
  }
}

async function authAction(kind) {
  const form = document.getElementById("auth-form");
  if (!form) return;
  const email = form.email.value.trim();
  const password = form.password.value;
  if (!email) {
    toast("Enter the email you want to use.");
    return;
  }
  state.sync.message = "";
  try {
    if (kind === "magic") {
      await signInWithMagicLink(email);
      const message = "Check your email and open the link on this device. That signs you in.";
      state.sync.message = message;
      state.sync.messageTone = "info";
      toast(message);
    } else if (kind === "sign-in") {
      if (password.length < 6) {
        toast("Enter the password for this account, or use an email link.");
        return;
      }
      await signInWithPassword(email, password);
      state.sync.message = "";
      toast("Signed in");
    } else {
      if (password.length < 6) {
        toast("Use a password of at least 6 characters, or email yourself a link.");
        return;
      }
      const result = await signUpWithPassword(email, password);
      const message = result.alreadyRegistered
        ? "That email already has an account. Sign in, or email yourself a link. If you never confirmed it, check your inbox first."
        : result.needsConfirmation
          ? "Check your email to confirm this account. Open that message, then come back here and sign in."
          : "";
      state.sync.message = message;
      state.sync.messageTone = "info";
      toast(message || "Account created. You're signed in.");
    }
    render();
  } catch (error) {
    state.sync.message = error.message;
    state.sync.messageTone = "error";
    toast(error.message);
    render();
  }
}

async function bootSync() {
  const config = readConfig();
  state.sync.configured = config.configured;
  if (!config.configured) {
    state.sync.status = "disabled";
    return;
  }
  try {
    await initSync();
    const session = await currentSession();
    applySession(session);
    onAuth((_event, next) => {
      applySession(next);
      render();
      if (next?.user) void runSync();
    });
    watchSync(() => runSync());
    if (session?.user) await runSync();
    else render();
  } catch {
    state.sync.status = "error";
    state.sync.message = "Sign-in is unavailable right now. Your notes stay on this device.";
    state.sync.messageTone = "error";
    render();
  }
}

function applySession(session) {
  state.sync.email = session?.user?.email || "";
  state.sync.status = state.sync.email ? "synced" : "signed-out";
  if (!state.sync.email) state.sync.message = "";
}

async function runSync({ manual = false } = {}) {
  if (!state.sync.configured || !state.sync.email) return;
  if (!navigator.onLine) {
    state.sync.status = "offline";
    if (manual) toast("You’re offline. Notes stay on this device.");
    render();
    return;
  }
  const captured = captureEditor();
  if (captured) await persistCaptured(captured, { rename: true });
  state.sync.status = "syncing";
  render();
  try {
    const result = await syncNow();
    if (result.signedOut) {
      state.sync.email = "";
      state.sync.status = "signed-out";
    } else if (result.offline) {
      state.sync.status = "offline";
    } else if (result.ok) {
      state.sync.status = "synced";
      state.sync.lastAt = result.lastAt;
      state.sync.message = "";
      if (result.changed) await reloadFromDb(captured);
      if (manual) toast("Synced");
    }
  } catch (error) {
    state.sync.status = "error";
    state.sync.message = /row-level|permission|jwt/i.test(error.message || "")
      ? "Sync was refused. Check that the SQL from the setup guide has been run."
      : error.message || "Sync didn’t finish.";
    state.sync.messageTone = "error";
    if (manual) toast(state.sync.message);
  }
  render();
}

async function reloadFromDb(captured) {
  const before = captured ? state.notes.find((note) => note.id === captured.id) : null;
  const unsaved = Boolean(
    before && captured && (captured.body !== (before.body || "") || captured.title.replace(/\s+/g, " ").trim() !== (before.title || "")),
  );
  const data = await loadLibrary();
  state.books = data.books;
  state.notes = data.notes;
  state.cards = data.cards;
  state.sessionDirty = true;
  if (!captured) return;
  const note = state.notes.find((item) => item.id === captured.id && !item.deletedAt);
  const field = document.getElementById("note-body");
  if (unsaved && note) {
    note.title = captured.title.replace(/\s+/g, " ").trim();
    note.body = captured.body;
    note.updatedAt = nowIso();
    note.dirty = true;
    await put("notes", note);
    await persistCards(note);
    return;
  }
  if (note && field && field.dataset.id === note.id && document.activeElement !== field) {
    field.value = note.body || "";
    const title = document.getElementById("note-title");
    if (title) title.value = note.title || "";
    updatePreview();
    updateBacklinks();
  }
}

async function init() {
  try {
    state.theme = localStorage.getItem("marginalia-theme") || "system";
  } catch {
    state.theme = "system";
  }
  applyTheme();
  bindEvents();
  try {
    const data = await loadLibrary();
    state.books = data.books;
    state.notes = data.notes;
    state.cards = data.cards;
    if (data.theme) state.theme = data.theme;
    if (!data.seeded && state.books.length === 0 && state.notes.length === 0) await seedLibrary();
  } catch (error) {
    document.getElementById("main").innerHTML = `<div class="page"><div class="empty-panel"><h1>Marginalia couldn’t open its notebook.</h1><p>${String(error.message || "Something went wrong with on-device storage.")}</p></div></div>`;
    return;
  }
  state.route = parseRoute();
  render();
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
  void bootSync();
}

init();
