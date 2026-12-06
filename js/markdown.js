import { escapeHtml } from "./util.js";

const CODE_SPLIT = /(```[\s\S]*?```)/g;

export function linkContext(value, pos) {
  const before = String(value || "").slice(0, pos);
  const match = before.match(/\[\[([^\]\n]*)$/);
  if (!match) return null;
  return { query: match[1], start: before.length - match[0].length };
}

export function replaceWikilink(body, oldTitle, newTitle) {
  const from = String(oldTitle || "").trim().toLowerCase();
  const to = String(newTitle || "").trim();
  if (!from || !to || from === to.toLowerCase()) return String(body || "");
  const parts = String(body || "").split(CODE_SPLIT);
  return parts
    .map((part, index) => {
      if (index % 2 === 1) return part;
      return part.replace(/\[\[([^\]|]+)(\|[^\]]+)?\]\]/g, (full, title, alias = "") => {
        if (title.trim().toLowerCase() !== from) return full;
        return `[[${to}${alias}]]`;
      });
    })
    .join("");
}

export function plainTakeaway(text) {
  return String(text || "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !/^:::/.test(line) && !/^\[!takeaway\]/i.test(line))
    .map((line) =>
      line
        .replace(/^>\s?/, "")
        .replace(/^!!\s+/, "")
        .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, title, alias) => (alias || title).trim())
        .replace(/==([^=\n]+)==/g, "$1")
        .replace(/\*\*([^*]+)\*\*/g, "$1")
        .replace(/(^|\s)\*([^*\n]+)\*(?=\s|$)/g, "$1$2")
        .replace(/[`]/g, "")
        .trim(),
    )
    .filter(Boolean)
    .join("\n")
    .trim();
}

export function parseNote(src, { titles = null } = {}) {
  const found = { links: [], tags: [], takeaways: [], highlights: [] };
  const text = String(src || "").replace(/\r\n/g, "\n");
  if (!text.trim()) {
    return { html: "", ...emptyFound() };
  }
  const lines = text.split("\n");
  const html = [];
  const para = [];
  let i = 0;

  const flushPara = () => {
    if (!para.length) return;
    html.push(`<p>${inline(para.join(" "), found, titles)}</p>`);
    para.length = 0;
  };

  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line)) {
      flushPara();
      const code = [];
      i += 1;
      while (i < lines.length && !/^```/.test(lines[i])) {
        code.push(escapeHtml(lines[i]));
        i += 1;
      }
      if (i < lines.length) i += 1;
      html.push(`<pre><code>${code.join("\n")}</code></pre>`);
      continue;
    }

    if (/^:::takeaway\s*$/.test(line.trim())) {
      flushPara();
      const buf = [];
      i += 1;
      while (i < lines.length && !/^:::\s*$/.test(lines[i].trim())) {
        buf.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      const raw = buf.join("\n").trim();
      if (raw) found.takeaways.push(raw);
      html.push(takeawayHtml(raw, found, titles));
      continue;
    }

    if (/^!!\s+\S/.test(line)) {
      flushPara();
      const raw = line.replace(/^!!\s+/, "").trim();
      if (raw) found.takeaways.push(raw);
      html.push(takeawayHtml(raw, found, titles));
      i += 1;
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      flushPara();
      const tag = ["h2", "h3", "h4"][heading[1].length - 1];
      html.push(`<${tag}>${inline(heading[2].trim(), found, titles)}</${tag}>`);
      i += 1;
      continue;
    }

    if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      flushPara();
      html.push("<hr>");
      i += 1;
      continue;
    }

    if (/^>\s?/.test(line)) {
      flushPara();
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        buf.push(lines[i].replace(/^>\s?/, ""));
        i += 1;
      }
      const marker = buf[0]?.match(/^\[!takeaway\]\s*(.*)$/i);
      if (marker) {
        const raw = [marker[1], ...buf.slice(1)].join("\n").trim();
        if (raw) found.takeaways.push(raw);
        html.push(takeawayHtml(raw, found, titles));
      } else {
        html.push(`<blockquote>${inlineBlock(buf.join("\n"), found, titles)}</blockquote>`);
      }
      continue;
    }

    if (/^\s*(?:[-*]|\d+\.)\s+/.test(line)) {
      flushPara();
      const ordered = /^\s*\d+\.\s+/.test(line);
      const items = [];
      while (i < lines.length && /^\s*(?:[-*]|\d+\.)\s+/.test(lines[i])) {
        const item = lines[i].replace(/^\s*(?:[-*]|\d+\.)\s+/, "");
        const check = item.match(/^\[([ xX])\]\s+(.*)$/);
        if (check) {
          const on = check[1].toLowerCase() === "x";
          items.push(
            `<li class="task"><span class="box${on ? " on" : ""}" aria-hidden="true"></span><span>${inline(check[2], found, titles)}</span></li>`,
          );
        } else {
          items.push(`<li>${inline(item, found, titles)}</li>`);
        }
        i += 1;
      }
      html.push(ordered ? `<ol>${items.join("")}</ol>` : `<ul>${items.join("")}</ul>`);
      continue;
    }

    if (!line.trim()) {
      flushPara();
      i += 1;
      continue;
    }

    para.push(line.trim());
    i += 1;
  }
  flushPara();

  return {
    html: html.join("\n"),
    links: unique(found.links),
    tags: unique(found.tags.map((tag) => tag.toLowerCase())),
    takeaways: unique(found.takeaways),
    highlights: unique(found.highlights),
  };
}

export function analyze(src) {
  const parsed = parseNote(src);
  return {
    links: parsed.links,
    tags: parsed.tags,
    takeaways: parsed.takeaways,
    highlights: parsed.highlights,
  };
}

export function renderMarkdown(src, options) {
  return parseNote(src, options).html;
}

function emptyFound() {
  return { links: [], tags: [], takeaways: [], highlights: [] };
}

function unique(list) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function takeawayHtml(raw, found, titles) {
  return `<aside class="takeaway"><span class="takeaway-kicker">Takeaway</span>${inlineBlock(raw, found, titles)}</aside>`;
}

function inlineBlock(text, found, titles) {
  const parts = String(text || "")
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (!parts.length) return "";
  return parts.map((part) => `<p>${inline(part.replace(/\n+/g, " "), found, titles)}</p>`).join("");
}

function inline(raw, found, titles) {
  let src = String(raw || "");
  let out = "";
  while (src.length) {
    if (src.startsWith("`")) {
      const end = src.indexOf("`", 1);
      if (end > 1) {
        out += `<code>${escapeHtml(src.slice(1, end))}</code>`;
        src = src.slice(end + 1);
        continue;
      }
    }
    if (src.startsWith("==")) {
      const end = src.indexOf("==", 2);
      if (end > 2) {
        const inner = src.slice(2, end);
        found.highlights.push(inner.trim());
        out += `<mark>${inline(inner, found, titles)}</mark>`;
        src = src.slice(end + 2);
        continue;
      }
    }
    if (src.startsWith("**")) {
      const end = src.indexOf("**", 2);
      if (end > 2) {
        out += `<strong>${inline(src.slice(2, end), found, titles)}</strong>`;
        src = src.slice(end + 2);
        continue;
      }
    }
    if (src.startsWith("*")) {
      const end = src.indexOf("*", 1);
      if (end > 1 && !src.slice(1, end).includes("\n")) {
        out += `<em>${inline(src.slice(1, end), found, titles)}</em>`;
        src = src.slice(end + 1);
        continue;
      }
    }
    const link = src.match(/^\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/);
    if (link) {
      const title = link[1].trim();
      const label = (link[2] || link[1]).trim();
      if (title) {
        found.links.push(title);
        const known = !titles || titles.has(title.toLowerCase());
        const missing = known ? "" : " missing";
        const labelAttr = known ? "" : ` aria-label="Create note ${escapeHtml(title)}"`;
        out += `<button type="button" class="wikilink${missing}" data-action="open-link" data-title="${escapeHtml(title)}"${labelAttr}>${escapeHtml(label)}</button>`;
      }
      src = src.slice(link[0].length);
      continue;
    }
    const url = src.match(/^https?:\/\/[^\s<]+/);
    if (url) {
      const href = url[0].replace(/[),.;:!?]+$/, "");
      out += `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(href)}</a>`;
      src = src.slice(href.length);
      continue;
    }
    const previous = out.replace(/<[^>]+>/g, "");
    if ((previous.length === 0 || /[\s(]$/.test(previous)) && src.startsWith("#")) {
      const tag = src.match(/^#([\p{L}\p{N}_-]{2,})/u);
      if (tag) {
        found.tags.push(tag[1]);
        out += `<button type="button" class="tag" data-action="search-tag" data-tag="${escapeHtml(tag[1].toLowerCase())}">#${escapeHtml(tag[1])}</button>`;
        src = src.slice(tag[0].length);
        continue;
      }
    }
    out += escapeHtml(src[0]);
    src = src.slice(1);
  }
  return out;
}
