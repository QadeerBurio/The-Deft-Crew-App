// fix/meta-health (speed): the home screen's "latest confession" asks the server for the newest 10, not the whole
// feed (production: GET /api/social/confessions/feed p95 1.8 s; the whole feed was about 470 KB to show one).
// The real app/src/screens/home/homeData.js with a fake fetch.
const path = require("path");
const fs = require("fs");
const Module = require("module");
const APP = require("../paths").APP;
const reqApp = Module.createRequire(path.join(APP, "package.json"));
const babel = reqApp("@babel/core");
let failed = 0, passed = 0;
const ok = (c, l, x = "") => { c ? passed++ : failed++; console.log(`${c ? "ok  " : "FAIL"}  ${l}${!c && x ? "  → " + String(x).slice(0, 300) : ""}`); };

const calls = [];
let reply = [];
const file = path.join(APP, "app/src/screens/home/homeData.js");
const { code } = babel.transformSync(fs.readFileSync(file, "utf8"), { filename: file, babelrc: false, configFile: false, plugins: [reqApp.resolve("@babel/plugin-transform-modules-commonjs")] });
const m = new Module(file); m.filename = file;
m.require = (id) => ({
  "../../api/brandApi": { __esModule: true, default: {}, optimizedAPI: {} },
  "../../utils/imageUrl": { imageUrl: (x) => x, brandLogoUrl: (x) => x, withFixedImages: (x) => x, FALLBACK_IMAGE: "" },
  "../../config/server": { SERVER_ORIGIN: "https://api.example.test" },
  "../../config/timeouts": { fetchWithTimeout: async (url, opts) => { calls.push({ url, opts }); return { ok: true, status: 200, json: async () => reply }; } },
}[id] || (() => { throw new Error("unexpected require " + id); })());
m._compile(code, file);
const H = m.exports;

(async () => {
  reply = [
    { _id: "a", text: "", image: "https://img.test/x.jpg", likes: 1, comments: [] }, // image only: skipped
    { _id: "b", text: "  the newest with text  ", likes: 4, comments: [{}, {}], createdAt: "2026-12-07T08:00:00Z" },
    { _id: "c", text: "older", likes: 9, comments: [] },
  ];
  const got = await H.fetchLatestConfession("tok");
  const url = calls[0]?.url || "";
  ok(/\/confessions\/feed\?scope=all&limit=10$/.test(url), "asks for the newest 10 public confessions (scope=all&limit=10), not the whole feed", url);
  ok(H.LATEST_CONFESSION_PAGE === 10, "the page size is 10 (room for image-only ones)");
  ok(calls[0]?.opts?.headers?.Authorization === "Bearer tok", "signed in with the student's token");
  ok(got && got._id === "b" && got.text === "the newest with text" && got.likes === 4 && got.comments === 2, "the newest confession with text, image-only ones skipped (unchanged)", JSON.stringify(got));
  reply = [{ _id: "z", text: "", image: "i" }];
  ok((await H.fetchLatestConfession("tok")) === null, "none with text in the page → null (the card hides, as before)");
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("CRASH", e.stack); process.exit(1); });
