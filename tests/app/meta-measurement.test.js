// fix/meta-measurement (16 Dec 2026): Meta's standard events next to ours, with the real metaEvents.js and
// metaRedemptions.js (fake SDK, fake storage, fake flags):
//   claim → AddToWishlist (+ tdc_offer_claimed kept), redeem → Purchase (PKR + the amount saved only when the server
//   sends it; otherwise no value, no currency) (+ tdc_discount_redeemed kept), job / offer open → ViewContent once per
//   item per Karachi day, job / brand search → Search once a day (never the words), job apply → Lead (+
//   SubmitApplication kept). Consent first: nothing before a yes; one action = one of each event; no personal data.
// And the call sites: JobDetails, Slider (offer card), Career (job search), Brands (brand search), metaRedemptions.
const path = require("path");
const fs = require("fs");
const Module = require("module");
const { APP, SERVER } = require("../paths");
const reqApp = Module.createRequire(path.join(APP, "package.json"));
const babel = reqApp("@babel/core");
let failed = 0, passed = 0;
const ok = (c, l, x = "") => { c ? passed++ : failed++; console.log(`${c ? "ok  " : "FAIL"}  ${l}${!c && x ? "  → " + String(x).slice(0, 300) : ""}`); };
console.warn = () => {};

const store = new Map();
const storage = { getItem: async (k) => (store.has(k) ? store.get(k) : null), setItem: async (k, v) => { store.set(k, v); }, removeItem: async (k) => { store.delete(k); } };
let events = [];
const fakeSdk = {
  Settings: { initializeSDK: () => {}, setAdvertiserIDCollectionEnabled: () => {}, setAutoLogAppEventsEnabled: () => {}, setAdvertiserTrackingEnabled: () => {} },
  AppEventsLogger: {
    AppEvents: {
      CompletedRegistration: "fb_mobile_complete_registration", SubmitApplication: "SubmitApplication", CompletedTutorial: "fb_mobile_tutorial_completion",
      AddedToWishlist: "fb_mobile_add_to_wishlist", Purchased: "fb_mobile_purchase", ViewedContent: "fb_mobile_content_view", Searched: "fb_mobile_search",
    },
    AppEventParams: { RegistrationMethod: "fb_registration_method", ContentType: "fb_content_type", ContentID: "fb_content_id", Currency: "fb_currency" },
    // the SDK's two forms: (name, params) and (name, valueToSum, params)
    logEvent(name, a, b) { events.push(typeof a === "number" ? { name, value: a, params: b } : { name, params: a, args: arguments.length }); },
    flush: () => {},
  },
};
let now = Date.parse("2026-12-16T10:00:00+05:00");
const compile = (rel, requires) => {
  const file = path.join(APP, rel);
  const { code } = babel.transformSync(fs.readFileSync(file, "utf8"), { filename: file, babelrc: false, configFile: false, plugins: [reqApp.resolve("@babel/plugin-transform-modules-commonjs")] });
  const m = new Module(file); m.filename = file;
  m.require = (id) => (id in requires ? requires[id] : (() => { throw new Error("unexpected require " + id); })());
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
const E = M.metaEvents;
let redemptions = [];
const R = compile("app/src/analytics/metaRedemptions.js", {
  "../api/api": { __esModule: true, default: { get: async () => ({ data: { redemptions } }) } },
  "./metaEvents": M,
});

const UNSET = Symbol("not answered");
const setup = async ({ consent = true, user = "u1" } = {}) => {
  M._test.reset();
  R._test?.reset?.();
  store.clear();
  events = [];
  Object.assign(M._test.deps, {
    storage,
    get: async () => ({ data: { metaEvents: true } }),
    buildEnabled: () => true,
    loadSdk: () => fakeSdk,
    platform: () => "android",
    loadTracking: () => { throw new Error("no tracking prompt on Android"); },
    every: () => () => {},
    now: () => now,
  });
  await M.refreshFlags({ force: true });
  if (user) await M.setMetaUser(user);
  if (consent !== UNSET) await M.setConsent(consent);
};
const names = () => events.map((e) => e.name);
const of = (n) => events.filter((e) => e.name === n);
// nothing personal: only Meta's content type / id, the currency, and short type words or ids
const ID = /^[a-f0-9]{24}$|^[a-z0-9_-]{1,64}$/i;
const clean = () => events.every((e) => Object.entries(e.params || {}).every(([k, v]) =>
  ["fb_content_type", "fb_content_id", "fb_currency", "fb_registration_method"].includes(k) && ID.test(String(v)) && !/@|\s/.test(String(v))));

(async () => {
  console.log("── claim → AddToWishlist (custom kept)");
  await setup();
  let r = await E.offerClaimed("64b7f0c2a1b2c3d4e5f60718");
  ok(r === "sent", "offerClaimed still answers for the custom event", r);
  ok(names().join() === "tdc_offer_claimed,fb_mobile_add_to_wishlist", "one claim = tdc_offer_claimed + AddToWishlist", names().join());
  ok(JSON.stringify(of("fb_mobile_add_to_wishlist")[0].params) === JSON.stringify({ fb_content_type: "offer", fb_content_id: "64b7f0c2a1b2c3d4e5f60718" }), "AddToWishlist: content type offer + the offer id", JSON.stringify(events[1]));
  await E.offerClaimed("64b7f0c2a1b2c3d4e5f60718");
  ok(events.length === 2, "the same claim again: nothing more (dedupe)", names().join());
  await E.offerClaimed("64b7f0c2a1b2c3d4e5f60719");
  ok(events.length === 4, "another offer: one of each again", names().join());

  console.log("── redeem → Purchase");
  await setup();
  const at = new Date(now - 60_000).toISOString();
  r = await E.discountRedeemed("r1", "o1", at, 350);
  ok(r === "sent", "discountRedeemed still answers for the custom event", r);
  ok(names().join() === "tdc_discount_redeemed,fb_mobile_purchase", "one redemption = tdc_discount_redeemed + Purchase", names().join());
  let p = of("fb_mobile_purchase")[0];
  ok(p.value === 350 && p.params.fb_currency === "PKR" && p.params.fb_content_type === "offer" && p.params.fb_content_id === "o1", "Purchase: value = the amount saved, currency PKR, the offer", JSON.stringify(p));
  await E.discountRedeemed("r1", "o1", at, 350);
  ok(events.length === 2, "the same redemption again: nothing more (dedupe)", names().join());
  events = [];
  await E.discountRedeemed("r2", "o1", at);
  p = of("fb_mobile_purchase")[0];
  ok(p && !("value" in p) && !("fb_currency" in p.params) && p.args === 2, "no amount from the server: Purchase with no value and no currency (nothing made up)", JSON.stringify(p));
  for (const bad of [0, -5, "abc", NaN, Infinity, null, {}]) {
    events = [];
    await E.discountRedeemed(`r-bad-${String(bad)}`, "o1", at, bad);
    const q = of("fb_mobile_purchase")[0];
    ok(q && !("value" in q) && !("fb_currency" in q.params), `amount ${String(bad)}: no value`, JSON.stringify(q));
  }
  ok(M.savedValue("120.456") === 120.46 && M.savedValue(80) === 80, "an amount as text or a number: rounded to paisa");
  events = [];
  r = await E.discountRedeemed("r9", "o1", new Date(now - 25 * 3600_000).toISOString(), 100);
  ok(r === "old" && events.length === 0, "older than 24 h: nothing at all (as before)", names().join());

  console.log("── metaRedemptions passes the server's amount on, or nothing");
  await setup();
  redemptions = [{ redemptionId: "ra", offerId: "oa", redeemedAt: at, savedAmount: 200 }, { redemptionId: "rb", offerId: "ob", redeemedAt: at }];
  const sent = await R.checkRedemptions({ force: true });
  ok(sent === 2, "two redemptions reported", sent);
  const ps = of("fb_mobile_purchase");
  ok(ps.length === 2 && ps[0].value === 200 && ps[0].params.fb_currency === "PKR" && !("value" in ps[1]), "with savedAmount: value 200 PKR; without: no value", JSON.stringify(ps));

  console.log("── job apply → Lead (SubmitApplication kept)");
  await setup();
  r = await E.jobApplied("j1");
  ok(r === "sent" && names().join() === "SubmitApplication,Lead", "one application = SubmitApplication + Lead", names().join());
  ok(JSON.stringify(of("Lead")[0].params) === JSON.stringify({ fb_content_type: "job", fb_content_id: "j1" }), "Lead: content type job + the job id");
  await E.jobApplied("j1");
  ok(events.length === 2, "the same application again: nothing more", names().join());

  console.log("── ViewContent: once per item per Karachi day");
  await setup();
  ok(await E.contentViewed("job", "j1") === "sent", "a job opened → sent");
  ok(await E.contentViewed("job", "j1") === "duplicate", "the same job again today → duplicate");
  ok(await E.contentViewed("offer", "j1") === "sent", "an offer with the same id is another item → sent");
  ok(await E.contentViewed("job", "j2") === "sent", "another job → sent");
  ok(of("fb_mobile_content_view").length === 3 && JSON.stringify(of("fb_mobile_content_view")[0].params) === JSON.stringify({ fb_content_type: "job", fb_content_id: "j1" }), "ViewContent: content type + id only", JSON.stringify(events));
  now += 24 * 3600_000;
  ok(await E.contentViewed("job", "j1") === "sent", "the next Karachi day: the same job counts again");
  ok(await E.contentViewed("brand", "b1") === "invalid" && await E.contentViewed("job", "") === "no_id", "unknown type / no id: nothing");

  console.log("── Search: at most once a day, never the words");
  await setup();
  ok(await E.searched("job") === "sent", "first search today → sent");
  ok(await E.searched("brand") === "duplicate" && await E.searched("job") === "duplicate", "any further search today → nothing");
  ok(JSON.stringify(of("fb_mobile_search")[0].params) === JSON.stringify({ fb_content_type: "job" }), "Search: the content type only (no search string)", JSON.stringify(events));
  ok(await E.searched("zara") === "invalid", "unknown type → nothing");
  now += 24 * 3600_000;
  ok(await E.searched("brand") === "sent", "the next day → sent again");

  console.log("── consent first: nothing before a yes");
  for (const [label, opts] of [["not answered", { consent: UNSET }], ["said no", { consent: false }], ["signed out", { user: null, consent: UNSET }]]) {
    await setup(opts);
    await E.offerClaimed("o1");
    await E.discountRedeemed("r1", "o1", new Date(now - 1000).toISOString(), 100);
    await E.jobApplied("j1");
    await E.contentViewed("job", "j1");
    await E.contentViewed("offer", "o1");
    await E.searched("job");
    ok(events.length === 0, `${label}: no event at all`, names().join());
  }
  // a yes later: what was seen before isn't replayed
  await setup({ consent: UNSET });
  await E.contentViewed("job", "j1");
  await M.setConsent(true);
  ok(events.length === 0, "a yes later: nothing seen before the yes is sent afterwards", names().join());

  console.log("── the server's kill switch stops the new events too");
  await setup();
  M._test.deps.get = async () => ({ data: { metaEvents: false } });
  await M.refreshFlags({ force: true });
  events = [];
  await E.offerClaimed("o-k");
  await E.discountRedeemed("r-k", "o-k", new Date(now - 1000).toISOString(), 50);
  await E.jobApplied("j-k");
  await E.contentViewed("job", "j-k");
  await E.searched("job");
  ok(events.length === 0, "switch off: no AddToWishlist, Purchase, Lead, ViewContent or Search", names().join());

  console.log("── nothing personal in any param");
  await setup();
  await E.offerClaimed("64b7f0c2a1b2c3d4e5f60718");
  await E.discountRedeemed("r1", "64b7f0c2a1b2c3d4e5f60718", new Date(now - 1000).toISOString(), 99.5);
  await E.jobApplied("65a1d2e3f4a5b6c7d8e9f001");
  await E.contentViewed("offer", "64b7f0c2a1b2c3d4e5f60718");
  await E.searched("brand");
  ok(events.length === 8 && clean(), "only content type / id and currency, short id-like values", JSON.stringify(events));
  ok(!JSON.stringify(events).includes("r1"), "the redemption id never leaves the phone (only its once-key)");
  ok(!JSON.stringify(events).includes("u1"), "the user id is never a param");

  console.log("── call sites (source)");
  const src = (rel) => fs.readFileSync(path.join(APP, rel), "utf8");
  ok(/metaEvents\?\.contentViewed\?\.\("job", r\.data\._id\)/.test(src("app/src/screens/Career/JobDetails.js")), "JobDetails: ViewContent when the job has loaded");
  const slider = src("app/src/screens/Slider.js");
  ok(/import \{ metaEvents \} from "\.\.\/analytics\/metaEvents"/.test(slider) && /handlePress = useCallback\(\(item\) => \{[\s\S]{0,200}metaEvents\.contentViewed\("offer", item\?\._id\)/.test(slider), "Slider: ViewContent when an offer card opens");
  const career = src("app/src/components/Career.js");
  ok(/fetchJobs\(1, false\);\s*\n[^\n]*\n\s*if \(search\.trim\(\)\.length >= 2\) \{ try \{ Promise\.resolve\(metaEvents\.searched\("job"\)\)/.test(career), "Career: Search after the debounced job search (2+ letters)");
  const brands = src("app/src/screens/Brands.js");
  ok(/if \(searchQuery\.trim\(\)\.length < 2\) return undefined;\s*\n\s*const t = setTimeout\(\(\) => \{ try \{ Promise\.resolve\(metaEvents\.searched\("brand"\)\)/.test(brands), "Brands: Search 800 ms after typing stops (2+ letters)");
  ok(!/searched\([^)]*search(Query)?\b/.test(career + brands), "the words typed are never passed to Meta");
  ok(/discountRedeemed\(r\?\.redemptionId, r\?\.offerId, r\?\.redeemedAt, r\?\.savedAmount\)/.test(src("app/src/analytics/metaRedemptions.js")), "metaRedemptions passes savedAmount (only what the server sends)");

  console.log("── the server sends savedAmount (feat/redemption-saved-amount): the field this app reads");
  const route = fs.readFileSync(path.join(SERVER, "routes/offer.routes.js"), "utf8");
  const mine = route.slice(route.indexOf('router.get("/my-redemptions"'), route.indexOf("// REPORT: Brand's list"));
  ok(/redemptions\.savedAmount/.test(mine) && /\.select\("redemptionId offerId redeemedAt savedAmount"\)/.test(mine), "my-redemptions reads the stored saving (offers and the archive)");
  ok(/const savedOf = \(v\) => \(typeof v === "number" && Number\.isFinite\(v\) && v > 0 \? \{ savedAmount: /.test(route) && (mine.match(/\.\.\.savedOf\(r\.savedAmount\)/g) || []).length === 2, "…and sends it as savedAmount, a positive number only (else no field)");
  ok(!/billAmount/.test(mine.replace(/\/\/[^\n]*/g, "")), "…never the bill");

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
