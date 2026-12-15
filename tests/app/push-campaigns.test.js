// Push targeting phase 2 (flag pushTargeting), the app side:
//   notification settings: "what tdc sends you" with the switches the server sends (deals near you, your campus,
//   events, rewards, tdc news), only with the flag on here AND the switches from the server; a switch saves
//   { key: value }; the "what you get" count stays the same; plain lowercase words, no em dash
//   flag off, or the server sends none: the screen as before (tests/app/push-campaigns-flag-off.test.js has the golden)
//   cross-repo: every screen a campaign may open (server services/push/campaigns.js DEEP_LINKS) is a real screen here
//   (navigation/routes.js pathTo), and the params it sends are the ones the screen reads
//   node tests/app/push-campaigns.test.js   (TDC_SERVER_DIR: the server repo)
const fs = require("fs");
const path = require("path");
const H = require("./harness");
const { SERVER } = require("../paths");
const { ok, done } = H.counter();
global.__DEV__ = false;

const all = (t, pred, out = []) => { if (t == null || typeof t !== "object") return out; if (Array.isArray(t)) { t.forEach((x) => all(x, pred, out)); return out; } if (pred(t)) out.push(t); all(t.props?.children, pred, out); return out; };

async function screenWith(serverPrefs, flagsOn = []) {
  const { React, mount } = H.makeReact();
  const { rn } = H.makeRN({ Linking: { openSettings() {} }, Pressable: "Pressable", Switch: "Switch" });
  const saved = [];
  let prefs = { ...serverPrefs };
  const engagementApi = { getNotificationPrefs: async () => ({ ...prefs }), updateNotificationPrefs: async (p) => { saved.push(p); prefs = { ...prefs, ...p }; return prefs; } };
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
    "../../push/PushPermissionRow": { __esModule: true, default: () => null },
  });
  const mod = load(path.join(H.SRC, "engagement/screens/NotificationSettingsScreen.js"));
  const s = mount(React.createElement(mod.default));
  await H.tick(30); s.rerender();
  const switches = () => all(s.tree, (n) => n.type === "Switch").map((n) => [n.props.accessibilityLabel, n.props.value, n]);
  return { s, saved, switches, mod };
}
const base = { streaks: true, dailyDrop: true, deals: true, jobsScholarships: true, social: true, posts: true, confessions: true, skillshare: true, osPermission: "granted" };
const cats = { dealsNearMe: true, myCampus: false, events: true, rewards: true, tdcNews: true };

(async () => {
  console.log("── settings: what tdc sends you");
  let r = await screenWith({ ...base, ...cats }, ["pushTargeting"]);
  let text = H.textOf(r.s.tree);
  const labels = r.switches().map((x) => x[0]);
  ok(text.includes("what tdc sends you"), "flag on + the server's switches: the section shows");
  ok(["deals near you", "your campus", "events", "rewards", "tdc news"].every((l) => labels.includes(`${l} notifications`)), "…with its 5 switches", labels.join(","));
  ok(labels.length === 13 && labels.indexOf("deals near you notifications") > labels.indexOf("skillshare notifications"), "…after the 8 'what you get' switches", labels.length);
  ok(r.switches().find((x) => x[0] === "your campus notifications")[1] === false && r.switches().find((x) => x[0] === "events notifications")[1] === true, "…each as the server says (your campus off, events on)");
  ok(text.includes("8/8"), "the 'what you get' count is unchanged (8/8)", text.slice(0, 40));
  r.switches().find((x) => x[0] === "tdc news notifications")[2].props.onValueChange(false);
  await H.tick(10); r.s.rerender();
  ok(JSON.stringify(r.saved) === JSON.stringify([{ tdcNews: false }]), "turning tdc news off saves { tdcNews: false }", JSON.stringify(r.saved));
  ok(r.switches().find((x) => x[0] === "tdc news notifications")[1] === false, "…and shows it off");

  r = await screenWith({ ...base, dealsNearMe: true, events: false }, ["pushTargeting"]);
  ok(r.switches().length === 10 && r.switches().some((x) => x[0] === "events notifications" && x[1] === false), "only the switches the server sends (2)", r.switches().length);

  r = await screenWith({ ...base, ...cats }, []);
  ok(!H.textOf(r.s.tree).includes("what tdc sends you") && r.switches().length === 8, "flag off: no section even when the server sends the switches");
  r = await screenWith(base, ["pushTargeting"]);
  ok(!H.textOf(r.s.tree).includes("what tdc sends you") && r.switches().length === 8, "flag on, the server sends none (an older server, or the student isn't in the pilot): no section");

  const rows = r.mod.TDC_ROWS;
  ok(rows.map((x) => x.key).join() === "dealsNearMe,myCampus,events,rewards,tdcNews", "the five keys are the server's categories");
  ok(rows.every((x) => x.label === x.label.toLowerCase() && x.sub === x.sub.toLowerCase() && !/[—–]/.test(x.label + x.sub)), "plain lowercase words, no dashes");

  console.log("── cross-repo: the screens a campaign may open");
  const file = path.join(SERVER, "services", "push", "campaigns.js");
  if (!fs.existsSync(file)) {
    console.log(`SKIP  the server's deep-link list: ${file} not found (set TDC_SERVER_DIR to a server with push campaigns)`);
  } else {
    const { DEEP_LINKS } = require(file);
    const routes = H.loader({})(path.join(H.SRC, "navigation", "routes.js"));
    const missing = DEEP_LINKS.filter((d) => !routes.pathTo(d.route, {}));
    ok(DEEP_LINKS.length >= 10 && missing.length === 0, `every one of the server's ${DEEP_LINKS.length} screens exists in the app's navigation`, missing.map((d) => d.route).join(","));
    // the params the server sends are the ones the screens read
    const reads = { Events: ["openEventId"], Rewards: ["rewardId"], Career: ["openJobId"], OfferScreen: ["brand"] };
    const wrong = DEEP_LINKS.filter((d) => d.param).filter((d) => {
      const sent = Object.keys(d.params("64aaaaaaaaaaaaaaaaaaaaaa"));
      return !(reads[d.route] || []).every((k) => sent.includes(k));
    });
    ok(wrong.length === 0 && DEEP_LINKS.filter((d) => d.param).every((d) => reads[d.route]), "the ids go in the params the screens read (openEventId, rewardId, openJobId, brand)", wrong.map((d) => d.route).join(","));
    ok(/openEventId/.test(H.read("app/src/engagement/hooks/useOpenFromParams.js")) && /params\?\.rewardId/.test(H.read("app/src/engagement/screens/RewardsScreen.js")) && /openJobId/.test(H.read("app/src/components/Career.js")), "…and those screens do read them");
    const brandLink = DEEP_LINKS.find((d) => d.route === "OfferScreen");
    const offerSrc = H.read("app/src/screens/OfferScreen.js");
    ok(brandLink && brandLink.param === "brandId" && JSON.stringify(brandLink.params("64aaaaaaaaaaaaaaaaaaaaaa")) === JSON.stringify({ brand: { _id: "64aaaaaaaaaaaaaaaaaaaaaa" } }), "one brand: OfferScreen gets { brand: { _id } }");
    ok(/const \{ brand: initialBrand \} = route\.params/.test(offerSrc) && /initialBrand\?\._id/.test(offerSrc) && /useState\(!initialBrand\?\.name\)/.test(offerSrc), "…which OfferScreen reads (route.params.brand), loading the brand from its _id when only the id comes");
  }
  done();
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
