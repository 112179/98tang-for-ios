import SwiftUI
import UIKit

// MARK: - 收藏夹与目录导航

struct CloudFavoriteFolder: Codable, Identifiable, Equatable {
    let id: String
    let name: String
}

/// 115 保存位置收藏夹（持久化到 UserDefaults）
@MainActor
final class CloudFolderFavorites: ObservableObject {
    static let shared = CloudFolderFavorites()
    private static let storageKey = "cloud115.favoriteFolders"

    @Published private(set) var items: [CloudFavoriteFolder] = []

    init() {
        guard let data = UserDefaults.standard.data(forKey: Self.storageKey),
              let list = try? JSONDecoder().decode([CloudFavoriteFolder].self, from: data) else { return }
        items = list
    }

    func isFavorite(_ id: String) -> Bool {
        items.contains { $0.id == id }
    }

    func toggle(id: String, name: String) {
        if let index = items.firstIndex(where: { $0.id == id }) {
            items.remove(at: index)
        } else {
            items.append(CloudFavoriteFolder(id: id, name: name))
        }
        persist()
    }

    func remove(_ id: String) {
        items.removeAll { $0.id == id }
        persist()
    }

    private func persist() {
        if let data = try? JSONEncoder().encode(items) {
            UserDefaults.standard.set(data, forKey: Self.storageKey)
        }
    }
}

struct CloudDirRoute: Hashable, Identifiable {
    let id: String
    let name: String
}

// MARK: - 文件夹选择器

struct CloudFolderPicker: View {
    @ObservedObject var store: Cloud115Store
    @Environment(\.dismiss) private var dismiss

    let onPick: (String, String) -> Void
    @State private var root: CloudDirRoute
    @State private var path: [CloudDirRoute] = []

    private static let rootRoute = CloudDirRoute(id: "0", name: "根目录")

    init(start: CloudDirRoute? = nil, store: Cloud115Store, onPick: @escaping (String, String) -> Void) {
        self.onPick = onPick
        self.store = store
        _root = State(initialValue: start ?? Self.rootRoute)
    }

    var body: some View {
        NavigationStack(path: $path) {
            CloudFolderLevel(cid: root.id, name: root.name, store: store, onPick: pick)
                .id(root.id)
                .navigationTitle(root.id == "0" ? "选择文件夹" : root.name)
                .navigationBarTitleDisplayMode(.inline)
                .navigationDestination(for: CloudDirRoute.self) { route in
                    CloudFolderLevel(cid: route.id, name: route.name, store: store, onPick: pick)
                        .navigationTitle(route.name)
                }
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("取消") { dismiss() }
                    }
                    if root.id != "0" {
                        ToolbarItem(placement: .navigationBarTrailing) {
                            Button("根目录") {
                                path.removeAll()
                                root = Self.rootRoute
                            }
                        }
                    }
                }
        }
    }

    private func pick(_ cid: String, _ name: String) {
        onPick(cid, name)
        dismiss()
    }
}

private struct CloudFolderLevel: View {
    let cid: String
    let name: String
    @ObservedObject var store: Cloud115Store
    let onPick: (String, String) -> Void
    @ObservedObject private var favorites = CloudFolderFavorites.shared

    @State private var folders: [CloudFile] = []
    @State private var loading = false
    @State private var error: String?
    @State private var showNewFolder = false
    @State private var newFolderName = ""
    @State private var creating = false

    var body: some View {
        List {
            Section {
                Button {
                    onPick(cid, name)
                } label: {
                    Label("保存到「\(name)」", systemImage: "checkmark.circle")
                }
                if cid != "0" {
                    Button {
                        favorites.toggle(id: cid, name: name)
                    } label: {
                        Label(favorites.isFavorite(cid) ? "已收藏此文件夹（点按取消）" : "收藏此文件夹",
                              systemImage: favorites.isFavorite(cid) ? "star.fill" : "star")
                            .foregroundStyle(favorites.isFavorite(cid) ? Color.yellow : Color.primary)
                    }
                }
            }

            if !favorites.items.isEmpty {
                Section("收藏的文件夹") {
                    ForEach(favorites.items) { fav in
                        NavigationLink(value: CloudDirRoute(id: fav.id, name: fav.name)) {
                            HStack {
                                Image(systemName: "star.fill").foregroundStyle(.yellow)
                                Text(fav.name).foregroundStyle(.primary)
                                Spacer()
                                if fav.id == cid {
                                    Image(systemName: "checkmark.circle.fill").foregroundStyle(.blue)
                                }
                            }
                        }
                        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                            Button(role: .destructive) {
                                favorites.remove(fav.id)
                            } label: {
                                Label("取消收藏", systemImage: "star.slash")
                            }
                        }
                    }
                }
            }

            Section {
                Button {
                    newFolderName = ""
                    showNewFolder = true
                } label: {
                    HStack {
                        Label("新建文件夹", systemImage: "folder.badge.plus")
                        if creating {
                            Spacer()
                            ProgressView()
                        }
                    }
                }
                .disabled(creating)
            }

            Section {
                if loading && folders.isEmpty {
                    HStack {
                        ProgressView()
                        Text("读取中…").foregroundStyle(.secondary)
                    }
                }
                if let error {
                    Text(error).font(.footnote).foregroundStyle(.red)
                }
                ForEach(folders) { folder in
                    NavigationLink(value: CloudDirRoute(id: folder.id, name: folder.name)) {
                        HStack(spacing: 8) {
                            HStack(spacing: 12) {
                                Image(systemName: "folder.fill").foregroundStyle(.blue)
                                Text(folder.name).lineLimit(1)
                            }
                            Spacer(minLength: 0)
                            if favorites.isFavorite(folder.id) {
                                Image(systemName: "star.fill")
                                    .font(.footnote)
                                    .foregroundStyle(.yellow)
                            }
                        }
                    }
                    .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                        if favorites.isFavorite(folder.id) {
                            Button {
                                favorites.remove(folder.id)
                            } label: {
                                Label("取消收藏", systemImage: "star.slash")
                            }
                            .tint(.gray)
                        } else {
                            Button {
                                favorites.toggle(id: folder.id, name: folder.name)
                            } label: {
                                Label("收藏", systemImage: "star")
                            }
                            .tint(.yellow)
                        }
                    }
                }
                if !loading && folders.isEmpty && error == nil {
                    Text("没有子文件夹").foregroundStyle(.secondary)
                }
            } header: {
                Text("子文件夹")
            }
        }
        .task { await load() }
        .alert("新建文件夹", isPresented: $showNewFolder) {
            TextField("文件夹名称", text: $newFolderName)
            Button("创建") { createFolder() }
            Button("取消", role: .cancel) {}
        } message: {
            Text("在「\(name)」下创建")
        }
    }

    private func createFolder() {
        let trimmed = newFolderName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        creating = true
        Task {
            do {
                try await store.api.mkdir(name: trimmed, pid: cid)
                try? await Task.sleep(nanoseconds: 500_000_000)
                await load()
                error = nil
            } catch let messageError {
                error = store.message(for: messageError)
            }
            creating = false
        }
    }

    @MainActor
    private func load() async {
        loading = true
        do {
            let result = try await store.api.files(cid: cid, limit: 100)
            // 目录项超过 100 个时继续翻页，最多 50 页并响应任务取消
            var all = result.items.filter { $0.isDir }
            var offset = result.items.count
            var pages = 1
            while offset < result.total, result.total > 0, pages < 50 {
                try Task.checkCancellation()
                let next = try await store.api.files(cid: cid, offset: offset, limit: 100)
                if next.items.isEmpty { break }
                all.append(contentsOf: next.items.filter { $0.isDir })
                offset += next.items.count
                pages += 1
            }
            folders = all
            error = nil
        } catch is CancellationError {
            // 页面退出取消加载，不显示错误
        } catch {
            self.error = store.message(for: error)
        }
        loading = false
    }
}

// MARK: - 云下载主视图

/// 115 云下载 sheet：支持扫码登录、保存目录选择、剩余次数展示、链接增删编辑与顺序提交。
///
/// 用法（最简单，视图自己从 Keychain 恢复登录态）：
/// ```
/// .sheet(item: $cloud115Links) { links in
///     CloudDownload115View(initialLinks: links, onClose: { cloud115Links = nil })
/// }
/// ```
/// 若 `RootView`/`BrowserModel` 持有 `@StateObject var cloud115Store = Cloud115Store()`，
/// 可传入 `store: cloud115Store` 以在多次打开 sheet 之间共享同一登录态。
struct CloudDownload115View: View {
    @StateObject private var ownedStore: Cloud115Store
    private let externalStore: Cloud115Store?
    private let initialLinks: [String]
    private let onClose: (() -> Void)?

    /// - Parameters:
    ///   - initialLinks: 网页自动探测到的下载链接（自动填入列表）
    ///   - store: 可选的共享 `Cloud115Store`；为 nil 时本视图自己创建并持有（从 Keychain 恢复登录态）
    ///   - onClose: 关闭回调（可选；未传时使用 SwiftUI dismiss）
    init(initialLinks: [String] = [], store: Cloud115Store? = nil, onClose: (() -> Void)? = nil) {
        let resolved = store ?? Cloud115Store()
        _ownedStore = StateObject(wrappedValue: resolved)
        self.externalStore = store
        self.onClose = onClose
        self.initialLinks = initialLinks
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
    }

    var body: some View {
        CloudDownload115Content(store: externalStore ?? ownedStore,
                                initialLinks: initialLinks,
                                onClose: onClose)
    }
}

private struct CloudDownload115Content: View {
    @ObservedObject var store: Cloud115Store
    @Environment(\.dismiss) private var dismiss

    @AppStorage("cloud115.folderID") private var folderID = "0"
    @AppStorage("cloud115.folderName") private var folderName = "根目录"
    @ObservedObject private var favorites = CloudFolderFavorites.shared

    @State private var links: [String]
    @State private var bulkText = ""
    @State private var showBulkEditor = false
    @State private var newLink = ""
    @State private var showAddLink = false
    @State private var pickerRequest: CloudDirRoute?
    @State private var busy = false
    @State private var cancelRequested = false
    @State private var submitTask: Task<Void, Never>?
    @State private var progressText = ""
    @State private var message: String?
    @State private var error: String?
    @State private var cookieNotice: String?
    @State private var quotaState: QuotaState = .loading
    @State private var quotaRequestID = 0

    private let onClose: (() -> Void)?

    private enum QuotaState: Equatable {
        case loading
        case loaded(CloudDownloadQuota)
        case failed(String)
    }

    init(store: Cloud115Store, initialLinks: [String], onClose: (() -> Void)?) {
        self.store = store
        self.onClose = onClose
        self._links = State(initialValue: initialLinks)
    }

    var body: some View {
        NavigationStack {
            Group {
                if !store.isLoggedIn {
                    loginView
                } else {
                    downloadForm
                }
            }
            .navigationTitle("115 云下载")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    if busy {
                        Button(cancelRequested ? "正在取消…" : "取消") {
                            cancelRequested = true
                            submitTask?.cancel()
                        }
                            .disabled(cancelRequested)
                    } else {
                        Button("关闭") { close() }
                    }
                }
                ToolbarItem(placement: .navigationBarTrailing) {
                    if store.isLoggedIn && !busy {
                        Button {
                            pasteFromClipboard()
                        } label: {
                            Image(systemName: "doc.on.clipboard")
                        }
                        .accessibilityLabel("从剪贴板粘贴")
                    }
                }
            }
        }
        .interactiveDismissDisabled(busy)
        .sheet(item: $pickerRequest) { start in
            CloudFolderPicker(start: start, store: store) { cid, name in
                folderID = cid
                folderName = name
            }
        }
        .task(id: store.isLoggedIn) {
            if store.isLoggedIn { await loadQuota() }
        }
    }

    // MARK: 登录页

    private var loginView: some View {
        ScrollView {
            VStack(spacing: 12) {
                Text("登录 115 网盘后使用云下载")
                    .font(.title3.bold())
                    .padding(.top, 8)
                Text("使用 115 App 扫码登录，登录态保存在本机 Keychain；也可在下方从剪贴板导入 115-pan-local 的登录信息，共用一个 115 会话。")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                QRLogin115View(store: store) {
                    Task { await loadQuota() }
                }
            }
            .padding(.horizontal, 24)
        }
    }

    // MARK: 下载表单

    private var downloadForm: some View {
        Form {
            Section("保存位置") {
                Button {
                    pickerRequest = CloudDirRoute(id: "0", name: "根目录")
                } label: {
                    HStack {
                        Image(systemName: "folder.fill").foregroundStyle(.blue)
                        Text(folderName).foregroundStyle(.primary)
                        Spacer()
                        Image(systemName: "chevron.right")
                            .font(.caption)
                            .foregroundStyle(.tertiary)
                    }
                }
                .disabled(busy)

                Button {
                    folderID = "0"
                    folderName = "根目录"
                } label: {
                    Label("保存到当前目录（根目录）", systemImage: "house")
                }
                .disabled(busy || folderID == "0")
            }

            if !favorites.items.isEmpty {
                Section {
                    ForEach(favorites.items) { fav in
                        Button {
                            pickerRequest = CloudDirRoute(id: fav.id, name: fav.name)
                        } label: {
                            HStack {
                                Image(systemName: "star.fill").foregroundStyle(.yellow)
                                Text(fav.name).foregroundStyle(.primary)
                                Spacer()
                                if fav.id == folderID {
                                    Image(systemName: "checkmark.circle.fill").foregroundStyle(.blue)
                                }
                                Image(systemName: "chevron.right")
                                    .font(.caption)
                                    .foregroundStyle(.tertiary)
                            }
                        }
                        .disabled(busy)
                    }
                } header: {
                    Text("收藏的文件夹")
                } footer: {
                    Text("点按进入该文件夹，可保存到它或它的子文件夹。")
                }
            }

            Section {
                HStack(spacing: 8) {
                    Image(systemName: "bolt.circle.fill").foregroundStyle(.orange)
                    Text("剩余云下载次数")
                    Spacer()
                    switch quotaState {
                    case .loading:
                        ProgressView().controlSize(.small)
                    case .loaded(let quota):
                        Text("\(quota.remaining) 次")
                            .font(.body.weight(.semibold))
                            .monospacedDigit()
                            .foregroundStyle(quota.remaining > 0 ? Color.primary : Color.red)
                    case .failed:
                        Button("重试") { Task { await loadQuota() } }
                            .font(.footnote)
                    }
                }
            } header: {
                Text("剩余云下载次数")
            } footer: {
                if case .failed(let reason) = quotaState {
                    Text("获取失败：\(reason)")
                }
            }

            if let message {
                Section {
                    Label {
                        Text(message).font(.footnote)
                    } icon: {
                        Image(systemName: busy ? "arrow.triangle.2.circlepath" : "checkmark.circle")
                    }
                    .foregroundStyle(busy ? Color.secondary : Color.green)
                }
            }

            if let error {
                Section {
                    Text(error)
                        .font(.footnote)
                        .foregroundStyle(.red)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }

            Section {
                if links.isEmpty {
                    Text("暂无链接，可从剪贴板粘贴或手动添加")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                } else {
                    ForEach(links.indices, id: \.self) { index in
                        HStack(alignment: .top, spacing: 8) {
                            Text("\(index + 1)")
                                .font(.caption2)
                                .foregroundStyle(.tertiary)
                                .frame(width: 16)
                            Text(links[index])
                                .font(.system(.footnote, design: .monospaced))
                                .lineLimit(3)
                                .textSelection(.enabled)
                            Spacer(minLength: 0)
                            Button {
                                if !busy { links.remove(at: index) }
                            } label: {
                                Image(systemName: "trash")
                                    .font(.caption)
                                    .foregroundStyle(.red)
                            }
                            .buttonStyle(.plain)
                            .disabled(busy)
                        }
                    }
                    .onDelete { offsets in
                        if !busy { links.remove(atOffsets: offsets) }
                    }
                }

                Button {
                    newLink = ""
                    showAddLink = true
                } label: {
                    Label("手动添加链接", systemImage: "plus.circle")
                }
                .disabled(busy)

                Button {
                    bulkText = links.joined(separator: "\n")
                    showBulkEditor.toggle()
                } label: {
                    Label(showBulkEditor ? "收起批量编辑" : "批量编辑", systemImage: "square.and.pencil")
                }
                .disabled(busy)

                if showBulkEditor {
                    TextEditor(text: $bulkText)
                        .frame(minHeight: 130)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .font(.system(.footnote, design: .monospaced))
                        .disabled(busy)
                    Button("应用批量编辑") {
                        links = Self.splitLinks(bulkText)
                        bulkText = links.joined(separator: "\n")
                    }
                    .disabled(busy)
                }
            } header: {
                Text("下载链接 (\(links.count))")
            } footer: {
                Text("支持 magnet / ed2k / http / 115 分享链接。提交未成功的链接会保留在列表里，可修改后重试。")
            }

            Section {
                Button {
                    submit()
                } label: {
                    HStack {
                        Spacer()
                        if busy {
                            ProgressView()
                            Text(progressText.isEmpty ? "正在提交…" : progressText)
                        } else {
                            Text("开始下载")
                                .fontWeight(.semibold)
                        }
                        Spacer()
                    }
                }
                .disabled(busy || links.isEmpty)
            }

            Section {
                Button {
                    UIPasteboard.general.string = store.cookie
                    cookieNotice = "已复制 115 登录信息，请到其他 App（如 115-pan-local）导入；导入后建议清空剪贴板。"
                } label: {
                    Label("复制 115 登录信息", systemImage: "doc.on.doc")
                }
                Button {
                    let raw = UIPasteboard.general.string ?? ""
                    if store.importCookie(raw) {
                        cookieNotice = "已导入 115 登录信息并切换会话。"
                        quotaState = .loading
                        Task { await loadQuota() }
                    } else {
                        cookieNotice = "剪贴板里没有有效的 115 登录信息（需要 UID/CID/SEID/KID，且不能是 _A1_ 网页会话）。"
                    }
                } label: {
                    Label("从剪贴板导入登录信息", systemImage: "square.and.arrow.down")
                }
                Button(role: .destructive) {
                    store.logout()
                    quotaState = .loading
                    cookieNotice = nil
                } label: {
                    Label("退出 115 登录", systemImage: "rectangle.portrait.and.arrow.right")
                }
            } header: {
                Text("账号")
            } footer: {
                Text("登录信息可用于在 115-pan-local 与本 App 之间共用同一个 115 登录会话；等同于账号凭证，请勿发给他人。")
            }

            if let cookieNotice {
                Section {
                    Text(cookieNotice)
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
            }
        }
        .alert("添加链接", isPresented: $showAddLink) {
            TextField("magnet / ed2k / http / 115 分享链接", text: $newLink)
            Button("添加") {
                let trimmed = newLink.trimmingCharacters(in: .whitespacesAndNewlines)
                if !trimmed.isEmpty { links.append(trimmed) }
            }
            Button("取消", role: .cancel) {}
        }
    }

    // MARK: 动作

    private func close() {
        if let onClose {
            onClose()
        } else {
            dismiss()
        }
    }

    @MainActor
    private func loadQuota() async {
        quotaRequestID += 1
        let requestID = quotaRequestID
        guard store.isLoggedIn else {
            quotaState = .failed("未登录")
            return
        }
        quotaState = .loading
        do {
            let quota = try await store.api.cloudDownloadQuota()
            guard requestID == quotaRequestID else { return }
            quotaState = .loaded(quota)
        } catch {
            guard requestID == quotaRequestID else { return }
            if case Cloud115Error.sessionExpired = error {
                store.logout()
                return
            }
            quotaState = .failed(error.localizedDescription)
        }
    }

    @MainActor
    private func pasteFromClipboard() {
        guard !busy else { return }
        guard let clip = UIPasteboard.general.string?
            .trimmingCharacters(in: .whitespacesAndNewlines),
              !clip.isEmpty else {
            error = "剪贴板里没有可粘贴的内容"
            return
        }
        let pasted = Self.splitLinks(clip)
        guard !pasted.isEmpty else {
            error = "剪贴板里没有可粘贴的内容"
            return
        }
        links.append(contentsOf: pasted)
        error = nil
    }

    private static func splitLinks(_ text: String) -> [String] {
        text.split(whereSeparator: { $0 == "\n" || $0 == "\r" || $0 == " " })
            .map { String($0).trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
    }

    private func submit() {
        guard !busy, !links.isEmpty else { return }
        let urls = links
        let cid = folderID
        let api = store.api
        let startCookie = store.cookie

        busy = true
        cancelRequested = false
        message = "正在检查已有任务…"
        error = nil
        progressText = "正在提交 0/\(urls.count)…"

        submitTask = Task { @MainActor in
            defer { submitTask = nil }
            var remaining = urls
            var succeeded = 0
            var failedReasons: [String] = []
            var expired = false

            // 提交前查重：magnet / ed2k 的 info hash 若已在 115 任务列表中，直接跳过，避免浪费云下载次数
            var existingHashes: Set<String> = []
            for stat in [12, 1] {
                if cancelRequested || Task.isCancelled { break }
                do {
                    let tasks = try await api.tasks(page: 1, stat: stat)
                    for task in tasks {
                        let h = task.hash.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
                        if !h.isEmpty { existingHashes.insert(h) }
                    }
                } catch is CancellationError {
                    break
                } catch {
                    if case Cloud115Error.sessionExpired = error { expired = true }
                    break
                }
            }

            if !cancelRequested && !Task.isCancelled && !expired {
                for (index, url) in urls.enumerated() {
                    if cancelRequested || Task.isCancelled { break }
                    progressText = "正在提交 \(index + 1)/\(urls.count)…"
                    if let hash = Self.linkHash(url), existingHashes.contains(hash) {
                        succeeded += 1
                        remaining.removeAll { $0 == url }
                        continue
                    }
                    do {
                        _ = try await api.addTask(url: url, cid: cid)
                        succeeded += 1
                        remaining.removeAll { $0 == url }
                    } catch {
                        if case Cloud115Error.sessionExpired = error {
                            expired = true
                            break
                        }
                        failedReasons.append("\(Self.shortLink(url))：\(error.localizedDescription)")
                    }
                }
            }

            let wasCancelled = cancelRequested
            busy = false
            cancelRequested = false
            progressText = ""
            links = remaining

            var summary: [String] = []
            if succeeded > 0 { summary.append("成功 \(succeeded) 个") }
            if !failedReasons.isEmpty { summary.append("失败 \(failedReasons.count) 个") }
            if wasCancelled { summary.append("已取消") }
            let text = summary.isEmpty ? (expired ? "登录已失效，请重新扫码" : "没有提交链接") : summary.joined(separator: "，")
            if expired {
                message = nil
                error = "登录已失效，请重新扫码登录后重试"
            } else if failedReasons.isEmpty {
                message = text
                error = nil
            } else {
                message = nil
                error = text + "\n" + failedReasons.prefix(5).joined(separator: "\n")
            }

            if expired {
                if store.cookie == startCookie { store.logout() }
            } else {
                await loadQuota()
            }
        }
    }

    /// 提取 magnet / ed2k 的 info hash（统一为小写十六进制）用于查重；其它链接返回 nil
    private static func linkHash(_ link: String) -> String? {
        let lower = link.lowercased()
        var raw: String?
        if lower.hasPrefix("magnet:"), let range = link.range(of: "xt=urn:btih:", options: [.caseInsensitive]) {
            let rest = link[range.upperBound...]
            raw = String(rest.prefix { $0 != "&" && $0 != " " && $0 != "\n" })
        } else if lower.hasPrefix("ed2k://") {
            let parts = link.split(separator: "|", omittingEmptySubsequences: false).map(String.init)
            if parts.count >= 5 { raw = parts[4] }
        }
        guard var s = raw?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased(),
              s.count >= 32 else { return nil }
        if s.count == 32 {
            let alphabet = Array("abcdefghijklmnopqrstuvwxyz234567")
            var buffer: UInt64 = 0
            var bits = 0
            var bytes: [UInt8] = []
            for ch in s {
                guard let idx = alphabet.firstIndex(of: ch) else { return s }
                buffer = (buffer << 5) | UInt64(idx)
                bits += 5
                if bits >= 8 {
                    bits -= 8
                    bytes.append(UInt8((buffer >> UInt64(bits)) & 0xFF))
                }
            }
            if bytes.count == 20 {
                s = bytes.map { String(format: "%02x", $0) }.joined()
            }
        }
        return s
    }

    private static func shortLink(_ link: String) -> String {
        link.count > 48 ? String(link.prefix(48)) + "…" : link
    }
}
