// app/src/screens/Resume/steps/AwardsStep.js
// P3-3 (flag resumeV2): awards (title, who gave it, month + year, one line) and achievements (the model's existing
// achievements[]: one line each). Printed as "Awards" and "Achievements".
// Keyboard: rendered inside the builder's KeyboardAwareScrollView (the focused field scrolls above the keyboard).
import React, { useEffect, useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Input from "../../../ui/Input";
import Button from "../../../ui/Button";
import { color as T, font as F, MAX_FONT_SCALE } from "../../../theme/tokens";
import MonthYearField from "./MonthYearField";
import { monthYearLabel } from "../../../resume/resumeV2";
import { saveList, addOrReplace, removeKey, clean, keyOf } from "./sectionList";

const EMPTY = { title: "", issuer: "", date: "", note: "" };

export default function AwardsStep({ resume, io, registerAdd }) {
  const awards = Array.isArray(resume?.awards) ? resume.awards : [];
  const achievements = (Array.isArray(resume?.achievements) ? resume.achievements : []).filter((a) => String(a || "").trim());
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState(null);
  const [line, setLine] = useState("");
  const [busy, setBusy] = useState("");
  const [awardError, setAwardError] = useState("");
  const [achievementError, setAchievementError] = useState("");
  const set = (p) => setForm((f) => ({ ...f, ...p }));

  const addAward = async ({ quiet } = {}) => {
    if (!form.title.trim()) { if (!quiet) setAwardError("add the award's name first."); return; }
    setBusy("award"); setAwardError("");
    try {
      const saved = await saveList(io, "awards", addOrReplace({ title: clean(form.title, 150), issuer: clean(form.issuer, 120), date: form.date || undefined, note: clean(form.note, 240) }, editing));
      if (!saved) throw new Error("Award save did not complete");
      setForm(EMPTY); setEditing(null);
    } catch { setAwardError("not saved. check your connection and try again."); } finally { setBusy(""); }
  };
  const addLine = async ({ quiet } = {}) => {
    const t = clean(line, 240);
    if (!t) { if (!quiet) setAchievementError("type the achievement first."); return; }
    setBusy("achievement");
    setAchievementError("");
    try {
      const saved = await saveList(io, "achievements", (list) => [...list.filter((item) => String(item || "").trim()), t]);
      if (!saved) throw new Error("Achievement save did not complete");
      setLine("");
    } catch {
      setAchievementError("Couldn't save the achievement. Try again.");
    } finally {
      setBusy("");
    }
  };
  useEffect(() => { registerAdd?.(async (o) => { await addAward(o); await addLine(o); }); });

  return (
    <View style={s.section}>
      <View style={s.panel}>
        <View style={s.heading}>
          <View style={s.badge}><Ionicons name="trophy-outline" size={20} color={T.ink} /></View>
          <View style={s.copy}>
            <Text style={s.title} maxFontSizeMultiplier={MAX_FONT_SCALE}>Awards</Text>
            <Text style={s.meta} maxFontSizeMultiplier={MAX_FONT_SCALE}>Prizes, scholarships, or formal recognition.</Text>
          </View>
        </View>
        {awards.map((award) => {
          const details = [award.issuer, monthYearLabel(award.date)].filter(Boolean).join(" / ");
          const isEditing = editing === keyOf(award);
          return (
            <View key={keyOf(award)} style={[s.row, isEditing && s.selected]}>
              <View style={s.copy}>
                <Text style={s.itemTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>{award.title}</Text>
                {!!details && <Text style={s.meta} maxFontSizeMultiplier={MAX_FONT_SCALE}>{details}</Text>}
                {!!award.note && <Text style={s.note} maxFontSizeMultiplier={MAX_FONT_SCALE}>{award.note}</Text>}
              </View>
              <Pressable
                disabled={!!busy}
                onPress={() => {
                  setAwardError("");
                  setEditing(keyOf(award));
                  setForm({ title: award.title || "", issuer: award.issuer || "", date: award.date || "", note: award.note || "" });
                }}
                accessibilityRole="button"
                accessibilityLabel={`edit ${award.title}`}
                style={s.icon}
              ><Ionicons name="create-outline" size={18} color={T.ink} /></Pressable>
              <Pressable
                disabled={!!busy}
                onPress={() => saveList(io, "awards", removeKey(keyOf(award))).then(() => {
                  if (isEditing) { setEditing(null); setForm(EMPTY); }
                }).catch(() => setAwardError("Couldn't remove the award. Try again."))}
                accessibilityRole="button"
                accessibilityLabel={`delete ${award.title}`}
                style={s.icon}
              ><Ionicons name="trash-outline" size={18} color={T.danger} /></Pressable>
            </View>
          );
        })}
        {editing != null && <Text style={s.itemTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>Editing award</Text>}
        <Input label="Award name" value={form.title} onChangeText={(title) => set({ title })} placeholder="e.g. 1st place, NED hackathon" maxLength={150} editable={!busy} />
        <Input label="Awarded by (optional)" value={form.issuer} onChangeText={(issuer) => set({ issuer })} placeholder="e.g. NED University" maxLength={120} editable={!busy} />
        <MonthYearField label="Date (optional)" value={form.date} onChange={(date) => set({ date })} />
        <Input label="Short detail (optional)" value={form.note} onChangeText={(note) => set({ note })} placeholder="e.g. Placed first out of 20 teams" maxLength={240} editable={!busy} />
        {!!awardError && <Text style={s.err} accessibilityLiveRegion="polite" maxFontSizeMultiplier={MAX_FONT_SCALE}>{awardError}</Text>}
        <View style={s.actions}>
          {editing != null && <Button title="Cancel" variant="ghost" size="small" full={false} style={s.button} disabled={!!busy} onPress={() => { setEditing(null); setForm(EMPTY); setAwardError(""); }} />}
          <Button title={editing != null ? "Save changes" : "Add award"} variant="accent" size="small" full={false} style={s.button} icon={<Ionicons name={editing != null ? "checkmark-circle-outline" : "add-circle-outline"} size={17} color={T.ink} />} onPress={() => addAward()} loading={busy === "award"} disabled={!!busy || !form.title.trim()} />
        </View>
      </View>
      <View style={s.panel}>
        <View style={s.heading}>
          <View style={s.badge}><Ionicons name="ribbon-outline" size={20} color={T.ink} /></View>
          <View style={s.copy}>
            <Text style={s.title} maxFontSizeMultiplier={MAX_FONT_SCALE}>Achievements</Text>
            <Text style={s.meta} maxFontSizeMultiplier={MAX_FONT_SCALE}>A result you are proud of, in one line.</Text>
          </View>
        </View>
        {achievements.map((achievement, index) => (
          <View key={`${index}:${achievement}`} style={s.row}>
            <Ionicons name="checkmark-circle-outline" size={17} color={T.success} />
            <Text style={[s.note, s.copy]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{achievement}</Text>
            <Pressable
              disabled={!!busy}
              onPress={() => saveList(io, "achievements", (list) => {
                const position = list.indexOf(achievement);
                return position < 0 ? list : [...list.slice(0, position), ...list.slice(position + 1)];
              }).catch(() => setAchievementError("Couldn't remove the achievement. Try again."))}
              accessibilityRole="button"
              accessibilityLabel={`delete ${achievement}`}
              style={s.icon}
            ><Ionicons name="trash-outline" size={18} color={T.danger} /></Pressable>
          </View>
        ))}
        <Input label="Achievement" value={line} onChangeText={setLine} placeholder="e.g. top 5% in the matric board exam" maxLength={240} editable={!busy} returnKeyType="done" onSubmitEditing={() => addLine()} />
        {!!achievementError && <Text style={s.err} accessibilityLiveRegion="polite" maxFontSizeMultiplier={MAX_FONT_SCALE}>{achievementError}</Text>}
        <Button title="Add achievement" variant="accent" size="small" full={false} style={s.button} icon={<Ionicons name="add-circle-outline" size={17} color={T.ink} />} onPress={() => addLine()} loading={busy === "achievement"} disabled={!!busy || !line.trim()} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  section: { gap: 16 },
  panel: { gap: 10, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: T.line, backgroundColor: T.paper },
  heading: { flexDirection: "row", alignItems: "center", gap: 9 },
  badge: { width: 36, height: 36, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.yellowSoft },
  copy: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 4, paddingStart: 10, paddingVertical: 4, borderWidth: 1, borderColor: T.line, borderRadius: 12, backgroundColor: T.card },
  selected: { borderColor: T.yellow },
  title: { fontFamily: F.headingBold, fontSize: 17, color: T.ink },
  itemTitle: { fontFamily: F.bodyBold, fontSize: 14, color: T.ink },
  meta: { fontFamily: F.body, fontSize: 13, color: T.textMuted },
  note: { fontFamily: F.body, fontSize: 13.5, color: T.ink },
  icon: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  button: { minHeight: 44, borderRadius: 12 },
  err: { fontFamily: F.bodyMedium, fontSize: 13, color: T.danger },
});
