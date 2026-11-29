import Cocoa
import ScreenCaptureKit
import AVFoundation

// Records one window (and the sound playing on the Mac) to a .mov with ScreenCaptureKit.
final class Recorder: NSObject, SCStreamOutput, SCStreamDelegate {
 private var stream: SCStream?
 private var writer: AVAssetWriter?
 private var video: AVAssetWriterInput?
 private var audio: AVAssetWriterInput?
 private var sessionStarted = false
 private let queue = DispatchQueue(label: "writer.recorder")
 private(set) var url: URL?
 private(set) var startedAt: Date?
 var isRecording: Bool { stream != nil }
 var onStopped: ((Error?) -> Void)?

 func start(window: NSWindow, completion: @escaping (Error?) -> Void) {
  SCShareableContent.getExcludingDesktopWindows(false, onScreenWindowsOnly: true) { content, error in
   DispatchQueue.main.async {
    guard let content else { completion(error ?? Recorder.fail("无法读取屏幕内容")); return }
    guard let target = content.windows.first(where: { $0.windowID == CGWindowID(window.windowNumber) }) else { completion(Recorder.fail("找不到 Writer 窗口")); return }
    do {
     let scale = window.backingScaleFactor
     let width = Int(target.frame.width * scale) / 2 * 2, height = Int(target.frame.height * scale) / 2 * 2
     let config = SCStreamConfiguration()
     config.width = width; config.height = height
     config.minimumFrameInterval = CMTime(value: 1, timescale: 60)
     config.pixelFormat = kCVPixelFormatType_32BGRA
     config.showsCursor = true
     config.capturesAudio = true
     config.sampleRate = 48000; config.channelCount = 2
     config.queueDepth = 6

     let dir = FileManager.default.urls(for: .moviesDirectory, in: .userDomainMask)[0].appendingPathComponent("Writer")
     try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
     let stamp = DateFormatter(); stamp.dateFormat = "yyyy-MM-dd HH.mm.ss"
     let url = dir.appendingPathComponent("Writer 录屏 \(stamp.string(from: Date())).mov")
     let writer = try AVAssetWriter(outputURL: url, fileType: .mov)
     let video = AVAssetWriterInput(mediaType: .video, outputSettings: [
      AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: width, AVVideoHeightKey: height,
      AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: max(8_000_000, width * height * 6), AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel, AVVideoExpectedSourceFrameRateKey: 60],
     ])
     video.expectsMediaDataInRealTime = true
     let audio = AVAssetWriterInput(mediaType: .audio, outputSettings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48000, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 192_000])
     audio.expectsMediaDataInRealTime = true
     writer.add(video); writer.add(audio)
     guard writer.startWriting() else { throw writer.error ?? Recorder.fail("无法创建视频文件") }

     let stream = SCStream(filter: SCContentFilter(desktopIndependentWindow: target), configuration: config, delegate: self)
     try stream.addStreamOutput(self, type: .screen, sampleHandlerQueue: self.queue)
     try stream.addStreamOutput(self, type: .audio, sampleHandlerQueue: self.queue)
     self.writer = writer; self.video = video; self.audio = audio; self.url = url; self.sessionStarted = false
     self.stream = stream
     stream.startCapture { error in
      DispatchQueue.main.async {
       if let error { self.reset(); try? FileManager.default.removeItem(at: url); completion(error); return }
       self.startedAt = Date(); completion(nil)
      }
     }
    } catch { completion(error) }
   }
  }
 }

 func stop(completion: @escaping (URL?, Error?) -> Void) {
  guard let stream else { completion(nil, nil); return }
  stream.stopCapture { _ in self.finish(completion) }
 }

 private func finish(_ completion: @escaping (URL?, Error?) -> Void) {
  queue.async {
   guard let writer = self.writer else { DispatchQueue.main.async { completion(nil, nil) }; return }
   let url = self.url, started = self.sessionStarted
   self.video?.markAsFinished(); self.audio?.markAsFinished()
   if !started { writer.cancelWriting(); if let url { try? FileManager.default.removeItem(at: url) }; DispatchQueue.main.async { self.reset(); completion(nil, Recorder.fail("没有录到画面")) }; return }
   writer.finishWriting { DispatchQueue.main.async { let e = writer.error; self.reset(); completion(e == nil ? url : nil, e) } }
  }
 }

 private func reset() { stream = nil; writer = nil; video = nil; audio = nil; startedAt = nil }

 func stream(_ stream: SCStream, didOutputSampleBuffer buffer: CMSampleBuffer, of type: SCStreamOutputType) {
  guard buffer.isValid, let writer, writer.status == .writing else { return }
  switch type {
  case .screen:
   // Only complete frames carry pixels; idle frames mean "nothing changed".
   guard let info = CMSampleBufferGetSampleAttachmentsArray(buffer, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]],
         let raw = info.first?[.status] as? Int, SCFrameStatus(rawValue: raw) == .complete else { return }
   if !sessionStarted { writer.startSession(atSourceTime: buffer.presentationTimeStamp); sessionStarted = true }
   if video?.isReadyForMoreMediaData == true { video?.append(buffer) }
  case .audio:
   if sessionStarted, audio?.isReadyForMoreMediaData == true { audio?.append(buffer) }
  default: break
  }
 }

 func stream(_ stream: SCStream, didStopWithError error: Error) {
  finish { _, _ in }
  DispatchQueue.main.async { self.onStopped?(error) }
 }

 static func fail(_ message: String) -> NSError { NSError(domain: "Writer.Recorder", code: 1, userInfo: [NSLocalizedDescriptionKey: message]) }
}

// A small floating control shown while recording. It is its own window, so it never
// appears in the recording of the Writer window.
final class RecordingHUD: NSPanel {
 private let time = NSTextField(labelWithString: "00:00")
 private var timer: Timer?
 var onStop: (() -> Void)?

 init() {
  super.init(contentRect: NSRect(x: 0, y: 0, width: 168, height: 38), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
  isFloatingPanel = true; level = .floating; hasShadow = true; backgroundColor = .clear; isOpaque = false
  collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
  let fx = NSVisualEffectView(frame: contentRect(forFrameRect: frame))
  fx.material = .hudWindow; fx.state = .active; fx.blendingMode = .behindWindow
  fx.wantsLayer = true; fx.layer?.cornerRadius = 19; fx.layer?.masksToBounds = true
  let dot = NSView(frame: NSRect(x: 14, y: 14, width: 10, height: 10))
  dot.wantsLayer = true; dot.layer?.backgroundColor = NSColor.systemRed.cgColor; dot.layer?.cornerRadius = 5
  let pulse = CABasicAnimation(keyPath: "opacity"); pulse.fromValue = 1; pulse.toValue = 0.25; pulse.duration = 0.8; pulse.autoreverses = true; pulse.repeatCount = .infinity
  dot.layer?.add(pulse, forKey: "pulse")
  time.frame = NSRect(x: 32, y: 10, width: 56, height: 18)
  time.font = .monospacedDigitSystemFont(ofSize: 13, weight: .medium); time.textColor = .labelColor
  let stop = NSButton(title: "停止", target: nil, action: nil)
  stop.bezelStyle = .rounded; stop.controlSize = .small; stop.frame = NSRect(x: 96, y: 7, width: 62, height: 24)
  stop.target = self; stop.action = #selector(stopPressed)
  fx.addSubview(dot); fx.addSubview(time); fx.addSubview(stop)
  contentView = fx
 }

 func show(near window: NSWindow, since start: Date) {
  let f = window.frame
  setFrameOrigin(NSPoint(x: f.maxX - frame.width - 16, y: f.maxY - frame.height - 34))
  orderFrontRegardless()
  timer?.invalidate()
  timer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in
   let s = Int(Date().timeIntervalSince(start)); self?.time.stringValue = String(format: "%02d:%02d", s / 60, s % 60)
  }
 }
 func hide() { timer?.invalidate(); timer = nil; orderOut(nil); time.stringValue = "00:00" }
 @objc private func stopPressed() { onStop?() }
 override var canBecomeKey: Bool { false }
}
