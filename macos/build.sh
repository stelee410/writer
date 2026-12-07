#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
APP="$PWD/build/Writer.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/writer"
# Keep the build copy out of Spotlight and Launchpad; only the installed app should show up.
touch "$PWD/build/.metadata_never_index"
rm -rf "$APP/Contents/Resources/writer/dist"
xcrun swiftc -parse-as-library macos/Writer.swift macos/Recorder.swift -o "$APP/Contents/MacOS/Writer" -framework Cocoa -framework WebKit -framework ScreenCaptureKit -framework AVFoundation -framework CoreMedia -module-cache-path /tmp/writer-swift-cache
cp "$(command -v node)" "$APP/Contents/Resources/node"
cp server.mjs work-mode.mjs work-pmr.mjs "$APP/Contents/Resources/writer/"
cp -R dist "$APP/Contents/Resources/writer/"
cat > "$APP/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>CFBundleExecutable</key><string>Writer</string><key>CFBundleIdentifier</key><string>co.linkyun.writer</string><key>CFBundleName</key><string>Writer</string><key>CFBundleVersion</key><string>1</string><key>CFBundleShortVersionString</key><string>0.1.0</string><key>NSHighResolutionCapable</key><true/><key>NSScreenCaptureUsageDescription</key><string>录下 Writer 窗口，用来分享演示。</string><key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict></dict></plist>
PLIST
xattr -cr "$APP"
codesign --force --deep --sign - "$APP"
