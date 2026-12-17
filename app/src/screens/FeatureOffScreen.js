// app/src/screens/FeatureOffScreen.js (feat/university-rules): what a student sees when a feature group is switched
// off for their campus and they open it anyway (an old link, a notification, a saved screen): one friendly line and a
// way back. Never an error, never a broken screen.
import React from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { color as T, font as F, MAX_FONT_SCALE } from "../theme/tokens";

export const FEATURE_OFF_TITLE = "this isn't available for your campus yet";
export const FEATURE_OFF_LINE = "we're opening it campus by campus. everything else in tdc works as usual.";

export default function FeatureOffScreen({ onBack }) {
  const navigation = useNavigation();
  const back = () => {
    if (onBack) return onBack();
    if (navigation?.canGoBack?.()) return navigation.goBack();
    return navigation?.navigate?.("HomeTabs");
  };
  return (
    <View style={s.wrap} testID="feature-off">
      <View style={s.icon}><Ionicons name="school-outline" size={30} color={T.ink} /></View>
      <Text style={s.title} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>{FEATURE_OFF_TITLE}</Text>
      <Text style={s.line} maxFontSizeMultiplier={MAX_FONT_SCALE}>{FEATURE_OFF_LINE}</Text>
      <Pressable onPress={back} style={s.btn} accessibilityRole="button" accessibilityLabel="go back" testID="feature-off-back">
        <Text style={s.btnText} maxFontSizeMultiplier={MAX_FONT_SCALE}>go back</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28, backgroundColor: T.paper },
  icon: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center", backgroundColor: T.yellowSoft, marginBottom: 16 },
  title: { fontFamily: F.heading, fontSize: 22, color: T.ink, textAlign: "center", marginBottom: 8 },
  line: { fontFamily: F.body, fontSize: 15, color: T.textMuted, textAlign: "center", marginBottom: 24, lineHeight: 21 },
  btn: { minHeight: 48, minWidth: 180, borderRadius: 24, alignItems: "center", justifyContent: "center", paddingHorizontal: 24, backgroundColor: T.ink },
  btnText: { fontFamily: F.bodyBold, fontSize: 15, color: T.paper },
});
