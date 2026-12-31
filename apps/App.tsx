// Expo's default AppEntry resolves ../../App relative to its package path.
// In workspace installs that can resolve to apps/App.tsx. Forward it to the
// actual mobile application while keeping apps/mobile as the source of truth.
export { default } from "./mobile/App";
