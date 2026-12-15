import LoadingRing from "../../ui/LoadingRing";
import SkillshareHeader from './SkillshareHeader';
import Skeleton from '../../ui/Skeleton';
//backend/app/src/screens/skillshare/Explore.js
import React, { useState, useEffect, useCallback, useContext, useRef, useMemo, memo } from 'react';
import {
  View, Text, StyleSheet, FlatList, TextInput, TouchableOpacity,
  RefreshControl, StatusBar, ScrollView, Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { getListings } from '../../api/api';
import { AuthContext } from '../../context/AuthContext';
import { useGuestGate } from '../../guest/GuestGate';
import ListingCard from '../../components/ListingCard';

import { color as T, font as F, MAX_FONT_SCALE } from "../../theme/tokens";
const BRAND = T.yellow;
const INK = T.ink;

const TYPE_FILTERS = [
  { key: 'All', label: 'All' },
  { key: 'barter', label: 'Exchange' },
  { key: 'paid', label: 'Paid' },
  { key: 'job', label: 'Hire' },
];

const POPULAR_SKILLS = ['Programming', 'Graphic Design', 'UI/UX', 'Tutoring', 'Writing', 'Marketing'];

// module-level cache: last result per user + filter + search, shown instantly on return
const EXPLORE_CACHE = {};

const ExploreRow = memo(function ExploreRow({ item, onOpen, onPropose }) {
  return (
    <ListingCard
      item={item}
      showOwner={true}
      onPress={() => onOpen(item._id)}
      onPropose={() => onPropose(item)}
    />
  );
});

export default function Explore({ navigation }) {
  const { getCurrentUserId } = useContext(AuthContext);
  const { requireAccount } = useGuestGate();
  const currentUserId = getCurrentUserId?.();
  const insets = useSafeAreaInsets();
  const userKey = String(currentUserId || 'anon');
  const initialCache = EXPLORE_CACHE[`${userKey}|All|`];

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');
  const [listings, setListings] = useState(initialCache || []);
  const [initialLoading, setInitialLoading] = useState(!initialCache); // only true on very first load
  const [searching, setSearching] = useState(false);           // true during any refetch after that
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const requestId = useRef(0);

  const fetchListings = useCallback(async (searchTerm) => {
    // only the latest request is allowed to update state (no out-of-order results)
    const myId = ++requestId.current;
    setLoadError(false);
    const key = `${userKey}|${typeFilter}|${searchTerm || ''}`;
    try {
      const res = await getListings({ type: typeFilter, search: searchTerm, limit: 50 });
      const others = (res || []).filter((l) => {
        const ownerId = l.ownerId?._id || l.ownerId;
        return !currentUserId || ownerId?.toString() !== currentUserId?.toString();
      });
      EXPLORE_CACHE[key] = others;
      if (myId !== requestId.current) return;
      setListings(others);
    } catch (err) {
      console.error('Error fetching explore listings:', err);
      if (myId !== requestId.current) return;
      setLoadError(true);
    } finally {
      if (myId === requestId.current) {
        setInitialLoading(false);
        setSearching(false);
        setRefreshing(false);
      }
    }
  }, [typeFilter, currentUserId, userKey]);

  // Load the default feed immediately. Only typed searches wait for a pause.
  useEffect(() => {
    const query = search.trim();
    const cachedNow = EXPLORE_CACHE[`${userKey}|${typeFilter}|${query}`];
    if (cachedNow) setListings(cachedNow);
    const timeout = query ? setTimeout(() => fetchListings(query), 400) : null;
    if (!query) fetchListings('');
    setSearching(Boolean(query));
    return () => {
      clearTimeout(timeout);
      requestId.current += 1;
    };
  }, [search, typeFilter, userKey, fetchListings]);

  const onRefresh = () => { setRefreshing(true); fetchListings(search.trim()); };

  const searchLower = search.trim().toLowerCase();
  const filtered = useMemo(() => listings.filter((l) => {
    if (typeFilter !== 'All' && l.type?.toLowerCase() !== typeFilter.toLowerCase()) return false;
    if (!searchLower) return true;
    const haystack = [
      l.title,
      l.skillOffered?.skillName,
      l.skillWanted?.skillName,
      l.skillNeeded?.skillName,
      l.ownerId?.name,
    ].filter(Boolean).join(' ').toLowerCase();
    return haystack.includes(searchLower);
  }), [listings, searchLower, typeFilter]);

  const recommended = filtered.slice(0, 5);
  const rest = filtered.slice(0, 20);

  const openListing = useCallback((id) => navigation.navigate('ListingDetail', { id }), [navigation]);
  const proposeListing = useCallback((listing) => {
    if (!requireAccount()) return;
    navigation.navigate('CreateOffer', { listing });
  }, [navigation, requireAccount]);
  const renderItem = useCallback(
    ({ item }) => <ExploreRow item={item} onOpen={openListing} onPropose={proposeListing} />,
    [openListing, proposeListing]
  );



  const goBack = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate('DashboardMain');
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor={T.paper} />

      <SkillshareHeader active="BrowseListings" navigation={navigation} onBack={goBack} />

      <FlatList
        data={rest}
        keyExtractor={(item, index) => String(item._id ?? index)}
        contentContainerStyle={[styles.listContent, { paddingBottom: 24 + insets.bottom }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={BRAND} colors={[BRAND]} />}
        renderItem={renderItem}
        initialNumToRender={10}
        windowSize={7}
        removeClippedSubviews={Platform.OS === 'android'}
        ListHeaderComponent={
          <View>
            <View style={styles.searchBar}>
              <Ionicons name="search" size={18} color={T.textFaint} />
              <TextInput
                style={styles.searchInput}
                placeholder="Search for skills, services, or users..."
                placeholderTextColor={T.textFaint}
                value={search}
                onChangeText={setSearch}
                autoCorrect={false}
              />
              {searching && <LoadingRing size="small" />}
              {!searching && search.length > 0 && (
                <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}>
                  <Ionicons name="close-circle" size={18} color={T.textFaint} />
                </TouchableOpacity>
              )}
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow}>
              {TYPE_FILTERS.map((f) => {
                const active = typeFilter === f.key;
                return (
                  <TouchableOpacity
                    key={f.key}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setTypeFilter(f.key)}
                  >
                    <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.chipText, active && styles.chipTextActive]}>{f.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {recommended.length > 0 && (
              <>
                <Text style={styles.sectionTitle}>recommended for you</Text>
                <FlatList
                  data={recommended}
                  keyExtractor={(item, index) => `rec-${item._id ?? index}`}
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ paddingRight: 20 }}
                  renderItem={({ item }) => (
                    <View style={{ width: 280, marginRight: 12 }}>
                      <ExploreRow item={item} onOpen={openListing} onPropose={proposeListing} />
                    </View>
                  )}
                />
              </>
            )}

            <Text style={styles.sectionTitle}>popular skills</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow}>
              {POPULAR_SKILLS.map((skill) => {
                const active = search.trim().toLowerCase() === skill.toLowerCase();
                return (
                  <TouchableOpacity
                    key={skill}
                    style={[styles.skillChip, active && styles.skillChipActive]}
                    onPress={() => setSearch(active ? '' : skill)}
                  >
                    <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.skillChipText, active && styles.skillChipTextActive]}>{skill}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <Text style={styles.sectionTitle}>
              {searchLower ? `Results for "${search.trim()}"` : 'Recently Posted'}
            </Text>
          </View>
        }
        ListEmptyComponent={initialLoading || searching ? <Skeleton rows={3} /> : loadError ? (
          <TouchableOpacity style={styles.emptyState} onPress={onRefresh} accessibilityRole="button">
            <Text style={styles.emptyText}>Couldn&apos;t load listings. Tap to retry.</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.emptyState}>
            <Ionicons name="search-outline" size={48} color={T.textFaint} />
            <Text style={styles.emptyText}>
              {searchLower
                ? `No listings match "${search.trim()}" yet.`
                : 'No listings found'}
            </Text>
            {searchLower && (
              <Text style={styles.emptySubtext}>
                Try a different skill, or check back later as more listings are posted.
              </Text>
            )}
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: T.paper },
  listContent: { padding: 20, paddingTop: 16 },
  searchBar: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: T.card,
    borderRadius: 14, paddingHorizontal: 14, height: 46, marginBottom: 14, gap: 8,
    borderWidth: 1, borderColor: T.line,
  },
  searchInput: { flex: 1, fontSize: 14, fontFamily: F.body, color: INK },
  chipsRow: { marginBottom: 18 },
  chip: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 20, backgroundColor: T.card, marginRight: 8, borderWidth: 1, borderColor: T.line },
  chipActive: { backgroundColor: INK, borderColor: INK },
  chipText: { fontSize: 13, fontFamily: F.bodySemi, color: T.textMuted },
  chipTextActive: { color: T.white, fontFamily: F.bodyBold },
  skillChip: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 12, backgroundColor: T.card, marginRight: 10, borderWidth: 1, borderColor: T.line },
  skillChipActive: { backgroundColor: BRAND, borderColor: BRAND },
  skillChipText: { fontSize: 13, fontFamily: F.bodySemi, color: INK },
  skillChipTextActive: { color: INK, fontFamily: F.bodyBold },
  sectionTitle: { fontSize: 19, fontFamily: F.heading, color: INK, marginBottom: 12, marginTop: 4 },
  emptyState: { alignItems: 'center', paddingVertical: 50 },
  emptyText: { fontSize: 14, fontFamily: F.body, color: T.textMuted, marginTop: 10, textAlign: 'center', paddingHorizontal: 30 },
  emptySubtext: { fontSize: 13, fontFamily: F.body, color: T.textFaint, marginTop: 6, textAlign: 'center', paddingHorizontal: 30 },
});