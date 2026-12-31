// The on-screen terminal: input, history, Tab completion, extra keys, rendering.
import { Shell, parse, ParseError } from './ps.js';
import { World, scenarios } from './world.js';
import { commands } from './commands.js';
import { esc, highlight } from './markdown.js';

const $ = s => document.querySelector(s);
const KEYS = ['Tab', '↑', '↓', '|', '$', '-', '\\', "'", '"', '*', '{', '}', '(', ')', '_', '~', '⏎'];
export class Terminal {
  constructor() {
    this.listeners = new Set(); this.hist = []; this.hi = 0; this.scenario = 'none';
    this.out = $('#t-out'); this.body = $('#t-body'); this.inp = $('#t-in');
    $('#t-form').addEventListener('submit', e => { e.preventDefault(); this.submit(); });
    this.inp.addEventListener('keydown', e => this.key(e));
    this.inp.addEventListener('input', () => { this.tidy(); this.comp = null; this.grow(); });
    this.body.addEventListener('click', e => { if (e.target === this.body && !String(getSelection())) this.inp.focus(); });
    $('#t-admin').onclick = () => { this.sh.w.admin = !this.sh.w.admin; this.line(this.sh.w.admin ? 'Elevated: UAC prompt approved (simulated).' : 'Back to a normal, non-elevated session.', 'dim'); this.refresh(); this.end(); };
    $('#t-clear').onclick = () => { this.out.textContent = ''; };
    $('#t-reset').onclick = () => { this.reset(this.scenario); this.onreset?.(); };
    $('#t-keys').innerHTML = KEYS.map(k => `<button type="button" tabindex="-1" data-k="${esc(k)}"${k === '⏎' ? ' aria-label="New line"' : ''}>${esc(k)}</button>`).join('');
    // pointerdown + preventDefault keeps the iPad keyboard open
    $('#t-keys').addEventListener('mousedown', e => e.preventDefault());
    $('#t-keys').addEventListener('click', e => { const k = e.target.dataset.k; if (!k) return; if (k === 'Tab') this.complete(1); else if (k === '↑') this.recall(-1); else if (k === '↓') this.recall(1); else this.type(k === '⏎' ? '\n' : k); });
    this.reset('none');
  }
  reset(scenario) {
    this.scenario = scenario; const w = new World(); scenarios[scenario](w); this.sh = new Shell(w, commands); this.out.textContent = '';
    this.line(scenario === 'none' ? 'PowerShell 7.5.4 on LAB-PC, a simulated Windows 11 PC.' : 'Mission PC started. Something is wrong with it.', 'dim'); this.line('Type a command, or Get-Help. Tab completes.', 'dim'); this.line(''); this.refresh();
  }
  prompt() { return `PS ${this.sh.w.cwd}> `; }
  refresh() { const a = this.sh.w.admin; $('#t-prompt').textContent = this.prompt(); $('#t-admin').setAttribute('aria-pressed', a); $('#t-title span').textContent = a ? 'Administrator: LAB-PC' : 'LAB-PC'; }
  line(text, cls = '') { const d = document.createElement('div'); d.className = cls; d.textContent = text; this.out.append(d); }
  end() { this.body.scrollTop = this.body.scrollHeight; }
  grow() { this.inp.style.height = 'auto'; this.inp.style.height = this.inp.scrollHeight + 'px'; this.end(); }
  // iPadOS turns straight quotes and double hyphens into typographic ones; shells need the plain kind
  tidy() { const v = this.inp.value, n = v.replace(/[“”„]/g, '"').replace(/[‘’‚]/g, "'").replace(/—/g, '--').replace(/–/g, '-').replace(/…/g, '...').replace(/\u00a0/g, ' '); if (n !== v) { const p = this.inp.selectionStart + n.length - v.length; this.inp.value = n; this.inp.setSelectionRange(p, p); } }
  type(t) { const i = this.inp, a = i.selectionStart, b = i.selectionEnd; i.setRangeText(t, a, b, 'end'); this.comp = null; i.focus(); this.grow(); }
  insert(src) { this.inp.value = src; this.inp.focus(); this.inp.setSelectionRange(src.length, src.length); this.grow(); }
  key(e) {
    if (e.isComposing) return;
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.submit(); }
    else if (e.key === 'Tab') { e.preventDefault(); this.complete(e.shiftKey ? -1 : 1); }
    else if (e.key === 'ArrowUp' && !this.inp.value.slice(0, this.inp.selectionStart).includes('\n')) { e.preventDefault(); this.recall(-1); }
    else if (e.key === 'ArrowDown' && !this.inp.value.slice(this.inp.selectionEnd).includes('\n')) { e.preventDefault(); this.recall(1); }
    else if (e.key === 'Escape') { this.inp.value = ''; this.grow(); }
    else if (e.ctrlKey && e.key === 'l') { e.preventDefault(); this.out.textContent = ''; }
    else if (e.ctrlKey && e.key === 'c' && this.inp.selectionStart === this.inp.selectionEnd) { e.preventDefault(); this.echo(this.inp.value + '^C'); this.inp.value = ''; this.grow(); }
  }
  recall(d) { if (!this.hist.length) return; this.hi = Math.max(0, Math.min(this.hist.length, this.hi + d)); this.inp.value = this.hist[this.hi] || ''; const n = this.inp.value.length; this.inp.setSelectionRange(n, n); this.grow(); }
  submit() {
    const src = this.inp.value; if (src.trim()) { try { parse(src); } catch (e) { if (e instanceof ParseError && e.incomplete && !this.nudged) { this.nudged = true; this.type('\n'); return; } } }
    this.nudged = false; this.inp.value = ''; this.grow(); this.run(src);
  }
  echo(src) { const d = document.createElement('div'); d.className = 'echo'; d.innerHTML = `<span class="ps">${esc(this.prompt())}</span>${highlight(src).replace(/\n/g, '\n<span class="ps">&gt;&gt; </span>')}`; this.out.append(d); }
  run(src, elevated = false) {
    this.echo(src); if (!src.trim()) return this.end();
    if (this.hist.at(-1) !== src) this.hist.push(src); this.hi = this.hist.length;
    const w = this.sh.w, was = w.admin; if (elevated && !was) { w.admin = true; this.line('Running elevated: UAC prompt approved (simulated).', 'dim'); }
    this.sh.width = this.cols(); let r;
    try { r = this.sh.run(src); } catch (e) { console.error(e); this.line('The simulator could not run that. Real PowerShell may still accept it.', 'err'); this.refresh(); return this.end(); }
    if (elevated && !was) w.admin = false;
    const frag = document.createDocumentFragment(), show = r.lines.slice(-1500); if (show.length < r.lines.length) this.line(`… ${r.lines.length - show.length} earlier lines not shown`, 'dim');
    for (const l of show) { if (l.c === 'clear') { this.out.textContent = ''; frag.textContent = ''; continue; } const d = document.createElement('div'); d.className = l.c + (!l.c && / {2}/.test(l.t) ? ' grid' : ''); d.textContent = l.t; frag.append(d); }
    this.out.append(frag); while (this.out.childElementCount > 3000) this.out.firstChild.remove();
    this.refresh(); for (const f of this.listeners) f(r); this.end();
  }
  cols() { const s = document.createElement('span'); s.textContent = '0'.repeat(50); s.style.cssText = 'position:absolute;visibility:hidden'; this.out.append(s); const w = s.getBoundingClientRect().width / 50; s.remove(); return Math.max(48, Math.min(130, Math.floor((this.body.clientWidth - 30) / (w || 8.4)))); }
  complete(dir) {
    const i = this.inp;
    if (!this.comp) {
      const pos = i.selectionStart, before = i.value.slice(0, pos), m = /('[^']*|"[^"]*|[^\s|;(){},=]*)$/.exec(before), word = m[1], head = before.slice(0, m.index), q = /^['"]/.test(word) ? word[0] : '', bare = q ? word.slice(1) : word;
      const seg = head.split(/[|;({]|&&/).pop().trim(), cmd = seg.split(/\s+/)[0]; let list = [];
      const starts = (a, p) => a.filter(x => x.toLowerCase().startsWith(p.toLowerCase()));
      const nm = this.sh.resolveName(cmd || ''), def = commands.cmdlets.get(nm);
      if (!q && word.startsWith('$')) list = starts([...this.sh.global.vars.keys()].map(k => '$' + k).concat(this.sh.w.env.entries().map(([k]) => '$env:' + k)), word);
      else if (!q && word.startsWith('-') && def) list = starts(def.params.concat('ErrorAction', 'WhatIf').map(p => '-' + p), word);
      else if (!seg && !/[\\/.~]/.test(word)) list = word ? starts([...commands.cmdlets.values()].map(c => c.name).concat([...this.sh.funcs.values()].map(f => f.name), [...commands.natives.keys()]), word).sort() : [];
      else { if (nm === 'get-help' || nm === 'get-command') list = starts([...commands.cmdlets.values()].map(c => c.name), bare); else if (/service$/.test(nm)) list = starts(this.sh.w.services.map(s => s.n), bare); else if (/process$/.test(nm)) list = [...new Set(starts(this.sh.w.procs.map(p => p.n), bare))]; else if (nm === 'get-ciminstance') list = starts(['Win32_OperatingSystem', 'Win32_ComputerSystem', 'Win32_BIOS', 'Win32_Processor', 'Win32_LogicalDisk', 'Win32_Process', 'Win32_Service', 'Win32_StartupCommand', 'Win32_UserAccount'], bare);
        if (!list.length) { const cut = Math.max(bare.lastIndexOf('\\'), bare.lastIndexOf('/')) + 1, dir2 = bare.slice(0, cut), leaf = bare.slice(cut); try { list = this.sh.w.glob((dir2 || '.\\') + leaf + '*').filter(h => !h.node.h || leaf).map(h => { const p = (dir2 || '.\\') + h.node.n; return / /.test(p) || q ? `${q || "'"}${p}${q || "'"}` : p; }); } catch { list = []; } } }
      if (!list.length) return; this.comp = { start: m.index, tail: i.value.slice(pos), list, at: dir > 0 ? -1 : 0 };
    }
    const c = this.comp; c.at = (c.at + dir + c.list.length) % c.list.length; const v = i.value.slice(0, c.start) + c.list[c.at]; i.value = v + c.tail; i.setSelectionRange(v.length, v.length); i.focus(); this.grow();
  }
}
