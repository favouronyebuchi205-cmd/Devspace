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
struct SabiAssistantShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: SabiOpenAssistantIntent(),
      phrases: [
        "Open assistant in \(.applicationName)",
        "Start \(.applicationName)"
        "Start a voice conversation in \\(.applicationName)"
      ],
      shortTitle: "Open assistant",
      systemImageName: "sparkles"
    )
  }
}

public final class SabiIOSAssistantModule: Module {
  private var interruptionObserver: NSObjectProtocol?
  private var routeObserver: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("SabiIOSAssistant")
    Events("onAudioInterruption", "onAudioRouteChange")

    OnCreate {
      interruptionObserver = NotificationCenter.default.addObserver(
        forName: AVAudioSession.interruptionNotification, object: AVAudioSession.sharedInstance(), queue: .main
      ) { [weak self] notification in
        let raw = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
        let type = raw == AVAudioSession.InterruptionType.began.rawValue ? "began" : "ended"
        self?.sendEvent("onAudioInterruption", ["type": type])
      }
      routeObserver = NotificationCenter.default.addObserver(
        forName: AVAudioSession.routeChangeNotification, object: AVAudioSession.sharedInstance(), queue: .main
      ) { [weak self] notification in
        let raw = notification.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt
        self?.sendEvent("onAudioRouteChange", ["reason": raw ?? 0])
      }
    }

    OnDestroy {
      if let observer = interruptionObserver { NotificationCenter.default.removeObserver(observer) }
      if let observer = routeObserver { NotificationCenter.default.removeObserver(observer) }
      interruptionObserver = nil
      routeObserver = nil
    }

    Function("isAppIntentsAvailable") {
      if #available(iOS 16.0, *) { return true }
      return false
    }

    Function("getSuggestedPhrases") {
      return [
        "Open assistant in SABI AI",
        "Start SABI AI",
        "Start a voice conversation in SABI AI"
        "Start a voice conversation in SABI AI"
      ]
    }

  }
}
