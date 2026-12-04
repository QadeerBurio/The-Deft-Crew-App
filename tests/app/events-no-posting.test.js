// fix/events-security: the Events screen's old "post an event" form is gone. It called POST /api/events/create (which
// published at once) but nothing ever opened it (no setModalVisible(true)). The server now takes that route from events
// admins only; events reach the app through the admin web (and, later, the Event Creator portal's review). This fails
// if the app calls the create route again or the form comes back.
//   node tests/app/events-no-posting.test.js
const fs = require("fs");
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();
const ROOT = path.join(__dirname, "..", "..");

const walk = (d, out = []) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name.startsWith(".")) continue;
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p, out); else if (/\.(js|jsx|ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
};

(() => {
  console.log("── the Events screen");
  const src = H.read("app/src/screens/Events/Events.js");
  ok(!/handlePostEvent|CREATE EVENT MODAL|isModalVisible|setModalVisible/.test(src), "no posting form, handler or its modal state");
  ok(!/\$\{API_BASE\}\/create\b/.test(src), "no call to the events create route");
  ok(!/from "expo-image-picker"/.test(src), "no image picker (it was only for the form's cover)");
  ok(/RegisterSheet/.test(src) && /handleRegister/.test(src), "registration is still there");

  console.log("── nowhere in the app");
  const files = walk(path.join(ROOT, "app")).concat([path.join(ROOT, "App.js")]);
  const hits = files.filter((f) => /events\/create['"`]|\/api\/events\/create\b/.test(fs.readFileSync(f, "utf8"))).map((f) => path.relative(ROOT, f));
  ok(hits.length === 0, `no file calls /api/events/create (${files.length} checked)`, hits.join(", "));
})();

done();
