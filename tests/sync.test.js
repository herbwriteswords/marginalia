import assert from "node:assert/strict";
import test from "node:test";
import { mergeRecord, readConfig } from "../js/sync.js";

const toLocal = (row) => ({
  id: row.id,
  title: row.title,
  updatedAt: row.updated_at,
  deletedAt: row.deleted_at,
});

test("a later remote edit wins even when the timestamp format differs", () => {
  const local = { id: "1", title: "Local", updatedAt: "2026-06-01T12:00:00.000Z", dirty: true };
  const remote = { id: "1", title: "Remote", updated_at: "2026-06-01T12:00:01.000000+00:00", deleted_at: null };
  const merged = mergeRecord(local, remote, toLocal);
  assert.equal(merged.action, "remote");
  assert.equal(merged.record.title, "Remote");
  assert.equal(merged.record.dirty, false);
});

test("a newer local edit is kept", () => {
  const local = { id: "1", title: "Local", updatedAt: "2026-06-02T00:00:00.000Z", dirty: true };
  const remote = { id: "1", title: "Remote", updated_at: "2026-06-01T12:00:00+00:00", deleted_at: null };
  const merged = mergeRecord(local, remote, toLocal);
  assert.equal(merged.action, "local");
  assert.equal(merged.record.title, "Local");
});

test("a publishable key turns sync on", () => {
  globalThis.MARGINALIA_CONFIG = {
    supabaseUrl: "https://projectref.supabase.co",
    supabaseAnonKey: "sb_publishable_examplekeyvalue123456",
  };
  assert.equal(readConfig().configured, true);
});

test("empty config does not turn sync on", () => {
  globalThis.MARGINALIA_CONFIG = { supabaseUrl: "", supabaseAnonKey: "" };
  assert.equal(readConfig().configured, false);
  globalThis.MARGINALIA_CONFIG = {
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "your-anon-key-placeholder-value-here",
  };
  assert.equal(readConfig().configured, false);
});
