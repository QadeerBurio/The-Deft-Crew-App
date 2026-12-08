// plugins/withFacebookSdkVersion.js
// Pins the Meta Android SDK (com.facebook.android:facebook-android-sdk) to one exact version so every build gets the
// same SDK. react-native-fbsdk-next reads rootProject.ext.facebookSdkVersion and otherwise asks for "18.+" (whatever
// 18.x is newest on the day of the build). Change FACEBOOK_SDK_VERSION here on purpose, with a test build.
const { withProjectBuildGradle, createRunOncePlugin } = require("expo/config-plugins");

const FACEBOOK_SDK_VERSION = "18.3.0";
const MARK = "// tdc: Meta Android SDK pin (withFacebookSdkVersion)";

/**
 * Root android/build.gradle (Groovy): set ext.facebookSdkVersion once, BEFORE the first `apply plugin:` line.
 * React Native's root-project plugin configures :app (and with it the libraries) while that line runs, so a value set
 * after it could come too late. No `apply plugin:` line: added at the end. Returns { contents, changed }.
 */
function pinFacebookSdk(contents, version = FACEBOOK_SDK_VERSION) {
  const line = `ext.facebookSdkVersion = "${version}"`;
  if (contents.includes(MARK)) {
    const out = contents.replace(/^ext\.facebookSdkVersion = "[^"]*"$/m, line);
    return { contents: out, changed: out !== contents };
  }
  const firstApply = contents.search(/^apply plugin:/m);
  if (firstApply >= 0) return { contents: `${contents.slice(0, firstApply)}${MARK}\n${line}\n\n${contents.slice(firstApply)}`, changed: true };
  return { contents: `${contents.replace(/\s*$/, "")}\n\n${MARK}\n${line}\n`, changed: true };
}

const withFacebookSdkVersion = (config) => withProjectBuildGradle(config, (c) => {
  if (c.modResults.language !== "groovy") { console.warn("[withFacebookSdkVersion] android/build.gradle isn't Groovy: the Meta SDK version wasn't pinned"); return c; }
  c.modResults.contents = pinFacebookSdk(c.modResults.contents).contents;
  return c;
});

module.exports = createRunOncePlugin(withFacebookSdkVersion, "tdc-facebook-sdk-version", "1.0.0");
module.exports.FACEBOOK_SDK_VERSION = FACEBOOK_SDK_VERSION;
module.exports.MARK = MARK;
module.exports.pinFacebookSdk = pinFacebookSdk;
