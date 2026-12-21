package com.devspace.sabiassistant

import android.content.Intent
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognitionService
import android.speech.SpeechRecognizer

class SabiRecognitionService : RecognitionService() {
  private var recognizer: SpeechRecognizer? = null

  override fun onStartListening(recognizerIntent: Intent, listener: Callback) {
    destroyRecognizer()
    val speech = SpeechRecognizer.createSpeechRecognizer(this)
    recognizer = speech
    speech.setRecognitionListener(object : RecognitionListener {
      override fun onReadyForSpeech(params: Bundle?) { listener.readyForSpeech(params ?: Bundle()) }
      override fun onBeginningOfSpeech() { listener.beginningOfSpeech() }
      override fun onRmsChanged(rmsdB: Float) { listener.rmsChanged(rmsdB) }
      override fun onBufferReceived(buffer: ByteArray?) { if (buffer != null) listener.bufferReceived(buffer) }
      override fun onEndOfSpeech() { listener.endOfSpeech() }
      override fun onError(error: Int) {
        listener.error(error)
        destroyRecognizer()
      }
      override fun onResults(results: Bundle?) {
        listener.results(results ?: Bundle())
        destroyRecognizer()
      }
      override fun onPartialResults(partialResults: Bundle?) {
        listener.partialResults(partialResults ?: Bundle())
      }
      override fun onEvent(eventType: Int, params: Bundle?) {
        listener.event(eventType, params ?: Bundle())
      }
    })
    speech.startListening(recognizerIntent)
  }

  override fun onStopListening(listener: Callback) {
    recognizer?.stopListening()
  }

  override fun onCancel(listener: Callback) {
    recognizer?.cancel()
    destroyRecognizer()
  }

  private fun destroyRecognizer() {
    recognizer?.destroy()
    recognizer = null
  }

  override fun onDestroy() {
    destroyRecognizer()
    super.onDestroy()
  }
}
