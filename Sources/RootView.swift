import SwiftUI

struct RootView: View {
    @ObservedObject var model: BrowserModel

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
            }
            bottomBar
        }
        .background(Color(white: 0.97))
        .sheet(isPresented: $model.showDiag) {
            DiagView(items: model.diag, url: model.webView?.url?.absoluteString ?? "")
                .presentationDetents([.medium])
        }
    }

    // MARK: 底部

    private var bottomBar: some View {
        HStack(spacing: 0) {
            Button { model.showDiag.toggle() } label: {
                Circle()
                    .fill(model.jsAlive ? Color.green : Color.orange)
                    .frame(width: 8, height: 8)
                    .frame(width: 30, height: 40)
            }
            .buttonStyle(.plain)

            barButton("chevron.left", enabled: model.canBack) { model.goBack() }
            barButton("chevron.right", enabled: model.canForward) { model.goForward() }
            Spacer()
            barButton("house", enabled: true) { model.open() }
            Spacer()
            barButton("arrow.up.to.line", enabled: true) { model.scrollToTop() }
            Spacer()
            barButton("gearshape", enabled: true) { model.openSettings() }
            Spacer()
            barButton("arrow.clockwise", enabled: true) { model.reload() }
        }
        .padding(.horizontal, 8)
        .frame(height: 48)
        .background(.regularMaterial)
        .overlay(Rectangle().frame(height: 0.5).foregroundColor(Color.black.opacity(0.08)), alignment: .top)
    }

    private func barButton(_ symbol: String, enabled: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol)
                .font(.system(size: 18, weight: .regular))
                .frame(width: 44, height: 40)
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
