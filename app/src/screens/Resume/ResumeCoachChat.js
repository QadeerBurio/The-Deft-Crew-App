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
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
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
  const { resumeId, topic, entryId, alt, issue } = route.params || {};
  const { resumes = [], currentResume, updateResume, replaceResume } = useContext(ResumeContext) || {};
  const resume = resumes.find((r) => r._id === resumeId) || (currentResume?._id === resumeId ? currentResume : null);
  const speakOn = useFlag(SPEAK_FLAG) === true;
  const [msgs, setMsgs] = useState([]);
  const [sug, setSug] = useState(null); // { kind, field, entryId, items, single }
  const [done, setDone] = useState(false);
  const [gaps, setGaps] = useState([]);
  const [answer, setAnswer] = useState("");
  const [ready, setReady] = useState(false);
  const [retry, setRetry] = useState(0);
  const [staleGap, setStaleGap] = useState(false);
  const request = useRef(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [editing, setEditing] = useState(null); // a card
  const [editText, setEditText] = useState("");
  const [editError, setEditError] = useState("");
  const scroll = useRef(null);
  const followingLatest = useRef(true);
  const [showLatest, setShowLatest] = useState(false);
  const scrollToLatest = (animated = false) => scroll.current?.scrollToEnd?.({ animated });
  const followLatest = () => {
    followingLatest.current = true;
    setShowLatest(false);
    scrollToLatest(true);
  };
  const trackScroll = ({ nativeEvent: { contentSize, contentOffset, layoutMeasurement } }) => {
    const nearBottom = contentSize.height - contentOffset.y - layoutMeasurement.height < 56;
    if (nearBottom !== followingLatest.current) {
      followingLatest.current = nearBottom;
      setShowLatest(!nearBottom);
    }
  };
  const keepLatestVisible = () => {
    if (followingLatest.current) scrollToLatest();
  };

  const apply = (d, { replace = false } = {}) => {
    if (!d) return;
    if (replace && Array.isArray(d.all)) setMsgs(d.all);
    else if (Array.isArray(d.messages) && d.messages.length) setMsgs((m) => [...m, ...d.messages]);
    setSug(d.suggestions || null);
    setDone(!!d.done);
    setGaps(Array.isArray(d.gaps) ? d.gaps : []);
    if (d.resume && replaceResume) replaceResume(d.resume);
  };
  const run = async (fn, onSaved) => {
    if (request.current || !ready) return false;
    request.current = true;
    setBusy(true); setErr("");
    try {
      const result = await fn();
      onSaved?.();
      apply(result);
      return true;
    } catch (e) {
      setErr(e?.response?.status === 429 ? "too many answers at once. wait a few minutes and carry on." : "i couldn't save that. check your connection and send it again.");
      return false;
    } finally { request.current = false; setBusy(false); }
  };

  useEffect(() => { funnel("resume_coach_chat"); }, []);
  useEffect(() => {
    setReady(false);
    setStaleGap(false);
    followingLatest.current = true;
    setShowLatest(false);
    if (!resumeId) {
      setErr("open a saved resume to start chatting.");
      return undefined;
    }
    let live = true;
    meterStart(resumeId, "chat");
    setBusy(true);
    setErr("");
    chatStart(resumeId, { topic, entryId, alt }).then((d) => {
      if (!live) return;
      if (!d || !Array.isArray(d.all)) throw new Error("missing conversation");
      const prompt = issue && `Help me with this missing item: ${issue}`;
      const firstNew = Math.max(0, d.all.length - (d.messages?.length || 0));
      const alreadyShown = d.all.slice(Math.max(0, firstNew - 1)).some((m) => m.from === "me" && m.text === prompt);
      const all = prompt && !alreadyShown
        ? [...d.all.slice(0, firstNew), { from: "me", text: prompt }, ...d.all.slice(firstNew)]
        : d.all;
      apply({ ...d, all }, { replace: true });
      setReady(true);
    }).catch((error) => {
      if (!live) return;
      const missingChanged = error?.response?.data?.code === "GAP_NOT_FOUND";
      setStaleGap(missingChanged);
      setErr(missingChanged ? "this item has changed. go back to see the updated list." : "the coach couldn't start. try again.");
    }).finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [resumeId, topic, entryId, alt, issue, retry]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!resume || !resumeId) return;
    meterCheck(resumeId, resume).then((m) => { if (m) funnel("resume_one_page_ready", { refId: String(resumeId), ...m }); }).catch(() => {});
  }, [resume, resumeId]);

  const send = async (preset) => {
    const submitted = preset ?? answer;
    const text = submitted.trim();
    if (!text || !ready || request.current) return;
    if (preset == null) setAnswer("");
    followLatest();
    const saved = await run(() => chatSay(resumeId, text), () => {
      setMsgs((m) => [...m, { from: "me", text }]);
      meterAdd(resumeId, { typed: text.length });
    });
    if (!saved && preset == null) setAnswer((draft) => draft || submitted);
  };
  const keep = (lines) => { meterAdd(resumeId, { taps: 1 }); return run(() => chatKeep(resumeId, { entryId: sug?.entryId || undefined, lines: Array.isArray(lines) ? lines : [lines], kind: sug?.kind === "summary" ? "summary" : undefined })); };
  const nextQ = () => run(() => chatNext(resumeId));

  const openEdit = (card) => { setEditError(""); setEditing(card); setEditText(cardLines(resume, card).join("\n")); };
  const saveEdit = async () => {
    const card = editing;
    const lines = editText.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!card?.entryId || !resume) return;
    try {
      await updateResume(resumeId, (latest) => ({
        [card.field]: (latest?.[card.field] || []).map((e) => (String(e._id) !== String(card.entryId) ? e
          : LINE_KEY[card.field] ? { ...e, [LINE_KEY[card.field]]: lines }
            : card.field === "education" ? { ...e, description: lines.map((l) => `- ${l}`).join("\n") } : { ...e, description: lines.join("\n") })),
      }));
      setEditing(null);
      setMsgs((m) => [...m, { from: "tdc", text: `updated your ${card.section} ✓` }]);
    } catch { setEditError("that edit wasn't saved. try again."); }
  };

  const st = resume ? strengthOf(resume) : null;
  return (
    <Screen edges={["top", "bottom"]}>
      <ScreenHeader title="build by chatting" />
      <KeyboardAvoidingView style={s.chatLayout} behavior="padding">
        <ScrollView
          ref={scroll}
          style={s.transcript}
          contentContainerStyle={s.body}
          onScroll={trackScroll}
          scrollEventThrottle={32}
          onContentSizeChange={keepLatestVisible}
          onLayout={keepLatestVisible}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          testID="resume-chat-transcript"
        >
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
            <SuggestionList key={(sug.items || []).join("|")} items={sug.items || []} onKeep={keep} disabled={busy} single={!!sug.single} keepLabel={sug.single ? "use this" : "keep"} />
          )}
        </ScrollView>
        <View style={s.composer} testID="resume-chat-footer">
          <View style={s.progressRow} accessibilityLabel="your resume so far">
            <Text style={s.liveTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>your resume so far</Text>
            {showLatest && <Button title="latest" variant="ghost" size="small" full={false} onPress={followLatest} />}
          </View>
          <Text style={s.liveText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {st ? [`strength ${st.score}%`, ready && (gaps.length ? `${gaps.length} to add` : "minimums met")].filter(Boolean).join(" ? ") : "nothing yet"}
          </Text>
          {!ready && !!issue && <Text style={s.liveText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{issue}</Text>}
          {!!err && <Text style={s.err} accessibilityLiveRegion="polite" maxFontSizeMultiplier={MAX_FONT_SCALE}>{err}</Text>}
          {!ready && busy && <Text style={s.liveText} accessibilityLiveRegion="polite" maxFontSizeMultiplier={MAX_FONT_SCALE}>opening the coach...</Text>}
          {!ready && !!err && (
            <Button title={resumeId && !staleGap ? "try again" : "go back"} variant="secondary" onPress={() => resumeId && !staleGap ? setRetry((n) => n + 1) : navigation.goBack()} />
          )}
          {done && <Button title={gaps.length ? "see what's missing" : "check it in the builder"} variant="accent" onPress={() => navigation.replace(gaps.length ? "ResumeGapCheck" : "ResumeBuilder", gaps.length ? { resumeId, next: "builder" } : { resumeId })} testID="chat-done" />}
          {ready && !done && sug && <Button title="next question" variant="secondary" onPress={() => { followLatest(); nextQ(); }} disabled={busy} />}
          {ready && !done && !sug && (
            <>
              {speakOn && <HoldToTalk disabled={busy} onText={(text) => setAnswer((draft) => [draft.trim(), text].filter(Boolean).join(" ").slice(0, 1500))} />}
              <View style={s.answerRow}>
                <Input style={s.answer} inputStyle={s.answerText} multiline value={answer} onChangeText={setAnswer} onFocus={followLatest} placeholder={issue ? "reply to the coach about this item" : "type your answer"} maxLength={1500} accessibilityLabel="your answer" />
                <Button title="send" variant="accent" size="small" full={false} onPress={() => send()} loading={busy} disabled={busy || !answer.trim()} />
              </View>
              <Button title="skip" variant="ghost" size="small" full={false} onPress={() => send("skip")} disabled={busy} accessibilityLabel="skip this question" />
            </>
          )}
        </View>
      </KeyboardAvoidingView>
      <Modal visible={!!editing} transparent animationType="slide" onRequestClose={() => setEditing(null)}>
        <KeyboardAvoidingView behavior="padding" style={s.overlay}>
          <ScrollView style={s.sheet} contentContainerStyle={s.sheetContent} keyboardShouldPersistTaps="handled">
            <Text style={s.sheetTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>edit: {editing?.title}</Text>
            <Text style={s.hint} maxFontSizeMultiplier={MAX_FONT_SCALE}>{"one line each. only what's true."}</Text>
            <TextInput value={editText} onChangeText={setEditText} multiline style={s.editInput} accessibilityLabel="the lines, one per line" />
            {!!editError && <Text style={s.err} accessibilityLiveRegion="polite" maxFontSizeMultiplier={MAX_FONT_SCALE}>{editError}</Text>}
            <View style={s.inputRow}>
              <Button title="cancel" variant="ghost" full={false} onPress={() => setEditing(null)} />
              <View style={{ flex: 1 }}><Button title="save" variant="accent" onPress={saveEdit} /></View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const s = StyleSheet.create({
  chatLayout: { flex: 1 },
  transcript: { flex: 1 },
  body: { padding: 16 },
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
  progressRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  liveTitle: { fontFamily: F.bodyBold, fontSize: 12, color: T.textMuted },
  liveText: { fontFamily: F.bodySemi, fontSize: 14, color: T.ink, marginTop: 2 },
  composer: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 14, backgroundColor: T.paper, borderTopWidth: 1, borderTopColor: T.line },
  inputRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  answerRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 8, marginBottom: 6 },
  answer: { flex: 1 },
  answerText: { minHeight: 24, maxHeight: 72 },
  overlay: { flex: 1, backgroundColor: T.overlay, justifyContent: "flex-end" },
  sheet: { flexGrow: 0, flexShrink: 1, backgroundColor: T.paper, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  sheetContent: { padding: 18, paddingBottom: 34 },
  sheetTitle: { fontFamily: F.heading, fontSize: 18, color: T.ink },
  hint: { fontFamily: F.body, fontSize: 13, color: T.textMuted, marginVertical: 6 },
  editInput: { fontFamily: F.body, fontSize: 15, color: T.ink, minHeight: 140, borderWidth: 1, borderColor: T.ink, borderRadius: 12, padding: 10, textAlignVertical: "top", marginBottom: 12 },
});
