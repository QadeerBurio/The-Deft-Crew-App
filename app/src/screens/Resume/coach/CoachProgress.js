// app/src/screens/Resume/coach/CoachProgress.js (feat/coach-v3-ux): the coach chat's one compact header.
//   "your resume: 19% · getting started", a slim bar and 5 section chips (role · education · projects · experience ·
//   summary) marked ✓ done / • to do / – not applicable; a chip opens that part of the builder. Collapsible: the state
//   is remembered on the phone. Soft tdc colours only (yellow / ink), never red. The server sends progress
//   (services/resumeChatUx.js); the label: 0–39 getting started, 40–59 getting there, 60–79 good, 80+ strong.
import React, { useEffect, useState } from "react";
import { View, Text, Pressable, ScrollView, StyleSheet, LayoutAnimation, AccessibilityInfo } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { color as T, font as F, MAX_FONT_SCALE } from "../../../theme/tokens";

export const COLLAPSE_KEY = "tdc.coach.progressCollapsed";
export const friendlyLabel = (score) => (score >= 80 ? "strong" : score >= 60 ? "good" : score >= 40 ? "getting there" : "getting started");
const MARK = { done: "✓", todo: "•", na: "–" };
const SAY = { done: "done", todo: "to do", na: "not applicable" };

export default function CoachProgress({ progress, onChip }) {
  const [collapsed, setCollapsed] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(COLLAPSE_KEY).then((v) => setCollapsed(v === "1")).catch(() => {});
    const rm = AccessibilityInfo && AccessibilityInfo.isReduceMotionEnabled ? AccessibilityInfo.isReduceMotionEnabled() : null;
    if (rm && rm.then) rm.then((on) => setReduceMotion(!!on)).catch(() => {});
  }, []);
  if (!progress) return null;
  const score = Math.max(0, Math.min(100, Math.round(Number(progress.score) || 0)));
  const label = progress.label || friendlyLabel(score);
  const toggle = () => {
    if (!reduceMotion && LayoutAnimation && LayoutAnimation.configureNext) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    const next = !collapsed;
    setCollapsed(next);
    AsyncStorage.setItem(COLLAPSE_KEY, next ? "1" : "0").catch(() => {});
  };
  return (
    <View style={s.wrap} testID="coach-progress">
      <Pressable onPress={toggle} style={s.head} accessibilityRole="button" accessibilityState={{ expanded: !collapsed }}
        accessibilityLabel={`your resume: ${score} percent, ${label}. ${collapsed ? "show" : "hide"} sections`}>
        <View style={s.dot} />
        <Text style={s.title} maxFontSizeMultiplier={MAX_FONT_SCALE} testID="coach-progress-score">{`your resume: ${score}% · ${label}`}</Text>
        <Ionicons name={collapsed ? "chevron-down" : "chevron-up"} size={16} color={T.ink} />
      </Pressable>
      <View style={s.bar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={[s.fill, { width: `${score}%` }]} />
      </View>
      {!collapsed && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chipScroll} contentContainerStyle={s.chips} testID="coach-progress-sections">
          {(progress.sections || []).map((c) => (
            <Pressable key={c.key} onPress={() => onChip && onChip(c)} hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }} style={[s.chip, c.status === "done" && s.chipDone, c.status === "na" && s.chipNa]}
              accessibilityRole="button" accessibilityLabel={`${c.label}: ${SAY[c.status] || c.status}. open it`} testID={`coach-chip-${c.key}`}>
              <Text style={[s.chipText, c.status === "na" && s.chipTextNa]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{`${MARK[c.status] || "•"} ${c.label}`}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { marginHorizontal: 16, marginBottom: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: T.card, borderWidth: 1, borderColor: T.line },
  head: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 30 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: T.yellow },
  title: { flex: 1, fontFamily: F.bodyBold, fontSize: 14, color: T.ink },
  bar: { height: 5, borderRadius: 3, backgroundColor: T.sand, overflow: "hidden", marginTop: 6 },
  fill: { height: 5, borderRadius: 3, backgroundColor: T.yellow },
  chipScroll: { flexGrow: 0, marginTop: 7, marginHorizontal: -4 },
  chips: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 4 },
  chip: { minHeight: 28, justifyContent: "center", paddingHorizontal: 9, borderRadius: 14, borderWidth: 1, borderColor: T.line, backgroundColor: T.paper },
  chipDone: { backgroundColor: T.yellowSoft, borderColor: T.yellow },
  chipNa: { backgroundColor: T.sand },
  chipText: { fontFamily: F.bodySemi, fontSize: 12, color: T.ink },
  chipTextNa: { color: T.textMuted },
});
