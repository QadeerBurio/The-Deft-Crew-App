// app/src/screens/Resume/coach/QuickReplies.js (feat/coach-v3-ux): suggested answers under the question (target roles,
// years, "no", "skip", "finish" / "keep improving", "write my summary for me"). A tap sends it as the answer; typing
// still works. The server picks them for the question asked (services/resumeChatUx.js chipsFor).
import React from "react";
import { ScrollView, Pressable, Text, StyleSheet } from "react-native";
import { color as T, font as F, MAX_FONT_SCALE } from "../../../theme/tokens";

export default function QuickReplies({ chips, onPick, disabled }) {
  const list = (Array.isArray(chips) ? chips : []).filter((c) => typeof c === "string" && c.trim());
  if (!list.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.scroll} contentContainerStyle={s.row} keyboardShouldPersistTaps="handled" testID="coach-quick-replies">
      {list.map((c) => (
        <Pressable key={c} onPress={() => onPick && onPick(c)} disabled={disabled} style={[s.chip, disabled && s.off]} accessibilityRole="button" accessibilityLabel={`answer: ${c}`} testID={`coach-chip-reply-${c}`}>
          <Text style={s.text} maxFontSizeMultiplier={MAX_FONT_SCALE}>{c}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  scroll: { flexGrow: 0, flexShrink: 0 }, // a row of chips, never stretched to the screen's height
  row: { alignItems: "center", gap: 6, paddingHorizontal: 16, paddingVertical: 6 },
  chip: { alignSelf: "center", minHeight: 36, justifyContent: "center", paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: T.yellow, backgroundColor: T.card },
  off: { opacity: 0.5 },
  text: { fontFamily: F.bodySemi, fontSize: 13, color: T.ink },
});
