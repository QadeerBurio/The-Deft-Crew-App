// RewardCelebration.js: the loyalty moments (feat/loyalty-control), shown over any screen:
//   reward unlocked  a card with confetti: "reward unlocked at Chai Cafe: 25% off your next bill" (once per reward)
//   reward used      a short card: "reward used, you saved PKR 400" (once per reward)
// Fed by app/src/loyalty/celebrations.js (push / in-app notification, or a stamp card with an uncelebrated reward).
// Confetti is plain Animated (no native module); with "reduce motion" on it's skipped. Screen readers hear the text.
import React, { useEffect, useRef, useState } from "react";
import { Modal, View, Text, Pressable, StyleSheet, Animated, Easing, AccessibilityInfo, Dimensions, ScrollView } from "react-native";
import RewardCelebrationHero from "./RewardCelebrationHero";
import { color as T, font as F, MAX_FONT_SCALE } from "../theme/tokens";
import { onCelebration, breakdownLines } from "../loyalty/celebrations";

const COLORS = [T.yellow, "#E8505B", "#2B7FC0", "#1E6B3A", "#C77700", "#8E5BD9"];
const PIECES = 28;

function Confetti() {
  const { width, height } = Dimensions.get("window");
  const pieces = useRef(Array.from({ length: PIECES }, (_, i) => ({
    x: Math.random() * width, drift: (Math.random() - 0.5) * 80, delay: Math.random() * 400, size: 6 + Math.random() * 6,
    color: COLORS[i % COLORS.length], v: new Animated.Value(0),
  }))).current;
  useEffect(() => {
    const anims = pieces.map((p) => Animated.timing(p.v, { toValue: 1, duration: 1600 + Math.random() * 900, delay: p.delay, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    Animated.parallel(anims).start();
    return () => anims.forEach((a) => a.stop());
  }, [pieces]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="confetti" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {pieces.map((p, i) => (
        <Animated.View key={i} style={{
          position: "absolute", left: p.x, top: -20, width: p.size, height: p.size * 1.6, borderRadius: 2, backgroundColor: p.color,
          transform: [
            { translateY: p.v.interpolate({ inputRange: [0, 1], outputRange: [0, height * 0.75] }) },
            { translateX: p.v.interpolate({ inputRange: [0, 1], outputRange: [0, p.drift] }) },
            { rotate: p.v.interpolate({ inputRange: [0, 1], outputRange: ["0deg", `${360 + i * 20}deg`] }) },
          ],
          opacity: p.v.interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 0] }),
        }} />
      ))}
    </View>
  );
}

export function CelebrationCard({ title, body, icon, celebrate, onClose, children, testID }) {
  const [reduceMotion, setReduceMotion] = useState(true);
  const entrance = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled?.().then((value) => {
      if (alive) setReduceMotion(value);
    }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener?.("reduceMotionChanged", setReduceMotion);
    return () => { alive = false; subscription?.remove(); };
  }, []);
  useEffect(() => {
    if (!celebrate || reduceMotion) return;
    entrance.setValue(0);
    const animation = Animated.timing(entrance, {
      toValue: 1, duration: 550, easing: Easing.out(Easing.cubic), useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [celebrate, entrance, reduceMotion]);

  return (
    <Modal transparent visible animationType={reduceMotion ? "none" : "fade"} onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop} testID={testID} accessibilityViewIsModal>
        <ScrollView contentContainerStyle={styles.center} bounces={false}>
          <Animated.View style={[styles.card, celebrate && !reduceMotion && {
            transform: [
              { translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
              { scale: entrance.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) },
            ],
          }]}>
            <RewardCelebrationHero icon={icon} onClose={onClose} />
            <View style={styles.content}>
              <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>{title}<Text style={{ color: T.yellow }}>.</Text></Text>
              <Text style={styles.text} accessibilityLabel={body} maxFontSizeMultiplier={MAX_FONT_SCALE}>{body}</Text>
              {children}
            </View>
          </Animated.View>
        </ScrollView>
        {celebrate && !reduceMotion && <Confetti />}
      </View>
    </Modal>
  );
}

export default function RewardCelebration({ paused = false }) {
  const [queue, setQueue] = useState([]);
  useEffect(() => onCelebration((m) => setQueue((q) => [...q, m])), []);
  const current = queue[0] || null;
  useEffect(() => {
    if (current && !paused) AccessibilityInfo.announceForAccessibility?.(current.text);
  }, [current, paused]);
  if (!current || paused) return null;
  const close = () => setQueue((q) => q.slice(1));
  const unlocked = current.kind === "unlocked";
  const lines = breakdownLines(current.breakdown);
  return (
    <CelebrationCard key={current.kind + current.rewardId} title={unlocked ? "reward unlocked" : "reward used"}
      body={current.text} icon={unlocked ? "trophy" : "checkmark-circle"} celebrate={unlocked}
      onClose={close} testID={unlocked ? "reward-unlocked" : "reward-used"}>
      {!unlocked && lines.length > 0 && (
        <View style={styles.breakdown} testID="reward-breakdown">
          {lines.map((l, i, all) => (
            <Text key={l} style={[styles.line, i === all.length - 1 && styles.lineTotal]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{l}</Text>
          ))}
        </View>
      )}
      <Pressable onPress={close} style={({ pressed }) => [styles.button, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={unlocked ? "nice, close" : "ok, close"} hitSlop={8}>
        <Text style={styles.buttonText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{unlocked ? "nice!" : "ok"}</Text>
      </Pressable>
    </CelebrationCard>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(17,17,17,0.70)" },
  center: { flexGrow: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 22, paddingVertical: 48 },
  card: { width: "100%", maxWidth: 400, backgroundColor: T.card, borderRadius: 30, overflow: "hidden", borderColor: T.line, borderWidth: 1 },
  content: { padding: 22, alignItems: "center", gap: 8 },
  title: { fontFamily: F.heading, fontSize: 28, color: T.ink, textAlign: "center" },
  text: { fontFamily: F.bodySemi, fontSize: 15, color: T.textMuted, textAlign: "center", lineHeight: 22 },
  breakdown: { alignSelf: "stretch", marginTop: 12, padding: 12, borderRadius: 14, backgroundColor: T.sand || "#F5F2EA", gap: 4 },
  line: { fontFamily: F.body, fontSize: 13.5, color: T.ink },
  lineTotal: { fontFamily: F.bodyBold },
  button: { marginTop: 18, minHeight: 48, minWidth: 140, paddingHorizontal: 22, borderRadius: 24, backgroundColor: T.ink, alignItems: "center", justifyContent: "center" },
  buttonText: { fontFamily: F.bodyBold, fontSize: 15, color: T.card },
});
