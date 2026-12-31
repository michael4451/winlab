// A small PowerShell interpreter: scannerless parser + tree-walking evaluator.
// Commands live in cmdlets.js / native.js; the pretend computer lives in world.js.

export class PSObj {
  constructor(type, props = {}, meta = {}) { this.type = type; this.props = props; this.meta = meta; }
}
export class Hash {
  constructor(entries = []) { this.map = new Map(); for (const [k, v] of entries) this.set(k, v); }
  key(k) { if (typeof k !== 'string') return k; const l = k.toLowerCase(); for (const x of this.map.keys()) if (typeof x === 'string' && x.toLowerCase() === l) return x; return k; }
  get(k) { return this.map.get(this.key(k)) ?? null; }
  set(k, v) { this.map.set(this.key(k), v); }
  has(k) { return this.map.has(this.key(k)); }
  delete(k) { return this.map.delete(this.key(k)); }
}
export class ScriptBlock { constructor(ast, src) { this.ast = ast; this.src = src; } }
export class TypeRef { constructor(name) { this.name = name; } }
export class PSError extends Error {
  constructor(msg, cmd = '', id = 'RuntimeException') { super(msg); this.cmd = cmd; this.id = id; }
}
export class ParseError extends Error {
  constructor(msg, incomplete = false) { super(msg); this.incomplete = incomplete; }
}
class Signal { constructor(kind) { this.kind = kind; } }

// ---------------------------------------------------------------- parser
const OPS = {
  logic: ['and', 'or', 'xor'],
  cmp: ['eq', 'ne', 'gt', 'ge', 'lt', 'le', 'like', 'notlike', 'match', 'notmatch', 'contains', 'notcontains', 'in', 'notin', 'replace', 'split', 'join', 'is', 'isnot', 'band', 'bor', 'bxor', 'as'],
};
const NUM = /^(0x[0-9a-f]+|\d+(\.\d+)?(e[+-]?\d+)?)(kb|mb|gb|tb)?/i;
const UNIT = { kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3, tb: 1024 ** 4 };
const numVal = m => Number(m[1]) * (m[4] ? UNIT[m[4].toLowerCase()] : 1);

export function parse(src) { return new Parser(src).program(); }

class Parser {
  constructor(s) { this.s = s.replace(/\r/g, ''); this.i = 0; }
  fail(msg) { throw new ParseError(msg, this.i >= this.s.length); }
  peek(n = 0) { return this.s[this.i + n]; }
  at(str) { return this.s.startsWith(str, this.i); }
  rx(re) { return re.exec(this.s.slice(this.i)); }
  ws(nl = false) {
    for (;;) {
      const c = this.peek();
      if (c === ' ' || c === '\t' || c === '\u00a0' || (nl && c === '\n')) this.i++;
      else if (c === '`' && this.peek(1) === '\n') this.i += 2;
      else if (c === '#') { while (this.i < this.s.length && this.peek() !== '\n') this.i++; }
      else if (this.at('<#')) { const e = this.s.indexOf('#>', this.i); if (e < 0) { this.i = this.s.length; this.fail('The comment is missing its closing #>.'); } this.i = e + 2; }
      else return;
    }
  }
  expect(c) { if (!this.at(c)) this.fail(`Missing closing '${c}' in expression.`); this.i += c.length; }
  program() { const b = this.stmts(null); if (this.i < this.s.length) this.fail(`Unexpected token '${this.peek()}' in expression or statement.`); return b; }
  stmts(end) {
    const out = [];
    for (;;) {
      this.ws(true);
      while (this.peek() === ';') { this.i++; this.ws(true); }
      if (this.i >= this.s.length) { if (end) this.fail(`Missing closing '${end}' in statement block.`); return out; }
      if (end && this.peek() === end) return out;
      const start = this.i;
      out.push(this.stmt());
      this.ws();
      const c = this.peek();
      if (this.i < this.s.length && c !== '\n' && c !== ';' && c !== end && !/[}]/.test(this.s[this.i - 1])) this.fail(`Unexpected token '${this.s.slice(this.i).split(/\s/)[0]}' in expression or statement.`);
      if (this.i === start) this.fail(`Unexpected token '${c}'.`);
    }
  }
  block() { this.ws(true); if (this.peek() !== '{') this.fail("Missing statement block '{'."); this.i++; const b = this.stmts('}'); this.i++; return b; }
  kw(w) { const m = this.rx(new RegExp(`^${w}(?![\\w-])`, 'i')); if (m) { this.i += m[0].length; return true; } return false; }
  paren() { this.ws(true); if (this.peek() !== '(') this.fail("Missing '('."); this.i++; this.ws(true); const p = this.pipeline(); this.ws(true); this.expect(')'); return p; }
  stmt() {
    const st = this.i;
    if (this.kw('if')) {
      const clauses = [[this.paren(), this.block()]]; let els = null;
      for (;;) {
        const save = this.i; this.ws(true);
        if (this.kw('elseif')) clauses.push([this.paren(), this.block()]);
        else if (this.kw('else')) { els = this.block(); break; }
        else { this.i = save; break; }
      }
      return { k: 'if', clauses, els };
    }
    if (this.kw('foreach')) {
      this.ws();
      if (this.peek() === '(') {
        this.i++; this.ws(); const v = this.variable(); this.ws();
        if (!this.kw('in')) this.fail("Missing 'in' after variable in foreach loop.");
        this.ws(); const e = this.pipeline(); this.ws(true); this.expect(')');
        return { k: 'foreach', v, e, body: this.block() };
      }
      this.i = st;
    }
    if (this.kw('for')) {
      this.ws(); if (this.peek() !== '(') this.fail("Missing '(' after 'for'."); this.i++;
      const part = end => { this.ws(true); const s = this.peek() === end ? null : this.stmt(); this.ws(true); this.expect(end); return s; };
      const a = part(';'), c = part(';'), s = part(')');
      return { k: 'for', a, c, s, body: this.block() };
    }
    if (this.kw('while')) return { k: 'while', c: this.paren(), body: this.block() };
    if (this.kw('do')) {
      const body = this.block(); this.ws(true); const until = this.kw('until');
      if (!until && !this.kw('while')) this.fail("Missing while or until keyword in do loop.");
      return { k: 'do', body, until, c: this.paren() };
    }
    if (this.kw('switch')) {
      const e = this.paren(); this.ws(true); if (this.peek() !== '{') this.fail("Missing '{' in switch statement."); this.i++;
      const cases = [];
      for (;;) {
        this.ws(true); while (this.peek() === ';') { this.i++; this.ws(true); }
        if (this.peek() === '}') { this.i++; break; }
        if (this.i >= this.s.length) this.fail("Missing closing '}' in switch statement.");
        const c = this.kw('default') ? 'default' : this.arg();
        cases.push([c, this.block()]);
      }
      return { k: 'switch', e, cases };
    }
    if (this.kw('try')) {
      const body = this.block(); let c = null, f = null; let save = this.i; this.ws(true);
      if (this.kw('catch')) { this.ws(true); while (this.peek() === '[') { this.i = this.s.indexOf(']', this.i) + 1; this.ws(true); } c = this.block(); save = this.i; this.ws(true); }
      if (this.kw('finally')) f = this.block(); else this.i = save;
      if (!c && !f) this.fail('The Try statement is missing its Catch or Finally block.');
      return { k: 'try', body, c, f };
    }
    if (this.kw('function')) {
      this.ws(); const m = this.rx(/^[\w-]+/); if (!m) this.fail("Missing name after function keyword."); this.i += m[0].length;
      this.ws(true); let params = null; if (this.peek() === '(') params = this.params();
      this.ws(true); if (this.peek() !== '{') this.fail("Missing function body.");
      const from = this.i; const sb = this.scriptblock(); if (params) sb.params = params;
      return { k: 'function', name: m[0], sb, src: this.s.slice(from + 1, this.i - 1) };
    }
    for (const w of ['return', 'throw']) if (this.kw(w)) { this.ws(); return { k: w, e: this.eos() ? null : this.stmt() }; }
    for (const w of ['break', 'continue']) if (this.kw(w)) return { k: w };
    if (/[$[]/.test(this.peek())) {
      const save = this.i;
      try {
        const t = this.postfix(); this.ws();
        const m = this.rx(/^(\+=|-=|\*=|\/=|=)(?!=)/);
        if (m && ['var', 'prop', 'index', 'cast'].includes(t.k)) { this.i += m[0].length; this.ws(true); return { k: 'assign', t, op: m[1], e: this.stmt() }; }
      } catch (e) { if (!(e instanceof ParseError)) throw e; }
      this.i = save;
    }
    return this.pipeline();
  }
  eos() { const c = this.peek(); return c === undefined || '\n;})|'.includes(c); }
  pipeline() {
    let left = this.pipe();
    for (;;) {
      this.ws();
      if (this.at('&&') || this.at('||')) { const op = this.s.substr(this.i, 2); this.i += 2; this.ws(true); left = { k: 'chain', op, a: left, b: this.pipe() }; }
      else return left;
    }
  }
  pipe() {
    const els = [];
    for (;;) {
      els.push(this.element()); this.ws();
      if (this.peek() === '|' && this.peek(1) !== '|') { this.i++; this.ws(true); if (this.i >= this.s.length) this.fail('An empty pipe element is not allowed.'); continue; }
      // PowerShell 7 lets a pipeline continue on a new line that starts with |
      const m = this.rx(/^\s*\n\s*\|(?!\|)/); if (m) { this.i += m[0].length; this.ws(true); continue; }
      break;
    }
    return els.length === 1 && els[0].k !== 'cmd' && !els[0].redir ? els[0] : { k: 'pipe', els };
  }
  redirs(node) {
    this.ws();
    const m = this.rx(/^([12*]?)(>>|>)(&1)?/); if (!m) return false;
    this.i += m[0].length; this.ws();
    (node.redir ||= []).push({ from: m[1] || '1', op: m[2], to: m[3] ? null : this.arg() });
    return true;
  }
  element() {
    const c = this.peek();
    if (c === '&' || (c === '.' && /[\s]/.test(this.peek(1) || ''))) { this.i++; this.ws(); const n = this.arg(); return this.command(n, c === '.'); }
    if (c === undefined) this.fail('An expression was expected.');
    if (/[$([\]'"@{\d!+,]/.test(c) || (c === '-' && !/^--/.test(this.s.slice(this.i)))) {
      const e = this.expr(); const w = { k: 'exprel', e };
      while (this.redirs(w)); return w.redir ? w : e;
    }
    const m = this.rx(/^[^\s|;(){}'"&,<>]+/); if (!m) this.fail(`Unexpected token '${c}' in expression or statement.`);
    this.i += m[0].length;
    return this.command({ k: 'lit', v: m[0] }, false);
  }
  command(name, dot) {
    const node = { k: 'cmd', name, args: [], dot };
    for (;;) {
      this.ws(); if (this.eos() || this.at('&&')) break;
      if (this.redirs(node)) continue;
      if (this.peek() === '&') this.fail("The ampersand (&) character is reserved. Wrap it in quotation marks to pass it as part of a string.");
      const m = this.rx(/^-([A-Za-z?][\w-]*)(:?)/);
      if (m) {
        this.i += m[0].length;
        const a = { p: m[1] }; if (m[2]) { this.ws(); a.v = this.arg(); }
        node.args.push(a);
      } else if (this.peek() === '@' && /[A-Za-z_]/.test(this.peek(1) || '')) { const v = this.rx(/^@(\w+)/); this.i += v[0].length; node.args.push({ splat: v[1] }); }
      else node.args.push({ v: this.arg() });
    }
    return node;
  }
  arg() { // argument mode, commas make arrays
    const items = [this.arg1()];
    for (;;) { const save = this.i; this.ws(); if (this.peek() === ',') { this.i++; this.ws(true); items.push(this.arg1()); } else { this.i = save; break; } }
    return items.length === 1 ? items[0] : { k: 'array', items };
  }
  arg1() {
    const c = this.peek(), st = this.i;
    if (c === undefined) this.fail('Missing argument.');
    if (/[$('"@{]/.test(c)) {
      const e = this.postfix(); const n = this.peek();
      if (n === undefined || /[\s|;,(){}<>]/.test(n) || c !== '$') return e;
      this.i = st;
    }
    const parts = []; let raw = '';
    while (this.i < this.s.length && !/[\s|;,(){}<>&"']/.test(this.peek())) {
      if (this.peek() === '$' && /[\w{(]/.test(this.peek(1) || '')) { if (raw) parts.push(raw); raw = ''; parts.push(this.strVar()); }
      else if (this.peek() === '`') { raw += this.peek(1) ?? ''; this.i += 2; }
      else { raw += this.peek(); this.i++; }
    }
    if (raw) parts.push(raw);
    // --name="value" for native programs
    if (/["']/.test(this.peek() || '') && raw) { const q = this.primary(); parts.push(q.k === 'lit' ? q.v : q); }
    if (!parts.length) this.fail(`Unexpected token '${this.peek()}'.`);
    if (parts.length === 1 && typeof parts[0] === 'string') {
      const m = NUM.exec(parts[0]);
      if (m && m[0].length === parts[0].length) return { k: 'lit', v: numVal(m), raw: parts[0] };
      if (/^-\d+(\.\d+)?$/.test(parts[0])) return { k: 'lit', v: Number(parts[0]), raw: parts[0] };
      return { k: 'lit', v: parts[0], bare: true };
    }
    return { k: 'interp', parts };
  }
  // ---- expressions
  op(list) { this.ws(); const m = this.rx(/^-([ci]?)([a-z]+)(?![\w-])/i); if (!m) return null; let o = m[2].toLowerCase(), cs = m[1].toLowerCase(); if (!list.includes(o)) { o = (cs + o); cs = ''; if (!list.includes(o)) return null; } this.i += m[0].length; this.ws(true); return { o, cs: cs === 'c' }; }
  bin(next, get) { let l = next(); for (;;) { const o = get(); if (!o) return l; l = { k: 'bin', o: o.o || o, cs: o.cs, l, r: next() }; } }
  sym(re) { this.ws(); const m = this.rx(re); if (!m) return null; this.i += m[0].length; this.ws(true); return m[0]; }
  expr(nc = false) {
    const range = () => this.bin(() => this.comma(nc), () => this.sym(/^\.\.(?!\.)/));
    const fmt = () => this.bin(range, () => this.op(['f']));
    const mul = () => this.bin(fmt, () => this.sym(/^[*/%](?!=)/));
    const add = () => this.bin(mul, () => this.sym(/^(\+(?![+=])|-(?![-=a-z]))/i));
    const cmp = () => this.bin(add, () => this.op(OPS.cmp));
    return this.bin(cmp, () => this.op(OPS.logic));
  }
  comma(nc) {
    if (nc) return this.unary();
    if (this.peek() === ',') { this.i++; this.ws(); return { k: 'array', items: [this.unary()] }; }
    const items = [this.unary()];
    for (;;) { const s = this.i; this.ws(); if (this.peek() === ',') { this.i++; this.ws(true); items.push(this.unary()); } else { this.i = s; break; } }
    return items.length === 1 ? items[0] : { k: 'array', items };
  }
  unary() {
    this.ws();
    const m = this.rx(/^(-not|-join|-split|-bnot|!|\+\+|--|-|\+)(?=[^\w]|(?<=[!+-])\w)/i);
    if (m && !(m[0] === '-' && /[a-z]/i.test(this.peek(1)))) { this.i += m[0].length; this.ws(); return { k: 'un', o: m[0].toLowerCase(), e: this.unary() }; }
    return this.postfix();
  }
  postfix() {
    let e = this.primary();
    if (e.k === 'type') {
      if (this.at('::')) {
        this.i += 2; const m = this.rx(/^\w+/); if (!m) this.fail('Missing member name after ::'); this.i += m[0].length;
        e = this.peek() === '(' ? { k: 'static', t: e.name, m: m[0], args: this.args() } : { k: 'static', t: e.name, m: m[0] };
      } else { const save = this.i; this.ws(); if (!this.eos() && !/^(,|=(?!=)|-[a-z])/i.test(this.s.slice(this.i))) return { k: 'cast', t: e.name, e: this.unary() }; this.i = save; }
    }
    for (;;) {
      const c = this.peek();
      if (c === '.' && /[A-Za-z_$"'(]/.test(this.peek(1) || '')) {
        this.i++; const m = this.rx(/^\w+/); let name;
        if (m) { this.i += m[0].length; name = { k: 'lit', v: m[0] }; } else name = this.primary();
        e = this.peek() === '(' ? { k: 'call', o: e, name, args: this.args() } : { k: 'prop', o: e, name };
      } else if (c === '[') { this.i++; this.ws(true); const ix = this.expr(); this.ws(true); this.expect(']'); e = { k: 'index', o: e, ix }; }
      else if (this.at('++') || this.at('--')) { const o = this.s.substr(this.i, 2); this.i += 2; e = { k: 'post', o, e }; }
      else return e;
    }
  }
  args() { this.i++; const a = []; this.ws(true); while (this.peek() !== ')') { if (this.i >= this.s.length) this.fail("Missing ')' in method call."); a.push(this.expr(true)); this.ws(true); if (this.peek() === ',') { this.i++; this.ws(true); } else if (this.peek() !== ')') this.fail("Missing ')' in method call."); } this.i++; return a; }
  variable() {
    let m = this.rx(/^\$\{([^}]+)\}/) || this.rx(/^\$((?:(?:env|script|global|local|using):)?\w+|[?$^])/i);
    if (!m) this.fail('Invalid variable reference.');
    this.i += m[0].length; return { k: 'var', name: m[1].replace(/^(script|global|local|using):/i, '') , global: /^(script|global):/i.test(m[1]) };
  }
  strVar() { if (this.at('$(')) { this.i += 2; const b = this.stmts(')'); this.i++; return { k: 'sub', b }; } return this.variable(); }
  interp(end) { // after the opening quote
    const parts = []; let t = '';
    const ESC = { n: '\n', t: '\t', r: '\r', 0: '\0', a: '', b: '\b' };
    for (;;) {
      if (this.i >= this.s.length) this.fail(`The string is missing the terminator: ${end.trim()}.`);
      if (end === '"' && this.at('""')) { t += '"'; this.i += 2; continue; }
      if (this.at(end)) { this.i += end.length; break; }
      const c = this.peek();
      if (c === '`') { const n = this.peek(1); t += ESC[n] ?? n; this.i += 2; }
      else if (c === '$' && /[\w{(?]/.test(this.peek(1) || '')) { if (t) parts.push(t); t = ''; parts.push(this.strVar()); }
      else { t += c; this.i++; }
    }
    if (t || !parts.length) parts.push(t);
    return parts.length === 1 && typeof parts[0] === 'string' ? { k: 'lit', v: parts[0] } : { k: 'interp', parts };
  }
  primary() {
    const c = this.peek();
    if (this.at('@"') || this.at("@'")) {
      const q = this.peek(1); const nl = this.s.indexOf('\n', this.i); if (nl < 0) { this.i = this.s.length; this.fail('The here-string is missing its terminator.'); }
      this.i = nl + 1;
      if (q === '"') return this.interp('\n"@');
      const e = this.s.indexOf("\n'@", this.i - 1); if (e < 0) { this.i = this.s.length; this.fail("The here-string is missing its terminator: '@."); }
      const v = this.s.slice(this.i, e); this.i = e + 3; return { k: 'lit', v };
    }
    if (c === '"') { this.i++; return this.interp('"'); }
    if (c === "'") {
      this.i++; let t = '';
      for (;;) { if (this.i >= this.s.length) this.fail("The string is missing the terminator: '."); if (this.at("''")) { t += "'"; this.i += 2; } else if (this.peek() === "'") { this.i++; return { k: 'lit', v: t }; } else { t += this.peek(); this.i++; } }
    }
    if (this.at('$(')) return this.strVar();
    if (c === '$') return this.variable();
    if (this.at('@(')) { this.i += 2; const b = this.stmts(')'); this.i++; return { k: 'arr', b }; }
    if (this.at('@{')) {
      this.i += 2; const es = [];
      for (;;) {
        this.ws(true); while (this.peek() === ';') { this.i++; this.ws(true); }
        if (this.i >= this.s.length) this.fail("Missing closing '}' in hash literal.");
        if (this.peek() === '}') { this.i++; return { k: 'hash', es }; }
        const m = this.rx(/^[\w-]+/); let key; if (m) { this.i += m[0].length; key = { k: 'lit', v: NUM.test(m[0]) && /^\d+$/.test(m[0]) ? Number(m[0]) : m[0] }; } else key = this.postfix();
        this.ws(); if (this.peek() !== '=') this.fail("Missing '=' operator after key in hash literal."); this.i++; this.ws(true);
        es.push([key, this.stmt()]);
      }
    }
    if (c === '(') { this.i++; this.ws(true); const e = this.stmt(); this.ws(true); this.expect(')'); return { k: 'paren', e }; }
    if (c === '{') { const st = this.i; const sb = this.scriptblock(); return { k: 'sb', sb, src: this.s.slice(st + 1, this.i - 1) }; }
    if (c === '[') { const m = this.rx(/^\[([\w.]+(?:\[\])?)\]/); if (!m) this.fail('Missing type name after [.'); this.i += m[0].length; return { k: 'type', name: m[1].toLowerCase().replace(/^system\./, '') }; }
    const m = this.rx(NUM); if (m) { this.i += m[0].length; return { k: 'lit', v: numVal(m), raw: m[0] }; }
    this.fail(c === undefined ? 'An expression was expected.' : `Unexpected token '${c}' in expression or statement.`);
  }
  params() {
    this.ws(true); this.expect('('); const ps = [];
    for (;;) {
      this.ws(true); if (this.peek() === ')') { this.i++; return ps; }
      let type = null, mandatory = false, m;
      while (this.peek() === '[') {
        if ((m = this.rx(/^\[([\w.]+)\]/))) { type = m[1].toLowerCase(); this.i += m[0].length; }
        else { let d = 0; const st = this.i; do { const ch = this.peek(); if (ch === undefined) this.fail("Missing ']' in parameter attribute."); if (ch === '[') d++; if (ch === ']') d--; this.i++; } while (d); if (/mandatory/i.test(this.s.slice(st, this.i))) mandatory = true; }
        this.ws(true);
      }
      const v = this.variable(); this.ws(true); let def = null;
      if (this.peek() === '=') { this.i++; this.ws(true); def = this.expr(true); this.ws(true); }
      ps.push({ name: v.name, type, def, mandatory }); if (this.peek() === ',') this.i++;
      else if (this.peek() !== ')') this.fail("Missing ')' in function parameter list.");
    }
  }
  scriptblock() { // at '{'
    this.i++; this.ws(true); let params = null;
    while (this.rx(/^\[cmdletbinding[^\]]*\]/i)) { this.i = this.s.indexOf(']', this.i) + 1; this.ws(true); }
    if (this.rx(/^param\s*\(/i)) { this.i += 5; params = this.params(); }
    this.ws(true); let phases = null, m;
    while ((m = this.rx(/^(begin|process|end)\s*\{/i))) { this.i += m[1].length; (phases ||= {})[m[1].toLowerCase()] = this.block(); this.ws(true); }
    const body = this.stmts('}'); this.i++; return { params, body, phases };
  }
}

// ---------------------------------------------------------------- values
export const arr = v => v === null || v === undefined ? [] : Array.isArray(v) ? v : [v];
export const unwrap = a => a.length === 0 ? null : a.length === 1 ? a[0] : a;
export function truthy(v) { if (Array.isArray(v)) return v.length === 0 ? false : v.length === 1 ? truthy(v[0]) : true; return !(v === null || v === undefined || v === false || v === 0 || v === ''); }
const p2 = n => String(n).padStart(2, '0');
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function fmtDate(d, f = 'MM/dd/yyyy HH:mm:ss') {
  const one = { d: 'M/d/yyyy', D: 'dddd, MMMM d, yyyy', t: 'h:mm tt', g: 'M/d/yyyy h:mm tt', G: 'M/d/yyyy h:mm:ss tt', s: 'yyyy-MM-ddTHH:mm:ss', o: 'yyyy-MM-ddTHH:mm:ss.fff' }; f = one[f] || f;
  const h12 = d.getHours() % 12 || 12;
  return f.replace(/yyyy|yy|MMMM|MMM|MM|M|dddd|ddd|dd|d|HH|H|hh|h|mm|m|ss|s|fff|tt/g, t => ({ yyyy: d.getFullYear(), yy: p2(d.getFullYear() % 100), MMMM: MONTHS[d.getMonth()], MMM: MONTHS[d.getMonth()].slice(0, 3), MM: p2(d.getMonth() + 1), M: d.getMonth() + 1, dddd: DAYS[d.getDay()], ddd: DAYS[d.getDay()].slice(0, 3), dd: p2(d.getDate()), d: d.getDate(), HH: p2(d.getHours()), H: d.getHours(), hh: p2(h12), h: h12, mm: p2(d.getMinutes()), m: d.getMinutes(), ss: p2(d.getSeconds()), s: d.getSeconds(), fff: String(d.getMilliseconds()).padStart(3, '0'), tt: d.getHours() < 12 ? 'AM' : 'PM' })[t]);
}
export function toStr(v) {
  if (v === null || v === undefined) return '';
  if (v === true) return 'True'; if (v === false) return 'False';
  if (typeof v === 'number') return String(Number(v.toPrecision(15)));
  if (Array.isArray(v)) return v.map(toStr).join(' ');
  if (v instanceof Date) return fmtDate(v);
  if (v instanceof Hash) return 'System.Collections.Hashtable';
  if (v instanceof ScriptBlock) return v.src;
  if (v instanceof TypeRef) return v.name;
  if (v instanceof PSObj) { if (v.meta.str !== undefined) return typeof v.meta.str === 'function' ? v.meta.str() : v.meta.str; return '@{' + Object.entries(v.props).map(([k, x]) => `${k}=${toStr(x)}`).join('; ') + '}'; }
  return String(v);
}
export function toNum(v) {
  if (typeof v === 'number') return v; if (v === null || v === undefined || v === '') return 0; if (typeof v === 'boolean') return +v; if (v instanceof Date) return +v;
  const s = toStr(v).trim(), m = NUM.exec(s.replace(/^-/, '')); if (m && m[0].length === s.replace(/^-/, '').length) return numVal(m) * (s[0] === '-' ? -1 : 1);
  throw new PSError(`Cannot convert value "${toStr(v)}" to type "System.Int32". Error: "The input string '${toStr(v)}' was not in a correct format."`, 'InvalidArgument');
}
export function wild(p, cs = false) { return new RegExp('^' + toStr(p).replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '[\\s\\S]*').replace(/\?/g, '[\\s\\S]') + '$', cs ? '' : 'i'); }
export function rx(p, flags = 'i') { try { return new RegExp(toStr(p).replace(/^\(\?i\)/, '').replace(/\(\?<(\w+)>/g, '(?<$1>'), flags); } catch { throw new PSError(`The regular expression pattern ${toStr(p)} is not valid.`, 'InvalidOperation'); } }
const propKey = (o, n) => { if (n in o) return n; const l = n.toLowerCase(); for (const k of Object.keys(o)) if (k.toLowerCase() === l) return k; return undefined; };
export function hasProp(v, n) { return v instanceof PSObj ? propKey(v.props, n) !== undefined : v instanceof Hash ? v.has(n) : false; }
export function getProp(v, n) {
  if (v === null || v === undefined) return null; n = toStr(n); const l = n.toLowerCase();
  if (Array.isArray(v)) { if (l === 'count' || l === 'length') return v.length; return unwrap(v.map(x => getProp(x, n)).filter(x => x !== null && x !== undefined)); }
  if (v instanceof PSObj) { const k = propKey(v.props, n); if (k !== undefined) return v.props[k] ?? null; if (l === 'count' || l === 'length') return 1; return null; }
  if (v instanceof Hash) { if (v.has(n)) return v.get(n); if (l === 'keys') return [...v.map.keys()]; if (l === 'values') return [...v.map.values()]; if (l === 'count') return v.map.size; return null; }
  if (typeof v === 'string') { if (l === 'length') return v.length; }
  if (v instanceof Date) { const r = { year: v.getFullYear(), month: v.getMonth() + 1, day: v.getDate(), hour: v.getHours(), minute: v.getMinutes(), second: v.getSeconds(), dayofweek: DAYS[v.getDay()], dayofyear: Math.ceil((v - new Date(v.getFullYear(), 0, 1)) / 864e5), ticks: +v }[l]; if (l === 'date') { const d = new Date(v); d.setHours(0, 0, 0, 0); return d; } return r ?? null; }
  if (l === 'count') return 1;
  return null;
}
export function compare(a, b) {
  if (a === b) return 0; if (a === null || a === undefined) return -1; if (b === null || b === undefined) return 1;
  if (typeof a === 'number') { const n = typeof b === 'number' ? b : toNum(b); return a - n; }
  if (a instanceof Date) return a - (b instanceof Date ? b : new Date(toStr(b)));
  if (typeof a === 'boolean') return +a - +truthy(b);
  const x = toStr(a).toLowerCase(), y = toStr(b).toLowerCase(); return x < y ? -1 : x > y ? 1 : 0;
}
const eq = (a, b, cs) => (a === null || b === null) ? a === b : (cs && typeof a === 'string') ? a === toStr(b) : (typeof a === 'number' && typeof b === 'string' && isNaN(Number(b))) ? false : compare(a, b) === 0;
export function typeName(v) {
  if (v === null) return 'null'; if (typeof v === 'string') return 'System.String'; if (typeof v === 'boolean') return 'System.Boolean';
  if (typeof v === 'number') return Number.isInteger(v) ? (Math.abs(v) > 2147483647 ? 'System.Int64' : 'System.Int32') : 'System.Double';
  if (Array.isArray(v)) return 'System.Object[]'; if (v instanceof Date) return 'System.DateTime'; if (v instanceof Hash) return 'System.Collections.Hashtable'; if (v instanceof ScriptBlock) return 'System.Management.Automation.ScriptBlock';
  return v.type || 'System.Object';
}
export function fmtNum(n, f) {
  const m = /^([A-Za-z])(\d*)$/.exec(f || ''); if (!m) { const d = /\.([0#]+)/.exec(f || ''); const pad = /^(0+)/.exec(f || ''); if (d) return n.toFixed(d[1].length); if (pad) return String(Math.round(n)).padStart(pad[1].length, '0'); return toStr(n); }
  const d = m[2] === '' ? 2 : +m[2];
  switch (m[1].toUpperCase()) { case 'N': return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); case 'F': return n.toFixed(d); case 'P': return (n * 100).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) + '%'; case 'C': return '$' + n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); case 'D': return String(n).padStart(+m[2] || 0, '0'); case 'X': { const h = n.toString(16).padStart(+m[2] || 0, '0'); return m[1] === 'X' ? h.toUpperCase() : h; } }
  return toStr(n);
}
export const custom = h => new PSObj('System.Management.Automation.PSCustomObject', h instanceof Hash ? Object.fromEntries([...h.map].map(([k, v]) => [toStr(k), v])) : h);
const utf16 = s => { const o = []; for (const c of s) for (let i = 0; i < c.length; i++) { const x = c.charCodeAt(i); o.push(x & 255, x >> 8); } return o; };

// ---------------------------------------------------------------- evaluator
class Scope { constructor(parent) { this.vars = new Map(); this.parent = parent; } find(n) { for (let s = this; s; s = s.parent) if (s.vars.has(n)) return s; return null; } }

export class Shell {
  constructor(world, commands) {
    this.w = world; this.cmds = commands; this.global = new Scope(null); this.funcs = new Map(); this.aliases = new Map(commands.aliases);
    this.history = []; this.errors = []; this.ok = true; this.exit = 0; this.width = 90; this.reset();
    this.global.vars.set('home', 'C:\\Users\\learner').set('pshome', 'C:\\Program Files\\PowerShell\\7').set('erroractionpreference', 'Continue').set('host', new PSObj('Host', { Name: 'ConsoleHost', Version: '7.5.4' })).set('profile', 'C:\\Users\\learner\\Documents\\PowerShell\\Microsoft.PowerShell_profile.ps1')
      .set('psversiontable', new Hash([['PSVersion', '7.5.4'], ['PSEdition', 'Core'], ['OS', 'Microsoft Windows 10.0.26200'], ['Platform', 'Win32NT']]));
  }
  reset() { this.lines = []; this.wide = []; this.ran = []; this.steps = 0; this.objs = []; }
  print(text, cls = '') { for (const l of String(text).split('\n')) this.lines.push({ t: l, c: cls }); this.wide.push({ t: String(text), c: cls }); }
  // Run one submitted line/script. Returns everything a lesson check could want to look at.
  run(src) {
    this.reset(); const errs = this.errors.length; let ast;
    this.history.push(src);
    try { ast = parse(src); } catch (e) { if (!(e instanceof ParseError)) throw e; this.print('ParserError: ' + e.message, 'err'); this.errors.unshift(e); return this.result(src, 1); }
    try {
      for (const s of ast) { const out = []; this.exec(s, this.global, out); this.objs.push(...out); this.show(out); }
    } catch (e) {
      if (e instanceof PSError) this.report(e);
      else if (e instanceof RangeError) this.print('The script failed due to call depth overflow.', 'err');
      else if (!(e instanceof Signal)) throw e;
    }
    return this.result(src, this.errors.length - errs);
  }
  result(line, errs) { const L = this.lines; return { line, lines: L, text: this.wide.map(x => x.t).join('\n'), ran: this.ran, errs, objs: this.objs, w: this.w, sh: this }; }
  // Task checks read c.text, rendered without the truncation a narrow screen causes.
  show(out) { if (!out.length) return; this.print(this.cmds.format(out, this)); const w = this.width; this.width = 400; this.wide.at(-1).t = this.cmds.format(out, this); this.width = w; }
  report(e) { this.ok = false; this.errors.unshift(e); this.print((e.cmd ? e.cmd + ': ' : '') + e.message, 'err'); }
  tick() { if (++this.steps > 200000) throw new PSError('Stopped: this simulator halts scripts after 200,000 steps (infinite loop?).'); }

  getVar(n, scope) {
    const l = n.toLowerCase();
    if (l === 'null') return null; if (l === 'true') return true; if (l === 'false') return false;
    if (l === 'pwd') return new PSObj('System.Management.Automation.PathInfo', { Path: this.w.cwd }, { str: this.w.cwd });
    if (l === '?') return this.ok; if (l === 'error') return this.errors.map(e => this.errRecord(e)); if (l === 'lastexitcode') return this.exit; if (l === 'pid') return 7412;
    if (l.startsWith('env:')) return this.w.env.get(l.slice(4)) ?? null;
    const s = scope.find(l); return s ? s.vars.get(l) : null;
  }
  setVar(n, v, scope) { const l = n.toLowerCase(); if (['true', 'false', 'null', 'pid', 'home', 'host', 'pwd'].includes(l)) throw new PSError(`Cannot overwrite variable ${n} because it is read-only or constant.`, 'WriteError'); if (l.startsWith('env:')) this.w.env.set(l.slice(4), toStr(v), n.slice(4)); else scope.vars.set(l, v); }
  errRecord(e) { return new PSObj('System.Management.Automation.ErrorRecord', { Exception: new PSObj('System.Exception', { Message: e.message }, { str: e.message }), FullyQualifiedErrorId: e.id || 'Error', InvocationInfo: e.cmd || '' }, { str: e.message }); }

  body(stmts, scope, out) { for (const s of stmts) this.exec(s, scope, out); }
  loop(fn) { try { fn(); } catch (e) { if (e instanceof Signal && e.kind === 'continue') return true; if (e instanceof Signal && e.kind === 'break') return false; throw e; } return true; }
  exec(n, sc, out) {
    this.tick();
    switch (n.k) {
      case 'if': for (const [c, b] of n.clauses) if (truthy(this.val(c, sc))) return this.body(b, sc, out); if (n.els) this.body(n.els, sc, out); return;
      case 'foreach': for (const x of arr(this.val(n.e, sc))) { sc.vars.set(n.v.name.toLowerCase(), x); if (!this.loop(() => this.body(n.body, sc, out))) break; } return;
      case 'for': if (n.a) this.exec(n.a, sc, []); while (!n.c || truthy(this.val(n.c, sc))) { this.tick(); if (!this.loop(() => this.body(n.body, sc, out))) break; if (n.s) this.exec(n.s, sc, []); } return;
      case 'while': while (truthy(this.val(n.c, sc))) { this.tick(); if (!this.loop(() => this.body(n.body, sc, out))) break; } return;
      case 'do': do { this.tick(); if (!this.loop(() => this.body(n.body, sc, out))) break; } while (truthy(this.val(n.c, sc)) !== n.until); return;
      case 'switch': this.loop(() => { for (const x of arr(this.val(n.e, sc))) { let hit = false; for (const [c, b] of n.cases) { if (c === 'default') { if (!hit) this.withItem(x, sc, () => this.body(b, sc, out)); continue; } const v = c.k === 'sb' ? null : this.val(c, sc); if (c.k === 'sb' ? this.withItem(x, sc, () => truthy(this.val({ k: 'sub', b: c.sb.body }, sc))) : eq(x, v)) { hit = true; this.withItem(x, sc, () => this.body(b, sc, out)); } } } }); return;
      case 'try': try { this.body(n.body, sc, out); } catch (e) { if (!(e instanceof PSError) || !n.c) throw e; this.errors.unshift(e); this.withItem(this.errRecord(e), sc, () => this.body(n.c, sc, out)); } finally { if (n.f) this.body(n.f, sc, out); } return;
      case 'function': { const sb = new ScriptBlock(n.sb, n.src); this.funcs.set(n.name.toLowerCase(), { name: n.name, sb }); return; }
      case 'return': if (n.e) this.exec(n.e, sc, out); throw new Signal('return');
      case 'throw': throw new PSError(n.e ? toStr(this.val(n.e, sc)) : 'ScriptHalted', 'Exception');
      case 'break': case 'continue': throw new Signal(n.k);
      case 'assign': return this.assign(n, sc);
      case 'pipe': return void out.push(...this.pipe(n, sc));
      case 'chain': { this.exec(n.a, sc, out); if (n.op === '&&' ? this.ok : !this.ok) this.exec(n.b, sc, out); return; }
      case 'post': this.val(n, sc); return;
      case 'un': if (n.o === '++' || n.o === '--') { this.val(n, sc); return; }
    }
    this.ok = true; const v = this.val(n, sc); if (Array.isArray(v)) out.push(...v); else if (v !== null && v !== undefined) out.push(v);
  }
  withItem(x, sc, fn) { const had = sc.vars.has('_'), old = sc.vars.get('_'); sc.vars.set('_', x); try { return fn(); } finally { if (had) sc.vars.set('_', old); else sc.vars.delete('_'); } }
  assign(n, sc) {
    let v = this.val(n.e, sc), t = n.t;
    if (n.op !== '=') { const cur = this.val(t, sc); v = this.binop(n.op[0], cur, v, sc); }
    if (t.k === 'cast') { v = this.cast(t.t, v); t = t.e; }
    this.store(t, v, sc);
  }
  store(t, v, sc) {
    if (t.k === 'var') return this.setVar(t.name, v, t.global ? this.global : sc);
    if (t.k === 'prop') { const o = this.val(t.o, sc), n = toStr(this.val(t.name, sc)); if (o instanceof Hash) return o.set(n, v); if (o instanceof PSObj) { const k = propKey(o.props, n); if (!k) throw new PSError(`The property '${n}' cannot be found on this object. Verify that the property exists and can be set.`, 'InvalidOperation'); o.props[k] = v; return; } throw new PSError(`The property '${n}' cannot be found on this object.`, 'InvalidOperation'); }
    if (t.k === 'index') { const o = this.val(t.o, sc), ix = this.val(t.ix, sc); if (o instanceof Hash) return o.set(ix, v); if (Array.isArray(o)) { const i = ix < 0 ? o.length + ix : ix; if (i >= o.length) throw new PSError('Index was outside the bounds of the array.', 'OperationStopped'); o[i] = v; return; } }
    throw new PSError('The assignment expression is not valid.');
  }
  val(n, sc) {
    this.tick();
    switch (n.k) {
      case 'lit': return n.v;
      case 'interp': return n.parts.map(p => typeof p === 'string' ? p : toStr(this.val(p, sc))).join('');
      case 'var': return this.getVar(n.name, sc) ?? null;
      case 'paren': { const o = []; if (n.e.k === 'assign') { this.exec(n.e, sc, o); return this.val(n.e.t, sc); } this.exec(n.e, sc, o); return unwrap(o); }
      case 'sub': { const o = []; this.body(n.b, sc, o); return unwrap(o); }
      case 'arr': { const o = []; this.body(n.b, sc, o); return o; }
      case 'array': return n.items.map(x => this.val(x, sc));
      case 'hash': { const h = new Hash(); for (const [k, v] of n.es) h.set(this.val(k, sc), this.val(v, sc)); return h; }
      case 'sb': return new ScriptBlock(n.sb, n.src);
      case 'type': return new TypeRef(n.name);
      case 'exprel': return this.val(n.e, sc);
      case 'prop': return getProp(this.val(n.o, sc), this.val(n.name, sc));
      case 'index': return this.index(this.val(n.o, sc), this.val(n.ix, sc));
      case 'call': return this.method(this.val(n.o, sc), toStr(this.val(n.name, sc)), n.args.map(a => this.val(a, sc)));
      case 'static': return this.static(n.t, n.m.toLowerCase(), n.args?.map(a => this.val(a, sc)));
      case 'cast': return this.cast(n.t, this.val(n.e, sc));
      case 'post': { const v = toNum(this.val(n.e, sc)); this.store(n.e, v + (n.o === '++' ? 1 : -1), sc); return v; }
      case 'un': {
        const v = this.val(n.e, sc);
        switch (n.o) { case '-not': case '!': return !truthy(v); case '-': return -toNum(v); case '+': return toNum(v); case '-join': return arr(v).map(toStr).join(''); case '-split': return toStr(v).trim().split(/\s+/); case '-bnot': return ~v; case '++': case '--': { const x = toNum(v) + (n.o === '++' ? 1 : -1); this.store(n.e, x, sc); return x; } } break;
      }
      case 'bin': {
        if (n.o === 'and') return truthy(this.val(n.l, sc)) && truthy(this.val(n.r, sc));
        if (n.o === 'or') return truthy(this.val(n.l, sc)) || truthy(this.val(n.r, sc));
        return this.binop(n.o, this.val(n.l, sc), this.val(n.r, sc), sc, n.cs);
      }
      default: { const o = []; this.exec(n, sc, o); return unwrap(o); }
    }
  }
  index(o, ix) {
    if (o === null) throw new PSError('Cannot index into a null array.', 'InvalidOperation');
    if (Array.isArray(ix)) return ix.map(i => this.index(o, i)).filter(x => x !== null);
    if (o instanceof Hash) return o.get(ix);
    if (Array.isArray(o) || typeof o === 'string') { const i = toNum(ix); return o[i < 0 ? o.length + i : i] ?? null; }
    if (o instanceof PSObj && typeof ix === 'string') return getProp(o, ix);
    return toNum(ix) === 0 || toNum(ix) === -1 ? o : null;
  }
  binop(o, a, b, sc, cs) {
    const filt = f => Array.isArray(a) ? a.filter(f) : f(a);
    switch (o) {
      case '+': if (Array.isArray(a)) return [...a, ...(Array.isArray(b) ? b : [b])]; if (a === null) return b; if (typeof a === 'string') return a + toStr(b); if (a instanceof Hash && b instanceof Hash) return new Hash([...a.map, ...b.map]); return toNum(a) + toNum(b);
      case '-': if (a instanceof Date) return b instanceof Date ? this.span((a - b) / 1000) : new Date(a - (hasProp(b, 'TotalSeconds') ? getProp(b, 'TotalSeconds') * 1000 : 0)); return toNum(a) - toNum(b);
      case '*': if (typeof a === 'string') return a.repeat(Math.min(10000, toNum(b))); if (Array.isArray(a)) return Array.from({ length: Math.min(1000, toNum(b)) }, () => a).flat(); return toNum(a) * toNum(b);
      case '/': if (toNum(b) === 0) throw new PSError('Attempted to divide by zero.', 'RuntimeException'); return toNum(a) / toNum(b);
      case '%': return toNum(a) % toNum(b);
      case '..': { let x = typeof a === 'string' && isNaN(a) ? a.charCodeAt(0) : toNum(a), y = typeof b === 'string' && isNaN(b) ? b.charCodeAt(0) : toNum(b); if (Math.abs(y - x) > 50000) throw new PSError('Range too large for the simulator.'); const r = []; const s = x <= y ? 1 : -1; for (let i = x; s > 0 ? i <= y : i >= y; i += s) r.push(typeof a === 'string' && isNaN(a) ? String.fromCharCode(i) : i); return r; }
      case 'f': { const v = Array.isArray(b) ? b : [b]; return toStr(a).replace(/\{(\d+)(?:,(-?\d+))?(?::([^}]+))?\}/g, (_, i, w, f) => { const x = v[+i]; let s = f ? (x instanceof Date ? fmtDate(x, f) : typeof x === 'number' ? fmtNum(x, f) : toStr(x)) : toStr(x); return w ? (+w < 0 ? s.padEnd(-w) : s.padStart(+w)) : s; }); }
      case 'eq': return filt(x => eq(x, b, cs)); case 'ne': return filt(x => !eq(x, b, cs));
      case 'gt': return filt(x => compare(x, b) > 0); case 'ge': return filt(x => compare(x, b) >= 0); case 'lt': return filt(x => compare(x, b) < 0); case 'le': return filt(x => compare(x, b) <= 0);
      case 'like': { const r = wild(b, cs); return filt(x => r.test(toStr(x))); } case 'notlike': { const r = wild(b, cs); return filt(x => !r.test(toStr(x))); }
      case 'match': { const r = rx(b, cs ? '' : 'i'); if (Array.isArray(a)) return a.filter(x => r.test(toStr(x))); const m = r.exec(toStr(a)); if (m) this.global.vars.set('matches', new Hash([...m.map((x, i) => [i, x ?? null]), ...Object.entries(m.groups || {})])); return !!m; }
      case 'notmatch': { const r = rx(b, cs ? '' : 'i'); return filt(x => !r.test(toStr(x))); }
      case 'contains': return arr(a).some(x => eq(x, b, cs)); case 'notcontains': return !arr(a).some(x => eq(x, b, cs));
      case 'in': return arr(b).some(x => eq(x, a, cs)); case 'notin': return !arr(b).some(x => eq(x, a, cs));
      case 'replace': { const [p, r = ''] = arr(b); const re = rx(p, cs ? 'g' : 'gi'); const f = x => toStr(x).replace(re, toStr(r)); return Array.isArray(a) ? a.map(f) : f(a); }
      case 'split': { const [p, max] = arr(b); const re = rx(p); return arr(a).flatMap(x => { let r = toStr(x).split(re); if (max && r.length > max) { const s = toStr(x); let pos = 0, out = []; while (out.length < max - 1) { const m = re.exec(s.slice(pos)); if (!m) break; out.push(s.slice(pos, pos + m.index)); pos += m.index + m[0].length; } out.push(s.slice(pos)); r = out; } return r; }); }
      case 'join': return arr(a).map(toStr).join(toStr(b));
      case 'is': case 'isnot': { const t = (b instanceof TypeRef ? b.name : toStr(b)).toLowerCase(); const al = { int: 'int32', string: 'string', bool: 'boolean', datetime: 'datetime', array: 'object[]', hashtable: 'collections.hashtable', double: 'double', long: 'int64' }; const r = typeName(a).toLowerCase().replace(/^system\./, '') === (al[t] || t); return o === 'is' ? r : !r; }
      case 'as': try { return this.cast(b.name || toStr(b), a); } catch { return null; }
      case 'band': return toNum(a) & toNum(b); case 'bor': return toNum(a) | toNum(b); case 'bxor': return toNum(a) ^ toNum(b); case 'xor': return truthy(a) !== truthy(b);
    }
    throw new PSError(`Operator ${o} is not supported in the simulator.`);
  }
  span(s) { return new PSObj('System.TimeSpan', { Days: Math.trunc(s / 86400), Hours: Math.trunc(s / 3600) % 24, Minutes: Math.trunc(s / 60) % 60, Seconds: Math.trunc(s) % 60, TotalDays: s / 86400, TotalHours: s / 3600, TotalMinutes: s / 60, TotalSeconds: s }, { str: `${Math.trunc(s / 86400) ? Math.trunc(s / 86400) + '.' : ''}${p2(Math.trunc(s / 3600) % 24)}:${p2(Math.trunc(s / 60) % 60)}:${p2(Math.trunc(s) % 60)}` }); }
  cast(t, v) {
    if (t.endsWith('[]')) return arr(typeof v === 'string' && t === 'char[]' ? [...v] : v).map(x => t === 'char[]' ? x : this.cast(t.slice(0, -2), x));
    switch (t) {
      case 'int': case 'int32': case 'long': case 'int64': case 'uint32': case 'byte': { if (v && typeof v === 'object' && v.isChar) v = v.toString().charCodeAt(0); if (typeof v === 'string' && v.length === 1 && !/\d/.test(v)) return v.charCodeAt(0); const n = toNum(v), f = Math.floor(n), d = n - f; return d === .5 ? (f % 2 ? f + 1 : f) : Math.round(n); }
      case 'double': case 'float': case 'single': case 'decimal': return toNum(v);
      case 'string': return toStr(v); case 'bool': case 'boolean': case 'switch': return truthy(v);
      case 'char': return typeof v === 'number' ? String.fromCharCode(v) : toStr(v)[0];
      case 'array': return arr(v); case 'pscustomobject': case 'psobject': return v instanceof Hash ? custom(v) : v; case 'ordered': case 'hashtable': return v; case 'void': return null; case 'object': return v;
      case 'datetime': { if (v instanceof Date) return v; const s = toStr(v), d = new Date(/^\d{4}-\d\d-\d\d$/.test(s) ? s + 'T00:00:00' : s); if (isNaN(d)) throw new PSError(`Cannot convert value "${s}" to type "System.DateTime".`, 'InvalidArgument'); return d; }
      case 'version': { const p = toStr(v).split('.').map(Number); return new PSObj('System.Version', { Major: p[0], Minor: p[1] || 0, Build: p[2] ?? -1, Revision: p[3] ?? -1 }, { str: toStr(v) }); }
      case 'xml': case 'regex': case 'uri': case 'ipaddress': case 'guid': return toStr(v);
    }
    throw new PSError(`Unable to find type [${t}].`, 'InvalidOperation');
  }
  method(o, name, a) {
    const l = name.toLowerCase(), S = i => toStr(a[i]);
    if (o === null) throw new PSError('You cannot call a method on a null-valued expression.', 'InvalidOperation');
    if (l === 'tostring' && !a.length) return toStr(o); if (l === 'gettype') { const t = typeName(o); return new PSObj('System.RuntimeType', { Name: t.split('.').pop(), FullName: t, BaseType: 'System.Object' }, { str: t }); } if (l === 'equals') return eq(o, a[0], true);
    if (typeof o === 'string') switch (l) {
      case 'toupper': return o.toUpperCase(); case 'tolower': return o.toLowerCase(); case 'trim': case 'trimstart': case 'trimend': { const c = a.length ? `[${S(0).replace(/[\]\\^-]/g, '\\$&')}]` : '\\s'; if (l !== 'trimend') o = o.replace(new RegExp(`^${c}+`), ''); if (l !== 'trimstart') o = o.replace(new RegExp(`${c}+$`), ''); return o; }
      case 'split': return o.split(a.length ? new RegExp(`[${S(0).replace(/[\]\\^-]/g, '\\$&')}]`) : /\s/); case 'replace': return o.split(S(0)).join(S(1)); case 'startswith': return o.startsWith(S(0)); case 'endswith': return o.endsWith(S(0)); case 'contains': return o.includes(S(0)); case 'indexof': return o.indexOf(S(0)); case 'lastindexof': return o.lastIndexOf(S(0));
      case 'substring': if (a[0] > o.length || (a.length > 1 && a[0] + a[1] > o.length)) throw new PSError('Exception calling "Substring": "Index and length must refer to a location within the string."', 'MethodInvocationException'); return a.length > 1 ? o.substr(a[0], a[1]) : o.slice(a[0]);
      case 'padleft': return o.padStart(a[0], a[1] || ' '); case 'padright': return o.padEnd(a[0], a[1] || ' '); case 'insert': return o.slice(0, a[0]) + S(1) + o.slice(a[0]); case 'remove': return a.length > 1 ? o.slice(0, a[0]) + o.slice(a[0] + a[1]) : o.slice(0, a[0]); case 'tochararray': return [...o];
    }
    if (typeof o === 'number' && l === 'tostring') return fmtNum(o, S(0));
    if (o instanceof Date) { const ms = { adddays: 864e5, addhours: 36e5, addminutes: 6e4, addseconds: 1e3 }[l]; if (ms) return new Date(+o + ms * toNum(a[0])); if (l === 'addmonths' || l === 'addyears') { const d = new Date(o); l === 'addmonths' ? d.setMonth(d.getMonth() + a[0]) : d.setFullYear(d.getFullYear() + a[0]); return d; } if (l === 'tostring') return fmtDate(o, S(0)); if (l === 'toshortdatestring') return fmtDate(o, 'd'); }
    if (o instanceof Hash) switch (l) { case 'containskey': case 'contains': return o.has(a[0]); case 'add': if (o.has(a[0])) throw new PSError(`Item has already been added. Key in dictionary: '${S(0)}'`, 'MethodInvocationException'); o.set(a[0], a[1]); return null; case 'remove': o.delete(a[0]); return null; case 'getenumerator': return [...o.map].map(([k, v]) => new PSObj('System.Collections.DictionaryEntry', { Name: k, Value: v, Key: k })); case 'clear': o.map.clear(); return null; }
    if (Array.isArray(o)) { if (l === 'contains') return o.some(x => eq(x, a[0])); if (l === 'indexof') return o.findIndex(x => eq(x, a[0])); if (l === 'add') throw new PSError('Exception calling "Add" with "1" argument(s): "Collection was of a fixed size."', 'MethodInvocationException'); }
    if (o instanceof PSObj && o.meta.methods?.[l]) return o.meta.methods[l].apply(this, a);
    throw new PSError(`Method invocation failed because [${typeName(o)}] does not contain a method named '${name}'.`, 'InvalidOperation');
  }
  static(t, m, a) {
    const S = i => toStr(a[i]);
    if (t === 'math') { if (m === 'pi') return Math.PI; const n = a.map(toNum); if (m === 'round') { const p = 10 ** (n[1] || 0); return Math.round(n[0] * p) / p; } const f = { floor: 'floor', ceiling: 'ceil', pow: 'pow', sqrt: 'sqrt', abs: 'abs', max: 'max', min: 'min', truncate: 'trunc', log: 'log', log2: 'log2', log10: 'log10' }[m]; if (f) return Math[f](...n); }
    if (t === 'datetime') { if (m === 'now') return new Date(); if (m === 'utcnow') return new Date(); if (m === 'today') { const d = new Date(); d.setHours(0, 0, 0, 0); return d; } if (m === 'parse') return this.cast('datetime', a[0]); }
    if (t === 'guid' && m === 'newguid') return 'xxxxxxxx-xxxx-4xxx-axxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16));
    if (t === 'environment') { const r = { machinename: this.w.host, username: this.w.user, processorcount: 8, osversion: 'Microsoft Windows NT 10.0.26200.0', currentdirectory: this.w.cwd, systemdirectory: 'C:\\Windows\\System32', is64bitoperatingsystem: true }[m]; if (r !== undefined) return r; if (m === 'getenvironmentvariable') return this.w.env.get(S(0).toLowerCase()) ?? null; }
    if (t === 'string') { if (m === 'isnullorempty') return !toStr(a[0]); if (m === 'isnullorwhitespace') return !toStr(a[0]).trim(); if (m === 'join') return arr(a[1]).map(toStr).join(S(0)); if (m === 'empty') return ''; }
    if (t === 'convert') { if (m === 'tostring') return toNum(a[0]).toString(a[1] || 10); if (m === 'toint32') return a[1] ? parseInt(S(0), a[1]) : toNum(a[0]); if (m === 'tobase64string') return btoa(String.fromCharCode(...arr(a[0]))); if (m === 'frombase64string') { try { return [...atob(S(0))].map(c => c.charCodeAt(0)); } catch { throw new PSError('Exception calling "FromBase64String" with "1" argument(s): "The input is not a valid Base-64 string."', 'MethodInvocationException'); } } if (m === 'tohexstring') return arr(a[0]).map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase(); }
    if (t === 'text.encoding') { const u16 = m === 'unicode'; return new PSObj('System.Text.Encoding', { EncodingName: m }, { str: m, methods: { getbytes: s => u16 ? utf16(toStr(s)) : [...new TextEncoder().encode(toStr(s))], getstring: b => { const u = new Uint8Array(arr(b)); return u16 ? String.fromCharCode(...Array.from({ length: u.length >> 1 }, (_, i) => u[2 * i] | u[2 * i + 1] << 8)) : new TextDecoder().decode(u); } } }); }
    if (t === 'io.path') { const f = S(0), b = f.split('\\').pop(); const r = { getfilename: b, getextension: /\.[^.]+$/.exec(b)?.[0] || '', getfilenamewithoutextension: b.replace(/\.[^.]+$/, ''), getdirectoryname: f.split('\\').slice(0, -1).join('\\') }[m]; if (r !== undefined) return r; if (m === 'combine') return a.map(toStr).join('\\').replace(/\\+/g, '\\'); }
    if (t === 'io.file' && m === 'exists') { const n = this.w.find(S(0)); return !!n && !n.d; }
    if (t === 'security.principal.windowsidentity' && m === 'getcurrent') return new PSObj('System.Security.Principal.WindowsIdentity', { Name: `${this.w.host}\\${this.w.user}`, User: this.w.sid + '-1001', AuthenticationType: 'NTLM', ImpersonationLevel: 'None', IsAuthenticated: true });
    throw new PSError(`[${t}]::${m} is not available in this simulator.`, 'InvalidOperation');
  }

  // ---- commands
  pipe(n, sc) {
    let input = null;
    n.els.forEach((el) => {
      let out;
      const mark = this.lines.length, wmark = this.wide.length; let stopped = null;
      if (el.k === 'cmd') { try { out = this.command(el, input, sc); } catch (e) { if (el.redir && e instanceof PSError) { stopped = e; out = []; this.report(e); } else throw e; } }
      else if (input !== null) throw new PSError('Expressions are only allowed as the first element of a pipeline.', 'ParserError');
      else { out = []; this.exec(el.k === 'exprel' ? el.e : el, sc, out); }
      for (const r of el.redir || []) {
        const target = r.to ? this.val(r.to, sc) : null;
        if (r.from === '2' || r.from === '*') { const errs = this.lines.slice(mark).filter(l => l.c === 'err'); this.lines = [...this.lines.slice(0, mark), ...this.lines.slice(mark).filter(l => l.c !== 'err')]; this.wide = this.wide.filter((l, i) => i < wmark || l.c !== 'err'); if (r.to === null) out.push(...errs.map(e => e.t)); else if (target !== null && r.from === '2') this.w.write(toStr(target), errs.map(e => e.t).join('\n') + '\n', r.op === '>>'); }
        if (r.from !== '2') { if (target !== null) { const t = this.cmds.format(out, this); this.w.write(toStr(target), t ? t + '\n' : '', r.op === '>>'); } out = []; }
      }
      input = out;
    });
    return input;
  }
  command(n, input, sc) {
    const nm = this.val(n.name, sc);
    const args = [];
    for (const a of n.args) {
      if (a.splat) { const h = this.getVar(a.splat, sc); if (h instanceof Hash) for (const [k, v] of h.map) args.push({ p: toStr(k), v }); else for (const v of arr(h)) args.push({ v }); }
      else { const v = a.v ? this.val(a.v, sc) : undefined; args.push({ p: a.p, v, raw: a.v?.raw ?? (a.v?.bare ? a.v.v : undefined), quoted: a.v && !a.v.bare && a.v.k === 'lit' && !a.v.raw }); }
    }
    if (nm instanceof ScriptBlock) return this.invoke(nm, args, input, sc, n.dot);
    return this.call(toStr(nm), args, input, sc, n.dot);
  }
  resolveName(name) { let l = name.toLowerCase(); for (let i = 0; i < 5 && this.aliases.has(l); i++) l = this.aliases.get(l).toLowerCase(); return l; }
  call(name, args, input, sc = this.global, dot = false) {
    this.tick(); this.ok = true; const l = this.resolveName(name);
    if (this.funcs.has(l)) { this.ran.push(this.funcs.get(l).name); return this.invoke(this.funcs.get(l).sb, args, input, sc); }
    const c = this.cmds.cmdlets.get(l); if (c) { this.ran.push(c.name); return this.runCmdlet(c, args, input, sc); }
    const nat = this.cmds.natives.get(l.replace(/^.*\\/, '').replace(/\.(exe|com|cmd|msc|cpl)$/, ''));
    if (nat && (!l.includes('\\') || this.w.find(l))) { this.ran.push(nat.name); this.exit = 0; const flat = args.flatMap(a => [...(a.p ? ['-' + a.p] : []), ...(a.v !== undefined ? (Array.isArray(a.v) ? [a.v.map(toStr).join(',')] : [a.raw ?? toStr(a.v)]) : [])]); const r = nat.fn(this, flat, input) ?? []; this.ok = this.exit === 0; return typeof r === 'string' ? r.replace(/\n$/, '').split('\n') : r; }
    if (/[\\/]/.test(name) || /\.ps1$/i.test(name)) {
      const f = this.w.find(name);
      if (f && !f.d && /\.ps1$/i.test(f.n) && /[\\/]/.test(name)) {
        const pol = this.w.policy(); if (pol === 'Restricted' || pol === 'AllSigned') throw new PSError(`File ${this.w.resolve(name).full} cannot be loaded because ${pol === 'Restricted' ? 'running scripts is disabled on this system' : 'it is not digitally signed'}. For more information, see about_Execution_Policies at https://go.microsoft.com/fwlink/?LinkID=135170.`, name, 'UnauthorizedAccess');
        if (pol === 'RemoteSigned' && f.ads?.['Zone.Identifier']) throw new PSError(`File ${this.w.resolve(name).full} cannot be loaded. The file is not digitally signed. You cannot run this script on the current system.`, name, 'UnauthorizedAccess');
        const p = new Parser(`{${f.c}\n}`); this.ran.push(name); return this.invoke(new ScriptBlock(p.scriptblock(), f.c), args, input, sc, dot);
      }
      if (f && !f.d && /\.exe$/i.test(f.n)) { this.print(`(simulated) ${f.n} started.`, 'dim'); return []; }
      if (f && /\.ps1$/i.test(name)) throw new PSError(`The term '${name}' is not recognized as a name of a cmdlet, function, script file, or executable program.\nSuggestion: the command "${name}" was not found, but does exist in the current location. PowerShell doesn't load commands from the current location by default. To run it, type: ".\\${name}".`, name, 'CommandNotFoundException');
    }
    throw new PSError(`The term '${name}' is not recognized as a name of a cmdlet, function, script file, or executable program.\nCheck the spelling of the name, or if a path was included, verify that the path is correct and try again.`, name, 'CommandNotFoundException');
  }
  // script blocks and functions
  invoke(sb, args, input, sc, dot = false) {
    const s = dot ? sc : new Scope(sc), ps = sb.ast.params || [], rest = []; const bound = new Set();
    const sw = p => p.type === 'switch';
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a.p) { const p = ps.find(x => x.name.toLowerCase() === a.p.toLowerCase()) || ps.find(x => x.name.toLowerCase().startsWith(a.p.toLowerCase())); if (!p) { if (/^(erroraction|verbose|ea)$/i.test(a.p)) { if (!/verbose/i.test(a.p) && a.v === undefined) i++; continue; } rest.push(a); continue; } let v = a.v; if (v === undefined) { if (sw(p)) v = true; else v = args[++i]?.v; } s.vars.set(p.name.toLowerCase(), p.type && v !== undefined ? this.cast(p.type, v) : v ?? null); bound.add(p); }
      else rest.push(a);
    }
    for (const p of ps) if (!bound.has(p)) { if (rest.length && !sw(p) && !rest[0].p) { const v = rest.shift().v; s.vars.set(p.name.toLowerCase(), p.type ? this.cast(p.type, v) : v); } else if (p.def) s.vars.set(p.name.toLowerCase(), this.val(p.def, s)); else if (p.mandatory && !(input?.length)) throw new PSError(`Cannot process command because of one or more missing mandatory parameters: ${p.name}.`, 'InvalidArgument'); else s.vars.set(p.name.toLowerCase(), sw(p) ? false : p.type === 'string' ? '' : /^(int|double)/.test(p.type || '') ? 0 : null); }
    s.vars.set('args', rest.map(a => a.v)); s.vars.set('input', input || []);
    const out = [];
    try {
      const ph = sb.ast.phases;
      if (ph) { if (ph.begin) this.body(ph.begin, s, out); if (ph.process) for (const x of input || [null]) { const pp = ps.find(p => !bound.has(p)); if (pp && input) s.vars.set(pp.name.toLowerCase(), x); this.withItem(x, s, () => this.body(ph.process, s, out)); } if (ph.end) this.body(ph.end, s, out); }
      this.body(sb.ast.body, s, out);
    } catch (e) { if (!(e instanceof Signal && e.kind === 'return')) throw e; }
    return out;
  }
  // run a block against one pipeline item, sharing the caller's scope
  block(sb, item, sc) { const out = []; this.withItem(item, sc, () => { try { this.body(sb.ast.body, sc, out); } catch (e) { if (!(e instanceof Signal && e.kind === 'return')) throw e; } }); return out; }
  runCmdlet(c, args, input, sc) {
    const P = {}, pos = [];
    const COMMON = { erroraction: 'ErrorAction', ea: 'ErrorAction', whatif: 'WhatIf', confirm: 'Confirm', verbose: 'Verbose', force: 'Force', warningaction: 'WarningAction', outvariable: 'OutVariable', ov: 'OutVariable', errorvariable: 'ErrorVariable', ev: 'ErrorVariable' };
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (!a.p) { pos.push(a.v); continue; }
      const l = a.p.toLowerCase(); let name = c.params.find(x => x.toLowerCase() === l) || c.palias?.[l] || COMMON[l];
      if (!name) { const m = c.params.filter(x => x.toLowerCase().startsWith(l)); if (m.length > 1) throw new PSError(`Parameter cannot be processed because the parameter name '${a.p}' is ambiguous. Possible matches include: ${m.map(x => '-' + x).join(' ')}.`, c.name, 'AmbiguousParameter'); name = m[0]; }
      if (!name && l === '?') { return this.call('Get-Help', [{ v: c.name }], null, sc); }
      if (!name) throw new PSError(`A parameter cannot be found that matches parameter name '${a.p}'.`, c.name, 'NamedParameterNotFound');
      if (c.switches.has(name) || ['WhatIf', 'Confirm', 'Verbose', 'Force'].includes(name)) P[name] = a.v === undefined ? true : truthy(a.v);
      else { let v = a.v; if (v === undefined) { if (i + 1 >= args.length || args[i + 1].p) throw new PSError(`Missing an argument for parameter '${name}'. Specify a parameter of type 'System.String' and try again.`, c.name, 'MissingArgument'); v = args[++i].v; } P[name] = v; }
    }
    for (const name of c.pos) if (!(name in P) && pos.length) { P[name] = c.rest === name ? unwrap(pos.splice(0).flatMap(arr)) : pos.shift(); }
    if (pos.length) throw new PSError(`A positional parameter cannot be found that accepts argument '${toStr(pos[0])}'.`, c.name, 'PositionalParameterNotFound');
    for (const r of c.required) if (P[r] === undefined && !(input && input.length)) throw new PSError(`Cannot process command because of one or more missing mandatory parameters: ${r}.`, c.name, 'MissingMandatoryParameter');
    const ea = toStr(P.ErrorAction ?? this.getVar('ErrorActionPreference', sc)).toLowerCase();
    const x = {
      sh: this, w: this.w, sc, name: c.name, P, piped: input !== null,
      err: (msg, id = 'Error') => { const e = new PSError(msg, c.name, id); if (ea === 'stop') throw e; if (ea === 'ignore') return; this.ok = false; if (ea === 'silentlycontinue') this.errors.unshift(e); else this.report(e); },
      die: (msg, id) => { throw new PSError(msg, c.name, id); },
      should: (op, target) => { if (P.WhatIf) { this.print(`What if: Performing the operation "${op}" on target "${target}".`); return false; } if (P.Verbose) this.print(`VERBOSE: Performing the operation "${op}" on target "${target}".`, 'warn'); return true; },
      admin: () => { if (!this.w.admin) throw new PSError('Access is denied. This operation requires elevation (run the terminal as Administrator).', c.name, 'PermissionDenied'); },
      prop: (item, spec) => spec instanceof ScriptBlock ? unwrap(this.block(spec, item, sc)) : getProp(item, spec),
      block: (sb, item) => this.block(sb, item, sc),
    };
    let r;
    try { r = c.fn(x, P, input ?? []) ?? []; }
    catch (e) { if (e instanceof PSError && !e.cmd) e.cmd = c.name; if (e instanceof PSError && (ea === 'silentlycontinue' || ea === 'ignore') && e.id !== 'NamedParameterNotFound') { this.errors.unshift(e); this.ok = false; r = []; } else throw e; }
    r = Array.isArray(r) ? r : [r]; if (P.OutVariable) this.setVar(toStr(P.OutVariable), r, sc); return r;
  }
}
