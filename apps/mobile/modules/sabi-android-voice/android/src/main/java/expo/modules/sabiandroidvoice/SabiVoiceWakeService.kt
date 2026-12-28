package expo.modules.sabiandroidvoice

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.IntentFilter
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import com.facebook.react.HeadlessJsTaskService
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
  private var awaitingCommand = false
  private var finalState = false
  private var retryCount = 0
  private val maxConsecutiveRetries = 12

  private val restart = Runnable { startRecognition() }
  private val taskFinishedReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
      if (intent?.action != ACTION_BACKGROUND_TASK_FINISHED) return
      val continuous = getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).getBoolean(KEY_CONTINUOUS, false)
      if (continuous) {
        finalState = false
        detected = false
        awaitingCommand = false
        updateNotification("Reply complete · listening for “Hey SABI AI”", listening = true)
        startRecognition()
      } else {
        getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).edit().putBoolean(KEY_LISTENER_ENABLED, false).apply()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
      }
    }
  }

  override fun onCreate() {
    super.onCreate()
    createNotificationChannel()
    val filter = IntentFilter(ACTION_BACKGROUND_TASK_FINISHED)
    if (Build.VERSION.SDK_INT >= 33) registerReceiver(taskFinishedReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
    else {
      @Suppress("DEPRECATION")
      registerReceiver(taskFinishedReceiver, filter)
    }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val preferences = getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
    when (intent?.action) {
      ACTION_STOP -> {
        preferences.edit().putBoolean(KEY_LISTENER_ENABLED, false).apply()
        stopListening()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
        return START_NOT_STICKY
      }
      ACTION_START -> {
        // Explicit user start: clear an old command and begin a fresh session.
        preferences.edit().putBoolean(KEY_LISTENER_ENABLED, true).remove("pending_command").apply()
        retryCount = 0
        beginListeningSession()
        return if (finalState) START_NOT_STICKY else START_STICKY
      }
      else -> {
        // Android may recreate a sticky foreground service after reclaiming its process.
        // Resume only when the user previously opted in; never enable the microphone on boot.
        if (!preferences.getBoolean(KEY_LISTENER_ENABLED, false)) return START_NOT_STICKY
        beginListeningSession()
        return if (finalState) START_NOT_STICKY else START_STICKY
      }
    }
  }

  private fun beginListeningSession() {
    detected = false
    awaitingCommand = false
    finalState = false
    val notification = buildNotification("Listening for “Hey SABI AI” · tap to open or stop")
    if (Build.VERSION.SDK_INT >= 34) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
    if (!isOfflineRecognizerAvailable()) {
      getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).edit().putBoolean(KEY_LISTENER_ENABLED, false).apply()
      finalState = true
      publishState("offline_unavailable")
      stopForeground(STOP_FOREGROUND_REMOVE)
      stopSelf()
      return
    }
    startRecognition()
  }

  private fun startRecognition() {
    if (detected || finalState || !isOfflineRecognizerAvailable()) return
    if (checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
      getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).edit().putBoolean(KEY_LISTENER_ENABLED, false).apply()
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
            publishState(if (awaitingCommand) "capturing_command" else "listening")
          }
          override fun onBeginningOfSpeech() {}
          override fun onRmsChanged(rmsdB: Float) {}
          override fun onBufferReceived(buffer: ByteArray?) {}
          override fun onEndOfSpeech() {}
          override fun onError(error: Int) { scheduleRestart() }
          override fun onResults(results: android.os.Bundle?) {
            if (awaitingCommand) captureCommand(results) else inspectWakePhrase(results)
            if (!detected && !finalState) scheduleRestart()
          }
          override fun onPartialResults(partialResults: android.os.Bundle?) {
            if (!awaitingCommand) inspectWakePhrase(partialResults)
          }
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

  private fun inspectWakePhrase(bundle: android.os.Bundle?) {
    if (detected || awaitingCommand || bundle == null) return
    val candidates = bundle.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION) ?: return
    val matched = candidates.firstOrNull { normalize(it).contains(WAKE_PHRASE_NORMALIZED) }
    if (matched != null) {
      awaitingCommand = true
      handler.removeCallbacks(restart)
      try { recognizer?.cancel() } catch (_: Exception) {}
      try { recognizer?.destroy() } catch (_: Exception) {}
      recognizer = null
      publishWakeDetected()
      updateNotification("Wake phrase heard · listening for your command", listening = true)
      publishState("capturing_command")
      // SpeechRecognizer may return the wake phrase and the user's command in
      // the same partial/final transcript (for example, "Hey SABI AI, call...").
      // Preserve that trailing speech instead of throwing it away when we reset
      // the recognizer for the command-capture phase.
      val trailingCommand = matched.substringAfter(WAKE_PHRASE_NORMALIZED, "").trim()
      if (trailingCommand.isNotBlank()) {
        // Feed the exact transcript that contained the wake phrase into the
        // command parser. The partial-results bundle may contain several
        // alternatives, and a later alternative can omit the trailing words.
        val commandBundle = android.os.Bundle().apply {
          putStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION, arrayListOf(matched))
        }
        captureCommand(commandBundle)
      } else {
        handler.postDelayed(restart, COMMAND_CAPTURE_DELAY_MS)
      }
    }
  }

  private fun captureCommand(bundle: android.os.Bundle?) {
    if (!awaitingCommand || bundle == null) return
    val candidates = bundle.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION) ?: return
    val transcript = candidates.firstOrNull { it.isNotBlank() }?.trim().orEmpty()
    if (transcript.isBlank()) {
      scheduleRestart()
      return
    }
    val normalized = normalize(transcript)
    val wakeIndex = normalized.indexOf(WAKE_PHRASE_NORMALIZED)
    val command = if (wakeIndex >= 0) {
      val originalIndex = transcript.lowercase(Locale.US).indexOf("hey sabi ai")
      if (originalIndex >= 0) transcript.substring(originalIndex + "hey sabi ai".length).trim() else transcript
    } else transcript
    if (command.isBlank()) {
      publishState("capturing_command")
      scheduleRestart()
      return
    }
    detected = true
    awaitingCommand = false
    finalState = true
    handler.removeCallbacks(restart)
    try { recognizer?.cancel() } catch (_: Exception) {}
    try { recognizer?.destroy() } catch (_: Exception) {}
    recognizer = null
    getSharedPreferences("sabi_voice_listener", Context.MODE_PRIVATE).edit()
      .putString("pending_command", command)
      .apply()
    sendBroadcast(Intent(ACTION_COMMAND_CAPTURED).setPackage(packageName).putExtra(EXTRA_COMMAND, command))
    publishState("command_captured")
    // Start a React Native Headless JS task while this user-started foreground
    // microphone service still owns execution. The task loads the saved local
    // model, generates a reply, persists it, and speaks it without opening the UI.
    try {
      val taskIntent = Intent(applicationContext, SabiBackgroundVoiceTaskService::class.java)
        .putExtra(EXTRA_COMMAND, command)
      HeadlessJsTaskService.acquireWakeLockNow(applicationContext)
      applicationContext.startService(taskIntent)
    } catch (_: Exception) {
      // Keep pending_command persisted so the app can recover the request on resume.
      publishState("background_task_unavailable")
      // Release the listener state machine from the captured-command state.
      // Continuous mode can resume; otherwise the saved command is restored
      // when the user next opens the app.
      sendBroadcast(Intent(ACTION_BACKGROUND_TASK_FINISHED).setPackage(packageName))
    }
    updateNotification("Command captured · preparing offline reply", listening = false)
    // Keep the user-started microphone foreground service alive while the offline
    // model speaks. The headless task completion broadcast restarts listening.
  }

  private fun isOfflineRecognizerAvailable(): Boolean =
    Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && SpeechRecognizer.isOnDeviceRecognitionAvailable(this)

  private fun normalize(value: String): String =
    value.lowercase(Locale.US).replace(Regex("[^a-z0-9 ]"), " ").replace(Regex("\\s+"), " ").trim()

  private fun scheduleRestart() {
    if (detected || finalState) return
    retryCount += 1
    if (retryCount > maxConsecutiveRetries) {
      getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).edit().putBoolean(KEY_LISTENER_ENABLED, false).apply()
      finalState = true
      publishState("recognition_unavailable")
      updateNotification("Offline speech recognition stopped · open SABI AI to retry", listening = false)
      stopForeground(STOP_FOREGROUND_DETACH)
      stopSelf()
      return
    }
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
      // Keep the foreground-service notification persistent and stoppable
      // while the headless task is generating/speaking, not only while listening.
      .setOngoing(true)
      .setAutoCancel(false)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .addAction(0, "Stop listening", stop)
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
    getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).edit().putBoolean(KEY_LISTENER_ENABLED, false).apply()
    stopListening()
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
    super.onTaskRemoved(rootIntent)
  }

  override fun onDestroy() {
    stopListening(publishStopped = !detected && !finalState)
    try { unregisterReceiver(taskFinishedReceiver) } catch (_: IllegalArgumentException) {}
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  companion object {
    const val ACTION_START = "expo.modules.sabiandroidvoice.START"
    const val ACTION_STOP = "expo.modules.sabiandroidvoice.STOP"
    const val ACTION_WAKE_DETECTED = "expo.modules.sabiandroidvoice.WAKE_DETECTED"
    const val ACTION_STATE = "expo.modules.sabiandroidvoice.STATE"
    const val ACTION_COMMAND_CAPTURED = "expo.modules.sabiandroidvoice.COMMAND_CAPTURED"
    const val ACTION_BACKGROUND_TASK_FINISHED = "expo.modules.sabiandroidvoice.BACKGROUND_TASK_FINISHED"
    const val PREFERENCES = "sabi_voice_listener"
    const val KEY_CONTINUOUS = "continuous_voice_enabled"
    const val KEY_LISTENER_ENABLED = "background_voice_enabled"
    const val EXTRA_STATE = "state"
    const val EXTRA_COMMAND = "command"
    private const val CHANNEL_ID = "sabi_voice_listener"
    private const val NOTIFICATION_ID = 8612
    private const val WAKE_PHRASE_NORMALIZED = "hey sabi ai"
    private const val COMMAND_CAPTURE_DELAY_MS = 350L
    private const val RESTART_DELAY_MS = 1200L
    private const val MAX_RESTART_DELAY_MS = 6000L
  }
}
