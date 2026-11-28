// app/src/screens/Resume/ResumeCoachChat.js
// "build it by chatting" (flags resumeV2 + resumeCoach), resume full fix: the interview runs on the server
// (services/resumeChat.js) and is saved there per resume, so closing the app and coming back continues where it left
// off. One question at a time, section by section in the track's order; thin answers get follow-ups; English, Urdu or
// Roman Urdu in, proper English out (never an invented number, name or employer: those are dropped and asked for).
// Every saved item shows as a card ("added to projects ✓") the student can edit; the coach's lines show to keep, edit
// or remove (kept by entry id). "skip" moves on; speak mode (resumeSpeak, hold to talk) feeds the same chat. At the end
// the gap check runs and the chat keeps asking until the minimums are met.
//   params: { resumeId, topic?: a gap key ("help me write this"), alt?: true ("I really don't have this") }
import React, { useContext, useEffect, useRef, useState } from "react";
import { View, Text, ScrollView, StyleSheet, Modal, TextInput, Pressable } from "react-native";
import { KeyboardStickyView } from "react-native-keyboard-controller";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute } from "@react-navigation/native";
import Screen from "../../ui/Screen";
import ScreenHeader from "../../ui/ScreenHeader";
import Input from "../../ui/Input";
import Button from "../../ui/Button";
import { ResumeContext } from "../../context/ResumeContext";
import { color as T, font as F, MAX_FONT_SCALE } from "../../theme/tokens";
import { meterStart, meterAdd, meterCheck, SPEAK_FLAG } from "../../resume/coach";
import { chatStart, chatSay, chatKeep, chatNext, strengthOf } from "../../resume/strength";
import useFlag from "../../hooks/useFlag";
import { funnel } from "../../analytics/funnel";
import SuggestionList from "./coach/SuggestionList";
import HoldToTalk from "./coach/HoldToTalk";

// the lines of an entry as the card edits them
const LINE_KEY = { workExperience: "achievements", activities: "bullets", volunteering: "bullets" };
export function cardLines(resume, card) {
  const e = (resume?.[card.field] || []).find((x) => String(x._id) === String(card.entryId));
  if (!e) return card.lines || [];
  if (LINE_KEY[card.field]) return e[LINE_KEY[card.field]] || [];
  if (card.field === "projects" || card.field === "education") return String(e.description || "").split("\n").map((l) => l.replace(/^\s*[-•]\s*/, "")).filter(Boolean);
  return card.lines || [];
}

export default function ResumeCoachChat() {
  const navigation = useNavigation();
  const route = useRoute();
  const { resumeId, topic, alt } = route.params || {};
  const { resumes = [], currentResume, updateResume, replaceResume } = useContext(ResumeContext) || {};
  const resume = resumes.find((r) => r._id === resumeId) || (currentResume?._id === resumeId ? currentResume : null);
  const speakOn = useFlag(SPEAK_FLAG) === true;
  const [msgs, setMsgs] = useState([]);
  const [sug, setSug] = useState(null); // { kind, field, entryId, items, single }
  const [done, setDone] = useState(false);
  const [gaps, setGaps] = useState([]);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [editing, setEditing] = useState(null); // a card
  const [editText, setEditText] = useState("");
  const scroll = useRef(null);

  const apply = (d, { replace = false } = {}) => {
    if (!d) return;
    if (replace && Array.isArray(d.all)) setMsgs(d.all);
    else if (Array.isArray(d.messages) && d.messages.length) setMsgs((m) => [...m, ...d.messages]);
    setSug(d.suggestions || null);
    setDone(!!d.done);
    setGaps(Array.isArray(d.gaps) ? d.gaps : []);
    if (d.resume && replaceResume) replaceResume(d.resume);
  };
  const run = async (fn) => {
    setBusy(true); setErr("");
    try { apply(await fn()); } catch (e) {
      setErr(e?.response?.status === 429 ? "too many answers at once. wait a few minutes and carry on." : "i couldn't save that. check your connection and send it again.");
    } finally { setBusy(false); }
  };

  useEffect(() => { funnel("resume_coach_chat"); }, []);
  useEffect(() => {
    if (!resumeId) return undefined;
    let live = true;
    meterStart(resumeId, "chat");
    setBusy(true);
    chatStart(resumeId, { topic, alt }).then((d) => { if (live) apply(d, { replace: true }); }).catch(() => { if (live) setErr("the coach couldn't start. check your connection and open it again."); }).finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [resumeId, topic, alt]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!resume || !resumeId) return;
    meterCheck(resumeId, resume).then((m) => { if (m) funnel("resume_one_page_ready", { refId: String(resumeId), ...m }); }).catch(() => {});
  }, [resume, resumeId]);

  const send = (raw = answer) => {
    const text = String(raw || "");
    if (busy || !resumeId) return;
    setAnswer("");
    setMsgs((m) => [...m, { from: "me", text: text.trim() || "…" }]);
    meterAdd(resumeId, { typed: text.length });
    run(() => chatSay(resumeId, text));
  };
  const keep = (lines) => { meterAdd(resumeId, { taps: 1 }); run(() => chatKeep(resumeId, { entryId: sug?.entryId || undefined, lines: Array.isArray(lines) ? lines : [lines], kind: sug?.kind === "summary" ? "summary" : undefined })); };
  const nextQ = () => run(() => chatNext(resumeId));

  const openEdit = (card) => { setEditing(card); setEditText(cardLines(resume, card).join("\n")); };
  const saveEdit = async () => {
    const card = editing;
    const lines = editText.split("\n").map((l) => l.trim()).filter(Boolean);
    setEditing(null);
    if (!card?.entryId || !resume) return;
    try {
      await updateResume(resumeId, (latest) => ({
        [card.field]: (latest?.[card.field] || []).map((e) => (String(e._id) !== String(card.entryId) ? e
          : LINE_KEY[card.field] ? { ...e, [LINE_KEY[card.field]]: lines }
            : card.field === "education" ? { ...e, description: lines.map((l) => `- ${l}`).join("\n") } : { ...e, description: lines.join("\n") })),
      }));
      setMsgs((m) => [...m, { from: "tdc", text: `updated your ${card.section} ✓` }]);
    } catch { setErr("that edit wasn't saved. try again."); }
  };

  const st = resume ? strengthOf(resume) : null;
  return (
    <Screen>
      <ScreenHeader title="build by chatting" />
      <ScrollView ref={scroll} contentContainerStyle={s.body} onContentSizeChange={() => scroll.current?.scrollToEnd?.({ animated: true })} keyboardShouldPersistTaps="handled">
        {msgs.map((m, i) => (m.card ? (
          <View key={i} style={s.card} testID={`chat-card-${m.card.section}`}>
            <View style={s.cardHead}>
              <Ionicons name="checkmark-circle" size={18} color={T.success} />
              <Text style={s.cardTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>added to {m.card.section} ✓</Text>
              {m.card.entryId ? <Pressable onPress={() => openEdit(m.card)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`edit ${m.card.title}`} style={[s.editBtn, { minHeight: 44 }]}><Ionicons name="create-outline" size={18} color={T.ink} /><Text style={s.editText} maxFontSizeMultiplier={MAX_FONT_SCALE}>edit</Text></Pressable> : null}
            </View>
            <Text style={s.cardBody} maxFontSizeMultiplier={MAX_FONT_SCALE}>{m.card.title}</Text>
            {(m.card.lines || []).map((l, j) => <Text key={j} style={s.cardLine} maxFontSizeMultiplier={MAX_FONT_SCALE}>• {l}</Text>)}
          </View>
        ) : (
          <View key={i} style={[s.msg, m.from === "me" ? s.me : s.tdc]}>
            <Text style={[s.msgText, m.from === "me" && { color: T.white }]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{m.text}</Text>
          </View>
        )))}
        {sug && (
          <View>
            <SuggestionList key={(sug.items || []).join("|")} items={sug.items || []} onKeep={keep} single={!!sug.single} keepLabel={sug.single ? "use this" : "keep"} />
            <Button title="next question" variant="secondary" size="small" full={false} onPress={nextQ} disabled={busy} />
          </View>
        )}
        {!!err && <Text style={s.err} accessibilityLiveRegion="polite" maxFontSizeMultiplier={MAX_FONT_SCALE}>{err}</Text>}
        <View style={s.live} accessibilityLabel="your resume so far">
          <Text style={s.liveTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>your resume so far</Text>
          <Text style={s.liveText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{st ? `strength ${st.score}% · ${gaps.length ? `${gaps.length} to add` : "minimums met"}` : "nothing yet"}</Text>
        </View>
        {done && <Button title={gaps.length ? "see what's missing" : "check it in the builder"} variant="accent" onPress={() => navigation.replace(gaps.length ? "ResumeGapCheck" : "ResumeBuilder", gaps.length ? { resumeId, next: "builder" } : { resumeId })} style={{ marginTop: 12 }} testID="chat-done" />}
      </ScrollView>
      {!done && !sug && (
        <KeyboardStickyView>
          <View style={s.composer}>
            {speakOn && <HoldToTalk onText={(t) => send(t)} />}
            <View style={s.inputRow}>
              <View style={{ flex: 1 }}><Input value={answer} onChangeText={setAnswer} placeholder="type your answer (English or Urdu)" maxLength={1500} accessibilityLabel="your answer" onSubmitEditing={() => send()} returnKeyType="send" /></View>
              <Button title="send" variant="accent" size="small" full={false} onPress={() => send()} loading={busy} disabled={busy} />
            </View>
            <Button title="skip" variant="ghost" size="small" full={false} onPress={() => send("skip")} disabled={busy} accessibilityLabel="skip this question" />
          </View>
        </KeyboardStickyView>
      )}
      <Modal visible={!!editing} transparent animationType="slide" onRequestClose={() => setEditing(null)}>
        <View style={s.overlay}>
          <View style={s.sheet}>
            <Text style={s.sheetTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>edit: {editing?.title}</Text>
            <Text style={s.hint} maxFontSizeMultiplier={MAX_FONT_SCALE}>{"one line each. only what's true."}</Text>
            <TextInput value={editText} onChangeText={setEditText} multiline style={s.editInput} accessibilityLabel="the lines, one per line" />
            <View style={s.inputRow}>
              <Button title="cancel" variant="ghost" full={false} onPress={() => setEditing(null)} />
              <View style={{ flex: 1 }}><Button title="save" variant="accent" onPress={saveEdit} /></View>
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const s = StyleSheet.create({
  body: { padding: 16, paddingBottom: 24 },
  msg: { maxWidth: "85%", borderRadius: 16, padding: 12, marginBottom: 8 },
  tdc: { alignSelf: "flex-start", backgroundColor: T.sand },
  me: { alignSelf: "flex-end", backgroundColor: T.ink },
  msgText: { fontFamily: F.body, fontSize: 15, color: T.ink, lineHeight: 21 },
  card: { alignSelf: "stretch", borderRadius: 14, borderWidth: 1, borderColor: T.line, backgroundColor: T.card, padding: 10, marginBottom: 8 },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  cardTitle: { flex: 1, fontFamily: F.bodySemi, fontSize: 13, color: T.success },
  editBtn: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, paddingHorizontal: 6 },
  editText: { fontFamily: F.bodySemi, fontSize: 13, color: T.ink },
  cardBody: { fontFamily: F.bodyBold, fontSize: 14, color: T.ink, marginTop: 2 },
  cardLine: { fontFamily: F.body, fontSize: 13.5, color: T.ink, marginTop: 2 },
  err: { fontFamily: F.bodyMedium, fontSize: 13, color: T.danger, marginVertical: 6 },
  live: { marginTop: 12, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: T.line, backgroundColor: T.card },
  liveTitle: { fontFamily: F.bodyBold, fontSize: 12, color: T.textMuted },
  liveText: { fontFamily: F.bodySemi, fontSize: 14, color: T.ink, marginTop: 2 },
  composer: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8, backgroundColor: T.paper, borderTopWidth: 1, borderTopColor: T.line },
  inputRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  overlay: { flex: 1, backgroundColor: T.overlay, justifyContent: "flex-end" },
  sheet: { backgroundColor: T.paper, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, paddingBottom: 34 },
  sheetTitle: { fontFamily: F.heading, fontSize: 18, color: T.ink },
  hint: { fontFamily: F.body, fontSize: 13, color: T.textMuted, marginVertical: 6 },
  editInput: { fontFamily: F.body, fontSize: 15, color: T.ink, minHeight: 140, borderWidth: 1, borderColor: T.ink, borderRadius: 12, padding: 10, textAlignVertical: "top", marginBottom: 12 },
});
