package com.devspace.sabiassistant

import android.os.Bundle
import android.content.Intent
import android.net.Uri
import android.graphics.Bitmap
import android.os.Handler
import android.os.Looper
import android.service.voice.VoiceInteractionSession
import android.service.voice.VoiceInteractionSessionService
import android.content.Context
import java.io.File
import java.io.FileOutputStream

class SabiVoiceInteractionSessionService : VoiceInteractionSessionService() {
  override fun onNewSession(args: Bundle): VoiceInteractionSession {
    return SabiVoiceInteractionSession(this)
  }
}

class SabiVoiceInteractionSession(context: Context) : VoiceInteractionSession(context) {
  private val appContext = context
  private val handler = Handler(Looper.getMainLooper())
  private var launchedToApp = false
  private val launchFallback = Runnable {
    if (!launchedToApp) {
      launchedToApp = true
      openSabi("sabi://chat?assistant=1")
    }
  }

  override fun onShow(args: Bundle?, showFlags: Int) {
    super.onShow(args, showFlags)
    if ((showFlags and VoiceInteractionSession.SHOW_WITH_SCREENSHOT) != 0) {
      handler.postDelayed(launchFallback, 900)
    } else {
      launchedToApp = true
      openSabi("sabi://chat?assistant=1")
    }
    handler.postDelayed({ finish() }, 4000)
  }

  override fun onHandleScreenshot(screenshot: Bitmap?) {
    try {
      if (screenshot == null) return
      val file = File(appContext.cacheDir, "sabi-assist-screen-" + System.currentTimeMillis() + ".jpg")
      FileOutputStream(file).use { output ->
        screenshot.compress(Bitmap.CompressFormat.JPEG, 72, output)
      }
      val screenUri = Uri.fromFile(file).toString()
      if (!launchedToApp) {
        launchedToApp = true
        handler.removeCallbacks(launchFallback)
        openSabi("sabi://chat?assistant=1&screenUri=" + Uri.encode(screenUri))
      } else {
        openSabi("sabi://chat?screenUri=" + Uri.encode(screenUri))
      }
    } finally {
      finish()
    }
  }

  private fun openSabi(uri: String) {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(uri)).apply {
      setClassName(appContext.packageName, "com.devspace.sabi.MainActivity")
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }
    appContext.startActivity(intent)
  }
}
