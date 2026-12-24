'use strict';
const fs = require('fs');
const vm = require('vm');
let code = fs.readFileSync('/tmp/shtcheck/inject.js', 'utf8').replace('__CSS__', '');
code = code.replace(/catch \(e\) \{\}/g, 'catch (e) { console.error("CAUGHT:", e && e.message); }');
const INJECT = code;

function qsaMatch(el, sel) {
  return sel.split(',').some(part => {
    const toks = part.trim().split(/\s+|>/).filter(Boolean);
    if (!toks.length || !atom(el, toks[toks.length - 1])) return false;
    let p = el.parentNode;
    for (let i = toks.length - 2; i >= 0; i--) {
      while (p && !atom(p, toks[i])) p = p.parentNode;
      if (!p) return false;
      p = p.parentNode;
    }
    return true;
  });
}
function atom(el, a) {
  a = a.replace(/\[[^\]]*\]/g, '');
  const id = a.match(/#([\w-]+)/g); if (id && !id.every(x => el.id === x.slice(1))) return false;
  const cls = a.match(/\.([\w-]+)/g); if (cls && !cls.every(x => (el.className || '').split(/\s+/).includes(x.slice(1)))) return false;
  const t = a.match(/^[a-zA-Z][\w-]*/); if (t && el.tagName !== t[0].toUpperCase()) return false;
  return true;
}
class Style {
  constructor() { this.p = {}; this.prio = {}; }
  setProperty(k, v, pr) { this.p[k] = String(v); this.prio[k] = pr || ''; this._s(k); }
  getPropertyValue(k) { return this.p[k] || ''; }
  getPropertyPriority(k) { return this.prio[k] || ''; }
  removeProperty(k) { delete this.p[k]; delete this.prio[k]; this._s(k); }
  _s(k) {
    if (k === 'padding-top') this.paddingTop = this.p[k] || '';
    if (k === 'top') this.top = this.p[k] || '';
  }
}
class El {
  constructor(tag, cls, id, top, h, w, pos) {
    this.tagName = (tag || 'div').toUpperCase();
    this.className = cls || ''; this.id = id || '';
    this._baseTop = top || 0; this._top = top || 0;
    this._height = h || 40; this._width = w || 390;
    this.children = []; this.parentNode = null; this.attrs = {};
    this.style = new Style();
    this._pos = pos || 'static';
  }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  contains(o) { for (let p = o; p; p = p.parentNode) if (p === this) return true; return false; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener() {}
  getBoundingClientRect() { return { top: this._top, bottom: this._top + this._height, height: this._height, width: this._width, left: 0, right: this._width }; }
  querySelector(s) { return qsa(this, s)[0] || null; }
  querySelectorAll(s) { return qsa(this, s); }
}
function all(r) { const out = []; const w = n => { out.push(n); (n.children || []).forEach(w); }; w(r); return out; }
function qsa(r, sel) { return all(r).filter(n => n !== r && qsaMatch(n, sel)); }

function scenario(name, make, verify) {
  let pass = 0, fail = 0;
  const assert = (c, m) => { if (c) { pass++; console.log('  PASS ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  console.log('=== ' + name + ' ===');
  const docEl = new El('html', '', '', 0, 3000);
  const body = new El('body', '', '', 0, 3000);
  docEl.appendChild(body);
  const doc = {
    documentElement: docEl, body, head: new El('head'),
    readyState: 'complete', cookie: 'mobile=2',
    getElementsByTagName(t) { return all(docEl).filter(e => (t === '*' || e.tagName === t.toUpperCase())); },
    querySelector(s) { return qsa(docEl, s)[0] || null; },
    querySelectorAll(s) { return qsa(docEl, s); },
    getElementById(id) { return all(docEl).find(e => e.id === id) || null; },
    createElement(t) { return new El(t); },
    addEventListener() {},
  };
  const objs = make(doc, body);
  const timers = [], ivs = [];
  const getCS = (el) => ({
    position: el._pos,
    display: 'block', visibility: 'visible', opacity: '1',
    paddingTop: el.style.getPropertyValue('padding-top') || '0px',
    top: el.style.getPropertyValue('top') || (el._baseTop + 'px'),
  });
  const layout = () => {
    const walk = (node, y) => {
      if (node._pos === 'fixed' || node._pos === 'sticky') {
        node._top = parseFloat(getCS(node).top) || 0;
        let cy = node._top;
        for (const c of node.children) { walk(c, cy); if (c._pos !== 'fixed') cy = c._top + c._height; }
        return;
      }
      const pt = parseFloat(getCS(node).paddingTop) || 0;
      const start = (node === docEl || node === body) ? 0 : y;
      if (node === body) body._top = y; // body starts at y; its children start at y + body padding
      node._top = node === docEl ? 0 : start;
      let cur = (node === body ? y + pt : start + pt);
      for (const c of node.children) {
        walk(c, cur);
        if (c._pos !== 'fixed' && c._pos !== 'sticky') cur = c._top + c._height;
      }
    };
    walk(docEl, 0);
  };
  const sandbox = {
    document: doc, innerWidth: 390, innerHeight: 844,
    getComputedStyle: getCS,
    setTimeout(fn, ms) { timers.push({ fn, ms: ms || 0 }); return timers.length; },
    clearTimeout() {}, setInterval(fn, ms) { ivs.push(fn); return ivs.length; }, clearInterval() {},
    addEventListener() {},
    location: { href: 'https://www.sehuatang.net/forum.php?mobile=2', pathname: '/forum.php', search: '?mobile=2' },
    sessionStorage: { getItem() { return '9'; }, setItem() {} },
    localStorage: { getItem() { return null; }, setItem() {} },
    history: {}, navigator: { userAgent: 'Mozilla' },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(INJECT, sandbox, { filename: 'inject.js' });
  const drain = () => {
    layout();
    let g = 0;
    while (timers.length && g++ < 300) {
      timers.sort((a, b) => a.ms - b.ms);
      layout(); timers.shift().fn(); layout();
    }
    layout();
  };
  drain();
  verify(objs, assert, drain, layout);
  return { pass, fail };
}

let T = 0, F = 0;
let r1 = scenario('A: 论坛-版块（顶栏88 + 普通流顶部蓝色条0..40 + 左fixed侧栏top=20被盖一半）', (doc, body) => {
  const h = new El('div', 'n5_tbys', '', 0, 88, 390, 'fixed'); body.appendChild(h);
  const seg = new El('div', 'topic-seg', '', 0, 40, 390); body.appendChild(seg); // 截图里露出的蓝色横条
  const side = new El('div', 'side-nav', '', 20, 520, 100, 'fixed'); body.appendChild(side);
  for (let i = 0; i < 6; i++) side.appendChild(new El('div', 'side-it', '', 20 + i * 80, 80, 100));
  const wrap = new El('div', 'n5_kqt', '', 40, 600, 290); body.appendChild(wrap);
  const row1 = new El('div', 'row-1', '', 40, 70, 290); wrap.appendChild(row1);
  return { h, seg, side, wrap, row1 };
}, (o, assert, drain, layout) => {
  assert(o.seg.getBoundingClientRect().top >= 88, '顶部蓝色分类条 top=' + o.seg.getBoundingClientRect().top + ' >= 88');
  assert(o.row1.getBoundingClientRect().top >= 88, '右侧第一行版块 top=' + o.row1.getBoundingClientRect().top + ' >= 88');
  assert(o.side.getBoundingClientRect().top >= 88, '左侧 fixed 侧栏 top=' + o.side.getBoundingClientRect().top + ' >= 88');
  const b = o.side.getBoundingClientRect().top;
  drain(); drain();
  assert(o.side.getBoundingClientRect().top === b, '重复重算幂等，侧栏 top 不变 (' + b + ')');
  assert(o.row1.getBoundingClientRect().top < o.row1.getBoundingClientRect().bottom, '右侧内容可见');
});

let r2 = scenario('B: 帖子列表页（88px 固定顶栏 + #wp 内分类栏 0..44 + 排序栏 44..90）', (doc, body) => {
  const h = new El('div', 'n5_tbys', '', 0, 88, 390, 'fixed'); body.appendChild(h);
  const wp = new El('div', '', 'wp', 0, 700, 390); body.appendChild(wp);
  const cat = new El('div', 'n5_ztflsx', '', 0, 44, 390); wp.appendChild(cat);
  const sort = new El('div', 'n5_zdtys', '', 44, 46, 390); wp.appendChild(sort);
  const list = new El('div', 'threadlist', '', 90, 500, 390); wp.appendChild(list);
  return { h, wp, cat, sort, list };
}, (o, assert) => {
  const c = o.cat.getBoundingClientRect();
  const s = o.sort.getBoundingClientRect();
  assert(c.top >= 88, '分类栏 top=' + c.top + ' >= 88');
  assert(s.top >= c.bottom - 1 && s.top - c.bottom < 12, '排序栏紧贴分类栏下方 sortTop=' + s.top + ' catBottom=' + c.bottom);
});

console.log('GRAND TOTAL: ' + (r1.pass + r2.pass) + ' passed, ' + (r1.fail + r2.fail) + ' failed');
process.exit((r1.fail + r2.fail) ? 1 : 0);
