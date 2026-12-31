import SwiftUI
import WebKit

struct SiteSettingsView: View {
    @ObservedObject var model: BrowserModel
    @State private var baseURLText = SiteConfig.shared.baseURLString
    @State private var rewriteLinks = SiteConfig.shared.rewriteForumLinks
    @State private var manualRules: [ManualRule] = []
    @State private var showAddRule = false
    @State private var newRuleSelector = ""
    @State private var newRuleNote = ""
    @State private var tip = ""

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("https://www.sehuatang.net", text: $baseURLText)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    Toggle("自动把站内原域名链接改指向新域名", isOn: $rewriteLinks)
                    HStack(spacing: 12) {
                        Button("保存并打开") { saveAndOpen(replaceCurrent: false) }
                            .buttonStyle(.borderedProminent)
                            .tint(Color(red: 0.76, green: 0.09, blue: 0.36))
                        Button("替换当前页域名") { saveAndOpen(replaceCurrent: true) }
                            .buttonStyle(.bordered)
                    }
                    Button("恢复默认域名") {
                        SiteConfig.shared.reset()
                        baseURLText = SiteConfig.shared.baseURLString
                        rewriteLinks = SiteConfig.shared.rewriteForumLinks
                        model.plantMobileCookies { model.open() }
                    }
                    .foregroundStyle(.red)
                } header: {
                    Text("自定义网址 / 镜像站")
                } footer: {
                    Text("支持填写域名（如 abc.example.com）或完整网址。「保存并打开」回到论坛首页；「替换当前页域名」把当前浏览页换成新域名接着看（不丢帖子路径）。")
                }

                Section {
                    Button {
                        model.showSiteSettings = false
                        model.webView?.evaluateJavaScript("window.SHTManualBlock ? SHTManualBlock.enterPick() : 'no'", completionHandler: nil)
                    } label: {
                        Label("进入网页点选屏蔽模式", systemImage: "hand.tap.fill")
                    }
                    Text("进入网页后点击顶部「🚫 屏蔽模式」提示条或直接点页面上的广告区域：红框选中后选择「屏蔽此块」或「屏蔽父容器」。只隐藏视觉元素，不会改论坛账号设置。")
                        .font(.caption).foregroundStyle(.secondary)

                    if !tip.isEmpty {
                        Text(tip).font(.caption).foregroundStyle(.orange)
                    }

                    if manualRules.isEmpty {
                        Text("暂无手动添加的屏蔽规则").font(.footnote).foregroundStyle(.secondary)
                    }
                    ForEach(manualRules) { r in
                        VStack(alignment: .leading, spacing: 3) {
                            Text(r.label.isEmpty ? r.selector : r.label).font(.footnote.weight(.medium)).lineLimit(2)
                            Text(r.selector).font(.system(.caption2, design: .monospaced)).foregroundStyle(.secondary).lineLimit(2)
                        }
                        .swipeActions(edge: .trailing) {
                            Button("删除", role: .destructive) { deleteRule(r.selector) }
                        }
                    }
                    Button("手动输入 CSS 规则") {
                        newRuleSelector = ""
                        newRuleNote = ""
                        showAddRule = true
                    }
                    Button("清空全部手动屏蔽规则", role: .destructive) {
                        runJS("window.SHTManualBlock ? SHTManualBlock.clearAll() : null") { _ in reloadRules() }
                    }
                } header: {
                    Text("手动屏蔽广告（\(manualRules.count) 条）")
                } footer: {
                    Text("手动规则只保存在本机浏览器 localStorage 中，不会影响其他设备。误屏蔽时可在网页左下角点「↩ 恢复屏蔽」或在上方清空。")
                }
            }
            .navigationTitle("网址与广告屏蔽")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("完成") { model.showSiteSettings = false } }
            }
            .onAppear { reloadRules() }
            .sheet(isPresented: $showAddRule) {
                NavigationStack {
                    Form {
                        Section("CSS 选择器") { TextField(".ad-box", text: $newRuleSelector) }
                        Section("备注（可选）") { TextField("如：右侧浮动广告", text: $newRuleNote) }
                    }
                    .navigationTitle("添加屏蔽规则")
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) { Button("取消") { showAddRule = false } }
                        ToolbarItem(placement: .confirmationAction) {
                            Button("添加") {
                                let sel = newRuleSelector.trimmingCharacters(in: .whitespacesAndNewlines)
                                if !sel.isEmpty {
                                    let js = "window.SHTManualBlock && window.SHTManualBlock.addRule(\(jsonString(sel)), \(jsonString(newRuleNote)))"
                                    runJS(js) { _ in reloadRules() }
                                    showAddRule = false
                                }
                            }
                        }
                    }
                }
                .presentationDetents([.medium])
            }
        }
    }

    private func saveAndOpen(replaceCurrent: Bool) {
        let normalized = SiteConfig.normalizeBase(baseURLText)
        guard URL(string: normalized)?.host != nil else { return }
        SiteConfig.shared.save(base: normalized, rewrite: rewriteLinks)
        baseURLText = normalized
        model.plantMobileCookies {
            if replaceCurrent, let cur = model.webView?.url {
                let target = SiteConfig.rewriteURL(cur, toBase: normalized)
                model.failedMessage = nil
                model.webView?.load(URLRequest(url: target))
            } else {
                model.open()
            }
        }
    }

    private func reloadRules() {
        let js = "(window.SHTManualBlock ? JSON.stringify(SHTManualBlock.list()) : '[]')"
        model.webView?.evaluateJavaScript(js) { result, _ in
            DispatchQueue.main.async {
                guard let s = result as? String, let data = s.data(using: .utf8),
                      let arr = try? JSONDecoder().decode([ManualRule].self, from: data) else {
                    self.manualRules = []
                    return
                }
                self.manualRules = arr
            }
        }
    }

    private func deleteRule(_ selector: String) {
        runJS("window.SHTManualBlock ? SHTManualBlock.removeRule(\(jsonString(selector))) : null") { _ in
            reloadRules()
        }
    }

    private func runJS(_ js: String, completion: @escaping (Any?) -> Void) {
        model.webView?.evaluateJavaScript(js) { r, _ in DispatchQueue.main.async { completion(r) } }
    }

    private func jsonString(_ s: String) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: [s]), let raw = String(data: data, encoding: .utf8) else { return "\"\"" }
        return String(raw.dropFirst().dropLast())
    }
}

struct ManualRule: Codable, Identifiable {
    var selector: String
    var label: String
    var id: String { selector }
}

extension SiteConfig {
    static func rewriteURL(_ url: URL, toBase baseStr: String) -> URL {
        guard let oldComps = URLComponents(url: url, resolvingAgainstBaseURL: false),
              let newComps = URLComponents(string: baseStr) else { return url }
        var c = oldComps
        c.scheme = newComps.scheme
        c.host = newComps.host
        c.port = newComps.port
        return c.url ?? url
    }
}
