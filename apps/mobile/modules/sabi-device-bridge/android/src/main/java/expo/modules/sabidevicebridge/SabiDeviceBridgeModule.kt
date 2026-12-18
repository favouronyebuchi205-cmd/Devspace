package expo.modules.sabidevicebridge

import android.content.Intent
import android.net.Uri
import android.provider.Settings
import android.app.role.RoleManager
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class SabiDeviceBridgeModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SabiDeviceBridge")

    AsyncFunction("getLaunchableApps") {
      val context = appContext.reactContext ?: throw Exception("Android context is unavailable")
      val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
      context.packageManager.queryIntentActivities(intent, 0)
        .filter { it.activityInfo.packageName != context.packageName }
        .distinctBy { it.activityInfo.packageName }
        .map { mapOf("packageName" to it.activityInfo.packageName, "label" to it.loadLabel(context.packageManager).toString()) }
        .sortedBy { (it["label"] as String).lowercase() }
    }

    AsyncFunction("openApp") { packageName: String ->
      if (!packageName.matches(Regex("^[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)+$"))) {
        throw Exception("Invalid app identifier")
      }
      val context = appContext.reactContext ?: throw Exception("Android context is unavailable")
      val launchIntent = context.packageManager.getLaunchIntentForPackage(packageName)
        ?: throw Exception("That app is not installed or cannot be opened.")
      launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(launchIntent)
    }

    AsyncFunction("openSettings") { destination: String ->
      val context = appContext.reactContext ?: throw Exception("Android context is unavailable")
      val intent = when (destination) {
        "general" -> Intent(Settings.ACTION_SETTINGS)
        "wifi" -> Intent(Settings.ACTION_WIFI_SETTINGS)
        "bluetooth" -> Intent(Settings.ACTION_BLUETOOTH_SETTINGS)
        "display" -> Intent(Settings.ACTION_DISPLAY_SETTINGS)
        "sound" -> Intent(Settings.ACTION_SOUND_SETTINGS)
        "notifications" -> Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
        "app_details" -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + context.packageName))
        else -> throw Exception("Unsupported settings destination")
      }
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
    }

    AsyncFunction("isAssistantRoleHeld") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return@AsyncFunction false
      val context = appContext.reactContext ?: return@AsyncFunction false
      val manager = context.getSystemService(RoleManager::class.java) ?: return@AsyncFunction false
      manager.isRoleAvailable(RoleManager.ROLE_ASSISTANT) && manager.isRoleHeld(RoleManager.ROLE_ASSISTANT)
    }

    AsyncFunction("requestAssistantRole") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return@AsyncFunction false
      val context = appContext.reactContext ?: throw Exception("Android context is unavailable")
      val manager = context.getSystemService(RoleManager::class.java) ?: return@AsyncFunction false
      if (!manager.isRoleAvailable(RoleManager.ROLE_ASSISTANT)) return@AsyncFunction false
      val intent = manager.createRequestRoleIntent(RoleManager.ROLE_ASSISTANT)
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
      true
    }

    AsyncFunction("openDialer") { phoneNumber: String ->
      if (!phoneNumber.matches(Regex("^\\+?[0-9][0-9 ()-]{2,22}$"))) {
        throw Exception("Invalid phone number")
      }
      val context = appContext.reactContext ?: throw Exception("Android context is unavailable")
      val intent = Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", phoneNumber, null))
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
    }
  }
}
