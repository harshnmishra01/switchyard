'use strict';

const $ = id => document.getElementById(id);
const colors = ['#65d6ff', '#ffbd70', '#d7a0ff', '#ff98aa', '#94fba6', '#fff493'];
const closed = new Set();
let method = 'cbs', activeLines = tracks, trips, frames, timer, tick, incidents;

for (const name of Object.keys(scenarios)) $('scene').add(new Option(name, name));

function findConflicts(plan) {
  const events = [];
  plan.forEach((state, t) => {
    for (let i = 0; i < state.length; i++) {
      for (let j = 0; j < i; j++) {
        const type = conflict(plan[t - 1] ?? state, state, i, j);
        if (type) events.push({ t, i, j, type, location: type === 'swap'
          ? state[i] + '–' + state[j] : state[i] });
      }
    }
  });
  return events;
}

function pause() {
  clearInterval(timer);
  timer = null;
  $('play').textContent = '▶ Play';
}

let generation = 0;
const workers = new Set();
const input = () => ({ trips, lines: activeLines, closed: [...closed] });
const labels = { cbs: 'CBS', joint: 'Joint A*', solo: 'Solo BFS' };

function compute(strategy, done) {
  const snapshot = input();
  if (location.protocol === 'file:' || typeof Worker === 'undefined') {
    const start = performance.now();
    done({ ...runPlan(snapshot, strategy), ms: performance.now() - start });
    return;
  }
  const worker = new Worker('worker.js');
  workers.add(worker);
  const finish = result => {
    workers.delete(worker);
    worker.terminate();
    done(result);
  };
  worker.onmessage = event => finish(event.data);
  worker.onerror = () => finish({status:'error', message:'Worker unavailable. Reload the page.'});
  worker.postMessage({input:snapshot, method:strategy});
}

function plan() {
  pause();
  const id = ++generation;
  for (const worker of workers) worker.terminate();
  workers.clear();
  $('comparison').textContent = 'Compare travel cost and execution time on the current network.';
  $('compare').disabled = false;
  $('jobs').value = trips.join(', ');
  $('lines').value = activeLines.join(', ');
  $('safe').setAttribute('aria-pressed', method === 'joint');
  $('safe').disabled = trips.length > 3;
  $('solo').setAttribute('aria-pressed', method === 'solo');
  $('cbs').setAttribute('aria-pressed', method === 'cbs');
  $('reset').disabled = !closed.size;
  $('report').textContent = 'Planning…';
  $('log').textContent = '';
  frames = null;
  incidents = [];
  $('tick').max = 0;
  $('tick').disabled = $('play').disabled = true;
  draw(0);
  compute(method, result => {
    if (generation !== id) return;
    frames = result.frames;
    incidents = findConflicts(frames ?? []);
    const first = incidents[0];
    const title = {limit:'Search limit reached', impossible:'No route', error:'Planner unavailable',
      conflict:'Conflict detected',solved:'Optimal schedule'}[result.status];
    const detail = result.status === 'limit' ? 'Feasibility unknown. Simplify the network or try another planner.' :
      result.status === 'error' ? 'Reload the page to retry.' :
      !frames ? 'Reopen stations or edit the network.' :
      first ? `Tick ${first.t} · ${first.type === 'swap' ? 'Head-on swap on' : 'Both trains at'} ${first.location}. Unsafe proposal.` :
      `${result.cost} train-ticks · ${result.ms.toFixed(2)} ms<br>Solo lower bound: ${result.lower} ticks` +
      (result.expanded == null ? '' : `<br>${result.expanded} ${method === 'cbs' ? 'constraint nodes popped' : 'joint states expanded'}`);
    $('report').innerHTML = `<strong style="color:${!frames || first ? '#ff957c' : 'var(--lime)'}">${title}</strong><p>${detail}</p>`;
    $('log').innerHTML = result.trace?.length ?
      '<p>First 15 conflicts explored across branches, including rejected alternatives.</p><ol>' +
      result.trace.map(e => `<li>Cost ${e.cost} · tick ${e.t} · T${e.i+1} and T${e.j+1} · ${e.type} at ${e.at}</li>`).join('') + '</ol>' :
      'Choose CBS with a conflicting plan to inspect the search.';
    $('tick').max = frames ? frames.length - 1 : 0;
    $('tick').disabled = $('play').disabled = !frames;
    const focus = document.activeElement?.dataset?.id;
    draw(0);
    if (focus) document.querySelector(`[data-id="${focus}"]`)?.focus({preventScroll:true});
  });
}

function draw(t) {
  tick = t;
  $('tick').value = t;
  $('time').textContent = 'T ' + t + '/' + $('tick').max;
  $('prev').disabled = !t;
  $('next').disabled = t >= Number($('tick').max);
  if ($('next').disabled) pause();

  const positions = frames?.[t] ?? trips.map(s => s[0]);
  const points = path => [...path].map(v => stations[v].join(',')).join(' ');
  const line = (path, color, width, extra = '') =>
    `<polyline points="${points(path)}" stroke="${color}" stroke-width="${width}" fill="none" stroke-linejoin="round" ${extra}/>`;
  let svg = activeLines.map(path => line(path, '#415563', 14) + line(path, '#101a23', 7)).join('');
  $('routes').innerHTML = trips.map((trip, i) => {
    const arrival = frames?.findIndex(s => s[i] === trip[1]);
    const path = frames?.slice(0, arrival + 1).map(s => s[i]) ?? [];
    svg += line(path, colors[i], 4, 'stroke-dasharray="8 6"');
    const trace = path.map((v, k) => k === Math.min(t, arrival) ? `<mark> ${v} </mark>` : v).join(' ');
    return `<div class="route"><div class="line"><b style="color:${colors[i]}">T${i+1} &nbsp; ${trip[0]} → ${trip[1]}</b><small>${frames ? 'Arrival · ' + arrival : 'Blocked'}</small></div><div class="path">${trace}</div></div>`;
  }).join('');

  for (const [v, [x,y]] of Object.entries(stations)) {
    const locked = trips.some(s => s.includes(v));
    const blocked = closed.has(v);
    const action = locked ? '' : `role="button" tabindex="0" data-id="${v}" aria-label="${blocked ? 'Reopen' : 'Close'} station ${v}"`;
    const trains = positions.flatMap((w,i) => w === v ? [i] : []);
    const danger = incidents.some(e => e.t === t && e.location.includes(v));
    svg += `<g transform="translate(${x} ${y})" ${action}>
      <circle r="18" fill="#101b24" stroke="${blocked ? '#ff957c' : '#849aa8'}" stroke-width="3"/>
      <text y="-31">${v}</text>${blocked ? '<text y="6">×</text>' : ''}
      ${danger ? '<circle r="28" fill="none" stroke="#ff735b" stroke-width="5"/>' : ''}`;
    trains.forEach((i,k) => {
      const dx = (k - (trains.length-1)/2)*39;
      svg += `<g transform="translate(${dx} 0)"><rect x="-20" y="-17" width="40" height="34" rx="9" fill="${colors[i]}"/><text y="6" style="fill:#101b24;font-size:17px">T${i+1}</text></g>`;
    });
    svg += '</g>';
  }
  $('map').innerHTML = svg;
}

function toggle(event) {
  const target = event.target.closest('[data-id]');
  if (!target) return;
  const id = target.dataset.id;
  if (!closed.delete(id)) closed.add(id);
  plan();
  document.querySelector(`[data-id="${id}"]`).focus({preventScroll:true});
}
$('map').onclick = toggle;
$('map').onkeydown = e => {
  if (['Enter',' '].includes(e.key)) { e.preventDefault(); toggle(e); }
};
$('scene').onchange = () => {
  const preset = scenarios[$('scene').value];
  if (preset) apply({trips:preset, lines:tracks, closed:[]}, false);
};
$('reset').onclick = () => { closed.clear(); plan(); };
$('safe').onclick = () => { method = 'joint'; plan(); };
$('solo').onclick = () => { method = 'solo'; plan(); };
$('cbs').onclick = () => { method = 'cbs'; plan(); };
$('tick').oninput = e => { pause(); draw(Number(e.target.value)); };
$('prev').onclick = () => { pause(); draw(tick-1); };
$('next').onclick = () => { pause(); draw(tick+1); };
$('play').onclick = () => {
  if (timer) return pause();
  if ($('next').disabled) draw(0);
  $('play').textContent = 'Ⅱ Pause';
  timer = setInterval(() => draw(tick+1), 800);
};

function apply(spec, custom = true) {
  validate(spec);
  if (custom) $('scene').value = 'custom';
  trips = spec.trips;
  activeLines = spec.lines;
  if (trips.length > 3 && method === 'joint') method = 'cbs';
  closed.clear();
  for (const v of spec.closed) closed.add(v);
  $('notice').textContent = $('error').textContent = '';
  plan();
}

const parseList = s => s.toUpperCase().trim().split(/[,\s]+/);
$('edit').onsubmit = event => {
  event.preventDefault();
  try {
    apply({ trips:parseList($('jobs').value), lines:parseList($('lines').value), closed:[...closed] });
  } catch (error) { $('error').textContent = error.message; }
};

$('save').onclick = () => {
  try {
    localStorage.setItem('switchyard.v1',JSON.stringify(input()));
    $('notice').textContent = 'Current network saved in this browser.';
  } catch { $('notice').textContent = 'Browser storage unavailable.'; }
};
$('load').onclick = () => {
  try { apply(JSON.parse(localStorage.getItem('switchyard.v1'))); }
  catch { $('notice').textContent = 'No valid saved network found.'; }
};
$('share').onclick = async () => {
  try {
    if (location.protocol === 'file:') throw new Error();
    await navigator.clipboard.writeText(location.href.split('#')[0] + '#' +
      encodeURIComponent(JSON.stringify(input())));
    $('notice').textContent = 'Current scenario link copied.';
  } catch { $('notice').textContent = 'Link unavailable. Export JSON instead.'; }
};
$('download').onclick = () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(input(),null,2)],{type:'application/json'}));
  link.download = 'scenario.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href),1000);
};

$('compare').onclick = () => {
  const id = generation;
  $('compare').disabled = true;
  $('comparison').textContent = 'Comparing…';
  const queue = ['solo','joint','cbs'];
  const rows = [];
  function next() {
    const strategy = queue.shift();
    compute(strategy, result => {
      if (generation !== id) return;
      const status = strategy === 'joint' && trips.length > 3 ? '3 trains max' : result.status;
      rows.push(`<tr><td>${labels[strategy]}</td><td>${status}</td><td>${result.cost ?? '—'}</td><td>${result.frames ? result.frames.length-1 : '—'}</td><td>${result.ms?.toFixed(2) ?? '—'}</td></tr>`);
      if (queue.length) return next();
      $('comparison').innerHTML = '<table><thead><tr><th>Planner</th><th>Status</th><th>Cost</th><th>Last tick</th><th>ms</th></tr></thead><tbody>' +
        rows.join('') + '</tbody></table><p>Single run, excluding worker startup. Conflicting routes are infeasible.</p>';
      $('compare').disabled = false;
    });
  }
  next();
};

const customOption = new Option('Custom network', 'custom');
customOption.disabled = true;
$('scene').add(customOption);
function initialize() {
  try {
    if (location.hash) return apply(JSON.parse(decodeURIComponent(location.hash.slice(1))));
  } catch { $('scene').value = Object.keys(scenarios)[0]; }
  $('scene').onchange();
}
initialize();
