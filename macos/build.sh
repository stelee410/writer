#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
APP="$PWD/build/Writer.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/writer"
xcrun swiftc macos/Writer.swift -o "$APP/Contents/MacOS/Writer" -framework Cocoa -framework WebKit -module-cache-path /tmp/writer-swift-cache
cp "$(command -v node)" "$APP/Contents/Resources/node"
cp server.mjs "$APP/Contents/Resources/writer/"
cp -R dist "$APP/Contents/Resources/writer/"
cat > "$APP/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>CFBundleExecutable</key><string>Writer</string><key>CFBundleIdentifier</key><string>co.linkyun.writer</string><key>CFBundleName</key><string>Writer</string><key>CFBundleVersion</key><string>1</string><key>CFBundleShortVersionString</key><string>0.1.0</string><key>NSHighResolutionCapable</key><true/><key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict></dict></plist>
PLIST
xattr -cr "$APP"
codesign --force --deep --sign - "$APP"
