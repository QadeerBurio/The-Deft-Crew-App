// fix/app-size (1.3.2): three native packages that nothing imports are gone, and preview APKs carry one CPU type.
//   - react-native-webrtc (about 5 MB download / 11 MB installed per phone), @stripe/stripe-react-native (Stripe and the
//     Jetpack Compose it pulled in: about 8-10 MB / 20-25 MB), @react-native-google-signin/google-signin (small)
//   - preview: arm64-v8a only (ORG_GRADLE_PROJECT_reactNativeArchitectures), production: all four (Play sends each phone
//     only its own)
// This fails if one of them comes back (in package.json, or imported anywhere in the app) or the preview / production
// CPU settings change. Adding one back needs the owner's decision: update this test with it.
//   node tests/app/app-size.test.js
const fs = require("fs");
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();
const ROOT = path.join(__dirname, "..", "..");

const REMOVED = ["react-native-webrtc", "@stripe/stripe-react-native", "@react-native-google-signin/google-signin"];
const ARCH = "ORG_GRADLE_PROJECT_reactNativeArchitectures";

const walk = (d, out = []) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name.startsWith(".")) continue;
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p, out); else if (/\.(js|jsx|ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
};

(() => {
  console.log("── package.json / package-lock.json");
  const pkg = JSON.parse(H.read("package.json"));
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  for (const name of REMOVED) ok(!(name in deps), `${name} isn't a dependency`);
  const lock = JSON.parse(H.read("package-lock.json"));
  for (const name of REMOVED) ok(!lock.packages?.[`node_modules/${name}`], `${name} isn't in package-lock.json`);
  const doctorExclude = pkg.expo?.doctor?.reactNativeDirectoryCheck?.exclude || [];
  ok(!doctorExclude.some((n) => REMOVED.includes(n)), "no expo-doctor exclude entry left for a removed package", JSON.stringify(doctorExclude));

  console.log("── nothing imports them");
  const files = ["App.js", "index.js"].map((f) => path.join(ROOT, f)).concat(walk(path.join(ROOT, "app")), walk(path.join(ROOT, "components")));
  const re = new RegExp(`(from\\s*|require\\(\\s*|import\\(\\s*)['"](${REMOVED.map((n) => n.replace(/[/.]/g, "\\$&")).join("|")})(/[^'"]*)?['"]`);
  const hits = files.filter((f) => fs.existsSync(f) && re.test(fs.readFileSync(f, "utf8"))).map((f) => path.relative(ROOT, f));
  ok(hits.length === 0, `no app file imports them (${files.length} files checked)`, hits.join(", "));

  console.log("── app.json plugins");
  const appJson = JSON.parse(H.read("app.json")).expo;
  const plugins = (appJson.plugins || []).map((p) => (Array.isArray(p) ? p[0] : p));
  ok(!plugins.some((p) => REMOVED.includes(p)), "no config plugin entry for them", plugins.join(", "));
  ok(appJson.version === "1.3.6", "version 1.3.6 (the release Android and iOS both build: 18 Dec 2026)", appJson.version);

  console.log("── eas.json: CPU types");
  const eas = JSON.parse(H.read("eas.json"));
  const preview = eas.build?.preview || {};
  const production = eas.build?.production || {};
  ok(preview.android?.env?.[ARCH] === "arm64-v8a", "preview APKs: arm64-v8a only", JSON.stringify(preview.android?.env));
  ok(preview.android?.buildType === "apk", "preview still builds an APK");
  const prodArch = [production.env?.[ARCH], production.android?.env?.[ARCH]].filter(Boolean);
  ok(prodArch.length === 0, "production sets no CPU limit (all four types; Play splits per phone)", JSON.stringify(prodArch));
  ok(production.android?.buildType === "app-bundle", "production builds an AAB (app-bundle)", production.android?.buildType);
})();

done();
