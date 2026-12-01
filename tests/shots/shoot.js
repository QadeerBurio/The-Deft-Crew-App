// tests/shots/shoot.js — screenshots of the real resume screens (resume full fix), rendered with react-native-web in
// headless Chrome at a phone's size (390 × 844, 2×). There is no emulator on the build machine, so this is the app's
// own screen code on the web renderer, with native-only modules stubbed (tests/shots/stubs.js) and sample data (made-up
// people). The page meter's number is measured first in the same Chrome on the real resume HTML.
//   node tests/shots/shoot.js <outDir>      (webpack from the admin repo: ADMIN_DIR or ../rb-admin / ../edu-boost)
const fs = require("fs");
const os = require("os");
const path = require("path");
const Module = require("module");
const H = require("../app/harness");
const APP = H.APP;
const OUT = path.resolve(process.argv[2] || path.join(os.tmpdir(), "tdc-shots"));
const ADMIN = [process.env.ADMIN_DIR, path.join(APP, "..", "rb-admin"), path.join(APP, "..", "edu-boost")].find((d) => d && fs.existsSync(path.join(d, "node_modules", "webpack")));
if (!ADMIN) { console.log("no webpack found (set ADMIN_DIR to the admin portal repo)"); process.exit(1); }
const reqA = Module.createRequire(path.join(ADMIN, "package.json"));
const webpack = reqA("webpack");
const { launch } = require("../templates/browser");
const R = require(path.join(H.SRC, "utils", "resumeRender.js"));
const F = require("../templates/fonts-node");

const BUILD = fs.mkdtempSync(path.join(os.tmpdir(), "tdc-shots-build-"));
const STUBS = path.join(__dirname, "stubs.js").replace(/\\/g, "/");
// each replaced module → what it exports (from stubs.js)
const MODS = {
  "@expo/vector-icons": "export { Ionicons, MaterialIcons, MaterialCommunityIcons, FontAwesome, Feather } from 'STUBS';",
  "react-native-safe-area-context": "export { SafeAreaView, SafeAreaProvider, useSafeAreaInsets } from 'STUBS';",
  "react-native-keyboard-controller": "export { KeyboardAvoidingView, KeyboardStickyView, KeyboardAwareScrollView, KeyboardProvider } from 'STUBS';",
  "react-native-webview": "export { WebView } from 'STUBS'; export { WebView as default } from 'STUBS';",
  "@react-navigation/native": "export { useNavigation, useRoute, usePreventRemove, useFocusEffect, useIsFocused, NavigationContainer } from 'STUBS';",
  "@react-native-async-storage/async-storage": "export { AsyncStorage as default } from 'STUBS';",
  "expo-document-picker": "export { getDocumentAsync } from 'STUBS';",
  "expo-av": "export { Audio } from 'STUBS';",
  "expo-file-system/legacy": "export const deleteAsync = async () => {}; export const readAsStringAsync = async () => ''; export const cacheDirectory = '';",
  "expo-asset": "export const Asset = { fromModule: () => ({ downloadAsync: async () => {}, uri: '' }) };",
  "expo-haptics": "export const impactAsync = async () => {}; export const notificationAsync = async () => {}; export const ImpactFeedbackStyle = {}; export const NotificationFeedbackType = {};",
  "expo-image": "export { Image } from 'react-native';",
  "@tanstack/react-query": "export const useQuery = () => ({ data: null }); export const useQueryClient = () => ({ invalidateQueries() {} });",
};
const APPMODS = [ // app files replaced by request ending
  [/context[\\/]ResumeContext(\.js)?$/, "export { ResumeContext } from 'STUBS';"],
  [/context[\\/]AuthContext(\.js)?$/, "export { AuthContext } from 'STUBS';"],
  [/hooks[\\/]useFlag(\.js)?$/, "export { useFlag as default } from 'STUBS';"],
  [/analytics[\\/]funnel(\.js)?$/, "export { funnel } from 'STUBS';"],
  [/analytics[\\/]metaEvents(\.js)?$/, "export { metaEvents } from 'STUBS';"],
  [/api[\\/]profileApi(\.js)?$/, "export { getMyProfessionalProfile } from 'STUBS';"],
  [/api[\\/]appFlags(\.js)?$/, "export { knownFlag, flagOn, subscribeFlags } from 'STUBS';"],
  [/api[\\/]api(\.js)?$/, "export { api as default } from 'STUBS';"],
  [/resume[\\/]finishMoment(\.js)?$/, "export { finishShown, markFinishShown } from 'STUBS';"],
  [/resume[\\/]finishApi(\.js)?$/, "export { hiddenTemplates, templateOutcomes } from 'STUBS';"],
  [/guest[\\/]GuestGate(\.js)?$/, "export { useGuestGate } from 'STUBS';"],
  [/lib[\\/]tdcSounds(\.js)?$/, "export const soundTap = () => {}; export const soundSuccess = () => {}; export default {};"],
  [/utils[\\/]resumeFiles(\.js)?$/, `import { renderResumeHTML } from '${path.join(H.SRC, "utils", "resumeRender.js").replace(/\\/g, "/")}';
export const nativePdfView = () => null; export const canSaveToFilesDialog = () => false;
export const makeResumePdf = async () => ({}); export const saveResumePdf = async () => ({}); export const shareResumePdf = async () => ({}); export const openSavedPdf = async () => true;
export const resumeHtml = (r) => renderResumeHTML(r, r.template); export const resumeHtmlAsync = async (r) => renderResumeHTML(r, r.template);`],
  [/api[\\/]resumeApi(\.js)?$/, "export default { getResume: async (id) => ({ success: true, data: (window.__scene.resumes || []).find((r) => r._id === id) }) };"],
];
const stubFile = (code, i) => { const f = path.join(BUILD, `stub-${i}.js`); fs.writeFileSync(f, code.replace(/STUBS/g, STUBS)); return f; };
const alias = { "react-native$": path.join(APP, "node_modules", "react-native-web"), react: path.join(APP, "node_modules", "react"), "react-dom": path.join(APP, "node_modules", "react-dom") };
Object.entries(MODS).forEach(([k, code], i) => { alias[`${k}$`] = stubFile(code, `m${i}`); });
const appStubs = APPMODS.map(([re, code], i) => [re, stubFile(code, `a${i}`)]);
// any other native-only package: an empty module (nothing on these screens calls it while rendering)
const GENERIC = stubFile("export default {}; export const noop = () => {};", "generic");
const NATIVE = /^(expo|expo-[\w-]+|react-native-(?!web)[\w-]+|@react-native[\w-]*\/[\w-]+|@shopify\/[\w-]+|@stripe\/[\w-]+|@expo\/(?!vector-icons)[\w-]+)(\/.*)?$/;

async function build() {
  const entry = path.join(__dirname, "scenes.js");
  const config = {
    mode: "development", devtool: false, entry, target: "web",
    output: { path: BUILD, filename: "bundle.js" },
    resolve: { extensions: [".web.js", ".js", ".jsx", ".json"], alias, modules: [path.join(APP, "node_modules"), path.join(ADMIN, "node_modules")], fallback: { fs: false, path: false, crypto: false } },
    resolveLoader: { modules: [path.join(ADMIN, "node_modules")] },
    module: { rules: [
      { test: /\.(png|jpe?g|gif|webp|ttf|otf|wav|mp3)$/i, type: "asset/inline" },
      { test: /\.jsx?$/, exclude: (p) => /node_modules/.test(p) && !/react-native-web/.test(p), use: { loader: reqA.resolve("babel-loader"), options: { babelrc: false, configFile: false, sourceType: "unambiguous", presets: [[reqA.resolve("babel-preset-react-app"), { runtime: "classic" }]] } } },
    ] },
    plugins: [
      new webpack.DefinePlugin({ __DEV__: false, "process.env.NODE_ENV": JSON.stringify("development"), "process.env.EXPO_OS": JSON.stringify("web") }),
      new webpack.NormalModuleReplacementPlugin(/.*/, (res) => {
        if (!res.request) return;
        const hit = appStubs.find(([re]) => re.test(res.request) && !res.context.includes(path.join("tests", "shots")));
        if (hit) { res.request = hit[1]; return; }
        // only what the app's own code imports (a library such as react-native-web keeps its real dependencies)
        if (NATIVE.test(res.request) && !(res.request in MODS) && !/node_modules/.test(res.context)) res.request = GENERIC;
      }),
    ],
    performance: { hints: false },
  };
  process.env.BABEL_ENV = "development"; process.env.NODE_ENV = "development";
  await new Promise((ok, no) => webpack(config, (err, stats) => { if (err) return no(err); if (stats.hasErrors()) return no(new Error(stats.toString({ all: false, errors: true }).slice(0, 4000))); ok(); }));
  const face = (family, file) => `@font-face { font-family: '${family}'; src: url(data:font/ttf;base64,${fs.readFileSync(path.join(APP, "node_modules", file)).toString("base64")}) format('truetype'); }`;
  const fonts = [face("DMSans_400Regular", "@expo-google-fonts/dm-sans/400Regular/DMSans_400Regular.ttf"), face("DMSans_500Medium", "@expo-google-fonts/dm-sans/500Medium/DMSans_500Medium.ttf"), face("DMSans_600SemiBold", "@expo-google-fonts/dm-sans/600SemiBold/DMSans_600SemiBold.ttf"), face("DMSans_700Bold", "@expo-google-fonts/dm-sans/700Bold/DMSans_700Bold.ttf"), face("Outfit_800ExtraBold", "@expo-google-fonts/outfit/800ExtraBold/Outfit_800ExtraBold.ttf"), face("Outfit_700Bold", "@expo-google-fonts/outfit/700Bold/Outfit_700Bold.ttf")].join("\n");
  fs.writeFileSync(path.join(BUILD, "index.html"), `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=390"><style>${fonts} html,body,#root{height:100%;margin:0;background:#F5F2EA} #root{display:flex}</style></head><body><div id="root"></div><script>window.process = { env: { NODE_ENV: "development" } };</script><script src="bundle.js"></script></body></html>`);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  await build();
  const browser = await launch();
  const page = await browser.newPage();
  const logs = [];
  page.on("pageerror", (e) => logs.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") logs.push(`console: ${m.text().slice(0, 300)}`); });
  // the page meter's numbers, measured on the real resume HTML first (the same measurement the app makes)
  const { SCENES } = require("./data");
  const measure = async (resume) => {
    await page.setViewport({ width: 900, height: 1200 });
    await page.setContent(F.htmlWithFonts(resume, resume.template || "modern_ats"), { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => { delete window.__tdcPage; });
    await page.evaluate(R.measureScript(R.pageBox(resume.template || "modern_ats", {}, resume)));
    return page.waitForFunction(() => window.__tdcPage, { timeout: 5000 }).then((h) => h.jsonValue());
  };
  const made = [];
  const only = process.env.SHOTS ? process.env.SHOTS.split(",") : null; // SHOTS=a,b: only these scenes (and no templates)
  for (const sc of SCENES) {
    if (only && !only.includes(sc.id)) continue;
    const pageM = sc.measure ? await measure(sc.measure) : null;
    await page.setViewport({ width: 390, height: sc.height || 844, deviceScaleFactor: 2 });
    await page.goto("about:blank");
    await page.goto(`file:///${path.join(BUILD, "index.html").replace(/\\/g, "/")}?${sc.id}`, { waitUntil: "load" });
    await page.evaluate((p) => { window.__measured = p; }, pageM);
    await page.evaluate(`window.__start && window.__start(${JSON.stringify(sc.id)})`);
    await new Promise((r) => setTimeout(r, 500));
    for (const step of sc.steps || []) {
      if (step.click) await page.evaluate((t) => { const el = [...document.querySelectorAll("[role=button],div,button")].reverse().find((e) => (e.getAttribute("aria-label") || "").startsWith(t) || e.textContent.trim() === t); if (el) el.click(); }, step.click);
      if (step.type) await page.evaluate(([label, v]) => { const i = [...document.querySelectorAll("input,textarea")].find((e) => (e.getAttribute("aria-label") || "") === label || e.placeholder === label); if (i) { const set = Object.getOwnPropertyDescriptor(i.constructor.prototype, "value").set; set.call(i, v); i.dispatchEvent(new Event("input", { bubbles: true })); } }, step.type);
      await new Promise((r) => setTimeout(r, step.wait || 350));
    }
    if (sc.scroll) await page.evaluate((y) => { const els = [...document.querySelectorAll("div")].filter((d) => d.scrollHeight > d.clientHeight + 20 && getComputedStyle(d).overflowY !== "visible"); els.forEach((d) => { d.scrollTop = y; }); }, sc.scroll);
    await new Promise((r) => setTimeout(r, 250));
    const errs = await page.evaluate(() => window.__errors || []);
    const file = path.join(OUT, `${sc.file}.png`);
    await page.screenshot({ path: file });
    made.push({ file, title: sc.title, errors: errs });
    if (logs.length) console.log(`   ${logs.splice(0).slice(0, 4).join("\n   ")}`);
    console.log(`${path.basename(file)}  ${sc.title}${pageM ? `  (page measured: ${Math.round(pageM.fill * 100)}%)` : ""}${errs.length ? `  ERRORS: ${errs.join(" | ")}` : ""}`);
  }
  // six sample templates, from the real renderer (the same HTML the phone prints), the FULL sample resume
  const SIZES = require("../templates/sizes");
  await page.setViewport({ width: 900, height: 1200, deviceScaleFactor: 1.5 });
  for (const id of only ? [] : ["campus", "harvard", "dev_stack", "clinical", "portfolio", "executive_side"]) {
    await page.setContent(F.htmlWithFonts(id === "campus" || id === "portfolio" ? SIZES.NORMAL : SIZES.FULL, id), { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    const file = path.join(OUT, `template-${id}.png`);
    await (await page.$("main.page")).screenshot({ path: file });
    const t = R.REGISTRY.find((x) => x.id === id);
    made.push({ file, title: `${t.name} (${R.COLLECTIONS[t.collection]}, ${t.ats === "safe" ? "ATS-safe" : "design"})` });
    console.log(`${path.basename(file)}  ${t.name}`);
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, "index.json"), JSON.stringify(made, null, 2));
  fs.rmSync(BUILD, { recursive: true, force: true });
})().catch((e) => { console.error("CRASH", e.message || e); process.exit(1); });
