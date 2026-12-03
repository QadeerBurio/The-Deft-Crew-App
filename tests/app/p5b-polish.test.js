// P5b polish (flags off by default):
//   cityCheck: Home no longer shows "is your city right?" (owner, e1a6769); CityCheckCard.js was deleted
//              (fix/app-batch1). Home keeps the nearby section.
//   headerSearch: removed (owner, 2b032e1: the drawer header has no search button, no search box and no close button;
//              fix/invite-links: nothing in the app reads the flag any more). Brands keeps its own search box.
// Source checks on DrawerNavigator / Home.
//   node tests/app/p5b-polish.test.js
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();
global.__DEV__ = false;

(async () => {
  const { React, mount } = H.makeReact();
  const { rn } = H.makeRN();
  // (used by the checks below)
  const text = (t) => { const out = []; (function w(x) { if (x == null || x === false) return; if (typeof x === "string") return out.push(x); if (Array.isArray(x)) return x.forEach(w); w(x.props?.children); })(t); return out.join(" "); };
  const home = H.read("app/src/screens/Home.js");
  ok(!home.includes("CityCheckCard") && home.includes("<HomeNearMe"), "Home keeps nearby location without the city confirmation prompt");
  const signup = H.read("app/src/screens/SignupScreen.js");
  ok(/import \{ CITIES \} from "\.\/pkCities";/.test(signup) && /export const CITIES = \[/.test(H.read("app/src/screens/pkCities.js")), "the city list is shared with signup (moved unchanged)");

  // empty states (polishEmptyStates): the design system's EmptyState (Dot face, one line, one action); off = as before
  {
    const { React: R2, mount: mount2 } = H.makeReact();
    const { rn: rn2 } = H.makeRN();
    let polish = false;
    const loadF = H.loader({
      react: R2, "react-native": rn2,
      "@expo/vector-icons": { Ionicons: "Icon" }, "../../ui/FlatGradient": { LinearGradient: "LinearGradient" },
      "../../lib/tdcSounds": new Proxy({}, { get: () => () => {} }),
      "../../ui": { EmptyState: "EmptyState" },
      "../../hooks/useFlag": { __esModule: true, default: () => polish },
    });
    const isEmptyState = (el) => !!el && (el.type === "EmptyState" || el.type?.name === "EmptyState");
    const Feed = loadF(path.join(H.SRC, "screens/Social/ConfessionFeed.js")).default;
    const empty = (props) => { const m2 = mount2(R2.createElement(Feed, { listData: [], firstLoad: false, view: { audience: "all", mode: "general", tag: null, ...props }, renderConfession: () => null, onViewChange() {}, setRefreshing() {}, fetchConfessions() {}, handleFabPress: () => "fab" })); const list = H.find(m2.tree, (n) => n.type === "FlatList"); return list.props.ListEmptyComponent; };
    let e = empty({});
    ok(e && !isEmptyState(e) && /no confessions yet/.test(text(e)), "confessions, flag off: the old empty view", text(e));
    polish = true;
    e = empty({});
    ok(e && isEmptyState(e) && e.props.title === "no confessions yet" && e.props.mood === "sleepy" && e.props.actionLabel === "create confession" && e.props.onAction() === "fab", "flag on: EmptyState, same words, the same 'create confession' action");
    const shown = mount2(e).tree;
    ok(shown && shown.type === "EmptyState" && shown.props.title === "no confessions yet", "…rendered: the shared ui EmptyState (loaded only now, with the flag on)", JSON.stringify(shown && shown.type));
    e = empty({ mode: "saved" });
    ok(isEmptyState(e) && e.props.title === "no saved confessions yet", "Saved has its own empty message");
    const rd = H.read("app/src/screens/Resume/ResumeDashboard.js").replace(/\r\n/g, "\n");
    ok(/const polishEmpty = useFlag\("polishEmptyStates"\) === true;/.test(rd) && /\) : polishEmpty \? \(\n\s*\/\/ P5-4[^\n]*\n\s*<EmptyState mood="sleepy" title="no resume yet" line="build your first one\. it takes a few minutes\." actionLabel="create resume" onAction=\{startNewResume\} centerAction actionVariant="accent" \/>/.test(rd), "resumes, flag on: centered yellow 'create resume' action");
    ok(/const startNewResume = \(\) => \{\n\s*if \(!requireAccount\(\)\) return;\n\s*if \(limitReached\) \{[\s\S]{0,260}navigation\.navigate\(newResumeScreen\);\n\s*\};/.test(rd) && /<Text style=\{styles\.emptyTitle\}>no resume found<\/Text>/.test(rd), "…its action follows the same steps (account, the limit, the new-resume screen); flag off: the old view");
    ok(/<Dot mood="broke" size=\{56\} animated=\{false\} \/>/.test(H.read("app/src/screens/MyDiscountScreen.js")), "deals (my discounts) already had a Dot, one line and 'see brands' (unchanged)");
  }

  // celebrations (celebrationsPlus): level up / "cv ready" get "share it" (the share card); then no auto-close
  {
    const { React: R3, mount: mount3 } = H.makeReact();
    const { rn: rn3 } = H.makeRN();
    rn3.Animated = { Value: function V() { this.setValue = () => {}; }, View: "Animated.View", timing: () => ({ start: (cb) => cb && cb() }), spring: () => ({ start: (cb) => cb && cb() }), parallel: () => ({ start: (cb) => cb && cb() }) };
    let plus = false; const cards = [];
    const loadP = H.loader({
      react: R3, "react-native": rn3,
      "./Dot": { __esModule: true, default: "Dot" },
      "../utils/haptics": { pop() {}, success() {} },
      "../../hooks/useFlag": { __esModule: true, default: () => plus },
      "../../ui/ShareCard": { __esModule: true, default: (p) => { cards.push(p); return R3.createElement("ShareCardSheet", p); } },
    });
    const P = loadP(path.join(H.SRC, "engagement/components/CelebrationPopup.js"));
    const realST = global.setTimeout; const timers = [];
    // records the popup's 3 s auto-close (never run); every other timer (the harness's own waits) runs normally
    global.setTimeout = (fn, ms, ...a) => { timers.push(ms); return ms === 3000 ? 1 : realST(fn, ms, ...a); };
    const level = { kind: "tier_unlocked", mood: "hype", line: "you unlocked silver!", cta: { label: "view rewards" }, meta: { tierId: "silver" } };
    ok(JSON.stringify(P.shareCardFor(level)) === '{"variant":"levelUp","data":{"level":"silver"}}' && P.shareCardFor({ kind: "badge", payload: { badgeId: "feature_resume" } })?.variant === "resumeReady" && P.shareCardFor({ kind: "badge", payload: { badgeId: "streak_7" } }) === null && P.shareCardFor({ kind: "confession_likes" }) === null, "shareable: level up (levelUp card with the level) and 'cv ready' (resumeReady); nothing else");
    let m3 = mount3(R3.createElement(P.default, { popup: level, onClose() {}, onNotNow() {} }));
    ok(!H.byLabel(m3.tree, "share it") && timers.includes(3000), "flag off: no share button, closes itself after 3 s (as before)");
    m3.unmount(); timers.length = 0;
    plus = true;
    m3 = mount3(R3.createElement(P.default, { popup: { ...level, line: "you unlocked silver! " }, onClose() {}, onNotNow() {} }));
    const sh = H.byLabel(m3.tree, "share it");
    ok(sh && !timers.includes(3000), "flag on, level up: 'share it', and it stays until the student chooses");
    sh.props.onPress();
    await H.tick(5);
    ok(cards.length >= 1 && cards.at(-1).variant === "levelUp" && cards.at(-1).data.level === "silver" && cards.at(-1).visible === true, "'share it' opens the level-up share card with the level", JSON.stringify(cards.at(-1)));
    m3.unmount(); timers.length = 0;
    m3 = mount3(R3.createElement(P.default, { popup: { kind: "confession_likes", mood: "excited", line: "10 people liked your confession.", cta: { label: "see it", route: "FeedScreen" } }, onClose() {}, onNotNow() {} }));
    ok(/10 people liked your confession\./.test(text(m3.tree)) && /see it/.test(text(m3.tree)) && !H.byLabel(m3.tree, "share it") && timers.includes(3000), "the confession's 10-likes popup shows its line and 'see it' (no share: it stays anonymous)");
    m3.unmount();
    global.setTimeout = realST;
  }

  // P5-7: text scaling capped (MAX_FONT_SCALE, 1.3) on every Text of the upgrade's new screens; none of them animates
  {
    const NEW = ["screens/Resume/ResumeFinish.js", "screens/Resume/ResumeStart.js", "screens/Resume/ResumeCoachChat.js", "screens/Resume/ResumeFeedback.js", "screens/Resume/ResumeImportReview.js", "screens/Crew/AmbassadorIntro.js", "screens/Crew/AmbassadorHub.js", "screens/Crew/AmbassadorApply.js", "screens/Social/ConfessionComposer.js", "screens/Social/ConfessionCard.js", "ui/ShareCard.js", "push/PushAskHost.js"];
    const uncapped = [], animated = [];
    for (const f of NEW) {
      const s = H.read(`app/src/${f}`);
      const tags = s.match(/<Text\b[^>]*?(?:\/?>)/gs) || [];
      const n = tags.filter((t) => !/maxFontSizeMultiplier/.test(t)).length;
      if (n) uncapped.push(`${f} (${n})`);
      if (/Animated\.(timing|spring|loop|sequence)\(/.test(s) && !/isReduceMotionEnabled|useReducedMotion|reduceMotion/.test(s)) animated.push(f);
    }
    ok(uncapped.length === 0, `every Text in the ${NEW.length} new screens caps its scaling (maxFontSizeMultiplier)`, uncapped.join(", "));
    ok(animated.length === 0, "…and none animates without checking reduce motion", animated.join(", "));
    const cc = H.read("app/src/screens/Social/ConfessionCard.js");
    ok((cc.match(/<TouchableOpacity\s+hitSlop=\{6\}\s+style=\{\[?styles\.actionBtn/g) || []).length === 7, "confession card: the 7 action buttons get 6 pt hit slop (44 pt to touch; owner: for everyone)");
  }

  const drawer = H.read("app/src/navigation/DrawerNavigator.js");
  const header = drawer.slice(drawer.indexOf("function CustomHeader"), drawer.indexOf("const AnimatedScreenWrapper"));
  ok(!/toggleSearch|search brands|close search/.test(header) && header.includes("handleNotificationPress"), "drawer header hides search and keeps notifications");
  ok(!/searchVisible|setSearchVisible|searchWidth|searchScale|headerSearch/i.test(drawer), "the drawer has no header-search state, animation, style or flag left (no half-wired close button)");
  const fs = require("fs");
  const files = []; (function walk(d) { for (const n of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, n.name); if (n.isDirectory()) walk(p); else if (n.name.endsWith(".js")) files.push(p); } })(H.SRC);
  const readers = files.filter((f) => /['"]headerSearch['"]/.test(fs.readFileSync(f, "utf8"))).map((f) => path.relative(H.SRC, f));
  ok(readers.length === 0 && !/headerSearch/.test(H.read("App.js")), "nothing in the app reads the headerSearch flag", readers.join(", "));
  done();
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
