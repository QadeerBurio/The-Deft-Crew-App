// feat/account-suspension (app): a suspended student sees the suspended screen instead of the app.
//   - every API call sends X-TDC-Suspension: 1 (axios, the api instances, fetch to the server only); a 403
//     ACCOUNT_SUSPENDED keeps the suspension (other errors don't); older builds never sent it (server answers as before)
//   - until in Karachi time (UTC+5 on every phone) or "permanently"; the reason in plain words
//   - one appeal (10+ characters) → "waiting"; a kept appeal shows the reply; check again clears an ended one
//   - sign out; delete account only after typing "delete my account"; the privacy page
//   - the root navigator: a suspended student gets only the Suspended screen (auth screens and privacy stay registered)
//   - wiring (source): api.js / brandApi.js guarded, login + verify-otp + /me set it, sign-out clears it
//   node tests/app/account-suspension.test.js
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();

const ORIGIN = "https://server.test";
const store = new Map();
const AsyncStorage = { getItem: async (k) => (store.has(k) ? store.get(k) : null), setItem: async (k, v) => { store.set(k, v); }, removeItem: async (k) => { store.delete(k); } };
const tokens = { color: new Proxy({}, { get: () => "#111" }), font: new Proxy({}, { get: () => "f" }), MAX_FONT_SCALE: 1.3 };

(async () => {
  const { React, mount } = H.makeReact();
  const { rn, alerts } = H.makeRN();
  const calls = [];
  let replies = {};
  const api = {
    get: async (url) => { calls.push(["get", url]); const r = replies[`get ${url}`]; if (r instanceof Error) throw r; return { data: typeof r === "function" ? r() : r }; },
    post: async (url, body) => { calls.push(["post", url, body]); const r = replies[`post ${url}`]; if (r instanceof Error) throw r; return { data: typeof r === "function" ? r(body) : r }; },
    delete: async (url) => { calls.push(["delete", url]); return { data: { success: true } }; },
  };
  const ui = {
    Screen: (p) => React.createElement("Screen", p, p.children),
    Button: (p) => React.createElement("Button", { ...p, accessibilityLabel: p.title }),
    Input: (p) => React.createElement("TextInput", p),
  };
  const Auth = React.createContext(null);
  const mocks = {
    react: React, "react-native": rn, "@react-native-async-storage/async-storage": { __esModule: true, default: AsyncStorage },
    "/config/server": { SERVER_ORIGIN: ORIGIN }, "/api/api": { __esModule: true, default: api }, "/context/AuthContext": { AuthContext: Auth },
    "/ui": ui, "/theme/tokens": tokens,
  };
  const load = H.loader(mocks);
  const S = load(path.join(H.SRC, "lib", "suspension.js"));

  console.log("── Karachi time, until / permanently");
  ok(S.karachiText("2026-12-19T19:44:00Z") === "20 Dec 2026, 12:44 am", "UTC 19:44 → 12:44 am the next day in Karachi", S.karachiText("2026-12-19T19:44:00Z"));
  ok(S.karachiText("2026-12-18T10:05:00Z") === "18 Dec 2026, 3:05 pm", "10:05 UTC → 3:05 pm");
  ok(S.karachiText("2026-12-18T07:00:00Z") === "18 Dec 2026, 12:00 pm", "noon is 12:00 pm");
  ok(S.untilLine({ until: "2026-12-18T10:05:00Z" }) === "until 18 Dec 2026, 3:05 pm (Karachi time)", "until … (Karachi time)");
  ok(S.untilLine({ untilText: "18 Dec 2026, 3:05 pm (Karachi time)", until: "x" }) === "until 18 Dec 2026, 3:05 pm (Karachi time)", "the server's text, once");
  ok(S.untilLine({ permanent: true }) === "permanently" && S.untilLine({ until: null }) === "permanently", "permanently");

  console.log("── the store");
  const seen = [];
  S.setSuspension({ code: "ACCOUNT_SUSPENDED", until: "2026-12-20T10:00:00Z", reason: "sending spam", reasonCode: "spam", message: "m", appealEmail: "a@b.c" });
  await H.tick();
  ok(JSON.stringify(S.getSuspension()) === JSON.stringify({ suspended: true, until: "2026-12-20T10:00:00Z", untilText: null, permanent: false, reason: "sending spam", reasonCode: "spam" }), "only what the screen needs is kept", JSON.stringify(S.getSuspension()));
  ok(store.has("tdc.suspension"), "…and saved on the phone");
  S.clearSuspension();
  await H.tick();
  ok(S.getSuspension() === null && !store.has("tdc.suspension"), "cleared: memory and phone");
  store.set("tdc.suspension", JSON.stringify({ suspended: true, until: null, permanent: true, reason: "x" }));
  await S.loadSuspension();
  ok(S.getSuspension()?.permanent === true, "loaded on app start");
  S.clearSuspension(); await H.tick();

  console.log("── the header and the 403");
  const inst = { req: [], res: [], interceptors: { request: { use(fn) { inst.req.push(fn); } }, response: { use(a, b) { inst.res.push([a, b]); } } } };
  S.installSuspensionGuard(inst);
  S.guardAxios(inst);
  ok(inst.req.length === 1 && inst.res.length === 1, "installed once");
  ok(inst.req[0]({ headers: {} }).headers[S.SUSPENSION_HEADER] === "1", "every request: X-TDC-Suspension: 1");
  const bad = inst.res[0][1];
  await bad({ response: { status: 403, data: { code: "ADMIN_PERMISSION_REQUIRED" } } }).catch(() => {});
  await bad({ response: { status: 401, data: { code: "ACCOUNT_SUSPENDED" } } }).catch(() => {});
  ok(S.getSuspension() === null, "another 403, or the old 401: not the suspended screen");
  let rejected = false;
  await bad({ response: { status: 403, data: { code: "ACCOUNT_SUSPENDED", until: null, permanent: true, reason: "a fake or duplicate account" } } }).catch(() => { rejected = true; });
  ok(rejected && S.getSuspension()?.permanent === true && S.getSuspension().reason === "a fake or duplicate account", "403 ACCOUNT_SUSPENDED: kept (the call still fails for its screen)");
  S.clearSuspension();
  const fetched = [];
  global.fetch = async (url, init) => { fetched.push([url, init?.headers]); return { status: url.endsWith("/locked") ? 403 : 200, clone: () => ({ json: async () => ({ code: "ACCOUNT_SUSPENDED", until: "2026-12-20T10:00:00Z", reason: "sending spam" }) }) }; };
  S.installSuspensionGuard();
  await fetch(`${ORIGIN}/api/x`); await fetch("https://elsewhere.test/y");
  ok(fetched[0][1]?.[S.SUSPENSION_HEADER] === "1" && !fetched[1][1], "fetch: the header only on calls to the server");
  await fetch(`${ORIGIN}/api/locked`);
  ok(S.getSuspension()?.reason === "sending spam", "fetch: a 403 ACCOUNT_SUSPENDED is kept too");
  S.clearSuspension();

  console.log("── the screen");
  const Screen = load(path.join(H.SRC, "screens", "SuspendedScreen.js")).default;
  let loggedOut = 0;
  const nav = { to: [], navigate(n) { this.to.push(n); } };
  const show = () => mount(React.createElement(Auth.Provider, { value: { logout: async () => { loggedOut++; } } }, React.createElement(Screen, { navigation: nav })));
  const timed = (o = {}) => ({ suspended: true, until: "2026-12-20T10:00:00Z", untilText: "20 Dec 2026, 3:00 pm (Karachi time)", permanent: false, reason: "misusing discount codes", reasonCode: "code_misuse", appeal: null, canAppeal: true, ...o });
  replies = { "get /account/suspension": timed(), "post /account/appeal": (b) => ({ appeal: { status: "open", text: b.text } }) };
  let m = show();
  await H.tick(); m.rerender();
  const until = H.find(m.tree, (n) => n.props?.testID === "suspended-until");
  ok(H.textOf(until) === "until 20 Dec 2026, 3:00 pm (Karachi time)", "until in Karachi time", H.textOf(until));
  ok(/misusing discount codes/.test(H.textOf(m.tree)), "the reason in plain words");
  ok(/codes, rewards and Surprise Box pickups are paused/.test(H.textOf(m.tree)), "what is paused, and that nothing is deleted");
  const input = H.find(m.tree, (n) => n.props?.testID === "appeal-input");
  ok(!!input, "an appeal box");
  input.props.onChangeText("short");
  m.rerender();
  await H.find(m.tree, (n) => n.props?.testID === "appeal-send").props.onPress();
  m.rerender();
  ok(/at least 10 characters/.test(H.textOf(m.tree)) && !calls.some((c) => c[0] === "post"), "under 10 characters: refused, nothing sent");
  H.find(m.tree, (n) => n.props?.testID === "appeal-input").props.onChangeText("it was my sister, sorry about that");
  m.rerender();
  await H.find(m.tree, (n) => n.props?.testID === "appeal-send").props.onPress();
  await H.tick(); m.rerender();
  ok(calls.some((c) => c[0] === "post" && c[1] === "/account/appeal" && c[2].text === "it was my sister, sorry about that"), "the appeal is sent");
  ok(/your appeal is waiting for review/.test(H.textOf(m.tree)) && !H.find(m.tree, (n) => n.props?.testID === "appeal-input"), "…then 'waiting', no second box");
  H.byLabel(m.tree, "sign out").props.onPress();
  ok(loggedOut === 1, "sign out");
  H.byLabel(m.tree, "privacy policy").props.onPress();
  ok(nav.to.includes("LegalPrivacy"), "the privacy policy opens");
  H.byLabel(m.tree, "delete account").props.onPress();
  m.rerender();
  ok(!!H.find(m.tree, (n) => n.props?.testID === "delete-box"), "delete: asks to type the phrase");
  await H.find(m.tree, (n) => n.props?.testID === "delete-confirm").props.onPress();
  m.rerender();
  ok(!calls.some((c) => c[0] === "delete") && /delete my account/.test(H.textOf(m.tree)), "…without the phrase: not deleted");
  H.find(m.tree, (n) => n.props?.testID === "delete-phrase").props.onChangeText("Delete My Account");
  m.rerender();
  await H.find(m.tree, (n) => n.props?.testID === "delete-confirm").props.onPress();
  ok(calls.some((c) => c[0] === "delete" && c[1] === "/auth/delete-account"), "…with it: DELETE /auth/delete-account (allowed while suspended)");
  ok(alerts.some((a) => a.title === "account deleted"), "…then 'account deleted' and sign out");
  m.unmount();

  replies["get /account/suspension"] = timed({ until: null, untilText: null, permanent: true, appeal: { status: "kept", reply: "the codes went to 40 people." }, canAppeal: false });
  m = show(); await H.tick(); m.rerender();
  ok(H.textOf(H.find(m.tree, (n) => n.props?.testID === "suspended-until")) === "permanently", "permanently");
  ok(!/opens again on its own/.test(H.textOf(m.tree)), "…no 'opens again' line");
  ok(/the codes went to 40 people\./.test(H.textOf(m.tree)) && !H.find(m.tree, (n) => n.props?.testID === "appeal-input"), "a kept appeal: the reply, no new appeal box");
  m.unmount();

  S.setSuspension(timed());
  replies["get /account/suspension"] = { suspended: false };
  m = show(); await H.tick();
  ok(S.getSuspension() === null, "ended: the suspension is cleared (the app opens again)");
  m.unmount();

  console.log("── the root navigator");
  const stub = (name) => { const C = () => null; C.displayName = name; return C; };
  let current = null;
  const navMocks = {
    react: React,
    "@react-navigation/native-stack": { createNativeStackNavigator: () => ({ Navigator: (p) => React.createElement("Navigator", p, p.children), Screen: "Screen" }) },
    "/ui/ErrorBoundary": { screenBoundary: () => null },
    "/context/AuthContext": { AuthContext: Auth },
    "/lib/suspension": { useSuspension: () => current },
  };
  for (const n of ["screens/Splash", "screens/SignIn", "screens/SignupScreen", "navigation/DrawerNavigator", "screens/ForgotPassword", "screens/VerifyOTPScreen", "screens/SignupVerifyScreen", "screens/ResetPasswordScreen", "navigation/ResumeNavigator", "screens/Guidelines", "components/Terms", "components/Privacy", "screens/OrganizerAccount", "screens/SuspendedScreen"]) navMocks["/" + n] = { __esModule: true, default: stub(n) };
  const Nav = H.loader(navMocks)(path.join(H.SRC, "navigation", "AuthNavigator.js")).default;
  const screens = (value) => H.findAll(mount(React.createElement(Auth.Provider, { value }, React.createElement(Nav))).tree, (n) => n.type === "Screen").map((n) => n.props.name);
  current = { suspended: true, permanent: true };
  const susp = screens({ user: { role: "student" }, isGuest: false });
  ok(susp.includes("Suspended") && !susp.includes("Drawer"), "a suspended student: the Suspended screen as the root, no app", susp.join(","));
  ok(susp.includes("LegalPrivacy") && susp.includes("Login"), "…privacy and the auth screens stay registered");
  const guest = screens({ user: null, isGuest: true });
  ok(guest.includes("Drawer") && !guest.includes("Suspended"), "a guest: never the suspended screen");
  current = null;
  const student = screens({ user: { role: "student" }, isGuest: false });
  ok(student.includes("Drawer") && !student.includes("Suspended"), "not suspended: the Drawer as before");

  console.log("── wiring (source)");
  const apiSrc = H.read("app/src/api/api.js");
  ok(/installSuspensionGuard\(axios, api\)/.test(apiSrc), "api.js: axios and the api instance send the header");
  ok(/guardAxios\(api\)/.test(H.read("app/src/api/brandApi.js")), "brandApi.js: its instance too");
  const signIn = H.read("app/src/screens/SignIn.js");
  const iSet = signIn.indexOf("if (res.data.suspension) setSuspension(res.data.suspension);");
  ok(iSet > 0 && iSet < signIn.indexOf("await enterAccount(auth, token, user)"), "login: a suspension from the server is kept before entering the app");
  ok(/status === 403 && \(data\.code === "ACCOUNT_SUSPENDED" \|\| data\.code === "ACCOUNT_BANNED"\)/.test(signIn), "…the old 403 alert stays (a server without the screen)");
  ok(/if \(res\.data\.suspension\) setSuspension\(res\.data\.suspension\)/.test(H.read("app/src/screens/SignupVerifyScreen.js")), "verify-otp: the same");
  const auth = H.read("app/src/context/AuthContext.js");
  ok(/if \(r\?\.data\?\.suspension\) setSuspension\(r\.data\.suspension\);\s*else clearSuspension\(\);/.test(auth), "/me: sets or clears it");
  ok(/clearFlags\(\);\s*clearSuspension\(\);/.test(auth), "sign-out / guest: cleared");
})().then(done);
