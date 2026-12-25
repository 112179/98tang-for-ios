import SwiftUI
import WebKit

struct AppearanceSettingsView: View {
    @ObservedObject var settings: AppearanceSettings
    weak var webView: WKWebView?
    var onApply: () -> Void
    var onClose: () -> Void

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("外观模式", selection: $settings.themeMode) {
                        ForEach(ThemeMode.allCases) { mode in
                            Text(mode.label).tag(mode)
                        }
                    }
                    .pickerStyle(.segmented)
                    Toggle("护眼暖色（白天模式生效）", isOn: $settings.eyeCare)
                    Text("「自动」会在 19:00 到次日 07:00 之间自动切换为夜间模式；护眼暖色将白底改为柔和米黄底。")
                        .font(.caption).foregroundStyle(.secondary)
                } header: {
                    Text("夜间 / 护眼")
                }

                Section {
                    Toggle(isOn: $settings.immersive) {
                        Label("沉浸阅读模式", systemImage: "rectangle.expand.vertical")
                    }
                    Text("隐藏底部工具栏以及网页内的 ⚡ 和 🔑 悬浮按钮，只保留右下角一个小圆钮用于退出。")
                        .font(.caption).foregroundStyle(.secondary)
                } header: {
                    Text("沉浸阅读")
                }
            }
            .navigationTitle("外观与阅读")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("完成") { onClose() } }
            }
            .onChange(of: settings.themeMode) { _ in apply() }
            .onChange(of: settings.eyeCare) { _ in apply() }
            .onChange(of: settings.immersive) { _ in apply() }
        }
    }

    private func apply() {
        onApply()
        settings.apply(to: webView)
    }
}
