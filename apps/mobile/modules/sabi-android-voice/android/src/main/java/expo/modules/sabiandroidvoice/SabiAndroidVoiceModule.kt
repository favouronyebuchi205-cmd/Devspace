package expo.modules.sabiandroidvoice

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class SabiAndroidVoiceModule : Module() {
  private var receiver: BroadcastReceiver? = null

  override fun definition() = ModuleDefinition {
    Name("SabiAndroidVoice")
    Events("onWakePhrase", "onVoiceServiceState", "onVoiceCommand")

    OnCreate {
      val context = appContext.reactContext ?: return@OnCreate
      val filter = IntentFilter().apply {
        addAction(SabiVoiceWakeService.ACTION_WAKE_DETECTED)
        addAction(SabiVoiceWakeService.ACTION_STATE)
        addAction(SabiVoiceWakeService.ACTION_COMMAND_CAPTURED)
      }
      receiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
          if (intent == null) return
          when (intent.action) {
            SabiVoiceWakeService.ACTION_WAKE_DETECTED -> sendEvent(
              "onWakePhrase",
              mapOf("phrase" to "Hey SABI AI", "detectedAt" to System.currentTimeMillis())
            )
            SabiVoiceWakeService.ACTION_STATE -> sendEvent(
              "onVoiceServiceState",
              mapOf("state" to (intent.getStringExtra(SabiVoiceWakeService.EXTRA_STATE) ?: "unknown"))
            )
            SabiVoiceWakeService.ACTION_COMMAND_CAPTURED -> sendEvent(
              "onVoiceCommand",
              mapOf("command" to (intent.getStringExtra(SabiVoiceWakeService.EXTRA_COMMAND) ?: ""))
            )
          }
        }
      }
      if (Build.VERSION.SDK_INT >= 33) {
        context.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
      } else {
        @Suppress("DEPRECATION")
        context.registerReceiver(receiver, filter)
      }
    }

    AsyncFunction("start") {
      val context = appContext.reactContext
        ?: throw IllegalStateException("Open SABI AI before enabling background listening.")
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
        throw IllegalStateException("On-device background wake phrase listening requires Android 12 or newer.")
      }
      if (!android.speech.SpeechRecognizer.isOnDeviceRecognitionAvailable(context)) {
        throw IllegalStateException("This phone has no installed on-device speech recognition service. Install an offline English speech pack and try again.")
      }
      if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
        throw SecurityException("Microphone permission is required before enabling background listening.")
      }
      if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
        throw SecurityException("Notification permission is required so the active microphone listener remains visible.")
      }
      val intent = Intent(context, SabiVoiceWakeService::class.java).apply {
        action = SabiVoiceWakeService.ACTION_START
      }
      ContextCompat.startForegroundService(context, intent)
      true
    }.runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)

    AsyncFunction("setContinuousMode") { enabled: Boolean ->
      val context = appContext.reactContext ?: return@AsyncFunction false
      context.getSharedPreferences(SabiVoiceWakeService.PREFERENCES, Context.MODE_PRIVATE)
        .edit().putBoolean(SabiVoiceWakeService.KEY_CONTINUOUS, enabled).apply()
      true
    }.runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)

    AsyncFunction("stop") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      context.startService(Intent(context, SabiVoiceWakeService::class.java).apply {
        action = SabiVoiceWakeService.ACTION_STOP
      })
      true
    }.runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)

    Function("isSupported") {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
    }

    AsyncFunction("acknowledgeWake") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      val preferences = context.getSharedPreferences(SabiVoiceWakeService.PREFERENCES, Context.MODE_PRIVATE)
      if (preferences.getString("state", "stopped") == "wake_detected") {
        preferences.edit().putString("state", "stopped").apply()
        true
      } else false
    }.runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)

    AsyncFunction("consumePendingCommand") {
      val context = appContext.reactContext ?: return@AsyncFunction null
      val preferences = context.getSharedPreferences("sabi_voice_listener", Context.MODE_PRIVATE)
      val command = preferences.getString("pending_command", null)
      preferences.edit().remove("pending_command").apply()
      command
    }.runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)

    Function("getStatus") {
      val context = appContext.reactContext
      if (context == null) "unavailable" else context.getSharedPreferences("sabi_voice_listener", Context.MODE_PRIVATE).getString("state", "stopped") ?: "stopped"
    }

    OnDestroy {
      val context = appContext.reactContext
      try {
        if (context != null && receiver != null) context.unregisterReceiver(receiver)
      } catch (_: IllegalArgumentException) { }
      receiver = null
    }
  }
}
