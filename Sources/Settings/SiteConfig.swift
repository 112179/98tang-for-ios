import Foundation

/// 自定义论坛基础网址（支持镜像站切换）
@MainActor
final class SiteConfig: ObservableObject {
    static let shared = SiteConfig()
    private let baseDefaultsKey = "site.baseURL"
    private let rewriteDefaultsKey = "site.rewriteForumLinks"

    @Published var baseURLString: String
    @Published var rewriteForumLinks: Bool

    var baseURL: URL { URL(string: baseURLString) ?? URL(string: "https://www.sehuatang.net")! }

    init() {
        let saved = UserDefaults.standard.string(forKey: "site.baseURL") ?? ""
        self.baseURLString = saved.isEmpty ? "https://www.sehuatang.net" : SiteConfig.normalizeBase(saved)
        self.rewriteForumLinks = (UserDefaults.standard.object(forKey: "site.rewriteForumLinks") as? Bool) ?? true
    }
    var homeURL: URL {
        var u = baseURLString
        if u.hasSuffix("/") { u.removeLast() }
        return URL(string: u + "/forum.php?mobile=2") ?? URL(string: "https://www.sehuatang.net/forum.php?mobile=2")!
    }

    var cookieDomain: String {
        guard let host = baseURL.host, !host.isEmpty else { return ".sehuatang.net" }
        return host.hasPrefix(".") ? host : "." + host
    }

    var hostSuffix: String {
        (baseURL.host ?? "sehuatang.net").replacingOccurrences(of: "www.", with: "")
    }

    static func normalizeBase(_ raw: String) -> String {
        var s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !s.isEmpty else { return "https://www.sehuatang.net" }
        if !s.lowercased().hasPrefix("http://") && !s.lowercased().hasPrefix("https://") {
            s = "https://" + s
        }
        if let comps = URLComponents(string: s), let host = comps.host, !host.isEmpty {
            var clean = URLComponents()
            clean.scheme = comps.scheme ?? "https"
            clean.host = host
            clean.port = comps.port
            // 若用户填的是 forum.php 路径，提取目录根
            var path = comps.path
            if let idx = path.range(of: "/forum.php")?.lowerBound { path = String(path[..<idx]) }
            while path.hasSuffix("/") { path.removeLast() }
            clean.path = path
            return clean.string ?? s
        }
        while s.hasSuffix("/") { s.removeLast() }
        return s
    }

    func save(base: String, rewrite: Bool) {
        let n = SiteConfig.normalizeBase(base)
        baseURLString = n
        rewriteForumLinks = rewrite
        UserDefaults.standard.set(n, forKey: "site.baseURL")
        UserDefaults.standard.set(rewrite, forKey: "site.rewriteForumLinks")
    }

    func reset() {
        baseURLString = "https://www.sehuatang.net"
        rewriteForumLinks = true
        UserDefaults.standard.removeObject(forKey: "site.baseURL")
        UserDefaults.standard.set(true, forKey: "site.rewriteForumLinks")
    }

    func rewriteLegacyURL(_ url: URL) -> URL {
        guard rewriteForumLinks, baseURL.host?.contains("sehuatang.net") != true,
              let host = url.host?.lowercased(),
              host == "sehuatang.net" || host.hasSuffix(".sehuatang.net"),
              var comps = URLComponents(url: url, resolvingAgainstBaseURL: false),
              let base = baseURL as URL? else { return url }
        comps.scheme = base.scheme
        comps.host = base.host
        comps.port = base.port
        return comps.url ?? url
    }
}
