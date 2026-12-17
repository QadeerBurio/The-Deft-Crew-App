// fix/loyalty-boxes in the app: the Surprise Box no-show warning (2 in 30 days) and pause (3 → 7 days) from the
// listings reply, the "orders paused" alert, the hold countdown bar and what happens when it ends, the no-show
// explainer; loyalty rewards' "use by" date (none for older rewards) and "how to use your reward", and the
// "reward expired" history row.
//   node tests/app/loyalty-boxes.test.js
const path = require("path");
const fs = require("fs");
const Module = require("module");
const APP = require("../paths").APP;
const reqApp = Module.createRequire(path.join(APP, "package.json"));
const babel = reqApp("@babel/core");
let failed = 0, passed = 0;
const ok = (c, l, x = "") => { c ? passed++ : failed++; console.log(`${c ? "ok  " : "FAIL"}  ${l}${!c && x ? "  → " + String(x).slice(0, 300) : ""}`); };
const read = (rel) => fs.readFileSync(path.join(APP, rel), "utf8");
const load = (rel) => {
  const code = babel.transformSync(read(rel), { filename: path.join(APP, rel), babelrc: false, configFile: false, plugins: [reqApp.resolve("@babel/plugin-transform-modules-commonjs")] }).code;
  const m = { exports: {} };
  new Function("module", "exports", "require", code)(m, m.exports, reqApp);
  return m.exports;
};

// ---- loyalty: use by + how to use ----
const rt = load("app/src/loyalty/rewardText.js");
ok(rt.rewardUseBy({ expiresAt: "2027-02-14T10:00:00Z" }) === "use by 14 Feb", "a reward with an end: \"use by 14 Feb\"", rt.rewardUseBy({ expiresAt: "2027-02-14T10:00:00Z" }));
ok(rt.rewardUseBy({ expiresAt: null }) === "" && rt.rewardUseBy({}) === "" && rt.rewardUseBy(null) === "", "older rewards (no end): nothing shown");
ok(/show your tdc qr at the counter/.test(rt.HOW_TO_USE) && /don't need a code/.test(rt.HOW_TO_USE), "how to use: the QR at the counter, no code");
const card = read("app/src/components/LoyaltyCard.js");
ok(/from "\.\.\/loyalty\/rewardText"/.test(card) && /rewardUseBy\(s\.available\)/.test(card) && /testID="reward-how-to"/.test(card), "brand loyalty card: use-by next to the waiting reward, and how to use it");
const visits = read("app/src/components/LoyaltyVisits.js");
ok(/rewardUseBy\(c\.readyReward \|\| c\.stamps\?\.available\)/.test(visits) && /HOW_TO_USE/.test(visits), "my loyalty: use-by and how to use it on a card with a reward ready");
ok(/"reward-expired": \{ label: "reward expired"/.test(visits) && /reward expired: /.test(visits), "my loyalty: an expired reward shows in the history");

// ---- surprise box: no-shows, pause, hold countdown ----
const sb = read("app/src/screens/SurpriseBoxes.js");
ok(/setNoShow\(d\?\.noShow \|\| null\)/.test(sb), "the listings reply's no-show standing is kept");
ok(/noShow\?\.paused/.test(sb) && /surprise box orders are paused/.test(sb) && /noShow\.paused\.message/.test(sb) && /accessibilityRole="alert"/.test(sb), "paused: a banner with the server's message (end date in Karachi time), read out as an alert");
ok(/!noShow\?\.paused && !!noShow\?\.warning/.test(sb), "2 no-shows: the friendly warning (only when not paused)");
ok(/e\.code === "ORDERS_PAUSED" \? "surprise box orders paused"/.test(sb), "a hold refused while paused: \"surprise box orders paused\" with the reason");
ok(/styles\.timerBar/.test(sb) && /secondsLeft \/ 600/.test(sb) && /secondsLeft < 120 && \{ backgroundColor: T\.danger \}/.test(sb), "the hold: a countdown bar for the 10 minutes, red in the last 2");
ok(/after that the box goes back on sale for everyone/.test(sb), "…and what happens when it ends");
ok(/hold\.noShowWarning/.test(sb), "the hold screen repeats the no-show warning");
ok(/export function NoShowExplainer/.test(sb) && /3 in 30 days: surprise box orders pause for 7 days/.test(sb) && /cancel in the app up to 30 minutes before pickup starts; that never counts/.test(sb), "the no-show explainer: what it is, the 2 / 3 rule, how to avoid it");
ok((sb.match(/<NoShowExplainer \/>/g) || []).length === 2, "…shown with a no-show order and with a pause");
ok(!/\bconsole\.log\(/.test(sb), "no console logging");

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
