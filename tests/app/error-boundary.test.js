// fix/app-batch1: app/src/ui/ErrorBoundary.js and where it is used.
// A render error shows "something went wrong" with "try again" (remounts) and "go home" instead of a white screen;
// the root of the app and every screen of every navigator (screenLayout) are inside one.
//   node tests/app/error-boundary.test.js
const path = require("path");
const fs = require("fs");
const H = require("./harness");
const { APP } = require("../paths");
const reqApp = require("module").createRequire(path.join(APP, "package.json"));
const { ok, done } = H.counter();
global.__DEV__ = false;

(async () => {
  const React = reqApp("react"); // the real React: the boundary is a class component
  const { rn } = H.makeRN();
  const navigated = [];
  const load = H.loader({
    react: React,
    "react-native": rn,
    "../navigation/navigationRef": { navigationRef: { isReady: () => true } },
    "../navigation/routes": { navigateAnywhere: (ref, name, params) => { navigated.push([name, params]); return true; } },
  });
  const mod = load(path.join(H.SRC, "ui/ErrorBoundary.js"));
  const EB = mod.default;
  const texts = (n, out = []) => { if (n == null || n === false) return out; if (typeof n === "string") { out.push(n); return out; } if (Array.isArray(n)) { n.forEach((x) => texts(x, out)); return out; } texts(n.props?.children, out); return out; };
  const find = (n, pred, out = []) => { if (n == null || typeof n !== "object") return out; if (Array.isArray(n)) { n.forEach((x) => find(x, pred, out)); return out; } if (pred(n)) out.push(n); find(n.props?.children, pred, out); return out; };
  const make = (props) => {
    const inst = new EB(props);
    inst.setState = (u) => { inst.state = { ...inst.state, ...(typeof u === "function" ? u(inst.state) : u) }; };
    return inst;
  };

  // no error: the children, keyed by the attempt
  let inst = make({ scope: "Feed", children: "the screen" });
  let out = inst.render();
  ok(out.props.children === "the screen" && String(out.key) === "0", "no error: the screen itself");

  // an error: the fallback
  const err = new Error("boom");
  ok(JSON.stringify(EB.getDerivedStateFromError(err)) === JSON.stringify({ error: {} }) && EB.getDerivedStateFromError(err).error === err, "getDerivedStateFromError keeps the error");
  const logged = [];
  const realErr = console.error; console.error = (...a) => logged.push(a.join(" "));
  inst.componentDidCatch(err, { componentStack: "\n  in Feed" });
  console.error = realErr;
  ok(logged.length === 1 && /^\[error-boundary\] Feed: boom/.test(logged[0]), "the error is logged with its screen", logged[0]);
  inst.state = { ...inst.state, error: err };
  out = inst.render();
  const t = texts(out).join(" ");
  ok(/something went wrong/.test(t) && /try again/.test(t) && /go home/.test(t) && out.props.accessibilityRole === "alert", "the fallback: 'something went wrong', try again, go home", t);
  const btn = (label) => find(out, (n) => n.props?.accessibilityLabel === label)[0];
  ok(btn("try again") && btn("go home"), "both are buttons with labels");

  // try again: remounts (new key), the error gone
  btn("try again").props.onPress();
  out = inst.render();
  ok(inst.state.error === null && String(out.key) === "1" && out.props.children === "the screen", "try again: the screen again, remounted (key 1)");

  // go home (a screen's boundary): Home, then the screen behind is reset too
  inst.state = { ...inst.state, error: err };
  inst.render();
  find(inst.render(), (n) => n.props?.accessibilityLabel === "go home")[0].props.onPress();
  ok(JSON.stringify(navigated) === JSON.stringify([["Home", {}]]) && inst.state.error === null, "go home: opens Home and clears the error", JSON.stringify(navigated));

  // go home (the root): its own handler, no navigation
  navigated.length = 0;
  let homed = 0;
  const root = make({ scope: "root", onHome: () => { homed++; }, children: "app" });
  root.state = { ...root.state, error: err };
  find(root.render(), (n) => n.props?.accessibilityLabel === "go home")[0].props.onPress();
  ok(homed === 1 && navigated.length === 0 && root.state.error === null && String(root.render().key) === "1", "root: 'go home' remounts the app (its handler), no navigation");

  // screenBoundary: a navigator's screenLayout
  const el = mod.screenBoundary({ children: "s", route: { name: "Events" } });
  ok(el.type === EB && el.props.scope === "Events" && el.props.children === "s", "screenBoundary wraps a screen in a boundary named after it");

  // where it is used
  const read = (f) => fs.readFileSync(path.join(APP, f), "utf8");
  const navs = ["app/src/navigation/AuthNavigator.js", "app/src/navigation/DrawerNavigator.js", "app/src/navigation/HomeStack.js", "app/src/navigation/ProfileStack.js", "app/src/navigation/ResumeNavigator.js", "app/src/navigation/TabNavigator.js", "app/src/screens/Social/Social.js"];
  const missing = [];
  let count = 0;
  for (const f of navs) {
    const s = read(f);
    const all = s.match(/<\w+\.Navigator\b/g) || [];
    const wrapped = s.match(/<\w+\.Navigator screenLayout=\{(screenBoundary|campusScreen)\}/g) || []; // campusScreen (feat/university-rules) wraps screenBoundary
    count += wrapped.length;
    if (!all.length || all.length !== wrapped.length) missing.push(`${f} ${wrapped.length}/${all.length}`);
  }
  ok(missing.length === 0 && count === 10, `every navigator wraps its screens (${count})`, missing.join(", "));
  const app = read("App.js");
  ok(/<ErrorBoundary scope="root" onHome=\{\(\) => \{\}\}>\s*<QueryClientProvider/.test(app) && /<\/QueryClientProvider>\s*<\/ErrorBoundary>/.test(app), "App.js: the whole app is inside the root boundary");
  done();
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
