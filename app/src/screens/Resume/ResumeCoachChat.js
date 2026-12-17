// app/src/screens/Resume/ResumeCoachChat.js
// "build it by chatting" (flags resumeV2 + resumeCoach), resume full fix: the interview runs on the server
// (services/resumeChat.js) and is saved there per resume, so closing the app and coming back continues where it left
// off. One question at a time, section by section in the track's order; thin answers get follow-ups; English, Urdu or
// Roman Urdu in, proper English out (never an invented number, name or employer: those are dropped and asked for).
// Every saved item shows as a card ("added to projects ✓") the student can edit; the coach's lines show to keep, edit
// or remove (kept by entry id). "skip" moves on; speak mode (resumeSpeak, hold to talk) feeds the same chat. At the end
// the gap check runs and the chat keeps asking until the minimums are met.
// Coach v3 (resumeCoachV3): the server sends quality (resumeQualityV3) with each answer: the header shows that score and
// its 3 recruiter flags instead of the V2 strength, and the coach's rewrites show what the student wrote above each line.
// Coach v3 UX (feat/coach-v3-ux, when the server sends progress): one compact header (score, friendly label, slim bar,
// section chips) instead of the recruiter flags, the "next best fix" card (+ "see all tips"), "question 3 of ~8",
// quick-reply chips, a bullet preview card (keep / edit / try again), a finish screen (before → after) and, on reopen,
// "continue where you left off". An old server (no progress) or the V2 coach look as before, minus the red flags.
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
import { chatStart, chatSay, chatKeep, chatNext, strengthOf, useScoreOpts } from "../../resume/strength";
import useFlag from "../../hooks/useFlag";
import { funnel } from "../../analytics/funnel";
import SuggestionList from "./coach/SuggestionList";
import HoldToTalk from "./coach/HoldToTalk";
import CoachProgress, { friendlyLabel } from "./coach/CoachProgress";
import NextFix from "./coach/NextFix";
import QuickReplies from "./coach/QuickReplies";
import BulletPreview from "./coach/BulletPreview";
import CoachFinish from "./coach/CoachFinish";

// feat/coach-v3-ux: a coach line's example ("e.g. …", "(e.g. …)", "for example: …") shows apart, in grey
export function splitHint(text) {
  const t = String(text || "");
  const m = t.match(/\s*(\(e\.g\.|e\.g\.|for example:)/i);
  if (!m || m.index < 8) return [t, ""];
  const hint = t.slice(m.index).trim().replace(/^\(/, "").replace(/\)\s*$/, "");
  return [t.slice(0, m.index).trim(), hint];
}
// "question 3 of ~8" (after the budget: "extra questions")
export const questionText = (q) => (!q || !q.n ? "" : q.extended || q.n > q.of ? "extra questions" : `question ${q.n} of ~${q.of}`);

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
  const { resumeId, topic, entryId, alt, issue, review } = route.params || {};
  const { resumes = [], currentResume, updateResume, replaceResume } = useContext(ResumeContext) || {};
  const resume = resumes.find((r) => r._id === resumeId) || (currentResume?._id === resumeId ? currentResume : null);
  const speakOn = useFlag(SPEAK_FLAG) === true;
  const coachV3 = useFlag("resumeCoachV3") === true;
  const scoreOpts = useScoreOpts(resume); // coach v3 round 2: the progress uses the same V3 score as the server
  const [quality, setQuality] = useState(null); // coach v3: { score, label, recruiterFlags }
  // fix/coach-v3-flow: "I don't have this" items the server marked not applicable (never shown as missing)
  const [notApplicable, setNotApplicable] = useState([]);
  // fix/coach-v3-flow (dev builds only): which coach the server actually answered with (v3 sends quality)
  const [serverCoach, setServerCoach] = useState(null);
  // feat/coach-v3-ux: what the server sends for the new look (absent from an old server: the old look stays)
  const [progress, setProgress] = useState(null);
  const [tips, setTips] = useState([]);
  const [chips, setChips] = useState([]);
  const [finishCard, setFinishCard] = useState(null);
  const [resumedAt, setResumedAt] = useState(null); // { n, of } when the chat reopened mid-way
  const [typing, setTyping] = useState(false); // fix/coach-fix-on-focus: the answer box is focused (the tip card steps aside)
  const [msgs, setMsgs] = useState([]);
  const [sug, setSug] = useState(null); // { kind, field, entryId, items, single }
  const [done, setDone] = useState(false);
  const [gaps, setGaps] = useState([]);
  const [answer, setAnswer] = useState("");
  const [voiceStatus, setVoiceStatus] = useState(null);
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
    setQuality(d.quality && typeof d.quality.score === "number" ? d.quality : null);
    setNotApplicable(Array.isArray(d.notApplicable) ? d.notApplicable : []);
    setServerCoach(d.quality ? "v3" : "v2");
    setProgress(d.progress && typeof d.progress.score === "number" ? d.progress : null);
    setTips(Array.isArray(d.tips) ? d.tips : []);
    setChips(Array.isArray(d.chips) ? d.chips : []);
    setFinishCard(d.finish && typeof d.finish.after === "number" ? d.finish : null);
    if (d.resume && replaceResume) replaceResume(d.resume);
  };
  const run = async (fn, opts) => {
    if (request.current || !ready) return false;
    request.current = true;
    setBusy(true); setErr("");
    try {
      const result = await fn();
      apply(result, opts);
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
    chatStart(resumeId, { topic, entryId, alt, review }).then((d) => {
      if (!live) return;
      if (!d || !Array.isArray(d.all)) throw new Error("missing conversation");
      const prompt = issue && `Help me with this missing item: ${issue}`;
      const firstNew = Math.max(0, d.all.length - (d.messages?.length || 0));
      const alreadyShown = d.all.slice(Math.max(0, firstNew - 1)).some((m) => m.from === "me" && m.text === prompt);
      const all = prompt && !alreadyShown
        ? [...d.all.slice(0, firstNew), { from: "me", text: prompt }, ...d.all.slice(firstNew)]
        : d.all;
      apply({ ...d, all }, { replace: true });
      const pq = d.progress && d.progress.question;
      // a reopen: the server sends nothing new, only the saved conversation
      setResumedAt(!topic && !d.done && pq && pq.n > 0 && !(d.messages || []).length && all.length > 0 ? { n: pq.n, of: pq.of } : null);
      setReady(true);
    }).catch((error) => {
      if (!live) return;
      const missingChanged = error?.response?.data?.code === "GAP_NOT_FOUND";
      setStaleGap(missingChanged);
      setErr(missingChanged ? "this item has changed. go back to see the updated list." : "the coach couldn't start. try again.");
    }).finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [resumeId, topic, entryId, alt, issue, review, retry]); // eslint-disable-line react-hooks/exhaustive-deps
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
    const outgoing = { from: "me", text };
    setMsgs((messages) => [...messages, outgoing]);
    const saved = await run(() => chatSay(resumeId, text));
    if (saved) {
      meterAdd(resumeId, { typed: text.length });
    } else {
      setMsgs((messages) => messages.filter((message) => message !== outgoing));
      if (preset == null) setAnswer((draft) => draft || submitted);
    }
  };
  // the answer box can go away while focused (a preview card, the finish): the tip card comes back
  useEffect(() => { if (sug || done || !ready) setTyping(false); }, [sug, done, ready]);
  const keep = (lines, originals) => { meterAdd(resumeId, { taps: 1 }); return run(() => chatKeep(resumeId, { entryId: sug?.entryId || undefined, lines: Array.isArray(lines) ? lines : [lines], originals, kind: sug?.kind === "summary" ? "summary" : undefined })); };
  const nextQ = () => run(() => chatNext(resumeId));
  // "fix it" / "do it now": the chat asks that question (the server focuses the tip's gap or suggestion by its key)
  const fixTip = (t) => {
    if (!t || !t.key) return;
    setResumedAt(null);
    followLatest();
    run(() => chatStart(resumeId, { topic: t.key, entryId: t.entryId || undefined }), { replace: true });
  };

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

  const st = resume ? strengthOf(resume, undefined, scoreOpts) : null;
  const q = coachV3 && quality ? quality : null;
  // feat/coach-v3-ux: the new look when the server sends progress; an old V3 server: the same header from its score
  // and its recruiter flags as plain tips (no red, no "fix it" without a key)
  const ux = coachV3 && !!progress;
  const head = ux ? progress : q ? { score: q.score, label: friendlyLabel(q.score), sections: [] } : null;
  const tipList = ux ? tips : q && Array.isArray(q.recruiterFlags) ? q.recruiterFlags.map((f) => ({ key: null, text: f.text, why: f.fix || "" })) : [];
  const qText = ux ? questionText(progress.question) : "";
  if (ux && done && finishCard) {
    return (
      <Screen edges={["top", "bottom"]}>
        <ScreenHeader title="build by chatting" />
        <CoachFinish
          finish={finishCard}
          onDoNow={fixTip}
          onPreview={() => navigation.navigate("ResumeView", { resumeId })}
          onDownload={() => navigation.navigate("ResumeView", { resumeId, autoDownload: true })}
          onLater={() => navigation.goBack()}
        />
      </Screen>
    );
  }
  return (
    <Screen edges={["top", "bottom"]}>
      <ScreenHeader title="build by chatting" />
      {__DEV__ && serverCoach ? (
        <View style={s.devBadge} testID="coach-version-badge"><Text style={s.devBadgeText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{`coach ${serverCoach}`}</Text></View>
      ) : null}
      {head ? (
        <>
          <CoachProgress progress={head} onChip={(c) => resumeId && c.step && navigation.navigate("ResumeBuilder", { resumeId, stepKey: c.step })} />
          {!done && !typing && <NextFix tips={tipList} onFix={fixTip} disabled={busy || !ready} />}
          {showLatest && <View style={s.latestRow}><Button title="latest" icon={<Ionicons name="arrow-down" size={14} color={T.ink} />} variant="secondary" size="small" full={false} onPress={followLatest} /></View>}
        </>
      ) : (
      <View style={s.progressRow}>
        <View style={s.progressIcon}><Ionicons name="document-text-outline" size={18} color={T.ink} /></View>
        <View style={s.progressCopy}>
          <Text style={s.liveTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>Resume progress</Text>
          <Text style={s.liveText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {st ? [`${st.score}% strength`, ready && (gaps.length ? `${gaps.length} to add` : "Minimums met")].filter(Boolean).join(" / ") : "Your answers build your resume"}
          </Text>
        </View>
        {showLatest && <Button title="latest" icon={<Ionicons name="arrow-down" size={14} color={T.ink} />} variant="secondary" size="small" full={false} onPress={followLatest} />}
      </View>
      )}
      {notApplicable.length ? (
        <Text style={s.naText} testID="chat-not-applicable" maxFontSizeMultiplier={MAX_FONT_SCALE}>{`not applicable: ${notApplicable.map((x) => x.label).join(", ")}`}</Text>
      ) : null}
      {ux && resumedAt && ready && !done ? (
        <View style={s.banner} testID="coach-resume-banner" accessibilityLiveRegion="polite">
          <Ionicons name="play-forward-outline" size={16} color={T.ink} />
          <Text style={s.bannerText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{`continue where you left off (question ${resumedAt.n} of ~${resumedAt.of})`}</Text>
          <Pressable onPress={() => setResumedAt(null)} hitSlop={14} style={[s.bannerClose, { minHeight: 44 }]} accessibilityRole="button" accessibilityLabel="hide this note" testID="coach-resume-banner-close">
            <Ionicons name="close" size={16} color={T.ink} />
          </Pressable>
        </View>
      ) : null}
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
          {msgs.map((m, i) => (m.card && m.card.section === "known" ? (
            // fix/coach-v3-flow: what tdc already had (account, profile, saved resume), each item editable in the builder
            <View key={i} style={s.knownCard} testID="chat-card-known">
              <View style={s.cardHead}>
                <Ionicons name="information-circle-outline" size={18} color={T.ink} />
                <Text style={s.knownTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>{m.card.title}</Text>
              </View>
              {(Array.isArray(m.card.items) ? m.card.items : (m.card.lines || []).map((l) => ({ label: l, value: "" }))).map((it, j) => (
                <View key={j} style={s.knownRow}>
                  <Text style={[s.cardLine, s.knownLine]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{it.value ? `${it.label}: ${it.value}` : it.label}</Text>
                  {it.step && resumeId ? (
                    <Pressable onPress={() => navigation.navigate("ResumeBuilder", { resumeId, stepKey: it.step })} hitSlop={8} accessibilityRole="button" accessibilityLabel={`edit ${it.label}`} style={[s.editBtn, { minHeight: 44 }]}>
                      <Ionicons name="create-outline" size={16} color={T.ink} />
                    </Pressable>
                  ) : null}
                </View>
              ))}
            </View>
          ) : m.card ? (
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
            ux ? (
              <UxMessage key={i} m={m} />
            ) : (
            <View key={i} style={[s.messageRow, m.from === "me" && s.myRow]}>
              {m.from !== "me" && <View style={s.avatar}><Ionicons name="chatbubble-ellipses-outline" size={16} color={T.ink} /></View>}
              <View style={[s.msg, m.from === "me" ? s.me : s.tdc]}>
                <Text style={s.speaker} maxFontSizeMultiplier={MAX_FONT_SCALE}>{m.from === "me" ? "You" : "Resume coach"}</Text>
                <Text style={s.msgText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{m.text}</Text>
              </View>
            </View>
            )
          )))}
          {sug && ux && (
            <BulletPreview key={(sug.items || []).join("|")} sug={sug} onKeep={keep} onRetry={() => send("try again")} disabled={busy} />
          )}
          {sug && !ux && (
            <SuggestionList key={(sug.items || []).join("|")} items={sug.items || []} cards={coachV3 && Array.isArray(sug.cards) ? sug.cards : []} onKeep={keep} disabled={busy} single={!!sug.single} keepLabel={sug.single ? "use this" : "keep"} />
          )}
          {ready && busy && (
            <View style={s.replyStatus}>
              <Ionicons name="chatbubble-ellipses-outline" size={16} color={T.textMuted} />
              <Text style={s.replyStatusText} accessibilityLiveRegion="polite" maxFontSizeMultiplier={MAX_FONT_SCALE}>Coach is preparing a reply...</Text>
            </View>
          )}
        </ScrollView>
        {ux && ready && !done && !sug && (
          <>
            <QuickReplies chips={chips} onPick={(c) => send(c)} disabled={busy} />
            <View style={s.uxActions}>
              <Text style={s.qCount} testID="coach-question-count" maxFontSizeMultiplier={MAX_FONT_SCALE}>{qText}</Text>
              {!chips.includes("finish") && (
                <Button title="finish" variant="ghost" size="small" full={false} style={s.skipButton} onPress={() => send("finish")} disabled={busy} accessibilityLabel="finish the chat for now" testID="chat-finish" />
              )}
            </View>
          </>
        )}
        {!ux && ready && !done && !sug && (
          <View style={s.conversationActions}>
            <Button title="Show an example" variant="ghost" size="small" full={false} style={s.exampleButton} disabled={busy} onPress={() => send("Show an example")} />
            <Button
              title="skip"
              icon={<Ionicons name="play-skip-forward-outline" size={14} color={busy ? T.textFaint : T.ink} />}
              variant="ghost"
              size="small"
              full={false}
              style={[s.skipButton, busy && s.skipDisabled]}
              onPress={() => send("skip")}
              disabled={busy}
              accessibilityLabel="skip this question"
            />
            {/* fix/coach-v3-flow: the chat ends only when the student says so (the server asks to confirm) */}
            <Button
              title="finish"
              icon={<Ionicons name="flag-outline" size={14} color={busy ? T.textFaint : T.ink} />}
              variant="ghost"
              size="small"
              full={false}
              style={[s.skipButton, busy && s.skipDisabled]}
              onPress={() => send("finish")}
              disabled={busy}
              accessibilityLabel="finish the chat for now"
              testID="chat-finish"
            />
          </View>
        )}
        <View style={s.composer} testID="resume-chat-footer">
          {!ready && !!issue && <Text style={s.liveText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{issue}</Text>}
          {!!err && <Text style={s.err} accessibilityLiveRegion="polite" maxFontSizeMultiplier={MAX_FONT_SCALE}>{err}</Text>}
          {!ready && busy && <Text style={s.liveText} accessibilityLiveRegion="polite" maxFontSizeMultiplier={MAX_FONT_SCALE}>opening the coach...</Text>}
          {!ready && !!err && (
            <Button title={resumeId && !staleGap ? "try again" : "go back"} variant="secondary" onPress={() => resumeId && !staleGap ? setRetry((n) => n + 1) : navigation.goBack()} />
          )}
          {done && <Button title={gaps.length ? "see what's missing" : "check it in the builder"} variant="accent" onPress={() => navigation.replace(gaps.length ? "ResumeGapCheck" : "ResumeBuilder", gaps.length ? { resumeId, next: "builder" } : { resumeId })} testID="chat-done" />}
          {ready && !done && sug && (ux
            ? <Button title="skip this one" variant="ghost" size="small" onPress={() => { followLatest(); send("skip"); }} disabled={busy} testID="coach-bullet-skip" />
            : <Button title="next question" variant="secondary" onPress={() => { followLatest(); nextQ(); }} disabled={busy} />)}
          {ready && !done && !sug && (
            <>
              <View style={s.answerRow}>
                <Input
                  style={s.answer}
                  inputStyle={s.answerText}
                  left={<Ionicons name="chatbubble-outline" size={17} color={T.textMuted} style={s.answerIcon} />}
                  multiline
                  value={answer}
                  onChangeText={setAnswer}
                  onFocus={() => { setTyping(true); followLatest(); }}
                  onBlur={() => setTyping(false)}
                  placeholder={issue ? "Reply about this item" : "Type your answer"}
                  maxLength={1500}
                  maxFontSizeMultiplier={MAX_FONT_SCALE}
                  accessibilityLabel="your answer"
                />
                {speakOn && <HoldToTalk compact disabled={busy} onStatus={setVoiceStatus} onText={(text) => setAnswer((draft) => [draft.trim(), text].filter(Boolean).join(" ").slice(0, 1500))} />}
                <Button
                  accessibilityLabel="send"
                  accessibilityHint="Sends your answer to the resume coach"
                  icon={<Ionicons name="send" size={20} color={!busy && answer.trim() ? T.ink : T.textFaint} />}
                  variant="accent"
                  style={s.sendButton}
                  onPress={() => send()}
                  disabled={busy || !answer.trim()}
                />
              </View>
              {speakOn && voiceStatus && (
                <View style={[s.voiceFeedback, voiceStatus.recording && s.voiceRecording]}>
                  {voiceStatus.recording && <Ionicons name="radio-button-on" size={13} color={T.danger} />}
                  <Text style={[s.voiceStatus, voiceStatus.error && s.voiceError]} accessibilityLiveRegion="polite" maxFontSizeMultiplier={MAX_FONT_SCALE}>{voiceStatus.text}</Text>
                  {voiceStatus.duration && (
                    <Text style={s.voiceTime} maxFontSizeMultiplier={MAX_FONT_SCALE}>{voiceStatus.duration}</Text>
                  )}
                </View>
              )}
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

// feat/coach-v3-ux: lighter bubbles, no speaker line (the side says who), the example in grey under the question
function UxMessage({ m }) {
  const mine = m.from === "me";
  const [main, hint] = mine ? [m.text, ""] : splitHint(m.text);
  return (
    <View style={[s.messageRow, mine && s.myRow]} accessible accessibilityLabel={`${mine ? "you" : "coach"}: ${m.text}`}>
      {!mine && <View style={s.uxDot} />}
      <View style={[s.uxMsg, mine ? s.uxMe : s.uxTdc]}>
        <Text style={s.uxText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{main}</Text>
        {hint ? <Text style={s.uxHint} testID="coach-hint" maxFontSizeMultiplier={MAX_FONT_SCALE}>{hint}</Text> : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  chatLayout: { flex: 1 },
  transcript: { flex: 1, backgroundColor: T.sand, borderTopWidth: 1, borderBottomWidth: 1, borderColor: T.line },
  conversationActions: { flexDirection: "row", flexWrap: "wrap", gap: 6, justifyContent: "flex-end", paddingHorizontal: 16, paddingTop: 4, paddingBottom: 6 },
  body: { paddingHorizontal: 12, paddingVertical: 12 },
  replyStatus: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 12, backgroundColor: T.card },
  replyStatusText: { flexShrink: 1, fontFamily: F.bodySemi, fontSize: 13, color: T.textMuted },
  messageRow: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginBottom: 12 },
  myRow: { justifyContent: "flex-end" },
  avatar: { width: 30, height: 30, borderRadius: 11, backgroundColor: T.yellowSoft, borderWidth: 1, borderColor: T.yellow, alignItems: "center", justifyContent: "center" },
  msg: { maxWidth: "85%", flexShrink: 1, borderRadius: 17, paddingHorizontal: 13, paddingVertical: 10, borderWidth: 1 },
  tdc: { backgroundColor: T.card, borderColor: T.line, borderTopLeftRadius: 5 },
  me: { backgroundColor: T.yellowSoft, borderColor: T.yellow, borderTopRightRadius: 5 },
  speaker: { fontFamily: F.bodyBold, fontSize: 12, color: T.textMuted, marginBottom: 3 },
  msgText: { fontFamily: F.body, fontSize: 15, color: T.ink, lineHeight: 22 },
  card: { alignSelf: "stretch", borderRadius: 14, borderWidth: 1, borderColor: T.line, backgroundColor: T.successBg, paddingHorizontal: 13, paddingVertical: 8, marginBottom: 12 },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  cardTitle: { flex: 1, fontFamily: F.bodySemi, fontSize: 13, color: T.success },
  editBtn: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, paddingHorizontal: 6 },
  editText: { fontFamily: F.bodySemi, fontSize: 13, color: T.ink },
  cardBody: { fontFamily: F.bodyBold, fontSize: 14, color: T.ink, marginTop: 2 },
  cardLine: { fontFamily: F.body, fontSize: 13.5, color: T.ink, marginTop: 2 },
  knownCard: { alignSelf: "stretch", borderRadius: 14, borderWidth: 1, borderColor: T.line, backgroundColor: T.card, paddingHorizontal: 13, paddingVertical: 8, marginBottom: 12 },
  knownTitle: { flex: 1, fontFamily: F.bodySemi, fontSize: 13, color: T.ink },
  knownRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  knownLine: { flex: 1 },
  naText: { fontFamily: F.body, fontSize: 12.5, color: T.textMuted, paddingHorizontal: 16, marginTop: 4 },
  devBadge: { alignSelf: "flex-end", marginRight: 16, marginTop: 2, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: T.yellowSoft },
  devBadgeText: { fontFamily: F.bodySemi, fontSize: 11, color: T.ink },
  err: { fontFamily: F.bodyMedium, fontSize: 13, color: T.danger, marginVertical: 6 },
  progressRow: { flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 16, marginBottom: 4, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 14, borderWidth: 1, borderColor: T.line, backgroundColor: T.card },
  progressIcon: { width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.yellowSoft },
  progressCopy: { flex: 1 },
  liveTitle: { fontFamily: F.bodyBold, fontSize: 12, color: T.textMuted },
  liveText: { fontFamily: F.bodySemi, fontSize: 14, color: T.ink, marginTop: 2 },
  latestRow: { alignItems: "flex-end", marginHorizontal: 16, marginBottom: 4 },
  banner: { flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: 16, marginBottom: 6, paddingLeft: 12, borderRadius: 14, backgroundColor: T.card, borderWidth: 1, borderColor: T.line },
  bannerText: { flex: 1, fontFamily: F.bodySemi, fontSize: 12.5, color: T.ink },
  bannerClose: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  uxDot: { width: 8, height: 8, borderRadius: 4, marginTop: 14, backgroundColor: T.yellow },
  uxMsg: { maxWidth: "86%", flexShrink: 1, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  uxTdc: { backgroundColor: T.card, borderTopLeftRadius: 6 },
  uxMe: { backgroundColor: T.yellowSoft, borderTopRightRadius: 6 },
  uxText: { fontFamily: F.body, fontSize: 15, color: T.ink, lineHeight: 21 },
  uxHint: { fontFamily: F.body, fontSize: 13, color: T.textMuted, lineHeight: 18, marginTop: 4 },
  uxActions: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 2 },
  qCount: { fontFamily: F.bodySemi, fontSize: 12.5, color: T.textMuted },
  composer: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, backgroundColor: T.paper },
  inputRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  answerRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  voiceFeedback: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: 7, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 9, backgroundColor: T.sand },
  voiceRecording: { backgroundColor: T.dangerBg },
  voiceStatus: { flex: 1, fontFamily: F.bodyMedium, color: T.textMuted, fontSize: 12 },
  voiceError: { color: T.danger },
  voiceTime: { fontFamily: F.bodyBold, fontSize: 13, color: T.ink, fontVariant: ["tabular-nums"] },
  answer: { flex: 1, minWidth: 0 },
  answerIcon: { marginTop: 3 },
  answerText: { minHeight: 26, maxHeight: 86 },
  sendButton: { width: 52, height: 52, borderRadius: 16, paddingHorizontal: 0 },
  exampleButton: { minHeight: 44, paddingHorizontal: 10 },
  skipButton: { minHeight: 44, paddingHorizontal: 11, backgroundColor: T.yellowSoft, borderRadius: 14 },
  skipDisabled: { backgroundColor: T.sand },
  overlay: { flex: 1, backgroundColor: T.overlay, justifyContent: "flex-end" },
  sheet: { flexGrow: 0, flexShrink: 1, backgroundColor: T.paper, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  sheetContent: { padding: 18, paddingBottom: 34 },
  sheetTitle: { fontFamily: F.heading, fontSize: 18, color: T.ink },
  hint: { fontFamily: F.body, fontSize: 13, color: T.textMuted, marginVertical: 6 },
  editInput: { fontFamily: F.body, fontSize: 15, color: T.ink, minHeight: 140, borderWidth: 1, borderColor: T.ink, borderRadius: 12, padding: 10, textAlignVertical: "top", marginBottom: 12 },
});
