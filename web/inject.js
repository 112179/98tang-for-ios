/* 色花堂 App 注入脚本 v3
   包含：皮肤注入 / 手机模板纠正 / 快捷按钮 / 屏蔽用户 / 诊断回执
   刻意保持轻量，不使用全局 MutationObserver */
(function () {
  'use strict';
  if (window.__sht) return;
  window.__sht = 1;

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
    var st = document.createElement('style');
    st.id = '__sht_css';
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);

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
      ['首块', firstTop()],
      ['脚本版本', 'v3.2']
    ];
    try { window.webkit.messageHandlers.sht.postMessage({ ok: 1, items: items }); } catch (e) {}
  }


  /* ---------- 8. 头部遮挡自愈（通用：覆盖帖子列表分类栏、论坛-版块侧边栏及任意首块） ---------- */
  var TOP_GAP = 6;
  var MAX_OFFSET = 260;
  var lastUrl = '';
  var bodyOrigInline = null;
  var bodyOrigPrio = '';
  var bodyCaptured = false;
  var fixedTouched = [];   /* {el, value, priority} 被调整过的 fixed/sticky 侧栏原始 inline top */

  function isFixedTopBar(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var tag = el.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'HTML' || tag === 'BODY') return false;
    var cs = getComputedStyle(el);
    if (cs.position !== 'fixed' && cs.position !== 'sticky') return false;
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    var r = el.getBoundingClientRect();
    if (r.height < 32 || r.height > 140 || r.width < window.innerWidth * 0.65) return false;
    if (r.top < -20 || r.top > 30) return false;
    return true;
  }

  function isOwnOverlay(el) {
    if (!el) return false;
    if (el.id === '__qa' || el.id === '__toast' || el.id === '__sht_settings' || el.id === '__sht_css') return true;
    if (el.id === 'sht-cloud115-fab') return true;
    if (el.classList && (el.classList.contains('ese-quick-button-container') ||
        el.classList.contains('ese-filter-container') ||
        el.classList.contains('ese-config-panel-container') ||
        el.classList.contains('ese-loading-indicator'))) return true;
    return false;
  }

  function isBottomBar(r) {
    var vh = window.innerHeight || 844;
    return r.top >= vh - 180 && r.height < 160;
  }

  function findTopBars() {
    var bars = [];
    var all = document.getElementsByTagName('*');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (isOwnOverlay(el)) continue;
      if (isFixedTopBar(el)) {
        // 避免把子块重复算进父级之外：只要自身宽度够就行，统一记录
        bars.push(el);
      }
    }
    // 也兼容站点常见头部 class（即便 computed position 在测试桩或站点样式中不同）
    var named = document.querySelectorAll('.n5_tbys, .n5_tbysx, .n5_tbfx, #hd, header');
    for (var j = 0; j < named.length; j++) {
      var b = named[j];
      var cs = getComputedStyle(b);
      var r = b.getBoundingClientRect();
      if (bars.indexOf(b) < 0 && r.height >= 32 && r.height <= 140 && r.bottom > 20 && r.top <= 20 &&
          (cs.position === 'fixed' || cs.position === 'sticky')) {
        bars.push(b);
      }
    }
    return bars;
  }

  function resetOffsets() {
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

  /* 普通流/绝对定位内容里伸进顶栏区域的最高可见元素 top（不含顶栏本身、底部导航和注入浮层） */
  function minContentTop(bars, barBottom) {
    var vh = window.innerHeight || 844;
    var all = document.getElementsByTagName('*');
    var minTop = Infinity;
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      var tag = el.tagName;
      if (tag === 'HTML' || tag === 'BODY' || tag === 'SCRIPT' || tag === 'STYLE' ||
          tag === 'LINK' || tag === 'META' || tag === 'NOSCRIPT' || tag === 'BR' || tag === 'HR') continue;
      var insideBar = false;
      for (var b = 0; b < bars.length; b++) {
        if (el === bars[b] || bars[b].contains(el)) { insideBar = true; break; }
      }
      if (insideBar) continue;
      if (isOwnOverlay(el)) continue;
      var p = el.parentElement || el.parentNode;
      while (p && p !== document.body) {
        if (isOwnOverlay(p)) { insideBar = true; break; }
        p = p.parentElement || p.parentNode;
      }
      if (insideBar) continue;

      var cs = getComputedStyle(el);
      if (cs.position === 'fixed' || cs.position === 'sticky') continue;
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if ((parseFloat(cs.opacity || '1') || 0) <= 0.01) continue;
      var r = el.getBoundingClientRect();
      if (r.width < 40 || r.height < 20) continue;
      if (r.height >= vh * 1.2) continue;   // 跳过整页大背景容器，只看具体内容块
      if (isBottomBar(r)) continue;
      // 在顶栏附近或上方（-120 .. barBottom+30）的可见块才算遮挡候选
      if (r.top > barBottom + 30 || r.bottom <= 0) continue;
      if (r.top < minTop) minTop = r.top;
    }
    return minTop;
  }

  function fixHeaderOverlap() {
    try {
      captureBodyOnce();
      resetOffsets();
      var bars = findTopBars();
      if (!bars.length) { window.__sht_fixed = 0; return; }

      var barBottom = 0;
      for (var i = 0; i < bars.length; i++) {
        barBottom = Math.max(barBottom, bars[i].getBoundingClientRect().bottom);
      }
      if (barBottom <= 0) return;

      var minTop = minContentTop(bars, barBottom);
      if (isFinite(minTop) && minTop < barBottom + 4) {
        var basePT = parseFloat(getComputedStyle(document.body).paddingTop) || 0;
        var need = Math.min(MAX_OFFSET, barBottom + TOP_GAP - minTop);
        var st = document.body.style;
        if (st.setProperty) st.setProperty('padding-top', (basePT + need) + 'px', 'important');
        else st.paddingTop = (basePT + need) + 'px';
      }

      // 处理 fixed/sticky 的左侧分类栏、悬浮工具条等（它们不受 body padding-top 影响）
      var all = document.getElementsByTagName('*');
      for (var k = 0; k < all.length; k++) {
        var el = all[k];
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
        if (isBottomBar(r) || r.top > barBottom + 20) continue;
        if (r.top >= barBottom + 4) continue;

        var inlineTop = (el.style.getPropertyValue && el.style.getPropertyValue('top')) || el.style.top || '';
        var prio = (el.style.getPropertyPriority && el.style.getPropertyPriority('top')) || '';
        fixedTouched.push({ el: el, value: inlineTop, priority: prio });
        var curTopPx = parseFloat(cs.top);
        var nextTop = (isFinite(curTopPx) ? curTopPx : r.top) + (barBottom + TOP_GAP - r.top);
        if (el.style.setProperty) el.style.setProperty('top', nextTop + 'px', 'important');
        else el.style.top = nextTop + 'px';
      }
      window.__sht_fixed = 1;
    } catch (e) {}
  }

  function scheduleFix() {
    fixHeaderOverlap();
    var delays = [250, 800, 1600, 2800];
    for (var i = 0; i < delays.length; i++) {
      (function (d) { setTimeout(fixHeaderOverlap, d); })(delays[i]);
    }
  }

  /* ---------- 9. 启动 ---------- */
  function boot() {
    try { paint(); } catch (e) {}
    try { forceMobile(); } catch (e) {}
    try { killAdClicks(); } catch (e) {}
    try { quick(); } catch (e) {}
    try { blocks(); } catch (e) {}
    try { scheduleFix(); } catch (e) {}
    setTimeout(function () { try { blocks(); } catch (e) {} }, 1500);
    window.addEventListener('load', function () { try { scheduleFix(); } catch (e) {} });
    window.addEventListener('resize', function () { try { fixHeaderOverlap(); } catch (e) {} });
    window.addEventListener('orientationchange', function () { try { scheduleFix(); } catch (e) {} });
    window.addEventListener('popstate', function () { try { scheduleFix(); } catch (e) {} });
    try {
      var push = history.pushState, replace = history.replaceState;
      history.pushState = function () {
        var ret = push.apply(this, arguments);
        setTimeout(fixHeaderOverlap, 100);
        return ret;
      };
      history.replaceState = function () {
        var ret = replace.apply(this, arguments);
        setTimeout(fixHeaderOverlap, 100);
        return ret;
      };
    } catch (e) {}
    setInterval(function () {
      try {
        var u = location.href;
        if (u !== lastUrl) { lastUrl = u; scheduleFix(); }
      } catch (e) {}
    }, 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { try { report(); } catch (e) {} boot(); setTimeout(function () { try { report(); } catch (e) {} }, 2500); });
  } else {
    try { report(); } catch (e) {} boot(); setTimeout(function () { try { report(); } catch (e) {} }, 2500);
  }
})();
