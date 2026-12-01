import SkillshareHeader from './SkillshareHeader';

//backend/app/arc/screens/skillshare/SelectListingTypeScreen.js
import React, { useState, useCallback, useContext, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, StatusBar, ScrollView } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { getMyListings } from '../../api/api';
import { AuthContext } from '../../context/AuthContext';

import { color as T, font as F } from "../../theme/tokens";
const BRAND = T.yellow;
const INK = T.ink;
const MUTED = T.textMuted;

const TYPES = [
  { key: 'barter', title: 'Exchange', desc: 'Offer a service and receive another service in return.', icon: 'swap-horizontal-outline', iconBg: T.sand },
  { key: 'paid', title: 'Paid Service', desc: 'Offer your skills and earn money.', icon: 'cash-outline', iconBg: BRAND, iconColor: T.white },
  { key: 'job', title: 'Hire', desc: 'Find a student for your project or task.', icon: 'people-outline', iconBg: T.sand },
];

// module-level cache of post counts per user, shown instantly on return
const COUNTS_CACHE = {};

export default function SelectListingTypeScreen({ navigation }) {
  const { getCurrentUserId } = useContext(AuthContext);
  const insets = useSafeAreaInsets();
  const cacheKey = String(getCurrentUserId?.() || 'anon');
  const cached = COUNTS_CACHE[cacheKey];
  const [counts, setCounts] = useState(cached || { barter: 0, paid: 0, job: 0 });
  const [loading, setLoading] = useState(!cached);
  const [countsUnavailable, setCountsUnavailable] = useState(false);
  const inFlight = useRef(false);

  const load = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const data = await getMyListings();
      const listings = Array.isArray(data) ? data : [];
      const open = listings.filter((l) => l.status !== 'closed');
      const next = {
        barter: open.filter((l) => l.type === 'barter').length,
        paid: open.filter((l) => l.type === 'paid').length,
        job: open.filter((l) => l.type === 'job').length,
      };
      COUNTS_CACHE[cacheKey] = next;
      setCounts(next);
      setCountsUnavailable(false);
    } catch (err) {
      setCountsUnavailable(!COUNTS_CACHE[cacheKey]);
      console.error('Error loading post counts:', err);
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }, [cacheKey]);

  // refresh counts on focus (e.g. after creating a listing)
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );



  const goBack = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate('DashboardMain');
  };

  const MY_POSTS = [
    { key: 'barter', label: 'My Exchange Offers', icon: 'swap-horizontal-outline', unit: 'active offer' },
    { key: 'paid', label: 'My Paid Services', icon: 'cash-outline', unit: 'active service' },
    { key: 'job', label: 'My Hire Listings', icon: 'people-outline', unit: 'active listing' },
  ];

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor={T.paper} />

      <SkillshareHeader active="SelectListingTypeScreen" navigation={navigation} onBack={goBack} />

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 24 + insets.bottom }]}>
        <Text style={styles.pageTitle}>What do you want to post?</Text>
        <Text style={styles.pageSubtitle}>Select the type of opportunity you&apos;re creating.</Text>

        {TYPES.map((t) => (
          <TouchableOpacity
            key={t.key}
            style={styles.typeCard}
            activeOpacity={0.85}
            onPress={() => navigation.navigate('CreateListing', { type: t.key })}
          >
            <View style={[styles.typeIconCircle, { backgroundColor: t.iconBg }]}>
              <Ionicons name={t.icon} size={22} color={t.iconColor || INK} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.typeTitle}>{t.title}</Text>
              <Text style={styles.typeDesc}>{t.desc}</Text>
            </View>
          </TouchableOpacity>
        ))}

        <Text style={styles.sectionLabel}>my posts</Text>

        {MY_POSTS.map((p) => (
          <TouchableOpacity
            key={p.key}
            style={styles.postRow}
            activeOpacity={0.85}
            onPress={() => navigation.navigate('MyPostsByType', { type: p.key, title: p.label })}
          >
            <View style={styles.postIconCircle}>
              <Ionicons name={p.icon} size={18} color={INK} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.postLabel}>{p.label}</Text>
              <Text style={styles.postCount}>
                {loading ? '\u2014' : countsUnavailable ? 'Count unavailable' : `${counts[p.key]} ${p.unit}${counts[p.key] === 1 ? '' : 's'}`}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={T.textFaint} />
          </TouchableOpacity>
          ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: T.paper },
  content: { padding: 20 },
  pageTitle: { fontSize: 26, fontFamily: F.heading, color: INK },
  pageSubtitle: { fontSize: 14, fontFamily: F.body, color: T.textMuted, marginTop: 4, marginBottom: 20 },
  typeCard: {
    flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: T.card,
    borderRadius: 16, padding: 16, marginBottom: 14,
  },
  typeIconCircle: { width: 48, height: 48, borderRadius: 24, justifyContent: 'center', alignItems: 'center' },
  typeTitle: { fontSize: 18, fontFamily: F.heading, color: INK },
  typeDesc: { fontSize: 13, fontFamily: F.body, color: T.textMuted, marginTop: 2, lineHeight: 18 },
  sectionLabel: { fontSize: 12, fontFamily: F.bodyBold, color: T.textFaint, letterSpacing: 0.6, marginTop: 12, marginBottom: 10 },
  postRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: T.card,
    borderRadius: 14, padding: 14, marginBottom: 10,
  },
  postIconCircle: { width: 38, height: 38, borderRadius: 19, backgroundColor: T.sand, justifyContent: 'center', alignItems: 'center' },
  postLabel: { fontSize: 15, fontFamily: F.bodyBold, color: INK },
  postCount: { fontSize: 12, fontFamily: F.body, color: MUTED, marginTop: 2 },
headerAvatarFallback: { backgroundColor: T.sand, justifyContent: 'center', alignItems: 'center' },
});