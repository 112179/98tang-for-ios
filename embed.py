#!/usr/bin/env python3
from pathlib import Path
import base64
R=Path(__file__).resolve().parent
W=R/'web'
css='\n\n'.join([(W/'style.css').read_text(),(W/'enhancer.css').read_text(),(W/'base.css').read_text()])
boot=(W/'inject.js').read_text().replace('__CSS__',css.replace('\\','\\\\').replace('`','\\`').replace('${','\\${'))
parts=[boot,W/'gm-shim.js',W/'settings.js',W/'cloud115.js',W/'accounts.js',W/'adblock.js',W/'enhancer.js']
payload=base64.b64encode('\n\n'.join(p if isinstance(p,str) else p.read_text() for p in parts).encode()).decode()
s='''import Foundation

// 所有增强代码直接编入可执行文件；不依赖 WKWebView 的 bundle 文件查找。
enum Injected {
    static let js: String = {
        guard let data = Data(base64Encoded: payload),
              let text = String(data: data, encoding: .utf8) else { return "" }
        return text
    }()

    private static let payload = """
'''+payload+'''\n"""\n}\n'''
(R/'Sources/Injected.swift').write_text(s)
print('已生成 Sources/Injected.swift，嵌入',len(parts),'个源文件')
