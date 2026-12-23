import ExpoModulesCore
import AppIntents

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
        "Start \\(.applicationName)",
        "Talk to \\(.applicationName)",
        "Ask \\(.applicationName)"
      ],
      shortTitle: "Open assistant",
      systemImageName: "sparkles"
    )
  }
}

public final class SabiIOSAssistantModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SabiIOSAssistant")

    Function("isAppIntentsAvailable") {
      if #available(iOS 16.0, *) { return true }
      return false
    }

    Function("getSuggestedPhrases") {
      return [
        "Open assistant in SABI AI",
        "Start SABI AI",
        "Talk to SABI AI",
        "Ask SABI AI"
      ]
    }

  }
}
