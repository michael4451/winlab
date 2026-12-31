// Pipeline tools, data conversion, output, help and discovery.
import { PSObj, Hash, ScriptBlock, arr, unwrap, toStr, toNum, truthy, getProp, hasProp, compare, typeName, fmtDate, wild, custom, parse } from './ps.js';
import { def, O, T, Fmt, table, list, format, specs, propsOf, hasView, cmdlets, natives } from './core.js';
import { targets, fileLines, fileText } from './cmd-files.js';

const G = 'Pipeline', D = 'Data & output', H = 'Help & discovery', Z = 'Security';
const OPS = 'eq ne gt ge lt le like notlike match notmatch contains in'.split(' ');
def('Where-Object', G, 'Keeps only the objects that pass a test.', 'Property* Value* FilterScript ' + OPS.map(o => o.toUpperCase() + '?').join(' '), ["Get-Service | Where-Object Status -eq 'Running'", 'Get-Process | Where-Object { $_.CPU -gt 100 }'], (x, P, i) => {
  const f = P.FilterScript || P.Property; if (f instanceof ScriptBlock) return i.filter(o => truthy(unwrap(x.block(f, o))));
  const op = OPS.find(o => P[o.toUpperCase()]); return i.filter(o => truthy(op ? x.sh.binop(op, getProp(o, f), P.Value ?? null, x.sc) : getProp(o, f)));
});
def('ForEach-Object', G, 'Runs a script block for every object, or reads one member.', 'Process* Begin End Parallel ThrottleLimit', ['1..5 | ForEach-Object { $_ * 2 }', 'Get-Process | ForEach-Object Name'], (x, P, i) => {
  const f = P.Parallel || P.Process, out = []; if (P.Begin) out.push(...x.block(P.Begin, null));
  for (const o of i) if (f instanceof ScriptBlock) out.push(...x.block(f, o)); else { const n = toStr(f), v = getProp(o, n); out.push(...arr(v === null && !hasProp(o, n) ? x.sh.method(o, n, []) : v)); }
  if (P.End) out.push(...x.block(P.End, null)); return out;
});
const key = o => o instanceof PSObj ? Object.values(o.props).map(toStr).join('\u0001') : toStr(o);
const uniq = (r, f) => { const s = new Set(); return r.filter(o => { const k = f(o); return s.has(k) ? false : s.add(k); }); };
def('Select-Object', G, 'Picks properties, or the first/last N objects.', 'Property+ First Last Skip Unique? ExpandProperty Index ExcludeProperty', ['Get-Process | Select-Object Name, Id -First 5', "Get-ChildItem | Select-Object Name, @{n='KB';e={$_.Length/1KB}}"], (x, P, i) => {
  let r = i; if (P.Index !== undefined) r = arr(P.Index).map(k => r[k]).filter(k => k !== undefined); if (P.Skip) r = r.slice(toNum(P.Skip));
  const a = P.First !== undefined ? r.slice(0, toNum(P.First)) : null, b = P.Last !== undefined && toNum(P.Last) ? r.slice(-toNum(P.Last)) : null; if (a || b) r = [...(a || []), ...(b || [])];
  if (P.ExpandProperty !== undefined) r = r.flatMap(o => { if (o instanceof PSObj && !hasProp(o, toStr(P.ExpandProperty))) { x.err(`Property "${toStr(P.ExpandProperty)}" cannot be found.`); return []; } return arr(getProp(o, P.ExpandProperty)); });
  else if (P.Property !== undefined) r = r.map(o => { const e = {}; for (const [k, g] of specs(x, P.Property, o)) if (!arr(P.ExcludeProperty).some(q => wild(q).test(k))) e[k] = g(o); return O('Selected.' + typeName(o), e); });
  return P.Unique ? uniq(r, key) : r;
});
def('Sort-Object', G, 'Sorts objects by one or more properties.', 'Property+ Descending? Unique? Top Bottom', 'Get-Process | Sort-Object CPU -Descending', (x, P, i) => {
  const ks = P.Property === undefined ? [[o => o, P.Descending]] : arr(P.Property).map(p => p instanceof Hash ? [o => x.prop(o, p.get('Expression') ?? p.get('e')), truthy(p.get('Descending'))] : [o => x.prop(o, p), P.Descending]);
  let r = i.map(o => [o, ks.map(k => k[0](o))]).sort((a, b) => { for (let k = 0; k < ks.length; k++) { const c = compare(a[1][k], b[1][k]); if (c) return ks[k][1] ? -c : c; } return 0; });
  if (P.Unique) r = uniq(r, ([, k]) => k.map(toStr).join('\u0001').toLowerCase()); r = r.map(a => a[0]);
  return P.Top ? r.slice(0, toNum(P.Top)) : P.Bottom ? r.slice(-toNum(P.Bottom)) : r;
});
def('Group-Object', G, 'Groups objects that share a property value and counts them.', 'Property+ NoElement? AsHashTable?', 'Get-Service | Group-Object Status', (x, P, i) => {
  const m = new Map(); for (const o of i) { const k = P.Property === undefined ? toStr(o) : arr(P.Property).map(p => toStr(x.prop(o, p))).join(', '), l = k.toLowerCase(); if (m.has(l)) m.get(l)[1].push(o); else m.set(l, [k, [o]]); }
  if (P.AsHashTable) return new Hash([...m.values()]);
  return [...m.values()].sort((a, b) => compare(a[0], b[0])).map(([Name, g]) => P.NoElement ? O('GroupCount', { Count: g.length, Name }) : O('GroupInfo', { Count: g.length, Name, Group: g }));
});
def('Measure-Object', G, 'Counts objects, or sums/averages a numeric property.', 'Property* Sum? Average? Minimum? Maximum? Line? Word? Character? AllStats?', 'Get-ChildItem -File | Measure-Object Length -Sum', (x, P, i) => {
  if (P.Line || P.Word || P.Character) { const t = i.map(toStr); return O('TextMeasure', { Lines: P.Line ? t.length : null, Words: P.Word ? t.join(' ').split(/\s+/).filter(Boolean).length : null, Characters: P.Character ? t.join('').length : null }); }
  const v = P.Property !== undefined ? i.map(o => getProp(o, P.Property)).filter(k => k !== null) : i, A = P.AllStats;
  const n = P.Sum || P.Average || P.Minimum || P.Maximum || A ? v.map(toNum) : [], s = n.reduce((a, b) => a + b, 0);
  return O('MeasureInfo', { Count: v.length, Average: (P.Average || A) && n.length ? s / n.length : null, Sum: P.Sum || A ? s : null, Maximum: (P.Maximum || A) && n.length ? Math.max(...n) : null, Minimum: (P.Minimum || A) && n.length ? Math.min(...n) : null, Property: P.Property ?? null });
});
def('Compare-Object', G, 'Shows the differences between two sets.', 'ReferenceObject*! DifferenceObject*! Property IncludeEqual?', 'Compare-Object (1..5) (3..7)', (x, P) => {
  const k = o => (P.Property !== undefined ? arr(P.Property).map(p => toStr(getProp(o, p))).join('|') : toStr(o)).toLowerCase(), A = arr(P.ReferenceObject), B = arr(P.DifferenceObject), a = new Set(A.map(k)), b = new Set(B.map(k));
  const mk = (o, s) => O('Diff', { ...(P.Property !== undefined ? Object.fromEntries(arr(P.Property).map(p => [toStr(p), getProp(o, p)])) : { InputObject: o }), SideIndicator: s });
  return [...(P.IncludeEqual ? A.filter(o => b.has(k(o))).map(o => mk(o, '==')) : []), ...B.filter(o => !a.has(k(o))).map(o => mk(o, '=>')), ...A.filter(o => !b.has(k(o))).map(o => mk(o, '<='))];
});
const METHODS = { [T.proc]: 'Kill Refresh WaitForExit', [T.svc]: 'Refresh Start Stop', [T.file]: 'CopyTo Delete MoveTo OpenRead', [T.dir]: 'Create Delete GetFiles', 'System.String': 'Contains EndsWith IndexOf PadLeft Replace Split StartsWith Substring ToLower ToUpper Trim', 'System.DateTime': 'AddDays AddHours AddMinutes ToShortDateString' };
def('Get-Member', G, 'Shows the properties and methods an object has.', 'Name* MemberType InputObject', 'Get-Process | Get-Member', (x, P, i) => {
  const out = [], mt = P.MemberType ? new RegExp(/^propert(y|ies)$/i.test(P.MemberType) ? 'Property$' : '^' + toStr(P.MemberType) + 's?$', 'i') : null;
  for (const o of uniq(P.InputObject !== undefined ? arr(P.InputObject) : i, typeName)) {
    const t = typeName(o), add = (Name, MemberType, Definition) => { if ((!P.Name || arr(P.Name).some(n => wild(n).test(Name))) && (!mt || mt.test(MemberType))) out.push(O('Member', { Name, MemberType, Definition }, Name, { of: t })); };
    for (const m of [...(METHODS[t] || '').split(' ').filter(Boolean), 'GetType', 'ToString']) add(m, 'Method', `${m}(...)`);
    if (typeof o === 'string') add('Length', 'Property', 'int Length {get;}');
    if (o instanceof Date) for (const p of 'Day DayOfWeek Hour Minute Month Second Year'.split(' ')) add(p, 'Property', `int ${p} {get;}`);
    if (o instanceof PSObj) for (const k of Object.keys(o.props).sort()) add(k, /Custom|^Selected/.test(o.type) ? 'NoteProperty' : 'Property', `${typeName(o.props[k]).replace('System.', '').toLowerCase()} ${k} {get;}`);
  }
  return out;
});
def('Format-Table', G, 'Displays objects as a table. Use only at the end of a pipeline.', 'Property+ AutoSize? Wrap? GroupBy HideTableHeaders?', 'Get-Process | Format-Table Name, Id -AutoSize', (x, P, i) => {
  if (!i.length) return []; if (P.Property === undefined && hasView(i[0])) return new Fmt(format(i, x.sh).split('\n'));
  const L = table(i, specs(x, P.Property ?? '*', i[0]), x.sh.width); return new Fmt(P.HideTableHeaders ? ['', ...L.slice(3)] : L);
});
def('Format-List', G, 'Displays objects as a list. -Property * shows everything.', 'Property+', 'Get-Service WinDefend | Format-List *', (x, P, i) => !(i[0] instanceof PSObj) ? i : new Fmt(list(i, o => P.Property === undefined && o.meta.show ? o.meta.show.map(k => [k, y => getProp(y, k)]) : specs(x, P.Property ?? '*', o))));
def('Format-Wide', G, 'Displays one property in columns.', 'Property* Column', 'Get-ChildItem | Format-Wide', (x, P, i) => { const v = i.map(o => toStr(getProp(o, P.Property ?? 'Name') ?? o)), c = toNum(P.Column ?? 2), w = Math.floor(x.sh.width / c), L = ['']; for (let k = 0; k < v.length; k += c) L.push(v.slice(k, k + c).map(s => s.slice(0, w - 1).padEnd(w)).join('').trimEnd()); return new Fmt([...L, '']); });
def('Out-Null', G, 'Discards output.', '', 'New-Item x -ItemType Directory | Out-Null', () => []);
def('Out-Host', G, 'Sends output to the console.', 'Paging?', 'Get-Process | Out-Host', (x, P, i) => { x.sh.print(format(i, x.sh)); });
def('Out-String', G, 'Turns formatted output into one string.', 'Width Stream?', 'Get-Process | Out-String', (x, P, i) => { const s = format(i, x.sh); return P.Stream ? s.split('\n') : s; });
def('Out-File', G, 'Saves formatted output to a file.', 'FilePath*! Append? Encoding Width', 'Get-Process | Out-File procs.txt', (x, P, i) => { x.w.write(toStr(P.FilePath), format(i, x.sh) + '\n', P.Append); });
def('Out-GridView', G, 'Opens results in a searchable window (Windows only).', 'Title PassThru?', 'Get-Process | Out-GridView', x => { x.sh.print('Out-GridView opens a separate window, so it only works on a real PC.', 'warn'); });
def('Tee-Object', G, 'Saves output to a file and also passes it on.', 'FilePath* Append? Variable', 'Get-Process | Tee-Object procs.txt', (x, P, i) => { if (P.Variable) x.sh.setVar(toStr(P.Variable), i, x.sc); else x.w.write(toStr(P.FilePath), format(i, x.sh) + '\n', P.Append); return i; });

// ---- data
const plain = (v, d) => { if (v === null || ['number', 'string', 'boolean'].includes(typeof v)) return v; if (v instanceof Date) return v.toISOString(); if (d < 0) return toStr(v); if (Array.isArray(v)) return v.map(k => plain(k, d)); if (v instanceof Hash) return Object.fromEntries([...v.map].map(([k, q]) => [toStr(k), plain(q, d - 1)])); if (v instanceof PSObj) return Object.fromEntries(Object.entries(v.props).map(([k, q]) => [k, plain(q, d - 1)])); return toStr(v); };
def('ConvertTo-Json', D, 'Converts objects to JSON text.', 'InputObject* Depth Compress? AsArray?', '@{name="web01";port=443} | ConvertTo-Json', (x, P, i) => JSON.stringify(plain(P.InputObject !== undefined ? P.InputObject : i.length === 1 && !P.AsArray ? i[0] : i, toNum(P.Depth ?? 2)), null, P.Compress ? 0 : 2));
def('ConvertFrom-Json', D, 'Converts JSON text to objects.', 'InputObject* AsHashtable?', "'{\"a\":1}' | ConvertFrom-Json", (x, P, i) => { const back = v => Array.isArray(v) ? v.map(back) : v && typeof v === 'object' ? custom(Object.fromEntries(Object.entries(v).map(([k, q]) => [k, back(q)]))) : v; try { return back(JSON.parse(P.InputObject !== undefined ? toStr(P.InputObject) : i.map(toStr).join('\n'))); } catch { x.die('Conversion from JSON failed with error: the text is not valid JSON.', 'JsonConversionFailure'); } });
const csvOut = (i, dl = ',') => { if (!i.length) return []; const ks = i[0] instanceof Hash ? [...i[0].map.keys()] : i[0] instanceof PSObj ? propsOf(i[0]) : ['Length'], q = v => `"${toStr(v).replace(/"/g, '""')}"`; return [ks.map(q).join(dl), ...i.map(o => ks.map(k => q(getProp(o, k))).join(dl))]; };
const csvRow = (l, dl) => { const r = []; let c = '', q = false; for (let k = 0; k < l.length; k++) { const ch = l[k]; if (q) { if (ch !== '"') c += ch; else if (l[k + 1] === '"') { c += '"'; k++; } else q = false; } else if (ch === '"') q = true; else if (ch === dl) { r.push(c); c = ''; } else c += ch; } return [...r, c]; };
const csvIn = (ls, dl = ',') => { const [h = [], ...b] = ls.filter(l => l.trim()).map(l => csvRow(l, dl)); return b.map(r => custom(Object.fromEntries(h.map((k, n) => [k, r[n] ?? null])))); };
def('ConvertTo-Csv', D, 'Converts objects to CSV text.', 'Delimiter* NoTypeInformation?', 'Get-Service | Select-Object Name, Status | ConvertTo-Csv', (x, P, i) => csvOut(i, P.Delimiter));
def('ConvertFrom-Csv', D, 'Converts CSV text to objects.', 'Delimiter*', '"a,b","1,2" | ConvertFrom-Csv', (x, P, i) => csvIn(i.flatMap(s => toStr(s).split('\n')), P.Delimiter));
def('Export-Csv', D, 'Saves objects to a CSV file that Excel can open.', 'Path*! Delimiter NoTypeInformation? Append? Encoding', 'Get-Service | Export-Csv services.csv', (x, P, i) => { const o = csvOut(i, P.Delimiter); x.w.write(toStr(P.Path), fileText(P.Append && x.w.find(toStr(P.Path)) ? o.slice(1) : o), P.Append); });
def('Import-Csv', D, 'Reads a CSV file as objects.', 'Path*! Delimiter', 'Import-Csv budget.csv | Group-Object Category', (x, P, i) => targets(x, P, i).flatMap(t => csvIn(fileLines(t.node.c || ''), P.Delimiter)));
def('Write-Output', D, 'Sends objects down the pipeline.', 'InputObject+ NoEnumerate?', "Write-Output 'hi'", (x, P, i) => P.InputObject !== undefined ? arr(P.InputObject) : i);
def('Write-Host', D, 'Prints text to the screen only; it does not enter the pipeline.', 'Object+ ForegroundColor BackgroundColor NoNewline? Separator', "Write-Host 'Done' -ForegroundColor Green", (x, P, i) => { x.sh.print((P.Object !== undefined ? arr(P.Object) : i).map(toStr).join(toStr(P.Separator ?? ' ')), P.ForegroundColor ? 'fg-' + toStr(P.ForegroundColor).toLowerCase().replace(/[^a-z]/g, '') : ''); });
def('Write-Warning', D, 'Prints a warning message.', 'Message*!', "Write-Warning 'Low disk'", (x, P, i) => { x.sh.print('WARNING: ' + toStr(P.Message ?? i), 'warn'); });
def('Write-Error', D, 'Writes a non-terminating error.', 'Message*! Category', "Write-Error 'Failed'", (x, P) => { x.err(toStr(P.Message), 'WriteErrorException'); });
def('Write-Verbose', D, 'Prints a message only when verbose output is on.', 'Message*!', "Write-Verbose 'Step 1' -Verbose", (x, P) => { if (P.Verbose || toStr(x.sh.getVar('VerbosePreference', x.sc)) === 'Continue') x.sh.print('VERBOSE: ' + toStr(P.Message), 'warn'); });
def('Read-Host', D, 'Asks the user to type something.', 'Prompt* AsSecureString?', "Read-Host 'Name'", (x, P) => { x.sh.print(`${toStr(P.Prompt)}: learner   (simulated answer)`, 'dim'); return 'learner'; });
def('Get-Date', D, 'Gets the date and time, optionally formatted.', 'Date* Format Year Month Day', "Get-Date -Format 'yyyy-MM-dd'", (x, P) => { const d = P.Date !== undefined ? new Date(x.sh.cast('datetime', P.Date)) : new Date(); if (P.Year) d.setFullYear(P.Year); if (P.Month) d.setMonth(P.Month - 1); if (P.Day) d.setDate(P.Day); return P.Format ? fmtDate(d, toStr(P.Format)) : d; });
def('New-TimeSpan', D, 'Creates or measures a length of time.', 'Start* End* Days Hours Minutes Seconds', 'New-TimeSpan -Days 7', (x, P) => P.Start !== undefined ? x.sh.span((x.sh.cast('datetime', P.End ?? new Date()) - x.sh.cast('datetime', P.Start)) / 1000) : x.sh.span(toNum(P.Days) * 86400 + toNum(P.Hours) * 3600 + toNum(P.Minutes) * 60 + toNum(P.Seconds)));
def('Get-Random', D, 'Returns a random number or item.', 'Maximum* Minimum Count InputObject', '1..6 | Get-Random', (x, P, i) => { const pool = P.InputObject !== undefined ? arr(P.InputObject) : i; if (pool.length) { const s = [...pool]; for (let k = s.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [s[k], s[j]] = [s[j], s[k]]; } return s.slice(0, toNum(P.Count ?? 1)); } const a = toNum(P.Minimum ?? 0), b = toNum(P.Maximum ?? 2147483647); return a + Math.floor(Math.random() * (b - a)); });
def('Start-Sleep', D, 'Pauses a script (skipped in this simulator).', 'Seconds* Milliseconds', 'Start-Sleep -Seconds 2', () => []);
def('Measure-Command', D, 'Times how long a script block takes.', 'Expression*!', 'Measure-Command { Get-Process }', (x, P) => { const t = performance.now(); x.block(P.Expression, null); return x.sh.span((performance.now() - t) / 1000); });
def('New-Object', D, 'Creates a .NET object.', 'TypeName* ArgumentList* Property', "New-Object PSObject -Property @{Name='a'}", (x, P) => { if (/psobject|pscustomobject/i.test(P.TypeName)) return custom(P.Property || new Hash()); x.die(`Cannot find type [${toStr(P.TypeName)}] in this simulator.`, 'TypeNotFound'); });
def('ConvertTo-SecureString', D, 'Turns text into a protected SecureString.', 'String*! AsPlainText?', "ConvertTo-SecureString 'P@ss' -AsPlainText -Force", () => O('System.Security.SecureString', { Length: 12 }, 'System.Security.SecureString'));
def('Clear-Host', D, 'Clears the screen.', '', 'cls', x => { x.sh.lines = [{ t: '', c: 'clear' }]; });
def('Invoke-Expression', D, 'Runs a string as code. Never use it on untrusted input.', 'Command*!', "Invoke-Expression 'Get-Date'", (x, P, i) => { x.sh.print('WARNING: Invoke-Expression runs whatever text it is given. Never pipe an unread download into it.', 'warn'); const o = []; x.sh.body(parse(toStr(P.Command ?? i[0])), x.sc, o); return o; });

// ---- help and discovery
def('Get-Help', H, 'Shows help for a command. -Examples is the quickest way to learn one.', 'Name* Examples? Full? Detailed? Online? Parameter', ['Get-Help Get-Process -Examples', 'Get-Help *service*'], (x, P) => {
  if (!P.Name) return new Fmt(['', 'Get-Help <command>            what it does and its syntax', 'Get-Help <command> -Examples  examples to copy', 'Get-Help *word*               search command names', 'Get-Command -Verb Get         list commands by verb', '']);
  const n = toStr(P.Name), l = x.sh.resolveName(n), c = cmdlets.get(l) || natives.get(l.replace(/\.exe$/, ''));
  if (!c) { const all = [...cmdlets.values()].filter(k => wild(/[*?]/.test(n) ? n : `*${n}*`).test(k.name)); if (!all.length) x.die(`Get-Help could not find ${n} in a help file in this session.`, 'HelpNotFound'); return all.map(k => O('HelpInfo', { Name: k.name, Category: 'Cmdlet', Synopsis: k.syn }, k.name)); }
  if (P.Parameter && c.params) return c.params.filter(p => wild(P.Parameter).test(p)).map(p => O('ParamInfo', { Name: '-' + p, Kind: c.switches.has(p) ? 'switch' : 'value', Position: c.pos.includes(p) ? c.pos.indexOf(p) : 'named' }));
  const L = ['', 'NAME', '    ' + c.name, '', 'SYNOPSIS', '    ' + c.syn, ''];
  if (!P.Examples && c.params) L.push('SYNTAX', '    ' + c.name + ' ' + c.params.map(p => c.switches.has(p) ? `[-${p}]` : c.pos.includes(p) ? `[[-${p}] <value>]` : `[-${p} <value>]`).join(' '), '');
  if (P.Examples || P.Full || P.Detailed || !c.params) c.ex.forEach((e, k) => L.push(`    -------- Example ${k + 1} --------`, `    PS> ${e}`, '')); else L.push('REMARKS', `    For examples, type: Get-Help ${c.name} -Examples`, '');
  return new Fmt(L);
});
def('Update-Help', H, 'Downloads the newest help files.', '', 'Update-Help', x => { x.sh.print('Help is built in here. On a real PC, run this once so Get-Help has full articles.', 'dim'); });
const SRC = { 'Files & navigation': 'Microsoft.PowerShell.Management', Registry: 'Microsoft.PowerShell.Management', Network: 'NetTCPIP', Security: 'Microsoft.PowerShell.Security', System: 'Microsoft.PowerShell.Management', Accounts: 'Microsoft.PowerShell.LocalAccounts' };
def('Get-Command', H, 'Finds commands by name, verb or noun.', 'Name* Verb Noun CommandType Module', ['Get-Command *network*', 'Get-Command -Verb Stop'], (x, P) => {
  const all = [...[...x.sh.funcs.values()].map(f => ['Function', f.name, '', '']), ...[...cmdlets.values()].map(c => ['Cmdlet', c.name, '7.0.0.0', SRC[c.group] || 'Microsoft.PowerShell.Utility']), ...[...natives.values()].map(c => ['Application', c.name + '.exe', '10.0.26100', `C:\\Windows\\System32\\${c.name}.exe`])];
  const l = P.Name !== undefined ? arr(P.Name).map(n => wild(x.sh.resolveName(toStr(n)))) : null;
  const r = all.filter(([t, n]) => (l ? l.some(q => q.test(n) || q.test(n.replace(/\.exe$/, ''))) : t !== 'Application') && (!P.Verb || arr(P.Verb).some(v => wild(toStr(v) + '-*').test(n))) && (!P.Noun || arr(P.Noun).some(v => wild('*-' + toStr(v)).test(n))) && (!P.CommandType || wild(P.CommandType).test(t)));
  if (!r.length && P.Name && !/[*?]/.test(toStr(P.Name))) x.die(`The term '${toStr(P.Name)}' is not recognized as a name of a cmdlet, function, script file, or executable program.`, 'CommandNotFoundException');
  return r.sort((a, b) => a[1].localeCompare(b[1])).map(([CommandType, Name, Version, Source]) => O('CommandInfo', { CommandType, Name, Version, Source }, Name));
});
def('Get-Alias', H, 'Lists command shortcuts.', 'Name* Definition', ['Get-Alias ls', 'Get-Alias -Definition Get-ChildItem'], (x, P) => { const r = [...x.sh.aliases].filter(([k, v]) => (P.Name === undefined || arr(P.Name).some(n => toStr(n) === k || (toStr(n).length > 1 && wild(n).test(k)))) && (!P.Definition || wild(P.Definition).test(v))).sort(); if (!r.length) x.die(`This command cannot find a matching alias because an alias with the name '${toStr(P.Name ?? P.Definition)}' does not exist.`, 'ItemNotFound'); return r.map(([Name, Definition]) => O('AliasInfo', { CommandType: 'Alias', Name, Definition, DisplayName: `${Name} -> ${Definition}` }, Name)); });
def('Set-Alias', H, 'Creates a shortcut for a command.', 'Name*! Value*!', 'Set-Alias np notepad', (x, P) => { x.sh.aliases.set(toStr(P.Name).toLowerCase(), toStr(P.Value)); });
def('Get-History', H, 'Lists commands you have run.', 'Id* Count', 'Get-History', x => x.sh.history.slice(0, -1).map((c, k) => O('HistoryInfo', { Id: k + 1, CommandLine: c }, c)));
def('Get-Variable', H, 'Lists variables.', 'Name* ValueOnly?', 'Get-Variable', (x, P) => [...x.sh.global.vars].filter(([k]) => k !== '_' && (!P.Name || wild(P.Name).test(k))).map(([Name, Value]) => P.ValueOnly ? Value : O('Var', { Name, Value })));
def('Remove-Variable', H, 'Deletes a variable.', 'Name*!', 'Remove-Variable x', (x, P) => { for (const n of arr(P.Name)) x.sh.global.vars.delete(toStr(n).toLowerCase()); });
def('Get-Module', H, 'Lists loaded (or available) modules.', 'Name* ListAvailable?', 'Get-Module -ListAvailable', () => ['Microsoft.PowerShell.Management', 'Microsoft.PowerShell.Security', 'Microsoft.PowerShell.Utility', 'PSReadLine', 'NetTCPIP', 'Defender'].map(Name => O('ModuleInfo', { ModuleType: 'Manifest', Version: '7.0.0.0', Name }, Name)));
def('Get-ExecutionPolicy', Z, 'Shows which scripts are allowed to run.', 'Scope* List?', 'Get-ExecutionPolicy -List', (x, P) => P.List ? Object.entries(x.w.policies).map(([Scope, ExecutionPolicy]) => O('Policy', { Scope, ExecutionPolicy })) : P.Scope ? x.w.policies[Object.keys(x.w.policies).find(k => k.toLowerCase() === toStr(P.Scope).toLowerCase())] : x.w.policy());
def('Set-ExecutionPolicy', Z, 'Sets which scripts may run. RemoteSigned for CurrentUser is the usual choice.', 'ExecutionPolicy*! Scope*', 'Set-ExecutionPolicy RemoteSigned -Scope CurrentUser', (x, P) => {
  const v = ['Restricted', 'AllSigned', 'RemoteSigned', 'Unrestricted', 'Bypass', 'Undefined'].find(k => k.toLowerCase() === toStr(P.ExecutionPolicy).toLowerCase()); if (!v) x.die('Valid policies: Unrestricted, RemoteSigned, AllSigned, Restricted, Bypass, Undefined.', 'ParameterBinding');
  const s = Object.keys(x.w.policies).find(k => k.toLowerCase() === toStr(P.Scope ?? 'LocalMachine').toLowerCase()); if (!s) x.die('Valid scopes: Process, CurrentUser, LocalMachine.', 'ParameterBinding');
  if (s === 'LocalMachine' && !x.w.admin) x.die('Access is denied. To change the execution policy for the default (LocalMachine) scope, start PowerShell with the "Run as administrator" option. To change it only for you, add -Scope CurrentUser.', 'UnauthorizedAccess'); x.w.policies[s] = v;
});
