// Push reach (flag pushReachV1) OFF = the app's registration and permission paths exactly as before.
// The golden file (push-reach-flag-off.golden.json) was recorded on clean main (abe83f2), before any push reach code.
// Every call to Expo notifications, the API and the phone's storage is traced and compared, for:
//   registerForPushNotificationsAsync: permission undetermined (prompt, yes / no), denied (can / can't ask again),
//     granted, prompt: false; the token fetch failing
//   savePushTokenToServer: ok, the server refusing, no connection; removePushTokenFromServer at logout
//   pushMoment for every kind (incl. the new event / reward / welcome / banner), with pushAskV2 off and on; the sheet's
//     answers; the 7-day rule
//   the settings row (PushPermissionRow): rendered text with pushAskV2 off / on, askable / denied
//   redeemReward: the API call, and no notification call (the reward moment does nothing with the flag off)
// Flag reads (flagOn / useFlag) are not traced: reading a flag that is off changes nothing.
//   node tests/app/push-reach-flag-off.test.js            compare with the golden file
//   node tests/app/push-reach-flag-off.test.js --record   (only on clean main, or when a change is intended)
const fs = require("fs");
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();

const GOLDEN = path.join(__dirname, "push-reach-flag-off.golden.json");
const T0 = Date.UTC(2026, 11, 14, 8);
const DAY = 24 * 3600e3;
let trace = [];
const t = (...x) => trace.push(x.map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join(" "));

// ── mocks ──
const store = new Map();
const AsyncStorage = {
  getItem: async (k) => (store.has(k) ? store.get(k) : null),
  setItem: async (k, v) => { t("storage.set", k, v); store.set(k, v); },
  removeItem: async (k) => { t("storage.remove", k); store.delete(k); },
  multiRemove: async (ks) => { t("storage.multiRemove", ks); ks.forEach((k) => store.delete(k)); },
};
let perm = { status: "undetermined", canAskAgain: true };
let promptAnswer = "granted";
let tokenFails = false;
const Notifications = {
  getPermissionsAsync: async () => { t("expo.getPermissions"); return perm; },
  requestPermissionsAsync: async () => { t("expo.requestPermissions"); perm = { status: promptAnswer, canAskAgain: promptAnswer !== "denied" ? true : perm.canAskAgain }; return perm; },
  getExpoPushTokenAsync: async (o) => { t("expo.getToken", o); if (tokenFails) { const e = new Error("fetch failed"); e.code = "E_REGISTRATION_FAILED"; throw e; } return { data: "ExponentPushToken[test]" }; },
  setNotificationChannelAsync: async () => {}, deleteNotificationChannelAsync: async () => {},
  AndroidImportance: { MAX: 5, HIGH: 4, DEFAULT: 3 }, AndroidNotificationVisibility: { PUBLIC: 1 },
  addPushTokenListener: () => ({ remove() {} }),
};
let apiFail = null;
const api = {
  defaults: { baseURL: "https://api.test.local/api" },
  put: async (url, body) => { t("api.put", url, body); if (apiFail) throw apiFail; return { status: 200, data: {} }; },
  post: async (url, body) => { t("api.post", url, body ?? null); if (apiFail) throw apiFail; return { status: 200, data: { ok: true } }; },
  get: async (url) => { t("api.get", url); return { status: 200, data: {} }; },
  delete: async (url, o) => { t("api.delete", url, o ?? null); return { status: 200, data: {} }; },
};
const axios = { delete: async (url, o) => { t("axios.delete", url, { data: o?.data, auth: !!o?.headers?.Authorization }); return { status: 200 }; } };
const flags = {};
const flagOn = async (n) => flags[n] === true;
const useFlag = (n) => flags[n] === true;
const { React, mount } = H.makeReact();
const { rn } = H.makeRN({ Linking: { openSettings: async () => { t("linking.openSettings"); } } });
const stubC = (name) => function Stub(props) { return React.createElement(name, props); };

const load = H.loader({
  react: React,
  "react-native": rn,
  "@react-native-async-storage/async-storage": { __esModule: true, default: AsyncStorage },
  "expo-notifications": Notifications,
  "expo-device": { isDevice: true },
  "expo-constants": { __esModule: true, default: { expoConfig: { extra: { eas: { projectId: "d14cdf3a-2494-4d4f-bee0-90f862bf3389" } } } } },
  axios: { __esModule: true, default: axios, ...axios },
  "@expo/vector-icons": { Ionicons: stubC("Ionicons") },
  "/app/src/api/api": { __esModule: true, default: api },
  "/app/src/api/appFlags": { flagOn, useFlag, watchFlags: () => () => {} },
  "/app/src/hooks/useFlag": { __esModule: true, default: useFlag },
  "./jobRoutes": { jobTarget: (r, p) => ({ route: r, params: p }) },
  "/app/src/navigation/routes": { navigateAnywhere: () => true, pathTo: () => ["x"] },
}, { fallback: () => ({ __esModule: true, default: {} }) });

const P = load(path.join(H.SRC, "utils", "pushNotifications.js"));
const A = load(path.join(H.SRC, "push", "pushAsk.js"));
const E = load(path.join(H.SRC, "engagement", "api", "engagementApi.js")).default || load(path.join(H.SRC, "engagement", "api", "engagementApi.js"));
const Row = load(path.join(H.SRC, "push", "PushPermissionRow.js")).default;

const out = {};
const reset = () => { trace = []; store.clear(); perm = { status: "undetermined", canAskAgain: true }; promptAnswer = "granted"; tokenFails = false; apiFail = null; };
async function scenario(name, fn) {
  reset();
  let result;
  try { result = await fn(); } catch (e) { result = { crashed: `${e.name}: ${e.message}` }; }
  await H.tick(10);
  out[name] = { result: result === undefined ? null : result, calls: trace };
}

(async () => {
  // registration
  await scenario("register_undetermined_yes", async () => P.registerForPushNotificationsAsync());
  await scenario("register_undetermined_no", async () => { promptAnswer = "denied"; return P.registerForPushNotificationsAsync(); });
  await scenario("register_denied_can_ask", async () => { perm = { status: "denied", canAskAgain: true }; promptAnswer = "denied"; return P.registerForPushNotificationsAsync(); });
  await scenario("register_denied_cannot_ask", async () => { perm = { status: "denied", canAskAgain: false }; promptAnswer = "denied"; return P.registerForPushNotificationsAsync(); });
  await scenario("register_granted", async () => { perm = { status: "granted", granted: true, canAskAgain: true }; return P.registerForPushNotificationsAsync(); });
  await scenario("register_prompt_false_undetermined", async () => P.registerForPushNotificationsAsync({ prompt: false }));
  await scenario("register_prompt_false_granted", async () => { perm = { status: "granted", granted: true }; return P.registerForPushNotificationsAsync({ prompt: false }); });
  await scenario("register_token_fails", async () => { perm = { status: "granted", granted: true }; tokenFails = true; return P.registerForPushNotificationsAsync(); });
  // saving / removing
  await scenario("save_ok", async () => P.savePushTokenToServer(api, "ExponentPushToken[test]"));
  await scenario("save_refused", async () => { apiFail = Object.assign(new Error("x"), { response: { status: 401 } }); return P.savePushTokenToServer(api, "ExponentPushToken[test]"); });
  await scenario("save_no_connection", async () => { apiFail = new Error("Network Error"); return P.savePushTokenToServer(api, "ExponentPushToken[test]"); });
  await scenario("remove_at_logout", async () => P.removePushTokenFromServer("https://api.test.local/api", "auth-token", "ExponentPushToken[test]"));

  // moments: pushAskV2 off, every kind (the new ones included)
  const KINDS = ["deal", "confession", "job", "event", "reward", "welcome", "banner"];
  const shown = [];
  A.onPushAsk((x) => shown.push(x));
  await scenario("moments_ask_off", async () => {
    const r = {};
    for (const k of KINDS) r[k] = await A.pushMoment(k, { now: T0 });
    return { r, shown: shown.splice(0) };
  });
  // pushAskV2 on
  flags.pushAskV2 = true;
  await scenario("moments_ask_on_undetermined", async () => {
    const r = {};
    for (const k of KINDS) { A._test.reset(); A.onPushAsk((x) => shown.push(x)); r[k] = await A.pushMoment(k, { now: T0 }); }
    return { r, shown: shown.splice(0) };
  });
  await scenario("moments_ask_on_granted_or_denied", async () => {
    A._test.reset(); A.onPushAsk((x) => shown.push(x));
    perm = { status: "granted", granted: true };
    const g = await A.pushMoment("deal", { now: T0 });
    perm = { status: "denied", canAskAgain: false };
    const d = await A.pushMoment("deal", { now: T0 });
    return { g, d, shown: shown.splice(0) };
  });
  await scenario("answer_on_then_never", async () => {
    A._test.reset(); A.onPushAsk((x) => shown.push(x));
    const first = await A.pushMoment("deal", { now: T0 });
    const ans = await A.answer("on", { register: () => P.registerForPushNotificationsAsync(), save: (tk) => P.savePushTokenToServer(api, tk), now: T0 });
    perm = { status: "undetermined", canAskAgain: true };
    const again = await A.pushMoment("deal", { now: T0 + 30 * DAY });
    return { first, ans, again, shown: shown.splice(0).length };
  });
  await scenario("answer_on_but_os_says_no", async () => {
    A._test.reset(); A.onPushAsk((x) => shown.push(x));
    promptAnswer = "denied";
    await A.pushMoment("job", { now: T0 });
    const ans = await A.answer("on", { register: () => P.registerForPushNotificationsAsync(), save: (tk) => P.savePushTokenToServer(api, tk), now: T0 });
    perm = { status: "denied", canAskAgain: true };
    const later = await A.pushMoment("job", { now: T0 + 10 * DAY });
    return { ans, later, shown: shown.splice(0).length };
  });
  await scenario("not_now_7_days", async () => {
    A._test.reset(); A.onPushAsk((x) => shown.push(x));
    await A.pushMoment("confession", { now: T0 });
    await A.answer("not_now", { now: T0 });
    const d6 = await A.pushMoment("confession", { now: T0 + 6 * DAY });
    const d7 = await A.pushMoment("confession", { now: T0 + 7 * DAY });
    if (d7) await A.answer("not_now", { now: T0 + 7 * DAY });
    const d30 = await A.pushMoment("confession", { now: T0 + 40 * DAY });
    return { d6, d7, d30, shown: shown.splice(0).length };
  });
  flags.pushAskV2 = false;

  // the settings row
  const rowText = async (p) => { perm = p; const m = mount(React.createElement(Row)); await H.tick(10); m.rerender(); const s = H.textOf(m.tree); const lbl = H.find(m.tree, (x) => !!x.props?.accessibilityLabel)?.props?.accessibilityLabel || null; m.unmount(); return { text: s, label: lbl }; };
  await scenario("settings_row_ask_off", async () => rowText({ status: "denied", canAskAgain: false }));
  flags.pushAskV2 = true;
  await scenario("settings_row_ask_on_askable", async () => rowText({ status: "undetermined", canAskAgain: true }));
  await scenario("settings_row_ask_on_denied", async () => rowText({ status: "denied", canAskAgain: false }));
  await scenario("settings_row_ask_on_granted", async () => rowText({ status: "granted", granted: true }));
  flags.pushAskV2 = false;

  // redeem a reward: the API call only
  await scenario("redeem_reward", async () => E.redeemReward("rw1", "br1"));

  const json = JSON.stringify(out, null, 1);
  if (process.argv.includes("--record")) {
    fs.writeFileSync(GOLDEN, `${json}\n`);
    console.log(`recorded ${Object.keys(out).length} scenarios → ${path.basename(GOLDEN)}`);
    process.exit(0);
  }
  const golden = JSON.parse(fs.readFileSync(GOLDEN, "utf8"));
  ok(JSON.stringify(Object.keys(out)) === JSON.stringify(Object.keys(golden)), "the same scenarios as the golden file", Object.keys(out).join(","));
  for (const k of Object.keys(golden)) {
    const a = JSON.stringify(out[k]); const b = JSON.stringify(golden[k]);
    ok(a === b, `${k}: calls and result as before (flag off)`, a === b ? "" : `now ${a.slice(0, 400)}\n      was ${b.slice(0, 400)}`);
  }
  ok(!/ExponentPushToken\[(?!test\])/.test(json), "only the fake token appears");
  done();
})();
