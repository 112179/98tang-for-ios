/* App 设置：使用增强脚本的原始存储键，不读写 Cookie。 */
window.SHTSettings = (function () {
  var defaults = { openIntroAfterUpdate: true, enableQuickBtn: true, quickBtnPosition: 'right', enableSortByDateline: false, enableAutoPaginationSearch: true, enableSectionFilterSearch: true };
  function uid() {
    var links = document.querySelectorAll('#um .vwmy a[href*="uid="], a[href*="mod=space"][href*="uid="]');
    for (var i = 0; i < links.length; i++) { var m = links[i].href.match(/uid=(\d+)/); if (m) return m[1]; }
    try {
      var text = Array.from(document.scripts).map(function (s) { return s.textContent; }).join('\n');
      var match = text.match(/discuz_uid\s*=\s*['"](\d+)['"]/); if (match) return match[1];
    } catch (_) {}
    return '-1';
  }
  function get(key, d) { try { var x = localStorage.getItem('sht98.v1:' + key); return x === null ? d : JSON.parse(x); } catch (_) { return d; } }
  function load() {
    var id = uid(), main = Object.assign({}, defaults, get('98_main_config#' + id, {}));
    var raw = get('98_users_config#' + id, {}), favored = [], blocked = [];
    Object.keys(raw || {}).forEach(function (k) {
      if (!raw[k]) return;
      if (raw[k].favored) favored.push({ uid: k, username: raw[k].username || k });
      if (raw[k].blocked) blocked.push({ uid: k, username: raw[k].username || k });
    });
    return { uid: id, config: main, favored: favored, blocked: blocked };
  }
  function save(payload) {
    var id = uid(), c = payload.config || {}, allowed = {};
    Object.keys(defaults).forEach(function (k) { if (Object.prototype.hasOwnProperty.call(c, k)) allowed[k] = c[k]; });
    var current = get('98_main_config#' + id, {});
    localStorage.setItem('sht98.v1:98_main_config#' + id, JSON.stringify(Object.assign({}, current, allowed)));
    var raw = get('98_users_config#' + id, {});
    (payload.remove || []).forEach(function (item) { if (raw[item.uid]) { delete raw[item.uid][item.kind]; if (!raw[item.uid].favored && !raw[item.uid].blocked) delete raw[item.uid]; } });
    localStorage.setItem('sht98.v1:98_users_config#' + id, JSON.stringify(raw)); return load();
  }
  function openPanel() {
    if (document.getElementById('__sht_settings')) return;
    var data = load();
    var panel = document.createElement('div'); panel.id = '__sht_settings';
    panel.style.cssText = 'position:fixed;inset:0;z-index:2147483500;background:#f4f5f7;color:#20242b;overflow-y:auto;font:16px/1.5 -apple-system,"PingFang SC",sans-serif;padding:0 16px calc(36px + env(safe-area-inset-bottom));box-sizing:border-box';
    var head = document.createElement('div'); head.style.cssText = 'position:sticky;top:0;display:flex;align-items:center;justify-content:space-between;background:#f4f5f7;padding:16px 0 12px;font-weight:600;z-index:1';
    var title = document.createElement('span'); title.textContent = '98 强化设置'; head.appendChild(title);
    var close = document.createElement('button'); close.textContent = '完成'; close.style.cssText = 'border:0;background:#292d35;color:#fff;border-radius:18px;padding:8px 17px;font-size:14px'; close.onclick = function () { panel.remove(); }; head.appendChild(close); panel.appendChild(head);
    function card(name) { var c = document.createElement('section'); c.style.cssText = 'background:#fff;padding:6px 16px;border-radius:15px;margin:12px 0'; var h = document.createElement('h3'); h.textContent = name; h.style.cssText = 'font-size:13px;color:#9095a0;margin:10px 0 5px'; c.appendChild(h); panel.appendChild(c); return c; }
    function toggle(c, text, key) { var row = document.createElement('label'); row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:52px;border-bottom:1px solid #f0f1f3'; var t = document.createElement('span'); t.textContent = text; var i = document.createElement('input'); i.type = 'checkbox'; i.checked = !!data.config[key]; i.style.cssText = 'width:22px;height:22px;accent-color:#c2185b'; row.append(t,i); c.appendChild(row); i.onchange = function () { data.config[key] = i.checked; data = save({config:data.config,remove:[]}); }; }
    var r = card('帖子与浏览'); toggle(r,'在读帖时添加快捷按钮','enableQuickBtn'); toggle(r,'帖子按时间排序','enableSortByDateline'); toggle(r,'自动打开功能更新说明','openIntroAfterUpdate');
    var s = card('搜索'); toggle(s,'板块筛选','enableSectionFilterSearch'); toggle(s,'搜索自动翻页','enableAutoPaginationSearch');
    function users(kind,name) { var c=card(name); var arr=data[kind]; if (!arr.length) { var p=document.createElement('p');p.textContent='暂无记录';p.style.color='#9297a1';c.appendChild(p); } arr.forEach(function (u) { var row=document.createElement('div');row.style.cssText='display:flex;justify-content:space-between;align-items:center;min-height:48px;border-bottom:1px solid #f0f1f3';var n=document.createElement('span');n.textContent=u.username;var b=document.createElement('button');b.textContent='移除';b.style.cssText='border:0;background:#f3f4f6;color:#c2185b;padding:6px 12px;border-radius:9px';b.onclick=function(){data=save({config:data.config,remove:[{uid:u.uid,kind:kind}]});row.remove();};row.append(n,b);c.appendChild(row); }); }
    users('favored','收藏用户管理'); users('blocked','屏蔽用户管理');
    var note=card('说明');note.textContent='基于 98 强化 0.2.4。设置只保存在本机当前网站域名；修改后请刷新页面。';note.style.cssText += ';font-size:13px;color:#9297a1;padding:12px';
    (document.body || document.documentElement).appendChild(panel);
  }
  return { load: load, save: save, open: openPanel };
})();
