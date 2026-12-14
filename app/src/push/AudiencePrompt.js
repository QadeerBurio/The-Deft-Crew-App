// app/src/push/AudiencePrompt.js
// Push targeting phase 1 (flag pushTargeting, students): a card at the top of the profile asking for what is missing
// for pushes about your campus and city: your university (the shared list, UniversityPicker) and / or your city.
// The server decides whether to ask (api/audiencePromptApi): only while something is missing; after "not now" once
// more 30 days later, then never. A picked university fills a missing city on the server.
// Flag off, a guest, not a student, offline, or nothing missing: nothing is shown.
//   <AudiencePrompt />
import React, { useContext, useEffect, useState } from "react";
import { View, Text, Pressable, TextInput } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import useFlag from "../hooks/useFlag";
import { AuthContext } from "../context/AuthContext";
import UniversityPicker from "../components/UniversityPicker";
import { audiencePromptApi } from "../api/audiencePromptApi";
import { color as T, font as F, MAX_FONT_SCALE as M } from "../theme/tokens";

const CITY_RE = /^[A-Za-z][A-Za-z .-]{1,59}$/;

export default function AudiencePrompt() {
  const on = useFlag("pushTargeting") === true;
  const { user, setUser, isGuest } = useContext(AuthContext) || {};
  const student = !!user && !isGuest && (user.role || "student") === "student";
  const [state, setState] = useState(null); // { ask, missing: { city, university } }
  const [pickerOpen, setPickerOpen] = useState(false);
  const [city, setCity] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!on || !student) { setState(null); return undefined; }
    let live = true;
    audiencePromptApi.status().then((s) => { if (live) setState(s); }).catch(() => { if (live) setState(null); });
    return () => { live = false; };
  }, [on, student]);

  if (!on || !student || !state || !state.ask) return null;
  const missing = state.missing || {};

  const apply = (s) => {
    setState(s);
    if (s && (s.city || s.university) && setUser) {
      setUser((u) => (u ? { ...u, ...(s.city ? { city: s.city } : {}), ...(s.university ? { university: s.university, universityName: s.university.name } : {}) } : u));
    }
  };
  const save = async (body) => {
    setBusy(true); setErr("");
    try { apply(await audiencePromptApi.save(body)); } catch { setErr("couldn't save. check your connection and try again."); } finally { setBusy(false); }
  };
  const notNow = async () => {
    setState({ ...state, ask: false }); // hidden at once; the server records it
    audiencePromptApi.dismiss().catch(() => {});
  };
  const cityOk = CITY_RE.test(city.trim());

  return (
    <View testID="audience-prompt" style={{ backgroundColor: T.yellowSoft, borderRadius: 16, padding: 14, marginHorizontal: 16, marginTop: 12, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Ionicons name="location-outline" size={20} color={T.ink} />
        <Text style={{ fontFamily: F.bodyBold, fontSize: 15, color: T.ink, flex: 1 }} accessibilityRole="header" maxFontSizeMultiplier={M}>get deals and events for your campus</Text>
      </View>
      <Text style={{ fontFamily: F.body, fontSize: 13, color: T.ink }} maxFontSizeMultiplier={M}>
        {missing.university && missing.city ? "add your university and city so we only send what's near you." : missing.university ? "add your university so we only send what's on your campus." : "add your city so we only send what's near you."}
      </Text>
      {missing.university ? (
        <Pressable testID="audience-prompt-university" onPress={() => setPickerOpen(true)} disabled={busy} accessibilityRole="button" accessibilityLabel="pick your university"
          style={{ minHeight: 44, borderRadius: 12, backgroundColor: T.white, justifyContent: "center", paddingHorizontal: 12 }}>
          <Text style={{ fontFamily: F.bodySemi, fontSize: 14, color: T.ink }} maxFontSizeMultiplier={M}>pick your university</Text>
        </Pressable>
      ) : null}
      {missing.city ? (
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <TextInput testID="audience-prompt-city" value={city} onChangeText={setCity} placeholder="your city, e.g. Lahore" autoCapitalize="words" autoCorrect={false} maxLength={60}
            accessibilityLabel="your city" style={{ flex: 1, minHeight: 44, borderRadius: 12, backgroundColor: T.white, paddingHorizontal: 12, fontFamily: F.body, color: T.ink }} />
          <Pressable testID="audience-prompt-city-save" onPress={() => save({ city: city.trim() })} disabled={busy || !cityOk} accessibilityRole="button" accessibilityLabel="save your city"
            style={{ minHeight: 44, minWidth: 64, borderRadius: 12, backgroundColor: cityOk ? T.ink : T.line, justifyContent: "center", alignItems: "center", paddingHorizontal: 12 }}>
            <Text style={{ fontFamily: F.bodyBold, fontSize: 14, color: cityOk ? T.white : T.ink }} maxFontSizeMultiplier={M}>save</Text>
          </Pressable>
        </View>
      ) : null}
      {err ? <Text style={{ fontFamily: F.body, fontSize: 12, color: T.danger }} maxFontSizeMultiplier={M}>{err}</Text> : null}
      <Pressable testID="audience-prompt-dismiss" onPress={notNow} disabled={busy} accessibilityRole="button" accessibilityLabel="not now" hitSlop={8}
        style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}>
        <Text style={{ fontFamily: F.bodySemi, fontSize: 13, color: T.ink, textDecorationLine: "underline" }} maxFontSizeMultiplier={M}>not now</Text>
      </Pressable>
      <UniversityPicker bare visible={pickerOpen} onDismiss={() => setPickerOpen(false)} value={null}
        onChange={(u) => { setPickerOpen(false); if (u?.id) save({ universityId: u.id }); }} />
    </View>
  );
}
