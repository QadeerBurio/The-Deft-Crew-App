// app/src/push/pushAsk.js
// Plan N-3: ask for notifications at a good moment, with a reason, instead of on login (flag pushAskV2, off).
//   pushMoment("deal" | "confession" | "job")  a screen's good moment (first deal claimed, confession posted, job
//                                               applied). Shows the sheet (PushAskHost) when: the flag is on, the phone
//                                               hasn't allowed notifications yet, the OS can still ask, and it's due
//   due: never asked → yes; "not now" once → once more after 7 days; after that → only from Settings
//   answer("on" | "not_now")                   the sheet's buttons; "on" opens the OS prompt and saves the token
// Flag off: pushMoment does nothing (login asks, as today).
// pushReachV1 on (push/reach.js): reachMoment / answerReach replace the above: more moments (event, reward), the soft
// ask after the first login, max 3 asks 7 then 30 days apart, and the phone's real answer is recorded.
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { flagOn } from "../api/appFlags";
import * as reach from "./reach";

export const FLAG = "pushAskV2";
export const STORE_KEY = "@tdc_push_ask";
export const AGAIN_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
export const REASONS = Object.freeze({
  deal: "we'll tell you when a deal near you drops",
  confession: "know when someone replies",
  job: "hear back from employers first",
});

const listeners = new Set();
let showing = false;

/** The sheet subscribes here: fn({ kind, reason }) */
export function onPushAsk(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export async function readState() {
  try {
    const raw = await AsyncStorage.getItem(STORE_KEY);
    const s = raw ? JSON.parse(raw) : null;
    return { asks: Number(s?.asks) || 0, lastAskAt: Number(s?.lastAskAt) || 0, answered: s?.answered || null };
  } catch {
    return { asks: 0, lastAskAt: 0, answered: null };
  }
}
async function writeState(s) {
  try { await AsyncStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch { /* best effort */ }
}

/** Is a sheet due? Never asked, or "not now" once and 7 days have passed. */
export function due(state, now = Date.now()) {
  if (state.answered === "on") return false;
  if (state.asks <= 0) return true;
  return state.asks === 1 && now - state.lastAskAt >= AGAIN_AFTER_MS;
}

/** A good moment. Never throws, never blocks the screen. Resolves true when the sheet was shown. */
export async function pushMoment(kind, { now = Date.now() } = {}) {
  if (await flagOn(reach.FLAG).catch(() => false)) return reachMoment(kind, { now });
  try {
    const reason = REASONS[kind];
    if (!reason || showing || !listeners.size) return false;
    if (!(await flagOn(FLAG))) return false;
    const perm = await Notifications.getPermissionsAsync();
    if (perm?.status === "granted" || perm?.granted) return false;
    if (perm?.canAskAgain === false) return false; // denied: the "turn on in settings" row in Settings
    if (!due(await readState(), now)) return false;
    showing = true;
    listeners.forEach((fn) => { try { fn({ kind, reason }); } catch { /* the sheet's own problem */ } });
    return true;
  } catch {
    return false;
  }
}

/**
 * The sheet's answer. "on": the OS prompt (via register()), then the token is saved (save()). "not_now": counted.
 * register / save are passed in so this module stays free of the api client (and testable).
 */
export async function answer(choice, { register, save, now = Date.now() } = {}) {
  showing = false;
  const s = await readState();
  if (choice === "on") {
    await writeState({ asks: s.asks + 1, lastAskAt: now, answered: "on" });
    try {
      const token = register ? await register() : null;
      if (token && save) await save(token);
      return { granted: !!token };
    } catch {
      return { granted: false };
    }
  }
  await writeState({ asks: s.asks + 1, lastAskAt: now, answered: "not_now" });
  return { granted: false };
}

/**
 * pushReachV1: show the sheet for this moment when the phone can still ask and an ask is due. force (the banner): shown
 * whenever the phone can still ask, not counted. Never throws; true when shown.
 */
export async function reachMoment(kind, { now = Date.now(), force = false } = {}) {
  try {
    const reason = reach.COPY.reasons[kind];
    if (!reason || showing || !listeners.size) return false;
    const perm = await Notifications.getPermissionsAsync();
    if (!reach.canAsk(perm)) return false;
    if (!force && !reach.due(await reach.readState(), now)) return false;
    showing = true;
    listeners.forEach((fn) => { try { fn({ kind, reason, title: reach.COPY.title, reach: true, counted: !force }); } catch { /* the sheet's own problem */ } });
    return true;
  } catch {
    return false;
  }
}

/**
 * pushReachV1: the sheet's answer. "on": the phone's prompt (register()), then its REAL answer is recorded (a "no" is
 * an ask like any other); the token is saved by the next sync (PushReach). "not_now": recorded. counted: false for the
 * banner's own tap.
 */
export async function answerReach(choice, { counted = true, register, now = Date.now() } = {}) {
  showing = false;
  if (choice === "on") {
    try { if (register) await register(); } catch { /* the answer below says what happened */ }
    let perm = null;
    try { perm = await Notifications.getPermissionsAsync(); } catch { /* unknown */ }
    const granted = reach.isOn(perm);
    await reach.recordAsk({ counted, answer: granted ? "granted" : "denied", now });
    reach.emit("sync");
    return { granted };
  }
  await reach.recordAsk({ counted, answer: "not_now", now });
  return { granted: false };
}

export const _test = { reset: () => { showing = false; listeners.clear(); } };
