// Event Creator Phase 3b (flag eventPaidV1) in the app:
//   the refund policy is shown before the payment accounts; an organizer's event uploads the screenshot privately
//   (POST /:id/payment-proof-file → payment.receiptId), tdc's own paid events keep receiptUrl (no regression)
//   cancelling a paid organizer registration: the organizer's refund contact, not a generic error
//   "report a problem": behind the flag, the four reasons, "other" needs words; refund states shown
//   node tests/app/event-paid.test.js
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();

const fallback = (id) => (/config|api|axios|plainError/.test(id) ? { API_BASE: "https://api.test/api/events", API_ORIGIN: "x", __esModule: true, default: { get: async () => ({}), post: async () => ({}) }, plainError: (e, f) => f } : undefined);

(async () => {
  console.log("── helpers (paidEvents.js)");
  const P = H.loader({ "./eventsV2": { API_BASE: "https://api.test/api/events" } }, { fallback })(path.join(H.SRC, "screens", "Events", "paidEvents.js"));
  ok(P.DISPUTE_REASONS.map((r) => r.key).join() === "not_refunded,event_didnt_happen,wrong_charge,other", "the four reasons, as the server's", P.DISPUTE_REASONS.map((r) => r.key).join());
  ok(P.disputeError("", "") !== "" && P.disputeError("nope", "") !== "", "no reason (or an unknown one) → can't send");
  ok(P.disputeError("other", "short") !== "" && P.disputeError("other", "the venue was locked") === "", "'other' needs at least 10 characters");
  ok(P.disputeError("not_refunded", "") === "", "a listed reason alone is enough");
  ok(P.proofFilePart("file:///x/IMG_1.PNG").type === "image/png" && P.proofFilePart("file:///x/a.jpg").type === "image/jpeg" && P.proofFilePart("file:///x/noext").type === "image/jpeg", "the file part's type from the name (the server checks the bytes)");
  const calls = [];
  const id = await P.uploadPrivateProof("e1", "file:///x/a.jpg", "tok", async (url, body, cfg) => { calls.push({ url, body, cfg }); return { data: { receiptId: "p1" } }; });
  ok(id === "p1" && calls[0].url === "https://api.test/api/events/e1/payment-proof-file", "the private upload goes to /:id/payment-proof-file and returns the receipt id", JSON.stringify(calls[0]?.url));
  ok(calls[0].cfg.headers.Authorization === "Bearer tok", "…signed in");
  let threw = false;
  try { await P.uploadPrivateProof("e1", "file:///x/a.jpg", "tok", async () => ({ data: {} })); } catch { threw = true; }
  ok(threw, "no receipt id back → an error (nothing is registered without the proof)");
  ok(JSON.stringify(P.receiptField(true, "p1")) === '{"receiptId":"p1"}' && JSON.stringify(P.receiptField(false, "https://res.cloudinary.com/x.jpg")) === '{"receiptUrl":"https://res.cloudinary.com/x.jpg"}', "organizer event → receiptId; tdc's own event → receiptUrl (as before)");
  const blocked = P.cancelBlocked({ response: { status: 409, data: { message: "You paid the organizer for this event. Ask them about a refund: 0300 1234567.", refundContact: "0300 1234567" } } });
  ok(blocked && blocked.title === "contact the organizer" && blocked.message.split("0300 1234567").length === 2, "cancel → 409 with the refund contact: shown once", JSON.stringify(blocked));
  ok(P.cancelBlocked({ response: { status: 409, data: { message: "full" } } }) == null && P.cancelBlocked({ response: { status: 500, data: { refundContact: "x" } } }) == null, "other errors keep the generic message");
  ok(P.REFUND_LABEL.refund_pending && P.REFUND_LABEL.refunded && !P.REFUND_LABEL.none, "refund states: owed / refunded (nothing when none)");

  console.log("── registration and resend (source)");
  const sheet = H.read("app/src/screens/Events/RegisterSheet.js");
  const policyAt = sheet.indexOf("info.refundPolicy && (");
  const accountsAt = sheet.indexOf("accounts.map((a, i)");
  ok(policyAt > 0 && policyAt < accountsAt, "the refund policy is shown before the payment accounts");
  ok(/refund policy · read before paying/.test(sheet) && /refunds: \{info\.refundContact\}/.test(sheet), "…with the refund contact");
  ok((sheet.match(/privateReceipt: !!payInfo\.info\?\.privateReceipt/g) || []).length === 2, "registration and 'send proof again' both follow privateReceipt from /payment-info");
  ok((sheet.match(/\.\.\.receiptField\(priv\.privateReceipt, ref\)/g) || []).length === 2, "…and send receiptId or receiptUrl accordingly");
  ok(/priv\?\.privateReceipt \? await uploadPrivateProof\(priv\.eventId, pay\.receiptUri, priv\.token\) : await uploadImageToCloudinary\(pay\.receiptUri\)/.test(sheet), "an organizer's screenshot never goes to the public image host");

  console.log("── cancel and report a problem (source)");
  const events = H.read("app/src/screens/Events/Events.js");
  ok(/const blocked = cancelBlocked\(error\);[\s\S]{0,80}Alert\.alert\(blocked\.title, blocked\.message\)/.test(events), "a blocked cancel shows the organizer's refund contact");
  ok(/<PaidProblem registrationId=/.test(events) && /payment\.status !== "not_required"/.test(events), "event details: report a problem only on a paid registration");
  const ticket = H.read("app/src/screens/Events/EventTicket.js");
  ok(/<PaidProblem registrationId=\{registrationId\} paid=\{ticket\.paymentStatus === "paid"\}/.test(ticket), "the ticket screen: the same, for a paid ticket");
  const prob = H.read("app/src/screens/Events/PaidProblem.js");
  ok(/useFlag\("eventPaidV1"\) === true/.test(prob), "behind the eventPaidV1 flag (off: nothing)");
  ok(/registrations\/\$\{registrationId\}\/dispute`, auth\(token\)\)[\s\S]{0,120}setState\(null\)/.test(prob), "asks the server first; not eligible → nothing shows");
  ok(/disabled=\{!!error\}/.test(prob) && /d\.status !== "open"/.test(prob), "can't send without a reason; no second report while one is open");
})().then(done);
