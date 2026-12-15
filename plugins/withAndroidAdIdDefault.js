// plugins/withAndroidAdIdDefault.js
// Android only. Consent first (owner, 15 Dec 2026): with the Meta SDK in the build, the manifest's defaults are OFF, so
// nothing goes to Meta before the student says yes:
//   - AdvertiserIDCollectionEnabled = false: app/src/analytics/metaEvents.js switches the advertising ID on at runtime
//     only with identifiers allowed (the pre-screen's "continue").
//   - AutoLogAppEventsEnabled = false: no automatic logging and no native install ping (plugins/withMetaActivateApp.js
//     checks it) until metaEvents.js turns logging on after consent; the SDK saves that runtime value, so the native
//     ping runs on every later launch for a student who said yes.
// iOS keeps the Meta plugin's defaults (off): the iPhone ad ID needs "continue" + Apple's Allow, set at runtime.
// Runs only when the Meta SDK plugin is in (app.config.js adds both together); without the Meta entries it changes
// nothing. Also makes sure the advertising-ID permission is declared.
const { withAndroidManifest, AndroidConfig, createRunOncePlugin } = require("expo/config-plugins");

const KEY = "com.facebook.sdk.AdvertiserIDCollectionEnabled";
const AUTO_LOG = "com.facebook.sdk.AutoLogAppEventsEnabled";
const AD_ID = "com.google.android.gms.permission.AD_ID";

function setMeta(metas, name, value) {
  const entry = metas.find((m) => m.$?.["android:name"] === name);
  if (entry) entry.$["android:value"] = value;
  else metas.push({ $: { "android:name": name, "android:value": value } });
}

function setAdIdDefault(manifest) {
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  const metas = app["meta-data"] || [];
  const isMeta = metas.some((m) => String(m.$?.["android:name"] || "").startsWith("com.facebook.sdk."));
  if (!isMeta) return manifest; // the Meta SDK isn't in this build
  setMeta(metas, KEY, "false");
  setMeta(metas, AUTO_LOG, "false");
  app["meta-data"] = metas;
  const perms = manifest.manifest["uses-permission"] || [];
  if (!perms.some((p) => p.$?.["android:name"] === AD_ID)) perms.push({ $: { "android:name": AD_ID } });
  manifest.manifest["uses-permission"] = perms;
  return manifest;
}

const withAndroidAdIdDefault = (config) => withAndroidManifest(config, (c) => { c.modResults = setAdIdDefault(c.modResults); return c; });

module.exports = createRunOncePlugin(withAndroidAdIdDefault, "tdc-android-ad-id-default", "1.2.0");
module.exports.setAdIdDefault = setAdIdDefault;
