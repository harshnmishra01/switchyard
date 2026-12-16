'use strict';

const core = typeof module === 'undefined'
  ? { MinHeap, TrackGraph, Dispatcher, conflict } : require('./solver');
const yard = typeof module === 'undefined' ? { stations, tracks } : require('./yard');

function validate(input) {
  if (!input || !Array.isArray(input.trips) || !Array.isArray(input.lines) ||
      !Array.isArray(input.closed)) throw new TypeError('Expected trips, lines and closed arrays');
  const { trips, lines, closed } = input;
  const valid = v => typeof v === 'string' && /^[A-Q]$/.test(v);
  if (!lines.length || lines.length > 48 || lines.some(line =>
    typeof line !== 'string' || !/^[A-Q]{2,17}$/.test(line) || /(.)\1/.test(line)))
    throw new TypeError('Provide 1–48 track strings using A–Q, with no self-loops');
  if (closed.length > 17 || !closed.every(valid)) throw new TypeError('Invalid closures');
  if (!trips.length || trips.length > 6 || trips.some(t => typeof t !== 'string' ||
      !/^[A-Q]{2}$/.test(t) || t[0] === t[1])) throw new TypeError('Use 1–6 trips like AG, JO');
  // Keep isolated nodes so a cut reports infeasibility, not a malformed input.
  const graph = new core.TrackGraph([...Object.keys(yard.stations), ...lines], closed);
  return new core.Dispatcher(graph, trips);
}

function firstConflict(frames) {
  for (let t = 1; t < frames.length; t++) {
    for (let i = 0; i < frames[t].length; i++) {
      for (let j = 0; j < i; j++) {
        const type = core.conflict(frames[t-1], frames[t], i, j);
        if (type) return { t, i, j, type };
      }
    }
  }
  return null;
}

function combine(paths) {
  return Array.from({ length: Math.max(...paths.map(p => p.length)) },
    (_, t) => paths.map(p => p[t] ?? p.at(-1)));
}

// Constraints forbid arrival at one station, or traversal of one directed edge,
// at a particular tick. Permanent parking makes the first goal visit final.
class ConflictSearch {
  constructor(dispatcher, budget = 1500) {
    this.d = dispatcher;
    this.budget = budget;
    this.expanded = 0;
    this.lowLevel = 0;
    this.trace = [];
  }

  route(i, rules) {
    const start = this.d.start[i], goal = this.d.goals[i], dist = this.d.tables[i];
    if (!dist.has(start)) return null;
    const forbidden = new Set();
    let last = 0, lastGoal = -1;
    for (const { t, from, to } of rules) {
      forbidden.add(t + ':' + from + to);
      last = Math.max(last, t);
      if (!from && to === goal) lastGoal = Math.max(lastGoal, t);
    }
    const open = new core.MinHeap((a,b) => a.f < b.f || (a.f === b.f && a.t > b.t));
    open.push({ v: start, t: 0, f: dist.get(start) });
    const seen = new Set([start + 0]);
    while (open.size) {
      const node = open.pop();
      if (++this.lowLevel > 150000) throw new RangeError('Search budget exhausted');
      if (node.v === goal) {
        const path = [];
        for (let p = node; p; p = p.parent) path.push(p.v);
        return path.reverse();
      }
      const t = node.t + 1;
      // After the last constraint a simple shortest suffix always suffices.
      if (t > last + dist.size - 1) continue;
      for (const v of [...this.d.graph.neighbors(node.v), node.v]) {
        if (seen.has(v + t) || (v === goal && t <= lastGoal)) continue;
        if (forbidden.has(t + ':' + v) || forbidden.has(t + ':' + node.v + v)) continue;
        seen.add(v + t);
        open.push({ v, t, f: t + dist.get(v), parent: node });
      }
    }
    return null;
  }

  solve() {
    const lower = this.d.estimate(this.d.start);
    if (!Number.isFinite(lower)) return null;
    const open = new core.MinHeap((a,b) => a.cost < b.cost);
    const rules = this.d.start.map(() => []);
    const paths = rules.map((r,i) => this.route(i,r));
    open.push({ rules, paths, cost: lower });
    const visited = new Set();
    while (open.size) {
      if (++this.expanded > this.budget) throw new RangeError('Search budget exhausted');
      const node = open.pop();
      const frames = combine(node.paths);
      const event = firstConflict(frames);
      if (!event) return { frames, cost: node.cost, lower, expanded: this.expanded,
        lowLevel: this.lowLevel, trace: this.trace };
      const { t, i, j, type } = event;
      if (this.trace.length < 15) this.trace.push({ ...event, cost: node.cost,
        at: type === 'swap' ? frames[t][i] + '–' + frames[t][j] : frames[t][i] });
      for (const k of [i,j]) {
        const rule = { t, from: type === 'swap' ? frames[t-1][k] : '', to: frames[t][k] };
        const childRules = node.rules.slice();
        childRules[k] = [...childRules[k], rule];
        const key = JSON.stringify(childRules.map(list => list.map(r => JSON.stringify(r)).sort()));
        if (visited.has(key)) continue;
        visited.add(key);
        const path = this.route(k, childRules[k]);
        if (!path) continue;
        const childPaths = node.paths.slice();
        childPaths[k] = path;
        open.push({ rules: childRules, paths: childPaths,
          cost: node.cost + path.length - node.paths[k].length });
      }
    }
    return null;
  }
}

function runPlan(input, method = 'cbs') {
  const d = validate(input);
  if (!['joint','cbs','solo'].includes(method)) throw new TypeError('Unknown planner');
  if (method === 'joint' && input.trips.length > 3) return { status:'limit' };
  const lower = d.estimate(d.start);
  try {
    if (!Number.isFinite(lower)) return { status:'impossible' };
    if (method === 'solo') {
      const frames = d.independent();
      return { frames, lower, cost: lower, status:firstConflict(frames) ? 'conflict' : 'solved' };
    }
    const result = method === 'joint' ? d.solve(5000) : new ConflictSearch(d).solve();
    return result ? { ...result, status:'solved' } : { status:'impossible' };
  } catch (err) {
    if (err.message !== 'Search budget exhausted') throw err;
    return { status:'limit' };
  }
}

if (typeof module !== 'undefined') module.exports = { runPlan, validate, ConflictSearch, firstConflict };
