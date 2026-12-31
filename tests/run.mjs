// Proves the course works: every runnable example runs clean, every task starts unsolved
// and is solved by its own model answer, and every mission can be completed.
import { readFileSync } from 'node:fs';
import { build } from '../tools/stamp.mjs';
import { Shell } from '../js/ps.js';
import { World, scenarios } from '../js/world.js';
import { commands } from '../js/commands.js';
import { FILES, parseModule } from '../js/content.js';
import { checks } from '../js/checks.js';
import { missions } from '../js/missions.js';

const root = new URL('..', import.meta.url).pathname;
let n = 0; const bad = []; const ok = (cond, msg) => { n++; if (!cond) bad.push(msg); };
let width = 90; const fresh = s => { const w = new World(); scenarios[s || 'none'](w); const sh = new Shell(w, commands); sh.width = width; return sh; };
const go = (sh, line) => { const up = line.startsWith('!'), was = sh.w.admin; if (up) sh.w.admin = true; const r = sh.run(up ? line.slice(1) : line); if (up) sh.w.admin = was; return r; };
const EXPECTED_ERRORS = /-ErrorAction|try/;

const used = new Set(), ids = new Set();
for (const f of FILES) {
  const m = parseModule(readFileSync(`${root}content/${f}.md`, 'utf8'), f);
  ok(m.title && m.summary && m.lessons.length, `${f}: header`);
  for (const l of m.lessons) {
    ok(!ids.has(l.id), `duplicate lesson ${l.id}`); ids.add(l.id); ok(l.min > 0 && l.body, `${l.id}: body`); ok(l.quiz.length || l.tasks.length, `${l.id}: nothing to do`);
    for (const q of l.quiz) ok(q.a.length >= 3 && q.a.filter(a => a.ok).length === 1 && q.why, `${q.id}: malformed quiz`);
    const sh = fresh();
    for (const [, lang, code] of l.body.matchAll(/```(ps|admin)\n([\s\S]*?)```/g)) { const r = go(sh, (lang === 'admin' ? '!' : '') + code.trimEnd()); ok(!r.lines.some(x => x.c === 'err') || EXPECTED_ERRORS.test(code), `${l.id}: example fails\n    ${code.trim()}\n    → ${r.lines.filter(x => x.c === 'err').map(x => x.t).join(' ')}`); }
    for (width of [48, 130]) { const t = fresh(); for (const k of l.tasks) {
      const chk = checks[k.id]; used.add(k.id); ok(chk, `${k.id}: no check`); ok(k.sol.length, `${k.id}: no solution`); if (!chk) continue;
      const idle = t.run("''"); let pre = false; try { pre = chk(idle); } catch { /* not ready yet */ } ok(!pre, `${k.id}: already solved before starting`);
      let done = false, last; for (const s of k.sol) { last = go(t, s); done ||= !!chk(last); } ok(done, `${k.id}: model answer rejected\n    ${k.sol.join('\n    ')}\n    → ${last?.text.slice(0, 400)}`);
    } }
  }
}
for (const id of Object.keys(checks)) ok(used.has(id), `check ${id} belongs to no task`);
for (width of [48, 130]) for (const m of missions) {
  const sh = fresh(m.setup); const idle = sh.run("''"); m.steps.forEach((s, i) => ok(!s.ok(idle), `mission ${m.id} step ${i + 1}: solved before starting`));
  m.steps.forEach((s, i) => { let d = false, last; for (const c of s.sol) { last = go(sh, c); d ||= !!s.ok(last); } ok(d, `mission ${m.id} step ${i + 1}: rejected\n    ${s.sol.join('\n    ')}\n    → ${last.text.slice(0, 300)}`); });
}
for (const c of commands.cmdlets.values()) for (const e of c.ex) { try { fresh().run(e); n++; } catch (x) { bad.push(`help example crashes: ${e}\n    ${x.stack.split('\n').slice(0, 3).join('\n    ')}`); } }

// language behaviour that lessons rely on
const same = (src, want) => { const got = fresh().run(src).text.trim(); ok(got === want, `${src}\n    want ${JSON.stringify(want)}\n    got  ${JSON.stringify(got)}`); };
same("'5' + 3", '53'); same("5 + '3'", '8'); same('"a$(1+1)b"', 'a2b'); same("'$HOME'", '$HOME'); same('$x = 5; $x += 2; $x', '7'); same('1..3 -join "-"', '1-2-3'); same('(1,2,3)[-1]', '3'); same('if ("") { 1 } else { 2 }', '2');
same('10 / 4', '2.5'); same('7 % 3', '1'); same('2 + 3 * 4', '14'); same('-not $true', 'False'); same("'abc' -match 'b'", 'True'); same("'a,b' -split ',' | % ToUpper", 'A\nB'); same('$h = @{a=1}; $h.b = 2; $h.Count', '2'); same('[int]"42" + 8', '50'); same('5kb', '5120');
same("'x' | ForEach-Object { $_ + 'y' }", 'xy'); same('function f($a,$b){ "$a-$b" }; f 1 2; f -b 9 -a 8', '1-2\n8-9'); same('$i=0; do { $i++ } while ($i -lt 3); $i', '3'); same("'{0:X2}' -f 255", 'FF'); same('(Get-Date "2026-03-01").AddDays(-1).Month', '2'); same("Write-Output 'a b' | Out-File t.txt; gc t.txt", 'a b'); same('gc nope 2>$null; "ok"', 'ok'); same('foreach ($i in 1..5) { if ($i -eq 3) { continue }; if ($i -eq 5) { break }; $i }', '1\n2\n4');
ok(fresh().run('while ($true) { }').text.includes('Stopped'), 'infinite loop is halted'); ok(/not cmdlets/.test(fresh().run('sudo Get-Service').text), 'sudo refuses cmdlets'); ok(/denied/i.test(fresh().run('Stop-Service Spooler').text), 'admin needed');

// offline: sw.js must match the files on disk
ok(readFileSync(root + 'sw.js', 'utf8') === build(), 'sw.js is out of date: run npm run stamp');

console.log(bad.length ? `FAILED ${bad.length} of ${n}\n\n` + bad.map(b => '✗ ' + b).join('\n') : `All ${n} checks passed`); process.exit(bad.length ? 1 : 0);
