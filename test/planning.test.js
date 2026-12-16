const test = require('node:test');
const assert = require('node:assert/strict');
const { runPlan, firstConflict, ConflictSearch, validate } = require('../docs/planning');
const { tracks:lines, scenarios } = require('../docs/yard');

function audit(input, result) {
  const { frames, cost } = result;
  assert.equal(result.status,'solved');
  assert.equal(firstConflict(frames),null);
  const {graph,start,goals} = validate(input);
  assert.deepEqual(frames[0],start);
  assert.deepEqual(frames.at(-1),goals);
  let total = 0;
  for (let t=1; t<frames.length; t++) {
    const prev = frames[t-1];
    frames[t].forEach((v,i) => {
      if (prev[i] === goals[i]) assert.equal(v,goals[i]);
      else total++;
      if (prev[i] !== v) assert.ok(graph.neighbors(prev[i]).includes(v));
    });
  }
  assert.equal(cost,total);
}

test('all presets have legal CBS solutions', () => {
  for (const trips of Object.values(scenarios)) {
    const spec = {lines,trips,closed:[]};
    audit(spec,runPlan(spec));
    assert.equal(runPlan(spec,'solo').status,'conflict');
  }
});

test('CBS matches joint A* across 144 ordered two-train ring problems including parked starts', () => {
  const { Dispatcher, TrackGraph } = require('../docs/solver');
  const graph = new TrackGraph(['ABCDA']);
  const pairs = [...'ABCD'].flatMap(a => [...'ABCD'].filter(b => b !== a).map(b => a+b));
  for (const s of pairs) for (const g of pairs) {
    const d = new Dispatcher(graph,[s[0]+g[0],s[1]+g[1]]);
    const result = new ConflictSearch(d).solve();
    assert.equal(result.cost,d.solve().cost);
    assert.equal(firstConflict(result.frames),null);
  }
});

test('future goal constraints force delayed parking', () => {
  const search = new ConflictSearch(validate({lines:['ABC'],trips:['AC'],closed:[]}));
  const route = search.route(0,[{t:4,from:'',to:'C'}]);
  assert.equal(route.indexOf('C'),5);
});

test('closure, budget exhaustion, and malformed requests are distinct', () => {
  const spec = {lines, trips:['AG','GA'], closed:[]};
  assert.equal(runPlan({...spec,closed:['B']}).status,'impossible');
  assert.throws(() => new ConflictSearch(validate(spec),0).solve(),/budget/);
  for (const changes of [{trips:['AA']},{lines:['<svg>']},{closed:['A']},{trips:['AG','BG']}])
    assert.throws(() => runPlan({...spec,...changes}));
});
