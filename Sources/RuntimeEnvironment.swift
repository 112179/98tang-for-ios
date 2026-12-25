import Foundation

/// 容器（Gnoix / LiveContainer）运行环境检测。
/// 容器里 dyld / WebKit 进程启动更重、缺少完整 GPU 加速，按需降低非必要开销。
enum RuntimeEnvironment {
    /// 只读一次 getenv，避免每次判断都走一次系统调用
    static let isContainer: Bool = {
        let keys = [
            "GNOIX_CURRENT_GUEST_APP_PATH",
            "GNOIX_REAL_DOCUMENTS",
            "GNOIX_CONTAINER",
            "LC_HOME_PATH",
            "LC_GLOBAL_TWEAKS_FOLDER",
            "LCTweakFolder"
        ]
        for key in keys {
            if let value = getenv(key), value[0] != 0 { return true }
        }
        return false
    }()
}
