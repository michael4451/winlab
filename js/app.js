// Pages, progress and navigation.
import { FILES, parseModule } from './content.js';
import { markdown, inline, esc, codeBlock } from './markdown.js';
import { Terminal } from './terminal.js';
import { checks } from './checks.js';
import { missions } from './missions.js';
import { commands } from './commands.js';

const $ = s => document.querySelector(s), main = $('#main');
const DAY = 864e5, GAPS = [0, 1, 3, 7, 16, 35, 90];
const blank = () => ({ done: {}, tasks: {}, cards: {}, missions: {}, last: null, theme: '' });
let S = blank();
try { S = { ...S, ...JSON.parse(localStorage.getItem('winlab') || '{}') }; } catch { /* corrupt or blocked storage: start fresh */ }
const save = () => { try { localStorage.setItem('winlab', JSON.stringify(S)); } catch { toast('Progress cannot be saved in this browser mode.'); } badge(); };
let mods = [], lessons = [], cards = new Map(), onRun = null, dropped = null;
const term = new Terminal(); term.listeners.add(r => onRun?.(r));

function toast(msg, label, fn) { const t = $('#toast'); t.innerHTML = `<span>${esc(msg)}</span>${label ? `<button type="button">${esc(label)}</button>` : ''}`; if (label) t.querySelector('button').onclick = () => { t.hidden = true; fn(); }; t.hidden = false; clearTimeout(toast.t); if (!label) toast.t = setTimeout(() => { t.hidden = true; }, 3500); }
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const dot = on => `<span class="dot${on ? ' on' : ''}" role="img" aria-label="${on ? 'Done' : 'Not done'}"></span>`;

// ---- spaced repetition
function grade(id, good) { const c = S.cards[id] || { b: 0 }; c.b = good ? Math.min(c.b + 1, GAPS.length - 1) : 0; c.d = Date.now() + (good ? GAPS[c.b] * DAY : 0); S.cards[id] = c; save(); }
const dueCards = () => [...cards.keys()].filter(id => S.cards[id] && S.cards[id].d <= Date.now());
function badge() { const n = dueCards().length, b = $('#due'); b.hidden = !n; b.textContent = n > 99 ? '99+' : n; b.setAttribute('aria-label', plural(n, 'card') + ' due'); }

// ---- shared pieces
function quizEl(q, after) {
  const el = document.createElement('div'); el.className = 'quiz'; const opts = shuffle(q.a);
  el.innerHTML = `<p>${inline(q.q)}</p>${opts.map((o, i) => `<button type="button" class="opt" data-i="${i}">${inline(o.t)}</button>`).join('')}<p class="why" role="status" hidden></p>`;
  el.addEventListener('click', e => {
    const b = e.target.closest('.opt'); if (!b || b.disabled) return; const good = opts[b.dataset.i].ok;
    el.querySelectorAll('.opt').forEach((x, i) => { x.disabled = true; if (opts[i].ok) x.classList.add('right'); }); if (!good) b.classList.add('wrong');
    const w = el.querySelector('.why'); w.hidden = false; w.innerHTML = `<strong>${good ? 'Correct.' : 'Not quite.'}</strong> ${inline(q.why)}`; grade(q.id, good); after?.(good);
  });
  return el;
}
function solution(sol) { const up = sol.some(s => s.startsWith('!')); return codeBlock(sol.map(s => s.replace(/^!/, '')).join('\n'), up ? 'admin' : 'ps'); }
function taskEl(t, on, sol) {
  const el = document.createElement('div'); el.className = 'task' + (on ? ' on' : ''); el.innerHTML = `${dot(on)}<p>${inline(t)}</p><button type="button" class="btn quiet">Show answer</button>`;
  el.querySelector('.btn').onclick = e => { e.target.insertAdjacentHTML('afterend', solution(sol)); e.target.remove(); };
  el.solve = () => { el.classList.add('on'); el.querySelector('.dot').outerHTML = dot(true); }; return el;
}
const view = (html, dock = 'none') => { document.body.dataset.term = dock; main.innerHTML = html; main.scrollTop = 0; };

// ---- pages
function learn() {
  const n = lessons.filter(l => S.done[l.id]).length, next = lessons.find(l => l.id === S.last && !S.done[l.id]) || lessons.find(l => !S.done[l.id]);
  const isPad = /iPad|iPhone|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1, installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  view(`<h1>${n ? 'Your Windows course' : 'Learn Windows 11 from the inside'}</h1>
  <p class="lead">${n ? `${n} of ${lessons.length} lessons done.` : `${lessons.length} short lessons and ${missions.length} missions, with a simulated Windows PC to practise on. Everything works offline.`}</p>
  ${n ? `<div class="bar"><i style="width:${100 * n / lessons.length}%"></i></div>` : ''}
  <div class="row">${next ? `<a class="btn main" href="#/l/${next.id}">${n ? 'Continue' : 'Start'}: ${esc(next.title)}</a>` : '<a class="btn main" href="#/missions">All lessons done. Go to missions</a>'}</div>
  ${isPad && !installed ? '<blockquote><p>To use WinLab offline as an app, open the Share menu in Safari and choose <strong>Add to Home Screen</strong>.</p></blockquote>' : ''}
  ${mods.map(m => `<section class="mod"><p class="path">C:\\Course\\${m.file}</p><h2>${esc(m.title)}</h2><p class="lead">${esc(m.summary)}</p><ul class="list">${m.lessons.map(l => `<li><a href="#/l/${l.id}">${dot(S.done[l.id])}<span>${esc(l.title)}</span><small>${l.min} min</small></a></li>`).join('')}</ul></section>`).join('')}`);
}
function lesson(id) {
  const i = lessons.findIndex(l => l.id === id), l = lessons[i]; if (!l) return learn();
  if (term.scenario !== 'none') term.reset('none'); S.last = id; save();
  view(`<p class="path"><a href="#/learn">C:\\Course</a>\\${l.mod.file}\\${i - lessons.indexOf(l.mod.lessons[0]) + 1}</p><h1>${esc(l.title)}</h1><div>${markdown(l.body)}</div>
  ${l.tasks.length ? '<h2>Do it in the terminal</h2><div id="tasks"></div>' : ''}${l.quiz.length ? '<h2>Check yourself</h2><div id="quiz"></div>' : ''}<div id="end"></div>`, 'dock');
  const next = lessons[i + 1], right = new Set(), end = $('#end');
  const finish = () => {
    if (!S.done[id] && l.tasks.every(t => S.tasks[t.id]) && right.size === l.quiz.length) { S.done[id] = Date.now(); save(); }
    const nx = next ? `<a class="btn main" href="#/l/${next.id}">Next: ${esc(next.title)}</a>` : '<a class="btn main" href="#/missions">Go to missions</a>';
    end.innerHTML = S.done[id] ? `<div class="done"><p><strong>Lesson done.</strong> Its questions will come back in Review.</p></div><div class="row">${nx}</div>` : `<p class="lead" style="margin-top:22px">Finish the tasks and questions to complete this lesson.</p><div class="row"><button type="button" class="btn">Mark as done</button></div>`;
    const b = end.querySelector('button'); if (b) b.onclick = () => { S.done[id] = Date.now(); save(); finish(); };
  };
  const els = l.tasks.map(t => { const el = taskEl(t.t, S.tasks[t.id], t.sol); $('#tasks').append(el); return el; });
  for (const q of l.quiz) { const mount = old => { const el = quizEl(q, good => { if (good) right.add(q.id); else { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn quiet'; b.textContent = 'Try again'; b.onclick = () => mount(el); el.append(b); } finish(); }); if (old) old.replaceWith(el); else $('#quiz').append(el); }; mount(); }
  onRun = r => l.tasks.forEach((t, k) => { if (S.tasks[t.id]) return; let ok = false; try { ok = checks[t.id](r); } catch { /* the state a check needs is not there yet */ } if (ok) { S.tasks[t.id] = 1; save(); els[k].solve(); term.line('✓ Task done: ' + t.t.replace(/`/g, ''), 'good'); finish(); } });
  finish();
}
function missionList() {
  view(`<h1>Missions</h1><p class="lead">Each mission starts a PC with a real problem. You get goals, not commands.</p><ul class="list">${missions.map(m => `<li><a href="#/m/${m.id}">${dot(S.missions[m.id])}<span>${esc(m.title)}<small>${esc(m.brief.split('. ')[0])}.</small></span><small>${m.level}</small></a></li>`).join('')}</ul>`);
}
function mission(id) {
  const m = missions.find(x => x.id === id); if (!m) return missionList();
  const start = () => {
    const done = new Set(); term.reset(m.setup); term.onreset = start;
    view(`<p class="path"><a href="#/missions">C:\\Missions</a>\\${m.id}</p><h1>${esc(m.title)}</h1><p class="tag">${m.level}</p><p>${esc(m.brief)}</p><h2>Goals</h2><div id="tasks"></div><div id="end"></div>`, 'dock');
    const els = m.steps.map(s => { const el = taskEl(s.t, false, s.sol); $('#tasks').append(el); return el; });
    onRun = r => {
      m.steps.forEach((s, k) => { if (done.has(k)) return; let ok = false; try { ok = s.ok(r); } catch { /* not yet */ } if (ok) { done.add(k); els[k].solve(); term.line('✓ Goal reached: ' + s.t, 'good'); } });
      if (done.size === m.steps.length && !$('#end').innerHTML) { S.missions[id] = Date.now(); save(); const nx = missions[missions.indexOf(m) + 1]; $('#end').innerHTML = `<div class="done"><p><strong>Mission complete.</strong> ${esc(m.debrief)}</p></div><div class="row">${nx ? `<a class="btn main" href="#/m/${nx.id}">Next: ${esc(nx.title)}</a>` : ''}<a class="btn" href="#/missions">All missions</a></div>`; $('#end').scrollIntoView({ block: 'nearest' }); }
    };
  };
  start();
}
function review() {
  const due = shuffle(dueCards()), fresh = [...cards.keys()].filter(k => !S.cards[k]); const cmds = shuffle(fresh.filter(k => k.startsWith('cmd:'))), qs = shuffle(fresh.filter(k => !k.startsWith('cmd:') && S.done[cards.get(k).lesson]));
  const deck = [...due, ...qs, ...cmds.slice(0, 5)].slice(0, 12); let k = 0, good = 0;
  const intro = () => { view(`<h1>Review</h1><p class="lead">Cards you know come back after 1, 3, 7, 16, 35 and 90 days. Cards you miss come back today.</p><p>${due.length ? `${plural(due.length, 'card')} due now.` : 'Nothing is due right now. You can still learn new cards.'}</p><div class="row"><button type="button" class="btn main">Review ${plural(deck.length, 'card')}</button></div>`); main.querySelector('.btn').onclick = step; if (!deck.length) main.querySelector('.row').remove(); };
  const step = () => {
    if (k === deck.length) { view(`<h1>${good} of ${deck.length} right</h1><p class="lead">Little and often works best. Come back tomorrow.</p><div class="row"><button type="button" class="btn main">Review more</button><a class="btn" href="#/learn">Back to lessons</a></div>`); main.querySelector('button').onclick = review; return; }
    view(`<p class="path">Card ${k + 1} of ${deck.length}</p><div id="card"></div><div class="row"></div>`);
    $('#card').append(quizEl(cards.get(deck[k])(), ok => { good += ok; k++; main.querySelector('.row').innerHTML = `<button type="button" class="btn main">${k === deck.length ? 'Finish' : 'Next card'}</button>`; const b = main.querySelector('.row button'); b.onclick = step; b.focus(); }));
  };
  intro();
}
function reference() {
  const all = [...commands.cmdlets.values(), ...commands.natives.values()], alias = new Map(); for (const [a, c] of commands.aliases) alias.set(c, [...(alias.get(c) || []), a]);
  view(`<h1>Search</h1><input type="search" placeholder="Command, topic or event ID" aria-label="Search commands and lessons" autocapitalize="off" autocorrect="off" spellcheck="false"><div id="res"></div>`);
  const inp = main.querySelector('input');
  const row = c => `<details><summary><code>${esc(c.name)}</code><small>${esc(c.syn)}</small></summary>${alias.get(c.name) ? `<p>Short names: ${alias.get(c.name).map(a => `<code>${esc(a)}</code>`).join(' ')}</p>` : ''}${c.ex.map(e => codeBlock(e, /\(admin\)/.test(c.syn) ? 'admin' : 'ps')).join('')}</details>`;
  const draw = () => {
    const q = inp.value.trim().toLowerCase(); const hit = q ? all.filter(c => [c.name, c.syn, ...(alias.get(c.name) || []).filter(a => a === q)].some(t => t.toLowerCase().includes(q))) : all;
    const ls = q.length > 1 ? lessons.filter(l => (l.title + ' ' + l.body).toLowerCase().includes(q)).slice(0, 12) : [];
    const snip = l => { const t = l.body.replace(/```\w*/g, ' ').replace(/[`*|>]+|-{3,}/g, ' ').replace(/\s+/g, ' '), p = t.toLowerCase().indexOf(q); return p < 0 ? '' : '…' + t.slice(Math.max(0, p - 40), p + 70) + '…'; };
    const groups = new Map(); for (const c of hit) groups.set(c.group, [...(groups.get(c.group) || []), c]);
    $('#res').innerHTML = (ls.length ? `<h2>Lessons</h2><ul class="list">${ls.map(l => `<li><a href="#/l/${l.id}">${dot(S.done[l.id])}<span>${esc(l.title)}<small>${esc(snip(l))}</small></span></a></li>`).join('')}</ul>` : '') + [...groups].map(([g, cs]) => `<h2>${esc(g)}</h2>${cs.sort((a, b) => a.name.localeCompare(b.name)).map(row).join('')}`).join('') || '<p class="lead" style="margin-top:20px">Nothing found. Try a shorter word, such as "service" or "4625".</p>';
  };
  inp.oninput = draw; draw();
}
function settings() {
  view(`<h1>Settings</h1><h2>Appearance</h2><div><div class="seg" role="group" aria-label="Theme">${[['', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map(([v, t]) => `<button type="button" data-theme-set="${v}" aria-pressed="${S.theme === v}">${t}</button>`).join('')}</div></div>
  <h2>Offline use</h2><p id="off">Checking…</p><p>On iPad, open this page in Safari, tap Share, then <strong>Add to Home Screen</strong>. The Home Screen app keeps its own progress, so install it before you start.</p>
  <h2>Your progress</h2><p>Progress is stored only on this device. Save a backup before you delete the app or clear Safari data.</p><div class="row"><button type="button" class="btn" id="exp">Save backup</button><button type="button" class="btn" id="imp">Restore backup</button><button type="button" class="btn" id="wipe">Erase progress</button></div><input type="file" id="file" accept=".json,application/json" hidden>
  <h2>About the lab PC</h2><p>LAB-PC is a simulation written for this course. It covers the commands taught here and many of their options, but not all of PowerShell. Processes, logs, addresses, file hashes and malware in it are invented. Practise on a real PC too.</p>`);
  main.querySelector('.seg').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.theme = b.dataset.themeSet; if (S.theme) document.documentElement.dataset.theme = S.theme; else delete document.documentElement.dataset.theme; save(); settings(); };
  const off = $('#off'); if (!('serviceWorker' in navigator)) off.textContent = 'This browser cannot store the app for offline use.'; else { off.textContent = 'Still downloading for offline use. Keep this page open for a moment.'; navigator.serviceWorker.ready.then(() => { off.textContent = 'Ready. WinLab works without internet on this device.'; }); }
  $('#exp').onclick = async () => { const f = new File([JSON.stringify(S)], `winlab-backup-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' }); if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch { /* cancelled */ } return; } const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  $('#imp').onclick = () => $('#file').click();
  $('#file').onchange = async e => { try { const d = JSON.parse(await e.target.files[0].text()); if (!d || typeof d.done !== 'object' || typeof d.cards !== 'object') throw 0; const b = blank(); for (const k of Object.keys(b)) if (typeof d[k] === typeof b[k] || k === 'last') b[k] = d[k] ?? b[k]; S = b; save(); toast('Progress restored.'); settings(); } catch { toast('That file is not a WinLab backup.'); } };
  $('#wipe').onclick = () => { dropped = S; S = { ...blank(), theme: S.theme }; save(); toast('Progress erased.', 'Undo', () => { S = dropped; save(); toast('Progress restored.'); }); };
}

// ---- routing and layout
function route() {
  const [, p = 'learn', id] = location.hash.split('/'); onRun = null; term.onreset = null; if (p !== 'm' && term.scenario !== 'none') term.reset('none');
  ({ l: () => lesson(id), missions: missionList, m: () => mission(id), review, ref: reference, settings, term: () => view('', 'full') }[p] || learn)();
  const tab = { l: 'learn', m: 'missions' }[p] || p; document.querySelectorAll('#tabs a').forEach(a => { if (a.getAttribute('href') === '#/' + tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }); term.end();
}
const fold = v => { document.body.dataset.fold = v ? 1 : 0; $('#t-title').setAttribute('aria-expanded', !v); };
fold(innerWidth < 600); $('#t-title').onclick = () => fold(document.body.dataset.fold !== '1');
document.addEventListener('click', e => {
  const b = e.target.closest('[data-run],[data-insert]'); if (!b) return;
  if (document.body.dataset.term !== 'dock') location.hash = '#/term'; fold(false);
  setTimeout(() => { if (b.dataset.run) term.run(b.dataset.run, !!b.dataset.admin); else term.insert(b.dataset.insert); });
});
const vv = window.visualViewport; const fit = () => { const h = vv ? vv.height : innerHeight; document.body.style.setProperty('--vh', h + 'px'); const kb = innerHeight - h > 150 || (document.activeElement === term.inp && matchMedia('(pointer: coarse)').matches && h < 480); if (kb) document.body.dataset.kb = 1; else delete document.body.dataset.kb; scrollTo(0, 0); term.end(); };
(vv || window).addEventListener('resize', fit); vv?.addEventListener('scroll', () => scrollTo(0, 0)); addEventListener('orientationchange', () => setTimeout(fit, 300)); fit();

async function boot() {
  try { mods = await Promise.all(FILES.map(async f => { const r = await fetch(`content/${f}.md`); if (!r.ok) throw new Error(f); return parseModule(await r.text(), f); })); }
  catch { main.innerHTML = '<p>The lessons could not be loaded. Connect to the internet once and reload.</p>'; return; }
  lessons = mods.flatMap(m => m.lessons);
  for (const l of lessons) for (const q of l.quiz) { const f = () => q; f.lesson = l.id; cards.set(q.id, f); }
  const cs = [...commands.cmdlets.values()];
  for (const c of cs) { const id = 'cmd:' + c.name; cards.set(id, () => { const verb = c.name.split('-')[1] || '', pool = shuffle(cs.filter(x => x !== c && x.group === c.group)), near = shuffle(cs.filter(x => x !== c && x.name.split('-')[1] === verb)); const other = [...new Set([...near, ...pool])].slice(0, 3); return { id, q: 'Which command does this? ' + c.syn, a: [{ t: '`' + c.name + '`', ok: true }, ...other.map(o => ({ t: '`' + o.name + '`', ok: false }))], why: 'Example: `' + c.ex[0] + '`' }; }); }
  addEventListener('hashchange', () => { route(); main.focus({ preventScroll: true }); }); badge(); route();
  navigator.storage?.persist?.();
  if ('serviceWorker' in navigator) {
    const had = !!navigator.serviceWorker.controller; let reloading = false; navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloading) { reloading = true; location.reload(); } });
    try { const reg = await navigator.serviceWorker.register('sw.js'); const offer = w => toast('A new version is ready.', 'Update', () => w.postMessage('update')); if (reg.waiting && had) offer(reg.waiting); reg.addEventListener('updatefound', () => { const w = reg.installing; w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); }); }); } catch (e) { console.warn('Offline storage unavailable', e); }
  }
}
boot();
