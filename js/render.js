import { icons } from "./icons.js";
import { intervalLabel } from "./review.js";
import {
  activeBooks,
  backlinks,
  bookById,
  bookName,
  dueCount,
  excerpt,
  inIdeas,
  noteById,
  notesIn,
  searchNotes,
  takeawayCount,
} from "./model.js";
import { ago, BOOK_COLORS, BOOK_EMOJI, escapeHtml as e, IDEAS_COLOR, noteTitle, plural, safeColor } from "./util.js";

export function sidebarHtml(state) {
  const space = sidebarSpace(state);
  const notes = space ? notesIn(state, space) : [];
  const count = dueCount(state);
  return `
    <a class="brand" href="#/">
      <span class="mark" aria-hidden="true"></span>
      <span class="brand-text">
        <strong>Marginalia</strong>
        <em>Reading notes</em>
      </span>
    </a>
    <nav class="side-nav" aria-label="Primary">
      ${navLink("#/", "library", "Library", icons.library, state)}
      ${navLink("#/search", "search", "Search", icons.search, state)}
      ${navLink("#/review", "review", "Review", icons.review, state, count)}
      ${navLink("#/graph", "graph", "Graph", icons.graph, state)}
    </nav>
    <div class="side-scroll">
      <p class="side-label">Books</p>
      <button type="button" class="side-book ${space === "ideas" ? "on" : ""}" data-action="open-ideas">
        <span class="swatch" style="--book:${IDEAS_COLOR}">✨</span>
        <span>Ideas</span>
      </button>
      ${activeBooks(state)
        .map(
          (book) => `
            <button type="button" class="side-book ${space === book.id ? "on" : ""}" data-action="open-book" data-id="${e(book.id)}">
              <span class="swatch" style="--book:${safeColor(book.color)}">${e(book.emoji || "📖")}</span>
              <span>${e(book.title)}</span>
            </button>`,
        )
        .join("")}
      <button type="button" class="side-add" data-action="new-book">${icons.plus}<span>New book</span></button>
      ${
        space
          ? `<p class="side-label notes-label">${e(space === "ideas" ? "Ideas" : bookById(state, space)?.title || "Notes")}</p>
            ${notes
              .map((note) => {
                const current = state.route.name === "note" && state.route.noteId === note.id;
                return `<button type="button" class="side-note ${current ? "on" : ""}" data-side-note="${e(note.id)}" data-action="open-note" data-id="${e(note.id)}"><span class="side-note-title">${e(noteTitle(note))}</span></button>`;
              })
              .join("") || `<p class="side-empty">No notes yet</p>`}`
          : ""
      }
    </div>
    <footer class="side-foot">
      <p class="sync-line">${e(syncLine(state))}</p>
      <div class="side-foot-row">
        <button type="button" class="text-btn" data-action="toggle-theme">${state.appearance === "dark" ? icons.sun : icons.moon}<span>${state.appearance === "dark" ? "Light" : "Dark"}</span></button>
        <a class="text-btn" href="#/settings">${icons.gear}<span>Settings</span></a>
      </div>
    </footer>`;
}

export function tabbarHtml(state) {
  const count = dueCount(state);
  return `
    ${tab("#/", "library", "Library", icons.library, state)}
    ${tab("#/search", "search", "Search", icons.search, state)}
    ${tab("#/review", "review", "Review", icons.review, state, count)}
    ${tab("#/graph", "graph", "Graph", icons.graph, state)}`;
}

export function mainHtml(state) {
  const route = state.route.name;
  if (route === "book") return bookPage(state);
  if (route === "note") return notePage(state);
  if (route === "graph") return graphPage(state);
  if (route === "review") return reviewPage(state);
  if (route === "search") return searchPage(state);
  if (route === "settings") return settingsPage(state);
  return libraryPage(state);
}

export function paneHtml(state, note) {
  return `
    <div class="pane-head">
      <p class="kicker">Map</p>
      <h2 id="pane-title">${e(bookName(state, note))}</h2>
    </div>
    <div class="pane-stage"><canvas id="mini-graph" aria-label="Notes linked in this book"></canvas></div>
    <button type="button" class="text-btn pane-open" data-action="open-full-graph">Open the full graph</button>`;
}

export function modalHtml(state) {
  const modal = state.modal;
  if (!modal) return "";
  if (modal.type === "book") return bookModal(modal.book);
  if (modal.type === "confirm") return confirmModal(modal);
  if (modal.type === "import") return importModal(modal);
  return "";
}

export function searchResultsHtml(state) {
  const query = state.search.trim();
  const results = searchNotes(state, query);
  if (!results.length) {
    return `<p class="empty-copy">Nothing matches “${e(query)}”.</p>`;
  }
  const heading = query ? "" : `<p class="side-label">Recent notes</p>`;
  return `${heading}<ul class="results">${results
    .map((result) => {
      const note = result.note;
      return `<li><button type="button" data-action="open-note" data-id="${e(note.id)}">
        <span class="result-book"><i style="background:${safeColor(bookById(state, note.bookId)?.color || IDEAS_COLOR)}"></i>${e(bookName(state, note))}</span>
        <strong>${highlight(noteTitle(note), query)}</strong>
        <span>${highlight(result.snippet, query)}</span>
      </button></li>`;
    })
    .join("")}</ul>`;
}

export function backlinksHtml(state, note) {
  const links = backlinks(state, note);
  if (!links.length) return `<h2>Backlinks</h2><p class="empty-copy">Nothing points here yet.</p>`;
  return `<h2>Backlinks</h2><ul class="backlink-list">${links
    .map(
      (item) =>
        `<li><button type="button" data-action="open-note" data-id="${e(item.id)}"><strong>${e(noteTitle(item))}</strong><span>${e(bookName(state, item))}</span></button></li>`,
    )
    .join("")}</ul>`;
}

export function suggestHtml(notes, state, activeIndex) {
  return notes
    .map((note, index) => {
      const title = noteTitle(note);
      return `<button type="button" class="${index === activeIndex ? "on" : ""}" data-action="suggest-link" data-title="${e(title)}"><strong>${e(title)}</strong><small>${e(bookName(state, note))}</small></button>`;
    })
    .join("");
}

function libraryPage(state) {
  const books = activeBooks(state);
  const ideas = notesIn(state, "ideas");
  const due = dueCount(state);
  const cards = books
    .map((book, index) => {
      const notes = notesIn(state, book.id);
      const takes = takeawayCount(
        state,
        notes.map((note) => note.id),
      );
      return `<article class="book-card" style="--book:${safeColor(book.color)}; animation-delay:${index * 40}ms">
        <button type="button" class="book-open" data-action="open-book" data-id="${e(book.id)}">
          <span class="book-emoji" aria-hidden="true">${e(book.emoji || "📖")}</span>
          <h2>${e(book.title)}</h2>
          <p class="author">${e(book.author || "No author yet")}</p>
          <p class="meta">${e(plural(notes.length, "note"))}${takes ? ` · ${e(plural(takes, "takeaway"))}` : ""}</p>
        </button>
        <button type="button" class="book-edit" data-action="edit-book" data-id="${e(book.id)}" aria-label="Edit ${e(book.title)}">Edit</button>
      </article>`;
    })
    .join("");
  return page(
    state,
    "library-page",
    `
      <header class="page-head">
        <div>
          <p class="kicker">Library</p>
          <h1>Your shelf</h1>
          <p class="lede">A place for each book, and for what you noticed.</p>
        </div>
        <button type="button" class="btn primary" data-action="new-book">${icons.plus}<span>New book</span></button>
      </header>
      ${due ? `<a class="due-strip" href="#/review"><strong>${due}</strong> to review today</a>` : ""}
      <button type="button" class="ideas-banner" data-action="open-ideas">
        <span class="book-emoji" aria-hidden="true">✨</span>
        <span>
          <strong>Ideas</strong>
          <small>Unsorted notes, not tied to a book yet.</small>
        </span>
        <em>${ideas.length}</em>
      </button>
      ${
        books.length
          ? `<div class="book-grid">${cards}</div>`
          : `<div class="empty-panel"><h2>The shelf is clear</h2><p>Add a book when you start reading. Ideas can hold notes until then.</p></div>`
      }`,
  );
}

function bookPage(state) {
  const id = state.route.bookId;
  if (id !== "ideas" && !bookById(state, id)) return missing("This book is not on your shelf.");
  const book = bookById(state, id);
  const notes = notesIn(state, id);
  const title = book ? book.title : "Ideas";
  const author = book ? book.author : "Unsorted";
  const emoji = book ? book.emoji || "📖" : "✨";
  const color = book ? safeColor(book.color) : IDEAS_COLOR;
  return page(
    state,
    "book-page",
    `
      <header class="book-hero" style="--book:${color}">
        <div class="hero-top">
          <button type="button" class="icon-btn" data-action="back" aria-label="Back">${icons.back}</button>
          <div class="hero-actions">
            ${book ? `<button type="button" class="btn" data-action="edit-book" data-id="${e(book.id)}">Edit</button>` : ""}
            <button type="button" class="btn primary" data-action="new-note" data-book="${e(id)}">${icons.plus}<span>New note</span></button>
          </div>
        </div>
        <div class="hero-id">
          <span class="hero-emoji">${e(emoji)}</span>
          <div>
            <p class="kicker">${book ? "Book" : "Unsorted"}</p>
            <h1>${e(title)}</h1>
            <p class="author">${e(author || "Notes in the margins")}</p>
          </div>
        </div>
      </header>
      ${
        notes.length
          ? `<ul class="note-list">${notes
              .map((note) => {
                const takes = takeawayCount(state, [note.id]);
                return `<li><button type="button" class="note-row" data-action="open-note" data-id="${e(note.id)}">
                  <strong>${e(noteTitle(note))}</strong>
                  <span class="excerpt">${e(excerpt(note.body))}</span>
                  <small>${takes ? `${e(plural(takes, "takeaway"))} · ` : ""}${e(ago(note.updatedAt))}</small>
                </button></li>`;
              })
              .join("")}</ul>`
          : `<div class="empty-panel"><h2>No notes yet</h2><p>Write what you think, not only what the page said.</p><button type="button" class="btn primary" data-action="new-note" data-book="${e(id)}">Write the first note</button></div>`
      }`,
  );
}

function notePage(state) {
  const note = noteById(state, state.route.noteId);
  if (!note) return missing("This note is gone.");
  const book = bookById(state, note.bookId);
  const books = activeBooks(state);
  return page(
    state,
    "note-page",
    `
      <div class="note-bar">
        <button type="button" class="text-back" data-action="back">${icons.back}<span>${e(book ? book.title : "Ideas")}</span></button>
        <span id="save-state" class="save-state">${state.saving ? "Saving…" : "Saved on this device"}</span>
        <div class="note-bar-actions">
          <label class="move-label">
            <span class="sr">Book</span>
            <select id="book-move" aria-label="Move note to">
              <option value="" ${note.bookId ? "" : "selected"}>Ideas</option>
              ${books.map((item) => `<option value="${e(item.id)}" ${item.id === note.bookId ? "selected" : ""}>${e(item.title)}</option>`).join("")}
            </select>
          </label>
          <button type="button" class="btn pane-toggle" data-action="toggle-pane" aria-pressed="${state.paneOpen ? "true" : "false"}">Map</button>
          <button type="button" class="icon-btn danger" data-action="ask-delete-note" data-id="${e(note.id)}" aria-label="Delete note">${icons.trash}</button>
        </div>
      </div>
      <input id="note-title" class="note-title" value="${e(note.title || "")}" placeholder="Title" autocomplete="off" autocapitalize="words" enterkeyhint="next" aria-label="Note title">
      <div class="mode-switch" role="tablist" aria-label="Editor mode">
        <button type="button" data-action="mode" data-mode="write" class="${state.noteMode === "write" ? "on" : ""}">Write</button>
        <button type="button" data-action="mode" data-mode="read" class="${state.noteMode === "read" ? "on" : ""}">Read</button>
      </div>
      <div class="note-split" data-mode="${e(state.noteMode)}">
        <div class="write-col">
          <div class="toolbar" id="toolbar">
            ${tool("heading", "Heading")}
            ${tool("bold", "Bold")}
            ${tool("italic", "Italic")}
            ${tool("list", "List")}
            ${tool("quote", "Quote")}
            ${tool("takeaway", "Takeaway")}
            ${tool("highlight", "Highlight")}
            ${tool("link", "Link")}
          </div>
          <div id="link-suggest" class="suggest" hidden></div>
          <textarea id="note-body" data-id="${e(note.id)}" placeholder="Write in the margin…" autocapitalize="sentences" spellcheck="true">${e(note.body || "")}</textarea>
        </div>
        <article id="note-preview" class="read-col prose" aria-live="polite"></article>
      </div>
      <section id="backlinks" class="backlinks"></section>`,
  );
}

function graphPage(state) {
  const modelCount = state.graphSummary || "";
  return page(
    state,
    "graph-page",
    `
      <div class="graph-bar">
        <div>
          <p class="kicker">Graph</p>
          <h1>How the notes connect</h1>
          <p id="graph-count" class="lede">${e(modelCount)}</p>
        </div>
        <div class="chip-row" role="tablist" aria-label="Filter the graph">
          ${filterChip("all", "All", state.graphFilter, "#c4b39a")}
          ${filterChip("ideas", "Ideas", state.graphFilter, IDEAS_COLOR)}
          ${activeBooks(state)
            .map((book) => filterChip(book.id, book.title, state.graphFilter, safeColor(book.color)))
            .join("")}
        </div>
      </div>
      <div class="graph-stage">
        <canvas id="graph-canvas" class="graph-canvas" aria-label="Force-directed graph of notes"></canvas>
        <p class="graph-hint">Drag to pan · scroll or pinch to zoom · tap a note</p>
      </div>`,
  );
}

function reviewPage(state) {
  const id = state.session[0];
  const card = state.cards.find((item) => item.id === id && !item.deletedAt);
  const left = state.session.length;
  const note = card ? noteById(state, card.noteId) : null;
  const filters = `
    <div class="chip-row" aria-label="Which book to review">
      ${filterChip("all", "All books", state.reviewBook, "#c4b39a", "review-book")}
      ${filterChip("ideas", "Ideas", state.reviewBook, IDEAS_COLOR, "review-book")}
      ${activeBooks(state)
        .map((book) => filterChip(book.id, book.title, state.reviewBook, safeColor(book.color), "review-book"))
        .join("")}
    </div>
    <div class="review-toggles">
      <button type="button" class="btn ${state.includeHighlights ? "on" : ""}" data-action="toggle-highlights" aria-pressed="${state.includeHighlights ? "true" : "false"}">Highlights ${state.includeHighlights ? "on" : "off"}</button>
      <button type="button" class="btn ${state.reviewPractice ? "on" : ""}" data-action="toggle-practice" aria-pressed="${state.reviewPractice ? "true" : "false"}">${state.reviewPractice ? "Showing everything" : "Review everything"}</button>
    </div>`;
  let body = "";
  if (!card || !note) {
    body = `<div class="empty-panel review-empty">
      <h2>${state.reviewPractice ? "That’s the end of this pass" : "Nothing due today"}</h2>
      <p>${state.reviewPractice ? "Come back when you want another look." : "Takeaways wait here when they’re ready. Write one with the Takeaway button in a note."}</p>
    </div>`;
  } else {
    const book = bookById(state, note.bookId);
    body = `
      <p class="review-left">${left} left</p>
      <article class="review-card" style="--book:${safeColor(book?.color || IDEAS_COLOR)}">
        <p class="book-pill"><i style="background:${safeColor(book?.color || IDEAS_COLOR)}"></i>${e(book ? book.title : "Ideas")}${card.kind === "highlight" ? " · Highlight" : ""}</p>
        <p class="review-text">${e(card.text).replace(/\n/g, "<br>")}</p>
        <button type="button" class="source-link" data-action="open-note" data-id="${e(note.id)}">From “${e(noteTitle(note))}”</button>
      </article>
      <div class="grades">
        ${gradeButton("again", "Again", intervalLabel(card, "again"), "ghost")}
        ${gradeButton("good", "Good", intervalLabel(card, "good"), "primary")}
        ${gradeButton("easy", "Easy", intervalLabel(card, "easy"), "easy")}
      </div>`;
  }
  return page(
    state,
    "review-page",
    `
      <header class="page-head">
        <div>
          <p class="kicker">Review</p>
          <h1>${state.reviewPractice ? "Every takeaway" : "Due today"}</h1>
        </div>
      </header>
      ${filters}
      <div class="review-stage">${body}</div>`,
  );
}

function searchPage(state) {
  return page(
    state,
    "search-page",
    `
      <header class="page-head">
        <div>
          <p class="kicker">Search</p>
          <h1>Find a line</h1>
        </div>
      </header>
      <div class="search-box">
        <label class="sr" for="search-input">Search notes</label>
        <input id="search-input" value="${e(state.search)}" placeholder="Titles, words, #tags" enterkeyhint="search" autocapitalize="off" autocomplete="off">
      </div>
      <div id="search-results">${searchResultsHtml(state)}</div>`,
  );
}

function settingsPage(state) {
  const sync = state.sync;
  let account = "";
  if (!sync.configured) {
    account = `<p>Sign-in isn’t set up, so nothing leaves this device. When you add a free Supabase project, a sign-in form will appear here.</p>
      <p class="fine">On a computer, the steps are in <code>docs/SYNC_SETUP.md</code> in the Marginalia project. You only need the project URL and the anon key. Never the service role key.</p>`;
  } else if (sync.email) {
    account = `<p class="signed-in">Signed in as <strong>${e(sync.email)}</strong></p>
      <p>${e(syncStatusCopy(state))}</p>
      ${syncNote(sync)}
      <div class="button-row">
        <button type="button" class="btn primary" data-action="sync-now">Sync now</button>
        <button type="button" class="btn" data-action="sign-out">Sign out</button>
      </div>`;
  } else {
    account = `<p>Sign in to keep this shelf on your phone and your computer. Notes still save here if you’re offline.</p>
      <p class="fine">A new account has to be confirmed. After you create one, check your email before the first password sign-in. An email link signs you in when you open it on this device.</p>
      <form id="auth-form" class="stack-form">
        <label>Email<input name="email" type="email" autocomplete="username" inputmode="email" required placeholder="you@example.com"></label>
        <label>Password <span class="fine">for email and password. Leave it blank to use a link instead.</span><input name="password" type="password" autocomplete="current-password" placeholder="At least 6 characters"></label>
        ${syncNote(sync)}
        <div class="button-row">
          <button type="button" class="btn primary" data-action="magic-link">Email me a link</button>
          <button type="button" class="btn" data-action="password-sign-in">Sign in</button>
          <button type="button" class="btn" data-action="password-sign-up">Create account</button>
        </div>
      </form>`;
  }
  return page(
    state,
    "settings-page",
    `
      <header class="page-head">
        <div>
          <p class="kicker">Settings</p>
          <h1>Marginalia</h1>
          <p class="lede">Notes live on this device first.</p>
        </div>
      </header>
      <section class="panel">
        <h2>Appearance</h2>
        <div class="segmented theme-switch">
          ${themeButton(state, "system", "System")}
          ${themeButton(state, "light", "Light")}
          ${themeButton(state, "dark", "Dark")}
        </div>
      </section>
      <section class="panel">
        <h2>Backup</h2>
        <p>Download a zip of your books, notes, and review progress. You can bring it back later.</p>
        <div class="button-row">
          <button type="button" class="btn primary" data-action="export-backup">Download backup</button>
          <button type="button" class="btn" data-action="pick-import">Import backup</button>
        </div>
        <input id="import-file" class="sr-file" type="file" accept=".json,.zip,application/json,application/zip">
      </section>
      <section class="panel">
        <h2>Sync</h2>
        ${account}
      </section>`,
  );
}

function bookModal(book) {
  const editing = Boolean(book?.id);
  const emoji = book?.emoji || "📖";
  const color = safeColor(book?.color || "#e0a045");
  return backdrop(`
    <form id="book-form" class="modal" role="dialog" aria-modal="true" aria-labelledby="book-modal-title" data-action="stop">
      <div class="modal-head">
        <h2 id="book-modal-title">${editing ? "Edit book" : "New book"}</h2>
        <button type="button" class="icon-btn" data-action="close-modal" aria-label="Close">${icons.close}</button>
      </div>
      <label>Title<input id="book-title" name="title" required maxlength="160" value="${e(book?.title || "")}" placeholder="The book you’re reading"></label>
      <label>Author <span class="fine">optional</span><input name="author" maxlength="160" value="${e(book?.author || "")}" placeholder="Author"></label>
      <fieldset>
        <legend>Color</legend>
        <div class="choice-row">
          ${BOOK_COLORS.map(
            (item) =>
              `<label class="color-choice"><input type="radio" name="color" value="${item.hex}" ${item.hex === color ? "checked" : ""}><span style="background:${item.hex}"></span></label>`,
          ).join("")}
        </div>
      </fieldset>
      <fieldset>
        <legend>Emoji</legend>
        <div class="choice-row emoji-row">
          ${BOOK_EMOJI.slice(0, 10)
            .map(
              (item) =>
                `<label class="emoji-choice"><input type="radio" name="emoji" value="${e(item)}" ${item === emoji ? "checked" : ""}><span>${e(item)}</span></label>`,
            )
            .join("")}
        </div>
        <label class="custom-emoji">Or any emoji<input name="emojiCustom" maxlength="8" placeholder="✨" autocomplete="off"></label>
      </fieldset>
      <div class="button-row">
        <button type="submit" class="btn primary">${editing ? "Save" : "Add book"}</button>
        ${editing ? `<button type="button" class="btn danger" data-action="ask-delete-book" data-id="${e(book.id)}">Delete</button>` : ""}
      </div>
    </form>`);
}

function confirmModal(modal) {
  return backdrop(`
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title" data-action="stop">
      <h2 id="confirm-title">${e(modal.title)}</h2>
      <p>${e(modal.body)}</p>
      <div class="button-row">
        <button type="button" class="btn danger" data-action="${e(modal.confirmAction)}" data-id="${e(modal.id || "")}">${e(modal.confirmLabel)}</button>
        <button type="button" class="btn" data-action="close-modal">Cancel</button>
      </div>
    </div>`);
}

function importModal(modal) {
  const counts = modal.counts || { books: 0, notes: 0 };
  return backdrop(`
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="import-title" data-action="stop">
      <h2 id="import-title">Bring in this backup?</h2>
      <p>${e(plural(counts.books, "book"))} and ${e(plural(counts.notes, "note"))}. Merge keeps whichever copy was edited later. Replace makes this device match the file.</p>
      <div class="button-row">
        <button type="button" class="btn primary" data-action="import-merge">Merge</button>
        <button type="button" class="btn danger" data-action="import-replace">Replace this device</button>
        <button type="button" class="btn" data-action="close-modal">Cancel</button>
      </div>
    </div>`);
}

function page(state, className, content) {
  return `<div class="page ${className}">${topbar(state)}${state.online ? "" : `<p class="offline-pill">Offline · saved on this device</p>`}${content}</div>`;
}

function topbar(state) {
  const icon = state.appearance === "dark" ? icons.sun : icons.moon;
  const label = state.appearance === "dark" ? "Switch to light" : "Switch to dark";
  return `<header class="topbar">
    <a class="wordmark" href="#/"><span class="mark" aria-hidden="true"></span>Marginalia</a>
    <div class="top-actions">
      <button type="button" class="icon-btn" data-action="toggle-theme" aria-label="${label}">${icon}</button>
      <a class="icon-btn" href="#/settings" aria-label="Settings">${icons.gear}</a>
    </div>
  </header>`;
}

function missing(message) {
  return `<div class="page"><div class="empty-panel"><h2>${e(message)}</h2><a class="btn primary" href="#/">Back to the shelf</a></div></div>`;
}

function navLink(href, name, label, icon, state, count = 0) {
  const on = state.route.name === name || (name === "library" && state.route.name === "book");
  return `<a href="${href}" class="${on ? "on" : ""}" ${on ? 'aria-current="page"' : ""}>${icon}<span>${label}</span>${count ? `<em class="badge">${count}</em>` : ""}</a>`;
}

function tab(href, name, label, icon, state, count = 0) {
  const on = state.route.name === name || (name === "library" && (state.route.name === "book" || state.route.name === "note"));
  return `<a href="${href}" class="${on ? "on" : ""}" ${on ? 'aria-current="page"' : ""}>${icon}<span>${label}</span>${count ? `<em class="badge">${count}</em>` : ""}</a>`;
}

function tool(format, label) {
  return `<button type="button" data-action="format" data-format="${format}">${label}</button>`;
}

function filterChip(id, label, current, color, action = "graph-filter") {
  const attr = action === "graph-filter" ? "data-graph-filter" : "data-review-book";
  return `<button type="button" class="chip ${current === id ? "on" : ""}" data-action="${action}" data-id="${e(id)}" ${attr}="${e(id)}"><i style="background:${color}"></i><span>${e(label)}</span></button>`;
}

function gradeButton(grade, label, when, kind) {
  return `<button type="button" class="grade ${kind}" data-action="grade" data-grade="${grade}">${label}<small>${e(when)}</small></button>`;
}

function themeButton(state, theme, label) {
  return `<button type="button" class="${state.theme === theme ? "on" : ""}" data-action="set-theme" data-theme="${theme}">${label}</button>`;
}

function backdrop(inner) {
  return `<div class="modal-back" data-action="close-modal">${inner}</div>`;
}

function sidebarSpace(state) {
  if (state.route.name === "book") return state.route.bookId;
  if (state.route.name === "note") {
    const note = noteById(state, state.route.noteId);
    if (!note) return null;
    return inIdeas(state, note) ? "ideas" : note.bookId;
  }
  return null;
}

function syncLine(state) {
  if (!state.online) return "Offline · on this device";
  if (!state.sync.configured) return "On this device";
  if (state.sync.status === "syncing") return "Syncing…";
  if (state.sync.status === "error") return "Sync needs a look";
  if (state.sync.email) return "Synced";
  return "Sign-in available";
}

function syncNote(sync) {
  if (!sync.message) return "";
  const kind = sync.messageTone === "error" ? "form-error" : "form-note";
  return `<p class="${kind}">${e(sync.message)}</p>`;
}

function syncStatusCopy(state) {
  if (!state.online) return "You are offline. Changes stay here and sync when you reconnect.";
  if (state.sync.status === "syncing") return "Syncing…";
  if (state.sync.status === "error") return "The last sync didn’t finish.";
  if (state.sync.lastAt) return `Last synced ${ago(state.sync.lastAt)}.`;
  return "Your shelf syncs automatically.";
}

function highlight(text, query) {
  const raw = String(text || "");
  const q = String(query || "").trim();
  if (!q) return e(raw);
  const at = raw.toLowerCase().indexOf(q.toLowerCase());
  if (at < 0) return e(raw);
  return `${e(raw.slice(0, at))}<mark>${e(raw.slice(at, at + q.length))}</mark>${e(raw.slice(at + q.length))}`;
}
