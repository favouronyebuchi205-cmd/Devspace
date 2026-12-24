package expo.modules.sabiandroidvoice

import android.content.Intent
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.bridge.Arguments

/**
 * Runs the registered React Native headless task after a wake phrase command.
 * HeadlessJsTaskService acquires a CPU wake lock while JavaScript performs local inference.
 */
class SabiBackgroundVoiceTaskService : HeadlessJsTaskService() {
  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig? {
    val extras = intent?.extras ?: return null
    return HeadlessJsTaskConfig(
      "SabiBackgroundVoiceTask",
      Arguments.fromBundle(extras),
      120_000,
      true
    )
  }
}
