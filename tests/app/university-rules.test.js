// feat/university-rules (phase 1): feature groups switched off for a student's campus (server: services/universityRules.js).
//   the registry (app/src/utils/featureGroups.js) is the server's file, byte for byte; useFeatureAccess reads
//   campusOff_<group> from /api/app/flags/me (missing / loading / a guest: available); every navigator's screen layout
//   (campusScreen) shows "this isn't available for your campus yet" for a screen of a switched-off group (a link or a push
//   lands there) and never for settings, profile, privacy, help; the entry points hide: the centre Social button (only
//   when social AND messages are off), Social's inner tabs per group, the Explore tile, Home tools, the Campus
//   SkillsShare tile, the AI button; settings screens moved out of the social stack (still in the main stack: Profile
//   reaches them, old route names still open); every call says the app has the screen (X-TDC-Features: uni-rules).
//   node tests/app/university-rules.test.js
const path = require("path");
const fs = require("fs");
const H = require("./harness");
const { SERVER } = require("../paths");
const { ok, done } = H.counter();
global.__DEV__ = false;

const flagsNow = { value: {} };
const listeners = new Set();
const setFlags = (f) => { flagsNow.value = f; listeners.forEach((fn) => fn(f)); };
const appFlags = {
  flagOn: async (n) => !!flagsNow.value[n],
  knownFlag: (n) => (flagsNow.value ? !!flagsNow.value[n] : null),
  subscribeFlags: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
};

function env(extra = () => ({})) {
  const { React, mount } = H.makeReact();
  const { rn } = H.makeRN();
  const nav = { calls: [], canGoBack: () => true };
  nav.goBack = () => nav.calls.push(["goBack"]); nav.navigate = (...a) => nav.calls.push(["navigate", ...a]);
  const mocks = {
    react: React, "react-native": rn,
    "@expo/vector-icons": { Ionicons: "Icon" },
    "@react-navigation/native": { useNavigation: () => nav },
    "../api/appFlags": appFlags, "../../api/appFlags": appFlags,
    ...extra(React),
  };
  return { React, mount, nav, load: H.loader(mocks) };
}

(async () => {
  console.log("── the registry");
  const appCopy = H.read("app/src/utils/featureGroups.js").replace(/\r\n/g, "\n");
  const serverCopy = path.join(SERVER, "utils", "featureGroups.js");
  if (fs.existsSync(serverCopy)) ok(fs.readFileSync(serverCopy, "utf8").replace(/\r\n/g, "\n") === appCopy, "utils/featureGroups.js is the server's file, byte for byte");
  else ok(true, "(server repo not found: shared-file check skipped)");
  const G = require(path.join(H.APP, "app/src/utils/featureGroups.js"));
  ok(G.GROUP_KEYS.join() === "social,messages,skillshare,ai,discounts,rewards,loyalty,surpriseBox,events,jobs,resume,scholarships,travel,aiTravel,crew,membership,campaigns,points", "18 groups: phases 1, 2 and 3 (travel, AI travel, crew, membership, campaigns, points)");
  ok(G.groupOfRoute("Brands") === "discounts" && G.groupOfRoute("Career") === "jobs" && G.groupOfRoute("ResumeBuilder") === "resume" && G.groupOfRoute("Exchange") === "scholarships" && G.groupOfRoute("Events") === "events" && G.groupOfRoute("SurpriseBoxes") === "surpriseBox" && G.groupOfRoute("Rewards") === "rewards",
    "phase 2 screens map to their group (a link or a push into them shows the friendly screen)");
  ok(G.groupOfRoute("FeedScreen") === "social" && G.groupOfRoute("MessagesScreen") === "messages" && G.groupOfRoute("MatchChat") === "skillshare" && G.groupOfRoute("Social") === null,
    "screens map to their group; the Social tab itself (feed + messages) is decided inside it");
  ok(["SettingsScreen", "YourAccount", "PrivacyAndSafety", "HelpCenter", "BlockedUsers", "ChangePassword", "Terrms", "EditProfileScreen", "Profile"].every((r) => G.groupOfRoute(r) === null), "settings, account, privacy, help, blocked users, password, terms, profile: never blockable");

  console.log("── useFeatureAccess and the screen gate");
  let e = env();
  const hookMod = e.load(path.join(H.SRC, "hooks/useFeatureAccess.js"));
  const useFA = hookMod.default;
  const Probe = ({ g }) => e.React.createElement("Text", null, String(useFA(g)));
  setFlags({});
  let m = e.mount(e.React.createElement(Probe, { g: "social" }));
  await H.tick(5); m.rerender();
  ok(H.textOf(m.tree) === "true", "no campusOff key: available");
  setFlags({ campusOff_social: true }); await H.tick(5); m.rerender();
  ok(H.textOf(m.tree) === "false", "campusOff_social: true → social off");
  setFlags({ campusOff_social: false }); await H.tick(5); m.rerender();
  ok(H.textOf(m.tree) === "true", "…false or missing again → on (it follows flag refreshes)");
  m.unmount();
  ok(hookMod.campusKey("skillshare") === "campusOff_skillshare", "the key the server sends: campusOff_<group>");

  e = env((React) => ({ "../ui/ErrorBoundary": { screenBoundary: ({ children, route }) => React.createElement("Boundary", { scope: route?.name }, children) } }));
  const gate = e.load(path.join(H.SRC, "navigation/campusGate.js"));
  const Off = e.load(path.join(H.SRC, "screens/FeatureOffScreen.js"));
  const screen = (name) => e.mount(gate.campusScreen({ route: { name }, children: e.React.createElement("Text", null, `screen ${name}`) }));
  setFlags({ campusOff_social: true, campusOff_skillshare: true });
  m = screen("FeedScreen"); await H.tick(5); m.rerender();
  ok(!!H.find(m.tree, (n) => n.props?.testID === "feature-off") && H.textOf(m.tree).includes(Off.FEATURE_OFF_TITLE) && !H.textOf(m.tree).includes("screen FeedScreen"), "a social screen (a link or a push into it): \"this isn't available for your campus yet\"");
  ok(m.tree.type === "Boundary" && m.tree.props.scope === "FeedScreen", "still inside the screen's error boundary (campusScreen wraps screenBoundary)");
  m.unmount();
  m = screen("MatchChat"); await H.tick(5); m.rerender();
  ok(!!H.find(m.tree, (n) => n.props?.testID === "feature-off"), "a Skillshare chat too");
  m.unmount();
  for (const name of ["SettingsScreen", "PrivacyAndSafety", "HelpCenter", "Profile", "Events", "Career"]) {
    m = screen(name); await H.tick(5); m.rerender();
    ok(H.textOf(m.tree).includes(`screen ${name}`), `${name}: opens as usual`);
    m.unmount();
  }
  m = screen("MessagesScreen"); await H.tick(5); m.rerender();
  ok(H.textOf(m.tree).includes("screen MessagesScreen"), "messages on (only social and skillshare off): the messages screen opens");
  m.unmount();
  setFlags({});
  m = screen("FeedScreen"); await H.tick(5); m.rerender();
  ok(H.textOf(m.tree).includes("screen FeedScreen"), "no rule: every screen as before");
  m.unmount();
  m = e.mount(e.React.createElement(Off.default));
  const back = H.find(m.tree, (n) => n.props?.testID === "feature-off-back");
  back.props.onPress();
  ok(e.nav.calls.some((c) => c[0] === "goBack") && /everything else in tdc works as usual/.test(H.textOf(m.tree)), "the friendly screen: one line, \"go back\" works");
  m.unmount();

  console.log("── phase 2: every group at once (useCampusGroups)");
  {
    const e2 = env();
    const H2 = e2.load(path.join(H.SRC, "hooks/useFeatureAccess.js"));
    const ProbeAll = () => e2.React.createElement("Text", null, JSON.stringify(H2.useCampusGroups()));
    setFlags({ campusOff_discounts: true, campusOff_jobs: true });
    const mm = e2.mount(e2.React.createElement(ProbeAll)); await H.tick(5); mm.rerender();
    const g = JSON.parse(H.textOf(mm.tree));
    ok(g.discounts === false && g.jobs === false && g.social === true && g.resume === true && Object.keys(g).length === 18, "useCampusGroups: every group, off only where campusOff_<group> is true", H.textOf(mm.tree));
    setFlags({}); await H.tick(5); mm.rerender();
    ok(Object.values(JSON.parse(H.textOf(mm.tree))).every((v) => v === true), "…and follows the flags back on");
    mm.unmount();
    setFlags({ campusOff_resume: true });
    const sc = (name) => e.mount(gate.campusScreen({ route: { name }, children: e.React.createElement("Text", null, `screen ${name}`) }));
    for (const name of ["ResumeBuilder", "ResumeDashboard"]) { const x = sc(name); await H.tick(5); x.rerender(); ok(!!H.find(x.tree, (n) => n.props?.testID === "feature-off"), `${name}: resume off → the friendly screen`); x.unmount(); }
    const ok2 = sc("Career"); await H.tick(5); ok2.rerender(); ok(H.textOf(ok2.tree).includes("screen Career"), "Career opens (jobs not off)"); ok2.unmount();
    setFlags({});
  }

  console.log("── the app says it has the screen");
  const sus = H.read("app/src/lib/suspension.js");
  ok(/FEATURES_HEADER = "X-TDC-Features"/.test(sus) && /FEATURES_VALUE = "uni-rules"/.test(sus) && /config\.headers\[FEATURES_HEADER\] = FEATURES_VALUE/.test(sus) && /\[FEATURES_HEADER\]: FEATURES_VALUE/.test(sus),
    "every axios call and every fetch to the server send X-TDC-Features: uni-rules (newer apps get 403 FEATURE_OFF, older ones an empty answer)");

  console.log("── entry points");
  const src = (f) => H.read(f).replace(/\r\n/g, "\n");
  const navs = ["app/src/navigation/DrawerNavigator.js", "app/src/navigation/HomeStack.js", "app/src/navigation/ProfileStack.js", "app/src/navigation/ResumeNavigator.js", "app/src/navigation/TabNavigator.js"];
  ok(navs.every((f) => !/screenLayout=\{screenBoundary\}/.test(src(f)) && /screenLayout=\{campusScreen\}/.test(src(f))), "every app navigator uses campusScreen (the gate + the error boundary)");
  const tab = src("app/src/navigation/TabNavigator.js");
  ok(/const socialTabOn = socialOn \|\| messagesOn;/.test(tab) && /\{socialTabOn && <Pressable/.test(tab), "the centre Social button: hidden only when social and messages are both off");
  const social = src("app/src/screens/Social/Social.js");
  ok(/if \(!socialOn && !messagesOn\) return <FeatureOffScreen \/>;/.test(social) && /\{socialOn && <Tab\.Screen\s+name="Feed"/.test(social) && /\{socialOn && <Tab\.Screen\s+name="Search"/.test(social)
    && /\{messagesOn && <Tab\.Screen\s+name="Messages"/.test(social) && /\{socialOn && <Tab\.Screen\s+name="Profile"/.test(social) && /\{socialOn && <CreateButton/.test(social) && /initialRouteName=\{socialOn \? "Feed" : "Messages"\}/.test(social),
    "Social's own tabs: feed, search, create and the social profile follow social; Messages follows messages; both off: the friendly screen");
  ok(/\{socialOn && <Animated\.View/.test(src("app/src/screens/Explore.js")), "Explore: the Social tile hides");
  const home = src("app/src/screens/Home.js");
  ok(/GROUPS\[g\]\?\.entries\?\.homeTools/.test(home) && /features=\{tools\}/.test(home) && /\{campusOn\.ai && <AiFab/.test(home), "Home: tools of a switched-off group hide (registry: social, skillsshare); the AI button hides");
  ok(/\{skillshareOn && <Module routeName="Dashboard"/.test(src("app/src/screens/StudentDashboard.js")), "Campus: the SkillsShare tile hides");
  const campusSrc = src("app/src/screens/StudentDashboard.js");
  ok(/\{campus\.resume && <View style=\{styles\.section\}>/.test(campusSrc) && /\{campus\.jobs && <Module routeName="Career"/.test(campusSrc) && /\{campus\.scholarships && <Animated\.View/.test(campusSrc), "Campus (phase 2): resume, jobs and scholarships tiles hide by group");
  const exploreSrc = src("app/src/screens/Explore.js");
  ok(/\{campus\.discounts && <View style=\{styles\.section\}>/.test(exploreSrc) && /\{campus\.events && <PressScale/.test(exploreSrc), "Explore (phase 2): the discounts hero and the events tile hide by group");
  ok(/const campusOn = useCampusGroups\(\);/.test(src("app/src/screens/Home.js")) && ["discount", "events", "resume", "jobs", "scholar"].every((id) => Object.values(G.GROUPS).some((gr) => gr.entries.homeTools.includes(id))),
    "Home tools (phase 2): discounts, events, resume, jobs, scholarships follow their groups (registry)");
  ok(G.GROUPS.social.entries.homeTools.includes("social") && G.GROUPS.skillshare.entries.homeTools.includes("dashboard") && /id: "social"/.test(home) && /id: "dashboard"/.test(home), "the registry's Home tool ids are the ones Home uses");

  console.log("── phase 3: travel, crew, points (display only)");
  const home3 = src("app/src/screens/Home.js");
  ok((home3.match(/!isGuest && streakEnabled && campusOn\.points/g) || []).length === 2 && /\{flags\?\.dailyDrop && campusOn\.points && \(/.test(home3) && /\{signedIn && campusOn\.crew && <CrewDailyCard \/>\}/.test(home3),
    "Home: the streak, the daily drop card and the crew card hide when points / crew are off for the campus (nothing else changes: points still count)");
  ok(/\{campus\.travel && <PressScale\s+onPress=\{\(\) => go\('Travelling'\)\}/.test(src("app/src/screens/Explore.js")) && G.GROUPS.travel.entries.homeTools.includes("traveling") && /id: "traveling"/.test(home3), "Explore and Home tools: travel hides");
  ok(G.groupOfRoute("Points") === "points" && G.groupOfRoute("Badges") === "points" && G.groupOfRoute("AmbassadorHub") === "crew" && G.groupOfRoute("DeftPro") === "membership" && G.groupOfRoute("Travelling") === "travel"
    && G.groupOfRoute("Payment") === null && G.groupOfRoute("Card") === null, "their screens show the friendly screen; payment and the student's card never");
  ok(G.GROUPS.points.displayOnly === true, "points is display only (the server keeps counting)");

  console.log("── settings out of the social stack");
  const drawer = src("app/src/navigation/DrawerNavigator.js");
  const between = (a, b) => drawer.slice(drawer.indexOf(a), drawer.indexOf(b, drawer.indexOf(a) + a.length));
  const socialStack = between("function SocialStackNavigator()", "function HomeStackNavigator()");
  const homeStack = between("function HomeStackNavigator()", "export default function DrawerNavigator()");
  const SETTINGS = ["SettingsScreen", "YourAccount", "SecurityAndAccess", "PrivacyAndSafety", "HelpCenter", "EditProfileScreen", "ChangePassword", "BlockedUsers", "Terrms", "Guideline"];
  ok(SETTINGS.every((n) => !new RegExp(`name="${n}"`).test(socialStack)), "the social stack no longer has the settings screens");
  ok(SETTINGS.every((n) => new RegExp(`name="${n}"`).test(homeStack)), "…the main stack has every one (Profile → settings; a navigate from inside social or an old push opens these)");
  const routes = src("app/src/navigation/routes.js");
  ok(/SettingsScreen: "Profile"/.test(routes) && !/SocialNotifications: "Social", SettingsScreen/.test(routes), "back from settings goes to Profile");
  done();
})().catch((e) => { console.error(e); process.exit(1); });
