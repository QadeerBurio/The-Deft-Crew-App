// feat/coach-v3-ux: the coach chat's new look (when the server sends progress; server: services/resumeChatUx.js, tests in
// the server's tests/resume-coach-v3-ux, which also measure the question budget: fresher ≤ 8, experienced ≤ 10).
//   the compact header (score, friendly label, slim bar, ✓ • – section chips, a chip opens that builder step, collapsible
//   and remembered), no recruiter-flags panel and no red ! icons, only the top tip as "next best fix" + "see all tips"
//   (a sheet, each with "fix it"), "fix it" asks that question (the chat reopens on the tip's key and entry), "question
//   3 of ~8", quick-reply chips send their text, the e.g. in grey, the bullet preview (keep / edit / try again / skip),
//   the finish screen (before → after, what was added, the top 2 still worth doing with "do it now", preview /
//   download / later), the reopen banner, and the old look kept for V2 (flag off) even if the server sends progress.
//   node tests/app/coach-v3-ux.test.js
const path = require("path");
const fs = require("fs");
const H = require("./harness");
const { SERVER } = require("../paths");
const { ok, done } = H.counter();
global.__DEV__ = false;

const store = new Map();
const AsyncStorage = { getItem: async (k) => (store.has(k) ? store.get(k) : null), setItem: async (k, v) => { store.set(k, String(v)); }, removeItem: async (k) => { store.delete(k); } };
const clone = (x) => JSON.parse(JSON.stringify(x));

// what the server sends (shapes from services/resumeChatUx.js)
const SECTIONS = (st) => [
  { key: "role", label: "role", step: "target", status: st.role || "todo" },
  { key: "education", label: "education", step: "education", status: st.education || "todo" },
  { key: "projects", label: "projects", step: "projects", status: st.projects || "todo" },
  { key: "experience", label: "experience", step: "experience", status: st.experience || "na" },
  { key: "summary", label: "summary", step: "summary", status: st.summary || "todo" },
];
const TIPS = [
  { key: "projects", entryId: null, text: "add your best project", why: "freshers get shortlisted on projects", required: true },
  { key: "project_empty", entryId: "p9", text: "\"Sales dashboard\" has nothing in it", why: "add 1–2 lines on what you did", required: false },
  { key: "summary", entryId: null, text: "add a short summary", why: "", required: false },
];
const S = {
  all: [], n: 1, score: 19, sections: {}, tips: TIPS, done: false, kept: [], posts: [], gets: [],
  reset() { Object.assign(this, { all: [], n: 1, score: 19, sections: {}, tips: TIPS, done: false, kept: [], posts: [], gets: [] }); },
  say(text) { const m = { from: "tdc", text }; this.all.push(m); return m; },
  reply(messages, extra = {}) {
    return {
      messages, all: this.all, suggestions: null, state: { topic: "x" }, done: this.done, gaps: [], resume: { _id: "c1", settings: { track: "fresher" }, education: [], projects: [], workExperience: [], activities: [], skills: [] },
      quality: { score: this.score, label: "weak", recruiterFlags: [{ code: "x", text: "old flag", fix: "x" }] },
      progress: { score: this.score, label: this.score >= 60 ? "good" : this.score >= 40 ? "getting there" : "getting started", sections: SECTIONS(this.sections), question: { n: this.n, of: 8, extended: false } },
      tips: this.tips, chips: [], ...extra,
    };
  },
};
const ROLE_CHIPS = ["Software Engineer Intern", "Marketing Intern", "skip"];
const chat = (url, body, params) => {
  if (/\/keep$/.test(url)) {
    S.kept.push(clone(body));
    S.n += 1; S.score = 41; S.sections.projects = "done";
    return S.reply([S.say("added to projects ✓"), S.say("one more project, job or society role? tell me what you did. e.g. organised a charity drive")], { chips: ["no", "skip"] });
  }
  if (body === undefined) { // GET: start / reopen / focus a tip
    if (params && params.topic) {
      S.all.push({ from: "me", text: `Help me with this missing item: ${params.topic}` });
      return { ...S.reply([S.say(params.entryId ? "what did you do yourself in Sales dashboard? e.g. \"i built the charts\"" : "tell me about your best project: what was it, and what did you make? e.g. a class assignment")]), all: S.all };
    }
    if (S.all.length) return { ...S.reply([]), all: S.all };
    return { ...S.reply([S.say("what job or internship do you want next?")], { chips: ROLE_CHIPS }), all: S.all };
  }
  S.all.push({ from: "me", text: body.text });
  const t = body.text;
  if (t === "Software Engineer Intern") { S.n = 2; S.score = 24; S.sections.role = "done"; return S.reply([S.say("what are you studying, where, and until when? e.g. BBA at IBA Karachi, 2022 – 2026")], { chips: ["skip"] }); }
  if (/menu/.test(t) || t === "try again") {
    const items = t === "try again" ? ["Built the menu page of a cafe website in HTML and CSS"] : ["Built a cafe website's menu page in HTML"];
    return S.reply([S.say("here's your new line:")], { suggestions: { kind: "bullets", field: "projects", entryId: "p1", items, cards: [{ before: "i made the menu page", after: items[0] }] } });
  }
  if (t === "skip") { S.n += 1; return S.reply([S.say("ok. what came out of it? a demo, a grade, a number? e.g. used by 30 customers")], { chips: ["skip"] }); }
  if (t === "finish") return S.reply([S.say("want to finish now, or keep improving? you can come back anytime.")], { chips: ["finish", "keep improving"] });
  if (t === "finish now") {
    S.done = true; S.score = 64;
    return S.reply([S.say("done! your resume is saved.")], { finish: { before: 19, after: 64, beforeLabel: "getting started", afterLabel: "good", added: [{ section: "projects", n: 2 }, { section: "experience", n: 1 }], next: [TIPS[2], { key: "skills", entryId: null, text: "add 2 more skills" }, { key: "x", text: "a third (never shown)" }] } });
  }
  return S.reply([S.say("got it.")]);
};
const api = {
  get: async (url, config) => { S.gets.push({ url, params: config?.params || {} }); return { data: { data: chat(url, undefined, config?.params) } }; },
  post: async (url, body) => { S.posts.push({ url, body: clone(body) }); return { data: { data: /\/resume\/ai\/chat\//.test(url) ? chat(url, body) : null } }; },
};

const env = { v3: true };
function mountEnv() {
  const { React, mount } = H.makeReact();
  const { rn } = H.makeRN({ AccessibilityInfo: { isReduceMotionEnabled: async () => true }, LayoutAnimation: { configureNext: () => { env.animated = (env.animated || 0) + 1; }, Presets: { easeInEaseOut: {} } } });
  const nav = { calls: [] };
  nav.navigate = (...a) => nav.calls.push(["navigate", ...a]); nav.replace = (...a) => nav.calls.push(["replace", ...a]); nav.goBack = () => nav.calls.push(["goBack"]);
  const flag = (n) => (n === "resumeCoachV3" ? !!env.v3 : n === "resumeSpeak" ? false : true);
  const mocks = {
    react: React, "react-native": rn,
    "@expo/vector-icons": { Ionicons: "Icon" },
    "@react-native-async-storage/async-storage": { __esModule: true, default: AsyncStorage },
    "react-native-safe-area-context": { SafeAreaView: "SafeAreaView", useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) },
    "react-native-keyboard-controller": { KeyboardAvoidingView: "KeyboardAvoidingView", KeyboardStickyView: "KeyboardStickyView", KeyboardAwareScrollView: "KeyboardAwareScrollView" },
    "@react-navigation/native": { useNavigation: () => nav, useRoute: () => env.route },
    "../api/api": { __esModule: true, default: api },
    "../analytics/funnel": { funnel: () => {} },
    "../../analytics/funnel": { funnel: () => {} },
    "../../../analytics/funnel": { funnel: () => {} },
    "../../hooks/useFlag": { __esModule: true, default: flag },
    "../../../hooks/useFlag": { __esModule: true, default: flag },
  };
  const RC = { ResumeContext: React.createContext({}) };
  const value = { resumes: [{ _id: "c1", settings: { track: "fresher" }, education: [], projects: [], workExperience: [], activities: [], skills: [] }], replaceResume: () => {}, updateResume: async () => ({}) };
  const load = H.loader({ ...mocks, "../../context/AuthContext": { AuthContext: { _default: { user: {}, token: "t" } } }, "../../context/ResumeContext": RC, "../../ui/Screen": { __esModule: true, default: ({ children }) => React.createElement("Screen", null, children) }, "../../ui/ScreenHeader": { __esModule: true, default: () => null } });
  const Chat = load(path.join(H.SRC, "screens/Resume/ResumeCoachChat.js"));
  const el = () => React.createElement(RC.ResumeContext.Provider, { value }, React.createElement(Chat.default));
  return { React, mount, nav, Chat, el, load };
}
const byId = (t, id) => H.find(t, (n) => n.props?.testID === id);
const press = async (m, pred, ms = 30) => {
  const b = H.find(m.tree, (n) => (n.type === "Pressable" || n.type === "TouchableOpacity") && (typeof pred === "string" ? n.props.accessibilityLabel === pred || n.props.testID === pred || H.textOf(n) === pred : pred(n)));
  if (!b) throw new Error(`no button "${pred}"`);
  b.props.onPress(); await H.tick(ms); m.rerender();
};
const typeInto = async (m, label, v) => { const i = H.find(m.tree, (n) => n.type === "TextInput" && (n.props.accessibilityLabel === label || n.props.testID === label)); if (!i) throw new Error(`no input "${label}"`); i.props.onChangeText(v); await H.tick(2); m.rerender(); };
const answer = async (m, t) => { await typeInto(m, "your answer", t); await press(m, "send", 40); };
const lastSay = () => [...S.posts].reverse().find((p) => /\/chat\/c1$/.test(p.url))?.body?.text;

(async () => {
  console.log("── helpers");
  {
    const { Chat } = mountEnv();
    const [a, b] = Chat.splitHint("what came out of it? a demo, a grade, a number? e.g. used by 30 customers");
    ok(a === "what came out of it? a demo, a grade, a number?" && b === "e.g. used by 30 customers", "the e.g. splits off the question", JSON.stringify([a, b]));
    const [c, d] = Chat.splitHint("one more? (e.g. a society role)");
    ok(c === "one more?" && d === "e.g. a society role", "…also in brackets", JSON.stringify([c, d]));
    ok(Chat.splitHint("e.g. only").join("|") === "e.g. only|" && Chat.splitHint("no example here").join("|") === "no example here|", "a line that is only an example, or has none, stays whole");
    ok(Chat.questionText({ n: 3, of: 8 }) === "question 3 of ~8" && Chat.questionText({ n: 9, of: 8, extended: true }) === "extra questions" && Chat.questionText({ n: 0, of: 8 }) === "", "question 3 of ~8 (extra questions after the budget)");
    const CP = mountEnv().load(path.join(H.SRC, "screens/Resume/coach/CoachProgress.js"));
    ok([[0, "getting started"], [39, "getting started"], [40, "getting there"], [59, "getting there"], [60, "good"], [79, "good"], [80, "strong"]].every(([sc, l]) => CP.friendlyLabel(sc) === l), "friendly labels: 0–39 getting started, 40–59 getting there, 60–79 good, 80+ strong");
    const serverUx = path.join(SERVER, "services/resumeChatUx.js");
    if (fs.existsSync(serverUx)) {
      const U = require(serverUx);
      ok([0, 39, 40, 59, 60, 79, 80, 100].every((sc) => U.friendlyLabel(sc) === CP.friendlyLabel(sc)), "…the same labels as the server");
    } else ok(true, "(server repo not found: label parity not checked)");
  }

  console.log("── start: header, next best fix, chips, question count");
  S.reset(); store.clear();
  env.v3 = true; env.route = { params: { resumeId: "c1" } };
  let E = mountEnv();
  let m = E.mount(E.el());
  await H.tick(40); m.rerender();
  let tv = H.textOf(m.tree);
  ok(/your resume: 19% · getting started/.test(tv) && !!byId(m.tree, "coach-progress"), "header: 'your resume: 19% · getting started'", tv.slice(0, 160));
  const secs = byId(m.tree, "coach-progress-sections");
  ok(secs && ["role", "education", "projects", "experience", "summary"].every((k) => !!byId(secs, `coach-chip-${k}`)) && /–/.test(H.textOf(byId(secs, "coach-chip-experience"))) && /•/.test(H.textOf(byId(secs, "coach-chip-role"))), "5 section chips, to do • / not applicable –");
  ok(!byId(m.tree, "chat-recruiter-flags") && !/What a recruiter would flag|old flag|% strength/.test(tv) && !H.find(m.tree, (n) => n.props?.name === "alert-circle-outline"), "no recruiter flags panel, no red ! icons, no V2 strength");
  const nf = byId(m.tree, "coach-next-fix");
  ok(nf && /next best fix/.test(H.textOf(nf)) && /add your best project/.test(H.textOf(nf)) && !/Sales dashboard/.test(H.textOf(nf)) && !!byId(nf, "coach-fix-it"), "only the top tip as the next best fix, with 'fix it'");
  ok(/see all tips \(3\)/.test(tv), "'see all tips (3)'");
  const sheetModal = () => H.find(m.tree, (n) => n.type === "Modal" && byId(n, "coach-tips-sheet"));
  ok(sheetModal() && !sheetModal().props.visible, "the tips sheet starts closed");
  await press(m, "coach-see-all-tips");
  ok(sheetModal().props.visible && TIPS.every((t, i) => H.textOf(byId(m.tree, "coach-tips-sheet")).includes(t.text) && !!byId(m.tree, `coach-tip-fix-${i}`)), "see all tips opens the sheet: every tip with 'fix it'");
  ok(/question 1 of ~8/.test(H.textOf(byId(m.tree, "coach-question-count"))), "'question 1 of ~8'");
  ok(ROLE_CHIPS.every((c) => !!byId(m.tree, `coach-chip-reply-${c}`)), "quick replies under the question: target roles + skip");
  ok(!byId(m.tree, "coach-resume-banner"), "a fresh chat: no 'continue where you left off'");
  ok(!byId(m.tree, "coach-version-badge"), "no dev badge in a non-dev build");

  console.log("── typing: the next best fix steps aside");
  {
    const box = () => H.find(m.tree, (n) => n.type === "TextInput" && n.props.accessibilityLabel === "your answer");
    box().props.onFocus?.({}); await H.tick(5); m.rerender();
    ok(!byId(m.tree, "coach-next-fix") && !!byId(m.tree, "coach-progress"), "answer box focused: the next best fix hides (the header stays)");
    box().props.onBlur?.({}); await H.tick(5); m.rerender();
    ok(!!byId(m.tree, "coach-next-fix"), "…and shows again when the box is left");
  }

  console.log("── quick reply chip, hint, section chip, collapse");
  await press(m, "coach-chip-reply-Software Engineer Intern", 50);
  tv = H.textOf(m.tree);
  ok(lastSay() === "Software Engineer Intern" && /your resume: 24%/.test(tv) && /✓/.test(H.textOf(byId(m.tree, "coach-chip-role"))), "a chip sends its text; the header and the role chip update (✓)");
  ok(/question 2 of ~8/.test(H.textOf(byId(m.tree, "coach-question-count"))), "…'question 2 of ~8'");
  const hints = H.findAll(m.tree, (n) => n.props?.testID === "coach-hint");
  ok(hints.some((h) => H.textOf(h) === "e.g. BBA at IBA Karachi, 2022 – 2026") && /what are you studying, where, and until when\?/.test(tv), "the coach's example shows apart (grey), the question stays short");
  await press(m, "coach-chip-education");
  ok(E.nav.calls.some((c) => c[0] === "navigate" && c[1] === "ResumeBuilder" && c[2].stepKey === "education" && c[2].resumeId === "c1"), "a section chip opens that part of the builder");
  await press(m, (n) => /hide sections/.test(n.props.accessibilityLabel || ""));
  ok(store.get("tdc.coach.progressCollapsed") === "1" && !byId(m.tree, "coach-progress-sections") && !env.animated, "collapsing hides the chips, is remembered, and skips the animation with reduce motion on");
  await press(m, (n) => /show sections/.test(n.props.accessibilityLabel || ""));
  ok(store.get("tdc.coach.progressCollapsed") === "0" && !!byId(m.tree, "coach-progress-sections"), "…and opens again");

  console.log("── fix it");
  await press(m, "coach-fix-it", 50);
  let g = S.gets[S.gets.length - 1];
  ok(g.params.topic === "projects" && !g.params.entryId && /tell me about your best project/.test(H.textOf(m.tree)), "'fix it' asks that question (the chat reopens on the tip's key)", JSON.stringify(g.params));
  await press(m, "coach-see-all-tips");
  await press(m, "coach-tip-fix-1", 50);
  g = S.gets[S.gets.length - 1];
  ok(g.params.topic === "project_empty" && g.params.entryId === "p9" && /what did you do yourself in Sales dashboard\?/.test(H.textOf(m.tree)) && !H.find(m.tree, (n) => n.type === "Modal" && byId(n, "coach-tips-sheet")).props.visible, "a tip from the sheet: its key and entry; the sheet closes");

  console.log("── bullet preview: keep / edit / try again / skip");
  H.find(m.tree, (n) => n.type === "TextInput" && n.props.accessibilityLabel === "your answer").props.onFocus?.({});
  await answer(m, "i made the menu page");
  ok(!!byId(m.tree, "coach-next-fix"), "a preview card replaces the answer box while focused: the next best fix comes back");
  let bp = byId(m.tree, "coach-bullet-preview");
  ok(bp && /Built a cafe website's menu page in HTML/.test(H.textOf(bp)) && /i made the menu page/.test(H.textOf(bp)) && !byId(m.tree, "coach-quick-replies") && !H.find(m.tree, (n) => n.type === "TextInput" && n.props.accessibilityLabel === "your answer"), "the rewrite shows as a compact card (old line above), not a long message");
  await press(m, "coach-bullet-retry", 50);
  bp = byId(m.tree, "coach-bullet-preview");
  ok(lastSay() === "try again" && /Built the menu page of a cafe website in HTML and CSS/.test(H.textOf(bp)), "↺ try again asks for a new rewrite");
  await press(m, "coach-bullet-edit");
  await typeInto(m, "coach-bullet-edit-input", "Built the menu page in HTML\n\nTested it with 5 friends ");
  await press(m, "coach-bullet-keep-edited", 50);
  let kept = S.kept[S.kept.length - 1];
  ok(kept && kept.entryId === "p1" && JSON.stringify(kept.lines) === JSON.stringify(["Built the menu page in HTML", "Tested it with 5 friends"]), "✎ edit then keep: the edited lines are kept by the entry's id", JSON.stringify(kept));
  ok(/your resume: 41% · getting there/.test(H.textOf(m.tree)) && /✓/.test(H.textOf(byId(m.tree, "coach-chip-projects"))) && ["no", "skip"].every((c) => !!byId(m.tree, `coach-chip-reply-${c}`)), "after keeping: the score, the projects chip and the next chips update");
  await answer(m, "the menu again");
  await press(m, "coach-bullet-keep", 50);
  kept = S.kept[S.kept.length - 1];
  ok(JSON.stringify(kept.lines) === JSON.stringify(["Built a cafe website's menu page in HTML"]), "✓ keep keeps the line shown");
  await answer(m, "menu once more");
  await press(m, "coach-bullet-skip", 50);
  ok(lastSay() === "skip" && !byId(m.tree, "coach-bullet-preview"), "'skip this one' leaves the draft out");

  console.log("── finish screen");
  await press(m, "chat-finish", 50);
  ok(lastSay() === "finish" && !!byId(m.tree, "coach-chip-reply-finish") && !!byId(m.tree, "coach-chip-reply-keep improving") && !byId(m.tree, "chat-finish"), "finish asks to confirm, with 'finish' / 'keep improving' chips (the extra finish button hides)");
  await typeInto(m, "your answer", "finish now");
  await press(m, "send", 50);
  const fin = byId(m.tree, "coach-finish");
  ok(fin && !byId(m.tree, "resume-chat-transcript"), "the finish is a screen, not a chat message");
  ok(/19%/.test(H.textOf(byId(fin, "coach-finish-score"))) && /64%/.test(H.textOf(byId(fin, "coach-finish-score"))) && /good/.test(H.textOf(fin)) && /\+45 points/.test(H.textOf(fin)), "score before → after (19% → 64%, good, +45)");
  ok(H.textOf(byId(fin, "coach-finish-added")).includes("2 projects · 1 role"), "what was added", H.textOf(byId(fin, "coach-finish-added")));
  ok(/add a short summary/.test(H.textOf(byId(fin, "coach-finish-next"))) && /add 2 more skills/.test(H.textOf(fin)) && !/a third/.test(H.textOf(fin)) && !byId(fin, "coach-finish-do-2"), "the top 2 things still worth doing, no more");
  await press(m, "coach-finish-preview");
  await press(m, "coach-finish-download");
  ok(E.nav.calls.some((c) => c[1] === "ResumeView" && c[2].resumeId === "c1" && !c[2].autoDownload) && E.nav.calls.some((c) => c[1] === "ResumeView" && c[2].autoDownload === true), "preview resume / download PDF");
  await press(m, "coach-finish-later");
  ok(E.nav.calls.some((c) => c[0] === "goBack"), "keep improving later goes back");
  await press(m, "coach-finish-do-0", 50);
  g = S.gets[S.gets.length - 1];
  ok(g.params.topic === "summary", "'do it now' asks that question", JSON.stringify(g.params));
  m.unmount();

  console.log("── reopen: continue where you left off");
  S.reset(); S.all = [{ from: "tdc", text: "what job or internship do you want next?" }, { from: "me", text: "Marketing Intern" }, { from: "tdc", text: "tell me about your best project" }]; S.n = 4;
  E = mountEnv(); m = E.mount(E.el());
  await H.tick(40); m.rerender();
  ok(/continue where you left off \(question 4 of ~8\)/.test(H.textOf(byId(m.tree, "coach-resume-banner"))), "reopening mid-chat: 'continue where you left off (question 4 of ~8)'");
  await press(m, "coach-resume-banner-close");
  ok(!byId(m.tree, "coach-resume-banner"), "…and it can be hidden");
  m.unmount();

  console.log("── V2 (flag off): the old look, even if the server sends progress");
  S.reset(); env.v3 = false;
  E = mountEnv(); m = E.mount(E.el());
  await H.tick(40); m.rerender();
  tv = H.textOf(m.tree);
  ok(!byId(m.tree, "coach-progress") && !byId(m.tree, "coach-next-fix") && !byId(m.tree, "coach-quick-replies") && /Resume progress/.test(tv) && /Show an example/.test(tv), "V2: no new header, tips or chips; 'Resume progress' and 'Show an example' as before");
  m.unmount();
  env.v3 = true;

  console.log("── source");
  const src = H.read("app/src/screens/Resume/ResumeCoachChat.js");
  ok(/\{__DEV__ && serverCoach \?/.test(src), "the dev badge is for dev builds only");
  ok(!/alert-circle-outline/.test(src) && !/T\.danger/.test(H.read("app/src/screens/Resume/coach/NextFix.js") + H.read("app/src/screens/Resume/coach/CoachProgress.js")), "no red ! icon in the chat, no red in the header or tips");
  ok(/KeyboardAvoidingView style=\{s\.chatLayout\} behavior="padding"/.test(src), "the input stays above the keyboard (keyboard-controller)");
  done();
})().catch((e) => { console.error(e); process.exit(1); });
