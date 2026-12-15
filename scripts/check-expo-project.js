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

const EXPECTED = Object.freeze({ owner: "aqkhan621", slug: "tdc", projectId: "d14cdf3a-2494-4d4f-bee0-90f862bf3389" });
const MESSAGE = "app.json points to another Expo project, revert it before committing";

/** owner / slug / projectId of an app.json text (only these three are ever read or printed) */
function projectOf(text) {
  const e = (JSON.parse(text) || {}).expo || {};
  return { owner: e.owner, slug: e.slug, projectId: e.extra?.eas?.projectId };
}

/** [] when the app.json text points at the right project, else one line per key that differs */
function problemsIn(text) {
  let got;
  try { got = projectOf(text); } catch (e) { return [`app.json is not valid JSON (${e.name})`]; }
  return Object.keys(EXPECTED).filter((k) => got[k] !== EXPECTED[k]).map((k) => `${k}: ${JSON.stringify(got[k] ?? null)} (expected ${JSON.stringify(EXPECTED[k])})`);
}

function stagedAppJson(root) {
  // nothing staged for app.json → nothing to check (a commit that doesn't touch it can't change it)
  const staged = execFileSync("git", ["diff", "--cached", "--name-only", "--", "app.json"], { cwd: root, encoding: "utf8" }).trim();
  if (!staged) return null;
  return execFileSync("git", ["show", ":app.json"], { cwd: root, encoding: "utf8", maxBuffer: 16 << 20 });
}

if (require.main === module) {
  const root = path.join(__dirname, "..");
  const text = process.argv.includes("--staged") ? stagedAppJson(root) : fs.readFileSync(path.join(root, "app.json"), "utf8");
  if (text === null) process.exit(0);
  const problems = problemsIn(text);
  if (problems.length) {
    console.error(`\n${MESSAGE}.`);
    for (const p of problems) console.error(`  ${p}`);
    console.error(`  The app's Expo project is @${EXPECTED.owner}/${EXPECTED.slug} (${EXPECTED.projectId}).`);
    console.error("  To test on another Expo account, use a git-ignored app.config.local.js (see README).\n");
    process.exit(1);
  }
}

module.exports = { EXPECTED, MESSAGE, problemsIn, projectOf };
