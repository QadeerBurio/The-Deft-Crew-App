// fix/camera-permission (store build 1.3.5): the expo-camera config plugin + NSCameraUsageDescription in plain words,
// and every QR scanner explains a denied camera and offers "Open Settings" (the phone won't ask again), then checks
// again when the student comes back from Settings.
//   node tests/app/camera-permission.test.js
const fs = require("fs");
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();

const CAM = "tdc uses the camera to scan a brand's QR at the counter."; // the scanner's on-screen reason
// fix/health-app (#2, ships in 1.3.5): the system prompt covers every camera use (QR scans and chat photos)
const SYSTEM = "tdc uses the camera to scan QR codes at brands and to take photos you send in chats.";
// the Privacy Center says the same as gettdc.pk/privacy (the portal's PrivacyPolicy.test.js checks its copy)
const PRIVACY_CAMERA = "the camera, only when you use it: to scan a brand's QR code at the counter and to take photos you send in chats.";
ok(H.read("app/src/components/Privacy.js").includes(PRIVACY_CAMERA), "the Privacy Center lists the camera: QR scans and chat photos (the website's words)");

(async () => {
  console.log("── native config (app.json)");
  const appJson = JSON.parse(fs.readFileSync(path.join(H.APP, "app.json"), "utf8")).expo;
  const plugin = (appJson.plugins || []).find((p) => (Array.isArray(p) ? p[0] : p) === "expo-camera");
  ok(Array.isArray(plugin), "expo-camera is in the config plugins");
  ok(plugin?.[1]?.cameraPermission === SYSTEM, "…with the camera text in plain words (QR scans and chat photos)", plugin?.[1]?.cameraPermission);
  ok(!("microphonePermission" in (plugin?.[1] || {})), "…and no microphone text of its own (the chat voice-message text stays)");
  ok(appJson.ios.infoPlist.NSCameraUsageDescription === SYSTEM, "iOS NSCameraUsageDescription says why: every use (QR scans, chat photos)", appJson.ios.infoPlist.NSCameraUsageDescription);
  ok(appJson.ios.infoPlist.NSMicrophoneUsageDescription === "TDC uses the microphone to record and send voice messages in chats.", "the microphone text is unchanged");
  ok(fs.existsSync(path.join(H.APP, "node_modules", "expo-camera", "app.plugin.js")), "the installed expo-camera ships the config plugin");
  const pkg = JSON.parse(fs.readFileSync(path.join(H.APP, "package.json"), "utf8"));
  ok(!!pkg.dependencies["expo-camera"], "expo-camera is a dependency (no new native module)");

  console.log("── the camera-access block");
  const { React, mount } = H.makeReact();
  let appStateListener = null;
  const settingsOpened = [];
  const { rn } = H.makeRN({
    Linking: { openSettings: () => { settingsOpened.push(1); return Promise.resolve(); } },
    AppState: { currentState: "active", addEventListener: (ev, fn) => { appStateListener = fn; return { remove() { appStateListener = null; } }; } },
  });
  const load = H.loader({
    react: React, "react-native": rn,
    "@expo/vector-icons": { Ionicons: "Ionicons" },
    "/ui/LoadingRing": { __esModule: true, default: "LoadingRing" },
  });
  const mod = load(path.join(H.SRC, "components", "CameraAccess.js"));
  const CameraAccess = mod.default;
  const st = mod.cameraAccessState;
  ok(st(null) === "checking", "no answer yet → checking");
  ok(st({ granted: true, status: "granted", canAskAgain: true }) === "granted", "granted → the scanner shows");
  ok(st({ granted: false, status: "undetermined", canAskAgain: true }) === "ask", "never asked → ask");
  ok(st({ granted: false, status: "denied", canAskAgain: true }) === "ask", "denied once (Android asks again) → ask");
  ok(st({ granted: false, status: "denied", canAskAgain: false }) === "blocked", "denied for good / off in Settings → blocked");
  ok(mod.COUNTER_QR_REASON === CAM && /scan QR codes at brands/.test(SYSTEM), "the scanner's on-screen reason is covered by the system prompt (QR codes at brands)");

  let allowed = 0, rechecked = 0;
  const props = (permission) => ({ permission, onAllow: () => { allowed++; }, onRecheck: () => { rechecked++; } });
  let m = mount(React.createElement(CameraAccess, props({ granted: false, status: "undetermined", canAskAgain: true })));
  ok(H.textOf(m.tree).includes(CAM), "ask: explains why tdc needs the camera", H.textOf(m.tree));
  const allowBtn = H.byLabel(m.tree, "Allow camera access");
  ok(!!allowBtn && H.textOf(allowBtn) === "Allow camera access", "ask: an \"Allow camera access\" button");
  allowBtn?.props.onPress();
  ok(allowed === 1 && settingsOpened.length === 0, "…which asks the phone (not Settings)");
  m.unmount();

  m = mount(React.createElement(CameraAccess, props({ granted: false, status: "denied", canAskAgain: false })));
  const text = H.textOf(m.tree);
  ok(/Camera access is off/.test(text) && text.includes(CAM) && /Settings/.test(text), "blocked: says the camera is off, why tdc needs it, and where to turn it on", text);
  const settingsBtn = H.byLabel(m.tree, "Open Settings to turn on the camera");
  ok(!!settingsBtn && H.textOf(settingsBtn) === "Open Settings", "blocked: an \"Open Settings\" button");
  settingsBtn?.props.onPress();
  ok(settingsOpened.length === 1 && allowed === 1, "…which opens the phone's Settings for tdc");
  ok(typeof appStateListener === "function", "blocked: listens for the app coming back");
  appStateListener("background"); appStateListener("active");
  ok(rechecked === 1, "back from Settings → the permission is read again (the scanner opens without leaving the screen)");
  appStateListener("active");
  ok(rechecked === 1, "…only on a real return, not on every active event");
  m.unmount();
  ok(appStateListener === null, "the listener is removed when the scanner closes");

  m = mount(React.createElement(CameraAccess, props({ granted: true, status: "granted", canAskAgain: true })));
  ok(m.tree == null && appStateListener === null, "granted: renders nothing and doesn't listen");
  m.unmount();
  m = mount(React.createElement(CameraAccess, { ...props(null), reason: mod.EVENT_QR_REASON }));
  ok(/Checking camera access/.test(H.textOf(m.tree)), "checking: a short wait message");
  m.unmount();
  const src = fs.readFileSync(path.join(H.SRC, "components", "CameraAccess.js"), "utf8");
  ok(/minHeight: 48/.test(src), "the button is at least 44 pt tall");

  console.log("── every scanner uses it");
  const rewards = fs.readFileSync(path.join(H.SRC, "engagement", "screens", "RewardsScreen.js"), "utf8");
  ok(/const \[cameraPermission, requestCameraPermission, recheckCameraPermission\] = useCameraPermissions\(\);/.test(rewards), "RewardsScreen keeps the hook's re-check function");
  const uses = rewards.match(/<CameraAccess permission=\{cameraPermission\} onAllow=\{requestCameraPermission\} onRecheck=\{recheckCameraPermission\} reason=\{(EVENT|COUNTER)_QR_REASON\} \/>/g) || [];
  ok(uses.length === 3 && uses.filter((u) => /COUNTER/.test(u)).length === 1, "RewardsScreen: both event-QR scanners and the counter scanner (3)", uses.length);
  ok(!/>Allow camera access</.test(rewards), "RewardsScreen: no bare \"Allow camera access\" button left (it did nothing once denied for good)");
  const discounts = fs.readFileSync(path.join(H.SRC, "screens", "MyDiscountScreen.js"), "utf8");
  ok(/<CameraAccess permission=\{cameraPermission\} onAllow=\{askCameraAgain\} onRecheck=\{recheckCamera\} reason=\{COUNTER_QR_REASON\} dark \/>/.test(discounts), "MyDiscountScreen: the offer scanner uses it (dark)");
  ok(/Camera\.getCameraPermissionsAsync\(\)/.test(discounts) && /setCameraPermission\(answer\)/.test(discounts), "MyDiscountScreen: keeps the full answer (canAskAgain) and re-reads it");
  ok(!/camera access is off<\/Text>/.test(discounts), "MyDiscountScreen: the old \"close\"-only view is gone");

  done();
})().catch((e) => { console.error("FATAL", e); process.exit(2); });
