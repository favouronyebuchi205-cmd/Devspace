// Expo's Android Gradle bundle task may resolve the default AppEntry.js
// from the monorepo-level node_modules directory. That entry imports ../../App,
// which resolves to this repository root. Keep the canonical app in apps/mobile
// and forward the fallback entry here so release bundling works in either mode.
export { default } from "./apps/mobile/App";
