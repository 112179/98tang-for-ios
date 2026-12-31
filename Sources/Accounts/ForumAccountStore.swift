import Foundation
import Security

struct ForumAccount: Codable, Identifiable, Equatable {
    let id: String          // UUID 字符串
    var username: String
    var password: String
    var lastUsed: Date
    var autoFill: Bool

    var maskedPassword: String {
        guard !password.isEmpty else { return "" }
        return String(repeating: "•", count: min(max(password.count, 4), 10))
    }
}

/// 论坛账号密码保存在本机 Keychain（service: com.minis.98tang.accounts），不写入文件或日志。
@MainActor
final class ForumAccountStore: ObservableObject {
    static let shared = ForumAccountStore()

    private let service = "com.minis.98tang.accounts"
    private let key = "accounts_v1"
    private let autoFillDefaultsKey = "account.autoFillEnabled"

    @Published private(set) var accounts: [ForumAccount] = []
    @Published var autoFillEnabled: Bool {
        didSet { UserDefaults.standard.set(autoFillEnabled, forKey: autoFillDefaultsKey) }
    }

    init() {
        self.autoFillEnabled = (UserDefaults.standard.object(forKey: "account.autoFillEnabled") as? Bool) ?? true
        load()
    }

    func load() {
        accounts = Self.decodeArray(readData()).sorted { $0.lastUsed > $1.lastUsed }
    }

    func upsert(username: String, password: String, autoFill: Bool = true) {
        let name = username.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty, !password.isEmpty else { return }
        var list = accounts
        if let idx = list.firstIndex(where: { $0.username == name }) {
            list[idx].password = password
            list[idx].lastUsed = Date()
            if autoFill { list[idx].autoFill = true }
        } else {
            list.append(ForumAccount(id: UUID().uuidString, username: name, password: password, lastUsed: Date(), autoFill: autoFill))
        }
        persist(list)
    }

    func update(_ account: ForumAccount) {
        var list = accounts
        guard let idx = list.firstIndex(where: { $0.id == account.id }) else { return }
        list[idx] = account
        persist(list)
    }

    func delete(id: String) {
        persist(accounts.filter { $0.id != id })
    }

    func markUsed(id: String) {
        var list = accounts
        guard let idx = list.firstIndex(where: { $0.id == id }) else { return }
        list[idx].lastUsed = Date()
        persist(list)
    }

    var preferredAutoFillAccount: ForumAccount? {
        guard autoFillEnabled else { return nil }
        return accounts.first(where: { $0.autoFill }) ?? accounts.first
    }

    private func readData() -> Data? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess else { return nil }
        return item as? Data
    }

    private func writeData(_ data: Data) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
        ]
        SecItemDelete(query as CFDictionary)
        var add = query
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(add as CFDictionary, nil)
    }

    private static func decodeArray(_ data: Data?) -> [ForumAccount] {
        guard let data, let arr = try? JSONDecoder().decode([ForumAccount].self, from: data) else { return [] }
        return arr
    }

    private func persist(_ list: [ForumAccount]) {
        let sorted = list.sorted { $0.lastUsed > $1.lastUsed }
        accounts = sorted
        guard let data = try? JSONEncoder().encode(sorted) else { return }
        writeData(data)
    }
}
