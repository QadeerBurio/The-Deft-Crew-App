// app/src/admissions/AdmissionsList.js — the admissions tab of "study abroad" (feat/admissions, flag admissionsV1).
// University admission calls from official pages: status from the dates (an estimate always says "expected, not
// confirmed"), filters (country, level, open now, no fee, no IELTS, DSU, my CGPA), save with deadline reminders.
// "My CGPA" stays on the phone (AsyncStorage): the list is filtered here, never on the server.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ScrollView, RefreshControl, TextInput } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { Chip, EmptyState, Skeleton, Input } from "../ui";
import { color as T, font as F, MAX_FONT_SCALE } from "../theme/tokens";
import * as A from "./admissionsApi";
import { LEVELS, MY_CGPA_KEY, parseCgpa, filterByCgpa, cgpaFit, statusText, feeText, englishText } from "./logic";

export const STATUS_COLORS = {
  open: { bg: T.successBg, fg: T.success },
  closing_soon: { bg: T.dangerBg, fg: T.danger },
  upcoming: { bg: T.yellowSoft, fg: T.ink },
  expected: { bg: T.sand, fg: T.textMuted },
  closed: { bg: T.sand, fg: T.textMuted },
};

export function StatusPill({ card }) {
  const c = STATUS_COLORS[card?.status?.code] || STATUS_COLORS.closed;
  return (
    <View style={[S.pill, { backgroundColor: c.bg }]}>
      <Text style={[S.pillText, { color: c.fg }]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{card?.isEstimate ? "expected" : card?.status?.label}</Text>
    </View>
  );
}

export default function AdmissionsList({ navigation, savedIds, onToggleSave }) {
  const [filters, setFilters] = useState({ country: "", level: "", open: false, noFee: false, noIelts: false, dsu: false, q: "" });
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [cgpaOpen, setCgpaOpen] = useState(false);
  const [cgpaText, setCgpaText] = useState("");
  const [cgpaScale, setCgpaScale] = useState(4);
  const [mine, setMine] = useState(null);

  // my CGPA: read once from the phone
  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(MY_CGPA_KEY);
        const v = raw ? JSON.parse(raw) : null;
        const p = v ? parseCgpa(v.value, v.scale) : null;
        if (p) { setMine(p); setCgpaText(String(p.value)); setCgpaScale(p.scale); }
      } catch { /* nothing saved */ }
    })();
  }, []);

  const load = useCallback(async () => {
    try {
      setError(null);
      setData(await A.list(filters));
    } catch (e) {
      setError(e?.response?.status === 404 ? "admissions aren't available yet." : "couldn't load admissions.");
      setData({ items: [], facets: { countries: [] } });
    }
  }, [filters]);
  useEffect(() => { const t = setTimeout(load, filters.q ? 300 : 0); return () => clearTimeout(t); }, [load, filters.q]);

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };
  const toggle = (k) => setFilters((f) => ({ ...f, [k]: !f[k] }));

  const applyCgpa = async (text, scale) => {
    const p = parseCgpa(text, scale);
    setMine(p);
    try {
      if (p) await AsyncStorage.setItem(MY_CGPA_KEY, JSON.stringify(p));
      else await AsyncStorage.removeItem(MY_CGPA_KEY);
    } catch { /* the filter still works for now */ }
  };

  const items = useMemo(() => filterByCgpa(data?.items || [], mine), [data, mine]);
  const countries = data?.facets?.countries || [];

  const header = (
    <View>
      <Input
        placeholder="search universities, programmes, cities…"
        accessibilityLabel="search admissions"
        value={filters.q}
        onChangeText={(q) => setFilters((f) => ({ ...f, q }))}
        returnKeyType="search"
        left={<Ionicons name="search-outline" size={18} color={T.textMuted} style={{ marginRight: 8 }} />}
      />
      {countries.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={S.chips}>
          <Chip label="every country" selected={!filters.country} onPress={() => setFilters((f) => ({ ...f, country: "" }))} />
          {countries.map((c) => <Chip key={c.code} label={c.name.toLowerCase()} count={c.count} selected={filters.country === c.code} onPress={() => setFilters((f) => ({ ...f, country: f.country === c.code ? "" : c.code }))} />)}
        </ScrollView>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={S.chips}>
        {LEVELS.map(([v, l]) => <Chip key={v || "all"} label={l} selected={filters.level === v} onPress={() => setFilters((f) => ({ ...f, level: v }))} />)}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={S.chips}>
        <Chip label="open now" selected={filters.open} onPress={() => toggle("open")} />
        <Chip label="no fee" selected={filters.noFee} onPress={() => toggle("noFee")} />
        <Chip label="no IELTS" selected={filters.noIelts} onPress={() => toggle("noIelts")} />
        <Chip label="DSU scholarship" selected={filters.dsu} onPress={() => toggle("dsu")} />
        <Chip label={mine ? `my CGPA ${mine.value}/${mine.scale}` : "my CGPA"} selected={!!mine || cgpaOpen} onPress={() => setCgpaOpen((o) => !o)} />
      </ScrollView>
      {cgpaOpen && (
        <View style={S.cgpaBox}>
          <Text style={S.cgpaHint} maxFontSizeMultiplier={MAX_FONT_SCALE}>your CGPA stays on this phone. calls whose minimum you don&apos;t meet are hidden.</Text>
          <View style={S.cgpaRow}>
            <TextInput
              value={cgpaText}
              onChangeText={(t) => { setCgpaText(t); applyCgpa(t, cgpaScale); }}
              keyboardType="decimal-pad"
              placeholder="e.g. 3.2"
              placeholderTextColor={T.textFaint}
              accessibilityLabel="my CGPA"
              style={S.cgpaInput}
              maxLength={5}
            />
            {[4, 5].map((s) => <Chip key={s} label={`out of ${s}`} selected={cgpaScale === s} onPress={() => { setCgpaScale(s); applyCgpa(cgpaText, s); }} />)}
            {!!mine && <Chip label="clear" onPress={() => { setCgpaText(""); applyCgpa("", cgpaScale); }} />}
          </View>
        </View>
      )}
      {!!error && <Text style={S.error} accessibilityRole="alert">{error}</Text>}
      {data && <Text style={S.count}>{items.length} {items.length === 1 ? "call" : "calls"}</Text>}
    </View>
  );

  if (!data) return <View style={{ paddingTop: 4 }} accessibilityLabel="loading admissions"><Skeleton rows={3} height={140} /></View>;

  return (
    <FlatList
      data={items}
      keyExtractor={(c) => c.id}
      ListHeaderComponent={header}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={T.ink} colors={[T.ink]} />}
      contentContainerStyle={S.list}
      renderItem={({ item }) => (
        <AdmissionCard card={item} mine={mine} saved={savedIds?.has?.(item.id)} onPress={() => navigation.navigate("AdmissionDetail", { id: item.id })} onToggleSave={onToggleSave ? () => onToggleSave("admission", item.id) : null} />
      )}
      ListEmptyComponent={<View style={{ paddingTop: 24 }}><EmptyState mood="sleepy" title="no admission calls here." line="try fewer filters, or check back soon." /></View>}
    />
  );
}

export function AdmissionCard({ card, mine, saved, onPress, onToggleSave }) {
  const fit = cgpaFit(card, mine);
  const title = card.programme || card.levelLabel;
  return (
    <TouchableOpacity activeOpacity={0.9} onPress={onPress} style={S.card} accessibilityRole="button" accessibilityLabel={`${card.university.name}, ${title}, ${card.callLabel} ${card.intake}, ${statusText(card)}`}>
      <View style={S.cardTop}>
        <View style={{ flex: 1 }}>
          <Text style={S.uni} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>{card.university.name}</Text>
          <Text style={S.sub} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>{title} · {card.callLabel} · {card.intake}</Text>
          <Text style={S.meta} numberOfLines={1}>{[card.city, card.countryName].filter(Boolean).join(", ").toLowerCase()}</Text>
        </View>
        <StatusPill card={card} />
      </View>
      <Text style={[S.when, card.status?.code === "closing_soon" && { color: T.danger }]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{statusText(card)}</Text>
      <Text style={S.meta} numberOfLines={2}>{[feeText(card), englishText(card)].filter(Boolean).join(" · ")}</Text>
      {fit === "other_scale" && <Text style={S.meta}>CGPA on another scale: check the requirement</Text>}
      <View style={S.cardFoot}>
        <Text style={S.footText}>view details</Text>
        {onToggleSave && (
          <TouchableOpacity onPress={onToggleSave} hitSlop={10} accessibilityRole="button" accessibilityLabel={saved ? `remove ${card.university.name} from saved` : `save ${card.university.name} and get deadline reminders`}>
            <Ionicons name={saved ? "bookmark" : "bookmark-outline"} size={20} color={T.ink} />
          </TouchableOpacity>
        )}
      </View>
    </TouchableOpacity>
  );
}

const S = StyleSheet.create({
  list: { paddingHorizontal: 16, paddingBottom: 40 },
  chips: { gap: 8, paddingVertical: 8 },
  cgpaBox: { backgroundColor: T.card, borderRadius: 16, borderWidth: 1, borderColor: T.line, padding: 12, marginTop: 4 },
  cgpaHint: { fontFamily: F.body, fontSize: 12.5, color: T.textMuted },
  cgpaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8, flexWrap: "wrap" },
  cgpaInput: { minWidth: 80, borderWidth: 1, borderColor: T.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, fontFamily: F.bodyMedium, fontSize: 15, color: T.ink, backgroundColor: T.paper },
  error: { fontFamily: F.bodyMedium, fontSize: 13, color: T.danger, marginTop: 8 },
  count: { fontFamily: F.bodyMedium, fontSize: 12, color: T.textMuted, marginVertical: 8 },
  card: { backgroundColor: T.card, borderRadius: 22, borderWidth: 1, borderColor: T.line, padding: 16, marginBottom: 12 },
  cardTop: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  uni: { fontFamily: F.headingBold, fontSize: 17, color: T.ink },
  sub: { fontFamily: F.bodyMedium, fontSize: 13.5, color: T.ink, marginTop: 2 },
  meta: { fontFamily: F.body, fontSize: 12.5, color: T.textMuted, marginTop: 4 },
  when: { fontFamily: F.bodyBold, fontSize: 14, color: T.ink, marginTop: 10 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontFamily: F.bodyBold, fontSize: 11 },
  cardFoot: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12 },
  footText: { fontFamily: F.bodySemi, fontSize: 13, color: T.ink },
});
