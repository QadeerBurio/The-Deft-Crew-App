// fix/expo-project-guard: run by "prepare" (npm install / npm ci). Points git at the repo's hooks (.githooks), so the
// pre-commit check on app.json's Expo project runs for everyone. Never fails the install: outside a git checkout
// (an EAS build worker, a tarball) or when git is missing it does nothing.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const root = path.join(__dirname, "..");
try {
  if (!fs.existsSync(path.join(root, ".githooks", "pre-commit"))) process.exit(0);
  const inside = execFileSync("git", ["rev-parse", "--is-inside-work-tree"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  if (inside !== "true") process.exit(0);
  execFileSync("git", ["config", "core.hooksPath", ".githooks"], { cwd: root, stdio: "ignore" });
} catch {
  // not a git checkout, or no git: nothing to install
}
