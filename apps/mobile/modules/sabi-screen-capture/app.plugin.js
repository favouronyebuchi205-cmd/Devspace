const { withAndroidManifest, withAppBuildGradle, withGradleProperties, withSettingsGradle } = require("expo/config-plugins");

const withSabiScreenCapture = (config) => {
  config = withSettingsGradle(config, (mod) => {
    const current = mod.modResults.contents;
    if (!current.includes('id("expo-autolinking-settings")') || !current.includes("expoAutolinking.useExpoModules()")) {
      mod.modResults.contents = `pluginManagement {
  def reactNativeGradlePlugin = new File(
    providers.exec {
      workingDir(rootDir)
      commandLine("node", "--print", "require.resolve('@react-native/gradle-plugin/package.json', { paths: [require.resolve('react-native/package.json')] })")
    }.standardOutput.asText.get().trim()
  ).getParentFile().absolutePath
  includeBuild(reactNativeGradlePlugin)

  def expoPluginsPath = new File(
    providers.exec {
      workingDir(rootDir)
      commandLine("node", "--print", "require.resolve('expo-modules-autolinking/package.json', { paths: [require.resolve('expo/package.json')] })")
    }.standardOutput.asText.get().trim(),
    "../android/expo-gradle-plugin"
  ).absolutePath
  includeBuild(expoPluginsPath)
}

plugins {
  id("com.facebook.react.settings")
  id("expo-autolinking-settings")
}

extensions.configure(com.facebook.react.ReactSettingsExtension) { ex ->
  if (System.getenv('EXPO_USE_COMMUNITY_AUTOLINKING') == '1') {
    ex.autolinkLibrariesFromCommand()
  } else {
    ex.autolinkLibrariesFromCommand(expoAutolinking.rnConfigCommand)
  }
}
expoAutolinking.useExpoModules()

rootProject.name = 'SABIAI'

expoAutolinking.useExpoVersionCatalog()

include ':app'
includeBuild(expoAutolinking.reactNativeGradlePlugin)
`;
    }
    return mod;
  });

  config = withGradleProperties(config, (mod) => {
    const required = {
      RNLlama_compileSdkVersion: "36",
      RNLlama_minSdkVersion: "24",
      RNLlama_targetSdkVersion: "36",
      RNLlama_ndkVersion: "27.1.12297006"
    };
    for (const [key, value] of Object.entries(required)) {
      const existing = mod.modResults.find((item) => item.type === "property" && item.key === key);
      if (existing) existing.value = value;
      else mod.modResults.push({ type: "property", key, value });
    }
    return mod;
  });

  config = withAppBuildGradle(config, (mod) => {
    const lines = mod.modResults.contents.split("\n");
    const rewritten = lines.map((line) => {
      const trimmed = line.trim();
      if (trimmed.startsWith("entryFile = file([")) {
        return '  entryFile = file("../../../../node_modules/expo/AppEntry.js")';
      }
      if (trimmed.startsWith("reactNativeDir = new File([")) {
        return '  reactNativeDir = file("../../../../node_modules/react-native")';
      }
      if (trimmed.startsWith("codegenDir = new File([")) {
        return '  codegenDir = file("../../../../node_modules/@react-native/codegen")';
      }
      if (trimmed.startsWith("hermesCommand = new File([")) {
        return '  hermesCommand = file("../../../../node_modules/react-native/sdks/hermesc/%OS-BIN%/hermesc").absolutePath';
      }
      return line;
    });
    mod.modResults.contents = rewritten.join("\n");
    return mod;
  });

  return withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    const permissions = manifest["uses-permission"] ?? [];
    const required = [
      "android.permission.FOREGROUND_SERVICE",
      "android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION",
      "android.permission.FOREGROUND_SERVICE_MICROPHONE",
      "android.permission.RECORD_AUDIO",
      "android.permission.WAKE_LOCK",
      "android.permission.POST_NOTIFICATIONS"
    ];
    for (const name of required) {
      if (!permissions.some((item) => item.$?.["android:name"] === name)) {
        permissions.push({ $: { "android:name": name } });
      }
    }
    manifest["uses-permission"] = permissions;

    manifest.queries = manifest.queries ?? [];
    const hasLauncherQuery = manifest.queries.some((query) =>
      query.intent?.some((intent) =>
        intent.action?.some((item) => item.$?.["android:name"] === "android.intent.action.MAIN") &&
        intent.category?.some((item) => item.$?.["android:name"] === "android.intent.category.LAUNCHER")
      )
    );
    if (!hasLauncherQuery) {
      manifest.queries.push({
        intent: [{
          action: [{ $: { "android:name": "android.intent.action.MAIN" } }],
          category: [{ $: { "android:name": "android.intent.category.LAUNCHER" } }]
        }]
      });
    }

    const application = manifest.application?.[0];
    if (!application) throw new Error("SABI screen capture requires an Android application manifest.");
    application.service = application.service ?? [];
    const voiceServiceName = "expo.modules.sabiscreencapture.SabiBackgroundVoiceService";
    if (!application.service.some((item) => item.$?.["android:name"] === voiceServiceName)) {
      application.service.push({
        $: {
          "android:name": voiceServiceName,
          "android:exported": "false",
          "android:foregroundServiceType": "microphone"
        }
      });
    }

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

    const accessibilityName = "expo.modules.sabiscreencapture.SabiAccessibilityService";
    if (!application.service.some((item) => item.$?.["android:name"] === accessibilityName)) {
      application.service.push({
        $: {
          "android:name": accessibilityName,
          "android:label": "SABI AI device actions",
          "android:permission": "android.permission.BIND_ACCESSIBILITY_SERVICE",
          "android:exported": "true"
        },
        "intent-filter": [{
          action: [{ $: { "android:name": "android.accessibilityservice.AccessibilityService" } }]
        }],
        "meta-data": [{
          $: {
            "android:name": "android.accessibilityservice",
            "android:resource": "@xml/sabi_accessibility_service_config"
          }
        }]
      });
    }

    const notificationListenerName = "expo.modules.sabiscreencapture.SabiNotificationListenerService";
    if (!application.service.some((item) => item.$?.["android:name"] === notificationListenerName)) {
      application.service.push({
        $: {
          "android:name": notificationListenerName,
          "android:label": "SABI AI message notifications",
          "android:permission": "android.permission.BIND_NOTIFICATION_LISTENER_SERVICE",
          "android:exported": "true"
        },
        "intent-filter": [{
          action: [{ $: { "android:name": "android.service.notification.NotificationListenerService" } }]
        }]
      });
    }
    return mod;
  });
};

module.exports = withSabiScreenCapture;
