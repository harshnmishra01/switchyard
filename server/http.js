'use strict';
const http = require('node:http');
const { Worker } = require('node:worker_threads');
const { DatabaseSync } = require('node:sqlite');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { validate } = require('../docs/planning');

class RunStore {
  constructor(filename) {
    this.db = new DatabaseSync(filename);
    this.db.exec(`CREATE TABLE IF NOT EXISTS runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT, created TEXT DEFAULT CURRENT_TIMESTAMP,
      method TEXT NOT NULL, status TEXT NOT NULL, cost INTEGER,
      input TEXT NOT NULL, result TEXT NOT NULL)`);
  }
  record(input, method, result) {
    const { lastInsertRowid } = this.db.prepare(
      'INSERT INTO runs(method,status,cost,input,result) VALUES (?,?,?,?,?)'
    ).run(method,result.status,result.cost ?? null,JSON.stringify(input),JSON.stringify(result));
    return Number(lastInsertRowid);
  }
  recent() {
    return this.db.prepare('SELECT id,created,method,status,cost FROM runs ORDER BY id DESC LIMIT 30').all();
  }
  fetch(id) {
    const row = this.db.prepare('SELECT * FROM runs WHERE id = ?').get(id);
    if (!row) return null;
    return { ...row, input:JSON.parse(row.input), result:JSON.parse(row.result) };
  }
}

class Scheduler {
  #active = 0;
  async execute(input, method) {
    if (this.#active >= 2) return null;
    this.#active++;
    try {
      return await new Promise((resolve,reject) => {
        const worker = new Worker(require.resolve('./job'), { workerData:{ input,method } });
        const deadline = setTimeout(() => {
          resolve({status:'limit'});
          worker.terminate();
        }, 8000);
        worker.once('message',resolve);
        worker.once('error',reject);
        worker.once('exit',() => {
          clearTimeout(deadline);
          reject(new Error('Worker exited before replying'));
        });
      });
    } finally { this.#active--; }
  }
}

const assets = new Set(['index.html','style.css','solver.js','yard.js','planning.js','worker.js','app.js']);
function createServer(filename = ':memory:') {
  const store = new RunStore(filename);
  const scheduler = new Scheduler();
  const server = http.createServer(async (req,res) => {
    const reply = (status, data) => {
      res.writeHead(status, {'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify(data));
    };
    try {
      const route = req.url.split('?')[0];
      const file = route === '/' ? 'index.html' : route.slice(1);
      if (req.method === 'GET' && assets.has(file)) {
        const data = await readFile(path.join(__dirname,'../docs', file));
        const type = {'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(file)];
        res.writeHead(200, {'Content-Type':type+'; charset=utf-8'});
        return res.end(data);
      }
      if (req.method === 'GET' && route === '/api/runs') return reply(200,store.recent());
      if (req.method === 'GET' && /^\/api\/runs\/\d{1,12}$/.test(route)) {
        const row = store.fetch(Number(route.split('/').pop()));
        return row ? reply(200,row) : reply(404,{error:'Run not found'});
      }
      if (route !== '/api/runs' || req.method !== 'POST') return reply(404,{error:'Unknown route'});
      if (req.headers['content-type']?.split(';')[0] !== 'application/json')
        return reply(415,{error:'Use application/json'});
      let body = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        body += chunk;
        if (Buffer.byteLength(body) > 8192) return reply(413,{error:'Payload exceeds 8 KiB'});
      }
      let input, method;
      try {
        ({input,method = 'cbs'} = JSON.parse(body));
        if (!['joint','solo','cbs'].includes(method)) throw new Error('Invalid method');
        validate(input);
        input = { lines:input.lines, closed:input.closed, trips:input.trips };
      } catch { return reply(400,{error:'Invalid scenario or planner'}); }
      const result = await scheduler.execute(input,method);
      if (!result) return reply(429,{error:'Both worker slots are busy'});
      return reply(201,{id:store.record(input,method,result),result});
    } catch {
      reply(500,{error:'Run failed'});
    }
  });
  server.on('close',() => store.db.close());
  return server;
}
if (require.main === module) {
  const port = Number(process.env.PORT || 8080);
  createServer('switchyard.sqlite').listen(port,'127.0.0.1',() =>
    console.log('Switchyard at http://127.0.0.1:' + port));
}
module.exports = { createServer };
