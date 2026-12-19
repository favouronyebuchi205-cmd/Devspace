package expo.modules.sabidevicebridge

import android.service.voice.VoiceInteractionSession
import android.service.voice.VoiceInteractionSessionService

class SabiVoiceInteractionSessionService : VoiceInteractionSessionService() {
  override fun onNewSession(args: android.os.Bundle?): VoiceInteractionSession {
    return SabiVoiceInteractionSession(this)
  }
}
