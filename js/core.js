// Command registry, object factories and PowerShell-style output formatting.
import { PSObj, Hash, ScriptBlock, arr, toStr, getProp, fmtDate, wild } from './ps.js';

export const cmdlets = new Map(), natives = new Map(), aliases = new Map();

// spec letters after a parameter name: * positional, + positional taking the rest, ! required, ? switch
export function def(name, group, syn, spec, ex, fn) {
  const c = { name, group, syn, ex: [].concat(ex || []), params: [], switches: new Set(), pos: [], required: [], fn };
  for (const s of spec.split(' ').filter(Boolean)) {
    const n = s.replace(/[*?+!]/g, ''); c.params.push(n);
    if (s.includes('?')) c.switches.add(n); if (/[*+]/.test(s)) c.pos.push(n); if (s.includes('+')) c.rest = n; if (s.includes('!')) c.required.push(n);
  }
  cmdlets.set(name.toLowerCase(), c); return c;
}
export const nat = (name, group, syn, ex, fn) => natives.set(name, { name, group, syn, ex: [].concat(ex || []), fn });

const AL = `ls dir gci=Get-ChildItem|cd chdir sl=Set-Location|pwd gl=Get-Location|cat gc type=Get-Content|cp copy cpi=Copy-Item|mv move mi=Move-Item|rm del rmdir ri rd erase=Remove-Item|ren rni=Rename-Item|ni=New-Item|md=mkdir|gi=Get-Item|gp=Get-ItemProperty|sp=Set-ItemProperty|rp=Remove-ItemProperty|sls=Select-String|? where=Where-Object|% foreach=ForEach-Object|select=Select-Object|sort=Sort-Object|group=Group-Object|measure=Measure-Object|ft=Format-Table|fl=Format-List|fw=Format-Wide|gm=Get-Member|ps gps=Get-Process|kill spps=Stop-Process|gsv=Get-Service|sasv=Start-Service|spsv=Stop-Service|start saps=Start-Process|echo write=Write-Output|cls clear=Clear-Host|history h ghy=Get-History|gcm=Get-Command|gal=Get-Alias|man help=Get-Help|gcim=Get-CimInstance|gv=Get-Variable|tee=Tee-Object|compare diff=Compare-Object|sleep=Start-Sleep|pushd=Push-Location|popd=Pop-Location|icm=Invoke-Command|iex=Invoke-Expression|iwr=Invoke-WebRequest|irm=Invoke-RestMethod|epcsv=Export-Csv|ipcsv=Import-Csv|ogv=Out-GridView|sal=Set-Alias|gdr=Get-PSDrive|ii=Invoke-Item|gerr=Get-Error`;
for (const g of AL.split('|')) { const i = g.lastIndexOf('='); for (const a of g.slice(0, i).split(' ')) aliases.set(a, g.slice(i + 1)); }

// ---- object factories
export const T = { file: 'System.IO.FileInfo', dir: 'System.IO.DirectoryInfo', proc: 'System.Diagnostics.Process', svc: 'System.Service.ServiceController', reg: 'Microsoft.Win32.RegistryKey' };
export const O = (type, props, str, extra = {}) => new PSObj(type, props, { ...(str !== undefined ? { str } : {}), ...extra });
export function item(w, node, path) {
  if (path.startsWith('HK')) {
    const [d, r] = path.split(':\\'); const full = (d === 'HKLM' ? 'HKEY_LOCAL_MACHINE' : 'HKEY_CURRENT_USER') + (r ? '\\' + r : '');
    return O(T.reg, { Name: full, PSChildName: node.n, PSPath: path, SubKeyCount: node.d.size, ValueCount: node.v.size, Property: [...node.v.values()].map(v => v.n) }, full, { node, path });
  }
  const cut = path.replace(/\\[^\\]*$/, ''), par = cut === 'C:' ? 'C:\\' : cut;
  const Mode = (node.d ? 'd-' : '-a') + (node.ro ? 'r' : '-') + (node.h ? 'h' : '-') + (node.sys ? 's' : '-') + '-';
  const base = { Name: node.n, FullName: path, Mode, LastWriteTime: node.m, CreationTime: node.k || node.m, Attributes: [node.ro && 'ReadOnly', node.h && 'Hidden', node.sys && 'System', node.d ? 'Directory' : 'Archive'].filter(Boolean).join(', '), PSIsContainer: !!node.d, PSPath: 'Microsoft.PowerShell.Core\\FileSystem::' + path };
  if (node.d) return O(T.dir, { ...base, Parent: par, BaseName: node.n, Extension: '' }, path, { node, path, par });
  const ext = /\.[^.]+$/.exec(node.n)?.[0] || '';
  return O(T.file, { ...base, Length: w.size(node), Extension: ext, BaseName: node.n.slice(0, node.n.length - ext.length), Directory: par, DirectoryName: par, IsReadOnly: !!node.ro }, path, { node, path, par });
}

// ---- views: how each type is shown by default
const P = n => [n, n];
const VIEWS = {
  [T.file]: { group: o => '    Directory: ' + o.meta.par, cols: [P('Mode'), ['LastWriteTime', o => fmtDate(o.props.LastWriteTime, 'M/d/yyyy h:mm tt'), 'r'], ['Length', o => o.props.Length ?? '', 'r'], P('Name')] },
  [T.proc]: { cols: [['NPM(K)', o => (o.props.NPM / 1024).toFixed(2), 'r'], ['PM(M)', o => (o.props.PM / 1048576).toFixed(2), 'r'], ['WS(M)', o => (o.props.WS / 1048576).toFixed(2), 'r'], ['CPU(s)', o => o.props.CPU.toFixed(2), 'r'], ['Id', 'Id', 'r'], ['SI', 'SI', 'r'], P('ProcessName')] },
  [T.svc]: { cols: [P('Status'), P('Name'), P('DisplayName')] },
  [T.reg]: { group: o => '    Hive: ' + o.props.Name.replace(/\\[^\\]*$/, ''), cols: [['Name', 'PSChildName'], ['Property', o => [...o.meta.node.v.values()].map(v => `${v.n} : ${toStr(v.v)}`).join('; ')]] },
  EventLogRecord: { group: o => '   ProviderName: ' + o.props.ProviderName, cols: [['TimeCreated', o => fmtDate(o.props.TimeCreated, 'M/d/yyyy h:mm:ss tt')], ['Id', 'Id', 'r'], P('LevelDisplayName'), P('Message')] },
  'System.Management.Automation.PathInfo': { cols: [P('Path')] },
  FileHash: { cols: [P('Algorithm'), P('Hash'), P('Path')] },
  LocalUser: { cols: [P('Name'), P('Enabled'), P('Description')] },
  LocalGroup: { cols: [P('Name'), P('Description')] },
  LocalPrincipal: { cols: [P('ObjectClass'), P('Name'), P('PrincipalSource')] },
  ScheduledTask: { cols: [P('TaskPath'), P('TaskName'), P('State')] },
  NetTCPConnection: { cols: [P('LocalAddress'), ['LocalPort', 'LocalPort', 'r'], P('RemoteAddress'), ['RemotePort', 'RemotePort', 'r'], P('State'), ['OwningProcess', 'OwningProcess', 'r']] },
  CommandInfo: { cols: [P('CommandType'), P('Name'), P('Version'), P('Source')] },
  AliasInfo: { cols: [P('CommandType'), ['Name', 'DisplayName']] },
  Member: { group: o => '   TypeName: ' + o.meta.of, cols: [P('Name'), P('MemberType'), P('Definition')] },
  GroupInfo: { cols: [['Count', 'Count', 'r'], P('Name'), P('Group')] },
  Rule: { cols: [P('DisplayName'), P('Enabled'), P('Direction'), P('Action')] },
  PSDrive: { cols: [P('Name'), ['Used (GB)', o => o.props.Used ? (o.props.Used / 2 ** 30).toFixed(2) : '', 'r'], ['Free (GB)', o => o.props.Free ? (o.props.Free / 2 ** 30).toFixed(2) : '', 'r'], P('Provider'), P('Root')] },
};
VIEWS[T.dir] = VIEWS[T.file];

const cell = v => Array.isArray(v) ? '{' + v.slice(0, 4).map(toStr).join(', ') + (v.length > 4 ? '…' : '') + '}' : typeof v === 'number' && !Number.isInteger(v) ? v.toFixed(2) : v instanceof Date ? fmtDate(v, 'G') : toStr(v).split('\n')[0];
export function table(rows, cols, W) { // cols: [header, getter, align]
  if (!cols.length) return [];
  const data = cols.map(([h, get, al]) => { const vals = rows.map(get); return { h, al: al || (vals.some(v => typeof v === 'number') && vals.every(v => typeof v === 'number' || v === null) ? 'r' : 'l'), c: vals.map(cell) }; });
  const w = data.map(d => Math.max(d.h.length, ...d.c.map(x => x.length))), last = w.length - 1;
  const total = () => w.reduce((a, b) => a + b, 0) + last;
  while (total() > W) { let i = 0; w.forEach((x, k) => { if (x > w[i]) i = k; }); if (w[i] <= 6) break; w[i]--; }
  const fit = (s, i, al) => { if (s.length > w[i]) s = s.slice(0, w[i] - 1) + '…'; return al === 'r' ? s.padStart(w[i]) : i === last ? s : s.padEnd(w[i]); };
  const line = f => data.map((d, i) => fit(f(d), i, d.al)).join(' ').trimEnd();
  return ['', line(d => d.h), line(d => '-'.repeat(Math.min(d.h.length, 60))), ...rows.map((_, r) => line(d => d.c[r])), ''];
}
export function list(os, props) {
  const L = [''];
  for (const o of os) {
    const ps = props(o), w = Math.max(...ps.map(p => p[0].length), 0);
    for (const [h, g] of ps) { const v = g(o); L.push(`${h.padEnd(w)} : ${Array.isArray(v) ? '{' + v.map(toStr).join(', ') + '}' : v instanceof Date ? fmtDate(v, 'G') : toStr(v)}`); }
    L.push('');
  }
  return L;
}
export const propsOf = o => o instanceof PSObj ? Object.keys(o.props).filter(k => k !== 'PSPath' && k !== 'PSIsContainer') : [];
export class Fmt { constructor(lines) { this.lines = lines; } }
const getter = ([h, g, a]) => [h, typeof g === 'function' ? g : o => getProp(o, g), a];
export const hasView = o => !!VIEWS[o?.type];

export function format(out, sh) {
  const W = sh.width, L = []; let i = 0;
  const fam = t => t === T.dir ? T.file : t;
  while (i < out.length) {
    const o = out[i];
    if (o instanceof Fmt) { L.push(...o.lines); i++; continue; }
    if (o instanceof Hash) { const es = []; while (out[i] instanceof Hash) es.push(...out[i++].map); L.push(...table(es, [['Name', e => toStr(e[0])], ['Value', e => toStr(e[1])]], W)); continue; }
    if (o instanceof Date) { L.push('', fmtDate(o, 'dddd, MMMM d, yyyy h:mm:ss tt'), ''); i++; continue; }
    if (!(o instanceof PSObj)) { if (o !== null && o !== undefined) L.push(...toStr(Array.isArray(o) ? o.map(toStr).join('\n') : o).split('\n')); i++; continue; }
    if (!VIEWS[o.type] && o.meta.str !== undefined && /ErrorRecord|Version|RuntimeType|Encoding$|MatchInfo|EnvValue/.test(o.type)) { L.push(toStr(o)); i++; continue; }
    const run = []; while (i < out.length && out[i] instanceof PSObj && fam(out[i].type) === fam(o.type)) run.push(out[i++]);
    const v = VIEWS[o.type];
    if (v?.group) { for (let j = 0; j < run.length;) { const g = v.group(run[j]), part = []; while (j < run.length && v.group(run[j]) === g) part.push(run[j++]); L.push('', g, ...table(part, v.cols.map(getter), W)); } }
    else if (v) L.push(...table(run, v.cols.map(getter), W));
    else {
      const ks = o.meta.show || propsOf(o);
      if (ks.length <= 4 || o.meta.table) L.push(...table(run, ks.map(k => [k, x => getProp(x, k)]), W));
      else L.push(...list(run, x => (x.meta.show || propsOf(x)).map(k => [k, y => getProp(y, k)])));
    }
  }
  return L.filter((l, k) => l !== '' || L[k - 1] !== '').join('\n');
}
// Property specs: 'Name', 'Os*', { script }, @{n=..;e=..}
export function specs(x, props, sample) {
  return arr(props).flatMap(p => {
    if (p instanceof Hash) { const ex = p.get('Expression') ?? p.get('e'); return [[toStr(p.get('Name') ?? p.get('n') ?? p.get('Label') ?? p.get('l') ?? ex), o => x.prop(o, ex)]]; }
    if (p instanceof ScriptBlock) return [[p.src.trim(), o => x.prop(o, p)]];
    const s = toStr(p); if (/[*?]/.test(s)) { const r = wild(s); return propsOf(sample).filter(k => r.test(k)).map(k => [k, o => getProp(o, k)]); }
    const real = sample instanceof PSObj ? Object.keys(sample.props).find(k => k.toLowerCase() === s.toLowerCase()) : null;
    return [[real || s, o => getProp(o, s)]];
  });
}
