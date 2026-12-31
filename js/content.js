// Turns the lesson files in /content into data. File format:
//   @ Module title | summary        # lesson-id | title | minutes
//   ! task-id | task text           $ solution line   ($! = run elevated)
//   ? question  + right answer  - wrong answer  = explanation
export const FILES = ['01-windows', '02-terminal', '03-pipeline', '04-scripting', '05-internals', '06-admin', '07-network', '08-security', '09-hacker', '10-expert'];
const cut = s => s.split('|').map(x => x.trim());
export function parseModule(text, file) {
  const mod = { file, title: '', summary: '', lessons: [] }; let L = null, cur = null, fence = false;
  for (const line of text.split('\n')) {
    if (line.startsWith('```')) fence = !fence;
    const c = line[0], rest = line.slice(2);
    if (!fence && line[1] === ' ') {
      if (c === '@') { [mod.title, mod.summary] = cut(rest); continue; }
      if (c === '#') { const [id, title, min] = cut(rest); L = { id, title, min: +min, body: [], tasks: [], quiz: [], mod }; mod.lessons.push(L); cur = null; continue; }
      if (c === '!') { const [id, t] = cut(rest); cur = { id, t, sol: [] }; L.tasks.push(cur); continue; }
      if (c === '?') { cur = { id: `${L.id}-q${L.quiz.length + 1}`, q: rest, a: [], why: '' }; L.quiz.push(cur); continue; }
      if (cur?.a && (c === '+' || c === '-')) { cur.a.push({ t: rest, ok: c === '+' }); continue; }
      if (cur?.a && c === '=') { cur.why = rest; continue; }
    }
    if (cur?.sol && line.startsWith('$! ')) { cur.sol.push('!' + line.slice(3)); continue; }
    if (cur?.sol && line.startsWith('$ ')) { cur.sol.push(rest); continue; }
    if (!cur && L) L.body.push(line);
  }
  for (const l of mod.lessons) l.body = l.body.join('\n').trim();
  return mod;
}
