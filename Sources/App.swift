import SwiftUI
import WebKit

@main
struct SHTApp: App {
    @StateObject private var model = BrowserModel()

    var body: some Scene {
        WindowGroup {
            RootView(model: model)
        }
    }
}

// MARK: - 浏览器状态

@MainActor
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
    @Published var showAccountManager = false
    @Published var showLayoutSettings = false
    @Published var showSiteSettings = false
    @Published var showAppearanceSettings = false
    let accountStore = ForumAccountStore.shared
    let layout = LayoutSettings.shared
    let appearance = AppearanceSettings.shared
    private nonisolated(unsafe) var themeTimer: Timer?

    deinit {
        themeTimer?.invalidate()
    }

    weak var webView: WKWebView?

    var homeURL: URL { site.homeURL }
    var rootHost: String { site.hostSuffix }
    let site = SiteConfig.shared

    func plantMobileCookies(completion: (() -> Void)? = nil) {
        guard let wv = webView else {
            completion?()
            return
        }
        let cookies = BrowserWebView.mobileCookies(forDomain: site.cookieDomain)
        let store = wv.configuration.websiteDataStore.httpCookieStore
        let group = DispatchGroup()
        for c in cookies {
            group.enter()
            store.setCookie(c) { group.leave() }
        }
        group.notify(queue: .main) {
            completion?()
        }
    }

    func open(_ url: URL? = nil) {
        let target = url.map { site.rewriteLegacyURL($0) } ?? homeURL
        guard let wv = webView else { return }
        failedMessage = nil
        wv.load(URLRequest(url: target, cachePolicy: .useProtocolCachePolicy, timeoutInterval: 30))
    }

    func refreshDiag() {
        webView?.evaluateJavaScript("window.__shtReport ? (window.__shtReport(), 'ok') : 'no'") { _, _ in }
    }

    func openSettingsMenu() {
        presentAlertSheet(title: "更多功能", message: nil, actions: [
            ("夜间 · 护眼 · 沉浸阅读", { [weak self] in self?.showAppearanceSettings = true }),
            ("自定义网址 / 广告屏蔽", { [weak self] in self?.showSiteSettings = true }),
            ("界面布局调整", { [weak self] in self?.showLayoutSettings = true }),
            ("手动点选屏蔽广告", { [weak self] in self?.startManualBlock() }),
            ("账号密码管理", { [weak self] in self?.showAccountManager = true }),
            ("网页强化设置", { [weak self] in self?.openWebSettings() })
        ])
    }

    func openWebSettings() {
        webView?.evaluateJavaScript("window.SHTSettings ? SHTSettings.open() : 'unavailable'") { [weak self] result, _ in
            if result as? String == "unavailable" {
                if let self { self.open(URL(string: self.site.baseURLString + "/home.php?mod=spacecp&ac=enhancer&mobile=2")) }
            }
        }
    }

    func openSettings() {
        // 保留旧接口兼容，统一走菜单
        openSettingsMenu()
    }

    private func presentAlertSheet(title: String, message: String?, actions: [(String, () -> Void)], retryCount: Int = 0) {
        guard Thread.isMainThread else {
            DispatchQueue.main.async { [weak self] in
                self?.presentAlertSheet(title: title, message: message, actions: actions, retryCount: retryCount)
            }
            return
        }
        guard let root = Self.keyWindowRoot() else { return }
        guard let vc = Self.topPresenter(from: root) else {
            if retryCount < 5 {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { [weak self] in
                    self?.presentAlertSheet(title: title, message: message, actions: actions, retryCount: retryCount + 1)
                }
            }
            return
        }
        // iPad / 容器 regular 宽度下优先使用 .alert，彻底规避 UIKit actionSheet popover 崩溃隐患
        let style: UIAlertController.Style = Self.usesCompactActionSheet(for: vc) ? .actionSheet : .alert
        let alert = UIAlertController(title: title, message: message, preferredStyle: style)
        for (label, handler) in actions {
            alert.addAction(UIAlertAction(title: label, style: .default) { _ in handler() })
        }
        alert.addAction(UIAlertAction(title: "取消", style: .cancel))
        Self.configurePopoverIfNeeded(for: alert, sourceView: vc.view)
        vc.present(alert, animated: true)
    }

    static func keyWindowRoot() -> UIViewController? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        let orderedScenes = scenes.filter { $0.activationState == .foregroundActive }
            + scenes.filter { $0.activationState == .foregroundInactive }
            + scenes.filter { $0.activationState != .foregroundActive && $0.activationState != .foregroundInactive }

        for scene in orderedScenes {
            if let vc = scene.windows.first(where: { $0.isKeyWindow && !$0.isHidden && $0.rootViewController != nil })?.rootViewController {
                return vc
            }
            if let vc = scene.windows.first(where: { !$0.isHidden && $0.rootViewController != nil })?.rootViewController {
                return vc
            }
            if let vc = scene.windows.first(where: { $0.rootViewController != nil })?.rootViewController {
                return vc
            }
        }
        return nil
    }

    static func topPresenter(from root: UIViewController) -> UIViewController? {
        var vc = root
        while let next = vc.presentedViewController {
            if next.isBeingDismissed { return nil }
            vc = next
        }
        if vc.isBeingPresented || vc.isBeingDismissed { return nil }
        if vc.viewIfLoaded?.window == nil {
            if root !== vc,
               root.viewIfLoaded?.window != nil,
               root.presentedViewController == nil,
               !root.isBeingPresented,
               !root.isBeingDismissed {
                return root
            }
            return nil
        }
        return vc
    }

    static func usesCompactActionSheet(for presenter: UIViewController) -> Bool {
        UIDevice.current.userInterfaceIdiom != .pad
            && presenter.traitCollection.userInterfaceIdiom != .pad
            && presenter.traitCollection.horizontalSizeClass != .regular
    }

    static func configurePopoverIfNeeded(for alert: UIAlertController, sourceView: UIView) {
        guard alert.preferredStyle == .actionSheet,
              let popover = alert.popoverPresentationController else { return }
        popover.sourceView = sourceView
        let bounds = sourceView.bounds
        let x = bounds.width > 0 ? bounds.midX : 0
        let y = bounds.height > 0 ? max(bounds.minY, bounds.maxY - 60) : 0
        popover.sourceRect = CGRect(x: x, y: y, width: 1, height: 1)
        popover.permittedArrowDirections = [.down, .any]
    }

    static func presentAlert(_ alert: UIAlertController, retryCount: Int = 0, onUnavailable: (() -> Void)? = nil) {
        guard Thread.isMainThread else {
            DispatchQueue.main.async {
                Self.presentAlert(alert, retryCount: retryCount, onUnavailable: onUnavailable)
            }
            return
        }
        guard let root = Self.keyWindowRoot() else {
            onUnavailable?()
            return
        }
        guard let vc = Self.topPresenter(from: root) else {
            if retryCount < 5 {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
                    Self.presentAlert(alert, retryCount: retryCount + 1, onUnavailable: onUnavailable)
                }
            } else {
                onUnavailable?()
            }
            return
        }
        Self.configurePopoverIfNeeded(for: alert, sourceView: vc.view)
        vc.present(alert, animated: true)
    }

    /// 网页提交登录表单后回调：未保存或密码变化时询问是否保存到 Keychain
    func handleAccountBridge(body: [String: Any]) {
        let type = body["type"] as? String ?? ""
        switch type {
        case "loginSubmit":
            let u = (body["username"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            let p = body["password"] as? String ?? ""
            guard !u.isEmpty, !p.isEmpty else { return }
            if let existing = accountStore.accounts.first(where: { $0.username == u }), existing.password == p {
                if let first = accountStore.accounts.first, first.id != existing.id {
                    accountStore.markUsed(id: existing.id)
                }
                return
            }
            let isUpdate = accountStore.accounts.contains(where: { $0.username == u })
            let alert = UIAlertController(
                title: isUpdate ? "更新已保存的密码？" : "保存账号密码？",
                message: "账号：\(u)\n密码将加密保存在本机系统钥匙串中，方便下次自动填入。",
                preferredStyle: .alert
            )
            alert.addAction(UIAlertAction(title: "不保存", style: .cancel))
            alert.addAction(UIAlertAction(title: isUpdate ? "更新保存" : "保存", style: .default) { [weak self] _ in
                self?.accountStore.upsert(username: u, password: p)
            })
            Self.presentAlert(alert)
        case "loginPageReady":
            guard let acc = accountStore.preferredAutoFillAccount else { return }
            let js = AccountManagerView.makeJSString(username: acc.username, password: acc.password)
            let script = "window.__shtTryAutoFill && window.__shtTryAutoFill(\(js.u), \(js.p))"
            webView?.evaluateJavaScript(script, completionHandler: nil)
        case "openAccounts":
            showAccountManager = true
        default:
            break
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

    func startManualBlock() {
        webView?.evaluateJavaScript("window.SHTManualBlock ? (window.SHTManualBlock.enterPick(), 'ok') : 'no'") { [weak self] result, _ in
            if result as? String != "ok" { self?.reload() }
        }
    }

    func applySiteRewrite() {
        // 没有自定义镜像域名或关闭了改写时跳过，省一次脚本调用
        guard site.rewriteForumLinks,
              site.baseURLString != "https://www.sehuatang.net" else { return }
        guard let wv = webView else { return }
        let legacyHosts = ["sehuatang.net"]
        let info: [String: Any] = [
            "base": site.baseURLString,
            "rewrite": site.rewriteForumLinks,
            "legacyHosts": legacyHosts
        ]
        if let data = try? JSONSerialization.data(withJSONObject: info),
           let json = String(data: data, encoding: .utf8) {
            wv.evaluateJavaScript("window.SHTManualBlock && window.SHTManualBlock.rewriteLinks(\(json))", completionHandler: nil)
        }
    }

    func applyAppearance(force: Bool = false) {
        appearance.recompute()
        appearance.apply(to: webView)
        layout.apply(to: webView, force: true)
        if webView == nil { return }
        _ = force
    }

    func startThemeTimerIfNeeded() {
        guard themeTimer == nil else { return }
        themeTimer = Timer.scheduledTimer(withTimeInterval: 60, repeats: true) { [weak self] _ in
            guard let self, let wv = self.webView else { return }
            let before = self.appearance.effectiveDark
            self.appearance.recompute()
            if self.appearance.effectiveDark != before {
                self.appearance.apply(to: wv)
            }
        }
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
