// app/src/update/UpdateGate.js
// feat/app-update-screen: mounted once in App.js, renders nothing unless this build is too old.
//   below the minimum version     → a full screen: "update required", button "update now" (can't be closed)
//   below the recommended version → a banner at the top: "update" / "later" ("later" holds until a newer
//                                   recommended version is set)
// The rules: ./versionPolicy.js. The versions: the server (GET /api/app/version-policy), checked when the app opens
// and when it comes back to the front (at most every 30 minutes). No answer, or a broken one: nothing is shown.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { color as T, font as F, MAX_FONT_SCALE } from "../theme/tokens";
import { API_BASE } from "../config/server";
import { APP_VERSION } from "../utils/appVersion";
import { decide, dismissKey } from "./versionPolicy";
import { openStore } from "./openStore";

const CHECK_EVERY_MS = 30 * 60 * 1000;

function installedVersion() {
  try {
    const v = require("expo-application").nativeApplicationVersion; // the store build on the phone
    if (v) return v;
  } catch {}
  return APP_VERSION || "";
}

export async function fetchPolicy(fetchImpl = fetch) {
  try {
    const res = await fetchImpl(`${API_BASE}/app/version-policy`, { headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export default function UpdateGate() {
  const insets = useSafeAreaInsets();
  const [result, setResult] = useState({ state: null, target: null, message: "" });
  const [stores, setStores] = useState(undefined);
  const [later, setLater] = useState(false);
  const lastCheck = useRef(0);

  const check = useCallback(async () => {
    const now = Date.now();
    if (now - lastCheck.current < CHECK_EVERY_MS && lastCheck.current) return;
    lastCheck.current = now;
    const policy = await fetchPolicy();
    if (!policy) return;
    const next = decide(installedVersion(), policy);
    setStores(policy.stores);
    if (next.state === "recommended") {
      const said = await AsyncStorage.getItem(dismissKey(next.target)).catch(() => null);
      setLater(!!said);
    }
    setResult(next);
  }, []);

  useEffect(() => {
    check();
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") check(); });
    return () => sub?.remove?.();
  }, [check]);

  const update = () => openStore(stores);
  const notNow = async () => {
    setLater(true);
    if (result.target) await AsyncStorage.setItem(dismissKey(result.target), "1").catch(() => {});
  };

  if (result.state === "required") {
    return (
      <Modal visible animationType="fade" onRequestClose={() => {}} statusBarTranslucent>
        <View style={[s.full, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]} accessibilityLabel="update required">
          <View style={s.badge}><Text style={s.badgeText} maxFontSizeMultiplier={MAX_FONT_SCALE}>tdc</Text></View>
          <Text style={s.title} maxFontSizeMultiplier={MAX_FONT_SCALE} accessibilityRole="header">time to update</Text>
          <Text style={s.body} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            this version of tdc is too old to keep working. update to {result.target} to carry on, it takes a minute.
          </Text>
          {!!result.message && <Text style={s.note} maxFontSizeMultiplier={MAX_FONT_SCALE}>{result.message}</Text>}
          <Pressable onPress={update} style={({ pressed }) => [s.primary, pressed && s.pressed]} accessibilityRole="button" accessibilityLabel="update now">
            <Text style={s.primaryText} maxFontSizeMultiplier={MAX_FONT_SCALE}>update now</Text>
          </Pressable>
          <Text style={s.hint} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            opens the {Platform.OS === "ios" ? "App Store" : "Play Store"}
          </Text>
        </View>
      </Modal>
    );
  }

  if (result.state === "recommended" && !later) {
    return (
      <View pointerEvents="box-none" style={[s.bannerWrap, { top: insets.top + 8 }]}>
        <View style={s.banner} accessibilityLabel="update available">
          <View style={{ flex: 1 }}>
            <Text style={s.bannerTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>a new tdc is out ({result.target})</Text>
            <Text style={s.bannerBody} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {result.message || "update for the latest features and fixes."}
            </Text>
          </View>
          <Pressable onPress={notNow} hitSlop={8} accessibilityRole="button" accessibilityLabel="later" style={s.later}>
            <Text style={s.laterText} maxFontSizeMultiplier={MAX_FONT_SCALE}>later</Text>
          </Pressable>
          <Pressable onPress={update} accessibilityRole="button" accessibilityLabel="update" style={({ pressed }) => [s.small, pressed && s.pressed]}>
            <Text style={s.smallText} maxFontSizeMultiplier={MAX_FONT_SCALE}>update</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return null;
}

const s = StyleSheet.create({
  full: { flex: 1, backgroundColor: T.paper, alignItems: "center", justifyContent: "center", paddingHorizontal: 28 },
  badge: { width: 72, height: 72, borderRadius: 22, backgroundColor: T.yellow, alignItems: "center", justifyContent: "center", marginBottom: 22 },
  badgeText: { fontFamily: F.heading, fontSize: 24, color: T.ink },
  title: { fontFamily: F.heading, fontSize: 26, color: T.ink, textAlign: "center", marginBottom: 10 },
  body: { fontFamily: F.body, fontSize: 15, lineHeight: 22, color: T.textMuted, textAlign: "center", maxWidth: 340 },
  note: { fontFamily: F.bodySemi, fontSize: 14, lineHeight: 20, color: T.ink, textAlign: "center", marginTop: 14, maxWidth: 340 },
  primary: { marginTop: 28, backgroundColor: T.ink, borderRadius: 16, paddingVertical: 16, alignSelf: "stretch", maxWidth: 360, width: "100%", alignItems: "center" },
  primaryText: { fontFamily: F.bodyBold, fontSize: 16, color: T.white },
  pressed: { opacity: 0.85 },
  hint: { fontFamily: F.body, fontSize: 12, color: T.textFaint, marginTop: 12 },
  bannerWrap: { position: "absolute", left: 12, right: 12, zIndex: 50, elevation: 50 },
  banner: {
    flexDirection: "row", alignItems: "center", backgroundColor: T.card, borderRadius: 16, borderWidth: 1, borderColor: T.line,
    paddingVertical: 12, paddingLeft: 14, paddingRight: 10,
    shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 },
  },
  bannerTitle: { fontFamily: F.bodyBold, fontSize: 14, color: T.ink },
  bannerBody: { fontFamily: F.body, fontSize: 13, color: T.textMuted, marginTop: 2 },
  later: { paddingHorizontal: 8, paddingVertical: 6, marginLeft: 6 },
  laterText: { fontFamily: F.bodySemi, fontSize: 13, color: T.textMuted },
  small: { backgroundColor: T.yellow, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 9, marginLeft: 2 },
  smallText: { fontFamily: F.bodyBold, fontSize: 13, color: T.ink },
});
