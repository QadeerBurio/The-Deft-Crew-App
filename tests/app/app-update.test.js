// feat/app-update-screen: "update required" / "update available"
//   update/versionPolicy.js: below minimum → required, below recommended → recommended, else / broken → nothing;
//     numbers, not text (1.3.10 > 1.3.9)
//   update/UpdateGate.js: the full screen can't be closed and opens the store; the banner's "later" holds for that
//     version only; no answer from the server → nothing shown
//   the "app update" push opens the store (pushNotifications → AppUpdate → guest/accountRoutes openTarget), not Home
//   App.js mounts UpdateGate
//   node tests/app/app-update.test.js
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();

(async () => {
  console.log("-- rules");
  const V = H.loader({})(path.join(H.SRC, "update", "versionPolicy.js"));
  const P = { minimum: "1.3.5", recommended: "1.3.10", message: "new sounds" };
  ok(V.decide("1.3.4", P).state === "required" && V.decide("1.3.4", P).target === "1.3.10", "below minimum: required, aiming at the recommended version");
  ok(V.decide("1.3.6", P).state === "recommended", "between: recommended");
  ok(V.decide("1.3.9", P).state === "recommended" && V.decide("1.3.10", P).state === null, "1.3.9 < 1.3.10 (numbers, not text); equal: nothing");
  ok(V.decide("2.0.0", P).state === null, "newer than both: nothing");
  ok(V.decide("1.0.0", { minimum: "", recommended: "" }).state === null, "nothing set: nothing (nobody is blocked)");
  ok(V.decide("1.0.0", null).state === null && V.decide("1.0.0", { minimum: "one" }).state === null && V.decide("", P).state === null, "a broken policy or an unknown version: nothing");
  ok(V.decide("1.3.4", { minimum: "1.3.5" }).target === "1.3.5", "only a minimum: aims at it");
  ok(V.dismissKey("1.3.10") !== V.dismissKey("1.3.11"), "'later' is remembered per version");

  console.log("-- the store");
  const opened = [];
  let nativeFails = false;
  const Linking = { openURL: async (u) => { if (nativeFails && /^(market|itms-apps):/.test(u)) throw new Error("no store app"); opened.push(u); } };
  const storeFor = (os) => H.loader({ "react-native": { Linking, Platform: { OS: os } } })(path.join(H.SRC, "update", "openStore.js"));
  await storeFor("android").openStore();
  await storeFor("ios").openStore();
  ok(opened[0] === "market://details?id=com.aqkhan110.tdc" && opened[1] === "itms-apps://apps.apple.com/app/id6765877675", "the store app on each phone");
  nativeFails = true; opened.length = 0;
  await storeFor("android").openStore();
  ok(opened[0] === "https://play.google.com/store/apps/details?id=com.aqkhan110.tdc", "no store app: the web page");

  console.log("-- the screen and the banner");
  const { React, mount } = H.makeReact();
  const { rn } = H.makeRN();
  const store = new Map();
  const AsyncStorage = { getItem: async (k) => (store.has(k) ? store.get(k) : null), setItem: async (k, v) => { store.set(k, v); } };
  let storeOpens = 0;
  let installed = "1.3.4";
  let answer = P;
  global.fetch = async (url) => {
    if (!/\/api\/app\/version-policy$/.test(url)) throw new Error(`unexpected ${url}`);
    if (answer instanceof Error) throw answer;
    return { ok: true, json: async () => answer };
  };
  const loadGate = () => H.loader({
    react: { __esModule: true, default: React, ...React },
    "react-native": rn,
    "react-native-safe-area-context": { useSafeAreaInsets: () => ({ top: 20, bottom: 10 }) },
    "@react-native-async-storage/async-storage": { __esModule: true, default: AsyncStorage },
    "expo-application": { nativeApplicationVersion: installed },
    "../utils/appVersion": { APP_VERSION: installed },
    "../config/server": { API_BASE: "https://server.test/api" },
    "./openStore": { openStore: async () => { storeOpens += 1; } },
  })(path.join(H.SRC, "update", "UpdateGate.js")).default;
  const show = async () => { const m = mount(React.createElement(loadGate())); await H.tick(30); return m; };

  let m = await show();
  const full = H.byLabel(m.tree, "update required");
  ok(full && H.find(m.tree, (n) => n.type === "Modal"), "below minimum: the full update screen", JSON.stringify(m.tree)?.slice(0, 200));
  ok(/1\.3\.10/.test(H.textOf(full)) && /new sounds/.test(H.textOf(full)), "…names the version and the admin's message");
  ok(!H.byLabel(m.tree, "later"), "…and has no way to close it");
  H.byLabel(m.tree, "update now").props.onPress();
  ok(storeOpens === 1, "'update now' opens the store");
  m.unmount();

  installed = "1.3.6";
  m = await show();
  ok(H.byLabel(m.tree, "update available") && !H.byLabel(m.tree, "update required"), "below recommended: the banner, not the screen");
  H.byLabel(m.tree, "update").props.onPress();
  ok(storeOpens === 2, "the banner's 'update' opens the store");
  await H.byLabel(m.tree, "later").props.onPress();
  await H.tick(10);
  ok(!H.byLabel(m.tree, "update available") && store.get(V.dismissKey("1.3.10")) === "1", "'later' hides it and remembers it for 1.3.10");
  m.unmount();
  m = await show();
  ok(!H.byLabel(m.tree, "update available"), "…opened again: still hidden for 1.3.10");
  m.unmount();
  answer = { ...P, recommended: "1.3.11" };
  m = await show();
  ok(H.byLabel(m.tree, "update available"), "a newer recommended version (1.3.11): the banner is back");
  m.unmount();

  installed = "1.3.11";
  m = await show();
  ok(m.tree === null, "up to date: nothing at all");
  m.unmount();

  installed = "1.0.0";
  answer = new Error("offline");
  m = await show();
  ok(m.tree === null, "no answer from the server: nothing (never blocked by a server problem)");
  m.unmount();

  console.log("-- the update push opens the store");
  const PN = H.loader({
    "expo-notifications": {}, "expo-device": {}, "expo-constants": { __esModule: true, default: {} },
    "react-native": { Platform: { OS: "android" } },
    "@react-native-async-storage/async-storage": { __esModule: true, default: AsyncStorage },
    "./jobRoutes": { jobTarget: (route, params) => ({ route, params }) },
    "../navigation/routes": { navigateAnywhere: () => {}, pathTo: () => [] },
  })(path.join(H.SRC, "utils", "pushNotifications.js"));
  const t = PN.getRouteFromNotificationData({ type: "app_update", route: "Home", screen: "AppUpdate", version: "1.3.10" });
  ok(t.route === "AppUpdate" && t.params.version === "1.3.10", "the update push → AppUpdate (it used to open Home)");
  ok(PN.getRouteFromNotificationData({ type: "daily_drop", route: "Home" }).route === "Home", "other pushes route as before");
  ok(PN.isUpdatePush({ screen: "AppUpdate" }) && PN.isUpdatePush({ type: "app_update" }) && !PN.isUpdatePush({ ticketRegistrationId: "r1" }), "the update push is recognised (type app_update / screen AppUpdate), a ticket push isn't");
  const src = H.read("app/src/guest/accountRoutes.js");
  ok(/if \(route === "AppUpdate"\) \{\s*require\("\.\.\/update\/openStore"\)\.openStore\(\);\s*return;/.test(src), "openTarget opens the store for AppUpdate, before any sign-in check");
  const app = H.read("App.js");
  ok(/import UpdateGate from "\.\/app\/src\/update\/UpdateGate"/.test(app) && /<UpdateGate \/>/.test(app), "App.js mounts UpdateGate");

  done();
})();
