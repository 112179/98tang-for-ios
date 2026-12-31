'use strict';
const fs = require('fs'), vm = require('vm');
const code = fs.readFileSync(require('path').join(__dirname, '../web/inject.js'), 'utf8').replace('__CSS__', '');

function makeClassList(el) {
  const tokens = () => new Set((el.className || '').split(/\s+/).filter(Boolean));
  const sync = set => { el.className = Array.from(set).join(' '); };
  return {
    add(...names) { const s = tokens(); names.forEach(n => { if (n) s.add(n); }); sync(s); },
    remove(...names) { const s = tokens(); names.forEach(n => s.delete(n)); sync(s); },
    contains(name) { return tokens().has(name); },
    toggle(name, force) {
      const s = tokens();
      const on = force === undefined ? !s.has(name) : !!force;
      if (on) s.add(name); else s.delete(name);
      sync(s);
      return on;
    }
  };
}

function makeEl(tag, cls, id, pos, h, docTop0, w) {
  const el = {
    tagName: tag.toUpperCase(), className: cls || '', id: id || '', _pos: pos, _h: h, _w: w || 430, _top: docTop0 || 0,
    children: [], parentNode: null, attrs: {}, textContent: '',
    style: {
      p: {}, setProperty(k, v) { this.p[k] = String(v); }, getPropertyValue(k) { return this.p[k] || ''; },
      getPropertyPriority() { return ''; }, removeProperty(k) { delete this.p[k]; }
    },
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    insertBefore(c, ref) {
      c.parentNode = this;
      const i = this.children.indexOf(ref);
      if (i >= 0) this.children.splice(i, 0, c);
      else this.children.push(c);
      return c;
    },
    contains(o) { for (let p = o; p; p = p.parentNode) if (p === this) return true; return false; },
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    setAttribute(k, v) { this.attrs[k] = String(v); }, removeAttribute(k) { delete this.attrs[k]; }, addEventListener() {},
    getBoundingClientRect() { return { top: this._top, bottom: this._top + this._h, height: this._h, width: this._w, left: 0, right: this._w }; },
    querySelectorAll(sel) {
      return allNodes(this).filter(n => n !== this && sel.split(',').some(s => {
        s = s.trim();
        if (s.startsWith('.')) return n.className.split(/\s+/).includes(s.slice(1));
        if (s.startsWith('#')) return n.id === s.slice(1);
        return n.tagName === s.toUpperCase();
      }));
    },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  };
  el.classList = makeClassList(el);
  return el;
}
function allNodes(r) { const o = []; const w = n => { o.push(n); n.children.forEach(w); }; w(r); return o; }

function runTest(name, build, expectFn, SY, localPrefs) {
  const head = makeEl('head', '', '', 'static', 0, 0, 430);
  const doc = {
    documentElement: makeEl('html', '', '', 'static', 2000, 0, 430),
    head,
    body: makeEl('body', '', '', 'static', 2000, 0, 430),
    readyState: 'complete', cookie: 'mobile=2', addEventListener() {}, createElement: t => makeEl(t),
    getElementById(id) { return allNodes(this.documentElement).find(e => e.id === id) || null; },
    querySelectorAll(s) { return this.documentElement.querySelectorAll(s); },
    querySelector(s) { return this.querySelectorAll(s)[0] || null; },
    getElementsByTagName(t) { return allNodes(this.documentElement).filter(e => t === '*' || e.tagName === t.toUpperCase()); }
  };
  doc.documentElement.appendChild(head);
  doc.documentElement.appendChild(doc.body);
  const objs = build(doc);
  const timers = [];
  const store = Object.assign({}, localPrefs || {});
  const sandbox = {
    document: doc, innerWidth: 430, innerHeight: 791, pageYOffset: SY || 0,
    getComputedStyle(el) {
      return {
        position: el._pos, display: 'block', visibility: 'visible', opacity: '1',
        paddingTop: el.style.getPropertyValue('padding-top') || '0px',
        top: el.style.getPropertyValue('top') || el._top + 'px'
      };
    },
    setTimeout(f, ms) { timers.push({ f, ms: ms || 0 }); return timers.length; }, clearTimeout() {},
    setInterval() { return 0; }, clearInterval() {}, addEventListener() {},
    dispatchEvent() {}, CustomEvent: function (n, d) { this.type = n; this.detail = d; },
    location: { href: 'https://x/forum-40-1.html', pathname: '/forum-40-1.html', search: '' },
    sessionStorage: { getItem() { return '9'; }, setItem() {}, removeItem() {} },
    localStorage: {
      getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem(k, v) { store[k] = String(v); }
    },
    history: {}, console, navigator: { userAgent: '' }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);

  let currentScroll = SY || 0;
  function layoutNow(scroll) {
    currentScroll = scroll;
    for (const n of allNodes(doc.documentElement)) {
      if (n._baseDoc === undefined) n._baseDoc = n._top;
      if (n._initPT === undefined) n._initPT = parseFloat(sandbox.getComputedStyle(n).paddingTop) || 0;
    }
    function setT(n, ancShift) {
      if (n._pos === 'fixed' || n._pos === 'sticky') {
        n._top = parseFloat(sandbox.getComputedStyle(n).top) || 0;
        for (const c of n.children) setT(c, 0);
        return;
      }
      if (n === doc.documentElement || n === doc.body) {
        n._top = 0;
        const pt = parseFloat(sandbox.getComputedStyle(n).paddingTop) || 0;
        for (const c of n.children) setT(c, pt - (n._initPT || 0));
        return;
      }
      n._top = n._baseDoc + ancShift - scroll;
      const pt = parseFloat(sandbox.getComputedStyle(n).paddingTop) || 0;
      const nextShift = ancShift + pt - (n._initPT || 0);
      for (const c of n.children) setT(c, nextShift);
    }
    setT(doc.documentElement, 0);
  }
  const origSetProp = doc.body.style.setProperty.bind(doc.body.style);
  const origRemProp = doc.body.style.removeProperty.bind(doc.body.style);
  doc.body.style.setProperty = function (k, v) { origSetProp(k, v); if (k === 'padding-top') layoutNow(currentScroll); };
  doc.body.style.removeProperty = function (k) { origRemProp(k); if (k === 'padding-top') layoutNow(currentScroll); };
  layoutNow(SY || 0);
  let g = 0;
  while (timers.length && g++ < 200) {
    timers.sort((a, b) => a.ms - b.ms);
    layoutNow(SY || 0);
    timers.shift().f();
    layoutNow(SY || 0);
  }
  layoutNow(0);
  const ok = !!expectFn(objs, doc, sandbox);
  console.log((ok ? 'PASS' : 'FAIL') + ' - ' + name);
  return ok;
}

const results = [
  runTest('scrollY=330 分类栏文档位置10被顶栏45盖', (doc) => {
    const h = makeEl('div', 'n5_tbys', '', 'fixed', 45, 0); doc.body.appendChild(h);
    const wp = makeEl('div', '', 'wp', 'static', 600, 10); doc.body.appendChild(wp);
    const cat = makeEl('div', 'n5_ztflsx', '', 'static', 68, 10); wp.appendChild(cat);
    const sort = makeEl('div', 'n5_zdtys', '', 'static', 46, 78); wp.appendChild(sort);
    return { h, wp, cat, sort };
  }, (o) => {
    const b = o.h.getBoundingClientRect().bottom;
    const catTop = o.cat.getBoundingClientRect().top;
    return Math.abs(catTop - (b + 4)) < 1.5;
  }, 330),

  runTest('原本无遮挡（文档分类栏top=60 > barBottom=45）时不乱加padding', (doc) => {
    const h = makeEl('div', 'n5_tbys', '', 'fixed', 45, 0); doc.body.appendChild(h);
    const cat = makeEl('div', 'n5_ztflsx', '', 'static', 60, 60); doc.body.appendChild(cat);
    return { h, cat };
  }, (o) => {
    return Math.abs(o.cat.getBoundingClientRect().top - 60) < 1;
  }, 330),

  runTest('shtApplyLayout container=true 不抛错且写入样式与 class', () => ({}), (_o, doc, w) => {
    const ok = w.__shtApplyLayout({ container: true, lockHorizontal: true, horizontalPhotos: false, immersive: true, sidePadding: 4 });
    const st = doc.getElementById('__sht_layout_css');
    return ok === true &&
      !w.__sht_layout_err &&
      doc.documentElement.classList.contains('sht-container') &&
      doc.documentElement.classList.contains('sht-immersive') &&
      !doc.documentElement.classList.contains('sht-hphoto') &&
      st && st.textContent.indexOf('box-shadow: none') >= 0;
  }, 0),

  runTest('sht_hphoto_pref=0 时不误置 __sht_hphoto_on 为 true', () => ({}), (_o, doc, w) => {
    return w.__sht_hphoto_on === false && !doc.documentElement.classList.contains('sht-hphoto');
  }, 0, { sht_hphoto_pref: '0' }),

  runTest('horizontalThreads: >=2 卡片时启用并包裹，关闭时完整恢复顺序', (doc) => {
    const h = makeEl('div', 'n5_tbys', '', 'fixed', 45, 0); doc.body.appendChild(h);
    const tl = makeEl('div', 'threadlist', '', 'static', 400, 60); doc.body.appendChild(tl);
    const c1 = makeEl('div', 'n5_htmk', 't1', 'static', 120, 68); tl.appendChild(c1);
    const c2 = makeEl('div', 'n5_htmk', 't2', 'static', 120, 198); tl.appendChild(c2);
    const pg = makeEl('div', 'page', '', 'static', 40, 328); tl.appendChild(pg);
    return { tl, c1, c2, pg };
  }, (o, doc, w) => {
    const onOk = w.__shtApplyLayout({ horizontalThreads: true, horizontalPhotos: true });
    const track = o.tl.querySelector('.sht-thread-track');
    const enabled = onOk === true &&
      doc.documentElement.classList.contains('sht-hthreads') &&
      doc.body.classList.contains('sht-hthreads') &&
      o.tl.classList.contains('sht-hthreads-host') &&
      !!track &&
      track.children.length === 2 &&
      track.children[0] === o.c1 &&
      track.children[1] === o.c2 &&
      o.pg.parentNode === o.tl;
    if (!enabled) return false;
    const offOk = w.__shtApplyLayout({ horizontalThreads: false });
    return offOk === true &&
      !doc.documentElement.classList.contains('sht-hthreads') &&
      !doc.body.classList.contains('sht-hthreads') &&
      !o.tl.classList.contains('sht-hthreads-host') &&
      !o.tl.querySelector('.sht-thread-track') &&
      o.tl.children.length === 3 &&
      o.tl.children[0] === o.c1 &&
      o.tl.children[1] === o.c2 &&
      o.tl.children[2] === o.pg;
  }, 0),

  runTest('horizontalThreads: 默认关闭时不启用横向轨道，且不影响 horizontalPhotos', (doc) => {
    const tl = makeEl('div', 'threadlist', '', 'static', 400, 60); doc.body.appendChild(tl);
    const c1 = makeEl('div', 'n5_htmk', 't1', 'static', 120, 68); tl.appendChild(c1);
    const c2 = makeEl('div', 'n5_htmk', 't2', 'static', 120, 198); tl.appendChild(c2);
    return { tl, c1, c2 };
  }, (o, doc, w) => {
    return w.__sht_hthreads_on === false &&
      w.__sht_hphoto_on === true &&
      doc.documentElement.classList.contains('sht-hphoto') &&
      !doc.documentElement.classList.contains('sht-hthreads') &&
      !doc.body.classList.contains('sht-hthreads') &&
      !o.tl.classList.contains('sht-hthreads-host') &&
      !o.tl.querySelector('.sht-thread-track') &&
      o.c1.parentNode === o.tl &&
      o.c2.parentNode === o.tl;
  }, 0),

  runTest('sht_hthreads_pref=1 时默认启用 __sht_hthreads_on', () => ({}), (_o, _doc, w) => {
    return w.__sht_hthreads_on === true;
  }, 0, { sht_hthreads_pref: '1' }),

  runTest('horizontalThreads: 仅 1 张卡片时不启用', (doc) => {
    const tl = makeEl('div', 'threadlist', '', 'static', 200, 60); doc.body.appendChild(tl);
    const c1 = makeEl('div', 'n5_htmk', 't1', 'static', 120, 68); tl.appendChild(c1);
    return { tl, c1 };
  }, (o, doc, w) => {
    const ok = w.__shtApplyLayout({ horizontalThreads: true });
    return ok === true &&
      !doc.documentElement.classList.contains('sht-hthreads') &&
      !doc.body.classList.contains('sht-hthreads') &&
      !o.tl.querySelector('.sht-thread-track');
  }, 0)
];

const allPass = results.every(Boolean);
console.log(allPass ? 'ALL PASS' : 'SOME FAILED');
process.exit(allPass ? 0 : 1);
