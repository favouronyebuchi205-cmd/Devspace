const fs = require("fs");
const path = require("path");
const {
  withDangerousMod,
  withEntitlementsPlist,
  withXcodeProject
} = require("@expo/config-plugins");

const EXTENSION_NAME = "SabiScreenBroadcast";
const APP_GROUP = "group.ai.sabi.assistant";

module.exports = function withSabiIOSBroadcast(config) {
  config = withEntitlementsPlist(config, (mod) => {
    const groups = mod.modResults["com.apple.security.application-groups"] || [];
    if (!groups.includes(APP_GROUP)) groups.push(APP_GROUP);
    mod.modResults["com.apple.security.application-groups"] = groups;
    return mod;
  });

  config = withDangerousMod(config, ["ios", async (mod) => {
    const projectRoot = mod.modRequest.platformProjectRoot;
    const destination = path.join(projectRoot, EXTENSION_NAME);
    const source = path.join(__dirname, "ios-extension");
    fs.mkdirSync(destination, { recursive: true });
    for (const file of ["SampleHandler.swift", "Info.plist", "SabiScreenBroadcast.entitlements"]) {
      fs.copyFileSync(path.join(source, file), path.join(destination, file));
    }
    return mod;
  }]);

  config = withXcodeProject(config, (mod) => {
    const project = mod.modResults;
    const objects = project.hash.project.objects;
    objects.PBXTargetDependency = objects.PBXTargetDependency || {};
    objects.PBXContainerItemProxy = objects.PBXContainerItemProxy || {};

    const extensionBundleId = `${mod.ios?.bundleIdentifier || "ai.sabi.assistant"}.${EXTENSION_NAME.toLowerCase()}`;
    const existing = Object.values(objects.PBXNativeTarget || {}).some((target) =>
      target && typeof target === "object" && String(target.name || "").replace(/^"|"$/g, "") === EXTENSION_NAME
    );

    if (!existing) {
      const target = project.addTarget(
        EXTENSION_NAME,
        "app_extension",
        EXTENSION_NAME,
        extensionBundleId
      );

      project.addBuildPhase([], "PBXSourcesBuildPhase", "Sources", target.uuid);
      project.addBuildPhase([], "PBXResourcesBuildPhase", "Resources", target.uuid);
      const group = project.pbxCreateGroup(EXTENSION_NAME, EXTENSION_NAME);
      project.addFile(`${EXTENSION_NAME}/Info.plist`, group);
      project.addFile(`${EXTENSION_NAME}/SabiScreenBroadcast.entitlements`, group);
      project.addSourceFile(
        `${EXTENSION_NAME}/SampleHandler.swift`,
        { target: target.uuid },
        group
      );

      const configurations = project.pbxXCBuildConfigurationSection();
      for (const key of Object.keys(configurations)) {
        const settings = configurations[key]?.buildSettings;
        if (!settings || settings.PRODUCT_NAME !== `"${EXTENSION_NAME}"`) continue;
        settings.CLANG_ENABLE_MODULES = "YES";
        settings.INFOPLIST_FILE = `"${EXTENSION_NAME}/Info.plist"`;
        settings.CODE_SIGN_ENTITLEMENTS = `"${EXTENSION_NAME}/SabiScreenBroadcast.entitlements"`;
        settings.CODE_SIGN_STYLE = "Automatic";
        settings.CURRENT_PROJECT_VERSION = String(mod.ios?.buildNumber || "1");
        settings.MARKETING_VERSION = String(mod.version || "1.0.0");
        settings.GENERATE_INFOPLIST_FILE = "NO";
        settings.PRODUCT_BUNDLE_IDENTIFIER = `"${extensionBundleId}"`;
        settings.SWIFT_VERSION = "5.0";
        settings.IPHONEOS_DEPLOYMENT_TARGET = "15.1";
        settings.APPLICATION_EXTENSION_API_ONLY = "YES";
        settings.SKIP_INSTALL = "YES";
        settings.TARGETED_DEVICE_FAMILY = '"1,2"';
      }
    }

    mod.extra = mod.extra || {};
    mod.extra.eas = mod.extra.eas || {};
    mod.extra.eas.build = mod.extra.eas.build || {};
    mod.extra.eas.build.experimental = mod.extra.eas.build.experimental || {};
    mod.extra.eas.build.experimental.ios = mod.extra.eas.build.experimental.ios || {};
    const extensions = mod.extra.eas.build.experimental.ios.appExtensions || [];
    if (!extensions.some((item) => item.targetName === EXTENSION_NAME)) {
      extensions.push({
        targetName: EXTENSION_NAME,
        bundleIdentifier: extensionBundleId,
        entitlements: { "com.apple.security.application-groups": [APP_GROUP] }
      });
    }
    mod.extra.eas.build.experimental.ios.appExtensions = extensions;
    return mod;
  });

  return config;
};
