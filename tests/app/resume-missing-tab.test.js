// Owner (29 Nov): the gap check never blocks templates. The template step has two tabs, "templates" (always open) and
// "missing (N)"; a banner on the templates tab says how many things are missing and how full the page is. Blocking
// stays only on finish / download / share / apply (MissingBlock), with the same "I really don't have this" escape.
// The missing list: grouped by section with counts, one card per entry, the example once per kind and only for the
// student's track, items ticking off live.
//   node tests/app/resume-missing-tab.test.js
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();
global.__DEV__ = false;
const clone = (x) => JSON.parse(JSON.stringify(x));

// a fresher with exactly 18 required items left (measured page: 51%)
const M18 = {
  _id: "r1", template: "campus", settings: { track: "fresher", gate: true },
  personalInfo: { firstName: "Hira", lastName: "Example", email: "hira.example@example.com", phone: "", city: "" },
  professionalSummary: { summary: "BS IT student." },
  education: [{ _id: "e1", institution: "Sample University", degree: "" }],
  workExperience: [{ _id: "w1", company: "Sample Studio", position: "Design intern", description: "Made posts." }, { _id: "w2", company: "Family shop", position: "Helper", achievements: [] }],
  projects: [{ _id: "p1", name: "Portfolio Website", description: "My personal website" }],
  skills: [{ name: "Figma" }, { name: "HTML" }], activities: [], volunteering: [], awards: [], certifications: [], languages: [],
};
const PAGE = { fill: 0.51, pages: 1 };
// a fresher with every minimum met (no work experience)
const READY = { _id: "ok", settings: { track: "fresher", gate: true }, personalInfo: { firstName: "Sara", lastName: "Example", email: "sara@example.com", phone: "+92 300 7654321", city: "Karachi" },
  professionalSummary: { summary: "Final-year BBA student at Sample University who ran the marketing society's Instagram and built two class projects in Excel and Canva. Looking for a marketing internship." },
  targetJob: { jobTitle: "Marketing intern" }, education: [{ institution: "Sample University", degree: "BBA", startDate: "2022-09-01", endDate: "2026-06-01", description: "- Dean's list in 2 semesters" }],
  projects: [{ name: "Cafe business plan", technologies: ["Excel"], description: "A class business plan for a campus cafe: researched demand from 120 students and wrote the pricing section; graded A." }, { name: "Society Instagram page", technologies: ["Canva"], description: "Designed weekly posts for the marketing society page; followers grew from 300 to 900 in one semester." }],
  skills: [{ name: "Excel", group: "tools" }, { name: "Canva", group: "tools" }, { name: "Market research", group: "technical" }, { name: "Copywriting", group: "technical" }, { name: "Teamwork", group: "soft" }, { name: "Presenting", group: "soft" }],
  workExperience: [], activities: [], volunteering: [], awards: [], certifications: [], languages: [] };

(async () => {
  const rules = require(path.join(H.SRC, "utils/resumeRules.js"));
  const report = rules.resumeStrengthV2(M18, PAGE);
  ok(report.gaps.length === 18, "the sample has 18 required items (51% of the page)", report.gaps.map((g) => g.key).join(","));

  console.log("── the missing list, easy to read");
  const Mi = H.loader({})(path.join(H.SRC, "resume/missing.js"));
  const v = Mi.missingView(report, { track: "fresher" });
  ok(v.count === 18 && v.required.map((s) => s.key).join() === "personal,summary,experience,projects,skills,education,page", "grouped by section, in order: contact, summary, experience, projects, skills, education, the page", v.required.map((s) => `${s.key}:${s.count}`).join(" "));
  const exp = v.required.find((s) => s.key === "experience");
  ok(exp.count === 5 && exp.cards.length === 2, "one card per entry: experience has 5 items on 2 cards (one per role)", JSON.stringify(exp.cards.map((c) => c.label)));
  ok(exp.cards[0].label === "Design intern at Sample Studio: add 1 more line, a result or a number and dates" && exp.cards[1].label === "Helper at Family shop: add 2 more lines and dates", "…each card: the entry and what to add, in one line", exp.cards.map((c) => c.label).join(" | "));
  const proj = v.required.find((s) => s.key === "projects");
  // coach v3 (13 Dec) wording, final: a project without the student's own part asks for it
  ok(proj.cards.some((c) => c.label === "Portfolio Website: explain what you personally made, researched or tested"), "'Portfolio Website: explain what you personally made, researched or tested'", proj.cards.map((c) => c.label).join(" | "));
  const all = v.required.flatMap((s) => s.cards);
  const kinds = all.filter((c) => c.showExample).map((c) => c.key);
  ok(new Set(kinds).size === kinds.length && !exp.cards[1].showExample && exp.cards[0].showExample, "'see example' once per kind (the second role's 'add lines' has none)");
  const expOnly = new Set(Object.values(rules.GAP_TEXT).filter((t) => t.experienced && t.experienced !== t.fresher).map((t) => t.experienced));
  ok(all.every((c) => !expOnly.has(c.example)) && all.filter((c) => c.showExample && c.example).every((c) => c.example === (rules.GAP_TEXT[c.key] || {}).fresher), "only the student's track's example (a fresher never sees the experienced one)");
  const vx = Mi.missingView(rules.resumeStrengthV2({ ...M18, settings: { track: "experienced", gate: true } }, PAGE), { track: "experienced" });
  ok(vx.required.flatMap((s) => s.cards).filter((c) => c.showExample && c.key === "experience_bullets").every((c) => c.example === rules.GAP_TEXT.experience_bullets.experienced), "…and an experienced student sees only the experienced example");
  ok(v.niceToHave.length > 0 && v.niceToHave.every((s) => s.cards.every((c) => !c.gaps.some((g) => g.required))), "suggestions after, under 'nice to have' (never required)");
  ok(Mi.topItem(report, { track: "fresher" }) === "add your phone number", "the top item (the block message names it)");

  console.log("── the template step: two tabs, never blocked");
  const { React, mount, contexts } = H.makeReact();
  const { rn } = H.makeRN();
  const puts = []; const nav = { calls: [], goBack() {}, navigate: (...a) => nav.calls.push(a), replace: (...a) => nav.calls.push(["replace", ...a]) };
  const meters = [];
  const ResumeContext = { _default: {} }; const AuthContext = { _default: {} };
  const el = (type) => (p) => ({ type, props: { ...p, accessibilityLabel: p.accessibilityLabel || p.label || p.title, children: p.children ?? null } });
  const flags = { resumeV2: true, resumeTemplatesV2: true, resumeFinish: true };
  let params = { resumeId: "r1" };
  const load = H.loader({
    react: React, "react-native": rn, "@expo/vector-icons": { Ionicons: "Icon" },
    "react-native-safe-area-context": { SafeAreaView: "SafeAreaView" }, "react-native-webview": { WebView: "WebView" },
    "@react-navigation/native": { useRoute: () => ({ params }), useNavigation: () => nav },
    "@react-native-async-storage/async-storage": { __esModule: true, default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } },
    "/context/ResumeContext": { ResumeContext }, "/context/AuthContext": { AuthContext },
    "/hooks/useFlag": { __esModule: true, default: (name) => flags[name] ?? null },
    "/analytics/funnel": { __esModule: true, funnel: async () => {}, default: async () => {} },
    "/ui/ScreenHeader": { __esModule: true, default: (p) => ({ type: "Header", props: { title: p.title, children: null } }) },
    "/ui/Chip": { __esModule: true, default: el("Chip") }, "/ui/Button": { __esModule: true, default: el("Button") },
    "/ui/Sheet": { __esModule: true, default: (p) => ({ type: "Sheet", props: { visible: p.visible, title: p.title, children: p.visible ? p.children : null } }) },
    "/resume/finishApi": { __esModule: true, templateOutcomes: async () => ({ templates: [] }), hiddenTemplates: async () => [] },
    "/resume/finishMoment": { __esModule: true, finishShown: async () => false, markFinishShown: async () => {} },
    "/studio/TemplateThumb": { __esModule: true, default: (p) => ({ type: "Thumb", props: { templateId: p.templateId, children: null } }) },
    "/components/PageFillMeter": { __esModule: true, default: (p) => { meters.push(p); return { type: "Meter", props: { children: null } }; } },
  });
  let current = clone(M18);
  const setCtx = () => contexts.set(ResumeContext, { resumes: [current], updateResume: async (id, ch) => { puts.push([id, ch]); current = { ...current, ...ch }; setCtx(); return current; } });
  setCtx(); contexts.set(AuthContext, { user: {} });
  const Studio = load(path.join(H.SRC, "screens/Resume/studio/TemplateStudio.js")).default;
  let m = mount(React.createElement(Studio));
  await H.tick(10);
  meters[meters.length - 1].onPage(PAGE); await H.tick(5); m.rerender();
  const text = () => H.textOf(m.tree);
  const pane = (id) => H.find(m.tree, (n) => n.props?.testID === `pane-${id}`);
  ok(pane("templates") && /missing \(18\)/.test(H.textOf(pane("missing"))) && !nav.calls.some((c) => /GapCheck/.test(c[0]) || /GapCheck/.test(c[1])), "the template step opens on 'templates' with 'missing (18)': no redirect to the gap check", JSON.stringify(nav.calls));
  const cards = () => H.findAll(m.tree, (n) => /^template-/.test(n.props?.testID || ""));
  ok(cards().length === 3 + 50, `all 50 templates (+3 recommended) while 18 are missing (${cards().length} cards)`);
  ok(/18 things missing · your resume fills 51% of the page/.test(text()), "the banner: '18 things missing · your resume fills 51% of the page'", text().slice(0, 300));
  H.find(m.tree, (n) => n.props?.testID === "template-harvard").props.onPress(); await H.tick(5); m.rerender();
  ok(meters[meters.length - 1].templateId === "harvard", "switching template: the preview and the page meter follow it");
  const use = H.find(m.tree, (n) => n.type === "Button" && n.props.title === "use this template");
  use.props.onPress(); await H.tick(20);
  ok(puts.some(([, ch]) => ch.template === "harvard") && nav.calls.some((c) => c[0] === "ResumeView"), "'use this template' saves it and opens the preview (never blocked; the finish moment waits)", JSON.stringify(nav.calls.slice(-2)));
  H.find(m.tree, (n) => n.props?.testID === "missing-banner").props.onPress(); await H.tick(5); m.rerender();
  ok(H.find(m.tree, (n) => n.props?.testID === "missing-list") && H.find(m.tree, (n) => n.props?.testID === "missing-section-experience"), "the banner opens the 'missing' tab: the grouped list");
  ok(/experience · 5/.test(text()) && /skills · 3/.test(text()) && /nice to have/.test(text()), "…sections with counts, 'nice to have' after");
  meters[meters.length - 1].onPage(PAGE); await H.tick(5); m.rerender();
  current = { ...current, personalInfo: { ...current.personalInfo, phone: "+92 300 1234567", city: "Lahore" } }; setCtx();
  m.rerender(); await H.tick(5); m.rerender();
  ok(H.findAll(m.tree, (n) => /^missing-done-/.test(n.props?.testID || "")).length >= 1 && /done ✓/.test(text()) && /missing \(16\)/.test(text()), "live tick-off: phone and city added → 'done ✓', missing (16)", text().slice(0, 200));
  await H.tick(2700); m.rerender();
  ok(!/done ✓/.test(text()), "…then the done line goes");
  m.unmount();
  params = { resumeId: "r1", tab: "missing" };
  m = mount(React.createElement(Studio)); await H.tick(5);
  ok(H.find(m.tree, (n) => n.props?.testID === "missing-list"), "opened from a block ('see what's missing'): straight on the missing tab");
  m.unmount();
  current = { ...READY, _id: "r1", template: "campus" }; setCtx(); params = { resumeId: "r1" };
  m = mount(React.createElement(Studio)); await H.tick(5);
  meters[meters.length - 1].onPage({ fill: 0.9, pages: 1 }); await H.tick(5); m.rerender();
  ok(/ready ✓/.test(H.textOf(pane("missing"))) && !H.find(m.tree, (n) => n.props?.testID === "missing-banner"), "nothing missing: the tab says 'ready ✓' and there is no banner");
  m.unmount();

  console.log("── where it still waits: finish, download, share, apply");
  const BlockMod = load(path.join(H.SRC, "screens/Resume/missing/MissingBlock.js"));
  const b = BlockMod.blockFor(M18, PAGE);
  ok(b && b.gaps.length === 18 && BlockMod.blockTitle(b, "download") === "18 things to add before you download it", "download with 18 required items: blocked ('18 things to add before you download it')");
  const sheet = mount(React.createElement(BlockMod.default, { block: b, action: "download", resume: M18, navigation: nav, onClose() {} }));
  ok(/first: add your phone number/.test(H.textOf(sheet.tree)) && /you can still edit, save and pick templates/.test(H.textOf(sheet.tree)), "the block names the top item, and says editing and templates stay open");
  H.find(sheet.tree, (n) => n.type === "Button" && n.props.title === "see what's missing").props.onPress();
  ok(nav.calls.some((c) => c[0] === "ResumeTemplate" && c[1].tab === "missing" && c[1].resumeId === "r1"), "'see what's missing' opens the template step's missing tab");
  sheet.unmount();
  let went = 0;
  const adv = mount(React.createElement(BlockMod.default, { block: b, action: "download", resume: M18, navigation: nav, onClose() {}, onContinue() { went++; } }));
  ok(/18 things still missing/.test(H.textOf(adv.tree)) && /first: add your phone number/.test(H.textOf(adv.tree)) && /save it now and add them later/.test(H.textOf(adv.tree)) && !/before you download/.test(H.textOf(adv.tree)), "download / share: the sheet advises ('18 things still missing', the top item)");
  H.find(adv.tree, (n) => n.type === "Button" && n.props.title === "save anyway").props.onPress();
  ok(went === 1, "'save anyway' carries on with the download");
  adv.unmount();
  const advS = mount(React.createElement(BlockMod.default, { block: b, action: "share", resume: M18, navigation: nav, onClose() {}, onContinue() {} }));
  ok(!!H.find(advS.tree, (n) => n.type === "Button" && n.props.title === "share anyway"), "…'share anyway' for share");
  advS.unmount();
  ok(BlockMod.blockFor({ ...M18, settings: { track: "fresher" } }, PAGE) === null, "an older finished resume (no gate) is never blocked");
  const ready = READY;
  ok(BlockMod.blockFor(ready, { fill: 0.9, pages: 1 }) === null, "0 required items: download / finish allowed");
  const oneProj = { ...ready, projects: [ready.projects[0]] };
  ok(BlockMod.blockFor(oneProj, { fill: 0.9, pages: 1 })?.gaps.some((g) => g.key === "projects"), "a fresher with 1 project: blocked…");
  ok(BlockMod.blockFor({ ...oneProj, settings: { ...oneProj.settings, waived: ["projects"] }, activities: [{ organisation: "Marketing Society", role: "Lead", bullets: ["Designed the society's Instagram posts in Canva for 900 followers", "Organised welcome week for 300 students"] }] }, { fill: 0.9, pages: 1 }) === null, "…'I really don't have this' + a society role with 2 lines: allowed (the escape)");

  console.log("── each place uses it (and nothing else blocks)");
  const src = (rel) => H.read(rel).replace(/\r\n/g, "\n");
  const view = src("app/src/screens/Resume/ViewResume.js");
  // owner (17 Dec): download and share show what's missing first, then "save anyway" / "share anyway" (never blocked)
  ok(/const waitFor = \(action\) => \{ const b = v2 \? blockFor\(resume, livePage(, \{ v3: coachV3 \})?\) : null;/.test(view) && /if \(waitFor\('download'\)\) return; job\.run\('save'\)/.test(view) && /if \(waitFor\('share'\)\) return; job\.run\('share'\)/.test(view) && /onContinue=\{\(\) => job\.run\(block\?\.action === 'share' \? 'share' : 'save'\)\}/.test(view), "the preview: download and share show what's missing, then 'save / share anyway' carries on");
  const dash = src("app/src/screens/Resume/ResumeDashboard.js");
  ok(/const b = resumeV2 && !anyway \? blockFor\(resume, undefined, \{ v3: coachV3 \}\) : null; if \(b\) \{ setMissingBlock/.test(dash) && /onContinue=\{\(\) => handleDownloadResume\(missingBlock\?\.resume, \{ anyway: true \}\)\}/.test(dash), "the dashboard's download: what's missing first, 'save anyway' downloads");
  ok(/if \(v2 && resume\.kind === "tdc"\) \{[\s\S]{0,200}const b = blockFor\(r(, undefined, \{ v3: coachV3 \})?\);\s*if \(b\) \{ setMissingBlock/.test(src("app/src/screens/Career/JobApplicationForm.js")), "applying with a tdc resume waits");
  ok(/if \(mustCheck\) navigation\.replace\('ResumeTemplate', \{ resumeId, tab: 'missing' \}\)/.test(src("app/src/screens/Resume/ResumeFinish.js")), "the finish moment waits (opens the missing tab)");
  const builder = src("app/src/screens/Resume/ResumeBuilder.js");
  ok(!/blocked\(\)/.test(builder) && !/step-block/.test(builder) && /navigation\.navigate\('ResumeTemplate', \{ resumeId: resume\._id \}\);/.test(builder), "the builder never blocks a step; 'finish' goes straight to the template step");
  ok(!/navigation\.replace\('ResumeGapCheck'/.test(src("app/src/screens/Resume/studio/TemplateStudio.js")), "the template step never sends you to the gap check");
  done();
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
