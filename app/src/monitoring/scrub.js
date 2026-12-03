// app/src/monitoring/scrub.js — what leaves the phone in a crash report (fix/app-batch3, Sentry).
// Every event, transaction and breadcrumb goes through scrubEvent / scrubBreadcrumb before it is sent:
//   - no request or response bodies (request.data, breadcrumb request_body / response_body / body / data), no cookies
//   - no Authorization / Cookie headers, no value under a key that names a secret or contact detail
//     (password, token, authorization, cookie, secret, otp, email, phone, whatsapp, cnic, …)
//   - in every string: e-mail addresses, phone numbers, bearer tokens, JWTs, Expo push tokens and token-like query
//     values are replaced
//   - the user is { id } only (no e-mail, name, username or IP)
// Plain JavaScript, no package; builds on lib/safeConsole's scrubText (the same rules the release console uses).
import { scrubText } from "../lib/safeConsole";

const SECRET_KEY = /pass(word)?|token|authorization|cookie|secret|otp|cnic|apikey|api_key|e-?mail|phone|whatsapp|mobile|sig(nature)?$/i;
const BODY_KEY = /^(data|body|request_body|response_body|requestBody|responseBody|payload|form|params)$/i;
const MAX_DEPTH = 8;

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// phone numbers: +92 / 0092 / 03xx Pakistani numbers and any other run of 10–15 digits with optional separators
const PHONE = /(?:\+|00)?\d[\d\s().-]{8,18}\d/g;
// token-like query values (?token=…, &t=…, &code=…, &otp=…, &key=…, &sig=…)
const QUERY_TOKEN = /([?&](?:token|t|code|otp|key|sig|signature|auth|access_token|refresh_token)=)[^&#\s]+/gi;

export function scrubString(s) {
  return scrubText(s)
    .replace(QUERY_TOKEN, "$1[hidden]")
    .replace(EMAIL, "[email]")
    .replace(PHONE, (m) => (m.replace(/\D/g, "").length >= 10 ? "[phone]" : m));
}

function scrubValue(value, depth, seen) {
  if (value == null || typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "string") return scrubString(value);
  if (typeof value !== "object") return value;
  if (seen.has(value)) return "[circular]";
  if (depth >= MAX_DEPTH) return Array.isArray(value) ? [] : {};
  seen.add(value);
  if (Array.isArray(value)) return value.map((v) => scrubValue(v, depth + 1, seen));
  const out = {};
  for (const k of Object.keys(value)) {
    if (SECRET_KEY.test(k)) { out[k] = "[hidden]"; continue; }
    out[k] = scrubValue(value[k], depth + 1, seen);
  }
  return out;
}
const scrub = (v) => scrubValue(v, 0, new WeakSet());

// bodies out of a breadcrumb's data (http / xhr / fetch breadcrumbs)
function withoutBodies(data) {
  if (!data || typeof data !== "object") return data;
  const out = {};
  for (const k of Object.keys(data)) if (!BODY_KEY.test(k)) out[k] = data[k];
  return out;
}

export function scrubBreadcrumb(crumb) {
  if (!crumb) return crumb;
  const c = { ...crumb };
  if (c.data) c.data = withoutBodies(c.data);
  return scrub(c);
}

// the contexts the SDK fills itself (device model, OS, app version, trace ids): kept as they are
const SDK_CONTEXTS = new Set(["trace", "os", "device", "app", "runtime", "culture", "react_native_context", "react", "expo"]);

// Only the parts of an event that can carry what a person typed or a server sent are scrubbed; ids the SDK needs
// (event_id, debug_meta, release, dist, stack frames, trace ids) stay exactly as they are, or symbolication breaks.
export function scrubEvent(event) {
  if (!event) return event;
  const e = { ...event };
  if (typeof e.message === "string") e.message = scrubString(e.message);
  else if (e.message && typeof e.message === "object") e.message = scrub(e.message);
  if (e.logentry) e.logentry = scrub(e.logentry);
  if (e.exception && Array.isArray(e.exception.values)) {
    e.exception = { ...e.exception, values: e.exception.values.map((v) => (v && typeof v.value === "string" ? { ...v, value: scrubString(v.value) } : v)) };
  }
  if (e.request) {
    const { data, cookies, headers, query_string, ...rest } = e.request; // eslint-disable-line no-unused-vars
    e.request = rest.url ? { ...rest, url: scrubString(rest.url) } : rest;
  }
  if (e.contexts) {
    const contexts = {};
    for (const [k, v] of Object.entries(e.contexts)) {
      if (SDK_CONTEXTS.has(k)) { contexts[k] = v; continue; }
      if (k === "response" && v && typeof v === "object") { const { data, body, ...rest } = v; contexts[k] = scrub(rest); continue; } // eslint-disable-line no-unused-vars
      contexts[k] = scrub(v);
    }
    e.contexts = contexts;
  }
  if (e.extra) e.extra = scrub(e.extra);
  if (e.tags) e.tags = scrub(e.tags);
  if (typeof e.transaction === "string") e.transaction = scrubString(e.transaction);
  if (Array.isArray(e.spans)) {
    e.spans = e.spans.map((s) => (s && typeof s === "object" ? { ...s, ...(typeof s.description === "string" ? { description: scrubString(s.description) } : {}), ...(s.data ? { data: scrub(withoutBodies(s.data)) } : {}) } : s));
  }
  if (Array.isArray(e.breadcrumbs)) e.breadcrumbs = e.breadcrumbs.map(scrubBreadcrumb);
  // the user: the id only (no e-mail, name, username or IP)
  if (e.user && e.user.id != null) e.user = { id: String(e.user.id) };
  else delete e.user;
  return e;
}

export default scrubEvent;
