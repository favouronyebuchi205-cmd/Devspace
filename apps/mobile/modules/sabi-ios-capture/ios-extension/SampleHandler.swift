import ReplayKit
import Vision
import CoreMedia
import ImageIO

final class SampleHandler: RPBroadcastSampleHandler {
  private let appGroup = "group.ai.sabi.assistant"
  private let lock = NSLock()
  private var lastOCRAt: TimeInterval = 0
  private var stoppedForRevocation = false

  override func broadcastStarted(withSetupInfo setupInfo: [String : NSObject]?) {
    let defaults = UserDefaults(suiteName: appGroup)
    guard defaults?.bool(forKey: "sabi.broadcast.allowed") == true else {
      finishBroadcastWithError(NSError(domain: "SABI.ScreenShare", code: 1, userInfo: [NSLocalizedDescriptionKey: "Screen sharing permission is disabled in SABI AI."]))
      return
    }
    defaults?.set(true, forKey: "sabi.broadcast.active")
    defaults?.set("", forKey: "sabi.broadcast.latestText")
    defaults?.set("", forKey: "sabi.broadcast.lastError")
    defaults?.set(Date().timeIntervalSince1970, forKey: "sabi.broadcast.startedAt")
    defaults?.synchronize()
  }

  override func processSampleBuffer(_ sampleBuffer: CMSampleBuffer, with sampleBufferType: RPSampleBufferType) {
    guard sampleBufferType == .video else { return }
    let defaults = UserDefaults(suiteName: appGroup)
    guard defaults?.bool(forKey: "sabi.broadcast.allowed") == true else {
      if !stoppedForRevocation {
        stoppedForRevocation = true
        finishBroadcastWithError(NSError(domain: "SABI.ScreenShare", code: 2, userInfo: [NSLocalizedDescriptionKey: "Screen sharing permission was revoked in SABI AI."]))
      }
      return
    }
    let now = Date().timeIntervalSince1970
    lock.lock()
    let shouldProcess = now - lastOCRAt >= 1.5
    if shouldProcess { lastOCRAt = now }
    lock.unlock()
    guard shouldProcess else { return }

    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = false
    let handler = VNImageRequestHandler(cmSampleBuffer: sampleBuffer, orientation: .up, options: [:])
    do {
      try handler.perform([request])
      let text = (request.results ?? [])
        .compactMap { $0.topCandidates(1).first?.string }
        .joined(separator: "\n")
        .trimmingCharacters(in: .whitespacesAndNewlines)
      guard !text.isEmpty else { return }
      defaults?.set(String(text.prefix(12000)), forKey: "sabi.broadcast.latestText")
      defaults?.set(now, forKey: "sabi.broadcast.updatedAt")
      defaults?.synchronize()
    } catch {
      UserDefaults(suiteName: appGroup)?.set(error.localizedDescription, forKey: "sabi.broadcast.lastError")
    }
  }

  override func broadcastFinished() {
    let defaults = UserDefaults(suiteName: appGroup)
    defaults?.set(false, forKey: "sabi.broadcast.active")
    defaults?.set("", forKey: "sabi.broadcast.latestText")
    defaults?.synchronize()
  }
}
