import SwiftUI
import UIKit
import CoreImage

/// 115 扫码登录视图（嵌入在云下载 sheet 中使用）
struct QRLogin115View: View {
    @ObservedObject var store: Cloud115Store
    var onLogin: (() -> Void)? = nil

    @Environment(\.scenePhase) private var scenePhase

    @State private var token: CloudQRToken?
    @State private var status = 0
    @State private var message = ""
    @State private var hint = ""
    @State private var loading = false
    @State private var networkError = false
    @State private var autoRefreshCount = 0
    @State private var generation = 0
    @State private var pollTask: Task<Void, Never>?
    @State private var importError: String?

    private let maxAutoRefresh = 3
    private let pollInterval: UInt64 = 1_500_000_000
    private let maxPollsPerCode = 120

    var body: some View {
        VStack(spacing: 16) {
            qrView

            Text(statusText)
                .font(.footnote)
                .multilineTextAlignment(.center)
                .foregroundStyle(status == 2 ? Color.green : Color.secondary)

            if !hint.isEmpty {
                Text(hint)
                    .font(.caption2)
                    .multilineTextAlignment(.center)
                    .foregroundStyle(.orange)
            }

            if !message.isEmpty {
                Text(message)
                    .font(.caption2)
                    .foregroundStyle(.red)
                    .multilineTextAlignment(.center)
            }

            Button {
                Task { await start(resetAutoRefresh: true) }
            } label: {
                Label("刷新二维码", systemImage: "arrow.clockwise")
            }
            .buttonStyle(.bordered)
            .disabled(loading)

            Button {
                importFromClipboard()
            } label: {
                Label("从剪贴板导入登录信息", systemImage: "square.and.arrow.down")
            }
            .buttonStyle(.bordered)
            .disabled(loading)

            if let importError {
                Text(importError)
                    .font(.caption2)
                    .foregroundStyle(.red)
                    .multilineTextAlignment(.center)
            }

            Text("登录态保存在本机 Keychain，退出后即清除。")
                .font(.caption2)
                .foregroundStyle(.tertiary)
                .multilineTextAlignment(.center)
        }
        .padding(.vertical, 12)
        .task { await start(resetAutoRefresh: true) }
        .onDisappear {
            generation += 1
            pollTask?.cancel()
            pollTask = nil
        }
    }

    @ViewBuilder
    private var qrView: some View {
        if let token, let image = Self.makeQR(token.qrcode) {
            Image(uiImage: image)
                .interpolation(.none)
                .resizable()
                .scaledToFit()
                .frame(width: 200, height: 200)
                .padding(12)
                .background(Color.white, in: RoundedRectangle(cornerRadius: 14))
        } else if networkError && !loading {
            VStack(spacing: 8) {
                Image(systemName: "wifi.exclamationmark")
                    .font(.system(size: 36))
                    .foregroundStyle(.secondary)
                Text("二维码加载失败")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            .frame(width: 200, height: 200)
            .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 14))
        } else {
            ProgressView()
                .frame(width: 200, height: 200)
        }
    }

    /// 从 115-pan-local 等 App 复制的 115 Cookie 直接登录，共用同一个会话。
    @MainActor
    private func importFromClipboard() {
        let raw = UIPasteboard.general.string ?? ""
        guard Cloud115Store.cleanedCookie(from: raw) != nil else {
            importError = "剪贴板里没有有效的 115 登录信息（需要 UID/CID/SEID/KID，且不能是 _A1_ 网页会话）"
            return
        }
        if store.importCookie(raw) {
            importError = nil
            generation += 1
            pollTask?.cancel()
            pollTask = nil
            onLogin?()
        } else {
            importError = "导入失败：登录信息格式不正确"
        }
    }

    private var statusText: String {
        if networkError {
            return "网络异常，请检查网络后点击“刷新二维码”"
        }
        switch status {
        case 0: return "打开 115 App → 扫一扫"
        case 1: return "已扫码，请在手机上确认"
        case 2: return "登录成功，正在保存…"
        case 3: return "二维码已过期"
        case 4: return "已取消登录"
        case 5: return "登录失败，请刷新重试"
        default: return "等待扫码…"
        }
    }

    // MARK: - 取码与轮询

    @MainActor
    private func start(resetAutoRefresh: Bool) async {
        generation += 1
        let gen = generation
        pollTask?.cancel()
        pollTask = nil
        if resetAutoRefresh {
            autoRefreshCount = 0
        }
        loading = true
        message = ""
        hint = ""
        networkError = false
        status = 0

        do {
            let fresh = try await Cloud115API.qrToken()
            guard gen == generation else { return }
            token = fresh
            status = 0
            loading = false
            pollTask = Task { await runPoll(for: fresh, generation: gen) }
        } catch {
            guard gen == generation else { return }
            loading = false
            token = nil
            networkError = true
            message = Self.friendlyMessage(for: error)
        }
    }

    private enum PollStop {
        case success
        case expired
        case denied
        case failed
        case timeout
        case network
        case aborted
    }

    @MainActor
    private func runPoll(for initialToken: CloudQRToken, generation gen: Int) async {
        var current = initialToken
        while gen == generation && !Task.isCancelled {
            let stop = await pollOnce(current, generation: gen)
            if gen != generation || Task.isCancelled { return }

            switch stop {
            case .aborted, .success, .denied, .failed, .timeout, .network:
                return
            case .expired:
                guard autoRefreshCount < maxAutoRefresh else {
                    message = "二维码已多次过期，已停止自动刷新，请手动点击“刷新二维码”"
                    return
                }
                autoRefreshCount += 1
                hint = "二维码已过期，正在自动刷新（\(autoRefreshCount)/\(maxAutoRefresh)）…"
                do {
                    try await Task.sleep(nanoseconds: 800_000_000)
                } catch {
                    return
                }
                if gen != generation { return }
                loading = true
                do {
                    let fresh = try await Cloud115API.qrToken()
                    guard gen == generation else { return }
                    current = fresh
                    token = fresh
                    status = 0
                    message = ""
                    hint = ""
                    networkError = false
                    loading = false
                } catch {
                    guard gen == generation else { return }
                    loading = false
                    hint = ""
                    status = 3
                    networkError = true
                    message = "自动刷新失败：\(Self.friendlyMessage(for: error))"
                    return
                }
            }
        }
    }

    @MainActor
    private func pollOnce(_ token: CloudQRToken, generation gen: Int) async -> PollStop {
        var polls = 0
        while polls < maxPollsPerCode {
            do {
                try await Task.sleep(nanoseconds: pollInterval)
            } catch {
                return .aborted
            }
            if Task.isCancelled || gen != generation { return .aborted }
            guard scenePhase == .active else { continue }
            polls += 1

            do {
                let value = try await Cloud115API.qrStatus(token)
                if Task.isCancelled || gen != generation { return .aborted }
                networkError = false
                status = value

                switch value {
                case 2:
                    do {
                        let cookie = try await Cloud115API.qrLogin(uid: token.uid)
                        if gen != generation { return .aborted }
                        message = ""
                        hint = ""
                        store.setCookie(cookie)
                        onLogin?()
                        return .success
                    } catch {
                        if Task.isCancelled || gen != generation { return .aborted }
                        status = 5
                        message = "登录失败：\(Self.friendlyMessage(for: error))，请点击“刷新二维码”重试"
                        return .failed
                    }
                case 3:
                    return .expired
                case 4:
                    message = "已在手机上取消登录，可点击“刷新二维码”重新开始"
                    return .denied
                case 5:
                    message = "登录失败，请点击“刷新二维码”重试"
                    return .failed
                default:
                    continue
                }
            } catch {
                if Task.isCancelled || gen != generation { return .aborted }
                networkError = true
                message = Self.friendlyMessage(for: error)
                return .network
            }
        }
        message = "等待确认超时，请点击“刷新二维码”重新获取"
        return .timeout
    }

    private static func friendlyMessage(for error: Error) -> String {
        if let apiError = error as? Cloud115Error {
            return apiError.localizedDescription
        }
        if let urlError = error as? URLError {
            switch urlError.code {
            case .notConnectedToInternet, .networkConnectionLost, .dataNotAllowed:
                return "网络未连接，请检查网络后点击“刷新二维码”"
            case .timedOut:
                return "网络超时，请检查网络后点击“刷新二维码”"
            case .cannotFindHost, .cannotConnectToHost, .dnsLookupFailed:
                return "无法连接 115 服务器，请检查网络后点击“刷新二维码”"
            case .cancelled:
                return "请求已取消"
            default:
                return "网络异常，请检查网络后点击“刷新二维码”"
            }
        }
        return error.localizedDescription
    }

    private static let qrContext = CIContext()

    static func makeQR(_ text: String) -> UIImage? {
        guard let filter = CIFilter(name: "CIQRCodeGenerator") else { return nil }
        filter.setValue(Data(text.utf8), forKey: "inputMessage")
        filter.setValue("M", forKey: "inputCorrectionLevel")
        guard let output = filter.outputImage else { return nil }
        let scaled = output.transformed(by: CGAffineTransform(scaleX: 10, y: 10))
        guard let cg = qrContext.createCGImage(scaled, from: scaled.extent) else { return nil }
        return UIImage(cgImage: cg)
    }
}
