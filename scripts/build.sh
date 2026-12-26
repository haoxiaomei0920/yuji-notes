#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
APP="build/屿记.app"
RES="$APP/Contents/Resources"
mkdir -p "$RES/ui" "$APP/Contents/MacOS" build/AppIcon.iconset
cat > "$APP/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>studio.yuji.markdown</string>
<key>CFBundleExecutable</key><string>Yuji</string>
<key>CFBundleName</key><string>屿记</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleIconFile</key><string>AppIcon</string>
<key>CFBundleShortVersionString</key><string>0.8.0</string>
<key>CFBundleVersion</key><string>12</string>
<key>CFBundleDocumentTypes</key><array><dict>
<key>CFBundleTypeName</key><string>Markdown 文稿</string>
<key>CFBundleTypeRole</key><string>Editor</string>
<key>LSHandlerRank</key><string>Alternate</string>
<key>LSItemContentTypes</key><array><string>net.daringfireball.markdown</string></array>
<key>CFBundleTypeExtensions</key><array><string>md</string><string>markdown</string></array>
</dict></array>
<key>UTImportedTypeDeclarations</key><array><dict>
<key>UTTypeIdentifier</key><string>net.daringfireball.markdown</string>
<key>UTTypeDescription</key><string>Markdown 文稿</string>
<key>UTTypeConformsTo</key><array><string>public.plain-text</string></array>
<key>UTTypeTagSpecification</key><dict>
<key>public.filename-extension</key><array><string>md</string><string>markdown</string></array>
<key>public.mime-type</key><string>text/markdown</string>
</dict></dict></array>
<key>LSMinimumSystemVersion</key><string>13.0</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSDocumentsFolderUsageDescription</key><string>在文稿文件夹中读写本地 Markdown 笔记。</string>
</dict></plist>
PLIST
if [[ ! -f "$RES/AppIcon.icns" || scripts/icon.swift -nt "$RES/AppIcon.icns" ]]; then
 swift scripts/icon.swift
 for i in 16 32 128 256 512; do
   sips -z $i $i build/icon.png --out "build/AppIcon.iconset/icon_${i}x${i}.png" >/dev/null
   sips -z $((i*2)) $((i*2)) build/icon.png --out "build/AppIcon.iconset/icon_${i}x${i}@2x.png" >/dev/null
 done
 iconutil -c icns build/AppIcon.iconset -o "$RES/AppIcon.icns"
fi
cp -R samples "$RES/"
cp LICENSE "$RES/Yuji-LICENSE.txt"
node scripts/notices.js > "$RES/ThirdPartyNotices.txt"
cp web/index.html "$RES/ui/"
node_modules/.bin/esbuild web/main.jsx --bundle --minify --target=safari16 --outfile="$RES/ui/app.js"
MACOSX_DEPLOYMENT_TARGET=13.0 swiftc native/*.swift -o "$APP/Contents/MacOS/Yuji"
codesign --force --sign - "$APP"
