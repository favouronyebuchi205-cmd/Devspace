package com.devspace.sabiassistant

import android.app.Activity
import android.app.role.RoleManager
import android.content.Intent
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class SabiAssistantModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SabiAssistant")

    Function("requestDefaultAssistantRole") {
      val activity: Activity = appContext.currentActivity
        ?: throw IllegalStateException("SABI needs an active screen to request the assistant role.")

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        val roleManager = activity.getSystemService(RoleManager::class.java)
        if (roleManager != null && roleManager.isRoleAvailable(RoleManager.ROLE_ASSISTANT)) {
          activity.startActivityForResult(
            roleManager.createRequestRoleIntent(RoleManager.ROLE_ASSISTANT),
            9320
          )
          return@Function true
        }
      }

      activity.startActivity(Intent(Settings.ACTION_VOICE_INPUT_SETTINGS))
      true
    }
  }
}
