package expo.modules.sabiscreencapture

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.IBinder
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import java.util.Locale

/**
 * User-started Android foreground microphone service.
 * It detects the wake phrase locally and forwards the command to the app process.
 * It does not bypass Android microphone permission or OEM battery restrictions.
 */
class SabiBackgroundVoiceService : Service(), TextToSpeech.OnInitListener {
  private val handler = Handler(Looper.getMainLooper())
  private var recognizer: SpeechRecognizer? = null
  private var tts: TextToSpeech? = null
  private var running = false
  private var waitingForCommand = false
  private var awaitingAppResponse = false
  private var ttsReady = false
  private var restarting = false
  private var consecutiveErrors = 0
  private var wakeLock: PowerManager.WakeLock? = null
  private var voiceLocaleTag = "en-US"
  private var ttsLocaleTag = "en-US"
  private var didRecognitionFallback = false
  private var pendingSpeech: Pair<String, String?>? = null
  private var speechTimeout: Runnable? = null

  override fun onCreate() {
    super.onCreate()
    createChannel()
    tts = TextToSpeech(this, this)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val preferences = getSharedPreferences(PENDING_COMMAND_PREFS, Context.MODE_PRIVATE)
    when (intent?.action) {
      ACTION_STOP -> stopVoiceService()
      ACTION_SPEAK -> speak(intent.getStringExtra(EXTRA_SPEAK_TEXT).orEmpty(), intent.getStringExtra(EXTRA_LANGUAGE))
      ACTION_RESUME -> resumeAfterResponse()
      ACTION_START -> startVoiceService(
        intent.getStringExtra(EXTRA_LANGUAGE),
        intent.getStringExtra(EXTRA_TTS_LANGUAGE)
      )
      else -> if (!running && preferences.getBoolean(VOICE_ENABLED_KEY, false)) {
        startVoiceService(
          preferences.getString(VOICE_INPUT_LANGUAGE_KEY, "en-US"),
          preferences.getString(VOICE_OUTPUT_LANGUAGE_KEY, "en-US")
        )
      } else if (!running) {
        stopSelf()
      }
    }
    // Let Android recreate a user-enabled foreground listener after process reclaim.
    // An explicit Stop action clears VOICE_ENABLED_KEY and prevents a restart.
    return if (running) START_STICKY else START_NOT_STICKY
  }

  private fun startVoiceService(speechLanguageTag: String? = null, outputLanguageTag: String? = null) {
    if (running) return
    val supportedTag = Regex("^(en|ha|yo|ig)(-[A-Za-z]{2})?$")
    voiceLocaleTag = speechLanguageTag?.takeIf { it.matches(supportedTag) } ?: "en-US"
    ttsLocaleTag = outputLanguageTag?.takeIf { it.matches(supportedTag) } ?: voiceLocaleTag
    didRecognitionFallback = false
    val notification = buildNotification()
    try {
      if (Build.VERSION.SDK_INT >= 34) {
        ServiceCompat.startForeground(
          this, NOTIFICATION_ID, notification,
          android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        )
      } else if (Build.VERSION.SDK_INT >= 30) {
        ServiceCompat.startForeground(
          this, NOTIFICATION_ID, notification,
          android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        )
      } else {
        startForeground(NOTIFICATION_ID, notification)
      }
    } catch (error: Exception) {
      publishState("error", error.message ?: "Android refused microphone foreground service.")
      stopSelf()
      return
    }
    if (Build.VERSION.SDK_INT < 31 || !SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) {
      stopVoiceService()
      publishState("error", "Offline Android speech recognition is unavailable. Install an offline English speech pack in system settings.")
      return
    }
    running = true
    serviceActive = true
    waitingForCommand = false
    getSharedPreferences(PENDING_COMMAND_PREFS, Context.MODE_PRIVATE).edit()
      .putBoolean(VOICE_ENABLED_KEY, true)
      .putString(VOICE_INPUT_LANGUAGE_KEY, voiceLocaleTag)
      .putString(VOICE_OUTPUT_LANGUAGE_KEY, ttsLocaleTag)
      .commit()
    try {
      val power = getSystemService(Context.POWER_SERVICE) as PowerManager
      wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "$packageName:SabiBackgroundVoice").apply {
        setReferenceCounted(false)
        acquire()
      }
    } catch (error: Exception) {
      stopVoiceService()
      publishState("error", error.message ?: "Could not keep the voice listener active while the screen is off.")
      return
    }
    if (hasPendingCommand()) {
      awaitingAppResponse = true
      publishState("command_received", "A saved voice command is waiting for SABI AI to reopen and process it.")
    } else {
      startRecognizer()
      publishState("listening", "Say Hey SABI AI.")
    }
  }

  private fun startRecognizer() {
    if (!running || restarting || awaitingAppResponse) return
    try {
      recognizer?.destroy()
      recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(this)
      recognizer?.setRecognitionListener(object : RecognitionListener {
        override fun onReadyForSpeech(params: Bundle?) {
          publishState("listening", if (waitingForCommand) "Listening for your command." else "Listening for Hey SABI AI.")
        }
        override fun onBeginningOfSpeech() {}
        override fun onRmsChanged(rmsdB: Float) {}
        override fun onBufferReceived(buffer: ByteArray?) {}
        override fun onEndOfSpeech() { scheduleRestart() }
        override fun onError(error: Int) {
          // Android 13+ reports unavailable language packs with codes 12/13.
          if ((error == 12 || error == 13) && !voiceLocaleTag.equals("en-US", ignoreCase = true) && !didRecognitionFallback) {
            val requestedLanguage = voiceLocaleTag
            didRecognitionFallback = true
            voiceLocaleTag = "en-US"
            consecutiveErrors = 0
            publishState("language_fallback", "Offline speech pack for $requestedLanguage is not installed or supported. Switched speech input to en-US; selected reply language is unchanged.")
            scheduleRestart()
            return
          }
          if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) {
            stopVoiceService()
            publishState("error", "Android microphone permission was revoked. Grant microphone access again before restarting background voice.")
            return
          }
          if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
            // Silence and unmatched audio are normal during an always-listening wake session.
            consecutiveErrors = 0
            scheduleRestart()
            return
          }
          if (!voiceLocaleTag.equals("en-US", ignoreCase = true) && !didRecognitionFallback) {
            val requestedLanguage = voiceLocaleTag
            didRecognitionFallback = true
            voiceLocaleTag = "en-US"
            consecutiveErrors = 0
            publishState("language_fallback", "Offline speech recognition for $requestedLanguage is unavailable on this phone. Switching speech input to en-US; your selected reply language remains unchanged.")
            scheduleRestart()
            return
          }
          consecutiveErrors += 1
          if (consecutiveErrors >= 5) {
            stopVoiceService()
            publishState("error", "Speech recognition repeatedly failed (code " + error + "). Check the offline language pack and microphone permission.")
          } else {
            scheduleRestart()
          }
        }
        override fun onResults(results: Bundle?) {
          consecutiveErrors = 0
          val transcript = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty().trim()
          if (transcript.isNotEmpty()) handleTranscript(transcript)
          scheduleRestart()
        }
        override fun onPartialResults(partialResults: Bundle?) {}
        override fun onEvent(eventType: Int, params: Bundle?) {}
      })
      val request = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        putExtra(RecognizerIntent.EXTRA_LANGUAGE, voiceLocaleTag)
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, voiceLocaleTag)
        putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
        putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
        putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
      }
      recognizer?.startListening(request)
    } catch (error: Exception) {
      consecutiveErrors += 1
      if (consecutiveErrors >= 5) {
        stopVoiceService()
        publishState("error", error.message ?: "On-device speech recognition repeatedly failed to start.")
      } else {
        publishState("error", error.message ?: "Could not start on-device speech recognition.")
        scheduleRestart()
      }
    }
  }

  private fun handleTranscript(transcript: String) {
    val wake = Regex("hey\\s+sabi\\s+a\\.?\\s*i\\.?", RegexOption.IGNORE_CASE)
    if (!waitingForCommand) {
      val match = wake.find(transcript) ?: return
      val trailing = transcript.substring(match.range.last + 1).trim()
      if (trailing.isNotEmpty()) {
        publishCommand(trailing)
      } else {
        waitingForCommand = true
        publishState("awake", "Wake phrase detected. Listening for your command.")
      }
      return
    }
    waitingForCommand = false
    publishCommand(transcript)
  }

  private fun publishCommand(command: String) {
    val safe = command.trim().take(2000)
    if (safe.isEmpty()) return
    waitingForCommand = false
    awaitingAppResponse = true
    // Persist until the React Native runtime explicitly consumes it. This prevents
    // losing a captured command when Android temporarily suspends the JS runtime.
    val preferences = getSharedPreferences(PENDING_COMMAND_PREFS, Context.MODE_PRIVATE)
    val saved = synchronized(preferences) {
      val queue = try {
        org.json.JSONArray(preferences.getString(PENDING_COMMAND_QUEUE_KEY, "[]") ?: "[]")
      } catch (_: Exception) {
        org.json.JSONArray()
      }
      if (queue.length() >= MAX_PENDING_COMMANDS) {
        false
      } else {
        queue.put(org.json.JSONObject()
          .put("command", safe)
          .put("capturedAt", System.currentTimeMillis()))
        preferences.edit().putString(PENDING_COMMAND_QUEUE_KEY, queue.toString()).commit()
      }
    }
    if (!saved) {
      awaitingAppResponse = false
      publishState("error", "The captured command could not be saved for the offline assistant. Listening will resume.")
      scheduleRestart()
      return
    }
    sendBroadcast(Intent(ACTION_COMMAND).setPackage(packageName))
    publishState("command_received", "Command captured. Waiting for the app runtime to process it.")
  }

  private fun hasPendingCommand(): Boolean {
    val preferences = getSharedPreferences(PENDING_COMMAND_PREFS, Context.MODE_PRIVATE)
    return synchronized(preferences) {
      val raw = preferences.getString(PENDING_COMMAND_QUEUE_KEY, "[]") ?: "[]"
      val queued = try { org.json.JSONArray(raw).length() > 0 } catch (_: Exception) { false }
      queued || !preferences.getString(PENDING_COMMAND_KEY, null).isNullOrBlank()
    }
  }

  private fun scheduleRestart() {
    if (!running || restarting || awaitingAppResponse || hasPendingCommand()) return
    restarting = true
    handler.postDelayed({
      restarting = false
      if (running && tts?.isSpeaking != true) startRecognizer()
    }, 650L)
  }

  private fun speak(text: String, languageTag: String? = null) {
    val value = text.trim().take(2500)
    languageTag?.takeIf { it.matches(Regex("^(en|ha|yo|ig)(-[A-Za-z]{2})?$")) }?.let { ttsLocaleTag = it }
    if (!running || value.isEmpty()) return
    awaitingAppResponse = true
    try {
      recognizer?.cancel()
      if (!ttsReady) {
        pendingSpeech = Pair(value, languageTag)
        publishState("speech_initializing", "Preparing the phone text-to-speech engine…")
        return
      }
      val languageResult = tts?.setLanguage(Locale.forLanguageTag(ttsLocaleTag)) ?: TextToSpeech.LANG_NOT_SUPPORTED
      if (languageResult == TextToSpeech.LANG_MISSING_DATA || languageResult == TextToSpeech.LANG_NOT_SUPPORTED) {
        ttsLocaleTag = "en-US"
        tts?.language = Locale.US
        publishState("language_fallback", "The selected spoken voice is unavailable. Using the installed English voice; the assistant's selected-language wording is preserved.")
      }
      val speakResult = tts?.speak(value, TextToSpeech.QUEUE_FLUSH, null, "sabi-background-reply")
      // A few vendor TTS engines fail to send a completion callback. Recover
      // the microphone session rather than leaving the listener paused forever.
      speechTimeout?.let { handler.removeCallbacks(it) }
      speechTimeout = Runnable {
        if (running && awaitingAppResponse) {
          try { tts?.stop() } catch (_: Exception) {}
          awaitingAppResponse = false
          speechTimeout = null
          publishState("speech_timeout", "Spoken reply timed out. Background wake listening has resumed.")
          startRecognizer()
        }
      }
      handler.postDelayed(speechTimeout!!, 60_000L)
      if (speakResult == TextToSpeech.ERROR) {
        speechTimeout?.let { handler.removeCallbacks(it) }
        speechTimeout = null
        awaitingAppResponse = false
        publishState("speech_unavailable", "The installed text-to-speech engine rejected this reply. Check its voice data and default engine.")
        scheduleRestart()
      }
    } catch (error: Exception) {
      publishState("error", error.message ?: "Background speech output failed.")
      awaitingAppResponse = false
      scheduleRestart()
    }
  }

  override fun onInit(status: Int) {
    ttsReady = status == TextToSpeech.SUCCESS
    if (ttsReady) {
      tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
        override fun onStart(utteranceId: String?) {}
        override fun onDone(utteranceId: String?) { handler.post { speechTimeout?.let { handler.removeCallbacks(it) }; speechTimeout = null; awaitingAppResponse = false; if (running) startRecognizer() } }
        @Deprecated("Deprecated in Java")
        override fun onError(utteranceId: String?) { handler.post { speechTimeout?.let { handler.removeCallbacks(it) }; speechTimeout = null; awaitingAppResponse = false; if (running) startRecognizer() } }
      })
      handler.post {
        val queued = pendingSpeech
        pendingSpeech = null
        if (queued != null && running) speak(queued.first, queued.second)
      }
    } else {
      pendingSpeech = null
      awaitingAppResponse = false
      publishState("speech_unavailable", "The phone text-to-speech engine could not initialize. Check its installed voice data.")
      if (running) scheduleRestart()
    }
  }

  private fun resumeAfterResponse() {
    if (!running) return
    awaitingAppResponse = false
    startRecognizer()
  }

  private fun stopVoiceService() {
    getSharedPreferences(PENDING_COMMAND_PREFS, Context.MODE_PRIVATE).edit()
      .putBoolean(VOICE_ENABLED_KEY, false)
      .commit()
    running = false
    serviceActive = false
    waitingForCommand = false
    awaitingAppResponse = false
    pendingSpeech = null
    speechTimeout?.let { handler.removeCallbacks(it) }
    speechTimeout = null
    speechTimeout?.let { handler.removeCallbacks(it) }
    speechTimeout = null
    handler.removeCallbacksAndMessages(null)
    try { recognizer?.cancel() } catch (_: Exception) {}
    try { recognizer?.destroy() } catch (_: Exception) {}
    recognizer = null
    try { tts?.stop() } catch (_: Exception) {}
    try { wakeLock?.let { if (it.isHeld) it.release() } } catch (_: Exception) {}
    wakeLock = null
    publishState("stopped", "Background wake listening stopped.")
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  private fun publishState(state: String, detail: String) {
    sendBroadcast(Intent(ACTION_STATE).setPackage(packageName)
      .putExtra(EXTRA_STATE, state).putExtra(EXTRA_DETAIL, detail))
  }

  private fun createChannel() {
    if (Build.VERSION.SDK_INT >= 26) {
      getSystemService(NotificationManager::class.java).createNotificationChannel(
        NotificationChannel(CHANNEL_ID, "SABI background voice", NotificationManager.IMPORTANCE_LOW)
      )
    }
  }

  private fun buildNotification(): Notification {
    val stop = PendingIntent.getService(
      this, 941, Intent(this, SabiBackgroundVoiceService::class.java).setAction(ACTION_STOP),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val launch = packageManager.getLaunchIntentForPackage(packageName)
    val openApp = launch?.let {
      PendingIntent.getActivity(
        this, 940, it.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    }
    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentTitle("SABI AI voice assistant is active")
      .setContentText("Listening for Hey SABI AI. Tap to reopen SABI; Stop ends microphone access.")
      .setContentIntent(openApp)
      .setOngoing(true)
      .addAction(android.R.drawable.ic_media_pause, "Stop listening", stop)
      .build()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onDestroy() {
    running = false
    serviceActive = false
    handler.removeCallbacksAndMessages(null)
    try { recognizer?.cancel() } catch (_: Exception) {}
    try { recognizer?.destroy() } catch (_: Exception) {}
    try { tts?.shutdown() } catch (_: Exception) {}
    try { wakeLock?.let { if (it.isHeld) it.release() } } catch (_: Exception) {}
    wakeLock = null
    super.onDestroy()
  }

  companion object {
    @Volatile var serviceActive: Boolean = false

    const val ACTION_START = "ai.sabi.assistant.voice.START"
    const val ACTION_STOP = "ai.sabi.assistant.voice.STOP"
    const val ACTION_SPEAK = "ai.sabi.assistant.voice.SPEAK"
    const val ACTION_RESUME = "ai.sabi.assistant.voice.RESUME"
    const val ACTION_COMMAND = "ai.sabi.assistant.voice.COMMAND"
    const val ACTION_STATE = "ai.sabi.assistant.voice.STATE"
    const val EXTRA_COMMAND = "command"
    const val EXTRA_STATE = "state"
    const val EXTRA_DETAIL = "detail"
    const val EXTRA_SPEAK_TEXT = "speakText"
    const val EXTRA_LANGUAGE = "speechInputLanguage"
    const val EXTRA_TTS_LANGUAGE = "spokenOutputLanguage"
    const val PENDING_COMMAND_PREFS = "sabi-background-voice"
    const val VOICE_ENABLED_KEY = "voice-enabled"
    const val VOICE_INPUT_LANGUAGE_KEY = "voice-input-language"
    const val VOICE_OUTPUT_LANGUAGE_KEY = "voice-output-language"
    const val PENDING_COMMAND_KEY = "pending-command"
    const val PENDING_COMMAND_TIME_KEY = "pending-command-time"
    const val PENDING_COMMAND_QUEUE_KEY = "pending-command-queue"
    private const val MAX_PENDING_COMMANDS = 10
    private const val CHANNEL_ID = "sabi-background-voice"
    private const val NOTIFICATION_ID = 9421
  }
}