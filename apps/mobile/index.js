import { registerRootComponent } from "expo";
import App from "./App";

// Use an app-local entrypoint so Metro resolves the application from
// apps/mobile instead of assuming an App file exists at the monorepo root.
registerRootComponent(App);
