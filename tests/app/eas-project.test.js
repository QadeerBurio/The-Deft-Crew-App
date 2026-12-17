// fix/eas-project: one Expo project, d14cdf3a (@aqkhan621/tdc), the one the store builds listen to for updates.
// Until 3 Dec 2026 app.json pointed at two: owner / projectId at 112506b0 (@aqkhan622/Testting) while updates.url
// asked d14cdf3a, so a build from this checkout landed in one project and its phones asked the other for updates
// (and an `eas update` from here never reached them). This fails if they ever point at different projects again,
// or move off these values (a change needs the owner's decision: update this test with it).
//   node tests/app/eas-project.test.js
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();
const ROOT = path.join(__dirname, "..", "..");

const PROJECT_ID = "d14cdf3a-2494-4d4f-bee0-90f862bf3389";
const OWNER = "aqkhan621";
const SLUG = "tdc";
const UPDATES_URL = `https://u.expo.dev/${PROJECT_ID}`;
const OLD_PROJECT = "112506b0-7553-4a1b-afeb-6a37019cc15f"; // @aqkhan622/Testting: not used by the app any more

const idInUrl = (url) => (String(url || "").match(/^https:\/\/u\.expo\.dev\/([0-9a-f-]{36})$/i) || [])[1] || null;

function checkConfig(e, label) {
  ok(e.owner === OWNER, `${label}: owner ${OWNER}`, e.owner);
  ok(e.slug === SLUG, `${label}: slug ${SLUG} (the EAS project's slug: @${OWNER}/${SLUG})`, e.slug);
  ok(e.extra?.eas?.projectId === PROJECT_ID, `${label}: extra.eas.projectId ${PROJECT_ID}`, e.extra?.eas?.projectId);
  ok(e.updates?.url === UPDATES_URL, `${label}: updates.url on the same project`, e.updates?.url);
  ok(idInUrl(e.updates?.url) === e.extra?.eas?.projectId, `${label}: updates.url and projectId name the same project`, `${idInUrl(e.updates?.url)} vs ${e.extra?.eas?.projectId}`);
}

(() => {
  console.log("── app.json");
  const appJson = JSON.parse(H.read("app.json")).expo;
  checkConfig(appJson, "app.json");
  ok(!JSON.stringify(appJson).includes(OLD_PROJECT) && !/aqkhan622|Testting/.test(JSON.stringify(appJson)), "nothing in app.json points at the old project (112506b0, aqkhan622, Testting)");

  console.log("── what the builds read (app.config.js on top of app.json)");
  const cfgFn = require(path.join(ROOT, "app.config.js"));
  const cases = [
    ["local", {}],
    ["EAS preview", { EAS_BUILD: "true", EAS_BUILD_PROFILE: "preview" }],
    ["EAS production (Meta set)", { EAS_BUILD: "true", EAS_BUILD_PROFILE: "production", META_APP_ID: "123456789012345", META_CLIENT_TOKEN: "test-client-token" }],
  ];
  for (const [label, env] of cases) {
    const keep = { ...process.env };
    for (const k of ["EAS_BUILD", "EAS_BUILD_PROFILE", "META_APP_ID", "META_CLIENT_TOKEN", "SENTRY_AUTH_TOKEN", "SENTRY_ORG", "SENTRY_PROJECT", "EXPO_LOCAL_OVERRIDE"]) delete process.env[k];
    Object.assign(process.env, env);
    const w = console.warn; console.warn = () => {};
    try { checkConfig(cfgFn({ config: JSON.parse(JSON.stringify(appJson)) }), label); }
    finally { console.warn = w; process.env = keep; }
  }

  console.log("── nothing else sets them");
  const cfgSrc = H.read("app.config.js");
  // fix/ios-project-id: app.config.js pins them, only through scripts/check-expo-project.js pinProject (EXPECTED): no
  // owner / slug literal, no project id or update URL of its own
  ok(!/\bowner\s*:|u\.expo\.dev|\bslug\s*:|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/.test(cfgSrc) && /require\("\.\/scripts\/check-expo-project"\)\.pinProject\(cfg\)/.test(cfgSrc),
    "app.config.js sets owner, slug, projectId and updates.url only by pinning them to the one project (no values of its own)");
  const eas = H.read("eas.json");
  ok(!/projectId|"owner"|u\.expo\.dev|112506b0/.test(eas), "eas.json doesn't either");

  // fix/expo-project-guard: app.json was changed to @aqkhan622/Testting twice (8 and 13 Dec 2026). The pre-commit hook
  // blocks that commit; these checks keep the hook and its wiring in place (this test is the first step of `npm test`).
  console.log("── the pre-commit guard");
  const G = require(path.join(ROOT, "scripts", "check-expo-project.js"));
  ok(G.EXPECTED.owner === OWNER && G.EXPECTED.slug === SLUG && G.EXPECTED.projectId === PROJECT_ID, "the hook expects the same project as this test", JSON.stringify(G.EXPECTED));
  ok(G.MESSAGE === "app.json points to another Expo project, revert it before committing", "the hook's message", G.MESSAGE);
  ok(G.problemsIn(H.read("app.json")).length === 0, "the hook passes this app.json", G.problemsIn(H.read("app.json")).join("; "));
  const moved = JSON.parse(H.read("app.json"));
  moved.expo.owner = "aqkhan622"; moved.expo.slug = "Testting"; moved.expo.extra.eas.projectId = OLD_PROJECT;
  const found = G.problemsIn(JSON.stringify(moved));
  ok(found.length >= 3 && ["owner", "slug", "projectId"].every((k) => found.some((p) => p.startsWith(`${k}:`))) && found.some((p) => /mentions 112506b0/.test(p)), "the hook blocks an app.json moved to the old project (owner, slug and projectId each named, and the old id itself)", found.join("; "));
  for (const k of ["owner", "slug"]) {
    const one = JSON.parse(H.read("app.json")); one.expo[k] = "other";
    ok(G.problemsIn(JSON.stringify(one)).length === 1, `the hook blocks a change to ${k} alone`);
  }
  const noId = JSON.parse(H.read("app.json")); delete noId.expo.extra.eas.projectId;
  ok(G.problemsIn(JSON.stringify(noId)).length === 1, "the hook blocks a missing projectId");
  ok(/^projectId|not valid JSON/.test(G.problemsIn("{ not json")[0] || ""), "the hook blocks an app.json that isn't JSON");
  const hook = H.read(".githooks/pre-commit");
  ok(/^#!\/bin\/sh/.test(hook) && /node scripts\/check-expo-project\.js --staged \|\| exit 1/.test(hook), ".githooks/pre-commit runs the check on the staged app.json");
  ok(!hook.includes("\r"), ".githooks/pre-commit has LF line endings (sh)");
  ok(/^\.githooks\/\* text eol=lf$/m.test(H.read(".gitattributes")), ".gitattributes keeps the hooks LF on every checkout");
  const pkg = JSON.parse(H.read("package.json"));
  ok(pkg.scripts?.prepare === "node scripts/install-git-hooks.js", "npm install / npm ci install the hook (prepare)", pkg.scripts?.prepare);
  ok(/^node tests\/app\/eas-project\.test\.js && /.test(pkg.scripts?.test || ""), "npm test runs this check first", pkg.scripts?.test);
  ok(/core\.hooksPath/.test(H.read("scripts/install-git-hooks.js")) && /\.githooks/.test(H.read("scripts/install-git-hooks.js")), "the installer points git at .githooks");
  ok(/^app\.config\.local\.js\r?$/m.test(H.read(".gitignore")), "app.config.local.js (testing on another Expo account) is git-ignored");

  // app.config.local.js counts only with EXPO_LOCAL_OVERRIDE=1: a forgotten file can't move a build. Checked on a copy
  // of app.config.js in a temp folder next to a fake local file (never touches a real app.config.local.js here).
  console.log("── app.config.local.js only with EXPO_LOCAL_OVERRIDE=1");
  const fs = require("fs");
  const os = require("os");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tdc-local-override-"));
  const keepEnv = { ...process.env };
  const warnings = [];
  const w = console.warn;
  try {
    fs.copyFileSync(path.join(ROOT, "app.config.js"), path.join(tmp, "app.config.js"));
    // fix/ios-project-id: app.config.js pins the project with scripts/check-expo-project.js (next to it in the copy)
    fs.mkdirSync(path.join(tmp, "scripts"), { recursive: true });
    fs.copyFileSync(path.join(ROOT, "scripts/check-expo-project.js"), path.join(tmp, "scripts/check-expo-project.js"));
    const build = (envVal, withLocal) => {
      const local = path.join(tmp, "app.config.local.js");
      if (withLocal) fs.writeFileSync(local, 'module.exports = (c) => ({ ...c, owner: "someone-else", slug: "other", name: "tdc dev", extra: { ...c.extra, eas: { ...(c.extra || {}).eas, projectId: "00000000-0000-0000-0000-000000000000" } }, updates: { ...c.updates, url: "https://u.expo.dev/00000000-0000-0000-0000-000000000000" } });\n');
      else if (fs.existsSync(local)) fs.unlinkSync(local);
      for (const k of ["EAS_BUILD", "EAS_BUILD_PROFILE", "META_APP_ID", "META_CLIENT_TOKEN", "EXPO_LOCAL_OVERRIDE"]) delete process.env[k];
      if (envVal !== undefined) process.env.EXPO_LOCAL_OVERRIDE = envVal;
      const file = path.join(tmp, "app.config.js");
      delete require.cache[require.resolve(file)];
      for (const k of Object.keys(require.cache)) if (k.startsWith(tmp)) delete require.cache[k];
      warnings.length = 0;
      console.warn = (...a) => warnings.push(a.join(" "));
      try { return require(file)({ config: JSON.parse(JSON.stringify(appJson)) }); } finally { console.warn = w; }
    };
    const localWarn = () => warnings.filter((x) => /app\.config\.local\.js is ignored \(set EXPO_LOCAL_OVERRIDE=1 to use it\)/.test(x));
    let c = build(undefined, true);
    ok(c.owner === OWNER && c.slug === SLUG && c.extra?.eas?.projectId === PROJECT_ID, "file present, no EXPO_LOCAL_OVERRIDE: ignored, app.json's project", `${c.owner}/${c.slug} ${c.extra?.eas?.projectId}`);
    ok(localWarn().length === 1, "…with exactly one warning line", warnings.join(" | "));
    c = build("true", true);
    ok(c.owner === OWNER && localWarn().length === 1, "EXPO_LOCAL_OVERRIDE=true (not 1): still ignored, one warning", c.owner);
    c = build("1", true);
    // fix/ios-project-id: the override may change dev-only values, never the project (owner / slug / projectId / updates.url)
    ok(c.owner === OWNER && c.slug === SLUG && c.extra?.eas?.projectId === PROJECT_ID && c.updates?.url === `https://u.expo.dev/${PROJECT_ID}` && c.name === "tdc dev"
      && warnings.filter((x) => /WARNING: app\.config\.local\.js points at another Expo project \(owner, slug, extra\.eas\.projectId, updates\.url\)\. Ignored: this build uses @aqkhan621\/tdc/.test(x)).length === 1,
      "EXPO_LOCAL_OVERRIDE=1: the local file can't move the project (owner, slug, projectId, updates.url pinned; a loud warning); dev-only values pass (name)", `${c.owner}/${c.slug} ${warnings.join(" | ")}`);
    ok(c.extra?.meta && "enabled" in c.extra.meta, "…on top of app.config.js's own result (extra.meta kept)");
    c = build("1", false);
    ok(c.owner === OWNER && warnings.length === 0, "no file, EXPO_LOCAL_OVERRIDE=1: app.json's project, no warning", warnings.join(" | "));
    c = build(undefined, false);
    ok(c.owner === OWNER && warnings.length === 0, "no file, no variable: app.json's project, no warning");
    // fix/ios-project-id: an app.json rewritten by eas-cli (another account): every build still uses the one project
    const moved2 = JSON.parse(JSON.stringify(appJson));
    Object.assign(moved2, { owner: "aqkhan622", slug: "Testting", extra: { ...moved2.extra, eas: { projectId: OLD_PROJECT } }, updates: { ...moved2.updates, url: `https://u.expo.dev/${OLD_PROJECT}` }, ios: { ...moved2.ios, infoPlist: { ...(moved2.ios || {}).infoPlist, EXUpdatesURL: `https://u.expo.dev/${OLD_PROJECT}` } } });
    fs.rmSync(path.join(tmp, "app.config.local.js"), { force: true });
    for (const k of Object.keys(require.cache)) if (k.startsWith(tmp)) delete require.cache[k];
    warnings.length = 0; console.warn = (...a) => warnings.push(a.join(" "));
    delete process.env.EXPO_LOCAL_OVERRIDE;
    let c2;
    try { c2 = require(path.join(tmp, "app.config.js"))({ config: moved2 }); } finally { console.warn = w; }
    ok(c2.owner === OWNER && c2.slug === SLUG && c2.extra.eas.projectId === PROJECT_ID && c2.updates.url === `https://u.expo.dev/${PROJECT_ID}` && c2.ios.infoPlist.EXUpdatesURL === `https://u.expo.dev/${PROJECT_ID}`,
      "app.json rewritten to @aqkhan622/Testting (incl. updates.url and an iOS EXUpdatesURL): every platform still resolves to @aqkhan621/tdc (d14cdf3a)", JSON.stringify({ o: c2.owner, s: c2.slug }));
    ok(warnings.some((x) => /WARNING: app\.json points at another Expo project \(owner, slug, extra\.eas\.projectId, updates\.url, ios\.infoPlist\.EXUpdatesURL\)/.test(x)) && warnings.some((x) => /git restore app\.json/.test(x)),
      "…with a loud warning naming what was ignored and how to put app.json back", warnings.join(" | "));
    ok(!JSON.stringify(c2).includes(OLD_PROJECT) && !/aqkhan622/.test(JSON.stringify(c2)), "…and nothing of the old project is left in the resolved config");
  } finally {
    console.warn = w;
    process.env = keepEnv;
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  console.log("── fix/ios-project-id: the guard covers updates.url, iOS fields and every tracked config file");
  {
    const g = require(path.join(ROOT, "scripts/check-expo-project.js"));
    const base = JSON.parse(fs.readFileSync(path.join(ROOT, "app.json"), "utf8"));
    const withUrl = JSON.parse(JSON.stringify(base)); withUrl.expo.updates.url = `https://u.expo.dev/${OLD_PROJECT}`;
    ok(g.problemsIn(JSON.stringify(withUrl)).some((p) => /^updatesUrl:/.test(p)), "updates.url moved alone: blocked");
    const withPlist = JSON.parse(JSON.stringify(base)); withPlist.expo.ios.infoPlist = { ...withPlist.expo.ios.infoPlist, EXUpdatesURL: `https://u.expo.dev/${OLD_PROJECT}` };
    ok(g.problemsIn(JSON.stringify(withPlist)).some((p) => /update URL for another project/.test(p)), "an iOS-only EXUpdatesURL for another project: blocked");
    const withOther = JSON.parse(JSON.stringify(base)); withOther.expo.ios.config = { note: "aqkhan622" };
    ok(g.problemsIn(JSON.stringify(withOther)).some((p) => /mentions aqkhan622/.test(p)), "the old account anywhere in app.json (e.g. an ios.config field): blocked");
    ok(g.problemsInOther("eas.json", JSON.stringify({ build: { production: { ios: { env: { EXPO_PUBLIC_X: "https://u.expo.dev/" + OLD_PROJECT } } } } })).length > 0, "eas.json pointing at another project (an ios profile): blocked");
    ok(g.problemsIn(fs.readFileSync(path.join(ROOT, "app.json"), "utf8")).length === 0 && ["eas.json", "app.config.js"].every((n) => g.problemsInOther(n, fs.readFileSync(path.join(ROOT, n), "utf8")).length === 0),
      "the tracked app.json, eas.json and app.config.js are clean");
    ok(/node scripts\/check-expo-project\.js --staged/.test(fs.readFileSync(path.join(ROOT, ".githooks/pre-commit"), "utf8")) && /OTHER_CONFIG = \["eas\.json", "app\.config\.js"\]/.test(fs.readFileSync(path.join(ROOT, "scripts/check-expo-project.js"), "utf8")),
      "the pre-commit hook runs the guard on the staged app.json, eas.json and app.config.js");
  }

  done();
})();
