/* 98tang 论坛账号密码：登录表单检测、原生自动填充与安全保存桥（Native handler: accountBridge） */
(function () {
  'use strict';
  if (window.__shtAccountsLoaded) return;
  window.__shtAccountsLoaded = true;

  function post(payload) {
    try {
      var h = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.accountBridge;
      if (h && typeof h.postMessage === 'function') h.postMessage(payload);
    } catch (e) {}
  }

  function isVisibleInput(el) {
    if (!el) return false;
    try {
      var cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || el.type === 'hidden') return false;
      var r = el.getBoundingClientRect();
      // 部分弹窗登录框在 DOM 里但尚未展开：仅排除 display:none，尺寸为 0 时仍允许后续填充
      if (r.height > 0 && r.width === 0) return false;
      return true;
    } catch (e) { return true; }
  }

  function findLoginFields(root) {
    var scope = root || document;
    var pwds = scope.querySelectorAll('input[type="password"]');
    var pwd = null;
    for (var i = 0; i < pwds.length; i++) {
      if (isVisibleInput(pwds[i])) { pwd = pwds[i]; break; }
    }
    if (!pwd && pwds.length) pwd = pwds[0];
    if (!pwd) return null;

    var form = pwd.closest ? pwd.closest('form') : null;
    var searchRoot = form || scope;
    var uname = searchRoot.querySelector('input[name="username"], input[name="account"], #ls_username, input[autocomplete="username"]');
    if (!uname || !isVisibleInput(uname)) {
      // 兜底：在密码框之前的可见文本输入框中找
      var inputs = searchRoot.querySelectorAll('input[type="text"], input:not([type]), input[type="tel"], input[type="email"]');
      var best = null;
      for (var j = 0; j < inputs.length; j++) {
        var inp = inputs[j];
        if (inp.type === 'password' || !isVisibleInput(inp)) continue;
        var n = (inp.name || '') + ' ' + (inp.id || '');
        if (/search|keyword|q\b|query|verify|seccode|hash/i.test(n)) continue;
        best = inp;
        // 优先离密码框最近的（DOM 顺序最后一个且在前面的）
        if (inp.compareDocumentPosition && (inp.compareDocumentPosition(pwd) & 4)) break;
      }
      uname = best || uname;
    }
    return { form: form, user: uname, pwd: pwd };
  }

  function setValue(el, val) {
    try {
      var proto = el instanceof HTMLInputElement ? HTMLInputElement.prototype : Object.getPrototypeOf(el);
      var desc = Object.getOwnPropertyDescriptor(proto, 'value');
      if (desc && desc.set) desc.set.call(el, val); else el.value = val;
    } catch (e) { el.value = val; }
    try {
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.dispatchEvent(new Event('blur', { bubbles: false }));
    } catch (e) {}
  }

  var lastSubmittedKey = '';
  var lastSubmitAt = 0;

  function handleSubmit() {
    try {
      var f = findLoginFields(document);
      if (!f || !f.user || !f.pwd) return;
      var u = (f.user.value || '').trim();
      var p = f.pwd.value || '';
      if (!u || !p) return;
      var now = Date.now();
      var k = u + '::' + p;
      // 10 秒内同一账号密码只上报一次（避免表单 submit 与按钮 click 双触发）
      if (k === lastSubmittedKey && now - lastSubmitAt < 10000) return;
      lastSubmittedKey = k;
      lastSubmitAt = now;
      post({ type: 'loginSubmit', username: u, password: p });
    } catch (e) {}
  }

  function onDocClick(e) {
    try {
      var t = e.target && e.target.closest ? e.target.closest('button[type="submit"], input[type="submit"], button[name="loginsubmit"], button[name="loginsubmitbtn"], #ls_submit, a.logbtn, button[class*="login"]') : null;
      if (t) handleSubmit();
      if (e.target && e.target.id === '__shtAcctBarBtn') {
        e.preventDefault(); e.stopPropagation();
        post({ type: 'openAccounts' });
      }
    } catch (e) {}
  }

  function injectLoginBar() {
    try {
      if (document.getElementById('__shtAcctBar')) return;
      var f = findLoginFields(document);
      if (!f || !document.body) return;
      var bar = document.createElement('div');
      bar.id = '__shtAcctBar';
      bar.style.cssText = 'position:fixed;left:12px;bottom:calc(122px + env(safe-area-inset-bottom,0px));z-index:2147481700;display:flex;align-items:center;gap:6px;padding:8px 14px;border-radius:22px;background:#1f2937;color:#fff;font:600 13px/1 -apple-system,"PingFang SC",sans-serif;box-shadow:0 3px 12px rgba(0,0,0,.2)';
      bar.textContent = '🔑 账号密码';
      bar.id = '__shtAcctBar';
      var btn = document.createElement('div');
      btn.id = '__shtAcctBarBtn';
      btn.style.cssText = 'color:#93c5fd;margin-left:4px';
      btn.textContent = '管理/填入';
      bar.appendChild(btn);
      document.body.appendChild(bar);
    } catch (e) {}
  }

  function tryAutoFillLoop(u, p, attempt) {
    if (attempt > 4) return;
    var f = findLoginFields(document);
    if (!f) {
      setTimeout(function () { tryAutoFillLoop(u, p, attempt + 1); }, 1200);
      return;
    }
    // 只在用户名为空或等于占位时填入，绝不覆盖用户正在手输的内容
    if (f.user && !(f.user.value || '').trim()) {
      setValue(f.user, u);
      setValue(f.pwd, p);
      window.__shtAutoFilled = u;
    } else if (f.pwd && !(f.pwd.value || '')) {
      setValue(f.pwd, p);
    }
  }

  window.__shtFillLogin = function (u, p) {
    try {
      var f = findLoginFields(document);
      if (!f || !f.user) return false;
      setValue(f.user, String(u || ''));
      setValue(f.pwd, String(p || ''));
      toastHint('已填入账号 ' + String(u || ''));
      return true;
    } catch (e) { return false; }
  };

  window.__shtTryAutoFill = function (u, p) {
    tryAutoFillLoop(String(u || ''), String(p || ''), 0);
  };

  function toastHint(msg) {
    var el = document.getElementById('__toast');
    if (el) {
      el.textContent = msg;
      el.classList.add('show');
      setTimeout(function () { el.classList.remove('show'); }, 1600);
    }
  }

  function checkLoginPage() {
    if (!findLoginFields(document)) return false;
    injectLoginBar();
    if (!window.__shtAutoFilledNotified) {
      window.__shtAutoFilledNotified = true;
      post({ type: 'loginPageReady' });
    }
    return true;
  }

  function start() {
    document.addEventListener('submit', function (e) {
      // 只对包含密码框的表单上报登录凭据
      try {
        var form = e.target;
        if (form && form.querySelector && form.querySelector('input[type="password"]')) handleSubmit();
      } catch (err) {}
    }, true);
    document.addEventListener('click', function (e) {
      onDocClick(e);
      try {
        if (e.target && e.target.closest && e.target.closest('a[href*="logging"], a[href*="member.php"], .logbtn, [onclick*="login"]')) {
          setTimeout(checkLoginPage, 300);
        }
      } catch (err) {}
    }, true);

    // 非登录页只检查一次，避免 30s 周期轮询空转
    if (checkLoginPage()) return;
    if (/member\.php|logging|login/i.test(location.href || '')) {
      var tick = 0;
      var timer = setInterval(function () {
        tick++;
        if (checkLoginPage() || tick >= 10) clearInterval(timer);
      }, 1500);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
