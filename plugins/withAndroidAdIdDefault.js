// plugins/withAndroidAdIdDefault.js
// Android only. With the Meta SDK in the build, the manifest's defaults become:
//   - AdvertiserIDCollectionEnabled = true: the Android advertising ID is on unless the student turns off "ads with
//     your details"; app/src/analytics/metaEvents.js still switches it off at runtime for a student who said no.
//   - AutoLogAppEventsEnabled = true (fix/android-attribution): the SDK logs app activations from the very first
//     launch, so the install is counted on that launch (not only at the next resume) and can be matched to the Meta
//     ad. A student who turned measurement off keeps the SDK's saved runtime value (false), which wins over the
//     manifest on every later launch.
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
  setMeta(metas, KEY, "true");
  setMeta(metas, AUTO_LOG, "true");
  app["meta-data"] = metas;
  const perms = manifest.manifest["uses-permission"] || [];
  if (!perms.some((p) => p.$?.["android:name"] === AD_ID)) perms.push({ $: { "android:name": AD_ID } });
  manifest.manifest["uses-permission"] = perms;
  return manifest;
}

const withAndroidAdIdDefault = (config) => withAndroidManifest(config, (c) => { c.modResults = setAdIdDefault(c.modResults); return c; });

module.exports = createRunOncePlugin(withAndroidAdIdDefault, "tdc-android-ad-id-default", "1.1.0");
module.exports.setAdIdDefault = setAdIdDefault;
