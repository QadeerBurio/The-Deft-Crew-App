// fix/app-batch1: the 401 rule in app/src/api/api.js. Only the session check (GET /auth/me, or a token refresh)
// ends the session on a 401: the saved login is cleared, "session expired" is shown and the app signs out. A 401
// from any other endpoint keeps the session: the request fails with its own error (error.sessionKept), nothing is
// cleared. Guests: never signed out.
//   node tests/app/session-401.test.js
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();
global.__DEV__ = false;

(async () => {
  const { rn } = H.makeRN();
  const store = new Map();
  const removed = [];
  const AsyncStorage = {
    getItem: async (k) => (store.has(k) ? store.get(k) : null),
    setItem: async (k, v) => { store.set(k, v); },
    removeItem: async (k) => { store.delete(k); },
    multiRemove: async (ks) => { removed.push(...ks); ks.forEach((k) => store.delete(k)); },
  };
  const load = H.loader({
    "react-native": rn,
    "@react-native-async-storage/async-storage": { __esModule: true, default: AsyncStorage },
    "expo-constants": { __esModule: true, default: { expoConfig: {} } },
    "../engagement/engagementBus": { engagementBus: { emit() {}, on() {} }, ENGAGEMENT_EVENTS: {} },
  });
  const quiet = console.log; console.log = () => {};
  const mod = load(path.join(H.SRC, "api/api.js"));
  console.log = quiet;
  const api = mod.default;
  // every request answers 401 (no network): the adapter is axios's own hook for the transport
  api.defaults.adapter = async (config) => {
    const err = new Error("Request failed with status code 401");
    err.config = config;
    err.response = { status: 401, data: { message: "not allowed here" }, headers: {}, config };
    throw err;
  };
  let loggedOut = 0;
  const sessionErrors = [];
  mod.injectLogout(() => { loggedOut++; });
  mod.injectSessionErrorHandler((title, text) => sessionErrors.push([title, text]));
  const signIn = () => { store.set("token", "tok"); store.set("user", "{}"); store.delete("isGuest"); mod.setGuestMode(false); removed.length = 0; };
  const fails = async (p) => { try { await p; return null; } catch (e) { return e; } };

  ok(mod.isSessionCheck({ url: "/auth/me" }) && mod.isSessionCheck({ url: "https://x/api/auth/me?x=1" }) && mod.isSessionCheck({ url: "/auth/refresh" }), "the session check: /auth/me (and /auth/refresh)");
  ok(!mod.isSessionCheck({ url: "/auth/me-too" }) && !mod.isSessionCheck({ url: "/offers/claim/1" }) && !mod.isSessionCheck({ url: "/jobs/feed" }), "…nothing else");

  // a 401 from another endpoint: the session stays
  signIn();
  let e = await fails(api.post("/offers/claim/123", {}));
  ok(e && e.response?.status === 401 && e.sessionKept === true, "a 401 from another endpoint fails with its own error (sessionKept)", e && e.message);
  ok(store.get("token") === "tok" && removed.length === 0 && loggedOut === 0 && sessionErrors.length === 0, "…the saved login stays, no sign-out, no 'session expired'", JSON.stringify({ removed, loggedOut, sessionErrors }));
  e = await fails(api.get("/jobs/feed"));
  ok(e?.sessionKept === true && store.get("token") === "tok" && loggedOut === 0, "…also for a GET");

  // a 401 from the session check: signed out
  e = await fails(api.get("/auth/me"));
  await new Promise((r) => setTimeout(r, 5));
  ok(e && !e.sessionKept && ["token", "user", "isGuest"].every((k) => removed.includes(k)) && !store.has("token"), "a 401 from /auth/me clears the saved login", JSON.stringify(removed));
  ok(loggedOut === 1 && sessionErrors.length === 1 && /session/i.test(sessionErrors[0][0]), "…signs out once and says the session expired", JSON.stringify({ loggedOut, sessionErrors }));

  // a guest: never signed out
  await new Promise((r) => setTimeout(r, 1100)); // (the sign-out guard resets after 1 s)
  store.set("isGuest", "true"); removed.length = 0; loggedOut = 0; sessionErrors.length = 0;
  e = await fails(api.get("/auth/me"));
  ok(e && removed.length === 0 && loggedOut === 0, "a guest: no sign-out, even from /auth/me");

  done();
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
