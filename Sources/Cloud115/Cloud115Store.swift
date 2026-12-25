import Foundation
import Security

/// 115 登录态 Keychain 存储（独立服务名，不与 98tang 其它凭据共享）
private enum Cloud115Keychain {
    static let service = "com.minis.98tang"
    static let account = "cookie115"

    static func save(_ value: String) {
        guard let data = value.data(using: .utf8) else { return }
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(query as CFDictionary)
        var add = query
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        let status = SecItemAdd(add as CFDictionary, nil)
        if status != errSecSuccess { print("Cloud115Keychain save failed: \(status)") }
    }

    static func read() -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func delete() {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(query as CFDictionary)
    }
}

@MainActor
final class Cloud115Store: ObservableObject {
    @Published private(set) var cookie: String

    init() {
        let saved = Cloud115Keychain.read() ?? ""
        // `_A1_` 是 web 分支会话，云下载/目录接口会返回 errno 99；清除后重新扫码
        if saved.contains("UID="), saved.contains("_A1_") {
            cookie = ""
            Cloud115Keychain.delete()
        } else {
            cookie = saved
        }
    }

    var isLoggedIn: Bool { !cookie.isEmpty }

    var api: Cloud115API { Cloud115API(cookie: cookie) }

    func setCookie(_ value: String) {
        cookie = value
        if value.isEmpty {
            Cloud115Keychain.delete()
        } else {
            Cloud115Keychain.save(value)
        }
    }

    func logout() {
        setCookie("")
    }

    /// 解析并规范化从另一个 App 复制来的 115 Cookie（UID/CID/SEID/KID）。
    /// 兼容带 "Cookie:" 前缀、换行、多余空白；拒绝 `_A1_` 网页会话（云下载接口不可用）。
    nonisolated static func cleanedCookie(from raw: String) -> String? {
        var text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return nil }
        if text.lowercased().hasPrefix("cookie:") {
            text = String(text.dropFirst(7)).trimmingCharacters(in: .whitespacesAndNewlines)
        }
        if let decoded = text.removingPercentEncoding, decoded.contains("UID=") {
            text = decoded
        }
        var pairs: [(String, String)] = []
        var dict: [String: String] = [:]
        for part in text.split(whereSeparator: { $0 == ";" || $0 == "\n" || $0 == "\r" }) {
            let pieces = part.split(separator: "=", maxSplits: 1).map {
                String($0).trimmingCharacters(in: .whitespacesAndNewlines)
            }
            guard pieces.count == 2, !pieces[0].isEmpty else { continue }
            pairs.append((pieces[0], pieces[1]))
            dict[pieces[0]] = pieces[1]
        }
        let required = ["UID", "CID", "SEID", "KID"]
        guard required.allSatisfy({ !(dict[$0] ?? "").isEmpty }) else { return nil }
        guard let uid = dict["UID"], !uid.contains("_A1_") else { return nil }
        var ordered: [String] = []
        for key in required + pairs.map({ $0.0 }) where !ordered.contains(key) {
            ordered.append(key)
        }
        let pairMap = Dictionary(pairs, uniquingKeysWith: { _, new in new })
        return ordered.compactMap { key in pairMap[key].map { "\(key)=\($0)" } }.joined(separator: "; ")
    }

    /// 从剪贴板/文本导入登录信息；成功返回 true 并替换当前登录态
    @discardableResult
    func importCookie(_ raw: String) -> Bool {
        guard let cleaned = Self.cleanedCookie(from: raw) else { return false }
        setCookie(cleaned)
        return true
    }

    /// 把 115 的错误转成用户可读文案；会话失效（errno 990001）时自动退出登录
    func message(for error: Error) -> String {
        if case Cloud115Error.sessionExpired = error {
            logout()
            return "登录已失效，请重新扫码登录"
        }
        return error.localizedDescription
    }
}
