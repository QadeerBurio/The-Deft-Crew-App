// app/src/analytics/MetaConsent.js
// MetaEventsHost: follows the signed-in student, reads the server's switch (at launch and when the app comes back),
// and shows the tdc pre-screen once. useMetaConsent: the same choices for Settings → privacy.
//
// Consent first (metaEvents.js): nothing goes to Meta before the student says yes. The pre-screen is that question:
// one plain line, "continue" (measurement and identifiers: the advertising ID and advanced matching) or "not now". It never shows at first launch:
// only once onboarding is finished and the student has seen value (first job opened, offer claimed or discount
// redeemed). On iPhone, Apple's tracking prompt follows "continue" (never "not now"); on Android "continue" is the
// opt-in. No pressure: "not now" closes it, the app isn't blocked, nothing is given for allowing, and it isn't asked
// again (Settings → privacy can change it).
// feat/meta-sheet-ab (flag metaSheetEarlyV1, off = exactly the above): students whose account was made on this phone are
// split 50/50 by their account id (metaSheetAb.js). A: the rule above. B: the same sheet on Home ~1.5 s after the
// onboarding tour ends or is skipped, without waiting for value. Shown / yes / not now are counted for tdc (counts only,
// never to Meta). Everything else is the same for both.
import React, { useContext, useEffect, useState } from "react";
import { AppState, Platform, View, Text, StyleSheet } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AuthContext } from "../context/AuthContext";
import { Sheet, Button } from "../ui";
import { color as T, font as F, MAX_FONT_SCALE } from "../theme/tokens";
import { holdTour, releaseTour } from "../engagement/tour/tourGate";
import {
  metaAvailable, measurementAllowed, setConsent, getIdsChoice, setIdsChoice, identifiersOn, trackingStatus,
  setMetaUser, refreshFlags, subscribe, onAppState, requestTracking, shouldShowPrescreen,
} from "./metaEvents";
import { checkRedemptions } from "./metaRedemptions";
import { reportMetaBuild } from "./metaBuildReport";
import { useSheetTest, reportSheet, testGroup, FLAG as SHEET_FLAG } from "./metaSheetAb";
import { knownFlag, subscribeFlags } from "../api/appFlags";
import * as afterOnboarding from "../onboarding/afterOnboarding"; // feat/ambassador-popup: one sheet at a time, in order

export const EARLY_DELAY_MS = 1500; // group B: after the tour ends (or is skipped), on Home

// the app tour's own key: "pending" from a fresh install until it's finished or skipped (TourProvider.js)
const TOUR_DEVICE_KEY = "@tdc_tour_device_v1_done";
export const PRESCREEN_TEXT = "allow tdc to show you better student deals in ads";

// "continue": identifiers allowed for this student, then (iPhone, if never answered) Apple's prompt, once the sheet
// has closed
export async function continuePrescreen() {
  const ok = await setIdsChoice(true);
  if (ok && Platform.OS === "ios") setTimeout(() => { requestTracking(); }, 600);
  return ok;
}

export function useMetaConsent() {
  const [, setTick] = useState(0);
  useEffect(() => subscribe(() => setTick((n) => n + 1)), []);
  return {
    available: metaAvailable(),
    // anonymous measurement (Settings → privacy "ad measurement")
    allowed: measurementAllowed(),
    setAllowed: (v) => setConsent(!!v),
    // identifiers (Settings → privacy "ads with your details"): only after "continue" (or this switch on), both platforms
    idsChoice: getIdsChoice(),
    detailsOn: getIdsChoice() === "allowed",
    idsOn: identifiersOn(),
    tracking: trackingStatus(),
    setIdsAllowed: (v) => (v ? continuePrescreen() : setIdsChoice(false)),
  };
}

// nudge: anything that changes when the tour may have just ended (checked at once, not at the next 4 s)
function useOnboardingDone(userId, nudge) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    let live = true;
    // finished or skipped ("1"), or an install from before the tour (no key); "pending" until then
    const check = () => AsyncStorage.getItem(TOUR_DEVICE_KEY)
      .then((v) => { if (live) setDone(v !== "pending"); })
      .catch(() => { if (live) setDone(false); });
    check();
    const t = setInterval(check, 4000); // the tour finishing writes the key; checked again shortly after
    return () => { live = false; clearInterval(t); };
  }, [userId, nudge]);
  return done;
}

export default function MetaEventsHost() {
  const { user, token, isGuest } = useContext(AuthContext) || {};
  const userId = !isGuest && token ? user?._id || user?.id || null : null;
  useMetaConsent(); // re-render on every change
  const [ready, setReady] = useState(false);
  const test = useSheetTest(userId); // { group: null | "A" | "B", tourRunning, homeReady }
  const early = test.group === "B";
  const onboardingDone = useOnboardingDone(userId, test.tourRunning);
  // group B: on Home, the tour over, then EARLY_DELAY_MS
  const homeNow = early && onboardingDone && !test.tourRunning && test.homeReady;
  const [earlyReady, setEarlyReady] = useState(false);
  useEffect(() => {
    if (!homeNow) return undefined; // not in group B, or not yet on Home with the tour over: nothing to time
    const t = setTimeout(() => setEarlyReady(true), EARLY_DELAY_MS);
    return () => { clearTimeout(t); setEarlyReady(false); }; // left Home / tour again: the ~1.5 s start over
  }, [homeNow]);

  // the student whose choices apply (email / phone only for advanced matching, used only with identifiers allowed)
  useEffect(() => {
    setMetaUser(userId, userId ? { email: user?.email, phone: user?.phone } : null).then(() => checkRedemptions());
  }, [userId, user?.email, user?.phone]);
  // once per build: tell the server whether this build carries the Meta IDs (nothing about the student or the phone)
  useEffect(() => { reportMetaBuild(); }, []);
  // the server's switch: at launch, on every return to the front, and every 5 minutes while open
  useEffect(() => {
    if (AppState.currentState === "active") onAppState("active"); // reads the switch now
    else refreshFlags({ force: true });
    const sub = AppState.addEventListener("change", (s) => {
      // the switch first, then any redemption recorded while the app was away
      Promise.resolve(onAppState(s)).then(() => { if (s === "active") checkRedemptions(); });
    });
    return () => {
      sub.remove();
      onAppState("background"); // stops the 5-minute check
    };
  }, []);
  // not on top of a screen that is still loading
  useEffect(() => {
    setReady(false);
    if (!userId) return undefined;
    const t = setTimeout(() => setReady(true), 1500);
    return () => clearTimeout(t);
  }, [userId]);

  // feat/ambassador-popup: the early sheet is the queue's 2nd slot (after the push ask); it shows only once the queue
  // gives it the screen. The later sheet (group A, after value) never shows while a queued sheet is up.
  const [queueTick, setQueueTick] = useState(0);
  useEffect(() => afterOnboarding.subscribe(() => setQueueTick((n) => n + 1)), []);
  const [claimed, setClaimed] = useState(false);
  const earlyWanted = !!userId && ready && early && homeNow && earlyReady && shouldShowPrescreen({ onboardingDone, early: true });
  useEffect(() => {
    if (!earlyWanted || claimed) return undefined;
    const tryNow = () => { if (afterOnboarding.begin("meta")) setClaimed(true); };
    tryNow();
    const t = setInterval(tryNow, 500);
    return () => clearInterval(t);
  }, [earlyWanted, claimed, queueTick]);
  // claimed but it can't show any more (left Home, the tour again) before an answer: back to waiting
  useEffect(() => {
    if (claimed && !earlyWanted && afterOnboarding.state("meta") === "showing") { setClaimed(false); afterOnboarding.cancel("meta"); }
  }, [claimed, earlyWanted]);
  // not shown right after the tour for this student (group A, not in the test, answered already): the slot isn't needed
  const [flagTick, setFlagTick] = useState(0);
  useEffect(() => subscribeFlags(() => setFlagTick((n) => n + 1)), []);
  useEffect(() => {
    if (!userId || !ready || knownFlag(SHEET_FLAG) === null) return undefined;
    let live = true;
    afterOnboarding.reset(userId);
    testGroup(userId).then((g) => {
      if (live && (g !== "B" || !shouldShowPrescreen({ onboardingDone: true, early: true }))) afterOnboarding.settle("meta");
    }).catch(() => { if (live) afterOnboarding.settle("meta"); });
    return () => { live = false; };
  }, [userId, ready, flagTick]);
  const queueFree = !afterOnboarding.showingNow() || afterOnboarding.showingNow() === "meta";
  void queueTick;
  const visible = !!userId && ready && (early ? earlyWanted && claimed : queueFree && shouldShowPrescreen({ onboardingDone }));
  // the test's counts (only students in it; once each)
  useEffect(() => { if (visible && test.group) reportSheet("shown", userId); }, [visible, test.group, userId]);
  const answer = (yes) => {
    if (test.group) reportSheet(yes ? "yes" : "not_now", userId);
    if (claimed) { setClaimed(false); afterOnboarding.end("meta"); } // the next sheet may go
    return yes ? continuePrescreen() : setIdsChoice(false);
  };
  // the onboarding tour waits while this sheet is up
  useEffect(() => {
    if (!visible) return undefined;
    holdTour("meta-prescreen");
    return () => releaseTour("meta-prescreen");
  }, [visible]);

  return (
    <Sheet visible={visible} onClose={() => answer(false)} title={PRESCREEN_TEXT} scroll={false}>
      <View>
        <Text style={styles.body} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {Platform.OS === "ios" ? "next, your iPhone will ask. you can change this any time in settings → privacy." : "you can change this any time in settings → privacy."}
        </Text>
        <Button title="continue" variant="accent" onPress={() => answer(true)} style={styles.btn} accessibilityLabel="continue" />
        <Button title="not now" variant="ghost" onPress={() => answer(false)} accessibilityLabel="not now" />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { fontFamily: F.body, fontSize: 14.5, lineHeight: 21, color: T.ink, marginBottom: 12 },
  btn: { marginTop: 4, marginBottom: 6 },
});
