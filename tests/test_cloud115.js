/* Minimal Node harness for web/cloud115.js (no dependencies).
 * Run: node tests/test_cloud115.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const SRC = fs.readFileSync(
  process.argv[2] || process.env.CLOUD115_SRC || path.join(__dirname, '..', 'web', 'cloud115.js'),
  'utf8'
);

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log('  ok - ' + name);
}

function makeEnv(opts) {
  opts = opts || {};
  let fakeNow = 1000000;
  let timers = [];
  let nextId = 1;
  const messages = [];
  const observers = [];

  const FakeDate = function () { return new Date(fakeNow); };
  FakeDate.now = () => fakeNow;

  function setT(fn, ms) {
    const id = nextId++;
    timers.push({ id, fn, at: fakeNow + (ms || 0), interval: 0 });
    return id;
  }
  function setI(fn, ms) {
    const id = nextId++;
    timers.push({ id, fn, at: fakeNow + (ms || 0), interval: ms || 1 });
    return id;
  }
  function clearT(id) { timers = timers.filter(t => t.id !== id); }
  function advance(ms) {
    const end = fakeNow + ms;
    let guard = 0;
    while (guard++ < 10000) {
      const due = timers.filter(t => t.at <= end).sort((a, b) => a.at - b.at);
      if (!due.length) break;
      const t = due[0];
      fakeNow = t.at;
      if (t.interval) {
        t.at = fakeNow + t.interval;
      } else {
        timers = timers.filter(x => x.id !== t.id);
      }
      t.fn();
    }
    fakeNow = end;
  }

  function El(tag, attrs, text) {
    this.tagName = String(tag || 'div').toUpperCase();
    this.attrs = attrs || {};
    this.nodeType = 1;
    this.textContent = text || '';
    this.innerText = text || '';
    this.parentElement = null;
    this.children = [];
  }
  El.prototype.getAttribute = function (k) {
    return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null;
  };
  El.prototype.appendChild = function (child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  };
  El.prototype.matchesSimple = function (sel) {
    sel = sel.trim();
    let m = /^#([\w-]+)$/.exec(sel);
    if (m) return this.attrs.id === m[1];
    m = /^\.([\w-]+)$/.exec(sel);
    if (m) return (' ' + (this.attrs['class'] || '') + ' ').indexOf(' ' + m[1] + ' ') >= 0;
    m = /^([a-z0-9]+)?\[([\w-]+)\]$/i.exec(sel);
    if (m) {
      if (m[1] && this.tagName !== m[1].toUpperCase()) return false;
      return Object.prototype.hasOwnProperty.call(this.attrs, m[2]);
    }
    return this.tagName === sel.toUpperCase();
  };
  El.prototype.querySelectorAll = function (sels) {
    const parts = String(sels || '').split(',').map(s => s.trim()).filter(Boolean);
    const res = [];
    for (const node of allNodes) {
      if (node !== body && parts.some(p => node.matchesSimple(p))) res.push(node);
    }
    return res;
  };
  El.prototype.querySelector = function (sels) {
    return this.querySelectorAll(sels)[0] || null;
  };
  El.prototype.addEventListener = function () {};

  const body = new El('body', {}, opts.bodyText || '');
  body.innerText = body.textContent;
  const allNodes = [body];
  if (opts.containerId) add('div', { id: opts.containerId });
  function add(tag, attrs, text, parent) {
    const e = new El(tag, attrs, text);
    (parent || body).appendChild(e);
    allNodes.push(e);
    return e;
  }

  const document = {
    body: body,
    documentElement: new El('html'),
    title: opts.title || '98tang test page',
    readyState: 'complete',
    visibilityState: 'visible',
    addEventListener: function (type, fn) { (document._listeners[type] = document._listeners[type] || []).push(fn); },
    _listeners: {},
    querySelectorAll: (sels) => body.querySelectorAll(sels),
    querySelector: (sels) => body.querySelector(sels)
  };
  const winListeners = {};
  const window = {
    document: document,
    location: { href: opts.url || 'https://www.sehuatang.net/thread-123-1-1.html' },
    localStorage: { getItem: () => null, setItem: () => {} },
    addEventListener: (type, fn) => { (winListeners[type] = winListeners[type] || []).push(fn); },
    Date: FakeDate,
    setTimeout: setT,
    clearTimeout: clearT,
    setInterval: setI,
    clearInterval: clearT,
    MutationObserver: function (cb) {
      this.cb = cb;
      this.disconnected = false;
      this.disconnect = () => { this.disconnected = true; };
      this.observe = (target, config) => { observers.push({ target, config, obs: this }); };
    }
  };
  window.window = window;
  window.self = window;
  window.top = opts.iframe ? {} : window;
  if (!opts.noWebKit) {
    window.webkit = {
      messageHandlers: {
        cloud115: {
          postMessage: (m) => messages.push(JSON.parse(JSON.stringify(m)))
        }
      }
    };
  }

  const ctx = vm.createContext(window);
  vm.runInContext(SRC, ctx, { filename: 'cloud115.js' });
  return { window, document, body, add, messages, observers, advance, setT, setI, clearT,
           fire: (type) => (document._listeners[type] || []).forEach(fn => fn()),
           now: () => fakeNow };
}

console.log('cloud115.js tests');

check('version is 1.0 and global API present', () => {
  const e = makeEnv();
  assert.strictEqual(e.window.SHTCloud115.version, '1.0');
  assert.strictEqual(typeof e.window.SHTCloud115.scan, 'function');
  assert.strictEqual(typeof e.window.SHTCloud115.openPanel, 'function');
});

check('magnet: &amp; decoding, Chinese brackets, mixed case, 40-hex & 32-base32, hash dedupe', () => {
  const e = makeEnv();
  const text = [
    '【MAGNET:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&amp;dn=Movie.A.mp4&amp;tr=udp%3A%2F%2Ftracker】',
    'magnet:?xt=urn:btih:0123456789ABCDEF0123456789ABCDEF01234567&dn=Other.Name.mkv，',
    '（magnet:?xt=urn:btih:ABCDEFGHIJKLMNOPQRSTUVWXYZ234567&dn=Base32）',
    '磁力：Magnet:?xt=urn:btih:abcdefghijklmnopqrstuvwxyz234567&dn=lower'
  ].join('\n');
  const links = e.window.SHTCloud115.extract(text);
  assert.strictEqual(links.length, 2);
  assert.ok(links[0].indexOf('&dn=Movie.A.mp4&tr=') > 0, 'HTML entity decoded: ' + links[0]);
  assert.ok(links[0].toLowerCase().indexOf('magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567') === 0);
  assert.ok(links[1].indexOf('magnet:?xt=urn:btih:ABCDEFGHIJKLMNOPQRSTUVWXYZ234567&dn=Base32') === 0);
  assert.ok(links[1].endsWith('&dn=Base32'), 'no trailing Chinese bracket: ' + links[1]);
});

check('ed2k with Chinese filename, | delimiters, p= params, closing / intact', () => {
  const e = makeEnv();
  const text = [
    'ed2k://|file|国产.电影.2024.1080p.蓝光.mkv|1234567890|0123456789abcdef0123456789abcdef|/',
    '【ed2k://|file|测试|42|ABCDEF0123456789ABCDEF0123456789|p=192.168.1.1:4662|/】',
    'ed2k://|file|dup|42|abcdef0123456789abcdef0123456789|/'
  ].join('，');
  const links = e.window.SHTCloud115.extract(text);
  assert.strictEqual(links.length, 2);
  assert.strictEqual(links[0], 'ed2k://|file|国产.电影.2024.1080p.蓝光.mkv|1234567890|0123456789abcdef0123456789abcdef|/');
  assert.strictEqual(links[1], 'ed2k://|file|测试|42|ABCDEF0123456789ABCDEF0123456789|p=192.168.1.1:4662|/');
});

check('a[href] + data-* only keeps magnet/ed2k/115 share links; http/mp4/torrent/images/forum links dropped', () => {
  const e = makeEnv();
  e.add('a', { href: 'magnet:?xt=urn:btih:1111111111111111111111111111111111111111&amp;dn=X' });
  e.add('a', { href: 'https://115.com/s/abc123?pass=xyz&amp;foo=1' });
  e.add('a', { href: 'https://cdn.example.com/movie/part01.mp4?token=aa' });
  e.add('a', { href: 'http://files.example.com/a.torrent' });
  e.add('a', { href: 'https://img.example.com/cover.jpg' });
  e.add('a', { href: 'https://img.example.com/cover.png?x=1' });
  e.add('a', { href: 'https://www.sehuatang.net/forum.php?mod=viewthread&tid=999' });
  e.add('a', { href: 'https://www.sehuatang.net/thread-123-1-1.html' });
  e.add('a', { href: 'https://115.com/?ct=file' });
  e.add('div', { 'data-clipboard-text': 'magnet:?xt=urn:btih:2222222222222222222222222222222222222222' });
  e.add('div', { 'data-url': 'https://115cdn.com/s/xyz' });
  e.add('div', { 'data-link': 'https://anxia.com/s/foo' });
  const links = e.window.SHTCloud115.scan().links;
  assert.strictEqual(links.length, 5, 'got: ' + JSON.stringify(links));
  assert.ok(links.indexOf('https://115.com/s/abc123?pass=xyz&foo=1') >= 0);
  assert.ok(links.indexOf('https://115cdn.com/s/xyz') >= 0);
  assert.ok(links.indexOf('https://anxia.com/s/foo') >= 0);
  assert.ok(!links.some(u => /\.mp4|\.torrent|\.jpg|\.png|forum\.php|thread-123|115\.com\/\?/.test(u)), 'no http/other links: ' + JSON.stringify(links));
});

check('download-labeled container still ignores plain http links; only magnet/ed2k/115 kept', () => {
  const e = makeEnv();
  const labeled = e.add('div', { title: '下载链接' });
  e.add('a', { href: 'https://dl.example.com/get?id=42' }, '', labeled);
  e.add('a', { href: 'ed2k://|file|x.mkv|1024|0123456789abcdef0123456789abcdef|/' }, '', labeled);
  const links = e.window.SHTCloud115.scan().links;
  assert.deepStrictEqual(Array.from(links), ['ed2k://|file|x.mkv|1024|0123456789abcdef0123456789abcdef|/']);
});

check('cap at 200 links', () => {
  const e = makeEnv();
  const lines = [];
  for (let i = 0; i < 260; i++) {
    lines.push('magnet:?xt=urn:btih:' + String(i).padStart(40, '0'));
  }
  const links = e.window.SHTCloud115.extract(lines.join('\n'));
  assert.strictEqual(links.length, 200);
});

check('detected payload shape, signature dedupe, throttle, and openSheet', () => {
  const e = makeEnv({ bodyText: 'magnet:?xt=urn:btih:3333333333333333333333333333333333333333' });
  assert.strictEqual(e.messages.length, 1, 'initial detected post');
  const m = e.messages[0];
  assert.strictEqual(m.type, 'detected');
  assert.strictEqual(m.count, 1);
  assert.strictEqual(m.links.length, 1);
  assert.strictEqual(m.url, 'https://www.sehuatang.net/thread-123-1-1.html');
  assert.strictEqual(m.title, '98tang test page');
  e.fire('load');
  e.advance(3000);
  assert.strictEqual(e.messages.length, 1, 'identical content must not re-post');
  e.window.SHTCloud115.openPanel();
  assert.strictEqual(e.messages.length, 2);
  assert.deepStrictEqual(e.messages[1], { type: 'openSheet' });
  e.body.textContent = 'magnet:?xt=urn:btih:4444444444444444444444444444444444444444';
  e.body.innerText = e.body.textContent;
  e.advance(6000);
  assert.strictEqual(e.messages.length, 3, 'changed set must post');
  assert.strictEqual(e.messages[2].links[0], 'magnet:?xt=urn:btih:4444444444444444444444444444444444444444');
  e.advance(6000);
  assert.strictEqual(e.messages.length, 3, 'no spam after change');
});

check('scan() force-posts even with unchanged signature and returns state', () => {
  const e = makeEnv({ bodyText: 'magnet:?xt=urn:btih:5555555555555555555555555555555555555555' });
  const before = e.messages.length;
  const state = e.window.SHTCloud115.scan();
  assert.strictEqual(state.count, 1);
  assert.strictEqual(state.url, e.window.location.href);
  assert.strictEqual(state.title, e.document.title);
  assert.strictEqual(e.messages.length, before + 1);
  assert.strictEqual(e.messages[before].type, 'detected');
});

check('iframe subframe does not auto-post; main-frame only for automatic detection', () => {
  const e = makeEnv({ iframe: true, bodyText: 'magnet:?xt=urn:btih:6666666666666666666666666666666666666666' });
  assert.strictEqual(e.messages.length, 0);
  const state = e.window.SHTCloud115.scan();
  assert.strictEqual(state.count, 1);
  assert.strictEqual(e.messages.length, 1);
});

check('no webkit / non-WKWebView environment is safe', () => {
  const e = makeEnv({ noWebKit: true, bodyText: 'magnet:?xt=urn:btih:7777777777777777777777777777777777777777' });
  assert.strictEqual(e.window.SHTCloud115.scan().count, 1);
  e.window.SHTCloud115.openPanel();
});

check('bounded observer is container-scoped and disconnects after idle', () => {
  const e = makeEnv({ containerId: 'postlist' });
  e.fire('load');
  assert.strictEqual(e.observers.length, 1, 'exactly one observer');
  assert.strictEqual(e.observers[0].target.attrs.id, 'postlist');
  assert.strictEqual(e.observers[0].obs.disconnected, false);
  e.advance(40000);
  assert.strictEqual(e.observers[0].obs.disconnected, true, 'observer disconnected on idle');
});

console.log('\n' + passed + ' assertions passed');
