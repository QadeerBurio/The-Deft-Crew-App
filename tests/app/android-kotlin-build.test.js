// fix/android-kotlin-build: the EAS Android build failed at :app:compileReleaseKotlin. The Meta install ping
// (plugins/withMetaActivateApp.js, since 1.3.3) puts FacebookSdk / AppEventsLogger into MainApplication.kt, but the Meta
// SDK reached the app only through react-native-fbsdk-next, which declares it with `implementation` (private to the
// library): the app's own Kotlin couldn't see it ("Unresolved reference"). The plugin now also adds facebook-core (the
// pinned version) to android/app/build.gradle.
//   1. the plugin's functions (no prebuild): the dependency, once, in the top-level dependencies block, the pin's version
//   2. a real `expo prebuild --platform android` with placeholder Meta values (only when there is no android/ folder:
//      --clean must never wipe a developer's own folder; the generated folder is removed afterwards): MainApplication.kt
//      has the imports and the guarded call after super.onCreate(), app/build.gradle has facebook-core, the root
//      build.gradle has the pin; every class / method the Kotlin uses exists in facebook-core 18.3.0 (names checked
//      against the SDK's public API, listed below from its classes)
//   node tests/app/android-kotlin-build.test.js
const path = require("path");
const fs = require("fs");
const { execFileSync } = require("child_process");
const H = require("./harness");
const { ok, done } = H.counter();
const APP = H.APP;
const act = require(path.join(APP, "plugins/withMetaActivateApp.js"));
const pin = require(path.join(APP, "plugins/withFacebookSdkVersion.js"));

// facebook-core 18.3.0's public API used by the ping (javap on the published AAR, Maven Central, 18 Dec 2026):
//   com.facebook.FacebookSdk: public static boolean isInitialized(); public static boolean getAutoLogAppEventsEnabled()
//     (functions, not Kotlin properties: the class's Kotlin metadata has no autoLogAppEventsEnabled property)
//   com.facebook.appevents.AppEventsLogger: public static void activateApp(android.app.Application)
const SDK_API = { "com.facebook.FacebookSdk": ["isInitialized", "getAutoLogAppEventsEnabled"], "com.facebook.appevents.AppEventsLogger": ["activateApp"] };

(async () => {
  console.log("── 1. the plugin (no prebuild)");
  const GRADLE = 'apply plugin: "com.android.application"\n\nandroid {\n  dependencies {\n  }\n}\n\ndependencies {\n    implementation("com.facebook.react:react-android")\n}\n';
  const r = act.addCoreDependency(GRADLE);
  ok(r.changed && /\ndependencies \{\n {4}\/\/ tdc: the Meta SDK on the app's compile classpath[^\n]*\n {4}implementation\("com\.facebook\.android:facebook-core:\$\{rootProject\.ext\.has\('facebookSdkVersion'\) \? rootProject\.ext\.facebookSdkVersion : '18\.3\.0'\}"\)\n {4}implementation\("com\.facebook\.react:react-android"\)/.test(r.contents),
    "facebook-core is added first in the TOP-LEVEL dependencies block (not the one inside android { }), at the root project's pinned version", r.contents);
  ok(r.contents.indexOf("facebook-core") > r.contents.indexOf("\ndependencies {"), "…never inside android { }");
  ok(!act.addCoreDependency(r.contents).changed, "running it twice changes nothing (marker)");
  ok(!act.addCoreDependency('apply plugin: "x"\n').changed, "no dependencies block: nothing changed (a warning in the plugin)");
  ok(act.addCoreDependency(GRADLE).contents.includes(`'${pin.FACEBOOK_SDK_VERSION}'`), `the fallback version is the pin's (${pin.FACEBOOK_SDK_VERSION})`);
  const src = fs.readFileSync(path.join(APP, "plugins/withMetaActivateApp.js"), "utf8");
  ok(/const withMetaActivateApp = \(config\) => withCoreDependency\(withActivateApp\(config\)\);/.test(src), "the ping and the dependency that lets it compile always go together (one plugin)");
  const fb = fs.readFileSync(path.join(APP, "node_modules/react-native-fbsdk-next/android/build.gradle"), "utf8");
  ok(/^\s*implementation "com\.facebook\.android:facebook-android-sdk:\$\{FACEBOOK_SDK_VERSION\}"/m.test(fb) && !/^\s*api\s.*facebook-android-sdk/m.test(fb),
    "why: react-native-fbsdk-next keeps the SDK private (implementation, not api), so the app needs its own dependency");

  console.log("── 2. a real prebuild (placeholder Meta values, no secrets)");
  const androidDir = path.join(APP, "android");
  if (fs.existsSync(androidDir)) {
    ok(true, "(an android/ folder exists: the prebuild check is skipped so --clean can't wipe it)");
  } else {
    const env = { ...process.env, CI: "1", EXPO_NO_TELEMETRY: "1", META_APP_ID: "1234567890", META_CLIENT_TOKEN: "placeholderclienttoken" };
    for (const k of ["SENTRY_AUTH_TOKEN", "SENTRY_ORG", "SENTRY_PROJECT", "EAS_BUILD", "EAS_BUILD_PROFILE"]) delete env[k];
    let built = false;
    try {
      execFileSync(process.execPath, [path.join(APP, "node_modules/expo/bin/cli"), "prebuild", "--platform", "android", "--clean", "--no-install"], { cwd: APP, env, stdio: "pipe", timeout: 600000 });
      built = true;
    } catch (e) { ok(false, "expo prebuild ran", String(e.stderr || e.message).slice(0, 400)); }
    if (built) {
      try {
        const javaDir = path.join(androidDir, "app/src/main/java");
        const find = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? find(path.join(d, x.name)) : [path.join(d, x.name)]));
        const mainFile = find(javaDir).find((f) => /MainApplication\.kt$/.test(f));
        const kt = fs.readFileSync(mainFile, "utf8");
        ok(/^import com\.facebook\.FacebookSdk$/m.test(kt) && /^import com\.facebook\.appevents\.AppEventsLogger$/m.test(kt) && kt.indexOf("import com.facebook.FacebookSdk") < kt.indexOf("class MainApplication"),
          "MainApplication.kt: the two imports, before the class");
        const onCreate = kt.slice(kt.indexOf("override fun onCreate()"));
        ok(/override fun onCreate\(\) \{\n\s*super\.onCreate\(\)\n\s*\/\/ tdc: Meta install ping[^\n]*\n\s*try \{\n\s*if \(FacebookSdk\.isInitialized\(\) && FacebookSdk\.getAutoLogAppEventsEnabled\(\)\) AppEventsLogger\.activateApp\(this\)\n\s*\} catch \(e: Exception\) \{\}/.test(onCreate),
          "MainApplication.kt: the guarded call right after super.onCreate(), in Kotlin (try / catch (e: Exception))");
        ok((kt.match(/AppEventsLogger\.activateApp\(/g) || []).length === 1 && (kt.match(/tdc: Meta install ping/g) || []).length === 1, "…exactly once (no duplicate or old injection)");
        const calls = [...kt.matchAll(/\b(FacebookSdk|AppEventsLogger)\.(\w+)\(/g)].map((m) => [m[1] === "FacebookSdk" ? "com.facebook.FacebookSdk" : "com.facebook.appevents.AppEventsLogger", m[2]]);
        ok(calls.length === 3 && calls.every(([cls, fn]) => SDK_API[cls].includes(fn)), "every Meta class / method it calls exists in facebook-core 18.3.0 (isInitialized, getAutoLogAppEventsEnabled, activateApp)", JSON.stringify(calls));
        const appGradle = fs.readFileSync(path.join(androidDir, "app/build.gradle"), "utf8");
        const top = appGradle.slice(appGradle.search(/^dependencies\s*\{/m));
        ok(/implementation\("com\.facebook\.android:facebook-core:\$\{rootProject\.ext\.has\('facebookSdkVersion'\) \? rootProject\.ext\.facebookSdkVersion : '18\.3\.0'\}"\)/.test(top),
          "app/build.gradle: facebook-core in the top-level dependencies (the classes the Kotlin imports are on the app's compile classpath)");
        ok(/\next\.facebookSdkVersion = "18\.3\.0"\n/.test(fs.readFileSync(path.join(androidDir, "build.gradle"), "utf8")), "root build.gradle: the pin (the same version for the library and the app)");
      } finally {
        fs.rmSync(androidDir, { recursive: true, force: true });
      }
      ok(!fs.existsSync(androidDir), "the generated android/ folder is removed again");
    }
  }
  done();
})().catch((e) => { console.error(e); process.exit(1); });
