/* 色花堂 App 注入脚本 v3
   包含：皮肤注入 / 手机模板纠正 / 快捷按钮 / 屏蔽用户 / 诊断回执
   刻意保持轻量，不使用全局 MutationObserver */
(function () {
  'use strict';
  if (window.__sht) return;
  window.__sht = 1;
  function initEarlyPrefs() {
    var root = document.documentElement;
    var hOn = true;
    var htOn = true;
    try {
      hOn = localStorage.getItem('sht_hphoto_pref') !== '0';
    } catch (e) {}
    try {
      htOn = localStorage.getItem('sht_hthreads_pref') !== '0';
    } catch (e) {}
    window.__sht_hphoto_on = hOn;
    window.__sht_hthreads_on = htOn;
    if (root && root.classList) {
      if (hOn) root.classList.add('sht-hphoto');
      else root.classList.remove('sht-hphoto');
      try {
        var _th = localStorage.getItem('sht_theme_pref') || 'light';
        if (_th === 'dark') root.classList.add('sht-dark');
        else if (_th === 'eyecare') root.classList.add('sht-eyecare');
      } catch (e) {}
    }
  }
  initEarlyPrefs();

  var CSS = `__CSS__`;

  /* ---------- 工具 ---------- */
  function tid() {
    var m = location.search.match(/[?&]tid=(\d+)/);
    if (m) return m[1];
    var n = location.pathname.match(/thread-(\d+)-/);
    return n ? n[1] : null;
  }
  function pick(sels) {
    for (var i = 0; i < sels.length; i++) {
      var e = document.querySelector(sels[i]);
      if (e) return e;
    }
    return null;
  }
  function store(k, v) {
    if (v === undefined) {
      try { return JSON.parse(localStorage.getItem(k) || '{}'); } catch (e) { return {}; }
    }
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
  }
  function formhash() {
    try { if (window.formhash) return String(window.formhash); } catch (e) {}
    var f = document.querySelector('input[name="formhash"]');
    if (f && f.value) return f.value;
    var m = document.querySelector('meta[name="formhash"]');
    if (m && m.content) return m.content;
    var ss = document.querySelectorAll('script:not([src])');
    for (var i = 0; i < ss.length; i++) {
      var r = (ss[i].textContent || '').match(/(?:formhash|verifyhash)\s*=\s*['"]([0-9a-zA-Z]{8})['"]/);
      if (r) return r[1];
    }
    return '';
  }

  var tTimer = null;
  function toast(msg) {
    var el = document.getElementById('__toast');
    if (!el) {
      el = document.createElement('div');
      el.id = '__toast';
      (document.body || document.documentElement).appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(tTimer);
    tTimer = setTimeout(function () { el.classList.remove('show'); }, 1600);
  }


  /* ---------- 1. 皮肤 ---------- */
  function paint() {
    if (!document.getElementById('__sht_css') && CSS) {
      var st = document.createElement('style');
      st.id = '__sht_css';
      st.textContent = CSS;
      (document.head || document.documentElement).appendChild(st);
    }

    // 不覆盖站点自己的 viewport（加 viewport-fit=cover 会让站点头部高度算错）
    if (!document.querySelector('meta[name="viewport"]')) {
      var vp = document.createElement('meta');
      vp.name = 'viewport';
      vp.content = 'width=device-width, initial-scale=1.0';
      (document.head || document.documentElement).appendChild(vp);
    }
  }

  /* ---------- 2. 桌面模板纠正 ---------- */
  function forceMobile() {
    try {
      if (!/(^|;\s*)mobile=/.test(document.cookie)) {
        document.cookie = 'mobile=2; path=/; max-age=2592000';
      }
      var isDesktop = document.querySelector('#wp') && document.querySelector('#nv') &&
                      !document.querySelector('.n5_tbys');
      if (!isDesktop) return;
      var tries = parseInt(sessionStorage.getItem('__sht_m') || '0', 10);
      if (tries >= 2) return;
      sessionStorage.setItem('__sht_m', String(tries + 1));
      var u = new URL(location.href);
      if (u.searchParams.get('mobile') !== '2') {
        u.searchParams.set('mobile', '2');
        location.replace(u.toString());
      } else {
        location.replace('/forum.php?mobile=2');
      }
    } catch (e) {}
  }

  /* ---------- 3. 广告点击拦截 ---------- */
  function killAdClicks() {
    document.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a') : null;
      if (!a) return;
      if (a.closest('.show-text, .show-text3, .show-text4, [class*="show-text"], .n5_tbxj') ||
          a.matches('.js-appJump, .js-randomBg')) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);
  }

  /* ---------- 4. 收藏 ---------- */
  function doFav(t, nativeEl, btn) {
    var s = store('sht_fav');
    if (nativeEl) {
      nativeEl.click();
      if (s[t]) delete s[t]; else s[t] = 1;
      store('sht_fav', s);
      btn.classList.toggle('on');
      toast(s[t] ? '已收藏' : '已取消收藏');
      return;
    }
    var h = formhash();
    if (!h) { toast('请先登录'); return; }
    fetch('home.php?mod=spacecp&ac=favorite&type=thread&id=' + t +
          '&formhash=' + encodeURIComponent(h) +
          '&infloat=yes&handlekey=k_favorite&inajax=1&ajaxtarget=fwin_content_k_favorite',
          { credentials: 'same-origin' })
      .then(function (r) { return r.text(); })
      .then(function (txt) {
        if (txt.indexOf('信息收藏成功') >= 0) { s[t] = 1; store('sht_fav', s); btn.classList.add('on'); toast('已收藏'); }
        else if (txt.indexOf('重复收藏') >= 0) { s[t] = 1; store('sht_fav', s); btn.classList.add('on'); toast('已经收藏过了'); }
        else { toast('收藏失败，请检查登录'); }
      })
      .catch(function () { toast('收藏请求失败'); });
  }

  /* ---------- 5. 快捷按钮 ---------- */
  function quick() {
    if (document.getElementById('__qa')) return;
    var t = tid();
    if (!t && !document.querySelector('.plc')) return;

    var favEl = pick(['#k_favorite', 'a[href*="ac=favorite"]', 'a[href*="action=favorite"]']);
    var rateEl = pick(['#ak_rate', 'a[href*="mod=rate"]', 'a[href*="action=rate"]']);
    var payEl = pick(['a[href*="action=pay"]', 'a[href*="action=buy"]']);
    var repEl = pick(['.locked a[href*="action=reply"]', 'a[href*="action=reply"]']);
    var attEl = pick(['[id^="attach_"]', 'dl.tattl', 'a[href*="mod=attachment"]']);
    var magEl = null;
    var cands = document.querySelectorAll('.blockcode, div.blockcode, blockquote');
    for (var i = 0; i < cands.length; i++) {
      if (/magnet:\?xt=urn:btih/i.test(cands[i].textContent || '')) { magEl = cands[i]; break; }
    }

    var items = [];
    if (window.SHTManualBlock) items.push({ icon: '🚫', label: '屏蔽广告', run: function () { window.SHTManualBlock.enterPick(); } });
    items.push({ icon: '★', label: '收藏', on: !!store('sht_fav')[t], run: function (b) { doFav(t, favEl, b); } });
    if (rateEl) items.push({ icon: '👍', label: '评分', on: !!store('sht_rate')[t], run: function (b) {
      rateEl.click(); var s = store('sht_rate'); s[t] = 1; store('sht_rate', s); b.classList.add('on'); } });
    if (payEl) items.push({ icon: '💰', label: '购买', run: function () { payEl.click(); } });
    if (repEl) items.push({ icon: '🔒', label: '回复', run: function () { repEl.click(); } });
    if (magEl) items.push({ icon: '🧲', label: '磁力', run: function () { magEl.scrollIntoView({ behavior: 'smooth', block: 'center' }); } });
    if (attEl) items.push({ icon: '📎', label: '附件', run: function () { attEl.scrollIntoView({ behavior: 'smooth', block: 'center' }); } });

    var wrap = document.createElement('div');
    wrap.id = '__qa';
    var list = document.createElement('div');
    list.className = 'qa-list';

    items.forEach(function (it) {
      var b = document.createElement('div');
      b.className = 'qa-item' + (it.on ? ' on' : '');
      b.innerHTML = '<i>' + it.icon + '</i><span>' + it.label + '</span>';
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        try { it.run(b); } catch (err) { toast('操作失败'); }
      });
      list.appendChild(b);
    });

    var fab = document.createElement('div');
    fab.className = 'qa-fab';
    fab.textContent = '⚡';
    fab.addEventListener('click', function (e) { e.stopPropagation(); wrap.classList.toggle('open'); });

    wrap.appendChild(list);
    wrap.appendChild(fab);
    (document.body || document.documentElement).appendChild(wrap);
    try {
      if (typeof CustomEvent === 'function') {
        document.dispatchEvent(new CustomEvent('sht:qa-ready'));
      }
    } catch (e) {}

    document.addEventListener('click', function (e) {
      var w = document.getElementById('__qa');
      if (w && e.target && w.contains(e.target)) return;
      if (w) w.classList.remove('open');
    }, true);
  }

  /* ---------- 6. 屏蔽用户 ---------- */
  function uidOf(a) {
    if (!a) return null;
    var h = a.getAttribute('href') || '';
    var m = h.match(/uid=(\d+)/) || h.match(/space-uid-(\d+)/);
    return m ? m[1] : null;
  }

  function blocks() {
    var blk = store('sht_block');
    var posts = document.querySelectorAll('.plc');
    for (var i = 0; i < posts.length; i++) {
      var p = posts[i];
      var a = p.querySelector('.n5_nrhyxx a[href*="uid="], .authi a[href*="uid="]');
      var uid = uidOf(a);
      if (!uid) continue;
      var name = (a.textContent || '').trim().slice(0, 12) || '该用户';

      if (blk[uid] && p.getAttribute('data-ppb') !== '1') {
        p.setAttribute('data-ppb', '1');
        p.classList.add('pp-blocked');
        var bar = document.createElement('div');
        bar.className = 'pp-unblock';
        bar.textContent = '已屏蔽 ' + (blk[uid].n || name) + ' · 点此展开';
        bar.addEventListener('click', function (ev) {
          ev.stopPropagation();
          this.parentNode.classList.remove('pp-blocked');
          this.remove();
        });
        p.insertBefore(bar, p.firstChild);
      }

      if (!p.querySelector('.pp-blockbtn')) {
        var host = p.querySelector('.n5_zthfcz') || p.querySelector('.hm') || p.querySelector('.n5_nrhyxx');
        if (!host) continue;
        var b = document.createElement('span');
        b.className = 'pp-blockbtn' + (blk[uid] ? ' on' : '');
        b.textContent = '🙈 ' + (blk[uid] ? '已屏蔽' : '屏蔽');
        (function (uid, name, b, p) {
          b.addEventListener('click', function (ev) {
            ev.preventDefault(); ev.stopPropagation();
            var cur = store('sht_block');
            if (cur[uid]) {
              delete cur[uid];
              b.classList.remove('on'); b.textContent = '🙈 屏蔽'; toast('已取消屏蔽');
            } else {
              cur[uid] = { n: name };
              b.classList.add('on'); b.textContent = '🙈 已屏蔽'; toast('已屏蔽 ' + name);
            }
            store('sht_block', cur);
            p.classList.remove('pp-blocked');
            var old = p.querySelector('.pp-unblock');
            if (old) old.remove();
            p.removeAttribute('data-ppb');
            setTimeout(blocks, 60);
          });
        })(uid, name, b, p);
        host.appendChild(b);
      }
    }
  }

  /* ---------- 7. 诊断 ---------- */
  function rectOf(el) {
    if (!el) return null;
    return el.getBoundingClientRect();
  }
  function isVisible(el) {
    if (!el) return false;
    var cs = getComputedStyle(el);
    var r = rectOf(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' &&
           parseFloat(cs.opacity || '1') > 0 && !!r && r.width > 0 && r.height > 0;
  }
  function fixedBar() {
    var b = pick(['.n5_tbys', '.n5_tbysx', '.n5_tbfx']);
    if (!b) return null;
    var cs = getComputedStyle(b);
    var r = rectOf(b);
    if (!r || r.height < 24 || r.bottom <= 0) return null;
    if (cs.position === 'fixed' || cs.position === 'sticky') return b;
    return null;
  }
  function catBar() {
    return pick(['.n5_ztflsx', '.n5_ztsx', '.n5_zdtys .cat', '.n5_zdtys .flsx']);
  }
  function sortBar() {
    return pick(['.n5_zdtys', '.n5_ztflsx']);
  }

  function topBelowBarInfo() {
    var bar = fixedBar();
    var bottom = bar ? rectOf(bar).bottom : 45;
    var best = null, bestTop = Infinity;
    var all = document.getElementsByTagName('*');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el === bar || (bar && bar.contains(el))) continue;
      var tag = el.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'HTML' || tag === 'BODY' || tag === 'META' || tag === 'LINK') continue;
      var cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || (parseFloat(cs.opacity || '1') || 0) <= 0.01) continue;
      var r = el.getBoundingClientRect();
      if (r.height < 10 || r.width < 10) continue;
      if (r.top < bottom - 15 || r.top > bottom + 80) continue;
      if (r.top < bestTop || (Math.abs(r.top - bestTop) < 2 && r.width * r.height > (best ? best.getBoundingClientRect().width * best.getBoundingClientRect().height : 0))) {
        best = el; bestTop = r.top;
      }
    }
    if (!best) return '无 bottom=' + Math.round(bottom);
    var cls = (best.className && typeof best.className === 'string') ? ('.' + best.className.trim().split(/\s+/).slice(0, 2).join('.')) : '';
    return best.tagName.toLowerCase() + (best.id ? '#' + best.id : '') + cls +
           ' top=' + Math.round(bestTop) + ' h=' + Math.round(best.getBoundingClientRect().height) +
           ' ' + getComputedStyle(best).position;
  }

  function headInfo() {
    var b = fixedBar() || document.querySelector('.n5_tbys');
    if (!b) return '无头部';
    var cs = getComputedStyle(b);
    var r = rectOf(b);
    return cs.position + ' bottom=' + Math.round(r.bottom) + ' h=' + Math.round(r.height);
  }

  function catInfo() {
    var c = catBar();
    if (!c) return '无分类栏';
    var cs = getComputedStyle(c);
    var r = rectOf(c);
    return 'top=' + Math.round(r.top) + ' h=' + Math.round(r.height) +
           ' ' + cs.position + ' ' + (isVisible(c) ? '可见' : '隐藏');
  }

  function firstTop() {
    var c = catBar() || sortBar();
    if (c) return (c.className || c.tagName.toLowerCase()) +
                 ' top=' + Math.round(rectOf(c).top);
    var b = fixedBar();
    if (b) {
      var kids = document.body.children;
      for (var i = 0; i < kids.length; i++) {
        var el = kids[i];
        if (el === b) continue;
        var tag = el.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'LINK' || tag === 'META') continue;
        var r = rectOf(el);
        if (!r || r.height < 24) continue;
        return tag.toLowerCase() + ' top=' + Math.round(r.top);
      }
    }
    return '—';
  }

  function ping() {
    window.__shtReport = report;
    try { window.webkit.messageHandlers.sht.postMessage({ ok: 1 }); } catch (e) {}
  }

  function report() {
    var ads = document.querySelectorAll('.show-text, .show-text3, .show-text4');
    var visAds = 0;
    for (var i = 0; i < ads.length; i++) {
      if (ads[i].offsetParent !== null) visAds++;
    }
    var tpl = document.querySelector('.n5_tbys') ? '手机版 ✓'
            : (document.querySelector('#wp') ? '桌面版 ✗' : '未知');
    var items = [
      ['模板', tpl],
      ['视口', window.innerWidth + ' × ' + window.innerHeight],
      ['样式注入', document.getElementById('__sht_css') ? '是 ✓' : '否 ✗'],
      ['帖子卡片', String(document.querySelectorAll('.n5_htmk').length)],
      ['楼层', String(document.querySelectorAll('.plc').length)],
      ['广告位(剩/总)', visAds + ' / ' + ads.length],
      ['快捷按钮', document.getElementById('__qa') ? '有 ✓' : '无 ✗'],
      ['头部', headInfo()],
      ['分类栏', catInfo()],
      ['顶栏下元素', topBelowBarInfo()],
      ['首块', firstTop()],
      ['滚动Y', String(Math.round(window.pageYOffset || document.documentElement.scrollTop || 0))],
      ['补偿bodyPt', String(getComputedStyle(document.body).paddingTop)],
      ['布局错误', window.__sht_layout_err || '无'],
      ['脚本版本', 'v3.4']
    ];
    window.__shtReport = report;
    try { window.webkit.messageHandlers.sht.postMessage({ ok: 1, items: items }); } catch (e) {}
  }


  /* ---------- 8. 头部遮挡自愈（文档绝对坐标计算，不受当前滚动位置影响） ---------- */
  var TOP_GAP = 4;
  var MAX_OFFSET = 200;
  var lastUrl = '';
  var bodyOrigInline = '';
  var bodyOrigPrio = '';
  var bodyCaptured = false;
  var fixedTouched = [];   /* {el, value, priority} 调整过的 fixed/sticky 元素原始 inline top */

  function scrollTopVal() {
    return window.pageYOffset || (document.documentElement && document.documentElement.scrollTop) || (document.body && document.body.scrollTop) || 0;
  }

  function docTopOf(el, sy) {
    return el.getBoundingClientRect().top + sy;
  }

  function isOwnOverlay(el) {
    if (!el) return false;
    if (el.id === '__qa' || el.id === '__toast' || el.id === '__sht_settings' || el.id === '__sht_css') return true;
    if (el.classList && (el.classList.contains('ese-quick-button-container') ||
        el.classList.contains('ese-filter-container') ||
        el.classList.contains('ese-config-panel-container') ||
        el.classList.contains('ese-loading-indicator'))) return true;
    return false;
  }

  function isTopBarCandidate(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var tag = el.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'HTML' || tag === 'BODY') return false;
    var cs = getComputedStyle(el);
    if (cs.position !== 'fixed' && cs.position !== 'sticky') return false;
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    var r = el.getBoundingClientRect();
    if (r.height < 32 || r.height > 140 || r.width < window.innerWidth * 0.6) return false;
    if (r.top < -20 || r.top > 25 || r.bottom <= 0) return false;
    if (isOwnOverlay(el)) return false;
    return true;
  }

  function findTopBars() {
    var bars = [];
    var cands = [];
    var named = document.querySelectorAll('.n5_tbys, .n5_tbysx, .n5_tbfx, #hd, header');
    for (var j = 0; j < named.length; j++) cands.push(named[j]);
    if (document.body && document.body.children) {
      var kids = document.body.children;
      for (var i = 0; i < kids.length && i < 12; i++) {
        if (cands.indexOf(kids[i]) < 0) cands.push(kids[i]);
      }
    }
    for (var k = 0; k < cands.length; k++) {
      var el = cands[k];
      if (!el || bars.indexOf(el) >= 0) continue;
      if (isTopBarCandidate(el)) bars.push(el);
    }
    return bars;
  }

  function restoreOffsets() {
    if (bodyCaptured && document.body && document.body.style) {
      if (bodyOrigInline) {
        if (document.body.style.setProperty) document.body.style.setProperty('padding-top', bodyOrigInline, bodyOrigPrio);
        else document.body.style.paddingTop = bodyOrigInline;
      } else if (document.body.style.removeProperty) {
        document.body.style.removeProperty('padding-top');
      } else {
        document.body.style.paddingTop = '';
      }
    }
    for (var i = 0; i < fixedTouched.length; i++) {
      var it = fixedTouched[i];
      if (!it.el || !it.el.style) continue;
      if (it.value) {
        if (it.el.style.setProperty) it.el.style.setProperty('top', it.value, it.priority || '');
        else it.el.style.top = it.value;
      } else if (it.el.style.removeProperty) {
        it.el.style.removeProperty('top');
      } else {
        it.el.style.top = '';
      }
    }
    fixedTouched = [];
  }

  function captureBodyOnce() {
    if (bodyCaptured || !document.body || !document.body.style) return;
    bodyCaptured = true;
    var st = document.body.style;
    bodyOrigInline = (st.getPropertyValue && st.getPropertyValue('padding-top')) || st.paddingTop || '';
    bodyOrigPrio = (st.getPropertyPriority && st.getPropertyPriority('padding-top')) || '';
  }

  /* 在文档坐标下找出页面最上方普通流可见块的最小 docTop（与当前 scrollY 无关） */
  function minFlowDocTop(bars, barBottom, sy) {
    var minDoc = Infinity;
    // 1. 重点候选：分类栏、排序栏、首条帖子/列表项
    var sels = ['.n5_ztflsx', '.n5_zdtys', '.n5_htmk', '.plc', '#wp', '#ct'];
    var cands = [];
    for (var s = 0; s < sels.length; s++) {
      var nodes = document.querySelectorAll(sels[s]);
      for (var k = 0; k < nodes.length; k++) cands.push(nodes[k]);
    }
    // 2. 加上 body 与常见外层容器的前几个可见普通流子元素（兼容论坛-版块等不同模板）
    var containers = [document.body, document.getElementById('wp'), document.getElementById('ct')];
    for (var c = 0; c < containers.length; c++) {
      var box = containers[c];
      if (!box || !box.children) continue;
      var checked = 0;
      for (var i = 0; i < box.children.length && checked < 8; i++) {
        var ch = box.children[i];
        if (isOwnOverlay(ch)) continue;
        var cs = getComputedStyle(ch);
        if (cs.position === 'fixed' || cs.position === 'absolute') continue;
        var r0 = ch.getBoundingClientRect();
        if (r0.height >= 20 && r0.width >= 40) checked++;
        cands.push(ch);
      }
    }

    for (var m = 0; m < cands.length; m++) {
      var el = cands[m];
      var tag = el.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'LINK' || tag === 'META' || tag === 'NOSCRIPT') continue;
      var skip = false;
      for (var b = 0; b < bars.length; b++) {
        if (el === bars[b] || bars[b].contains(el)) { skip = true; break; }
      }
      if (skip || isOwnOverlay(el)) continue;
      var p = el.parentElement || el.parentNode;
      while (p && p !== document.body) {
        if (isOwnOverlay(p)) { skip = true; break; }
        p = p.parentElement || p.parentNode;
      }
      if (skip) continue;
      var st = getComputedStyle(el);
      if (st.position === 'fixed' || st.position === 'sticky') continue;
      if (st.display === 'none' || st.visibility === 'hidden' || (parseFloat(st.opacity || '1') || 0) <= 0.01) continue;
      var r = el.getBoundingClientRect();
      if (r.width < 40 || r.height < 20 || r.height > (window.innerHeight || 800) * 0.95) continue;
      var dt = docTopOf(el, sy);
      // 只关心位于文档顶部附近（顶栏高度 ± 100px 内）的内容，滚动下去的正文卡片不影响首屏偏移
      if (dt > barBottom + 100 || dt + r.height <= barBottom - 60) continue;
      if (dt < minDoc) minDoc = dt;
    }
    return minDoc;
  }

  function fixHeaderOverlap() {
    try {
      captureBodyOnce();
      restoreOffsets();
      var bars = findTopBars();
      if (!bars.length) { window.__sht_fixed = 0; return; }

      // Phase 1: 集中读取布局信息，避免读写交替触发强制同步回流
      var barBottom = 0;
      for (var i = 0; i < bars.length; i++) {
        barBottom = Math.max(barBottom, bars[i].getBoundingClientRect().bottom);
      }
      if (barBottom <= 0) return;

      var sy = scrollTopVal();
      var minDoc = minFlowDocTop(bars, barBottom, sy);
      var delta = 0;
      if (isFinite(minDoc) && minDoc < barBottom + TOP_GAP) {
        delta = Math.min(MAX_OFFSET, barBottom + TOP_GAP - minDoc);
      }
      var totalDelta = Math.max(-barBottom + 8, delta + parseFloat(window.__sht_topExtra || 0));
      var basePT = Math.abs(totalDelta) > 0.5 ? (parseFloat(getComputedStyle(document.body).paddingTop) || 0) : 0;

      var vh = window.innerHeight || 844;
      var vw = window.innerWidth || 430;
      var sideCands = [];
      if (document.body && document.body.children) {
        var kids = document.body.children;
        for (var ci = 0; ci < kids.length && ci < 20; ci++) sideCands.push(kids[ci]);
      }
      var extraCands = document.querySelectorAll('.n5_tbfx, aside, nav');
      for (var ei = 0; ei < extraCands.length; ei++) {
        if (sideCands.indexOf(extraCands[ei]) < 0) sideCands.push(extraCands[ei]);
      }
      var pendingSide = [];
      for (var k = 0; k < sideCands.length; k++) {
        var el = sideCands[k];
        if (isOwnOverlay(el)) continue;
        var cs = getComputedStyle(el);
        if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
        var skip = false;
        for (var m = 0; m < bars.length; m++) {
          if (el === bars[m] || bars[m].contains(el) || el.contains(bars[m])) { skip = true; break; }
        }
        if (skip) continue;
        var r = el.getBoundingClientRect();
        if (r.height < 18 || r.width < 20) continue;
        if (r.top >= vh - 170 || r.top >= barBottom + 4 || r.bottom <= barBottom) continue;
        if (r.width >= vw * 0.55) continue;
        var inlineTop = (el.style.getPropertyValue && el.style.getPropertyValue('top')) || el.style.top || '';
        var prio = (el.style.getPropertyPriority && el.style.getPropertyPriority('top')) || '';
        pendingSide.push({ el: el, value: inlineTop, priority: prio });
      }

      // Phase 2: 集中写入样式
      if (Math.abs(totalDelta) > 0.5) {
        var st = document.body.style;
        var finalPT = Math.max(0, basePT + totalDelta);
        if (st.setProperty) st.setProperty('padding-top', finalPT + 'px', 'important');
        else st.paddingTop = finalPT + 'px';
      }
      var nextTop = barBottom + TOP_GAP;
      for (var s = 0; s < pendingSide.length; s++) {
        var item = pendingSide[s];
        fixedTouched.push(item);
        if (item.el.style.setProperty) item.el.style.setProperty('top', nextTop + 'px', 'important');
        else item.el.style.top = nextTop + 'px';
      }
      window.__sht_fixed = 1;
    } catch (e) {}
  }

  window.__shtReFixHeader = fixHeaderOverlap;

  var fixRafPending = false;
  function requestFix() {
    if (fixRafPending) return;
    fixRafPending = true;
    var run = function () {
      fixRafPending = false;
      fixHeaderOverlap();
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
    else setTimeout(run, 16);
  }
  function scheduleFix() {
    requestFix();
    setTimeout(requestFix, 800);
  }

  var imgObserver = null;
  function applyImageSrc(im) {
    if (!im || !im.getAttribute) return;
    var cur = im.getAttribute('src') || '';
    var cand = im.getAttribute('data-src') || im.getAttribute('file') || im.getAttribute('original') ||
               im.getAttribute('zoomfile') || im.getAttribute('data-original') || '';
    var isPlaceholder = (!cur || cur.indexOf('data:image') === 0 || /common\/images\/(noimage|loading|blank)/i.test(cur));
    if (cand && cand.indexOf('data:') !== 0 && (isPlaceholder || im.naturalWidth === 0)) {
      if (cand.indexOf('http') === 0 || cand.indexOf('/') === 0 || cand.indexOf('./') === 0 || /\.\w{3,4}(\?|$)/.test(cand)) {
        if (im.decoding !== 'async') im.decoding = 'async';
        if (!im.getAttribute('loading')) im.setAttribute('loading', 'lazy');
        im.setAttribute('src', cand);
      }
    }
    if (im.style && im.style.opacity === '0') im.style.opacity = '1';
  }

  function ensureImgObserver() {
    if (imgObserver || typeof IntersectionObserver !== 'function') return imgObserver;
    imgObserver = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        if (!entries[i].isIntersecting) continue;
        var im = entries[i].target;
        imgObserver.unobserve(im);
        applyImageSrc(im);
      }
    }, { rootMargin: '400px 0px' });
    return imgObserver;
  }

  function forceLoadImages(root) {
    try {
      var scope = root && root.querySelectorAll ? root : document;
      var imgs = scope.querySelectorAll('img');
      var obs = ensureImgObserver();
      for (var i = 0; i < imgs.length; i++) {
        var im = imgs[i];
        if (!im.getAttribute || im.getAttribute('data-sht-img') === '1') continue;
        if (im.classList && im.classList.contains('ignore_lazy')) continue;
        im.setAttribute('data-sht-img', '1');
        // 异步解码 + 视口外懒加载，先设属性再按需写 src
        if (im.decoding !== 'async') im.decoding = 'async';
        if (!im.getAttribute('loading')) im.setAttribute('loading', 'lazy');
        var cand = im.getAttribute('data-src') || im.getAttribute('file') || im.getAttribute('original') ||
                   im.getAttribute('zoomfile') || im.getAttribute('data-original') || '';
        if (!cand) {
          if (im.style && im.style.opacity === '0') im.style.opacity = '1';
          continue;
        }
        if (obs) obs.observe(im);
        else applyImageSrc(im);
      }
    } catch (e) {}
  }

  function setupAntiMisTouch() {
    if (window.__shtAntiTouch) return;
    window.__shtAntiTouch = 1;
    var sx = 0, sy = 0, syPage = 0, moved = false, active = false, lastScrollEvt = 0;

    window.addEventListener('scroll', function () {
      lastScrollEvt = Date.now();
    }, { passive: true });

    document.addEventListener('touchstart', function (e) {
      var t = e.touches && e.touches[0];
      if (!t) return;
      sx = t.clientX; sy = t.clientY; syPage = window.pageYOffset || 0;
      moved = false; active = true;
    }, { capture: true, passive: true });

    document.addEventListener('touchmove', function (e) {
      if (!active) return;
      var t = e.touches && e.touches[0];
      if (!t) return;
      var dx = Math.abs(t.clientX - sx), dy = Math.abs(t.clientY - sy);
      var scrollDelta = Math.abs((window.pageYOffset || 0) - syPage);
      if (dx > 8 || dy > 8 || scrollDelta > 4) moved = true;
    }, { capture: true, passive: true });

    function isAppUI(el) {
      while (el && el.nodeType === 1 && el.tagName !== 'HTML') {
        var id = el.id || '';
        if (id === '__qa' || id === '__shtBlockBar' || id === '__shtBlockMenu' || id === '__shtAcctBar' ||
            id === '__sht_settings' || id === '__toast') return true;
        el = el.parentElement || el.parentNode;
      }
      return false;
    }

    document.addEventListener('touchend', function (e) {
      var wasMoved = moved || Math.abs((window.pageYOffset || 0) - syPage) > 4;
      active = false;
      if (!wasMoved) return;
      // iOS 官方机制：touchend 捕获阶段 preventDefault 可直接取消 WebKit 随后生成的合成 click 与链接跳转
      if (!isAppUI(e.target)) {
        e.preventDefault();
        e.stopPropagation();
        if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      }
      setTimeout(function () { moved = false; }, 600);
    }, true);

    document.addEventListener('click', function (e) {
      // 1) 手势滑动导致的合成 click
      var ghostByMove = moved;
      // 2) 惯性滚动期间（滚动事件刚发生 250ms 内）触发的页面点击
      var ghostByMomentum = (Date.now() - lastScrollEvt) < 250;
      if (!ghostByMove && !ghostByMomentum) return;
      if (isAppUI(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    }, true);
  }

  /* 早期图片横向化：DOM 解析阶段就捕获图片容器并立即横向排布，在用户看到第一帧前完成 */
  var earlyObs = null;
  var threadObs = null;
  var isMutatingThreads = false;
  function attachThreadObserver() {
    if (threadObs || typeof MutationObserver !== 'function' || !document.body) return;
    var pendingRun = false;
    var pendingNodes = [];
    threadObs = new MutationObserver(function (muts) {
      if (isMutatingThreads) return;
      for (var i = 0; i < muts.length; i++) {
        var added = muts[i].addedNodes || [];
        for (var j = 0; j < added.length; j++) {
          var n = added[j];
          if (!n || n.nodeType !== 1) continue;
          if (n.classList && (n.classList.contains('sht-thumb-track') || n.classList.contains('sht-hscroll') || n.classList.contains('sht-thread-track'))) continue;
          if ((n.matches && n.matches('.n5_htmk, .plc, .threadlist')) || (n.querySelector && (n.querySelector('.n5_htnrtp') || n.querySelector('.n5_htmk') || n.querySelector('.threadlist') || n.querySelector('img')))) {
            pendingNodes.push(n);
          }
        }
      }
      if (pendingNodes.length && !pendingRun) {
        pendingRun = true;
        var flush = function () {
          pendingRun = false;
          var batch = pendingNodes.splice(0, pendingNodes.length);
          for (var k = 0; k < batch.length; k++) {
            try { forceLoadImages(batch[k]); handleAddedNodePhotos(batch[k]); } catch (e) {}
          }
          try { arrangeThreads(window.__sht_hthreads_on !== false); } catch (e) {}
        };
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(flush);
        else setTimeout(flush, 16);
      }
    });
    var obsTarget = document.querySelector('#threadlist') || document.querySelector('.threadlist') || document.body;
    try { threadObs.observe(obsTarget, { childList: true, subtree: true }); } catch (e) {}
    if (obsTarget !== document.body) {
      try { threadObs.observe(document.body, { childList: true, subtree: false }); } catch (e) {}
    }
  }
  function earlyArrangeLoop() {
    if (typeof MutationObserver !== 'function') return;
    if (document.body) {
      arrangePhotos(window.__sht_hphoto_on !== false);
      arrangeThreads(window.__sht_hthreads_on !== false);
      attachThreadObserver();
      return;
    }
    // document.body 尚未生成：监听 documentElement 子节点插入，body 一出现立即处理
    var target = document.documentElement || document;
    earlyObs = new MutationObserver(function () {
      if (document.body) {
        try { arrangePhotos(window.__sht_hphoto_on !== false); } catch (e) {}
        try { arrangeThreads(window.__sht_hthreads_on !== false); } catch (e) {}
        attachThreadObserver();
        if (earlyObs) earlyObs.disconnect();
      }
    });
    earlyObs.observe(target, { childList: true, subtree: true });
    setTimeout(function () { try { earlyObs.disconnect(); } catch (e) {} }, 12000);
    // 同时跑几次极快重试（16ms/50ms/120ms/250ms），确保正文节点刚生成就完成横向化
    [16, 50, 120, 250, 500].forEach(function (ms) {
      setTimeout(function () {
        try { arrangePhotos(window.__sht_hphoto_on !== false); } catch (e) {}
        try { arrangeThreads(window.__sht_hthreads_on !== false); } catch (e) {}
      }, ms);
    });
  }

  function handleAddedNodePhotos(node) {
    if (!node) return;
    try {
      if (node.closest && node.closest('.sht-thumb-track, .sht-hscroll')) return;
      // 处理新插入的帖子卡片
      if (node.matches && node.matches('.n5_htmk')) {
        arrangePhotos(window.__sht_hphoto_on !== false);
        arrangeThreads(window.__sht_hthreads_on !== false);
        return;
      }
      if (node.querySelector && (node.querySelector('.n5_htnrtp') || node.querySelector('.n5_htmk'))) {
        arrangePhotos(window.__sht_hphoto_on !== false);
        arrangeThreads(window.__sht_hthreads_on !== false);
        return;
      }
      // 详情页正文局部插入图片（如 AJAX 加载下一页）：
      var host = (node.closest && (node.closest('.message') || node.closest('.t_f'))) || null;
      if (host && window.__sht_hphoto_on !== false) {
        collectRuns(host, true);
      }
    } catch (e) {}
  }

  /* ---------- 9. 启动 ---------- */
  function boot() {
    try { paint(); } catch (e) {}
    try { setupAntiMisTouch(); forceLoadImages(); enhanceCardMeta(); } catch (e) {}
    try { earlyArrangeLoop(); } catch (e) {}
    try { forceMobile(); } catch (e) {}
    try { killAdClicks(); } catch (e) {}
    try { quick(); } catch (e) {}
    try { blocks(); } catch (e) {}
    try { scheduleFix(); } catch (e) {}
    setTimeout(function () { try { blocks(); } catch (e) {} }, 1500);
    window.addEventListener('load', function () { try { forceLoadImages(); scheduleFix(); } catch (e) {} });
    window.addEventListener('resize', function () { try { requestFix(); } catch (e) {} });
    window.addEventListener('orientationchange', function () { try { scheduleFix(); } catch (e) {} });
    window.addEventListener('popstate', function () { try { scheduleFix(); } catch (e) {} });
    try {
      var push = history.pushState, replace = history.replaceState;
      history.pushState = function () {
        var ret = push.apply(this, arguments);
        setTimeout(requestFix, 100);
        return ret;
      };
      history.replaceState = function () {
        var ret = replace.apply(this, arguments);
        setTimeout(requestFix, 100);
        return ret;
      };
    } catch (e) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      try { arrangePhotos(window.__sht_hphoto_on !== false); arrangeThreads(window.__sht_hthreads_on !== false); forceLoadImages(); } catch (e) {}
      try { ping(); } catch (e) {}
      boot();
    });
  } else {
    try { ping(); } catch (e) {} boot();
  }
/* ---------- 10. 自定义界面布局与固定横向位置（由 LayoutSettings 实时调用） ---------- */
  /* 帖子图片横向排列：把正文里相邻的 2+ 张图片就地合并为可横向滑动的轨道，保留图文顺序 */
  function collectRuns(rootEl, enable) {
    var nodes = Array.prototype.slice.call(rootEl.childNodes);
    var run = [];
    var runs = [];
    function flush() {
      if (run.length >= 2) runs.push(run.slice());
      run = [];
    }
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.nodeType === 1) {
        var tag = n.tagName;
        if (tag === 'BR' || tag === 'P' || tag === 'DIV' || tag === 'A' || tag === 'IMG') {
          // 判断该块是否只含图片（和少量空白文本）
          var imgs = (tag === 'IMG') ? [n] : (n.querySelectorAll ? n.querySelectorAll('img') : []);
          var text = (n.textContent || '').replace(/\s+/g, '');
          var onlyImg = imgs.length > 0 && text.length <= 4;
          if (onlyImg && !n.classList.contains('sht-hscroll')) {
            for (var j = 0; j < imgs.length; j++) run.push({ img: imgs[j], block: tag === 'A' || tag === 'P' || tag === 'DIV' ? n : imgs[j] });
            continue;
          }
        }
      }
      flush();
    }
    flush();
    for (var r = 0; r < runs.length; r++) {
      var items = runs[r];
      // 避免误移动已被别的轨道包含的节点
      var valid = [];
      for (var k = 0; k < items.length; k++) {
        var blk = items[k].block;
        if (blk.parentNode === rootEl) valid.push(items[k]);
        else if (blk.parentNode && blk.parentNode.parentNode === rootEl && blk.parentNode.tagName === 'P' && (blk.parentNode.textContent || '').trim() === '') {
          // 包裹空白 P 时直接跳过该块整体由外面处理
        }
      }
      if (valid.length < 2) continue;
      var track = document.createElement('div');
      track.className = 'sht-hscroll';
      rootEl.insertBefore(track, valid[0].block);
      for (var m = 0; m < valid.length; m++) {
        track.appendChild(valid[m].block);
      }
    }
  }

  /* 列表卡片底部信息：重建为干净的带标签信息（回复/点赞/查看 + 作者/发布时间） */
  function enhanceCardMeta() {
    try {
      var cards = document.querySelectorAll('.n5_htmk');
      for (var i = 0; i < cards.length; i++) {
        var card = cards[i];
        if (card.getAttribute('data-sht-meta') === '1') continue;
        var footer = card.querySelector('.n5_htnrxx');
        if (!footer) continue;
        var readNum = function (sel) {
          var el = footer.querySelector(sel + ' a') || footer.querySelector(sel);
          return el ? (el.textContent || '').trim() : '';
        };
        var replies = readNum('.n5_hthfcs');
        var likes = readNum('.n5_htdzcs');
        var views = readNum('.n5_htsccs');
        var timeEl = card.querySelector('.n5_mktbsj');
        var authorEl = card.querySelector('.n5_mktbmc a');
        var timeText = timeEl ? (timeEl.textContent || '').trim() : '';
        var authorName = authorEl ? (authorEl.textContent || '').trim() : '';
        if (!replies && !likes && !views && !timeText) {
          card.setAttribute('data-sht-meta', '1');
          continue;
        }
        footer.innerHTML = '';
        footer.classList.add('sht-meta-foot');
        function addItem(cls, text) {
          var sp = document.createElement('span');
          sp.className = 'sht-meta-item ' + cls;
          sp.textContent = text;
          footer.appendChild(sp);
          return sp;
        }
        if (replies) addItem('sht-meta-reply', '💬 回复 ' + replies);
        if (likes) addItem('sht-meta-like', '👍 点赞 ' + likes);
        if (views) addItem('sht-meta-view', '👁 查看 ' + views);
        var t = addItem('sht-meta-time', '🕒 ' + (authorName ? authorName + ' · ' : '') + (timeText || '发布时间未知'));
        if (!timeText) t.classList.add('sht-meta-nodate');
        card.setAttribute('data-sht-meta', '1');
      }
    } catch (e) {}
  }

  function arrangePhotos(enable) {
    try {
      enhanceCardMeta();
      var toggled = (window.__sht_last_hphoto !== enable);
      window.__sht_last_hphoto = enable;
      if (enable) {
        var msgs = document.querySelectorAll('.message, .t_f');
        for (var m = 0; m < msgs.length; m++) {
          if (!toggled && msgs[m].getAttribute && msgs[m].getAttribute('data-sht-arranged') === '1') continue;
          collectRuns(msgs[m], true);
          if (msgs[m].setAttribute) msgs[m].setAttribute('data-sht-arranged', '1');
        }
      }
      // 列表缩略图：只把纯图片链接抽进干净的横向滑动条，避免把卡片内的非图片元素（文字/搜索框等）挤变形
      var thumbs = document.querySelectorAll('.n5_htnrtp');
      for (var t = 0; t < thumbs.length; t++) {
        var box = thumbs[t];
        if (!toggled && box.getAttribute && box.getAttribute('data-sht-arranged') === '1') continue;
        // style1 是「文字摘要 + 右侧小缩略图」卡片，保留原布局，不参与横向图片轨道
        if (box.classList.contains('style1') || box.querySelector('.ztyzjj h1, .ztyzjj p')) {
          if (box.setAttribute) box.setAttribute('data-sht-arranged', '1');
          continue;
        }
        var links = box.querySelectorAll('a');
        var imgLinks = [];
        for (var q = 0; q < links.length; q++) {
          var aNode = links[q];
          var im = aNode.querySelector('img');
          if (!im) continue;
          // 排除头像、小图标（避免调用 getBoundingClientRect 触发强制同步回流）
          if (aNode.closest && aNode.closest('.n5_mktbtx, .n5_nrhytx')) continue;
          if (im.classList && (im.classList.contains('avatar') || im.classList.contains('vm'))) continue;
          if (im.getAttribute('src') || im.getAttribute('data-src') || im.getAttribute('file')) {
            if (im.naturalWidth === 0 || im.naturalWidth === undefined || im.naturalWidth >= 60) imgLinks.push(aNode);
          }
        }
        if (imgLinks.length >= 2) {
          var track = box.querySelector('.sht-thumb-track');
          if (!track) {
            track = document.createElement('div');
            track.className = 'sht-thumb-track';
            box.insertBefore(track, box.firstChild);
          }
          for (var mi = 0; mi < imgLinks.length; mi++) {
            var aEl = imgLinks[mi];
            if (aEl.parentNode !== track) track.appendChild(aEl);
            var imEl = aEl.querySelector('img');
            if (imEl) imEl.style.opacity = '1';
          }
          box.classList.toggle('sht-hthumb', enable);
          var subGrids = box.querySelectorAll('.ztyzjj');
          for (var g = 0; g < subGrids.length; g++) {
            var sg = subGrids[g];
            if (!sg.contains(track) && sg.querySelectorAll('a').length === 0) {
              sg.style.display = 'none';
            } else if (!sg.contains(track) && (sg.textContent || '').trim().length === 0) {
              sg.style.display = 'none';
            }
          }
        } else if (enable) {
          var oneImgs = box.querySelectorAll('img');
          for (var u = 0; u < oneImgs.length; u++) oneImgs[u].style.opacity = '1';
        }
        if (box.setAttribute) box.setAttribute('data-sht-arranged', '1');
      }
    } catch (e) {}
  }

  function setHThreadsClass(on) {
    var rootEl = document.documentElement;
    var bodyEl = document.body;
    if (rootEl && rootEl.classList) {
      if (on) rootEl.classList.add('sht-hthreads');
      else rootEl.classList.remove('sht-hthreads');
    }
    if (bodyEl && bodyEl.classList) {
      if (on) bodyEl.classList.add('sht-hthreads');
      else bodyEl.classList.remove('sht-hthreads');
    }
  }

  function unwrapThreadTrack(host, track) {
    if (!track) return;
    var parent = track.parentNode;
    if (parent) {
      while (track.children && track.children.length > 0) {
        var child = track.children[0];
        if (track.removeChild) track.removeChild(child);
        else track.children.shift();
        parent.insertBefore(child, track);
      }
      if (parent.removeChild) parent.removeChild(track);
      else if (parent.children) {
        var idx = parent.children.indexOf(track);
        if (idx >= 0) parent.children.splice(idx, 1);
      }
    }
    if (host && host.classList) host.classList.remove('sht-hthreads-host');
  }

  /* 帖子列表横向滑动翻页：仅当 .threadlist 存在且其中 .n5_htmk >= 2 时启用 */
  function arrangeThreads(enable) {
    if (isMutatingThreads) return false;
    isMutatingThreads = true;
    try {
      var lists = document.querySelectorAll('.threadlist');
      if (!enable) {
        var oldTracks = document.querySelectorAll('.sht-thread-track');
        for (var u = 0; u < oldTracks.length; u++) {
          var tr = oldTracks[u];
          var host = tr.parentNode;
          unwrapThreadTrack(host, tr);
        }
        for (var li = 0; li < lists.length; li++) {
          if (lists[li] && lists[li].classList) lists[li].classList.remove('sht-hthreads-host');
        }
        setHThreadsClass(false);
        return false;
      }

      var anyActive = false;
      for (var i = 0; i < lists.length; i++) {
        var list = lists[i];
        var cards = list.querySelectorAll('.n5_htmk');
        var track = list.querySelector('.sht-thread-track');
        if (cards.length < 2) {
          if (track) unwrapThreadTrack(list, track);
          else if (list.classList) list.classList.remove('sht-hthreads-host');
          continue;
        }
        anyActive = true;
        if (!track) {
          track = document.createElement('div');
          track.className = 'sht-thread-track';
          var firstCard = cards[0];
          var cardParent = firstCard.parentNode || list;
          cardParent.insertBefore(track, firstCard);
        }
        if (list.classList) list.classList.add('sht-hthreads-host');
        for (var c = 0; c < cards.length; c++) {
          var card = cards[c];
          if (card.parentNode !== track) {
            if (card.parentNode && card.parentNode.removeChild) card.parentNode.removeChild(card);
            else if (card.parentNode && card.parentNode.children) {
              var ci = card.parentNode.children.indexOf(card);
              if (ci >= 0) card.parentNode.children.splice(ci, 1);
            }
            track.appendChild(card);
          }
        }
      }
      setHThreadsClass(anyActive);
      return anyActive;
    } catch (e) {
      return false;
    } finally {
      isMutatingThreads = false;
    }
  }

  function shtApplyTheme(opts) {
    try {
      if (!opts || typeof opts !== 'object') return false;
      var el = document.documentElement;
      var theme = opts.theme || 'light';
      el.classList.remove('sht-dark', 'sht-eyecare');
      if (theme === 'dark') el.classList.add('sht-dark');
      else if (theme === 'eyecare') el.classList.add('sht-eyecare');
      try { localStorage.setItem('sht_theme_pref', theme); } catch (e0) {}
      // 更新 meta color-scheme / theme-color 让滚动条和状态栏配合
      try {
        var mt = document.querySelector('meta[name="theme-color"]');
        if (!mt && document.head) {
          mt = document.createElement('meta'); mt.name = 'theme-color';
          document.head.appendChild(mt);
        }
        if (mt) mt.content = theme === 'dark' ? '#101114' : (theme === 'eyecare' ? '#f2e7d0' : '#ffffff');
      } catch (e1) {}
      return true;
    } catch (e) { return false; }
  }

  function shtApplyLayout(opts) {
    try {
      if (!opts || typeof opts !== 'object') return false;
      var rootEl = document.documentElement;
      if (opts.container === undefined && /GNOIX|LC_HOME_PATH/i.test(navigator.userAgent)) opts.container = true;
      var st = document.getElementById('__sht_layout_css');
      if (!st) {
        st = document.createElement('style');
        st.id = '__sht_layout_css';
        (document.head || rootEl).appendChild(st);
      }
      var css = '';
      if (opts.lockHorizontal !== false) {
        css += 'html, body { overflow-x: hidden !important; max-width: 100vw !important; touch-action: pan-y pinch-zoom !important; }\n';
        css += 'body { left: 0 !important; right: 0 !important; transform: none !important; }\n';
      } else {
        css += 'html, body { touch-action: auto !important; }\n';
      }
      var side = parseFloat(opts.sidePadding || 0);
      if (side > 0) {
        css += 'html:not(.sht-hthreads) .threadlist { padding-left: ' + (12 + side) + 'px !important; padding-right: ' + (12 + side) + 'px !important; }\n';
        css += '.plc { margin-left: ' + (12 + side) + 'px !important; margin-right: ' + (12 + side) + 'px !important; }\n';
        css += '.n5_ztflsx, .n5_zdtys { padding-left: ' + (12 + side) + 'px !important; padding-right: ' + (12 + side) + 'px !important; }\n';
        css += 'html:not(.sht-hthreads) .n5_htmk { margin-left: ' + Math.min(8, side) + 'px !important; margin-right: ' + Math.min(8, side) + 'px !important; }\n';
      }
      var fs = parseFloat(opts.fontScale || 1);
      if (fs < 0.99 || fs > 1.01) {
        var bodyFs = Math.round(16 * fs * 10) / 10;
        var titleFs = Math.round(16 * fs * 10) / 10;
        var metaFs = Math.round(13 * fs * 10) / 10;
        css += '.message, .message * { font-size: ' + bodyFs + 'px !important; }\n';
        css += '.n5_htnrjj a { font-size: ' + titleFs + 'px !important; }\n';
        css += '.n5_mktbmc, .n5_mktbsj, .n5_ztflsx li, .n5_zdtys .orderby a { font-size: ' + metaFs + 'px !important; }\n';
      }
      css += '#__qa .qa-fab { transform: scale(' + (parseFloat(opts.fabScale) || 1) + ') !important; transform-origin: ' + (opts.fabSideLeft ? 'bottom left' : 'bottom right') + ' !important; }\n';
      css += '#__qa { transform: none !important; }\n';
      if (opts.container) {
        // 容器内无 GPU 加速：关闭动画/过渡/滤镜/阴影，降低合成开销
        css += '*, *::before, *::after { animation: none !important; transition: none !important; }\n';
        css += '* { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; filter: none !important; }\n';
        css += '.n5_htmk, .plc, #__qa .qa-item, #__qa .qa-fab { box-shadow: none !important; }\n';
        if (rootEl && rootEl.classList) rootEl.classList.add('sht-container');
      } else {
        if (rootEl && rootEl.classList) rootEl.classList.remove('sht-container');
      }
      // 横向图片排列类挂在 html 上
      if (opts.horizontalPhotos !== false) {
        if (rootEl && rootEl.classList) rootEl.classList.add('sht-hphoto');
        css += 'html.sht-hphoto body { overflow-x: hidden !important; }\n';
      } else {
        if (rootEl && rootEl.classList) rootEl.classList.remove('sht-hphoto');
      }
      st.textContent = css;
      window.__sht_hphoto_on = (opts.horizontalPhotos !== false);
      try { localStorage.setItem('sht_hphoto_pref', window.__sht_hphoto_on ? '1' : '0'); } catch (e0) {}
      arrangePhotos(window.__sht_hphoto_on);

      if (opts.horizontalThreads !== undefined) {
        window.__sht_hthreads_on = (opts.horizontalThreads !== false);
        try { localStorage.setItem('sht_hthreads_pref', window.__sht_hthreads_on ? '1' : '0'); } catch (e1) {}
      }
      arrangeThreads(window.__sht_hthreads_on !== false);

      var qa = document.getElementById('__qa');
      var immersive = opts.immersive === true;
      if (rootEl && rootEl.classList) {
        if (immersive) rootEl.classList.add('sht-immersive');
        else rootEl.classList.remove('sht-immersive');
      }
      if (qa) {
        qa.style.display = (immersive || opts.showQuickFab === false) ? 'none' : 'flex';
        var offY = 196 + (parseFloat(opts.fabOffsetY) || 0);
        if (opts.fabSideLeft) {
          qa.style.setProperty('left', '14px', 'important');
          qa.style.setProperty('right', 'auto', 'important');
          qa.style.setProperty('align-items', 'flex-start', 'important');
          qa.style.setProperty('bottom', 'calc(' + offY + 'px + env(safe-area-inset-bottom, 0px))', 'important');
        } else {
          qa.style.setProperty('left', 'auto', 'important');
          qa.style.setProperty('right', '14px', 'important');
          qa.style.setProperty('align-items', 'flex-end', 'important');
          qa.style.setProperty('bottom', 'calc(' + offY + 'px + env(safe-area-inset-bottom, 0px))', 'important');
        }
      }
      var acct = document.getElementById('__shtAcctBar');
      if (acct) {
        acct.style.display = (immersive || opts.showAcctBar === false) ? 'none' : 'flex';
      }

      // topExtra：在现有 fixHeaderOverlap 基础上额外微调 body padding-top（正数往下、负数往上）
      var extra = parseFloat(opts.topExtra || 0);
      window.__sht_topExtra = extra;
      if (typeof window.__shtReFixHeader === 'function') window.__shtReFixHeader();
      window.__sht_layout_err = '';
      return true;
    } catch (e) {
      window.__sht_layout_err = String(e);
      return false;
    }
  }
  window.__shtApplyLayout = shtApplyLayout;
  window.__shtApplyTheme = shtApplyTheme;
})();
