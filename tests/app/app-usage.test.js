// Anonymous install / open counts (feat/app-growth): app/src/analytics/appUsage.js
//   first open: once per install, signed in or not, POST /app/first-open { installId, platform, appVersion } only
//   app_open: once per Karachi day while signed in (not for guests), the same three fields only
//   ai_chat_used: once per Karachi day after an AI chat reply
//   a random install id made once and kept; no advertising ID, device name, e-mail or phone, ever
//   App.js starts it at launch; ChatContext reports AI chat replies; the Privacy Center says so (the same sentence
//   as gettdc.pk/privacy); no new native module (ships as an EAS update)
//   node tests/app/app-usage.test.js
const fs = require("fs");
const path = require("path");
const Module = require("module");
const APP = require("../paths").APP;
const reqApp = Module.createRequire(path.join(APP, "package.json"));
const babel = reqApp("@babel/core");
let failed = 0, passed = 0;
const ok = (c, l, x = "") => { c ? passed++ : failed++; console.log(`${c ? "ok  " : "FAIL"}  ${l}${!c && x ? "  → " + String(x).slice(0, 600) : ""}`); };

const file = path.join(APP, "app/src/analytics/appUsage.js");
const { code } = babel.transformSync(fs.readFileSync(file, "utf8"), { filename: file, babelrc: false, configFile: false, plugins: [reqApp.resolve("@babel/plugin-transform-modules-commonjs")] });
const m = new Module(file); m.filename = file;
m.require = (id) => ({
  "@react-native-async-storage/async-storage": { __esModule: true, default: {} },
  axios: { __esModule: true, default: {} },
  "react-native": { Platform: { OS: "android" } },
  "../api/api": { __esModule: true, default: {}, BASE_URL: "https://example.test/api" },
}[id] || (() => { throw new Error("unexpected require " + id); })());
m._compile(code, file);
const u = m.exports;

const store = new Map();
const publicPosts = [];
const events = [];
let down = false;
let refuse = 0;
let env = { platform: "android", version: "1.2.1", now: new Date("2026-12-01T18:30:00Z") }; // 23:30 in Karachi
Object.assign(u.deps, {
  storage: { getItem: async (k) => (store.has(k) ? store.get(k) : null), setItem: async (k, v) => { store.set(k, v); } },
  postPublic: async (url, body) => { if (down) throw new Error("offline"); if (refuse) { const e = new Error("refused"); e.response = { status: refuse }; throw e; } publicPosts.push({ url, body }); return { status: 204 }; },
  postEvent: async (body) => { if (down) throw new Error("offline"); events.push(body); return { status: 204 }; },
  url: () => "https://example.test/api/app/first-open",
  platform: () => env.platform, version: () => env.version, now: () => env.now,
});

(async () => {
  // ---------- install id ----------
  const id = await u.installId();
  ok(/^[A-Za-z0-9-]{16,64}$/.test(id) && store.get(u.KEYS.installId) === id, "a random install id is made once and kept on the phone", id);
  ok((await u.installId()) === id, "…the same id next time");

  // ---------- first open (signed out) ----------
  let r = await u.reportFirstOpen();
  ok(r === "sent" && publicPosts.length === 1 && publicPosts[0].url.endsWith("/app/first-open"), "first launch, signed out: one first-open report", r);
  ok(JSON.stringify(Object.keys(publicPosts[0].body).sort()) === JSON.stringify(["appVersion", "installId", "platform"]) && publicPosts[0].body.installId === id, "…with only the install id, platform and app version", JSON.stringify(publicPosts[0].body));
  r = await u.reportFirstOpen();
  ok(r === "already" && publicPosts.length === 1, "next launch: not sent again");
  store.delete(u.KEYS.firstOpen); down = true;
  r = await u.reportFirstOpen();
  ok(r === "error" && !store.has(u.KEYS.firstOpen), "offline: not marked, tried again next launch, never throws");
  down = false; refuse = 429;
  ok((await u.reportFirstOpen()) === "error" && !store.has(u.KEYS.firstOpen), "rate limited (429): tried again later");
  refuse = 400;
  ok((await u.reportFirstOpen()) === "sent" && store.get(u.KEYS.firstOpen) === "1", "refused for good (400): marked, so it isn't sent at every launch");
  refuse = 0;

  // ---------- app_open (once per Karachi day, signed in only) ----------
  r = await u.reportAppOpen();
  ok(r === "skipped" && events.length === 0, "signed out: no app_open");
  store.set("token", "jwt"); store.set("isGuest", "true");
  ok((await u.reportAppOpen()) === "skipped" && events.length === 0, "a guest: no app_open");
  store.set("isGuest", "false");
  r = await u.reportAppOpen();
  ok(r === "sent" && events.length === 1 && events[0].name === "app_open" && JSON.stringify(Object.keys(events[0].meta).sort()) === JSON.stringify(["appVersion", "installId", "platform"]), "signed in: app_open with only the three anonymous fields", JSON.stringify(events[0]));
  ok(store.get(u.KEYS.appOpenDay) === "2026-12-01", "…the Karachi day (23:30 on 1 Dec in Karachi is still 1 Dec)", store.get(u.KEYS.appOpenDay));
  ok((await u.reportAppOpen()) === "already" && events.length === 1, "again the same Karachi day: not sent");
  env = { ...env, now: new Date("2026-12-01T19:00:00Z") }; // 00:00 on 2 Dec in Karachi
  ok((await u.reportAppOpen()) === "sent" && events.length === 2 && store.get(u.KEYS.appOpenDay) === "2026-12-02", "after midnight in Karachi: sent once more");

  // ---------- ai_chat_used ----------
  ok((await u.reportAiChatUsed()) === "sent" && events[2].name === "ai_chat_used" && JSON.stringify(Object.keys(events[2].meta).sort()) === JSON.stringify(["appVersion", "installId", "platform"]), "an AI chat reply: ai_chat_used, anonymous fields only");
  ok((await u.reportAiChatUsed()) === "already" && events.length === 3, "…once per Karachi day");

  // ---------- nothing personal, ever ----------
  const sent = JSON.stringify([...publicPosts.map((p) => p.body), ...events.map((e) => e.meta)]);
  ok(!/advertis|adid|idfa|gaid|device|email|phone|name/i.test(sent), "nothing sent names an advertising ID, device name, e-mail or phone");
  env = { ...env, platform: "web" };
  ok((await u.reportAppOpen()) === "skipped", "web: nothing counted");

  // ---------- wiring ----------
  const appJs = fs.readFileSync(path.join(APP, "App.js"), "utf8");
  ok(/import \{ startAppUsage \} from "\.\/app\/src\/analytics\/appUsage"/.test(appJs) && /useEffect\(\(\) => startAppUsage\(AppState\), \[\]\)/.test(appJs), "App.js starts it at launch (and on each return to the app)");
  const chat = fs.readFileSync(path.join(APP, "app/src/context/ChatContext.js"), "utf8");
  ok(/metaEvents\.aiChatUsed\(\); reportAiChatUsed\(\);/.test(chat), "ChatContext reports an AI chat reply next to the Meta event");
  ok(/try \{ require\('\.\.\/analytics\/appUsage'\)\.reportAiChatUsed\(\)\.catch\(\(\) => \{\}\); \} catch \{ \/\*/.test(chat) && !/^import .*appUsage/m.test(chat), "…loaded only when a reply arrives, inside try (ChatContext's imports unchanged; a problem never reaches the chat)");
  const privacy = fs.readFileSync(path.join(APP, "app/src/components/Privacy.js"), "utf8");
  ok(privacy.includes("we count app installs and opens anonymously to understand how many people use tdc."), "the Privacy Center says it, in the same words as gettdc.pk/privacy");
  const src = fs.readFileSync(file, "utf8").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
  const imports = [...src.matchAll(/from "([^"]+)"/g), ...src.matchAll(/require\("([^"]+)"\)/g)].map((x) => x[1]);
  ok(JSON.stringify([...new Set(imports)].sort()) === JSON.stringify(["../api/api", "@react-native-async-storage/async-storage", "axios", "expo-application", "expo-constants", "react-native"].sort()), "only modules the app already has: no native change (ships as an EAS update)", imports.join(", "));
  ok(!/^import .*expo-(application|constants)/m.test(src), "the native modules are read only when a report is sent, not when the file loads (screens importing it stay testable)");

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
