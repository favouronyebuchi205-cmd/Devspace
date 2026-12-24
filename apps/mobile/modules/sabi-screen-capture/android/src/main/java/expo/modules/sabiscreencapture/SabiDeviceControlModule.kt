package expo.modules.sabiscreencapture

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.IntentFilter
import android.os.Build
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.provider.Settings
import android.provider.ContactsContract
import android.service.notification.NotificationListenerService
import android.text.TextUtils
import org.json.JSONArray
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class SabiDeviceControlModule : Module() {
  companion object {
    private const val CONTACT_PICK_REQUEST = 7301
  }

  private var pendingContactPromise: Promise? = null
  private var notificationReceiver: BroadcastReceiver? = null
  override fun definition() = ModuleDefinition {
    Name("SabiDeviceControl")
    Events("onMessageNotificationsUpdated", "onBackgroundVoiceCommandAvailable", "onBackgroundVoiceState")

    OnCreate {
      val context = appContext.reactContext
      if (context != null) {
        val receiver = object : BroadcastReceiver() {
          override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
              SabiNotificationListenerService.ACTION_UPDATED ->
                this@SabiDeviceControlModule.sendEvent("onMessageNotificationsUpdated")
              SabiBackgroundVoiceService.ACTION_COMMAND ->
                this@SabiDeviceControlModule.sendEvent("onBackgroundVoiceCommandAvailable")
              SabiBackgroundVoiceService.ACTION_STATE ->
                this@SabiDeviceControlModule.sendEvent(
                  "onBackgroundVoiceState",
                  mapOf(
                    "state" to (intent.getStringExtra(SabiBackgroundVoiceService.EXTRA_STATE) ?: "unknown"),
                    "detail" to (intent.getStringExtra(SabiBackgroundVoiceService.EXTRA_DETAIL) ?: "")
                  )
                )
            }
          }
        }
        notificationReceiver = receiver
        val filter = IntentFilter().apply {
          addAction(SabiNotificationListenerService.ACTION_UPDATED)
          addAction(SabiBackgroundVoiceService.ACTION_COMMAND)
          addAction(SabiBackgroundVoiceService.ACTION_STATE)
        }
        if (Build.VERSION.SDK_INT >= 33) {
          context.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
          context.registerReceiver(receiver, filter)
        }
      }
    }

    Function("isBackgroundVoiceActive") { SabiBackgroundVoiceService.serviceActive }

    Function("consumePendingBackgroundVoiceCommand") {
      val context = appContext.reactContext ?: return@Function null
      val preferences = context.getSharedPreferences(SabiBackgroundVoiceService.PENDING_COMMAND_PREFS, Context.MODE_PRIVATE)
      synchronized(preferences) {
        val now = System.currentTimeMillis()
        val raw = preferences.getString(SabiBackgroundVoiceService.PENDING_COMMAND_QUEUE_KEY, "[]") ?: "[]"
        val queue = try { JSONArray(raw) } catch (_: Exception) { JSONArray() }
        val remaining = JSONArray()
        var nextCommand: String? = null
        for (index in 0 until queue.length()) {
          val item = queue.optJSONObject(index) ?: continue
          val command = item.optString("command").trim()
          val capturedAt = item.optLong("capturedAt", 0L)
          if (command.isBlank() || capturedAt <= 0L || now - capturedAt > 600_000L) continue
          if (nextCommand == null) nextCommand = command else remaining.put(item)
        }
        val legacyCommand = preferences.getString(SabiBackgroundVoiceService.PENDING_COMMAND_KEY, null)
        val legacyTime = preferences.getLong(SabiBackgroundVoiceService.PENDING_COMMAND_TIME_KEY, 0L)
        if (nextCommand == null && !legacyCommand.isNullOrBlank() && legacyTime > 0L && now - legacyTime <= 600_000L) {
          nextCommand = legacyCommand
        }
        preferences.edit()
          .putString(SabiBackgroundVoiceService.PENDING_COMMAND_QUEUE_KEY, remaining.toString())
          .remove(SabiBackgroundVoiceService.PENDING_COMMAND_KEY)
          .remove(SabiBackgroundVoiceService.PENDING_COMMAND_TIME_KEY)
          .commit()
        if (remaining.length() > 0) {
          context.sendBroadcast(Intent(SabiBackgroundVoiceService.ACTION_COMMAND).setPackage(context.packageName))
        }
        nextCommand
      }
    }

    AsyncFunction("startBackgroundVoice") { speechLanguageTag: String, outputLanguageTag: String ->
      val context = appContext.reactContext ?: throw Exception("App context is unavailable.")
      if (Build.VERSION.SDK_INT >= 23 &&
        context.checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != android.content.pm.PackageManager.PERMISSION_GRANTED
      ) {
        throw Exception("Grant microphone permission in SABI AI before enabling background voice.")
      }
      val supportedTag = Regex("^(en|ha|yo|ig)(-[A-Za-z]{2})?$")
      val safeSpeechLanguage = if (speechLanguageTag.matches(supportedTag)) speechLanguageTag else "en-US"
      val safeOutputLanguage = if (outputLanguageTag.matches(supportedTag)) outputLanguageTag else safeSpeechLanguage
      val intent = Intent(context, SabiBackgroundVoiceService::class.java)
        .setAction(SabiBackgroundVoiceService.ACTION_START)
        .putExtra(SabiBackgroundVoiceService.EXTRA_LANGUAGE, safeSpeechLanguage)
        .putExtra(SabiBackgroundVoiceService.EXTRA_TTS_LANGUAGE, safeOutputLanguage)
      if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent) else context.startService(intent)
      true
    }

    AsyncFunction("stopBackgroundVoice") {
      val context = appContext.reactContext ?: throw Exception("App context is unavailable.")
      context.startService(Intent(context, SabiBackgroundVoiceService::class.java).setAction(SabiBackgroundVoiceService.ACTION_STOP))
      true
    }

    AsyncFunction("resumeBackgroundVoice") {
      val context = appContext.reactContext ?: throw Exception("App context is unavailable.")
      if (!SabiBackgroundVoiceService.serviceActive) throw Exception("Background voice service is not active. Enable background wake again.")
      val intent = Intent(context, SabiBackgroundVoiceService::class.java).setAction(SabiBackgroundVoiceService.ACTION_RESUME)
      if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent) else context.startService(intent)
      true
    }

    AsyncFunction("speakBackgroundVoice") { text: String, languageTag: String ->
      if (text.isBlank() || text.length > 2500) throw Exception("Speech text is empty or too long.")
      val context = appContext.reactContext ?: throw Exception("App context is unavailable.")
      if (!SabiBackgroundVoiceService.serviceActive) throw Exception("Background voice service is not active. Re-enable background wake before speaking.")
      val intent = Intent(context, SabiBackgroundVoiceService::class.java)
        .setAction(SabiBackgroundVoiceService.ACTION_SPEAK)
        .putExtra(SabiBackgroundVoiceService.EXTRA_SPEAK_TEXT, text)
        .putExtra(SabiBackgroundVoiceService.EXTRA_LANGUAGE, if (languageTag.matches(Regex("^(en|ha|yo|ig)(-[A-Za-z]{2})?$"))) languageTag else "en-US")
      if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent) else context.startService(intent)
      true
    }

    AsyncFunction("openAccessibilitySettings") {
      val context = appContext.reactContext ?: throw Exception("App context is unavailable.")
      val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
      true
    }

    Function("isAccessibilityEnabled") {
      val context = appContext.reactContext ?: return@Function false
      val expected = ComponentName(context, SabiAccessibilityService::class.java).flattenToString()
      val enabled = Settings.Secure.getInt(context.contentResolver, Settings.Secure.ACCESSIBILITY_ENABLED, 0) == 1
      if (!enabled) return@Function false
      val services = Settings.Secure.getString(
        context.contentResolver,
        Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
      ) ?: return@Function false
      TextUtils.SimpleStringSplitter(':').run {
        setString(services)
        var found = false
        while (hasNext()) {
          if (next().equals(expected, ignoreCase = true)) found = true
        }
        found
      }
    }

    AsyncFunction("performGlobalAction") { action: String ->
      val service = SabiAccessibilityService.active ?: throw Exception("Enable SABI AI Accessibility in Android Settings first.")
      service.performSabiGlobalAction(action)
    }

    AsyncFunction("tap") { x: Double, y: Double, promise: Promise ->
      val service = SabiAccessibilityService.active
      if (service == null) {
        promise.reject("E_ACCESSIBILITY_DISABLED", "Enable SABI AI Accessibility in Android Settings first.", null)
      } else if (x < 0 || y < 0 || x > 100000 || y > 100000) {
        promise.reject("E_INVALID_COORDINATES", "Tap coordinates are outside the allowed range.", null)
      } else {
        service.tapScreen(x.toFloat(), y.toFloat()) { completed -> promise.resolve(completed) }
      }
    }.runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)

    AsyncFunction("typeText") { value: String ->
      val service = SabiAccessibilityService.active ?: throw Exception("Enable SABI AI Accessibility in Android Settings first.")
      service.typeIntoFocusedField(value)
    }

    AsyncFunction("openApp") { packageName: String ->
      if (!packageName.matches(Regex("^[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z][A-Za-z0-9_]*)+$"))) {
        throw Exception("Enter a valid Android package name.")
      }
      val context = appContext.reactContext ?: throw Exception("App context is unavailable.")
      val launchIntent = context.packageManager.getLaunchIntentForPackage(packageName)
        ?: throw Exception("No launchable app was found for that package name.")
      launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(launchIntent)
      true
    }

    AsyncFunction("pickContact") { promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("E_NO_ACTIVITY", "Open SABI AI before selecting a contact.", null)
      } else if (pendingContactPromise != null) {
        promise.reject("E_PICKER_PENDING", "A contact picker is already open.", null)
      } else {
        pendingContactPromise = promise
        val intent = Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI)
        activity.startActivityForResult(intent, CONTACT_PICK_REQUEST)
      }
    }.runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)

    OnActivityResult { activity, payload ->
      if (payload.requestCode != CONTACT_PICK_REQUEST) return@OnActivityResult
      val promise = pendingContactPromise
      pendingContactPromise = null
      if (payload.resultCode != Activity.RESULT_OK || payload.data?.data == null) {
        promise?.resolve(null)
        return@OnActivityResult
      }
      val uri = payload.data?.data
      val columns = arrayOf(
        ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
        ContactsContract.CommonDataKinds.Phone.NUMBER
      )
      val cursor = uri?.let { activity.contentResolver.query(it, columns, null, null, null) }
      if (cursor == null) {
        promise?.resolve(null)
        return@OnActivityResult
      }
      cursor.use {
        if (!it.moveToFirst()) {
          promise?.resolve(null)
          return@OnActivityResult
        }
        val nameIndex = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
        val numberIndex = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
        val name = if (nameIndex >= 0) it.getString(nameIndex) else ""
        val number = if (numberIndex >= 0) it.getString(numberIndex) else ""
        promise?.resolve(mapOf("name" to name, "phone" to number))
      }
    }


    AsyncFunction("openNotificationAccessSettings") {
      val context = appContext.reactContext ?: throw Exception("App context is unavailable.")
      context.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      true
    }

    Function("setMessagingEnabled") { enabled: Boolean ->
      val context = appContext.reactContext ?: return@Function false
      context.getSharedPreferences("sabi-control-centre", Context.MODE_PRIVATE)
        .edit().putBoolean("messaging_enabled", enabled).apply()
      if (!enabled) SabiNotificationListenerService.clearCache()
      true
    }

    Function("isNotificationAccessEnabled") {
      val context = appContext.reactContext ?: return@Function false
      val expected = ComponentName(context, SabiNotificationListenerService::class.java).flattenToString()
      val enabled = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners") ?: return@Function false
      enabled.split(":").any { it.equals(expected, ignoreCase = true) }
    }

    Function("getRecentMessageNotifications") {
      SabiNotificationListenerService.snapshot().map { item ->
        mapOf(
          "key" to item.key,
          "packageName" to item.packageName,
          "title" to item.title,
          "text" to item.text,
          "postedAt" to item.postedAt,
          "canReply" to (item.key in SabiNotificationListenerService.replyableKeys())
        )
      }
    }

    AsyncFunction("replyToNotification") { key: String, text: String ->
      if (text.isBlank() || text.length > 4000) throw Exception("Reply text is empty or too long.")
      SabiNotificationListenerService.sendReply(key, text)
    }

    OnDestroy {
      pendingContactPromise?.reject("E_MODULE_DESTROYED", "Contact picker was closed.", null)
      pendingContactPromise = null
      val context = appContext.reactContext
      notificationReceiver?.let { receiver ->
        try { context?.unregisterReceiver(receiver) } catch (_: Exception) { }
      }
      notificationReceiver = null
    }
  }
}
