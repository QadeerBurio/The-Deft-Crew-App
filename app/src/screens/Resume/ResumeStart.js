// app/src/screens/Resume/ResumeStart.js
// Plan P3-1 (flag resumeV2) + resume full fix: how a new resume starts. Four ways, all ending in the same editor, the
// same gap check and the same templates:
//   upload my cv              → PDF or Word (.docx) read on the server, then "here's what we found" per section
//                               (ResumeImportReview: confirm or edit, uncertain values marked, then what's missing)
//   build from my tdc profile → everything tdc knows (account, professional profile, verified hires), then the same
//                               review and the gap check: a filled field isn't a strong resume
//   start fresh               → the builder, step by step, in the track's order (fresher: education, projects first)
//   build it by chatting      → the coach interview (resumeCoach)
// Before every one of them: "have you done an internship or job yet?" → the fresher or experienced track, which also
// scores an uploaded CV. Cancelling the file picker stays here. Every resume made here has the gap check (settings.gate).
import React, { useContext, useState } from "react";
import { ScrollView, View, Text, StyleSheet, Alert } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import * as DocumentPicker from "expo-document-picker";
import Screen from "../../ui/Screen";
import ScreenHeader from "../../ui/ScreenHeader";
import Card from "../../ui/Card";
import Button from "../../ui/Button";
import { AuthContext } from "../../context/AuthContext";
import { ResumeContext } from "../../context/ResumeContext";
import { getMyProfessionalProfile } from "../../api/profileApi";
import { prefillFromProfile } from "../../resume/resumeV2";
import { profileFacts } from "../../resume/strength";
import { errorMessage } from "../../hooks/useAction";
import useFlag from "../../hooks/useFlag";
import { COACH_FLAG } from "../../resume/coach";
import { color as T, font as F, MAX_FONT_SCALE } from "../../theme/tokens";

const LIMIT_TITLE = "you already have 2 resumes";
const LIMIT_TEXT = "open one of them to edit it, or delete one to make a new one.";
// .doc (Word 97–2003) can't be read: only PDF and .docx are offered
export const UPLOAD_TYPES = Object.freeze(["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]);
export const UPLOAD_EXT = /\.(pdf|docx)$/i;
const UNSUPPORTED = "this file can't be read. upload a PDF or a Word (.docx) file. an old .doc? open it in Word and save it as .docx.";

const CARDS = [
  { key: "upload", icon: "cloud-upload-outline", title: "upload my cv", line: "PDF or Word (.docx). we read it and fill in the sections. you check them." },
  { key: "profile", icon: "person-circle-outline", title: "build from my tdc profile", line: "everything tdc already knows about you. then we check what's missing." },
  { key: "fresh", icon: "create-outline", title: "start fresh", line: "step by step, with examples. no experience is fine." },
];
// P3b (resumeCoach): a fourth way, "build it by chatting"
const CHAT_CARD = { key: "chat", icon: "chatbubbles-outline", title: "build it by chatting", line: "answer one question at a time, in English or Urdu. we write it, you check it." };

export default function ResumeStart() {
  const navigation = useNavigation();
  const { user } = useContext(AuthContext) || {};
  const { createResume, creationsUsed = 0, fetchResumes, uploadResume } = useContext(ResumeContext) || {};
  const [asking, setAsking] = useState(null); // "upload" | "profile" | "fresh" | "chat" while the track question shows
  const [busy, setBusy] = useState(null); // the track being started
  const [note, setNote] = useState("");
  const coachOn = useFlag(COACH_FLAG) === true;
  const cards = coachOn ? [...CARDS, CHAT_CARD] : CARDS;

  const limit = () => { Alert.alert(LIMIT_TITLE, LIMIT_TEXT); };
  const limitErr = (err) => err?.code === "RESUME_LIMIT" || err?.response?.data?.code === "RESUME_CREATION_LIMIT_REACHED";

  const choose = (key) => {
    if (creationsUsed >= 2) return limit();
    setNote("");
    setAsking(key);
  };

  const upload = async (track) => {
    let res;
    try {
      res = await DocumentPicker.getDocumentAsync({ type: UPLOAD_TYPES, copyToCacheDirectory: true });
    } catch { res = null; }
    const file = res && !res.canceled && res.assets && res.assets[0];
    if (!file) return; // cancelled: stay on this screen (never an empty builder)
    if (!UPLOAD_EXT.test(file.name || "")) { setNote(UNSUPPORTED); return; }
    if (file.size && file.size > 10 * 1024 * 1024) { setNote("that file is over 10 MB. upload a smaller PDF or .docx."); return; }
    try {
      const parsed = await uploadResume({ uri: file.uri, name: file.name, type: file.mimeType || (/\.docx$/i.test(file.name) ? UPLOAD_TYPES[1] : UPLOAD_TYPES[0]) }, { track, gate: true });
      if (!parsed?._id) { setNote("we couldn't read that file. try another one, or start fresh."); return; }
      fetchResumes?.().catch?.(() => {});
      navigation.replace("ResumeImportReview", { resumeId: parsed._id, from: "upload" });
    } catch (err) {
      if (limitErr(err)) return limit();
      const code = err?.response?.data?.code;
      setNote(code === "RESUME_UNSUPPORTED" ? UNSUPPORTED : errorMessage(err, "we couldn't read that file. try another one, or start fresh."));
    }
  };

  const withTrack = async (track) => {
    setBusy(track);
    try {
      if (asking === "upload") return await upload(track);
      if (asking === "fresh") { navigation.replace("ResumeBuilder", { track }); return; }
      if (asking === "chat") {
        const [firstName, ...rest] = String(user?.name || "").trim().split(/\s+/);
        const created = await createResume({ personalInfo: { firstName: firstName || "", lastName: rest.join(" "), email: user?.email || "", phone: user?.phone || "" }, template: "modern_ats", settings: { track, gate: true } }, { alert: false });
        if (!created?._id) throw new Error("not created");
        fetchResumes?.().catch?.(() => {});
        navigation.replace("ResumeCoachChat", { resumeId: created._id });
        return;
      }
      // build from my tdc profile: the account, the professional profile and verified hires (the server's facts)
      let profile = null;
      let facts = null;
      try { profile = (await getMyProfessionalProfile())?.profile || null; } catch { profile = null; }
      try { facts = await profileFacts(); } catch { facts = null; }
      const u = { ...(user || {}), ...(facts?.user || {}) };
      const { resume, report } = prefillFromProfile({ user: u, profile: profile || facts?.profile || null, track, hires: facts?.hires || [] });
      const created = await createResume({ ...resume, settings: { ...resume.settings, gate: true } }, { alert: false });
      if (!created?._id) throw new Error("not created");
      fetchResumes?.().catch?.(() => {});
      navigation.replace("ResumeImportReview", { resumeId: created._id, report, from: "profile" });
    } catch (err) {
      if (limitErr(err)) limit();
      else Alert.alert("couldn't start your resume", errorMessage(err, "please try again."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen>
      <ScreenHeader title="new resume" />
      <ScrollView contentContainerStyle={s.body}>
        {asking ? (
          <View>
            <Text style={s.q} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>have you done an internship or job yet?</Text>
            <Text style={s.line} maxFontSizeMultiplier={MAX_FONT_SCALE}>no experience is fine. we&apos;ll lead with your studies, projects and activities, and score it fairly.</Text>
            <Button title="not yet" variant="accent" onPress={() => withTrack("fresher")} loading={busy === "fresher"} disabled={!!busy} style={{ marginTop: 16 }} accessibilityLabel="not yet: build a fresher resume" testID="track-fresher" />
            <Button title="yes" variant="secondary" onPress={() => withTrack("experienced")} loading={busy === "experienced"} disabled={!!busy} style={{ marginTop: 10 }} accessibilityLabel="yes: I've done an internship or job" testID="track-experienced" />
            <Button title="back" variant="ghost" onPress={() => { setAsking(null); setNote(""); }} disabled={!!busy} style={{ marginTop: 6 }} />
            {!!note && <Text style={s.note} accessibilityLiveRegion="polite" maxFontSizeMultiplier={MAX_FONT_SCALE}>{note}</Text>}
          </View>
        ) : (
          cards.map((c) => (
            <Card key={c.key} onPress={() => choose(c.key)} style={s.card} accessibilityRole="button" accessibilityLabel={`${c.title}. ${c.line}`} testID={`start-${c.key}`}>
              <View style={s.row}>
                <View style={s.icon}><Ionicons name={c.icon} size={24} color={T.ink} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.title} maxFontSizeMultiplier={MAX_FONT_SCALE}>{c.title}</Text>
                  <Text style={s.line} maxFontSizeMultiplier={MAX_FONT_SCALE}>{c.line}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={T.textMuted} />
              </View>
            </Card>
          ))
        )}
      </ScrollView>
    </Screen>
  );
}

const s = StyleSheet.create({
  body: { padding: 16, paddingBottom: 40 },
  card: { marginBottom: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  icon: { width: 44, height: 44, borderRadius: 14, backgroundColor: T.yellowSoft, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: F.bodyBold, fontSize: 16, color: T.ink },
  line: { fontFamily: F.body, fontSize: 14, color: T.textMuted, lineHeight: 20, marginTop: 2 },
  q: { fontFamily: F.heading, fontSize: 22, color: T.ink, marginBottom: 6 },
  note: { fontFamily: F.bodyMedium, fontSize: 14, color: T.danger, marginTop: 14, lineHeight: 20 },
});
