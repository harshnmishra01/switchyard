const test = require('node:test');
const assert = require('node:assert/strict');
const { MinHeap, TrackGraph, Dispatcher } = require('../docs/solver');
const { tracks, scenarios } = require('../docs/yard');

test('heap handles ties, drained queues and reinsertion', () => {
  const q = new MinHeap((a,b) => a < b);
  const values = Array.from({length:100}, (_,i) => (i*31)%17);
  values.forEach(x => q.push(x));
  assert.deepEqual(values.map(() => q.pop()), values.sort((a,b) => a-b));
  assert.equal(q.pop(), undefined);
  q.push(9);
  assert.equal(q.pop(), 9);
});

test('a closure never splices its neighbors together', () => {
  const graph = new TrackGraph(['ABC'], ['B']);
  assert.equal(new Dispatcher(graph, ['AC']).solve(), null);
  assert.throws(() => new Dispatcher(graph, ['AB']), RangeError);
  assert.throws(() => new Dispatcher(graph, ['AC','AA']), RangeError);
});

test('no passing on a single track, no moving parked trains', () => {
  const g = new TrackGraph(['ABC']);
  assert.equal(new Dispatcher(g, ['AC','CA']).solve(), null);
  assert.equal(new Dispatcher(g, ['AC','BB']).solve(), null);
  assert.equal(new Dispatcher(g, ['AA']).solve().cost, 0);
});

test('one train waits for the crossing', () => {
  const result = new Dispatcher(new TrackGraph(['ABC','DBE']), ['AC','DE']).solve();
  assert.equal(result.cost, 5);
  assert.equal(result.lower, 4);
});

for (const [name, trips] of Object.entries(scenarios)) {
  if (trips.length > 3) continue;
  test(name + ' obeys movement and cost rules', () => {
    const g = new TrackGraph(tracks);
    const {frames,cost,lower} = new Dispatcher(g,trips).solve();
    assert.ok(cost >= lower);
    assert.deepEqual(frames[0], trips.map(s => s[0]));
    assert.deepEqual(frames.at(-1), trips.map(s => s[1]));
    assert.equal(cost, trips.reduce((n,s,i) => n + frames.findIndex(f => f[i] === s[1]),0));
    for (let t=1; t<frames.length; t++) {
      const prev = frames[t-1], now = frames[t];
      assert.equal(new Set(now).size, trips.length);
      now.forEach((v,i) => {
        if (v === prev[i]) return;
        assert.notEqual(prev[i], trips[i][1]);
        assert.ok(g.neighbors(prev[i]).includes(v));
        assert.ok(!prev.some((w,j) => w === v && now[j] === prev[i]));
      });
    }
  });
}

// Independent Bellman-Ford oracle on all ordered pairs of distinct vertices.
// No solver transitions, conflict checks, graph, distances or heap are reused.
test('matches exhaustive relaxation on 432 small routing problems', () => {
  const pairs = [...'ABCD'].flatMap(a => [...'ABCD'].filter(b => a !== b).map(b => a+b));
  for (const edges of ['AB BC CD','AB BC CD DA','AB BC BD']) {
    const links = edges.split(' ');
    const graph = new TrackGraph(links);
    for (const goal of pairs) {
      const cost = Object.fromEntries(pairs.map(p => [p,p === goal ? 0 : Infinity]));
      for (let pass=1; pass<pairs.length; pass++) {
        for (const p of pairs) for (const q of pairs) {
          if (p === q || p === q[1]+q[0]) continue;
          if ([0,1].some(i => p[i] !== q[i] && (p[i] === goal[i] ||
            !links.some(link => link.includes(p[i]) && link.includes(q[i]))))) continue;
          const step = Number(p[0] !== goal[0]) + Number(p[1] !== goal[1]);
          cost[p] = Math.min(cost[p], step + cost[q]);
        }
      }
      for (const start of pairs) {
        const trips = [start[0]+goal[0], start[1]+goal[1]];
        assert.equal(new Dispatcher(graph,trips).solve()?.cost ?? Infinity, cost[start]);
      }
    }
  }
});
