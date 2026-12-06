import assert from "node:assert/strict";
import test from "node:test";
import { analyze, linkContext, parseNote, plainTakeaway, replaceWikilink } from "../js/markdown.js";

const sample = `# A heading

He learns the world.

:::takeaway
Being shut out of ordinary kindness does more harm.
:::

See [[Responsibility|the duty]] and [[Isolation]].

==Compassion is the duty==

!! A good note can be a single sentence.

> [!takeaway]
> Cold rooms make lonely people.

#frankenstein #reading

\`\`\`
#notatag
!! not a takeaway
[[Not a link]]
\`\`\`

<script>alert(1)</script>
`;

test("extracts links, tags, takeaways, and highlights", () => {
  const found = analyze(sample);
  assert.deepEqual(found.links, ["Responsibility", "Isolation"]);
  assert.ok(found.tags.includes("frankenstein"));
  assert.ok(found.tags.includes("reading"));
  assert.equal(found.tags.includes("notatag"), false);
  assert.equal(found.takeaways.length, 3);
  assert.deepEqual(found.highlights, ["Compassion is the duty"]);
});

test("renders safe html with a missing-link class", () => {
  const html = parseNote(sample, { titles: new Set(["responsibility"]) }).html;
  assert.match(html, /<h2>A heading<\/h2>/);
  assert.match(html, /class="takeaway"/);
  assert.match(html, /class="wikilink"/);
  assert.match(html, /class="wikilink missing"/);
  assert.match(html, /data-title="Isolation"/);
  assert.match(html, /<mark>Compassion is the duty<\/mark>/);
  assert.match(html, /data-tag="frankenstein"/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /<code>[^]*\[\[Not a link\]\][^]*<\/code>/);
  assert.doesNotMatch(html, /data-title="Not a link"/);
});

test("plain takeaway strips markup", () => {
  assert.equal(plainTakeaway("See [[Responsibility|the duty]] and ==this==."), "See the duty and this.");
});

test("renames wiki links outside code fences", () => {
  const body = "Go to [[Responsibility]].\n```\n[[Responsibility]]\n```\n[[responsibility|keep]]";
  const next = replaceWikilink(body, "Responsibility", "Duty");
  assert.match(next, /\[\[Duty\]\]/);
  assert.match(next, /\[\[Duty\|keep\]\]/);
  assert.match(next, /```\n\[\[Responsibility\]\]\n```/);
});

test("finds an open wiki link at the caret", () => {
  const value = "Hello [[Res";
  assert.deepEqual(linkContext(value, value.length), { query: "Res", start: 6 });
  assert.equal(linkContext("done [[Note]] ", 13), null);
});
