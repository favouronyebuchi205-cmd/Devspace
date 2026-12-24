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
    Events("onWakePhrase", "onVoiceServiceState")

    OnCreate {
      val context = appContext.reactContext ?: return@OnCreate
      val filter = IntentFilter().apply {
        addAction(SabiVoiceWakeService.ACTION_WAKE_DETECTED)
        addAction(SabiVoiceWakeService.ACTION_STATE)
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
        ?: throw IllegalStateException("SABI AI is not ready.")
      if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
        throw SecurityException("Microphone permission is required before enabling background listening.")
      }
      val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
        ?: throw IllegalStateException("Could not find the SABI AI launcher activity.")
      if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
        // Android still runs the foreground service; notification visibility may be limited by the OS.
      }
      val intent = Intent(context, SabiVoiceWakeService::class.java).apply {
        action = SabiVoiceWakeService.ACTION_START
      }
      ContextCompat.startForegroundService(context, intent)
      true
    }.runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)

    AsyncFunction("stop") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      context.startService(Intent(context, SabiVoiceWakeService::class.java).apply {
        action = SabiVoiceWakeService.ACTION_STOP
      })
      true
    }.runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)

    Function("isSupported") { Build.VERSION.SDK_INT >= Build.VERSION_CODES.O }

    Function("getStatus") {
      val context = appContext.reactContext ?: return@Function "unavailable"
      context.getSharedPreferences("sabi_voice_listener", Context.MODE_PRIVATE).getString("state", "stopped") ?: "stopped"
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
