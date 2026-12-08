import React, { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { engagementApi } from "../engagement/api/engagementApi";
import { onLoyaltyChanged } from "../api/loyaltyApi";
import { color as T, font as F } from "../theme/tokens";

export default function OfferRewardNotice({ brandId, enabled, onOpen }) {
  const [rewards, setRewards] = useState([]);
  useFocusEffect(useCallback(() => {
    if (!enabled || !brandId) {
      setRewards([]);
      return;
    }
    let active = true;
    async function load() {
      try {
        const codes = await engagementApi.getMyRedemptions();
        if (!active) return;
        setRewards((Array.isArray(codes) ? codes : []).filter(code => {
          const benefit = code.snapshot?.benefit;
          const issued = code.snapshot?.brands;
          const legacy = code.snapshot?.brand || code.rewardBrand;
          const brands = Array.isArray(issued) ? issued : legacy ? [legacy] : [];
          const validBrand = brands.length === 0 || brands.some(id => String(id) === String(brandId));
          return code.status === "active" && Date.parse(code.expiresAt) > Date.now() &&
            ["amount", "percent"].includes(benefit?.kind) && validBrand;
        }));
      } catch {
        if (active) setRewards([]);
      }
    }
    load();
    const unsubscribe = onLoyaltyChanged(load);
    return () => { active = false; unsubscribe(); };
  }, [brandId, enabled]));

  if (!enabled || !rewards.length) return null;
  return (
    <View style={styles.card}>
      <View style={styles.heading}>
        <MaterialCommunityIcons name="ticket-percent-outline" size={23} color={T.ink} />
        <Text style={styles.title}>Reward ready at checkout</Text>
      </View>
      {rewards.slice(0, 3).map(code => {
        const { kind, value, minBillAmount, maxDiscountAmount, maxBillAmount } = code.snapshot.benefit;
        return (
          <Text key={code._id} style={styles.title}>
            {code.snapshot.title || "Reward"} / {kind === "percent" ? `${value}% off` : `PKR ${value.toLocaleString()} off`}{maxDiscountAmount != null ? `, up to PKR ${maxDiscountAmount.toLocaleString()} off` : ""}{minBillAmount != null ? ` on bills of PKR ${minBillAmount.toLocaleString()} or more` : ""}{maxBillAmount != null ? ` on the first PKR ${maxBillAmount.toLocaleString()}` : ""}
          </Text>
        );
      })}
      <Text style={styles.text}>When the brand scans your claim, only the biggest discount applies. Other rewards stay saved.</Text>
      <Pressable onPress={onOpen} accessibilityRole="button" style={styles.link}>
        <Text style={styles.title}>Open rewards</Text>
        <MaterialCommunityIcons name="arrow-right" size={18} color={T.ink} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 15, borderRadius: 18, borderWidth: 1, borderColor: T.line, backgroundColor: T.yellowSoft, gap: 8 },
  heading: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flexShrink: 1, fontFamily: F.bodyBold, color: T.ink, fontSize: 14 },
  text: { fontFamily: F.body, lineHeight: 20, color: T.ink, fontSize: 13 },
  link: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", minHeight: 40, gap: 7 },
});
