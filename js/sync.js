import { getAll, put, setMeta } from "./db.js";
import { timeValue } from "./util.js";

const TABLES = [
  {
    name: "books",
    toRemote(row, userId) {
      return {
        id: row.id,
        user_id: userId,
        title: row.title || "",
        author: row.author || "",
        color: row.color || "",
        emoji: row.emoji || "",
        created_at: row.createdAt,
        updated_at: row.updatedAt,
        deleted_at: row.deletedAt,
      };
    },
    toLocal(row) {
      return {
        id: row.id,
        title: row.title || "",
        author: row.author || "",
        color: row.color || "",
        emoji: row.emoji || "",
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        deletedAt: row.deleted_at,
        dirty: false,
      };
    },
  },
  {
    name: "notes",
    toRemote(row, userId) {
      return {
        id: row.id,
        user_id: userId,
        book_id: row.bookId || null,
        title: row.title || "",
        body: row.body || "",
        created_at: row.createdAt,
        updated_at: row.updatedAt,
        deleted_at: row.deletedAt,
      };
    },
    toLocal(row) {
      return {
        id: row.id,
        bookId: row.book_id || null,
        title: row.title || "",
        body: row.body || "",
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        deletedAt: row.deleted_at,
        dirty: false,
      };
    },
  },
  {
    name: "cards",
    toRemote(row, userId) {
      return {
        id: row.id,
        user_id: userId,
        note_id: row.noteId,
        book_id: row.bookId || null,
        kind: row.kind || "takeaway",
        text: row.text || "",
        ease: row.ease ?? 2.5,
        interval_days: row.intervalDays ?? 0,
        reps: row.reps ?? 0,
        lapses: row.lapses ?? 0,
        due_at: row.dueAt,
        created_at: row.createdAt,
        updated_at: row.updatedAt,
        deleted_at: row.deletedAt,
      };
    },
    toLocal(row) {
      return {
        id: row.id,
        noteId: row.note_id,
        bookId: row.book_id || null,
        kind: row.kind || "takeaway",
        text: row.text || "",
        ease: row.ease ?? 2.5,
        intervalDays: row.interval_days ?? 0,
        reps: row.reps ?? 0,
        lapses: row.lapses ?? 0,
        dueAt: row.due_at,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        deletedAt: row.deleted_at,
        dirty: false,
      };
    },
  },
];

let client = null;
let syncing = false;
let timer = 0;

export function readConfig() {
  const config = globalThis.MARGINALIA_CONFIG || {};
  const supabaseUrl = String(config.supabaseUrl || "").trim().replace(/\/$/, "");
  const supabaseAnonKey = String(config.supabaseAnonKey || "").trim();
  const placeholder = /your-project|your-anon|placeholder|example\.supabase/i.test(`${supabaseUrl} ${supabaseAnonKey}`);
  const configured = supabaseUrl.startsWith("https://") && supabaseAnonKey.length > 20 && !placeholder;
  return { supabaseUrl, supabaseAnonKey, configured };
}

export function mergeRecord(local, remote, toLocal) {
  const incoming = { ...toLocal(remote), dirty: false };
  if (!local) return { record: incoming, action: "add" };
  if (timeValue(incoming.updatedAt) > timeValue(local.updatedAt)) {
    return { record: incoming, action: "remote" };
  }
  return { record: local, action: "local" };
}

export async function initSync() {
  const config = readConfig();
  if (!config.configured) return { configured: false };
  const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2.120.0");
  client = createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: "pkce",
    },
  });
  return { configured: true, client };
}

export function redirectTo() {
  const url = new URL("./", window.location.href);
  url.hash = "";
  url.search = "";
  return url.toString();
}

export async function signInWithMagicLink(email) {
  const { error } = await client.auth.signInWithOtp({
    email: email.trim(),
    options: { emailRedirectTo: redirectTo() },
  });
  if (error) throw new Error(friendlyAuth(error));
}

export async function signInWithPassword(email, password) {
  const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(friendlyAuth(error));
}

export async function signUpWithPassword(email, password) {
  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
    options: { emailRedirectTo: redirectTo() },
  });
  if (error) throw new Error(friendlyAuth(error));
  const identities = data?.user?.identities;
  return {
    needsConfirmation: !data?.session,
    alreadyRegistered: Array.isArray(identities) && identities.length === 0,
  };
}

export async function signOut() {
  if (!client) return;
  const { error } = await client.auth.signOut();
  if (error) throw new Error(error.message || "Could not sign out.");
}

export async function currentSession() {
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session || null;
}

export function onAuth(callback) {
  if (!client) return () => {};
  const { data } = client.auth.onAuthStateChange((event, session) => {
    callback(event, session);
  });
  return () => data.subscription.unsubscribe();
}

export function watchSync(run) {
  clearInterval(timer);
  timer = setInterval(() => {
    if (navigator.onLine) void run();
  }, 20000);
  window.addEventListener("online", () => void run());
}

export async function syncNow() {
  if (!client || syncing) return { ok: false, skipped: true };
  if (!navigator.onLine) return { ok: false, offline: true };
  const session = await currentSession();
  if (!session?.user) return { ok: false, signedOut: true };
  syncing = true;
  try {
    let changed = false;
    for (const table of TABLES) {
      const locals = await getAll(table.name);
      const remoteRows = await selectAll(table.name);
      const localById = new Map(locals.map((row) => [row.id, row]));
      const remoteIds = new Set();
      for (const remote of remoteRows) {
        remoteIds.add(remote.id);
        const merged = mergeRecord(localById.get(remote.id), remote, table.toLocal);
        if (merged.action !== "local") {
          await put(table.name, merged.record);
          localById.set(remote.id, merged.record);
          changed = true;
        }
      }
      const dirty = [...localById.values()].filter((row) => row.dirty || !remoteIds.has(row.id));
      for (let i = 0; i < dirty.length; i += 80) {
        const batch = dirty.slice(i, i + 80).map((row) => table.toRemote(row, session.user.id));
        const { error } = await client.from(table.name).upsert(batch);
        if (error) throw error;
      }
      for (const row of dirty) {
        row.dirty = false;
        await put(table.name, row);
        changed = true;
      }
    }
    const lastAt = new Date().toISOString();
    await setMeta("lastSyncAt", lastAt);
    return { ok: true, changed, lastAt };
  } finally {
    syncing = false;
  }
}

async function selectAll(table) {
  const rows = [];
  const page = 1000;
  for (let from = 0; from < 20000; from += page) {
    const { data, error } = await client.from(table).select("*").range(from, from + page - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < page) break;
  }
  return rows;
}

function friendlyAuth(error) {
  const message = error?.message || "Sign-in did not work.";
  if (/invalid login/i.test(message)) {
    return "That email or password did not match. If you just created the account, check your email to confirm it, then sign in.";
  }
  if (/email not confirmed/i.test(message)) return "Check your email to confirm this account, then sign in.";
  if (/email address .* is invalid|email_address_invalid/i.test(message)) {
    return "That email address doesn’t look usable. Check it and try again.";
  }
  if (/password/i.test(message) && /least/i.test(message)) return "Use a password of at least 6 characters.";
  return message;
}
