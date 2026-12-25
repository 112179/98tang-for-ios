/* 手动屏蔽广告 + 自定义镜像站链接改写（独立模块，localStorage 持久化） */
(function () {
  'use strict';
  if (window.SHTManualBlock) return;

  var RULES_KEY = 'sht_manual_ad_rules_v1';
  var memRules = null;
  var picking = false;
  var hovered = null;
  var uiBar = null;
  var actionBox = null;

  function getRules() {
    if (memRules) return memRules;
    try {
      var arr = JSON.parse(localStorage.getItem(RULES_KEY) || '[]');
      memRules = Array.isArray(arr) ? arr : [];
    } catch (e) { memRules = []; }
    return memRules;
  }

  function saveRules(arr) {
    memRules = arr;
    try { localStorage.setItem(RULES_KEY, JSON.stringify(arr)); } catch (e) {}
  }

  function safeSelectorPart(s) {
    try { if (window.CSS && CSS.escape) return CSS.escape(s); } catch (e) {}
    return String(s).replace(/([ #.;:[\]>+~()])/g, '\\$1');
  }

  function isOwnUI(el) {
    if (!el || el.nodeType !== 1) return false;
    var cur = el;
    while (cur && cur.nodeType === 1 && cur.tagName !== 'HTML') {
      var id = cur.id || '';
      if (id === '__shtBlockBar' || id === '__shtBlockMenu' || id === '__qa' ||
          id === '__shtAcctBar' || id === '__shtUndoBlock' || id === '__sht_settings' ||
          id === '__toast' || id === 'sht-cloud115-fab') return true;
      cur = cur.parentElement || cur.parentNode;
    }
    return false;
  }

  function isProtected(el) {
    if (!el || el.nodeType !== 1) return true;
    var tag = el.tagName;
    if (tag === 'HTML' || tag === 'BODY' || tag === 'SCRIPT' || tag === 'STYLE' || tag === 'META' || tag === 'LINK') return true;
    if (isOwnUI(el)) return true;
    if (el.matches && el.matches('.n5_tbys, .message, .plc, .t_f, .blockcode, #wp, #ct, form, .threadlist')) return true;
    return false;
  }

  function buildSelector(el) {
    if (!el || !el.tagName) return '';
    if (el.id && !/^[\d]|^__sht/i.test(el.id)) return '#' + safeSelectorPart(el.id);
    var tag = el.tagName.toLowerCase();
    var classes = [];
    var cls = (typeof el.className === 'string' ? el.className : '').trim().split(/\s+/);
    for (var i = 0; i < cls.length && classes.length < 2; i++) {
      var c = cls[i];
      if (!c || /^(on|cur|active|hover|xw1|sht-|pp-)/i.test(c)) continue;
      classes.push(safeSelectorPart(c));
    }
    if (classes.length) return tag + '.' + classes.join('.');
    var attrs = ['data-id', 'data-aid', 'data-ad', 'src'];
    for (var j = 0; j < attrs.length; j++) {
      if (attrs[j] === 'src') continue;
      var v = el.getAttribute && el.getAttribute(attrs[j]);
      if (v && v.length < 40) return tag + '[' + attrs[j] + '="' + v.replace(/"/g, '') + '"]';
    }
    // 没有 class/id：生成带序号的路径（加一层父级选择器缩小匹配范围）
    var parts = [];
    var cur = el;
    for (var d = 0; cur && cur.tagName !== 'BODY' && cur.tagName !== 'HTML' && d < 3; d++) {
      var t = cur.tagName.toLowerCase();
      var p = cur.parentElement || cur.parentNode;
      if (p && p.children) {
        var idx = 1;
        for (var m = 0; m < p.children.length; m++) {
          if (p.children[m] === cur) break;
          if (p.children[m].tagName === cur.tagName) idx++;
        }
        parts.unshift(t + ':nth-of-type(' + idx + ')');
      } else parts.unshift(t);
      cur = p;
    }
    return parts.join(' > ');
  }

  function applyRules() {
    var st = document.getElementById('__sht_manual_block_css');
    if (!st) {
      st = document.createElement('style');
      st.id = '__sht_manual_block_css';
      (document.head || document.documentElement).appendChild(st);
    }
    var rules = getRules();
    var css = '';
    for (var i = 0; i < rules.length; i++) {
      css += rules[i].selector + ' { display: none !important; height: 0 !important; max-height: 0 !important; min-height: 0 !important; overflow: hidden !important; margin: 0 !important; padding: 0 !important; }\n';
    }
    st.textContent = css;
  }

  function clearHighlight() {
    try {
      var marked = document.querySelectorAll('[data-sht-hl="1"]');
      for (var i = 0; i < marked.length; i++) {
        marked[i].style.outline = '';
        marked[i].removeAttribute('data-sht-hl');
      }
    } catch (e) {}
    hovered = null;
  }

  function highlight(el) {
    if (!el || el.nodeType !== 1 || isProtected(el)) return;
    if (hovered && hovered !== el) { hovered.style.outline = ''; hovered.removeAttribute('data-sht-hl'); }
    hovered = el;
    el.setAttribute('data-sht-hl', '1');
    el.style.outline = '3px solid #e0245e';
    el.style.outlineOffset = '-2px';
  }

  function enterPick() {
    if (picking) { exitPick(); return; }
    picking = true;
    showBar('🚫 点选广告即可屏蔽（点此退出）');
    // touchstart 与 click 双监听（部分站点会拦截 click 冒泡，用 touchstart 保底）
    document.addEventListener('click', onPick, true);
    document.addEventListener('touchend', onTouchEnd, true);
  }

  function exitPick() {
    picking = false;
    clearHighlight();
    document.removeEventListener('click', onPick, true);
    document.removeEventListener('touchend', onTouchEnd, true);
    if (uiBar) { uiBar.remove(); uiBar = null; }
    hideMenu();
  }

  function showBar(text) {
    if (uiBar) uiBar.remove();
    uiBar = document.createElement('div');
    uiBar.id = '__shtBlockBar';
    uiBar.textContent = text;
    uiBar.style.cssText = 'position:fixed;top:calc(50px + env(safe-area-inset-top,0px));left:10px;right:10px;z-index:2147483600;background:rgba(194,24,91,.95);color:#fff;font:600 13px/1.3 -apple-system,"PingFang SC",sans-serif;padding:9px 14px;border-radius:12px;text-align:center;box-shadow:0 4px 14px rgba(0,0,0,.2)';
    (document.body || document.documentElement).appendChild(uiBar);
  }

  var touchHandledAt = 0;
  function onTouchEnd(e) {
    if (!picking) return;
    // 不处理顶部提示条和底部菜单本身的触摸
    if (isOwnUI(e.target)) {
      if (uiBar && (e.target === uiBar)) {
        e.preventDefault(); e.stopPropagation(); exitPick();
        touchHandledAt = Date.now();
      }
      return;
    }
    var t = e.changedTouches && e.changedTouches[0];
    if (!t) return;
    handleSelect(t.clientX, t.clientY, e.target, e);
    touchHandledAt = Date.now();
  }

  function onPick(e) {
    if (!picking) return;
    if (isOwnUI(e.target)) {
      if (uiBar && e.target === uiBar) {
        e.preventDefault(); e.stopPropagation();
        exitPick();
      }
      return; // 底部菜单按钮自己处理自己的 click，绝不拦截！
    }
    if (Date.now() - touchHandledAt < 500) {
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      return;
    }
    handleSelect(e.clientX || 0, e.clientY || 0, e.target, e);
  }

  function handleSelect(x, y, targetEl, ev) {
    if (ev) { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation(); }
    var el = targetEl;
    if (x || y) {
      try { var hit = document.elementFromPoint(x, y); if (hit) el = hit; } catch (err) {}
    }
    if (isProtected(el)) { el = targetEl; }
    if (isProtected(el)) return;
    clearHighlight();
    highlight(el);
    showActionMenu(el);
  }

  function findBannerWrapper(el) {
    // 向上找到最适合一起隐藏的包装容器：包着整张横幅图、且不含大片正文的父块
    var cur = el.parentElement || el.parentNode;
    var best = el;
    var steps = 0;
    while (cur && cur !== document.body && steps < 5 && !isProtected(cur)) {
      var r = cur.getBoundingClientRect();
      // 如果父块比子块宽高只大一点（padding 包装），优先选它
      var er = el.getBoundingClientRect();
      var ratio = (r.width * r.height) / Math.max(1, er.width * er.height);
      if (ratio > 4 && r.height > 700) break; // 太大说明是整块页面列表，停住
      best = cur;
      if (r.height > er.height + 60) break;   // 父容器明显高于子元素，说明包装边界已到
      cur = cur.parentElement || cur.parentNode;
      steps++;
    }
    return best;
  }

  function showActionMenu(el) {
    hideMenu();
    actionBox = document.createElement('div');
    actionBox.id = '__shtBlockMenu';
    actionBox.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(112px + env(safe-area-inset-bottom,0px));z-index:2147483610;background:#fff;color:#16181d;border-radius:14px;padding:12px;box-shadow:0 6px 24px rgba(0,0,0,.25);font:14px/1.4 -apple-system,"PingFang SC",sans-serif';
    var desc = document.createElement('div');
    desc.style.cssText = 'font-size:12px;color:#6b7280;margin-bottom:8px;word-break:break-all';
    var clsTxt = (el.className && typeof el.className === 'string') ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
    desc.textContent = '已选中：' + el.tagName.toLowerCase() + (el.id ? '#' + el.id : clsTxt);
    actionBox.appendChild(desc);

    function addBtn(title, bg, color, fn) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = title;
      b.style.cssText = 'display:block;width:100%;margin:6px 0;padding:13px;border:0;border-radius:10px;font:600 14px -apple-system,sans-serif;background:' + bg + ';color:' + color; 
      // 同时监听 click（WKWebView 触发 click 时正常走按钮，不会被 onPick 拦截）
      b.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation();
        if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
        fn();
      }, false);
      actionBox.appendChild(b);
    }

    // 对图片类广告优先提供“直接隐藏整个广告框”推荐项
    var targetBox = (el.tagName === 'IMG' || el.tagName === 'A') ? findBannerWrapper(el) : el;
    var boxSel = buildSelector(targetBox);
    var elSel = buildSelector(el);

    if (boxSel && boxSel !== elSel) {
      addBtn('🚫 屏蔽整个广告框（推荐）', '#c2185b', '#fff', function () {
        addRule(boxSel, desc.textContent);
        clearSelectionAndClose();
      });
      addBtn('仅隐藏这一张图片 / 元素', '#eef2ff', '#3730a3', function () {
        addRule(elSel, '单个元素');
        clearSelectionAndClose();
      });
    } else {
      addBtn('🚫 屏蔽选中内容', '#c2185b', '#fff', function () {
        addRule(elSel, desc.textContent);
        clearSelectionAndClose();
      });
      // 若还能往上找外层广告容器再给一个选项
      var p = el.parentElement || el.parentNode;
      var pSel = (p && p !== document.body && !isProtected(p)) ? buildSelector(p) : '';
      if (pSel && pSel !== elSel) {
        addBtn('⬆ 改屏蔽外层容器', '#eef2ff', '#3730a3', function () {
          addRule(pSel, '外层容器');
          clearSelectionAndClose();
        });
      }
    }
    addBtn('取消选择', '#f3f4f6', '#374151', function () { clearSelectionAndClose(false); });
    (document.body || document.documentElement).appendChild(actionBox);
  }

  function clearSelectionAndClose(resetOutline) {
    hideMenu();
    if (resetOutline !== false) clearHighlight();
  }

  function hideMenu() {
    var m = document.getElementById('__shtBlockMenu');
    if (m) m.remove();
  }

  function addRule(sel, label) {
    if (!sel) return false;
    var rules = getRules().slice();
    for (var i = 0; i < rules.length; i++) if (rules[i].selector === sel) { applyRules(); return true; }
    rules.push({ selector: sel, label: String(label || '').slice(0, 80) });
    if (rules.length > 200) rules = rules.slice(-200);
    saveRules(rules);
    applyRules();
    return true;
  }

  function removeRule(sel) {
    saveRules(getRules().filter(function (r) { return r.selector !== sel; }));
    applyRules();
  }

  function clearAll() {
    saveRules([]);
    applyRules();
  }

  function rewriteLinksFrom(baseInfo) {
    try {
      if (!baseInfo || !baseInfo.rewrite || !baseInfo.legacyHosts || !baseInfo.legacyHosts.length) return;
      var newBase = baseInfo.base;
      var n = new URL(newBase);
      var anchors = document.querySelectorAll('a[href]');
      var limit = Math.min(anchors.length, 3000);
      for (var i = 0; i < limit; i++) {
        var a = anchors[i];
        var href = a.getAttribute('href') || '';
        if (!/^https?:\/\//i.test(href)) continue;
        try {
          var u = new URL(href);
          var h = u.hostname.toLowerCase();
          for (var j = 0; j < baseInfo.legacyHosts.length; j++) {
            var legacy = baseInfo.legacyHosts[j].toLowerCase();
            if (h === legacy || h.slice(-(legacy.length + 1)) === ('.' + legacy)) {
              u.protocol = n.protocol;
              u.host = n.host;
              a.setAttribute('href', u.toString());
              break;
            }
          }
        } catch (e) {}
      }
    } catch (e) {}
  }

  window.SHTManualBlock = {
    enterPick: enterPick,
    exitPick: exitPick,
    addRule: addRule,
    removeRule: removeRule,
    clearAll: clearAll,
    list: function () { return getRules().slice(); },
    apply: applyRules,
    rewriteLinks: rewriteLinksFrom
  };

  function boot() {
    try { applyRules(); } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
