/* 115-compatible download link auto-detection bridge (WKWebView).
 * Inject at .atDocumentStart, forMainFrameOnly: false.
 * Posts detected link sets to window.webkit.messageHandlers.cloud115.
 * Intentionally avoids any global MutationObserver: only bounded timers and
 * (when present) a narrow, self-disconnecting container observer.
 */
(function () {
  'use strict';

  if (window.SHTCloud115 || window.__shtCloud115Loaded) return;
  window.__shtCloud115Loaded = true;

  var VERSION = '1.0';
  var HANDLER = 'cloud115';
  var MAX_LINKS = 200;
  var DEBOUNCE_MS = 800;
  var MIN_POST_INTERVAL_MS = 2000;
  var POLL_INTERVAL_MS = 4000;
  var ACTIVE_WINDOW_MS = 60000;
  var OBSERVER_IDLE_MS = 30000;
  var LOAD_START = Date.now();

  var ATTRS = ['href', 'data-clipboard-text', 'data-url', 'data-link'];
  var CANDIDATE_SELECTOR = 'a[href], [data-clipboard-text], [data-url], [data-link]';
  var OBSERVE_SELECTORS = ['#threadlist', '#postlist', '.plc'];

  /* 40-hex or 32-base32 btih, followed by clean &-separated params. */
  var MAGNET_RE = /magnet:\?xt=urn:btih:([0-9a-f]{40}|[a-z2-7]{32})(?:&[^\s"'<>()\[\]{}（）【】《》「」『』，。、；：！？]*)?/gi;
  /* Classic ed2k file link, must end with the '/' terminator (optional p=/h= params). */
  var ED2K_RE = /ed2k:\/\/\|file\|([^|"'\s<>]+?)\|(\d+)\|([0-9a-f]{32})\|([^"'\s<>]*?\/)/gi;
  var HTTP_RE = /https?:\/\/[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::\d+)?(?:\/[^\s"'<>()\[\]{}（）【】《》「」『』，。、；：！？]*)?/gi;

  var S115_TEST_RE = /^https?:\/\/(?:www\.)?(?:115|115cdn|anxia)\.(?:com|net)\//i;
  var DL_EXT_RE = /\.(?:mp4|mkv|avi|mov|ts|m2ts|wmv|rmvb|flv|webm|torrent|zip|rar|7z|iso)(?:\?[^/?#]*)?(?:#.*)?$/i;
  var IMG_EXT_RE = /\.(?:jpe?g|png|gif|webp|bmp|svg|ico|tiff?)(?:\?[^/?#]*)?(?:#.*)?$/i;
  var FORUM_PAGE_RE = /(?:\.(?:html?|php|asp|aspx)(?:\?|$)|forum\.php|viewthread\.php|thread-\d+|forum-\d+)/i;
  var DL_WORDS_RE = /(下载|磁力|网盘|附件|离线|迅雷|ed2k|magnet|download|115)/i;
  var ENTITY_RE = /&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);?/gi;
  var NAMED_ENTITIES = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    ndash: '\u2013', mdash: '\u2014', hellip: '\u2026', times: '\u00d7'
  };
  var TRAIL_RE = /(?:&+|[\s"'`，。、；：！？,.;:!?\)\]\}）】》」』~])+$/;

  var lastSignature = null;
  var lastPostAt = 0;
  var debounceTimer = null;
  var makeupTimer = null;
  var cleaned = false;

  function decodeEntities(s) {
    if (!s || s.indexOf('&') < 0) return s || '';
    return s.replace(ENTITY_RE, function (whole, ent) {
      var low = ent.toLowerCase();
      if (low.charAt(0) === '#') {
        var code = low.charAt(1) === 'x' ? parseInt(low.slice(2), 16) : parseInt(low.slice(1), 10);
        if (isFinite(code) && code > 0 && code <= 0x10ffff) {
          try { return String.fromCodePoint(code); } catch (e) { return whole; }
        }
        return whole;
      }
      return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, low) ? NAMED_ENTITIES[low] : whole;
    });
  }

  function cleanUrl(s) {
    s = decodeEntities(String(s || '')).trim().replace(/^["'`\[\(（【《「『]+/, '');
    var prev;
    do { prev = s; s = s.replace(TRAIL_RE, ''); } while (s !== prev);
    return s;
  }

  function isMainFrame() {
    try { return window.top === window.self; } catch (e) { return false; }
  }

  function post(payload) {
    try {
      var h = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers[HANDLER];
      if (h && typeof h.postMessage === 'function') h.postMessage(payload);
    } catch (e) {}
  }

  function hasDownloadContext(el) {
    var cur = el;
    var depth = 0;
    while (cur && cur.nodeType === 1 && depth < 4) {
      if (cur === document.body || cur === document.documentElement) break;
      var text = '';
      try {
        text = [cur.getAttribute && cur.getAttribute('aria-label'),
                cur.getAttribute && cur.getAttribute('title'),
                cur.textContent].join(' ');
      } catch (e) {}
      if (DL_WORDS_RE.test(text)) return true;
      cur = cur.parentElement || cur.parentNode;
      depth++;
    }
    return false;
  }

  function addLink(kind, key, url, out, seen) {
    if (!url || seen[key]) return;
    seen[key] = true;
    if (out.length >= MAX_LINKS) return;
    out.push(url);
  }

  function extractFromText(raw, ctx, out, seen) {
    var text = decodeEntities(raw);
    if (!text) return;
    var segments = ctx === null ? text.split(/\r?\n/) : [text];
    for (var s = 0; s < segments.length; s++) {
      var seg = segments[s];
      if (!seg) continue;
      var labeled = ctx === null ? DL_WORDS_RE.test(seg) : ctx;
      var found = [];

      MAGNET_RE.lastIndex = 0;
      var m;
      while ((m = MAGNET_RE.exec(seg))) found.push({ i: m.index, kind: 'magnet', raw: m[0], m: m });
      ED2K_RE.lastIndex = 0;
      while ((m = ED2K_RE.exec(seg))) found.push({ i: m.index, kind: 'ed2k', raw: m[0], m: m });
      HTTP_RE.lastIndex = 0;
      while ((m = HTTP_RE.exec(seg))) found.push({ i: m.index, kind: 'http', raw: m[0], m: m });
      found.sort(function (a, b) { return a.i - b.i; });

      for (var k = 0; k < found.length; k++) {
        var hit = found[k];
        if (hit.kind === 'magnet') {
          addLink('magnet', 'm:' + hit.m[1].toLowerCase(), cleanUrl(hit.raw), out, seen);
        } else if (hit.kind === 'ed2k') {
          addLink('ed2k', 'e:' + hit.m[3].toLowerCase(), cleanUrl(hit.raw), out, seen);
        } else {
          var u = cleanUrl(hit.raw);
          if (!u || IMG_EXT_RE.test(u)) continue;
          if (S115_TEST_RE.test(u)) {
            addLink('http', 'u:' + u, u, out, seen);
          } else if (DL_EXT_RE.test(u) || (labeled && !FORUM_PAGE_RE.test(u))) {
            addLink('http', 'u:' + u, u, out, seen);
          }
        }
      }
    }
  }

  function collect() {
    var links = [];
    var seen = Object.create(null);
    try {
      var els = document.querySelectorAll(CANDIDATE_SELECTOR);
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        var ctx = hasDownloadContext(el);
        for (var j = 0; j < ATTRS.length; j++) {
          var val = el.getAttribute ? el.getAttribute(ATTRS[j]) : el[ATTRS[j]];
          if (val) extractFromText(String(val), ctx, links, seen);
        }
      }
    } catch (e) {}
    try {
      var body = document.body;
      var txt = body ? ((typeof body.innerText === 'string' && body.innerText) || body.textContent || '') : '';
      if (txt) extractFromText(txt, null, links, seen);
    } catch (e) {}
    if (links.length > MAX_LINKS) links.length = MAX_LINKS;
    return {
      links: links,
      count: links.length,
      url: String(location.href || ''),
      title: String(document.title || '')
    };
  }

  function signatureOf(state) {
    return state.url + '\u0000' + state.links.join('\u0000');
  }

  function makePayload(state) {
    return {
      type: 'detected',
      links: state.links,
      count: state.count,
      url: state.url,
      title: state.title
    };
  }

  function deliver(state, sig) {
    post(makePayload(state));
    lastSignature = sig;
    lastPostAt = Date.now();
  }

  /* Automatic detection: main frame only, signature-changed only, >=2s apart. */
  function sendDetected(force) {
    var state = collect();
    var sig = signatureOf(state);
    if (!force) {
      if (sig === lastSignature) return false;
      if (!isMainFrame()) return false;
      var wait = MIN_POST_INTERVAL_MS - (Date.now() - lastPostAt);
      if (wait > 0) {
        if (makeupTimer) clearTimeout(makeupTimer);
        makeupTimer = setTimeout(function () {
          makeupTimer = null;
          sendDetected(false);
        }, wait);
        return false;
      }
    }
    if (makeupTimer) { clearTimeout(makeupTimer); makeupTimer = null; }
    deliver(state, sig);
    return true;
  }

  function scheduleScan() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function () {
      debounceTimer = null;
      sendDetected(false);
    }, DEBOUNCE_MS);
  }

  function setupBoundedObserver() {
    if (typeof MutationObserver !== 'function') return;
    var target = null;
    for (var i = 0; i < OBSERVE_SELECTORS.length; i++) {
      try { target = document.querySelector(OBSERVE_SELECTORS[i]); } catch (e) {}
      if (target) break;
    }
    if (!target) return;
    var obs;
    try {
      obs = new MutationObserver(function () {
        lastChange = Date.now();
        scheduleScan();
      });
      obs.observe(target, { childList: true, subtree: true, characterData: true });
    } catch (e) { return; }
    var lastChange = Date.now();
    var idleCheck = setInterval(function () {
      var now = Date.now();
      if (now - lastChange > OBSERVER_IDLE_MS || now - LOAD_START > ACTIVE_WINDOW_MS) {
        try { obs.disconnect(); } catch (e) {}
        clearInterval(idleCheck);
      }
    }, 5000);
  }

  function start() {
    if (cleaned) return;
    if (document.readyState !== 'loading') {
      sendDetected(false);
    } else {
      try { document.addEventListener('DOMContentLoaded', scheduleScan); } catch (e) {}
    }
    try {
      document.addEventListener('load', function () {
        setTimeout(function () { sendDetected(false); }, 1500);
        setTimeout(function () { sendDetected(false); }, 2500);
      });
      document.addEventListener('hashchange', scheduleScan);
    } catch (e) {}
    try { window.addEventListener('popstate', scheduleScan); } catch (e) {}

    var poll = setInterval(function () {
      var now = Date.now();
      if (now - LOAD_START > ACTIVE_WINDOW_MS) { clearInterval(poll); return; }
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      sendDetected(false);
    }, POLL_INTERVAL_MS);

    setupBoundedObserver();

    try {
      window.addEventListener('pagehide', function () {
        cleaned = true;
        clearInterval(poll);
        if (debounceTimer) clearTimeout(debounceTimer);
        if (makeupTimer) clearTimeout(makeupTimer);
      });
    } catch (e) {}
  }

  /* Public API: native can call scan() / openPanel() via evaluateJavaScript. */
  window.SHTCloud115 = {
    version: VERSION,
    scan: function () {
      var state = collect();
      var sig = signatureOf(state);
      deliver(state, sig);
      return state;
    },
    openPanel: function () {
      post({ type: 'openSheet' });
    },
    extract: function (text) {
      var out = [];
      var seen = Object.create(null);
      extractFromText(String(text || ''), null, out, seen);
      return out.slice(0, MAX_LINKS);
    }
  };

  
  /* 网页内 ⚡ 快捷菜单入口：inject.js 每次新建 #__qa 时补一个「115下载」按钮 */
  function injectQuickEntry() {
    try {
      var wrap = document.getElementById('__qa');
      if (!wrap) return;
      var list = wrap.querySelector('.qa-list');
      if (!list || wrap.getAttribute('data-c115') === '1') return;
      wrap.setAttribute('data-c115', '1');
      var item = document.createElement('div');
      item.className = 'qa-item c115-item';
      item.innerHTML = '<i>☁️</i><span>115下载</span>';
      item.addEventListener('click', function (e) {
        e.stopPropagation();
        e.preventDefault();
        wrap.classList.remove('open');
        openPanelSafe();
      }, true);
      list.appendChild(item);
    } catch (e) {}
  }
  function openPanelSafe() {
    if (window.SHTCloud115) window.SHTCloud115.openPanel();
  }
  function scheduleQuickEntry() {
    injectQuickEntry();
    setTimeout(injectQuickEntry, 800);
    setTimeout(injectQuickEntry, 2000);
  }
  try { document.addEventListener('DOMContentLoaded', scheduleQuickEntry); } catch (e) {}
  try {
    var qObs = new MutationObserver(function () { injectQuickEntry(); });
    var qBoot = function () { if (document.body) qObs.observe(document.body, { childList: true }); };
    if (document.body) qBoot(); else document.addEventListener('DOMContentLoaded', qBoot);
    setTimeout(function () { try { qObs.disconnect(); } catch (e) {} }, 30000);
  } catch (e) {}
  scheduleQuickEntry();

  start();
})();
