import ExpoModulesCore
import UIKit

public class SabiDeviceBridgeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SabiDeviceBridge")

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
