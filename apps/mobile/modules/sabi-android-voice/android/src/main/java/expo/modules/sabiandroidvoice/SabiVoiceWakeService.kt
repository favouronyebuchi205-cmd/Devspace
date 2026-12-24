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
import androidx.core.content.ContextCompat
import java.util.Locale

class SabiVoiceWakeService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private var recognizer: SpeechRecognizer? = null
  private var listening = false
  private var detected = false
  private var finalState = false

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
        val notification = buildNotification("Listening for “Hey SABI AI” · tap to return to app")
        if (Build.VERSION.SDK_INT >= 34) {
          startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
        } else {
          startForeground(NOTIFICATION_ID, notification)
        }
        if (!isOfflineRecognizerAvailable()) {
          finalState = true
          publishState("offline_unavailable")
          stopSelf()
          return START_NOT_STICKY
        }
        startRecognition()
        return START_STICKY
      }
    }
    return START_NOT_STICKY
  }

  private fun startRecognition() {
    if (detected || !isOfflineRecognizerAvailable()) return
    if (checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
      finalState = true
      publishState("permission_required")
      stopSelf()
      return
    }
    try {
      recognizer?.destroy()
      recognizer = (if (Build.VERSION.SDK_INT >= 31) {
        SpeechRecognizer.createOnDeviceSpeechRecognizer(applicationContext)
      } else {
        SpeechRecognizer.createSpeechRecognizer(applicationContext)
      }).also { speech ->
        speech.setRecognitionListener(object : RecognitionListener {
          override fun onReadyForSpeech(params: android.os.Bundle?) { listening = true; publishState("listening") }
          override fun onBeginningOfSpeech() {}
          override fun onRmsChanged(rmsdB: Float) {}
          override fun onBufferReceived(buffer: ByteArray?) {}
          override fun onEndOfSpeech() { listening = false }
          override fun onError(error: Int) { listening = false; scheduleRestart() }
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
      listening = false
      scheduleRestart()
    }
  }

  private fun inspect(bundle: android.os.Bundle?) {
    if (detected || bundle == null) return
    val candidates = bundle.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION) ?: return
    val matched = candidates.firstOrNull { normalize(it).contains("hey sabi ai") }
    if (matched != null) {
      detected = true
      listening = false
      handler.removeCallbacks(restart)
      try { recognizer?.cancel() } catch (_: Exception) {}
      try { recognizer?.destroy() } catch (_: Exception) {}
      recognizer = null
      publishWakeDetected()
      updateNotification("Wake phrase detected · tap to open SABI AI")
      publishState("wake_detected")
      // Stop using the microphone immediately; leave a normal notification for the user to open the app.
      stopForeground(STOP_FOREGROUND_DETACH)
      stopSelf()
    }
  }

  private fun isOfflineRecognizerAvailable(): Boolean =
    if (Build.VERSION.SDK_INT >= 31) SpeechRecognizer.isOnDeviceRecognitionAvailable(this)
    else SpeechRecognizer.isRecognitionAvailable(this)

  private fun normalize(value: String): String =
    value.lowercase(Locale.US).replace(Regex("[^a-z0-9 ]"), " ").replace(Regex("\\s+"), " ").trim()

  private fun scheduleRestart() {
    if (!detected) handler.postDelayed(restart, RESTART_DELAY_MS)
  }

  private fun stopListening(publishStopped: Boolean = true) {
    handler.removeCallbacks(restart)
    listening = false
    try { recognizer?.cancel() } catch (_: Exception) {}
    try { recognizer?.destroy() } catch (_: Exception) {}
    recognizer = null
    if (publishStopped) publishState("stopped")
  }

  private fun buildNotification(message: String): Notification {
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
      .setOngoing(true)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .addAction(0, "Stop listening", stop)
      .build()
  }

  private fun updateNotification(message: String) {
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    manager.notify(NOTIFICATION_ID, buildNotification(message))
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
    // User swiping the app away is not treated as consent to keep listening.
    stopListening()
    publishState("stopped")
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
    private const val RESTART_DELAY_MS = 900L
  }
}
