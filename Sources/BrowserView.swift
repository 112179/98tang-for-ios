import SwiftUI
import WebKit


/// 带滑动防误触追踪的 WKWebView：通过被动手势识别器记录手指位移与滚动状态，
/// 不干扰正常滑动和点击，仅供导航代理拦截「滑动/滚动刚结束时被误触发的链接跳转」。
final class GuardedWebView: WKWebView {
    private(set) var gestureMoved = false
    private var gestureStart = CGPoint.zero
    private var lastPanMovedAt: Date = .distantPast
    private var lastScrollAt: Date = .distantPast
    private weak var trackedPan: UIPanGestureRecognizer?

    func installTouchTracking() {
        let pan = UIPanGestureRecognizer(target: self, action: #selector(handleTrackingPan(_:)))
        pan.cancelsTouchesInView = false
        pan.delaysTouchesBegan = false
        pan.delaysTouchesEnded = false
        pan.delegate = self
        addGestureRecognizer(pan)
        trackedPan = pan
    }

    func markScrolled() {
        lastScrollAt = Date()
    }

    /// 当前是否处于「手指正在滑屏 / 刚滑完 0.45 秒内 / 刚滚动完 0.45 秒内」状态
    func isSwipeOrMomentum() -> Bool {
        let now = Date()
        if gestureMoved && now.timeIntervalSince(lastPanMovedAt) < 0.45 { return true }
        if now.timeIntervalSince(lastPanMovedAt) < 0.35 { return true }
        if now.timeIntervalSince(lastScrollAt) < 0.45 { return true }
        return false
    }

    @objc private func handleTrackingPan(_ gr: UIPanGestureRecognizer) {
        switch gr.state {
        case .began:
            gestureStart = gr.location(in: self)
            gestureMoved = false
        case .changed:
            let p = gr.location(in: self)
            let movedDist = hypot(p.x - gestureStart.x, p.y - gestureStart.y)
            if gr.translation(in: self).y.magnitude > 7 || gr.translation(in: self).x.magnitude > 7 || movedDist > 10 {
                gestureMoved = true
                lastPanMovedAt = Date()
            }
        case .ended, .cancelled, .failed:
            if gestureMoved { lastPanMovedAt = Date() }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { [weak self] in
                self?.gestureMoved = false
            }
        default:
            break
        }
    }
}

extension GuardedWebView: UIGestureRecognizerDelegate {
    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer,
                           shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer) -> Bool {
        return true
    }
}

private final class WeakScriptMessageHandler: NSObject, WKScriptMessageHandler {
    private weak var target: WKScriptMessageHandler?

    init(_ target: WKScriptMessageHandler) {
        self.target = target
    }

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        target?.userContentController(userContentController, didReceive: message)
    }
}

struct BrowserWebView: UIViewRepresentable {
    @ObservedObject var model: BrowserModel

    static let userAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1"

    func makeCoordinator() -> Coordinator { Coordinator(model: model) }

    func makeUIView(context: Context) -> WKWebView {
        let cfg = WKWebViewConfiguration()
        cfg.allowsInlineMediaPlayback = true
        cfg.mediaTypesRequiringUserActionForPlayback = []
        cfg.defaultWebpagePreferences.preferredContentMode = .mobile
        cfg.defaultWebpagePreferences.allowsContentJavaScript = true
        cfg.websiteDataStore = .default()

        let ucc = WKUserContentController()
        // 两阶段主框架注入：startJS 仅负责首帧主题/横向图 class 与核心 CSS，endJS 在 DOM 解析完成后执行交互脚本
        ucc.addUserScript(WKUserScript(source: Injected.startJS,
                                       injectionTime: .atDocumentStart,
                                       forMainFrameOnly: true))
        ucc.addUserScript(WKUserScript(source: Injected.endJS,
                                       injectionTime: .atDocumentEnd,
                                       forMainFrameOnly: true))
        let weakHandler = WeakScriptMessageHandler(context.coordinator)
        ucc.add(weakHandler, name: "sht")
        ucc.add(weakHandler, name: "cloud115")
        ucc.add(weakHandler, name: "accountBridge")
        cfg.userContentController = ucc

        let wv = GuardedWebView(frame: .zero, configuration: cfg)
        wv.customUserAgent = Self.userAgent
        wv.allowsBackForwardNavigationGestures = true
        wv.scrollView.contentInsetAdjustmentBehavior = .never
        wv.scrollView.delegate = context.coordinator
        wv.scrollView.alwaysBounceHorizontal = false
        wv.navigationDelegate = context.coordinator
        (wv as? GuardedWebView)?.installTouchTracking()
        wv.uiDelegate = context.coordinator
        wv.isOpaque = false
        wv.backgroundColor = .systemBackground
        wv.scrollView.backgroundColor = .systemBackground
        if #available(iOS 16.4, *) { wv.isInspectable = true }

        context.coordinator.observe(wv)
        model.webView = wv
        // 等待 mobile=2 Cookie 写入完成后再发起首次导航，避免首跳命中桌面模板
        model.plantMobileCookies { [weak model] in
            model?.open()
        }
        return wv
    }

    static func dismantleUIView(_ uiView: WKWebView, coordinator: Coordinator) {
        let ucc = uiView.configuration.userContentController
        ucc.removeScriptMessageHandler(forName: "sht")
        ucc.removeScriptMessageHandler(forName: "cloud115")
        ucc.removeScriptMessageHandler(forName: "accountBridge")
        uiView.navigationDelegate = nil
        uiView.uiDelegate = nil
        uiView.scrollView.delegate = nil
        coordinator.cleanup()
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    static func mobileCookies(forDomain domain: String = ".sehuatang.net") -> [HTTPCookie] {
        var out: [HTTPCookie] = []
        let exp = Date().addingTimeInterval(60 * 60 * 24 * 180)
        for (name, value) in [("mobile", "2"), ("mobilev", "2")] {
            let props: [HTTPCookiePropertyKey: Any] = [
                .domain: domain,
                .path: "/",
                .name: name,
                .value: value,
                .expires: exp,
            ]
            if let c = HTTPCookie(properties: props) { out.append(c) }
        }
        return out
    }

    // MARK: - Coordinator

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, UIScrollViewDelegate {
        private let model: BrowserModel
        private var observations: [NSKeyValueObservation] = []
        private var crashTimestamps: [Date] = []

        init(model: BrowserModel) {
            self.model = model
        }

        func observe(_ wv: WKWebView) {
            observations.append(wv.observe(\.estimatedProgress, options: [.new]) { [weak self] w, _ in
                DispatchQueue.main.async { self?.model.progress = w.estimatedProgress }
            })
            observations.append(wv.observe(\.title, options: [.new]) { [weak self] w, _ in
                guard let t = w.title, !t.isEmpty else { return }
                DispatchQueue.main.async { self?.model.title = t }
            })
            observations.append(wv.observe(\.canGoBack, options: [.new]) { [weak self] w, _ in
                DispatchQueue.main.async { self?.model.canBack = w.canGoBack }
            })
            observations.append(wv.observe(\.canGoForward, options: [.new]) { [weak self] w, _ in
                DispatchQueue.main.async { self?.model.canForward = w.canGoForward }
            })
            observations.append(wv.observe(\.isLoading, options: [.new]) { [weak self] w, _ in
                DispatchQueue.main.async { self?.model.isLoading = w.isLoading }
            })
        }

        func cleanup() {
            observations.forEach { $0.invalidate() }
            observations.removeAll()
        }

        deinit { cleanup() }

        // 注入脚本回执
        func userContentController(_ userContentController: WKUserContentController,
                                   didReceive message: WKScriptMessage) {
            if message.name == "sht" {
                var items: [[String]] = []
                if let body = message.body as? [String: Any],
                   let arr = body["items"] as? [[String]] {
                    items = arr
                }
                DispatchQueue.main.async {
                    self.model.jsAlive = true
                    if !items.isEmpty { self.model.diag = items }
                }
                return
            }
            if message.name == "cloud115", let body = message.body as? [String: Any] {
                let type = body["type"] as? String ?? ""
                DispatchQueue.main.async {
                    switch type {
                    case "detected":
                        let links = (body["links"] as? [String]) ?? []
                        self.model.detected115Links = links
                    case "openSheet":
                        self.model.openCloud115Sheet()
                    default:
                        break
                    }
                }
            }
            if message.name == "accountBridge", let body = message.body as? [String: Any] {
                DispatchQueue.main.async {
                    self.model.handleAccountBridge(body: body)
                }
            }
        }

        func webView(_ webView: WKWebView,
                     runJavaScriptAlertPanelWithMessage message: String,
                     initiatedByFrame frame: WKFrameInfo,
                     completionHandler: @escaping () -> Void) {
            presentAlert(title: "提示", message: message, confirm: nil) { _ in completionHandler() }
        }

        func webView(_ webView: WKWebView,
                     runJavaScriptConfirmPanelWithMessage message: String,
                     initiatedByFrame frame: WKFrameInfo,
                     completionHandler: @escaping (Bool) -> Void) {
            presentAlert(title: "请确认", message: message, confirm: "确定") { completionHandler($0) }
        }

        private func presentAlert(title: String, message: String, confirm: String?,
                                  completion: @escaping (Bool) -> Void) {
            Task { @MainActor in
                var finished = false
                let finish: (Bool) -> Void = { value in
                    guard !finished else { return }
                    finished = true
                    completion(value)
                }
                let alert = UIAlertController(title: title, message: message, preferredStyle: .alert)
                alert.addAction(UIAlertAction(title: confirm == nil ? "知道了" : "取消", style: .cancel) { _ in finish(false) })
                if let confirm {
                    alert.addAction(UIAlertAction(title: confirm, style: .default) { _ in finish(true) })
                }
                BrowserModel.presentAlert(alert) {
                    finish(false)
                }
            }
        }

        // MARK: navigation

        func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
            DispatchQueue.main.async {
                self.model.isLoading = true
                // 新页面是全新 JS 环境：让布局与外观设置重新下发一次
                self.model.layout.invalidateCache()
                self.model.appearance.invalidate()
            }
        }

        private var lastScrollY: CGFloat = -1
        func scrollViewDidScroll(_ scrollView: UIScrollView) {
            if abs(scrollView.contentOffset.y - lastScrollY) > 0.5 {
                lastScrollY = scrollView.contentOffset.y
                (scrollView.superview as? GuardedWebView)?.markScrolled()
            }
            // 固定横向位置：禁止左右位移（双指缩放时不干预）
            guard self.model.layout.lockHorizontal, !scrollView.isZooming, !scrollView.isZoomBouncing else { return }
            if abs(scrollView.contentOffset.x) > 0.5 {
                scrollView.contentOffset = CGPoint(x: 0, y: scrollView.contentOffset.y)
            }
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            DispatchQueue.main.async {
                self.model.isLoading = false
                self.model.failedMessage = nil
                self.model.syncState()
                self.model.startThemeTimerIfNeeded()
                self.model.layout.apply(to: webView)
                self.model.appearance.apply(to: webView)
                self.model.applySiteRewrite()
            }
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            handle(error)
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            handle(error)
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            let now = Date()
            crashTimestamps = crashTimestamps.filter { now.timeIntervalSince($0) <= 10 }
            crashTimestamps.append(now)
            if crashTimestamps.count <= 2 {
                webView.reload()
            } else {
                DispatchQueue.main.async {
                    self.model.isLoading = false
                    self.model.failedMessage = "网页渲染进程频繁异常退出，请点击“重试”重新加载页面。"
                }
            }
        }

        private func handle(_ error: Error) {
            let ns = error as NSError
            if ns.code == NSURLErrorCancelled { return }
            if ns.domain == "WebKitErrorDomain" && (ns.code == 102 || ns.code == 204) { return }
            DispatchQueue.main.async {
                self.model.isLoading = false
                self.model.failedMessage = error.localizedDescription
            }
        }

        func webView(_ webView: WKWebView,
                     decidePolicyFor navigationAction: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            // 滑动/滚动刚结束时的误触链接跳转：直接取消（原生层兜底，WebKit 合成点击也逃不过）
            if navigationAction.navigationType == .linkActivated,
               let gwv = webView as? GuardedWebView, gwv.isSwipeOrMomentum() {
                decisionHandler(.cancel)
                return
            }
            // 自定义镜像站开启链接替换时，点原域名链接自动跳到新域名
            if let url = navigationAction.request.url {
                let rewritten = self.model.site.rewriteLegacyURL(url)
                if rewritten != url {
                    decisionHandler(.cancel)
                    webView.load(URLRequest(url: rewritten))
                    return
                }
            }
            // target=_blank / window.open 在单 WebView 里走当前页
            if navigationAction.targetFrame == nil, let url = navigationAction.request.url {
                webView.load(URLRequest(url: url))
                decisionHandler(.cancel)
                return
            }
            decisionHandler(.allow)
        }

        func webView(_ webView: WKWebView,
                     createWebViewWith configuration: WKWebViewConfiguration,
                     for navigationAction: WKNavigationAction,
                     windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let url = navigationAction.request.url {
                webView.load(URLRequest(url: url))
            }
            return nil
        }
    }
}
