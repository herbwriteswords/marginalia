# Marginalia

A quiet place for the notes you make while you read. Think of a simpler, prettier Obsidian, made for books: one shelf per book, your own words, links between ideas, a map of those links, and a way to meet the important lines again later.

**Open it:** [herbwriteswords.github.io/marginalia](https://herbwriteswords.github.io/marginalia/)

The site is published by the GitHub Actions workflow on `main`. The first time, GitHub will not let the workflow turn Pages on by itself. In the repo, open **Settings → Pages → Build and deployment**, choose **GitHub Actions**, and save. Then open the **Actions** tab, pick **Deploy to GitHub Pages**, and run it again. After that, pushes to `main` publish on their own.

It works in a phone browser and on a wide desktop screen. Your notes are saved on the device first, so it still works on a train with no signal. Signing in is optional.

## Add it to your iPhone

Herb’s phone is an iPhone 15. Safari can keep Marginalia on the home screen like an app.

1. Open the link above in **Safari** (Chrome on iPhone cannot do this step).
2. Tap the **Share** button.
3. Tap **Add to Home Screen**.
4. Tap **Add**.

The first time, open it while you have a connection so it can save itself for offline use. After that you can read and write with no network. The screen respects the notch and the home indicator, and the keyboard won’t zoom the page when you tap a field.

## What you can do

- Keep a **book** as its own space: title, author, a color, an emoji. Rename or delete it whenever you want.
- Keep an **Ideas** space for notes that are not tied to a book yet.
- Write notes with headings, lists, **bold**, *italic*, quotes, and highlights (`==like this==`).
- Mark a **takeaway** with the Takeaway button, a `:::takeaway` block, or a line that starts with `!!`. Review uses these.
- Link notes with `[[Note title]]`. Start typing after `[[` and you’ll get suggestions. Tap a link to open it. If the note doesn’t exist yet, Marginalia creates it. Each note lists what links back to it.
- Tag a thread with `#reading`.
- Open the **graph**: a map of your notes, colored by book. Drag to pan, pinch or scroll to zoom, tap a dot to open the note. Filter to one book or show them all. On a wide screen, a note can keep a small map beside it.
- **Review** the takeaways that are due today. Again, Good, and Easy schedule the next visit. The tab shows how many are waiting.
- **Search** every note.
- Switch **dark and light**. It follows your system until you choose.
- **Download a backup** (a zip of JSON plus a Markdown copy of every note) and import it later. You can merge, or replace what’s on this device.

A short sample shelf is there the first time you open Marginalia, so the graph and review aren’t empty. Delete it when you want the shelf to be only yours.

## Sync

Notes live in this browser even if you never sign in. Two devices don’t share anything until you turn sync on.

Sync uses a free [Supabase](https://supabase.com) account. When you are signed in, books, notes, and review progress copy both ways. If you edit offline, the change waits and uploads later. If the same note was edited in two places, the later edit wins.

The sign-in form stays hidden until `config.js` has your project URL and anon key. Setup, in plain steps, is in [docs/SYNC_SETUP.md](docs/SYNC_SETUP.md).

Never put the Supabase **service role** key in this project. The anon key is the public one, and the database rules only let you see your own rows.

## On your computer

From this folder:

```bash
python3 -m http.server 8080
```

Open [http://localhost:8080](http://localhost:8080). A plain double-click of `index.html` will not work, because the app uses modules and on-device storage.

```bash
npm test
```

That runs the checks for notes, review scheduling, backups, and the graph. There is no build step. GitHub Actions publishes the files on `main` to GitHub Pages.

## What’s in the folder

| Path | What it is |
| --- | --- |
| `index.html`, `css/`, `js/` | The app |
| `sw.js`, `manifest.webmanifest`, `icons/` | Home-screen install and offline |
| `config.js` | Where your Supabase URL and anon key go |
| `supabase/schema.sql` | Tables and the “only my notes” rules |
| `docs/SYNC_SETUP.md` | How to turn sync on |
| `fonts/` | The typefaces, so reading works offline |

The fonts (Fraunces, Source Serif 4, Outfit) are under the SIL Open Font License. See `fonts/OFL.txt` and `fonts/COPYRIGHT.txt`.
