// app/src/screens/Resume/coach/CoachFinish.js (feat/coach-v3-ux): the finish screen (not a chat message): the score
// before → after, what was added, the top 1–2 things still worth doing (plain words, "do it now"), and "preview
// resume", "download PDF", "keep improving later". The numbers are the server's (services/resumeChatUx.js finishCardOf).
import React from "react";
import { View, Text, ScrollView, Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Button from "../../../ui/Button";
import { color as T, font as F, MAX_FONT_SCALE } from "../../../theme/tokens";

const PLURAL = { projects: ["project", "projects"], experience: ["role", "roles"], activities: ["activity", "activities"], education: ["education entry", "education entries"], skills: ["skills update", "skills updates"], certifications: ["certificate", "certificates"], awards: ["award", "awards"], languages: ["language", "languages"], summary: ["summary", "summaries"] };
export const addedText = (a) => { const w = PLURAL[a.section] || [a.section, a.section]; return `${a.n} ${a.n === 1 ? w[0] : w[1]}`; };

export default function CoachFinish({ finish, onDoNow, onPreview, onDownload, onLater }) {
  if (!finish) return null;
  const up = finish.after - finish.before;
  return (
    <ScrollView style={s.wrap} contentContainerStyle={s.body} testID="coach-finish">
      <View style={s.badge}><Ionicons name="sparkles-outline" size={22} color={T.ink} /></View>
      <Text style={s.title} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>nice work. your resume is saved.</Text>
      <View style={s.scoreRow} accessibilityLabel={`score ${finish.before} percent before, ${finish.after} percent now`} testID="coach-finish-score">
        <View style={s.scoreBox}><Text style={s.scoreNum} maxFontSizeMultiplier={MAX_FONT_SCALE}>{`${finish.before}%`}</Text><Text style={s.scoreLbl} maxFontSizeMultiplier={MAX_FONT_SCALE}>before</Text></View>
        <Ionicons name="arrow-forward" size={20} color={T.ink} />
        <View style={[s.scoreBox, s.scoreNow]}><Text style={s.scoreNum} maxFontSizeMultiplier={MAX_FONT_SCALE}>{`${finish.after}%`}</Text><Text style={s.scoreLbl} maxFontSizeMultiplier={MAX_FONT_SCALE}>{finish.afterLabel || "now"}</Text></View>
      </View>
      {up > 0 ? <Text style={s.up} maxFontSizeMultiplier={MAX_FONT_SCALE}>{`+${up} points in this chat`}</Text> : null}
      {Array.isArray(finish.added) && finish.added.length ? (
        <View style={s.block} testID="coach-finish-added">
          <Text style={s.blockTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>what you added</Text>
          <Text style={s.blockText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{finish.added.map(addedText).join(" · ")}</Text>
        </View>
      ) : null}
      {Array.isArray(finish.next) && finish.next.length ? (
        <View style={s.block} testID="coach-finish-next">
          <Text style={s.blockTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>still worth doing</Text>
          {finish.next.slice(0, 2).map((t, i) => (
            <View key={i} style={s.nextRow}>
              <Text style={[s.blockText, s.flex]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{t.text}</Text>
              <Pressable onPress={() => onDoNow && onDoNow(t)} style={s.doNow} accessibilityRole="button" accessibilityLabel={`do it now: ${t.text}`} testID={`coach-finish-do-${i}`}>
                <Text style={s.doNowText} maxFontSizeMultiplier={MAX_FONT_SCALE}>do it now</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      <View style={s.buttons}>
        <Button title="preview resume" variant="accent" onPress={onPreview} testID="coach-finish-preview" />
        <Button title="download PDF" variant="secondary" onPress={onDownload} testID="coach-finish-download" />
        <Button title="keep improving later" variant="ghost" onPress={onLater} testID="coach-finish-later" />
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: T.paper },
  body: { padding: 20, gap: 14 },
  badge: { alignSelf: "center", width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", backgroundColor: T.yellowSoft },
  title: { fontFamily: F.bodyBold, fontSize: 20, color: T.ink, textAlign: "center" },
  scoreRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 14 },
  scoreBox: { minWidth: 92, alignItems: "center", paddingVertical: 10, borderRadius: 18, backgroundColor: T.card, borderWidth: 1, borderColor: T.line },
  scoreNow: { backgroundColor: T.yellowSoft, borderColor: T.yellow },
  scoreNum: { fontFamily: F.bodyBold, fontSize: 24, color: T.ink },
  scoreLbl: { fontFamily: F.bodySemi, fontSize: 12, color: T.textMuted },
  up: { textAlign: "center", fontFamily: F.bodySemi, fontSize: 13, color: T.ink },
  block: { padding: 14, borderRadius: 18, backgroundColor: T.card, borderWidth: 1, borderColor: T.line, gap: 6 },
  blockTitle: { fontFamily: F.bodyBold, fontSize: 13, color: T.textMuted },
  blockText: { fontFamily: F.bodySemi, fontSize: 14, color: T.ink, lineHeight: 20 },
  flex: { flex: 1 },
  nextRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  doNow: { minHeight: 44, justifyContent: "center", paddingHorizontal: 12, borderRadius: 14, backgroundColor: T.ink },
  doNowText: { fontFamily: F.bodyBold, fontSize: 13, color: T.card },
  buttons: { gap: 10, marginTop: 4 },
});
