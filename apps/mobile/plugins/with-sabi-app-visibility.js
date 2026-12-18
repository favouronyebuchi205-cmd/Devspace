const { withAndroidManifest } = require("@expo/config-plugins");

module.exports = function withSabiAppVisibility(config) {
  return withAndroidManifest(config, config => {
    const manifest = config.modResults.manifest;
    manifest.queries = manifest.queries || [{}];
    const queries = manifest.queries[0];
    queries.intent = queries.intent || [];
    const alreadyPresent = queries.intent.some(item =>
      item.action?.some(action => action.$?.["android:name"] === "android.intent.action.MAIN") &&
      item.category?.some(category => category.$?.["android:name"] === "android.intent.category.LAUNCHER")
    );
    if (!alreadyPresent) {
      queries.intent.push({
        action: [{ $: { "android:name": "android.intent.action.MAIN" } }],
        category: [{ $: { "android:name": "android.intent.category.LAUNCHER" } }],
      });
    }
    return config;
  });
};
