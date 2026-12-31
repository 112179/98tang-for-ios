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
    var htOn = false;
    try {
      hOn = localStorage.getItem('sht_hphoto_pref') !== '0';
    } catch (e) {}
    try {
      htOn = localStorage.getItem('sht_hthreads_pref') === '1';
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
    return pick(['.n5_ztflsx', '.n5_ztsx', '.n5_ztfl', '#thread_types', '.ttp', '.n5_zdtys .cat', '.n5_zdtys .flsx']);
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
  var fixedTouched = [];   /* {el, prop, value, priority} 调整过的元素原始 inline 样式 */
  var lastFixedBarBottom = 0;
  var schedFixTimers = [];
  var scrollFixTimer = null;

  function scrollTopVal() {
    return window.pageYOffset || (document.documentElement && document.documentElement.scrollTop) || (document.body && document.body.scrollTop) || 0;
  }

  function docTopOf(el, sy) {
    return el.getBoundingClientRect().top + sy;
  }

  function hasAnyClass(el, names) {
    if (!el) return false;
    if (el.classList && el.classList.contains) {
      for (var i = 0; i < names.length; i++) {
        if (el.classList.contains(names[i])) return true;
      }
      return false;
    }
    var cn = ' ' + (el.className || '') + ' ';
    for (var j = 0; j < names.length; j++) {
      if (cn.indexOf(' ' + names[j] + ' ') >= 0) return true;
    }
    return false;
  }

  function isOwnOverlay(el) {
    if (!el) return false;
    if (el.id === '__qa' || el.id === '__toast' || el.id === '__sht_settings' || el.id === '__sht_css') return true;
    if (hasAnyClass(el, ['ese-quick-button-container', 'ese-filter-container', 'ese-config-panel-container', 'ese-loading-indicator'])) return true;
    return false;
  }

  var CAT_BAR_CLASSES = ['n5_ztflsx', 'n5_ztsx', 'n5_ztfl', 'n5_zdtys', 'ttp'];
  var CAT_BAR_SEL = '.n5_ztflsx, .n5_ztsx, .n5_ztfl, .n5_zdtys, #thread_types, .ttp';

  function isCategoryBar(el) {
    if (!el) return false;
    if (el.id === 'thread_types') return true;
    return hasAnyClass(el, CAT_BAR_CLASSES);
  }

  function isTopBarCandidate(el, isNamed) {
    if (!el || !el.getBoundingClientRect) return false;
    var tag = el.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'HTML' || tag === 'BODY') return false;
    if (isCategoryBar(el)) return false;
    var cs = getComputedStyle(el);
    if (cs.position !== 'fixed' && cs.position !== 'sticky') return false;
    if (cs.display === 'none' || cs.visibility === 'hidden' || (parseFloat(cs.opacity || '1') || 0) <= 0.01) return false;
    var vw = window.innerWidth || 430;
    var r = el.getBoundingClientRect();
    var minH = isNamed ? 24 : 28;
    var maxH = isNamed ? 180 : 160;
    var minW = isNamed ? vw * 0.5 : vw * 0.6;
    var maxTop = isNamed ? 80 : 64;
    if (r.height < minH || r.height > maxH || r.width < minW) return false;
    if (r.top < -20 || r.top > maxTop || r.bottom <= 0) return false;
    if (isOwnOverlay(el)) return false;
    return true;
  }

  function findTopBars() {
    var bars = [];
    var cands = [];
    var namedMap = [];
    var named = document.querySelectorAll('.n5_tbys, .n5_tbysx, .n5_tbfx, #hd, header, .header, .top_bar, .n5_top');
    for (var j = 0; j < named.length; j++) {
      var nm = named[j];
      if (cands.indexOf(nm) < 0) { cands.push(nm); namedMap.push(true); }
      // 若 .n5_tbys / #hd 自身是普通流包装层而子元素是 fixed 顶栏，也纳入检测
      if (nm && nm.children && nm.children.length) {
        for (var nj = 0; nj < nm.children.length && nj < 4; nj++) {
          if (cands.indexOf(nm.children[nj]) < 0) { cands.push(nm.children[nj]); namedMap.push(true); }
        }
      }
    }
    var roots = [document.body, document.getElementById('wp')];
    for (var ri = 0; ri < roots.length; ri++) {
      var root = roots[ri];
      if (!root || !root.children) continue;
      var limit = ri === 0 ? 12 : 6;
      for (var i = 0; i < root.children.length && i < limit; i++) {
        if (cands.indexOf(root.children[i]) < 0) { cands.push(root.children[i]); namedMap.push(false); }
      }
    }
    for (var k = 0; k < cands.length; k++) {
      var el = cands[k];
      if (!el || bars.indexOf(el) >= 0) continue;
      if (isTopBarCandidate(el, namedMap[k])) bars.push(el);
    }
    return bars;
  }

  function findCategoryBars(bars) {
    var out = [];
    var nodes = document.querySelectorAll(CAT_BAR_SEL);
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!el || isOwnOverlay(el)) continue;
      var inBar = false;
      for (var b = 0; b < bars.length; b++) {
        if (el === bars[b] || (bars[b].contains && bars[b].contains(el))) { inBar = true; break; }
      }
      if (inBar) continue;
      var cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || (parseFloat(cs.opacity || '1') || 0) <= 0.01) continue;
      var r = el.getBoundingClientRect();
      if (r.width < 40 || (r.height < 14 && (!el.querySelector || !el.querySelector('ul, li, a')))) continue;
      out.push(el);
    }
    return out;
  }

  /* 计算分类胶囊容器及其内部首行胶囊的真实文档顶边（防止外框高度塌陷或负 margin） */
  function effectiveCatDocTop(cat, sy) {
    var r = cat.getBoundingClientRect();
    var best = (r.height >= 14 && r.width >= 40) ? docTopOf(cat, sy) : Infinity;
    if (cat.querySelectorAll) {
      var parts = cat.querySelectorAll('ul, li, a');
      var checked = 0;
      for (var i = 0; i < parts.length && checked < 6; i++) {
        var ch = parts[i];
        var cs = getComputedStyle(ch);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        var cr = ch.getBoundingClientRect();
        if (cr.height < 12 || cr.width < 12) continue;
        checked++;
        var dt = docTopOf(ch, sy);
        if (dt < best) best = dt;
      }
    }
    return best;
  }

  function findFixedOrStickySelfOrAnc(el, bars) {
    var cur = el;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      var cs = getComputedStyle(cur);
      if (cs.position === 'fixed' || cs.position === 'sticky') {
        var isBar = false;
        for (var b = 0; b < bars.length; b++) {
          if (cur === bars[b] || (bars[b].contains && bars[b].contains(cur)) || (cur.contains && cur.contains(bars[b]))) {
            isBar = true; break;
          }
        }
        if (!isBar && !isOwnOverlay(cur)) return { el: cur, position: cs.position, cs: cs };
      }
      cur = cur.parentElement || cur.parentNode;
    }
    return null;
  }

  function saveInlineProp(el, prop) {
    var val = (el.style.getPropertyValue && el.style.getPropertyValue(prop)) || '';
    var prio = (el.style.getPropertyPriority && el.style.getPropertyPriority(prop)) || '';
    fixedTouched.push({ el: el, prop: prop, value: val, priority: prio });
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
    for (var i = fixedTouched.length - 1; i >= 0; i--) {
      var it = fixedTouched[i];
      if (!it.el || !it.el.style) continue;
      var prop = it.prop || 'top';
      if (it.value) {
        if (it.el.style.setProperty) it.el.style.setProperty(prop, it.value, it.priority || '');
        else it.el.style[prop] = it.value;
      } else if (it.el.style.removeProperty) {
        it.el.style.removeProperty(prop);
      } else {
        it.el.style[prop] = '';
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
  function minFlowDocTop(bars, barBottom, sy, fixedCatEls) {
    var minDoc = Infinity;
    // 1. 重点候选：分类栏、排序栏、首条帖子/列表项
    var sels = ['.n5_ztflsx', '.n5_ztsx', '.n5_ztfl', '.n5_zdtys', '#thread_types', '.ttp', '.n5_htmk', '.plc', '#wp', '#ct'];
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
        if (r0.height >= 16 && r0.width >= 40) checked++;
        cands.push(ch);
      }
    }

    var vh = window.innerHeight || 800;
    for (var m = 0; m < cands.length; m++) {
      var el = cands[m];
      var tag = el.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'LINK' || tag === 'META' || tag === 'NOSCRIPT') continue;
      var skip = false;
      for (var b = 0; b < bars.length; b++) {
        if (el === bars[b] || (bars[b].contains && bars[b].contains(el))) { skip = true; break; }
      }
      if (!skip && fixedCatEls) {
        for (var fc = 0; fc < fixedCatEls.length; fc++) {
          if (el === fixedCatEls[fc] || (fixedCatEls[fc].contains && fixedCatEls[fc].contains(el))) { skip = true; break; }
        }
      }
      if (skip || isOwnOverlay(el)) continue;
      var p = el.parentElement || el.parentNode;
      while (p && p !== document.body) {
        if (isOwnOverlay(p)) { skip = true; break; }
        p = p.parentElement || p.parentNode;
      }
      if (skip) continue;
      var st = getComputedStyle(el);
      var isCat = isCategoryBar(el);
      if (st.position === 'fixed') continue;
      // sticky 分类栏在页面顶部（sy <= 5）时纳入普通流首块计算，避免下推 sticky 后盖住下方列表
      if (st.position === 'sticky' && !(isCat && sy <= 5)) continue;
      if (st.display === 'none' || st.visibility === 'hidden' || (parseFloat(st.opacity || '1') || 0) <= 0.01) continue;
      var r = el.getBoundingClientRect();
      var minH = isCat ? 14 : 20;
      if (r.width < 40 || r.height < minH || (!isCat && r.height > vh * 0.95)) continue;
      var dt = isCat ? effectiveCatDocTop(el, sy) : docTopOf(el, sy);
      if (!isFinite(dt)) continue;
      // 只关心位于文档顶部附近的内容，同时不误跳过被高顶栏完全压住的 0px 处分类栏
      if (dt > barBottom + 100 || dt < -200 || dt + r.height <= -40) continue;
      if (dt < minDoc) minDoc = dt;
    }
    return minDoc;
  }

  function fixHeaderOverlap() {
    try {
      captureBodyOnce();
      restoreOffsets();
      var bars = findTopBars();
      if (!bars.length) { window.__sht_fixed = 0; lastFixedBarBottom = 0; return; }

      // Phase 1: 集中读取布局信息，避免读写交替触发强制同步回流
      var barBottom = 0;
      for (var i = 0; i < bars.length; i++) {
        barBottom = Math.max(barBottom, bars[i].getBoundingClientRect().bottom);
      }
      if (barBottom <= 0) return;

      var sy = scrollTopVal();
      var topExtra = parseFloat(window.__sht_topExtra || 0) || 0;
      var desiredBarClear = Math.max(8, barBottom + TOP_GAP + topExtra);
      var catBars = findCategoryBars(bars);

      // 处理自身（或外层包装）为 fixed / sticky 的分类胶囊栏，确保整行不被顶栏盖住
      var pendingFixed = [];
      var fixedCatEls = [];
      var flowClearBottom = barBottom;
      for (var ci0 = 0; ci0 < catBars.length; ci0++) {
        var catEl = catBars[ci0];
        var fsInfo = findFixedOrStickySelfOrAnc(catEl, bars);
        if (!fsInfo) continue;
        var fsEl = fsInfo.el;
        var dup = false;
        for (var pi = 0; pi < pendingFixed.length; pi++) {
          if (pendingFixed[pi].el === fsEl) { dup = true; break; }
        }
        if (dup) continue;
        var fsRect = fsEl.getBoundingClientRect();
        var curCssTop = parseFloat(fsInfo.cs.top);
        var needMove = (fsRect.top < desiredBarClear - 0.5) ||
                       (fsInfo.position === 'sticky' && (isNaN(curCssTop) || curCssTop < desiredBarClear - 0.5));
        if (needMove) {
          pendingFixed.push({ el: fsEl, top: desiredBarClear });
        }
        if (fsInfo.position === 'fixed') {
          fixedCatEls.push(fsEl);
          var fixedBottom = (needMove ? desiredBarClear : fsRect.top) + fsRect.height;
          if (fixedBottom > flowClearBottom) flowClearBottom = fixedBottom;
        }
      }

      var minDoc = minFlowDocTop(bars, flowClearBottom, sy, fixedCatEls);
      var delta = 0;
      if (isFinite(minDoc) && minDoc < flowClearBottom + TOP_GAP) {
        delta = Math.min(MAX_OFFSET, flowClearBottom + TOP_GAP - minDoc);
      }
      var totalDelta = Math.max(-barBottom + 8, delta + topExtra);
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
      for (var k = 0; k < sideCands.length; k++) {
        var el = sideCands[k];
        if (isOwnOverlay(el)) continue;
        var cs = getComputedStyle(el);
        if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
        var skip = false;
        for (var m = 0; m < bars.length; m++) {
          if (el === bars[m] || (bars[m].contains && bars[m].contains(el)) || (el.contains && el.contains(bars[m]))) { skip = true; break; }
        }
        for (var pf = 0; !skip && pf < pendingFixed.length; pf++) {
          if (pendingFixed[pf].el === el) { skip = true; break; }
        }
        if (skip) continue;
        var r = el.getBoundingClientRect();
        if (r.height < 18 || r.width < 20) continue;
        if (r.top >= vh - 170 || r.top >= barBottom + 4 || r.bottom <= barBottom) continue;
        if (r.width >= vw * 0.55) continue;
        pendingFixed.push({ el: el, top: barBottom + TOP_GAP });
      }

      // Phase 2: 集中写入样式
      if (Math.abs(totalDelta) > 0.5) {
        var st = document.body.style;
        var finalPT = Math.max(0, basePT + totalDelta);
        if (st.setProperty) st.setProperty('padding-top', finalPT + 'px', 'important');
        else st.paddingTop = finalPT + 'px';
      }
      for (var s = 0; s < pendingFixed.length; s++) {
        var item = pendingFixed[s];
        saveInlineProp(item.el, 'top');
        if (item.el.style.setProperty) item.el.style.setProperty('top', item.top + 'px', 'important');
        else item.el.style.top = item.top + 'px';
      }

      // Phase 3: 版块分类胶囊栏兜底校验（应对 body padding-top 未传导到 absolute/负 margin/覆写样式的情况）
      if (catBars.length) {
        var syAfter = scrollTopVal();
        for (var v = 0; v < catBars.length; v++) {
          var cEl = catBars[v];
          if (findFixedOrStickySelfOrAnc(cEl, bars)) continue;
          var cDocTop = effectiveCatDocTop(cEl, syAfter);
          if (!isFinite(cDocTop) || cDocTop >= desiredBarClear - 1) continue;
          var shortfall = Math.min(MAX_OFFSET, desiredBarClear - cDocTop);
          if (shortfall <= 0.5) continue;
          var cCs = getComputedStyle(cEl);
          if (cCs.position === 'absolute') {
            var curAbsTop = parseFloat(cCs.top) || 0;
            saveInlineProp(cEl, 'top');
            if (cEl.style.setProperty) cEl.style.setProperty('top', (curAbsTop + shortfall) + 'px', 'important');
            else cEl.style.top = (curAbsTop + shortfall) + 'px';
          } else {
            var curMT = parseFloat(cCs.marginTop) || 0;
            saveInlineProp(cEl, 'margin-top');
            if (cEl.style.setProperty) cEl.style.setProperty('margin-top', (curMT + shortfall) + 'px', 'important');
            else cEl.style.marginTop = (curMT + shortfall) + 'px';
          }
        }
      }

      lastFixedBarBottom = barBottom;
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
    for (var i = 0; i < schedFixTimers.length; i++) clearTimeout(schedFixTimers[i]);
    schedFixTimers = [];
    var delays = [120, 400, 900, 1800];
    for (var d = 0; d < delays.length; d++) {
      schedFixTimers.push(setTimeout(requestFix, delays[d]));
    }
  }
  function checkHeaderOnScroll() {
    try {
      var bars = findTopBars();
      if (!bars.length) return;
      var barBottom = 0;
      for (var i = 0; i < bars.length; i++) {
        barBottom = Math.max(barBottom, bars[i].getBoundingClientRect().bottom);
      }
      if (barBottom <= 0) return;
      if (Math.abs(barBottom - lastFixedBarBottom) > 1.5) {
        requestFix();
        return;
      }
      var topExtra = parseFloat(window.__sht_topExtra || 0) || 0;
      var expectedMinTop = Math.max(8, barBottom + TOP_GAP + Math.min(0, topExtra));
      var catBars = findCategoryBars(bars);
      var sy = scrollTopVal();
      for (var c = 0; c < catBars.length; c++) {
        var cat = catBars[c];
        var fs = findFixedOrStickySelfOrAnc(cat, bars);
        if (fs) {
          if (fs.el.getBoundingClientRect().top < expectedMinTop - 1) {
            requestFix();
            return;
          }
        } else if (sy <= 80) {
          var dt = effectiveCatDocTop(cat, sy);
          if (isFinite(dt) && dt < expectedMinTop - 1) {
            requestFix();
            return;
          }
        }
      }
    } catch (e) {}
  }

  var imgObserver = null;
  function applyImageSrc(im) {
    if (!im || !im.getAttribute) return;
    var cur = im.getAttribute('src') || '';
    var cand = im.getAttribute('data-src') || im.getAttribute('file') || im.getAttribute('original') ||
               im.getAttribute('zoomfile') || im.getAttribute('data-original') || '';
    var isPlaceholder = (!cur || cur.indexOf('data:image') === 0 || /common\/images\/(noimage|loading|blank|none)/i.test(cur) || /static\/image\/common\/none\.gif/i.test(cur));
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
    }, { rootMargin: '400px 400px' });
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

  /* 早期图片横向化：首帧及异步 DOM 插入均及时横向排布 */
  var earlyObs = null;
  var threadObs = null;
  var isMutatingThreads = false;
  var isMutatingPhotos = false;
  var POST_BODY_SEL = '.message, .t_f, [id^="postmessage_"], .pattl, .img_list';

  function isElementNode(n) {
    return !!n && (n.nodeType === 1 || (!('nodeType' in n) && !!n.tagName));
  }

  function closestPostBody(el) {
    var cur = el;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      if (isElementNode(cur)) {
        if (hasAnyClass(cur, ['message', 't_f', 'pattl', 'img_list']) ||
            (cur.id && cur.id.indexOf('postmessage_') === 0)) {
          return cur;
        }
      }
      cur = cur.parentElement || cur.parentNode;
    }
    return null;
  }

  function attachThreadObserver() {
    if (threadObs || typeof MutationObserver !== 'function' || !document.body) return;
    var pendingRun = false;
    var pendingNodes = [];
    var needHeaderRefix = false;
    threadObs = new MutationObserver(function (muts) {
      if (isMutatingThreads || isMutatingPhotos) return;
      for (var i = 0; i < muts.length; i++) {
        var mut = muts[i];
        var target = mut.target;
        var targetInPost = target ? closestPostBody(target) : null;
        var added = mut.addedNodes || [];
        for (var j = 0; j < added.length; j++) {
          var n = added[j];
          if (!isElementNode(n)) continue;
          if (hasAnyClass(n, ['sht-thumb-track', 'sht-hscroll', 'sht-thread-track'])) continue;
          if (isCategoryBar(n) || hasAnyClass(n, ['n5_tbys', 'n5_tbysx', 'n5_tbfx']) ||
              (n.querySelector && n.querySelector('.n5_tbys, .n5_ztflsx, .n5_ztsx, .n5_zdtys'))) {
            needHeaderRefix = true;
          }
          if (n.tagName === 'IMG' || n.tagName === 'IGNORE_JS_OP' || targetInPost ||
              hasAnyClass(n, ['n5_htmk', 'plc', 'threadlist', 'message', 't_f', 'pattl', 'img_list', 'n5_htnrtp']) ||
              (n.id && n.id.indexOf('postmessage_') === 0) ||
              (n.querySelector && (n.querySelector('.n5_htnrtp') || n.querySelector('.n5_htmk') ||
                n.querySelector('.threadlist') || n.querySelector('.message') || n.querySelector('.t_f') || n.querySelector('img')))) {
            pendingNodes.push(n);
          }
        }
      }
      if ((pendingNodes.length || needHeaderRefix) && !pendingRun) {
        pendingRun = true;
        var flush = function () {
          pendingRun = false;
          var doHeader = needHeaderRefix;
          needHeaderRefix = false;
          var batch = pendingNodes.splice(0, pendingNodes.length);
          for (var k = 0; k < batch.length; k++) {
            try { forceLoadImages(batch[k]); handleAddedNodePhotos(batch[k]); } catch (e) {}
          }
          try { arrangeThreads(window.__sht_hthreads_on === true); } catch (e) {}
          if (doHeader) { try { requestFix(); } catch (e) {} }
        };
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(flush);
        else setTimeout(flush, 16);
      }
    });
    var listTarget = document.querySelector('#threadlist') || document.querySelector('.threadlist');
    var postTarget = document.querySelector('#postlist');
    var observed = [];
    if (listTarget) {
      try { threadObs.observe(listTarget, { childList: true, subtree: true }); observed.push(listTarget); } catch (e) {}
    }
    if (postTarget && observed.indexOf(postTarget) < 0) {
      try { threadObs.observe(postTarget, { childList: true, subtree: true }); observed.push(postTarget); } catch (e) {}
    }
    // 帖子详情页若无 #postlist（或正文在 #threadlist 外），必须监听 document.body 子树以捕获正文图片插入
    var hasPostOutside = false;
    var postBodies = document.querySelectorAll(POST_BODY_SEL);
    for (var pb = 0; pb < postBodies.length; pb++) {
      var covered = false;
      for (var oi = 0; oi < observed.length; oi++) {
        if (observed[oi].contains && observed[oi].contains(postBodies[pb])) { covered = true; break; }
      }
      if (!covered) { hasPostOutside = true; break; }
    }
    if (!observed.length || hasPostOutside) {
      try { threadObs.observe(document.body, { childList: true, subtree: true }); } catch (e) {}
    } else if (observed.indexOf(document.body) < 0) {
      try { threadObs.observe(document.body, { childList: true, subtree: false }); } catch (e) {}
    }
  }
  function scheduleArrangeRetries() {
    // 低开销重试：已排布且图片数未变的容器 O(1) 跳过，确保异步脚本/enhancer 改写 DOM 后也能立即横向化
    [50, 180, 450, 1000].forEach(function (ms) {
      setTimeout(function () {
        try { arrangePhotos(window.__sht_hphoto_on !== false); } catch (e) {}
        try { arrangeThreads(window.__sht_hthreads_on === true); } catch (e) {}
      }, ms);
    });
  }
  function earlyArrangeLoop() {
    if (document.body) {
      try { arrangePhotos(window.__sht_hphoto_on !== false); } catch (e) {}
      try { arrangeThreads(window.__sht_hthreads_on === true); } catch (e) {}
      attachThreadObserver();
      scheduleArrangeRetries();
      return;
    }
    if (typeof MutationObserver !== 'function') {
      scheduleArrangeRetries();
      return;
    }
    // document.body 尚未生成：监听 documentElement 子节点插入，body 一出现立即处理
    var target = document.documentElement || document;
    earlyObs = new MutationObserver(function () {
      if (document.body) {
        try { arrangePhotos(window.__sht_hphoto_on !== false); } catch (e) {}
        try { arrangeThreads(window.__sht_hthreads_on === true); } catch (e) {}
        attachThreadObserver();
        if (earlyObs) earlyObs.disconnect();
      }
    });
    earlyObs.observe(target, { childList: true, subtree: true });
    setTimeout(function () { try { earlyObs.disconnect(); } catch (e) {} }, 12000);
    scheduleArrangeRetries();
  }

  function handleAddedNodePhotos(node) {
    if (!node) return;
    try {
      if (node.closest && node.closest('.sht-thumb-track, .sht-hscroll')) return;
      // 处理新插入的帖子卡片
      if (hasAnyClass(node, ['n5_htmk', 'n5_htnrtp']) ||
          (node.querySelector && (node.querySelector('.n5_htnrtp') || node.querySelector('.n5_htmk')))) {
        arrangePhotos(window.__sht_hphoto_on !== false);
        arrangeThreads(window.__sht_hthreads_on === true);
        return;
      }
      if (window.__sht_hphoto_on === false) return;
      // 详情页正文局部插入图片或整个楼层 (.plc / .message / .t_f) 异步插入
      var host = closestPostBody(node);
      if (host) {
        arrangePostBody(host, true);
        return;
      }
      if (node.querySelectorAll) {
        var bodies = node.querySelectorAll(POST_BODY_SEL);
        if (bodies.length) {
          for (var i = 0; i < bodies.length; i++) arrangePostBody(bodies[i], true);
          return;
        }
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
    window.addEventListener('load', function () {
      try { forceLoadImages(); arrangePhotos(window.__sht_hphoto_on !== false); arrangeThreads(window.__sht_hthreads_on === true); scheduleFix(); } catch (e) {}
    });
    window.addEventListener('pageshow', function () {
      try { arrangePhotos(window.__sht_hphoto_on !== false); arrangeThreads(window.__sht_hthreads_on === true); scheduleFix(); } catch (e) {}
    });
    window.addEventListener('resize', function () { try { scheduleFix(); } catch (e) {} });
    window.addEventListener('orientationchange', function () { try { scheduleFix(); } catch (e) {} });
    window.addEventListener('popstate', function () { try { scheduleFix(); } catch (e) {} });
    window.addEventListener('scroll', function () {
      clearTimeout(scrollFixTimer);
      scrollFixTimer = setTimeout(checkHeaderOnScroll, 180);
    }, { passive: true });
    try {
      if (window.visualViewport && window.visualViewport.addEventListener) {
        window.visualViewport.addEventListener('resize', function () { try { requestFix(); } catch (e) {} });
      }
    } catch (e) {}
    try {
      var push = history.pushState, replace = history.replaceState;
      history.pushState = function () {
        var ret = push.apply(this, arguments);
        setTimeout(scheduleFix, 100);
        return ret;
      };
      history.replaceState = function () {
        var ret = replace.apply(this, arguments);
        setTimeout(scheduleFix, 100);
        return ret;
      };
    } catch (e) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      try { arrangePhotos(window.__sht_hphoto_on !== false); arrangeThreads(window.__sht_hthreads_on === true); forceLoadImages(); } catch (e) {}
      try { ping(); } catch (e) {}
      boot();
    });
  } else {
    try { ping(); } catch (e) {} boot();
  }
/* ---------- 10. 自定义界面布局与固定横向位置（由 LayoutSettings 实时调用） ---------- */
  function removeNodeSafe(node) {
    if (!node) return;
    if (node.remove) { node.remove(); return; }
    var p = node.parentNode;
    if (!p) return;
    if (p.removeChild) { p.removeChild(node); return; }
    if (p.children) {
      var i = p.children.indexOf(node);
      if (i >= 0) p.children.splice(i, 1);
    }
    if (p.childNodes && p.childNodes !== p.children) {
      var j = p.childNodes.indexOf(node);
      if (j >= 0) p.childNodes.splice(j, 1);
    }
    node.parentNode = null;
  }

  function moveChildInto(parent, node, beforeNode) {
    if (!parent || !node || node === parent) return;
    var oldParent = node.parentNode;
    if (oldParent && oldParent !== parent) {
      removeNodeSafe(node);
    } else if (oldParent === parent) {
      if (beforeNode && beforeNode === node) return;
      removeNodeSafe(node);
    }
    if (beforeNode && parent.insertBefore) parent.insertBefore(node, beforeNode);
    else parent.appendChild(node);
  }

  function isContentPhotoImg(im) {
    if (!im || im.tagName !== 'IMG') return false;
    if (im.getAttribute && im.getAttribute('smilieid') !== null) return false;
    if (im.closest && im.closest('.n5_mktbtx, .n5_nrhytx, .aimg_tip, .tip, .sign')) return false;
    var src = (im.getAttribute && im.getAttribute('src')) || '';
    var cand = (im.getAttribute && (im.getAttribute('data-src') || im.getAttribute('file') ||
               im.getAttribute('zoomfile') || im.getAttribute('original') || im.getAttribute('data-original'))) || '';
    if (!src && !cand) return false;
    var url = cand || src;
    if (/smiley|smilies|\/face\/|common\/(back|loading|star_level|online_|agree|disagree|filetype|clock|folder|pin_)/i.test(url)) return false;
    if (!cand && hasAnyClass(im, ['avatar', 'vm'])) return false;
    if (im.naturalWidth > 0 && im.naturalHeight > 0 && im.naturalWidth < 60 && im.naturalHeight < 60) return false;
    if (!cand && im.getAttribute) {
      var aw = parseInt(im.getAttribute('width') || '0', 10);
      var ah = parseInt(im.getAttribute('height') || '0', 10);
      if (aw > 0 && ah > 0 && aw < 48 && ah < 48) return false;
    }
    return true;
  }

  function getContentPhotoImgs(el) {
    if (!el) return [];
    if (el.tagName === 'IMG') return isContentPhotoImg(el) ? [el] : [];
    if (!el.querySelectorAll) return [];
    var all = el.querySelectorAll('img');
    var out = [];
    for (var i = 0; i < all.length; i++) {
      if (isContentPhotoImg(all[i])) out.push(all[i]);
    }
    return out;
  }

  function visibleNonTipTextLen(el, cap) {
    var limit = cap || 5;
    var count = 0;
    function walk(node) {
      if (!node || count >= limit) return;
      if (node.nodeType === 3) {
        var s = (node.textContent || '').replace(/[\s\u00a0]+/g, '');
        count += s.length;
        return;
      }
      if (!isElementNode(node)) return;
      var tag = node.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') return;
      if (hasAnyClass(node, ['tip', 'aimg_tip'])) return;
      if (node.style && ((node.style.getPropertyValue && node.style.getPropertyValue('display') === 'none') || node.style.display === 'none')) return;
      if (node.childNodes) {
        for (var i = 0; i < node.childNodes.length; i++) {
          walk(node.childNodes[i]);
          if (count >= limit) return;
        }
        return;
      }
      if (typeof node.textContent === 'string' && node.textContent) {
        count += node.textContent.replace(/[\s\u00a0]+/g, '').length;
        if (count >= limit) return;
      }
      var kids = node.children || [];
      for (var j = 0; j < kids.length; j++) {
        walk(kids[j]);
        if (count >= limit) return;
      }
    }
    walk(el);
    return count;
  }

  function isEmptySpacerNode(n) {
    if (!n) return false;
    if (n.nodeType === 3) {
      return (n.textContent || '').replace(/[\s\u00a0]+/g, '') === '';
    }
    if (n.nodeType === 8) return true;
    if (!isElementNode(n)) return false;
    var tag = n.tagName;
    if (tag === 'BR') return true;
    if (tag === 'P' || tag === 'DIV' || tag === 'SPAN' || tag === 'FONT' || tag === 'CENTER') {
      if (hasAnyClass(n, ['sht-hscroll', 'sht-thumb-track'])) return false;
      if (n.querySelector && n.querySelector('img, video, audio, iframe, object, embed, svg, canvas, hr, table, form, input, button, textarea, select, a')) return false;
      return (n.textContent || '').replace(/[\s\u00a0]+/g, '') === '';
    }
    return false;
  }

  var SINGLE_PHOTO_WRAP_TAGS = {
    A: 1, P: 1, DIV: 1, SPAN: 1, FONT: 1, CENTER: 1, FIGURE: 1, IGNORE_JS_OP: 1, LI: 1, SECTION: 1
  };
  var SKIP_RECURSE_TAGS = {
    SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEXTAREA: 1, CODE: 1, PRE: 1, SVG: 1, VIDEO: 1, AUDIO: 1, IFRAME: 1
  };

  function eagerLoadTrackImages(track) {
    if (!track || !track.querySelectorAll) return;
    var imgs = track.querySelectorAll('img');
    for (var i = 0; i < imgs.length; i++) {
      applyImageSrc(imgs[i]);
    }
  }

  /* 帖子图片横向排列：把正文里相邻的 2+ 张图片就地合并为可横向滑动的轨道，保留图文顺序，支持嵌套容器与增量插入 */
  function collectRuns(rootEl, enable) {
    if (!rootEl || !enable) return;
    if (hasAnyClass(rootEl, ['sht-hscroll', 'sht-thumb-track', 'tip', 'aimg_tip', 'n5_nrhytx', 'n5_mktbtx', 'avatar'])) return;
    var nodes = Array.prototype.slice.call(rootEl.childNodes || rootEl.children || []);
    var run = [];
    var runSeps = [];
    var pendingSeps = [];

    function flush() {
      if (run.length >= 2) {
        var hostTrack = null;
        var hostIdx = -1;
        for (var t = 0; t < run.length; t++) {
          if (run[t].track && run[t].track.parentNode === rootEl) {
            hostTrack = run[t].track;
            hostIdx = t;
            break;
          }
        }
        if (hostTrack) {
          // 将已有轨道前方的散图按序插入轨道头部，后方的散图/相邻轨道追加到尾部
          var firstExisting = (hostTrack.childNodes && hostTrack.childNodes[0]) || (hostTrack.children && hostTrack.children[0]) || null;
          for (var b = 0; b < hostIdx; b++) {
            var pre = run[b];
            if (pre.block && pre.block.parentNode === rootEl) {
              moveChildInto(hostTrack, pre.block, firstExisting);
            }
          }
          for (var a = hostIdx + 1; a < run.length; a++) {
            var post = run[a];
            if (post.track && post.track !== hostTrack) {
              var trKids = Array.prototype.slice.call(post.track.children || post.track.childNodes || []);
              for (var tk = 0; tk < trKids.length; tk++) moveChildInto(hostTrack, trKids[tk]);
              removeNodeSafe(post.track);
            } else if (post.block && post.block.parentNode === rootEl) {
              moveChildInto(hostTrack, post.block);
            }
          }
          for (var s1 = 0; s1 < runSeps.length; s1++) {
            if (runSeps[s1].parentNode === rootEl) removeNodeSafe(runSeps[s1]);
          }
          eagerLoadTrackImages(hostTrack);
        } else {
          var valid = [];
          for (var k = 0; k < run.length; k++) {
            if (run[k].block && run[k].block.parentNode === rootEl) valid.push(run[k].block);
          }
          if (valid.length >= 2) {
            var track = document.createElement('div');
            track.className = 'sht-hscroll';
            rootEl.insertBefore(track, valid[0]);
            for (var m = 0; m < valid.length; m++) {
              moveChildInto(track, valid[m]);
            }
            for (var s2 = 0; s2 < runSeps.length; s2++) {
              if (runSeps[s2].parentNode === rootEl) removeNodeSafe(runSeps[s2]);
            }
            eagerLoadTrackImages(track);
          }
        }
      }
      run = [];
      runSeps = [];
      pendingSeps = [];
    }

    function commitSeps() {
      for (var p = 0; p < pendingSeps.length; p++) runSeps.push(pendingSeps[p]);
      pendingSeps = [];
    }

    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (isEmptySpacerNode(n)) {
        if (run.length > 0) pendingSeps.push(n);
        continue;
      }
      if (!isElementNode(n)) {
        flush();
        continue;
      }
      var tag = n.tagName;
      if (SKIP_RECURSE_TAGS[tag]) {
        flush();
        continue;
      }
      if (hasAnyClass(n, ['sht-hscroll'])) {
        commitSeps();
        run.push({ track: n });
        continue;
      }
      if (tag === 'IMG') {
        if (isContentPhotoImg(n)) {
          commitSeps();
          run.push({ block: n });
          continue;
        }
        flush();
        continue;
      }
      var photos = getContentPhotoImgs(n);
      if (photos.length === 0) {
        flush();
        continue;
      }
      if (photos.length === 1) {
        var hasTrackInside = !!(n.querySelector && n.querySelector('.sht-hscroll'));
        if (SINGLE_PHOTO_WRAP_TAGS[tag] && !hasTrackInside && visibleNonTipTextLen(n, 5) <= 4) {
          commitSeps();
          run.push({ block: n });
          continue;
        }
        flush();
        continue;
      }
      // photos.length >= 2：容器内含多图（可能带文字或嵌套在 div/p/td 中），递归到内部就地分组
      flush();
      collectRuns(n, enable);
    }
    flush();
  }

  function postBodySig(el) {
    var imgs = el.querySelectorAll ? el.querySelectorAll('img') : [];
    var photoCount = 0;
    for (var i = 0; i < imgs.length; i++) {
      if (isContentPhotoImg(imgs[i])) photoCount++;
    }
    var tracks = el.querySelectorAll ? el.querySelectorAll('.sht-hscroll').length : 0;
    var kids = (el.childNodes || el.children || []).length;
    return imgs.length + ':' + photoCount + ':' + tracks + ':' + kids;
  }

  function arrangePostBody(el, force) {
    if (!el || !el.getAttribute) return;
    var sig = postBodySig(el);
    if (!force && el.getAttribute('data-sht-arranged-sig') === sig) return;
    var prevMut = isMutatingPhotos;
    isMutatingPhotos = true;
    try {
      collectRuns(el, true);
      if (el.setAttribute) {
        el.setAttribute('data-sht-arranged', '1');
        el.setAttribute('data-sht-arranged-sig', postBodySig(el));
      }
    } finally {
      isMutatingPhotos = prevMut;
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
    var prevMut = isMutatingPhotos;
    isMutatingPhotos = true;
    try {
      enhanceCardMeta();
      var toggled = (window.__sht_last_hphoto !== enable);
      window.__sht_last_hphoto = enable;
      if (enable) {
        var rawMsgs = document.querySelectorAll(POST_BODY_SEL);
        var msgs = [];
        for (var rm = 0; rm < rawMsgs.length; rm++) {
          var cand = rawMsgs[rm];
          var nested = false;
          for (var om = 0; om < rawMsgs.length; om++) {
            if (om !== rm && rawMsgs[om].contains && rawMsgs[om].contains(cand)) { nested = true; break; }
          }
          if (!nested) msgs.push(cand);
        }
        for (var m = 0; m < msgs.length; m++) {
          arrangePostBody(msgs[m], toggled);
        }
      }
      // 列表缩略图：只把纯图片链接抽进干净的横向滑动条，避免把卡片内的非图片元素（文字/搜索框等）挤变形
      var thumbs = document.querySelectorAll('.n5_htnrtp');
      for (var t = 0; t < thumbs.length; t++) {
        var box = thumbs[t];
        var thumbSig = postBodySig(box);
        if (!toggled && box.getAttribute && box.getAttribute('data-sht-arranged-sig') === thumbSig) continue;
        // style1 是「文字摘要 + 右侧小缩略图」卡片，保留原布局，不参与横向图片轨道
        if (box.classList.contains('style1') || box.querySelector('.ztyzjj h1, .ztyzjj p')) {
          if (box.setAttribute) {
            box.setAttribute('data-sht-arranged', '1');
            box.setAttribute('data-sht-arranged-sig', thumbSig);
          }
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
          if (im.getAttribute('src') || im.getAttribute('data-src') || im.getAttribute('file') ||
              im.getAttribute('zoomfile') || im.getAttribute('original') || im.getAttribute('data-original')) {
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
            if (aEl.parentNode !== track) moveChildInto(track, aEl);
            var imEl = aEl.querySelector('img');
            if (imEl) {
              applyImageSrc(imEl);
              imEl.style.opacity = '1';
            }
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
        if (box.setAttribute) {
          box.setAttribute('data-sht-arranged', '1');
          box.setAttribute('data-sht-arranged-sig', postBodySig(box));
        }
      }
    } catch (e) {}
    finally {
      isMutatingPhotos = prevMut;
    }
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
        window.__sht_hthreads_on = (opts.horizontalThreads === true);
        try { localStorage.setItem('sht_hthreads_pref', window.__sht_hthreads_on ? '1' : '0'); } catch (e1) {}
      }
      arrangeThreads(window.__sht_hthreads_on === true);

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
  window.__shtArrangePhotos = arrangePhotos;
})();
