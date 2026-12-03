// fix/invite-links (app side):
//   growth/installReferrer: Android reads the Play install referrer once at the first launch; ref=CODE (the invite
//     page / go.gettdc.pk) or utm_campaign=CODE (the app's own store link) becomes the pending invite code, which
//     Signup fills in; never on iOS, never twice, never over a code already pending, never for a signed-in account
//   App.js: calls it at start, next to the invite-link handling
//   app.json (native, 1.3.1): go.gettdc.pk/i/ auto-verified (App Links) + applinks:go.gettdc.pk (Universal Links);
//     the old railway-host filter no longer auto-verifies (that host serves no assetlinks.json, which on Android 11
//     and older blocked every link of the app from verifying)
//   node tests/app/install-referrer.test.js
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();
global.__DEV__ = false;

(async () => {
  console.log("── parsing the referrer");
  const store = {};
  const AsyncStorage = { getItem: async (k) => (k in store ? store[k] : null), setItem: async (k, v) => { store[k] = String(v); }, removeItem: async (k) => { delete store[k]; } };
  const load = H.loader({ "react-native": { Platform: { OS: "android" } }, "@react-native-async-storage/async-storage": { __esModule: true, default: AsyncStorage }, "expo-application": {} });
  const R = load(path.join(H.SRC, "growth/installReferrer.js"));
  const c = R.codeFromReferrer;
  ok(c("ref=AISHA1&utm_source=invite&utm_medium=referral&utm_campaign=AISHA1") === "AISHA1", "the invite page's referrer (ref=CODE&…)");
  ok(c("ref=aisha1") === "AISHA1" && c("utm_source=share&utm_medium=referral&utm_campaign=BILAL22") === "BILAL22", "lower case → upper; the app's own store link (utm_campaign=CODE)");
  ok(c("ref%3DAISHA1%26utm_source%3Dinvite") === "AISHA1", "a referrer encoded once more");
  ok(c("utm_source=google-play&utm_medium=organic") === null && c("utm_campaign=tdc") === null && c("") === null && c(null) === null, "store defaults and empty: no code ('tdc' is the placeholder campaign, not a code)");
  ok(c("ref=AB") === null && c("ref=ABC-123") === null && c("ref=THISCODEISTOOLONG1") === null, "not a code shape: nothing");

  console.log("── once, on Android, for a new install");
  const app = (ref) => ({ calls: 0, async getInstallReferrerAsync() { this.calls++; return ref; } });
  let a = app("ref=AISHA1&utm_source=invite");
  ok((await R.readInstallReferrerOnce({ storage: AsyncStorage, app: a, os: "android" })) === "AISHA1" && store["@tdc_pending_ref"] === "AISHA1", "first launch: the code is kept as the pending invite code (Signup fills it in)");
  ok((await R.readInstallReferrerOnce({ storage: AsyncStorage, app: a, os: "android" })) === null && a.calls === 1, "never read twice");
  for (const k of Object.keys(store)) delete store[k];
  a = app("ref=AISHA1");
  ok((await R.readInstallReferrerOnce({ storage: AsyncStorage, app: a, os: "ios" })) === null && a.calls === 0 && !("@tdc_pending_ref" in store), "iOS: nothing read (no install referrer)");
  store["@tdc_pending_ref"] = "LINK99";
  ok((await R.readInstallReferrerOnce({ storage: AsyncStorage, app: a, os: "android" })) === null && store["@tdc_pending_ref"] === "LINK99", "an invite link opened first: its code stays");
  for (const k of Object.keys(store)) delete store[k];
  store.token = "tok"; store.isGuest = "false";
  ok((await R.readInstallReferrerOnce({ storage: AsyncStorage, app: app("ref=AISHA1"), os: "android" })) === null && !("@tdc_pending_ref" in store), "already signed in: nothing kept");
  for (const k of Object.keys(store)) delete store[k];
  const failing = { async getInstallReferrerAsync() { throw new Error("service unavailable"); } };
  ok((await R.readInstallReferrerOnce({ storage: AsyncStorage, app: failing, os: "android" })) === null && !!store["@tdc_install_referrer_read"], "the referrer service failing: no crash, and not retried on every launch");
  for (const k of Object.keys(store)) delete store[k];
  ok((await R.readInstallReferrerOnce({ storage: AsyncStorage, app: {}, os: "android" })) === null, "an older binary without getInstallReferrerAsync: nothing happens");

  console.log("── wiring (source)");
  const appJs = H.read("App.js").replace(/\r\n/g, "\n");
  ok(/import \{ readInstallReferrerOnce \} from "\.\/app\/src\/growth\/installReferrer";/.test(appJs) && /readInstallReferrerOnce\(\)\.catch\(\(\) => \{\}\);\n\n\s*\/\/ Cold start via URL/.test(appJs), "App.js reads it at start, before the cold-start link (which wins: it only sets a code when none is pending)");
  const pkg = JSON.parse(H.read("package.json"));
  ok(!!pkg.dependencies["expo-application"], "expo-application is already a dependency (no native change for this)");

  console.log("── app links (app.json, native: the 1.3.1 build)");
  const e = JSON.parse(H.read("app.json")).expo;
  const filters = e.android.intentFilters || [];
  const go = filters.find((f) => (f.data || []).some((d) => d.host === "go.gettdc.pk"));
  ok(go && go.autoVerify === true && go.data.some((d) => d.scheme === "https" && d.pathPrefix === "/i/") && go.category.includes("BROWSABLE"), "Android: go.gettdc.pk/i/ opens the app (auto-verified App Link)");
  const old = filters.find((f) => (f.data || []).some((d) => d.host === "the-deft-crew-production.up.railway.app"));
  ok(old && !old.autoVerify && old.data.some((d) => d.scheme === "tdcapp"), "the railway-host / tdcapp filter stays, without autoVerify");
  ok(filters.filter((f) => f.autoVerify).every((f) => f.data.every((d) => !d.host || d.host === "go.gettdc.pk")), "only go.gettdc.pk is auto-verified (it's the only host that serves assetlinks.json)");
  ok(JSON.stringify(e.ios.associatedDomains) === JSON.stringify(["applinks:go.gettdc.pk"]), "iOS: applinks:go.gettdc.pk (Universal Links)");
  done();
})();
