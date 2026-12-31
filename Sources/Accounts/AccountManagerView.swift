import SwiftUI
import WebKit

struct AccountManagerView: View {
    @ObservedObject var store: ForumAccountStore
    weak var webView: WKWebView?
    var onClose: () -> Void

    @State private var editing: ForumAccount? = nil
    @State private var showAdd = false
    @State private var showToast = false
    @State private var toastText = ""
    @State private var revealedIDs: Set<String> = []

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Toggle("打开登录页自动填入账号", isOn: $store.autoFillEnabled)
                    Text("开启后进入论坛登录页会自动填入最近使用的账号；需要验证码时不会自动点提交。")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }

                Section {
                    if store.accounts.isEmpty {
                        Text("还没有保存账号。登录论坛提交时会询问是否保存，也可点右上角 + 手动添加。")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                    ForEach(store.accounts) { acc in
                        HStack(alignment: .center, spacing: 10) {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(acc.username).font(.body.weight(.medium))
                                HStack(spacing: 8) {
                                    Text(revealedIDs.contains(acc.id) ? acc.password : acc.maskedPassword)
                                        .font(.system(.footnote, design: .monospaced))
                                        .foregroundStyle(.secondary)
                                    if !acc.password.isEmpty {
                                        Button {
                                            if revealedIDs.contains(acc.id) { revealedIDs.remove(acc.id) } else { revealedIDs.insert(acc.id) }
                                        } label: {
                                            Image(systemName: revealedIDs.contains(acc.id) ? "eye.slash" : "eye")
                                                .font(.caption)
                                        }
                                        .buttonStyle(.borderless)
                                    }
                                }
                            }
                            Spacer()
                            Button("填入登录页") {
                                fill(acc)
                            }
                            .font(.footnote.weight(.medium))
                            .buttonStyle(.bordered)
                        }
                        .contentShape(Rectangle())
                        .contextMenu {
                            Button("编辑") { editing = acc }
                            Button("删除", role: .destructive) { store.delete(id: acc.id) }
                        }
                        .swipeActions(edge: .trailing) {
                            Button("删除", role: .destructive) { store.delete(id: acc.id) }
                        }
                    }
                } header: {
                    Text("已保存账号（\(store.accounts.count)）")
                } footer: {
                    Text("密码只保存在本机系统钥匙串（Keychain），不会上传。删除账号不会删除系统钥匙串中的其他数据。")
                }
            }
            .navigationTitle("账号密码管理")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("关闭") { onClose() }
                }
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button { showAdd = true } label: { Image(systemName: "plus") }
                }
            }
            .sheet(isPresented: $showAdd) {
                AccountEditView(title: "添加账号") { name, pwd in
                    store.upsert(username: name, password: pwd)
                }
                .presentationDetents([.height(320)])
            }
            .sheet(item: $editing) { acc in
                AccountEditView(title: "编辑账号", initialName: acc.username, initialPassword: acc.password) { name, pwd in
                    var updated = acc
                    updated.username = name
                    updated.password = pwd
                    store.update(updated)
                }
                .presentationDetents([.height(320)])
            }
            .alert(toastText, isPresented: $showToast) {
                Button("好", role: .cancel) {}
            }
        }
    }

    private func fill(_ acc: ForumAccount) {
        store.markUsed(id: acc.id)
        let payload = Self.makeJSString(username: acc.username, password: acc.password)
        let script = "window.__shtFillLogin && window.__shtFillLogin(\(payload.u), \(payload.p))"
        guard let wv = webView else {
            toastText = "浏览器尚未就绪，请稍后再试"
            showToast = true
            return
        }
        // 若当前页没有登录框，先跳到登录页再填入
        wv.evaluateJavaScript("!!document.querySelector('input[type=password]')") { [weak wv] result, _ in
            DispatchQueue.main.async {
                let hasLogin = (result as? Bool) ?? false
                if hasLogin {
                    wv?.evaluateJavaScript(script) { _, _ in
                        onClose()
                    }
                } else {
                    guard var comps = URLComponents(string: SiteConfig.shared.baseURLString) else {
                        toastText = "站点地址格式无效，请检查自定义网址设置"
                        showToast = true
                        return
                    }
                    let basePath = comps.path.hasSuffix("/") ? String(comps.path.dropLast()) : comps.path
                    comps.path = basePath + "/member.php"
                    comps.queryItems = [
                        URLQueryItem(name: "mod", value: "logging"),
                        URLQueryItem(name: "action", value: "login"),
                        URLQueryItem(name: "mobile", value: "2")
                    ]
                    guard let loginURL = comps.url else {
                        toastText = "无法构造登录页地址，请检查自定义网址设置"
                        showToast = true
                        return
                    }
                    onClose()
                    wv?.load(URLRequest(url: loginURL))
                    let fillJS = script
                    // 登录页加载完成后延时填入两次，确保触屏模板/弹窗渲染完成
                    DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) {
                        wv?.evaluateJavaScript(fillJS, completionHandler: nil)
                    }
                    DispatchQueue.main.asyncAfter(deadline: .now() + 5.0) {
                        wv?.evaluateJavaScript(fillJS, completionHandler: nil)
                    }
                }
            }
        }
    }

    static func makeJSString(username: String, password: String) -> (u: String, p: String) {
        func encode(_ s: String) -> String {
            guard let data = try? JSONSerialization.data(withJSONObject: [s], options: []),
                  let str = String(data: data, encoding: .utf8) else { return "\"\"" }
            let trimmed = str.trimmingCharacters(in: CharacterSet(charactersIn: "[]"))
            return trimmed.isEmpty ? "\"\"" : trimmed
        }
        return (encode(username), encode(password))
    }
}


struct AccountEditView: View {
    @Environment(\.dismiss) private var dismiss
    let title: String
    @State private var username: String
    @State private var password: String
    @State private var showPwd = false
    let onSave: (String, String) -> Void

    init(title: String, initialName: String = "", initialPassword: String = "", onSave: @escaping (String, String) -> Void) {
        self.title = title
        _username = State(initialValue: initialName)
        _password = State(initialValue: initialPassword)
        self.onSave = onSave
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("账号") {
                    TextField("用户名 / 邮箱", text: $username)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                }
                Section("密码") {
                    HStack {
                        if showPwd {
                            TextField("密码", text: $password)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                        } else {
                            SecureField("密码", text: $password)
                        }
                        Button { showPwd.toggle() } label: {
                            Image(systemName: showPwd ? "eye.slash" : "eye")
                        }
                        .buttonStyle(.plain)
                        .foregroundStyle(.secondary)
                    }
                }
            }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("取消") { dismiss() } }
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button("保存") {
                        onSave(username, password)
                        dismiss()
                    }
                    .disabled(username.trimmingCharacters(in: .whitespaces).isEmpty || password.isEmpty)
                }
            }
        }
    }
}
