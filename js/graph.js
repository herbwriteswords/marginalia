import { analyze } from "./markdown.js";
import { IDEAS_COLOR, noteTitle, safeColor } from "./util.js";

export function buildGraph(notes, books, filter = "all") {
  const active = (notes || []).filter((note) => note && !note.deletedAt);
  const bookList = (books || []).filter((book) => book && !book.deletedAt);
  const bookById = new Map(bookList.map((book) => [book.id, book]));
  const inSpace = (note) => {
    if (filter === "all") return true;
    if (filter === "ideas") return !note.bookId || !bookById.has(note.bookId);
    return note.bookId === filter;
  };
  const visible = active.filter(inSpace);
  const titleMap = new Map();
  for (const note of active) {
    const key = noteTitle(note).toLowerCase();
    if (!titleMap.has(key)) titleMap.set(key, []);
    titleMap.get(key).push(note);
  }

  const nodes = visible.map((note) => ({
    id: note.id,
    title: noteTitle(note),
    bookId: note.bookId && bookById.has(note.bookId) ? note.bookId : "ideas",
    color: colorFor(note, bookById),
    ghost: false,
  }));
  const ids = new Set(nodes.map((node) => node.id));
  const edges = [];
  const seenEdges = new Set();

  const addEdge = (source, target) => {
    if (!source || !target || source === target) return;
    const key = [source, target].sort().join("|");
    if (seenEdges.has(key)) return;
    seenEdges.add(key);
    edges.push({ source, target });
  };

  for (const note of visible) {
    for (const link of analyze(note.body || "").links) {
      const targets = titleMap.get(link.toLowerCase()) || [];
      const target =
        targets.find((item) => (item.bookId || null) === (note.bookId || null) && ids.has(item.id)) ||
        targets.find((item) => ids.has(item.id)) ||
        null;
      if (target) {
        addEdge(note.id, target.id);
        continue;
      }
      if (targets.length && filter !== "all") continue;
      const ghostId = `ghost:${link.trim().toLowerCase()}`;
      if (!ids.has(ghostId)) {
        ids.add(ghostId);
        nodes.push({
          id: ghostId,
          title: link.trim(),
          bookId: note.bookId && bookById.has(note.bookId) ? note.bookId : "ideas",
          color: colorFor(note, bookById),
          ghost: true,
          createTitle: link.trim(),
          createBookId: note.bookId || null,
        });
      }
      addEdge(note.id, ghostId);
    }
  }

  return { nodes, edges };
}

function repulse(nodes) {
  const count = nodes.length;
  const strength = count > 40 ? 2400 : 3600;
  const push = (a, b) => {
    let dx = a.x - b.x;
    let dy = a.y - b.y;
    let dist2 = dx * dx + dy * dy;
    if (dist2 < 0.04) {
      dx = 0.2;
      dy = 0.2;
      dist2 = 0.08;
    }
    const dist = Math.sqrt(dist2);
    const force = strength / dist2;
    const fx = (dx / dist) * force;
    const fy = (dy / dist) * force;
    a.vx += fx;
    a.vy += fy;
    b.vx -= fx;
    b.vy -= fy;
  };
  if (count <= 80) {
    for (let i = 0; i < count; i += 1) {
      for (let j = i + 1; j < count; j += 1) push(nodes[i], nodes[j]);
    }
    return;
  }
  const cell = 170;
  const grid = new Map();
  const keyOf = (x, y) => `${Math.round(x / cell)}:${Math.round(y / cell)}`;
  for (const node of nodes) {
    const key = keyOf(node.x, node.y);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(node);
  }
  for (const node of nodes) {
    const gx = Math.round(node.x / cell);
    const gy = Math.round(node.y / cell);
    for (let ix = gx - 1; ix <= gx + 1; ix += 1) {
      for (let iy = gy - 1; iy <= gy + 1; iy += 1) {
        const bucket = grid.get(`${ix}:${iy}`);
        if (!bucket) continue;
        for (const other of bucket) {
          if (other.id <= node.id) continue;
          push(node, other);
        }
      }
    }
  }
}

function colorFor(note, bookById) {
  const book = note.bookId ? bookById.get(note.bookId) : null;
  return book ? safeColor(book.color) : IDEAS_COLOR;
}

export class ForceGraph {
  constructor(canvas, { onOpen, onCreate } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.onOpen = onOpen || (() => {});
    this.onCreate = onCreate || (() => {});
    this.nodes = [];
    this.edges = [];
    this.byId = new Map();
    this.centers = new Map();
    this.highlightId = null;
    this.hoverId = null;
    this.tx = 0;
    this.ty = 0;
    this.k = 1;
    this.alpha = 1;
    this.ticks = 0;
    this.fitted = false;
    this.userMoved = false;
    this.dragging = null;
    this.panning = false;
    this.pinching = false;
    this.pointer = null;
    this.touch = null;
    this.frame = 0;
    this.dead = false;
    this.abort = new AbortController();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas.parentElement || canvas);
    this.bind();
    this.resize();
  }

  bind() {
    const { signal } = this.abort;
    this.canvas.addEventListener("wheel", (event) => this.onWheel(event), { signal, passive: false });
    this.canvas.addEventListener("pointerdown", (event) => this.onPointerDown(event), { signal });
    this.canvas.addEventListener("pointermove", (event) => this.onPointerMove(event), { signal });
    window.addEventListener("pointerup", (event) => this.onPointerUp(event), { signal });
    this.canvas.addEventListener("touchstart", (event) => this.onTouchStart(event), { signal, passive: false });
    this.canvas.addEventListener("touchmove", (event) => this.onTouchMove(event), { signal, passive: false });
    this.canvas.addEventListener("touchend", (event) => this.onTouchEnd(event), { signal });
    this.canvas.addEventListener("touchcancel", (event) => this.onTouchEnd(event), { signal });
  }

  destroy() {
    this.dead = true;
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.abort.abort();
    this.resizeObserver.disconnect();
  }

  setData(model, highlightId = null) {
    const previous = new Map(this.nodes.map((node) => [node.id, node]));
    this.highlightId = highlightId;
    const bookIds = [...new Set(model.nodes.map((node) => node.bookId || "ideas"))];
    this.centers = new Map();
    bookIds.forEach((id, index) => {
      const angle = (index / Math.max(1, bookIds.length)) * Math.PI * 2 - Math.PI / 2;
      const radius = 150 + bookIds.length * 36;
      this.centers.set(id, { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius });
    });
    let fresh = 0;
    this.nodes = model.nodes.map((node) => {
      const old = previous.get(node.id);
      const center = this.centers.get(node.bookId || "ideas") || { x: 0, y: 0 };
      const angle = fresh * 0.85;
      const spread = 42 + (fresh % 6) * 16;
      if (!old) fresh += 1;
      return {
        ...node,
        x: old?.x ?? center.x + Math.cos(angle) * spread,
        y: old?.y ?? center.y + Math.sin(angle) * spread,
        vx: old?.vx ?? 0,
        vy: old?.vy ?? 0,
        r: node.ghost ? 7 : 9,
      };
    });
    const degree = new Map();
    for (const edge of model.edges) {
      degree.set(edge.source, (degree.get(edge.source) || 0) + 1);
      degree.set(edge.target, (degree.get(edge.target) || 0) + 1);
    }
    for (const node of this.nodes) {
      node.r = (node.ghost ? 6.5 : 8) + Math.min(9, (degree.get(node.id) || 0) * 1.7);
    }
    this.edges = model.edges;
    this.byId = new Map(this.nodes.map((node) => [node.id, node]));
    if (!previous.size) {
      this.fitted = false;
      this.ticks = 0;
      this.userMoved = false;
    }
    this.alpha = 1;
    this.wake();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = width;
    this.h = height;
    if (!this.userMoved && this.ticks < 8) {
      this.tx = width / 2;
      this.ty = height / 2;
    }
    this.draw();
  }

  wake() {
    if (this.dead || this.frame) return;
    this.frame = requestAnimationFrame(() => this.loop());
  }

  loop() {
    if (this.dead) return;
    this.frame = 0;
    const moving = this.alpha > 0.035 || this.dragging || this.panning || this.pinching;
    if (this.alpha > 0.035) this.tick();
    this.draw();
    if (moving) {
      this.alpha *= 0.988;
      this.frame = requestAnimationFrame(() => this.loop());
    }
  }

  tick() {
    const nodes = this.nodes;
    repulse(nodes);
    const rest = 188;
    for (const edge of this.edges) {
      const a = this.byId.get(edge.source);
      const b = this.byId.get(edge.target);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.01;
      const force = (dist - rest) * 0.018;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      a.vx += fx;
      a.vy += fy;
      b.vx -= fx;
      b.vy -= fy;
    }
    for (const node of nodes) {
      if (this.dragging && this.dragging.id === node.id) continue;
      const center = this.centers.get(node.bookId || "ideas") || { x: 0, y: 0 };
      node.vx += (center.x - node.x) * 0.005;
      node.vy += (center.y - node.y) * 0.005;
      node.vx += -node.x * 0.004;
      node.vy += -node.y * 0.004;
      node.vx *= 0.74;
      node.vy *= 0.74;
      const speed = Math.hypot(node.vx, node.vy);
      if (speed > 28) {
        node.vx = (node.vx / speed) * 28;
        node.vy = (node.vy / speed) * 28;
      }
      node.x += node.vx * Math.max(this.alpha, 0.25);
      node.y += node.vy * Math.max(this.alpha, 0.25);
    }
    this.ticks += 1;
    if (!this.userMoved && !this.fitted && this.ticks === 70) {
      this.fit();
      this.fitted = true;
    }
  }

  fit() {
    if (!this.nodes.length || !this.w || !this.h) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const node of this.nodes) {
      minX = Math.min(minX, node.x - node.r);
      minY = Math.min(minY, node.y - node.r);
      maxX = Math.max(maxX, node.x + node.r);
      maxY = Math.max(maxY, node.y + node.r);
    }
    const pad = 72;
    const bw = Math.max(40, maxX - minX);
    const bh = Math.max(40, maxY - minY);
    this.k = Math.max(0.45, Math.min(1.35, this.w / (bw + pad * 2), this.h / (bh + pad * 2)));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    this.tx = this.w / 2 - cx * this.k;
    this.ty = this.h / 2 - cy * this.k;
  }

  draw() {
    if (!this.w || !this.h) return;
    const ctx = this.ctx;
    const styles = getComputedStyle(document.documentElement);
    const edge = styles.getPropertyValue("--graph-edge").trim() || "rgba(80,60,40,0.3)";
    const label = styles.getPropertyValue("--graph-label").trim() || "#3a332c";
    const ring = styles.getPropertyValue("--graph-ring").trim() || "#1c1712";
    const paper = styles.getPropertyValue("--bg").trim() || "#f3eee6";
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.save();
    ctx.translate(this.tx, this.ty);
    ctx.scale(this.k, this.k);
    ctx.lineWidth = 1.25 / this.k;
    ctx.strokeStyle = edge;
    ctx.beginPath();
    for (const item of this.edges) {
      const a = this.byId.get(item.source);
      const b = this.byId.get(item.target);
      if (!a || !b) continue;
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
    const showAll = this.nodes.length <= 28 || this.k > 1.2;
    for (const node of this.nodes) {
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.r, 0, Math.PI * 2);
      if (node.ghost) {
        ctx.lineWidth = 1.6 / this.k;
        ctx.strokeStyle = node.color;
        ctx.stroke();
      } else {
        ctx.fillStyle = node.color;
        ctx.fill();
        ctx.lineWidth = 2.4 / this.k;
        ctx.strokeStyle = paper;
        ctx.stroke();
      }
      if (node.id === this.highlightId || node.id === this.hoverId) {
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.r + 5, 0, Math.PI * 2);
        ctx.lineWidth = 1.6 / this.k;
        ctx.strokeStyle = ring;
        ctx.stroke();
      }
    }
    ctx.fillStyle = label;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.font = `500 ${12 / this.k}px Outfit, sans-serif`;
    const placed = [];
    const labeled = [...this.nodes].sort((a, b) => {
      const score = (node) => (node.id === this.hoverId || node.id === this.highlightId ? 0 : 1);
      return score(a) - score(b);
    });
    for (const node of labeled) {
      const priority = node.id === this.hoverId || node.id === this.highlightId;
      if (!(showAll || priority)) continue;
      const text = node.title.length > 28 ? `${node.title.slice(0, 26)}…` : node.title;
      const y = node.y + node.r + 8 / this.k;
      const crowded = placed.some((spot) => {
        const dx = (spot.x - node.x) * this.k;
        const dy = (spot.y - y) * this.k;
        return dx * dx + dy * dy < 64 * 64;
      });
      if (crowded && !priority) continue;
      placed.push({ x: node.x, y });
      ctx.fillText(text, node.x, y);
    }
    ctx.restore();
  }

  worldPoint(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - this.tx) / this.k,
      y: (clientY - rect.top - this.ty) / this.k,
    };
  }

  hit(clientX, clientY) {
    const point = this.worldPoint(clientX, clientY);
    let found = null;
    let best = Infinity;
    for (const node of this.nodes) {
      const dx = node.x - point.x;
      const dy = node.y - point.y;
      const reach = node.r + 16 / this.k;
      const dist = dx * dx + dy * dy;
      if (dist <= reach * reach && dist < best) {
        best = dist;
        found = node;
      }
    }
    return found;
  }

  zoomAt(clientX, clientY, factor) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const wx = (sx - this.tx) / this.k;
    const wy = (sy - this.ty) / this.k;
    this.k = Math.min(3.2, Math.max(0.28, this.k * factor));
    this.tx = sx - wx * this.k;
    this.ty = sy - wy * this.k;
    this.userMoved = true;
    this.draw();
  }

  onWheel(event) {
    event.preventDefault();
    const factor = event.deltaY < 0 ? 1.08 : 0.92;
    this.zoomAt(event.clientX, event.clientY, factor);
  }

  onPointerDown(event) {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    const hit = this.hit(event.clientX, event.clientY);
    this.pointer = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      moved: false,
      hit,
    };
    if (hit) {
      this.dragging = hit;
      this.alpha = 1;
    } else {
      this.panning = true;
    }
    this.canvas.setPointerCapture?.(event.pointerId);
    this.wake();
  }

  onPointerMove(event) {
    if (event.pointerType !== "mouse") return;
    if (!this.pointer) {
      const hit = this.hit(event.clientX, event.clientY);
      const next = hit?.id || null;
      if (next !== this.hoverId) {
        this.hoverId = next;
        this.canvas.style.cursor = hit ? "pointer" : "grab";
        this.draw();
      }
      return;
    }
    const dx = event.clientX - this.pointer.x;
    const dy = event.clientY - this.pointer.y;
    if (Math.hypot(dx, dy) > 5) this.pointer.moved = true;
    if (this.dragging) {
      const point = this.worldPoint(event.clientX, event.clientY);
      this.dragging.x = point.x;
      this.dragging.y = point.y;
      this.dragging.vx = 0;
      this.dragging.vy = 0;
      this.userMoved = true;
    } else if (this.panning) {
      this.tx += event.clientX - this.pointer.x;
      this.ty += event.clientY - this.pointer.y;
      this.pointer.x = event.clientX;
      this.pointer.y = event.clientY;
      this.userMoved = true;
    }
    this.draw();
  }

  onPointerUp(event) {
    if (!this.pointer || event.pointerId !== this.pointer.id) return;
    const tap = !this.pointer.moved;
    const hit = this.pointer.hit;
    this.pointer = null;
    this.dragging = null;
    this.panning = false;
    this.canvas.style.cursor = "grab";
    if (tap && hit) this.openNode(hit);
  }

  onTouchStart(event) {
    if (event.touches.length === 2) {
      event.preventDefault();
      this.pinching = true;
      this.dragging = null;
      this.touch = null;
      const [a, b] = event.touches;
      this.pinch = {
        dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
        x: (a.clientX + b.clientX) / 2,
        y: (a.clientY + b.clientY) / 2,
      };
      return;
    }
    if (event.touches.length === 1) {
      const touch = event.touches[0];
      this.touch = {
        x: touch.clientX,
        y: touch.clientY,
        moved: false,
        hit: this.hit(touch.clientX, touch.clientY),
      };
    }
  }

  onTouchMove(event) {
    if (event.touches.length === 2 && this.pinch) {
      event.preventDefault();
      const [a, b] = event.touches;
      const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;
      const x = (a.clientX + b.clientX) / 2;
      const y = (a.clientY + b.clientY) / 2;
      this.zoomAt(x, y, dist / this.pinch.dist);
      this.tx += x - this.pinch.x;
      this.ty += y - this.pinch.y;
      this.pinch = { dist, x, y };
      this.userMoved = true;
      this.draw();
      return;
    }
    if (event.touches.length === 1 && this.touch && !this.pinching) {
      event.preventDefault();
      const touch = event.touches[0];
      const dx = touch.clientX - this.touch.x;
      const dy = touch.clientY - this.touch.y;
      if (Math.hypot(dx, dy) > 8) this.touch.moved = true;
      if (this.touch.hit && this.touch.moved) {
        this.dragging = this.touch.hit;
        const point = this.worldPoint(touch.clientX, touch.clientY);
        this.dragging.x = point.x;
        this.dragging.y = point.y;
        this.dragging.vx = 0;
        this.dragging.vy = 0;
        this.alpha = 1;
        this.wake();
      } else if (this.touch.moved) {
        this.tx += dx;
        this.ty += dy;
        this.userMoved = true;
        this.draw();
      }
      this.touch.x = touch.clientX;
      this.touch.y = touch.clientY;
    }
  }

  onTouchEnd(event) {
    if (event.touches.length < 2) this.pinching = false;
    if (event.touches.length === 0 && this.touch) {
      const tap = !this.touch.moved;
      const hit = this.touch.hit;
      this.touch = null;
      this.dragging = null;
      if (tap && hit) this.openNode(hit);
    }
  }

  openNode(node) {
    if (node.ghost) this.onCreate(node);
    else this.onOpen(node);
  }
}
