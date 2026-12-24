const { withAndroidManifest } = require("expo/config-plugins");

module.exports = function withSabiAndroidVoice(config) {
  return withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    const permissions = manifest["uses-permission"] ?? [];
    const required = [
      "android.permission.RECORD_AUDIO",
      "android.permission.FOREGROUND_SERVICE",
      "android.permission.FOREGROUND_SERVICE_MICROPHONE",
      "android.permission.POST_NOTIFICATIONS",
      "android.permission.WAKE_LOCK"
    ];
    for (const name of required) {
      if (!permissions.some((item) => item.$?.["android:name"] === name)) {
        permissions.push({ $: { "android:name": name } });
      }
    }
    manifest["uses-permission"] = permissions;
    const application = manifest.application?.[0];
    if (!application) throw new Error("SABI AI voice service requires an Android application manifest.");
    application.service = application.service ?? [];
    const serviceName = "expo.modules.sabiandroidvoice.SabiVoiceWakeService";
    if (!application.service.some((item) => item.$?.["android:name"] === serviceName)) {
      application.service.push({
        $: {
          "android:name": serviceName,
          "android:exported": "false",
          "android:foregroundServiceType": "microphone",
          "android:stopWithTask": "true"
        }
      });
    }
    const taskServiceName = "expo.modules.sabiandroidvoice.SabiBackgroundVoiceTaskService";
    if (!application.service.some((item) => item.$?.["android:name"] === taskServiceName)) {
      application.service.push({
        $: {
          "android:name": taskServiceName,
          "android:exported": "false"
        }
      });
    }
    return mod;
  });
};
