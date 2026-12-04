// app/src/screens/Events/paidEvents.js — Event Creator Phase 3b (flag eventPaidV1): paid organizer events.
//   the payment screenshot of an organizer's event is private: uploaded to POST /api/events/:id/payment-proof-file
//   (only the organizer, and tdc in a dispute, can open it) and sent with the registration as payment.receiptId.
//   tdc's own paid events keep the Cloudinary upload (receiptUrl), as before.
//   refund states after the organizer cancels, the student's report ("report a problem") and its reasons.
import axios from "axios";
import { API_BASE } from "./eventsV2";

export const REFUND_LABEL = { refund_pending: "refund owed by the organizer", refunded: "refunded" };
export const DISPUTE_STATUS_LABEL = { open: "tdc is looking into it", upheld: "upheld by tdc", rejected: "reviewed by tdc" };
// the server sends its own list; this is the same list for an older server's reply
export const DISPUTE_REASONS = [
  { key: "not_refunded", label: "I wasn't refunded" },
  { key: "event_didnt_happen", label: "the event didn't happen" },
  { key: "wrong_charge", label: "I was charged the wrong amount" },
  { key: "other", label: "something else" },
];

/** a report the student can send: "other" needs at least 10 characters (the server checks it again) */
export function disputeError(reason, details) {
  if (!DISPUTE_REASONS.some((r) => r.key === reason)) return "choose what went wrong";
  if (reason === "other" && String(details || "").trim().length < 10) return "tell us what happened (at least 10 characters)";
  return "";
}

/** the file part for a picked image (jpeg / png / webp; the server checks the bytes) */
export function proofFilePart(uri) {
  const name = String(uri || "").split("/").pop() || "payment.jpg";
  const ext = (/\.(\w+)$/.exec(name)?.[1] || "jpg").toLowerCase();
  const type = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : ext === "pdf" ? "application/pdf" : "image/jpeg";
  return { uri, name, type };
}

/** the private upload → its id (sent as payment.receiptId). post is injectable for tests */
export async function uploadPrivateProof(eventId, uri, token, post = axios.post) {
  const data = new FormData();
  data.append("file", proofFilePart(uri));
  const r = await post(`${API_BASE}/${eventId}/payment-proof-file`, data, { headers: { Authorization: `Bearer ${token}`, "Content-Type": "multipart/form-data" } });
  const id = r?.data?.receiptId;
  if (!id) throw new Error("couldn't upload the screenshot. please try again.");
  return id;
}

/** the payment part of a registration / resend: { receiptId } (organizer event) or { receiptUrl } (tdc's own) */
export const receiptField = (privateReceipt, ref) => (privateReceipt ? { receiptId: ref } : { receiptUrl: ref });

/** DELETE /register/:id answered 409 with the organizer's refund contact: a paid organizer event can't be self-cancelled */
export function cancelBlocked(err) {
  const d = err?.response?.data;
  if (err?.response?.status !== 409 || !d || !("refundContact" in d)) return null;
  const msg = d.message || d.error || "you paid the organizer for this event, so it can't be cancelled here.";
  // the server's message already names the contact; an older wording without it gets it added
  return { title: "contact the organizer", message: d.refundContact && !msg.includes(d.refundContact) ? `${msg}\n\nrefunds: ${d.refundContact}` : msg };
}
