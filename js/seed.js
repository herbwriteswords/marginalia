const FRANK = "6f4e1c2a-8b33-4a1e-9c71-0a11b0c4d101";
const WELCOME = "6f4e1c2a-8b33-4a1e-9c71-0a11b0c4d102";
const CREATURE = "6f4e1c2a-8b33-4a1e-9c71-0a11b0c4d201";
const DUTY = "6f4e1c2a-8b33-4a1e-9c71-0a11b0c4d202";
const ISOLATION = "6f4e1c2a-8b33-4a1e-9c71-0a11b0c4d203";
const START = "6f4e1c2a-8b33-4a1e-9c71-0a11b0c4d204";
const LOOSE = "6f4e1c2a-8b33-4a1e-9c71-0a11b0c4d205";

export function buildSeed(now = Date.now()) {
  const iso = (minutesAgo) => new Date(now - minutesAgo * 60000).toISOString();
  const books = [
    {
      id: FRANK,
      title: "Frankenstein",
      author: "Mary Shelley",
      emoji: "🕯️",
      color: "#b08ccc",
      createdAt: iso(4000),
      updatedAt: iso(20),
      deletedAt: null,
      dirty: false,
    },
    {
      id: WELCOME,
      title: "Welcome",
      author: "A short guide",
      emoji: "📖",
      color: "#e0a045",
      createdAt: iso(5000),
      updatedAt: iso(80),
      deletedAt: null,
      dirty: false,
    },
  ];
  const notes = [
    {
      id: CREATURE,
      bookId: FRANK,
      title: "The creature's education",
      body: `He learns the world through a family he can hear and not join. The pain is not ignorance. It is watching a life he is not allowed to enter.

:::takeaway
Being shut out of ordinary kindness does more harm than the act of creation.
:::

What Victor owes him lives in [[Responsibility]].

#frankenstein #belonging`,
      createdAt: iso(300),
      updatedAt: iso(25),
      deletedAt: null,
      dirty: false,
    },
    {
      id: DUTY,
      bookId: FRANK,
      title: "Responsibility",
      body: `Victor makes a life and then refuses to look at it. The horror starts when he leaves the room.

:::takeaway
Making something and abandoning it is its own kind of violence.
:::

See [[The creature's education]] and [[Isolation]].

A line to keep: ==Compassion is the duty that follows creation.==

#frankenstein`,
      createdAt: iso(280),
      updatedAt: iso(40),
      deletedAt: null,
      dirty: false,
    },
    {
      id: ISOLATION,
      bookId: FRANK,
      title: "Isolation",
      body: `> Cold is the book's natural weather. Almost nobody is lonely in a warm room.

:::takeaway
Isolation here is chosen by the people who had a choice, and forced on the one who did not.
:::

It circles back to [[Responsibility]].

#frankenstein #loneliness`,
      createdAt: iso(240),
      updatedAt: iso(55),
      deletedAt: null,
      dirty: false,
    },
    {
      id: START,
      bookId: WELCOME,
      title: "Start here",
      body: `Marginalia is a shelf for what you think while you read.

Each book keeps its own notes. [[The creature's education]] is an example on the sample shelf. Thoughts that do not belong to a book yet live in [[Loose threads]].

## Write a takeaway

:::takeaway
A takeaway is one sentence you would like to meet again next month.
:::

Link notes with double brackets, like [[Responsibility]]. Tag a thread with #reading.

You can delete the sample shelf whenever you like.`,
      createdAt: iso(5000),
      updatedAt: iso(90),
      deletedAt: null,
      dirty: false,
    },
    {
      id: LOOSE,
      bookId: null,
      title: "Loose threads",
      body: `A place for lines that do not have a book yet.

!! A good note can be a single sentence.

#ideas`,
      createdAt: iso(120),
      updatedAt: iso(15),
      deletedAt: null,
      dirty: false,
    },
  ];
  return { books, notes };
}
