import SwiftUI

struct RootView: View {
    @ObservedObject var model: BrowserModel
    @ObservedObject private var layout = LayoutSettings.shared
    @ObservedObject private var appearance = AppearanceSettings.shared
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        VStack(spacing: 0) {
            ZStack(alignment: .top) {
                BrowserWebView(model: model)
                if model.isLoading {
                    ProgressView(value: max(model.progress, 0.02))
                        .progressViewStyle(.linear)
                        .frame(height: 2)
                        .tint(Color(red: 0.76, green: 0.09, blue: 0.36))
                }
                if let msg = model.failedMessage {
                    errorCard(msg)
                }
                if appearance.immersive {
                    VStack {
                        Spacer()
                        HStack {
                            Spacer()
                            Button {
                                appearance.immersive = false
                            } label: {
                                Image(systemName: "chevron.up.circle.fill")
                                    .font(.system(size: 28, weight: .semibold))
                                    .foregroundColor(Color(red: 0.9, green: 0.9, blue: 0.92))
                                    .frame(width: 44, height: 44)
                                    .background(.ultraThinMaterial, in: Circle())
                                    .shadow(color: .black.opacity(0.25), radius: 6, y: 2)
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("退出沉浸阅读模式")
                            .padding(.trailing, 10)
                            .padding(.bottom, 14)
                        }
                    }
                }
            }
            if !appearance.immersive {
                bottomBar
            }
        }
        .background(appearance.effectiveDark ? Color(white: 0.07) : Color(white: 0.97))
        .preferredColorScheme(appearance.effectiveDark ? .dark : .light)
        .onChange(of: appearance.immersive) { _ in model.applyAppearance() }
        .onChange(of: scenePhase) { phase in
            if phase == .active { model.applyAppearance() }
        }
        .sheet(isPresented: $model.showDiag) {
            DiagView(items: model.diag, url: model.webView?.url?.absoluteString ?? "")
                .presentationDetents([.medium])
                .onAppear { model.refreshDiag() }
        }
        .sheet(item: $model.cloud115Sheet) { req in
            CloudDownload115View(initialLinks: req.links, onClose: { model.cloud115Sheet = nil })
        }
        .sheet(isPresented: $model.showLayoutSettings) {
            LayoutSettingsView(settings: model.layout, webView: model.webView, onClose: { model.showLayoutSettings = false })
                .onAppear { model.layout.apply(to: model.webView) }
        }
        .sheet(isPresented: $model.showSiteSettings) {
            SiteSettingsView(model: model)
        }
        .sheet(isPresented: $model.showAppearanceSettings) {
            AppearanceSettingsView(settings: model.appearance, webView: model.webView, onApply: { model.applyAppearance() }, onClose: { model.showAppearanceSettings = false })
        }
        .sheet(isPresented: $model.showAccountManager) {
            AccountManagerView(store: model.accountStore, webView: model.webView, onClose: { model.showAccountManager = false })
        }
    }

    // MARK: 底部

    private var bottomBar: some View {
        HStack(spacing: 0) {
            Button { model.showDiag.toggle() } label: {
                Circle()
                    .fill(model.jsAlive ? Color.green : Color.orange)
                    .frame(width: 8, height: 8)
                    .frame(width: 28, height: 40)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("注入诊断")

            barButton("chevron.left", enabled: model.canBack, width: 38) { model.goBack() }
            barButton("chevron.right", enabled: model.canForward, width: 38) { model.goForward() }
            Spacer(minLength: 2)
            barButton("house", enabled: true, width: 38) { model.open() }
            cloud115Button
            barButton("arrow.up.to.line", enabled: true, width: 38) { model.scrollToTop() }
            barButton("gearshape", enabled: true, width: 38) { model.openSettings() }
            Spacer(minLength: 2)
            barButton("arrow.clockwise", enabled: true, width: 38) { model.reload() }
        }
        .padding(.horizontal, 4)
        .frame(height: max(44, layout.barHeight))
        .background(.regularMaterial)
        .overlay(Rectangle().frame(height: 0.5).foregroundColor(Color.black.opacity(0.08)), alignment: .top)
    }

    private var cloud115Button: some View {
        Button { model.openCloud115Sheet() } label: {
            ZStack(alignment: .topTrailing) {
                Image(systemName: "arrow.down.circle")
                    .font(.system(size: layout.barIconSize + 2, weight: .medium))
                    .foregroundColor(.blue)
                    .frame(width: 46, height: max(40, layout.barHeight - 8))
                if !model.detected115Links.isEmpty {
                    Text(model.detected115Links.count > 99 ? "99+" : "\(model.detected115Links.count)")
                        .font(.system(size: 9, weight: .bold))
                        .foregroundColor(.white)
                        .padding(.horizontal, 4)
                        .frame(minWidth: 16, minHeight: 15)
                        .background(Color.red)
                        .clipShape(Capsule())
                        .offset(x: 4, y: -2)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("115 云下载，当前识别 \(model.detected115Links.count) 个链接")
    }

    private func barButton(_ symbol: String, enabled: Bool, width: CGFloat = 44, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol)
                .font(.system(size: layout.barIconSize, weight: .regular))
                .frame(width: width, height: max(40, layout.barHeight - 8))
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
        .opacity(enabled ? 1 : 0.28)
    }

    // MARK: 错误卡片

    private func errorCard(_ message: String) -> some View {
        VStack(spacing: 10) {
            Image(systemName: "wifi.exclamationmark")
                .font(.system(size: 26))
                .foregroundColor(.secondary)
            Text("页面加载失败")
                .font(.system(size: 15, weight: .semibold))
            Text(message)
                .font(.system(size: 12))
                .foregroundColor(.secondary)
                .multilineTextAlignment(.center)
                .lineLimit(3)
            HStack(spacing: 12) {
                Button("重试") { model.reload() }
                    .buttonStyle(.borderedProminent)
                    .tint(Color(red: 0.76, green: 0.09, blue: 0.36))
                Button("关闭") { model.failedMessage = nil }
                    .buttonStyle(.bordered)
            }
            .padding(.top, 2)
        }
        .padding(20)
        .frame(maxWidth: 300)
        .background(.regularMaterial)
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        .shadow(color: .black.opacity(0.12), radius: 18, y: 6)
        .padding(.top, 60)
    }
}


// MARK: - 诊断面板

struct DiagView: View {
    let items: [[String]]
    let url: String
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationView {
            List {
                Section(header: Text("页面")) {
                    Text(url).font(.system(size: 12)).foregroundColor(.secondary)
                }
                Section(header: Text("注入状态")) {
                    if items.isEmpty {
                        Text("还没收到脚本回执").foregroundColor(.secondary)
                    }
                    ForEach(Array(items.enumerated()), id: \.offset) { _, pair in
                        if pair.count >= 2 {
                            HStack {
                                Text(pair[0]).font(.system(size: 13))
                                Spacer()
                                Text(pair[1]).font(.system(size: 13, weight: .medium))
                                    .foregroundColor(pair[1].contains("✗") ? .red : .secondary)
                            }
                        }
                    }
                }
            }
            .navigationTitle("诊断")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("关闭") { dismiss() }
                }
            }
        }
    }
}
