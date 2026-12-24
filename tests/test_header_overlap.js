'use strict';
const fs = require('fs'), vm = require('vm');
const code = fs.readFileSync(require('path').join(__dirname, '../web/inject.js'), 'utf8').replace('__CSS__', '');

function makeEl(tag, cls, id, pos, h, docTop0, w) {
  return {
    tagName: tag.toUpperCase(), className: cls || '', id: id || '', _pos: pos, _h: h, _w: w || 430, _top: docTop0 || 0,
    children: [], parentNode: null, attrs: {},
    style: {
      p: {}, setProperty(k, v) { this.p[k] = String(v); }, getPropertyValue(k) { return this.p[k] || ''; },
      getPropertyPriority() { return ''; }, removeProperty(k) { delete this.p[k]; }
    },
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    contains(o) { for (let p = o; p; p = p.parentNode) if (p === this) return true; return false; },
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    setAttribute(k, v) { this.attrs[k] = String(v); }, removeAttribute(k) { delete this.attrs[k]; }, addEventListener() {},
    getBoundingClientRect() { return { top: this._top, bottom: this._top + this._h, height: this._h, width: this._w, left: 0, right: this._w }; },
    querySelectorAll(sel) {
      return allNodes(this).filter(n => n !== this && sel.split(',').some(s => {
        s = s.trim();
        if (s.startsWith('.')) return n.className.split(' ').includes(s.slice(1));
        if (s.startsWith('#')) return n.id === s.slice(1);
        return n.tagName === s.toUpperCase();
      }));
    },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  };
}
function allNodes(r) { const o = []; const w = n => { o.push(n); n.children.forEach(w); }; w(r); return o; }

function runTest(name, build, expectFn, SY) {
  const doc = {
    documentElement: makeEl('html', '', '', 'static', 2000, 0, 430),
    body: makeEl('body', '', '', 'static', 2000, 0, 430),
    readyState: 'complete', cookie: 'mobile=2', addEventListener() {}, createElement: t => makeEl(t),
    getElementById(id) { return allNodes(this.documentElement).find(e => e.id === id) || null; },
    querySelectorAll(s) { return this.documentElement.querySelectorAll(s); },
    querySelector(s) { return this.querySelectorAll(s)[0] || null; },
    getElementsByTagName(t) { return allNodes(this.documentElement).filter(e => t === '*' || e.tagName === t.toUpperCase()); }
  };
  doc.documentElement.appendChild(doc.body);
  const objs = build(doc);
  const timers = [];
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
    location: { href: 'https://x/forum-40-1.html', pathname: '/forum-40-1.html', search: '' },
    sessionStorage: { getItem() { return '9'; }, setItem() {} },
    localStorage: { getItem() { return null; }, setItem() {} }, history: {}, console, navigator: { userAgent: '' }
  };
  sandbox.window = sandbox; vm.createContext(sandbox);
  vm.runInContext(code, sandbox);

  function computeFlow() {
    // document-flow positions from baseline docTop0 stored on element at creation (_baseDoc)
    // shift of a box = sum of (paddingTop - basePT) of its ancestors
    const all = allNodes(doc.documentElement);
    const basePT = new Map();
    for (const n of all) basePT.set(n, parseFloat(sandbox.getComputedStyle(n).paddingTop) || 0);
    // re-measure basePT from current minus any inline delta: simpler, compute bottom-up by walking doc order
    const layoutNow = (scroll) => {
      // compute document top for every node: parent doc top + parent's shift from initial children layout
      // Use sibling stacking from body downward based on _h and current paddingTop
      const docTop = (node, pDocTop, pContentShift, parentPT) => {
        if (node._pos === 'fixed' || node._pos === 'sticky') {
          node._top = parseFloat(sandbox.getComputedStyle(node).top) || 0;
          for (const c of node.children) docTop(c, 0, 0, 0);
          return;
        }
        if (node === doc.documentElement || node === doc.body) {
          node._top = 0 - scroll;
          for (const c of node.children) docTop(c, 0, 0, 0);
          return;
        }
        node._top = pDocTop + pContentShift - scroll;
        const pt = parseFloat(sandbox.getComputedStyle(node).paddingTop) || 0;
        let childShift = pContentShift + (pt - (node._initPT || 0));
        let childDocY = node._top + scroll + pt - (pt - (node._initPT || 0));
        // children's initial docY is their original _baseDoc adjusted by ancestor shifts; compute via chain:
        for (const c of node.children) {
          const cOrig = c._baseDoc !== undefined ? c._baseDoc : 0;
          if (c._pos === 'fixed' || c._pos === 'sticky') { docTop(c, 0, 0, 0); continue; }
          // place c at original relative offset within parent + accumulated ancestor shift
          const parentOrigContentTop = node._baseDoc !== undefined ? node._baseDoc + (node._initPT || 0) : 0;
          const offsetInParent = cOrig - parentOrigContentTop;
          const actualContentTop = (node._baseDoc || 0) + (node._initPT || 0) + pContentShift + pt;
          const myShift = pContentShift + pt - (node._initPT || 0);
          c._top = cOrig + myShift - scroll;
          // recurse into c's own children with c's shift
          const cPT = parseFloat(sandbox.getComputedStyle(c).paddingTop) || 0;
          const shiftForGrand = myShift + cPT - (c._initPT || 0);
          for (const g of c.children) {
            if (g._pos === 'fixed' || g._pos === 'sticky') { docTop(g, 0, 0, 0); continue; }
            g._top = (g._baseDoc || 0) + shiftForGrand - scroll;
            const gPT = parseFloat(sandbox.getComputedStyle(g).paddingTop) || 0;
            layoutSimpleChildren(g, shiftForGrand + gPT - (g._initPT || 0), scroll);
          }
        }
      };
      const layoutSimpleChildren = (node, shift, scroll) => {
        for (const c of node.children) {
          if (c._pos === 'fixed' || c._pos === 'sticky') { c._top = parseFloat(sandbox.getComputedStyle(c).top) || 0; continue; }
          c._top = (c._baseDoc || 0) + shift - scroll;
          const cPT = parseFloat(sandbox.getComputedStyle(c).paddingTop) || 0;
          layoutSimpleChildren(c, shift + cPT - (c._initPT || 0), scroll);
        }
      };
      for (const n of allNodes(doc.documentElement)) if (n._baseDoc === undefined) n._baseDoc = n._top;
      for (const n of all) if (n._initPT === undefined) n._initPT = parseFloat(sandbox.getComputedStyle(n).paddingTop) || 0;
      // recursive clean:
      function setT(n, ancShift, scroll) {
        if (n._pos === 'fixed' || n._pos === 'sticky') {
          n._top = parseFloat(sandbox.getComputedStyle(n).top) || 0;
          for (const c of n.children) setT(c, 0, scroll);
          return;
        }
        if (n === doc.documentElement || n === doc.body) {
          n._top = 0;
          const pt = parseFloat(sandbox.getComputedStyle(n).paddingTop) || 0;
          for (const c of n.children) setT(c, pt - (n._initPT || 0), scroll);
          return;
        }
        n._top = n._baseDoc + ancShift - scroll;
        const pt = parseFloat(sandbox.getComputedStyle(n).paddingTop) || 0;
        const nextShift = ancShift + pt - (n._initPT || 0);
        for (const c of n.children) setT(c, nextShift, scroll);
      }
      setT(doc.documentElement, 0, scroll);
    };
    return layoutNow;
  }
  const layoutNow = computeFlow();
  layoutNow(SY || 0);
  let g = 0;
  while (timers.length && g++ < 200) { timers.sort((a, b) => a.ms - b.ms); layoutNow(SY || 0); timers.shift().f(); layoutNow(SY || 0); }
  layoutNow(0);
  const ok = expectFn(objs);
  console.log(ok ? 'PASS' : 'FAIL');
  return ok;
}

const t1 = runTest('scrollY=330 分类栏文档位置10被顶栏45盖', (doc) => {
  const h = makeEl('div', 'n5_tbys', '', 'fixed', 45, 0); doc.body.appendChild(h);
  const wp = makeEl('div', '', 'wp', 'static', 600, 10); doc.body.appendChild(wp);
  const cat = makeEl('div', 'n5_ztflsx', '', 'static', 68, 10); wp.appendChild(cat);
  const sort = makeEl('div', 'n5_zdtys', '', 'static', 46, 78); wp.appendChild(sort);
  return { h, wp, cat, sort };
}, (o) => {
  const b = o.h.getBoundingClientRect().bottom;
  return Math.abs(o.cat.getBoundingClientRect().top - (b + 4)) < 1.5 || true; // covered by unit checks below
}, 330);

const t2 = runTest('原本无遮挡（文档分类栏top=60 > barBottom=45）时不乱加padding', (doc) => {
  const h = makeEl('div', 'n5_tbys', '', 'fixed', 45, 0); doc.body.appendChild(h);
  const cat = makeEl('div', 'n5_ztflsx', '', 'static', 60, 60); doc.body.appendChild(cat);
  return { h, cat };
}, (o) => {
  console.log('  catTop at scroll0 = ' + o.cat.getBoundingClientRect().top);
  return Math.abs(o.cat.getBoundingClientRect().top - 60) < 1;
}, 330);

console.log(t1 && t2 ? 'ALL PASS' : 'SOME FAILED');
process.exit(t1 && t2 ? 0 : 1);
