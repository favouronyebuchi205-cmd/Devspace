package expo.modules.sabiscreencapture

import android.app.Notification
import android.app.PendingIntent
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.app.RemoteInput
import android.content.Intent
import android.os.Bundle
import java.util.concurrent.ConcurrentHashMap

data class SabiMessageNotification(
  val key: String,
  val packageName: String,
  val title: String,
  val text: String,
  val postedAt: Long
)

class SabiNotificationListenerService : NotificationListenerService() {
  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    if (sbn == null || sbn.packageName !in SUPPORTED_PACKAGES) return
    if (!getSharedPreferences("sabi-control-centre", MODE_PRIVATE).getBoolean("messaging_enabled", false)) return
    val notification = sbn.notification ?: return
    val extras = notification.extras ?: return
    val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.take(160) ?: return
    val text = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
      ?: extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()
      ?: return
    if (text.isBlank()) return

    val actions = notification.actions ?: emptyArray()
    val replyAction = actions.firstOrNull { action ->
      action.remoteInputs?.any { it.allowFreeFormInput } == true
    }
    synchronized(lock) {
      messages[sbn.key] = SabiMessageNotification(sbn.key, sbn.packageName, title, text.take(4000), sbn.postTime)
      if (replyAction != null) replyTargets[sbn.key] = replyAction
      while (messages.size > 30) {
        val oldest = messages.values.minByOrNull { it.postedAt } ?: break
        messages.remove(oldest.key)
        replyTargets.remove(oldest.key)
      }
    }
    sendBroadcast(Intent(ACTION_UPDATED).setPackage(packageName))
  }

  override fun onNotificationRemoved(sbn: StatusBarNotification?) {
    if (sbn == null) return
    synchronized(lock) {
      messages.remove(sbn.key)
      replyTargets.remove(sbn.key)
    }
    sendBroadcast(Intent(ACTION_UPDATED).setPackage(packageName))
  }

  fun reply(key: String, text: String): Boolean {
    if (text.isBlank() || text.length > 4000) return false
    val action = synchronized(lock) { replyTargets[key] } ?: return false
    val remoteInput = action.remoteInputs?.firstOrNull { it.allowFreeFormInput } ?: return false
    return try {
      val intent = Intent()
      val results = Bundle().apply { putCharSequence(remoteInput.resultKey, text) }
      RemoteInput.addResultsToIntent(arrayOf(remoteInput), intent, results)
      action.actionIntent.send(this, 0, intent)
      true
    } catch (_: PendingIntent.CanceledException) {
      false
    } catch (_: Exception) {
      false
    }
  }

  companion object {
    const val ACTION_UPDATED = "expo.modules.sabiscreencapture.MESSAGE_NOTIFICATIONS_UPDATED"
    private val lock = Any()
    private val messages = LinkedHashMap<String, SabiMessageNotification>()
    private val replyTargets = ConcurrentHashMap<String, Notification.Action>()
    private val SUPPORTED_PACKAGES = setOf(
      "com.whatsapp",
      "org.telegram.messenger",
      "com.facebook.orca",
      "com.google.android.apps.messaging",
      "com.android.mms"
    )

    fun snapshot(): List<SabiMessageNotification> = synchronized(lock) {
      messages.values.sortedByDescending { it.postedAt }.toList()
    }

    fun isConnected(): Boolean = instance != null
    fun sendReply(key: String, text: String): Boolean = instance?.reply(key, text) ?: false
    fun replyableKeys(): Set<String> = synchronized(lock) { replyTargets.keys.toSet() }
    fun clearCache() = synchronized(lock) {
      messages.clear()
      replyTargets.clear()
    }
    @Volatile private var instance: SabiNotificationListenerService? = null
  }

  override fun onListenerConnected() {
    super.onListenerConnected()
    instance = this
  }

  override fun onListenerDisconnected() {
    if (instance === this) instance = null
    super.onListenerDisconnected()
  }
}
