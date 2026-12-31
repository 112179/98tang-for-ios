import Foundation
import SwiftUI
import WebKit

/// 界面布局、位置与大小自定义参数（持久化到 UserDefaults，实时应用到网页与原生底栏）
@MainActor
final class LayoutSettings: ObservableObject {
    static let shared = LayoutSettings()

    @Published var lockHorizontal: Bool = true { didSet { save() } }
    @Published var topExtra: Double = 0 { didSet { save() } }          // -40 ... 120 pt 顶栏下方额外间距
    @Published var sidePadding: Double = 0 { didSet { save() } }       // 0 ... 24 px 左右额外留白
    @Published var fontScale: Double = 1.0 { didSet { save() } }       // 0.85 ... 1.25 字号缩放
    @Published var barHeight: Double = 48 { didSet { save() } }        // 44 ... 68 pt 底栏高度
    @Published var barIconSize: Double = 18 { didSet { save() } }      // 14 ... 26 pt 底栏图标大小

    @Published var fabSideLeft: Bool = false { didSet { save() } }     // ⚡ 靠左 / 靠右
    @Published var fabOffsetY: Double = 0 { didSet { save() } }        // ⚡ 上下位置偏移（正数向上）0 ... 400
    @Published var fabScale: Double = 1.0 { didSet { save() } }        // ⚡ 大小缩放 0.8 ... 1.5
    @Published var showQuickFab: Bool = true { didSet { save() } }     // 显示 ⚡ 快捷按钮
    @Published var showAcctBar: Bool = true { didSet { save() } }      // 显示 🔑 账号浮条
    @Published var horizontalPhotos: Bool = true { didSet { save() } }   // 帖子图片横向滑动排列
    @Published var horizontalThreads: Bool = false { didSet { save() } }  // 帖子列表横向滑动翻页（默认关闭）

    private let prefix = "layout."

    private init() { load() }

    func load() {
        let d = UserDefaults.standard
        func num(_ k: String, _ def: Double) -> Double {
            let v = d.double(forKey: prefix + k)
            return (d.object(forKey: prefix + k) == nil) ? def : v
        }
        func flag(_ k: String, _ def: Bool) -> Bool {
            (d.object(forKey: prefix + k) as? Bool) ?? def
        }
        lockHorizontal = flag("lockHorizontal", true)
        topExtra = num("topExtra", 0)
        sidePadding = num("sidePadding", 0)
        fontScale = num("fontScale", 1.0)
        barHeight = num("barHeight", 48)
        barIconSize = num("barIconSize", 18)
        fabSideLeft = flag("fabSideLeft", false)
        fabOffsetY = num("fabOffsetY", 0)
        fabScale = num("fabScale", 1.0)
        showQuickFab = flag("showQuickFab", true)
        showAcctBar = flag("showAcctBar", true)
        horizontalPhotos = flag("horizontalPhotos", true)
        horizontalThreads = flag("horizontalThreads", false)
    }

    private func save() {
        let d = UserDefaults.standard
        d.set(lockHorizontal, forKey: prefix + "lockHorizontal")
        d.set(topExtra, forKey: prefix + "topExtra")
        d.set(sidePadding, forKey: prefix + "sidePadding")
        d.set(fontScale, forKey: prefix + "fontScale")
        d.set(barHeight, forKey: prefix + "barHeight")
        d.set(barIconSize, forKey: prefix + "barIconSize")
        d.set(fabSideLeft, forKey: prefix + "fabSideLeft")
        d.set(fabOffsetY, forKey: prefix + "fabOffsetY")
        d.set(fabScale, forKey: prefix + "fabScale")
        d.set(showQuickFab, forKey: prefix + "showQuickFab")
        d.set(showAcctBar, forKey: prefix + "showAcctBar")
        d.set(horizontalPhotos, forKey: prefix + "horizontalPhotos")
        d.set(horizontalThreads, forKey: prefix + "horizontalThreads")
    }

    /// 页面导航后需要重新下发一次（JS 环境是新页面）
    func invalidateCache() { firstApplyPending = true }

    func resetDefaults() {
        lockHorizontal = true
        topExtra = 0
        sidePadding = 0
        fontScale = 1.0
        barHeight = 48
        barIconSize = 18
        fabSideLeft = false
        fabOffsetY = 0
        fabScale = 1.0
        showQuickFab = true
        showAcctBar = true
        horizontalPhotos = true
        horizontalThreads = false
    }

    private var lastAppliedJSON: String?
    private var firstApplyPending = true

    func apply(to wv: WKWebView?, force: Bool = false) {
        guard let wv else { return }
        // 原生横向滚动锁定
        if lockHorizontal {
            var off = wv.scrollView.contentOffset
            if abs(off.x) > 0.5 {
                off.x = 0
                wv.scrollView.setContentOffset(off, animated: false)
            }
        }
        let dict: [String: Any] = [
            "lockHorizontal": lockHorizontal,
            "topExtra": topExtra,
            "sidePadding": sidePadding,
            "fontScale": fontScale,
            "fabSideLeft": fabSideLeft,
            "fabOffsetY": fabOffsetY,
            "fabScale": fabScale,
            "showQuickFab": showQuickFab,
            "showAcctBar": showAcctBar,
            "horizontalPhotos": horizontalPhotos,
            "horizontalThreads": horizontalThreads,
            "container": RuntimeEnvironment.isContainer,
            "immersive": AppearanceSettings.shared.immersive,
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: dict),
              let json = String(data: data, encoding: .utf8) else { return }
        // 页面加载完成后参数没变就不重复下发，避免每次导航多跑一次 JS
        if !force, json == lastAppliedJSON, !firstApplyPending { return }
        firstApplyPending = false
        lastAppliedJSON = json
        let js = "window.__shtApplyLayout ? window.__shtApplyLayout(\(json)) : 'no-fn'"
        wv.evaluateJavaScript(js, completionHandler: nil)
    }
}
