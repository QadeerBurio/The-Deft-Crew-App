// app/src/screens/Resume/coach/SuggestionList.js
// P3-4b: what the coach wrote, each line with ✓ keep · ✎ edit · ✕ remove. Nothing is saved until the student keeps it.
// Coach v3 (resumeCoachV3): cards [{ before, after, fixed }] show what the student wrote above each new line (crossed
// out) and the spelling the coach fixed; without cards it looks exactly as before.
import React, { useEffect, useState } from "react";
import { View, Text, Pressable, TextInput, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Button from "../../../ui/Button";
import { color as T, font as F, MAX_FONT_SCALE } from "../../../theme/tokens";

export default function SuggestionList({ items = [], cards = [], onKeep, keepLabel = "keep", single = false, disabled = false }) {
  const cardFor = (original) => (Array.isArray(cards) ? cards : []).find((c) => c && c.after === original && c.before && c.before !== c.after);
  const [lines, setLines] = useState(() => items.map((text) => ({ original: text, text })));
  const [editing, setEditing] = useState(-1);
  const [kept, setKept] = useState([]);
  // new suggestions: start again (even when the parent doesn't change the key)
  const sig = items.join("\u0001");
  useEffect(() => { setLines(items.map((text) => ({ original: text, text }))); setKept([]); setEditing(-1); }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps
  const remove = (i) => setLines((l) => l.filter((_, j) => j !== i));
  const keep = async (i) => {
    const { text, original } = lines[i];
    if (!text.trim() || disabled) return;
    if ((await onKeep?.(single ? text : [text], [original])) === false) return;
    setKept((k) => [...k, text]);
    remove(i);
  };
  const keepAll = async () => {
    const selected = lines.filter(({ text }) => text.trim());
    if (!selected.length || disabled) return;
    const texts = selected.map(({ text }) => text);
    const originals = selected.map(({ original }) => original);
    if ((await onKeep?.(texts, originals)) === false) return;
    setKept((current) => [...current, ...texts]);
    setLines([]);
  };
  if (!lines.length) return kept.length ? <Text style={s.done} maxFontSizeMultiplier={MAX_FONT_SCALE}>{`kept ${kept.length}.`}</Text> : null;
  return (
    <View style={s.wrap} accessibilityLabel="suggestions">
      {lines.map(({ text: t, original }, i) => (
        <View key={`${i}:${t.slice(0, 20)}`} style={s.item}>
          {cardFor(original) ? (
            <View style={s.before} testID={`suggestion-before-${i}`} accessible accessibilityLabel={`you wrote: ${cardFor(original).before}`}>
              <Text style={s.beforeLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>you wrote</Text>
              <Text style={s.beforeText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{cardFor(original).before}</Text>
              {(cardFor(original).fixed || []).length ? <Text style={s.fixed} maxFontSizeMultiplier={MAX_FONT_SCALE}>{`spelling: ${cardFor(original).fixed.map((x) => `${x.from} → ${x.to}`).join(", ")}`}</Text> : null}
            </View>
          ) : null}
          {editing === i ? (
            <TextInput value={t} onChangeText={(v) => setLines((l) => l.map((x, j) => (j === i ? { ...x, text: v } : x)))} multiline style={s.input} accessibilityLabel={`edit suggestion ${i + 1}`} onBlur={() => setEditing(-1)} />
          ) : (
            <Text style={s.text} maxFontSizeMultiplier={MAX_FONT_SCALE}>{t}</Text>
          )}
          <View style={s.row}>
            <Pressable disabled={disabled} onPress={() => keep(i)} style={s.btn} accessibilityRole="button" accessibilityLabel={`${keepLabel}: ${t}`}><Ionicons name="checkmark" size={18} color={T.success} /><Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[s.btnText, { color: T.success }]}>{keepLabel}</Text></Pressable>
            <Pressable disabled={disabled} onPress={() => setEditing(editing === i ? -1 : i)} style={s.btn} accessibilityRole="button" accessibilityLabel={`edit: ${t}`}><Ionicons name="create-outline" size={18} color={T.ink} /><Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={s.btnText}>edit</Text></Pressable>
            <Pressable disabled={disabled} onPress={() => remove(i)} style={s.btn} accessibilityRole="button" accessibilityLabel={`remove: ${t}`}><Ionicons name="close" size={18} color={T.danger} /><Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[s.btnText, { color: T.danger }]}>remove</Text></Pressable>
          </View>
        </View>
      ))}
      {!single && lines.length > 1 && <Button title="keep all" variant="secondary" size="small" full={false} disabled={disabled} onPress={keepAll} />}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { marginTop: 8, marginBottom: 8 },
  item: { borderWidth: 1, borderColor: T.line, borderRadius: 14, padding: 10, marginBottom: 8, backgroundColor: T.card },
  text: { fontFamily: F.body, fontSize: 14.5, color: T.ink, lineHeight: 20 },
  input: { fontFamily: F.body, fontSize: 14.5, color: T.ink, minHeight: 44, borderWidth: 1, borderColor: T.ink, borderRadius: 10, padding: 8 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 6 },
  btn: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, paddingHorizontal: 8 },
  btnText: { fontFamily: F.bodySemi, fontSize: 13, color: T.ink },
  done: { fontFamily: F.bodyMedium, fontSize: 13, color: T.success, marginVertical: 6 },
  before: { borderLeftWidth: 3, borderLeftColor: T.line, paddingLeft: 8, marginBottom: 6 },
  beforeLabel: { fontFamily: F.bodySemi, fontSize: 11.5, color: T.textMuted },
  beforeText: { fontFamily: F.body, fontSize: 13.5, color: T.textMuted, lineHeight: 19, textDecorationLine: "line-through" },
  fixed: { fontFamily: F.bodyMedium, fontSize: 12, color: T.textMuted, marginTop: 2 },
});
