// app/src/screens/Resume/steps/LanguagesStep.js
// P3-3 (flag resumeV2): languages (the model's existing languages[] { name, proficiency }), with a level picked from
// chips. Quick picks for the languages most students here speak.
// Keyboard: rendered inside the builder's KeyboardAwareScrollView (the focused field scrolls above the keyboard).
import React, { useEffect, useRef, useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Input from "../../../ui/Input";
import Button from "../../../ui/Button";
import Chip from "../../../ui/Chip";
import { color as T, font as F, MAX_FONT_SCALE } from "../../../theme/tokens";
import { saveList, clean, keyOf } from "./sectionList";

export const LEVELS = Object.freeze(["Native", "Fluent", "Intermediate", "Basic"]);
export const QUICK = Object.freeze(["English", "Urdu", "Punjabi", "Sindhi", "Pashto", "Arabic"]);

export default function LanguagesStep({ resume, io, registerAdd }) {
  const items = (Array.isArray(resume?.languages) ? resume.languages : []).filter((l) => l && String(l.name || "").trim());
  const [name, setName] = useState("");
  const [level, setLevel] = useState("Fluent");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const pending = useRef(null);
  const has = (n) => items.some((l) => String(l.name).toLowerCase() === String(n).toLowerCase());

  const add = ({ quiet } = {}, value = name) => {
    if (pending.current) return pending.current;
    const language = clean(value, 60);
    if (!language) {
      if (!quiet) setErr("Enter a language first.");
      return;
    }
    if (has(language)) {
      if (!quiet) setErr(`${language} is already on your resume.`);
      return;
    }

    setErr("");
    setSaving(true);
    pending.current = saveList(io, "languages", (list) => list.some((item) =>
      clean(item?.name, 60).toLowerCase() === language.toLowerCase()
    ) ? list : [...list, { name: language, proficiency: level }]).then((saved) => {
      if (!saved) throw new Error("Language save did not complete");
      setName((draft) => clean(draft, 60) === language ? "" : draft);
    }).catch(() => {
      setErr("Couldn't save the language. Try again.");
    }).finally(() => {
      pending.current = null;
      setSaving(false);
    });
    return pending.current;
  };
  useEffect(() => { registerAdd?.(add); });

  const quickPicks = QUICK.filter((language) => !has(language));
  return (
    <View style={s.section}>
      {items.length > 0 && (
        <View style={s.savedList}>
          <Text style={s.label} maxFontSizeMultiplier={MAX_FONT_SCALE}>Added to your resume</Text>
          {items.map((item) => (
            <View key={keyOf(item)} style={s.row}>
              <View style={s.badge}><Ionicons name="language-outline" size={18} color={T.ink} /></View>
              <View style={s.languageDetails}>
                <Text style={s.lang} maxFontSizeMultiplier={MAX_FONT_SCALE}>{item.name}</Text>
                {!!item.proficiency && <Text style={s.detail} maxFontSizeMultiplier={MAX_FONT_SCALE}>{item.proficiency}</Text>}
              </View>
              <Pressable onPress={() => saveList(io, "languages", (list) => list.filter((entry) => keyOf(entry) !== keyOf(item))).catch(() => setErr("Couldn't remove the language. Try again."))} accessibilityRole="button" accessibilityLabel={`delete ${item.name}`} style={s.icon}>
                <Ionicons name="trash-outline" size={18} color={T.danger} />
              </Pressable>
            </View>
          ))}
        </View>
      )}

      <View style={s.form}>
        <Text style={s.label} maxFontSizeMultiplier={MAX_FONT_SCALE}>Proficiency</Text>
        <View style={s.chips}>
          {LEVELS.map((option) => <Chip key={option} label={option.toLowerCase()} selected={level === option} style={level === option ? s.selected : undefined} textStyle={level === option ? s.selectedText : undefined} onPress={() => setLevel(option)} />)}
        </View>
        {!!quickPicks.length && (
          <View style={s.quick}>
            <Text style={s.label} maxFontSizeMultiplier={MAX_FONT_SCALE}>Quick add</Text>
            <Text style={s.detail} maxFontSizeMultiplier={MAX_FONT_SCALE}>Tap a language to add it as {level.toLowerCase()}.</Text>
            <View style={s.chips}>
              {quickPicks.map((language) => <Chip key={language} label={language} icon={<Ionicons name="add" size={14} color={T.ink} />} onPress={() => add({}, language)} />)}
            </View>
          </View>
        )}
        <Input label="Other language" value={name} onChangeText={setName} placeholder="e.g. French" maxLength={60} returnKeyType="done" onSubmitEditing={() => add()} />
        {!!err && <Text style={s.err} accessibilityLiveRegion="polite" maxFontSizeMultiplier={MAX_FONT_SCALE}>{err}</Text>}
        <Button title="Add language" variant="accent" size="small" full={false} style={s.addButton} icon={<Ionicons name="add-circle-outline" size={18} color={name.trim() ? T.ink : T.textMuted} />} onPress={() => add()} loading={saving} disabled={saving || !name.trim()} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  section: { gap: 14 },
  savedList: { gap: 8 },
  form: { gap: 9, padding: 12, borderWidth: 1, borderColor: T.line, borderRadius: 16, backgroundColor: T.paper },
  row: { flexDirection: "row", alignItems: "center", gap: 9, paddingStart: 9, paddingVertical: 4, borderWidth: 1, borderColor: T.line, borderRadius: 13, backgroundColor: T.card },
  badge: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: T.yellowSoft },
  languageDetails: { flex: 1, paddingVertical: 4 },
  lang: { fontFamily: F.bodyBold, fontSize: 15, color: T.ink },
  detail: { fontFamily: F.body, fontSize: 13, color: T.textMuted },
  icon: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  label: { fontFamily: F.bodyBold, fontSize: 14, color: T.ink },
  quick: { gap: 6, paddingVertical: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  selected: { backgroundColor: T.yellow, borderColor: T.yellow },
  selectedText: { color: T.ink },
  err: { fontFamily: F.bodyMedium, fontSize: 13, color: T.danger },
  addButton: { minHeight: 44, borderRadius: 12 },
});
