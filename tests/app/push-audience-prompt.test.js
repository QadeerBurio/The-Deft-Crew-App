// Push targeting phase 1 (flag pushTargeting): the profile asks once for what is missing for campus / city pushes.
//   flag off, a guest, not a student, or the server says no: nothing (and nothing asked)
//   on: the card names what is missing; a picked university and a typed city are saved; "not now" hides it at once
//   and tells the server (which decides about asking again: once after 30 days, then never)
//   the profile screen renders it
//   node tests/app/push-audience-prompt.test.js
const fs = require("fs");
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();
global.__DEV__ = false;

function setup({ flag = true, user = { _id: "u1", role: "student" }, isGuest = false, status = { ask: true, missing: { city: true, university: true } } } = {}) {
  const { React, mount, contexts } = H.makeReact();
  const { rn } = H.makeRN();
  const AuthContext = { _default: {} };
  const userBox = { current: user };
  contexts.set(AuthContext, { user, isGuest, setUser: (f) => { userBox.current = typeof f === "function" ? f(userBox.current) : f; } });
  const calls = [];
  const api = {
    status: async () => { calls.push(["status"]); return status; },
    save: async (body) => { calls.push(["save", body]); return { ask: false, missing: { city: false, university: false }, city: body.city || "Lahore", university: body.universityId ? { _id: body.universityId, name: "Sample University" } : undefined }; },
    dismiss: async () => { calls.push(["dismiss"]); return { ask: false }; },
  };
  const pickers = [];
  const load = H.loader({
    react: React, "react-native": rn,
    "@expo/vector-icons": { Ionicons: "Icon" },
    "/hooks/useFlag": { __esModule: true, default: (n) => (n === "pushTargeting" ? flag : false) },
    "/context/AuthContext": { AuthContext },
    "/components/UniversityPicker": { __esModule: true, default: (p) => { pickers.push(p); return { type: "UniversityPicker", props: { ...p, children: null } }; } },
    "/api/audiencePromptApi": { __esModule: true, audiencePromptApi: api, default: api },
  });
  const C = load(path.join(H.SRC, "push/AudiencePrompt.js"));
  return { React, mount, C, calls, pickers, userBox };
}
const byId = (m, id) => H.find(m.tree, (n) => n.props?.testID === id);

(async () => {
  console.log("── off or not for this account: nothing");
  for (const [label, opts] of [["flag off", { flag: false }], ["flag still loading", { flag: null }], ["a guest", { isGuest: true }], ["a brand", { user: { _id: "b", role: "brand" } }], ["signed out", { user: null }]]) {
    const t = setup(opts); const m = t.mount(t.React.createElement(t.C.default)); await H.tick(5); m.rerender();
    ok(!byId(m, "audience-prompt") && t.calls.length === 0, `${label}: no card and nothing asked`, JSON.stringify(t.calls));
  }
  let t = setup({ status: { ask: false, missing: { city: false, university: false } } });
  let m = t.mount(t.React.createElement(t.C.default)); await H.tick(5); m.rerender();
  ok(!byId(m, "audience-prompt") && t.calls.length === 1, "the server says don't ask (nothing missing, or asked enough): no card");

  console.log("── on: the card asks for what is missing");
  t = setup();
  m = t.mount(t.React.createElement(t.C.default)); await H.tick(5); m.rerender();
  ok(!!byId(m, "audience-prompt") && /add your university and city/.test(H.textOf(m.tree)), "both missing: one card for university and city");
  ok(!!byId(m, "audience-prompt-university") && !!byId(m, "audience-prompt-city") && !!byId(m, "audience-prompt-dismiss"), "a university button, a city field and 'not now'");
  byId(m, "audience-prompt-university").props.onPress(); await H.tick(2); m.rerender();
  ok(t.pickers[t.pickers.length - 1].visible === true, "'pick your university' opens the shared university list");
  t.pickers[t.pickers.length - 1].onChange({ id: "uni9", name: "Sample University", city: "Lahore" }); await H.tick(5); m.rerender();
  ok(t.calls.some((c) => c[0] === "save" && c[1].universityId === "uni9"), "a picked university is saved (by its id)", JSON.stringify(t.calls));
  ok(!byId(m, "audience-prompt") && t.userBox.current.universityName === "Sample University" && t.userBox.current.city === "Lahore", "…nothing missing any more: the card goes, the profile shows the university and city");

  t = setup({ status: { ask: true, missing: { city: true, university: false } } });
  m = t.mount(t.React.createElement(t.C.default)); await H.tick(5); m.rerender();
  ok(!byId(m, "audience-prompt-university") && /add your city/.test(H.textOf(m.tree)), "only the city missing: only the city is asked");
  ok(byId(m, "audience-prompt-city-save").props.disabled === true, "save stays off until a city is typed");
  byId(m, "audience-prompt-city").props.onChangeText("x1@"); m.rerender();
  ok(byId(m, "audience-prompt-city-save").props.disabled === true, "…and for something that isn't a city name");
  byId(m, "audience-prompt-city").props.onChangeText(" Lahore "); m.rerender();
  byId(m, "audience-prompt-city-save").props.onPress(); await H.tick(5); m.rerender();
  ok(t.calls.some((c) => c[0] === "save" && c[1].city === "Lahore"), "the city is saved (trimmed)");

  console.log("── 'not now'");
  t = setup();
  m = t.mount(t.React.createElement(t.C.default)); await H.tick(5); m.rerender();
  byId(m, "audience-prompt-dismiss").props.onPress(); await H.tick(5); m.rerender();
  ok(!byId(m, "audience-prompt") && t.calls.some((c) => c[0] === "dismiss"), "hidden at once and the server is told (it asks once more after 30 days, then never)");

  console.log("── the profile shows it; touch targets");
  const prof = fs.readFileSync(path.join(H.SRC, "screens/ProfileScreen.js"), "utf8");
  ok(/import AudiencePrompt from "\.\.\/push\/AudiencePrompt";/.test(prof) && /<AudiencePrompt \/>/.test(prof), "ProfileScreen renders <AudiencePrompt /> (it shows nothing with the flag off)");
  const src = fs.readFileSync(path.join(H.SRC, "push/AudiencePrompt.js"), "utf8");
  ok((src.match(/minHeight: 44/g) || []).length >= 4, "every touchable is at least 44 pt");
  ok(!/console\.(log|warn)\(/.test(src), "nothing logged (no personal data in logs)");
  done();
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
