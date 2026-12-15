// fix/android-attribution (1.3.3): Meta install attribution on Android.
//   - plugins/withMetaActivateApp.js: MainApplication.onCreate calls AppEventsLogger.activateApp(this) right after
//     super.onCreate(), guarded (SDK initialized + app-event logging on; a student who turned measurement off has the
//     SDK's saved false) and wrapped in try/catch; once only; imports added once
//   - plugins/withFacebookSdkVersion.js: rootProject.ext.facebookSdkVersion pinned to an exact 18.x (no "18.+")
//   - app.config.js: the ping only with the Meta IDs; the pin in every build (the native module is always linked)
//   - metaEvents.js stop() still saves AutoLogAppEventsEnabled=false (what the guard reads)
//   node tests/app/meta-android-install.test.js
const fs = require("fs");
const path = require("path");
const Module = require("module");
const APP = require("../paths").APP;
const reqApp = Module.createRequire(path.join(APP, "package.json"));
let failed = 0, passed = 0;
const ok = (c, l, x = "") => { c ? passed++ : failed++; console.log(`${c ? "ok  " : "FAIL"}  ${l}${!c && x ? "  → " + String(x).slice(0, 600) : ""}`); };

// Expo SDK 54's Kotlin MainApplication (as prebuild writes it), trimmed
const MAIN = `package com.aqkhan110.tdc

import android.app.Application
import android.content.res.Configuration

import com.facebook.react.PackageList
import com.facebook.react.ReactApplication

import expo.modules.ApplicationLifecycleDispatcher
import expo.modules.ReactNativeHostWrapper

class MainApplication : Application(), ReactApplication {

  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
    ApplicationLifecycleDispatcher.onApplicationCreate(this)
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    ApplicationLifecycleDispatcher.onConfigurationChanged(this, newConfig)
  }
}
`;

console.log("── plugins/withMetaActivateApp.js");
const act = reqApp(path.join(APP, "plugins/withMetaActivateApp.js"));
let r = act.addActivateApp(MAIN);
const lines = r.contents.split("\n").map((l) => l.trim());
const iSuper = lines.indexOf("super.onCreate()");
const iCall = lines.findIndex((l) => /AppEventsLogger\.activateApp\(this\)/.test(l));
const iLoad = lines.indexOf("loadReactNative(this)");
ok(r.changed && iSuper >= 0 && iCall > iSuper && iCall < iLoad, "activateApp is added in onCreate, right after super.onCreate() (before React Native loads)", r.contents);
ok((r.contents.match(/activateApp\(/g) || []).length === 1, "…once, and not in onConfigurationChanged");
ok(/if \(FacebookSdk\.isInitialized\(\) && FacebookSdk\.getAutoLogAppEventsEnabled\(\)\) AppEventsLogger\.activateApp\(this\)/.test(r.contents), "guard: only when the SDK is initialized and logging is on (consent first: logging is off until the student's yes; opted-out students send nothing)");
ok(/try \{\n\s*if \(FacebookSdk[\s\S]*?\n\s*\} catch \(e: Exception\) \{\}/.test(r.contents), "wrapped in try/catch: the ping never stops the app from starting");
ok(/^import com\.facebook\.FacebookSdk$/m.test(r.contents) && /^import com\.facebook\.appevents\.AppEventsLogger$/m.test(r.contents), "imports FacebookSdk and AppEventsLogger");
ok(r.contents.indexOf("import com.facebook.appevents.AppEventsLogger") < r.contents.indexOf("class MainApplication"), "…before the class");
const again = act.addActivateApp(r.contents);
ok(!again.changed && again.contents === r.contents, "running it twice changes nothing (marker)");
const withImports = MAIN.replace("import android.app.Application", "import android.app.Application\nimport com.facebook.FacebookSdk");
r = act.addActivateApp(withImports);
ok((r.contents.match(/^import com\.facebook\.FacebookSdk$/gm) || []).length === 1, "an import that's already there isn't added twice");
r = act.addActivateApp(MAIN.replace("super.onCreate()", "doSomething()"));
ok(!r.changed && !/activateApp/.test(r.contents), "no super.onCreate() found: nothing changed (never a half-edited file)");
const actSrc = fs.readFileSync(path.join(APP, "plugins/withMetaActivateApp.js"), "utf8");
ok(/withMainApplication/.test(actSrc) && !/withAppDelegate|withInfoPlist/.test(actSrc), "Android only (MainApplication mod; no iOS mod)");

console.log("── plugins/withFacebookSdkVersion.js");
const pin = reqApp(path.join(APP, "plugins/withFacebookSdkVersion.js"));
ok(/^18\.\d+\.\d+$/.test(pin.FACEBOOK_SDK_VERSION), `an exact 18.x version (${pin.FACEBOOK_SDK_VERSION}), not a range`, pin.FACEBOOK_SDK_VERSION);
ok(pin.FACEBOOK_SDK_VERSION === "18.3.0", "18.3.0 (the newest 18.x on Maven Central on 9 Dec 2026)", pin.FACEBOOK_SDK_VERSION);
const ROOT = `buildscript {\n  repositories { google() }\n}\n\napply plugin: "expo-root-project"\napply plugin: "com.facebook.react.rootproject"\n`;
let g = pin.pinFacebookSdk(ROOT);
const iPin = g.contents.indexOf('ext.facebookSdkVersion = "18.3.0"');
ok(g.changed && iPin > g.contents.indexOf("buildscript") && iPin < g.contents.indexOf('apply plugin: "expo-root-project"'), "root build.gradle: ext.facebookSdkVersion set before the root plugins (they configure :app and the libraries)", g.contents);
ok(g.contents.replace(pin.MARK + '\next.facebookSdkVersion = "18.3.0"\n\n', "") === ROOT, "…and nothing else in the file changes", g.contents);
ok(/\next\.facebookSdkVersion = "18\.3\.0"\n$/.test(pin.pinFacebookSdk("buildscript {}\n").contents), "no apply plugin line: added at the end");
const g2 = pin.pinFacebookSdk(g.contents);
ok(!g2.changed && (g2.contents.match(/facebookSdkVersion/g) || []).length === 1, "running it twice changes nothing");
const g3 = pin.pinFacebookSdk(g.contents, "18.9.9");
ok((g3.contents.match(/facebookSdkVersion/g) || []).length === 1 && /"18\.9\.9"/.test(g3.contents), "a new version replaces the old line (no second line)");
// react-native-fbsdk-next reads exactly this ext property, with "18.+" as its fallback
const fbGradle = fs.readFileSync(path.join(APP, "node_modules/react-native-fbsdk-next/android/build.gradle"), "utf8");
ok(/safeExtGet\('facebookSdkVersion',\s*'18\.\+'\)/.test(fbGradle) && /rootProject\.ext\.has\(prop\)/.test(fbGradle), "react-native-fbsdk-next reads rootProject.ext.facebookSdkVersion (fallback 18.+): the pin is what it uses");

console.log("── app.config.js");
const cfgSrc = fs.readFileSync(path.join(APP, "app.config.js"), "utf8");
const run = (env) => {
  const keep = { ...process.env };
  Object.assign(process.env, { META_APP_ID: "", META_CLIENT_TOKEN: "", EAS_BUILD: "", ...env });
  try {
    delete require.cache[require.resolve(path.join(APP, "app.config.js"))];
    const fn = require(path.join(APP, "app.config.js"));
    const base = JSON.parse(fs.readFileSync(path.join(APP, "app.json"), "utf8")).expo;
    return fn({ config: base }).plugins.map((p) => (Array.isArray(p) ? p[0] : p));
  } finally { for (const k of Object.keys(process.env)) if (!(k in keep)) delete process.env[k]; Object.assign(process.env, keep); }
};
const withIds = run({ META_APP_ID: "1234567890123", META_CLIENT_TOKEN: "dummytoken0123456789" });
const without = run({});
ok(withIds.includes("./plugins/withMetaActivateApp") && withIds.indexOf("./plugins/withMetaActivateApp") > withIds.indexOf("react-native-fbsdk-next"), "with the Meta IDs: the install ping plugin is in (after the Meta plugin)", withIds.join(", "));
ok(!without.includes("./plugins/withMetaActivateApp"), "without the Meta IDs: no install ping", without.join(", "));
ok(withIds.includes("./plugins/withFacebookSdkVersion") && without.includes("./plugins/withFacebookSdkVersion"), "the SDK pin is in every build");
ok(/isAutoInitEnabled: false/.test(cfgSrc) && /autoLogAppEventsEnabled: false/.test(cfgSrc), "the Meta plugin's own (iOS) values are unchanged");

console.log("── consent first: what the guard reads is off until the yes");
const adIdPlugin = reqApp(path.join(APP, "plugins/withAndroidAdIdDefault.js"));
const mf = adIdPlugin.setAdIdDefault({ manifest: { "uses-permission": [], application: [{ $: { "android:name": ".MainApplication" }, "meta-data": [{ $: { "android:name": "com.facebook.sdk.ApplicationId", "android:value": "x" } }] }] } });
const autoLog = mf.manifest.application[0]["meta-data"].find((x) => x.$["android:name"] === "com.facebook.sdk.AutoLogAppEventsEnabled")?.$["android:value"];
ok(autoLog === "false", "fresh install: the manifest's AutoLogAppEventsEnabled is false, so the guard skips the ping (no install ping before the yes)", autoLog);
const meSrc = fs.readFileSync(path.join(APP, "app/src/analytics/metaEvents.js"), "utf8");
const startFn = meSrc.slice(meSrc.indexOf("async function start"), meSrc.indexOf("function stop"));
ok(/setAutoLogAppEventsEnabled\(true\)/.test(startFn) && (meSrc.match(/setAutoLogAppEventsEnabled\(true\)/g) || []).length === 1, "only metaEvents.js start() turns logging on (saved by the SDK: the ping runs from the next launch)");
ok(/const measurementOn = \(\) => \(state\.userId \? state\.consent === "granted" : state\.device === "granted"\)/.test(meSrc) && /const active = \(\) => metaAvailable\(\) && measurementOn\(\)/.test(meSrc), "…and start() runs only with an explicit yes (measurementOn: consent / the phone's choice 'granted')");
const me = fs.readFileSync(path.join(APP, "app/src/analytics/metaEvents.js"), "utf8");
const stopFn = me.slice(me.indexOf("function stop"), me.indexOf("function stop") + 1500);
ok(/setAutoLogAppEventsEnabled\(false\)/.test(stopFn), "metaEvents.js stop() saves AutoLogAppEventsEnabled=false (the SDK keeps it; the guard reads it on the next launch)", stopFn.slice(0, 300));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
