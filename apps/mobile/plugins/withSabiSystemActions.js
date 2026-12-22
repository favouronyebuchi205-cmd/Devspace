const { withAndroidManifest, withDangerousMod, withXcodeProject } = require("@expo/config-plugins");
const fs = require("fs");
const path = require("path");

const swiftSource = `import AppIntents
import Foundation

struct OpenSABIIntent: AppIntent {
    static var title: LocalizedStringResource = "Open SABI"
    static var description = IntentDescription("Open your SABI assistant.")
    static var openAppWhenRun = true

    func perform() async throws -> some IntentResult { .result() }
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
            phrases: ["Open \\(.applicationName)", "Start \\(.applicationName)"],
            shortTitle: "Open SABI",
            systemImageName: "sparkles"
        ),
        AppShortcut(
            intent: AskSABIIntent(),
            phrases: ["Ask \\(.applicationName) with \\(\\.$prompt)", "Tell \\(.applicationName) \\(\\.$prompt)"],
            shortTitle: "Ask SABI",
            systemImageName: "message"
        )
    }
}

enum SABIIntentError: Error { case invalidPrompt }
`;

module.exports = function withSabiSystemActions(config) {
  config = withAndroidManifest(config, (config) => {
    const application = config.modResults.manifest.application?.[0];
    const launcher = application?.activity?.find((activity) =>
      activity["intent-filter"]?.some((filter) =>
        filter.action?.some((action) => action.$?.["android:name"] === "android.intent.action.MAIN") &&
        filter.category?.some((category) => category.$?.["android:name"] === "android.intent.category.LAUNCHER")
      )
    );
    if (launcher) {
      launcher["meta-data"] = launcher["meta-data"] || [];
      const exists = launcher["meta-data"].some((item) => item.$?.["android:name"] === "android.app.shortcuts");
      if (!exists) launcher["meta-data"].push({
        $: { "android:name": "android.app.shortcuts", "android:resource": "@xml/shortcuts" }
      });
    }
    if (application) {
      application.service = application.service || [];
      const voiceService = "com.devspace.sabiassistant.SabiVoiceInteractionService";
      const sessionService = "com.devspace.sabiassistant.SabiVoiceInteractionSessionService";
      if (!application.service.some((service) => service.$?.["android:name"] === voiceService)) {
        application.service.push({
          $: {
            "android:name": voiceService,
            "android:label": "@string/app_name",
            "android:permission": "android.permission.BIND_VOICE_INTERACTION",
            "android:exported": "true",
            "android:process": ":sabi_interactor"
          },
          "meta-data": [{ $: { "android:name": "android.voice_interaction", "android:resource": "@xml/voice_interaction_service" } }],
          "intent-filter": [{ action: [{ $: { "android:name": "android.service.voice.VoiceInteractionService" } }] }]
        });
      }
      if (!application.service.some((service) => service.$?.["android:name"] === sessionService)) {
        application.service.push({
          $: {
            "android:name": sessionService,
            "android:label": "@string/app_name",
            "android:permission": "android.permission.BIND_VOICE_INTERACTION",
            "android:exported": "true",
            "android:process": ":sabi_session"
          },
          "intent-filter": [{ action: [{ $: { "android:name": "android.service.voice.VoiceInteractionSessionService" } }] }]
        });
      }
      const recognitionService = "com.devspace.sabiassistant.SabiRecognitionService";
      if (!application.service.some((service) => service.$?.["android:name"] === recognitionService)) {
        application.service.push({
          $: {
            "android:name": recognitionService,
            "android:label": "@string/app_name",
            "android:exported": "true",
            "android:permission": "android.permission.BIND_SPEECH_RECOGNITION"
          },
          "meta-data": [{ $: { "android:name": "android.speech", "android:resource": "@xml/recognition_service" } }],
          "intent-filter": [{
            action: [{ $: { "android:name": "android.speech.RecognitionService" } }],
            category: [{ $: { "android:name": "android.intent.category.DEFAULT" } }]
          }]
        });
      }
    }
    return config;
  });

  config = withDangerousMod(config, ["android", async (config) => {
    const xmlDir = path.join(config.modRequest.platformProjectRoot, "app", "src", "main", "res", "xml");
    fs.mkdirSync(xmlDir, { recursive: true });
    fs.writeFileSync(path.join(xmlDir, "shortcuts.xml"), `<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
  <capability android:name="actions.intent.GET_THING">
    <intent android:action="android.intent.action.VIEW">
      <url-template android:value="sabi://chat?prompt={query}" />
      <parameter android:name="thing.name" android:key="query" />
    </intent>
    <intent android:action="android.intent.action.VIEW">
      <url-template android:value="sabi://chat" />
    </intent>
  </capability>
</shortcuts>`);
    fs.writeFileSync(path.join(xmlDir, "voice_interaction_service.xml"), `<?xml version="1.0" encoding="utf-8"?>
<voice-interaction-service xmlns:android="http://schemas.android.com/apk/res/android"
  android:sessionService="com.devspace.sabiassistant.SabiVoiceInteractionSessionService"
  android:recognitionService="com.devspace.sabiassistant.SabiRecognitionService"
  android:supportsAssist="true"
  android:supportsLaunchVoiceAssistFromKeyguard="false"
  android:supportsLocalInteraction="true" />`);
    fs.writeFileSync(path.join(xmlDir, "recognition_service.xml"), `<?xml version="1.0" encoding="utf-8"?>
<recognition-service xmlns:android="http://schemas.android.com/apk/res/android" android:label="@string/app_name" />`);
    return config;
  }]);

  config = withDangerousMod(config, ["ios", async (config) => {
    fs.writeFileSync(path.join(config.modRequest.platformProjectRoot, "SABIAppIntents.swift"), swiftSource);
    return config;
  }]);

  config = withXcodeProject(config, (config) => {
    const project = config.modResults;
    try {
      project.addSourceFile("SABIAppIntents.swift", { target: project.getFirstTarget().uuid });
    } catch (error) {
      // Avoid duplicate project references on repeated prebuilds.
    }
    return config;
  });

  return config;
};
