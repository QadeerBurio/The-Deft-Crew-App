// screens/OrganizerAccount.js
// Event Creator (Phase 1): an Events (organizer) account signing in to the student app. The app is for students, so
// the account is not signed in here (no token is kept, no student screens): this screen says where the account works
// and opens the web portal. "log out" leaves: a saved organizer session (should one ever exist) is cleared; otherwise
// the student sign-in screen this came from is shown again.
import React, { useContext } from "react";
import { View, Text, Pressable, Linking, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { AuthContext } from "../context/AuthContext";
import { color as T, font as F, MAX_FONT_SCALE } from "../theme/tokens";

export const EVENTS_PORTAL_URL = "https://gettdc.pk/event-creator";

export default function OrganizerAccount({ navigation }) {
  const auth = useContext(AuthContext) || {};
  const openPortal = () => { Linking.openURL(EVENTS_PORTAL_URL).catch(() => {}); };
  const logOut = async () => {
    if (auth.user) { try { await auth.logout?.(); } catch (_) { /* the session is cleared either way */ } return; }
    if (navigation?.canGoBack?.()) navigation.goBack();
    else navigation?.navigate?.("Login");
  };
  return (
    <SafeAreaView style={s.safe}>
      <View style={s.body}>
        <View style={s.icon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Ionicons name="calendar-outline" size={34} color={T.ink} />
        </View>
        <Text style={s.title} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>Your Events account works on the web portal</Text>
        <Text style={s.text} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          The tdc app is for students. Create events, follow their review and see registrations in the events portal on the web.
        </Text>
        <Pressable onPress={openPortal} style={s.primary} accessibilityRole="button" accessibilityLabel="open the events portal" accessibilityHint="opens gettdc.pk/event-creator in your browser">
          <Text style={s.primaryText} maxFontSizeMultiplier={MAX_FONT_SCALE}>open the events portal</Text>
        </Pressable>
        <Pressable onPress={logOut} style={s.secondary} accessibilityRole="button" accessibilityLabel="log out">
          <Text style={s.secondaryText} maxFontSizeMultiplier={MAX_FONT_SCALE}>log out</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: T.paper },
  body: { flex: 1, justifyContent: "center", paddingHorizontal: 28 },
  icon: { width: 64, height: 64, borderRadius: 32, backgroundColor: T.yellowSoft, alignItems: "center", justifyContent: "center", marginBottom: 20 },
  title: { fontFamily: F.heading, fontSize: 26, lineHeight: 32, color: T.ink, marginBottom: 12 },
  text: { fontFamily: F.body, fontSize: 16, lineHeight: 23, color: T.textMuted, marginBottom: 28 },
  primary: { backgroundColor: T.ink, borderRadius: 14, minHeight: 52, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  primaryText: { fontFamily: F.bodyBold, fontSize: 16, color: T.white },
  secondary: { borderRadius: 14, minHeight: 52, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: T.line, backgroundColor: T.card },
  secondaryText: { fontFamily: F.bodySemi, fontSize: 16, color: T.ink },
});
