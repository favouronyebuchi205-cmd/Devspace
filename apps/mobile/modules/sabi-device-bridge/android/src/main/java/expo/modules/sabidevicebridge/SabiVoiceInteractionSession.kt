package expo.modules.sabidevicebridge

import android.content.Context
import android.content.Intent
import android.service.voice.VoiceInteractionSession

/**
 * The Android assistant session hands control to SABI's normal, visible app UI.
 * It does not record audio or perform background actions by itself.
 */
class SabiVoiceInteractionSession(context: Context) : VoiceInteractionSession(context) {
  override fun onShow(args: android.os.Bundle?, showFlags: Int) {
    super.onShow(args, showFlags)
    val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
    if (launchIntent != null) {
      launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      context.startActivity(launchIntent)
    }
    hide()
  }
}
