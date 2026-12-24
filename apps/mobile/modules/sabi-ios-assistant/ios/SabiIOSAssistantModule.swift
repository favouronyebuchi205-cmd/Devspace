import ExpoModulesCore
import AppIntents
import AVFAudio

@available(iOS 16.0, *)
struct SabiOpenAssistantIntent: AppIntent {
  static var title: LocalizedStringResource = "Open SABI AI"
  static var description = IntentDescription("Open the SABI AI assistant.")
  static var openAppWhenRun: Bool = true

  func perform() async throws -> some IntentResult {
    return .result()
  }
}

@available(iOS 16.0, *)
struct SabiStartVoiceIntent: AppIntent {
  static var title: LocalizedStringResource = "Start a voice conversation"
  static var description = IntentDescription("Open SABI AI and request a foreground voice conversation.")
  static var openAppWhenRun: Bool = true

  func perform() async throws -> some IntentResult {
    guard let url = URL(string: "sabi://voice") else { return .result() }
    return .result(opensIntent: OpenURLIntent(url))
  }
}

@available(iOS 16.0, *)
struct SabiAssistantShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    [
      AppShortcut(
        intent: SabiOpenAssistantIntent(),
        phrases: ["Open assistant in \\(.applicationName)", "Start \\(.applicationName)"],
        shortTitle: "Open assistant",
        systemImageName: "sparkles"
      ),
      AppShortcut(
        intent: SabiStartVoiceIntent(),
        phrases: ["Start a voice conversation in \\(.applicationName)", "Talk to \\(.applicationName)"],
        shortTitle: "Start voice",
        systemImageName: "mic"
      )
    ]
  }
}

public final class SabiIOSAssistantModule: Module {
  private var interruptionObserver: NSObjectProtocol?
  private var routeObserver: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("SabiIOSAssistant")
    Events("onAudioInterruption", "onAudioRouteChange")

    OnCreate {
      self.interruptionObserver = NotificationCenter.default.addObserver(
        forName: AVAudioSession.interruptionNotification, object: AVAudioSession.sharedInstance(), queue: .main
      ) { [weak self] notification in
        let raw = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
        let type = raw == AVAudioSession.InterruptionType.began.rawValue ? "began" : "ended"
        self?.sendEvent("onAudioInterruption", ["type": type])
      }
      self.routeObserver = NotificationCenter.default.addObserver(
        forName: AVAudioSession.routeChangeNotification, object: AVAudioSession.sharedInstance(), queue: .main
      ) { [weak self] notification in
        let raw = notification.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt
        self?.sendEvent("onAudioRouteChange", ["reason": Int(raw ?? 0)])
      }
    }

    OnDestroy {
      if let observer = self.interruptionObserver { NotificationCenter.default.removeObserver(observer) }
      if let observer = self.routeObserver { NotificationCenter.default.removeObserver(observer) }
      self.interruptionObserver = nil
      self.routeObserver = nil
    }

    Function("isAppIntentsAvailable") {
      if #available(iOS 16.0, *) { return true }
      return false
    }

    Function("getSuggestedPhrases") {
      return [
        "Open assistant in SABI AI",
        "Start SABI AI",
        "Start a voice conversation in SABI AI",
        "Talk to SABI AI"
      ]
    }
  }
}
