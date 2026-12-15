// plugins/withMetaActivateApp.js
// Android install ping for Meta (fix/android-attribution). In MainApplication.onCreate, right after super.onCreate(),
// calls AppEventsLogger.activateApp(this): the Meta SDK sends its one-time install event (with the advertising ID and
// the Play install referrer) and starts logging activations, from the very first launch, so Meta can credit the
// install to the ad. react-native-fbsdk-next doesn't expose activateApp on Android.
// Guard: only when the SDK is initialized (its content provider does that before onCreate) and app-event logging is
// on. A student who turned measurement off has the SDK's saved runtime value false (metaEvents.js stop()), so nothing
// is sent for them. Any error is swallowed: the ping must never stop the app from starting.
// Kotlin MainApplication only (Expo SDK 54); if super.onCreate() isn't found nothing is changed (a warning).
const { withMainApplication, createRunOncePlugin } = require("expo/config-plugins");

const MARK = "// tdc: Meta install ping (withMetaActivateApp)";
const IMPORTS = ["import com.facebook.FacebookSdk", "import com.facebook.appevents.AppEventsLogger"];

/** Kotlin MainApplication: add the guarded activateApp after super.onCreate(). Returns { contents, changed }. */
function addActivateApp(contents) {
  if (contents.includes(MARK)) return { contents, changed: false };
  const onCreate = /(override fun onCreate\(\)\s*\{\s*\n)(\s*)(super\.onCreate\(\)[^\n]*\n)/;
  const m = contents.match(onCreate);
  if (!m || !/^package [\w.]+/m.test(contents)) return { contents, changed: false };
  let out = contents.replace(onCreate, (all, head, ind, sup) =>
    `${head}${ind}${sup}` +
    `${ind}${MARK}\n` +
    `${ind}try {\n` +
    `${ind}  if (FacebookSdk.isInitialized() && FacebookSdk.getAutoLogAppEventsEnabled()) AppEventsLogger.activateApp(this)\n` +
    `${ind}} catch (e: Exception) {}\n`);
  const missing = IMPORTS.filter((i) => !new RegExp(`^${i.replace(/\./g, "\.")}$`, "m").test(out));
  if (missing.length) {
    // after the last import, or after the package line when there are none
    const lastImport = [...out.matchAll(/^import [^\n]+$/gm)].pop();
    if (lastImport) {
      const at = lastImport.index + lastImport[0].length;
      out = out.slice(0, at) + "\n" + missing.join("\n") + out.slice(at);
    } else {
      out = out.replace(/^package [^\n]+$/m, (line) => `${line}\n\n${missing.join("\n")}`);
    }
  }
  return { contents: out, changed: true };
}

const withMetaActivateApp = (config) => withMainApplication(config, (c) => {
  if (c.modResults.language !== "kt") { console.warn("[withMetaActivateApp] MainApplication isn't Kotlin: the Meta install ping wasn't added"); return c; }
  const r = addActivateApp(c.modResults.contents);
  if (!r.changed && !c.modResults.contents.includes(MARK)) console.warn("[withMetaActivateApp] super.onCreate() wasn't found: the Meta install ping wasn't added");
  c.modResults.contents = r.contents;
  return c;
});

module.exports = createRunOncePlugin(withMetaActivateApp, "tdc-meta-activate-app", "1.0.0");
module.exports.MARK = MARK;
module.exports.addActivateApp = addActivateApp;
