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

    /// 把 115 的错误转成用户可读文案；会话失效（errno 990001）时自动退出登录
    func message(for error: Error) -> String {
        if case Cloud115Error.sessionExpired = error {
            logout()
            return "登录已失效，请重新扫码登录"
        }
        return error.localizedDescription
    }
}
