// SuspendedScreen.js (feat/account-suspension): what a suspended student sees instead of the app.
//   until when (Karachi time) or "permanently", the reason in plain words, what is paused (codes, rewards, posts),
//   one appeal (then "waiting", or our reply), check again, sign out, delete the account, the privacy policy.
// Every other screen's calls answer 403 until the suspension ends; "check again" (and coming back to the app) asks
// the server, which lifts a suspension within a minute of its end.
import React, { useCallback, useContext, useEffect, useState } from "react";
import { ActivityIndicator, Alert, AppState, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import api from "../api/api";
import { AuthContext } from "../context/AuthContext";
import { Button, Input, Screen } from "../ui";
import { color as T, font as F, MAX_FONT_SCALE } from "../theme/tokens";
import { clearSuspension, getSuspension, setSuspension, untilLine, useSuspension } from "../lib/suspension";

const PHRASE = "delete my account";
const say = (e, fallback) => e?.response?.data?.message || fallback;

export default function SuspendedScreen({ navigation }) {
  const { logout } = useContext(AuthContext);
  const stored = useSuspension();
  const [info, setInfo] = useState(() => getSuspension());
  const [appeal, setAppeal] = useState(null);
  const [canAppeal, setCanAppeal] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [busyDelete, setBusyDelete] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/account/suspension");
      if (!data?.suspended) { clearSuspension(); return; } // ended: the app opens again
      setSuspension(data);
      setInfo(data);
      setAppeal(data.appeal || null);
      setCanAppeal(!!data.canAppeal);
    } catch {
      // offline: keep what we know
    } finally {
      setLoaded(true);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") load(); });
    return () => sub.remove();
  }, [load]);
  useEffect(() => { if (stored) setInfo(stored); }, [stored]);

  const send = async () => {
    setError("");
    const t = text.trim();
    if (t.length < 10) { setError("tell us why in at least 10 characters."); return; }
    setSending(true);
    try {
      const { data } = await api.post("/account/appeal", { text: t });
      setAppeal(data.appeal);
      setCanAppeal(false);
      setText("");
    } catch (e) {
      setError(say(e, "your appeal couldn't be sent. please try again."));
    } finally {
      setSending(false);
    }
  };

  const deleteAccount = async () => {
    if (phrase.trim().toLowerCase() !== PHRASE) { setError(`type "${PHRASE}" to delete your account.`); return; }
    setBusyDelete(true);
    try {
      await api.delete("/auth/delete-account");
      Alert.alert("account deleted", "your account has been deleted. you're signed out now.", [{ text: "ok", onPress: () => logout() }]);
    } catch {
      Alert.alert("couldn't delete", "please try again in a moment.");
    } finally {
      setBusyDelete(false);
    }
  };

  const until = untilLine(info);
  const permanent = until === "permanently";

  return (
    <Screen edges={["top", "bottom"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled" testID="suspended-screen">
          <Text style={s.title} maxFontSizeMultiplier={MAX_FONT_SCALE} accessibilityRole="header">your account is suspended.</Text>
          <Text style={s.lead} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            your tdc account is suspended <Text style={s.bold} testID="suspended-until">{until}</Text>.
            {permanent ? "" : " it opens again on its own after that."}
          </Text>

          {!!info?.reason && (
            <View style={s.note}>
              <Text style={s.noteText} maxFontSizeMultiplier={MAX_FONT_SCALE}><Text style={s.bold}>why: </Text>{info.reason}.</Text>
            </View>
          )}

          <Text style={s.muted} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {"while it's suspended, your discount codes, rewards and Surprise Box pickups are paused and your posts are hidden. nothing is deleted: they're back when the suspension ends."}
          </Text>

          {!loaded && <ActivityIndicator color={T.ink} style={{ marginVertical: 12 }} />}

          {!!appeal && (
            <View style={[s.note, appeal.status === "kept" && s.noteBad]} testID="appeal-status">
              {appeal.status === "open" && <Text style={s.noteText} maxFontSizeMultiplier={MAX_FONT_SCALE}><Text style={s.bold}>your appeal is waiting for review.</Text>{" we'll reply by e-mail."}</Text>}
              {appeal.status === "kept" && (
                <Text style={s.noteText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                  <Text style={s.bold}>we reviewed your appeal.</Text> the suspension stays.{appeal.reply ? `\n\n${appeal.reply}` : ""}
                </Text>
              )}
              {appeal.status === "lifted" && <Text style={s.noteText} maxFontSizeMultiplier={MAX_FONT_SCALE}><Text style={s.bold}>your appeal was accepted.</Text> tap check again.</Text>}
            </View>
          )}

          {loaded && canAppeal && !appeal && (
            <View style={{ gap: 10 }}>
              <Input label="appeal" value={text} onChangeText={(v) => { setText(v); setError(""); }} multiline maxLength={1000}
                placeholder="tell us what happened and why the suspension should be lifted." testID="appeal-input" />
              <Button title={sending ? "sending…" : "send appeal"} onPress={send} loading={sending} testID="appeal-send" />
              <Text style={s.small} maxFontSizeMultiplier={MAX_FONT_SCALE}>you can send one appeal. we read every one.</Text>
            </View>
          )}

          {!!error && <Text style={s.error} accessibilityRole="alert" maxFontSizeMultiplier={MAX_FONT_SCALE}>{error}</Text>}

          <View style={s.row}>
            <Button title="check again" variant="secondary" size="small" full={false} onPress={load} />
            <Button title="sign out" variant="secondary" size="small" full={false} onPress={() => logout()} testID="suspended-signout" />
          </View>

          <View style={s.row}>
            <Button title="privacy policy" variant="ghost" size="small" full={false} onPress={() => navigation?.navigate?.("LegalPrivacy")} />
            <Button title="delete account" variant="ghost" size="small" full={false} onPress={() => { setDeleting(true); setError(""); }} testID="suspended-delete" />
          </View>

          {deleting && (
            <View style={s.deleteBox} testID="delete-box">
              <Text style={s.noteText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                this deletes your account for good. your e-mail and phone stay blocked from signing up again until the suspension would have ended. type <Text style={s.bold}>{PHRASE}</Text> to continue.
              </Text>
              <Input value={phrase} onChangeText={setPhrase} autoCapitalize="none" placeholder={PHRASE} testID="delete-phrase" />
              <View style={s.row}>
                <Button title="cancel" variant="secondary" size="small" full={false} onPress={() => { setDeleting(false); setPhrase(""); }} />
                <Button title="delete permanently" variant="danger" size="small" full={false} loading={busyDelete} onPress={deleteAccount} testID="delete-confirm" />
              </View>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 22, gap: 16, paddingBottom: 40 },
  title: { fontFamily: F.heading, fontSize: 28, color: T.ink, letterSpacing: -0.6, marginTop: 12 },
  lead: { fontFamily: F.body, fontSize: 16, color: T.ink, lineHeight: 23 },
  bold: { fontFamily: F.bodyBold },
  muted: { fontFamily: F.body, fontSize: 14, color: T.textMuted, lineHeight: 20 },
  small: { fontFamily: F.body, fontSize: 12.5, color: T.textMuted },
  note: { backgroundColor: T.yellowSoft, borderRadius: 16, padding: 14 },
  noteBad: { backgroundColor: T.dangerBg },
  noteText: { fontFamily: F.body, fontSize: 14.5, color: T.ink, lineHeight: 21 },
  error: { fontFamily: F.bodyMedium, fontSize: 14, color: T.danger },
  row: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
  deleteBox: { borderWidth: 1, borderColor: T.line, borderRadius: 16, padding: 14, gap: 10, backgroundColor: T.card },
});
