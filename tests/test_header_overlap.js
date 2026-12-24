/* Minimal fake DOM for testing web/inject.js header overlap logic in Node.
   Run: node --check web/inject.js && node test_header.js
   Loads the REAL inject.js with __CSS__ substituted, stubs DOM/CSS/layout,
   and drives its boot() + setTimeout queue to verify idempotent layout. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const INJECT_PATH = process.env.SHT_INJECT || path.join(__dirname, '../web/inject.js');
const INJECT = fs.readFileSync(INJECT_PATH, 'utf8').replace('__CSS__', '');

let pass = 0, fail = 0;
function assert(cond, msg) {
  if (cond) { pass++; console.log('  PASS: ' + msg); }
  else { fail++; console.log('  FAIL: ' + msg); }
}

class Style {
  constructor() { this._p = {}; }
  setProperty(k, v) {
    if (k === 'padding-top') this.paddingTop = String(v);
    else this._p[k] = String(v);
  }
  getPropertyValue(k) { return k === 'padding-top' ? this.paddingTop : (this._p[k] || ''); }
  get paddingTop() { return this._p['padding-top'] || ''; }
  set paddingTop(v) { this._p['padding-top'] = String(v); }
}

class El {
  constructor(tag, cls, id) {
    this.tagName = tag.toUpperCase();
    this.className = cls || '';
    this.id = id || '';
    this.children = [];
    this.parentNode = null;
    this.attrs = {};
    this.style = new Style();
    this._cs = { position: 'static', display: 'block', visibility: 'visible', opacity: '1', paddingTop: '0px' };
    this._top = 0; this._height = 0; this._width = 390;
    this._listeners = {};
    this.textContent = '';
    this.classList = {
      add: () => {}, remove: () => {}, toggle: () => {}
    };
  }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  insertBefore(c) { return this.appendChild(c); }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(x => x !== this); }
  contains(o) { for (let p = o; p; p = p.parentNode) if (p === this) return true; return false; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); }
  getBoundingClientRect() {
    return { top: this._top, bottom: this._top + this._height,
             height: this._height, width: this._width, left: 0, right: this._width };
  }
  querySelector(sel) { return qsa(this, sel)[0] || null; }
  querySelectorAll(sel) { return qsa(this, sel); }
  matches(sel) { return qsa({ querySelectorAll: () => [this] }, sel).length > 0; }
  closest(sel) { for (let p = this; p; p = p.parentNode) if (p.matches(sel)) return p; return null; }
  get offsetParent() { return this._cs.display === 'none' ? null : (this.parentNode || {}); }
}

function allNodes(root) {
  const out = [];
  const walk = n => { if (!n) return; out.push(n); if (n.children) n.children.forEach(walk); };
  walk(root);
  return out;
}
function matchesSimple(el, sel) {
  return sel.split(',').map(s => s.trim()).some(part => {
    // Support compound selectors: tag.class, .class, #id, .a .b, .a.b, .class > .child
    const toks = part.split(/\s+|>/).filter(Boolean);
    if (!toks.length) return false;
    const last = toks[toks.length - 1];
    if (!matchesAtom(el, last)) return false;
    let cur = el.parentNode;
    for (let i = toks.length - 2; i >= 0; i--) {
      while (cur && !matchesAtom(cur, toks[i])) cur = cur.parentNode;
      if (!cur) return false;
      cur = cur.parentNode;
    }
    return true;
  });
}
function matchesAtom(el, atom) {
  const idm = atom.match(/#([\w-]+)/g);
  if (idm && !idm.every(m => el.id === m.slice(1))) return false;
  const clsm = atom.match(/\.([\w-]+)/g);
  if (clsm && !clsm.every(m => (el.className || '').split(/\s+/).includes(m.slice(1)))) return false;
  const tagm = atom.match(/^[a-zA-Z][\w-]*/);
  if (tagm && el.tagName !== tagm[0].toUpperCase()) return false;
  return true;
}
function qsa(root, sel) {
  return allNodes(root).filter(n => n !== root && matchesSimple(n, sel));
}

class FakeDocument {
  constructor() {
    this.documentElement = new El('html');
    this.body = new El('body');
    this.documentElement.appendChild(this.body);
    this.head = new El('head');
    this.documentElement.appendChild(this.head);
    this.readyState = 'complete';
    this.cookie = 'mobile=2';
    this._listeners = {};
  }
  querySelector(s) { return qsa(this.documentElement, s)[0] || null; }
  querySelectorAll(s) { return qsa(this.documentElement, s); }
  getElementById(id) { return allNodes(this.documentElement).find(e => e.id === id) || null; }
  createElement(t) { return new El(t); }
  addEventListener(t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); }
}

function getComputedStyle(el) {
  // Inline style padding-top overrides computed paddingTop; important flag respected
  const cs = Object.assign({}, el._cs);
  const inline = el.style.getPropertyValue('padding-top');
  if (inline) cs.paddingTop = inline;
  return cs;
}

function makeEnv() {
  const doc = new FakeDocument();
  const timers = [];
  const intervals = [];
  const listeners = {};
  const logs = [];
  const sandbox = {
    console: { log: (...a) => logs.push(a.join(' ')) },
    document: doc,
    location: { search: '', pathname: '/forum.php', href: 'https://sehuatang.net/forum.php?mobile=2', origin: 'https://sehuatang.net', replace: () => {} },
    getComputedStyle: (el) => {
      const cs = getComputedStyle(el);
      if (el && el.id === 'wp') console.log('GCS wp', cs.paddingTop, el.style.paddingTop);
      return cs;
    },
    setTimeout: (fn, ms) => { timers.push({ fn, ms: ms || 0 }); return timers.length; },
    setInterval: (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; },
    clearTimeout: () => {},
    localStorage: { getItem: () => null, setItem: () => {} },
    sessionStorage: { getItem: () => '0', setItem: () => {} },
    URL: class { constructor(u) { this.href = u; this.searchParams = { get: () => '2', set: () => {} }; } toString() { return this.href; } },
    fetch: () => Promise.resolve({ text: () => Promise.resolve('') }),
    history: { pushState() {}, replaceState() {} },
    innerWidth: 390, innerHeight: 844,
    addEventListener: (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); },
    webkit: { messageHandlers: { sht: { postMessage: () => {} } } }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(INJECT, sandbox, { filename: 'inject.js' });
  return { doc, timers, intervals, listeners, logs, sandbox };
}

/* Recompute document-coordinate layout from each element's baseline top + ancestor paddingTop.
   This mimics browser normal flow when a container's padding-top is increased. */
function relayout(env, rootId) {
  const root = env.doc.body;
  function walk(node, shift) {
    if (node !== root) {
      if (node.__basePT === undefined) node.__basePT = parseFloat(getComputedStyle(node).paddingTop) || 0;
      node._top = (node._baseTop || 0) + shift;
      const curPT = parseFloat(getComputedStyle(node).paddingTop) || 0;
      const extra = curPT - node.__basePT;
      for (const c of (node.children || [])) walk(c, shift + extra);
    } else {
      if (node.__basePT === undefined) node.__basePT = parseFloat(getComputedStyle(node).paddingTop) || 0;
      const curPT = parseFloat(getComputedStyle(node).paddingTop) || 0;
      const extra = curPT - node.__basePT;
      for (const c of (node.children || [])) walk(c, extra);
    }
  }
  walk(root, 0);
}
function drainTimers(env, maxMs) {
  let guard = 0;
  while (env.timers.length && guard++ < 200) {
    env.timers.sort((a, b) => a.ms - b.ms);
    const t = env.timers.shift();
    relayout(env, 'body');
    t.fn();
    relayout(env, 'body');
  }
}
function buildMainScenario(opts = {}) {
  const env = makeEnv();
  const d = env.doc;
  const bar = new El('div', 'n5_tbys');
  bar._cs.position = opts.barPosition || 'fixed';
  bar._top = 0; bar._height = 88;
  d.body.appendChild(bar);

  const wp = new El('div', '', 'wp');
  wp._top = 0; wp._height = 600; wp._baseTop = 0;
  d.body.appendChild(wp);

  const cat = new El('div', 'n5_ztflsx');
  cat._baseTop = 0; cat._top = 0; cat._height = 44;
  wp.appendChild(cat);

  const sort = new El('div', 'n5_zdtys');
  sort._baseTop = 44; sort._top = 44; sort._height = 46;
  wp.appendChild(sort);

  const list = new El('div', 'threadlist');
  list._baseTop = 90; list._top = 90; list._height = 400;
  wp.appendChild(list);
  const card = new El('div', 'n5_htmk'); card._height = 120;
  list.appendChild(card);

  if (opts.initialWpPaddingTop) {
    wp._cs.paddingTop = opts.initialWpPaddingTop + 'px';
    wp.__basePT = opts.initialWpPaddingTop;
    wp.style.paddingTop = opts.initialWpPaddingTop + 'px';
  }
  return { env, bar, wp, cat, sort, list };
}

function runBoot(env) {
  // Execute boot() synchronously via the first queued timer from inject.js boot path
  // boot() itself runs immediately when readyState === 'complete'
  // Run all queued timers <= 2000ms in order
  let guard = 0;
  while (env.timers.length && guard++ < 200) {
    env.timers.sort((a, b) => a.ms - b.ms);
    const t = env.timers.shift();
    relayout(env, 'wp');
    t.fn();
    relayout(env, 'wp');
  }
}

console.log('=== Test 1: fixed header 88px, category bar 0..44 hidden behind it ===');
{
  const s = buildMainScenario();
  relayout(s.env, 'wp');
  assert(s.cat.getBoundingClientRect().top === 0 && s.bar.getBoundingClientRect().bottom === 88,
    'initial state: category bar starts at 0px, behind 88px header');
  runBoot(s.env); drainTimers(s.env);
  const catRect = s.cat.getBoundingClientRect();
  const sortRect = s.sort.getBoundingClientRect();
  console.log('  after boot: catTop=' + catRect.top + ' sortTop=' + sortRect.top +
              ' wpPaddingTop=' + s.wp.style.paddingTop + ' catOffset=' + s.cat.getAttribute('data-sht-offset'));
  assert(catRect.top >= 88, 'category bar top >= barBottom (88)');
  assert(sortRect.top >= catRect.bottom - 0.5, 'sort bar sits below category bar (no overlap)');
  assert(catRect.top - 88 <= 8, 'no double spacing (gap <= 8px)');
  const firstRun = s.wp.style.paddingTop;
  // 3 more idempotency runs
  for (let i = 0; i < 3; i++) { relayout(s.env, 'wp'); s.env.sandbox.fixHeaderOverlap ? s.env.sandbox.fixHeaderOverlap() : null; }
  // fixHeaderOverlap is closure-private; trigger via resize listener (same function)
  for (let i = 0; i < 3; i++) {
    relayout(s.env, 'wp');
    s.env.listeners.resize.forEach(fn => fn()); drainTimers(s.env);
  }
  console.log('  after 3 resize runs: catTop=' + s.cat.getBoundingClientRect().top +
              ' wpPaddingTop=' + s.wp.style.paddingTop);
  assert(s.wp.style.paddingTop === firstRun, 'idempotent across 3 runs (padding unchanged)');
  assert(s.cat.getBoundingClientRect().top === catRect.top, 'category bar top stable across 3 runs');
}

console.log('=== Test 2: non-fixed (static) header => no-op ===');
{
  const s = buildMainScenario({ barPosition: 'static' });
  relayout(s.env, 'wp');
  runBoot(s.env); drainTimers(s.env);
  assert(s.wp.style.paddingTop === '', 'no padding applied when header is not fixed/sticky');
  assert(s.cat.getBoundingClientRect().top === 0, 'category bar position unchanged');
}

console.log('=== Test 3: sticky header + existing baseline padding (idempotent) ===');
{
  const s = buildMainScenario({ barPosition: 'sticky', initialWpPaddingTop: 10 });
  relayout(s.env, 'wp');
  runBoot(s.env); drainTimers(s.env);
  const c1 = s.cat.getBoundingClientRect().top;
  const p1 = s.wp.style.paddingTop;
  assert(c1 >= 88, 'sticky header: category bar below 88px');
  for (let i = 0; i < 3; i++) { relayout(s.env, 'wp'); s.env.listeners.resize.forEach(fn => fn()); drainTimers(s.env); }
  assert(s.wp.style.paddingTop === p1 && s.cat.getBoundingClientRect().top === c1,
    'sticky header + baseline padding idempotent across 3 runs');
  assert(Math.abs(parseFloat(getComputedStyle(s.wp).paddingTop) - 104) < 0.5 && s.cat.getBoundingClientRect().top >= 88, 'baseline padding 10px + offset on wp: ' + s.wp.style.paddingTop);
}

console.log('=== Test 4: category bar as direct body child, #wp separate ===');
{
  const env = makeEnv();
  const d = env.doc;
  const bar = new El('div', 'n5_tbys');
  bar._cs.position = 'fixed'; bar._top = 0; bar._height = 88;
  d.body.appendChild(bar);
  const cat = new El('div', 'n5_ztflsx');
  cat._baseTop = 0; cat._top = 0; cat._height = 44;
  d.body.appendChild(cat);
  const wp = new El('div', '', 'wp');
  wp._baseTop = 44; wp._top = 44; wp._height = 600;
  d.body.appendChild(wp);
  const sort = new El('div', 'n5_zdtys');
  sort._baseTop = 0; sort._top = 0; sort._height = 46;
  wp.appendChild(sort);
  const list = new El('div', 'threadlist');
  list._baseTop = 46; list._top = 46; list._height = 400;
  wp.appendChild(list);
  list.appendChild(new El('div', 'n5_htmk'));
  relayout(env, 'body');
  const before = cat.getBoundingClientRect().top;
  runBoot(env); drainTimers(env);
  const catTop = cat.getBoundingClientRect().top;
  console.log('  catTop before=' + before + ' after=' + catTop + ' catPadding=' + cat.style.paddingTop + ' wpPadding=' + wp.style.paddingTop);
  assert(catTop >= 88, 'standalone category bar moved below header');
  for (let i = 0; i < 3; i++) { relayout(env, 'body'); env.listeners.resize.forEach(fn => fn()); drainTimers(env); }
  assert(cat.getBoundingClientRect().top === catTop, 'standalone category bar idempotent');
}

console.log('=== Test 5: report() includes category bar diagnostics ===');
{
  const timers = [];
  const msgs = [];
  const d = new FakeDocument();
  const bar = new El('div', 'n5_tbys'); bar._cs.position = 'fixed'; bar._top = 0; bar._height = 88;
  d.body.appendChild(bar);
  const wp = new El('div', '', 'wp'); wp._baseTop = 0; d.body.appendChild(wp);
  const cat = new El('div', 'n5_ztflsx'); cat._baseTop = 20; cat._top = 20; cat._height = 44; wp.appendChild(cat);
  const sort = new El('div', 'n5_zdtys'); sort._baseTop = 64; sort._top = 64; sort._height = 46; wp.appendChild(sort);
  const sandbox = {
    console: { log: () => {} }, document: d,
    location: { search: '', pathname: '/forum.php', href: 'https://sehuatang.net/forum.php?mobile=2', origin: 'https://sehuatang.net', replace: () => {} },
    getComputedStyle, setTimeout: (fn, ms) => timers.push({ fn, ms: ms || 0 }), setInterval: () => 1,
    clearTimeout: () => {}, localStorage: { getItem: () => null, setItem: () => {} },
    sessionStorage: { getItem: () => '0', setItem: () => {} },
    URL: class { constructor(u) { this.href = u; this.searchParams = { get: () => '2', set: () => {} }; } toString() { return this.href; } },
    fetch: () => Promise.resolve({ text: () => Promise.resolve('') }),
    history: { pushState() {}, replaceState() {} },
    innerWidth: 390, innerHeight: 844, addEventListener: () => {},
    webkit: { messageHandlers: { sht: { postMessage: m => msgs.push(m) } } }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(INJECT, sandbox, { filename: 'inject.js' });
  const items = msgs.length ? msgs[0].items : [];
  const catItem = items.find(it => it[0] === '分类栏');
  const headItem = items.find(it => it[0] === '头部');
  console.log('  report items: ' + items.map(it => it.join('=')).join(' | '));
  assert(!!catItem, 'report() contains 分类栏 entry');
  assert(!!catItem && /可见/.test(catItem[1]),
    'report() shows category bar top/height/position/visibility');
  assert(!!headItem && /bottom=88/.test(headItem[1]), 'report() shows header bottom');
}

console.log('\nTOTAL: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
