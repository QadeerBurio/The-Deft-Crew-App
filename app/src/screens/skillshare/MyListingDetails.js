// screens/MyListingsScreen.js
import LoadingRing from "../../ui/LoadingRing";
import React, { useState, useEffect, useContext, useCallback, useRef, useMemo, memo } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  Alert, RefreshControl, StatusBar, Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { getMyListings, closeListing } from '../../api/api';
import { AuthContext } from '../../context/AuthContext';
import { timeAgo } from '../../utils/time';
import { goToAuth } from '../../utils/goToAuth';

import { color as T, font as F, MAX_FONT_SCALE } from "../../theme/tokens";
import ScreenHeader, { HeaderIconButton } from "../../ui/ScreenHeader";
import { plainError } from "../../utils/plainError";
const BRAND = T.yellow;
const INK = T.ink;
const MUTED = T.textMuted;
const BORDER = T.line;

const TYPE_META = {
  barter: { label: 'Exchange', icon: 'swap-horizontal-outline' },
  paid: { label: 'Paid Service', icon: 'cash-outline' },
  job: { label: 'Hire Post', icon: 'briefcase-outline' },
};

// last listings per user, so returning to this screen is instant
const listingsCache = new Map();

const ListingCard = memo(function ListingCard({ item, onClose, onPress }) {
  const meta = TYPE_META[item.type] || TYPE_META.barter;
  const isOpen = item.status === 'open';

  return (
    <TouchableOpacity style={styles.card} activeOpacity={0.85} onPress={() => onPress(item._id)}>
      <View style={styles.cardTopRow}>
        <View style={styles.typePill}>
          <Ionicons name={meta.icon} size={13} color={MUTED} />
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.typePillText}>{meta.label}</Text>
        </View>
        <View style={[styles.statusPill, isOpen ? styles.statusPillOpen : styles.statusPillClosed]}>
          {isOpen && <View style={styles.statusDot} />}
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.statusPillText2, { color: isOpen ? T.success : T.textFaint }]}>
            {isOpen ? 'Active' : 'Closed'}
          </Text>
        </View>
      </View>

      <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.cardTitle}>{item.title}</Text>

      {!!item.skillOffered?.skillName && (
        <View style={styles.detailRow}>
          <MaterialCommunityIcons name="lightbulb-on-outline" size={16} color={BRAND} />
          <Text style={styles.detailText}>
            <Text style={styles.detailLabel}>offering: </Text>
            <Text style={styles.detailValue}>{item.skillOffered.skillName}</Text>
            {!!item.skillOffered.proficiencyLevel && (
              <Text style={styles.detailLevel}> · {capitalize(item.skillOffered.proficiencyLevel)}</Text>
            )}
          </Text>
        </View>
      )}

      {item.type === 'paid' && item.price != null && (
        <View style={styles.detailRow}>
          <Ionicons name="cash-outline" size={16} color={T.success} />
          <Text style={styles.detailText}>
            <Text style={styles.detailLabel}>price: </Text>
            <Text style={[styles.detailValue, styles.priceValue]}>${item.price}</Text>
          </Text>
        </View>
      )}

      {item.type === 'job' && item.budget != null && (
        <View style={styles.detailRow}>
          <Ionicons name="cash-outline" size={16} color={T.success} />
          <Text style={styles.detailText}>
            <Text style={styles.detailLabel}>budget: </Text>
            <Text style={[styles.detailValue, styles.priceValue]}>${item.budget}</Text>
          </Text>
        </View>
      )}

      {item.type === 'barter' && !!item.skillWanted?.skillName && (
        <View style={styles.detailRow}>
          <MaterialCommunityIcons name="target" size={16} color={BRAND} />
          <Text style={styles.detailText}>
            <Text style={styles.detailLabel}>seeking: </Text>
            <Text style={styles.detailValue}>{item.skillWanted.skillName}</Text>
          </Text>
        </View>
      )}

      <View style={styles.cardDivider} />

      <View style={styles.cardFooter}>
        <View style={styles.timeRow}>
          <Ionicons name="time-outline" size={14} color={T.textFaint} />
          <Text style={styles.timeText}>{timeAgo(item.createdAt)}</Text>
        </View>
        {isOpen && (
          <TouchableOpacity style={styles.closeBtn} onPress={() => onClose(item._id)} hitSlop={6}>
            <Ionicons name="close" size={13} color={T.danger} />
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.closeBtnText}>close</Text>
          </TouchableOpacity>
        )}
      </View>
    </TouchableOpacity>
  );
});

function capitalize(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

export default function MyListingsScreen({ navigation }) {
  const { getCurrentUserId, isGuest, setIsGuest } = useContext(AuthContext);
  const insets = useSafeAreaInsets();
  const userId = getCurrentUserId();
  const cached = userId && !isGuest ? listingsCache.get(userId) : null;
  const [listings, setListings] = useState(cached || []);
  const [loading, setLoading] = useState(!cached);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState('all');
  const fetchingRef = useRef(false);
  const closingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => () => { mountedRef.current = false; }, []);

  const fetchListings = useCallback(async () => {
    const uid = getCurrentUserId();
    if (!uid || isGuest) { setLoading(false); setRefreshing(false); return; }
    if (fetchingRef.current) { setRefreshing(false); return; }
    fetchingRef.current = true;
    try {
      const data = await getMyListings();
      const list = Array.isArray(data) ? data : data?.listings || [];
      listingsCache.set(uid, list);
      if (mountedRef.current) setListings(list);
    } catch (err) {
      console.error('Fetch listings error:', err);
    } finally {
      fetchingRef.current = false;
      if (mountedRef.current) { setLoading(false); setRefreshing(false); }
    }
  }, [getCurrentUserId, isGuest]);

  // cached list shows instantly; refresh quietly every time the screen is shown
  useFocusEffect(
    useCallback(() => {
      fetchListings();
    }, [fetchListings])
  );

  const onRefresh = useCallback(() => { setRefreshing(true); fetchListings(); }, [fetchListings]);

  const goBack = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate('DashboardMain');
  }, [navigation]);

  const handleClose = useCallback((listingId) => {
    Alert.alert('Close Listing', 'Are you sure you want to close this listing? This action cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Close', style: 'destructive',
        onPress: async () => {
          if (closingRef.current) return;
          closingRef.current = true;
          try { await closeListing(listingId); fetchListings(); }
          catch (err) { Alert.alert('Error', plainError(err, "Failed to close listing.")); }
          finally { closingRef.current = false; }
        },
      },
    ]);
  }, [fetchListings]);

  const openListing = useCallback((id) => navigation.navigate('ListingDetail', { id }), [navigation]);

  const renderItem = useCallback(({ item }) => (
    <ListingCard item={item} onClose={handleClose} onPress={openListing} />
  ), [handleClose, openListing]);

  const counts = useMemo(() => ({
    total: listings.length,
    open: listings.filter((l) => l.status === 'open').length,
    closed: listings.filter((l) => l.status === 'closed').length,
  }), [listings]);

  const filtered = useMemo(
    () => (filter === 'all' ? listings : listings.filter((l) => l.status === filter)),
    [listings, filter]
  );

  if (isGuest) {
    return (
      <SafeAreaView style={styles.centerFillScreen} edges={['top']}>
        <StatusBar barStyle="dark-content" backgroundColor={T.paper} />
        <Ionicons name="person-outline" size={56} color={T.textFaint} />
        <Text style={styles.emptyTitle}>welcome back!</Text>
        <Text style={styles.emptyText}>Login to view and manage your listings</Text>
        <TouchableOpacity style={styles.emptyButton} onPress={() => goToAuth(setIsGuest)}>
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.emptyButtonText}>login</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor={T.paper} />

      <ScreenHeader title="my listings" onBack={goBack} right={<HeaderIconButton icon="add" label="add" onPress={() => navigation.navigate('SelectListingTypeScreen')} />} />

      {loading && listings.length === 0 ? (
        <View style={styles.centerFill}><LoadingRing size="large" /></View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item, index) => String(item._id ?? index)}
          contentContainerStyle={[styles.listContent, { paddingBottom: 20 + insets.bottom }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={BRAND} colors={[BRAND]} />}
          renderItem={renderItem}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={9}
          removeClippedSubviews={Platform.OS === 'android'}
          ListHeaderComponent={
            <View>
              <View style={styles.statsCard}>
                <View style={styles.statsIconBox}>
                  <MaterialCommunityIcons name="format-list-bulleted" size={20} color={BRAND} />
                </View>
                <View style={styles.statsMain}>
                  <Text style={styles.statsMainNumber}>{counts.total}</Text>
                  <Text style={styles.statsMainLabel}>total listings</Text>
                </View>
                <View style={styles.statsDivider} />
                <View style={styles.statsSub}>
                  <Text style={styles.statsSubNumber}>{counts.open}</Text>
                  <Text style={styles.statsSubLabel}>active</Text>
                </View>
                <View style={styles.statsDivider} />
                <View style={styles.statsSub}>
                  <Text style={styles.statsSubNumber}>{counts.closed}</Text>
                  <Text style={styles.statsSubLabel}>closed</Text>
                </View>
              </View>

              <View style={styles.filterRow}>
                {[
                  { key: 'all', label: 'All', count: counts.total },
                  { key: 'open', label: 'Open', count: counts.open },
                  { key: 'closed', label: 'Closed', count: counts.closed },
                ].map((f) => {
                  const active = filter === f.key;
                  return (
                    <TouchableOpacity
                      key={f.key}
                      style={[styles.filterChip, active && styles.filterChipActive]}
                      onPress={() => setFilter(f.key)}
                    >
                      <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                        {f.label} {f.count > 0 ? `(${f.count})` : ''}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <MaterialCommunityIcons name="file-document-plus-outline" size={50} color={T.textFaint} />
              <Text style={styles.emptyTitle}>
                {filter !== 'all' ? `No ${filter} listings` : 'No Listings Yet'}
              </Text>
              <Text style={styles.emptyText}>
                {filter !== 'all'
                  ? `You don't have any ${filter} listings at the moment`
                  : 'Create your first listing to get started'}
              </Text>
              {filter === 'all' && (
                <TouchableOpacity
                  style={styles.emptyButton}
                  onPress={() => navigation.navigate('SelectListingTypeScreen')}
                >
                  <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.emptyButtonText}>create listing</Text>
                </TouchableOpacity>
              )}
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: T.paper },
  centerFill: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  centerFillScreen: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: T.paper, padding: 20 },

  topHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 8, paddingBottom: 10,
    backgroundColor: T.card, borderBottomWidth: 1, borderBottomColor: T.line,
  },
  headerBtn: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: T.sand,
    justifyContent: 'center', alignItems: 'center',
  },
  topHeaderTitle: { fontSize: 18, fontFamily: F.heading, color: T.ink },
  addBtn: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: BRAND,
    justifyContent: 'center', alignItems: 'center',
  },

  listContent: { padding: 20, paddingTop: 16, paddingBottom: 20 },

  statsCard: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: T.card,
    borderWidth: 1, borderColor: T.line, borderRadius: 16, padding: 14, marginBottom: 16,
  },
  statsIconBox: {
    width: 40, height: 40, borderRadius: 12, backgroundColor: T.yellowSoft,
    justifyContent: 'center', alignItems: 'center', marginRight: 12,
  },
  statsMain: { marginRight: 'auto' },
  statsMainNumber: { fontSize: 22, fontFamily: F.heading, color: INK },
  statsMainLabel: { fontSize: 10, color: MUTED, fontFamily: F.bodyBold, letterSpacing: 0.5 },
  statsDivider: { width: 1, height: 30, backgroundColor: T.sand, marginHorizontal: 14 },
  statsSub: { alignItems: 'center' },
  statsSubNumber: { fontSize: 18, fontFamily: F.heading, color: INK },
  statsSubLabel: { fontSize: 11, fontFamily: F.body, color: MUTED, marginTop: 1 },

  filterRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  filterChip: {
    paddingHorizontal: 16, paddingVertical: 9, borderRadius: 18,
    backgroundColor: T.card, borderWidth: 1, borderColor: T.line,
  },
  filterChipActive: { backgroundColor: BRAND, borderColor: BRAND },
  filterChipText: { fontSize: 13, fontFamily: F.bodySemi, color: T.textMuted },
  filterChipTextActive: { color: INK, fontFamily: F.bodyBold },

  card: {
    backgroundColor: T.card, borderRadius: 16, borderWidth: 1, borderColor: BORDER,
    padding: 16, marginBottom: 14,
  },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  typePill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: T.yellowSoft, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12,
  },
  typePillText: { fontSize: 12, fontFamily: F.bodyBold, color: T.ink },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12 },
  statusPillOpen: { backgroundColor: T.successBg },
  statusPillClosed: { backgroundColor: T.sand },
  statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: T.success },
  statusPillText2: { fontSize: 12, fontFamily: F.bodyBold },

  cardTitle: { fontSize: 20, fontFamily: F.heading, color: INK, marginBottom: 12 },

  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  detailText: { fontSize: 14, fontFamily: F.body, flex: 1 },
  detailLabel: { color: MUTED, fontFamily: F.bodySemi },
  detailValue: { color: INK, fontFamily: F.bodyBold },
  detailLevel: { color: MUTED, fontFamily: F.bodyMedium },
  priceValue: { color: T.success, fontFamily: F.bodyBold },

  cardDivider: { height: 1, backgroundColor: T.sand, marginVertical: 10 },

  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  timeText: { fontSize: 12, fontFamily: F.body, color: T.textFaint },
  closeBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: T.dangerBg, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16,
  },
  closeBtnText: { fontSize: 13, fontFamily: F.bodyBold, color: T.danger },

  emptyState: { alignItems: 'center', paddingVertical: 60 },
  emptyTitle: { fontSize: 18, fontFamily: F.heading, color: INK, marginTop: 12 },
  emptyText: { fontSize: 14, fontFamily: F.body, color: T.textMuted, textAlign: 'center', marginTop: 6, marginBottom: 16, paddingHorizontal: 20 },
  emptyButton: { backgroundColor: BRAND, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 14 },
  emptyButtonText: { color: INK, fontFamily: F.bodyBold, fontSize: 14 },
});