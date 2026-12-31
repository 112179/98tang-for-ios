#!/usr/bin/env python3
from pathlib import Path
import base64
import re

R = Path(__file__).resolve().parent
W = R / 'web'


def minify_css(css: str) -> str:
    # Remove block comments and collapse redundant whitespace safely
    css = re.sub(r'/\*[\s\S]*?\*/', '', css)
    lines = [ln.strip() for ln in css.splitlines() if ln.strip()]
    return '\n'.join(lines)


def escape_tpl(text: str) -> str:
    return text.replace('\\', '\\\\').replace('`', '\\`').replace('${', '\\${')


raw_css = '\n\n'.join([
    (W / 'style.css').read_text(),
    (W / 'enhancer.css').read_text(),
    (W / 'base.css').read_text(),
])
css = minify_css(raw_css)

# Stage 1 (.atDocumentStart): first-frame theme/layout classes + core CSS injection only
start_js = f'''(function () {{
  'use strict';
  var root = document.documentElement;
  if (root && root.classList) {{
    try {{
      var hOn = localStorage.getItem('sht_hphoto_pref') !== '0';
      if (hOn) root.classList.add('sht-hphoto');
      window.__sht_hphoto_on = hOn;
      var htOn = localStorage.getItem('sht_hthreads_pref') !== '0';
      window.__sht_hthreads_on = htOn;
    }} catch (e) {{}}
    try {{
      var th = localStorage.getItem('sht_theme_pref') || 'light';
      if (th === 'dark') root.classList.add('sht-dark');
      else if (th === 'eyecare') root.classList.add('sht-eyecare');
    }} catch (e) {{}}
  }}
  if (!document.getElementById('__sht_css')) {{
    var st = document.createElement('style');
    st.id = '__sht_css';
    st.textContent = `{escape_tpl(css)}`;
    (document.head || document.documentElement).appendChild(st);
  }}
}})();'''

# Stage 2 (.atDocumentEnd): full interaction scripts without duplicating CSS payload
boot = (W / 'inject.js').read_text().replace('__CSS__', '')
end_parts = [
    boot,
    W / 'gm-shim.js',
    W / 'settings.js',
    W / 'cloud115.js',
    W / 'accounts.js',
    W / 'adblock.js',
    W / 'enhancer.js',
]
start_payload = base64.b64encode(start_js.encode()).decode()
end_payload = base64.b64encode(
    '\n\n'.join(p if isinstance(p, str) else p.read_text() for p in end_parts).encode()
).decode()

s = f'''import Foundation

// 所有增强代码直接编入可执行文件；不依赖 WKWebView 的 bundle 文件查找。
enum Injected {{
    /// 首帧轻量脚本（.atDocumentStart）：主题/横向图 class 与核心 CSS 注入
    static let startJS: String = decode(startPayload)

    /// 交互与增强脚本（.atDocumentEnd）：页面解析完成后再执行，避免首屏解析阻塞
    static let endJS: String = decode(endPayload)

    /// 兼容旧引用
    static var js: String {{ endJS }}

    private static func decode(_ b64: String) -> String {{
        guard let data = Data(base64Encoded: b64),
              let text = String(data: data, encoding: .utf8) else {{ return "" }}
        return text
    }}

    private static let startPayload = """
{start_payload}
"""

    private static let endPayload = """
{end_payload}
"""
}}
'''
(R / 'Sources/Injected.swift').write_text(s)
print('已生成 Sources/Injected.swift（startJS + endJS），嵌入', len(end_parts), '个交互源文件')
