const { withAndroidManifest, withAppBuildGradle } = require("expo/config-plugins");

const withSabiScreenCapture = (config) =>
  withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    const permissions = manifest["uses-permission"] ?? [];
    const required = [
      "android.permission.FOREGROUND_SERVICE",
      "android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION",
      "android.permission.POST_NOTIFICATIONS"
    ];
    for (const name of required) {
      if (!permissions.some((item) => item.$?.["android:name"] === name)) {
        permissions.push({ $: { "android:name": name } });
      }
    }
    manifest["uses-permission"] = permissions;

    const application = manifest.application?.[0];
    if (!application) throw new Error("SABI screen capture requires an Android application manifest.");
    application.service = application.service ?? [];
    const serviceName = "expo.modules.sabiscreencapture.ScreenCaptureService";
    if (!application.service.some((item) => item.$?.["android:name"] === serviceName)) {
      application.service.push({
        $: {
          "android:name": serviceName,
          "android:exported": "false",
          "android:foregroundServiceType": "mediaProjection"
        }
      });
    }
    return mod;
  });

module.exports = withSabiScreenCapture;
