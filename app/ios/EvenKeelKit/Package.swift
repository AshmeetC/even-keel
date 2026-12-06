// swift-tools-version: 5.9
// EvenKeelKit: the Even Keel phone app's pure-Swift kit (feature ports, beat clock, engines, relay types).
// Foundation only, no dependencies. Test with `swift test` in this folder (SPEC/TEST_PLAN.md section 1).
import PackageDescription

let package = Package(
    name: "EvenKeelKit",
    platforms: [.iOS(.v17), .macOS(.v13)],
    products: [
        .library(name: "EvenKeelKit", targets: ["EvenKeelKit"]),
    ],
    targets: [
        .target(
            name: "EvenKeelKit",
            path: "Sources/EvenKeelKit"
        ),
        .testTarget(
            name: "EvenKeelKitTests",
            dependencies: ["EvenKeelKit"],
            path: "Tests/EvenKeelKitTests",
            resources: [.copy("Vectors")]
        ),
    ]
)
