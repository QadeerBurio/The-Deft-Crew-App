// Push reach (flag pushReachV1), the app side:
//   rules (push/reach.js): max 3 automatic asks, the 2nd 7+ days after the 1st, the 3rd 30+ days after the 2nd; never
//     when allowed or the phone won't ask; the banner weekly; the retry schedule; error codes only; no token stored
//   sync: the permission reported only when it changes; the token saved when it changed or after 24 h; a failed save
//     → retried; a failed token fetch reported once a day
//   moments with the flag on: deal, confession, job, event, reward, the soft ask (welcome) and the banner (not counted);
//     the sheet records the phone's REAL answer (a "no" is an ask, and the next one waits for its gap)
//   PushOffBanner: nothing when off / allowed / a guest; ask or settings; hidden for a week; back after a week
//   PushReach: syncs on mount and on every return to the app; the soft ask once after Home, the tour and the goals sheet
//   PushAskHost with the reach words; wiring in App.js, Events, redeemReward, Home, Profile, notification settings
//   the words: plain, lowercase, no dashes, say what they'll get
//   node tests/app/push-reach.test.js
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();

const DAY = 24 * 3600e3;
const T0 = Date.UTC(2026, 11, 14, 8);
const store = new Map();
const AsyncStorage = { getItem: async (k) => (store.has(k) ? store.get(k) : null), setItem: async (k, v) => { store.set(k, v); }, removeItem: async (k) => { store.delete(k); } };
let perm = { status: "undetermined", canAskAgain: true };
let promptAnswer = "granted";
const calls = [];
const Notifications = {
  getPermissionsAsync: async () => { calls.push("perm"); return perm; },
  requestPermissionsAsync: async () => { calls.push("prompt"); perm = { status: promptAnswer, canAskAgain: promptAnswer === "granted" }; return perm; },
  getExpoPushTokenAsync: async () => ({ data: "ExponentPushToken[t]" }),
};
const flags = { pushReachV1: true };
const flagOn = async (n) => flags[n] === true;
const useFlag = (n) => flags[n] === true;
const { React, mount } = H.makeReact();
const appListeners = new Set();
const opened = [];
const { rn } = H.makeRN({
  Linking: { openSettings: async () => { opened.push("settings"); } },
  AppState: { currentState: "active", addEventListener: (_e, fn) => { appListeners.add(fn); return { remove: () => appListeners.delete(fn) }; } },
});
const stubC = (name) => function Stub(props) { return React.createElement(name, props); };
const auth = { token: "jwt", isGuest: false, user: { _id: "u1", role: "student" } };
const AuthContext = React.createContext(auth);
const tour = { running: false, hasEverCompleted: true };
const TourContext = React.createContext(tour);
const sync = { saved: [], reported: [], problems: [], saveOk: true, token: { token: "ExponentPushToken[t]" } };
let goalsOpen = false;

const load = H.loader({
  react: React,
  "react-native": rn,
  "@react-native-async-storage/async-storage": { __esModule: true, default: AsyncStorage },
  "expo-notifications": Notifications,
  "@expo/vector-icons": { Ionicons: stubC("Ionicons") },
  "/app/src/api/appFlags": { flagOn, useFlag },
  "/app/src/hooks/useFlag": { __esModule: true, default: useFlag },
  "/app/src/api/api": { __esModule: true, default: { post: async (url, body) => { sync.problems.push({ url, body }); return { data: {} }; } } },
  "/app/src/context/AuthContext": { AuthContext },
  "/app/src/engagement/tour/TourProvider": { TourContext },
  "/app/src/engagement/api/engagementApi": { engagementApi: { reportPushPermission: async (s) => { sync.reported.push(s); } } },
  "/app/src/utils/pushNotifications": {
    savePushTokenToServer: async (_api, t) => { sync.saved.push(t); return { ok: sync.saveOk }; },
    registerForPushNotificationsAsync: async () => { const p = await Notifications.getPermissionsAsync(); if (p.status !== "granted") await Notifications.requestPermissionsAsync(); return perm.status === "granted" ? "ExponentPushToken[t]" : null; },
  },
  "/app/src/screens/home/GoalsSheet": { isGoalsSheetOpen: () => goalsOpen },
  "/app/src/push/reachToken": { tokenIfAllowed: async () => (perm.status === "granted" ? sync.token : {}) },
  "/app/src/ui/Sheet": { __esModule: true, default: function Sheet(props) { return React.createElement("Sheet", props, props.children); } },
  "/app/src/ui/Button": { __esModule: true, default: function Button(props) { return React.createElement("Button", props); } },
}, { fallback: () => ({ __esModule: true, default: {} }) });

const R = load(path.join(H.SRC, "push", "reach.js"));
const A = load(path.join(H.SRC, "push", "pushAsk.js"));
const Banner = load(path.join(H.SRC, "push", "PushOffBanner.js")).default;
const Reach = load(path.join(H.SRC, "push", "PushReach.js")).default;
const Host = load(path.join(H.SRC, "push", "PushAskHost.js")).default;
const reset = () => { store.clear(); perm = { status: "undetermined", canAskAgain: true }; promptAnswer = "granted"; calls.length = 0; A._test.reset(); R._test.reset(); sync.saved = []; sync.reported = []; sync.problems = []; sync.saveOk = true; };

(async () => {
  console.log("-- rules");
  const st = (x) => ({ asks: 0, lastAskAt: 0, lastAnswer: null, ...x });
  ok(R.due(st({}), T0) === true, "never asked → due");
  ok(R.due(st({ asks: 1, lastAskAt: T0 }), T0 + 6 * DAY) === false && R.due(st({ asks: 1, lastAskAt: T0 }), T0 + 7 * DAY) === true, "2nd ask: 7 days after the 1st");
  ok(R.due(st({ asks: 2, lastAskAt: T0 }), T0 + 29 * DAY) === false && R.due(st({ asks: 2, lastAskAt: T0 }), T0 + 30 * DAY) === true, "3rd ask: 30 days after the 2nd");
  ok(R.due(st({ asks: 3, lastAskAt: T0 }), T0 + 400 * DAY) === false, "never a 4th");
  ok(R.due(st({ asks: 1, lastAskAt: T0, lastAnswer: "granted" }), T0 + 400 * DAY) === false, "allowed after an ask → never again");
  ok(R.canAsk({ status: "undetermined", canAskAgain: true }) && !R.canAsk({ status: "denied", canAskAgain: false }) && !R.canAsk({ status: "granted", granted: true }), "can ask: not allowed and the phone can still show its prompt");
  ok(R.bannerDue({ bannerHiddenAt: 0 }, { status: "denied" }, T0) && !R.bannerDue({ bannerHiddenAt: T0 }, { status: "denied" }, T0 + 6 * DAY) && R.bannerDue({ bannerHiddenAt: T0 }, { status: "denied" }, T0 + 7 * DAY) && !R.bannerDue({}, { status: "granted" }, T0), "banner: when off; hidden for a week");
  ok(R.bannerAction({ canAskAgain: false }) === "settings" && R.bannerAction({ canAskAgain: true }) === "ask", "banner: settings when the phone won't ask, else the soft ask");
  ok([0, 1, 2, 3, 9].map(R.retryDelay).join() === "30000,120000,600000,1800000,1800000", "retry: 30 s, 2 min, 10 min, then every 30 min");
  ok(R.errorTypeOf({ code: "E_REGISTRATION_FAILED" }) === "E_REGISTRATION_FAILED" && R.errorTypeOf(new Error("x")) === "Error" && R.errorTypeOf({ code: "has spaces and someone@x.com" }) === "unknown", "error type: a short code only, never a message");
  ok(!/ExponentPushToken/.test(R.hashOf("u1|ExponentPushToken[t]")), "only a hash of the token is kept");

  console.log("-- sync");
  reset();
  perm = { status: "granted", granted: true };
  const deps = (x = {}) => ({ accountId: "u1", getPermissions: async () => perm, getToken: async () => sync.token, save: async (t) => { sync.saved.push(t); return { ok: sync.saveOk }; }, report: async (s) => { sync.reported.push(s); }, reportProblem: async (e) => { sync.problems.push(e); }, now: T0, ...x });
  let r = await R.syncOnce(deps());
  ok(r.reported === "granted" && r.saved === true && sync.saved.length === 1, "first open: permission reported, token saved", JSON.stringify(r));
  r = await R.syncOnce(deps({ now: T0 + 3600e3 }));
  ok(r.skipped === true && !r.reported && sync.saved.length === 1 && sync.reported.length === 1, "an hour later: nothing changed → no report, no save");
  r = await R.syncOnce(deps({ now: T0 + 25 * 3600e3 }));
  ok(r.saved === true && sync.saved.length === 2, "after 24 h: saved again");
  sync.token = { token: "ExponentPushToken[new]" };
  r = await R.syncOnce(deps({ now: T0 + 26 * 3600e3 }));
  ok(r.saved === true && sync.saved.length === 3, "the token changed: saved at once");
  r = await R.syncOnce(deps({ now: T0 + 27 * 3600e3, accountId: "u2" }));
  ok(r.saved === true && sync.saved.length === 4, "another account on this phone: saved at once");
  sync.token = { token: "ExponentPushToken[t3]" }; sync.saveOk = false;
  r = await R.syncOnce(deps({ now: T0 + 28 * 3600e3 }));
  ok(r.failed === true, "the save didn't go through → failed (PushReach retries)");
  sync.saveOk = true;
  r = await R.syncOnce(deps({ now: T0 + 28 * 3600e3 + 30e3 }));
  ok(r.saved === true, "…the retry saves it");
  perm = { status: "denied", canAskAgain: false };
  r = await R.syncOnce(deps({ now: T0 + 29 * 3600e3 }));
  ok(r.reported === "denied" && !r.saved && sync.reported.slice(-1)[0] === "denied", "turned off in the phone's settings: reported once, no token asked for");
  r = await R.syncOnce(deps({ now: T0 + 30 * 3600e3 }));
  ok(!r.reported, "…not reported again");
  perm = { status: "granted", granted: true }; sync.token = { errorType: "E_REGISTRATION_FAILED" };
  r = await R.syncOnce(deps({ now: T0 + 31 * 3600e3 }));
  ok(r.problem === "E_REGISTRATION_FAILED" && sync.problems.slice(-1)[0] === "E_REGISTRATION_FAILED", "a token Expo can't give → reported (the code only)");
  r = await R.syncOnce(deps({ now: T0 + 32 * 3600e3 }));
  ok(!r.problem, "…once a day");
  r = await R.syncOnce(deps({ now: T0 + 60 * 3600e3 }));
  ok(r.problem === "E_REGISTRATION_FAILED", "…and again the next day");
  sync.token = { token: "ExponentPushToken[t]" };

  console.log("-- moments and the sheet (flag on)");
  reset();
  const shown = [];
  A.onPushAsk((x) => shown.push(x));
  for (const k of ["deal", "confession", "job", "event", "reward", "welcome"]) {
    A._test.reset(); A.onPushAsk((x) => shown.push(x)); store.clear();
    ok((await A.pushMoment(k, { now: T0 })) === true && shown.slice(-1)[0].kind === k && shown.slice(-1)[0].reach === true, `${k}: the sheet shows (never asked)`);
  }
  A._test.reset(); A.onPushAsk((x) => shown.push(x)); store.clear();
  perm = { status: "granted", granted: true };
  ok((await A.pushMoment("deal", { now: T0 })) === false, "allowed → not shown");
  perm = { status: "denied", canAskAgain: false };
  ok((await A.pushMoment("deal", { now: T0 })) === false, "the phone won't ask → not shown");
  perm = { status: "undetermined", canAskAgain: true };
  // the real answer: "turn on", then the phone says no
  promptAnswer = "denied";
  await A.pushMoment("deal", { now: T0 });
  let ans = await A.answerReach("on", { register: async () => { await Notifications.requestPermissionsAsync(); }, now: T0 });
  let s = await R.readState();
  ok(ans.granted === false && s.asks === 1 && s.lastAnswer === "denied", "\"turn on\" then the phone says no → recorded as no (the old sheet recorded \"on\")", JSON.stringify(s));
  perm = { status: "denied", canAskAgain: true };
  ok((await A.pushMoment("job", { now: T0 + 6 * DAY })) === false, "…next ask not before 7 days");
  ok((await A.pushMoment("job", { now: T0 + 7 * DAY })) === true, "…after 7 days: asked again (the phone can still ask)");
  await A.answerReach("not_now", { now: T0 + 7 * DAY });
  ok((await A.pushMoment("event", { now: T0 + 36 * DAY })) === false && (await A.pushMoment("event", { now: T0 + 37 * DAY })) === true, "3rd ask: 30 days after the 2nd");
  await A.answerReach("not_now", { now: T0 + 37 * DAY });
  ok((await A.pushMoment("reward", { now: T0 + 400 * DAY })) === false && (await R.readState()).asks === 3, "never a 4th");
  ok((await A.reachMoment("banner", { force: true, now: T0 + 400 * DAY })) === true, "the banner's tap still opens the sheet (the student's choice)");
  await A.answerReach("not_now", { counted: false, now: T0 + 400 * DAY });
  ok((await R.readState()).asks === 3, "…and isn't counted");
  // "turn on" and the phone says yes
  reset(); A.onPushAsk((x) => shown.push(x));
  let synced = 0; R.on("sync", () => { synced += 1; });
  await A.pushMoment("reward", { now: T0 });
  ans = await A.answerReach("on", { register: async () => { await Notifications.requestPermissionsAsync(); }, now: T0 });
  s = await R.readState();
  ok(ans.granted === true && s.lastAnswer === "granted" && synced === 1, "\"turn on\" and yes → recorded, and a sync runs (the token is saved)");
  perm = { status: "undetermined", canAskAgain: true };
  ok((await A.pushMoment("deal", { now: T0 + 100 * DAY })) === false, "…never asked again");
  flags.pushReachV1 = false; reset(); A.onPushAsk((x) => shown.push(x));
  ok((await A.pushMoment("event", { now: T0 })) === false && (await A.pushMoment("reward", { now: T0 })) === false && (await A.pushMoment("welcome", { now: T0 })) === false, "flag off: the new moments do nothing");
  flags.pushReachV1 = true;

  console.log("-- the sheet with the reach words");
  reset();
  let m = mount(React.createElement(Host));
  A.onPushAsk(() => {}); // a second listener is fine
  await A.pushMoment("welcome", { now: T0 });
  await H.tick(5); m.rerender();
  const sheet = H.find(m.tree, (x) => x.type === "Sheet");
  const buttons = H.findAll(m.tree, (x) => x.type === "Button").map((b) => b.props.title);
  ok(sheet && sheet.props.title === R.COPY.title && H.textOf(m.tree).includes(R.COPY.reasons.welcome) && buttons.join() === "turn on,not now", "welcome sheet: title, what they'll get, turn on / not now", JSON.stringify({ title: sheet?.props.title, buttons }));
  const tourGate = load(path.join(H.SRC, "engagement", "tour", "tourGate.js"));
  ok(tourGate.isTourHeld() === true, "the tour waits while the sheet is up");
  promptAnswer = "granted";
  await H.find(m.tree, (x) => x.type === "Button" && x.props.title === "turn on").props.onPress();
  await H.tick(10); m.rerender();
  ok(!H.find(m.tree, (x) => x.type === "Sheet") && calls.includes("prompt") && (await R.readState()).lastAnswer === "granted" && tourGate.isTourHeld() === false, "turn on → the phone's prompt, answer recorded, sheet closed, tour free");
  m.unmount();

  console.log("-- the banner");
  reset();
  const render = async (props = {}) => { const mm = mount(React.createElement(Banner, props)); await H.tick(10); mm.rerender(); return mm; };
  flags.pushReachV1 = false;
  m = await render();
  ok(!H.find(m.tree, (x) => x.props?.testID === "push-off-banner"), "flag off: nothing"); m.unmount();
  flags.pushReachV1 = true;
  perm = { status: "granted", granted: true };
  m = await render();
  ok(!H.find(m.tree, (x) => x.props?.testID === "push-off-banner"), "allowed: nothing"); m.unmount();
  perm = { status: "undetermined", canAskAgain: true };
  m = await render({ place: "home" });
  ok(R.wasHomeSeen() === true, "place=home tells PushReach Home was shown");
  let b = H.find(m.tree, (x) => x.props?.testID === "push-off-banner");
  ok(b && H.textOf(b).includes(R.COPY.banner.title) && H.textOf(b).includes(R.COPY.banner.ask) && H.textOf(b).includes("turn on"), "off, the phone can ask: \"notifications are off\" + what they'll get + turn on", H.textOf(b));
  const hide = H.find(m.tree, (x) => x.props?.testID === "push-off-banner-hide");
  ok(hide.props.accessibilityLabel === "hide for a week" && hide.props.style.minWidth >= 44 && hide.props.style.minHeight >= 44, "the × is labelled and 44 pt");
  A.onPushAsk((x) => shown.push(x)); shown.length = 0;
  await H.find(m.tree, (x) => x.props?.testID === "push-off-banner-action").props.onPress();
  await H.tick(5);
  ok(shown.slice(-1)[0]?.kind === "banner" && shown.slice(-1)[0]?.counted === false, "tap → the soft ask (not counted)");
  A._test.reset();
  await hide.props.onPress(); await H.tick(10); m.rerender();
  ok(!H.find(m.tree, (x) => x.props?.testID === "push-off-banner"), "× → hidden"); m.unmount();
  const hiddenAt = (await R.readState()).bannerHiddenAt;
  await R.writeState({ bannerHiddenAt: hiddenAt - 7 * DAY - 1000 });
  perm = { status: "denied", canAskAgain: false };
  m = await render({ place: "profile" });
  b = H.find(m.tree, (x) => x.props?.testID === "push-off-banner");
  ok(b && H.textOf(b).includes(R.COPY.banner.settings) && H.textOf(b).includes("open settings"), "a week later, the phone won't ask: back, with \"open settings\"");
  await H.find(m.tree, (x) => x.props?.testID === "push-off-banner-action").props.onPress();
  ok(opened.includes("settings"), "tap → the phone's settings"); m.unmount();
  const prevAuth = { ...auth }; auth.isGuest = true;
  m = await render();
  ok(!H.find(m.tree, (x) => x.props?.testID === "push-off-banner"), "a guest: nothing"); m.unmount();
  Object.assign(auth, prevAuth);

  console.log("-- PushReach");
  reset();
  perm = { status: "granted", granted: true };
  m = mount(React.createElement(Reach));
  await H.tick(20);
  ok(sync.reported.join() === "granted" && sync.saved.length === 1, "mount: permission reported, token saved", JSON.stringify({ reported: sync.reported, saved: sync.saved.length }));
  appListeners.forEach((fn) => fn("background")); appListeners.forEach((fn) => fn("active"));
  await H.tick(20);
  ok(sync.saved.length === 1 && sync.reported.length === 1, "back to the app, nothing changed: no report, no save");
  perm = { status: "denied", canAskAgain: false };
  appListeners.forEach((fn) => fn("active")); await H.tick(20);
  ok(sync.reported.slice(-1)[0] === "denied", "back from the phone's settings with it off: reported");
  perm = { status: "granted", granted: true }; sync.token = { token: "ExponentPushToken[again]" };
  appListeners.forEach((fn) => fn("active")); await H.tick(20);
  ok(sync.reported.slice(-1)[0] === "granted" && sync.saved.length === 2, "turned back on in settings: registered at once on return");
  m.unmount();
  flags.pushReachV1 = false; reset();
  m = mount(React.createElement(Reach)); await H.tick(20);
  ok(sync.saved.length === 0 && sync.reported.length === 0 && calls.length === 0, "flag off: PushReach does nothing"); m.unmount();
  flags.pushReachV1 = true;

  console.log("-- the soft ask after the first login (waits ~3-5 s)");
  reset(); sync.token = { token: "ExponentPushToken[t]" };
  A.onPushAsk((x) => shown.push(x)); shown.length = 0;
  goalsOpen = true;
  R.markHomeSeen();
  m = mount(React.createElement(Reach));
  await H.tick(5500);
  ok(!shown.some((x) => x.kind === "welcome"), "the goals sheet is open: waits");
  goalsOpen = false;
  await H.tick(4500);
  ok(shown.filter((x) => x.kind === "welcome").length === 1, "goals sheet closed, tour done, Home shown → the soft ask, once", JSON.stringify(shown.map((x) => x.kind)));
  m.unmount();

  console.log("-- wiring");
  const app = H.read("App.js");
  ok(/<PushReach \/>/.test(app) && /\(await flagOn\("pushAskV2"\)\.catch\(\(\) => false\)\) \|\| \(await flagOn\("pushReachV1"\)\.catch\(\(\) => false\)\)/.test(app), "App.js: PushReach mounted; no prompt at login when pushReachV1 is on (else as today)");
  ok(/pushMoment\("event"\)/.test(H.read("app/src/screens/Events/Events.js")) && /require\("\.\.\/\.\.\/push\/pushAsk"\)\.pushMoment\("reward"\)/.test(H.read("app/src/engagement/api/engagementApi.js")), "moments: an event registration, a reward redeemed");
  ok(/<PushOffBanner place="home" \/>/.test(H.read("app/src/screens/Home.js")) && /<PushOffBanner place="profile" \/>/.test(H.read("app/src/screens/ProfileScreen.js")), "the banner on Home and Profile");
  ok(/useFlag\("pushAskV2"\) === true \|\| reachOn/.test(H.read("app/src/engagement/screens/NotificationSettingsScreen.js")), "notification settings: the row shows with pushReachV1");

  console.log("-- the words");
  const words = JSON.stringify(R.COPY);
  ok(!/[—–]/.test(words), "no em or en dashes");
  const texts = []; (function walk(o) { for (const v of Object.values(o)) typeof v === "string" ? texts.push(v) : walk(v); })(R.COPY);
  ok(texts.length >= 15 && texts.every((x) => x === x.toLowerCase()), "lowercase (every text)", texts.filter((x) => x !== x.toLowerCase()).join(" | "));
  ok(!/stay updated|stay up to date|don't miss out/i.test(words), "no \"stay updated\"");
  ok(/deals near you/.test(R.COPY.reasons.welcome) && /campus/.test(R.COPY.reasons.welcome) && /reward/.test(R.COPY.reasons.welcome) && /deals near you/.test(R.COPY.banner.ask) && /campus events/.test(R.COPY.banner.ask) && /rewards/.test(R.COPY.banner.ask), "says what they'll get: deals near you, campus events, rewards");
  done();
})();
