// app/src/analytics/metaSheetAb.js
// The Meta consent sheet A/B test (feat/meta-sheet-ab, flag metaSheetEarlyV1 from GET /api/app/flags/me). Off: nothing
// here does anything and the sheet works exactly as before (MetaConsent.js).
//
// Who is in the test: a signed-in student with the flag on whose account was made on THIS phone (sign-up here marks
// it: markSignedUpHere, called from metaEvents.registration). Everyone else: today's rule, not counted.
// The group: a stable hash of the account id, the same on any phone and on the server (services/metaSheetAb.js):
// FNV-1a (32 bit) of "metaSheetEarlyV1:<id>", even = A, odd = B.
//   A: the sheet after value (today's rule)
//   B: the sheet on Home ~1.5 s after the onboarding tour ends or is skipped (MetaConsent.js does the timing)
// Unchanged for both: once per student, "not now" never blocks, nothing for a yes, Apple's prompt only after
// "continue", nothing to Meta before the yes (consent first: metaEvents.js).
//
// Counts for tdc (POST /api/app/meta-sheet { event: shown | yes | not_now }): only for students in the test, each event
// once per student (a key on the phone; the server keeps one row per student and the first answer). The server works
// out the group itself; nothing else is sent, and nothing of it goes to Meta. Never throws.
import { useContext, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { knownFlag, subscribeFlags } from "../api/appFlags";
import { TourContext } from "../engagement/tour/TourProvider";

export const FLAG = "metaSheetEarlyV1";
export const EVENTS = ["shown", "yes", "not_now"];
const keySignedUp = (id) => `tdc.metaSheet.signedUpHere.v1.${id}`;
const keyReported = (id, event) => `tdc.metaSheet.reported.v1.${id}.${event}`;

const deps = {
  storage: AsyncStorage,
  // the app's api client (token added by it); loaded when first needed
  post: (url, body) => { const m = require("../api/api"); return (m.default || m).post(url, body, { timeout: 10000 }); },
  flag: () => knownFlag(FLAG),
};

export function fnv1a(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
/** "A" or "B": the same for the same account, always */
export const groupOf = (accountId) => (fnv1a(`${FLAG}:${String(accountId)}`) % 2 === 0 ? "A" : "B");

/** The account was made on this phone (called at sign-up). On the phone only; nothing is sent. */
export async function markSignedUpHere(accountId) {
  try {
    if (!accountId) return false;
    await deps.storage.setItem(keySignedUp(String(accountId)), "1");
    return true;
  } catch {
    return false;
  }
}
export async function signedUpHere(accountId) {
  try {
    return !!accountId && (await deps.storage.getItem(keySignedUp(String(accountId)))) === "1";
  } catch {
    return false;
  }
}

/** The student's group, or null when not in the test (flag off or unknown, not signed up on this phone, signed out) */
export async function testGroup(accountId) {
  if (!accountId || deps.flag() !== true) return null;
  return (await signedUpHere(accountId)) ? groupOf(accountId) : null;
}

/** Counts one event for a student in the test (once per student per event). "sent" | "already" | "skipped" | "error" */
export async function reportSheet(event, accountId) {
  try {
    if (!EVENTS.includes(event) || !(await testGroup(accountId))) return "skipped";
    const key = keyReported(String(accountId), event);
    if ((await deps.storage.getItem(key)) === "1") return "already";
    await deps.post("/app/meta-sheet", { event });
    await deps.storage.setItem(key, "1");
    return "sent";
  } catch {
    return "error"; // offline: the next time the event happens (or the app opens with the sheet) it isn't sent again
  }
}

/**
 * For MetaConsent.js: { group: null | "A" | "B", tourRunning, homeReady }. The group follows the flag (it can arrive
 * after the first render) and the account; the tour state comes from TourProvider (Home tells it when it's ready).
 */
export function useSheetTest(accountId) {
  const tour = useContext(TourContext) || null;
  const [group, setGroup] = useState(null);
  const [flagTick, setFlagTick] = useState(0);
  useEffect(() => subscribeFlags(() => setFlagTick((n) => n + 1)), []);
  useEffect(() => {
    let live = true;
    testGroup(accountId).then((g) => { if (live) setGroup(g); }).catch(() => { if (live) setGroup(null); });
    return () => { live = false; };
  }, [accountId, flagTick]);
  return { group, tourRunning: !!tour?.running, homeReady: !!tour?.homeReady };
}

// tests only
export const _test = { deps, keySignedUp, keyReported };
