// Files, folders, registry, environment.
import { PSObj, ScriptBlock, arr, unwrap, toStr, toNum, truthy, wild, rx } from './ps.js';
import { hash } from './world.js';
import { def, item, O } from './core.js';

export const DISK = 510770802688;
export function used(w) { let s = 183e9; const go = n => { if (n.d) n.d.forEach(go); else s += w.size(n); }; go(w.fs); return s; }

const F = 'Files & navigation', R = 'Registry', Z = 'Security';
const paths = (P, input) => { const p = P.LiteralPath ?? P.Path; if (p !== undefined && p !== null) return arr(p).map(toStr); return input.map(o => o instanceof PSObj ? o.meta.path || toStr(o) : toStr(o)); };
export function targets(x, P, input) {
  return paths(P, input).flatMap(p => { const g = x.w.glob(p); if (!g.length && !/[*?]/.test(p)) x.err(`Cannot find path '${x.w.resolve(p).full}' because it does not exist.`, 'PathNotFound'); return g; });
}
const lines = t => { const l = t.split('\n'); if (l.at(-1) === '') l.pop(); return l; };
const txt = v => v.map(toStr).join('\n') + (v.length ? '\n' : '');
export const fileLines = lines, fileText = txt;

def('Get-ChildItem', F, 'Lists the items in a folder, registry key or drive.', 'Path* Filter* LiteralPath Recurse? File? Directory? Hidden? Name? Include Exclude Depth', ['Get-ChildItem -Recurse -Filter *.txt', 'Get-ChildItem HKLM:\\SOFTWARE'], (x, P, input) => {
  const w = x.w, out = [], ps = paths(P, input); if (!ps.length) ps.push('.');
  const any = (list, n) => arr(list).some(i => wild(i).test(n));
  const keep = n => (P.Force || P.Hidden || !n.h) && (!P.Hidden || n.h) && (!P.File || !n.d) && (!P.Directory || n.d) && (!P.Filter || wild(P.Filter).test(n.n)) && (!P.Include || any(P.Include, n.n)) && (!P.Exclude || !any(P.Exclude, n.n));
  const walk = (node, path, depth) => {
    if (node.deny && !w.admin) return x.err(`Access to the path '${path}' is denied.`, 'UnauthorizedAccess');
    const kids = [...node.d.values()].sort((a, b) => (!!b.d - !!a.d) || a.n.localeCompare(b.n)), base = path.replace(/\\$/, '');
    for (const k of kids) if (keep(k)) out.push(item(w, k, base + '\\' + k.n));
    if (depth > 0) for (const k of kids) if (k.d && (!k.h || P.Force)) walk(k, base + '\\' + k.n, depth - 1);
  };
  const depth = P.Depth !== undefined ? toNum(P.Depth) : P.Recurse ? 99 : 0;
  for (const p of ps) {
    const r = w.resolve(p);
    if (r.prov === 'env') { const f = r.parts[0] ? wild(r.parts[0]) : null; out.push(...w.env.entries().filter(([k]) => !f || f.test(k)).map(([Name, Value]) => O('EnvVar', { Name, Value }, Value))); continue; }
    const hits = w.glob(p); if (!hits.length && !/[*?]/.test(p)) { x.err(`Cannot find path '${r.full}' because it does not exist.`, 'PathNotFound'); continue; }
    for (const h of hits) if (h.node.d && (hits.length === 1 || P.Recurse)) walk(h.node, h.path, depth); else if (keep(h.node)) out.push(item(w, h.node, h.path));
  }
  return P.Name ? out.map(o => o.props.Name) : out;
});
def('Set-Location', F, 'Changes the current folder (or registry location).', 'Path* LiteralPath', ['Set-Location C:\\Windows', 'cd ..'], (x, P) => {
  const p = toStr(P.Path ?? P.LiteralPath ?? '~'), w = x.w, r = w.resolve(p); if (r.prov === 'env') { w.cwd = 'Env:\\'; return; }
  const g = w.glob(p); if (!g.length || !g[0].node.d) x.die(`Cannot find path '${r.full}' because it does not exist.`, 'PathNotFound');
  if (g[0].node.deny && !w.admin) x.die(`Access to the path '${r.full}' is denied.`, 'UnauthorizedAccess'); w.cwd = g[0].path;
});
def('Get-Location', F, 'Shows the current location.', '', 'Get-Location', x => O('System.Management.Automation.PathInfo', { Path: x.w.cwd }, x.w.cwd));
def('Push-Location', F, 'Remembers the current location and moves to a new one.', 'Path*', 'Push-Location C:\\Windows', (x, P) => { x.w.stack.push(x.w.cwd); if (P.Path) x.sh.call('Set-Location', [{ v: P.Path }], null); });
def('Pop-Location', F, 'Returns to the last location saved by Push-Location.', '', 'Pop-Location', x => { if (x.w.stack.length) x.w.cwd = x.w.stack.pop(); });
def('Get-Item', F, 'Gets one item (not its contents). -Stream * lists alternate data streams.', 'Path*! LiteralPath Stream', ['Get-Item C:\\Windows', 'Get-Item .\\file.txt -Stream *'], (x, P, i) => targets(x, P, i).flatMap(({ node, path }) => {
  if (!P.Stream) return [item(x.w, node, path)];
  return [[':$DATA', x.w.size(node)], ...Object.entries(node.ads || {}).map(([k, v]) => [k, v.length])].filter(([k]) => wild(P.Stream).test(k)).map(([Stream, Length]) => O('StreamInfo', { FileName: path, Stream, Length }, Stream));
}));
def('New-Item', F, 'Creates a file, folder or registry key.', 'Path* Name ItemType Value', ['New-Item notes.txt -ItemType File', 'New-Item Projects -ItemType Directory'], (x, P, input) => {
  const w = x.w, type = toStr(P.ItemType || 'File').toLowerCase();
  return arr(P.Path ?? (input.length ? input : '.')).map(p => {
    const full = toStr(p) + (P.Name ? '\\' + toStr(P.Name) : ''), r = w.resolve(full), ex = w.find(r); w.guard(r);
    if (!x.should('Create ' + (type.startsWith('d') ? 'Directory' : 'File'), r.full)) return null;
    if (r.prov === 'reg') { if (ex && !P.Force) x.die('A key in this path already exists.', 'ResourceExists'); w.key(r.full); return item(w, w.find(r), w.nice(r)); }
    if (type.startsWith('d')) { if (ex && !P.Force) x.die(`An item with the specified name ${r.full} already exists.`, 'ResourceExists'); if (!ex) w.put(r.full, null, { age: 0, own: w.user }); return item(w, w.find(r), r.full); }
    if (ex && !P.Force) x.die(`The file '${r.full}' already exists.`, 'NewItemIOError');
    if (!w.parent(r)) { if (!P.Force) x.die(`Could not find a part of the path '${r.full}'.`, 'NewItemIOError'); w.parent(r, true); }
    w.write(r.full, toStr(P.Value ?? '')); return item(w, w.find(r), r.full);
  }).filter(Boolean);
}).palias = { type: 'ItemType' };
def('mkdir', F, 'Creates a folder (a function wrapped around New-Item).', 'Path*!', 'mkdir Reports', (x, P) => x.sh.call('New-Item', [{ v: P.Path }, { p: 'ItemType', v: 'Directory' }], null));
def('Remove-Item', F, 'Deletes files, folders or registry keys. There is no Recycle Bin.', 'Path*! LiteralPath Recurse? Include Exclude Filter Stream', ['Remove-Item old.txt', 'Remove-Item .\\Temp -Recurse -WhatIf'], (x, P, i) => {
  const any = (list, n) => arr(list).some(k => wild(k).test(n));
  for (const { node, path } of targets(x, P, i)) {
    const r = x.w.resolve(path); try { x.w.guard(r); } catch (e) { x.err(e.message, e.id); continue; }
    if (P.Stream) { delete node.ads?.[toStr(P.Stream)]; continue; }
    if ((P.Filter && !any(P.Filter, node.n)) || (P.Include && !any(P.Include, node.n)) || (P.Exclude && any(P.Exclude, node.n))) continue;
    if (x.w.procs.some(p => p.path.toLowerCase() === path.toLowerCase())) { x.err(`Cannot remove item ${path}: Access to the path '${node.n}' is denied. (A running process is using this file.)`, 'FileInUse'); continue; }
    if (node.d?.size && !P.Recurse && !P.WhatIf) { x.err(`The item at ${path} has children and the Recurse parameter was not specified. (Real PowerShell asks you to confirm here.)`, 'Recurse'); continue; }
    if (x.should(node.d ? 'Remove Directory' : 'Remove File', path)) x.w.parent(r)?.d.delete(node.n.toLowerCase());
  }
});
function transfer(x, P, i, move) {
  const w = x.w, dst = toStr(P.Destination ?? '.'), out = [];
  for (const { node, path } of targets(x, P, i)) {
    let r = w.resolve(dst); if (w.find(r)?.d) r = w.resolve(r.full.replace(/\\$/, '') + '\\' + node.n);
    w.guard(r); if (move) w.guard(w.resolve(path));
    const par = w.parent(r); if (!par) { x.err(`Could not find a part of the path '${r.full}'.`, 'PathNotFound'); continue; }
    if (!x.should(move ? 'Move File' : 'Copy File', `Item: ${path} Destination: ${r.full}`)) continue;
    const clone = n => { const c = { ...n }; if (n.d) c.d = new Map(P.Recurse || move ? [...n.d].map(([k, v]) => [k, clone(v)]) : []); if (n.ads) c.ads = { ...n.ads }; return c; };
    const c = clone(node); c.n = r.parts.at(-1); if (!move) c.own = w.user;
    if (move) w.parent(w.resolve(path)).d.delete(node.n.toLowerCase());
    par.d.set(c.n.toLowerCase(), c); if (P.PassThru) out.push(item(w, c, r.full));
  }
  return out;
}
def('Copy-Item', F, 'Copies files or folders. Use -Recurse for folder contents.', 'Path*! Destination* LiteralPath Recurse? PassThru?', 'Copy-Item notes.txt C:\\Lab', (x, P, i) => transfer(x, P, i, false));
def('Move-Item', F, 'Moves files or folders.', 'Path*! Destination* LiteralPath PassThru?', 'Move-Item notes.txt .\\Documents', (x, P, i) => transfer(x, P, i, true));
def('Rename-Item', F, 'Renames an item. -NewName accepts a script block for bulk renames.', 'Path* NewName* PassThru?', ['Rename-Item old.txt new.txt', "Get-ChildItem *.jpg | Rename-Item -NewName { 'trip-' + $_.Name }"], (x, P, i) => {
  if (i.length && P.NewName === undefined) { P.NewName = P.Path; delete P.Path; }
  const objs = P.Path !== undefined ? targets(x, { Path: P.Path }, []).map(t => item(x.w, t.node, t.path)) : i;
  for (const o of objs) {
    const src = o.meta?.path || toStr(o), nn = toStr(P.NewName instanceof ScriptBlock ? unwrap(x.block(P.NewName, o)) : P.NewName), r = x.w.resolve(src);
    x.w.guard(r); const par = x.w.parent(r), node = x.w.find(r);
    if (!node) { x.err(`Cannot rename because item at '${src}' does not exist.`); continue; }
    if (par.d.has(nn.toLowerCase()) && nn.toLowerCase() !== node.n.toLowerCase()) { x.err('Cannot create a file when that file already exists.'); continue; }
    if (x.should('Rename File', `Item: ${src} Destination: ${nn}`)) { par.d.delete(node.n.toLowerCase()); node.n = nn; par.d.set(nn.toLowerCase(), node); }
  }
});
def('Get-Content', F, 'Reads a file, one line per object. -Tail reads the end; -Stream reads an alternate data stream.', 'Path*! LiteralPath TotalCount Tail Raw? Stream Encoding Wait?', ['Get-Content app.log -Tail 10', 'Get-Content notes.txt | Select-String TODO'], (x, P, i) => targets(x, P, i).flatMap(({ node, path }) => {
  if (node.d) { x.err(`Unable to get content because it is a directory: '${path}'.`); return []; }
  if (node.deny) { x.err(`The process cannot access the file '${path}' because it is being used by another process.`); return []; }
  let t = node.c || '';
  if (P.Stream) { const k = Object.keys(node.ads || {}).find(s => s.toLowerCase() === toStr(P.Stream).toLowerCase()); if (!k) { x.err(`Could not open the alternate data stream '${toStr(P.Stream)}' of the file '${path}'.`); return []; } t = node.ads[k]; }
  if (P.Raw) return [t];
  let l = lines(t); if (P.TotalCount !== undefined) l = l.slice(0, toNum(P.TotalCount)); if (P.Tail !== undefined) l = toNum(P.Tail) ? l.slice(-toNum(P.Tail)) : []; return l;
})).palias = { head: 'TotalCount', first: 'TotalCount', last: 'Tail' };
def('Set-Content', F, 'Writes text to a file, replacing what was there.', 'Path*! Value* Stream Encoding NoNewline?', "Set-Content todo.txt 'learn pipelines'", (x, P, i) => { if (x.should('Set Content', toStr(P.Path))) x.w.write(toStr(P.Path), txt(P.Value !== undefined ? arr(P.Value) : i), false, P.Stream && toStr(P.Stream)); });
def('Add-Content', F, 'Appends text to a file.', 'Path*! Value* Stream Encoding', "Add-Content todo.txt 'next line'", (x, P, i) => { x.w.write(toStr(P.Path), txt(P.Value !== undefined ? arr(P.Value) : i), true, P.Stream && toStr(P.Stream)); });
def('Clear-Content', F, 'Empties a file without deleting it.', 'Path*!', 'Clear-Content app.log', (x, P) => { for (const t of targets(x, P, [])) x.w.write(t.path, ''); });
def('Test-Path', F, 'Returns True if a path exists.', 'Path*! LiteralPath PathType', 'Test-Path C:\\Windows', (x, P, i) => paths(P, i).map(p => { const r = x.w.resolve(p); if (r.prov === 'env') return x.w.env.get(r.parts[0] || '') !== undefined; return x.w.glob(p).some(({ node }) => /^leaf$/i.test(P.PathType) ? !node.d : /^container$/i.test(P.PathType) ? !!node.d : true); }));
def('Resolve-Path', F, 'Turns a relative or wildcard path into full paths.', 'Path*!', 'Resolve-Path .\\*.txt', (x, P, i) => targets(x, P, i).map(t => O('System.Management.Automation.PathInfo', { Path: t.path }, t.path)));
def('Join-Path', F, 'Joins path parts with the right separators.', 'Path*! ChildPath+', "Join-Path C:\\Lab 'logs'", (x, P) => [toStr(P.Path), ...arr(P.ChildPath).map(toStr)].join('\\').replace(/\\+/g, '\\'));
def('Split-Path', F, 'Returns part of a path: the parent folder, or the name with -Leaf.', 'Path*! Leaf? Parent? Extension? LeafBase?', 'Split-Path C:\\Lab\\servers.txt -Leaf', (x, P, i) => paths(P, i).map(p => { const l = p.split('\\').pop(); return P.Leaf ? l : P.Extension ? /\.[^.]*$/.exec(l)?.[0] || '' : P.LeafBase ? l.replace(/\.[^.]*$/, '') : p.replace(/\\[^\\]*$/, ''); }));
def('Select-String', F, 'Searches text or files with a regular expression (like grep).', 'Pattern*! Path* SimpleMatch? CaseSensitive? NotMatch? List? Quiet? Context AllMatches?', ['Select-String -Path *.log -Pattern ERROR', "Get-Content app.log | Select-String 'refused'"], (x, P, i) => {
  const pats = arr(P.Pattern).map(p => rx(P.SimpleMatch ? toStr(p).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : p, P.CaseSensitive ? '' : 'i')), out = [];
  const cwd = x.w.cwd.replace(/\\$/, '') + '\\';
  const scan = (ls, file, path) => ls.forEach((l, n) => {
    const s = toStr(l); let m = null; for (const p of pats) if ((m = p.exec(s))) break; if (!!m === !!P.NotMatch) return;
    const short = path && (path.startsWith(cwd) ? path.slice(cwd.length) : path);
    out.push(O('MatchInfo', { Line: s, LineNumber: n + 1, Filename: file || 'InputStream', Path: path || 'InputStream', Pattern: toStr(P.Pattern), Matches: m ? [O('Match', { Value: m[0], Index: m.index, Groups: [...m].map(g => O('Group', { Value: g ?? '' }, g ?? '')) }, m[0])] : [] }, path ? `${short}:${n + 1}:${s}` : s));
  });
  const files = P.Path !== undefined ? targets(x, { Path: P.Path }, []) : i.filter(o => o instanceof PSObj && o.meta.node).map(o => o.meta);
  if (P.Path !== undefined || files.length) for (const f of files) { if (!f.node.d) scan(lines(f.node.c || ''), f.node.n, f.path); } else scan(i.flatMap(o => toStr(o).split('\n')));
  return P.Quiet ? out.length > 0 : out;
});
def('Get-FileHash', F, 'Calculates a hash (SHA256 by default) to verify a file.', 'Path*! Algorithm*', 'Get-FileHash .\\setup.exe', (x, P, i) => targets(x, P, i).filter(t => !t.node.d).map(t => { const a = toStr(P.Algorithm || 'SHA256').toUpperCase(); return O('FileHash', { Algorithm: a, Hash: fhash(t.node, a), Path: t.path }); }));
export const fhash = (n, a) => hash(a + (n.c || '') + (n.size || ''), { MD5: 32, SHA1: 40, SHA384: 96, SHA512: 128 }[a] || 64);
def('Unblock-File', F, 'Removes the Mark of the Web (Zone.Identifier stream) from a file.', 'Path*!', 'Unblock-File .\\cleanup.ps1', (x, P, i) => { for (const t of targets(x, P, i)) delete t.node.ads?.['Zone.Identifier']; });
def('Invoke-Item', F, 'Opens an item with its default app.', 'Path*!', 'Invoke-Item .', (x, P) => { targets(x, P, []).forEach(t => x.sh.print(`(simulated) Opened ${t.path}`, 'dim')); });
def('Get-PSDrive', F, 'Lists drives: disks, registry hives, environment and more.', 'Name* PSProvider', 'Get-PSDrive', (x, P) => { const u = used(x.w); return [['Alias', '', '', 'Alias', ''], ['C', u, DISK - u, 'FileSystem', 'C:\\'], ['Env', '', '', 'Environment', ''], ['Function', '', '', 'Function', ''], ['HKCU', '', '', 'Registry', 'HKEY_CURRENT_USER'], ['HKLM', '', '', 'Registry', 'HKEY_LOCAL_MACHINE'], ['Variable', '', '', 'Variable', '']].filter(r => (!P.Name || wild(P.Name).test(r[0])) && (!P.PSProvider || wild(P.PSProvider).test(r[3]))).map(([Name, Used, Free, Provider, Root]) => O('PSDrive', { Name, Used, Free, Provider, Root }, Name)); });

// ---- registry
def('Get-ItemProperty', R, 'Reads registry values (or file properties).', 'Path*! Name*', 'Get-ItemProperty HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', (x, P, i) => targets(x, P, i).map(({ node, path }) => {
  if (!node.v) return item(x.w, node, path);
  const o = {}; for (const { n, v } of node.v.values()) if (!P.Name || arr(P.Name).some(q => wild(q).test(n))) o[n] = v;
  if (P.Name && !Object.keys(o).length) { x.err(`Property ${toStr(P.Name)} does not exist at path ${path}.`, 'PSArgument'); return null; }
  const hive = path.replace(/^HKLM:/, 'HKEY_LOCAL_MACHINE').replace(/^HKCU:/, 'HKEY_CURRENT_USER');
  return O('RegValues', { ...o, PSPath: 'Microsoft.PowerShell.Core\\Registry::' + hive, PSChildName: node.n }, undefined, { path, node, show: [...Object.keys(o), 'PSPath', 'PSChildName', 'PSDrive', 'PSProvider'] });
}).filter(Boolean));
def('Get-ItemPropertyValue', R, 'Reads just the data of one registry value.', 'Path*! Name*!', "Get-ItemPropertyValue 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion' DisplayVersion", (x, P) => targets(x, P, []).flatMap(({ node, path }) => { const v = node.v?.get(toStr(P.Name).toLowerCase()); if (!v) { x.err(`Property ${toStr(P.Name)} does not exist at path ${path}.`, 'PSArgument'); return []; } return [v.v]; }));
function setValue(x, P, isNew) {
  for (const { node, path } of targets(x, P, [])) {
    x.w.guard(x.w.resolve(path)); const n = toStr(P.Name);
    if (!node.v) { if (/isreadonly/i.test(n)) node.ro = truthy(P.Value); continue; }
    const old = node.v.get(n.toLowerCase()); if (isNew && old && !P.Force) x.die('The property already exists.', 'IOException');
    if (!x.should('Set Property', `Item: ${path} Property: ${n}`)) continue;
    const t = toStr(P.PropertyType || P.Type || old?.t || (typeof P.Value === 'number' ? 'DWord' : 'String'));
    node.v.set(n.toLowerCase(), { n: old?.n || n, v: /word/i.test(t) ? toNum(P.Value) : toStr(P.Value), t }); if (isNew) return O('RegValues', { [n]: P.Value });
  }
}
def('Set-ItemProperty', R, 'Changes a registry value (creates it if missing).', 'Path*! Name*! Value*! Type', 'Set-ItemProperty HKCU:\\Software\\Demo Level 5', (x, P) => { setValue(x, P, false); });
def('New-ItemProperty', R, 'Creates a new registry value with a chosen type.', 'Path*! Name*! Value PropertyType', 'New-ItemProperty HKCU:\\Software\\Demo -Name Level -Value 1 -PropertyType DWord', (x, P) => setValue(x, P, true)).palias = { type: 'PropertyType' };
def('Remove-ItemProperty', R, 'Deletes a registry value.', 'Path*! Name*!', 'Remove-ItemProperty HKCU:\\Software\\Demo -Name Level', (x, P) => { for (const { node, path } of targets(x, P, [])) { x.w.guard(x.w.resolve(path)); for (const n of arr(P.Name).map(toStr)) if (!node.v?.has(n.toLowerCase())) x.err(`Property ${n} does not exist at path ${path}.`, 'PSArgument'); else if (x.should('Remove Property', `Item: ${path} Property: ${n}`)) node.v.delete(n.toLowerCase()); } });

// ---- file security
def('Get-Acl', Z, 'Shows the owner and permissions of a file or key.', 'Path*', 'Get-Acl C:\\Windows | Format-List', (x, P, i) => targets(x, P.Path === undefined && !i.length ? { Path: '.' } : P, i).map(({ node, path }) => {
  const sys = /^C:\\(Windows|Program)/i.test(path), mine = /\\Users\\learner/i.test(path), me = `${x.w.host}\\learner`;
  const Owner = node.own ? (node.own.includes('\\') ? node.own : `${x.w.host}\\${node.own}`) : sys ? 'NT SERVICE\\TrustedInstaller' : mine ? me : 'BUILTIN\\Administrators';
  const ace = sys ? [['NT SERVICE\\TrustedInstaller', 'FullControl'], ['BUILTIN\\Administrators', 'ReadAndExecute, Synchronize'], ['NT AUTHORITY\\SYSTEM', 'ReadAndExecute, Synchronize'], ['BUILTIN\\Users', 'ReadAndExecute, Synchronize']] : [['NT AUTHORITY\\SYSTEM', 'FullControl'], ['BUILTIN\\Administrators', 'FullControl'], mine ? [me, 'FullControl'] : ['BUILTIN\\Users', 'ReadAndExecute, Synchronize']];
  return O('AclInfo', { Path: path, Owner, Access: ace.map(([IdentityReference, FileSystemRights]) => O('AccessRule', { IdentityReference, FileSystemRights, AccessControlType: 'Allow', IsInherited: !sys }, `${IdentityReference} Allow ${FileSystemRights}`)) }, path);
}));
def('Get-AuthenticodeSignature', Z, 'Checks whether a file has a valid digital signature.', 'FilePath*!', 'Get-AuthenticodeSignature C:\\Windows\\explorer.exe', (x, P, i) => targets(x, { Path: P.FilePath }, i).filter(t => !t.node.d).map(t => O('Signature', { Status: t.node.sig || 'NotSigned', SignerCertificate: t.node.sig === 'Valid' ? 'CN=Microsoft Windows, O=Microsoft Corporation, C=US' : '', Path: t.path }, t.node.sig || 'NotSigned')));
