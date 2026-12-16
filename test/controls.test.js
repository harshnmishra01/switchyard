const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

test('controls switch planners, step, close, recover, and replay', () => {
  const html = fs.readFileSync('docs/index.html','utf8');
  const elements = {};
  for (const [,id] of html.matchAll(/id="(\w+)"/g)) elements[id] = { setAttribute() {} };
  const { scene, report, solo, safe, next, map, reset, play, time } = elements;
  scene.add = option => { scene.value ??= option.name; };
  let advance;
  const context = vm.createContext({
    location:{protocol:'file:',hash:''}, performance,
    document: { getElementById: id => elements[id], querySelector: () => ({ focus() {} }) },
    Option: class { constructor(name) { this.name = name; } },
    setInterval(fn) { advance = fn; return 1; },
    clearInterval() { advance = null; }
  });
  for (const [,file] of html.matchAll(/script src="(.*?)"/g))
    vm.runInContext(fs.readFileSync('docs/' + file,'utf8'), context);
  assert.match(report.innerHTML,/16 train-ticks/);
  solo.onclick();
  assert.match(report.innerHTML,/Tick 3/);
  for (let i=0; i<3; i++) next.onclick();
  assert.match(time.textContent,/3\/6/);
  safe.onclick();
  map.onclick({target:{closest:() => ({dataset:{id:'B'}})}});
  assert.ok(play.disabled);
  reset.onclick();
  assert.ok(!play.disabled);
  scene.value = 'Wait or collide';
  scene.onchange();
  assert.match(report.innerHTML,/5 train-ticks/);
  play.onclick();
  for (let i=0; i<3; i++) advance();
  assert.equal(advance,null);
  elements.compare.onclick();
  assert.match(elements.comparison.innerHTML,/conflict/);
  elements.jobs.value='AA';
  elements.edit.onsubmit({preventDefault(){}});
  assert.ok(elements.error.textContent);
  assert.ok(next.disabled);
});
