// Event Creator Phase 3a (flag eventTeamV1) in the app:
//   the ticket after the door scan: "checked in" with the time (on refresh), and a fully checked-in registration still
//   opens its ticket ("checked in · view ticket")
//   registration: "share my contact details with the organizer" only on an organizer's event and only with the flag;
//   off by default; sent as shareContact: true only when ticked
//   node tests/app/event-team.test.js
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();

const tokens = { color: new Proxy({}, { get: () => "#111" }), font: new Proxy({}, { get: () => "f" }), MAX_FONT_SCALE: 1.3 };
const fallback = (id) => (/config|api|axios|plainError/.test(id) ? { API_BASE: "x", API_ORIGIN: "x", __esModule: true, default: { get: async () => ({}) }, plainError: (e, f) => f } : undefined);

(() => {
  console.log("── the ticket data");
  const D = H.loader({ "@react-native-async-storage/async-storage": { __esModule: true, default: {} }, "../../theme/tokens": tokens }, { fallback })(path.join(H.SRC, "screens", "Events", "ticketData.js"));
  ok(D.STATUS_LABEL.used === "checked in", "a used seat reads 'checked in'", D.STATUS_LABEL.used);
  const at = new Date(2026, 11, 6, 18, 30).toISOString();
  ok(D.checkedInLabel({ status: "used", checkedInAt: at }) === "checked in · 6 dec, 18:30", "…with the time the server sent", D.checkedInLabel({ status: "used", checkedInAt: at }));
  ok(D.checkedInLabel({ status: "used" }) === "checked in" && D.checkedInLabel({ status: "valid" }) === "", "…without a time: just 'checked in'; a valid seat: nothing");
  ok(D.ticketButtonState({ payment: { status: "not_required" }, tickets: [{ status: "used" }] })?.kind === "checkedIn", "every seat checked in → the button stays ('checkedIn'), the ticket still opens");
  ok(D.ticketButtonState({ payment: { status: "verified" }, tickets: [{ status: "used" }, { status: "valid" }] })?.kind === "download", "one seat left → 'download'");
  ok(D.ticketButtonState({ tickets: [{ status: "cancelled" }] }) == null, "all cancelled → nothing (as before)");

  console.log("── the button and the ticket card");
  const { React, mount } = H.makeReact();
  const { rn } = H.makeRN();
  const load = H.loader({ react: React, "react-native": rn, "@expo/vector-icons": { Ionicons: "Ionicons" }, "../../theme/tokens": tokens, "@react-native-async-storage/async-storage": { __esModule: true, default: {} } }, { fallback });
  const B = load(path.join(H.SRC, "screens", "Events", "TicketButton.js"));
  const opened = [];
  const reg = { payment: { status: "not_required" }, tickets: [{ code: "TDC-AAAA-2222", status: "used" }] };
  const btn = mount(React.createElement(B.default, { registration: reg, onOpen: (r) => opened.push(r) }));
  const press = H.find(btn.tree, (n) => n.props?.accessibilityRole === "button");
  ok(!!press && H.textOf(press) === "checked in · view ticket", "checked-in registration: 'checked in · view ticket'", H.textOf(btn.tree));
  press?.props.onPress();
  ok(opened[0] === reg, "…tap opens the ticket");

  const ticket = H.read("app/src/screens/Events/EventTicket.js");
  ok(/used \? checkedInLabel\(seat\) : STATUS_LABEL\[seat\.status\]/.test(ticket), "the ticket card's label: 'checked in · <time>' for a used seat");
  ok(/used \? `, \$\{checkedInLabel\(seat\)\}`/.test(ticket), "…and screen readers hear it");
  ok(/loadTicket\(/.test(ticket) && /"Cache-Control": "no-cache"/.test(H.read("app/src/screens/Events/ticketData.js")), "the ticket is fetched fresh when opened (the check-in shows on refresh)");

  console.log("── consent at registration (source)");
  const sheet = H.read("app/src/screens/Events/RegisterSheet.js");
  ok(/useFlag\("eventTeamV1"\)/.test(sheet), "behind the eventTeamV1 flag");
  ok(/const askShare = teamOn === true && event\?\.organizerEvent === true;/.test(sheet), "asked only on an organizer's event (organizerEvent from the details) with the flag on");
  ok(/const \[shareContact, setShareContact\] = useState\(false\);/.test(sheet), "off by default");
  ok(/if \(askShare && shareContact\) body\.shareContact = true;/.test(sheet), "sent only when shown and ticked");
  ok(/accessibilityRole="checkbox"[\s\S]{0,80}accessibilityState=\{\{ checked: shareContact \}\}/.test(sheet) && /share my contact details with the organizer/.test(sheet), "a real checkbox for screen readers, with the agreed wording");
  const v2 = H.read("app/src/screens/Events/eventsV2.js");
  ok(!/shareContact/.test(v2), "buildRegisterBody itself never adds it (old events keep exactly today's payload)");
})();

done();
