package expo.modules.sabiscreencapture

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Path
import android.os.Bundle
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

/**
 * Explicitly user-enabled Android accessibility bridge.
 * No event contents are recorded or transmitted. Actions are invoked only by
 * foreground SABI UI after an individual confirmation.
 */
class SabiAccessibilityService : AccessibilityService() {
  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    // Deliberately do not inspect or retain other-app content in the background.
  }

  override fun onInterrupt() = Unit

  fun performSabiGlobalAction(action: String): Boolean {
    val id = when (action) {
      "back" -> GLOBAL_ACTION_BACK
      "home" -> GLOBAL_ACTION_HOME
      "recents" -> GLOBAL_ACTION_RECENTS
      "notifications" -> GLOBAL_ACTION_NOTIFICATIONS
      "quick_settings" -> GLOBAL_ACTION_QUICK_SETTINGS
      else -> return false
    }
    return performGlobalAction(id)
  }

  fun tapScreen(x: Float, y: Float, callback: (Boolean) -> Unit) {
    val path = Path().apply { moveTo(x, y) }
    val gesture = GestureDescription.Builder()
      .addStroke(GestureDescription.StrokeDescription(path, 0, 80))
      .build()
    dispatchGesture(gesture, object : GestureResultCallback() {
      override fun onCompleted(gestureDescription: GestureDescription?) = callback(true)
      override fun onCancelled(gestureDescription: GestureDescription?) = callback(false)
    }, null)
  }

  fun typeIntoFocusedField(value: String): Boolean {
    if (value.length > 4000) return false
    val root = rootInActiveWindow ?: return false
    val focused: AccessibilityNodeInfo? = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
    return try {
      if (focused?.isPassword == true) return false
      focused?.performAction(
        AccessibilityNodeInfo.ACTION_SET_TEXT,
        Bundle().apply { putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, value) }
      ) == true
    } finally {
      focused?.recycle()
      root.recycle()
    }
  }

  companion object {
    @Volatile var active: SabiAccessibilityService? = null
      private set

    fun isConnected(): Boolean = active != null
  }

  override fun onServiceConnected() {
    super.onServiceConnected()
    active = this
  }

  override fun onDestroy() {
    if (active === this) active = null
    super.onDestroy()
  }
}
