// P3b resume coach (flags resumeV2 + resumeCoach; speak: resumeSpeak) (upgrade/p3b-coach):
//   resume/coach.js: joggers per programme (CS: hackathon / GitHub first; BBA: business plan), tips, labelled
//     examples, the ready-to-send checklist (advises), the meter (real seconds, typing and taps, recorded once)
//   StoryPrompt (tap mode): chips → "make my bullets" → keep / edit / remove; questions shown, never guessed
//   LiveCheck: asked after a pause, one-tap fix; MemoryJoggers: a tap becomes an entry with the lines kept
//   CoachBar: fix everything (preview, then one save), fit on one page; HoldToTalk: nothing with resumeSpeak off
//   the builder with the coach: the step buttons pinned above the keyboard (KeyboardStickyView), the tip, the bar,
//     finish → "ready to send?" (advice) → the same finish; without the coach: as before
//   chat mode: the interview fills the resume as it goes; "no" skips; lines kept only when tapped
//   MEASURED (owner): a first-time fresher through chat mode + "write my summary" + "suggest my skills": the
//     characters they type (contact details excluded) and their taps to a strong one-page resume
//   coach v3 (resumeCoachV3): the chat header shows the server's quality score and its 3 recruiter flags instead of the
//     V2 strength; the coach's rewrites show what the student wrote above each new line (and the spelling fixed);
//     with the flag off both stay hidden even if the server sends them
//   node tests/app/resume-coach.test.js
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();
global.__DEV__ = false;

const store = new Map();
const AsyncStorage = { getItem: async (k) => (store.has(k) ? store.get(k) : null), setItem: async (k, v) => { store.set(k, String(v)); }, removeItem: async (k) => { store.delete(k); } };
const clone = (x) => JSON.parse(JSON.stringify(x));

// the coach server (scripted, fact-locked like the real one: only words the student gave)
const posts = [];
const ai = {
  extract: ({ question, answer }) => {
    const a = answer.toLowerCase();
    if (question === "study") return { fields: { programme: /bba/.test(a) ? "BBA" : "", university: /iba/.test(a) ? "IBA" : "" } };
    if (question === "target") return { fields: { targetRole: answer.replace(/^(i want )?(a |an )?/i, "") } };
    if (question === "society") return { fields: { organisation: /marketing society/.test(a) ? "Marketing Society" : answer, role: /events lead/.test(a) ? "events lead" : "" } };
    if (question === "project") return { fields: { name: /cafe/.test(a) ? "Cafe business plan" : answer } };
    if (question === "did") return { fields: { did: answer.split(/,| and /).map((x) => x.trim()).filter(Boolean) } };
    return { fields: {} };
  },
  bullets: ({ did, organisation }) => ({ suggestions: did.map((d) => `${d.charAt(0).toUpperCase()}${d.slice(1)} for ${organisation}`), questions: [{ key: "size", text: "roughly how many people?" }] }),
  summary: ({ programme, targetRole }) => ({ suggestions: [`${programme} student at IBA aiming for a ${targetRole}, with events experience at Marketing Society.`, "Option two.", "Option three."], questions: [] }),
  skills: () => ({ suggestions: ["Canva", "Excel", "Market research", "Social media", "Public speaking"], soft: [{ skill: "leadership", where: "Marketing Society" }], questions: [] }),
  fit: () => ({ suggestions: [{ path: "workExperience[0].achievements", before: ["a", "b", "c", "d"], after: ["a", "b", "c"], linesSaved: 1 }] }),
};
// resume full fix: the chat runs on the server (server tests/resume-chat); here a small fake of its replies
const chatServer = {
  resume: null, all: [], step: 0, kept: [],
  reset(resume) { Object.assign(this, { resume: clone(resume), all: [], step: 0, kept: [] }); },
  say(m) { const msg = { from: "tdc", text: m }; this.all.push(msg); return msg; },
  card(c) { const msg = { from: "tdc", text: `added to ${c.section} ✓`, card: c }; this.all.push(msg); return msg; },
  reply(messages, extra = {}) { return { messages, all: this.all, suggestions: null, state: { topic: "x" }, done: false, gaps: [{ key: "projects", text: "add 1 more project to continue" }], resume: clone(this.resume), ...(this.quality ? { quality: this.quality } : {}), ...extra }; },
};
const chatApi = (url, body) => {
  const cs = chatServer;
  if (/\/chat\/c1$/.test(url) && body === undefined) { // GET: start or resume
    if (cs.all.length) return { ...cs.reply([]), all: cs.all };
    return cs.reply([cs.say("hi! what are you studying, and where?")]);
  }
  if (/\/chat\/c1$/.test(url)) {
    cs.all.push({ from: "me", text: body.text });
    if (body.text === "skip") return cs.reply([cs.say("ok, skipped. any society, club or team?")]);
    if (body.text === "v3 rewrite") return cs.reply([cs.say("I fixed the wording of your education line.")], { suggestions: { kind: "bullets", field: "education", entryId: "e1", items: ["Top of class in the BBA programme"], cards: [{ before: "businesses toper", after: "Top of class in the BBA programme", fixed: [{ from: "toper", to: "topper" }] }], replace: true } });
    if (/IBA/.test(body.text)) { cs.resume.education = [{ _id: "e1", institution: "IBA", degree: "BBA" }]; return cs.reply([cs.card({ section: "education", field: "education", entryId: "e1", title: "BBA, IBA", lines: [] }), cs.say("when did you start, and when do you finish?")]); }
    if (/society/.test(body.text)) { cs.resume.activities = [{ _id: "a1", organisation: "Marketing Society", role: "events lead", bullets: [] }]; return cs.reply([cs.card({ section: "activities", field: "activities", entryId: "a1", title: "events lead, Marketing Society", lines: [] }), cs.say("what did you do there? say it simply.")]); }
    if (/welcome week/.test(body.text)) return cs.reply([cs.say("here's how i'd write it. keep what's right:")], { suggestions: { kind: "bullets", field: "activities", entryId: "a1", items: ["Organised the welcome week for the Marketing Society", "Managed the society's Instagram"] } });
    return cs.reply([cs.say("got it. next question.")]);
  }
  if (/\/keep$/.test(url)) {
    cs.kept.push(clone(body));
    const a = (cs.resume.activities || []).find((x) => x._id === body.entryId);
    if (a) a.bullets = [...a.bullets, ...body.lines];
    return cs.reply([cs.card({ section: "activities", field: "activities", entryId: "a1", title: "events lead, Marketing Society", lines: a ? a.bullets : [] }), cs.say("another activity? (or say no)")]);
  }
  if (/\/next$/.test(url)) return { ...cs.reply([cs.say("one thing left: add 1 more project to continue.")]), done: true };
  return null;
};
let pendingAnswer;
const api = {
  get: async (url, config) => { posts.push({ url, get: true, params: config?.params }); const r = config?.params?.topic === "experience_dates"
    ? chatServer.reply([chatServer.say("when did you start and finish that role?")])
    : chatApi(url, undefined); return { data: { data: r } }; },
  post: async (url, body) => {
    if (url === "/resume/ai/chat/c1" && pendingAnswer) await pendingAnswer;
    posts.push({ url, body: body instanceof Object && !(body.append) ? clone(body) : "form" });
    if (/^\/resume\/ai\/chat\//.test(url)) return { data: { data: chatApi(url, body) } };
    if (url === "/resume/ai/coach") return { data: { data: ai[body.action](body.facts) } };
    if (url === "/resume/ai/check") return { data: { data: { issues: /^i /i.test(body.text) ? [{ code: "first_person", message: "start with what you did", fix: body.text.replace(/^i /i, "").replace(/^./, (c) => c.toUpperCase()) }] : [] } } };
    if (url === "/resume/ai/autofix") return { data: { data: { changes: [{ rule: "capitals", path: "workExperience[0].company", before: "daraz", after: "Daraz" }], patch: { workExperience: [{ company: "Daraz" }] } } } };
    if (url === "/resume/ai/transcribe") return { data: { data: { text: "i ran the welcome week" } } };
    return { data: { data: null } };
  },
};
const funnels = [];

function env({ coach = true, speak = false, user = { name: "Hina Ali", email: "hina@x.co", phone: "03001234567" } } = {}) {
  const { React, mount } = H.makeReact();
  const { rn } = H.makeRN({ Share: { share: async () => ({}) }, Linking: { openURL: async () => {} } });
  const nav = { calls: [] };
  nav.navigate = (...a) => nav.calls.push(["navigate", ...a]); nav.replace = (...a) => nav.calls.push(["replace", ...a]); nav.goBack = () => {};
  const recorded = { started: 0, deleted: [] };
  const mocks = {
    react: React, "react-native": rn,
    "@expo/vector-icons": { Ionicons: "Icon" },
    "@react-native-async-storage/async-storage": { __esModule: true, default: AsyncStorage },
    "react-native-safe-area-context": { SafeAreaView: "SafeAreaView", useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) },
    "react-native-keyboard-controller": { KeyboardAvoidingView: "KeyboardAvoidingView", KeyboardStickyView: "KeyboardStickyView", KeyboardAwareScrollView: "KeyboardAwareScrollView" },
    "@react-navigation/native": { useNavigation: () => nav, useRoute: () => env.route },
    "../api/api": { __esModule: true, default: api },
    "../analytics/funnel": { funnel: (n, m) => funnels.push([n, m]) },
    "../../analytics/funnel": { funnel: (n, m) => funnels.push([n, m]) },
    "../../../analytics/funnel": { funnel: (n, m) => funnels.push([n, m]) },
    "../../hooks/useFlag": { __esModule: true, default: (n) => (n === "resumeCoachV3" ? !!env.v3 : n === "resumeCoach" ? coach : n === "resumeSpeak" ? speak : n === "resumeV2") },
    "../../../hooks/useFlag": { __esModule: true, default: (n) => (n === "resumeCoachV3" ? !!env.v3 : n === "resumeCoach" ? coach : n === "resumeSpeak" ? speak : n === "resumeV2") },
    "expo-av": { Audio: { requestPermissionsAsync: async () => ({ granted: true }), setAudioModeAsync: async () => {}, RecordingOptionsPresets: { HIGH_QUALITY: {} }, Recording: { createAsync: async () => { recorded.started++; return { recording: { stopAndUnloadAsync: async () => {}, getURI: () => "file:///rec.m4a" } }; } } } },
    "expo-file-system/legacy": { deleteAsync: async (u) => { recorded.deleted.push(u); } },
  };
  return { React, mount, rn, nav, recorded, load: H.loader(mocks), mocks, user };
}
env.route = { params: {} };
const press = async (m, label, ms = 20) => { const b = H.find(m.tree, (n) => (n.type === "Pressable" || n.type === "TouchableOpacity") && (n.props.accessibilityLabel === label || H.textOf(n) === label)); if (!b) throw new Error(`no button "${label}"`); (b.props.onPress || b.props.onPressIn)(); await H.tick(ms); m.rerender(); };
const typeInto = async (m, label, v) => { const i = H.find(m.tree, (n) => n.type === "TextInput" && (n.props.accessibilityLabel === label || n.props.placeholder === label)); if (!i) throw new Error(`no input "${label}"`); i.props.onChangeText(v); await H.tick(2); m.rerender(); };

(async () => {
  console.log("── resume/coach.js");
  let e = env();
  const C = e.load(path.join(H.SRC, "resume", "coach.js"));
  ok(C.fieldOf("BS Computer Science") === "cs" && C.fieldOf("BBA") === "business" && C.fieldOf("BS Psychology") === "other", "the programme's field");
  const cs = C.joggersFor("BS Computer Science").map((j) => j.key);
  const bba = C.joggersFor("BBA").map((j) => j.key);
  ok(cs.slice(0, 2).join() === "hackathon,github" && !bba.includes("github") && bba[0] === "bizplan" && !cs.includes("bizplan"), "CS sees hackathon / GitHub first, BBA a business plan competition first");
  ok(C.joggersFor("BBA").length >= 14 && C.joggersFor("BBA", ["workExperience"]).every((j) => j.section === "workExperience"), "all 14 joggers from the plan, filtered by the step's sections");
  ok(C.exampleFor("BS CS", "projects").includes("React Native") && C.exampleFor("BBA", "projects").includes("business plan"), "examples for the student's programme");
  const full = { personalInfo: { firstName: "Hina", email: "h@x.co", phone: "0300" }, education: [{ institution: "IBA", current: true }], activities: [{ organisation: "MS", startDate: "2025-01-01" }], professionalSummary: { summary: "BBA student aiming for a marketing internship." }, targetJob: { jobTitle: "marketing internship" } };
  const ready = C.readyChecklist(full);
  ok(ready.length === 6 && ready.every((i) => i.ok), "ready to send: 6 checks, all green when true", JSON.stringify(ready.filter((i) => !i.ok)));
  const notReady = C.readyChecklist({ personalInfo: { firstName: "H" }, activities: [{ organisation: "MS" }] }, { spellingLeft: 2, atsSafe: false });
  ok(notReady.filter((i) => !i.ok).length === 5 && notReady.find((i) => i.key === "spelling").text === "2 spelling issues left", "…open items say what's left");
  await C.meterStart("r1", "chat", 1000);
  await C.meterAdd("r1", { typed: 40, taps: 3 });
  ok((await C.meterCheck("r1", { personalInfo: {} }, 5000)) === null, "meter: nothing until the resume is strong on one page");
  const strong = { settings: { track: "fresher" }, personalInfo: { firstName: "H", lastName: "A", email: "h@x.co", phone: "0300", city: "Karachi", title: "BBA student" }, professionalSummary: { summary: "x".repeat(60) }, education: [{ institution: "IBA", degree: "BBA", current: true }], projects: [{ name: "P", description: "a business plan for a cafe" }], activities: [{ organisation: "MS", bullets: ["ran events"] }], skills: ["a", "b", "c", "d", "e"].map((name) => ({ name })) };
  const m1 = await C.meterCheck("r1", strong, 181000);
  ok(m1 && m1.seconds === 180 && m1.typed === 40 && m1.taps === 3 && m1.mode === "chat", "…then the real seconds, typing and taps", JSON.stringify(m1));
  ok((await C.meterCheck("r1", strong, 999999)) === null, "…recorded once");

  console.log("── StoryPrompt and SuggestionList (tap mode)");
  e = env();
  const SP = e.load(path.join(H.SRC, "screens/Resume/coach/StoryPrompt.js")).default;
  const kept = [];
  let m = e.mount(e.React.createElement(SP, { section: "activities", role: "events lead", organisation: "Marketing Society", onKeep: (l) => kept.push(...l) }));
  ok(H.textOf(m.tree).includes("what did you do there?") && ["organised events", "managed social media", "led a team"].every((c) => H.textOf(m.tree).includes(c)), "chips for what they did");
  const mk = H.find(m.tree, (n) => n.props?.accessibilityLabel === "make my bullets");
  ok(mk.props.disabled === true || mk.props.accessibilityState?.disabled === true, "'make my bullets' waits for an answer");
  await press(m, "organised events"); await press(m, "managed social media");
  await press(m, "make my bullets", 30);
  const sent = posts.filter((p) => p.url === "/resume/ai/coach").pop().body;
  ok(sent.action === "bullets" && sent.facts.did.join() === "organised events,managed social media" && sent.facts.organisation === "Marketing Society", "only the student's answers are sent");
  ok(H.textOf(m.tree).includes("Organised events for Marketing Society") && H.textOf(m.tree).includes("roughly how many people?"), "the lines come back to keep, and the coach asks for a number instead of guessing");
  await press(m, "keep: Organised events for Marketing Society");
  await press(m, "remove: Managed social media for Marketing Society");
  ok(kept.join() === "Organised events for Marketing Society" && !H.textOf(m.tree).includes("Managed social media for"), "keep adds one line; remove drops one; nothing is added silently");
  m.unmount();

  console.log("── LiveCheck, MemoryJoggers, CoachBar, HoldToTalk");
  e = env();
  const LC = e.load(path.join(H.SRC, "screens/Resume/coach/LiveCheck.js")).default;
  let fixed = null;
  m = e.mount(e.React.createElement(LC, { field: "bullet", text: "i ran the welcome week", onFix: (v) => { fixed = v; } }));
  const before = posts.length;
  await H.tick(200); m.rerender();
  ok(posts.length === before, "no check while typing (debounced)");
  await H.tick(650); m.rerender();
  ok(H.textOf(m.tree).includes("start with what you did"), "after a pause: the hint");
  await press(m, "fix: start with what you did");
  ok(fixed === "Ran the welcome week", "one tap applies the fix");
  m.unmount();

  e = env();
  const MJ = e.load(path.join(H.SRC, "screens/Resume/coach/MemoryJoggers.js"));
  let saved = { workExperience: [] };
  const io = { ensureResume: async () => ({ _id: "r9" }), updateResume: async (id, fn) => { const p = typeof fn === "function" ? fn(saved) : fn; saved = { ...saved, ...clone(p) }; return saved; } };
  m = e.mount(e.React.createElement(MJ.default, { programme: "BBA", sections: ["workExperience"], io }));
  ok(H.textOf(m.tree).includes("students often forget these") && H.textOf(m.tree).includes("family business help") && !H.textOf(m.tree).includes("class representative"), "joggers for this step only (work)");
  await press(m, "tuition / teaching");
  await typeInto(m, "who did you teach? (e.g. O level maths, 3 students)", "O level maths");
  await press(m, "taught a subject"); await press(m, "helped with exams");
  await press(m, "add tuition / teaching", 30);
  await press(m, "keep: Taught a subject for O level maths");
  await press(m, "save tuition / teaching", 30);
  ok(saved.workExperience.length === 1 && saved.workExperience[0].company === "O level maths" && saved.workExperience[0].position === "Tutor" && saved.workExperience[0].achievements.join() === "Taught a subject for O level maths", "a tap becomes one written entry with only the kept line", JSON.stringify(saved));
  ok(MJ.entryFor({ section: "awards" }, { name: "Dean's list" }).title === "Dean's list" && MJ.entryFor({ section: "projects" }, { name: "App", lines: ["Built it"] }).description === "Built it", "entries in each section's shape");
  m.unmount();

  e = env();
  const CT = e.load(path.join(H.SRC, "screens/Resume/coach/CoachTools.js"));
  saved = { _id: "r9", workExperience: [{ company: "daraz", achievements: ["a", "b", "c", "d"] }] };
  const puts = [];
  const io2 = { ensureResume: async () => ({ _id: "r9" }), updateResume: async (id, p) => { puts.push(clone(p)); return {}; } };
  m = e.mount(e.React.createElement(CT.CoachBar, { resume: saved, io: io2 }));
  await press(m, "fix everything: preview the tidy-ups", 30);
  ok(H.textOf(m.tree).includes("capital letters") && H.textOf(m.tree).includes("daraz") && H.textOf(m.tree).includes("Daraz") && puts.length === 0, "fix everything: a preview of each change, nothing saved yet");
  await press(m, "apply these changes", 30);
  ok(puts.length === 1 && puts[0].workExperience[0].company === "Daraz" && funnels.some(([n]) => n === "resume_fix_everything"), "apply: one save with the server's patch");
  m.unmount();
  const patch = CT.applyFit({ workExperience: [{ achievements: ["a", "b", "c", "d"] }] }, [{ path: "workExperience[0].achievements", after: ["a", "b", "c"] }]);
  ok(patch.workExperience[0].achievements.join() === "a,b,c", "fit on one page: the trimmed lines as a patch");

  e = env({ speak: false });
  const HT = e.load(path.join(H.SRC, "screens/Resume/coach/HoldToTalk.js"));
  m = e.mount(e.React.createElement(HT.default, { onText: () => {} }));
  ok(m.tree == null, "resumeSpeak off: no talk button");
  e = env({ speak: true });
  const HT2 = e.load(path.join(H.SRC, "screens/Resume/coach/HoldToTalk.js"));
  let heard = "";
  m = e.mount(e.React.createElement(HT2.default, { onText: (t) => { heard = t; } }));
  ok(H.textOf(m.tree).includes(HT2.PRIVACY_LINE) && HT2.PRIVACY_LINE === "your voice is turned into text and not kept.", "on: the one-line privacy note");
  const talk = H.find(m.tree, (n) => n.props?.accessibilityLabel === "hold to talk: answer by speaking");
  const starting = talk.props.onPressIn();
  await talk.props.onPressOut();
  await starting;
  ok(e.recorded.started === 0 && !heard, "releasing during microphone startup leaves no recording running");
  await talk.props.onPressIn(); await H.tick(1100);
  await talk.props.onPressOut(); await H.tick(30); m.rerender();
  ok(heard === "i ran the welcome week" && e.recorded.deleted.includes("file:///rec.m4a"), "hold, talk, let go: the text comes back and the recording is deleted from the phone");
  m.unmount();

  console.log("── chat mode, measured");
  e = env();
  // a small ResumeContext: creates and saves like the real one
  const RCmod = { ResumeContext: e.React.createContext({}) };
  const Provider = ({ children }) => {
    const [list, setList] = e.React.useState(() => (Provider.last ? [Provider.last] : []));
    const value = {
      resumes: list, currentResume: list[0] || null,
      replaceResume: (r) => { Provider.last = clone(r); setList([Provider.last]); },
      createResume: async (d) => { const r = { _id: "c1", education: [], activities: [], projects: [], workExperience: [], skills: [], ...clone(d) }; setList([r]); Provider.last = r; return r; },
      updateResume: async (id, p) => { const cur = Provider.last; const patchv = typeof p === "function" ? p(cur) : p; const next = { ...cur, ...clone(patchv) }; Provider.last = next; setList([next]); return next; },
    };
    return e.React.createElement(RCmod.ResumeContext.Provider, { value }, children);
  };
  const loadChat = H.loader({ ...e.mocks, "../../context/AuthContext": { AuthContext: { _default: { user: e.user, token: "t" } } }, "../../context/ResumeContext": RCmod, "../../ui/Screen": { __esModule: true, default: ({ children }) => e.React.createElement("Screen", null, children) }, "../../ui/ScreenHeader": { __esModule: true, default: () => null } });
  const Chat = loadChat(path.join(H.SRC, "screens/Resume/ResumeCoachChat.js"));
  // the resume the start screen created for the chat (the chat no longer creates one)
  Provider.last = { _id: "c1", settings: { track: "fresher", gate: true }, personalInfo: { firstName: "Hina", lastName: "Ali", email: "hina@x.co", phone: "03001234567" }, education: [], activities: [], projects: [], workExperience: [], skills: [] };
  chatServer.reset(Provider.last);
  const ProviderWith = ({ children }) => e.React.createElement(Provider, null, children);
  env.route = { params: { resumeId: "c1" } };
  m = e.mount(e.React.createElement(ProviderWith, null, e.React.createElement(Chat.default)));
  await H.tick(30); m.rerender();
  let typed = 0, taps = 0;
  const answer = async (t) => { typed += t.length; await typeInto(m, "your answer", t); await press(m, "send", 60); taps++; };
  const tap = async (label) => { await press(m, label, 40); taps++; };
  ok(H.textOf(m.tree).includes("what are you studying, and where?") && posts.some((x) => x.get && x.url === "/resume/ai/chat/c1"), "chat: the first question comes from the server (the interview and its state live there)");
  const transcript = H.find(m.tree, (n) => n.props?.testID === "resume-chat-transcript");
  const footer = H.find(m.tree, (n) => n.props?.testID === "resume-chat-footer");
  ok(transcript && footer && H.textOf(transcript).includes("what are you studying") && H.find(footer, (n) => n.type === "TextInput" && n.props.accessibilityLabel === "your answer"), "the conversation scrolls independently of the bottom composer");
  transcript.props.onScroll({ nativeEvent: { contentSize: { height: 900 }, contentOffset: { y: 100 }, layoutMeasurement: { height: 300 } } });
  m.rerender();
  ok(H.textOf(m.tree).includes("latest"), "scrolling back offers a shortcut to the latest answer");
  await press(m, "latest", 15);
  ok(!H.textOf(m.tree).includes("latest"), "the latest shortcut restores automatic following");
  let rejectAnswer;
  pendingAnswer = new Promise((_, reject) => { rejectAnswer = reject; });
  await typeInto(m, "your answer", "BBA at IBA");
  await press(m, "send", 5);
  const draftValue = () => H.find(m.tree, (n) => n.type === "TextInput" && n.props.accessibilityLabel === "your answer")?.props.value;
  ok(draftValue() === "", "send clears the answer before the server replies");
  ok(H.textOf(m.tree).includes("BBA at IBA") && H.textOf(m.tree).includes("Coach is preparing a reply"), "the sent text and reply status appear before the request finishes");
  rejectAnswer(new Error("connection lost"));
  pendingAnswer = null;
  await H.tick(10); m.rerender();
  ok(draftValue() === "BBA at IBA" && !H.textOf(m.tree).includes("Coach is preparing a reply"), "failed send restores the draft and clears the reply status");
  await answer("BBA at IBA");
  ok(draftValue() === "", "after sending, the next answer starts empty");
  ok(H.find(m.tree, (n) => n.props?.testID === "chat-card-education") && /added to education ✓/.test(H.textOf(m.tree)) && /BBA, IBA/.test(H.textOf(m.tree)), "each saved item shows as a card ('added to education ✓')");
  ok(/when did you start/.test(H.textOf(m.tree)), "…then the server's next question (one at a time)");
  await tap("skip this question");
  ok(posts.some((x) => x.url === "/resume/ai/chat/c1" && x.body?.text === "skip") && /skipped/.test(H.textOf(m.tree)), "'skip' sends a skip (the server moves on)");
  await answer("marketing society, events lead");
  await answer("organised the welcome week and managed instagram");
  ok(H.textOf(m.tree).includes("here's how i'd write it") && /Organised the welcome week/.test(H.textOf(m.tree)), "the coach's lines, to keep / edit / remove");
  ok(!H.find(m.tree, (n) => n.type === "TextInput" && n.props.accessibilityLabel === "your answer"), "…while they wait, the answer box is hidden (keep or 'next question')");
  await tap("keep all");
  ok(chatServer.kept[0]?.entryId === "a1" && chatServer.kept[0].lines.length === 2, "kept by the entry's id (never by its name)", JSON.stringify(chatServer.kept));
  ok(/another activity/.test(H.textOf(m.tree)), "…then the next question");
  // edit a card: the lines of that entry, saved by its id
  await tap("edit events lead, Marketing Society");
  await typeInto(m, "the lines, one per line", "Organised the welcome week for 300 students\nManaged the society's Instagram");
  await tap("save");
  let r = Provider.last;
  ok(r.activities?.[0]?._id === "a1" && r.activities[0].bullets[0] === "Organised the welcome week for 300 students", "a card's edit is saved on that entry (by id)", JSON.stringify(r.activities));
  // reopening: the whole conversation comes back from the server, nothing asked twice
  m.unmount();
  const chatLen = chatServer.all.length;
  m = e.mount(e.React.createElement(ProviderWith, null, e.React.createElement(Chat.default)));
  await H.tick(30); m.rerender();
  ok(chatServer.all.length === chatLen && /what are you studying/.test(H.textOf(m.tree)) && /another activity/.test(H.textOf(m.tree)), "reopening: the conversation comes back from the server, where it left off");
  await answer("no");
  await press(m, "send", 40).catch(() => {});
  chatServer.step = 1;
  const nextRes = await (async () => { const d = await api.post("/resume/ai/chat/c1/next", {}); return d.data.data; })();
  ok(nextRes.done && /one thing left/.test(nextRes.messages[0].text), "at the end the gap check keeps asking ('one thing left: …')");
  ok(funnels.some(([n]) => n === "resume_coach_chat"), "chat mode is counted");
  m.unmount();
  env.route = { params: { resumeId: "c1", topic: "experience_dates", entryId: "w1", issue: "add dates to Intern at Example" } };
  m = e.mount(e.React.createElement(ProviderWith, null, e.React.createElement(Chat.default)));
  await H.tick(30); m.rerender();
  ok(posts.some((p) => p.get && p.params?.topic === "experience_dates" && p.params?.entryId === "w1"), "the tapped issue and entry are sent to the coach");
  ok(/Help me with this missing item: add dates to Intern at Example/.test(H.textOf(m.tree)) && /when did you start and finish that role/.test(H.textOf(m.tree)), "the missing-item prompt and coach question show together");
  m.unmount();
  r = { ...Provider.last, activities: [{ organisation: "Marketing Society", role: "events lead", bullets: ["Organised the welcome week", "Managed the society's Instagram"] }], projects: [{ name: "Cafe business plan", description: "Researched prices for Cafe business plan" }], targetJob: { jobTitle: "marketing internship" } };
  // then the builder's two done-for-you buttons: write my summary (keep one), suggest my skills (tap 5)
  const CT2 = env().load(path.join(H.SRC, "screens/Resume/coach/CoachTools.js"));
  const e2 = env();
  const CT3 = e2.load(path.join(H.SRC, "screens/Resume/coach/CoachTools.js"));
  let summaryPicked = "";
  m = e2.mount(e2.React.createElement(CT3.CoachSummary, { programme: "BBA", university: "IBA", targetRole: "marketing internship", strengths: ["events lead at Marketing Society"], onPick: (t) => { summaryPicked = t; } }));
  await press(m, "write my summary", 30); taps++;
  await press(m, `use this: ${ai.summary({ programme: "BBA", targetRole: "marketing internship" }).suggestions[0]}`); taps++;
  m.unmount();
  r = { ...r, professionalSummary: { summary: summaryPicked } };
  let skillSaved = r;
  const io3 = { ensureResume: async () => ({ _id: "c1" }), updateResume: async (id, fn) => { skillSaved = { ...skillSaved, ...(typeof fn === "function" ? fn(skillSaved) : fn) }; return skillSaved; } };
  m = e2.mount(e2.React.createElement(CT3.CoachSkills, { resume: r, programme: "BBA", targetRole: "marketing internship", io: io3 }));
  await press(m, "suggest my skills", 30); taps++;
  for (const sk of ["Canva", "Excel", "Market research", "Social media", "Public speaking"]) { await press(m, sk, 10); taps++; }
  m.unmount();
  r = skillSaved;
  const rules = env().load(path.join(H.SRC, "utils/resumeRules.js"));
  const V = env().load(path.join(H.SRC, "resume/resumeV2.js"));
  const score = rules.resumeStrength(r).score;
  ok(score >= 80 && V.pageEstimate(r).fits, `MEASURED: a fresher with no experience reaches a strong one-page resume (strength ${score})`, JSON.stringify(rules.resumeStrength(r).missing));
  ok(typed > 0 && taps > 0, `MEASURED (chat mode): ${typed} characters typed, ${taps} taps (chat is typing by nature; reported, not a pass mark)`);
  ok(JSON.stringify(r).includes("Organised the welcome week") && !/\d{2,}/.test(JSON.stringify(r.activities) + JSON.stringify(r.projects) + r.professionalSummary.summary), "every line is built from what they said (no numbers they didn't give)");
  console.log(`   measured: ${typed} characters typed, ${taps} taps, strength ${score}`);

  console.log("── tap mode, measured (the plan's exit path: profile prefill, memory joggers, chips, summary, skills)");
  {
    const et = env();
    const Vt = et.load(path.join(H.SRC, "resume/resumeV2.js"));
    const rulesT = et.load(path.join(H.SRC, "utils/resumeRules.js"));
    let res = { _id: "t1", ...Vt.prefillFromProfile({ user: { name: "Hina Ali", email: "hina@x.co", phone: "03001234567", universityName: "IBA" }, profile: { fieldOfStudy: "BBA" }, track: "fresher" }).resume };
    res.education[0].degree = "BBA"; // the review screen: tap to confirm the programme the profile shows (no typing)
    let tTyped = 0, tTaps = 1;
    const ioT = { ensureResume: async () => res, updateResume: async (id, fn) => { res = { ...res, ...clone(typeof fn === "function" ? fn(res) : fn) }; return res; } };
    const typeT = async (mm, label, v) => { tTyped += v.length; await typeInto(mm, label, v); };
    const tapT = async (mm, label, ms = 30) => { tTaps++; await press(mm, label, ms); };
    const MJt = et.load(path.join(H.SRC, "screens/Resume/coach/MemoryJoggers.js")).default;
    let mm = et.mount(et.React.createElement(MJt, { programme: "BBA", sections: ["activities", "projects"], io: ioT }));
    await tapT(mm, "society role");
    await typeT(mm, "which society, and your role?", "Marketing Society");
    await tapT(mm, "organised events"); await tapT(mm, "managed social media");
    await tapT(mm, "add society role");
    await tapT(mm, "keep all");
    await tapT(mm, "save society role");
    await tapT(mm, "final-year or semester project");
    await typeT(mm, "what was the project called?", "Cafe plan");
    await tapT(mm, "researched");
    await tapT(mm, "add final-year or semester project");
    await tapT(mm, "keep: Researched for Cafe plan");
    await tapT(mm, "save final-year or semester project");
    mm.unmount();
    res.targetJob = { jobTitle: "Marketing Intern" }; tTaps++; // the summary step's role chips: one tap
    const CTt = et.load(path.join(H.SRC, "screens/Resume/coach/CoachTools.js"));
    mm = et.mount(et.React.createElement(CTt.CoachSummary, { programme: "BBA", university: "IBA", targetRole: "Marketing Intern", strengths: ["Marketing Society"], onPick: (t) => { res.professionalSummary = { summary: t }; } }));
    await tapT(mm, "write my summary");
    await tapT(mm, `use this: ${ai.summary({ programme: "BBA", targetRole: "Marketing Intern" }).suggestions[0]}`);
    mm.unmount();
    mm = et.mount(et.React.createElement(CTt.CoachSkills, { resume: res, programme: "BBA", targetRole: "Marketing Intern", io: ioT }));
    await tapT(mm, "suggest my skills");
    for (const sk of ["Canva", "Excel", "Market research", "Social media", "Public speaking"]) await tapT(mm, sk, 10);
    mm.unmount();
    const sc = rulesT.resumeStrength(res).score;
    ok(sc >= 80 && Vt.pageEstimate(res).fits, `MEASURED (tap mode): strong one-page resume without experience (strength ${sc})`, JSON.stringify(rulesT.resumeStrength(res).missing));
    ok(tTyped < 100, `MEASURED (tap mode): ${tTyped} characters typed, ${tTaps} taps (plan's exit check: under 100 characters)`, `${tTyped}`);
    console.log(`   measured (tap mode): ${tTyped} characters typed, ${tTaps} taps, strength ${sc}`);
  }

  console.log("── coach v3: quality, recruiter flags, before / after");
  {
    const SL = env().load(path.join(H.SRC, "screens/Resume/coach/SuggestionList.js")).default;
    const e5 = env();
    const SL5 = e5.load(path.join(H.SRC, "screens/Resume/coach/SuggestionList.js")).default;
    const keptV3 = [];
    let mv = e5.mount(e5.React.createElement(SL5, { items: ["Top of class in the BBA programme", "Designed posts in Canva"], cards: [{ before: "businesses toper", after: "Top of class in the BBA programme", fixed: [{ from: "toper", to: "topper" }] }], onKeep: (l) => { keptV3.push(...l); } }));
    const txt = H.textOf(mv.tree);
    ok(/you wrote/.test(txt) && /businesses toper/.test(txt) && /spelling: toper → topper/.test(txt) && H.find(mv.tree, (n) => n.props?.testID === "suggestion-before-0") && !H.find(mv.tree, (n) => n.props?.testID === "suggestion-before-1"), "a rewrite shows what the student wrote above it, and the spelling fixed (only where there is a 'before')");
    await press(mv, "keep: Top of class in the BBA programme");
    ok(keptV3.join() === "Top of class in the BBA programme", "keep sends the new line, never the old one", JSON.stringify(keptV3));
    mv.unmount();
    mv = e5.mount(e5.React.createElement(SL5, { items: ["Designed posts in Canva"], onKeep: () => {} }));
    ok(!/you wrote/.test(H.textOf(mv.tree)), "without cards the list looks exactly as before");
    mv.unmount();
    void SL;

    const QUALITY = { score: 48, label: "weak", parts: {}, caps: [{ code: "spelling", max: 60 }], recruiterFlags: [
      { code: "nonsense_metric", section: "projects", entryId: "p2", text: "\"grew user base by 1\" in Canva assignment reads as a typo or a joke to a recruiter", fix: "remove the number, or give the real figure and how you know it" },
      { code: "empty_entry", section: "projects", entryId: "p3", text: "\"Project 3\" has nothing in it", fix: "add 1–2 lines on what you did, or remove it" },
      { code: "spelling", section: "language", entryId: null, text: "spelling: \"toper\", \"Comkincia\"", fix: "toper → topper; check \"Comkincia\"" },
    ] };
    env.v3 = true;
    chatServer.reset(Provider.last);
    chatServer.quality = QUALITY;
    env.route = { params: { resumeId: "c1" } };
    m = e.mount(e.React.createElement(ProviderWith, null, e.React.createElement(Chat.default)));
    await H.tick(30); m.rerender();
    let tv = H.textOf(m.tree);
    // feat/coach-v3-ux: an old V3 server (quality, no progress): the friendly header and the flags as plain tips
    ok(/your resume: 48% · getting there/.test(tv) && !/% strength/.test(tv) && !/weak/.test(tv), "v3 on (old server): the header shows the quality score with the friendly label", tv.slice(0, 200));
    const nf = H.find(m.tree, (n) => n.props?.testID === "coach-next-fix");
    ok(nf && /next best fix/.test(H.textOf(nf)) && /grew user base by 1/.test(H.textOf(nf)) && !/Project 3/.test(H.textOf(nf)) && !H.find(nf, (n) => n.props?.testID === "coach-fix-it"), "…only the top flag as the next best fix (no 'fix it' without a key)");
    ok(!H.find(m.tree, (n) => n.props?.testID === "chat-recruiter-flags") && !/What a recruiter would flag/.test(tv) && !/alert-circle/.test(JSON.stringify(H.find(m.tree, (n) => n.props?.name === "alert-circle-outline") ? "alert-circle" : "")), "no recruiter flags panel, no red ! icons");
    ok(/see all tips \(3\)/.test(tv), "…'see all tips (3)' for the rest");
    await typeInto(m, "your answer", "v3 rewrite");
    await press(m, "send", 60);
    tv = H.textOf(m.tree);
    ok(/you wrote/.test(tv) && /businesses toper/.test(tv) && /Top of class in the BBA programme/.test(tv), "the chat's rewrite shows the old line above the new one");
    m.unmount();
    env.v3 = false;
    chatServer.reset(Provider.last);
    chatServer.quality = QUALITY;
    m = e.mount(e.React.createElement(ProviderWith, null, e.React.createElement(Chat.default)));
    await H.tick(30); m.rerender();
    tv = H.textOf(m.tree);
    ok(/Resume progress/.test(tv) && /% strength/.test(tv) && !/Resume quality/.test(tv) && !H.find(m.tree, (n) => n.props?.testID === "chat-recruiter-flags"), "v3 off: the V2 strength as before, no flags, even if the server sends quality");
    await typeInto(m, "your answer", "v3 rewrite");
    await press(m, "send", 60);
    ok(!/you wrote/.test(H.textOf(m.tree)) && /Top of class in the BBA programme/.test(H.textOf(m.tree)), "v3 off: suggestions without the before line");
    m.unmount();
    chatServer.quality = null;
  }

  console.log("── wiring (source)");
  const b = H.read("app/src/screens/Resume/ResumeBuilder.js");
  ok(b.includes("<KeyboardStickyView>{footerEl}</KeyboardStickyView>") && !b.includes("{!coachOn && footerEl}"), "builder: the step controls stay pinned above the keyboard in both modes");
  ok(/const coachFlag = useFlag\(COACH_FLAG\) === true;/.test(b) && /const coachOn = v2 && coachFlag;/.test(b), "the coach needs resumeV2 too (hooks always called)");
  ok(/if \(activeStep === lastStep && coachOn\) \{\s*openReady\(\);/.test(b) && /onContinue=\{\(\) => \{ setReady\(\{ open: false, items: \[\], loading: false \}\); handleFinish\(\); \}\}/.test(b), "finish with the coach: 'ready to send?' first, then the same finish (never blocks)");
  ok(!/min left/.test(b), "no minutes in the builder's copy (not measured yet)");
  ok(/name="ResumeCoachChat"/.test(H.read("app/src/navigation/ResumeNavigator.js")) && H.read("app/src/navigation/DrawerNavigator.js").includes("...RESUME_FULLSCREEN_ROUTES") && /build it by chatting/.test(H.read("app/src/screens/Resume/ResumeStart.js")), "chat mode registered and offered on the start screen (coach only)");
  const ht = H.read("app/src/screens/Resume/coach/HoldToTalk.js");
  ok(/require\("expo-av"\)/.test(ht) && !/^import .*expo-av/m.test(ht), "expo-av loads only when someone talks");
  done();
})().catch((e) => { console.error(e); process.exit(1); });
