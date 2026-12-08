import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { color as T } from "../theme/tokens";

export default function RewardCelebrationHero({ icon, onClose }) {
  return (
    <View style={styles.hero}>
      <View style={styles.halo} />
      <View style={styles.icon}><Ionicons name={icon} size={37} color={T.ink} /></View>
      <Ionicons name="sparkles" size={23} color={T.ink} style={styles.sparkleLeft} />
      <Ionicons name="sparkles" size={17} color={T.ink} style={styles.sparkleRight} />
      {onClose && <Pressable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="Close reward">
        <Ionicons name="close" color={T.ink} size={23} />
      </Pressable>}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { height: 148, alignItems: "center", justifyContent: "center", backgroundColor: T.yellowSoft, overflow: "hidden" },
  halo: { position: "absolute", width: 220, height: 220, borderRadius: 110, borderWidth: 26, borderColor: "rgba(249,195,73,0.27)" },
  icon: { width: 78, height: 78, borderRadius: 28, alignItems: "center", justifyContent: "center", backgroundColor: T.yellow, transform: [{ rotate: "-8deg" }] },
  sparkleLeft: { position: "absolute", left: "22%", top: 39 },
  sparkleRight: { position: "absolute", right: "21%", bottom: 33 },
  close: { position: "absolute", right: 10, top: 10, width: 44, height: 44, borderRadius: 22, backgroundColor: T.card, alignItems: "center", justifyContent: "center" },
});
