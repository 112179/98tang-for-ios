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


  /* ---------- 8. 头部遮挡自愈（幂等：只在外层容器加 padding-top，让分类栏盒子本身下移） ---------- */
  var TOP_GAP = 6;             /* 固定头部底边与分类栏顶边的最小间距 */
  var MAX_OFFSET = 240;        /* 防止异常布局导致无限增高 */
  var lastUrl = '';
  var appliedEls = [];         /* {el, value, priority} 保存 inline 原值，先精确还原再重算 */
  var baseComputedPT = null;   /* WeakMap 记录每个容器原始 computed padding-top */
  if (typeof WeakMap !== 'undefined') baseComputedPT = new WeakMap();

  function isLayoutEl(el) {
    if (!el || el === document.documentElement) return false;
    var tag = el.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'LINK' || tag === 'META' ||
        tag === 'NOSCRIPT' || tag === 'TEMPLATE' || tag === 'IFRAME') return false;
    var cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    if (cs.position === 'fixed' || cs.position === 'absolute') return false;
    return true;
  }

  /* 找到能整体带动分类栏/排序栏下移的外层流式容器 */
  function pickContainer(anchor) {
    if (!anchor) return document.body;
    var fixed = fixedBar();
    var preferred = ['#wp', '#ct', '.wp', '.ct', 'main', '#main'];
    for (var i = 0; i < preferred.length; i++) {
      var nodes = document.querySelectorAll(preferred[i]);
      for (var k = 0; k < nodes.length; k++) {
        var n = nodes[k];
        if (n !== anchor && n.contains(anchor) && isLayoutEl(n) &&
            !(fixed && n === fixed) && (!fixed || !n.contains(fixed))) {
          return n;
        }
      }
    }
    var cur = anchor.parentElement || anchor.parentNode;
    var best = document.body;
    while (cur && cur !== document.documentElement) {
      if (cur === document.body) { best = document.body; break; }
      if (!isLayoutEl(cur)) break;
      if (fixed && (cur === fixed || cur.contains(fixed))) break;
      best = cur;
      cur = cur.parentElement || cur.parentNode;
    }
    return best || document.body;
  }

  function basePaddingOf(el) {
    if (baseComputedPT) {
      var cached = baseComputedPT.get(el);
      if (cached !== undefined) return cached;
    }
    var v = parseFloat(getComputedStyle(el).paddingTop) || 0;
    if (baseComputedPT) baseComputedPT.set(el, v);
    return v;
  }

  function resetOffsets() {
    if (!appliedEls.length) return;
    var list = appliedEls.slice();
    appliedEls = [];
    restoreByIndexList(list);
  }

  function fixHeaderOverlap() {
    try {
      // 1. 先精确还原原始 inline 样式，再测量干净基线，确保任意次数调用幂等
      resetOffsets();
      var bar = fixedBar();
      if (!bar || !document.body) return;

      var barBottom = rectOf(bar).bottom;
      var cat = catBar();
      var sort = sortBar();
      var anchor = (cat && isVisible(cat)) ? cat : ((sort && isVisible(sort)) ? sort : null);
      if (!anchor) return;

      var top = rectOf(anchor).top;
      var gap = barBottom + TOP_GAP - top;
      if (gap <= 1) {
        window.__sht_fixed = 1;
        return;
      }
      gap = Math.min(MAX_OFFSET, gap);

      var container = pickContainer(anchor);
      // 本轮应用的元素记录到一个临时数组里，先保护原始 inline 值
      var touched = [];
      function applyTo(el, extra) {
        if (!el || !el.style || extra <= 0.5) return;
        var hasRecord = false;
        for (var i = 0; i < touched.length; i++) if (touched[i].el === el) hasRecord = true;
        if (!hasRecord) {
          var inlineVal = (el.style.getPropertyValue && el.style.getPropertyValue('padding-top')) || el.style.paddingTop || '';
          var prio = (el.style.getPropertyPriority && el.style.getPropertyPriority('padding-top')) || '';
          touched.push({ el: el, value: inlineVal, priority: prio });
        }
        var target = basePaddingOf(el) + extra;
        if (el.style.setProperty) el.style.setProperty('padding-top', target + 'px', 'important');
        else el.style.paddingTop = target + 'px';
      }
      applyTo(container, gap);

      // 二次检查放到下一个事件循环（浏览器已完成 reflow）再做，避免在未重排时重复累加
      setTimeout(function () {
        try {
          if (!bar || !cat) return;
          var need = bar.getBoundingClientRect().bottom + TOP_GAP - cat.getBoundingClientRect().top;
          if (need <= 1) return;
          need = Math.min(MAX_OFFSET, need);
          var catParent = cat.parentElement || cat.parentNode;
          var targetEl = (catParent && catParent !== document.documentElement && isLayoutEl(catParent)) ? catParent : document.body;
          var curPT = parseFloat(getComputedStyle(targetEl).paddingTop) || 0;
          applyTo(targetEl, curPT - basePaddingOf(targetEl) + need);
          appliedEls = touched;
        } catch (e) {}
      }, 50);
      appliedEls = touched;

      window.__sht_fixed = 1;
      console.log('[sht] 头部遮挡补偿请求 ' + Math.round(gap) + 'px');
    } catch (e) {}
  }

  function scheduleFix() {
    fixHeaderOverlap();
    var delays = [300, 1000, 2000];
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
    document.addEventListener('DOMContentLoaded', function () { report(); boot(); setTimeout(report, 2500); });
  } else {
    report(); boot(); setTimeout(report, 2500);
  }
})();
