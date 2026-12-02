import { savedProfilePhoto } from '../../../api/profilePhoto';
// screens/skillshare/profile/ProfessionalProfileScreen.js
import React, { useContext, useState, useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  StatusBar, RefreshControl, Alert,
} from 'react-native';
import RemoteImage from "../../../ui/RemoteImage";
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons, Feather } from '@expo/vector-icons';
import { LinearGradient } from "../../../ui/FlatGradient"; // flat fills, no gradients (design system)
import { AuthContext } from '../../../context/AuthContext';
import { getMyProfessionalProfile } from '../../../api/profileApi';
import { getMyListings, getMySkillOffers, getMyMatches } from '../../../api/api';
import { goToAuth } from '../../../utils/goToAuth';

import { color as T, font as F, MAX_FONT_SCALE } from "../../../theme/tokens";
import SkillshareHeader from '../SkillshareHeader';
import Skeleton from '../../../ui/Skeleton';
// Last loaded data per user, so coming back shows it instantly.
const profileCache = {};

const BRAND = T.yellow;
const BRAND_DARK = T.yellow;
const INK = T.ink;
const MUTED = T.textMuted;


  
export default function ProfessionalProfileScreen({ navigation }) {
  const { user, isGuest, logout, setIsGuest } = useContext(AuthContext);
  const insets = useSafeAreaInsets();
  const cacheKey = String(user?._id || user?.id || user?.email || 'me');
  const cached = !isGuest ? profileCache[cacheKey] : null;

  const [profile, setProfile] = useState(cached?.profile ?? null);
  const [hasProfile, setHasProfile] = useState(cached?.hasProfile ?? false);
  const [stats, setStats] = useState(cached?.stats ?? { listings: 0, offers: 0, matches: 0 });
  const [loading, setLoading] = useState(!cached && !isGuest);
  const [refreshing, setRefreshing] = useState(false);
  const inFlightRef = useRef(false);

  const goBack = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate('DashboardMain');
  };

  const load = useCallback(async () => {
    if (isGuest) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const res = await getMyProfessionalProfile();
      setProfile(res.profile);
      setHasProfile(!!res.hasProfile);

      const [listings, offersRes, matchesRes] = await Promise.all([
        getMyListings().catch(() => []),
        getMySkillOffers().catch(() => ({ offers: [] })),
        getMyMatches().catch(() => ({ matches: [] })),
      ]);
      const nextStats = {
        listings: Array.isArray(listings) ? listings.length : 0,
        offers: (offersRes?.offers || []).length,
        matches: (matchesRes?.matches || []).length,
      };
      setStats(nextStats);
      profileCache[cacheKey] = { profile: res.profile, hasProfile: !!res.hasProfile, stats: nextStats };
    } catch (err) {
      console.error('Failed to load professional profile:', err);
    } finally {
      inFlightRef.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, [isGuest, cacheKey]);

  // Refresh in the background every time the screen is shown (e.g. after editing).
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const onRefresh = useCallback(() => {
    if (inFlightRef.current) return;
    setRefreshing(true);
    load();
  }, [load]);

  const handleLogout = () => {
    Alert.alert('Logout', 'Are you sure you want to logout?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Logout', style: 'destructive', onPress: () => logout() },
    ]);
  };

  const bottomPadding = Math.max(insets.bottom, 12) + 8;
  const logoutAction = (
    <TouchableOpacity style={styles.logoutRow} onPress={handleLogout} accessibilityRole="button" accessibilityLabel="Log out">
      <Feather name="log-out" size={19} color={T.danger} />
      <Text style={styles.logoutText}>Log out</Text>
      <Ionicons name="chevron-forward" size={18} color={T.danger} />
    </TouchableOpacity>
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <StatusBar barStyle="dark-content" backgroundColor={T.paper} />
        <SkillshareHeader active="SkillProfile" navigation={navigation} onBack={goBack} />
        <Skeleton rows={3} style={styles.loading} />
      </SafeAreaView>
    );
  }

  // --- GUEST: never call the profile API, just prompt to log in ---
  if (isGuest) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <StatusBar barStyle="dark-content" backgroundColor={T.paper} />
        <SkillshareHeader active="SkillProfile" navigation={navigation} onBack={goBack} />
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}>
          <View style={styles.emptyWrap}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="person-outline" size={32} color={INK} />
            </View>
            <Text style={styles.emptyTitle}>Log in to Skillshare</Text>
            <Text style={styles.emptySubtitle}>
              Log in to build your profile, exchange skills, and find opportunities.
            </Text>
            <TouchableOpacity
              style={styles.emptyButton}
              onPress={() => goToAuth(setIsGuest)}
              activeOpacity={0.85}
            >
              <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.emptyButtonText}>Log in</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // --- LOGGED IN, no profile or incomplete profile ---
  const isComplete = hasProfile && profile?.isComplete;
  if (!isComplete) {
    const started = hasProfile && (profile?.lastCompletedStep || 0) > 0;
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <StatusBar barStyle="dark-content" backgroundColor={T.paper} />
        <SkillshareHeader active="SkillProfile" navigation={navigation} onBack={goBack} />
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}>
          <View style={styles.emptyWrap}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="briefcase-outline" size={32} color={INK} />
            </View>
            <Text style={styles.emptyTitle}>
              {started ? 'Finish your profile' : 'Create your profile'}
            </Text>
            <Text style={styles.emptySubtitle}>
              {started
                ? "Pick up where you left off so other students can see what you offer."
                : 'Show other students your skills and how you can work together.'}
            </Text>
            <TouchableOpacity
              style={styles.emptyButton}
              onPress={() => navigation.navigate('ProfileSetup', { step: started ? (profile?.lastCompletedStep || 1) : 1 })}
              activeOpacity={0.85}
            >
              <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.emptyButtonText}>
                {started ? 'Continue Your Professional Profile' : 'Create Your Professional Profile'}
              </Text>
            </TouchableOpacity>
          </View>
          <View style={styles.accountFooter}>{logoutAction}</View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // --- LOGGED IN, complete profile ---
  const avatarUrl = savedProfilePhoto(user, profile);
  const initial = (profile?.fullName || user?.name || 'U').charAt(0).toUpperCase();

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor={T.paper} />
      <SkillshareHeader active="SkillProfile" navigation={navigation} onBack={goBack} />

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={BRAND} colors={[BRAND]} />}
      >
        <View style={styles.profileCard}>
          <View style={styles.avatarWrap}>
            {avatarUrl ? (
              <RemoteImage source={{ uri: avatarUrl }} style={styles.avatar} size="card" />
            ) : (
              <LinearGradient colors={[BRAND, BRAND_DARK]} style={styles.avatar}>
                <Text style={styles.avatarText}>{initial}</Text>
              </LinearGradient>
            )}
          </View>
          <View style={styles.identity}>
            <Text style={styles.name}>{profile?.fullName || user?.name || 'Your Name'}</Text>
            {!!profile?.headline && <Text style={styles.headline}>{profile.headline}</Text>}
          </View>
        </View>

        <View style={styles.quickStatsRow}>
          <View style={styles.quickStat}>
            <Text style={styles.quickStatNumber}>{stats.listings}</Text>
            <Text style={styles.quickStatLabel}>listings</Text>
          </View>
          <View style={styles.quickStatDivider} />
          <View style={styles.quickStat}>
            <Text style={styles.quickStatNumber}>{stats.offers}</Text>
            <Text style={styles.quickStatLabel}>offers</Text>
          </View>
          <View style={styles.quickStatDivider} />
          <View style={styles.quickStat}>
            <Text style={styles.quickStatNumber}>{stats.matches}</Text>
            <Text style={styles.quickStatLabel}>matches</Text>
          </View>
        </View>

        <View style={styles.actionsGrid}>
          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate('SelectListingTypeScreen')}>
            <View style={[styles.actionIcon, { backgroundColor: BRAND }]}>
              <Ionicons name="add-outline" size={22} color={T.white} />
            </View>
            <Text style={styles.actionLabel}>create</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate('MyListings')}>
            <View style={[styles.actionIcon, { backgroundColor: T.yellowSoft }]}>
              <Ionicons name="list-outline" size={22} color={BRAND} />
            </View>
            <Text style={styles.actionLabel}>listings</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate('MyOffers')}>
            <View style={[styles.actionIcon, { backgroundColor: T.yellowSoft }]}>
              <Ionicons name="git-pull-request-outline" size={22} color={T.ink} />
            </View>
            <Text style={styles.actionLabel}>offers</Text>
          </TouchableOpacity>
        </View>

        {!!(profile?.university || profile?.fieldOfStudy) && (
          <Section icon="school-outline" title="Education">
            <Text style={styles.sectionText}>
              {profile?.university}{profile?.university && profile?.fieldOfStudy ? ' - ' : ''}
              {profile?.fieldOfStudy}
            </Text>
          </Section>
        )}

        {!!profile?.bio && (
          <Section icon="person-outline" title="About">
            <Text style={styles.sectionText}>{profile.bio}</Text>
          </Section>
        )}

        {!!profile?.skills?.length && (
          <Section icon="construct-outline" title="Skills & Expertise">
            <View style={styles.pillWrap}>
              {profile.skills.map((s, i) => (
                <View key={i} style={styles.pill}>
                  <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.pillText}>{s.name || s}</Text>
                </View>
              ))}
            </View>
          </Section>
        )}

        <Section icon="briefcase-outline" title="Availability & Earning">
          <Row label="Starting Rate:" value={`${profile?.rateCurrency || 'PKR'} ${profile?.startingRate || 0}${profile?.startingRate ? '/hr' : ''}`} />
          <Row label="Work Mode:" value={
            profile?.workMode === 'both' ? 'Remote / On-site' :
            profile?.workMode === 'on-site' ? 'On-site' : 'Remote'
          } />
          <Row label="Weekly Availability:" value={profile?.availabilityPerWeek || 'Not set'} />
        </Section>

        <TouchableOpacity
          style={styles.updateButton}
          onPress={() => navigation.navigate('ProfileSetup', { step: 1, editing: true })}
          activeOpacity={0.85}
        >
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.updateButtonText}>update profile</Text>
        </TouchableOpacity>
        <View style={styles.accountFooter}>{logoutAction}</View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ icon, title, children }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Ionicons name={icon} size={16} color={BRAND_DARK} />
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

function Row({ label, value }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({

  container: { flex: 1, backgroundColor: T.paper },
  loading: { marginTop: 16 },
  content: { flexGrow: 1, padding: 16, alignItems: 'center' },
  accountFooter: { width: '100%', marginTop: 'auto', paddingTop: 16 },
  logoutRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12, minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: T.line, backgroundColor: T.card },
  logoutText: { flex: 1, color: T.danger, fontFamily: F.bodyBold, fontSize: 14 },
  emptyWrap: { width: '100%', alignItems: 'center', borderRadius: 18, borderWidth: 1, borderColor: T.line, backgroundColor: T.card, padding: 20 },
  emptyIconCircle: {
    width: 64, height: 64, borderRadius: 20, backgroundColor: T.yellowSoft,
    justifyContent: 'center', alignItems: 'center', marginBottom: 12,
  },
  emptyTitle: { fontSize: 20, fontFamily: F.heading, color: INK, textAlign: 'center' },
  emptySubtitle: { fontSize: 14, fontFamily: F.body, color: MUTED, textAlign: 'center', marginTop: 8, marginBottom: 24, lineHeight: 20 },
  emptyButton: { backgroundColor: BRAND, borderRadius: 14, paddingVertical: 15, paddingHorizontal: 28 },
  emptyButtonText: { color: T.ink, fontFamily: F.bodyBold, fontSize: 15 },
  profileCard: { flexDirection: 'row', alignItems: 'center', gap: 14, width: '100%', backgroundColor: T.yellowSoft, borderRadius: 18, padding: 16, marginBottom: 12 },
  identity: { flex: 1 },
  avatarWrap: { flexShrink: 0 },
  avatar: { width: 64, height: 64, borderRadius: 32, justifyContent: 'center', alignItems: 'center' },
  avatarText: { fontSize: 26, fontFamily: F.heading, color: T.ink },
  name: { fontSize: 22, fontFamily: F.heading, color: INK },
  headline: { fontSize: 14, fontFamily: F.body, color: MUTED, marginTop: 4 },
  quickStatsRow: {
    flexDirection: 'row', width: '100%', backgroundColor: T.card, borderRadius: 16,
    borderWidth: 1, borderColor: T.line, paddingVertical: 14, marginBottom: 14, justifyContent: 'space-around',
  },
  quickStat: { alignItems: 'center' },
  quickStatNumber: { fontSize: 18, fontFamily: F.heading, color: INK },
  quickStatLabel: { fontSize: 11, fontFamily: F.body, color: MUTED, marginTop: 2 },
  quickStatDivider: { width: 1, backgroundColor: T.yellowSoft },
  actionsGrid: { flexDirection: 'row', gap: 10, width: '100%', marginBottom: 14 },
  actionCard: {
    flex: 1, backgroundColor: T.card, borderRadius: 14, paddingVertical: 14,
    alignItems: 'center', borderWidth: 1, borderColor: T.line,
  },
  actionIcon: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center' },
  actionLabel: { fontSize: 11, color: INK, marginTop: 6, fontFamily: F.bodySemi },
  section: {
    width: '100%', backgroundColor: T.card, borderRadius: 16,
    borderWidth: 1, borderColor: T.line, padding: 16, marginBottom: 14,
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  sectionTitle: { fontSize: 15, fontFamily: F.bodyBold, color: INK },
  sectionText: { fontSize: 13, fontFamily: F.body, color: T.textMuted, lineHeight: 20 },
  pillWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { backgroundColor: T.sand, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
  pillText: { fontSize: 12, fontFamily: F.bodySemi, color: INK },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  rowLabel: { fontSize: 13, fontFamily: F.body, color: MUTED },
  rowValue: { fontSize: 13, fontFamily: F.bodyBold, color: INK },
  updateButton: {
    width: '100%', backgroundColor: BRAND, borderRadius: 14, paddingVertical: 15,
    alignItems: 'center', marginTop: 6,
  },
  updateButtonText: { color: T.ink, fontFamily: F.bodyBold, fontSize: 15 },
});