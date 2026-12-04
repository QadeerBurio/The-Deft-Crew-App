// Event Creator (Phase 1): a cancelled event in the app. Organizer events are ordinary events in the Events feed and
// details (no new tab). A cancelled one (Phase 0 status "cancelled") shows a "Cancelled" label on its card, in its
// details and on the ticket; registration is closed; the details show who organizes the event. Pushes / notices for a
// cancellation open the event (route Events, openEventId) with the student's own sign-in, so it still loads for them.
//   node tests/app/events-cancelled.test.js
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();

const tokens = { color: new Proxy({}, { get: () => "#111" }), font: new Proxy({}, { get: () => "f" }), MAX_FONT_SCALE: 1.3 };
const stub = (name) => name;

(() => {
  console.log("── registration state");
  const V = H.loader({ axios: { __esModule: true, default: { get: async () => ({}) } }, "../../config/api": { API_ORIGIN: "x" }, "../../api/config": { API_ORIGIN: "x" } }, { fallback: (id) => (/config|api/.test(id) ? { API_BASE: "x", API_ORIGIN: "x", default: {} } : undefined) })(path.join(H.SRC, "screens", "Events", "eventsV2.js"));
  ok(V.isCancelled({ status: "cancelled" }) && !V.isCancelled({ status: "approved" }) && !V.isCancelled({}), "isCancelled: status cancelled only");
  const st = V.registrationState({ status: "cancelled", capacity: 10, registeredCount: 1 });
  ok(st.open === false && st.reason === "event cancelled", "a cancelled event: registration closed, reason 'event cancelled'", JSON.stringify(st));
  ok(V.registrationState({ status: "approved", capacity: 10, registeredCount: 1 }).open === true, "a published event with seats: still open");

  console.log("── the card");
  const { React, mount } = H.makeReact();
  const { rn } = H.makeRN();
  const ui = { PressScale: (p) => React.createElement("PressScale", p, p.children), SkeletonBlock: stub("SkeletonBlock") };
  const load = H.loader({
    react: React, "react-native": rn, "@expo/vector-icons": { Ionicons: "Ionicons", MaterialCommunityIcons: "MCI" },
    "expo-haptics": { impactAsync: async () => {}, ImpactFeedbackStyle: {} }, "../../ui": ui, "../../ui/RemoteImage": { __esModule: true, default: "RemoteImage" },
    "../../theme/tokens": tokens, "./TicketButton": { __esModule: true, default: () => null },
  }, { fallback: (id) => (/config|api|axios/.test(id) ? { API_BASE: "x", API_ORIGIN: "x", __esModule: true, default: { get: async () => ({}) } } : undefined) });
  const C = load(path.join(H.SRC, "screens", "Events", "EventCards.js"));
  const ev = { _id: "e1", title: "Intro to Public Speaking", organizer: "IBA Debating Society", status: "cancelled", date: "Sat, 12 Dec 2026", location: "IBA", city: "Karachi", isImported: false, source: "manual", capacity: 10, registeredCount: 1, fee: { amount: 0 } };
  const registers = [];
  const card = mount(React.createElement(C.EventCard, { item: ev, onOpen() {}, onRegister: (x) => registers.push(x), isRegistered: true, onCancel: () => registers.push("cancel-registration") }));
  const label = H.find(card.tree, (n) => n.props?.accessibilityLabel === "cancelled");
  ok(!!label && H.textOf(label) === "Cancelled", "a 'Cancelled' label on the card");
  ok(/^cancelled, /.test(H.find(card.tree, (n) => n.type === "PressScale")?.props?.accessibilityLabel || ""), "…read first by screen readers");
  const locked = H.find(card.tree, (n) => /event cancelled/.test(n.props?.accessibilityLabel || "") && n.props?.accessibilityState?.disabled);
  ok(!!locked, "…the button is the locked 'event cancelled' state, even for a registered student");
  ok(!H.find(card.tree, (n) => /tap to cancel|register for/.test(n.props?.accessibilityLabel || "")), "…no register or cancel-registration button");
  const live = mount(React.createElement(C.EventCard, { item: { ...ev, status: "approved" }, onOpen() {}, onRegister() {}, isRegistered: false }));
  ok(!H.find(live.tree, (n) => n.props?.accessibilityLabel === "cancelled"), "a published event: no label");

  console.log("── details, register, ticket (source)");
  const events = H.read("app/src/screens/Events/Events.js");
  ok(/isCancelled\(selectedEvent\) && \(/.test(events) && /Cancelled · this event won't take place/.test(events), "the details sheet shows the Cancelled label");
  ok(/real\(selectedEvent, "organizer"\)/.test(events) && /by \{real\(selectedEvent, "organizer"\)\}/.test(events), "the details sheet shows the organizer");
  ok(/if \(isCancelled\(eventItem\)\) \{\s*Alert\.alert\("Event cancelled"/.test(events), "handleRegister refuses a cancelled event before anything else");
  ok(/fetchEvent\(id, authGet\)/.test(events) && /useOpenFromParams\("openEventId"[\s\S]{0,400}authGet\(/.test(events), "details and push-opened events load with the student's own sign-in");
  const ticket = H.read("app/src/screens/Events/EventTicket.js");
  ok(/!!ev\.cancelled && \(/.test(ticket) && />Cancelled</.test(ticket), "the ticket shows a Cancelled label when the event was cancelled");
})();

done();
