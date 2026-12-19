package com.devspace.sabiassistant

import android.os.Bundle
import android.content.Intent
import android.net.Uri
import android.service.voice.VoiceInteractionSession
import android.service.voice.VoiceInteractionSessionService

class SabiVoiceInteractionSessionService : VoiceInteractionSessionService() {
  override fun onNewSession(args: Bundle): VoiceInteractionSession {
    return SabiVoiceInteractionSession(this)
  }
}

class SabiVoiceInteractionSession(context: android.content.Context) : VoiceInteractionSession(context) {
  override fun onShow(args: Bundle?, showFlags: Int) {
    super.onShow(args, showFlags)
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("sabi://chat?assistant=1")).apply {
      setClassName(context.packageName, "com.devspace.sabi.MainActivity")
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }
    context.startActivity(intent)
    finish()
  }
}
