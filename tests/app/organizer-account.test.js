// Event Creator (Phase 1): an Events (organizer) account in the student app. Signing in shows one clear screen
// ("Your Events account works on the web portal", open the portal, log out): no token is kept and no student screen
// opens; a saved organizer session (should one exist) gets only that screen as the root.
//   node tests/app/organizer-account.test.js
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();

const tokens = { color: new Proxy({}, { get: () => "#111" }), font: new Proxy({}, { get: () => "f" }), MAX_FONT_SCALE: 1.3 };

(async () => {
  console.log("── the screen");
  const { React, mount } = H.makeReact();
  const opened = [];
  const { rn } = H.makeRN({ Linking: { openURL: async (u) => { opened.push(u); } } });
  const Auth = React.createContext(null);
  const load = H.loader({
    react: React, "react-native": rn, "react-native-safe-area-context": { SafeAreaView: "SafeAreaView" },
    "@expo/vector-icons": { Ionicons: "Ionicons" }, "../context/AuthContext": { AuthContext: Auth }, "../theme/tokens": tokens,
  });
  const S = load(path.join(H.SRC, "screens", "OrganizerAccount.js"));
  ok(S.EVENTS_PORTAL_URL === "https://gettdc.pk/event-creator", "the portal link is gettdc.pk/event-creator");
  const nav = { back: 0, to: [], canGoBack: () => true, goBack() { this.back++; }, navigate(n) { this.to.push(n); } };
  const m = mount(React.createElement(Auth.Provider, { value: { user: null, logout: async () => {} } }, React.createElement(S.default, { navigation: nav })));
  const title = H.find(m.tree, (n) => n.props?.accessibilityRole === "header");
  ok(H.textOf(title) === "Your Events account works on the web portal", "the message, as a heading", H.textOf(title));
  const open = H.byLabel(m.tree, "open the events portal");
  ok(!!open && open.props.accessibilityRole === "button", "an 'open the events portal' button");
  open.props.onPress();
  await H.tick();
  ok(opened.length === 1 && opened[0] === "https://gettdc.pk/event-creator", "…it opens https://gettdc.pk/event-creator", JSON.stringify(opened));
  const out = H.byLabel(m.tree, "log out");
  ok(!!out && out.props.accessibilityRole === "button", "a 'log out' button");
  await out.props.onPress();
  ok(nav.back === 1, "…with no saved session: back to the sign-in screen it came from");
  const noBack = { to: [], canGoBack: () => false, goBack() { throw new Error("no"); }, navigate(n) { this.to.push(n); } };
  const m0 = mount(React.createElement(Auth.Provider, { value: { user: null } }, React.createElement(S.default, { navigation: noBack })));
  await H.byLabel(m0.tree, "log out").props.onPress();
  ok(noBack.to[0] === "Login", "…nothing to go back to: the sign-in screen");
  let loggedOut = 0;
  const m2 = mount(React.createElement(Auth.Provider, { value: { user: { role: "organizer" }, logout: async () => { loggedOut++; } } }, React.createElement(S.default, { navigation: nav })));
  await H.byLabel(m2.tree, "log out").props.onPress();
  ok(loggedOut === 1, "…with a saved organizer session: the session is cleared");
  const rejecting = mount(React.createElement(Auth.Provider, { value: { user: { role: "organizer" }, logout: async () => { throw new Error("storage"); } } }, React.createElement(S.default, { navigation: nav })));
  let crashed = false;
  try { await H.byLabel(rejecting.tree, "log out").props.onPress(); } catch (_) { crashed = true; }
  ok(!crashed, "…a failing logout doesn't crash the screen");
  const failingLink = H.makeRN({ Linking: { openURL: () => Promise.reject(new Error("no browser")) } });
  const S2 = H.loader({ react: React, "react-native": failingLink.rn, "react-native-safe-area-context": { SafeAreaView: "SafeAreaView" }, "@expo/vector-icons": { Ionicons: "Ionicons" }, "../context/AuthContext": { AuthContext: Auth }, "../theme/tokens": tokens })(path.join(H.SRC, "screens", "OrganizerAccount.js"));
  const m3 = mount(React.createElement(Auth.Provider, { value: {} }, React.createElement(S2.default, { navigation: nav })));
  let threw = false;
  try { H.byLabel(m3.tree, "open the events portal").props.onPress(); await H.tick(); } catch (_) { threw = true; }
  ok(!threw, "…no browser available: no crash");

  console.log("── the root navigator");
  const stub = (name) => { const C = () => null; C.displayName = name; return C; };
  const navMocks = {
    react: React,
    "@react-navigation/native-stack": { createNativeStackNavigator: () => ({ Navigator: (p) => React.createElement("Navigator", p, p.children), Screen: "Screen" }) },
    "/ui/ErrorBoundary": { screenBoundary: () => null },
    "/context/AuthContext": { AuthContext: Auth },
    "/lib/suspension": { useSuspension: () => null }, // feat/account-suspension: nobody suspended here
  };
  for (const n of ["screens/Splash", "screens/SignIn", "screens/SignupScreen", "navigation/DrawerNavigator", "screens/ForgotPassword", "screens/VerifyOTPScreen", "screens/SignupVerifyScreen", "screens/ResetPasswordScreen", "navigation/ResumeNavigator", "screens/Guidelines", "components/Terms", "components/Privacy", "screens/OrganizerAccount", "screens/SuspendedScreen"]) navMocks["/" + n] = { __esModule: true, default: stub(n) };
  const Nav = H.loader(navMocks)(path.join(H.SRC, "navigation", "AuthNavigator.js")).default;
  const screens = (value) => H.findAll(mount(React.createElement(Auth.Provider, { value }, React.createElement(Nav))).tree, (n) => n.type === "Screen").map((n) => n.props.name);
  const org = screens({ user: { role: "organizer" }, isGuest: false });
  ok(org.includes("OrganizerHome") && !org.includes("Drawer") && !org.includes("Splash"), "a saved organizer session: the organizer screen as the root, no student Drawer", org.join(","));
  const student = screens({ user: { role: "student" }, isGuest: false });
  ok(student.includes("Drawer") && !student.includes("OrganizerHome"), "a student: the Drawer as before");
  const nobody = screens({ user: null, isGuest: false });
  ok(nobody.includes("Splash") && !nobody.includes("Drawer"), "nobody: the Splash as before");
  ok(student.includes("OrganizerAccount") && nobody.includes("OrganizerAccount"), "the organizer screen is registered for sign-in to open");

  console.log("── sign in (source)");
  const signIn = H.read("app/src/screens/SignIn.js");
  const iOrg = signIn.indexOf('if (user.role === "organizer") {');
  const iDeny = signIn.indexOf('if (user.role && user.role !== "student")');
  const iAuth = signIn.indexOf('api.defaults.headers.common["Authorization"]');
  const iEnter = signIn.indexOf("await enterAccount(auth, token, user)");
  ok(iOrg > 0 && iOrg < iDeny && iDeny < iAuth && iAuth < iEnter, "an organizer is sent to the screen before any token is set or saved");
  ok(/if \(user\.role === "organizer"\) \{\s*navigation\.navigate\("OrganizerAccount"\);\s*return;/.test(signIn), "…navigate to OrganizerAccount, then return (not signed in)");
  ok(/showNotification\("Access denied", "This app is for student accounts only\."\)/.test(signIn), "other non-student accounts: unchanged");
})().then(done);
