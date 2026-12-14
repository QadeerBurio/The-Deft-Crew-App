// app/src/push/PushOffBanner.js
// Push reach (flag pushReachV1, off by default): "notifications are off" on Home and Profile, for a signed-in student
// whose phone doesn't allow tdc's notifications.
//   tap: the soft ask (the sheet, then the phone's prompt) while the phone can still ask; otherwise the phone's
//        settings (on return, PushReach registers at once)
//   ×:   hidden for a week (on both screens)
// Re-checked whenever the app comes back to the foreground. place="home" also tells PushReach Home was shown.
// Flag off, signed out, a guest, not a student, or notifications allowed: nothing.
import React, { useContext, useEffect, useState } from "react";
import { View, Text, Pressable, Linking, AppState } from "react-native";
import * as Notifications from "expo-notifications";
import { Ionicons } from "@expo/vector-icons";
import useFlag from "../hooks/useFlag";
import { AuthContext } from "../context/AuthContext";
import { color as T, font as F, MAX_FONT_SCALE } from "../theme/tokens";
import { reachMoment } from "./pushAsk";
import * as reach from "./reach";

export default function PushOffBanner({ place = "home" }) {
  const on = useFlag(reach.FLAG) === true;
  const { token, isGuest, user } = useContext(AuthContext) || {};
  const active = on && !!token && !isGuest && (user?.role || "student") === "student";
  const [perm, setPerm] = useState(null);
  const [state, setState] = useState(null);

  useEffect(() => {
    if (!active) return undefined;
    if (place === "home") reach.markHomeSeen();
    let alive = true;
    const refresh = async () => {
      try {
        const p = await Notifications.getPermissionsAsync();
        const s = await reach.readState();
        if (alive) { setPerm(p); setState(s); }
      } catch { /* shown next time */ }
    };
    refresh();
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") refresh(); });
    const off = reach.on("state", refresh);
    return () => { alive = false; sub?.remove?.(); off(); };
  }, [active, place]);

  if (!active || !perm || !state || !reach.bannerDue(state, perm)) return null;
  const C = reach.COPY.banner;
  const toSettings = reach.bannerAction(perm) === "settings";
  const onPress = () => {
    if (toSettings) { Linking.openSettings().catch(() => {}); return; }
    reachMoment("banner", { force: true });
  };
  return (
    <View testID="push-off-banner" style={{ flexDirection: "row", alignItems: "center", backgroundColor: T.yellow, borderRadius: 16, marginHorizontal: 16, marginBottom: 12, paddingLeft: 14 }}>
      <Pressable
        testID="push-off-banner-action"
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${C.title}. ${toSettings ? C.settingsAction : C.askAction}`}
        style={({ pressed }) => ({ flex: 1, flexDirection: "row", alignItems: "center", minHeight: 44, paddingVertical: 12, opacity: pressed ? 0.8 : 1 })}
      >
        <Ionicons name="notifications-off-outline" size={20} color={T.ink} style={{ marginRight: 10 }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.bodyBold, fontSize: 14, color: T.ink }} maxFontSizeMultiplier={MAX_FONT_SCALE}>{C.title}</Text>
          <Text style={{ fontFamily: F.body, fontSize: 13, color: T.ink, marginTop: 2 }} maxFontSizeMultiplier={MAX_FONT_SCALE}>{toSettings ? C.settings : C.ask}</Text>
          <Text style={{ fontFamily: F.bodyBold, fontSize: 13, color: T.ink, marginTop: 6, textDecorationLine: "underline" }} maxFontSizeMultiplier={MAX_FONT_SCALE}>{toSettings ? C.settingsAction : C.askAction}</Text>
        </View>
      </Pressable>
      <Pressable
        testID="push-off-banner-hide"
        onPress={() => reach.hideBanner()}
        accessibilityRole="button"
        accessibilityLabel={C.hide}
        hitSlop={8}
        style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}
      >
        <Ionicons name="close" size={20} color={T.ink} />
      </Pressable>
    </View>
  );
}
