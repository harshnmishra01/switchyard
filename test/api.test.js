const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server/http');
const input = require('../example.json');

async function start(filename) {
  const server = createServer(filename).listen(0,'127.0.0.1');
  await once(server,'listening');
  return {
    request: (url,init) => fetch('http://127.0.0.1:'+server.address().port+url,init),
    close: () => new Promise(resolve => server.close(resolve))
  };
}
const post = body => ({method:'POST',headers:{'Content-Type':'application/json'},body});

test('worker computes and SQLite preserves a replay across restarts', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'yard-'));
  const db = path.join(dir,'test.sqlite');
  let api = await start(db);
  t.after(async () => { await api.close(); fs.rmSync(dir,{recursive:true}); });
  const res = await api.request('/api/runs',post(JSON.stringify({input})));
  assert.equal(res.status,201);
  const {id,result} = await res.json();
  assert.equal(result.cost,29);
  await api.close();
  api = await start(db);
  const saved = await (await api.request('/api/runs/'+id)).json();
  assert.deepEqual(saved.input,input);
  assert.deepEqual(saved.result,result);
  assert.equal((await (await api.request('/api/runs')).json())[0].id,id);
});

test('static entry point, worker and bad requests', async t => {
  const api = await start();
  t.after(api.close);
  assert.match(await (await api.request('/')).text(), /Rail dispatch/);
  assert.match(await (await api.request('/worker.js')).text(), /importScripts/);
  assert.equal((await api.request('/api/runs/5')).status,404);
  assert.equal((await api.request('/api/runs',post('{'))).status,400);
  assert.equal((await api.request('/api/runs',post(' '.repeat(8200)))).status,413);
  assert.equal((await api.request('/api/runs',{method:'POST'})).status,415);
  assert.equal((await api.request('/server/http.js')).status,404);
});
