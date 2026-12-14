// Push campaigns (pushTargeting phase 2), flag off = unchanged: the notification settings screen and the
// notification-prefs calls. The golden file (push-campaigns-flag-off.golden.json) was recorded on clean main (6248e67),
// before any campaign code.
//   scenarios: what the screen shows (text, switch labels and values) for the prefs the server sends today, with and
//   without the new category keys, with pushTargeting off and with it on but no category keys from the server;
//   toggling a switch (what is saved); engagementApi get/update notification-prefs (url, body)
//   node tests/app/push-campaigns-flag-off.test.js            compare with the golden file
//   node tests/app/push-campaigns-flag-off.test.js --record   (only on clean main, or when a change is intended)
const fs = require("fs");
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();
global.__DEV__ = false;
const GOLDEN = path.join(__dirname, "push-campaigns-flag-off.golden.json");

const all = (t, pred, out = []) => { if (t == null || typeof t !== "object") return out; if (Array.isArray(t)) { t.forEach((x) => all(x, pred, out)); return out; } if (pred(t)) out.push(t); all(t.props?.children, pred, out); return out; };

async function screenWith(serverPrefs, flagsOn = []) {
  const { React, mount } = H.makeReact();
  const { rn } = H.makeRN({ Linking: { openSettings() {} }, Pressable: "Pressable", Switch: "Switch" });
  const calls = [];
  let prefs = { ...serverPrefs };
  const engagementApi = { getNotificationPrefs: async () => { calls.push("get"); return { ...prefs }; }, updateNotificationPrefs: async (p) => { calls.push(["put", p]); prefs = { ...prefs, ...p }; return prefs; } };
  const useFlag = (n) => flagsOn.includes(n);
  const load = H.loader({
    react: React, "react-native": rn,
    "react-native-safe-area-context": { SafeAreaView: "SafeAreaView" },
    "@expo/vector-icons": { Ionicons: "Icon", MaterialCommunityIcons: "Icon" },
    "../../ui/FlatGradient": { LinearGradient: "LinearGradient" },
    "@react-navigation/native": { useNavigation: () => ({ goBack() {} }) },
    "../components/Dot": "Dot",
    "../api/engagementApi": { __esModule: true, default: engagementApi },
    "../../api/api": { __esModule: true, default: {} },
    "../../utils/pushNotifications": { registerForPushNotificationsAsync: async () => null, savePushTokenToServer: async () => ({}) },
    "../../ui": { ScreenHeader: "ScreenHeader", Skeleton: "Skeleton" },
    "../../utils/plainError": { plainError: (e) => String(e) },
    "../../hooks/useFlag": { __esModule: true, default: useFlag },
    "/app/src/hooks/useFlag": { __esModule: true, default: useFlag },
    "../../push/PushPermissionRow": { __esModule: true, default: () => null },
  });
  const Screen = load(path.join(H.SRC, "engagement/screens/NotificationSettingsScreen.js")).default;
  const s = mount(React.createElement(Screen));
  await H.tick(30); s.rerender();
  const switches = () => all(s.tree, (n) => n.type === "Switch").map((n) => [n.props.accessibilityLabel || null, n.props.value]);
  return { s, calls, switches, raw: () => all(s.tree, (n) => n.type === "Switch") };
}
const base = { streaks: true, dailyDrop: true, deals: true, jobsScholarships: true, social: true, posts: true, confessions: true, skillshare: true, osPermission: "granted" };
const cats = { dealsNearMe: true, myCampus: false, events: true, rewards: true, tdcNews: false };

const out = {};
async function view(name, prefs, flagsOn) {
  const r = await screenWith(prefs, flagsOn);
  out[name] = { text: H.textOf(r.s.tree), switches: r.switches(), calls: r.calls };
  return r;
}

(async () => {
  await view("today", base, []);
  await view("today_with_modes", { ...base, messages: true, loyalty: true, mode: "everything", digest: false }, []);
  await view("server_sends_categories_flag_off", { ...base, ...cats }, []);
  await view("flag_on_no_categories_from_server", base, ["pushTargeting"]);
  const r = await screenWith(base, []);
  const deals = r.raw().find((n) => /deals/.test(n.props.accessibilityLabel || ""));
  if (deals) { deals.props.onValueChange(false); await H.tick(10); r.s.rerender(); }
  out.toggle_deals = { found: !!deals, calls: r.calls, switches: r.switches() };

  // the api calls themselves
  const trace = [];
  const api = { get: async (u) => { trace.push(["get", u]); return { data: { ...base } }; }, put: async (u, b) => { trace.push(["put", u, b]); return { data: { ...base, ...b } }; } };
  const load = H.loader({ "/app/src/api/api": { __esModule: true, default: api }, "../../api/api": { __esModule: true, default: api } }, { fallback: () => ({ __esModule: true, default: {} }) });
  const Em = load(path.join(H.SRC, "engagement", "api", "engagementApi.js"));
  const E = Em.default || Em;
  const g = await E.getNotificationPrefs();
  const u = await E.updateNotificationPrefs({ deals: false });
  out.api = { get: g, put: u, trace };

  if (process.argv.includes("--record")) {
    fs.writeFileSync(GOLDEN, JSON.stringify(out, null, 2) + "\n");
    console.log(`recorded ${Object.keys(out).length} scenarios → ${path.basename(GOLDEN)}`);
    return;
  }
  const golden = JSON.parse(fs.readFileSync(GOLDEN, "utf8"));
  ok(JSON.stringify(Object.keys(out)) === JSON.stringify(Object.keys(golden)), "the same scenarios as the golden file", Object.keys(out).join(","));
  for (const k of Object.keys(golden)) {
    const a = JSON.stringify(out[k]); const b = JSON.stringify(golden[k]);
    ok(a === b, `${k}: unchanged`, a === b ? "" : `\n  now:    ${String(a).slice(0, 600)}\n  golden: ${String(b).slice(0, 600)}`);
  }
  done();
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
