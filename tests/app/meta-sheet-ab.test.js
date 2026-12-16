// The Meta consent sheet A/B test (feat/meta-sheet-ab, flag metaSheetEarlyV1).
//   1. the real metaSheetAb.js: the split (the server's fixed vectors, ~50/50, stable), who is in the test (flag on AND
//      signed up on this phone), the counts (once per student per event, only {event}, never for students outside it)
//   2. the real metaEvents.js: sign-up marks "signed up on this phone" (nothing to Meta); the early gate drops only the
//      value rule (consent off, already answered, onboarding not done, Meta off: still no sheet)
//   3. the real MetaEventsHost with the real metaSheetAb.js (flag, tour and Home controlled here):
//      flag off = today exactly (and nothing counted); group A = today's rule; group B = on Home ~1.5 s after the tour
//      ends or is skipped, without value; "not now" closes it for good; iPhone: Apple's prompt only after "continue"
const path = require("path");
const fs = require("fs");
const Module = require("module");
const APP = require("../paths").APP;
const reqApp = Module.createRequire(path.join(APP, "package.json"));
const babel = reqApp("@babel/core");
// ---- a test clock (fix/flaky-under-load) ----
// The sheet waits on timers: 1.5 s after the tour, a re-check every 4 s, 600 ms on iOS. On real time the checks
// ("1.1 s after the tour → not yet") failed whenever the machine was busy: 22 waits of 50 ms took more than 1.5 s, so
// the real 1.5 s timer had already fired. Here timers run only when the test moves this clock, so 1.1 s is exactly
// 1.1 s however slow the machine is. Promises in between are let through with setImmediate (not replaced).
const realImmediate = setImmediate;
let clockMs = 0, timerSeq = 0;
const timers = new Map();
global.setTimeout = (fn, ms = 0, ...args) => { const id = ++timerSeq; timers.set(id, { at: clockMs + Math.max(0, Number(ms) || 0), fn: () => fn(...args) }); return id; };
global.setInterval = (fn, ms = 0, ...args) => { const id = ++timerSeq; const every = Math.max(1, Number(ms) || 0); timers.set(id, { at: clockMs + every, every, fn: () => fn(...args) }); return id; };
global.clearTimeout = global.clearInterval = (id) => { timers.delete(id); };
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => realImmediate(r)); };
const advance = async (ms) => {
  const end = clockMs + ms;
  await flush();
  for (;;) {
    const next = [...timers].filter(([, t]) => t.at <= end).sort((x, y) => x[1].at - y[1].at)[0];
    if (!next) break;
    const [id, t] = next;
    clockMs = t.at;
    if (t.every) t.at += t.every; else timers.delete(id);
    t.fn();
    await flush();
  }
  clockMs = end;
  await flush();
};
const tick = (ms = 20) => advance(ms);
let failed = 0, passed = 0;
const ok = (c, l, x = "") => { c ? passed++ : failed++; console.log(`${c ? "ok  " : "FAIL"}  ${l}${!c && x ? "  → " + String(x).slice(0, 300) : ""}`); };
console.warn = () => {};

const compile = (rel, mods, jsx = false) => {
  const file = path.join(APP, rel);
  const plugins = [...(jsx ? [[reqApp.resolve("@babel/plugin-transform-react-jsx"), { runtime: "classic" }]] : []), reqApp.resolve("@babel/plugin-transform-modules-commonjs")];
  const { code } = babel.transformSync(fs.readFileSync(file, "utf8"), { filename: file, babelrc: false, configFile: false, plugins });
  const m = new Module(file); m.filename = file;
  m.require = (id) => (id in mods ? mods[id] : (() => { throw new Error("unexpected require " + id); })());
  m._compile(code, file);
  return m.exports;
};

// the server's fixed vectors (tests/meta-sheet-ab/run.js in the server repo has the same)
const VECTORS = { "000000000000000000000001": "A", "64b7f0c2a1b2c3d4e5f60718": "B", "65a1d2e3f4a5b6c7d8e9f001": "B", "6577aa00bb11cc22dd33ee44": "A" };
const ID_A = "000000000000000000000001";
const ID_B = "64b7f0c2a1b2c3d4e5f60718";

// ---- shared fakes ----
const store = new Map();
const storage = { getItem: async (k) => (store.has(k) ? store.get(k) : null), setItem: async (k, v) => { store.set(k, v); }, removeItem: async (k) => { store.delete(k); }, getAllKeys: async () => [...store.keys()] };
const flags = { metaSheetEarlyV1: null };
const flagSubs = new Set();
const setFlag = (v) => { flags.metaSheetEarlyV1 = v; flagSubs.forEach((f) => f()); };

// hook runtime (as tests/app/meta-consent.test.js), with useContext per context
const hooks = new Map(); let cur = null, pendingEffects = []; const roots = new Map(); let auth = {};
const TourCtx = { name: "TourContext" };
const tour = { running: false, homeReady: false };
const slot = (init) => { const list = hooks.get(cur.path) || hooks.set(cur.path, []).get(cur.path); const i = cur.i++; if (!(i in list)) list[i] = init(); return [list, i]; };
const React = {
  createElement: (type, props, ...children) => ({ type, props: { ...(props || {}), children: children.length <= 1 ? children[0] : children } }),
  Fragment: "Fragment",
  useState(init) { const [l, i] = slot(() => ({ v: typeof init === "function" ? init() : init })); const owner = cur.path.split("/")[0]; return [l[i].v, (v) => { l[i].v = typeof v === "function" ? v(l[i].v) : v; roots.get(owner)?.(); }]; },
  useContext(ctx) { return ctx === TourCtx ? { ...tour } : auth; },
  useEffect(fn, deps) { const [l, i] = slot(() => ({ deps: undefined, cleanup: null })); const s = l[i]; if (!deps || !s.deps || deps.some((d, k) => !Object.is(d, s.deps[k]))) pendingEffects.push(() => { if (s.cleanup) s.cleanup(); s.deps = deps; s.cleanup = fn() || null; }); },
};
React.default = React;
function expand(el, p) {
  if (el == null || typeof el !== "object") return el;
  if (Array.isArray(el)) return el.map((c, k) => expand(c, `${p}.${k}`));
  if (typeof el.type === "function") { const prev = cur; const np = p + "/" + (el.type.name || "C"); cur = { path: np, i: 0 }; const out = el.type(el.props); cur = prev; return expand(out, np); }
  return { type: el.type, props: { ...el.props, children: expand(el.props.children, p + "." + el.type) } };
}
const mounted = [];
function mount(element) {
  let tree = null; let alive = true; const root = "root" + Math.random();
  const render = () => { if (!alive) return; tree = expand(element, root); const fx = pendingEffects; pendingEffects = []; fx.forEach((f) => f()); };
  roots.set(root, render); render();
  const m = { get tree() { return tree; }, rerender: render, unmount: () => { alive = false; roots.delete(root); } };
  mounted.forEach((x) => x.unmount()); mounted.length = 0; mounted.push(m);
  return m;
}
const all = (t, pred, out = []) => { if (t == null || typeof t !== "object") return out; if (Array.isArray(t)) { t.forEach((x) => all(x, pred, out)); return out; } if (pred(t)) out.push(t); all(t.props?.children, pred, out); return out; };

// ---- 1. the real metaSheetAb.js ----
const AB = compile("app/src/analytics/metaSheetAb.js", {
  react: React,
  "@react-native-async-storage/async-storage": { __esModule: true, default: storage },
  "../api/appFlags": { knownFlag: (n) => (n in flags ? flags[n] : null), subscribeFlags: (fn) => { flagSubs.add(fn); return () => flagSubs.delete(fn); } },
  "../engagement/tour/TourProvider": { TourContext: TourCtx },
});
const posts = [];
let postFails = false;
Object.assign(AB._test.deps, { storage, post: async (url, body) => { if (postFails) throw new Error("Network Error"); posts.push({ url, body }); return { status: 204 }; } });

// ---- 2. the real metaEvents.js ----
const sdkCalls = [];
const fakeSdk = new Proxy({}, { get: (t, k) => (typeof k === "string" && k !== "then" ? new Proxy(() => {}, { get: () => () => sdkCalls.push(k), apply: () => sdkCalls.push(k) }) : undefined) });
const M = compile("app/src/analytics/metaEvents.js", {
  "@react-native-async-storage/async-storage": { __esModule: true, default: storage },
  axios: { __esModule: true, default: { get: async () => { throw new Error("use deps"); } } },
  "expo-constants": { __esModule: true, default: { expoConfig: { extra: { meta: { enabled: true } } } } },
  "../api/api": { BASE_URL: "https://example.test/api" },
  "react-native": { Platform: { OS: "android" } },
});

// ---- 3. the host: fake metaEvents with the real gate's rule (checked against the real one in part 2) ----
const meta = { available: true, measurement: true, denied: false, ids: null, value: false, user: undefined, idsSet: [], tracked: 0, listeners: new Set() };
const emit = () => meta.listeners.forEach((f) => f());
const platform = { OS: "android" };
const held = new Set();
const fakeMeta = {
  metaAvailable: () => meta.available,
  measurementAllowed: () => meta.measurement,
  setConsent: async () => true,
  getIdsChoice: () => meta.ids,
  setIdsChoice: async (v) => { meta.idsSet.push(v); meta.ids = v ? "allowed" : "declined"; emit(); return true; },
  identifiersOn: () => meta.ids === "allowed",
  trackingStatus: () => null,
  shouldShowPrescreen: ({ onboardingDone, early = false }) => meta.available && !meta.denied && !!meta.user && meta.ids == null && (early === true || meta.value) && onboardingDone === true,
  setMetaUser: async (u) => { meta.user = u; },
  refreshFlags: async () => {},
  subscribe: (fn) => { meta.listeners.add(fn); return () => meta.listeners.delete(fn); },
  onAppState: async () => {},
  requestTracking: async () => { meta.tracked++; return "granted"; },
};
const Host = compile("app/src/analytics/MetaConsent.js", {
  react: React,
  "react-native": { View: "View", Text: "Text", Platform: platform, StyleSheet: { create: (x) => x }, AppState: { currentState: "active", addEventListener: () => ({ remove() {} }) } },
  "@react-native-async-storage/async-storage": { __esModule: true, default: storage },
  "../context/AuthContext": { AuthContext: {} },
  "../ui": { Sheet: "Sheet", Button: "Button" },
  "../theme/tokens": { color: { ink: "#111" }, font: { body: "b" }, MAX_FONT_SCALE: 1.3 },
  "../engagement/tour/tourGate": { holdTour: (k) => held.add(k), releaseTour: (k) => held.delete(k) },
  "./metaEvents": fakeMeta,
  "./metaRedemptions": { checkRedemptions: async () => 0 },
  "./metaBuildReport": { reportMetaBuild: async () => "sent" },
  "./metaSheetAb": AB,
  // feat/ambassador-popup: the after-onboarding queue (its own test: ambassador-popup.test.js); here it never blocks
  "../api/appFlags": { knownFlag: (n) => (n in flags ? flags[n] : null), subscribeFlags: (fn) => { flagSubs.add(fn); return () => flagSubs.delete(fn); } },
  "../onboarding/afterOnboarding": { subscribe: () => () => {}, begin: () => true, end() {}, cancel() {}, settle() {}, reset() {}, state: () => "waiting", showingNow: () => null },
}, true);
const sheet = (t) => all(t, (n) => n.type === "Sheet")[0];
const btn = (t, title) => all(t, (n) => n.type === "Button" && n.props.title === title)[0];
const visible = (m) => sheet(m.tree).props.visible === true;
const TOUR_KEY = "@tdc_tour_device_v1_done";

// a student on a phone: tour state, signed up here or not, flag
function student(id, { signedUpHere = true, flag = true, tourDone = false, running = false, home = true, value = false } = {}) {
  store.clear(); posts.length = 0; postFails = false; held.clear();
  Object.assign(meta, { available: true, measurement: true, denied: false, ids: null, value, user: undefined, idsSet: [], tracked: 0 });
  meta.listeners.clear();
  hooks.clear();
  flags.metaSheetEarlyV1 = flag;
  if (signedUpHere) store.set(`tdc.metaSheet.signedUpHere.v1.${id}`, "1");
  store.set(TOUR_KEY, tourDone ? "1" : "pending");
  Object.assign(tour, { running, homeReady: home });
  auth = { user: { _id: id }, token: "t", isGuest: false };
  return mount(React.createElement(Host.default));
}
// the tour ends (finish or skip: both write "1"); the provider re-renders its consumers
const endTour = (m) => { store.set(TOUR_KEY, "1"); tour.running = false; m.rerender(); };
const settle = async (m, ms) => { const step = 50; for (let t = 0; t < ms; t += step) { await tick(step); m.rerender(); } };

(async () => {
  console.log("── 1. the split and who is in the test");
  ok(Object.entries(VECTORS).every(([id, g]) => AB.groupOf(id) === g), "the server's fixed vectors give the same groups (A, B, B, A)", JSON.stringify(Object.keys(VECTORS).map(AB.groupOf)));
  let a = 0; const N = 20000;
  const hex = () => Array.from({ length: 24 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
  for (let i = 0; i < N; i++) if (AB.groupOf(hex()) === "A") a++;
  ok(Math.abs(a / N - 0.5) < 0.015, `~50/50 over ${N} account ids (A: ${a})`, a);
  ok([1, 2, 3, 4, 5].every(() => AB.groupOf(ID_B) === "B"), "stable: the same student is always in the same group");
  store.clear();
  setFlag(true);
  ok((await AB.testGroup(ID_B)) === null, "flag on but the account wasn't made on this phone: not in the test");
  await AB.markSignedUpHere(ID_B);
  ok((await AB.testGroup(ID_B)) === "B", "flag on + signed up here: in the test, group from the id");
  setFlag(false);
  ok((await AB.testGroup(ID_B)) === null, "flag off: not in the test");
  setFlag(null);
  ok((await AB.testGroup(ID_B)) === null, "flag not known yet: not in the test");
  ok((await AB.testGroup(null)) === null, "signed out: not in the test");

  console.log("── the counts");
  posts.length = 0; setFlag(false);
  ok((await AB.reportSheet("shown", ID_B)) === "skipped" && posts.length === 0, "flag off: nothing sent");
  setFlag(true);
  ok((await AB.reportSheet("shown", ID_A)) === "skipped" && posts.length === 0, "not signed up on this phone: nothing sent");
  ok((await AB.reportSheet("allow", ID_B)) === "skipped" && posts.length === 0, "an unknown event: nothing sent");
  ok((await AB.reportSheet("shown", ID_B)) === "sent" && (await AB.reportSheet("shown", ID_B)) === "already" && posts.length === 1, "shown: sent once per student");
  ok(posts[0].url === "/app/meta-sheet" && JSON.stringify(posts[0].body) === '{"event":"shown"}', "only { event } is sent: no group, id, name or device", JSON.stringify(posts[0]));
  postFails = true;
  ok((await AB.reportSheet("yes", ID_B)) === "error", "offline: 'error', never throws");
  postFails = false;
  ok((await AB.reportSheet("yes", ID_B)) === "sent" && posts.length === 2, "a failed report is sent the next time");

  console.log("── 2. the real metaEvents.js");
  M._test.reset(); store.clear(); sdkCalls.length = 0;
  Object.assign(M._test.deps, { storage, get: async () => ({ data: { metaEvents: true } }), buildEnabled: () => true, loadSdk: () => fakeSdk, platform: () => "android", every: () => () => {}, now: () => Date.now() });
  await M.refreshFlags({ force: true });
  await M.setMetaUser(ID_B, { email: "s@student.example", phone: "03001234567" });
  await M.metaEvents.registration(ID_B);
  ok(store.get(`tdc.metaSheet.signedUpHere.v1.${ID_B}`) === "1", "sign-up marks the account as made on this phone");
  ok(sdkCalls.length === 0, "…and nothing reaches Meta (no consent yet)", sdkCalls.join());
  setFlag(true);
  ok((await AB.testGroup(ID_B)) === "B", "metaSheetAb reads the same mark (same key)");
  ok(M.shouldShowPrescreen({ onboardingDone: true }) === false, "today's gate: no value yet → no sheet");
  ok(M.shouldShowPrescreen({ onboardingDone: true, early: true }) === true, "early: no value needed");
  ok(M.shouldShowPrescreen({ onboardingDone: false, early: true }) === false, "early: onboarding not done → no sheet");
  await M.markValue("job_view");
  ok(M.shouldShowPrescreen({ onboardingDone: true }) === true, "today's gate unchanged: value seen → sheet");
  await M.setConsent(false);
  ok(M.shouldShowPrescreen({ onboardingDone: true, early: true }) === false, "early: measurement switched off → no sheet");
  await M.setConsent(true); await M.setIdsChoice(false);
  ok(M.shouldShowPrescreen({ onboardingDone: true, early: true }) === false, "early: already answered (once per student) → no sheet");
  M._test.reset(); await M.setMetaUser("u-off"); Object.assign(M._test.deps, { get: async () => ({ data: { metaEvents: false } }) }); await M.refreshFlags({ force: true });
  ok(M.shouldShowPrescreen({ onboardingDone: true, early: true }) === false, "early: Meta switched off by the server → no sheet");

  console.log("── 3. flag off: today exactly");
  let m = student(ID_B, { flag: false, tourDone: true });
  await settle(m, 3200);
  ok(!visible(m), "flag off, tour done, on Home, no value → no sheet (today's rule)");
  meta.value = true; emit(); await settle(m, 200);
  ok(visible(m), "flag off + value → the sheet, as today");
  ok(posts.length === 0, "flag off: nothing counted");
  await btn(m.tree, "not now").props.onPress(); await settle(m, 100);
  ok(posts.length === 0 && meta.idsSet.join() === "false" && !visible(m), "flag off: 'not now' as today, nothing counted");

  console.log("── group A: today's rule, counted");
  m = student(ID_A, { tourDone: false, running: true });
  endTour(m); await settle(m, 3200);
  ok(!visible(m), "group A: tour over, on Home, no value → no sheet");
  meta.value = true; emit(); await settle(m, 200);
  ok(visible(m), "group A: value seen → the sheet");
  await settle(m, 100);
  ok(posts.map((p) => p.body.event).join() === "shown", "group A: 'shown' counted once", JSON.stringify(posts));
  await btn(m.tree, "continue").props.onPress(); await settle(m, 100);
  ok(meta.idsSet.join() === "true" && posts.map((p) => p.body.event).join() === "shown,yes" && !visible(m), "group A: continue → identifiers yes, 'yes' counted, closed");
  ok(meta.tracked === 0, "Android: no Apple prompt");

  console.log("── group B: on Home ~1.5 s after the tour ends or is skipped");
  m = student(ID_B, { tourDone: false, running: true });
  await settle(m, 2000);
  ok(!visible(m), "group B: tour still running → no sheet");
  endTour(m);
  await settle(m, 1100);
  ok(!visible(m), "group B: 1.1 s after the tour ends → not yet");
  await settle(m, 650);
  ok(visible(m), "group B: ~1.5 s after the tour ends → the sheet, without any value");
  ok(meta.value === false, "…value was never seen");
  ok(posts.map((p) => p.body.event).join() === "shown", "group B: 'shown' counted once");
  ok(held.has("meta-prescreen"), "the tour gate is held while it shows (as today)");
  await btn(m.tree, "not now").props.onPress(); await settle(m, 100);
  ok(meta.idsSet.join() === "false" && !visible(m) && posts.map((p) => p.body.event).join() === "shown,not_now", "group B: not now → closes, never blocks, 'not_now' counted");
  m = student(ID_B, { tourDone: true }); meta.ids = "declined"; await settle(m, 3300);
  ok(!visible(m), "group B: once per student (already answered → never again)");
  ok(posts.length === 0, "…and nothing counted again");

  m = student(ID_B, { tourDone: true, home: false });
  await settle(m, 3300);
  ok(!visible(m), "group B: not on Home → waits");
  tour.homeReady = true; m.rerender(); await settle(m, 1000);
  ok(!visible(m), "group B: back on Home → still waits ~1.5 s");
  await settle(m, 700);
  ok(visible(m), "group B: …then the sheet");

  m = student(ID_B, { signedUpHere: false, tourDone: true });
  await settle(m, 3300);
  ok(!visible(m) && posts.length === 0, "group B id, but the account wasn't made on this phone → today's rule (no sheet without value), not counted");
  m = student(ID_B, { tourDone: true }); meta.denied = true; await settle(m, 3300);
  ok(!visible(m), "group B: measurement switched off in Settings → no sheet");
  m = student(ID_B, { tourDone: true }); meta.available = false; await settle(m, 3300);
  ok(!visible(m), "group B: Meta off (build or server switch) → no sheet");

  console.log("── iPhone: Apple's prompt only after continue");
  platform.OS = "ios";
  m = student(ID_B, { tourDone: true });
  await settle(m, 3300);
  ok(visible(m) && meta.tracked === 0, "group B on iPhone: the sheet; Apple asks nothing yet");
  await btn(m.tree, "not now").props.onPress(); await settle(m, 800);
  ok(meta.tracked === 0, "not now → Apple never asks");
  m = student(ID_B, { tourDone: true });
  await settle(m, 3300);
  await btn(m.tree, "continue").props.onPress(); await settle(m, 800);
  ok(meta.tracked === 1 && meta.idsSet.join() === "true", "continue → then Apple's prompt");
  ok(!all(m.tree, (n) => n.type === "Button").some((b) => /reward|points|coins/i.test(b.props.title)), "no reward for yes (only continue / not now)");
  platform.OS = "android";

  mounted.forEach((x) => x.unmount());
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("CRASH", e?.stack || e); process.exit(1); });
