// app/src/admissions/AdmissionDetailScreen.js — one admission call (route "AdmissionDetail", params { id }),
// feat/admissions, flag admissionsV1. Opened from the list, a deadline reminder or a "dates confirmed" notice.
//   status from the dates; an estimate says so plainly (never shown as confirmed)
//   dates, fee, English (tests, MOI letter), CGPA, extra steps (Universitaly, DSU, …) with their own links and
//   deadlines, documents, "last checked" (when an admin last verified it against the official page)
//   save: reminders 14, 7 and 1 days before the deadline (not for an estimate until its dates are confirmed)
//   official apply / source links open in the browser; related scholarships open in "study abroad"
import React, { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Linking, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { ScreenHeader, HeaderIconButton, EmptyState, Skeleton, Button } from "../ui";
import { color as T, font as F, MAX_FONT_SCALE } from "../theme/tokens";
import * as A from "./admissionsApi";
import { StatusPill } from "./AdmissionsList";
import { statusText, feeText, englishText, cgpaText, stepText, dayText, safeUrl } from "./logic";

const daysAgo = (d) => {
  if (!d) return null;
  const n = Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
  return n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
};

export default function AdmissionDetailScreen({ route, navigation }) {
  const id = route?.params?.id;
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) { setError("not found"); return; }
    try {
      setError(null);
      const d = await A.detail(id);
      setData(d);
      setSaved(!!d?.saved);
    } catch (e) {
      setError(e?.response?.status === 404 ? "this admission call isn't available." : "couldn't load it. try again.");
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const open = (url) => {
    const u = safeUrl(url);
    if (!u) return;
    Linking.openURL(u).catch(() => Alert.alert("couldn't open the link", u));
  };

  const toggleSave = async () => {
    if (busy) return;
    setBusy(true);
    const next = !saved;
    setSaved(next);
    try {
      if (next) await A.save("admission", id);
      else await A.unsave("admission", id);
    } catch {
      setSaved(!next);
      Alert.alert("not saved", "check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const a = data?.admission;
  if (error) {
    return (
      <SafeAreaView style={S.screen} edges={["top"]}>
        <ScreenHeader title="admission" />
        <View style={{ padding: 16 }}><EmptyState mood="panic" title={error} actionLabel="try again" onAction={load} /></View>
      </SafeAreaView>
    );
  }
  if (!a) {
    return (
      <SafeAreaView style={S.screen} edges={["top"]}>
        <ScreenHeader title="admission" />
        <View style={{ padding: 16 }} accessibilityLabel="loading admission"><Skeleton rows={3} height={120} /></View>
      </SafeAreaView>
    );
  }

  const rows = [
    ["opens", dayText(a.opens) || "not listed"],
    ["deadline", a.deadline ? `${dayText(a.deadline)}${a.deadlineTime ? `, ${a.deadlineTime} (${a.timezone})` : ""}` : "not listed"],
    ["fee", feeText(a) || "not listed"],
    ["English", englishText(a)],
    ...(cgpaText(a) ? [["CGPA", cgpaText(a)]] : []),
  ];
  const checked = daysAgo(a.lastVerifiedAt);

  return (
    <SafeAreaView style={S.screen} edges={["top"]}>
      <ScreenHeader
        title="admission"
        right={<HeaderIconButton icon={saved ? "bookmark" : "bookmark-outline"} label={saved ? "remove from saved" : "save and get deadline reminders"} onPress={toggleSave} />}
      />
      <ScrollView contentContainerStyle={S.body}>
        <View style={S.head}>
          <View style={{ flex: 1 }}>
            <Text style={S.uni} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>{a.university.name}</Text>
            <Text style={S.sub} maxFontSizeMultiplier={MAX_FONT_SCALE}>{a.programme || a.levelLabel} · {a.callLabel} · {a.intake}</Text>
            <Text style={S.meta}>{[a.city, a.countryName].filter(Boolean).join(", ").toLowerCase()}</Text>
          </View>
          <StatusPill card={a} />
        </View>
        <Text style={[S.when, a.status?.code === "closing_soon" && { color: T.danger }]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{statusText(a)}</Text>
        {a.isEstimate && (
          <View style={S.note} accessibilityRole="text">
            <Ionicons name="information-circle-outline" size={18} color={T.ink} />
            <Text style={S.noteText} maxFontSizeMultiplier={MAX_FONT_SCALE}>these dates are an estimate from last year&apos;s call. they aren&apos;t confirmed: check the official page. if you save it, we&apos;ll tell you when the real dates are published.shed.shed.</Text>
          </View>
        )}

        <View style={S.card}>
          {rows.map(([k, v]) => (
            <View key={k} style={S.row}>
              <Text style={S.k} maxFontSizeMultiplier={MAX_FONT_SCALE}>{k}</Text>
              <Text style={S.v} maxFontSizeMultiplier={MAX_FONT_SCALE}>{v}</Text>
            </View>
          ))}
        </View>

        {a.extraSteps?.length > 0 && (
          <View style={S.card}>
            <Text style={S.h2} accessibilityRole="header">extra steps</Text>
            {a.extraSteps.map((s, i) => (
              <View key={`${s.kind}${i}`} style={S.step}>
                <Text style={S.v}>{s.label || stepText(s.kind)}{s.deadline ? ` · by ${dayText(s.deadline)}` : ""}</Text>
                {!!safeUrl(s.url) && (
                  <TouchableOpacity onPress={() => open(s.url)} accessibilityRole="link" accessibilityLabel={`open ${s.label || stepText(s.kind)}`} hitSlop={8}>
                    <Text style={S.link}>open</Text>
                  </TouchableOpacity>
                )}
              </View>
            ))}
          </View>
        )}

        {a.documents?.length > 0 && (
          <View style={S.card}>
            <Text style={S.h2} accessibilityRole="header">documents</Text>
            {a.documents.map((d) => <Text key={d} style={S.li}>• {d}</Text>)}
          </View>
        )}

        {data.related?.length > 0 && (
          <View style={S.card}>
            <Text style={S.h2} accessibilityRole="header">related scholarships</Text>
            {data.related.map((p) => (
              <TouchableOpacity key={p.id} style={S.related} onPress={() => navigation.navigate("Exchange", { openProgramId: p.id })} accessibilityRole="button" accessibilityLabel={`${p.scholarship?.name || p.title}, open in study abroad`}>
                <View style={{ flex: 1 }}>
                  <Text style={S.v}>{p.scholarship?.name || p.title}</Text>
                  <Text style={S.meta}>{p.university}{p.match === "country" ? ` · ${String(p.location || "").toLowerCase()}` : ""}</Text>
                </View>
                <Ionicons name="arrow-forward" size={16} color={T.ink} />
              </TouchableOpacity>
            ))}
          </View>
        )}

        <Text style={S.meta} maxFontSizeMultiplier={MAX_FONT_SCALE}>{checked ? `checked against the official page ${checked}.` : "not checked against the official page yet."} always confirm on the university&apos;s own site before you apply.</Text>
        {!!safeUrl(a.applyUrl) && <Button title="apply on the official site" onPress={() => open(a.applyUrl)} style={{ marginTop: 16 }} accessibilityLabel="apply on the official site" />}
        {!!safeUrl(a.sourceUrl) && <Button title="see the official notice" variant="secondary" onPress={() => open(a.sourceUrl)} style={{ marginTop: 10 }} accessibilityLabel="see the official notice" />}
      </ScrollView>
    </SafeAreaView>
  );
}

const S = StyleSheet.create({
  screen: { flex: 1, backgroundColor: T.paper },
  body: { padding: 16, paddingBottom: 48 },
  head: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  uni: { fontFamily: F.heading, fontSize: 22, color: T.ink },
  sub: { fontFamily: F.bodyMedium, fontSize: 14, color: T.ink, marginTop: 4 },
  meta: { fontFamily: F.body, fontSize: 12.5, color: T.textMuted, marginTop: 6 },
  when: { fontFamily: F.bodyBold, fontSize: 15, color: T.ink, marginTop: 12 },
  note: { flexDirection: "row", gap: 8, backgroundColor: T.yellowSoft, borderRadius: 16, padding: 12, marginTop: 12 },
  noteText: { flex: 1, fontFamily: F.body, fontSize: 13, color: T.ink },
  card: { backgroundColor: T.card, borderRadius: 22, borderWidth: 1, borderColor: T.line, padding: 16, marginTop: 14 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 6 },
  k: { fontFamily: F.bodySemi, fontSize: 13, color: T.textMuted, minWidth: 70 },
  v: { flex: 1, fontFamily: F.bodyMedium, fontSize: 14, color: T.ink },
  h2: { fontFamily: F.headingBold, fontSize: 16, color: T.ink, marginBottom: 6 },
  step: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  link: { fontFamily: F.bodyBold, fontSize: 13, color: T.ink, textDecorationLine: "underline" },
  li: { fontFamily: F.body, fontSize: 14, color: T.ink, paddingVertical: 2 },
  related: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
});
