import assert from "node:assert/strict";
import test from "node:test";
import { buildGraph } from "../js/graph.js";

const books = [
  { id: "book-1", title: "Frankenstein", color: "#b08ccc", deletedAt: null },
  { id: "book-2", title: "Welcome", color: "#e0a045", deletedAt: null },
];
const notes = [
  { id: "n1", bookId: "book-1", title: "Responsibility", body: "See [[Isolation]].", deletedAt: null },
  { id: "n2", bookId: "book-1", title: "Isolation", body: "Back to [[Responsibility]].", deletedAt: null },
  { id: "n3", bookId: "book-2", title: "Start here", body: "Read [[Responsibility]] and [[Missing page]].", deletedAt: null },
  { id: "n4", bookId: null, title: "Loose threads", body: "Just a line.", deletedAt: null },
];

test("links notes and shows a ghost for a missing title", () => {
  const graph = buildGraph(notes, books, "all");
  const titles = graph.nodes.map((node) => node.title).sort();
  assert.deepEqual(titles, ["Isolation", "Loose threads", "Missing page", "Responsibility", "Start here"]);
  assert.equal(graph.nodes.find((node) => node.title === "Missing page").ghost, true);
  assert.equal(graph.edges.length >= 3, true);
});

test("a book filter hides other shelves but keeps unresolved titles", () => {
  const graph = buildGraph(notes, books, "book-1");
  const titles = graph.nodes.map((node) => node.title).sort();
  assert.deepEqual(titles, ["Isolation", "Responsibility"]);
  assert.equal(graph.nodes.every((node) => node.bookId === "book-1"), true);
});
