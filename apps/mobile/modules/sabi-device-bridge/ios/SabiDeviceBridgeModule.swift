import ExpoModulesCore
import UIKit

public class SabiDeviceBridgeModule: Module {
  private let appShortcuts: [(id: String, label: String, scheme: String)] = [
    ("whatsapp", "WhatsApp", "whatsapp"),
    ("youtube", "YouTube", "youtube"),
    ("instagram", "Instagram", "instagram"),
    ("telegram", "Telegram", "tg"),
    ("google-maps", "Google Maps", "comgooglemaps"),
    ("chrome", "Chrome", "googlechrome")
  ]

  public func definition() -> ModuleDefinition {
    Name("SabiDeviceBridge")

    AsyncFunction("isAssistantRoleHeld") {
      return false
    }

    AsyncFunction("requestAssistantRole") {
      throw NSError(domain: "SabiDeviceBridge", code: 20, userInfo: [NSLocalizedDescriptionKey: "iOS does not allow third-party apps to replace Siri as the system voice assistant. Use Siri Shortcuts or App Intents instead."])
    }

    AsyncFunction("getLaunchableApps") {
      return self.appShortcuts.compactMap { app in
        guard let url = URL(string: "\(app.scheme)://"),
              UIApplication.shared.canOpenURL(url) else { return nil }
        return ["packageName": app.id, "label": app.label]
      }
    }

    AsyncFunction("openApp") { (appId: String) in
      guard let app = self.appShortcuts.first(where: { $0.id == appId }),
            let url = URL(string: "\(app.scheme)://") else {
        throw NSError(domain: "SabiDeviceBridge", code: 5, userInfo: [NSLocalizedDescriptionKey: "This app shortcut is not supported on iOS."])
      }
      guard UIApplication.shared.canOpenURL(url) else {
        throw NSError(domain: "SabiDeviceBridge", code: 6, userInfo: [NSLocalizedDescriptionKey: "The app is not installed or its URL scheme is unavailable."])
      }
      let opened = await UIApplication.shared.open(url)
      if !opened {
        throw NSError(domain: "SabiDeviceBridge", code: 7, userInfo: [NSLocalizedDescriptionKey: "iOS could not open this app."])
      }
    }

    AsyncFunction("openSettings") { (destination: String) in
      guard destination == "app_details" else {
        throw NSError(domain: "SabiDeviceBridge", code: 1, userInfo: [NSLocalizedDescriptionKey: "iOS only supports opening SABI's app settings from this action."])
      }
      guard let url = URL(string: UIApplication.openSettingsURLString) else {
        throw NSError(domain: "SabiDeviceBridge", code: 2, userInfo: [NSLocalizedDescriptionKey: "Settings URL is unavailable."])
      }
      await UIApplication.shared.open(url)
    }

    AsyncFunction("openDialer") { (phoneNumber: String) in
      let allowed = CharacterSet(charactersIn: "+0123456789 ()-")
      guard !phoneNumber.isEmpty, phoneNumber.count <= 24, phoneNumber.unicodeScalars.allSatisfy({ allowed.contains($0) }) else {
        throw NSError(domain: "SabiDeviceBridge", code: 3, userInfo: [NSLocalizedDescriptionKey: "Invalid phone number."])
      }
      let digits = phoneNumber.filter { $0.isNumber || $0 == "+" }
      guard let url = URL(string: "tel://\(digits)") else {
        throw NSError(domain: "SabiDeviceBridge", code: 4, userInfo: [NSLocalizedDescriptionKey: "Dialer URL is invalid."])
      }
      await UIApplication.shared.open(url)
    }
  }
}
