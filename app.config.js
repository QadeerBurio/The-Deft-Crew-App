const fs = require("fs");
const path = require("path");

module.exports = ({ config }) => {
  const appID = String(process.env.META_APP_ID || "").trim();
  const clientToken = String(
    process.env.META_CLIENT_TOKEN || ""
  ).trim();

  const configured =
    /^\d{5,25}$/.test(appID) &&
    clientToken.length >= 8;

  // A production build on EAS without the Meta IDs would send Meta nothing (no installs, no events): stop it here.
  // Only on the EAS build worker (EAS_BUILD=true) for the "production" profile; local runs, previews and
  // `eas update` aren't affected.
  if (process.env.EAS_BUILD === "true" && String(process.env.EAS_BUILD_PROFILE || "") === "production" && !configured) {
    throw new Error(
      "tdc: this production build needs META_APP_ID and META_CLIENT_TOKEN (EAS environment \"production\"). " +
      "Without them Meta sees no installs or events from this build."
    );
  }

  // fix/app-batch3: Sentry source maps. The @sentry/react-native plugin (app.json) adds the upload step to the native
  // builds; that step fails the build without its credentials. They come from the EAS environment (SENTRY_AUTH_TOKEN,
  // SENTRY_ORG, SENTRY_PROJECT): when one is missing the plugin is left out for this build (no upload, the build
  // succeeds) and the build log says so. Crash reporting itself works either way (EXPO_PUBLIC_SENTRY_DSN); without
  // the upload, stack traces stay minified. Names only: a value is never printed.
  const sentryMissing = ["SENTRY_AUTH_TOKEN", "SENTRY_ORG", "SENTRY_PROJECT"].filter((k) => !String(process.env[k] || "").trim());
  const isSentryPlugin = (p) => (Array.isArray(p) ? p[0] : p) === "@sentry/react-native";
  const basePlugins = (config.plugins || []).filter((p) => !(sentryMissing.length && isSentryPlugin(p)));
  if (sentryMissing.length && process.env.EAS_BUILD === "true") {
    console.warn(`tdc: warning: Sentry source maps will not be uploaded for this build (${sentryMissing.join(", ")} not set in the EAS environment). The build continues; crash reports will have minified stack traces.`);
  }

  const result = {
    ...config,

    plugins: [
      ...basePlugins,

      // The Meta Android SDK at one exact version (react-native-fbsdk-next otherwise asks for "18.+"); the native
      // module is linked in every build, so this applies with or without the Meta IDs (plugins/withFacebookSdkVersion.js)
      "./plugins/withFacebookSdkVersion",

      ...(configured
        ? [
            // Android: advertising-ID collection ON by default in the manifest (iOS stays off: Apple's Allow first).
            // Listed BEFORE the Meta plugin: Expo runs the plugins' manifest changes last-listed first, so this one runs
            // after the Meta plugin has written its entries (plugins/withAndroidAdIdDefault.js)
            "./plugins/withAndroidAdIdDefault",
            [
              "react-native-fbsdk-next",
              {
                appID,
                clientToken,
                displayName: config.name || "tdc",
                scheme: `fb${appID}`,

                isAutoInitEnabled: false,
                autoLogAppEventsEnabled: false,
                advertiserIDCollectionEnabled: false,

                // Apple's tracking prompt (NSUserTrackingUsageDescription), plain words; asked only after the tdc
                // pre-screen's "continue" (app/src/analytics/MetaConsent.js)
                iosUserTrackingPermission:
                  "tdc uses this to show you better student deals in ads on other apps, and to know which of our ads brought you here."
              }
            ],
            // Meta's SKAdNetwork IDs + the AEM deep-link line (plugins/withMetaAttribution.js)
            "./plugins/withMetaAttribution",
            // Android: the install ping (activateApp) in MainApplication.onCreate, skipped for a student who turned
            // measurement off (plugins/withMetaActivateApp.js)
            "./plugins/withMetaActivateApp"
          ]
        : [])
    ],

    extra: {
      ...(config.extra || {}),
      meta: {
        enabled: configured
      }
    }
  };

  // fix/expo-project-guard: to try the app on another Expo account, put the changes in app.config.local.js
  // (git-ignored, never committed): module.exports = (config) => ({ ...config, ... }), and run with
  // EXPO_LOCAL_OVERRIDE=1. Without that variable the file is ignored (one warning line), so a forgotten file can't
  // move a build to another project. app.json always stays on the app's own project (the pre-commit hook and
  // tests/app/eas-project.test.js check it).
  // fix/ios-project-id (18 Dec 2026): whatever app.json or app.config.local.js says, every build and update (Android,
  // iOS, OTA) uses the one Expo project: owner, slug, projectId, updates.url (and an iOS EXUpdatesURL) are pinned here.
  // eas-cli logged into another Expo account rewrote the working copy's app.json to the old test project
  // three times; an iOS build then went there. The override may only change dev-only values.
  const pin = (cfg, from) => {
    const { config: out, changed } = require("./scripts/check-expo-project").pinProject(cfg);
    if (changed.length) {
      console.warn(`\ntdc: WARNING: ${from} points at another Expo project (${changed.join(", ")}). Ignored: this build uses @aqkhan621/tdc (d14cdf3a).`);
      console.warn("tdc: put app.json back (git restore app.json) and log eas-cli into the aqkhan621 account (npx eas-cli whoami).\n");
    }
    return out;
  };
  const localFile = path.join(__dirname, "app.config.local.js");
  if (!fs.existsSync(localFile)) return pin(result, "app.json");
  if (String(process.env.EXPO_LOCAL_OVERRIDE || "").trim() !== "1") {
    console.warn("tdc: warning: app.config.local.js is ignored (set EXPO_LOCAL_OVERRIDE=1 to use it); using app.json's Expo project.");
    return pin(result, "app.json");
  }
  return pin(require(localFile)(pin(result, "app.json")), "app.config.local.js");
};
