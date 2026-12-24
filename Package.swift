// swift-tools-version: 6.0

// 供 xtool 交叉编译使用（Linux 上直接产出未签名 .ipa，无需 Xcode）：
//   xtool dev build -c release --ipa
// 产物：xtool/Tang98.ipa

import PackageDescription

let package = Package(
    name: "Tang98",
    platforms: [
        .iOS(.v16),
    ],
    products: [
        .library(
            name: "Tang98",
            targets: ["Tang98"]
        ),
    ],
    dependencies: [
        .package(url: "https://github.com/attaswift/BigInt.git", from: "5.3.0"),
    ],
    targets: [
        .target(
            name: "Tang98",
            dependencies: [
                .product(name: "BigInt", package: "BigInt"),
            ],
            path: "Sources"
        ),
    ],
    swiftLanguageModes: [.v5]
)
