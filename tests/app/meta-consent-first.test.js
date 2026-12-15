// Consent first (owner, 15 Dec 2026): NOTHING reaches the Meta SDK before the student's yes (the pre-screen's
// "continue" or Settings → privacy "ad measurement" on). The real app/src/analytics/metaEvents.js and
// metaRedemptions.js with a recording fake SDK (any property call counts), fake phone storage and a fake
// GET /api/app/flags; plus the native config (Android manifest defaults, the install-ping guard, the Meta plugin).
//   fresh install + the server never answering / failing / saying on; signed out and signed in; every event function,
//   app foreground, value seen, the iPhone tracking prompt, redemptions: no SDK call at all, no advertising ID
//   "not now": still nothing.  The yes: the SDK starts (the fake is wired: the zero counts are real)
const path = require("path");
const fs = require("fs");
const Module = require("module");
const APP = require("../paths").APP;
const reqApp = Module.createRequire(path.join(APP, "package.json"));
const babel = reqApp("@babel/core");
let failed = 0, passed = 0;
const ok = (c, l, x = "") => { c ? passed++ : failed++; console.log(`${c ? "ok  " : "FAIL"}  ${l}${!c && x ? "  → " + String(x).slice(0, 300) : ""}`); };
console.warn = () => {};

// a fake SDK that records every call on any of its objects
const sdkCalls = [];
const recorder = (prefix) => new Proxy({}, {
  get: (t, k) => {
    if (k === "then" || typeof k === "symbol") return undefined;
    if (/^[A-Z]/.test(String(k)) && k !== "AppEventsLogger" && k !== "Settings") {
      return new Proxy({}, { get: (_, kk) => (typeof kk === "string" ? `${prefix}.${String(k)}.${kk}` : undefined) }); // constants (AppEvents.X)
    }
    if (k === "Settings" || k === "AppEventsLogger") return recorder(`${prefix}.${k}`);
    return (...args) => { sdkCalls.push(`${prefix}.${String(k)}(${JSON.stringify(args).slice(0, 60)})`); };
  },
});
const fakeSdk = recorder("sdk");

const store = new Map();
const storage = { getItem: async (k) => (store.has(k) ? store.get(k) : null), setItem: async (k, v) => { store.set(k, v); }, removeItem: async (k) => { store.delete(k); }, getAllKeys: async () => [...store.keys()] };

const compile = (rel, mods) => {
  const file = path.join(APP, rel);
  const { code } = babel.transformSync(fs.readFileSync(file, "utf8"), { filename: file, babelrc: false, configFile: false, plugins: [reqApp.resolve("@babel/plugin-transform-modules-commonjs")] });
  const m = new Module(file); m.filename = file;
  m.require = (id) => mods[id] || (() => { throw new Error("unexpected require " + id); })();
  m._compile(code, file);
  return m.exports;
};
const M = compile("app/src/analytics/metaEvents.js", {
  "@react-native-async-storage/async-storage": { __esModule: true, default: storage },
  axios: { __esModule: true, default: { get: async () => { throw new Error("use deps"); } } },
  "expo-constants": { __esModule: true, default: { expoConfig: { extra: { meta: { enabled: true } } } } },
  "../api/api": { BASE_URL: "https://example.test/api" },
  "react-native": { Platform: { OS: "android" } },
});
const redCalls = [];
const R = compile("app/src/analytics/metaRedemptions.js", {
  "../api/api": { __esModule: true, default: { get: async (url) => { redCalls.push(url); return { data: { redemptions: [{ redemptionId: "X1", offerId: "o1", redeemedAt: new Date().toISOString() }] } }; } } },
  "./metaEvents": M,
});

let trackingAsked = 0;
const fresh = ({ platform = "android", server = "never" } = {}) => {
  M._test.reset(); R._test.reset();
  store.clear(); sdkCalls.length = 0; redCalls.length = 0; trackingAsked = 0;
  Object.assign(M._test.deps, {
    storage,
    get: async () => {
      if (server === "never") return new Promise(() => {}); // never answers
      if (server === "fail") throw new Error("timeout of 5000ms exceeded");
      return { data: { metaEvents: true } };
    },
    buildEnabled: () => true,
    loadSdk: () => fakeSdk,
    platform: () => platform,
    loadTracking: () => ({
      getTrackingPermissionsAsync: async () => { trackingAsked++; return { status: "undetermined" }; },
      requestTrackingPermissionsAsync: async () => { trackingAsked++; return { status: "granted" }; },
    }),
    every: () => () => {},
    now: () => Date.now(),
  });
};
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
// everything the app can do before a yes
const everything = async () => {
  M.refreshFlags({ force: true }); // what MetaEventsHost does on mount (may never resolve)
  M.onAppState("active");
  await M.setMetaUser(null);
  const signedOut = await Promise.all(Object.values(M.metaEvents).map((fn) => Promise.resolve(fn("x1", "upload_parse", new Date().toISOString())).catch(() => "threw")));
  await M.setMetaUser("u1", { email: "student@example.test", phone: "03000000000" });
  await M.markValue("job_view");
  const signedIn = await Promise.all(Object.values(M.metaEvents).map((fn) => Promise.resolve(fn("x2", "upload_parse", new Date().toISOString())).catch(() => "threw")));
  await M.requestTracking();
  await R.checkRedemptions({ force: true });
  M.onAppState("active");
  await settle();
  return [...signedOut, ...signedIn];
};

(async () => {
  for (const platform of ["android", "ios"]) {
    for (const server of ["never", "fail", "on"]) {
      console.log(`── ${platform}, fresh install, server ${server === "never" ? "never answers" : server === "fail" ? "failing" : "says on"}`);
      fresh({ platform, server });
      const results = await everything();
      ok(sdkCalls.length === 0, "no call to the Meta SDK at all (no initialize, no automatic logging, no advertising ID, no event, no user data)", sdkCalls.join(" | "));
      ok(results.every((r) => r !== "sent"), "no event reports 'sent'", results.join());
      ok(trackingAsked === 0, "no tracking prompt asked (or read)", trackingAsked);
      ok(redCalls.length === 0, "redemptions: the server isn't even asked", redCalls.join());
      ok(M.measurementAllowed() === false && M.identifiersOn() === false, "measurement and identifiers report off", JSON.stringify({ m: M.measurementAllowed(), i: M.identifiersOn() }));
      ok(![...store.values()].some((v) => /granted|allowed/.test(String(v))), "nothing on the phone says yes");
    }
  }

  console.log("── the pre-screen's 'not now'");
  fresh({ server: "on" });
  await M.refreshFlags({ force: true });
  await M.setMetaUser("u1");
  await M.setIdsChoice(false);
  await everything();
  ok(sdkCalls.length === 0, "'not now' → still no call to the Meta SDK", sdkCalls.join(" | "));

  console.log("── Settings switch off before ever saying yes");
  fresh({ server: "on" });
  await M.refreshFlags({ force: true });
  await M.setMetaUser("u1");
  await M.setConsent(false);
  await everything();
  ok(sdkCalls.length === 0, "measurement off → no call to the Meta SDK", sdkCalls.join(" | "));

  console.log("── the pre-screen is still offered (it asks for the yes)");
  fresh({ server: "on" });
  await M.refreshFlags({ force: true });
  await M.setMetaUser("u1");
  await M.markValue("job_view");
  ok(M.shouldShowPrescreen({ onboardingDone: true }) === true, "a student who hasn't answered, after value and onboarding → the pre-screen shows");
  ok(sdkCalls.length === 0, "…and showing it calls nothing in the SDK", sdkCalls.join(" | "));

  console.log("── the yes (sanity: the fake SDK records)");
  await M.setIdsChoice(true);
  const r = await M.metaEvents.offerClaimed("o9");
  ok(r === "sent" && sdkCalls.some((c) => c.startsWith("sdk.Settings.initializeSDK")) && sdkCalls.some((c) => c.startsWith("sdk.Settings.setAdvertiserIDCollectionEnabled([true]")), "'continue' → the SDK starts, advertising ID on, the event is sent", sdkCalls.join(" | "));
  const iInit = sdkCalls.findIndex((c) => c.startsWith("sdk.Settings.initializeSDK"));
  const iIds = sdkCalls.findIndex((c) => c.startsWith("sdk.Settings.setAdvertiserIDCollectionEnabled"));
  ok(iIds >= 0 && iIds < iInit, "…identifiers decided before the SDK starts", sdkCalls.join(" | "));
  // after the yes, a later 'no' turns it off again
  await M.setConsent(false);
  ok(sdkCalls.at(-1).startsWith("sdk.AppEventsLogger.setUserData") && sdkCalls.some((c) => c.startsWith("sdk.Settings.setAutoLogAppEventsEnabled([false]")), "switch off later → automatic logging and identifiers off", sdkCalls.slice(-4).join(" | "));

  console.log("── native config (Android): nothing before the yes");
  const plugin = reqApp(path.join(APP, "plugins/withAndroidAdIdDefault.js"));
  const mf = plugin.setAdIdDefault({ manifest: { "uses-permission": [], application: [{ $: { "android:name": ".MainApplication" }, "meta-data": [{ $: { "android:name": "com.facebook.sdk.ApplicationId", "android:value": "x" }, }, { $: { "android:name": "com.facebook.sdk.AutoLogAppEventsEnabled", "android:value": "true" } }, { $: { "android:name": "com.facebook.sdk.AdvertiserIDCollectionEnabled", "android:value": "true" } }] }] } });
  const meta = (n) => mf.manifest.application[0]["meta-data"].find((x) => x.$["android:name"] === n)?.$["android:value"];
  ok(meta("com.facebook.sdk.AutoLogAppEventsEnabled") === "false", "manifest: AutoLogAppEventsEnabled=false (no automatic logging on a fresh install)");
  ok(meta("com.facebook.sdk.AdvertiserIDCollectionEnabled") === "false", "manifest: AdvertiserIDCollectionEnabled=false (no advertising ID on a fresh install)");
  const act = fs.readFileSync(path.join(APP, "plugins/withMetaActivateApp.js"), "utf8");
  ok(/FacebookSdk\.isInitialized\(\) && FacebookSdk\.getAutoLogAppEventsEnabled\(\)\) AppEventsLogger\.activateApp\(this\)/.test(act), "the native install ping runs only with automatic logging on (false until metaEvents.js turns it on after the yes)");
  const cfg = fs.readFileSync(path.join(APP, "app.config.js"), "utf8");
  ok(/isAutoInitEnabled: false/.test(cfg) && /autoLogAppEventsEnabled: false/.test(cfg) && /advertiserIDCollectionEnabled: false/.test(cfg), "the Meta plugin: auto init, automatic logging and advertising ID all false (iOS too)");
  const iAdId = cfg.indexOf("./plugins/withAndroidAdIdDefault"); const iFb = cfg.indexOf('"react-native-fbsdk-next"');
  ok(iAdId > 0 && iAdId < iFb, "withAndroidAdIdDefault is listed before the Meta plugin, so it runs after it (its false values are the last word)");

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("CRASH", e.stack); process.exit(1); });
