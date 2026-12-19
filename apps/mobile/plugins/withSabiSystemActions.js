const { withAndroidManifest, withDangerousMod, withXcodeProject } = require("@expo/config-plugins");
const fs = require("fs");
const path = require("path");

const swiftSource = `import AppIntents
import Foundation

struct OpenSABIIntent: AppIntent {
    static var title: LocalizedStringResource = "Open SABI"
    static var description = IntentDescription("Open your SABI assistant.")
    static var openAppWhenRun = true

    func perform() async throws -> some IntentResult {
        .result()
    }
}

struct AskSABIIntent: AppIntent {
    static var title: LocalizedStringResource = "Ask SABI"
    static var description = IntentDescription("Send a prompt to your SABI assistant.")
    static var openAppWhenRun = true

    @Parameter(title: "What should I ask SABI?")
    var prompt: String

    func perform() async throws -> some IntentResult {
        var components = URLComponents()
        components.scheme = "sabi"
        components.host = "chat"
        components.queryItems = [URLQueryItem(name: "prompt", value: prompt)]
        guard let url = components.url else { throw SABIIntentError.invalidPrompt }
        return .result(opensIntent: OpenURLIntent(url))
    }
}

struct SABIShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: OpenSABIIntent(),
            phrases: ["Open SABI", "Start SABI with \\(.applicationName)"],
            shortTitle: "Open SABI",
            systemImageName: "sparkles"
        )
        AppShortcut(
            intent: AskSABIIntent(),
            phrases: ["Ask SABI with \\.$prompt", "Tell SABI \\.$prompt"],
            shortTitle: "Ask SABI",
            systemImageName: "message"
        )
    }
}

enum SABIIntentError: Error {
    case invalidPrompt
}
`;

const withSystemActions = (config) => {
  config = withAndroidManifest(config, (config) => {
    const app = config.modResults.manifest.application?.[0];
    if (app) {
      app["meta-data"] = app["meta-data"] || [];
      const exists = app["meta-data"].some((item) => item.$?.["android:name"] === "android.app.shortcuts");
      if (!exists) app["meta-data"].push({ $: { "android:name": "android.app.shortcuts", "android:resource": "@xml/shortcuts" } });
    }
    return config;
  });

  config = withDangerousMod(config, ["android", async (config) => {
    const xmlDir = path.join(config.modRequest.platformProjectRoot, "app", "src", "main", "res", "xml");
    fs.mkdirSync(xmlDir, { recursive: true });
    fs.writeFileSync(path.join(xmlDir, "shortcuts.xml"), `<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
  <capability android:name="actions.intent.OPEN_APP_FEATURE">
    <intent android:action="android.intent.action.VIEW" android:targetPackage="com.devspace.sabi" android:targetClass="com.devspace.sabi.MainActivity">
      <url-template android:value="sabi://chat" />
    </intent>
  </capability>
  <capability android:name="actions.intent.GET_THING">
    <intent android:action="android.intent.action.VIEW" android:targetPackage="com.devspace.sabi" android:targetClass="com.devspace.sabi.MainActivity">
      <url-template android:value="sabi://chat?prompt={query}" />
      <parameter android:name="thing.name" android:key="query" />
    </intent>
    <intent android:action="android.intent.action.VIEW" android:targetPackage="com.devspace.sabi" android:targetClass="com.devspace.sabi.MainActivity">
      <url-template android:value="sabi://chat" />
    </intent>
  </capability>
  <shortcut android:shortcutId="open_sabi" android:enabled="true" android:icon="@mipmap/ic_launcher" android:shortcutShortLabel="@string/sabi_shortcut_short" android:shortcutLongLabel="@string/sabi_shortcut_long">
    <intent android:action="android.intent.action.VIEW" android:targetPackage="com.devspace.sabi" android:targetClass="com.devspace.sabi.MainActivity">
      <data android:scheme="sabi" android:host="chat" />
    </intent>
  </shortcut>
</shortcuts>`);
    return config;
  }]);

  config = withDangerousMod(config, ["ios", async (config) => {
    const iosRoot = config.modRequest.platformProjectRoot;
    fs.writeFileSync(path.join(iosRoot, "SABIAppIntents.swift"), swiftSource);
    return config;
  }]);

  config = withXcodeProject(config, (config) => {
    const project = config.modResults;
    const filePath = "SABIAppIntents.swift";
    const sources = project.pbxGroupByName("Sources");
    try {
      project.addSourceFile(filePath, { target: project.getFirstTarget().uuid }, sources?.uuid);
    } catch (_) {
      // The project may already contain this source on a later prebuild.
    }
    return config;
  });

  return config;
};
module.exports = withSystemActions;
