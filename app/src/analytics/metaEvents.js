// app/src/analytics/metaEvents.js
// Meta App Events (react-native-fbsdk-next): consent first (fix/restore-app-main-2, owner 15 Dec 2026). Nothing reaches
// the Meta SDK until the student has said yes: the pre-screen's "continue" or Settings → privacy "ad measurement" on.
// A fresh install, a student who hasn't answered, "not now", or no server answer yet: the SDK is never started, no
// event, no install ping, no advertising ID (and the Android manifest keeps the SDK's own logging and ad ID off:
// plugins/withAndroidAdIdDefault.js).
//
// Two separate things (feat/ios-meta-attribution):
//   1. Measurement, anonymous (only with consent "granted"): the SDK runs and sends its install ping,
//      fb_mobile_activate_app on each open and our events below, WITHOUT any identifier: no advertising ID, no advanced
//      matching, no email, phone or user id. A student can switch it off again in Settings → privacy ("ad
//      measurement"); then nothing at all goes to Meta.
//   2. Identifiers:
//      - the advertising ID: Android only with identifiers "allowed" (the pre-screen's "continue" or Settings →
//        privacy "ads with your details" on). iPhone: only after the pre-screen's "continue" AND Apple's tracking
//        prompt allowed (setAdvertiserTrackingEnabled).
//      - advanced matching (the student's email and phone, hashed by the SDK): both platforms only after "continue"
//        (and on iPhone Apple's prompt allowed). Otherwise it stays off and is cleared.
//      Measurement off turns everything off.
// Meta also needs this build to have the Meta IDs (app.config.js → extra.meta.enabled). With consent given, it starts
// at launch from what the phone knows, without waiting for the network (fix/meta-health). The server's switch (GET /api/app/flags → metaEvents, re-read at launch,
// every 5 minutes and on each return to the app) is a kill switch only: false stops Meta and is remembered on the
// phone; true or no answer keeps it on.
//
// The pre-screen (MetaConsent.js) is where consent is asked: "continue" = measurement and identifiers yes. It shows
// once per student, never at first launch: only after onboarding is finished and the student has seen value
// (markValue: the first job opened, offer claimed or discount redeemed).
//
// Each item is sent once (per-item keys kept on the phone). Every function here catches its own errors: a Meta problem
// never breaks a sign-up, a claim or an application.
//
// Events (no name, email, phone number or free text, ever; Meta's standard names where one exists, so Aggregated
// Event Measurement can map them):
//   registration(userId)              fb_mobile_complete_registration  (account sign-up)
//   offerClaimed(offerId)             tdc_offer_claimed
//   jobApplied(jobId)                 SubmitApplication
//   aiResumeCreated(resumeId, method) tdc_ai_resume_created  (method: upload_parse | tailor)
//   onboardingCompleted()             fb_mobile_tutorial_completion  (tour finished with "let's go"; skip doesn't count)
//   eventRegistered(eventId)          tdc_event_registered  (feature_name: events; free, or paid and accepted)
//   scholarshipApplied(programId)     tdc_scholarship_applied  (application saved by the server)
//   discountRedeemed(redemptionId, offerId, redeemedAt)  tdc_discount_redeemed  (recorded by the brand's scan; last 24 h only)
//   postCreated(postId)               tdc_post_created  (no params)
//   confessionCreated()               tdc_confession_created  (no params, no id anywhere, random once-key)
//   socialEngaged(type)               tdc_social_engaged  (type: like | comment; once per student per Karachi day per type)
//   aiChatUsed()                      tdc_ai_chat_used  (once per Karachi day)
//   travelAssistantUsed()             tdc_travel_assistant_used  (once per Karachi day)
//   skillshareListingCreated(id)      tdc_skillshare_listing_created
//   skillshareOfferCreated(id)        tdc_skillshare_offer_created
// Meta's standard events too (fix/meta-measurement, 16 Dec 2026; the custom ones above stay for continuity):
//   offerClaimed                      + fb_mobile_add_to_wishlist (AddToWishlist), once per offer
//   discountRedeemed(…, saved)        + fb_mobile_purchase (Purchase): fb_currency PKR + the amount saved when the server
//                                       sends it; without one, no value and no currency (never a made-up number)
//   jobApplied                        + Lead, once per job
//   contentViewed(type, id)           fb_mobile_content_view (ViewContent), job | offer, once per item per Karachi day
//   searched(type)                    fb_mobile_search (Search), job | brand, once per Karachi day; never the words
// Plus, from the SDK itself: its install ping and fb_mobile_activate_app.

import AsyncStorage from "@react-native-async-storage/async-storage";
import axios from "axios";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { BASE_URL } from "../api/api";

const KEY_FLAGS = "tdc.appFlags.v1";
const KEY_SENT = "tdc.metaSent.v1";
const KEY_DEVICE = "tdc.metaMeasurement.device.v1"; // "denied" when switched off on this phone (also while signed out)
const KEY_DEVICE_IDS = "tdc.metaIds.device.v1"; // "declined" when the student said no to identifiers on this phone (Android ad ID while signed out)
const keyConsent = (userId) => `tdc.metaConsent.v1.${userId}`; // measurement: "granted" | "denied" | null (default on)
const keyIds = (userId) => `tdc.metaIds.v1.${userId}`; // identifiers: "allowed" | "declined" | null (pre-screen not answered)
const keyValue = (userId) => `tdc.metaValue.v1.${userId}`; // { kind, at }: the first time the student saw value
const keyQueue = (userId) => `tdc.metaQueue.v1.${userId}`; // events kept before this change (sent once, then removed)
// feat/meta-sheet-ab: the account was made on this phone (read by metaSheetAb.js, the same key; on the phone only)
const keySignedUpHere = (userId) => `tdc.metaSheet.signedUpHere.v1.${userId}`;

const FLAGS_MAX_AGE = 5 * 60 * 1000; // refresh the switch when older than this
const FLAGS_EVERY = 5 * 60 * 1000; // and re-read it this often while the app is open
const QUEUE_TTL = 24 * 60 * 60 * 1000;
const SENT_MAX = 500;
const REDEEM_MAX_AGE = 24 * 60 * 60 * 1000; // older redemptions are never sent
const KARACHI_OFFSET = 5 * 60 * 60 * 1000; // Asia/Karachi is UTC+5 all year (no daylight saving)
const VALUE_KINDS = ["job_view", "offer_claimed", "discount_redeemed"];

// Fallback, OFF: log fb_mobile_activate_app ourselves on each open. Only for the case where a
// device test shows the SDK's automatic logging misses the session it was started in. It counts
// opens but does not replace the SDK's install ping.
const config = { manualActivate: false };

// Meta's names (the SDK's constants are read when present)
const EVENT = {
  registration: (sdk) => sdk?.AppEventsLogger?.AppEvents?.CompletedRegistration || "fb_mobile_complete_registration",
  application: (sdk) => sdk?.AppEventsLogger?.AppEvents?.SubmitApplication || "SubmitApplication",
  tutorial: (sdk) => sdk?.AppEventsLogger?.AppEvents?.CompletedTutorial || "fb_mobile_tutorial_completion",
  activate: () => "fb_mobile_activate_app",
  // fix/meta-measurement: Meta's standard names, next to our own events (kept for continuity)
  wishlist: (sdk) => sdk?.AppEventsLogger?.AppEvents?.AddedToWishlist || "fb_mobile_add_to_wishlist",
  purchase: (sdk) => sdk?.AppEventsLogger?.AppEvents?.Purchased || "fb_mobile_purchase",
  viewContent: (sdk) => sdk?.AppEventsLogger?.AppEvents?.ViewedContent || "fb_mobile_content_view",
  search: (sdk) => sdk?.AppEventsLogger?.AppEvents?.Searched || "fb_mobile_search",
  lead: () => "Lead", // the SDK has no Lead constant: Meta's standard name, as is
};
const PARAM = {
  method: (sdk) => sdk?.AppEventsLogger?.AppEventParams?.RegistrationMethod || "fb_registration_method",
  contentType: (sdk) => sdk?.AppEventsLogger?.AppEventParams?.ContentType || "fb_content_type",
  contentId: (sdk) => sdk?.AppEventsLogger?.AppEventParams?.ContentID || "fb_content_id",
  currency: (sdk) => sdk?.AppEventsLogger?.AppEventParams?.Currency || "fb_currency",
};

// ── dependencies (tests replace them) ──
const deps = {
  storage: AsyncStorage,
  get: (url, cfg) => axios.get(url, cfg),
  flagsUrl: () => `${String(BASE_URL || "").replace(/\/$/, "")}/app/flags`,
  buildEnabled: () => Constants.expoConfig?.extra?.meta?.enabled === true,
  loadSdk: () => require("react-native-fbsdk-next"),
  platform: () => Platform.OS,
  // iPhone's system tracking prompt (App Tracking Transparency)
  loadTracking: () => require("expo-tracking-transparency"),
  now: () => Date.now(),
  every: (fn, ms) => { const t = setInterval(fn, ms); return () => clearInterval(t); },
};

const state = {
  userId: null,
  consent: null, // the student's measurement choice: "granted" | "denied" | null (not asked yet: off)
  device: null, // this phone's measurement choice (used while signed out): "granted" | "denied" | null (off)
  deviceIds: null, // this phone's identifiers no (used while signed out): "declined" | null
  ids: null, // identifiers: "allowed" | "declined" | null (pre-screen not answered yet)
  value: null, // { kind, at } once the student has seen value
  matching: null, // { email, phone } of the signed-in student (advanced matching, only when identifiers are allowed)
  remote: null, // the server's kill switch: null (no answer yet, on) | true | false (off)
  flagsAt: 0,
  started: false,
  tracking: null, // iPhone: "granted" | "denied" | "undetermined" | null (not read yet)
  activated: false, // the fallback activation was logged since the app last came to the front
  sent: null, // Set of keys, loaded lazily
  sdk: undefined,
  applied: null, // what the SDK was last told: { ids, matching } (no repeated native calls)
};
let stopWatch = null; // the 5-minute switch check while the app is open
const listeners = new Set();
const notify = () => listeners.forEach((fn) => { try { fn(); } catch { /* nothing useful to log here */ } });
const warn = (...a) => { try { console.warn("[meta]", ...a); } catch { /* nothing useful to log here */ } };

async function read(key, fallback) {
  try {
    const raw = await deps.storage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}
async function write(key, value) {
  try {
    if (value == null) await deps.storage.removeItem(key);
    else await deps.storage.setItem(key, JSON.stringify(value));
  } catch (e) { console.warn("[meta] saving the Meta setting failed:", e?.message || e); }
}

function sdk() {
  if (state.sdk === undefined) {
    try {
      state.sdk = deps.loadSdk() || null;
    } catch {
      state.sdk = null; // native module missing (e.g. an older build)
    }
  }
  return state.sdk;
}

const isIOS = () => { try { return deps.platform() === "ios"; } catch { return false; } };
const buildOn = () => { try { return deps.buildEnabled(); } catch { return false; } };
/** Meta can be used at all (build + server switch). The UI shows the pre-screen / switches only then. */
// The server's metaEvents is a kill switch (fix/meta-health): unknown (null, not answered yet) counts as on; only an
// explicit false from the server (or the last saved one) turns Meta off.
export const metaAvailable = () => buildOn() && state.remote !== false;
/** Anonymous measurement is on: only with an explicit yes from the student (or on this phone while signed out). */
const measurementOn = () => (state.userId ? state.consent === "granted" : state.device === "granted");
const active = () => metaAvailable() && measurementOn() && !!sdk();

// ── iPhone tracking prompt ──
function tracking() {
  try { return deps.loadTracking() || null; } catch { return null; } // module missing → treated as not granted
}
async function readTracking() {
  if (!isIOS()) return null;
  try {
    const t = tracking();
    const res = t ? await t.getTrackingPermissionsAsync() : null;
    state.tracking = res?.status || "denied";
  } catch {
    state.tracking = "denied";
  }
  return state.tracking;
}

/** iPhone identifiers: a signed-in student who chose "continue" AND Apple's tracking prompt allowed. */
const iosIdsAllowed = () => active() && !!state.userId && state.ids === "allowed" && state.tracking === "granted";
/**
 * The advertising ID may be collected now. Android: only with identifiers "allowed" (signed in). iPhone: "continue" and
 * Apple's prompt allowed. Measurement off: never.
 */
const adIdAllowed = () => (isIOS() ? iosIdsAllowed() : active() && !!state.userId && state.ids === "allowed");
/** Advanced matching (email, phone): only after "continue" (and on iPhone Apple's prompt allowed), on both platforms. */
const matchingAllowed = () => (isIOS() ? iosIdsAllowed() : active() && !!state.userId && state.ids === "allowed");
// what earlier code called idsAllowed: identifiers in the full sense (advanced matching)
const idsAllowed = matchingAllowed;

/** Tell the SDK: advertising ID (adIdAllowed), advertiser tracking (iPhone) and advanced matching (matchingAllowed). */
function applyIds(s, force = false) {
  const on = adIdAllowed();
  const matching = matchingAllowed() && state.matching ? { email: state.matching.email || undefined, phone: state.matching.phone || undefined } : null;
  const sig = JSON.stringify({ on, matching });
  if (!force && state.applied === sig) return;
  // iPhone: Meta SDK 17+ reads Apple's tracking answer itself on iOS 17 and later (the flag is ignored there), but
  // iOS 15 and 16 (the app supports 15.1+) may still use it: kept on purpose
  if (isIOS()) s.Settings.setAdvertiserTrackingEnabled?.(on);
  s.Settings.setAdvertiserIDCollectionEnabled(on);
  // advanced matching: only with identifiers allowed; an empty object clears what the SDK kept
  try { s.AppEventsLogger?.setUserData?.(matching ? Object.fromEntries(Object.entries(matching).filter(([, v]) => v)) : {}); } catch (e) { warn("user data not set:", e?.message); }
  state.applied = sig;
}

// ── start / stop the SDK ──

async function start() {
  const s = sdk();
  if (!s) return false;

  try {
    if (isIOS() && state.tracking == null) await readTracking();
    // identifiers decided BEFORE the SDK starts, then automatic logging (install ping, fb_mobile_activate_app)
    applyIds(s, true);
    s.Settings.setAutoLogAppEventsEnabled(true);
    s.Settings.initializeSDK();
    state.started = true;
    if (config.manualActivate) logActivate();
    return true;
  } catch (e) {
    warn("could not start:", e?.message);
    return false;
  }
}

function stop() {
  const s = sdk();
  state.started = false;
  try {
    // the SDK can't be unloaded: no automatic logging, no events from us, no identifiers
    s?.Settings?.setAutoLogAppEventsEnabled(false);
    if (isIOS()) s?.Settings?.setAdvertiserTrackingEnabled?.(false);
    s?.Settings?.setAdvertiserIDCollectionEnabled(false);
    s?.AppEventsLogger?.setUserData?.({});
    state.applied = null;
  } catch (e) { console.warn("[meta] stopping the SDK failed:", e?.message || e); }
}

async function applyState() {
  try {
    await loadLocal(); // the phone's opt-out is known before the SDK can start
    if (active()) {
      if (!state.started) {
        if (await start()) await flushLegacyQueue();
      } else {
        const s = sdk();
        if (s) applyIds(s); // e.g. the tracking answer or the identifiers choice changed
      }
    } else if (state.started) {
      stop();
    }
  } catch (e) {
    warn("state change failed:", e?.message);
  }
}

/**
 * This phone's measurement choice, known BEFORE the SDK can start (at launch the signed-in student may not be known
 * yet). A student who refused on this phone (Settings, or "not now" on the old consent sheet, saved per student before
 * this phone-wide key existed) keeps the phone off from the first moment: no app open, no advertising ID. Saved
 * phone-wide the first time it's found.
 */
async function loadDeviceChoice() {
  const saved = await read(KEY_DEVICE, null);
  if (saved) return saved;
  try {
    const keys = (await deps.storage.getAllKeys?.()) || [];
    for (const k of keys) {
      if (!String(k).startsWith("tdc.metaConsent.v1.")) continue;
      if ((await read(k, null)) === "denied") {
        await write(KEY_DEVICE, "denied");
        return "denied";
      }
    }
  } catch (e) { warn("reading earlier choices failed:", e?.message); }
  return null;
}

/**
 * What the phone already knows, read once before the SDK may start (fix/meta-health): this phone's opt-out (and the
 * identifiers no), and the server's last answer. A kill switch the server gave earlier ("off") is kept until the server
 * says otherwise; no answer yet means unknown, which counts as on.
 */
let localLoad = null;
function loadLocal() {
  if (!localLoad) {
    localLoad = (async () => {
      if (state.device == null) state.device = await loadDeviceChoice();
      if (state.deviceIds == null) state.deviceIds = await read(KEY_DEVICE_IDS, null);
      if (state.remote == null) {
        const cached = await read(KEY_FLAGS, null);
        if (typeof cached?.metaEvents === "boolean") state.remote = cached.metaEvents;
      }
    })().catch((e) => { warn("reading the phone's Meta settings failed:", e?.message); });
  }
  return localLoad;
}

// ── the server's switch (a kill switch) ──
/**
 * Starts anonymous measurement from what the phone knows (fix/meta-health: the install ping and the app open go on the
 * very first open, without waiting for the network), then reads GET /api/app/flags. The server can only switch Meta
 * off: metaEvents false stops it (and is remembered), true or no answer keeps it on. Unreachable: the last answer, or
 * unknown (on) when there never was one.
 */
export async function refreshFlags({ force = false } = {}) {
  try {
    await loadLocal();
    if (!state.started) await applyState(); // first: start now if allowed (don't wait for a slow or failing server)
    if (!force && state.flagsAt && deps.now() - state.flagsAt < FLAGS_MAX_AGE) return metaAvailable();
    try {
      const res = await deps.get(deps.flagsUrl(), { timeout: 5000, headers: { "Cache-Control": "no-cache" } });
      // only an explicit false switches Meta off; a missing field doesn't
      state.remote = res?.data?.metaEvents !== false;
      state.flagsAt = deps.now();
      await write(KEY_FLAGS, { metaEvents: state.remote, at: state.flagsAt });
    } catch {
      // offline or slow: the last answer the server gave (none yet: unknown, on)
      const cached = await read(KEY_FLAGS, null);
      if (typeof cached?.metaEvents === "boolean") state.remote = cached.metaEvents;
    }
    await applyState();
    notify();
  } catch (e) {
    warn("flags failed:", e?.message);
  }
  return metaAvailable();
}

/**
 * The app came to the front ("active") or left it. On every return: re-read the switch and the
 * iPhone tracking answer (it can change in iOS Settings), and re-check the switch every 5 minutes
 * while the app stays open. In the background: stop checking.
 */
export async function onAppState(appState) {
  try {
    if (appState === "active") {
      if (!stopWatch) stopWatch = deps.every(() => { refreshFlags({ force: true }); }, FLAGS_EVERY);
      if (isIOS() && state.started) await readTracking();
      await refreshFlags({ force: true });
      if (config.manualActivate && state.started) logActivate();
    } else {
      state.activated = false; // the next return is a new open
      if (stopWatch) {
        stopWatch();
        stopWatch = null;
      }
    }
  } catch (e) {
    warn("app state failed:", e?.message);
  }
}

// ── who is signed in ──
/**
 * Call when the signed-in student changes (null when signed out or a guest). matching: { email, phone } for advanced
 * matching, used only while identifiers are allowed.
 */
export async function setMetaUser(userId, matching = null) {
  try {
    const id = userId ? String(userId) : null;
    const m = id && matching ? { email: String(matching.email || "").trim().toLowerCase() || null, phone: String(matching.phone || "").replace(/[^\d+]/g, "") || null } : null;
    const same = id === state.userId;
    state.matching = m;
    if (same) { await applyState(); return; }
    state.userId = id;
    state.consent = id ? await read(keyConsent(id), null) : null;
    state.ids = id ? await read(keyIds(id), null) : null;
    // the old consent sheet's "allow" included the advertising ID: kept as identifiers allowed
    if (id && state.ids == null && state.consent === "granted") state.ids = "allowed";
    state.value = id ? await read(keyValue(id), null) : null;
    await applyState();
    // events kept on the phone before this change (the SDK may already be running for the anonymous install ping)
    if (state.started) await flushLegacyQueue();
    notify();
  } catch (e) {
    warn("user change failed:", e?.message);
  }
}

/** The measurement choice: "granted" | "denied" | null (null = default, on). */
export const getConsent = () => state.consent;
/** Anonymous measurement is on for the signed-in student (or this phone). */
export const measurementAllowed = () => measurementOn();
/** The identifiers choice: "allowed" | "declined" | null (the pre-screen hasn't been answered). */
export const getIdsChoice = () => state.ids;
/** Identifiers are actually on now (choice + Apple's prompt on iPhone). */
export const identifiersOn = () => adIdAllowed();
/** Advanced matching (email, phone) is on now. */
export const matchingOn = () => matchingAllowed();
/** iPhone: Apple's tracking answer ("granted" | "denied" | "restricted" | "undetermined"); null elsewhere. */
export const trackingStatus = () => state.tracking;
/** The signed-in student's id (null when signed out or a guest). */
export const metaUser = () => state.userId;

/** Anonymous measurement on / off (Settings → privacy "ad measurement"). Off: nothing at all goes to Meta. */
export async function setConsent(allowed) {
  try {
    const v = allowed ? "granted" : "denied";
    if (state.userId) {
      state.consent = v;
      await write(keyConsent(state.userId), v);
    }
    state.device = allowed ? "granted" : "denied";
    await write(KEY_DEVICE, state.device);
    await applyState();
    notify();
    return true;
  } catch (e) {
    warn("consent failed:", e?.message);
    return false;
  }
}

/**
 * The identifiers choice: the pre-screen's "continue" (true) or "not now" (false), or the Settings switch. Saved for
 * the signed-in student; on iPhone, "continue" is followed by Apple's prompt (requestTracking, called by the screen).
 */
export async function setIdsChoice(allowed) {
  try {
    if (!state.userId) return false;
    state.ids = allowed ? "allowed" : "declined";
    await write(keyIds(state.userId), state.ids);
    // "continue" is the student's yes to measurement too (consent first: measurement never starts without one)
    if (allowed) {
      state.consent = "granted";
      await write(keyConsent(state.userId), "granted");
      state.device = "granted";
      await write(KEY_DEVICE, "granted");
    }
    // the phone remembers a no (Android's advertising ID stays off while signed out too)
    state.deviceIds = allowed ? null : "declined";
    await write(KEY_DEVICE_IDS, state.deviceIds);
    await applyState();
    notify();
    return true;
  } catch (e) {
    warn("identifiers choice failed:", e?.message);
    return false;
  }
}

/** The student saw value (first job opened, offer claimed, discount redeemed): the pre-screen may now show. Once. */
export async function markValue(kind) {
  try {
    if (!state.userId || !VALUE_KINDS.includes(kind) || state.value) return false;
    state.value = { kind, at: deps.now() };
    await write(keyValue(state.userId), state.value);
    notify();
    return true;
  } catch (e) {
    warn("value not saved:", e?.message);
    return false;
  }
}

/**
 * Should the tdc pre-screen show now? Once per student: Meta usable, measurement not switched off, a signed-in student
 * who hasn't answered it, onboarding finished, and value seen. Never at first launch (onboarding isn't finished then).
 * (Consent first: measurement isn't on before "continue", so the sheet can't wait for it.)
 */
// feat/meta-sheet-ab: early (group B of the test, metaSheetAb.js) drops only the value rule; everything else is the same
export const shouldShowPrescreen = ({ onboardingDone, early = false }) =>
  metaAvailable() && state.consent !== "denied" && !!state.userId && state.ids == null && (early === true || !!state.value) && onboardingDone === true;

/**
 * iPhone only, and only after "continue": shows Apple's tracking prompt if it was never answered, then switches the
 * identifiers on or off to match. Never asks after "not now", when Meta or measurement is off, or on Android. Returns
 * the tracking status (null when not asked).
 */
export async function requestTracking() {
  try {
    if (!isIOS() || !active() || state.ids !== "allowed") return null;
    const t = tracking();
    if (!t) return null;
    let res = await t.getTrackingPermissionsAsync();
    if (res?.status === "undetermined") res = await t.requestTrackingPermissionsAsync();
    state.tracking = res?.status || "denied";
    await applyState();
    notify();
    return state.tracking;
  } catch (e) {
    warn("tracking prompt failed:", e?.message);
    return null;
  }
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ── once per item ──
async function sentSet() {
  if (!state.sent) state.sent = new Set(await read(KEY_SENT, []));
  return state.sent;
}
async function markSent(key) {
  const set = await sentSet();
  set.add(key);
  // once-a-day keys from earlier days are no longer needed
  const today = dayKey();
  const list = [...set].filter((k) => !k.includes(":day:") || k.endsWith(`:${today}`));
  if (list.length > SENT_MAX) list.splice(0, list.length - SENT_MAX);
  state.sent = new Set(list);
  await write(KEY_SENT, list);
}


function send(name, params, value) {
  const s = sdk();

  if (!s?.AppEventsLogger) {
    throw new Error("Meta App Events SDK unavailable");
  }

  // a value only when there is a real one (Purchase: the amount saved); otherwise as before
  if (typeof value === "number") s.AppEventsLogger.logEvent(name, value, params);
  else s.AppEventsLogger.logEvent(name, params);

  // Request immediate transmission of queued events.
  s.AppEventsLogger.flush();
}

// the fallback activation (config.manualActivate): once per open; never throws
function logActivate() {
  try {
    if (state.activated || !state.started || !active()) return;
    send(EVENT.activate(), {});
    state.activated = true;
  } catch (e) {
    warn("activate not sent:", e?.message);
  }
}

// events kept on the phone before this change (when measurement waited for "allow"): sent once, then removed
async function flushLegacyQueue() {
  if (!state.userId) return;
  const queue = await read(keyQueue(state.userId), null);
  if (!queue) return;
  await write(keyQueue(state.userId), null);
  const set = await sentSet();
  for (const item of queue) {
    if (!item || deps.now() - item.at > QUEUE_TTL || set.has(item.key)) continue;
    try {
      send(item.name, item.params);
      await markSent(item.key);
    } catch (e) {
      warn("kept event not sent:", e?.message);
    }
  }
}

/**
 * Logs one event, anonymously (identifiers only ever come from the SDK settings above). Returns what happened (for
 * tests and logs), never throws:
 *   "sent" | "duplicate" | "off" | "no_consent" (measurement switched off) | "no_user" | "error"
 * (the wrappers below also return "old", "invalid" or "no_id" without logging anything)
 */
async function log(build, key, forUserId) {
  try {
    if (!metaAvailable()) return "off";
    const userId = forUserId ? String(forUserId) : state.userId;
    if (!userId) return "no_user";
    const fullKey = `${userId}:${key}`;
    if ((await sentSet()).has(fullKey)) return "duplicate";

    // the student this event belongs to (sign-up: may not be the active user yet)
    const consent = userId === state.userId ? state.consent : await read(keyConsent(userId), null);
    if (consent !== "granted") return "no_consent"; // consent first: only an explicit yes
    const s = sdk();
    if (!s) return "off";
    if (!state.started) await applyState();
    if (!state.started) return "off";
    const { name, params, value } = build(s);
    send(name, params, value);
    await markSent(fullKey);
    return "sent";
  } catch (e) {
    warn("event not sent:", e?.message);
    return "error";
  }
}

const id = (v) => String(v ?? "").slice(0, 64);

/** The Karachi date (YYYY-MM-DD) for once-a-day keys, whatever the phone's time zone. */
export function dayKey(at = deps.now()) {
  return new Date(Number(at) + KARACHI_OFFSET).toISOString().slice(0, 10);
}
// once per student per Karachi day
const daily = (what) => `${what}:day:${dayKey()}`;
// a key that says nothing about the item (confessions: not even their id)
const randomKey = () => `${deps.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
const SOCIAL_TYPES = ["like", "comment"];
const VIEW_TYPES = ["job", "offer"];
const SEARCH_TYPES = ["job", "brand"];
/** the amount saved on a redemption, in PKR, when the server sends one; otherwise null (never a made-up number) */
export function savedValue(v) {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

export const metaEvents = {
  /** account sign-up confirmed by the server */
  registration: async (userId) => {
    // the account was made on this phone (the sheet A/B test; on the phone only, nothing sent)
    if (userId) { try { await deps.storage.setItem(keySignedUpHere(String(userId)), "1"); } catch { /* not worth failing a sign-up */ } }
    return log((s) => ({ name: EVENT.registration(s), params: { [PARAM.method(s)]: "email" } }), "registration", userId);
  },
  /** offer claim confirmed by the server */
  // plus Meta's standard AddToWishlist for the same claim (its own once-key: one claim = one of each)
  offerClaimed: async (offerId) => {
    // also the student's first value moment (the pre-screen may follow)
    await markValue("offer_claimed");
    const out = await log((s) => ({ name: "tdc_offer_claimed", params: { [PARAM.contentType(s)]: "offer", [PARAM.contentId(s)]: id(offerId) } }), `offer:${id(offerId)}`);
    await log((s) => ({ name: EVENT.wishlist(s), params: { [PARAM.contentType(s)]: "offer", [PARAM.contentId(s)]: id(offerId) } }), `wish:offer:${id(offerId)}`);
    return out;
  },
  /** job application confirmed by the server; plus Meta's standard Lead (its own once-key) */
  jobApplied: async (jobId) => {
    const out = await log((s) => ({ name: EVENT.application(s), params: { [PARAM.contentType(s)]: "job", [PARAM.contentId(s)]: id(jobId) } }), `job:${id(jobId)}`);
    await log((s) => ({ name: EVENT.lead(s), params: { [PARAM.contentType(s)]: "job", [PARAM.contentId(s)]: id(jobId) } }), `lead:job:${id(jobId)}`);
    return out;
  },
  /** a job or an offer opened (the detail loaded); Meta's ViewContent, once per item per Karachi day */
  contentViewed: async (type, itemId) => {
    if (!VIEW_TYPES.includes(type)) return "invalid";
    if (!itemId) return "no_id";
    return log((s) => ({ name: EVENT.viewContent(s), params: { [PARAM.contentType(s)]: type, [PARAM.contentId(s)]: id(itemId) } }), daily(`view:${type}:${id(itemId)}`));
  },
  /** a job or brand search run; Meta's Search, at most once per student per Karachi day, never the words typed */
  searched: async (type) => {
    if (!SEARCH_TYPES.includes(type)) return "invalid";
    return log((s) => ({ name: EVENT.search(s), params: { [PARAM.contentType(s)]: type } }), daily("search"));
  },
  /** AI resume made: upload_parse (from a CV) or tailor (to a job) */
  aiResumeCreated: (resumeId, method) =>
    log((s) => ({ name: "tdc_ai_resume_created", params: { method: id(method) } }), `resume:${id(method)}:${id(resumeId)}`),
  /** app tour finished on its last step (not skipped); Meta's standard tutorial event, once per student */
  onboardingCompleted: () =>
    log((s) => ({ name: EVENT.tutorial(s), params: {} }), "onboarding"),
  /** event registration accepted by the server; feature_name only, once per event */
  eventRegistered: (eventId) =>
    log(() => ({ name: "tdc_event_registered", params: { feature_name: "events" } }), `event:${id(eventId)}`),
  /** scholarship application saved by the server; once per program */
  scholarshipApplied: (programId) =>
    log((s) => ({ name: "tdc_scholarship_applied", params: { [PARAM.contentType(s)]: "scholarship", [PARAM.contentId(s)]: id(programId) } }), `scholarship:${id(programId)}`),
  /** a redemption the server recorded (brand scan or promo code); once per redemption, last 24 h only */
  // plus Meta's standard Purchase: PKR and the amount saved when the server sends it, else no value at all
  discountRedeemed: async (redemptionId, offerId, redeemedAt, saved) => {
    const at = new Date(redeemedAt).getTime();
    if (!redemptionId || !Number.isFinite(at) || deps.now() - at > REDEEM_MAX_AGE) return "old";
    await markValue("discount_redeemed");
    const out = await log((s) => ({ name: "tdc_discount_redeemed", params: { [PARAM.contentType(s)]: "offer", [PARAM.contentId(s)]: id(offerId) } }), `redeem:${id(redemptionId)}`);
    const value = savedValue(saved);
    await log((s) => ({
      name: EVENT.purchase(s),
      params: { [PARAM.contentType(s)]: "offer", [PARAM.contentId(s)]: id(offerId), ...(value != null ? { [PARAM.currency(s)]: "PKR" } : {}) },
      ...(value != null ? { value } : {}),
    }), `purchase:${id(redemptionId)}`);
    return out;
  },
  /** post saved by the server; no params */
  postCreated: (postId) =>
    log(() => ({ name: "tdc_post_created", params: {} }), `post:${postId ? id(postId) : randomKey()}`),
  /** confession saved by the server; no params, and no id in the params, the once-key or the queue */
  confessionCreated: () =>
    log(() => ({ name: "tdc_confession_created", params: {} }), `confession:${randomKey()}`),
  /** like or comment accepted by the server (posts and confessions); unlikes never call this */
  socialEngaged: async (type) => {
    if (!SOCIAL_TYPES.includes(type)) return "invalid";
    return log(() => ({ name: "tdc_social_engaged", params: { type } }), daily(`social:${type}`));
  },
  /** the AI chat returned a reply; once per Karachi day */
  aiChatUsed: () =>
    log(() => ({ name: "tdc_ai_chat_used", params: { feature_name: "ai_chat" } }), daily("ai_chat")),
  /** the travel assistant answered; once per Karachi day */
  travelAssistantUsed: () =>
    log(() => ({ name: "tdc_travel_assistant_used", params: { feature_name: "travel_assistant" } }), daily("travel")),
  /** skillshare listing saved by the server */
  skillshareListingCreated: async (listingId) =>
    !listingId ? "no_id" : log((s) => ({ name: "tdc_skillshare_listing_created", params: { [PARAM.contentType(s)]: "skillshare_listing", [PARAM.contentId(s)]: id(listingId) } }), `listing:${id(listingId)}`),
  /** skillshare offer saved by the server */
  skillshareOfferCreated: async (offerId) =>
    !offerId ? "no_id" : log((s) => ({ name: "tdc_skillshare_offer_created", params: { [PARAM.contentType(s)]: "skillshare_offer", [PARAM.contentId(s)]: id(offerId) } }), `skilloffer:${id(offerId)}`),
};

// tests only
export const _test = {
  deps,
  state,
  config,
  FLAGS_EVERY,
  reset: () => {
    Object.assign(state, { userId: null, consent: null, device: null, deviceIds: null, ids: null, value: null, matching: null, remote: null, flagsAt: 0, started: false, tracking: null, activated: false, sent: null, sdk: undefined, applied: null });
    if (stopWatch) { try { stopWatch(); } catch { /* nothing useful to log here */ } }
    stopWatch = null;
    localLoad = null;
    config.manualActivate = false;
    listeners.clear();
  },
};

export default metaEvents;
