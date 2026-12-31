import Foundation
import SwiftUI
import WebKit

enum ThemeMode: String, CaseIterable, Identifiable {
    case auto, light, dark
    var id: String { rawValue }
    var label: String {
        switch self {
        case .auto: return "自动"
        case .light: return "白天"
        case .dark: return "夜间"
        }
    }
}

/// 夜间/护眼模式 + 沉浸阅读模式（持久化到 UserDefaults）
@MainActor
final class AppearanceSettings: ObservableObject {
    static let shared = AppearanceSettings()

    @Published var themeMode: ThemeMode = .auto { didSet { save(); recompute() } }
    @Published var eyeCare: Bool = false { didSet { save(); recompute() } }
    @Published var immersive: Bool = false { didSet { save() } }
    @Published private(set) var effectiveDark: Bool = false

    private let themeKey = "appearance.themeMode"
    private let eyeKey = "appearance.eyeCare"
    private let immersiveKey = "appearance.immersive"
    private var lastAppliedTheme: String?

    private init() {
        let raw = UserDefaults.standard.string(forKey: themeKey) ?? ThemeMode.auto.rawValue
        self.themeMode = ThemeMode(rawValue: raw) ?? .auto
        self.eyeCare = UserDefaults.standard.bool(forKey: eyeKey)
        self.immersive = UserDefaults.standard.bool(forKey: immersiveKey)
        _effectiveDark = Published(initialValue: computeDark(themeMode, Date()))
    }

    func computeDark(_ mode: ThemeMode, _ now: Date) -> Bool {
        switch mode {
        case .dark: return true
        case .light: return false
        case .auto:
            let hour = Calendar.current.component(.hour, from: now)
            return hour >= 19 || hour < 7
        }
    }

    /// 返回当前应生效的主题标识；自动模式在 19:00–07:00 之间为夜间
    var themeIdentifier: String {
        if effectiveDark { return "dark" }
        if eyeCare { return "eyecare" }
        return "light"
    }

    /// 重新计算自动模式是否该切夜间（由定时器每分钟检查一次）
    @discardableResult
    func recompute(_ now: Date = Date()) -> Bool {
        let dark = computeDark(themeMode, now)
        if dark != effectiveDark { effectiveDark = dark }
        return dark
    }

    func apply(to wv: WKWebView?) {
        guard let wv else { return }
        let theme = themeIdentifier
        lastAppliedTheme = theme
        let dict: [String: Any] = ["theme": theme, "immersive": immersive]
        guard let data = try? JSONSerialization.data(withJSONObject: dict),
              let json = String(data: data, encoding: .utf8) else { return }
        wv.evaluateJavaScript("window.__shtApplyTheme ? window.__shtApplyTheme(\(json)) : 'no-fn'", completionHandler: nil)
    }

    func invalidate() { lastAppliedTheme = nil }

    private func save() {
        UserDefaults.standard.set(themeMode.rawValue, forKey: themeKey)
        UserDefaults.standard.set(eyeCare, forKey: eyeKey)
        UserDefaults.standard.set(immersive, forKey: immersiveKey)
    }
}
