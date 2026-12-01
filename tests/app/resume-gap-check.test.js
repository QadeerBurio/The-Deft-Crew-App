// Resume full fix, app side: the gap check, the page meter, the gate and old resumes.
//   the bug: a resume at 100% (the old score) with thin content → the gap check lists what's missing (each with why, a
//     student and an experienced example, "help me write this"), blocks "continue" ("… to continue"), says how full the
//     page is and what to add; after the minimums and a ≥ 85% page it passes, for a fresher with no experience too
//   "I really don't have this": the waiver is saved and the coach opens on the fresher alternative
//   over one page: "fit on one page" previews tighter spacing first and applies it only on "use this"
//   before a template: content only (the page depends on the template); an older resume (no gate): advice only
//   the page meter: a hidden WebView with the measuring script; its measurement is shown and saved once per render
//   pageOf: a stored measurement counts only for the render it measured; withGate: content edits only
//   old resumes (the renderer's frozen fixtures): open and render in all 50 templates, strength v2 never throws
//   node tests/app/resume-gap-check.test.js
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();
global.__DEV__ = false;
const clone = (x) => JSON.parse(JSON.stringify(x));

const THIN = {
  _id: "r1", settings: { track: "experienced", gate: true },
  personalInfo: { firstName: "Ayesha", lastName: "Khan", email: "a@example.com", phone: "0300 1234567", city: "Lahore", title: "HR Intern" },
  professionalSummary: { summary: "Motivated BBA student looking for an HR role." },
  workExperience: [{ _id: "role-1", company: "ABC", position: "Intern", startDate: "2025-06-01", description: "Helped HR team." }],
  education: [{ institution: "IBA", degree: "BBA", startDate: "2022-09-01", endDate: "2026-06-01" }],
  projects: [{ name: "FYP", description: "HR survey app" }],
  skills: ["Excel", "Word", "Teamwork", "Communication", "HR"].map((name) => ({ name })),
  languages: [{ name: "Urdu" }],
};
const STRONG_FRESHER = {
  _id: "r2", settings: { track: "fresher", gate: true },
  personalInfo: { firstName: "Sara", lastName: "Example", email: "sara@example.com", phone: "+92 300 7654321", city: "Karachi" },
  professionalSummary: { summary: "Final-year BBA student at Sample University who ran the marketing society's Instagram and built two class projects in Excel and Canva. Looking for a marketing internship." },
  targetJob: { jobTitle: "Marketing intern" },
  education: [{ institution: "Sample University", degree: "BBA", startDate: "2022-09-01", endDate: "2026-06-01", description: "- Dean's list in 2 semesters" }],
  projects: [
    { name: "Cafe business plan", technologies: ["Excel"], description: "A class business plan for a campus cafe: researched demand from 120 students and wrote the pricing section; graded A." },
    { name: "Society Instagram page", technologies: ["Canva"], description: "Designed weekly posts for the marketing society page; followers grew from 300 to 900 in one semester." },
  ],
  skills: [{ name: "Excel", group: "tools" }, { name: "Canva", group: "tools" }, { name: "Market research", group: "technical" }, { name: "Copywriting", group: "technical" }, { name: "Teamwork", group: "soft" }, { name: "Presenting", group: "soft" }],
  workExperience: [],
};

function setup({ params, resumes }) {
  const { React, mount, contexts } = H.makeReact();
  const { rn } = H.makeRN();
  const nav = { calls: [], goBack() {}, navigate: (...a) => nav.calls.push(["navigate", ...a]), replace: (...a) => nav.calls.push(["replace", ...a]) };
  const puts = [];
  const meters = [];
  const el = (type) => (p) => ({ type, props: { ...p, accessibilityLabel: p.accessibilityLabel || p.title, children: p.title || null } });
  const ResumeContext = { _default: {} };
  const list = resumes.map(clone);
  contexts.set(ResumeContext, { resumes: list, updateResume: async (id, changes) => { puts.push({ id, changes: clone(changes) }); const r = list.find((x) => x._id === id); Object.assign(r, changes); return r; } });
  const load = H.loader({
    react: React, "react-native": rn,
    "@expo/vector-icons": { Ionicons: "Icon" },
    "react-native-safe-area-context": { SafeAreaView: "SafeAreaView" },
    "@react-navigation/native": { useRoute: () => ({ params }), useNavigation: () => nav },
    "../../context/ResumeContext": { ResumeContext },
    "/ui/ScreenHeader": { __esModule: true, default: () => null },
    "/ui/Button": { __esModule: true, default: el("Button") },
    "/analytics/funnel": { __esModule: true, funnel: () => {} },
    "../../components/PageFillMeter": { __esModule: true, default: (p) => { meters.push(p); return { type: "Meter", props: { children: null } }; } },
    "./studio/TemplateThumb": { __esModule: true, default: () => ({ type: "Thumb", props: { children: null } }) },
  });
  const Screen = load(path.join(H.SRC, "screens/Resume/ResumeGapCheck.js"));
  return { React, mount, nav, puts, meters, Screen, list };
}
const btn = (m, label) => H.find(m.tree, (n) => n.type === "Button" && (n.props.title === label || n.props.accessibilityLabel === label || String(n.props.title || "").startsWith(label)));
const page = async (t, m, p) => { t.meters[t.meters.length - 1].onPage(p); await H.tick(5); m.rerender(); };

(async () => {
  console.log("── the bug: 100% on the old score, thin content");
  const rules = require(path.join(H.SRC, "utils/resumeRules.js"));
  ok(rules.resumeStrength(THIN).score === 100, "the old score says 100% for the thin resume (the bug as reported)");
  let t = setup({ params: { resumeId: "r1", next: "finish" }, resumes: [THIN] });
  let m = t.mount(t.React.createElement(t.Screen.default));
  await H.tick(5);
  await page(t, m, { fill: 0.42, pages: 1 });
  const txt = () => H.textOf(m.tree);
  const cont = () => H.find(m.tree, (n) => n.props?.testID === "gap-continue");
  const line = () => H.textOf(H.find(m.tree, (n) => n.props?.testID === "gap-block-line"));
  ok(cont().props.disabled === true && cont().props.title === "continue" && /^make your summary 2–3 lines \(it is 1 line now\) to continue \(and \d+ more above\)$/.test(line()), "continue is blocked, with the first thing to add right above it ('… to continue (and N more above)')", line());
  ok(/fills 42% of the page/.test(txt()) && /to fill the page/.test(txt()), "half page: how full it is, and exactly what to add", txt().slice(0, 400));
  // owner (29 Nov): one card per entry, why + example behind "see example", once per kind, the student's track only
  const cards = H.findAll(m.tree, (n) => /^missing-card-/.test(n.props?.testID || ""));
  ok(cards.some((c) => /Intern at ABC\d+\.add 1 more line.*\d+\.add a result or a number/.test(H.textOf(c))), "one card per role with a separate number for each missing item");
  const toggles = H.findAll(m.tree, (n) => n.type === "Pressable" && /^see example: /.test(n.props.accessibilityLabel || ""));
  ok(toggles.length > 0 && toggles.length <= cards.length && !/why: /.test(txt()), "why + example are behind 'see example' (collapsed)");
  toggles[0].props.onPress(); await H.tick(3); m.rerender();
  ok(/why: /.test(txt()) && /example: /.test(txt()) && !/student example/.test(txt()), "…opened: why and the experienced example only (the student's own track)");
  const help = H.find(m.tree, (n) => n.type === "Button" && /^help me write this: add a result or a number to one line at Intern at ABC/.test(n.props.accessibilityLabel || ""));
  help.props.onPress();
  ok(t.nav.calls.some((c) => c[1] === "ResumeCoachChat" && c[2].topic === "experience_result" && c[2].entryId === "role-1"), "help opens the exact issue and role, even when it is grouped with another issue", JSON.stringify(t.nav.calls));
  m.unmount();

  console.log("── \"I really don't have this\"");
  const oneProject = { ...clone(STRONG_FRESHER), _id: "r3", projects: [STRONG_FRESHER.projects[0]] };
  t = setup({ params: { resumeId: "r3", next: "finish" }, resumes: [oneProject] });
  m = t.mount(t.React.createElement(t.Screen.default));
  await H.tick(5); await page(t, m, { fill: 0.9, pages: 1 });
  const waive = H.find(m.tree, (n) => n.type === "Button" && /^I really don't have this: add 1 more project/.test(n.props.accessibilityLabel || ""));
  ok(!!waive && /^add 1 more project to continue/.test(H.textOf(H.find(m.tree, (n) => n.props?.testID === "gap-block-line"))), "a fresher with 1 project: 'add 1 more project to continue', with 'I really don't have this'");
  waive.props.onPress(); await H.tick(10);
  ok(t.puts[0]?.changes?.settings?.waived?.includes("projects") && t.nav.calls.some((c) => c[1] === "ResumeCoachChat" && c[2].topic === "projects" && c[2].alt === true), "…saves the waiver and opens the coach on the fresher alternative", JSON.stringify({ puts: t.puts, nav: t.nav.calls }));
  const waivedNow = rules.resumeStrengthV2({ ...oneProject, settings: { ...oneProject.settings, waived: ["projects"] } }, { fill: 0.9, pages: 1 });
  ok(waivedNow.gaps.some((g) => g.key === "projects" && /society role, volunteering/.test(g.text)), "the waiver alone meets nothing: it asks for the alternative");
  const withAlt = rules.resumeStrengthV2({ ...oneProject, settings: { ...oneProject.settings, waived: ["projects"] }, activities: [{ organisation: "Marketing Society", role: "Social media lead", bullets: ["Ran the society's Instagram with 900 followers", "Organised welcome week for 300 students"] }] }, { fill: 0.9, pages: 1 });
  ok(!withAlt.gaps.some((g) => g.key === "projects"), "…a society role with 2 lines counts as met");
  m.unmount();

  console.log("── after the minimums: a fresher with no experience passes at 100%");
  t = setup({ params: { resumeId: "r2", next: "finish", finishTo: "ResumeView" }, resumes: [STRONG_FRESHER] });
  m = t.mount(t.React.createElement(t.Screen.default));
  await H.tick(5); await page(t, m, { fill: 0.91, pages: 1 });
  ok(/^100%/.test(H.textOf(H.find(m.tree, (n) => /resume strength/.test(n.props?.accessibilityLabel || "")))) && cont().props.disabled === false && cont().props.title === "finish my resume", "no work experience, every minimum and 91% of the page: 100%, continue unlocked", txt().slice(0, 200));
  cont().props.onPress();
  ok(t.nav.calls.some((c) => c[0] === "replace" && c[1] === "ResumeView" && c[2].checked === true), "continue → the finish (here: the preview, the moment was shown before)");
  m.unmount();

  console.log("── over one page: fit on one page, previewed first");
  t = setup({ params: { resumeId: "r2", next: "download" }, resumes: [STRONG_FRESHER] });
  m = t.mount(t.React.createElement(t.Screen.default));
  await H.tick(5); await page(t, m, { fill: 1.18, pages: 2 });
  ok(/runs onto 2 pages/.test(txt()) && cont().props.disabled, "over one page: a required item, continue blocked");
  btn(m, "fit on one page").props.onPress(); await H.tick(5); m.rerender();
  ok(H.find(m.tree, (n) => n.props?.testID === "fit-preview") && /your text stays exactly as it is/.test(txt()) && t.puts.length === 0, "the preview first (spacing only, text unchanged), nothing applied yet");
  t.meters[t.meters.length - 1].onPage({ fill: 0.96, pages: 1 }); await H.tick(5); m.rerender();
  btn(m, "use this").props.onPress(); await H.tick(10);
  ok(t.puts[0]?.changes?.customStyles?.density === "compact" && !t.puts[0].changes.workExperience && !t.puts[0].changes.projects, "'use this' applies the tighter spacing only (no content touched)", JSON.stringify(t.puts));
  m.unmount();

  console.log("── before a template; an older resume");
  t = setup({ params: { resumeId: "r2", next: "template" }, resumes: [STRONG_FRESHER] });
  m = t.mount(t.React.createElement(t.Screen.default));
  await H.tick(5);
  ok(t.meters.length === 0 && cont().props.disabled === false && cont().props.title === "choose a template", "before a template: content only (no page meter, the page depends on the template)");
  m.unmount();
  t = setup({ params: { resumeId: "r1", next: "download" }, resumes: [{ ...THIN, settings: { track: "experienced" } }] });
  m = t.mount(t.React.createElement(t.Screen.default));
  await H.tick(5); await page(t, m, { fill: 0.42, pages: 1 });
  ok(cont().props.disabled === false && /you can keep editing/.test(txt()) && cont().props.title === "download my resume", "an older finished resume (no gate): the list is advice, download still works");
  m.unmount();
  t = setup({ params: { resumeId: "r1", next: "builder" }, resumes: [THIN] });
  m = t.mount(t.React.createElement(t.Screen.default));
  await H.tick(5); await page(t, m, { fill: 0.42, pages: 1 });
  ok(cont().props.disabled === false && cont().props.title === "back to the builder", "from the import review or the chat (next: builder): advice, never blocks editing");
  m.unmount();

  console.log("── the page meter");
  {
    const { React, mount, contexts } = H.makeReact();
    const { rn } = H.makeRN();
    const saved = [];
    const ResumeContext = { _default: {} };
    contexts.set(ResumeContext, { saveMeasurement: async (id, mm) => { saved.push({ id, ...mm }); } });
    const load = H.loader({ react: React, "react-native": rn, "../context/ResumeContext": { ResumeContext }, "react-native-webview": { WebView: "WebView" } });
    const Meter = load(path.join(H.SRC, "components/PageFillMeter.js"));
    const R = require(path.join(H.SRC, "utils/resumeRender.js"));
    const seen = [];
    const resume = { ...clone(STRONG_FRESHER), template: "campus" };
    const mm = mount(React.createElement(Meter.default, { resume, onPage: (p) => seen.push(p) }));
    await H.tick(5); mm.rerender();
    const web = H.find(mm.tree, (n) => n.type === "WebView");
    ok(web && /tdc-page/.test(web.props.injectedJavaScript) && /<main class="page">/.test(web.props.source.html) && /measuring your page/.test(H.textOf(mm.tree)), "a hidden WebView renders the same HTML as the PDF, with the measuring script");
    web.props.onMessage({ nativeEvent: { data: JSON.stringify({ type: "tdc-page", fill: 0.55, pages: 1 }) } });
    await H.tick(1300); mm.rerender();
    ok(/your resume fills 55% of the page/.test(H.textOf(mm.tree)) && seen[0].fill === 0.55, "'your resume fills 55% of the page'");
    ok(saved.length === 1 && saved[0].id === "r2" && saved[0].key === R.layoutKey(resume, "campus", resume.customStyles || {}) && saved[0].fill === 0.55, "…saved with the resume, with the key of the render it measured", JSON.stringify(saved));
    mm.unmount();
    const fresh = { ...resume, layout: { key: saved[0].key, fill: 0.55, pages: 1 } };
    const m2 = mount(React.createElement(Meter.default, { resume: fresh }));
    await H.tick(5); m2.rerender();
    H.find(m2.tree, (n) => n.type === "WebView").props.onMessage({ nativeEvent: { data: JSON.stringify({ type: "tdc-page", fill: 0.55, pages: 1 }) } });
    await H.tick(1300);
    ok(saved.length === 1, "the same render measured again: not saved twice");
    m2.unmount();
    ok(Meter.fillLine({ fill: 1.2, pages: 2 }) === "your resume runs onto 2 pages" && Meter.fillLine({ fill: 0.995, pages: 1 }) === "your page is full to the very edge", "over a page, and the last 1% (it can spill when printed), are said plainly");
  }

  console.log("── pageOf, withGate");
  {
    const load = H.loader({});
    const S = load(path.join(H.SRC, "resume/strength.js"));
    const R = require(path.join(H.SRC, "utils/resumeRender.js"));
    const r = { ...clone(STRONG_FRESHER), template: "campus" };
    const key = R.layoutKey(r, "campus", {});
    ok(S.pageOf({ ...r, layout: { key, fill: 0.9, pages: 1 } })?.fill === 0.9, "a measurement of this exact render counts");
    ok(S.pageOf({ ...r, professionalSummary: { summary: "changed" }, layout: { key, fill: 0.9, pages: 1 } }) === null && S.pageOf({ ...r, template: "harvard", layout: { key, fill: 0.9, pages: 1 } }) === null, "…a content or template change makes it stale (measure again)");
    ok(S.withGate({ projects: [] }, {}).settings.gate === true && S.withGate({ template: "harvard" }, {}).settings === undefined && S.withGate({ customStyles: { density: "compact" } }, {}).settings === undefined, "content edits mark the resume as made with the gap check; a template or style change doesn't");
    ok(S.strengthOf(r, { fill: 0.91, pages: 1 }).score === 100 && S.strengthOf(r).score < 100, "strength 100 only with the page measured");
  }

  console.log("── old resumes (the renderer's frozen fixtures) open in every template");
  {
    const R = require(path.join(H.SRC, "utils/resumeRender.js"));
    const v1 = require("./fixtures-renderer-v1.json");
    const v2 = require("./fixtures-renderer-v2.json");
    const olds = [...Object.values(v1.resumes), ...Object.values(v2.resumes)];
    let rendered = 0; const broken = [];
    for (const old of olds) for (const tt of R.REGISTRY) { try { const h = R.renderResumeHTML(old, tt.id); if (!/<main class="page">/.test(h)) broken.push(tt.id); rendered += 1; } catch (e) { broken.push(`${tt.id}: ${e.message}`); } }
    ok(broken.length === 0, `${olds.length} old resumes × ${R.REGISTRY.length} templates = ${rendered} renders, none broken`, broken.slice(0, 5).join(", "));
    const thrown = olds.filter((o) => { try { rules.resumeStrengthV2(o, null); rules.resumeStrength(o); return false; } catch { return true; } });
    ok(thrown.length === 0, "strength v2 and the old score work on every old resume (missing sections, old field shapes)");
    ok(olds.every((o) => R.templateOf(o.template).id), "every old template id still opens (old aliases map as before)");
  }
  done();
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
