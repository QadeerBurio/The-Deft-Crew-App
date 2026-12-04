// app/src/screens/Events/PaidProblem.js — Event Creator Phase 3b (flag eventPaidV1): on a paid organizer event's
// registration (event details, ticket screen): the refund state after a cancellation and "report a problem".
// GET /api/events/registrations/:id/dispute answers only for the student's own paid organizer registration (anything
// else: nothing shows). A report goes to tdc's dispute queue; one open report per registration.
import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, Alert, Modal, ScrollView } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import axios from "axios";
import { Button, Input } from "../../ui";
import { color as T, font as F, MAX_FONT_SCALE } from "../../theme/tokens";
import useFlag from "../../hooks/useFlag";
import { plainError } from "../../utils/plainError";
import { API_BASE } from "./eventsV2";
import { REFUND_LABEL, DISPUTE_STATUS_LABEL, DISPUTE_REASONS, disputeError } from "./paidEvents";

const auth = (token) => ({ headers: { Authorization: `Bearer ${token}` } });

export default function PaidProblem({ registrationId, paid = true, token, style }) {
  const on = useFlag("eventPaidV1") === true;
  const [state, setState] = useState(null); // { dispute, refund, reasons }
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const ask = on && paid && !!registrationId && !!token;

  useEffect(() => {
    if (!ask) return undefined;
    let live = true;
    axios.get(`${API_BASE}/registrations/${registrationId}/dispute`, auth(token))
      .then((r) => live && setState(r.data || null))
      .catch(() => live && setState(null)); // not a paid organizer registration (or offline): nothing to show
    return () => { live = false; };
  }, [ask, registrationId, token]);

  if (!ask || !state) return null;
  const refund = state.refund?.status;
  const d = state.dispute;
  const reasons = state.reasons?.length ? state.reasons : DISPUTE_REASONS;
  const error = disputeError(reason, details);

  const send = async () => {
    if (error) return;
    setBusy(true);
    try {
      const r = await axios.post(`${API_BASE}/registrations/${registrationId}/dispute`, { reason, details: details.trim() }, auth(token));
      setState((s) => ({ ...s, dispute: r.data?.dispute || { status: "open", reason } }));
      setOpen(false);
      Alert.alert("report sent", "tdc will look into it and let you know.");
    } catch (err) {
      Alert.alert("couldn't send", plainError(err, "couldn't send your report. please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[s.box, style]}>
      {!!REFUND_LABEL[refund] && (
        <View style={s.row} accessible accessibilityLabel={`refund: ${REFUND_LABEL[refund]}`}>
          <Ionicons name={refund === "refunded" ? "checkmark-circle-outline" : "cash-outline"} size={16} color={refund === "refunded" ? T.success : T.ink} />
          <Text style={s.text} maxFontSizeMultiplier={MAX_FONT_SCALE}>{REFUND_LABEL[refund]}</Text>
        </View>
      )}
      {d && d.status ? (
        <View style={s.row} accessible accessibilityLabel={`your report: ${DISPUTE_STATUS_LABEL[d.status] || d.status}`}>
          <Ionicons name="flag-outline" size={16} color={T.ink} />
          <Text style={s.text} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            your report: {DISPUTE_STATUS_LABEL[d.status] || d.status}
            {d.decisionNote ? `. ${d.decisionNote}` : ""}
          </Text>
        </View>
      ) : null}
      {(!d || d.status !== "open") && (
        <Pressable style={s.link} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="report a problem with this paid event" hitSlop={8}>
          <Ionicons name="flag-outline" size={15} color={T.textMuted} />
          <Text style={s.linkText} maxFontSizeMultiplier={MAX_FONT_SCALE}>report a problem</Text>
        </Pressable>
      )}
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={s.overlay}>
          <View style={s.sheet}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={s.h} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>report a problem</Text>
              <Text style={s.muted} maxFontSizeMultiplier={MAX_FONT_SCALE}>you paid the organizer directly. tdc reviews your report with the organizer and lets you know.</Text>
              {reasons.map((r) => (
                <Pressable key={r.key} style={[s.reason, reason === r.key && s.reasonOn]} onPress={() => setReason(r.key)} accessibilityRole="radio" accessibilityState={{ selected: reason === r.key }}>
                  <Ionicons name={reason === r.key ? "radio-button-on" : "radio-button-off"} size={20} color={T.ink} />
                  <Text style={s.text} maxFontSizeMultiplier={MAX_FONT_SCALE}>{r.label}</Text>
                </Pressable>
              ))}
              <Input label={reason === "other" ? "what happened" : "what happened (optional)"} value={details} onChangeText={setDetails} multiline maxLength={1000} maxFontSizeMultiplier={MAX_FONT_SCALE} />
              {!!reason && !!error && <Text style={s.err} maxFontSizeMultiplier={MAX_FONT_SCALE}>{error}</Text>}
              <Button title="send report" variant="accent" loading={busy} disabled={!!error} onPress={send} style={{ marginTop: 16 }} />
              <Button title="cancel" variant="secondary" onPress={() => setOpen(false)} style={{ marginTop: 8 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  box: { marginTop: 6, gap: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  text: { fontFamily: F.bodyMedium, fontSize: 13.5, color: T.ink, flexShrink: 1 },
  link: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, alignSelf: "flex-start" },
  linkText: { fontFamily: F.bodyMedium, fontSize: 13, color: T.textMuted, textDecorationLine: "underline" },
  overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.35)" },
  sheet: { backgroundColor: T.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: "85%" },
  h: { fontFamily: F.heading, fontSize: 22, color: T.ink, marginBottom: 6 },
  muted: { fontFamily: F.body, fontSize: 13.5, color: T.textMuted, marginBottom: 12 },
  reason: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: T.line, marginBottom: 8 },
  reasonOn: { borderColor: T.ink, backgroundColor: T.yellowSoft || T.card },
  err: { fontFamily: F.body, fontSize: 12.5, color: T.danger, marginTop: 6 },
});
