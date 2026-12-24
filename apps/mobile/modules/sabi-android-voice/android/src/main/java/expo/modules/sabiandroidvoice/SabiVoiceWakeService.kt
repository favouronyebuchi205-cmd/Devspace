package expo.modules.sabiandroidvoice

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.core.app.NotificationCompat
import java.util.Locale

/**
 * User-started, visible microphone foreground service.
 * It uses Android's on-device recognizer only; it never uploads audio through SABI AI.
 */
class SabiVoiceWakeService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private var recognizer: SpeechRecognizer? = null
  private var detected = false
  private var finalState = false
  private var retryCount = 0

  private val restart = Runnable { startRecognition() }

  override fun onCreate() {
    super.onCreate()
    createNotificationChannel()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_STOP -> {
        stopListening()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
        return START_NOT_STICKY
      }
      ACTION_START -> {
        detected = false
        finalState = false
        retryCount = 0
        val notification = buildNotification("Listening for “Hey SABI AI” · tap to open or stop")
        if (Build.VERSION.SDK_INT >= 34) {
          startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
        } else {
          startForeground(NOTIFICATION_ID, notification)
        }
        if (!isOfflineRecognizerAvailable()) {
          finalState = true
          publishState("offline_unavailable")
          stopForeground(STOP_FOREGROUND_REMOVE)
          stopSelf()
          return START_NOT_STICKY
        }
        startRecognition()
        return START_NOT_STICKY
      }
    }
    return START_NOT_STICKY
  }

  private fun startRecognition() {
    if (detected || finalState || !isOfflineRecognizerAvailable()) return
    if (checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
      finalState = true
      publishState("permission_required")
      stopForeground(STOP_FOREGROUND_REMOVE)
      stopSelf()
      return
    }
    try {
      recognizer?.destroy()
      recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(applicationContext).also { speech ->
        speech.setRecognitionListener(object : RecognitionListener {
          override fun onReadyForSpeech(params: android.os.Bundle?) {
            retryCount = 0
            publishState("listening")
          }
          override fun onBeginningOfSpeech() {}
          override fun onRmsChanged(rmsdB: Float) {}
          override fun onBufferReceived(buffer: ByteArray?) {}
          override fun onEndOfSpeech() {}
          override fun onError(error: Int) { scheduleRestart() }
          override fun onResults(results: android.os.Bundle?) { inspect(results); scheduleRestart() }
          override fun onPartialResults(partialResults: android.os.Bundle?) { inspect(partialResults) }
          override fun onEvent(eventType: Int, params: android.os.Bundle?) {}
        })
        val request = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
          putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
          putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.US.toLanguageTag())
          putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, Locale.US.toLanguageTag())
          putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
          putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
          putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
          putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, packageName)
        }
        speech.startListening(request)
      }
    } catch (_: Exception) {
      scheduleRestart()
    }
  }

  private fun inspect(bundle: android.os.Bundle?) {
    if (detected || bundle == null) return
    val candidates = bundle.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION) ?: return
    val matched = candidates.firstOrNull { normalize(it).contains(WAKE_PHRASE_NORMALIZED) }
    if (matched != null) {
      detected = true
      handler.removeCallbacks(restart)
      try { recognizer?.cancel() } catch (_: Exception) {}
      try { recognizer?.destroy() } catch (_: Exception) {}
      recognizer = null
      publishWakeDetected()
      updateNotification("Wake phrase detected · tap to open SABI AI", listening = false)
      publishState("wake_detected")
      // Stop microphone capture immediately. The user opens the app from this notification.
      stopForeground(STOP_FOREGROUND_DETACH)
      stopSelf()
    }
  }

  private fun isOfflineRecognizerAvailable(): Boolean =
    Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && SpeechRecognizer.isOnDeviceRecognitionAvailable(this)

  private fun normalize(value: String): String =
    value.lowercase(Locale.US).replace(Regex("[^a-z0-9 ]"), " ").replace(Regex("\\s+"), " ").trim()

  private fun scheduleRestart() {
    if (detected || finalState) return
    retryCount += 1
    // Back off when the OS speech service is unavailable instead of spinning the microphone.
    val delay = (RESTART_DELAY_MS * retryCount.coerceAtMost(5)).coerceAtMost(MAX_RESTART_DELAY_MS)
    handler.removeCallbacks(restart)
    handler.postDelayed(restart, delay)
  }

  private fun stopListening(publishStopped: Boolean = true) {
    handler.removeCallbacks(restart)
    try { recognizer?.cancel() } catch (_: Exception) {}
    try { recognizer?.destroy() } catch (_: Exception) {}
    recognizer = null
    if (publishStopped) publishState("stopped")
  }

  private fun buildNotification(message: String, listening: Boolean = true): Notification {
    val launch = packageManager.getLaunchIntentForPackage(packageName)
    val pending = launch?.let {
      PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
    val stop = PendingIntent.getService(
      this, 1,
      Intent(this, SabiVoiceWakeService::class.java).setAction(ACTION_STOP),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(applicationInfo.icon)
      .setContentTitle("SABI AI voice listening")
      .setContentText(message)
      .setContentIntent(pending)
      .setOngoing(listening)
      .setAutoCancel(!listening)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .apply { if (listening) addAction(0, "Stop listening", stop) }
      .build()
  }

  private fun updateNotification(message: String, listening: Boolean = true) {
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    manager.notify(NOTIFICATION_ID, buildNotification(message, listening))
  }

  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      manager.createNotificationChannel(
        NotificationChannel(CHANNEL_ID, "SABI AI voice listening", NotificationManager.IMPORTANCE_LOW).apply {
          description = "Visible notification while the user has opted into background wake phrase listening."
        }
      )
    }
  }

  private fun publishWakeDetected() {
    sendBroadcast(Intent(ACTION_WAKE_DETECTED).setPackage(packageName))
  }

  private fun publishState(state: String) {
    getSharedPreferences("sabi_voice_listener", Context.MODE_PRIVATE).edit().putString("state", state).apply()
    sendBroadcast(Intent(ACTION_STATE).setPackage(packageName).putExtra(EXTRA_STATE, state))
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    // Swiping SABI AI away is treated as stopping the opt-in listener.
    stopListening()
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
    super.onTaskRemoved(rootIntent)
  }

  override fun onDestroy() {
    stopListening(publishStopped = !detected && !finalState)
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  companion object {
    const val ACTION_START = "expo.modules.sabiandroidvoice.START"
    const val ACTION_STOP = "expo.modules.sabiandroidvoice.STOP"
    const val ACTION_WAKE_DETECTED = "expo.modules.sabiandroidvoice.WAKE_DETECTED"
    const val ACTION_STATE = "expo.modules.sabiandroidvoice.STATE"
    const val EXTRA_STATE = "state"
    private const val CHANNEL_ID = "sabi_voice_listener"
    private const val NOTIFICATION_ID = 8612
    private const val WAKE_PHRASE_NORMALIZED = "hey sabi ai"
    private const val RESTART_DELAY_MS = 1200L
    private const val MAX_RESTART_DELAY_MS = 6000L
  }
}
