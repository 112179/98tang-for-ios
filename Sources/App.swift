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

    func syncState() {
        guard let wv = webView else { return }
        canBack = wv.canGoBack
        canForward = wv.canGoForward
        if let t = wv.title, !t.isEmpty { title = t }
        isLoading = wv.isLoading
    }
}
