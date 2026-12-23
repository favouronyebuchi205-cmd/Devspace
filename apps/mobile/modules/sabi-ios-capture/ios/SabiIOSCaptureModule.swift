import ExpoModulesCore
import ReplayKit
import Vision
import CoreMedia
import ImageIO

public final class SabiIOSCaptureModule: Module {
  private let lock = NSLock()
  private var isCapturing = false
  private var lastOCRAt: TimeInterval = 0

  public func definition() -> ModuleDefinition {
    Name("SabiIOSCapture")
    Events("onScreenText", "onCaptureState")

    View(SabiBroadcastPickerView.self) {
      Prop("preferredExtension") { (view, extensionId: String) in
        view.preferredExtension = extensionId
      }
    }

    Function("setBroadcastEnabled") { enabled: Bool in
      guard let defaults = UserDefaults(suiteName: "group.ai.sabi.assistant") else { return false }
      defaults.set(enabled, forKey: "sabi.broadcast.allowed")
      if !enabled { defaults.set("", forKey: "sabi.broadcast.latestText") }
      defaults.synchronize()
      return true
    }

    Function("getBroadcastStatus") {
      let defaults = UserDefaults(suiteName: "group.ai.sabi.assistant")
      return [
        "active": defaults?.bool(forKey: "sabi.broadcast.active") ?? false,
        "text": defaults?.string(forKey: "sabi.broadcast.latestText") ?? "",
        "updatedAt": defaults?.double(forKey: "sabi.broadcast.updatedAt") ?? 0,
        "lastError": defaults?.string(forKey: "sabi.broadcast.lastError") ?? ""
      ] as [String: Any]
    }

    AsyncFunction("start") { (promise: Promise) in
      let recorder = RPScreenRecorder.shared()
      guard recorder.isAvailable else {
        promise.reject("E_REPLAYKIT_UNAVAILABLE", "ReplayKit screen capture is not available on this device.", nil)
        return
      }

      self.lock.lock()
      let alreadyCapturing = self.isCapturing
      self.lock.unlock()
      if alreadyCapturing {
        promise.resolve(true)
        return
      }

      recorder.isMicrophoneEnabled = false
      recorder.startCapture(handler: { [weak self] sampleBuffer, sampleType, error in
        guard let self = self else { return }
        if let error = error {
          self.sendEvent("onCaptureState", ["state": "error", "message": error.localizedDescription])
          return
        }
        guard sampleType == .video else { return }

        let now = Date().timeIntervalSince1970
        self.lock.lock()
        let shouldProcess = now - self.lastOCRAt >= 1.2
        if shouldProcess { self.lastOCRAt = now }
        self.lock.unlock()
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
          if !text.isEmpty {
            self.sendEvent("onScreenText", [
              "text": String(text.prefix(12000)),
              "capturedAt": Int64(now * 1000)
            ])
          }
        } catch {
          self.sendEvent("onCaptureState", ["state": "error", "message": error.localizedDescription])
        }
      }, completionHandler: { error in
        if let error = error {
          promise.reject("E_REPLAYKIT_START", error.localizedDescription, error)
          return
        }
        self.lock.lock()
        self.isCapturing = true
        self.lock.unlock()
        self.sendEvent("onCaptureState", ["state": "active"])
        promise.resolve(true)
      })
    }

    AsyncFunction("stop") { (promise: Promise) in
      let recorder = RPScreenRecorder.shared()
      self.lock.lock()
      let wasCapturing = self.isCapturing
      self.isCapturing = false
      self.lock.unlock()
      guard wasCapturing else {
        promise.resolve(true)
        return
      }
      recorder.stopCapture { error in
        if let error = error {
          promise.reject("E_REPLAYKIT_STOP", error.localizedDescription, error)
          return
        }
        self.sendEvent("onCaptureState", ["state": "stopped"])
        promise.resolve(true)
      }
    }

    Function("isAvailable") {
      RPScreenRecorder.shared().isAvailable
    }

    OnDestroy {
      if RPScreenRecorder.shared().isRecording {
        RPScreenRecorder.shared().stopCapture { _ in }
      }
    }
  }
}
