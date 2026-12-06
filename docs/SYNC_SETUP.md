# Set up free sync

Marginalia keeps every note on the phone or computer you’re using. Sync is optional. It uses a free [Supabase](https://supabase.com) project so the same shelf can show up on your iPhone and your Linux browser.

You never put a private key in this app. The only key that goes in `config.js` is the **publishable** key (`sb_publishable_…`), sometimes still labeled the anon key. It is designed to be public. Never paste a secret key or the service_role key. Row rules in the database make sure each person only sees their own books.

## 1. Create the project

1. Make a free account at [supabase.com](https://supabase.com).
2. Create a new project. The free plan is enough.
3. Wait until the project finishes starting. Pick any region close to you, and save the database password somewhere safe. Marginalia does not need that password.

## 2. Create the tables

1. In the Supabase dashboard, open **SQL Editor**.
2. Open `supabase/schema.sql` from this project, copy the whole file, and paste it into the editor.
3. Click **Run**. You should see success, not an error.

That file creates three tables (`books`, `notes`, and `cards`) and turns on row-level security. A row belongs to whoever is signed in. Nobody else can read or change it.

## 3. Allow the email link to come back

1. Open **Authentication → URL Configuration**.
2. Set **Site URL** to:

   `https://herbwriteswords.github.io/marginalia/`

3. Add these **Redirect URLs** (the email link will be rejected without them):

   - `https://herbwriteswords.github.io/marginalia/`
   - `https://herbwriteswords.github.io/marginalia/index.html`
   - `http://localhost:8080/` if you want to try sync on your computer before publishing

4. Open **Authentication → Providers → Email** and leave Email turned on.

Magic links work with the default email provider. For email-and-password sign-in, you can leave “Confirm email” on. The app will tell you to check your inbox.

## 4. Copy the public keys into the app

1. Open **Project Settings → API** (sometimes labeled **Data API**).
2. Copy the **Project URL**. It looks like `https://abcdefgh.supabase.co`.
3. Copy the **publishable** key (`sb_publishable_…`). Older projects call this the anon public key. Do not copy a secret key or the **service_role** key. Those are private and must never go in the app, in git, or in a screenshot.
4. Edit `config.js` in the project:

```js
window.MARGINALIA_CONFIG = {
  supabaseUrl: "https://abcdefgh.supabase.co",
  supabaseAnonKey: "paste-the-anon-key-here"
};
```

5. Commit and push that file to `main`. GitHub Pages will publish it. The anon key is public by design. The service role key is not.

## 5. Sign in

1. Open the published app on your iPhone and on your computer.
2. Go to **Settings**.
3. Enter your email and tap **Email me a link**, or create a password and sign in.
4. Open the email on the **same device** and tap the link. It should land back in Marginalia, signed in.

After that, changes sync on their own: when you edit, when you reopen the app, and about every 20 seconds while it’s open. If you’re offline, edits stay on the device and upload the next time you’re connected.

If two devices edit the same note, the one with the later edit time wins. Keep the clock on your phone and computer roughly right.

## If sign-in doesn’t appear

The form stays hidden until `config.js` has a real `https://` project URL and an anon key. An empty file, or a placeholder, leaves Marginalia as a private notebook on that device only.

## If sync says it was refused

Run `supabase/schema.sql` again. The usual cause is that the tables or the row rules were never created.
