// fix/coach-v3-flow in the app's coach chat (screens/Resume/ResumeCoachChat.js): the "here's what i already have" card
// (each item with an edit that opens its builder step), the finish button (the server asks to confirm), "not applicable"
// items shown apart (never as missing), and the dev-only "coach v3 / v2" badge from what the server answered with.
// Every coach call still sends X-Resume-Client: coach-v3.
//   node tests/app/coach-v3-flow.test.js
const fs = require("fs");
const path = require("path");
const APP = require("../paths").APP;
let failed = 0, passed = 0;
const ok = (c, l, x = "") => { c ? passed++ : failed++; console.log(`${c ? "ok  " : "FAIL"}  ${l}${!c && x ? "  → " + String(x).slice(0, 300) : ""}`); };
const read = (rel) => fs.readFileSync(path.join(APP, rel), "utf8");

const chat = read("app/src/screens/Resume/ResumeCoachChat.js");
ok(/m\.card && m\.card\.section === "known"/.test(chat) && /testID="chat-card-known"/.test(chat), "the known card renders on its own (not as \"added to …\")");
ok(/navigation\.navigate\("ResumeBuilder", \{ resumeId, stepKey: it\.step \}\)/.test(chat) && /accessibilityLabel=\{`edit \$\{it\.label\}`\}/.test(chat), "each known item has an edit that opens its builder step");
ok(/onPress=\{\(\) => send\("finish"\)\}/.test(chat) && /testID="chat-finish"/.test(chat), "a finish button sends \"finish\" (the server confirms first)");
ok(/setNotApplicable\(Array\.isArray\(d\.notApplicable\)/.test(chat) && /testID="chat-not-applicable"/.test(chat) && /not applicable: /.test(chat), "not-applicable items are shown apart, from the server's list");
ok(/__DEV__ && serverCoach \?/.test(chat) && /testID="coach-version-badge"/.test(chat) && /setServerCoach\(d\.quality \? "v3" : "v2"\)/.test(chat), "the coach v3 / v2 badge: dev builds only, from what the server answered with");
ok(!/console\.log\(/.test(chat), "no console logging in the chat");

const strength = read("app/src/resume/strength.js");
const calls = ["chatStart", "chatSay", "chatKeep", "chatNext"].map((n) => (strength.match(new RegExp(`export const ${n} = [^\\n]+`)) || [""])[0]);
ok(calls.every((c) => /headers: V3_CLIENT_HEADERS/.test(c)), "every coach call (open, answer, keep, next) sends X-Resume-Client: coach-v3", calls.join(" | "));
ok(/V3_CLIENT_HEADERS = Object\.freeze\(\{ "X-Resume-Client": "coach-v3" \}\)/.test(strength), "…the header value is coach-v3");
const server = read("app/src/config/server.js");
ok(/process\.env\.EXPO_PUBLIC_API_URL \|\| "https:\/\/the-deft-crew-production\.up\.railway\.app"/.test(server), "the app talks to EXPO_PUBLIC_API_URL, else the live server");

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
