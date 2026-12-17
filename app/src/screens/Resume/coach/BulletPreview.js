// app/src/screens/Resume/coach/BulletPreview.js (feat/coach-v3-ux): a rewritten entry (or the summary) as one compact
// card instead of a long message: the new line(s), what the student wrote above each (small, crossed out), and
//   ✓ keep        keeps every line shown (the server writes them to the entry by its id)
//   ✎ edit        opens the lines to change, then keeps the edited ones
//   ↺ try again   a new rewrite of the same facts (the server allows two); the summary: written again from the facts
// Nothing is saved until "keep".
import React, { useState } from "react";
import { View, Text, Pressable, TextInput, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { color as T, font as F, MAX_FONT_SCALE } from "../../../theme/tokens";

export default function BulletPreview({ sug, onKeep, onRetry, disabled }) {
  const items = Array.isArray(sug && sug.items) ? sug.items : [];
  const cards = Array.isArray(sug && sug.cards) ? sug.cards : [];
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(items.join("\n"));
  if (!items.length) return null;
  const isSummary = sug.kind === "summary";
  const keepEdited = () => { const lines = text.split("\n").map((l) => l.trim()).filter(Boolean); if (lines.length) { setEditing(false); onKeep(lines, items); } };
  return (
    <View style={s.card} testID="coach-bullet-preview">
      <Text style={s.kicker} maxFontSizeMultiplier={MAX_FONT_SCALE}>{isSummary ? "your summary" : "your new line"}</Text>
      {editing ? (
        <TextInput value={text} onChangeText={setText} multiline style={s.input} accessibilityLabel="edit the lines, one per line" testID="coach-bullet-edit-input" />
      ) : items.map((it, i) => (
        <View key={i} style={s.item}>
          {cards[i] && cards[i].before && cards[i].before !== it ? <Text style={s.before} maxFontSizeMultiplier={MAX_FONT_SCALE}>{cards[i].before}</Text> : null}
          <Text style={s.after} maxFontSizeMultiplier={MAX_FONT_SCALE}>{isSummary ? it : `• ${it}`}</Text>
        </View>
      ))}
      <View style={s.actions}>
        {editing ? (
          <>
            <Action icon="close" label="cancel" onPress={() => { setEditing(false); setText(items.join("\n")); }} disabled={disabled} testID="coach-bullet-cancel" />
            <Action icon="checkmark" label="keep" primary onPress={keepEdited} disabled={disabled} testID="coach-bullet-keep-edited" />
          </>
        ) : (
          <>
            <Action icon="checkmark" label="keep" primary onPress={() => onKeep(items)} disabled={disabled} testID="coach-bullet-keep" />
            <Action icon="create-outline" label="edit" onPress={() => setEditing(true)} disabled={disabled} testID="coach-bullet-edit" />
            <Action icon="refresh" label="try again" onPress={onRetry} disabled={disabled} testID="coach-bullet-retry" />
          </>
        )}
      </View>
    </View>
  );
}

function Action({ icon, label, onPress, disabled, primary, testID }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={[s.btn, primary && s.btnPrimary, disabled && s.off]} accessibilityRole="button" accessibilityLabel={label} testID={testID}>
      <Ionicons name={icon} size={15} color={primary ? T.card : T.ink} />
      <Text style={[s.btnText, primary && s.btnTextPrimary]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  card: { alignSelf: "stretch", marginBottom: 12, padding: 12, borderRadius: 16, backgroundColor: T.card, borderWidth: 1, borderColor: T.yellow },
  kicker: { fontFamily: F.bodyBold, fontSize: 11.5, color: T.textMuted, marginBottom: 4 },
  item: { marginBottom: 6 },
  before: { fontFamily: F.body, fontSize: 12, color: T.textMuted, textDecorationLine: "line-through" },
  after: { fontFamily: F.bodySemi, fontSize: 14.5, color: T.ink, lineHeight: 20 },
  input: { minHeight: 80, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: T.line, backgroundColor: T.paper, fontFamily: F.body, fontSize: 14, color: T.ink, textAlignVertical: "top" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 },
  btn: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 44, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: T.line, backgroundColor: T.paper },
  btnPrimary: { backgroundColor: T.ink, borderColor: T.ink },
  btnText: { fontFamily: F.bodySemi, fontSize: 13, color: T.ink },
  btnTextPrimary: { color: T.card },
  off: { opacity: 0.5 },
});
