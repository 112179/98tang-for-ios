import SwiftUI
import WebKit

@main
struct SHTApp: App {
    @StateObject private var model = BrowserModel()

    var body: some Scene {
        WindowGroup {
            RootView(model: model)
                .preferredColorScheme(.light)
        }
    }
}

// MARK: - 浏览器状态

final class BrowserModel: NSObject, ObservableObject {
    @Published var title: String = "色花堂"
    @Published var progress: Double = 0
    @Published var canBack = false
    @Published var canForward = false
    @Published var isLoading = true
    @Published var failedMessage: String? = nil
    @Published var jsAlive = false
    @Published var diag: [[String]] = []
    @Published var showDiag = false
    /// 当前网页自动识别到的 115 可离线链接（magnet / ed2k / 115 分享等）
    @Published var detected115Links: [String] = []
    /// 用于 RootView 弹出的 115 云下载 sheet（item 驱动，避免连点状态错乱）
    @Published var cloud115Sheet: Cloud115SheetRequest? = nil

    weak var webView: WKWebView?

    let homeURL = URL(string: "https://www.sehuatang.net/forum.php?mobile=2")!
    // 首次进入若被年龄门拦下，点“进入”后回到这里
    let rootHost = "sehuatang.net"

    func open(_ url: URL? = nil) {
        let target = url ?? homeURL
        guard let wv = webView else { return }
        failedMessage = nil
        wv.load(URLRequest(url: target, cachePolicy: .useProtocolCachePolicy, timeoutInterval: 30))
    }

    func refreshDiag() {
        webView?.evaluateJavaScript("window.__shtReport ? (window.__shtReport(), 'ok') : 'no'") { _, _ in }
    }

    func openSettings() {
        webView?.evaluateJavaScript("window.SHTSettings ? SHTSettings.open() : 'unavailable'") { [weak self] result, _ in
            if result as? String == "unavailable" {
                self?.open(URL(string: "https://www.sehuatang.net/home.php?mod=spacecp&ac=enhancer&mobile=2")!)
            }
        }
    }

    func reload() {
        failedMessage = nil
        if (webView?.url?.absoluteString ?? "").isEmpty {
            open()
        } else {
            webView?.reload()
        }
    }

    func goBack() {
        guard let wv = webView, wv.canGoBack else { return }
        wv.goBack()
    }

    func goForward() {
        guard let wv = webView, wv.canGoForward else { return }
        wv.goForward()
    }

    func scrollToTop() {
        webView?.evaluateJavaScript("window.scrollTo({top:0,behavior:'smooth'});", completionHandler: nil)
    }

    /// 触发网页重新扫描链接并弹出 115 云下载面板；JS 不可用时用最近一次上报的链接
    func openCloud115Sheet() {
        let fallback = detected115Links
        guard let wv = webView else {
            cloud115Sheet = Cloud115SheetRequest(links: fallback)
            return
        }
        wv.evaluateJavaScript("window.SHTCloud115 ? window.SHTCloud115.scan() : {links: []}") { [weak self] result, _ in
            DispatchQueue.main.async {
                guard let self else { return }
                if let dict = result as? [String: Any], let links = dict["links"] as? [String] {
                    self.detected115Links = links
                    self.cloud115Sheet = Cloud115SheetRequest(links: links)
                } else {
                    self.cloud115Sheet = Cloud115SheetRequest(links: fallback)
                }
            }
        }
    }

    func syncState() {
        guard let wv = webView else { return }
        canBack = wv.canGoBack
        canForward = wv.canGoForward
        if let t = wv.title, !t.isEmpty { title = t }
        isLoading = wv.isLoading
    }
}


struct Cloud115SheetRequest: Identifiable {
    let id = UUID()
    let links: [String]
}
