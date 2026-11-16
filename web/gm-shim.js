/* 98 强化 0.2.4：内置运行环境，无需油猴。设置保存在当前网站域名的 localStorage。 */
(function (global) {
  'use strict';
  if (global.__SHT_GM__) return;
  var prefix = 'sht98.v1:';
  function value(key, fallback) {
    try {
      var text = localStorage.getItem(prefix + key);
      return text === null ? fallback : JSON.parse(text);
    } catch (_) { return fallback; }
  }
  function save(key, val) {
    return new Promise(function (resolve, reject) {
      try { localStorage.setItem(prefix + key, JSON.stringify(val)); resolve(true); }
      catch (e) { reject(e); }
    });
  }
  function addStyle(css) {
    var el = document.createElement('style');
    el.setAttribute('data-sht98', 'style'); el.textContent = css;
    (document.head || document.documentElement).appendChild(el); return el;
  }
  function toast(text, title) {
    var old = document.getElementById('__sht_toast'); if (old) old.remove();
    var el = document.createElement('div'); el.id = '__sht_toast';
    el.textContent = (title ? title + '\n' : '') + text;
    el.style.cssText = 'position:fixed;z-index:2147483600;left:50%;bottom:calc(160px + env(safe-area-inset-bottom));transform:translateX(-50%);max-width:85vw;padding:10px 16px;border-radius:12px;background:rgba(25,27,32,.92);color:#fff;font:13px/1.5 -apple-system,"PingFang SC",sans-serif;white-space:pre-line;text-align:center;pointer-events:none;box-shadow:0 4px 20px #0003';
    (document.body || document.documentElement).appendChild(el);
    setTimeout(function () { el.remove(); }, 3800);
  }
  function openInTab(url) { location.href = url; }
  function registerMenuCommand() { /* App 内使用底部“设置”入口 */ }
  var sync = {
    getValue: function (key, fallback) { return value(key, fallback); },
    setValue: function (key, val) { try { localStorage.setItem(prefix + key, JSON.stringify(val)); return true; } catch (_) { return false; } },
    deleteValue: function (key) { localStorage.removeItem(prefix + key); },
    listValues: function () { var a = []; for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k.indexOf(prefix) === 0) a.push(k.slice(prefix.length)); } return a; },
    addStyle: addStyle, openInTab: openInTab, registerMenuCommand: registerMenuCommand, notification: toast
  };
  var asyncApi = {
    getValue: function (k, d) { return Promise.resolve(value(k, d)); },
    setValue: save,
    deleteValue: function (k) { localStorage.removeItem(prefix + k); return Promise.resolve(); },
    listValues: function () { return Promise.resolve(sync.listValues()); },
    addStyle: addStyle, openInTab: openInTab, registerMenuCommand: registerMenuCommand, notification: toast
  };
  Object.assign(global, {
    GM: asyncApi, GM_getValue: sync.getValue, GM_setValue: sync.setValue,
    GM_deleteValue: sync.deleteValue, GM_listValues: sync.listValues,
    GM_addStyle: addStyle, GM_openInTab: openInTab,
    GM_registerMenuCommand: registerMenuCommand, GM_notification: toast,
    unsafeWindow: global, __SHT_GM__: true
  });
})(window);
