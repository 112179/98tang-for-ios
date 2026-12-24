import Foundation

// MARK: - 模型

/// 扫码登录 token
struct CloudQRToken: Decodable {
    let uid: String
    let time: Int
    let sign: String
    let qrcode: String
}

/// 115 网盘目录项（`webapi.115.com/files` 返回；文件夹的 id 取 cid，文件取 fid）
struct CloudFile: Identifiable, Decodable {
    let id: String
    let name: String
    let isDir: Bool
    let size: Int64
    let pickcode: String
}

/// 云下载任务（仅用于提交前查重）
struct CloudTaskItem: Identifiable {
    let hash: String
    let name: String
    let percent: Double
    let status: Int

    var id: String { hash.isEmpty ? name : hash }
}

/// 云下载剩余次数
struct CloudDownloadQuota: Equatable {
    let remaining: Int
    let total: Int?
    let used: Int?
}

enum Cloud115Error: LocalizedError {
    case message(String)
    case http(Int)
    case data(String)
    case sessionExpired

    var errorDescription: String? {
        switch self {
        case .message(let text), .data(let text): return text
        case .http(let code): return "服务器返回 HTTP \(code)"
        case .sessionExpired: return "登录已失效，请重新扫码登录"
        }
    }
}

// MARK: - API

/// 115 直连客户端（仅云下载与目录浏览所需的最小接口集合，无外部依赖）
struct Cloud115API {
    static let userAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1"

    let cookie: String

    init(cookie: String) {
        // UID 后缀（如 `_A1_xxxxxxxx`）是 115 会话标识的一部分，不能改写，否则会话失效（errno 990001）。
        self.cookie = cookie
    }

    // MARK: 基础请求

    private func request(_ url: URL,
                         method: String = "GET",
                         body: [UInt8]? = nil,
                         contentType: String = "application/x-www-form-urlencoded",
                         userAgent: String? = nil) async throws -> (Data, HTTPURLResponse) {
        var req = URLRequest(url: url)
        req.httpMethod = method
        req.timeoutInterval = 30
        if !cookie.isEmpty {
            req.setValue(cookie, forHTTPHeaderField: "Cookie")
        }
        req.setValue(userAgent ?? Self.userAgent, forHTTPHeaderField: "User-Agent")
        if let scheme = url.scheme, let host = url.host {
            req.setValue("\(scheme)://\(host)", forHTTPHeaderField: "Referer")
        }
        if let body {
            req.setValue(contentType, forHTTPHeaderField: "Content-Type")
            req.httpBody = Data(body)
        }
        let (data, response) = try await URLSession.shared.data(for: req)
        guard let http = response as? HTTPURLResponse else {
            throw Cloud115Error.data("没有收到服务器响应")
        }
        return (data, http)
    }

    private func json(_ data: Data) throws -> [String: Any] {
        guard let obj = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw Cloud115Error.data("返回数据格式异常")
        }
        return obj
    }

    private func checkState(_ obj: [String: Any]) throws -> [String: Any] {
        let failed = (obj["state"] as? Bool) == false || (obj["state"] as? Int) == 0
        if failed {
            if (obj["errno"] as? NSNumber)?.intValue == 990001 {
                throw Cloud115Error.sessionExpired
            }
            throw Cloud115Error.message(failureText(obj))
        }
        return obj
    }

    private func failureText(_ obj: [String: Any]) -> String {
        if let text = obj["message"] as? String, !text.isEmpty { return text }
        if let text = obj["msg"] as? String, !text.isEmpty { return text }
        if let text = obj["error_msg"] as? String, !text.isEmpty { return text }
        if let text = obj["error"] as? String, !text.isEmpty { return text }
        let errno = (obj["errno"] as? NSNumber)?.intValue ?? 0
        return errno == 0 ? "115 返回失败" : "115 返回失败（errno \(errno)）"
    }

    private func formEncode(_ value: String) -> String {
        var allowed = CharacterSet.alphanumerics
        allowed.insert(charactersIn: "-._~")
        return value.addingPercentEncoding(withAllowedCharacters: allowed) ?? value
    }

    // MARK: 扫码登录

    static func qrToken() async throws -> CloudQRToken {
        let url = URL(string: "https://qrcodeapi.115.com/api/1.0/web/1.0/token/")!
        let (data, http) = try await Cloud115API(cookie: "").request(url)
        guard http.statusCode == 200 else { throw Cloud115Error.http(http.statusCode) }
        let obj = try Cloud115API(cookie: "").json(data)
        guard let payload = obj["data"] as? [String: Any],
              let uid = payload["uid"] as? String,
              let time = payload["time"] as? Int,
              let sign = payload["sign"] as? String,
              let qrcode = payload["qrcode"] as? String else {
            throw Cloud115Error.data("二维码数据异常")
        }
        return CloudQRToken(uid: uid, time: time, sign: sign, qrcode: qrcode)
    }

    static func qrStatus(_ token: CloudQRToken) async throws -> Int {
        var comp = URLComponents(string: "https://qrcodeapi.115.com/get/status/")!
        comp.queryItems = [
            URLQueryItem(name: "uid", value: token.uid),
            URLQueryItem(name: "time", value: String(token.time)),
            URLQueryItem(name: "sign", value: token.sign),
        ]
        let (data, _) = try await Cloud115API(cookie: "").request(comp.url!)
        let obj = try Cloud115API(cookie: "").json(data)
        guard let payload = obj["data"] as? [String: Any] else { return 0 }
        if let status = payload["status"] as? Int { return status }
        if let status = payload["status"] as? String, let value = Int(status) { return value }
        return 0
    }

    /// 使用 alipaymini 分支登录，返回 `UID=..._R2_...` 会话（与已验证的 115-pan-local 行为一致）
    static func qrLogin(uid: String) async throws -> String {
        let url = URL(string: "https://qrcodeapi.115.com/app/1.0/alipaymini/1.0/login/qrcode/")!
        let body = Array("account=\(uid)".utf8)
        let (data, http) = try await Cloud115API(cookie: "").request(url, method: "POST", body: body)
        guard http.statusCode == 200 else { throw Cloud115Error.http(http.statusCode) }
        let obj = try Cloud115API(cookie: "").json(data)
        guard let payload = obj["data"] as? [String: Any],
              let cookie = payload["cookie"] as? [String: Any] else {
            let message = (obj["message"] as? String) ?? (obj["msg"] as? String) ?? "登录失败"
            throw Cloud115Error.message(message)
        }
        let ordered = ["UID", "CID", "SEID", "KID"]
        var parts: [String] = []
        for key in ordered {
            if let value = cookie[key] as? String { parts.append("\(key)=\(value)") }
        }
        for (key, value) in cookie where !ordered.contains(key) {
            if let text = value as? String { parts.append("\(key)=\(text)") }
        }
        guard !parts.isEmpty else { throw Cloud115Error.data("没有拿到登录 Cookie") }
        return parts.joined(separator: "; ")
    }

    // MARK: 目录

    /// 115 的 UID 形如 `<数字>_<会话标识>`；请求体里只取纯数字前缀
    var userId: String {
        for part in cookie.split(separator: ";") {
            let pair = part.split(separator: "=", maxSplits: 1).map { $0.trimmingCharacters(in: .whitespaces) }
            if pair.count == 2, pair[0] == "UID" {
                return pair[1].split(separator: "_").first.map(String.init) ?? pair[1]
            }
        }
        return ""
    }

    func files(cid: String = "0", offset: Int = 0, limit: Int = 100) async throws -> (items: [CloudFile], total: Int) {
        var comp = URLComponents(string: "https://webapi.115.com/files")!
        comp.queryItems = [
            URLQueryItem(name: "aid", value: "1"),
            URLQueryItem(name: "cid", value: cid),
            URLQueryItem(name: "offset", value: String(offset)),
            URLQueryItem(name: "limit", value: String(limit)),
            URLQueryItem(name: "show_dir", value: "1"),
            URLQueryItem(name: "natsort", value: "1"),
        ]
        let (data, http) = try await request(comp.url!)
        guard http.statusCode == 200 else { throw Cloud115Error.http(http.statusCode) }
        let obj = try checkState(json(data))
        let list = (obj["data"] as? [[String: Any]]) ?? []
        let total = (obj["count"] as? NSNumber)?.intValue ?? list.count
        return (parseFiles(list), total)
    }

    private func parseFiles(_ list: [[String: Any]]) -> [CloudFile] {
        var items: [CloudFile] = []
        for raw in list {
            let fid = (raw["fid"] as? String) ?? (raw["fid"] as? Int).map(String.init) ?? ""
            let cidValue = (raw["cid"] as? String) ?? (raw["cid"] as? Int).map(String.init) ?? ""
            let id = fid.isEmpty ? cidValue : fid
            let name = (raw["n"] as? String) ?? (raw["name"] as? String) ?? ""
            let sha = (raw["sha"] as? String) ?? ""
            let size = (raw["s"] as? NSNumber)?.int64Value ?? 0
            let pickcode = (raw["pc"] as? String) ?? (raw["pick_code"] as? String) ?? ""
            guard !id.isEmpty, !name.isEmpty else { continue }
            items.append(CloudFile(id: id, name: name, isDir: sha.isEmpty, size: size, pickcode: pickcode))
        }
        return items
    }

    private func postForm(_ url: String, _ params: [String: String]) async throws -> [String: Any] {
        let body = params
            .map { "\($0.key)=\(formEncode($0.value))" }
            .joined(separator: "&")
        let (data, http) = try await request(URL(string: url)!, method: "POST", body: Array(body.utf8))
        guard http.statusCode == 200 else { throw Cloud115Error.http(http.statusCode) }
        return try checkState(json(data))
    }

    func mkdir(name: String, pid: String) async throws {
        _ = try await postForm("https://webapi.115.com/files/add", ["cname": name, "pid": pid])
    }

    // MARK: 云下载

    /// 云下载剩余次数（`ac=get_quota_info`）
    func cloudDownloadQuota() async throws -> CloudDownloadQuota {
        var comp = URLComponents(string: "https://clouddownload.115.com/web/")!
        comp.queryItems = [URLQueryItem(name: "ac", value: "get_quota_info")]
        let (data, http) = try await request(comp.url!)
        guard http.statusCode == 200 else { throw Cloud115Error.http(http.statusCode) }
        let obj = try checkState(json(data))
        guard let quota = Self.parseCloudDownloadQuota(obj) else {
            throw Cloud115Error.data("云下载次数数据格式异常")
        }
        return quota
    }

    /// 从 `get_quota_info` 的 JSON 中解析剩余云下载次数；解析不出来返回 nil。
    /// 兼容字段：`quota` / `surplus` / `remain` / `remaining` / `left`，以及可选的 `count` / `total` / `used`。
    /// 兼容顶层 `data` 字典、`data` 数组，以及 `data.package` 数组。
    static func parseCloudDownloadQuota(_ obj: [String: Any]) -> CloudDownloadQuota? {
        func intValue(_ raw: Any?) -> Int? {
            if let n = raw as? NSNumber { return n.intValue }
            if let text = raw as? String {
                let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
                if let value = Int(trimmed) { return value }
                if let value = Double(trimmed), value.isFinite { return Int(value) }
            }
            return nil
        }
        func remainingValue(_ dict: [String: Any]) -> Int? {
            for key in ["quota", "surplus", "remain", "remaining", "left"] {
                if let value = intValue(dict[key]) { return max(0, value) }
            }
            return nil
        }
        func totalValue(_ dict: [String: Any]) -> Int? {
            for key in ["count", "total"] {
                if let value = intValue(dict[key]) { return value }
            }
            return nil
        }
        func sum(_ list: [CloudDownloadQuota]) -> CloudDownloadQuota {
            let totals = list.compactMap { $0.total }
            let used = list.compactMap { $0.used }
            return CloudDownloadQuota(remaining: list.reduce(0) { $0 + $1.remaining },
                                      total: totals.isEmpty ? nil : totals.reduce(0, +),
                                      used: used.isEmpty ? nil : used.reduce(0, +))
        }
        func parseContainer(_ dict: [String: Any]) -> CloudDownloadQuota? {
            if let remaining = remainingValue(dict) {
                return CloudDownloadQuota(remaining: remaining,
                                          total: totalValue(dict),
                                          used: intValue(dict["used"]))
            }
            if let packages = dict["package"] as? [[String: Any]] {
                let parsed = packages.compactMap { parseContainer($0) }
                guard !parsed.isEmpty else { return nil }
                return sum(parsed)
            }
            return nil
        }

        if let nested = obj["data"] as? [String: Any], let quota = parseContainer(nested) {
            return quota
        }
        if let list = obj["data"] as? [[String: Any]] {
            let parsed = list.compactMap { parseContainer($0) }
            if !parsed.isEmpty { return sum(parsed) }
        }
        return parseContainer(obj)
    }

    /// 已有云下载任务（用于提交前查重，避免重复提交相同链接）
    func tasks(page: Int = 1, stat: Int = 12) async throws -> [CloudTaskItem] {
        var comp = URLComponents(string: "https://clouddownload.115.com/web/")!
        comp.queryItems = [
            URLQueryItem(name: "ac", value: "task_lists"),
            URLQueryItem(name: "page", value: String(page)),
            URLQueryItem(name: "page_size", value: "50"),
            URLQueryItem(name: "stat", value: String(stat)),
        ]
        let (data, http) = try await request(comp.url!)
        guard http.statusCode == 200 else { throw Cloud115Error.http(http.statusCode) }
        let obj = try checkState(json(data))
        var list = (obj["data"] as? [[String: Any]]) ?? (obj["tasks"] as? [[String: Any]]) ?? []
        if list.isEmpty, let nested = obj["data"] as? [String: Any] {
            list = (nested["tasks"] as? [[String: Any]]) ?? []
        }
        var result: [CloudTaskItem] = []
        for raw in list {
            let hash = (raw["info_hash"] as? String)
                ?? (raw["infoHash"] as? String)
                ?? (raw["hash"] as? String)
                ?? ""
            let name = (raw["name"] as? String) ?? ""
            let percent = (raw["percentDone"] as? NSNumber)?.doubleValue
                ?? (raw["percent"] as? NSNumber)?.doubleValue
                ?? 0
            let status = (raw["status"] as? NSNumber)?.intValue
                ?? (raw["status"] as? String).flatMap(Int.init)
                ?? 0
            guard !hash.isEmpty || !name.isEmpty else { continue }
            result.append(CloudTaskItem(hash: hash,
                                        name: name,
                                        percent: min(max(percent, 0), 100),
                                        status: status))
        }
        return result
    }

    /// 提交单个云下载链接；返回 115 的提示消息
    @discardableResult
    func addTask(url: String, cid: String) async throws -> String {
        // lixianssp 接口：data = base64(rsaEncrypt(json))，用 115 客户端 UA
        let appVer = "36.2.28"
        let payload: [String: Any] = [
            "ac": "add_task_url",
            "url": url,
            "wp_path_id": cid,
            "app_ver": appVer,
        ]
        guard let payloadData = try? JSONSerialization.data(withJSONObject: payload) else {
            throw Cloud115Error.data("构造请求失败")
        }
        let encrypted = Cipher115.rsaEncrypt(Array(payloadData))
        let body = Array(("data=" + formEncode(encrypted)).utf8)
        let clientUA = "Mozilla/5.0 115disk/\(appVer) 115Browser/\(appVer) 115wangpan_android/\(appVer)"

        let (data, http) = try await request(URL(string: "https://clouddownload.115.com/lixianssp/")!,
                                             method: "POST",
                                             body: body,
                                             userAgent: clientUA)
        guard http.statusCode == 200 else { throw Cloud115Error.http(http.statusCode) }

        var obj: [String: Any]
        do {
            obj = try json(data)
        } catch {
            throw Cloud115Error.data("新建任务响应异常（HTTP \(http.statusCode)，\(data.count) 字节）")
        }

        if let inner = obj["data"] as? String,
           let decrypted = Cipher115.rsaDecrypt(inner),
           let innerObj = try? json(Data(decrypted)) {
            obj = innerObj
            if let nested = obj["data"] as? [String: Any] {
                obj = nested
            }
        }

        _ = try checkState(obj)
        if let message = obj["message"] as? String, !message.isEmpty { return message }
        if let message = obj["msg"] as? String, !message.isEmpty { return message }
        return "已提交下载"
    }
}
