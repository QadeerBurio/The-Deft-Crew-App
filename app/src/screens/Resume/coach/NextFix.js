// app/src/screens/Resume/coach/NextFix.js (feat/coach-v3-ux): "next best fix": the server's first tip as one small card
// with "fix it" (the chat asks that question), and "see all tips": a bottom sheet with the rest, each with "fix it".
// Friendly icons only (a lightbulb), no red. Tips come from the server (services/resumeChatUx.js tipsOf).
import React, { useState } from "react";
import { View, Text, Pressable, Modal, ScrollView, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { color as T, font as F, MAX_FONT_SCALE } from "../../../theme/tokens";

export default function NextFix({ tips, onFix, disabled }) {
  const [open, setOpen] = useState(false);
  const list = Array.isArray(tips) ? tips.filter((t) => t && t.text) : [];
  if (!list.length) return null;
  const top = list[0];
  const fix = (t) => { setOpen(false); onFix && onFix(t); };
  return (
    <>
      <View style={s.card} testID="coach-next-fix">
        <Ionicons name="bulb-outline" size={18} color={T.ink} />
        <View style={s.copy}>
          <Text style={s.kicker} maxFontSizeMultiplier={MAX_FONT_SCALE}>next best fix</Text>
          <Text style={s.text} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>{top.text}</Text>
          {list.length > 1 && (
            <Pressable onPress={() => setOpen(true)} hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }} style={s.seeAll} accessibilityRole="button" accessibilityLabel={`see all ${list.length} tips`} testID="coach-see-all-tips">
              <Text style={s.seeAllText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{`see all tips (${list.length})`}</Text>
            </Pressable>
          )}
        </View>
        {top.key ? <Pressable onPress={() => fix(top)} disabled={disabled} style={s.fixBtn} accessibilityRole="button" accessibilityLabel={`fix it: ${top.text}`} testID="coach-fix-it">
          <Text style={s.fixText} maxFontSizeMultiplier={MAX_FONT_SCALE}>fix it</Text>
        </Pressable> : null}
      </View>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={s.overlay} onPress={() => setOpen(false)} accessibilityLabel="close tips" />
        <View style={s.sheet} testID="coach-tips-sheet">
          <View style={s.grab} />
          <Text style={s.sheetTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>tips for your resume</Text>
          <ScrollView contentContainerStyle={s.sheetList}>
            {list.map((t, i) => (
              <View key={`${t.key}:${t.entryId || ""}:${i}`} style={s.row}>
                <Ionicons name={t.required ? "bulb-outline" : "sparkles-outline"} size={16} color={T.ink} />
                <View style={s.copy}>
                  <Text style={s.rowText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{t.text}</Text>
                  {t.why ? <Text style={s.why} maxFontSizeMultiplier={MAX_FONT_SCALE}>{t.why}</Text> : null}
                </View>
                {t.key ? <Pressable onPress={() => fix(t)} disabled={disabled} style={s.fixBtn} accessibilityRole="button" accessibilityLabel={`fix it: ${t.text}`} testID={`coach-tip-fix-${i}`}>
                  <Text style={s.fixText} maxFontSizeMultiplier={MAX_FONT_SCALE}>fix it</Text>
                </Pressable> : null}
              </View>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 16, marginBottom: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: T.yellowSoft },
  copy: { flex: 1 },
  kicker: { fontFamily: F.bodyBold, fontSize: 11.5, color: T.textMuted },
  text: { fontFamily: F.bodySemi, fontSize: 13.5, color: T.ink, lineHeight: 18 },
  fixBtn: { minHeight: 44, minWidth: 64, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, borderRadius: 14, backgroundColor: T.ink },
  fixText: { fontFamily: F.bodyBold, fontSize: 13, color: T.card },
  seeAll: { alignSelf: "flex-start", minHeight: 24, justifyContent: "center", marginTop: 2 },
  seeAllText: { fontFamily: F.bodySemi, fontSize: 12.5, color: T.ink, textDecorationLine: "underline" },
  overlay: { flex: 1, backgroundColor: "rgba(17,17,17,0.25)" },
  sheet: { maxHeight: "70%", backgroundColor: T.paper, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, paddingBottom: 24 },
  grab: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: T.line, marginVertical: 10 },
  sheetTitle: { fontFamily: F.bodyBold, fontSize: 16, color: T.ink, marginBottom: 8 },
  sheetList: { gap: 10, paddingBottom: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 14, backgroundColor: T.card, borderWidth: 1, borderColor: T.line },
  rowText: { fontFamily: F.bodySemi, fontSize: 13.5, color: T.ink, lineHeight: 18 },
  why: { fontFamily: F.body, fontSize: 12, color: T.textMuted, marginTop: 2 },
});
