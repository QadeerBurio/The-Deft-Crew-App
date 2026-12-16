// feat/ambassador-popup (app): "become a tdc ambassador" once, for a new student on this phone, after onboarding.
//   - the after-onboarding queue: push ask → Meta sheet → ambassador popup, one at a time, never on top of another
//     sheet (the tour gate), the keyboard or a screen change; the popup ~2 s after the previous one closed
//   - only for an account made on this phone, the tour over, both flags on, the server saying yes
//   - once only: "apply now" / "not now" → never again (kept on the phone too; an answer that didn't reach the server is
//     sent, the popup isn't shown); apply opens the existing application screen and counts "started" there
//   - reduce motion: no spring, no pop, no confetti; the words are the programme's real perks
//   - wiring: the push and Meta hosts use the queue; App.js mounts the host
//   node tests/app/ambassador-popup.test.js
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();

const tokens = { color: new Proxy({}, { get: () => "#111" }), font: new Proxy({}, { get: () => "f" }), MAX_FONT_SCALE: 1.3 };

(async () => {
  const { React, mount } = H.makeReact();
  let reduce = false;
  const { rn } = H.makeRN({
    AccessibilityInfo: { isReduceMotionEnabled: async () => reduce, addEventListener: () => ({ remove() {} }) },
    Keyboard: { dismiss() {}, addListener: () => ({ remove() {} }) },
    AppState: { currentState: "active", addEventListener: () => ({ remove() {} }) },
  });
  rn.Animated.delay = () => ({ start: (cb) => cb && cb({ finished: true }), stop() {} });
  const springs = [];
  const realSpring = rn.Animated.spring;
  rn.Animated.spring = (...a) => { springs.push(a[1]); return realSpring(...a); };
  const store = new Map();
  const AsyncStorage = { getItem: async (k) => (store.has(k) ? store.get(k) : null), setItem: async (k, v) => { store.set(k, v); }, removeItem: async (k) => { store.delete(k); } };

  // ---------- the queue ----------
  console.log("── the queue");
  const loadQ = H.loader({ "@react-native-async-storage/async-storage": { __esModule: true, default: AsyncStorage } });
  const Q = loadQ(path.join(H.SRC, "onboarding", "afterOnboarding.js"));
  const gate = loadQ(path.join(H.SRC, "engagement", "tour", "tourGate.js"));
  let clock = 100000;
  Q._test.deps.now = () => clock;
  Q._test.deps.tourHeld = () => gate.isTourHeld();
  Q._test.reset(); Q.reset("acc1");
  ok(!Q.canBegin("meta") && !Q.canBegin("ambassador"), "nothing after the push ask until it's settled");
  ok(Q.begin("push") && Q.showingNow() === "push", "the push ask first");
  ok(!Q.begin("meta") && !Q.begin("ambassador"), "never two at once");
  ok(gate.isTourHeld(), "…the slot holds the tour gate while it shows");
  Q.end("push");
  ok(!gate.isTourHeld() && Q.begin("meta"), "then the Meta sheet");
  Q.end("meta");
  ok(!Q.canBegin("ambassador"), "the ambassador popup waits ~2 s after the previous close");
  clock += 1999;
  ok(!Q.canBegin("ambassador"), "…not at 1.999 s");
  clock += 2;
  ok(Q.canBegin("ambassador"), "…yes at 2 s");
  gate.holdTour("some-alert");
  ok(!Q.canBegin("ambassador"), "not on top of something else on screen (the tour gate)");
  gate.releaseTour("some-alert");
  Q.setKeyboard(true);
  ok(!Q.canBegin("ambassador"), "not with the keyboard up");
  Q.setKeyboard(false);
  Q.noteScreenChange();
  ok(!Q.canBegin("ambassador"), "not right after a screen change");
  clock += Q.SCREEN_SETTLE_MS;
  ok(Q.begin("ambassador"), "…a moment later: the popup");
  Q.end("ambassador");
  ok(!Q.begin("ambassador"), "once per account: a slot never shows twice");
  Q.reset("acc2");
  ok(Q.state("push") === "waiting" && Q.state("ambassador") === "waiting", "another account: the queue starts again");
  Q.settle("push"); Q.settle("meta");
  ok(Q.canBegin("ambassador"), "push and Meta not needed (settled): the popup may go (no gap: nothing closed)");
  ok(Q.begin("ambassador"), "begin");
  Q.cancel("ambassador");
  ok(Q.state("ambassador") === "waiting" && !gate.isTourHeld(), "cancel: back to waiting, the gate released");
  Q.reset("acc3"); Q.settle("push");
  Q.reopen("push");
  ok(Q.state("push") === "waiting", "reopen: a slot skipped while its flag was off is needed again");
  Q.settle("push"); Q.settle("meta"); Q.begin("ambassador"); Q.reopen("push");
  ok(Q.state("push") === "settled", "…but never once a later sheet has started (the order holds)");
  Q.end("ambassador");

  // ---------- the host ----------
  console.log("── the popup host");
  Q._test.reset();
  const Auth = React.createContext(null);
  const Tour = React.createContext(null);
  let flags = { ambassadorPopupV1: true, ambassadorV2: true };
  let signedHere = true;
  let serverShow = true;
  const calls = [];
  const navs = [];
  const ui = { Button: (p) => React.createElement("Button", { ...p, accessibilityLabel: p.accessibilityLabel || p.title }) };
  const mocks = {
    react: React, "react-native": rn, "@react-native-async-storage/async-storage": { __esModule: true, default: AsyncStorage },
    "/ui/Button": { __esModule: true, default: ui.Button },
    "/context/AuthContext": { AuthContext: Auth },
    "/engagement/tour/TourProvider": { TourContext: Tour },
    "/hooks/useFlag": { __esModule: true, default: (name) => flags[name] },
    "/api/upgradeFlags": { FLAGS: { ambassadorV2: "ambassadorV2" } },
    "/navigation/navigationRef": { navigationRef: { addListener: () => () => {} } },
    "/navigation/routes": { navigateAnywhere: (_ref, name, params) => navs.push([name, params]) },
    "/analytics/metaSheetAb": { signedUpHere: async () => signedHere },
    "/onboarding/afterOnboarding": Q,
    "/theme/tokens": tokens,
  };
  const Host = H.loader(mocks)(path.join(H.SRC, "crew", "AmbassadorPopupHost.js"));
  Host._test.deps.everyMs = 20;
  Host._test.deps.get = async (url) => { calls.push(["get", url]); return { data: { data: { show: serverShow } } }; };
  Host._test.deps.post = async (url, body) => { calls.push(["post", url, body.event]); return { data: { success: true } }; };
  Q._test.deps.now = () => Date.now() + 10000; // no recent screen change / close in these runs
  const tourDone = () => store.set(Host._test.TOUR_DEVICE_KEY, "1");
  const show = (tour = { running: false, homeReady: true }) => mount(React.createElement(Auth.Provider, { value: { token: "t", user: { _id: "u1", role: "student" }, isGuest: false } },
    React.createElement(Tour.Provider, { value: tour }, React.createElement(Host.default))));
  const popupOf = (m) => H.find(m.tree, (n) => n.props?.testID === "ambassador-popup");
  const settleBefore = () => { Q._test.reset(); Q.reset("u1"); Q.settle("push"); Q.settle("meta"); }; // a fresh queue per scenario (the same account is a no-op)

  store.set(Host._test.TOUR_DEVICE_KEY, "pending");
  settleBefore();
  let m = show();
  await H.tick(150); m.rerender();
  ok(!popupOf(m), "the tour not over yet: nothing");
  m.unmount();

  tourDone(); Q._test.reset(); Q.reset("u1"); // push and Meta not settled
  m = show();
  await H.tick(150); m.rerender();
  ok(!popupOf(m), "the push ask / Meta sheet not done yet: nothing");
  Q.settle("push"); Q.settle("meta");
  await H.tick(150); m.rerender();
  ok(!!popupOf(m), "after them: the popup");
  ok(calls.some((c) => c[0] === "post" && c[2] === "shown"), "…'shown' counted on the server");
  ok(Q.showingNow() === "ambassador", "…it holds the queue (nothing else on top)");
  const text = H.textOf(popupOf(m));
  ok(/become a tdc ambassador/.test(text) && Host.PERKS.every((p) => text.includes(p)), "title and the three real perks");
  ok(Host.PERKS.join(" ").match(/certificate anyone can verify/) && Host.PERKS.join(" ").match(/150 points/) && Host.PERKS.join(" ").match(/recommendation letter/), "…only the programme's real perks");
  ok(!!H.byLabel(m.tree, "apply now to become a tdc ambassador") && !!H.byLabel(m.tree, "not now"), "accessible labels on both buttons");
  ok(springs.length >= 2, "motion: a spring slide-up and the badge pop");
  await H.byLabel(m.tree, "apply now to become a tdc ambassador").props.onPress();
  await H.tick(300); m.rerender();
  ok(!popupOf(m) && calls.some((c) => c[2] === "apply"), "apply now → closes, 'apply' on the server");
  ok(navs.some(([n, p]) => n === "AmbassadorApply" && p?.from === "ambassador-popup"), "…opens the existing application screen");
  ok(store.get(Host.ANSWERED_KEY("u1")) === "apply", "…kept on the phone too");
  ok(Q.state("ambassador") === "ended" && !Q.showingNow(), "…the queue is free again");
  m.unmount();

  console.log("── once only, and who never sees it");
  calls.length = 0;
  settleBefore();
  m = show();
  await H.tick(150); m.rerender();
  ok(!popupOf(m) && calls.some((c) => c[0] === "post" && c[2] === "apply") && !calls.some((c) => c[0] === "get"), "answered on this phone: never again (the answer is resent instead of asking)");
  m.unmount();
  store.delete(Host.ANSWERED_KEY("u1"));
  serverShow = false; calls.length = 0; settleBefore();
  m = show();
  await H.tick(150); m.rerender();
  ok(!popupOf(m) && calls.some((c) => c[0] === "get") && Q.state("ambassador") === "settled", "the server says no (applied / ambassador / suspended / answered on another phone): nothing");
  m.unmount();
  serverShow = true; signedHere = false; calls.length = 0; settleBefore();
  m = show();
  await H.tick(150); m.rerender();
  ok(!popupOf(m) && !calls.some((c) => c[0] === "get"), "an account made elsewhere: nothing (the server isn't even asked)");
  m.unmount();
  signedHere = true; flags = { ambassadorPopupV1: false, ambassadorV2: true }; calls.length = 0; settleBefore();
  m = show();
  await H.tick(150); m.rerender();
  ok(!popupOf(m) && calls.length === 0, "flag off: nothing, no calls");
  m.unmount();
  flags = { ambassadorPopupV1: true, ambassadorV2: false }; settleBefore();
  m = show();
  await H.tick(150); m.rerender();
  ok(!popupOf(m) && calls.length === 0, "the application flag off: nothing");
  m.unmount();

  console.log("── not now, and reduce motion");
  flags = { ambassadorPopupV1: true, ambassadorV2: true }; reduce = true; springs.length = 0; calls.length = 0; settleBefore();
  m = show();
  await H.tick(150); m.rerender();
  ok(!!popupOf(m), "shown (reduce motion on)");
  ok(springs.length === 0 && !H.find(m.tree, (n) => n.props?.testID === "ambassador-confetti"), "reduce motion: no spring, no pop, no confetti (a plain fade)");
  await H.byLabel(m.tree, "not now").props.onPress();
  await H.tick(100); m.rerender();
  ok(!popupOf(m) && calls.some((c) => c[2] === "not_now") && store.get(Host.ANSWERED_KEY("u1")) === "not_now" && !navs.some(([n]) => n === "AmbassadorApply" && navs.length > 1), "not now → closed, kept, no screen opened");
  m.unmount();

  console.log("── wiring (source)");
  const reach = H.read("app/src/push/PushReach.js");
  ok(/afterOnboarding\.begin\("push"\)/.test(reach) && /afterOnboarding\.settle\("push"\)/.test(reach) && /if \(!shown\) afterOnboarding\.end\("push"\)/.test(reach), "the push welcome ask is the queue's first slot");
  ok(/afterOnboarding\.end\("push"\)/.test(H.read("app/src/push/PushAskHost.js")), "…its sheet frees the queue when it closes");
  const meta = H.read("app/src/analytics/MetaConsent.js");
  ok(/afterOnboarding\.begin\("meta"\)/.test(meta) && /afterOnboarding\.end\("meta"\)/.test(meta) && /afterOnboarding\.settle\("meta"\)/.test(meta), "the early Meta sheet is the 2nd slot (claims, ends, or isn't needed)");
  ok(/queueFree && shouldShowPrescreen/.test(meta), "…the later Meta sheet never shows on top of a queued sheet");
  ok(/<AmbassadorPopupHost \/>/.test(H.read("App.js")), "App.js mounts the host");
  ok(/from !== "ambassador-popup"/.test(H.read("app/src/screens/Crew/AmbassadorApply.js")) && /event: "started"/.test(H.read("app/src/screens/Crew/AmbassadorApply.js")), "the application screen counts 'started' when opened from the popup");
})().then(done);
