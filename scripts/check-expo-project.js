#!/usr/bin/env node
// fix/expo-project-guard: app.json must point at the one Expo project the store builds use, d14cdf3a (@aqkhan621/tdc).
// It was changed to another project (@aqkhan622/Testting) twice (8 and 13 Dec 2026), so builds and updates went to
// different projects. The pre-commit hook (.githooks/pre-commit, installed by `npm install` / `npm ci` through
// "prepare") runs this on the app.json being committed; tests/app/eas-project.test.js runs the same check in the gate.
// To try the app on another Expo account, use a git-ignored app.config.local.js (README), never app.json.
//   node scripts/check-expo-project.js            checks app.json on disk
//   node scripts/check-expo-project.js --staged   checks the app.json staged for the next commit (the hook)
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const EXPECTED = Object.freeze({ owner: "aqkhan621", slug: "tdc", projectId: "d14cdf3a-2494-4d4f-bee0-90f862bf3389", updatesUrl: "https://u.expo.dev/d14cdf3a-2494-4d4f-bee0-90f862bf3389" });
// fix/ios-project-id (18 Dec 2026): eas-cli logged into another account rewrote the working copy's app.json to
// @aqkhan622/Testting (112506b0) a third time, this time updates.url too, and an iOS build went there. Never in any
// tracked config: the old project's id or account, nor any other project's update URL / id.
const FORBIDDEN = Object.freeze(["112506b0", "aqkhan622"]);
const MESSAGE = "app.json points to another Expo project, revert it before committing";

/** owner / slug / projectId / updates.url of an app.json text (only these are ever read or printed) */
function projectOf(text) {
  const e = (JSON.parse(text) || {}).expo || {};
  return { owner: e.owner, slug: e.slug, projectId: e.extra?.eas?.projectId, updatesUrl: e.updates?.url };
}

/** any trace of another Expo project in a config text: the old project / account, another u.expo.dev id or projectId */
function strayRefs(text, name = "app.json") {
  const out = [];
  for (const f of FORBIDDEN) if (text.includes(f)) out.push(`${name} mentions ${f} (another Expo project / account)`);
  for (const m of text.matchAll(/u\.expo\.dev\/([0-9a-f-]{8,})/gi)) if (m[1] !== EXPECTED.projectId) out.push(`${name}: an update URL for another project (${m[1].slice(0, 8)}…), e.g. an iOS EXUpdatesURL`);
  for (const m of text.matchAll(/"?projectId"?\s*:\s*["']([0-9a-f-]{36})["']/gi)) if (m[1] !== EXPECTED.projectId) out.push(`${name}: projectId ${m[1].slice(0, 8)}… (expected ${EXPECTED.projectId.slice(0, 8)}…)`);
  return [...new Set(out)];
}

/**
 * The resolved Expo config, pinned to the one project whatever app.json or app.config.local.js says (owner, slug,
 * extra.eas.projectId, updates.url, and an iOS EXUpdatesURL if one is set). → { config, changed: ["owner", ...] }
 */
function pinProject(config) {
  const c = { ...config, extra: { ...(config.extra || {}), eas: { ...((config.extra || {}).eas || {}) } }, updates: { ...(config.updates || {}) } };
  const changed = [];
  if (c.owner !== EXPECTED.owner) { changed.push("owner"); c.owner = EXPECTED.owner; }
  if (c.slug !== EXPECTED.slug) { changed.push("slug"); c.slug = EXPECTED.slug; }
  if (c.extra.eas.projectId !== EXPECTED.projectId) { changed.push("extra.eas.projectId"); c.extra.eas.projectId = EXPECTED.projectId; }
  if (c.updates.url !== EXPECTED.updatesUrl) { changed.push("updates.url"); c.updates.url = EXPECTED.updatesUrl; }
  const plist = c.ios && c.ios.infoPlist;
  if (plist && plist.EXUpdatesURL !== undefined && plist.EXUpdatesURL !== EXPECTED.updatesUrl) {
    changed.push("ios.infoPlist.EXUpdatesURL");
    c.ios = { ...c.ios, infoPlist: { ...plist, EXUpdatesURL: EXPECTED.updatesUrl } };
  }
  return { config: c, changed };
}

/** [] when the app.json text points at the right project, else one line per key that differs */
function problemsIn(text) {
  let got;
  try { got = projectOf(text); } catch (e) { return [`app.json is not valid JSON (${e.name})`]; }
  const fields = Object.keys(EXPECTED).filter((k) => got[k] !== EXPECTED[k]).map((k) => `${k}: ${JSON.stringify(got[k] ?? null)} (expected ${JSON.stringify(EXPECTED[k])})`);
  return [...fields, ...strayRefs(text, "app.json").filter((s) => !fields.length || !/projectId|update URL/.test(s))];
}

/** the other tracked config files: no trace of another project (eas.json, app.config.js) */
const OTHER_CONFIG = ["eas.json", "app.config.js"];
const problemsInOther = (name, text) => strayRefs(text, name);

function stagedFile(root, name) {
  // nothing staged for the file → nothing to check (a commit that doesn't touch it can't change it)
  const staged = execFileSync("git", ["diff", "--cached", "--name-only", "--", name], { cwd: root, encoding: "utf8" }).trim();
  if (!staged) return null;
  return execFileSync("git", ["show", `:${name}`], { cwd: root, encoding: "utf8", maxBuffer: 16 << 20 });
}
const stagedAppJson = (root) => stagedFile(root, "app.json");

if (require.main === module) {
  const root = path.join(__dirname, "..");
  const staged = process.argv.includes("--staged");
  const read = (name) => (staged ? stagedFile(root, name) : fs.existsSync(path.join(root, name)) ? fs.readFileSync(path.join(root, name), "utf8") : null);
  const text = read("app.json");
  const problems = [...(text === null ? [] : problemsIn(text))];
  for (const name of OTHER_CONFIG) { const t = read(name); if (t !== null) problems.push(...problemsInOther(name, t)); }
  if (problems.length) {
    console.error(`\n${MESSAGE}.`);
    for (const p of problems) console.error(`  ${p}`);
    console.error(`  The app's Expo project is @${EXPECTED.owner}/${EXPECTED.slug} (${EXPECTED.projectId}).`);
    console.error("  To test on another Expo account, use a git-ignored app.config.local.js (see README).\n");
    process.exit(1);
  }
}

module.exports = { EXPECTED, FORBIDDEN, MESSAGE, problemsIn, problemsInOther, projectOf, strayRefs, pinProject };
