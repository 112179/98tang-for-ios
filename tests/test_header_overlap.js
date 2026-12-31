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

function makeText(text) {
  return { nodeType: 3, textContent: String(text), parentNode: null };
}

function makeEl(tag, cls, id, pos, h, docTop0, w) {
  const el = {
    nodeType: 1,
    tagName: tag.toUpperCase(), className: cls || '', id: id || '', _pos: pos || 'static', _h: h || 0, _w: w || 430, _top: docTop0 || 0,
    children: [], childNodes: [], parentNode: null, attrs: {}, textContent: '',
    style: {
      p: {}, setProperty(k, v) { this.p[k] = String(v); }, getPropertyValue(k) { return this.p[k] || ''; },
      getPropertyPriority() { return ''; }, removeProperty(k) { delete this.p[k]; }
    },
    appendChild(c) {
      if (c.parentNode && c.parentNode.removeChild) c.parentNode.removeChild(c);
      c.parentNode = this;
      this.childNodes.push(c);
      if (c.nodeType === 1) this.children.push(c);
      return c;
    },
    removeChild(c) {
      const i = this.children.indexOf(c);
      if (i >= 0) this.children.splice(i, 1);
      const j = this.childNodes.indexOf(c);
      if (j >= 0) this.childNodes.splice(j, 1);
      c.parentNode = null;
      return c;
    },
    insertBefore(c, ref) {
      if (c.parentNode && c.parentNode.removeChild) c.parentNode.removeChild(c);
      c.parentNode = this;
      const j = this.childNodes.indexOf(ref);
      if (j >= 0) this.childNodes.splice(j, 0, c);
      else this.childNodes.push(c);
      if (c.nodeType === 1) {
        const i = this.children.indexOf(ref);
        if (i >= 0) this.children.splice(i, 0, c);
        else this.children.push(c);
      }
      return c;
    },
    contains(o) { for (let p = o; p; p = p.parentNode) if (p === this) return true; return false; },
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    setAttribute(k, v) { this.attrs[k] = String(v); }, removeAttribute(k) { delete this.attrs[k]; }, addEventListener() {},
    getBoundingClientRect() { return { top: this._top, bottom: this._top + this._h, height: this._h, width: this._w, left: 0, right: this._w }; },
    querySelectorAll(sel) {
      return allNodes(this).filter(n => n !== this && n.nodeType === 1 && sel.split(',').some(s => {
        s = s.trim();
        if (s.startsWith('.')) return n.className.split(/\s+/).includes(s.slice(1));
        if (s.startsWith('#')) return n.id === s.slice(1);
        const m = s.match(/^\[id\^="([^"]+)"\]$/);
        if (m) return (n.id || '').startsWith(m[1]);
        return n.tagName === s.toUpperCase();
      }));
    },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  };
  el.classList = makeClassList(el);
  return el;
}
function allNodes(r) { const o = []; const w = n => { o.push(n); (n.children || []).forEach(w); }; w(r); return o; }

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
        position: el._pos, display: el.style.getPropertyValue('display') || 'block', visibility: 'visible', opacity: '1',
        paddingTop: el.style.getPropertyValue('padding-top') || '0px',
        marginTop: el.style.getPropertyValue('margin-top') || '0px',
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
        const ft = parseFloat(n.style.getPropertyValue('top'));
        n._top = isNaN(ft) ? n._baseDoc : ft;
        for (const c of n.children) setT(c, 0);
        return;
      }
      if (n._pos === 'absolute') {
        const at = parseFloat(n.style.getPropertyValue('top'));
        n._top = (isNaN(at) ? n._baseDoc : at) - scroll;
        for (const c of n.children) setT(c, 0);
        return;
      }
      if (n === doc.documentElement || n === doc.body) {
        n._top = 0;
        const pt = parseFloat(sandbox.getComputedStyle(n).paddingTop) || 0;
        for (const c of n.children) setT(c, pt - (n._initPT || 0));
        return;
      }
      const mt = parseFloat(sandbox.getComputedStyle(n).marginTop) || 0;
      n._top = n._baseDoc + ancShift + mt - scroll;
      const pt = parseFloat(sandbox.getComputedStyle(n).paddingTop) || 0;
      const nextShift = ancShift + mt + pt - (n._initPT || 0);
      for (const c of n.children) setT(c, nextShift);
    }
    setT(doc.documentElement, 0);
  }
  const hookStyle = (el) => {
    const origSet = el.style.setProperty.bind(el.style);
    const origRem = el.style.removeProperty.bind(el.style);
    el.style.setProperty = function (k, v, p) { origSet(k, v, p); if (k === 'padding-top' || k === 'margin-top' || k === 'top') layoutNow(currentScroll); };
    el.style.removeProperty = function (k) { origRem(k); if (k === 'padding-top' || k === 'margin-top' || k === 'top') layoutNow(currentScroll); };
  };
  for (const n of allNodes(doc.documentElement)) hookStyle(n);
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
  }, 0),

  /* ===== Bug 1: 帖子详情正文图片首屏即横向 ===== */
  runTest('Bug1: .message 内图片夹杂空白文本节点与 <br> 时立即合并为 .sht-hscroll', (doc) => {
    const msg = makeEl('div', 'message', '', 'static', 500, 60); doc.body.appendChild(msg);
    const pTxt = makeEl('p', '', '', 'static', 24, 60); pTxt.appendChild(makeText('这是正文介绍文字')); msg.appendChild(pTxt);
    const i1 = makeEl('img', '', '', 'static', 200, 90); i1.setAttribute('src', 'https://cdn/1.jpg');
    const i2 = makeEl('img', '', '', 'static', 200, 300); i2.setAttribute('src', 'https://cdn/2.jpg');
    const i3 = makeEl('img', '', '', 'static', 200, 510); i3.setAttribute('src', 'https://cdn/3.jpg');
    msg.appendChild(i1);
    msg.appendChild(makeText('\n  '));
    msg.appendChild(makeEl('br'));
    msg.appendChild(makeText('\n'));
    msg.appendChild(i2);
    msg.appendChild(makeEl('br'));
    msg.appendChild(i3);
    return { msg, i1, i2, i3, pTxt };
  }, (o) => {
    const track = o.msg.querySelector('.sht-hscroll');
    return !!track &&
      track.children.length === 3 &&
      track.children[0] === o.i1 &&
      track.children[1] === o.i2 &&
      track.children[2] === o.i3 &&
      o.pTxt.parentNode === o.msg;
  }, 0),

  runTest('Bug1: Discuz <ignore_js_op> 含隐藏 .aimg_tip 文本时仍正确横向化', (doc) => {
    const msg = makeEl('div', 'message', '', 'static', 500, 60); doc.body.appendChild(msg);
    function makeAttach(url) {
      const op = makeEl('ignore_js_op');
      const im = makeEl('img'); im.setAttribute('src', 'static/image/common/none.gif'); im.setAttribute('file', url);
      const tip = makeEl('div', 'tip aimg_tip'); tip.style.setProperty('display', 'none');
      tip.appendChild(makeText('photo_001.jpg (512 KB, 下载次数: 99)'));
      op.appendChild(im);
      op.appendChild(tip);
      return { op, im };
    }
    const a1 = makeAttach('https://cdn/a1.jpg');
    const a2 = makeAttach('https://cdn/a2.jpg');
    msg.appendChild(a1.op);
    msg.appendChild(makeText('\n'));
    msg.appendChild(a2.op);
    return { msg, a1, a2 };
  }, (o) => {
    const track = o.msg.querySelector('.sht-hscroll');
    return !!track &&
      track.children.length === 2 &&
      track.children[0] === o.a1.op &&
      track.children[1] === o.a2.op &&
      o.a1.im.getAttribute('src') === 'https://cdn/a1.jpg' &&
      o.a2.im.getAttribute('src') === 'https://cdn/a2.jpg';
  }, 0),

  runTest('Bug1: 嵌套在 <table><td> / <div> 中的多图递归排成 .sht-hscroll，且单图不包轨道', (doc) => {
    const msg = makeEl('div', 'message', '', 'static', 500, 60); doc.body.appendChild(msg);
    const tbl = makeEl('table'); const tb = makeEl('tbody'); const tr = makeEl('tr'); const td = makeEl('td', 't_f');
    tbl.appendChild(tb); tb.appendChild(tr); tr.appendChild(td); msg.appendChild(tbl);
    const wrap = makeEl('div');
    wrap.appendChild(makeText('图集说明文字'));
    wrap.appendChild(makeEl('br'));
    const i1 = makeEl('img'); i1.setAttribute('src', 'https://cdn/n1.jpg');
    const i2 = makeEl('img'); i2.setAttribute('src', 'https://cdn/n2.jpg');
    wrap.appendChild(i1); wrap.appendChild(makeEl('br')); wrap.appendChild(i2);
    td.appendChild(wrap);
    const msgSingle = makeEl('div', 'message', '', 'static', 250, 600); doc.body.appendChild(msgSingle);
    const solo = makeEl('img'); solo.setAttribute('src', 'https://cdn/solo.jpg');
    msgSingle.appendChild(solo);
    return { wrap, i1, i2, msgSingle, solo };
  }, (o) => {
    const track = o.wrap.querySelector('.sht-hscroll');
    return !!track &&
      track.children.length === 2 &&
      track.children[0] === o.i1 &&
      track.children[1] === o.i2 &&
      !o.msgSingle.querySelector('.sht-hscroll') &&
      o.solo.parentNode === o.msgSingle;
  }, 0),

  runTest('Bug1: 延迟插入图片不被 data-sht-arranged 锁死，且与已有轨道合并', (doc) => {
    const msg = makeEl('div', 'message', '', 'static', 500, 60); doc.body.appendChild(msg);
    const i1 = makeEl('img'); i1.setAttribute('src', 'https://cdn/d1.jpg');
    msg.appendChild(i1);
    return { msg, i1 };
  }, (o, _doc, w) => {
    if (o.msg.querySelector('.sht-hscroll')) return false;
    const i2 = makeEl('img'); i2.setAttribute('src', 'https://cdn/d2.jpg');
    o.msg.appendChild(makeEl('br'));
    o.msg.appendChild(i2);
    w.__shtArrangePhotos(true);
    const t1 = o.msg.querySelector('.sht-hscroll');
    if (!t1 || t1.children.length !== 2) return false;
    const i3 = makeEl('img'); i3.setAttribute('src', 'https://cdn/d3.jpg');
    o.msg.appendChild(makeText('\n'));
    o.msg.appendChild(i3);
    w.__shtArrangePhotos(true);
    const tracks = o.msg.querySelectorAll('.sht-hscroll');
    return tracks.length === 1 && tracks[0].children.length === 3 && tracks[0].children[2] === i3;
  }, 0),

  /* ===== Bug 2: 版块页分类胶囊栏不被顶栏遮挡 ===== */
  runTest('Bug2: 高顶栏/safe-area(top=36,h=54,bottom=90) 完全压住 36px 分类栏时仍精准补偿', (doc) => {
    const h = makeEl('div', 'n5_tbys', '', 'fixed', 54, 36); doc.body.appendChild(h);
    const cat = makeEl('div', 'n5_ztflsx', '', 'static', 36, 0); doc.body.appendChild(cat);
    const ul = makeEl('ul', '', '', 'static', 32, 2); cat.appendChild(ul);
    return { h, cat };
  }, (o) => {
    const b = o.h.getBoundingClientRect().bottom;
    const catTop = o.cat.getBoundingClientRect().top;
    return b === 90 && Math.abs(catTop - (b + 4)) < 1.5;
  }, 0),

  runTest('Bug2: sticky 分类栏不被误判为顶栏，且 top 下推至顶栏下方', (doc) => {
    const h = makeEl('div', 'n5_tbys', '', 'fixed', 45, 0); doc.body.appendChild(h);
    const cat = makeEl('div', 'n5_ztflsx', '', 'sticky', 40, 0); doc.body.appendChild(cat);
    const card = makeEl('div', 'n5_htmk', '', 'static', 120, 44); doc.body.appendChild(card);
    return { h, cat, card };
  }, (o) => {
    const b = o.h.getBoundingClientRect().bottom;
    const catTop = parseFloat(o.cat.style.getPropertyValue('top'));
    return Math.abs(catTop - (b + 4)) < 1.5;
  }, 200),

  runTest('Bug2: fixed 全宽分类栏下推至顶栏下方，且下方帖子卡片不重叠', (doc) => {
    const h = makeEl('div', 'n5_tbys', '', 'fixed', 45, 0); doc.body.appendChild(h);
    const cat = makeEl('div', 'n5_ztflsx', '', 'fixed', 40, 0); doc.body.appendChild(cat);
    const card = makeEl('div', 'n5_htmk', '', 'static', 120, 40); doc.body.appendChild(card);
    return { h, cat, card };
  }, (o) => {
    const b = o.h.getBoundingClientRect().bottom;
    const catTop = parseFloat(o.cat.style.getPropertyValue('top'));
    const cardTop = o.card.getBoundingClientRect().top;
    return Math.abs(catTop - (b + 4)) < 1.5 && cardTop >= catTop + 40;
  }, 0),

  runTest('Bug2: absolute 分类栏不受 body padding 影响时由兜底逻辑自愈且重复执行幂等', (doc) => {
    const h = makeEl('div', 'n5_tbys', '', 'fixed', 45, 0); doc.body.appendChild(h);
    const cat = makeEl('div', 'n5_ztflsx', '', 'absolute', 38, 10); doc.body.appendChild(cat);
    return { h, cat };
  }, (o, _doc, w) => {
    const b = o.h.getBoundingClientRect().bottom;
    const t1 = parseFloat(o.cat.style.getPropertyValue('top'));
    w.__shtReFixHeader();
    const t2 = parseFloat(o.cat.style.getPropertyValue('top'));
    return Math.abs(t1 - (b + 4)) < 1.5 && Math.abs(t2 - t1) < 0.5;
  }, 0),

  runTest('Bug2: topExtra 兼容且与 horizontalThreads 模式下分类栏不冲突', (doc) => {
    const h = makeEl('div', 'n5_tbys', '', 'fixed', 45, 0); doc.body.appendChild(h);
    const cat = makeEl('div', 'n5_ztflsx', '', 'static', 40, 10); doc.body.appendChild(cat);
    const tl = makeEl('div', 'threadlist', '', 'static', 400, 56); doc.body.appendChild(tl);
    const c1 = makeEl('div', 'n5_htmk', 't1', 'static', 120, 60); tl.appendChild(c1);
    const c2 = makeEl('div', 'n5_htmk', 't2', 'static', 120, 190); tl.appendChild(c2);
    return { h, cat, tl };
  }, (o, doc, w) => {
    const ok = w.__shtApplyLayout({ horizontalThreads: true, topExtra: 12 });
    const b = o.h.getBoundingClientRect().bottom;
    const catTop = o.cat.getBoundingClientRect().top;
    return ok === true &&
      doc.documentElement.classList.contains('sht-hthreads') &&
      !!o.tl.querySelector('.sht-thread-track') &&
      Math.abs(catTop - (b + 4 + 12)) < 1.5;
  }, 0)
];

const allPass = results.every(Boolean);
console.log(allPass ? 'ALL PASS' : 'SOME FAILED');
process.exit(allPass ? 0 : 1);
