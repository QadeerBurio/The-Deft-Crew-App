// app/src/admissions/SavedDeadlinesScreen.js — saved admissions and scholarships, nearest deadline first (route
// "SavedDeadlines"; a reminder about several deadlines opens it), feat/admissions, flag admissionsV1.
// Reminders come 14, 7 and 1 days before each deadline. An estimate shows "dates not confirmed".
import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, FlatList, TouchableOpacity, RefreshControl } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { ScreenHeader, EmptyState, Skeleton } from "../ui";
import { color as T, font as F, MAX_FONT_SCALE } from "../theme/tokens";
import * as A from "./admissionsApi";
import { dayText } from "./logic";

export function whenText(item) {
  if (item.isEstimate) return "dates not confirmed yet";
  if (item.daysLeft == null) return item.deadline ? dayText(item.deadline) : "no deadline listed";
  if (item.daysLeft < 0) return "closed";
  if (item.daysLeft === 0) return `closes today (${dayText(item.deadline)})`;
  if (item.daysLeft === 1) return `closes tomorrow (${dayText(item.deadline)})`;
  return `closes in ${item.daysLeft} days (${dayText(item.deadline)})`;
}

export default function SavedDeadlinesScreen({ navigation }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      setItems(await A.savedMine());
    } catch {
      setError("couldn't load your saved deadlines.");
      setItems([]);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const openItem = (it) => (it.kind === "admission" ? navigation.navigate("AdmissionDetail", { id: it.id }) : navigation.navigate("Exchange", { openProgramId: it.id }));

  return (
    <SafeAreaView style={S.screen} edges={["top"]}>
      <ScreenHeader title="saved deadlines" />
      <Text style={S.lead} maxFontSizeMultiplier={MAX_FONT_SCALE}>we remind you 14, 7 and 1 days before each deadline.</Text>
      {!items ? (
        <View style={{ padding: 16 }} accessibilityLabel="loading saved deadlines"><Skeleton rows={3} height={80} /></View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(it) => `${it.kind}:${it.id}`}
          contentContainerStyle={S.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={T.ink} colors={[T.ink]} />}
          ListHeaderComponent={error ? <Text style={S.error} accessibilityRole="alert">{error}</Text> : null}
          renderItem={({ item }) => (
            <TouchableOpacity style={S.row} onPress={() => openItem(item)} accessibilityRole="button" accessibilityLabel={`${item.title}, ${whenText(item)}`}>
              <Ionicons name={item.kind === "admission" ? "school-outline" : "ribbon-outline"} size={20} color={T.ink} />
              <View style={{ flex: 1 }}>
                <Text style={S.title} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>{item.title}</Text>
                <Text style={[S.when, item.daysLeft != null && item.daysLeft <= 7 && item.daysLeft >= 0 && !item.isEstimate && { color: T.danger }]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{item.kind === "scholarship" ? "scholarship · " : ""}{whenText(item)}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={T.textMuted} />
            </TouchableOpacity>
          )}
          ListEmptyComponent={<View style={{ paddingTop: 24 }}><EmptyState mood="sleepy" title="nothing saved yet." line="tap the bookmark on an admission call or a scholarship." /></View>}
        />
      )}
    </SafeAreaView>
  );
}

const S = StyleSheet.create({
  screen: { flex: 1, backgroundColor: T.paper },
  lead: { fontFamily: F.body, fontSize: 13, color: T.textMuted, paddingHorizontal: 20, marginBottom: 8 },
  list: { paddingHorizontal: 16, paddingBottom: 40 },
  error: { fontFamily: F.bodyMedium, fontSize: 13, color: T.danger, marginBottom: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: T.card, borderRadius: 18, borderWidth: 1, borderColor: T.line, padding: 14, marginBottom: 10 },
  title: { fontFamily: F.bodySemi, fontSize: 14.5, color: T.ink },
  when: { fontFamily: F.body, fontSize: 12.5, color: T.textMuted, marginTop: 3 },
});
