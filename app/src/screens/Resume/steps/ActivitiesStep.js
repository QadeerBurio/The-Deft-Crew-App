// app/src/screens/Resume/steps/ActivitiesStep.js
// P3-3 (flag resumeV2): "leadership & activities" (societies, clubs, teams, class rep) and "volunteering", one entry
// per card: organisation, role, month + year, and up to 3 short lines on what they did. Printed as "Leadership &
// Activities" / "Volunteering". kind: "activities" | "volunteering".
// Keyboard: rendered inside the builder's KeyboardAwareScrollView (the focused field scrolls above the keyboard).
import React, { useEffect, useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Input from "../../../ui/Input";
import Button from "../../../ui/Button";
import Card from "../../../ui/Card";
import { color as T, font as F, MAX_FONT_SCALE } from "../../../theme/tokens";
import MonthYearField from "./MonthYearField";
import { monthYearLabel } from "../../../resume/resumeV2";
import { saveList, addOrReplace, removeKey, clean, cleanLines, keyOf } from "./sectionList";
import MemoryJoggers from "../coach/MemoryJoggers";
import StoryPrompt from "../coach/StoryPrompt";
import LiveCheck from "../coach/LiveCheck";

const COPY = {
  activities: { org: "society, club or team", orgPh: "e.g. IEEE student branch", role: "your role", rolePh: "e.g. events lead, member, captain", add: "add activity", empty: "nothing here yet. a society, a sports team, class rep: it all counts." },
  volunteering: { org: "organisation or drive", orgPh: "e.g. Edhi, a blood drive, a school", role: "what you were", rolePh: "e.g. volunteer, organiser", add: "add volunteering", empty: "nothing here yet. one-day drives count too." },
};
const EMPTY = { organisation: "", role: "", startDate: "", endDate: "", current: false, lines: ["", "", ""] };

// coach (P3b, flags resumeV2 + resumeCoach): { programme, speak, onTap, onTyped } → memory joggers on top, "answer,
// don't write" for the entry being added (its lines fill the fields below), live checks under each line
export default function ActivitiesStep({ kind = "activities", resume, io, registerAdd, coach = null }) {
  const c = COPY[kind] || COPY.activities;
  const items = Array.isArray(resume?.[kind]) ? resume[kind] : [];
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const typed = !!(form.organisation.trim() || form.role.trim());

  const add = async ({ quiet } = {}) => {
    if (!typed) { if (!quiet) setErr(`add the ${c.org} or your role first.`); return; }
    setBusy(true); setErr("");
    try {
      const item = { organisation: clean(form.organisation, 120), role: clean(form.role, 120), startDate: form.startDate || undefined, endDate: form.current ? undefined : form.endDate || undefined, current: !!form.current, bullets: cleanLines(form.lines) };
      const saved = await saveList(io, kind, addOrReplace(item, editing));
      if (!saved) throw new Error("Activity save did not complete");
      setForm(EMPTY); setEditing(null);
    } catch {
      setErr("not saved. check your connection and try again.");
    } finally { setBusy(false); }
  };
  useEffect(() => { registerAdd?.(add); });

  const edit = (x) => {
    setErr("");
    setEditing(keyOf(x));
    const lines = [...(x.bullets || []), "", "", ""].slice(0, 3);
    setForm({ organisation: x.organisation || "", role: x.role || "", startDate: x.startDate || "", endDate: x.endDate || "", current: !!x.current, lines });
  };
  const remove = (x) => saveList(io, kind, removeKey(keyOf(x))).catch(() => setErr("not deleted. try again."));

  // the coach's lines fill the empty line fields first (the student can still edit them before adding)
  const fillLines = (kept) => setForm((f) => {
    const lines = f.lines.filter((l) => l.trim());
    const next = [...lines, ...kept].slice(0, 3);
    return { ...f, lines: [...next, "", "", ""].slice(0, Math.max(3, next.length)) };
  });

  return (
    <View style={s.section}>
      {coach && <MemoryJoggers programme={coach.programme} sections={kind === "volunteering" ? ["volunteering"] : ["activities", "awards", "certifications"]} io={io} onTap={coach.onTap} onTyped={coach.onTyped} />}
      {items.length === 0 ? <View style={s.emptyCard}><Text style={s.empty} maxFontSizeMultiplier={MAX_FONT_SCALE}>{c.empty}</Text></View> : items.map((x) => (
        <Card key={keyOf(x)} small style={[s.item, editing === keyOf(x) && s.selected]}>
          <View style={s.itemRow}>
            <View style={s.entryIcon}><Ionicons name={kind === "volunteering" ? "heart-outline" : "people-outline"} size={17} color={T.ink} /></View>
            <View style={s.copy}>
              <Text style={s.itemTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>{[x.role, x.organisation].filter(Boolean).join(", ")}</Text>
              <Text style={s.itemMeta} maxFontSizeMultiplier={MAX_FONT_SCALE}>{[monthYearLabel(x.startDate), x.current ? "present" : monthYearLabel(x.endDate)].filter(Boolean).join(" – ")}</Text>
              {(x.bullets || []).map((b, i) => <Text key={i} style={s.bullet} maxFontSizeMultiplier={MAX_FONT_SCALE}>{`• ${b}`}</Text>)}
            </View>
            <Pressable disabled={busy} onPress={() => edit(x)} accessibilityRole="button" accessibilityLabel={`edit ${x.organisation || x.role}`} hitSlop={8} style={s.icon}><Ionicons name="create-outline" size={18} color={T.ink} /></Pressable>
            <Pressable disabled={busy} onPress={() => remove(x)} accessibilityRole="button" accessibilityLabel={`delete ${x.organisation || x.role}`} hitSlop={8} style={s.icon}><Ionicons name="trash-outline" size={18} color={T.danger} /></Pressable>
          </View>
        </Card>
      ))}

      <View style={s.form}>
        <Text style={s.formTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {editing != null ? "Edit entry" : kind === "volunteering" ? "New volunteering entry" : "New activity"}
        </Text>
        <Input label={c.org} value={form.organisation} onChangeText={(v) => set({ organisation: v })} placeholder={c.orgPh} maxLength={120} />
        <Input label={c.role} value={form.role} onChangeText={(v) => set({ role: v })} placeholder={c.rolePh} maxLength={120} />
        <MonthYearField label="Start date (optional)" value={form.startDate} onChange={(v) => set({ startDate: v })} />
        <MonthYearField label="End date (optional)" value={form.endDate} onChange={(v) => set({ endDate: v })} present={form.current} onPresentChange={(v) => set({ current: v })} />
        <Text style={s.q} maxFontSizeMultiplier={MAX_FONT_SCALE}>What did you contribute?</Text>
        <Text style={s.hint} maxFontSizeMultiplier={MAX_FONT_SCALE}>Add up to three short lines about what you did or achieved.</Text>
        {coach && typed && <StoryPrompt section={kind} role={form.role} organisation={form.organisation} current={form.current} speak={coach.speak} onTap={coach.onTap} onTyped={coach.onTyped} onKeep={fillLines} />}
        {form.lines.map((l, i) => (
          <View key={i}>
            <Input value={l} onChangeText={(v) => set({ lines: form.lines.map((x, j) => (j === i ? v : x)) })} placeholder={i === 0 ? "e.g. organised the welcome week" : `Optional line ${i + 1}`} maxLength={240} accessibilityLabel={`line ${i + 1}`} />
            {coach && !!l.trim() && <LiveCheck field="bullet" text={l} current={form.current} onFix={(v) => set({ lines: form.lines.map((x, j) => (j === i ? v : x)) })} />}
          </View>
        ))}
        {!!err && <Text style={s.err} accessibilityLiveRegion="polite" maxFontSizeMultiplier={MAX_FONT_SCALE}>{err}</Text>}
        <View style={s.actions}>
          {editing != null && (
            <Button title="Cancel" variant="ghost" size="small" full={false} style={s.button} disabled={busy} onPress={() => { setEditing(null); setForm(EMPTY); setErr(""); }} />
          )}
          <Button
            title={editing != null ? "Save changes" : c.add}
            icon={<Ionicons name={editing != null ? "checkmark-circle-outline" : "add-circle-outline"} size={17} color={T.ink} />}
            variant="accent"
            size="small"
            full={false}
            style={s.button}
            onPress={() => add()}
            loading={busy}
            disabled={busy || !typed}
          />
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  section: { gap: 12 },
  emptyCard: { padding: 12, borderRadius: 12, backgroundColor: T.yellowSoft },
  empty: { fontFamily: F.body, fontSize: 13, color: T.ink },
  form: { gap: 10, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: T.line, backgroundColor: T.paper },
  formTitle: { fontFamily: F.headingBold, color: T.ink, fontSize: 17 },
  copy: { flex: 1 },
  selected: { borderColor: T.yellow },
  item: { borderWidth: 1, borderColor: T.line },
  entryIcon: { width: 32, height: 32, alignItems: "center", justifyContent: "center", borderRadius: 10, backgroundColor: T.yellowSoft },
  itemRow: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  itemTitle: { fontFamily: F.bodyBold, fontSize: 15, color: T.ink },
  itemMeta: { fontFamily: F.body, fontSize: 12.5, color: T.textMuted, marginTop: 2 },
  bullet: { fontFamily: F.body, fontSize: 13.5, color: T.ink, marginTop: 4 },
  icon: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  q: { fontFamily: F.bodyBold, fontSize: 14, color: T.ink },
  hint: { fontFamily: F.body, fontSize: 13, color: T.textMuted },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  button: { minHeight: 44, borderRadius: 12 },
  err: { fontFamily: F.bodyMedium, fontSize: 13, color: T.danger, marginBottom: 8 },
});
