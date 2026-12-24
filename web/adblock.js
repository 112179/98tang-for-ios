/* 手动屏蔽广告 + 自定义镜像站链接改写（独立模块，localStorage 持久化） */
(function () {
  'use strict';
  if (window.SHTManualBlock) return;

  var RULES_KEY = 'sht_manual_ad_rules_v1';
  var picking = false;
  var hovered = null;
  var uiBar = null;
  var actionBox = null;

  function getRules() {
    try {
      var arr = JSON.parse(localStorage.getItem(RULES_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }

  function saveRules(arr) {
    try { localStorage.setItem(RULES_KEY, JSON.stringify(arr)); } catch (e) {}
  }

  function safeSelectorPart(s) {
    try { if (window.CSS && CSS.escape) return CSS.escape(s); } catch (e) {}
    return String(s).replace(/([ #.;:[\]>+~()])/g, '\\$1');
  }

  function isProtected(el) {
    if (!el || el.nodeType !== 1) return true;
    var tag = el.tagName;
    if (tag === 'HTML' || tag === 'BODY' || tag === 'SCRIPT' || tag === 'STYLE' || tag === 'META' || tag === 'LINK') return true;
    if (el.id === '__qa' || el.id === '__shtBlockBar' || el.id === '__shtBlockMenu' ||
        el.id === '__shtAcctBar' || el.id === '__shtUndoBlock' || el.id === '__sht_css' || el.id === '__sht_layout_css' ||
        el.id === '__toast' || el.id === '__sht_settings' || el.id === 'sht-cloud115-fab') return true;
    if (el.matches && el.matches('.n5_tbys, .message, .plc, .t_f, .blockcode, #wp, #ct, form, .threadlist')) return true;
    var p = el.parentElement || el.parentNode;
    var depth = 0;
    while (p && p !== document.body && depth < 6) {
      if (p.id === '__qa' || p.id === '__shtBlockBar' || p.id === '__shtBlockMenu') return true;
      p = p.parentElement || p.parentNode;
      depth++;
    }
    return false;
  }

  function buildSelector(el) {
    if (el.id && !/^[\d]|^__sht/i.test(el.id)) return '#' + safeSelectorPart(el.id);
    var tag = el.tagName.toLowerCase();
    var classes = [];
    var cls = (typeof el.className === 'string' ? el.className : '').trim().split(/\s+/);
    for (var i = 0; i < cls.length && classes.length < 3; i++) {
      var c = cls[i];
      if (!c || /^(on|cur|active|hover|xw1|sht-|pp-)/i.test(c)) continue;
      classes.push(safeSelectorPart(c));
    }
    if (classes.length) return tag + '.' + classes.join('.');
    var attrs = ['data-id', 'data-aid', 'data-ad', 'role'];
    for (var j = 0; j < attrs.length; j++) {
      var v = el.getAttribute && el.getAttribute(attrs[j]);
      if (v && v.length < 40) return tag + '[' + attrs[j] + '="' + v.replace(/"/g, '') + '"]';
    }
    var path = tag;
    var cur = el.parentElement || el.parentNode;
    for (var d = 0; cur && cur !== document.body && d < 4; d++) {
      var idx = 1;
      for (var m = 0; m < cur.children.length; m++) {
        if (cur.children[m] === el) break;
        if (cur.children[m].tagName === el.tagName) idx++;
      }
      path = cur.tagName.toLowerCase() + ':nth-of-type(' + idx + ') > ' + path;
      el = cur;
      cur = cur.parentElement || cur.parentNode;
    }
    return path;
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
      css += rules[i].selector + ' { display: none !important; height: 0 !important; max-height: 0 !important; overflow: hidden !important; margin: 0 !important; }\n';
    }
    st.textContent = css;
  }

  function clearHighlight() {
    if (hovered) hovered.style.outline = '';
    hovered = null;
  }

  function enterPick() {
    if (picking) { exitPick(); return; }
    picking = true;
    showBar('🚫 屏蔽模式已开启：点选广告进行屏蔽（点此退出）');
    document.addEventListener('touchstart', onTouchMove, true);
    document.addEventListener('mouseover', onHover, true);
    document.addEventListener('click', onPickClick, true);
  }

  function exitPick() {
    picking = false;
    clearHighlight();
    document.removeEventListener('touchstart', onTouchMove, true);
    document.removeEventListener('mouseover', onHover, true);
    document.removeEventListener('click', onPickClick, true);
    if (uiBar) { uiBar.remove(); uiBar = null; }
    hideMenu();
  }

  function showBar(text) {
    if (uiBar) uiBar.remove();
    uiBar = document.createElement('div');
    uiBar.id = '__shtBlockBar';
    uiBar.textContent = text;
    uiBar.style.cssText = 'position:fixed;top:calc(50px + env(safe-area-inset-top,0px));left:10px;right:10px;z-index:2147483600;background:rgba(194,24,91,.94);color:#fff;font:600 13px/1.3 -apple-system,"PingFang SC",sans-serif;padding:9px 14px;border-radius:12px;text-align:center;box-shadow:0 4px 14px rgba(0,0,0,.2)';
    uiBar.addEventListener('click', function (e) { e.stopPropagation(); exitPick(); }, true);
    (document.body || document.documentElement).appendChild(uiBar);
  }

  function onTouchMove(e) {
    if (!picking) return;
    var t = e.touches && e.touches[0];
    if (!t) return;
    highlight(document.elementFromPoint(t.clientX, t.clientY));
  }
  function onHover(e) {
    if (picking) highlight(e.target);
  }
  function highlight(el) {
    if (!el || el.nodeType !== 1 || el === uiBar || isProtected(el)) return;
    if (hovered && hovered !== el) hovered.style.outline = '';
    hovered = el;
    el.style.outline = '3px solid #e0245e';
    el.style.outlineOffset = '-2px';
  }

  function onPickClick(e) {
    if (!picking) return;
    if (e.target === uiBar || (uiBar && uiBar.contains(e.target))) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    var el = (e.clientX || e.clientY) ? document.elementFromPoint(e.clientX, e.clientY) : e.target;
    el = el || e.target;
    if (isProtected(el)) return;
    clearHighlight();
    highlight(el);
    showActionMenu(el);
  }

  function showActionMenu(el) {
    hideMenu();
    actionBox = document.createElement('div');
    actionBox.id = '__shtBlockMenu';
    actionBox.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(118px + env(safe-area-inset-bottom,0px));z-index:2147483610;background:#fff;color:#16181d;border-radius:14px;padding:12px;box-shadow:0 6px 24px rgba(0,0,0,.25);font:14px/1.4 -apple-system,"PingFang SC",sans-serif';
    var desc = document.createElement('div');
    desc.style.cssText = 'font-size:12px;color:#6b7280;margin-bottom:10px;word-break:break-all';
    var clsTxt = (el.className && typeof el.className === 'string') ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
    desc.textContent = '选中：' + el.tagName.toLowerCase() + (el.id ? '#' + el.id : clsTxt);
    actionBox.appendChild(desc);

    function addBtn(title, bg, color, fn) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = title;
      b.style.cssText = 'display:block;width:100%;margin:6px 0;padding:11px;border:0;border-radius:10px;font:600 14px -apple-system,sans-serif;background:' + bg + ';color:' + color;
      b.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation();
        fn();
      }, true);
      actionBox.appendChild(b);
    }
    addBtn('🚫 屏蔽此块', '#c2185b', '#fff', function () { addRule(buildSelector(el), clsTxt || el.tagName.toLowerCase()); hideMenu(); clearHighlight(); });
    var parent = el.parentElement || el.parentNode;
    if (parent && parent !== document.body && !isProtected(parent)) {
      addBtn('⬆ 屏蔽外层广告容器', '#f3e8ff', '#6d28d9', function () { addRule(buildSelector(parent), '外层容器'); hideMenu(); clearHighlight(); });
    }
    addBtn('取消选择', '#f3f4f6', '#374151', function () { hideMenu(); clearHighlight(); });
    (document.body || document.documentElement).appendChild(actionBox);
  }

  function hideMenu() {
    var m = document.getElementById('__shtBlockMenu');
    if (m) m.remove();
  }

  function addRule(sel, label) {
    if (!sel) return false;
    var rules = getRules();
    for (var i = 0; i < rules.length; i++) if (rules[i].selector === sel) return true;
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
    list: getRules,
    apply: applyRules,
    rewriteLinks: rewriteLinksFrom
  };

  function boot() {
    try { applyRules(); } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
