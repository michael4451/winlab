// The small slice of Markdown the lessons use, plus PowerShell syntax colouring.
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export function inline(s) {
  const keep = []; // code spans are lifted out first so nothing inside them is formatted
  s = s.replace(/(`+)(.+?)\1(?!`)/g, (_, t, c) => { if (t.length > 1) c = c.trim(); keep.push(`<code${c.length < 24 ? ' class="nb"' : ''}>${esc(c)}</code>`); return `\u0000${keep.length - 1}\u0000`; });
  s = esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[^\w*])\*([^\s*][^*]*?)\*(?!\w)/g, '$1<em>$2</em>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[i]);
}
const RX = /(#.*$)|("(?:`.|[^"`])*"|'[^']*')|(\$(?:env:)?[\w?$]+|\$_)|(?<![\w-])(-[A-Za-z][\w]*)|(?<![\w.:\\$-])(\d+(?:\.\d+)?(?:[KMGT]B)?)\b|((?:^|[|;{(=&]|&&)\s*)([A-Za-z?%][\w.-]*)/gm;
export function highlight(src) {
  let out = '', last = 0;
  for (const m of src.matchAll(RX)) {
    out += esc(src.slice(last, m.index)); last = m.index + m[0].length;
    const c = m[1] ? 'com' : m[2] ? 'str' : m[3] ? 'var' : m[4] ? 'par' : m[5] ? 'num' : null;
    out += c ? `<span class="k-${c}">${esc(m[0])}</span>` : esc(m[6]) + `<span class="k-cmd">${esc(m[7])}</span>`;
  }
  return out + esc(src.slice(last));
}
export function codeBlock(src, kind) {
  const run = kind === 'ps' || kind === 'admin';
  return `<div class="code${kind === 'text' ? ' art' : ''}"><pre>${kind === 'text' ? esc(src) : highlight(src)}</pre>${run ? `<footer>${kind === 'admin' ? '<span>Needs an elevated terminal</span>' : ''}<button type="button" data-insert="${esc(src)}">Insert</button><button type="button" data-run="${esc(src)}"${kind === 'admin' ? ' data-admin="1"' : ''}>${kind === 'admin' ? 'Run as admin' : 'Run'}</button></footer>` : kind === 'real' ? '<footer><span>For a real PC</span></footer>' : ''}</div>`;
}
const cells = l => l.replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
export function markdown(md) {
  const L = md.split('\n'); let h = '', i = 0;
  while (i < L.length) {
    const l = L[i];
    if (!l.trim()) { i++; continue; }
    if (l.startsWith('```')) { const k = l.slice(3).trim(), b = []; while (!L[++i].startsWith('```')) b.push(L[i]); i++; h += codeBlock(b.join('\n'), k); continue; }
    if (l.startsWith('|')) { const r = []; while (L[i]?.startsWith('|')) r.push(cells(L[i++])); h += `<div class="tbl"><table><thead><tr>${r[0].map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${r.slice(2).map(x => `<tr>${x.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`; continue; }
    if (l.startsWith('> ')) { const b = []; while (L[i]?.startsWith('> ')) b.push(L[i++].slice(2)); h += `<blockquote><p>${inline(b.join(' '))}</p></blockquote>`; continue; }
    const li = /^(- |\d+\. )/; if (li.test(l)) { const tag = l[0] === '-' ? 'ul' : 'ol', b = []; while (L[i] && li.test(L[i])) b.push(`<li>${inline(L[i++].replace(li, ''))}</li>`); h += `<${tag}>${b.join('')}</${tag}>`; continue; }
    const b = [l]; i++; while (L[i]?.trim() && !/^(```|\||> |- |\d+\. )/.test(L[i])) b.push(L[i++]); h += `<p>${inline(b.join(' '))}</p>`;
  }
  return h;
}
