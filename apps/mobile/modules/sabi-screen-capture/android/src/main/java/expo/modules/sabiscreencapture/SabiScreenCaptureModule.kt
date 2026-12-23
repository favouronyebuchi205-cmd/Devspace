package expo.modules.sabiscreencapture

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.media.projection.MediaProjectionManager
import android.os.Build
import androidx.core.content.ContextCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class SabiScreenCaptureModule : Module() {
  private var pendingPromise: Promise? = null
  private var receiver: android.content.BroadcastReceiver? = null

  override fun definition() = ModuleDefinition {
    Name("SabiScreenCapture")
    Events("onScreenText", "onCaptureState")

    OnCreate {
      val context = appContext.reactContext ?: return@OnCreate
      val filter = android.content.IntentFilter().apply {
        addAction(ScreenCaptureService.ACTION_TEXT)
        addAction(ScreenCaptureService.ACTION_STATE)
      }
      receiver = object : android.content.BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
          if (intent == null) return
          when (intent.action) {
            ScreenCaptureService.ACTION_TEXT -> sendEvent(
              "onScreenText",
              mapOf("text" to (intent.getStringExtra(ScreenCaptureService.EXTRA_TEXT) ?: ""),
                "capturedAt" to System.currentTimeMillis())
            )
            ScreenCaptureService.ACTION_STATE -> sendEvent(
              "onCaptureState",
              mapOf("state" to (intent.getStringExtra(ScreenCaptureService.EXTRA_STATE) ?: "unknown"))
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

    AsyncFunction("start") { promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("E_NO_ACTIVITY", "Open SABI AI before starting screen sharing.", null)
        return@AsyncFunction
      }
      if (pendingPromise != null) {
        promise.reject("E_CAPTURE_PENDING", "A screen capture permission request is already pending.", null)
        return@AsyncFunction
      }
      val manager = activity.getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
      pendingPromise = promise
      activity.startActivityForResult(manager.createScreenCaptureIntent(), REQUEST_CODE)
    }.runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)

    OnActivityResult { activity, payload ->
      if (payload.requestCode != REQUEST_CODE) return@OnActivityResult
      val promise = pendingPromise
      pendingPromise = null
      if (payload.resultCode != Activity.RESULT_OK || payload.data == null) {
        promise?.reject("E_CAPTURE_DENIED", "Screen sharing was cancelled or denied.", null)
        return@OnActivityResult
      }
      val serviceIntent = Intent(activity, ScreenCaptureService::class.java).apply {
        action = ScreenCaptureService.ACTION_START
        putExtra(ScreenCaptureService.EXTRA_RESULT_CODE, payload.resultCode)
        putExtra(ScreenCaptureService.EXTRA_RESULT_DATA, payload.data)
      }
      try {
        ContextCompat.startForegroundService(activity, serviceIntent)
        promise?.resolve(true)
      } catch (error: Exception) {
        promise?.reject("E_CAPTURE_START", error.message ?: "Could not start screen capture.", error)
      }
    }

    AsyncFunction("stop") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      context.startService(Intent(context, ScreenCaptureService::class.java).apply {
        action = ScreenCaptureService.ACTION_STOP
      })
      true
    }.runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)

    OnDestroy {
      val context = appContext.reactContext
      try {
        if (context != null && receiver != null) context.unregisterReceiver(receiver)
      } catch (_: IllegalArgumentException) { }
      receiver = null
      pendingPromise?.reject("E_MODULE_DESTROYED", "Screen capture module was closed.", null)
      pendingPromise = null
    }
  }

  companion object {
    private const val REQUEST_CODE = 7842
  }
}
