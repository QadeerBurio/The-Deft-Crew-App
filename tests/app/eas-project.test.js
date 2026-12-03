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
    for (const k of ["EAS_BUILD", "EAS_BUILD_PROFILE", "META_APP_ID", "META_CLIENT_TOKEN", "SENTRY_AUTH_TOKEN", "SENTRY_ORG", "SENTRY_PROJECT"]) delete process.env[k];
    Object.assign(process.env, env);
    const w = console.warn; console.warn = () => {};
    try { checkConfig(cfgFn({ config: JSON.parse(JSON.stringify(appJson)) }), label); }
    finally { console.warn = w; process.env = keep; }
  }

  console.log("── nothing else sets them");
  const cfgSrc = H.read("app.config.js");
  ok(!/\bowner\s*:|projectId|u\.expo\.dev|\bslug\s*:/.test(cfgSrc), "app.config.js doesn't set owner, slug, projectId or updates.url");
  const eas = H.read("eas.json");
  ok(!/projectId|"owner"|u\.expo\.dev|112506b0/.test(eas), "eas.json doesn't either");

  done();
})();
