import SkillshareHeader from './SkillshareHeader';
import Skeleton from '../../ui/Skeleton';
// screens/MyMatches.js
import React, { useState, useEffect, useContext, useCallback, useRef, memo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  StatusBar,
  Platform,
  TextInput,
} from 'react-native';
import RemoteImage from "../../ui/RemoteImage";
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { getMyMatches } from '../../api/api';
import { AuthContext } from '../../context/AuthContext';
import { goToAuth } from '../../utils/goToAuth';
import { timeAgo } from '../../utils/time';

import { color as T, font as F, MAX_FONT_SCALE } from "../../theme/tokens";
const BRAND = T.yellow;
const INK = T.ink;
const MUTED = T.textMuted;

const TYPE_META = {
  barter: { label: 'Exchange', icon: 'swap-horizontal-outline' },
  paid: { label: 'Paid Service', icon: 'cash-outline' },
  job: { label: 'Hire', icon: 'briefcase-outline' },
};

// last matches per user, so returning to this screen is instant
const matchesCache = new Map();

const Separator = () => <View style={styles.divider} />;

const MatchRow = memo(function MatchRow({ item, onPress }) {
  const otherUser = item.otherUser;
  const userName = otherUser?.name || otherUser?.fullName || 'User';
  const userImage = otherUser?.profileImage;
  const userInitial = userName.charAt(0).toUpperCase();

  const listing = item.listingId || {};
  const listingType = listing.type || 'barter';
  const listingTitle = listing.title || 'Untitled Listing';
  const meta = TYPE_META[listingType] || TYPE_META.barter;

  const lastMessage = item.conversation?.lastMessage || 'Say hello 👋';
  const unreadCount = item.conversation?.unreadCount || 0;
  const isUnread = unreadCount > 0;

  return (
    <TouchableOpacity style={styles.row} activeOpacity={0.7} onPress={() => onPress(item)}>
      <View style={styles.avatarWrap}>
        {userImage ? (
          <RemoteImage source={{ uri: userImage }} style={styles.avatar} size="avatar" />
        ) : (
          <View style={[styles.avatar, styles.avatarFallback]}>
            <Text style={styles.avatarInitial}>{userInitial}</Text>
          </View>
        )}
        <View style={styles.typeBadge}>
          <Ionicons name={meta.icon} size={10} color={T.textMuted} />
        </View>
      </View>

      <View style={styles.rowBody}>
        <Text style={[styles.userName, isUnread && styles.userNameUnread]} numberOfLines={1}>
          {userName}
        </Text>
        <View style={styles.typeLine}>
          <Text style={styles.typeLineText} numberOfLines={1}>
            {meta.label} • {listingTitle}
          </Text>
        </View>
        <Text style={[styles.previewText, isUnread && styles.previewTextUnread]} numberOfLines={1}>
          {lastMessage}
        </Text>
      </View>

      <View style={styles.rowRight}>
        <Text style={styles.timeText}>{timeAgo(item.updatedAt || item.createdAt)}</Text>
        {isUnread ? (
          <View style={styles.unreadBadge}>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.unreadBadgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
          </View>
        ) : item.status === 'active' ? (
          <View style={styles.activePill}>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.activePillText}>active</Text>
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
});

export default function MyMatches({ navigation }) {
  const { getCurrentUserId, isGuest, setIsGuest } = useContext(AuthContext);
  const insets = useSafeAreaInsets();
  const currentUserId = getCurrentUserId?.();
  const cached = currentUserId ? matchesCache.get(currentUserId) : null;
  const [matches, setMatches] = useState(cached || []);
  const [loading, setLoading] = useState(!cached);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [searchVisible, setSearchVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const fetchingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const fetchMatches = useCallback(async () => {
    const userId = getCurrentUserId?.();
    if (!userId || isGuest) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    if (fetchingRef.current) { setRefreshing(false); return; }
    fetchingRef.current = true;

    try {
      setError(null);
      const data = await getMyMatches();
      const matchesData = data.matches || [];

      const processed = matchesData.map((match) => {
        const listingOwnerId = match.listingOwnerId?._id || match.listingOwnerId;
        const offerorId = match.offerorId?._id || match.offerorId;

        let otherUser = match.otherUser || match.offerorId || match.listingOwnerId;
        if (!otherUser?.name && !otherUser?.fullName) {
          if (listingOwnerId && listingOwnerId !== userId) otherUser = match.listingOwnerId;
          else if (offerorId && offerorId !== userId) otherUser = match.offerorId;
        }

        return { ...match, otherUser: otherUser || match.offerorId || match.listingOwnerId };
      });

      matchesCache.set(userId, processed);
      if (mountedRef.current) setMatches(processed);
    } catch (err) {
      if (mountedRef.current) setError(err.response?.data?.error || err.message || 'Failed to load matches');
    } finally {
      fetchingRef.current = false;
      if (mountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [getCurrentUserId, isGuest]);

  useEffect(() => { fetchMatches(); }, [fetchMatches]);

  // refresh unread counts quietly when coming back from a chat
  useEffect(() => {
    const unsub = navigation.addListener('focus', () => { fetchMatches(); });
    return unsub;
  }, [navigation, fetchMatches]);

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    fetchMatches();
  }, [fetchMatches]);

  const goBack = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate('DashboardMain');
  }, [navigation]);

  const handleMatchPress = useCallback((match) => {
    if (!match?._id) return;
    navigation.navigate('MatchChat', {
      matchId: match._id,
      listingId: match.listingId?._id || match.listingId,
      otherUser: match.otherUser,
      listing: match.listingId,
    });
  }, [navigation]);

  const renderItem = useCallback(
    ({ item }) => <MatchRow item={item} onPress={handleMatchPress} />,
    [handleMatchPress]
  );

  const searchLower = searchQuery.trim().toLowerCase();
  const filteredMatches = !searchLower
    ? matches
    : matches.filter((m) => {
        const userName = (m.otherUser?.name || m.otherUser?.fullName || '').toLowerCase();
        const listingTitle = (m.listingId?.title || '').toLowerCase();
        return userName.includes(searchLower) || listingTitle.includes(searchLower);
      });

  if (isGuest) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <StatusBar barStyle="dark-content" backgroundColor={T.paper} />
        <SkillshareHeader active="MyMatches" navigation={navigation} onBack={goBack} />
        <View style={styles.centerContainer}>
          <Ionicons name="chatbubbles-outline" size={56} color={T.textFaint} />
          <Text style={styles.emptyTitle}>welcome back!</Text>
          <Text style={styles.emptySubtext}>Login to view your chats and connect with others</Text>
          <TouchableOpacity style={styles.loginButton} onPress={() => goToAuth(setIsGuest)}>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.loginButtonText}>login</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor={T.paper} />

      <SkillshareHeader active="MyMatches" navigation={navigation} onBack={goBack} />
      <View style={styles.header}>
        {searchVisible ? (
          <TextInput
            style={styles.headerSearchInput}
            placeholder="Search chats..."
            placeholderTextColor={MUTED}
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoFocus
          />
        ) : (
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.headerTitle}>my chats</Text>
        )}

        <TouchableOpacity
          style={styles.headerBtn}
          accessibilityRole="button"
          accessibilityLabel={searchVisible ? "Close chat search" : "Search chats"}
          onPress={() => {
            if (searchVisible) setSearchQuery('');
            setSearchVisible((v) => !v);
          }}
        >
          <Ionicons name={searchVisible ? 'close' : 'search'} size={20} color={INK} />
        </TouchableOpacity>
      </View>

      <FlatList
        data={filteredMatches}
        keyExtractor={(item, index) => String(item._id ?? index)}
        renderItem={renderItem}
        ItemSeparatorComponent={Separator}
        contentContainerStyle={{ paddingBottom: insets.bottom + 12 }}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={9}
        removeClippedSubviews={Platform.OS === 'android'}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={BRAND} colors={[BRAND]} />}
        ListEmptyComponent={loading ? <Skeleton rows={4} height={72} /> : error ? (
          <TouchableOpacity style={styles.emptyContainer} onPress={handleRefresh} accessibilityRole="button">
            <Text style={styles.emptyTitle}>Couldn&apos;t load chats. Tap to retry.</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.emptyContainer}>
            <Ionicons name="chatbubbles-outline" size={56} color={T.textFaint} />
            <Text style={styles.emptyTitle}>{searchQuery ? 'No Results' : 'No Chats Yet'}</Text>
            <Text style={styles.emptySubtext}>
              {searchQuery ? `No matches found for "${searchQuery}"` : 'Start exchanging or applying to jobs to connect with others'}
            </Text>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: T.card },
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: T.card },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: T.card,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: T.line,
  },
  headerBtn: { width: 32, alignItems: 'center' },
  headerTitle: { fontSize: 18, fontFamily: F.headingBold, color: INK, flex: 1 },
  headerSearchInput: {
    flex: 1,
    fontSize: 15, fontFamily: F.body,
    color: INK,
    marginHorizontal: 10,
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: T.paper,
    borderRadius: 10,
  },

  divider: { height: 1, backgroundColor: T.sand, marginLeft: 82 },

  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14 },
  avatarWrap: { position: 'relative', marginRight: 14 },
  avatar: { width: 52, height: 52, borderRadius: 26 },
  avatarFallback: { backgroundColor: BRAND, justifyContent: 'center', alignItems: 'center' },
  avatarInitial: { fontSize: 20, fontFamily: F.heading, color: T.ink },
  typeBadge: {
    position: 'absolute',
    top: -2,
    left: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: T.sand,
    borderWidth: 2,
    borderColor: T.white,
    justifyContent: 'center',
    alignItems: 'center',
  },

  rowBody: { flex: 1, marginRight: 8 },
  userName: { fontSize: 16, fontFamily: F.bodySemi, color: INK },
  userNameUnread: { fontFamily: F.bodyBold },
  typeLine: { marginTop: 1, marginBottom: 2 },
  typeLineText: { fontSize: 12.5, color: T.textMuted, fontFamily: F.bodyMedium },
  previewText: { fontSize: 13.5, fontFamily: F.body, color: T.textMuted },
  previewTextUnread: { color: INK, fontFamily: F.bodyBold },

  rowRight: { alignItems: 'flex-end', gap: 6 },
  timeText: { fontSize: 12, color: T.ink, fontFamily: F.bodySemi },
  unreadBadge: {
    backgroundColor: BRAND,
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  unreadBadgeText: { color: INK, fontSize: 11, fontFamily: F.bodyBold },
  activePill: { backgroundColor: T.sand, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  activePillText: { fontSize: 11, color: T.textMuted, fontFamily: F.bodySemi },

  emptyContainer: { alignItems: 'center', paddingVertical: 70, paddingHorizontal: 30 },
  emptyTitle: { fontSize: 18, fontFamily: F.headingBold, color: INK, marginTop: 14 },
  emptySubtext: { fontSize: 13.5, fontFamily: F.body, color: MUTED, marginTop: 6, textAlign: 'center', lineHeight: 19 },
  loginButton: { backgroundColor: BRAND, paddingHorizontal: 28, paddingVertical: 13, borderRadius: 14, marginTop: 18 },
  loginButtonText: { color: INK, fontFamily: F.bodyBold, fontSize: 15 },
});