import ExpoModulesCore
import UIKit

public class SabiDeviceBridgeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SabiDeviceBridge")

    AsyncFunction("getLaunchableApps") {
      return [
        ["packageName": "com.whatsapp", "label": "WhatsApp"],
        ["packageName": "com.google.android.youtube", "label": "YouTube"],
        ["packageName": "com.instagram.android", "label": "Instagram"],
        ["packageName": "org.telegram.messenger", "label": "Telegram"],
        ["packageName": "com.google.android.apps.maps", "label": "Google Maps"],
        ["packageName": "com.android.chrome", "label": "Chrome"]
      ]
    }

    AsyncFunction("openApp") { (packageName: String) in
      let schemes: [String: String] = [
        "com.whatsapp": "whatsapp://",
        "com.google.android.youtube": "youtube://",
        "com.instagram.android": "instagram://",
        "org.telegram.messenger": "tg://",
        "com.google.android.apps.maps": "comgooglemaps://",
        "com.android.chrome": "googlechrome://"
      ]
      guard let scheme = schemes[packageName], let url = URL(string: scheme) else {
        throw NSError(domain: "SabiDeviceBridge", code: 5, userInfo: [NSLocalizedDescriptionKey: "This app shortcut is not supported on iOS."])
      }
      let opened = await UIApplication.shared.open(url)
      if !opened {
        throw NSError(domain: "SabiDeviceBridge", code: 6, userInfo: [NSLocalizedDescriptionKey: "The app may not be installed or its URL scheme is unavailable."])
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
