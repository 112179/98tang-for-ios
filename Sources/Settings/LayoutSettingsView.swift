import SwiftUI
import WebKit

struct LayoutSettingsView: View {
    @ObservedObject var settings: LayoutSettings
    weak var webView: WKWebView?
    var onClose: () -> Void

    private struct WebLayoutSnapshot: Equatable {
        let lockHorizontal: Bool
        let topExtra: Double
        let sidePadding: Double
        let fontScale: Double
        let fabSideLeft: Bool
        let fabOffsetY: Double
        let fabScale: Double
        let showQuickFab: Bool
        let showAcctBar: Bool
        let horizontalPhotos: Bool
        let horizontalThreads: Bool
    }

    private var webLayoutSnapshot: WebLayoutSnapshot {
        WebLayoutSnapshot(
            lockHorizontal: settings.lockHorizontal,
            topExtra: settings.topExtra,
            sidePadding: settings.sidePadding,
            fontScale: settings.fontScale,
            fabSideLeft: settings.fabSideLeft,
            fabOffsetY: settings.fabOffsetY,
            fabScale: settings.fabScale,
            showQuickFab: settings.showQuickFab,
            showAcctBar: settings.showAcctBar,
            horizontalPhotos: settings.horizontalPhotos,
            horizontalThreads: settings.horizontalThreads
        )
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Toggle("固定横向位置（禁止左右滑动移位）", isOn: $settings.lockHorizontal)
                    Text("开启后网页无法左右拖动，位置固定居中，避免横向漂移导致顶栏错位。")
                        .font(.caption).foregroundStyle(.secondary)
                    Toggle("帖子图片横向排列可滑动浏览", isOn: $settings.horizontalPhotos)
                    Toggle("帖子列表横向滑动", isOn: $settings.horizontalThreads)
                    Text("默认关闭，保持竖向卡片列表；开启后可左右滑动翻阅帖子。")
                        .font(.caption).foregroundStyle(.secondary)
                } header: {
                    Text("横向固定")
                }

                Section {
                    sliderRow("顶栏下方间距微调", value: $settings.topExtra, range: -40...120, step: 2, unit: "pt", suffix: "")
                    sliderRow("页面左右留白", value: $settings.sidePadding, range: 0...24, step: 1, unit: "px", suffix: "")
                    sliderRow("正文/标题字号缩放", value: $settings.fontScale, range: 0.85...1.25, step: 0.05, unit: "", suffix: "%")
                } header: {
                    Text("页面位置与大小")
                } footer: {
                    Text("顶栏下方间距：正数往下推（留更多空隙），负数往上收。字号与留白实时作用于帖子列表和正文。")
                }

                Section("底部工具栏") {
                    sliderRow("底栏高度", value: $settings.barHeight, range: 44...68, step: 1, unit: "pt", suffix: nil)
                    sliderRow("底栏图标大小", value: $settings.barIconSize, range: 14...26, step: 1, unit: "pt", suffix: nil)
                }

                Section {
                    Toggle("显示 ⚡ 快捷按钮", isOn: $settings.showQuickFab)
                    Picker("⚡ 水平位置", selection: $settings.fabSideLeft) {
                        Text("靠右").tag(false)
                        Text("靠左").tag(true)
                    }
                    .pickerStyle(.segmented)
                    sliderRow("⚡ 向上偏移", value: $settings.fabOffsetY, range: 0...360, step: 4, unit: "pt", suffix: nil)
                    sliderRow("⚡ 大小缩放", value: $settings.fabScale, range: 0.8...1.5, step: 0.05, unit: "", suffix: "%")
                    Toggle("显示 🔑 账号密码浮条", isOn: $settings.showAcctBar)
                } header: {
                    Text("悬浮按钮位置与大小")
                }

                Section {
                    Button("恢复全部默认布局", role: .destructive) {
                        settings.resetDefaults()
                        apply()
                    }
                }
            }
            .navigationTitle("界面布局调整")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("完成") { onClose() } }
            }
        }
        .onChange(of: webLayoutSnapshot) { _ in apply() }
        .onAppear { apply() }
    }

    private func sliderRow(_ label: String, value: Binding<Double>, range: ClosedRange<Double>, step: Double, unit: String, suffix: String?) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text(label).font(.footnote)
                Spacer()
                let text: String = {
                    if suffix == "%" { return "\(Int((value.wrappedValue * 100).rounded()))%" }
                    return "\(Int(value.wrappedValue.rounded()))\(unit)"
                }()
                Text(text).font(.footnote.monospacedDigit()).foregroundStyle(.secondary)
            }
            Slider(value: value, in: range, step: step) { editing in
                // 拖动中也会实时生效
                _ = editing
            }
        }
    }

    private func apply() {
        settings.apply(to: webView)
    }
}
