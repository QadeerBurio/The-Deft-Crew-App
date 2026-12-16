// app/src/onboarding/afterOnboarding.js (feat/ambassador-popup)
// One queue for the sheets that follow onboarding, so only ONE shows at a time and always in this order:
//   1. push    the notifications ask (push/PushReach.js "welcome" → push/PushAskHost.js)
//   2. meta    the Meta consent sheet when it shows right after the tour (analytics/MetaConsent.js, group B)
//   3. ambassador  "become a tdc ambassador" (crew/AmbassadorPopupHost.js), ~2 s after the previous one closed
// Each host says when its slot is not needed (settle), when it shows (begin) and when it closed (end). A slot may begin
// only when every earlier slot is settled or ended, nothing else is on screen (the tour gate: the tour, alerts,
// celebrations, permission prompts, other sheets), the keyboard is down, the screen hasn't just changed, and its gap
// after the previous close has passed. The queue belongs to one account: another account starts it again.
//   reset(accountId) · settle(slot) · reopen(slot) · canBegin(slot) · begin(slot) → true | false · end(slot) · cancel(slot) · state(slot)
//   subscribe(fn) · noteScreenChange() · setKeyboard(visible)
import { holdTour, releaseTour, isTourHeld } from "../engagement/tour/tourGate";

export const ORDER = Object.freeze(["push", "meta", "ambassador"]);
export const GAP_MS = Object.freeze({ push: 0, meta: 0, ambassador: 2000 });
export const SCREEN_SETTLE_MS = 800;
const HOLD = (slot) => `after-onboarding:${slot}`;

const deps = { now: () => Date.now(), tourHeld: () => isTourHeld() };
let account = null;
let slots = {};
let showing = null;
let lastClosedAt = 0;
let lastScreenAt = 0;
let keyboard = false;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => { try { fn(); } catch { /* a listener's own problem */ } });

function fresh() {
  slots = Object.fromEntries(ORDER.map((s) => [s, "waiting"]));
  showing = null;
  lastClosedAt = 0;
}
fresh();

/** The queue for this account (a new account, or signed out: everything waits again) */
export function reset(accountId) {
  const id = accountId ? String(accountId) : null;
  if (id === account) return;
  if (showing) releaseTour(HOLD(showing));
  account = id;
  fresh();
  emit();
}

export const state = (slot) => slots[slot];
export const showingNow = () => showing;

/** This slot won't show now (not needed, or it already happened): the next one may go */
export function settle(slot) {
  if (!ORDER.includes(slot) || slots[slot] !== "waiting") return;
  slots[slot] = "settled";
  emit();
}

/** It's needed after all (its flag came on): waiting again, only while nothing after it has started */
export function reopen(slot) {
  if (!ORDER.includes(slot) || slots[slot] !== "settled") return;
  if (ORDER.slice(ORDER.indexOf(slot) + 1).some((s) => slots[s] !== "waiting")) return;
  slots[slot] = "waiting";
  emit();
}

const earlierDone = (slot) => ORDER.slice(0, ORDER.indexOf(slot)).every((s) => slots[s] === "settled" || slots[s] === "ended");

/** May this slot show now? (doesn't claim it) */
export function canBegin(slot) {
  if (!ORDER.includes(slot) || slots[slot] !== "waiting") return false;
  if (showing || !earlierDone(slot)) return false;
  if (deps.tourHeld() || keyboard) return false;
  const t = deps.now();
  if (t - lastScreenAt < SCREEN_SETTLE_MS) return false;
  if (lastClosedAt && t - lastClosedAt < (GAP_MS[slot] || 0)) return false;
  return true;
}

/** Claims the screen for this slot (holds the tour gate). false: not now */
export function begin(slot) {
  if (!canBegin(slot)) return false;
  slots[slot] = "showing";
  showing = slot;
  holdTour(HOLD(slot));
  emit();
  return true;
}

/** The slot's sheet closed (answered or dismissed) */
export function end(slot) {
  if (slots[slot] !== "showing") return;
  slots[slot] = "ended";
  showing = null;
  lastClosedAt = deps.now();
  releaseTour(HOLD(slot));
  emit();
}

/** It couldn't show after all (left Home before it appeared): back to waiting, nothing counted */
export function cancel(slot) {
  if (slots[slot] !== "showing") return;
  slots[slot] = "waiting";
  showing = null;
  releaseTour(HOLD(slot));
  emit();
}

export function noteScreenChange() { lastScreenAt = deps.now(); emit(); }
export function setKeyboard(visible) { keyboard = !!visible; emit(); }

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// tests only
export const _test = { deps, reset: () => { account = null; fresh(); lastScreenAt = 0; keyboard = false; } };
