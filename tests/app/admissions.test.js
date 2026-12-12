// feat/admissions (flag admissionsV1, off by default): the admissions tracker in "study abroad".
//   admissions/logic.js: list filters → query; "my CGPA" parsed, matched only on the same scale, students from
//     Pakistan; status text (an estimate never reads as open / closing); fee, English, step labels; https links only
//   admissionsApi: the server's URLs (save / unsave are the existing saved items, kind admission / scholarship)
//   AdmissionsList: filters go to the server (country, level, open now, no fee, no IELTS, DSU, search); "my CGPA" is
//     kept on the phone (AsyncStorage) and never sent; a call below it is hidden; bookmark → save
//   AdmissionDetailScreen: estimate note, every field, extra steps, related scholarships open "study abroad", save,
//     official https links only
//   SavedDeadlinesScreen: nearest first, plain "closes in …", taps open the admission / the programme
//   ExchangeScreen: the flag off = no tab, no bookmarks, no saved button (as before); routes registered
//   node tests/app/admissions.test.js
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();

const L = H.loader({})(path.join(H.SRC, "admissions", "logic.js"));
const card = (extra = {}) => ({
  id: "a1", university: { id: "u1", name: "Universita di Esempio" }, country: "IT", countryName: "Italy", city: "Bologna", intake: "2027/28",
  call: "first", callLabel: "first call", level: "master", levelLabel: "master", programme: "", opens: "2027-01-15", deadline: "2027-03-31", deadlineTime: "",
  status: { code: "open", label: "open", daysLeft: 40, confirmed: true }, isEstimate: false, fee: { none: false, amount: 30, currency: "EUR" },
  english: { tests: [{ test: "IELTS", min: 6 }, { test: "TOEFL_iBT", min: 80 }], moiAccepted: "yes" }, cgpa: [{ min: 3, scale: 4, appliesTo: "PK" }], steps: ["universitaly", "dsu"], lastVerifiedAt: null,
  ...extra,
});

(async () => {
  console.log("-- logic");
  ok(L.query({}) === "" && L.query({ country: "IT", level: "master", open: true, noFee: true, noIelts: true, dsu: true, q: " data science " }) === "?country=IT&level=master&open=1&noFee=1&noIelts=1&dsu=1&q=data%20science", "filters → the server's query", L.query({ country: "IT", level: "master", open: true, noFee: true, noIelts: true, dsu: true, q: " data science " }));
  ok(!/cgpa/i.test(L.query({ cgpa: 3.2, myCgpa: 3.2 })), "my CGPA is never part of the query");
  ok(JSON.stringify(L.parseCgpa("3,2", 4)) === JSON.stringify({ value: 3.2, scale: 4 }) && L.parseCgpa("4.5", 4) === null && L.parseCgpa("", 4) === null && L.parseCgpa("abc", 4) === null, "CGPA parsed (comma ok), above the scale / blank refused");
  const mine = { value: 3.2, scale: 4 };
  ok(L.cgpaFit(card(), mine) === "meets" && L.cgpaFit(card({ cgpa: [{ min: 3.5, scale: 4, appliesTo: "all" }] }), mine) === "below", "meets / below on the same scale");
  ok(L.cgpaFit(card({ cgpa: [{ min: 90, scale: 100, appliesTo: "all" }] }), mine) === "other_scale", "another scale: not judged");
  ok(L.cgpaFit(card({ cgpa: [{ min: 3.9, scale: 4, appliesTo: "IN" }] }), mine) === "none", "a minimum for another country's students doesn't apply");
  const filtered = L.filterByCgpa([card(), card({ id: "b", cgpa: [{ min: 3.5, scale: 4, appliesTo: "all" }] }), card({ id: "c", cgpa: [] }), card({ id: "d", cgpa: [{ min: 80, scale: 100 }] })], mine).map((c) => c.id);
  ok(filtered.join() === "a1,c,d", "my CGPA hides only what it's below", filtered.join());
  ok(L.statusText(card()) === "closes in 40 days" && L.statusText(card({ status: { code: "closing_soon", daysLeft: 1 } })) === "closes tomorrow" && L.statusText(card({ status: { code: "closing_soon", daysLeft: 0 } })) === "closes today", "status text: closes in / tomorrow / today");
  ok(L.statusText(card({ status: { code: "upcoming", opensIn: 5 } })) === "opens in 5 days" && L.statusText(card({ status: { code: "open", daysLeft: null } })) === "open: no deadline listed", "upcoming, no deadline");
  ok(L.statusText(card({ isEstimate: true, status: { code: "expected", daysLeft: 3 } })) === "expected: last cycle's dates, not confirmed yet", "an estimate never reads as open or closing");
  ok(L.feeText(card()) === "application fee 30 EUR" && L.feeText(card({ fee: { none: true } })) === "no application fee", "fee text");
  ok(L.englishText(card()) === "IELTS 6 · TOEFL iBT 80 · MOI / English letter accepted" && L.englishText(card({ english: { tests: [], moiAccepted: "unknown" } })) === "English requirement not stated", "English text", L.englishText(card()));
  ok(L.cgpaText(card()) === "min CGPA 3/4 (students from Pakistan)" && L.stepText("dsu") === "DSU regional scholarship" && L.dayText("2027-03-05") === "5 Mar 2027", "CGPA, step, date text");
  ok(L.safeUrl("https://www.uni-esempio.it/a") && !L.safeUrl("http://x.it") && !L.safeUrl("javascript:alert(1)"), "only https links open");

  console.log("-- api");
  const calls = [];
  const api = { get: async (u) => { calls.push(`get ${u}`); return { data: u.includes("saved/mine") ? { items: [{ kind: "admission", id: "a1" }] } : { ok: 1 } }; }, post: async (u) => { calls.push(`post ${u}`); return { data: { saved: true } }; }, delete: async (u) => { calls.push(`delete ${u}`); return { data: { saved: false } }; } };
  const flagsAsked = [];
  const A = H.loader({ "../api/api": { __esModule: true, default: api }, "../api/appFlags": { flagOn: async (n) => { flagsAsked.push(n); return true; } } })(path.join(H.SRC, "admissions", "admissionsApi.js"));
  await A.list({ open: true }); await A.detail("a1"); const mineList = await A.savedMine(); await A.save("scholarship", "p1"); await A.unsave("admission", "a1"); await A.enabled();
  ok(calls.join(" | ") === "get /admissions?open=1 | get /admissions/a1 | get /admissions/saved/mine | post /engagement/saved/scholarship/p1 | delete /engagement/saved/admission/a1", "URLs", calls.join(" | "));
  ok(mineList.length === 1 && flagsAsked.join() === "admissionsV1", "saved list; the flag is admissionsV1");

  console.log("-- the list");
  {
    const { React, mount } = H.makeReact();
    const { rn } = H.makeRN();
    const store = new Map();
    const AsyncStorage = { getItem: async (k) => store.get(k) ?? null, setItem: async (k, v) => { store.set(k, v); }, removeItem: async (k) => { store.delete(k); } };
    const asked = [];
    const items = [card(), card({ id: "a2", university: { id: "u2", name: "Politecnico di Prova" }, cgpa: [{ min: 3.6, scale: 4, appliesTo: "all" }] }), card({ id: "a3", university: { id: "u3", name: "Universita Stimata" }, isEstimate: true, status: { code: "expected", label: "expected" }, cgpa: [] })];
    const mockApi = { list: async (f) => { asked.push({ ...f }); return { items, total: 3, facets: { countries: [{ code: "IT", name: "Italy", count: 3 }] } }; } };
    const ui = { Chip: "Chip", EmptyState: "EmptyState", Skeleton: "Skeleton", Input: "Input", ScreenHeader: "ScreenHeader", HeaderIconButton: "HeaderIconButton", Button: "Button" };
    const load = H.loader({ react: React, "react-native": rn, "@react-native-async-storage/async-storage": { __esModule: true, default: AsyncStorage }, "@expo/vector-icons": { Ionicons: "Ionicons" }, "../ui": ui, "../theme/tokens": { color: new Proxy({}, { get: () => "#111" }), font: new Proxy({}, { get: () => "f" }), MAX_FONT_SCALE: 1.3 }, "./admissionsApi": mockApi });
    const List = load(path.join(H.SRC, "admissions", "AdmissionsList.js"));
    const navs = []; const toggles = [];
    const m = mount(React.createElement(List.default, { navigation: { navigate: (n, p) => navs.push({ n, p }) }, savedIds: new Set(["a1"]), onToggleSave: (k, id) => toggles.push(`${k}:${id}`) }));
    await H.tick(20); m.rerender(); await H.tick(5); m.rerender();
    const flat = () => H.find(m.tree, (n) => n.type === "FlatList");
    const header = () => flat().props.ListHeaderComponent;
    const chip = (label) => H.find(header(), (n) => n.type === "Chip" && n.props.label === label);
    ok(flat() && flat().props.data.length === 3, "three calls");
    ok(!!chip("italy") && !!chip("every country") && !!chip("master") && !!chip("open now") && !!chip("no fee") && !!chip("no IELTS") && !!chip("DSU scholarship") && !!chip("my CGPA"), "filters: country, level, open now, no fee, no IELTS, DSU, my CGPA");
    chip("open now").props.onPress(); await H.tick(10); m.rerender();
    chip("no IELTS").props.onPress(); await H.tick(10); m.rerender();
    chip("italy").props.onPress(); await H.tick(10); m.rerender();
    const last = asked.at(-1);
    ok(last.open === true && last.noIelts === true && last.country === "IT", "the filters go to the server", JSON.stringify(last));
    chip("my CGPA").props.onPress(); m.rerender();
    const cg = H.byLabel(header(), "my CGPA");
    ok(!!cg, "my CGPA input opens");
    cg.props.onChangeText("3.2"); await H.tick(10); m.rerender();
    ok(flat().props.data.map((c) => c.id).join() === "a1,a3", "a call whose minimum is above my CGPA is hidden; estimate without a minimum stays", flat().props.data.map((c) => c.id).join());
    ok(JSON.parse(store.get(L.MY_CGPA_KEY)).value === 3.2, "my CGPA is kept on the phone");
    ok(!asked.some((a) => JSON.stringify(a).includes("3.2")), "…and never sent to the server");
    const row = (id) => mount(flat().props.renderItem({ item: flat().props.data.find((c) => c.id === id) }));
    const r1 = row("a1");
    H.find(r1.tree, (n) => n.type === "TouchableOpacity" && /Universita di Esempio, master/.test(n.props.accessibilityLabel || "")).props.onPress();
    ok(navs.at(-1).n === "AdmissionDetail" && navs.at(-1).p.id === "a1", "a tap opens the detail");
    const bm = H.find(r1.tree, (n) => /from saved|deadline reminders/.test(n.props?.accessibilityLabel || ""));
    ok(/remove Universita di Esempio from saved/.test(bm.props.accessibilityLabel), "a saved call shows as saved");
    bm.props.onPress();
    ok(toggles.at(-1) === "admission:a1", "bookmark → save / unsave");
    const r3 = row("a3");
    ok(H.textOf(r3.tree).includes("expected: last cycle's dates, not confirmed yet") && H.textOf(r3.tree).includes("expected"), "an estimate says it isn't confirmed");
    // a remembered CGPA is applied on the next open
    const m2 = mount(React.createElement(List.default, { navigation: { navigate() {} } }));
    await H.tick(20); m2.rerender(); await H.tick(5); m2.rerender();
    ok(H.find(m2.tree, (n) => n.type === "FlatList").props.data.length === 2, "my CGPA is remembered next time");
  }

  console.log("-- the detail");
  {
    const { React, mount } = H.makeReact();
    const { rn, alerts } = H.makeRN();
    const opened = []; rn.Linking = { openURL: async (u) => { opened.push(u); } };
    const saves = [];
    const detail = { admission: { ...card({ isEstimate: true, status: { code: "expected", label: "expected" } }), extraSteps: [{ kind: "universitaly", label: "Universitaly pre-enrolment", url: "https://www.universitaly.it/", deadline: "2027-04-30" }, { kind: "dsu", label: "DSU regional scholarship", url: "", deadline: null }], documents: ["Transcript", "Passport"], applyUrl: "https://apply.uni-esempio.it/", sourceUrl: "http://not-https.example/" }, related: [{ id: "p1", title: "Esempio exchange", university: "University of Esempio", location: "Bologna, Italy", match: "university", scholarship: { name: "Esempio Merit Award" } }], saved: false };
    const mockApi = { detail: async () => detail, save: async (k, id) => saves.push(`save ${k}:${id}`), unsave: async (k, id) => saves.push(`unsave ${k}:${id}`) };
    const ui = { Chip: "Chip", EmptyState: "EmptyState", Skeleton: "Skeleton", Input: "Input", ScreenHeader: "ScreenHeader", HeaderIconButton: "HeaderIconButton", Button: "Button" };
    const tokens = { color: new Proxy({}, { get: () => "#111" }), font: new Proxy({}, { get: () => "f" }), MAX_FONT_SCALE: 1.3 };
    const load = H.loader({ react: React, "react-native": rn, "react-native-safe-area-context": { SafeAreaView: "SafeAreaView" }, "@react-native-async-storage/async-storage": { __esModule: true, default: { getItem: async () => null } }, "@expo/vector-icons": { Ionicons: "Ionicons" }, "../ui": ui, "../theme/tokens": tokens, "./admissionsApi": mockApi });
    const Detail = load(path.join(H.SRC, "admissions", "AdmissionDetailScreen.js")).default;
    const navs = [];
    const m = mount(React.createElement(Detail, { route: { params: { id: "a1" } }, navigation: { navigate: (n, p) => navs.push({ n, p }) } }));
    await H.tick(20); m.rerender();
    const text = H.textOf(m.tree);
    ok(/these dates are an estimate/.test(text) && /not confirmed/.test(text), "an estimate is said plainly");
    ok(/Universitaly pre-enrolment · by 30 Apr 2027/.test(text) && /DSU regional scholarship/.test(text) && /Transcript/.test(text) && /IELTS 6/.test(text) && /min CGPA 3\/4/.test(text), "steps with deadlines, documents, English, CGPA");
    ok(/not checked against the official page yet/.test(text), "last checked (never)");
    const buttons = H.findAll(m.tree, (n) => n.type === "Button").map((b) => b.props.title);
    ok(buttons.join() === "apply on the official site", "the apply link (https) shows; a non-https source link doesn't", buttons.join());
    H.find(m.tree, (n) => n.type === "Button").props.onPress(); await H.tick(5);
    ok(opened.at(-1) === "https://apply.uni-esempio.it/", "apply opens the official site");
    H.find(m.tree, (n) => n.type === "TouchableOpacity" && /Esempio Merit Award/.test(n.props.accessibilityLabel || "")).props.onPress();
    ok(navs.at(-1).n === "Exchange" && navs.at(-1).p.openProgramId === "p1", "a related scholarship opens in study abroad");
    const head = H.find(m.tree, (n) => n.type === "ScreenHeader");
    const bm = head.props.right;
    ok(bm.props.label === "save and get deadline reminders", "save button");
    bm.props.onPress(); await H.tick(5); m.rerender();
    ok(saves.at(-1) === "save admission:a1" && H.find(m.tree, (n) => n.type === "ScreenHeader").props.right.props.label === "remove from saved", "saved");
    ok(alerts.length === 0, "no error alert");
  }

  console.log("-- saved deadlines");
  {
    const { React, mount } = H.makeReact();
    const { rn } = H.makeRN();
    const items = [{ kind: "scholarship", id: "p1", title: "Esempio exchange (application deadline)", deadline: "2026-12-04", daysLeft: 3 }, { kind: "admission", id: "a1", title: "Universita di Esempio: master (first call)", deadline: "2027-03-31", daysLeft: 120 }, { kind: "admission", id: "e1", title: "Estimate", deadline: "2027-05-01", daysLeft: 150, isEstimate: true }];
    const ui = { EmptyState: "EmptyState", Skeleton: "Skeleton", ScreenHeader: "ScreenHeader" };
    const tokens = { color: new Proxy({}, { get: () => "#111" }), font: new Proxy({}, { get: () => "f" }), MAX_FONT_SCALE: 1.3 };
    const load = H.loader({ react: React, "react-native": rn, "react-native-safe-area-context": { SafeAreaView: "SafeAreaView" }, "@react-navigation/native": { useFocusEffect: (cb) => React.useEffect(cb, [cb]) }, "@expo/vector-icons": { Ionicons: "Ionicons" }, "../ui": ui, "../theme/tokens": tokens, "./admissionsApi": { savedMine: async () => items } });
    const Saved = load(path.join(H.SRC, "admissions", "SavedDeadlinesScreen.js"));
    const navs = [];
    const m = mount(React.createElement(Saved.default, { navigation: { navigate: (n, p) => navs.push({ n, p }) } }));
    await H.tick(20); m.rerender();
    const list = H.find(m.tree, (n) => n.type === "FlatList");
    ok(list.props.data.length === 3, "three saved deadlines");
    ok(Saved.whenText(items[0]) === "closes in 3 days (4 Dec 2026)" && Saved.whenText(items[2]) === "dates not confirmed yet" && Saved.whenText({ daysLeft: 1, deadline: "2027-01-02" }) === "closes tomorrow (2 Jan 2027)", "when text");
    mount(list.props.renderItem({ item: items[0] })).tree.props.onPress();
    mount(list.props.renderItem({ item: items[1] })).tree.props.onPress();
    ok(navs[0].n === "Exchange" && navs[0].p.openProgramId === "p1" && navs[1].n === "AdmissionDetail" && navs[1].p.id === "a1", "taps: the programme in study abroad, the admission's detail");
    ok(/14, 7 and 1 days/.test(H.textOf(m.tree)), "says when reminders come");
  }

  console.log("-- wiring");
  const ex = H.read("app/src/components/ExchangeScreen.js");
  ok(/const \[admissionsOn, setAdmissionsOn\] = useState\(false\);/.test(ex) && /Admissions\.enabled\(\)\.then\(\(on\) => \{ if \(!live\) return; setAdmissionsOn\(!!on\); if \(on\) loadSaved\(\); \}\)/.test(ex), "study abroad: off until the flag says on; the saved list only then");
  ok(/if \(isGuest\) \{ setAdmissionsOn\(false\); return undefined; \}/.test(ex), "guests never see it");
  ok(/\{admissionsOn && \(\s*<View style=\{EX\.tabs\}/.test(ex) && /right=\{admissionsOn \? <HeaderIconButton icon="bookmark-outline" label="saved deadlines"/.test(ex) && /\{admissionsOn && \(\s*<TouchableOpacity\s*onPress=\{\(\) => toggleSave\('scholarship', item\._id\)\}/.test(ex), "the tab, the saved button and the scholarship bookmark are behind the flag");
  ok(/<Ionicons name="arrow-forward" size=\{16\} color=\{T\.ink\} \/>/.test(ex), "the details action shows an arrow with either flag setting");
  const routes = H.read("app/src/navigation/routes.js");
  const nav = H.read("app/src/navigation/DrawerNavigator.js");
  ok(/"Exchange", "AdmissionDetail", "SavedDeadlines"/.test(routes) && /AdmissionDetail: "Exchange", SavedDeadlines: "Exchange"/.test(routes), "routes: in the home stack, back goes to study abroad");
  ok(/<HS\.Screen name="AdmissionDetail" component=\{AdmissionDetailScreen\} \/>/.test(nav) && /<HS\.Screen name="SavedDeadlines" component=\{SavedDeadlinesScreen\} \/>/.test(nav), "screens registered (push / bell taps: AdmissionDetail { id }, SavedDeadlines, Exchange { openProgramId })");
  done();
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
