import LoadingRing from "../ui/LoadingRing";
import React, { useContext, useRef, useState } from "react";
import { KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import axios from "axios";
import { Ionicons } from "@expo/vector-icons";
import { AuthContext } from "../context/AuthContext";
import { SERVER_ORIGIN } from "../config/server";
import { color as T, font as F } from "../theme/tokens";

const POLICY_URL = `${(process.env.EXPO_PUBLIC_WEBSITE_URL || "https://gettdc.pk").replace(/\/+$/, "")}/child-safety`;
export const CHILD_SAFETY_LABEL = "Child sexual abuse or exploitation";
const CHILD_SAFETY_EMAIL = "privacy@gettdc.pk";
const CATEGORIES = [
  ["child_exploitation", CHILD_SAFETY_LABEL],
  ["child_grooming", "Child grooming or inappropriate contact"],
  ["harassment", "Harassment or bullying"],
  ["violence", "Threats or violence"],
  ["sexual_content", "Inappropriate sexual content"],
  ["other", "Other safety concern"],
];

function SafetyLinkRow({ title, detail, icon, url }) {
  return <Pressable accessibilityRole="link" style={styles.linkRow} onPress={() => Linking.openURL(url).catch(() => {})}>
    <View style={styles.linkIcon}><Ionicons name={icon} size={19} color={T.ink} /></View>
    <View style={styles.linkCopy}>
      <Text style={styles.linkTitle}>{title}</Text>
      {detail && <Text style={styles.linkDetail}>{detail}</Text>}
    </View>
    <Ionicons name="chevron-forward" size={16} color={T.textMuted} />
  </Pressable>;
}

export function SafetyPolicyLink({ card = false }) {
  if (card) return <SafetyLinkRow title="Child Safety Standards" icon="shield-checkmark-outline" url={POLICY_URL} />;
  return <Pressable accessibilityRole="link" onPress={() => Linking.openURL(POLICY_URL).catch(() => {})}>
    <Text style={styles.link}>Child Safety Standards</Text>
  </Pressable>;
}

export function SafetyContactLink({ card = false }) {
  if (card) return <SafetyLinkRow title="Child safety contact" detail={CHILD_SAFETY_EMAIL} icon="mail-outline" url={`mailto:${CHILD_SAFETY_EMAIL}`} />;
  return <Pressable accessibilityRole="link" onPress={() => Linking.openURL(`mailto:${CHILD_SAFETY_EMAIL}`).catch(() => {})}>
    <Text style={styles.link}>Child safety contact · {CHILD_SAFETY_EMAIL}</Text>
  </Pressable>;
}

export function SafetyLinkCards() {
  return <View style={styles.cardLinks}>
    <SafetyPolicyLink card />
    <SafetyContactLink card />
  </View>;
}

export function SafetyLinks({ cards = false }) {
  const [open, setOpen] = useState(false);
  return <View style={cards ? styles.cardLinks : undefined}>
    <Pressable accessibilityRole="button" style={styles.action} onPress={() => setOpen(true)}>
      <Text style={styles.actionText}>Report a safety concern</Text>
    </Pressable>
    <SafetyPolicyLink card={cards} />
    <SafetyContactLink card={cards} />
    {open && <SafetyReport onClose={() => setOpen(false)} />}
  </View>;
}

export default function SafetyReport({ onClose, target, initialReason = "", inline = false }) {
  const { token } = useContext(AuthContext);
  const [reason, setReason] = useState(initialReason);
  const [description, setDescription] = useState("");
  const [reference, setReference] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const sending = useRef(false);
  const submissionId = useRef(`report-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const close = () => { if (!sending.current) onClose(); };

  async function submit() {
    if (sending.current) return;
    if (!token || token === "guest-token-2024") return setError("Sign in to submit a report.");
    if (!reason || !description.trim()) return setError("Choose a category and enter a description.");
    sending.current = true;
    setLoading(true);
    setError("");
    try {
      const response = await axios.post(`${SERVER_ORIGIN}/api/safety/reports`, {
        reason, description, reference, ...target, submissionId: submissionId.current,
      }, { headers: { Authorization: `Bearer ${token}` }, timeout: 15000 });
      if (!response.data?.success || !response.data?.reportId) throw new Error("Report receipt missing");
      setSent(true);
    } catch (err) {
      const messages = { 401: "Sign in to submit a report.", 404: "This item is unavailable. You can report it from Help & Support.", 429: "Too many reports. Please try again later." };
      setError(messages[err.response?.status] || "Could not submit your report. Your details are still here. Please try again.");
    } finally {
      sending.current = false;
      setLoading(false);
    }
  }

  const form = (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="header" style={styles.title}>Report a safety concern</Text>
          {sent ? <Text accessibilityLiveRegion="polite" style={styles.text}>
            Thank you for your report. Our safety team will review your concern and take appropriate action.
          </Text> : <>
            <Text style={styles.text}>Do not download, upload, screenshot, or forward suspected child sexual abuse material. Describe your concern using text only.</Text>
            <Text style={styles.text}>Report category</Text>
            {CATEGORIES.map(([value, label]) => <Pressable key={value} accessibilityRole="radio"
              accessibilityState={{ checked: reason === value, disabled: loading }} disabled={loading}
              style={[styles.choice, reason === value && styles.selected]} onPress={() => setReason(value)}>
              <Text style={styles.text}>{label}</Text>
            </Pressable>)}
            <Text style={styles.text}>Description</Text>
            <TextInput accessibilityLabel="Description" multiline maxLength={1000} editable={!loading}
              value={description} onChangeText={setDescription} style={[styles.choice, styles.description]} />
            <Text style={styles.text}>Username or content reference (optional)</Text>
            <TextInput accessibilityLabel="Username or content reference (optional)" maxLength={200}
              editable={!loading} value={reference} onChangeText={setReference} style={styles.choice} />
            {error ? <Text accessibilityRole="alert" style={styles.text}>{error}</Text> : null}
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: loading, busy: loading }}
              disabled={loading} style={styles.action} onPress={submit}>
              {loading ? <LoadingRing color={T.ink} /> : <Text style={styles.actionText}>Submit report</Text>}
            </Pressable>
          </>}
          <SafetyPolicyLink />
          <SafetyContactLink />
          <Pressable accessibilityRole="button" disabled={loading} onPress={close}><Text style={styles.link}>{sent ? "Done" : "Close"}</Text></Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
  return inline ? form : <Modal visible animationType="slide" onRequestClose={close}>{form}</Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: T.paper },
  content: { padding: 20, gap: 12 },
  title: { color: T.ink, fontSize: 25, fontWeight: "700" },
  text: { color: T.ink, fontSize: 16 },
  choice: { padding: 12, borderWidth: 1, borderColor: T.line, backgroundColor: T.card, borderRadius: 12, color: T.ink },
  selected: { borderColor: T.ink, backgroundColor: T.yellowSoft },
  description: { minHeight: 100, textAlignVertical: "top" },
  action: { padding: 14, backgroundColor: T.yellow, borderRadius: 12, alignItems: "center" },
  actionText: { color: T.ink, fontWeight: "700" },
  link: { color: T.ink, textDecorationLine: "underline", paddingVertical: 12 },
  cardLinks: { gap: 10 },
  linkRow: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: T.line, backgroundColor: T.card },
  linkIcon: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: T.yellowSoft },
  linkCopy: { flex: 1 },
  linkTitle: { fontFamily: F.bodyBold, fontSize: 15, color: T.ink },
  linkDetail: { marginTop: 3, fontFamily: F.body, fontSize: 13, color: T.textMuted },
});
