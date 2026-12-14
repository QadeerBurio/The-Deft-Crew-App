// app/src/push/reach.js
// Push reach (flag pushReachV1, off by default): the rules, kept free of screens so they can be tested.
//   asks       a soft ask (the existing sheet) once after the first login, then at good moments (deal, confession,
//              job, event, reward): at most 3 automatic asks, the 2nd 7+ days after the 1st, the 3rd 30+ days after the
//              2nd; never when notifications are allowed or the phone won't show its prompt any more. A tap on the
//              banner is the student's own choice: it opens the sheet but isn't counted.
//   sync       on every app open and return to the app (PushReach): the permission is reported to the server when it
//              changes; with notifications allowed, the token is saved when it changed or wasn't saved for 24 h; a failed
//              save is retried (30 s, 2 min, 10 min, then every 30 min while the app is open); a token Expo can't give
//              is reported once a day (the error code only)
//   banner     "notifications are off" on Home and Profile: hidden for a week by its close button
// Everything here is local to the phone (AsyncStorage); the token itself is never stored, only a short hash of it.
// Flag off: nothing calls this module.
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";

export const FLAG = "pushReachV1";
export const STORE_KEY = "@tdc_push_reach";
const DAY = 24 * 60 * 60 * 1000;
export const MAX_ASKS = 3;
export const GAPS_MS = [7 * DAY, 30 * DAY];
export const BANNER_EVERY_MS = 7 * DAY;
export const RESAVE_MS = DAY;
export const RETRY_MS = [30 * 1000, 2 * 60 * 1000, 10 * 60 * 1000, 30 * 60 * 1000];

// the words (owner: plain, short, say what they get)
export const COPY = Object.freeze({
  title: "turn on notifications?",
  on: "turn on",
  notNow: "not now",
  reasons: Object.freeze({
    welcome: "we'll tell you about deals near you, events on your campus and rewards you can claim.",
    banner: "we'll tell you about deals near you, events on your campus and rewards you can claim.",
    deal: "we'll tell you when a new deal drops near you.",
    confession: "know when someone replies to your confession.",
    job: "hear back from employers the moment they reply.",
    event: "get your event reminders, and new events on your campus.",
    reward: "we'll tell you when a new reward drops.",
  }),
  banner: Object.freeze({
    title: "notifications are off",
    ask: "turn them on for deals near you, your campus events and rewards.",
    settings: "turn them on in your phone settings for deals near you, your campus events and rewards.",
    askAction: "turn on",
    settingsAction: "open settings",
    hide: "hide for a week",
  }),
  settingsRow: Object.freeze({
    title: "notifications are off",
    ask: "turn on for deals near you, your campus events and rewards",
    deniedTitle: "notifications are off for tdc",
    denied: "open your phone settings to turn them on",
  }),
});

// ── a tiny event hub: "home" (Home was shown), "sync" (sync now), "state" (the stored state changed) ──
const hub = new Map();
export function on(evt, fn) {
  if (!hub.has(evt)) hub.set(evt, new Set());
  hub.get(evt).add(fn);
  return () => hub.get(evt)?.delete(fn);
}
export function emit(evt, arg) {
  (hub.get(evt) || []).forEach((fn) => { try { fn(arg); } catch { /* a listener's own problem */ } });
}
let homeSeen = false;
export function markHomeSeen() { if (!homeSeen) { homeSeen = true; emit("home"); } }
export const wasHomeSeen = () => homeSeen;

// ── the stored state ──
const EMPTY = Object.freeze({ asks: 0, lastAskAt: 0, lastAnswer: null, bannerHiddenAt: 0, reported: null, savedHash: null, savedAt: 0, problemDay: null });
export async function readState() {
  try {
    const raw = await AsyncStorage.getItem(STORE_KEY);
    return { ...EMPTY, ...(raw ? JSON.parse(raw) : {}) };
  } catch {
    return { ...EMPTY };
  }
}
export async function writeState(patch) {
  const next = { ...(await readState()), ...patch };
  try { await AsyncStorage.setItem(STORE_KEY, JSON.stringify(next)); } catch { /* best effort */ }
  emit("state", next);
  return next;
}

// ── pure rules ──
export const isOn = (perm) => perm?.status === "granted" || perm?.granted === true;
/** the phone can still show its own prompt */
export const canAsk = (perm) => !isOn(perm) && perm?.canAskAgain !== false;
/** an automatic ask is due: fewer than 3, and the gap since the last one has passed */
export function due(state, now = Date.now()) {
  if (state.lastAnswer === "granted") return false;
  if (state.asks >= MAX_ASKS) return false;
  if (state.asks <= 0) return true;
  return now - (state.lastAskAt || 0) >= GAPS_MS[Math.min(state.asks, GAPS_MS.length) - 1];
}
export function bannerDue(state, perm, now = Date.now()) {
  return !!perm && !isOn(perm) && (!state.bannerHiddenAt || now - state.bannerHiddenAt >= BANNER_EVERY_MS);
}
export const bannerAction = (perm) => (perm?.canAskAgain === false ? "settings" : "ask");
export const retryDelay = (attempt) => RETRY_MS[Math.min(Math.max(0, attempt), RETRY_MS.length - 1)];
export const karachiDay = (now = Date.now()) => new Date(now + 5 * 3600 * 1000).toISOString().slice(0, 10);
export const statusOf = (perm) => (isOn(perm) ? "granted" : perm?.status === "denied" ? "denied" : "undetermined");
/** a short code for the server (never a message): the error's code or name */
export function errorTypeOf(err) {
  const c = String(err?.code || err?.name || "unknown");
  return /^[A-Za-z0-9_.:-]{1,60}$/.test(c) ? c : "unknown";
}
/** a short hash of account + token (the token itself is never stored) */
export function hashOf(s) {
  let h = 5381;
  const str = String(s || "");
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** an ask was shown and answered: counted (automatic) or not (the banner); answer "granted" | "denied" | "not_now" */
export async function recordAsk({ counted = true, answer, now = Date.now() } = {}) {
  const s = await readState();
  return writeState(counted ? { asks: s.asks + 1, lastAskAt: now, lastAnswer: answer } : { lastAnswer: answer });
}
export const hideBanner = (now = Date.now()) => writeState({ bannerHiddenAt: now });

/**
 * One sync. deps: { accountId, getPermissions(), getToken() → {token}|{errorType}|{}, save(token) → {ok},
 * report(status), reportProblem(errorType), now }. Never throws.
 * → { reported?, saved?, skipped?, failed?, problem? }   failed = the save didn't go through (retry later)
 */
export async function syncOnce(deps) {
  const out = {};
  try {
    const now = deps.now ?? Date.now();
    let s = await readState();
    const perm = await deps.getPermissions();
    const status = statusOf(perm);
    if (status !== s.reported) {
      try { await deps.report(status); s = await writeState({ reported: status }); out.reported = status; } catch { /* next time */ }
    }
    if (status !== "granted") return out;
    const t = (await deps.getToken()) || {};
    if (!t.token) {
      if (t.errorType && s.problemDay !== karachiDay(now)) {
        try { await deps.reportProblem(t.errorType); await writeState({ problemDay: karachiDay(now) }); out.problem = t.errorType; } catch { /* next time */ }
      }
      return out;
    }
    const h = hashOf(`${deps.accountId || ""}|${t.token}`);
    if (h === s.savedHash && now - (s.savedAt || 0) < RESAVE_MS) { out.skipped = true; return out; }
    const r = await deps.save(t.token);
    if (r?.ok) { await writeState({ savedHash: h, savedAt: now }); out.saved = true; } else out.failed = true;
  } catch {
    out.failed = true;
  }
  return out;
}

export const _test = { reset: () => { hub.clear(); homeSeen = false; } };
