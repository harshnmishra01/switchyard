'use strict';
const { tracks, scenarios } = require('../docs/yard');
const { runPlan } = require('../docs/planning');
const assert = require('node:assert/strict');

console.log('scenario,planner,status,cost,last_tick,median_ms');
for (const [name,trips] of Object.entries(scenarios)) {
  const input = {trips,lines:tracks,closed:[]};
  const costs = new Set();
  for (const method of ['solo','joint','cbs']) {
    if (method === 'joint' && trips.length > 3) continue;
    const result = runPlan(input,method);
    const samples = [];
    for (let i=0; i<11; i++) {
      const start = performance.now();
      const run = runPlan(input,method);
      samples.push(performance.now() - start);
      assert.equal(run.cost,result.cost);
    }
    if (method !== 'solo') {
      assert.equal(result.status,'solved');
      costs.add(result.cost);
    }
    const median = samples.sort((a,b) => a-b)[5];
    console.log([name,method,result.status,result.cost,result.frames.length-1,median.toFixed(3)].join(','));
  }
  assert.equal(costs.size,1);
}
