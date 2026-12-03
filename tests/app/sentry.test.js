// fix/app-batch3: crash reporting (Sentry), privacy first, and the app works without it.
//   1. monitoring/scrub: no e-mails, phone numbers, tokens, Authorization headers or request / response bodies leave
//      the phone; the user is { id } only; the ids symbolication needs (event_id, debug_meta, release) are untouched
//   2. monitoring/sentry: no DSN or a development build → nothing set up; otherwise the agreed options (no PII, 10%
//      traces, no replay / screenshots, environment from the EAS channel, release = <bundle id>@<version>+<build>,
//      unhandled errors and promise rejections reported); reportError / setReportUser
//   3. wiring: App.js starts it first, the error boundaries report to it, AuthContext sets { id } only
//   4. App.js mounts with an empty EXPO_PUBLIC_SENTRY_DSN: no exception, no React error, Sentry.init never called
//   5. app.config.js: without SENTRY_AUTH_TOKEN / SENTRY_ORG / SENTRY_PROJECT the Sentry plugin is left out (the build
//      can't fail on the upload) with a warning on EAS that names the variables, never a value
//   6. app.json: exactly the three approved changes (version, orientation, the plugin)
//   node tests/app/sentry.test.js
const path = require("path");
const fs = require("fs");
const { execFileSync } = require("child_process");
const H = require("./harness");
const { ok, done } = H.counter();
const ROOT = path.join(__dirname, "..", "..");
global.__DEV__ = false;

// a recording stand-in for @sentry/react-native
function fakeSentry() {
  const rec = { init: [], captured: [], users: [], tags: [], contexts: [] };
  const scope = { setTag: (k, v) => rec.tags.push([k, v]), setContext: (k, v) => rec.contexts.push([k, v]) };
  return {
    rec,
    mod: {
      __esModule: true,
      init: (o) => rec.init.push(o),
      captureException: (e) => rec.captured.push(e),
      withScope: (fn) => fn(scope),
      setUser: (u) => rec.users.push(u),
      reactNativeErrorHandlersIntegration: (o) => ({ name: "ReactNativeErrorHandlers", options: o }),
      wrap: (c) => c,
    },
  };
}

(async () => {
  console.log("── 1. what leaves the phone (scrub)");
  const load = H.loader({});
  const S = load(path.join(H.SRC, "monitoring/scrub.js"));
  const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJpZCI6IjEyMzQ1Njc4OTAifQ.c2lnbmF0dXJlc2lnbmF0dXJl";
  const ev = S.scrubEvent({
    event_id: "0123456789abcdef0123456789abcdef", release: "com.aqkhan110.tdc@1.3.1+90", dist: "90",
    debug_meta: { images: [{ debug_id: "12345678-1234-1234-1234-123456789012", code_file: "app:///index.android.bundle" }] },
    message: "login failed for ayesha.khan@gmail.com on 0312-3456789",
    exception: { values: [{ type: "Error", value: `Request failed: Bearer ${jwt} for +92 312 3456789`, stacktrace: { frames: [{ filename: "app:///index.android.bundle", lineno: 1, colno: 12345678901 }] } }] },
    request: { url: "https://api.example/reset?token=abc123&email=a@b.co", data: { password: "secret1", email: "x@y.com" }, headers: { Authorization: "Bearer zzz" }, cookies: "sid=1" },
    user: { id: "U1", email: "ayesha@gmail.com", username: "ayesha", ip_address: "1.2.3.4" },
    extra: { note: "call me at 03123456789", authToken: "t0k", nested: { phone: "0300 1234567", ok: "fine" } },
    tags: { email: "a@b.co", screen: "Home" },
    contexts: { device: { model: "Pixel 8" }, response: { status: 500, data: "server body", body: "x" }, custom: { who: "z@z.io" } },
    breadcrumbs: [
      { category: "xhr", data: { url: "https://api/x?t=SECRET", method: "POST", status_code: 200, request_body: "{\"password\":\"p\"}", response_body: "{\"email\":\"e@e.io\"}" } },
      { category: "console", message: `token is ${jwt}`, data: { arguments: ["mail me: q@q.io"] } },
    ],
  });
  const json = JSON.stringify(ev);
  ok(!/@gmail\.com|@b\.co|@y\.com|@e\.io|@q\.io|@z\.io/.test(json), "no e-mail address anywhere (message, exception, url, extra, tags, contexts, breadcrumbs)");
  ok(!/0312-3456789|312 3456789|03123456789|0300 1234567/.test(json), "no phone number anywhere");
  ok(!json.includes(jwt) && !/Bearer zzz|Bearer eyJ/.test(json) && !/abc123|SECRET|t0k/.test(json), "no bearer tokens, JWTs, token query values or token fields");
  ok(!ev.request.data && !ev.request.headers && !ev.request.cookies && ev.request.url.startsWith("https://api.example/reset?token=[hidden]"), "the request keeps its URL (tokens hidden) and loses its body, headers and cookies");
  ok(!("data" in ev.contexts.response) && !("body" in ev.contexts.response) && ev.contexts.response.status === 500, "no response body");
  ok(!("request_body" in ev.breadcrumbs[0].data) && !("response_body" in ev.breadcrumbs[0].data) && ev.breadcrumbs[0].data.status_code === 200, "http breadcrumbs: no request / response bodies (status kept)");
  ok(JSON.stringify(ev.user) === JSON.stringify({ id: "U1" }), "the user is { id } only (no e-mail, username or IP)");
  ok(ev.event_id === "0123456789abcdef0123456789abcdef" && ev.release === "com.aqkhan110.tdc@1.3.1+90" && ev.debug_meta.images[0].debug_id === "12345678-1234-1234-1234-123456789012" && ev.exception.values[0].stacktrace.frames[0].colno === 12345678901, "event_id, release, debug ids and stack frames untouched (symbolication needs them)");
  ok(ev.contexts.device.model === "Pixel 8" && ev.tags.screen === "Home" && ev.extra.nested.ok === "fine", "everything else stays readable");
  ok(S.scrubBreadcrumb({ message: "user b@b.co opened", data: { body: "x", url: "/a?code=1" } }).data.body === undefined, "scrubBreadcrumb on its own (beforeBreadcrumb)");

  console.log("── 2. monitoring/sentry");
  const mk = (env = {}) => {
    const f = fakeSentry();
    const mocks = { "@sentry/react-native": f.mod, "expo-application": { applicationId: "com.aqkhan110.tdc", nativeApplicationVersion: "1.3.1", nativeBuildVersion: "90" }, "expo-updates": { channel: env.channel } };
    const m = H.loader(mocks)(path.join(H.SRC, "monitoring/sentry.js"));
    return { m, rec: f.rec };
  };
  let t = mk();
  ok(t.m.initSentry({ dsn: "", dev: false }) === false && t.rec.init.length === 0, "an empty DSN: nothing is set up (init never called)");
  t.m.reportError(new Error("x"), { scope: "root" }); t.m.setReportUser("U1");
  ok(t.rec.captured.length === 0 && t.rec.users.length === 0, "…and reportError / setReportUser do nothing");
  t = mk();
  ok(t.m.initSentry({ dsn: "https://k@o1.ingest.sentry.io/1", dev: true }) === false && t.rec.init.length === 0, "a development build (__DEV__): off even with a DSN");
  t = mk({ channel: "preview" });
  ok(t.m.initSentry({ dsn: "https://k@o1.ingest.sentry.io/1", dev: false }) === true && t.rec.init.length === 1, "a DSN in a release build: started once");
  const o = t.rec.init[0];
  ok(o.sendDefaultPii === false && o.tracesSampleRate === 0.1 && o.replaysSessionSampleRate === 0 && o.replaysOnErrorSampleRate === 0 && o.attachScreenshot === false && o.attachViewHierarchy === false, "sendDefaultPii false, 10% traces, no replay, no screenshots / view hierarchy");
  ok(o.environment === "preview" && mk({ channel: "production" }).m.sentryOptions("d", { channel: "production" }).environment === "production" && t.m.environmentOf(undefined) === "production", "environment from the EAS channel (preview / production)");
  ok(o.release === "com.aqkhan110.tdc@1.3.1+90" && o.dist === "90", "release = <bundle id>@<version>+<build>, dist = <build> (the names the source-map upload uses)");
  const ints = o.integrations([{ name: "ReactNativeErrorHandlers" }, { name: "Breadcrumbs" }]);
  const eh = ints.filter((i) => i.name === "ReactNativeErrorHandlers");
  ok(eh.length === 1 && eh[0].options.onunhandledrejection === true && eh[0].options.onerror === true && ints.some((i) => i.name === "Breadcrumbs"), "unhandled errors and unhandled promise rejections reported (the handler set explicitly, once)");
  ok(!JSON.stringify(o.beforeSend({ message: "a@b.co", user: { id: "U", email: "a@b.co" } })).includes("a@b.co") && !JSON.stringify(o.beforeSendTransaction({ transaction: "/x?token=1", spans: [{ description: "GET /y?t=2", data: { body: "b" } }] })).match(/token=1|t=2|"body"/) && o.beforeBreadcrumb({ data: { request_body: "x" } }).data.request_body === undefined, "beforeSend / beforeSendTransaction / beforeBreadcrumb all scrub");
  ok(t.m.initSentry({ dsn: "https://k@o1.ingest.sentry.io/1", dev: false }) === true && t.rec.init.length === 1, "initSentry twice: still one init");
  const err = new Error("boom");
  t.m.reportError(err, { scope: "Home", componentStack: "in Home\n in Stack" });
  ok(t.rec.captured[0] === err && t.rec.tags.some(([k, v]) => k === "boundary" && v === "Home") && t.rec.contexts.some(([k, v]) => k === "react" && /in Home/.test(v.componentStack)), "reportError: the error with the boundary scope and the component stack");
  t.m.setReportUser("U9"); t.m.setReportUser(null);
  ok(JSON.stringify(t.rec.users) === JSON.stringify([{ id: "U9" }, null]), "setReportUser: { id } only; null clears it");

  console.log("── 3. wiring (source)");
  const app = H.read("App.js").replace(/\r\n/g, "\n");
  ok(/import \{ initSentry \} from "\.\/app\/src\/monitoring\/sentry";\ninitSentry\(\);/.test(app) && app.indexOf("initSentry();") < app.indexOf("export default function App()"), "App.js starts crash reporting at load, before anything renders");
  const eb = H.read("app/src/ui/ErrorBoundary.js");
  ok(/require\("\.\.\/monitoring\/sentry"\)\.reportError\(error, \{ scope: this\.props\.scope \|\| "screen", componentStack: info\?\.componentStack \}\)/.test(eb) && /try \{ require/.test(eb), "the error boundaries report what they catch (scope + component stack), and reporting can't break the fallback");
  const auth = H.read("app/src/context/AuthContext.js");
  ok(/const reportUserId = isGuest \? null : user\?\._id \|\| user\?\.id \|\| null;/.test(auth) && /setReportUser\(reportUserId\)/.test(auth) && !/setReportUser\([^)]*(email|name)/.test(auth), "AuthContext: the account id only (none for guests); never an e-mail or name");
  const pkg = JSON.parse(H.read("package.json"));
  ok(/^~7\.2\.\d+$/.test(pkg.dependencies["@sentry/react-native"] || ""), "@sentry/react-native ~7.2 (the SDK 54 version npx expo install picked)", pkg.dependencies["@sentry/react-native"]);

  console.log("── 4. the app starts with an empty DSN");
  {
    const f = fakeSentry();
    const res = await mountApp(f.mod, "");
    ok(res.errors.length === 0 && res.rendered, "App.js mounts with EXPO_PUBLIC_SENTRY_DSN empty: no exception, no React error", res.errors.slice(0, 2).join(" | "));
    ok(f.rec.init.length === 0, "…and Sentry.init is never called");
    const g = fakeSentry();
    const res2 = await mountApp(g.mod, "https://k@o1.ingest.sentry.io/1");
    ok(res2.errors.length === 0 && g.rec.init.length === 1 && g.rec.init[0].dsn === "https://k@o1.ingest.sentry.io/1", "with a DSN (release build): mounts the same, started once with that DSN", res2.errors.slice(0, 2).join(" | "));
  }

  console.log("── 5. app.config.js: no upload credentials, no failing build");
  const cfgFn = require(path.join(ROOT, "app.config.js"));
  const base = JSON.parse(H.read("app.json")).expo;
  const runCfg = (env) => {
    const keep = { ...process.env };
    for (const k of ["SENTRY_AUTH_TOKEN", "SENTRY_ORG", "SENTRY_PROJECT", "EAS_BUILD", "EAS_BUILD_PROFILE", "META_APP_ID", "META_CLIENT_TOKEN"]) delete process.env[k];
    Object.assign(process.env, env);
    const warns = []; const w = console.warn; console.warn = (...a) => warns.push(a.join(" "));
    try { const c = cfgFn({ config: base }); return { sentry: c.plugins.some((p) => (Array.isArray(p) ? p[0] : p) === "@sentry/react-native"), warns }; }
    finally { console.warn = w; process.env = keep; }
  };
  let r = runCfg({ EAS_BUILD: "true", EAS_BUILD_PROFILE: "preview" });
  ok(!r.sentry && r.warns.length === 1 && /SENTRY_AUTH_TOKEN, SENTRY_ORG, SENTRY_PROJECT not set/.test(r.warns[0]) && /build continues/.test(r.warns[0]), "EAS build without the three: the plugin left out (no upload step), a warning names them");
  r = runCfg({ EAS_BUILD: "true", EAS_BUILD_PROFILE: "preview", SENTRY_AUTH_TOKEN: "sntrys_secretvalue", SENTRY_ORG: "tdc-org", SENTRY_PROJECT: "tdc-app" });
  ok(r.sentry && r.warns.length === 0, "all three set: the plugin stays (source maps upload)");
  r = runCfg({ EAS_BUILD: "true", EAS_BUILD_PROFILE: "preview", SENTRY_ORG: "tdc-org", SENTRY_PROJECT: "tdc-app" });
  ok(!r.sentry && /SENTRY_AUTH_TOKEN not set/.test(r.warns[0]) && !/tdc-org|tdc-app/.test(r.warns.join(" ")), "only the token missing: left out; the warning has names only, never a value");
  r = runCfg({});
  ok(!r.sentry && r.warns.length === 0, "local runs without them: quiet");
  ok(!/sntrys_|auth\.token|authToken/.test(H.read("app.json") + H.read("app.config.js") + H.read("eas.json")), "no Sentry token in app.json, app.config.js or eas.json");

  console.log("── 6. app.json: only the approved changes");
  let mainJson = null;
  try { mainJson = JSON.parse(execFileSync("git", ["show", "origin/main:app.json"], { cwd: ROOT, encoding: "utf8" })).expo; } catch { mainJson = null; }
  if (mainJson && mainJson.version === "1.3.0") {
    const now = JSON.parse(H.read("app.json")).expo;
    const diffs = [];
    (function cmp(a, b, p) {
      if (JSON.stringify(a) === JSON.stringify(b)) return;
      if (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) cmp(a[k], b[k], `${p}.${k}`); return; }
      diffs.push(p);
    })(mainJson, now, "expo");
    ok(JSON.stringify(diffs) === JSON.stringify(["expo.version", "expo.orientation", "expo.plugins"]), "app.json differs from main only in version, orientation and plugins", diffs.join(", "));
    ok(now.version === "1.3.1" && now.orientation === "portrait" && JSON.stringify(now.plugins) === JSON.stringify([...mainJson.plugins, "@sentry/react-native"]), "version 1.3.1, orientation portrait, the Sentry plugin added at the end (nothing else in plugins changed)");
    ok(now.owner === mainJson.owner && now.extra.eas.projectId === mainJson.extra.eas.projectId && now.ios.bundleIdentifier === "com.aqkhan110.tdc" && now.android.package === "com.aqkhan110.tdc" && JSON.stringify(now.runtimeVersion) === JSON.stringify({ policy: "appVersion" }), "owner, projectId, bundle IDs and the appVersion runtime policy unchanged");
  } else {
    ok(JSON.parse(H.read("app.json")).expo.orientation === "portrait", "(main's app.json moved on: orientation portrait still set)");
  }

  done();
})().catch((e) => { process.stderr.write(String((e && e.stack) || e) + "\n"); process.exit(1); });

// App.js mounted like launch-smoke mounts a screen: the app's own files real, libraries stand-ins, Sentry recorded
async function mountApp(sentryMod, dsn) {
  const { React, mount } = H.makeReact();
  const { rn: base } = H.makeRN({
    Linking: { openURL: async () => {}, canOpenURL: async () => false, addEventListener: () => ({ remove() {} }), getInitialURL: async () => null },
    AppState: { currentState: "active", addEventListener: () => ({ remove() {} }) }, Platform: { OS: "android", Version: 34, select: (o) => o.android ?? o.default },
    LogBox: { ignoreLogs() {} }, NativeModules: {}, DeviceEventEmitter: { addListener: () => ({ remove() {} }) }, I18nManager: { isRTL: false },
    Appearance: { getColorScheme: () => "dark", addChangeListener: () => ({ remove() {} }) }, useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1, scale: 2 }),
    AccessibilityInfo: { isReduceMotionEnabled: async () => false, addEventListener: () => ({ remove() {} }) }, InteractionManager: { runAfterInteractions: (cb) => { if (cb) cb(); return { cancel() {} }; } },
  });
  // (as launch-smoke)
  base.Animated = { ...base.Animated, createAnimatedComponent: (c) => c, FlatList: "Animated.FlatList", Image: "Animated.Image", ScrollView: "Animated.ScrollView", add: () => new base.Animated.Value(0), diffClamp: () => new base.Animated.Value(0), stagger: () => ({ start: (cb) => cb && cb({ finished: true }), stop() {} }), delay: () => ({ start: (cb) => cb && cb({ finished: true }), stop() {} }), ValueXY: class { constructor() { this.x = new base.Animated.Value(0); this.y = new base.Animated.Value(0); } getLayout() { return {}; } setValue() {} } };
  Object.assign(base, { LayoutAnimation: { configureNext() {}, Presets: {}, create: () => ({}) }, UIManager: { setLayoutAnimationEnabledExperimental() {} }, PixelRatio: { get: () => 2, roundToNearestPixel: (x) => x, getFontScale: () => 1 }, Vibration: { vibrate() {} }, Share: { share: async () => ({}) }, Clipboard: { setString() {} }, PermissionsAndroid: { request: async () => "granted", PERMISSIONS: {}, RESULTS: {} } });
  const rn = new Proxy(base, { get: (t, k) => (k in t ? t[k] : typeof k === "string" && /^[A-Z]/.test(k) ? k : undefined) });
  function stub(name) {
    const fn = function (...args) { return args.length === 1 && args[0] && typeof args[0] === "object" && Object.getPrototypeOf(args[0]) === Object.prototype ? null : Promise.resolve(stub(`${name}()`)); };
    return new Proxy(fn, { get(t, k) {
      if (k === "__esModule") return true;
      if (k === "then" || k === Symbol.iterator || k === "$$typeof") return undefined;
      if (k === Symbol.toPrimitive || k === "toString") return () => name;
      if (k === "displayName" || k === "name") return name;
      if (typeof k === "string" && /^use[A-Z]/.test(k)) return () => ({});
      return stub(`${name}.${String(k)}`);
    } });
  }
  const store = new Map();
  global.fetch = async () => ({ ok: true, status: 200, json: async () => ({}), text: async () => "" });
  global.React = React;
  const empty = { data: {}, status: 200 };
  const api = { get: async () => empty, post: async () => empty, put: async () => empty, patch: async () => empty, delete: async () => empty, defaults: { headers: { common: {} } }, interceptors: { request: { use() {} }, response: { use() {} } } };
  const mocks = {
    react: React, "react-native": rn,
    "@sentry/react-native": sentryMod,
    "expo-application": { applicationId: "com.aqkhan110.tdc", nativeApplicationVersion: "1.3.1", nativeBuildVersion: "90" },
    "expo-updates": { channel: "production", checkForUpdateAsync: async () => ({ isAvailable: false }), addListener: () => ({ remove() {} }) },
    "@react-native-async-storage/async-storage": { __esModule: true, default: { getItem: async (k) => store.get(k) ?? null, setItem: async (k, v) => { store.set(k, v); }, removeItem: async () => {}, multiRemove: async () => {}, multiGet: async (ks) => ks.map((k) => [k, null]), multiSet: async () => {}, getAllKeys: async () => [] } },
    "react-native-safe-area-context": { SafeAreaView: "SafeAreaView", SafeAreaProvider: "SafeAreaProvider", useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) },
    "/api/api": new Proxy({ __esModule: true, default: api, ...api }, { get: (t, k) => (k in t ? t[k] : typeof k === "string" ? (/^(get|is|has)[A-Z]/.test(k) ? () => null : () => Promise.resolve(empty)) : undefined) }),
    // other api clients made at load time (axios.create)
    axios: (() => { const a = { ...api, create: () => ({ ...api }), isAxiosError: () => false, isCancel: () => false, CancelToken: { source: () => ({ token: {}, cancel() {} }) } }; return { __esModule: true, default: a, ...a }; })(),
  };
  const errors = [];
  const saved = { log: console.log, info: console.info, debug: console.debug, warn: console.warn, error: console.error };
  const keepDsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
  process.env.EXPO_PUBLIC_SENTRY_DSN = dsn;
  const unhandled = (e) => errors.push(`unhandled: ${String((e && e.stack) || e).slice(0, 300)}`);
  process.on("unhandledRejection", unhandled);
  let m = null; let rendered = false;
  try {
    const load = H.loader(mocks, { fallback: (id) => stub(id) });
    const App = load(path.join(ROOT, "App.js")).default; // App.js silences console.log in release and wraps warn / error
    console.error = (...a) => { const s = a.map((x) => (x && x.stack) || String(x)).join(" "); if (!/act\(|not wrapped/.test(s)) errors.push(s.slice(0, 300)); };
    console.warn = () => {};
    m = mount(React.createElement(App));
    await H.tick(30);
    rendered = !!m.tree;
  } catch (e) {
    errors.push(String((e && e.stack) || e).split("\n").slice(0, 3).join(" | "));
  } finally {
    try { m && m.unmount(); } catch { /* ignore */ }
    process.removeListener("unhandledRejection", unhandled);
    Object.assign(console, saved);
    if (keepDsn === undefined) delete process.env.EXPO_PUBLIC_SENTRY_DSN; else process.env.EXPO_PUBLIC_SENTRY_DSN = keepDsn;
  }
  return { errors, rendered };
}
