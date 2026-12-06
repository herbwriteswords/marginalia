import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");

test("the service worker precaches every file the app imports", () => {
  const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
  const listed = [...sw.matchAll(/"(\.\/[^"]+)"/g)].map((match) => match[1].replace(/^\.\//, ""));
  const seen = new Set();
  const queue = ["js/app.js"];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const source = fs.readFileSync(path.join(root, file), "utf8");
    for (const match of source.matchAll(/from "\.\/([^"]+)"/g)) {
      queue.push(path.posix.join(path.posix.dirname(file), match[1]));
    }
  }
  for (const file of seen) {
    assert.equal(listed.includes(file), true, `${file} is missing from sw.js`);
  }
  for (const file of listed) {
    if (!file) continue;
    assert.equal(fs.existsSync(path.join(root, file)), true, `${file} is listed but not on disk`);
  }
});
