package expo.modules.sabiandroidvoice

import android.content.Intent
import android.content.Context
import android.app.NotificationManager
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.bridge.Arguments

/**
 * Runs the registered React Native headless task after a wake phrase command.
 * HeadlessJsTaskService acquires a CPU wake lock while JavaScript performs local inference.
 */
class SabiBackgroundVoiceTaskService : HeadlessJsTaskService() {
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    publishState("background_processing")
    return super.onStartCommand(intent, flags, startId)
  }

  private fun publishState(state: String) {
    getSharedPreferences("sabi_voice_listener", Context.MODE_PRIVATE)
      .edit()
      .putString("state", state)
      .apply()
    sendBroadcast(
      Intent("expo.modules.sabiandroidvoice.STATE")
        .setPackage(packageName)
        .putExtra("state", state)
    )
  }

  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig? {
    val extras = intent?.extras ?: return null
    return HeadlessJsTaskConfig(
      "SabiBackgroundVoiceTask",
      Arguments.fromBundle(extras),
      120_000,
      true
    )
  }

  override fun onHeadlessJsTaskFinish(taskId: Int) {
    super.onHeadlessJsTaskFinish(taskId)
    publishState("background_reply_complete")
    sendBroadcast(Intent(SabiVoiceWakeService.ACTION_BACKGROUND_TASK_FINISHED).setPackage(packageName))
    (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(8612)
  }
}
