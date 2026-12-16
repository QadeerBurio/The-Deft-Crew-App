// The real app/src/analytics/metaEvents.js with a fake Meta SDK, fake phone storage and a
// fake GET /api/app/flags. Checks: consent first (nothing before a yes, fresh install included), the 3 gates, waiting events, duplicates,
// the kill switch, and that nothing ever throws.
const path = require("path");
const fs = require("fs");
const Module = require("module");
const APP = require("../paths").APP;
const reqApp = Module.createRequire(path.join(APP, "package.json"));
const babel = reqApp("@babel/core");
let failed = 0, passed = 0;
// fix/meta-measurement: Meta's standard companion events (AddToWishlist, Purchase, Lead, ViewContent, Search) are
// set aside here; this file checks the original events. Their gates, params and dedupe: meta-measurement.test.js.
const COMPANION = new Set(["fb_mobile_add_to_wishlist", "fb_mobile_purchase", "Lead", "fb_mobile_content_view", "fb_mobile_search"]);
let companionFlush = false;
const ok = (c, l, x = "") => { c ? passed++ : failed++; console.log(`${c ? "ok  " : "FAIL"}  ${l}${!c && x ? "  → " + String(x).slice(0, 300) : ""}`); };
console.warn = () => {};

// fakes
const store = new Map();
const storage = { getItem: async (k) => (store.has(k) ? store.get(k) : null), setItem: async (k, v) => { store.set(k, v); }, removeItem: async (k) => { store.delete(k); } };
const calls = { init: 0, adId: [], att: [], autoLog: [], flush: 0, events: [] };
let sdkThrows = false;
const fakeSdk = {
  Settings: {
    initializeSDK: () => { if (sdkThrows) throw new Error("native boom"); calls.init++; },
    setAdvertiserIDCollectionEnabled: (v) => calls.adId.push(v),
    setAutoLogAppEventsEnabled: (v) => calls.autoLog.push(v),
    setAdvertiserTrackingEnabled: (v) => calls.att.push(v),
  },
  AppEventsLogger: {
    AppEvents: { CompletedRegistration: "fb_mobile_complete_registration", SubmitApplication: "SubmitApplication", CompletedTutorial: "fb_mobile_tutorial_completion" },
    AppEventParams: { RegistrationMethod: "fb_registration_method", ContentType: "fb_content_type", ContentID: "fb_content_id" },
    logEvent: (name, params) => { if (sdkThrows) throw new Error("native boom"); if (COMPANION.has(name)) { companionFlush = true; return; } calls.events.push({ name, params }); },
    flush: () => { if (companionFlush) { companionFlush = false; return; } calls.flush++; },
  },
};
let flags = { metaEvents: true };
let flagsDown = false;
let now = 1_000_000;

const file = path.join(APP, "app/src/analytics/metaEvents.js");
const { code } = babel.transformSync(fs.readFileSync(file, "utf8"), { filename: file, babelrc: false, configFile: false, plugins: [reqApp.resolve("@babel/plugin-transform-modules-commonjs")] });
const m = new Module(file); m.filename = file;
m.require = (id) => ({
  "@react-native-async-storage/async-storage": { __esModule: true, default: storage },
  axios: { __esModule: true, default: { get: async () => { throw new Error("use deps"); } } },
  "expo-constants": { __esModule: true, default: { expoConfig: { extra: { meta: { enabled: true } } } } },
  "../api/api": { BASE_URL: "https://example.test/api" },
  "react-native": { Platform: { OS: "android" } },
}[id] || (() => { throw new Error("unexpected require " + id); })());
m._compile(code, file);
const M = m.exports;
const E = M.metaEvents;
// app/src/analytics/metaRedemptions.js, on top of the same metaEvents instance
let redApi = async () => ({ data: { redemptions: [] } });
const redCalls = [];
const rfile = path.join(APP, "app/src/analytics/metaRedemptions.js");
const rm = new Module(rfile); rm.filename = rfile;
rm.require = (id) => ({
  "../api/api": { __esModule: true, default: { get: async (url, cfg) => { redCalls.push(url); return redApi(url, cfg); } } },
  "./metaEvents": M,
}[id] || (() => { throw new Error("unexpected require " + id); })());
rm._compile(babel.transformSync(fs.readFileSync(rfile, "utf8"), { filename: rfile, babelrc: false, configFile: false, plugins: [reqApp.resolve("@babel/plugin-transform-modules-commonjs")] }).code, rfile);
const R = rm.exports;
// Karachi wall-clock time → epoch ms (Asia/Karachi is UTC+5, no daylight saving)
const pkt = (iso) => Date.parse(iso + "+05:00");
const sentKeys = () => JSON.parse(store.get("tdc.metaSent.v1") || "[]");
// Meta's own parameter names (fb_content_type, fb_content_id) aren't personal data
const noPersonal = (evs) => evs.every((e) => !/@|name|phone|mail"|text|content|message/i.test(JSON.stringify(e.params).replace(/"fb_content_(type|id)"/g, '"k"')));
let buildOn = true;
const setup = async ({ build = true, remote = true, user = "u1", consent } = {}) => {
  M._test.reset();
  store.clear();
  Object.assign(calls, { init: 0, adId: [], att: [], autoLog: [], flush: 0, events: [] });
  sdkThrows = false; flagsDown = false; buildOn = build; flags = { metaEvents: remote };
  Object.assign(M._test.deps, {
    storage,
    get: async (url) => { if (flagsDown) throw new Error("offline"); if (!/\/api\/app\/flags$/.test(url)) throw new Error("bad url " + url); return { data: flags }; },
    buildEnabled: () => buildOn,
    loadSdk: () => fakeSdk,
    platform: () => "android",
    loadTracking: () => { throw new Error("no tracking prompt on Android"); },
    every: () => () => {},
    now: () => now,
  });
  await M.refreshFlags({ force: true });
  if (user) await M.setMetaUser(user);
  if (consent !== undefined) await M.setConsent(consent);
};

(async () => {
  console.log("── the three gates");
  await setup({ consent: true });
  let r = await E.offerClaimed("o1");
  ok(r === "sent" && calls.events.length === 1 && calls.events[0].name === "tdc_offer_claimed" && calls.events[0].params.fb_content_id === "o1", "build on + switch on + allowed → sent", JSON.stringify({ r, calls }));
  ok(calls.init === 1 && calls.autoLog[0] === true && calls.adId[0] === false && calls.att.length === 0, "SDK started after the yes: automatic logging (install, activate) on; Android advertising ID off until identifiers are allowed", JSON.stringify(calls));
  ok(calls.flush === 1, "flushed right after the event", calls.flush);
  ok(!calls.events.some((e) => e.name === "fb_mobile_activate_app"), "manual activate fallback is off by default (the SDK logs it)");
  await M.setIdsChoice(true);
  ok(calls.adId.at(-1) === true, "identifiers allowed ('continue') → Android advertising ID on");
  await setup({ build: false, consent: true });
  r = await E.offerClaimed("o1");
  ok(r === "off" && calls.events.length === 0 && calls.init === 0 && !M.metaAvailable(), "build without Meta IDs → off, SDK never started");
  await setup({ remote: false, consent: true });
  r = await E.jobApplied("j1");
  // the switch is a kill switch: with the server's false known before the yes, the SDK is never started
  ok(r === "off" && calls.events.length === 0 && calls.init === 0 && !calls.autoLog.includes(true) && !calls.adId.includes(true) && !M.metaAvailable(), "server switch off → never started: no automatic logging, no advertising ID, no events", JSON.stringify(calls));
  await setup({ user: null });
  r = await E.offerClaimed("o1");
  ok(r === "no_user" && calls.events.length === 0, "signed out / guest → nothing");

  console.log("── consent first: nothing before a yes; identifiers only when allowed");
  await setup({});
  r = await E.offerClaimed("o1");
  ok(r === "no_consent" && calls.events.length === 0 && calls.init === 0 && calls.adId.length === 0 && calls.autoLog.length === 0, "nothing chosen yet → nothing sent, SDK never started, no advertising ID", JSON.stringify({ r, calls }));
  await M.setIdsChoice(false);
  r = await E.offerClaimed("o1");
  ok(r === "no_consent" && calls.init === 0, "the pre-screen's 'not now' → still nothing", r);
  await M.setIdsChoice(true);
  r = await E.offerClaimed("o1");
  ok(r === "sent" && calls.init === 1 && calls.adId.at(-1) === true && M.getConsent() === "granted", "the pre-screen's 'continue' = the yes: SDK started, advertising ID on, sent", JSON.stringify({ r, calls }));
  await M.setIdsChoice(false);
  ok(calls.adId.at(-1) === false, "'ads with your details' off → advertising ID collection stops");
  r = await E.offerClaimed("o-after-off");
  ok(r === "sent" && calls.adId.at(-1) === false, "…events still go (measurement yes), without the advertising ID");
  await M.setMetaUser(null);
  ok(calls.adId.at(-1) === false, "…and it stays off after signing out (no advertising ID while signed out)");
  await M.setMetaUser("u1");
  await M.setIdsChoice(true);
  ok(calls.adId.at(-1) === true, "switched back on → on again");
  r = await E.offerClaimed("o1");
  ok(r === "duplicate" && calls.events.filter((e) => e.params.fb_content_id === "o1").length === 1, "the same offer again → duplicate, not sent twice");
  await M.setIdsChoice(true);
  ok(calls.adId.at(-1) === true, "the pre-screen's 'continue' (Android) → advertising ID on");
  await setup({});
  await M.setConsent(false);
  r = await E.jobApplied("j10");
  ok(r === "no_consent" && calls.events.length === 0 && !calls.autoLog.includes(true), "ad measurement switched off → nothing at all is sent, automatic logging never on");
  await M.setConsent(true);
  r = await E.jobApplied("j10");
  ok(r === "sent" && calls.events[0].name === "SubmitApplication" && calls.events[0].params.fb_content_type === "job", "switched back on → events sent again");
  await M.setConsent(false);
  ok(calls.adId.at(-1) === false && calls.autoLog.at(-1) === false, "switch off → automatic logging and advertising ID collection off");
  r = await E.jobApplied("j11");
  ok(r === "no_consent" && calls.events.length === 1, "switch off → nothing more is sent");
  // a student who said "not now" on the old consent sheet: their explicit choice wins
  await setup({ user: null });
  store.set("tdc.metaConsent.v1.old", JSON.stringify("denied"));
  await M.setMetaUser("old");
  r = await E.offerClaimed("x");
  ok(r === "no_consent" && calls.events.length === 0, "'not now' on the old consent sheet → still nothing sent");
  // the old sheet's "allow" included the advertising ID: kept
  await setup({ user: null });
  store.set("tdc.metaConsent.v1.yes", JSON.stringify("granted"));
  await M.setMetaUser("yes");
  await E.offerClaimed("y");
  ok(M.getIdsChoice() === "allowed" && calls.adId.at(-1) === true, "'allow' on the old consent sheet → identifiers stay allowed (advertising ID on, advanced matching allowed)");

  console.log("── sign-up (before the session)");
  await setup({ user: null });
  r = await E.registration("newbie");
  ok(r === "no_consent" && calls.events.length === 0 && calls.init === 0, "sign-up confirmed, no yes yet → nothing sent (consent first)", r);
  await M.setMetaUser("newbie");
  await M.setIdsChoice(true);
  r = await E.registration("newbie");
  ok(r === "sent" && calls.events.length === 1 && calls.events[0].name === "fb_mobile_complete_registration" && calls.events[0].params.fb_registration_method === "email", "…after the student's yes → fb_mobile_complete_registration (method email)", r);
  r = await E.registration("newbie");
  ok(r === "duplicate" && calls.events.length === 1, "a second sign-up call for the same account → duplicate");
  ok(calls.events.every((e) => !/@|name|phone|mail"/i.test(JSON.stringify(e.params).replace('"email"', '"method"'))), "no email address, name or phone in any event's parameters", JSON.stringify(calls.events));
  // events kept on the phone before this change: sent once (if under 24 h), then removed
  await setup({ user: null });
  store.set("tdc.metaConsent.v1.k1", JSON.stringify("granted")); // a student who said yes
  store.set("tdc.metaQueue.v1.k1", JSON.stringify([{ name: "tdc_offer_claimed", params: {}, key: "k1:offer:q1", at: now - 1000 }, { name: "tdc_offer_claimed", params: {}, key: "k1:offer:q0", at: now - 25 * 3600e3 }]));
  await M.setMetaUser("k1");
  await E.offerClaimed("z");
  ok(calls.events.filter((e) => e.name === "tdc_offer_claimed").length === 2 && store.get("tdc.metaQueue.v1.k1") == null, "an event kept before this change is sent once (the one older than 24 h is dropped), then the queue is removed");

  console.log("── duplicates per item");
  await setup({ consent: true });
  await E.offerClaimed("A"); await E.offerClaimed("A"); await E.offerClaimed("B");
  await E.jobApplied("A");
  await E.aiResumeCreated("r1", "upload_parse"); await E.aiResumeCreated("r1", "upload_parse"); await E.aiResumeCreated("r1:j1", "tailor");
  ok(calls.events.length === 5, "offer A once, offer B, job A (different kind), resume parse once, tailor once", JSON.stringify(calls.events.map((e) => e.name + ":" + JSON.stringify(e.params))));
  const keys = JSON.parse(store.get("tdc.metaSent.v1"));
  ok(keys.includes("u1:offer:A") && keys.every((k) => k.startsWith("u1:")), "sent keys kept on the phone, per student", keys.join());
  // the kept keys survive an app restart
  M._test.reset();
  Object.assign(M._test.deps, { loadSdk: () => fakeSdk });
  await M.refreshFlags({ force: true }); await M.setMetaUser("u1");
  r = await E.offerClaimed("A");
  ok(r === "duplicate", "after an app restart, the same offer is still a duplicate");
  // another student on the same phone: their own consent and keys
  await M.setMetaUser("u2");
  r = await E.offerClaimed("A");
  ok(r === "no_consent", "second student on the phone, no yes from them → nothing (u1's yes doesn't carry over)", r);
  await M.setConsent(true);
  r = await E.offerClaimed("A");
  ok(r === "sent", "second student on the phone: their own keys (u1's duplicate doesn't apply) → sent");

  console.log("── kill switch");
  await setup({ consent: true });
  await E.offerClaimed("k1");
  flags = { metaEvents: false };
  await M.refreshFlags({ force: true });
  r = await E.offerClaimed("k2");
  ok(r === "off" && calls.events.length === 1 && calls.adId.at(-1) === false && calls.autoLog.at(-1) === false && !M.metaAvailable(), "switch turned off on the server → nothing more sent, automatic logging and advertising ID off");
  flags = { metaEvents: true };
  await M.refreshFlags({ force: true });
  r = await E.offerClaimed("k3");
  ok(r === "sent", "switch back on → sent again (consent kept)");
  flagsDown = true; flags = { metaEvents: false };
  now += 60 * 60 * 1000;
  await M.refreshFlags();
  ok(M.metaAvailable() === true, "server unreachable → the last answer it gave is used");
  await setup({ remote: true });
  flagsDown = true;
  store.clear();
  M._test.reset();
  Object.assign(M._test.deps, { loadSdk: () => fakeSdk });
  await M.refreshFlags({ force: true });
  // the server is only a kill switch, but consent comes first: nothing starts on a fresh install
  ok(M.metaAvailable() === true && calls.init === 0, "unreachable and never answered → available, but not started without a yes", JSON.stringify({ init: calls.init }));
  await M.setMetaUser("u1");
  await M.setConsent(true);
  r = await E.offerClaimed("x");
  ok(r === "sent", "…with the student's yes, events are sent", r);
  // refresh is skipped while fresh (no request storm)
  await setup({ consent: true });
  let n = 0;
  M._test.deps.get = async () => { n++; return { data: { metaEvents: true } }; };
  await M.refreshFlags(); await M.refreshFlags(); await M.refreshFlags();
  ok(n === 0, "within 5 minutes the switch isn't asked again (unless forced)");
  now += 5 * 60 * 1000 + 1;
  await M.refreshFlags();
  ok(n === 1, "after 5 minutes it is asked again", n);

  console.log("── first open: consent first (fresh install: nothing), a phone that said yes starts without waiting for the server");
  // a fresh install: nothing saved on the phone, nobody signed in, the server slow (answers after the check below)
  M._test.reset(); store.clear();
  Object.assign(calls, { init: 0, adId: [], att: [], autoLog: [], flush: 0, events: [] });
  let release;
  const slow = new Promise((res) => { release = res; });
  let asked = 0;
  Object.assign(M._test.deps, { storage, loadSdk: () => fakeSdk, buildEnabled: () => true, platform: () => "android", every: () => () => {}, now: () => now,
    get: async () => { asked++; await slow; return { data: { metaEvents: true } }; } });
  const launch = M.refreshFlags({ force: true }); // what MetaEventsHost does on mount
  for (let i = 0; i < 20 && calls.init === 0; i++) await new Promise((res) => setImmediate(res));
  ok(calls.init === 0 && calls.autoLog.length === 0 && calls.adId.length === 0 && calls.events.length === 0 && asked === 1, "fresh install, server not answered yet → SDK not started: no install ping, no app open, no advertising ID, no event", JSON.stringify({ init: calls.init, autoLog: calls.autoLog, adId: calls.adId, asked }));
  release(); await launch;
  ok(calls.init === 0 && calls.autoLog.length === 0 && M.metaAvailable(), "the server then says on → still not started (no yes yet)", JSON.stringify(calls));
  // a phone that said yes before: starts at launch from what it knows, without waiting for the server
  M._test.reset(); store.clear();
  Object.assign(calls, { init: 0, adId: [], att: [], autoLog: [], flush: 0, events: [] });
  store.set("tdc.metaMeasurement.device.v1", JSON.stringify("granted"));
  let release2;
  const slow2 = new Promise((res) => { release2 = res; });
  M._test.deps.get = async () => { await slow2; return { data: { metaEvents: true } }; };
  const launch2 = M.refreshFlags({ force: true });
  for (let i = 0; i < 20 && calls.init === 0; i++) await new Promise((res) => setImmediate(res));
  ok(calls.init === 1 && calls.autoLog[0] === true && calls.adId[0] === false, "a phone that said yes, server not answered yet → started right away (no advertising ID while signed out)", JSON.stringify(calls));
  release2(); await launch2;
  ok(calls.init === 1, "…the server then says on → not started twice", JSON.stringify(calls));

  // the server down on the first open: still started
  M._test.reset(); store.clear();
  Object.assign(calls, { init: 0, adId: [], att: [], autoLog: [], flush: 0, events: [] });
  M._test.deps.get = async () => { throw new Error("timeout of 5000ms exceeded"); };
  await M.refreshFlags({ force: true });
  ok(calls.init === 0 && calls.autoLog.length === 0 && calls.events.length === 0, "fresh install, /api/app/flags failing → not started either (no yes)", JSON.stringify(calls));

  // a phone that opted out (saved on the phone) never starts, whatever the server says
  M._test.reset(); store.clear();
  Object.assign(calls, { init: 0, adId: [], att: [], autoLog: [], flush: 0, events: [] });
  store.set("tdc.metaMeasurement.device.v1", JSON.stringify("denied"));
  M._test.deps.get = async () => ({ data: { metaEvents: true } });
  await M.setMetaUser(null); // the host's first effect runs before the flags read: still must not start
  await M.refreshFlags({ force: true });
  ok(calls.init === 0 && calls.events.length === 0, "phone opted out (saved) → never started at launch, even with the server on", JSON.stringify(calls));
  // …and a student's older per-account "no" on this phone counts too
  M._test.reset(); store.clear();
  Object.assign(calls, { init: 0, adId: [], att: [], autoLog: [], flush: 0, events: [] });
  store.set("tdc.metaConsent.v1.u9", JSON.stringify("denied"));
  storage.getAllKeys = async () => [...store.keys()];
  await M.setMetaUser(null);
  await M.refreshFlags({ force: true });
  delete storage.getAllKeys;
  ok(calls.init === 0, "a student's earlier 'no' on this phone → never started", JSON.stringify(calls));

  // the kill switch the server gave earlier is remembered: the next launch doesn't start before asking
  M._test.reset(); store.clear();
  Object.assign(calls, { init: 0, adId: [], att: [], autoLog: [], flush: 0, events: [] });
  store.set("tdc.metaMeasurement.device.v1", JSON.stringify("granted")); // a phone that said yes
  store.set("tdc.appFlags.v1", JSON.stringify({ metaEvents: false, at: now - 3600e3 }));
  M._test.deps.get = async () => { throw new Error("offline"); };
  await M.refreshFlags({ force: true });
  ok(calls.init === 0 && !M.metaAvailable(), "the server's last answer was off (saved) and it's unreachable now → stays off at launch", JSON.stringify(calls));
  M._test.deps.get = async () => ({ data: { metaEvents: true } });
  await M.refreshFlags({ force: true });
  ok(calls.init === 1 && M.metaAvailable(), "…the server switches it back on → started", JSON.stringify(calls));
  // a later false stops it and is saved
  M._test.deps.get = async () => ({ data: { metaEvents: false } });
  await M.refreshFlags({ force: true });
  ok(calls.autoLog.at(-1) === false && !M.metaAvailable() && JSON.parse(store.get("tdc.appFlags.v1")).metaEvents === false, "the server's false later → stopped, and remembered on the phone", JSON.stringify(calls));
  // an answer without the field is not a kill
  M._test.deps.get = async () => ({ data: {} });
  await M.refreshFlags({ force: true });
  ok(M.metaAvailable() === true, "an answer without metaEvents (an older server) → on (only an explicit false stops it)");

  console.log("── onboarding completed / event registered / scholarship applied");
  // gates: each of the 3 is off without the build IDs, off with the switch off, sent anonymously by default
  for (const [label, fire] of [["onboarding", () => E.onboardingCompleted()], ["event", () => E.eventRegistered("e1")], ["scholarship", () => E.scholarshipApplied("p1")]]) {
    await setup({ build: false, consent: true });
    const a = await fire();
    await setup({ remote: false, consent: true });
    const b = await fire();
    await setup({});
    const c0 = await fire();
    await M.setConsent(true);
    const c = await fire();
    ok(a === "off" && b === "off" && c0 === "no_consent" && c === "sent" && calls.events.length === 1 && calls.adId.at(-1) === false, `${label}: build off → off, switch off → off, nothing chosen → nothing (consent first), with a yes → sent (no advertising ID without identifiers)`, [a, b, c0, c].join());
    await M.setConsent(false);
    ok(calls.events.length === 1 && calls.autoLog.at(-1) === false, `${label}: measurement off → nothing more sent`);
  }
  await setup({ consent: true });
  r = await E.onboardingCompleted();
  ok(r === "sent" && calls.events[0].name === "fb_mobile_tutorial_completion" && Object.keys(calls.events[0].params).length === 0, "fb_mobile_tutorial_completion (SDK constant), no parameters", JSON.stringify(calls.events[0]));
  ok(JSON.parse(store.get("tdc.metaSent.v1")).includes("u1:onboarding"), "once-key is still 'onboarding' (students who already finished aren't sent it again)");
  ok((await E.onboardingCompleted()) === "duplicate" && calls.events.length === 1, "onboarding: once per student (replaying the tour doesn't send it again)");
  await M.setMetaUser("u2"); await M.setConsent(true);
  ok((await E.onboardingCompleted()) === "sent", "…another student on the same phone gets their own");
  await setup({ consent: true });
  r = await E.eventRegistered("ev1");
  ok(r === "sent" && calls.events[0].name === "tdc_event_registered" && JSON.stringify(calls.events[0].params) === '{"feature_name":"events"}', "tdc_event_registered with feature_name only (no event id, title or name sent)", JSON.stringify(calls.events[0]));
  ok((await E.eventRegistered("ev1")) === "duplicate" && (await E.eventRegistered("ev2")) === "sent" && calls.events.length === 2, "one per event per student: same event → duplicate, another event → sent");
  r = await E.scholarshipApplied("prog1");
  ok(r === "sent" && calls.events[2].name === "tdc_scholarship_applied" && calls.events[2].params.fb_content_type === "scholarship" && calls.events[2].params.fb_content_id === "prog1", "tdc_scholarship_applied (content type scholarship, program id)", JSON.stringify(calls.events[2]));
  ok((await E.scholarshipApplied("prog1")) === "duplicate" && calls.events.length === 3, "one per program per student");
  ok(calls.events.every((e) => !/@|name|phone|mail"/i.test(JSON.stringify(e.params).replace('"feature_name"', '"f"'))), "no personal data in any of the new events");
  // never throws
  sdkThrows = true;
  let threwNew = false;
  try { r = [await E.onboardingCompleted(), await E.eventRegistered("ev9"), await E.scholarshipApplied("p9")]; } catch { threwNew = true; }
  ok(!threwNew && r.every((x) => x === "error" || x === "duplicate"), "native error → returned, never thrown", JSON.stringify(r));
  sdkThrows = false;
  threwNew = false;
  try { await E.eventRegistered(undefined); await E.scholarshipApplied(null); } catch { threwNew = true; }
  ok(!threwNew, "missing ids → no crash");

  console.log("── once-a-day keys: Karachi date");
  ok(M.dayKey(pkt("2026-10-28T00:30:00")) === "2026-10-28", "00:30 in Karachi is the new day (UTC is still the 27th)", M.dayKey(pkt("2026-10-28T00:30:00")));
  ok(M.dayKey(pkt("2026-10-27T23:59:00")) === "2026-10-27", "23:59 in Karachi is still the same day");
  ok(M.dayKey(Date.parse("2026-10-27T20:00:00Z")) === "2026-10-28", "the phone's time zone doesn't matter (20:00 UTC = 01:00 PKT next day)");

  console.log("── tdc_social_engaged");
  await setup({ consent: true });
  now = pkt("2026-10-27T10:00:00");
  r = [await E.socialEngaged("like"), await E.socialEngaged("like")];
  ok(r.join() === "sent,duplicate" && calls.events.length === 1 && JSON.stringify(calls.events[0]) === '{"name":"tdc_social_engaged","params":{"type":"like"}}', "like twice in a day = one event, type only", JSON.stringify({ r, ev: calls.events }));
  r = [await E.socialEngaged("comment"), await E.socialEngaged("comment")];
  ok(r.join() === "sent,duplicate" && calls.events.length === 2 && calls.events[1].params.type === "comment", "comment counted on its own, once a day");
  ok((await E.socialEngaged("unlike")) === "invalid" && (await E.socialEngaged(undefined)) === "invalid" && calls.events.length === 2, "anything but like/comment (e.g. unlike) → nothing");
  now = pkt("2026-10-27T23:59:00");
  ok((await E.socialEngaged("like")) === "duplicate", "23:59 Karachi, same day → still one");
  now = pkt("2026-10-28T00:01:00");
  ok((await E.socialEngaged("like")) === "sent" && calls.events.length === 3, "00:01 Karachi → a new day, a new event");
  ok(!sentKeys().some((k) => k.includes("2026-10-27")) && sentKeys().includes("u1:social:like:day:2026-10-28"), "yesterday's day keys are dropped from the phone", sentKeys().join());
  await M.setMetaUser("u2"); await M.setConsent(true);
  ok((await E.socialEngaged("like")) === "sent", "another student on the same phone, same day → their own");

  console.log("── AI chat / travel assistant (once a day)");
  await setup({ consent: true });
  now = pkt("2026-10-27T12:00:00");
  r = [await E.aiChatUsed(), await E.aiChatUsed(), await E.travelAssistantUsed(), await E.travelAssistantUsed()];
  ok(r.join() === "sent,duplicate,sent,duplicate" && calls.events.length === 2, "each once per day", r.join());
  ok(JSON.stringify(calls.events[0]) === '{"name":"tdc_ai_chat_used","params":{"feature_name":"ai_chat"}}' && JSON.stringify(calls.events[1]) === '{"name":"tdc_travel_assistant_used","params":{"feature_name":"travel_assistant"}}', "feature_name ai_chat / travel_assistant only", JSON.stringify(calls.events));
  now = pkt("2026-10-28T08:00:00");
  ok((await E.aiChatUsed()) === "sent" && (await E.travelAssistantUsed()) === "sent", "next Karachi day → again");

  console.log("── posts and confessions");
  await setup({ consent: true });
  r = [await E.postCreated("p1"), await E.postCreated("p1"), await E.postCreated("p2")];
  ok(r.join() === "sent,duplicate,sent" && calls.events.every((e) => e.name === "tdc_post_created" && JSON.stringify(e.params) === "{}"), "tdc_post_created once per post, no params", r.join());
  calls.events.length = 0;
  r = [await E.confessionCreated("CONF-SECRET-ID"), await E.confessionCreated("CONF-SECRET-ID")];
  ok(r.join() === "sent,sent" && calls.events.length === 2 && calls.events.every((e) => e.name === "tdc_confession_created" && JSON.stringify(e.params) === "{}"), "tdc_confession_created: each confession counts, no params", r.join());
  ok(!JSON.stringify([...store.values()]).includes("CONF-SECRET-ID") && !JSON.stringify(calls.events).includes("CONF-SECRET-ID"), "confession event has no id: not in params, once-keys or anything stored on the phone");
  ok(M.metaEvents.confessionCreated.length === 0, "confessionCreated takes no arguments at all");
  await setup({});
  await E.confessionCreated("CONF-SECRET-ID");
  ok(calls.events.length === 0 && calls.init === 0 && !JSON.stringify([...store.values()]).includes("CONF-SECRET-ID"), "nothing chosen yet: no confession event (consent first), and no id kept on the phone");

  console.log("── skillshare");
  await setup({ consent: true });
  r = [await E.skillshareListingCreated("L1"), await E.skillshareListingCreated("L1"), await E.skillshareOfferCreated("O1"), await E.skillshareListingCreated(undefined), await E.skillshareOfferCreated(null)];
  ok(r.join() === "sent,duplicate,sent,no_id,no_id" && calls.events.length === 2, "once per item; no id from the server → nothing (never one shared key)", r.join());
  ok(JSON.stringify(calls.events[0].params) === '{"fb_content_type":"skillshare_listing","fb_content_id":"L1"}' && JSON.stringify(calls.events[1].params) === '{"fb_content_type":"skillshare_offer","fb_content_id":"O1"}', "content type and item id only", JSON.stringify(calls.events));

  console.log("── tdc_discount_redeemed");
  await setup({ consent: true });
  now = pkt("2026-10-27T18:00:00");
  const hAgo = (h) => new Date(now - h * 3600e3).toISOString();
  r = [await E.discountRedeemed("R1", "offerA", hAgo(1)), await E.discountRedeemed("R1", "offerA", hAgo(1)), await E.discountRedeemed("R2", "offerA", hAgo(25)), await E.discountRedeemed("R3", "offerA", "garbage"), await E.discountRedeemed(null, "offerA", hAgo(1))];
  ok(r.join() === "sent,duplicate,old,old,old" && calls.events.length === 1, "once per redemption; older than 24 h, bad date or no id → nothing", r.join());
  ok(JSON.stringify(calls.events[0]) === '{"name":"tdc_discount_redeemed","params":{"fb_content_type":"offer","fb_content_id":"offerA"}}' && sentKeys().includes("u1:redeem:R1"), "content type offer + offer id; once-key redeem:<redemptionId>", JSON.stringify(calls.events[0]));

  console.log("── metaRedemptions (server list → events)");
  await setup({ consent: true });
  now = pkt("2026-10-27T18:00:00");
  R._test.reset(); R._test.deps.now = () => now; redCalls.length = 0;
  redApi = async () => ({ data: { redemptions: [
    { redemptionId: "X1", offerId: "o1", redeemedAt: new Date(now - 3600e3).toISOString() },
    { redemptionId: "X2", offerId: "o2", redeemedAt: new Date(now - 2 * 3600e3).toISOString() },
    { redemptionId: "X0", offerId: "o0", redeemedAt: new Date(now - 30 * 3600e3).toISOString() },
  ] } });
  r = await R.checkRedemptions();
  ok(r === 2 && calls.events.length === 2 && calls.events.every((e) => e.name === "tdc_discount_redeemed"), "unseen redemptions of the last 24 h → one event each (the 30 h one is skipped)", JSON.stringify({ r, ev: calls.events }));
  ok(redCalls.length === 1 && redCalls[0] === "/offers/my-redemptions?since=" + encodeURIComponent(new Date(now - 864e5).toISOString()), "asks only for the last 24 h", redCalls[0]);
  r = await R.checkRedemptions();
  ok(r === 0 && redCalls.length === 1, "again within a minute (foreground + savings refresh) → no second request");
  now += 61e3;
  r = await R.checkRedemptions();
  ok(r === 0 && redCalls.length === 2 && calls.events.length === 2, "a minute later: asked again, already-sent ones are not resent");
  ok((await R.onRedemptionPush({ type: "new_offer" })) === 0 && redCalls.length === 2, "other pushes → nothing");
  await R.onRedemptionPush({ type: "redemption", redemptionId: "X1" });
  ok(redCalls.length === 3, "the payment push → checks at once (even within the minute)");
  await Promise.all([R.checkRedemptions({ force: true }), R.checkRedemptions({ force: true })]);
  ok(redCalls.length === 4, "two at the same moment → one request");
  redApi = async () => { const e = new Error("http 500"); e.response = { status: 500 }; throw e; };
  let threwR = false; try { r = await R.checkRedemptions({ force: true }); } catch { threwR = true; }
  ok(!threwR && r === 0 && calls.events.length === 2, "server error → no event, no crash");
  redApi = async () => ({ data: { redemptions: [{ redemptionId: "X9", offerId: "o9", redeemedAt: new Date(now).toISOString() }] } });
  await M.setConsent(false); redCalls.length = 0;
  ok((await R.checkRedemptions({ force: true })) === 0 && redCalls.length === 0, "'not now' → the server isn't even asked");
  await setup({ remote: false, consent: true }); R._test.reset();
  ok((await R.checkRedemptions({ force: true })) === 0 && redCalls.length === 0, "server switch off → not asked");
  await setup({ user: null }); R._test.reset();
  ok((await R.checkRedemptions({ force: true })) === 0 && redCalls.length === 0, "signed out → not asked");
  await setup({}); R._test.reset(); now = pkt("2026-10-27T18:00:00"); R._test.deps.now = () => now;
  redCalls.length = 0;
  r = await R.checkRedemptions({ force: true });
  ok(r === 0 && redCalls.length === 0 && !calls.events.some((e) => e.name === "tdc_discount_redeemed"), "nothing chosen yet → nothing, the server isn't even asked (consent first)", String(r));

  ok(noPersonal(calls.events), "no name, email, phone, text or message in any of the new events");

  console.log("── never throws");
  await setup({ consent: true });
  sdkThrows = true;
  let threw = false;
  try { r = await E.offerClaimed("t1"); } catch { threw = true; }
  ok(!threw && r === "error", "native error while logging → 'error', not thrown", r);
  await setup({});
  sdkThrows = true;
  threw = false;
  try { await M.setConsent(true); r = await E.jobApplied("t2"); } catch { threw = true; }
  ok(!threw && calls.events.length === 0, "native error while starting → not thrown, nothing sent", r);
  await setup({ consent: true });
  M._test.deps.loadSdk = () => { throw new Error("module not linked"); };
  M._test.state.sdk = undefined;
  M._test.state.started = false;
  threw = false;
  try { r = await E.offerClaimed("t3"); } catch { threw = true; }
  ok(!threw && (r === "queued" || r === "off"), "Meta module missing in this build → no crash", r);
  await setup({ consent: true });
  M._test.deps.storage = { getItem: async () => { throw new Error("disk"); }, setItem: async () => { throw new Error("disk"); }, removeItem: async () => { throw new Error("disk"); } };
  M._test.state.sent = null;
  threw = false;
  try { r = await E.offerClaimed("t4"); await M.setConsent(false); await M.setMetaUser("u9"); await M.refreshFlags({ force: true }); } catch { threw = true; }
  ok(!threw, "phone storage failing → no crash", r);
  threw = false;
  try { await E.offerClaimed(undefined); await E.jobApplied(null); await E.aiResumeCreated(); await E.registration(); } catch { threw = true; }
  ok(!threw, "missing ids → no crash");

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("CRASH", e.stack); process.exit(1); });
