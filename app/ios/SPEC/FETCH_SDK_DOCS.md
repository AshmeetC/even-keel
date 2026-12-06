# Fetch the SDK's own documents into `app/ios/SPEC/sdk/`

The spec files here cite the SDK's documents by line (`SDK L372` = line 372 of `SPEC/sdk/SDK_INTERFACE.md`).
Those documents belong to the SDK vendor, so they are not kept in this public repository (`app/ios/SPEC/sdk/` is
git-ignored). These commands fetch the same files again from the vendor's public GitHub repository at tag
**v7.0.0** (commit `b0be4f8e1ed4a7048bd75d436df1c466f4f27942`, 3 Dec 2026).

What lands in `app/ios/SPEC/sdk/`: `README.md`, `SDK_INTERFACE.md`, `Package.swift` and `ExampleApp/` without its
`Assets.xcassets` and `ExampleApp.xcodeproj`, which is the set the spec was written against (30 files). Checked on 6 Dec 2026: these 30 files
are identical to the vendor's tag apart from line endings.

Needs `git` and the internet. Run from the repository root.

## Windows (PowerShell)

```powershell
$tmp = Join-Path $env:TEMP "sensorbio_sdk_v7"
if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp }
git clone --depth 1 --branch v7.0.0 https://github.com/GetSensr-io/mobile_sensorbio_sdk_ios_binary.git $tmp
git -C $tmp rev-parse HEAD        # must print b0be4f8e1ed4a7048bd75d436df1c466f4f27942
New-Item -ItemType Directory -Force app\ios\SPEC\sdk | Out-Null
Copy-Item "$tmp\README.md", "$tmp\SDK_INTERFACE.md", "$tmp\Package.swift" app\ios\SPEC\sdk\
Copy-Item -Recurse -Force "$tmp\ExampleApp" app\ios\SPEC\sdk\
Remove-Item -Recurse -Force app\ios\SPEC\sdk\ExampleApp\ExampleApp\Assets.xcassets, app\ios\SPEC\sdk\ExampleApp\ExampleApp.xcodeproj
Remove-Item -Recurse -Force $tmp
```

## Mac or Linux (bash)

```bash
tmp="$(mktemp -d)/sensorbio_sdk_v7"
git clone --depth 1 --branch v7.0.0 https://github.com/GetSensr-io/mobile_sensorbio_sdk_ios_binary.git "$tmp"
git -C "$tmp" rev-parse HEAD      # must print b0be4f8e1ed4a7048bd75d436df1c466f4f27942
mkdir -p app/ios/SPEC/sdk
cp "$tmp/README.md" "$tmp/SDK_INTERFACE.md" "$tmp/Package.swift" app/ios/SPEC/sdk/
cp -R "$tmp/ExampleApp" app/ios/SPEC/sdk/
rm -rf app/ios/SPEC/sdk/ExampleApp/ExampleApp/Assets.xcassets app/ios/SPEC/sdk/ExampleApp/ExampleApp.xcodeproj "$tmp"
```

If `rev-parse` prints another commit, the tag has moved: the line numbers in the spec may then be off. Read the
spec's `SDK L<n>` references against the fetched file before relying on them.

The phone app itself does not need these documents to build: Xcode fetches the SDK package from the same repository
at exact version 7.0.0 (`app/ios/project.yml`).
