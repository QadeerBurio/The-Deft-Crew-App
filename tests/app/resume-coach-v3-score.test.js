// Coach v3 round 2: one score everywhere. With resumeCoachV3 on, the builder ring, the gap check's "what's missing",
// the gate (finish / download / share / apply) and the chat progress use the V3 score (utils/resumeQualityV3, the
// server's file byte for byte); with it off, exactly the V2 score as before. An empty entry offers "remove this empty
// entry" in one tap. Every chat call says it is the new app (X-Resume-Client: coach-v3), so an old app keeps V2 chat.
//   node tests/app/resume-coach-v3-score.test.js   (TDC_SERVER_DIR: the server repo, for the byte-for-byte check)
const fs = require("fs");
const path = require("path");
const H = require("./harness");
const { SERVER } = require("../paths");
const { ok, done } = H.counter();
global.__DEV__ = false;
const clone = (x) => JSON.parse(JSON.stringify(x));

const READY = { _id: "r1", settings: { track: "fresher", gate: true }, personalInfo: { firstName: "Sara", lastName: "Example", email: "sara@example.com", phone: "+92 300 7654321", city: "Karachi" },
  professionalSummary: { summary: "Final-year BBA student at Sample University who ran the marketing society's Instagram and built two class projects in Excel and Canva. Looking for a marketing internship." },
  targetJob: { jobTitle: "Marketing intern" }, education: [{ institution: "Sample University", degree: "BBA", startDate: "2022-09-01", endDate: "2026-06-01", description: "- Dean's list in 2 semesters" }],
  projects: [{ _id: "p1", name: "Cafe business plan", technologies: ["Excel"], description: "A class business plan for a campus cafe: researched demand from 120 students and wrote the pricing section; graded A." }, { _id: "p2", name: "Society Instagram page", technologies: ["Canva"], description: "Designed weekly posts for the marketing society page; followers grew from 300 to 900 in one semester." }],
  skills: [{ name: "Excel", group: "tools" }, { name: "Canva", group: "tools" }, { name: "Market research", group: "technical" }, { name: "Copywriting", group: "technical" }, { name: "Teamwork", group: "soft" }, { name: "Presenting", group: "soft" }],
  workExperience: [], activities: [], volunteering: [], awards: [], certifications: [], languages: [] };
const EMPTY_ROLE = { ...clone(READY), workExperience: [{ _id: "w9", company: "", position: "", description: "" }] };
const NO_TARGET = { ...clone(READY), targetJob: {} };
const PAGE = { fill: 0.9, pages: 1 };

function apiMock(answer = {}) {
  const calls = [];
  const rec = (method) => async (url, a, b) => {
    const cfg = method === "get" ? a : b;
    calls.push({ method, url, headers: (cfg && cfg.headers) || {} });
    const hit = Object.keys(answer).find((k) => url.startsWith(k));
    return { data: { data: hit ? answer[hit] : {} } };
  };
  return { calls, client: { __esModule: true, default: { get: rec("get"), post: rec("post"), put: rec("put") } } };
}

function setup({ params, resumes, flags, answer }) {
  const { React, mount, contexts } = H.makeReact();
  const { rn } = H.makeRN();
  const nav = { calls: [], goBack() {}, navigate: (...a) => nav.calls.push(["navigate", ...a]), replace: (...a) => nav.calls.push(["replace", ...a]) };
  const puts = [];
  const el = (type) => (p) => ({ type, props: { ...p, accessibilityLabel: p.accessibilityLabel || p.title, children: p.title || null } });
  const ResumeContext = { _default: {} };
  const list = resumes.map(clone);
  contexts.set(ResumeContext, { resumes: list, updateResume: async (id, changes) => { puts.push({ id, changes: clone(changes) }); const i = list.findIndex((x) => x._id === id); list[i] = { ...list[i], ...changes }; return list[i]; } }); // a new object, as the real context
  const api = apiMock(answer);
  const load = H.loader({
    react: React, "react-native": rn,
    "@expo/vector-icons": { Ionicons: "Icon" },
    "react-native-safe-area-context": { SafeAreaView: "SafeAreaView" },
    "@react-navigation/native": { useRoute: () => ({ params }), useNavigation: () => nav },
    "../../context/ResumeContext": { ResumeContext },
    "/ui/ScreenHeader": { __esModule: true, default: () => null },
    "/ui/Button": { __esModule: true, default: el("Button") },
    "/analytics/funnel": { __esModule: true, funnel: () => {} },
    "/hooks/useFlag": { __esModule: true, default: (name) => (name in flags ? flags[name] : false) },
    "/api/api": api.client,
    "../../components/PageFillMeter": { __esModule: true, default: () => ({ type: "Meter", props: { children: null } }) },
    "./studio/TemplateThumb": { __esModule: true, default: () => ({ type: "Thumb", props: { children: null } }) },
  });
  const Screen = load(path.join(H.SRC, "screens/Resume/ResumeGapCheck.js"));
  const S = load(path.join(H.SRC, "resume/strength.js"));
  return { React, mount, nav, puts, Screen, S, load, list, api };
}

(async () => {
  const rules = require(path.join(H.SRC, "utils/resumeRules.js"));
  const V3 = require(path.join(H.SRC, "utils/resumeQualityV3.js"));

  console.log("── the shared files: the app copies are the server's byte for byte");
  const SHARED = ["resumeRules.js", "resumeQualityV3.js", "roleKits.js", "skillTaxonomy.js", "plausibility.js"];
  if (fs.existsSync(path.join(SERVER, "utils", "resumeQualityV3.js"))) {
    for (const f of SHARED) {
      const a = fs.readFileSync(path.join(H.SRC, "utils", f)); const b = fs.readFileSync(path.join(SERVER, "utils", f));
      ok(a.equals(b), `app/src/utils/${f} is identical to the server's utils/${f}`, `${a.length} vs ${b.length} bytes`);
    }
  } else {
    ok(false, `the server repo with utils/resumeQualityV3.js is needed for the byte-for-byte check (set TDC_SERVER_DIR; now ${SERVER})`);
  }

  console.log("── strengthOf: V2 when the flag is off, V3 when it is on");
  let t = setup({ params: { resumeId: "r1" }, resumes: [READY], flags: { resumeV2: true } });
  ok(JSON.stringify(t.S.strengthOf(READY, PAGE)) === JSON.stringify(rules.resumeStrengthV2(READY, PAGE)), "no options: exactly resumeStrengthV2 (flag off unchanged)");
  ok(JSON.stringify(t.S.strengthOf(READY, PAGE, { v3: false })) === JSON.stringify(rules.resumeStrengthV2(READY, PAGE)), "{ v3: false }: V2");
  const s3 = t.S.strengthOf(READY, PAGE, { v3: true });
  ok(s3.version === 3 && JSON.stringify(s3) === JSON.stringify(V3.resumeStrengthV3(READY, PAGE, { spelling: [] })), "{ v3: true }: resumeStrengthV3, the same shape (score, label, gaps, suggestions)", `${s3.score} ${s3.label}`);
  ok(rules.resumeStrengthV2(NO_TARGET, PAGE).gaps.every((g) => g.key !== "target") && t.S.strengthOf(NO_TARGET, PAGE, { v3: true }).gaps.some((g) => g.key === "target"), "a V3 minimum (a target role) shows only with v3 on");
  const e3 = t.S.strengthOf(EMPTY_ROLE, PAGE, { v3: true });
  const eg = e3.gaps.find((g) => g.key === "empty_entry");
  ok(eg && eg.removable && eg.remove.field === "workExperience" && eg.remove.entryId === "w9" && e3.score <= 60, "an empty entry: a required item with { field, entryId } to remove it, the score capped at 60", JSON.stringify(eg && eg.remove));
  ok(rules.resumeStrengthV2(EMPTY_ROLE, PAGE).gaps.length === 0, "…V2 never had it (flag off: no new required item)");

  console.log("── the chat calls say they are the new app; /quality too");
  await t.S.chatStart("r1", {}); await t.S.chatSay("r1", "hi"); await t.S.chatKeep("r1", { items: [] }); await t.S.chatNext("r1"); await t.S.fetchQuality("r1");
  const urls = t.api.calls.map((c) => `${c.method} ${c.url}`);
  ok(t.api.calls.length === 5 && t.api.calls.every((c) => c.headers["X-Resume-Client"] === "coach-v3"), "chatStart, chatSay, chatKeep, chatNext and fetchQuality send X-Resume-Client: coach-v3", urls.join(" | "));
  ok(urls[4] === "get /resume/ai/quality/r1", "fetchQuality: GET /resume/ai/quality/:id", urls[4]);

  console.log("── the gap check, flag off: V2 exactly as before");
  t = setup({ params: { resumeId: "r1", next: "finish" }, resumes: [EMPTY_ROLE], flags: { resumeV2: true, resumeCoachV3: false } });
  let m = t.mount(t.React.createElement(t.Screen.default));
  await H.tick(1700); m.rerender();
  const ring = () => H.find(m.tree, (n) => /percent$/.test(n.props?.accessibilityLabel || "") && /^resume (strength|quality) /.test(n.props.accessibilityLabel));
  ok(ring() && /^resume strength \d+ percent$/.test(ring().props.accessibilityLabel), "the ring says 'resume strength' with the V2 score", ring() && ring().props.accessibilityLabel);
  ok(!H.find(m.tree, (n) => /^missing-remove-/.test(n.props?.testID || "")), "no 'remove this empty entry' (V2 has no such item)");
  ok(t.api.calls.length === 0, "flag off: /quality is never asked");

  console.log("── the gap check, flag on: the V3 score, the empty entry removed in one tap");
  t = setup({ params: { resumeId: "r1", next: "finish" }, resumes: [EMPTY_ROLE], flags: { resumeV2: true, resumeCoachV3: true }, answer: { "/resume/ai/quality/": { spelling: [] } } });
  m = t.mount(t.React.createElement(t.Screen.default));
  await H.tick(5); m.rerender();
  ok(ring() && /^resume quality \d+ percent$/.test(ring().props.accessibilityLabel) && Number(ring().props.accessibilityLabel.match(/\d+/)[0]) <= 60, "the ring says 'resume quality' with the V3 score (capped by the empty entry)", ring() && ring().props.accessibilityLabel);
  const rm = H.find(m.tree, (n) => n.props?.testID === "missing-remove-w9");
  ok(rm && rm.type === "Button" && rm.props.title === "remove this empty entry", "the empty role's card: 'remove this empty entry'");
  rm.props.onPress(); await H.tick(10); m.rerender();
  ok(t.puts.length === 1 && t.puts[0].id === "r1" && Array.isArray(t.puts[0].changes.workExperience) && t.puts[0].changes.workExperience.length === 0, "one tap: the entry is removed (only that field is sent)", JSON.stringify(t.puts));
  ok(!H.find(m.tree, (n) => n.props?.testID === "missing-remove-w9"), "…and the item is gone from the list");
  await H.tick(1700); m.rerender();
  const q = t.api.calls.filter((c) => c.url === "/resume/ai/quality/r1");
  ok(q.length >= 1 && q.every((c) => c.headers["X-Resume-Client"] === "coach-v3"), "after a short pause it asks /quality for the cached AI spelling (with the header)", String(q.length));

  console.log("── the cached AI spelling counts in the score; a fixed word drops out at once");
  t = setup({ params: { resumeId: "r1", next: "finish" }, resumes: [READY], flags: { resumeV2: true, resumeCoachV3: true }, answer: { "/resume/ai/quality/": { spelling: [{ word: "Society", suggestion: "society" }, { word: "notthere", suggestion: "x" }] } } });
  m = t.mount(t.React.createElement(t.Screen.default));
  await H.tick(5); m.rerender();
  const before = Number(ring().props.accessibilityLabel.match(/\d+/)[0]);
  await H.tick(1700); m.rerender();
  const after = Number(ring().props.accessibilityLabel.match(/\d+/)[0]);
  ok(before > 60 && after === 60, "before /quality answers: the offline list; after: the AI word caps the score at 60, as on the server", `${before} → ${after}`);
  ok(JSON.stringify(t.S.spellingFor(READY).map((w) => w.word)) === '["Society"]', "only the words still in the text count ('notthere' is dropped)");
  const fixed = JSON.parse(JSON.stringify(READY).replace(/society/gi, "club"));
  ok(t.S.spellingFor(fixed).length === 0, "the student fixes the word: it drops out without waiting for /quality");

  console.log("── the gate: the same V3 minimums (blockFor with { v3 })");
  const MB = t.load(path.join(H.SRC, "screens/Resume/missing/MissingBlock.js"));
  ok(MB.blockFor(NO_TARGET, PAGE, { v3: true }) && MB.blockFor(NO_TARGET, PAGE, { v3: true }).gaps.some((g) => g.key === "target"), "v3: a gated resume with no target role waits");
  ok(MB.blockFor(READY, PAGE, { v3: true }) === null, "v3: a resume with the minimums goes out");
  ok(MB.blockFor(EMPTY_ROLE, PAGE) === null && MB.blockFor(EMPTY_ROLE, PAGE, { v3: true }) !== null, "flag off: V2's gate exactly as before; on: the empty entry waits (one tap removes it)");
  ok(MB.blockFor({ ...NO_TARGET, settings: { track: "fresher" } }, PAGE, { v3: true }) === null, "an older resume (no gate) is never blocked");

  console.log("── the builder ring, the missing list, every caller");
  const RS = t.load(path.join(H.SRC, "components/ResumeStrength.js"));
  ok(RS.strengthV2View(READY).v3 === false && RS.strengthV2View(READY, { v3: true }).v3 === true, "strengthV2View: V2 without options, V3 with { v3 }");
  const Mi = t.load(path.join(H.SRC, "resume/missing.js"));
  const card = Mi.missingView(e3, { track: "fresher" }).required.flatMap((s) => s.cards).find((c) => c.remove);
  ok(card && card.remove.entryId === "w9", "missingView: the empty entry's card carries remove { field, entryId }");
  const src = (f) => fs.readFileSync(path.join(H.SRC, f), "utf8");
  ok(/useScoreOpts\(resume\)/.test(src("components/ResumeStrength.js")) && /Resume quality/.test(src("components/ResumeStrength.js")), "the builder ring (ResumeStrength) uses the V3 score and says 'Resume quality'");
  for (const f of ["screens/Career/JobApplicationForm.js", "screens/Resume/ResumeDashboard.js", "screens/Resume/ViewResume.js"]) {
    ok(/useFlag\(["']resumeCoachV3["']\)/.test(src(f)) && /blockFor\([^)]*\{ v3: coachV3 \}\)/.test(src(f)), `${f}: the gate passes { v3 }`);
  }
  ok(/strengthOf\(resume, undefined, \{ v3: coachV3 \}\)/.test(src("screens/Resume/ResumeFinish.js")), "ResumeFinish: the finish check uses the same minimums");
  ok(/strengthOf\(resume, page, scoreOpts\)/.test(src("screens/Resume/studio/TemplateStudio.js")) && /onRemove=\{scoreOpts\.v3/.test(src("screens/Resume/studio/TemplateStudio.js")), "TemplateStudio's missing tab: the V3 score and the one-tap remove");
  ok(/strengthOf\(resume, undefined, scoreOpts\)/.test(src("screens/Resume/ResumeCoachChat.js")), "the chat progress: the same V3 score");
  done();
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
