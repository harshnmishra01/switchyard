'use strict';

// A comparator keeps queue policy separate from search policy.
class MinHeap {
  #items = [];
  constructor(before) { this.before = before; }
  get size() { return this.#items.length; }

  push(value) {
    const a = this.#items;
    let i = a.push(value) - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.before(value, a[parent])) break;
      a[i] = a[parent];
      i = parent;
    }
    a[i] = value;
  }

  pop() {
    const a = this.#items;
    const min = a[0], last = a.pop();
    if (!a.length) return min;
    let i = 0;
    while (2 * i + 1 < a.length) {
      let child = 2 * i + 1;
      if (child + 1 < a.length && this.before(a[child + 1], a[child])) child++;
      if (!this.before(a[child], last)) break;
      a[i] = a[child];
      i = child;
    }
    a[i] = last;
    return min;
  }
}

class TrackGraph {
  #adj = new Map();
  constructor(lines, closed = []) {
    const blocked = new Set(closed);
    for (const line of lines) {
      let prev;
      for (const v of line) {
        if (blocked.has(v)) { prev = undefined; continue; }
        if (!this.#adj.has(v)) this.#adj.set(v, new Set());
        if (prev !== undefined) {
          this.#adj.get(prev).add(v);
          this.#adj.get(v).add(prev);
        }
        prev = v;
      }
    }
  }

  neighbors(v) { return [...this.#adj.get(v)]; }

  distances(goal) {
    const queue = [goal], dist = new Map([[goal, 0]]);
    for (let i = 0; i < queue.length; i++) {
      for (const v of this.neighbors(queue[i])) {
        if (dist.has(v)) continue;
        dist.set(v, dist.get(queue[i]) + 1);
        queue.push(v);
      }
    }
    return dist;
  }

  validate(nodes) {
    if (new Set(nodes).size !== nodes.length || nodes.some(v => !this.#adj.has(v)))
      throw new RangeError('Expected distinct stations on the open network');
  }
}

// A train can enter a vacated station but cannot cross an oncoming train.
function conflict(from, to, i, j) {
  if (to[i] === to[j]) return 'station';
  if (from[i] === to[j] && from[j] === to[i]) return 'swap';
  return null;
}

class Dispatcher {
  constructor(graph, trips) {
    if (!trips.length) throw new RangeError('At least one train required');
    this.graph = graph;
    this.start = trips.map(t => t[0]);
    this.goals = trips.map(t => t[1]);
    graph.validate(this.start);
    graph.validate(this.goals);
    this.tables = this.goals.map(v => graph.distances(v));
  }

  estimate(state) {
    return state.reduce((sum, v, i) => sum + (this.tables[i].get(v) ?? Infinity), 0);
  }

  independent() {
    if (!Number.isFinite(this.estimate(this.start))) return null;
    const frames = [this.start];
    while (this.estimate(frames.at(-1))) {
      frames.push(frames.at(-1).map((v, i) => {
        const d = this.tables[i];
        return d.get(v) ? this.graph.neighbors(v).find(w => d.get(w) === d.get(v) - 1) : v;
      }));
    }
    return frames;
  }

  // Prune invalid prefixes instead of materializing the Cartesian product.
  *moves(from, partial = []) {
    const i = partial.length;
    if (i === from.length) {
      if (partial.some((v, j) => v !== from[j])) yield partial;
      return;
    }
    const v = from[i];
    const choices = v === this.goals[i] ? [v] : [...this.graph.neighbors(v), v];
    for (const w of choices) {
      if (!this.tables[i].has(w)) continue;
      const next = [...partial, w];
      if (partial.some((_, j) => conflict(from, next, i, j))) continue;
      yield* this.moves(from, next);
    }
  }

  solve(limit = Infinity) {
    const lower = this.estimate(this.start);
    if (!Number.isFinite(lower)) return null;
    const queue = new MinHeap((a, b) => a.f < b.f || (a.f === b.f && a.g > b.g));
    const best = new Map([[JSON.stringify(this.start), 0]]);
    queue.push({ state: this.start, g: 0, f: lower });
    let expanded = 0;
    while (queue.size) {
      const node = queue.pop();
      if (best.get(JSON.stringify(node.state)) !== node.g) continue;
      if (node.g === node.f) {
        const frames = [];
        for (let p = node; p; p = p.parent) frames.push(p.state);
        return { frames: frames.reverse(), cost: node.g, expanded, lower };
      }
      if (expanded >= limit) throw new RangeError("Search budget exhausted");
      expanded++;
      // Each unfinished train pays one tick, including when waiting.
      const g = node.g + node.state.filter((v, i) => v !== this.goals[i]).length;
      for (const state of this.moves(node.state)) {
        const key = JSON.stringify(state);
        if (g >= (best.get(key) ?? Infinity)) continue;
        best.set(key, g);
        queue.push({ state, g, f: g + this.estimate(state), parent: node });
      }
    }
    return null;
  }
}

if (typeof module !== 'undefined') module.exports = { MinHeap, TrackGraph, Dispatcher, conflict };
