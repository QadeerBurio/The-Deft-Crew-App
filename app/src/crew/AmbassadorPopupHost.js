// app/src/crew/AmbassadorPopupHost.js (feat/ambassador-popup, flags ambassadorPopupV1 + ambassadorV2)
// "become a tdc ambassador" once, for a student who signed up on THIS phone (the Meta sheet's rule), after sign-up →
// Home → the tour finished or skipped → the permission asks (push, then the Meta sheet when it shows). It is the
// after-onboarding queue's last slot (onboarding/afterOnboarding.js): ~2 s after the previous sheet closed, never on top
// of another sheet, an alert, the keyboard or a screen change. The server decides whether this student may see it and
// keeps the answer: "apply now" (→ the existing application screen) or "not now", then never again, on any phone.
// Never for a guest, an ambassador, a student who applied, a suspended account, or an account made elsewhere.
// Motion: a spring slide-up with a fade, the badge pops in and a little confetti falls once; with "reduce motion" on,
// it only fades in (no spring, no pop, no confetti). Mounted once in App.js.
import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, AppState, Dimensions, Easing, Keyboard, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Button from "../ui/Button";
import { AuthContext } from "../context/AuthContext";
import { TourContext } from "../engagement/tour/TourProvider";
import useFlag from "../hooks/useFlag";
import { FLAGS } from "../api/upgradeFlags";
import { navigationRef } from "../navigation/navigationRef";
import { navigateAnywhere } from "../navigation/routes";
import { signedUpHere } from "../analytics/metaSheetAb";
import * as afterOnboarding from "../onboarding/afterOnboarding";
import { color as T, font as F, MAX_FONT_SCALE } from "../theme/tokens";

export const TITLE = "become a tdc ambassador";
export const LINE = "be tdc on your campus. help students find the deals, events and jobs that are already here.";
// only what the programme really gives (screens/Crew/AmbassadorIntro.js)
export const PERKS = Object.freeze([
  "a tdc certificate anyone can verify",
  "150 points for every friend who joins and verifies",
  "a recommendation letter once you've done the work",
]);
export const POPUP_FLAG = "ambassadorPopupV1"; // not one of the six plan flags (api/upgradeFlags.js), so named here
const TOUR_DEVICE_KEY = "@tdc_tour_device_v1_done"; // "pending" until the tour is finished or skipped (TourProvider.js)
export const ANSWERED_KEY = (id) => `@tdc_ambassador_popup_answered:${id}`;
const CHECK_EVERY_MS = 1000;
const GIVE_UP_MS = 10 * 60 * 1000;

const deps = {
  get: (url) => { const m = require("../api/api"); return (m.default || m).get(url, { timeout: 10000 }); },
  post: (url, body) => { const m = require("../api/api"); return (m.default || m).post(url, body, { timeout: 10000 }); },
  storage: AsyncStorage,
  everyMs: CHECK_EVERY_MS,
};
const send = (event) => deps.post("/crew/popup", { event }).catch(() => null);

/** May this student see it (server)? Answered on this phone before but not reached the server: send it now, no popup */
export async function serverSaysShow(userId) {
  const local = await deps.storage.getItem(ANSWERED_KEY(userId)).catch(() => null);
  if (local === "apply" || local === "not_now") { await send(local); return false; }
  const r = await deps.get("/crew/popup");
  return r?.data?.data?.show === true;
}

function Confetti() {
  const { width } = Dimensions.get("window");
  const colors = [T.yellow, T.ink, "#E8505B", "#2B7FC0"];
  const pieces = useRef(Array.from({ length: 14 }, (_, i) => ({
    x: width * 0.15 + Math.random() * width * 0.7, drift: (Math.random() - 0.5) * 60, delay: Math.random() * 250, size: 5 + Math.random() * 4,
    color: colors[i % colors.length], v: new Animated.Value(0),
  }))).current;
  useEffect(() => {
    const a = Animated.parallel(pieces.map((p) => Animated.timing(p.v, { toValue: 1, duration: 1300, delay: p.delay, easing: Easing.out(Easing.quad), useNativeDriver: true })));
    a.start();
    return () => a.stop();
  }, [pieces]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="ambassador-confetti" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {pieces.map((p, i) => (
        <Animated.View key={i} style={{
          position: "absolute", left: p.x, top: 0, width: p.size, height: p.size * 1.5, borderRadius: 2, backgroundColor: p.color,
          transform: [
            { translateY: p.v.interpolate({ inputRange: [0, 1], outputRange: [0, 220] }) },
            { translateX: p.v.interpolate({ inputRange: [0, 1], outputRange: [0, p.drift] }) },
            { rotate: p.v.interpolate({ inputRange: [0, 1], outputRange: ["0deg", `${200 + i * 25}deg`] }) },
          ],
          opacity: p.v.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
        }} />
      ))}
    </View>
  );
}

/** The sheet itself (exported for tests): onApply / onNotNow; reduceMotion: fade only */
export function AmbassadorPopup({ visible, onApply, onNotNow, busy, reduceMotion }) {
  const slide = useRef(new Animated.Value(reduceMotion ? 0 : 1)).current; // 1 = below the screen
  const fade = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const [confetti, setConfetti] = useState(false);
  useEffect(() => {
    if (!visible) return undefined;
    if (reduceMotion) {
      slide.setValue(0); pop.setValue(1);
      const f = Animated.timing(fade, { toValue: 1, duration: 180, useNativeDriver: true });
      f.start();
      return () => f.stop();
    }
    const a = Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }),
      Animated.spring(slide, { toValue: 0, damping: 16, stiffness: 160, mass: 0.9, useNativeDriver: true }),
      Animated.sequence([Animated.delay(180), Animated.spring(pop, { toValue: 1, damping: 7, stiffness: 220, useNativeDriver: true })]),
    ]);
    a.start(() => setConfetti(true));
    return () => a.stop();
  }, [visible, reduceMotion, slide, fade, pop]);
  if (!visible) return null;
  return (
    <Modal visible transparent animationType="none" onRequestClose={onNotNow} statusBarTranslucent>
      <Animated.View style={[s.backdrop, { opacity: fade }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onNotNow} accessibilityLabel="close" accessibilityRole="button" />
      </Animated.View>
      <View style={s.wrap} pointerEvents="box-none">
        <Animated.View testID="ambassador-popup" accessibilityViewIsModal style={[s.card, { opacity: fade, transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [0, 420] }) }] }]}>
          {confetti && !reduceMotion ? <Confetti /> : null}
          <Animated.View style={[s.badge, { transform: [{ scale: pop }] }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Text style={s.badgeText}>crew</Text>
            <View style={s.dot} />
          </Animated.View>
          <Text style={s.title} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>{TITLE}<Text style={s.titleDot}>.</Text></Text>
          <Text style={s.line} maxFontSizeMultiplier={MAX_FONT_SCALE}>{LINE}</Text>
          <View style={s.perks} accessibilityRole="list">
            {PERKS.map((p) => (
              <View key={p} style={s.perk}>
                <View style={s.perkDot} />
                <Text style={s.perkText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{p}</Text>
              </View>
            ))}
          </View>
          <Button title="apply now" variant="primary" onPress={onApply} loading={busy} accessibilityLabel="apply now to become a tdc ambassador" testID="ambassador-apply" />
          <Button title="not now" variant="ghost" onPress={onNotNow} disabled={busy} style={{ marginTop: 6 }} accessibilityLabel="not now" testID="ambassador-not-now" />
        </Animated.View>
      </View>
    </Modal>
  );
}

export default function AmbassadorPopupHost() {
  const { token, user, isGuest } = useContext(AuthContext) || {};
  const tour = useContext(TourContext);
  const tourRef = useRef(tour);
  tourRef.current = tour;
  const popupOn = useFlag(POPUP_FLAG) === true;
  const crewOn = useFlag(FLAGS.ambassadorV2) === true;
  const userId = !isGuest && token && (user?.role || "student") === "student" ? user?._id || user?.id || null : null;
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const decided = useRef(null); // per account: "no" | "yes" (the server said so) | null (not asked yet)

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.().then((v) => setReduceMotion(!!v)).catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.("reduceMotionChanged", (v) => setReduceMotion(!!v));
    return () => sub?.remove?.();
  }, []);

  // the queue's own signals: the keyboard and screen changes
  useEffect(() => {
    const a = Keyboard.addListener("keyboardDidShow", () => afterOnboarding.setKeyboard(true));
    const b = Keyboard.addListener("keyboardDidHide", () => afterOnboarding.setKeyboard(false));
    let off = null;
    const watch = () => { try { off = navigationRef.addListener?.("state", () => afterOnboarding.noteScreenChange()); } catch { off = null; } };
    watch();
    return () => { a?.remove?.(); b?.remove?.(); try { off?.(); } catch { /* gone */ } };
  }, []);

  useEffect(() => { afterOnboarding.reset(userId); decided.current = null; }, [userId]);

  const check = useCallback(async () => {
    if (!popupOn || !crewOn || !userId || visible || decided.current === "no") return false;
    if (AppState.currentState !== "active") return false;
    const t = tourRef.current;
    if (t?.running || !t?.homeReady) return false;
    if ((await AsyncStorage.getItem(TOUR_DEVICE_KEY).catch(() => "pending")) === "pending") return false; // the tour not over yet
    if (!(await signedUpHere(userId))) { decided.current = "no"; afterOnboarding.settle("ambassador"); return false; } // made elsewhere
    if (!afterOnboarding.canBegin("ambassador")) return false; // an earlier sheet, something on screen, the keyboard
    if (decided.current !== "yes") {
      const show = await serverSaysShow(userId).catch(() => false);
      decided.current = show ? "yes" : "no";
      if (!show) { afterOnboarding.settle("ambassador"); return false; }
    }
    if (!afterOnboarding.begin("ambassador")) return false;
    setVisible(true);
    send("shown");
    return true;
  }, [popupOn, crewOn, userId, visible]);

  useEffect(() => {
    if (!popupOn || !crewOn || !userId) return undefined;
    let live = true;
    const started = Date.now();
    let timer = null;
    const loop = async () => {
      if (!live || Date.now() - started > GIVE_UP_MS) return;
      const shown = await check().catch(() => false);
      if (live && !shown && decided.current !== "no") timer = setTimeout(loop, deps.everyMs);
    };
    timer = setTimeout(loop, deps.everyMs);
    return () => { live = false; clearTimeout(timer); };
  }, [popupOn, crewOn, userId, check]);

  const close = async (answer) => {
    if (busy) return;
    setBusy(true);
    await deps.storage.setItem(ANSWERED_KEY(userId), answer).catch(() => {}); // never again on this phone, even offline
    await send(answer);
    decided.current = "no";
    setBusy(false);
    setVisible(false);
    afterOnboarding.end("ambassador");
    if (answer === "apply") setTimeout(() => navigateAnywhere(navigationRef, "AmbassadorApply", { from: "ambassador-popup" }), 250);
  };

  return <AmbassadorPopup visible={visible} busy={busy} reduceMotion={reduceMotion} onApply={() => close("apply")} onNotNow={() => close("not_now")} />;
}

const s = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: T.overlay },
  wrap: { flex: 1, justifyContent: "flex-end" },
  card: { backgroundColor: T.paper, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 22, paddingTop: 22, paddingBottom: 30, overflow: "hidden" },
  badge: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", backgroundColor: T.ink, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6, marginBottom: 14 },
  badgeText: { fontFamily: F.headingBold, fontSize: 14, color: T.white },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: T.yellow, marginLeft: 4, marginTop: 6 },
  title: { fontFamily: F.heading, fontSize: 26, color: T.ink, letterSpacing: -0.6, marginBottom: 8 },
  titleDot: { color: T.yellow },
  line: { fontFamily: F.body, fontSize: 15, color: T.ink, lineHeight: 22, marginBottom: 14 },
  perks: { marginBottom: 18 },
  perk: { flexDirection: "row", alignItems: "flex-start", marginBottom: 8 },
  perkDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: T.yellow, marginTop: 7, marginRight: 10 },
  perkText: { flex: 1, fontFamily: F.bodyMedium, fontSize: 14.5, color: T.ink, lineHeight: 21 },
});

// tests only
export const _test = { deps, TOUR_DEVICE_KEY, CHECK_EVERY_MS };
