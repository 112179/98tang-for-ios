# 98tang for iOS

一个用**原生 WKWebView** 封装的 iOS 客户端，把 98堂 / 色花堂论坛的网页体验改造成接近原生 App 的样子。

不是简单的「网页套壳」——界面层、广告清理、快捷操作都是重新写的，容器本身也提供了原生导航、加载失败兜底和诊断面板。

> 仅供个人学习与自用。内容与版权归站点所有，请遵守当地法律法规。

---

## 它解决了什么

原站点在手机上打开是**桌面模板**：1280px 的宽度缩到 390px，字小、点不准，两侧还挂着整排跳转广告。官方的触屏模板又太朴素，长帖子读起来累。

98tang for iOS 做了三件事：

1. **强制走正确的模板** —— 启动即种 `mobile=2` cookie，检测到桌面模板会自动纠正（最多两次，不死循环）
2. **重做阅读界面** —— 帖子列表卡片化、正文 16px/1.75 行高、图片圆角自适应
3. **清理广告** —— `.show-text / .show-text3 / .show-text4 / .n5_tbxj` 整块移除，同时拦截广告位的点击跳转

## 功能

### 原生容器
- 底部工具栏：**后退 / 前进 / 首页 / 回到顶部 / 刷新**
- 顶部 2px 加载进度条
- 加载失败时弹出错误卡片，可直接重试，不会卡死在白屏
- 下拉返回手势、`target=_blank` 自动改为当前页打开
- 网页里的 `alert / confirm` 会走原生弹窗（删除收藏这类操作不会静默失败）

### 界面
| 位置 | 改造 |
|---|---|
| 帖子列表 | 白卡 + 14px 圆角 + 轻阴影，头像 28px，标题 16px 两行截断 |
| 缩略图 | 宽度铺满、最高 220px、圆角 10px，三图自动网格 |
| 帖子详情 | 正文 16px / 行高 1.75，图片圆角，引用块，分页改为大按钮 |
| 排序条 | 圆角胶囊，当前项高亮为主题色 |

### 快捷操作（右下角 ⚡）
按页面实际存在的控件动态出现，不会出现点了没反应的死按钮：

- **★ 收藏** —— 有原生按钮就点原生；没有就用 `home.php?mod=spacecp&ac=favorite` 接口（formhash 四级兜底）
- **👍 评分** —— 点原生评分控件，本地记住已评分状态
- **💰 购买 / 🔒 回复解锁** —— 付费内容与回复可见的快捷入口
- **🧲 磁力** —— 在正文里找到 `magnet:?xt=urn:btih` 平滑滚过去
- **📎 附件** —— 滚到附件区

收藏和评分状态存在本地，跨页面保持点亮。


### 屏蔽用户
每个楼层的操作栏都有 **🙈 屏蔽**。被屏蔽用户的楼层会折叠成一条「已屏蔽 XXX · 点此展开」，点击即展开，不影响其他人。

## 诊断

底栏最左边的小圆点是**注入状态指示灯**：

- 🟢 绿色 = 注入脚本已运行
- 🟠 橙色 = 脚本没有跑起来

点它会打开诊断面板，显示当前页面模板、视口尺寸、样式注入状态、卡片/楼层数量、广告剩余数、头部高度等。排查问题时不用靠猜。

## 安装

构建产物是**未签名 ipa**，需要自己签名：

1. 电脑装 [Sideloadly](https://sideloadly.io/)，iPhone 开「设置 → 隐私与安全性 → 开发者模式」
2. 把 ipa 拖进 Sideloadly，填 Apple ID，开始签名
3. 手机上「设置 → 通用 → VPN与设备管理」信任该开发者

免费 Apple ID 签名有效期 7 天，最多同时装 3 个 App。

首次打开需要能访问站点（部分网络环境需要代理）。

## 自己构建

### 方式一：XcodeGen + Xcode（推荐）
```bash
brew install xcodegen
xcodegen generate
open Tang98.xcodeproj
```
用你自己的开发者账号签名即可安装到 iPhone。

### 方式二：GitHub Actions 云编译（无需 Mac）
仓库内置 `.github/workflows/build.yml`（`Build unsigned IPA`）：
- 在仓库 **Actions** 页面选择该工作流并 **Run workflow**（`workflow_dispatch` 手动触发），约 4 分钟后在运行结果里下载 artifact。
- 公开仓库可免费使用 GitHub Actions。

### 目录结构
- `Sources/`：原生容器（`App.swift` / `BrowserView.swift` / `RootView.swift`）、115 云下载（`Cloud115/`）、账号密码管理（`Accounts/`）、布局自定义（`Settings/`）、编译期注入脚本（`Injected.swift`）。
- `web/`：界面皮肤、增强脚本、115 链接识别、账号自动填入；修改 `web/` 后运行 `python3 embed.py` 重新生成 `Sources/Injected.swift`。
- `Package.swift` + `xtool.yml` + `Support/Info-xtool.plist`：支持在 Linux 上用 [xtool](https://xtool.sh) 交叉编译 IPA（`xtool dev build -c release --ipa`）。

修改 `web/` 下的文件后，需要重新生成 `Sources/Injected.swift`（把 CSS 内联进 JS 再 base64）。


## 115 云下载（v2.3 新增）

直接把 115-pan-local 的云下载能力内置进 App（与网页浏览同屏联动）：

- **自动识别链接**：注入脚本 `web/cloud115.js` 扫描当前页面的 `<a href>`、`data-*` 属性与正文文本，识别 magnet（40 位 hex / 32 位 base32）、ed2k、115 分享链接和常见视频/压缩包/.torrent 直链；自动解码 HTML 实体、按 btih/ed2k hash 去重，忽略图片和普通论坛链接。
- **入口**：
  - 底部工具栏新增蓝色下载按钮，右上角红色角标实时显示当前页面识别到的链接数。
  - 网页内右下角 `⚡` 快捷菜单中也有「115 云下载」。
- **面板功能**（`Sources/Cloud115/`）：
  - 自动带入识别到的链接，可单条删除、手动添加、批量编辑或点右上角按钮从剪贴板粘贴。
  - 未登录时直接面板内用 115 App 扫码登录（`alipaymini` 登录接口），Cookie 存于本机 Keychain（service `com.minis.98tang`），支持登出与失效自动重登；也支持通过剪贴板导入 115-pan-local 的登录信息共用会话（v2.20）。
  - 保存位置自选：浏览 115 文件夹树、收藏常用文件夹、新建文件夹、一键回根目录；自动记住上次选择。
  - 显示剩余云下载次数；提交前查重已有任务，顺序提交显示进度与取消，失败链接保留供重试。

构建（xtool）：
```bash
xtool dev build -c release --ipa
bash ~/bin/tang98-xtool-ipa.sh xtool/Tang98.ipa 2.3 Support/Assets.xcassets/AppIcon.appiconset/icon-1024.png /tmp
```
如需把已经构建好的 IPA 发布到 GitHub Release，可手动运行 `publish-release.yml`（填入 tag 与文件中转 URL），或直接用 GitHub Releases 网页上传 IPA。

## 已知限制

- 站点有 Cloudflare 人机验证，首次进入可能需要等几秒或手动过验证
- 站点偶尔会走一个反屏蔽跳转页（只有一句名言），属于站点行为，App 无法绕过
- 网页是 WKWebView，复杂页面的滚动流畅度不及原生列表
- 不支持推送通知、离线缓存、后台播放

## 技术要点

- `WKUserScript` 在 `.atDocumentStart` 注入，`forMainFrameOnly: false`
- 脚本与样式**编译进二进制**（base64 → Swift 常量），规避 bundle 资源加载失败导致注入静默失效
- 不使用全局 `MutationObserver`，也不在移动端用 `backdrop-filter` / `position: sticky`（WKWebView 上掉帧明显）
- 头部遮挡自愈：加载后测量固定头部底边与首个内容块顶边的差值，按差值补 `padding-top`

## License

MIT
