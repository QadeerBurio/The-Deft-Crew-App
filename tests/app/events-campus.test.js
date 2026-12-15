// Phase 2 (event audience): All Events / My Campus on the Events screen. The server decides the student's campus;
// the app asks GET /api/events/feed?scope=campus with the student's sign-in and shows one of: a guest's "log in",
// "update your university in your profile" (with a button), "no campus events yet", or the list. The campus list is
// cached per account and saved university, and other accounts' / universities' lists are dropped from the cache.
//   node tests/app/events-campus.test.js
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();

(async () => {
  console.log("── campus key and states");
  const { React, mount } = H.makeReact();
  let removed = [];
  let lastQuery = null;
  let queryResult = { isLoading: false, isError: false, data: undefined, refetch: () => {} };
  const rq = {
    useQueryClient: () => ({ removeQueries: (f) => removed.push(f) }),
    useQuery: (opts) => { lastQuery = opts; return queryResult; },
  };
  const C = H.loader({ react: React, "@tanstack/react-query": rq })(path.join(H.SRC, "screens", "Events", "campus.js"));
  const sara = { _id: "u1", university: "uniA", universityName: "Institute of Business Administration" };
  ok(C.campusKey(null, true) === null && C.campusKey({ _id: "u1" }, true) === null, "a guest: no campus key (nothing is asked)");
  const k1 = JSON.stringify(C.campusKey(sara, false));
  ok(k1 !== JSON.stringify(C.campusKey({ ...sara, _id: "u2" }, false)), "another account: another key");
  ok(k1 !== JSON.stringify(C.campusKey({ ...sara, university: "uniB", universityName: "LUMS" }, false)), "another saved university: another key");
  ok(k1 === JSON.stringify(C.campusKey({ ...sara, university: { _id: "uniA", name: "Institute of Business Administration" } }, false)), "the same university as an id or a populated row: the same key");
  ok(C.campusView({ key: null }) === "guest", "view: guest");
  ok(C.campusView({ key: ["k"], isLoading: true }) === "loading", "view: loading");
  ok(C.campusView({ key: ["k"], isError: true }) === "error", "view: error");
  ok(C.campusView({ key: ["k"], data: { events: [], campus: { state: "no_university" } } }) === "no_university", "view: no matched university");
  ok(C.campusView({ key: ["k"], data: { events: [], campus: { state: "matched" } } }) === "empty", "view: no campus events yet");
  ok(C.campusView({ key: ["k"], data: { events: [{ _id: "e1" }], campus: { state: "matched" } } }) === "list", "view: the list");

  console.log("── the hook: asks with the sign-in, scoped cache");
  const calls = [];
  const authGet = (url, cfg) => { calls.push({ url, cfg }); return Promise.resolve({ data: { events: [{ _id: "e1" }], campus: { state: "matched" } } }); };
  let out = null;
  const Probe = ({ user, isGuest }) => { out = C.useCampusEvents({ user, isGuest, authGet, apiBase: "https://api/events" }); return null; };
  const m = mount(React.createElement(Probe, { user: sara, isGuest: false }));
  await H.tick();
  ok(lastQuery.enabled === true && JSON.stringify(lastQuery.queryKey) === k1, "signed in: enabled, keyed by account + university");
  await lastQuery.queryFn({ signal: "sig" });
  ok(calls[0].url === "https://api/events/feed" && calls[0].cfg.params.scope === "campus" && calls[0].cfg.signal === "sig", "…GET /feed?scope=campus through the signed-in GET", JSON.stringify(calls[0]));
  const pred = removed[removed.length - 1]?.predicate;
  ok(!!pred && pred({ queryKey: JSON.parse(k1) }) === false && pred({ queryKey: ["events", "campus", "u2", "uniB|lums"] }) === true, "other accounts' / universities' campus lists are removed from the cache");
  queryResult = { isLoading: false, isError: false, data: { events: [{ _id: "e1" }], campus: { state: "matched" } }, refetch: () => {} };
  m.rerender(React.createElement(Probe, { user: sara, isGuest: false }));
  ok(out.view === "list" && out.events.length === 1, "the list for a matched student");
  removed = [];
  m.rerender(React.createElement(Probe, { user: { ...sara, university: "uniB", universityName: "LUMS" }, isGuest: false }));
  await H.tick();
  const pred2 = removed[removed.length - 1]?.predicate;
  ok(!!pred2 && pred2({ queryKey: JSON.parse(k1) }) === true, "a changed profile university: the old campus list is dropped");
  removed = [];
  m.rerender(React.createElement(Probe, { user: null, isGuest: true }));
  await H.tick();
  ok(lastQuery.enabled === false && out.view === "guest" && out.events.length === 0, "signed out / guest: nothing asked, nothing shown");
  ok(removed.length && removed[removed.length - 1].predicate({ queryKey: JSON.parse(k1) }) === true, "…and every campus list is dropped");

  console.log("── the Events screen (source)");
  const ev = H.read("app/src/screens/Events/Events.js");
  ok(ev.includes('["all", "All events"') && ev.includes('["campus", "My campus"') && /accessibilityRole="tab"/.test(ev) && /accessibilityState=\{\{ selected: active \}\}/.test(ev), "the All events / My campus tabs expose their selected state");
  ok(/let list = onCampus \? campus\.events : events;/.test(ev), "My Campus lists the campus events (category and city filters still apply)");
  ok(/title="log in to see your campus events\."[\s\S]{0,200}navigation\.navigate\("Login"\)/.test(ev), "a guest: 'log in to see your campus events' with a log-in button");
  // fix/university-match-contact: the button opens the shared university list right here (not the profile screen)
  ok(/title="pick your university\."[\s\S]{0,200}actionLabel=\{uniSaving \? "saving…" : "pick university"\} onAction=\{\(\) => \{ if \(!uniSaving\) setUniPickerOpen\(true\); \}\}/.test(ev), "no matched university: 'pick your university' opens the university list");
  ok(/<UniversityPicker bare visible=\{uniPickerOpen\} onDismiss=\{\(\) => setUniPickerOpen\(false\)\} value=\{null\} onChange=\{pickCampusUniversity\} \/>/.test(ev), "…the same picker as signup and profile edit (the shared directory)");
  ok(/if \(!u\?\.id\) \{\s*Alert\.alert\("couldn't save your university"/.test(ev) && /universitiesApi\.setMine\(u\.id\)/.test(ev) && /universityName: saved\.name/.test(ev) && /campus\.refetch\?\.\(\);/.test(ev), "…saves the picked university's id (never a bundled name without one), updates the account and reloads My Campus");
  ok(!/navigation\.navigate\("EditProfileScreen"\)\} \/>\s*\) : campus\.view === "error"/.test(ev), "…not the profile screen any more");
  ok(/title="no campus events yet\."/.test(ev), "no campus events yet");
  ok(/if \(campus\.view === "loading"\) return;/.test(ev) && /new Map\(knownEvents\.map/.test(ev), "saved campus events aren't dropped as 'gone' while My Campus loads");
  ok(/campus\.view === "guest" \? null : campus\.refetch\(\)/.test(ev), "pull to refresh refreshes My Campus too");
  ok(!/scope: "campus"[^\n]*university/.test(ev), "the app never sends a university: the server decides");
})().then(done);
