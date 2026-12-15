// screens/ListingDetailScreen.js
import LoadingRing from "../../ui/LoadingRing";
import React, { useState, useContext, useRef, useCallback, useEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  Alert, Linking, Modal, TextInput, KeyboardAvoidingView, Platform,
  StatusBar, RefreshControl, Dimensions,
} from 'react-native';
import RemoteImage from "../../ui/RemoteImage";
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { getListingById, startInquiry, getInquiryForListing, getMyMatches } from '../../api/api';
import { timeAgo } from '../../utils/time';
import { AuthContext } from '../../context/AuthContext';
import { useGuestGate } from '../../guest/GuestGate';
import { goToAuth } from '../../utils/goToAuth';
import useMyProfessionalProfile from '../../hooks/useMyProfessionalProfile';

import { color as T, font as F, MAX_FONT_SCALE } from "../../theme/tokens";
import ScreenHeader, { HeaderIconButton } from "../../ui/ScreenHeader";
import { plainError } from "../../utils/plainError";
const { width } = Dimensions.get('window');
const HERO_WIDTH = width - 40; // matches the ScrollView's 20px content padding on each side

const BRAND = T.yellow;
const INK = T.ink;
const MUTED = T.textMuted;
const BORDER = T.line;

// last loaded details per listing id (+ viewer), so reopening a listing is instant
const LISTING_CACHE = {};

export default function ListingDetailScreen({ route, navigation }) {
  const { getCurrentUserId, isGuest, setIsGuest } = useContext(AuthContext);
  const { requireAccount } = useGuestGate();
  const { photoUrl: myPhoto } = useMyProfessionalProfile();
  const insets = useSafeAreaInsets();
  const { id } = route.params || {};
  const cacheKey = `${id}:${getCurrentUserId?.() || 'anon'}`;
  const cached = id ? LISTING_CACHE[cacheKey] : null;

  const [listing, setListing] = useState(cached?.listing || null);
  const [loading, setLoading] = useState(!cached);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [existingInquiryThread, setExistingInquiryThread] = useState(cached?.thread || null);
  const [hasActiveMatch, setHasActiveMatch] = useState(cached?.hasActiveMatch || false);
  const [activeAttachmentIndex, setActiveAttachmentIndex] = useState(0);

  const [modalVisible, setModalVisible] = useState(false);
  const [inquiryText, setInquiryText] = useState('');
  const [submittingInquiry, setSubmittingInquiry] = useState(false);

  const isFetching = useRef(false);
  const isMounted = useRef(true);

  useEffect(() => {
    isMounted.current = true;
    return () => { isMounted.current = false; };
  }, []);

  const fetchListing = useCallback(async () => {
    if (!id) { setLoading(false); setRefreshing(false); return; }
    if (isFetching.current) { setRefreshing(false); return; }
    isFetching.current = true;

    try {
      setError(null);

      const data = await getListingById(id);
      if (!isMounted.current) return;
      setListing(data);

      let thread = null;
      let activeMatch = false;
      const currentUserId = getCurrentUserId();
      const ownerId = data?.ownerId?._id || data?.ownerId;
      if (data && currentUserId && ownerId !== currentUserId && data.status === 'open') {
        try {
          thread = await getInquiryForListing(id, currentUserId);
        } catch { thread = null; }

        try {
          const matches = await getMyMatches(currentUserId);
          activeMatch = !!matches.data?.some(
            (m) => m.listingId?._id === id && m.status === 'active'
          );
        } catch { activeMatch = false; }

        if (isMounted.current) {
          setExistingInquiryThread(thread);
          setHasActiveMatch(activeMatch);
        }
      }

      LISTING_CACHE[`${id}:${currentUserId || 'anon'}`] = { listing: data, thread, hasActiveMatch: activeMatch };
    } catch (err) {
      if (isMounted.current) setError(err.message || 'Failed to load listing details');
    } finally {
      isFetching.current = false;
      if (isMounted.current) { setLoading(false); setRefreshing(false); }
    }
  }, [id, getCurrentUserId]);

  // cached details show instantly; refresh quietly every time the screen is shown
  useFocusEffect(
    useCallback(() => {
      fetchListing();
    }, [fetchListing])
  );

  const onRefresh = useCallback(() => {
    if (isFetching.current) return;
    setRefreshing(true);
    fetchListing();
  }, [fetchListing]);

  const goBack = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate('DashboardMain');
  }, [navigation]);

  const goLogin = useCallback(() => goToAuth(setIsGuest), [setIsGuest]);

  const handleOpenLink = async (url) => {
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) await Linking.openURL(url);
      else Alert.alert('Error', "Don't know how to open this URL");
    } catch (err) { console.error(err); }
  };

  const handleSendInquiry = async () => {
    if (!inquiryText.trim()) { Alert.alert('Error', 'Please enter your question'); return; }
    const currentUserId = getCurrentUserId();
    if (!currentUserId || isGuest) {
      requireAccount();
      return;
    }
    setSubmittingInquiry(true);
    try {
      const result = await startInquiry(listing._id, currentUserId, inquiryText.trim());
      setModalVisible(false);
      setInquiryText('');
      navigation.navigate('InquiryChat', {
        threadId: result.thread._id,
        listingTitle: listing.title,
        otherParticipantId: listing.ownerId?._id || listing.ownerId,
        listingId: listing._id,
      });
    } catch (err) {
      Alert.alert('Error', plainError(err, "Failed to send inquiry."));
    } finally { setSubmittingInquiry(false); }
  };

  const getOwnerData = () => {
    const currentUserId = getCurrentUserId();
    const listingOwnerId = listing?.ownerId?._id || listing?.ownerId;

    if (currentUserId && listingOwnerId === currentUserId) {
      return { name: 'You', profileImage: myPhoto, ownerId: listingOwnerId };
    }

    const owner = listing?.ownerId || {};
    return {
      name: owner.name || owner.fullName || owner.username || 'Anonymous',
      profileImage: owner.profileImage || null,
      ownerId: owner._id || listing?.ownerId,
    };
  };

  // full-screen spinner only on the very first load (nothing cached yet)
  if (loading && !listing) {
    return (
      <SafeAreaView style={styles.centerContainer} edges={['top', 'bottom']}>
        <StatusBar barStyle="dark-content" backgroundColor={T.paper} />
        <LoadingRing size="large" />
        <Text style={styles.loadingText}>loading...</Text>
      </SafeAreaView>
    );
  }

  if (error || !listing) {
    return (
      <SafeAreaView style={styles.centerContainer} edges={['top', 'bottom']}>
        <StatusBar barStyle="dark-content" backgroundColor={T.paper} />
        <TouchableOpacity style={[styles.errorBack, { top: insets.top + 12 }]} onPress={goBack} hitSlop={10}>
          <Ionicons name="arrow-back" size={22} color={INK} />
        </TouchableOpacity>
        <Ionicons name="alert-circle" size={56} color={T.danger} />
        <Text style={styles.errorText}>{error || 'Listing not found'}</Text>
        <TouchableOpacity style={styles.retryButton} onPress={() => { setLoading(true); fetchListing(); }}>
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.retryButtonText}>try again</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const isBarter = listing.type === 'barter';
  const isJob = listing.type === 'job';
  const isPaid = listing.type === 'paid';
  const ownerData = getOwnerData();
  const currentUserId = getCurrentUserId();
  const isOwner = (listing.ownerId?._id || listing.ownerId) === currentUserId;

  const typeLabel = isBarter ? 'Exchange' : isJob ? 'Hire' : 'Paid';
  const typeIcon = isBarter ? 'swap-horizontal' : isJob ? 'briefcase' : 'cash';

  const roadmapSteps = (listing.syllabus || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor={T.paper} />

      <ScreenHeader title="details" onBack={goBack} right={<HeaderIconButton icon="notifications-outline" label="notifications" onPress={() => navigation.navigate('NotificationSkillshare')} />} />

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: 40 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={BRAND} colors={[BRAND]} />}
      >
        {/* ============= PAID LAYOUT ============= */}
        {isPaid ? (
          <>
            <View style={styles.paidTopRow}>
              <View style={styles.pill}>
                <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.pillText}>paid</Text>
              </View>
              <View style={styles.statusInlineRow}>
                <View style={[styles.statusDot, listing.status === 'open' && styles.statusDotOpen]} />
                <Text style={styles.statusInlineText}>Status: {listing.status === 'open' ? 'Active' : 'Closed'}</Text>
              </View>
            </View>

            <Text style={styles.title}>{listing.title}</Text>

            <View style={styles.ownerRow}>
              {ownerData.profileImage ? (
                <RemoteImage source={{ uri: ownerData.profileImage }} style={styles.ownerAvatar} size="avatar" />
              ) : (
                <View style={[styles.ownerAvatar, styles.ownerAvatarFallback]}>
                  <Ionicons name="person" size={16} color={T.textFaint} />
                </View>
              )}
              <View>
                <Text style={styles.ownerName}>{ownerData.name}</Text>
                <Text style={styles.ownerMeta}>Posted {timeAgo(listing.createdAt)}</Text>
              </View>
            </View>

            {listing.attachments?.length > 0 && (
              <View style={styles.heroWrap}>
                <ScrollView
                  horizontal
                  pagingEnabled
                  showsHorizontalScrollIndicator={false}
                  onMomentumScrollEnd={(e) => {
                    const idx = Math.round(e.nativeEvent.contentOffset.x / HERO_WIDTH);
                    setActiveAttachmentIndex(idx);
                  }}
                >
                  {listing.attachments.map((att, i) => (
                    <View key={att.url || String(i)} style={styles.heroImageWrap}>
                      {att.type === 'video' ? (
                        <View style={[styles.heroImage, styles.attachmentVideoFallback]}>
                          <Ionicons name="play-circle" size={44} color={T.white} />
                        </View>
                      ) : (
                        <RemoteImage source={{ uri: att.url }} style={styles.heroImage} size="banner" />
                      )}
                      <View style={styles.heroBadge}>
                        <Ionicons name="pricetag" size={11} color={T.white} />
                        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.heroBadgeText}>paid</Text>
                      </View>
                    </View>
                  ))}
                </ScrollView>

                {listing.attachments.length > 1 && (
                  <View style={styles.heroDotsRow}>
                    {listing.attachments.map((_, i) => (
                      <View
                        key={i}
                        style={[styles.heroDot, i === activeAttachmentIndex && styles.heroDotActive]}
                      />
                    ))}
                  </View>
                )}
              </View>
            )}

            <Section title="Description">
              <Text style={styles.bodyText}>{listing.description}</Text>
            </Section>

            {roadmapSteps.length > 0 && (
              <Section title="Roadmap">
                {roadmapSteps.map((step, i) => (
                  <View key={i} style={styles.roadmapRow}>
                    <View style={[styles.roadmapDot, i === 0 && styles.roadmapDotActive]} />
                    <Text style={styles.roadmapText}>{step}</Text>
                  </View>
                ))}
              </Section>
            )}

            <View style={styles.priceCard}>
              <Text style={styles.priceValue}>Rs. {listing.price?.toLocaleString?.() ?? listing.price ?? 0}</Text>
              <View style={styles.deliveryRow}>
                <Ionicons name="time-outline" size={13} color={MUTED} />
                <Text style={styles.deliveryText}>{listing.duration} delivery</Text>
              </View>

              {isOwner ? (
                <TouchableOpacity
                  style={styles.ctaBtn}
                  onPress={() => navigation.navigate('ManageOffers', { id: listing._id, type: listing.type })}
                >
                  <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.ctaBtnText}>manage requests</Text>
                </TouchableOpacity>
              ) : !currentUserId || isGuest ? (
                <TouchableOpacity style={styles.ctaBtn} onPress={goLogin}>
                  <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.ctaBtnText}>login to request</Text>
                </TouchableOpacity>
              ) : listing.status !== 'open' ? (
                <View style={styles.closedPill}><Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.closedPillText}>listing closed</Text></View>
              ) : hasActiveMatch ? (
                <TouchableOpacity style={styles.ctaBtn} onPress={() => navigation.navigate('MatchChat', { listingId: listing._id })}>
                  <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.ctaBtnText}>chat now</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity style={styles.ctaBtn} onPress={() => navigation.navigate('CreateOffer', { listing })}>
                  <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.ctaBtnText}>request service</Text>
                </TouchableOpacity>
              )}
            </View>

            <Section title="Skill Offered">
              <SkillRow icon="apps-outline" label="Skill" value={listing.skillOffered?.skillName} />
              <SkillRow icon="briefcase-outline" label="Experience" value={`${listing.skillOffered?.yearsOfExperience || 0}+ Years`} />
              <SkillRow icon="star-outline" label="Level" value={capitalize(listing.skillOffered?.proficiencyLevel)} />
              {listing.skillOffered?.portfolioLinks?.[0] && (
                <SkillRow
                  icon="link-outline"
                  label="Portfolio"
                  value="View Projects"
                  valueStyle={styles.linkValue}
                  onPress={() => handleOpenLink(listing.skillOffered.portfolioLinks[0])}
                  last
                />
              )}
            </Section>

            {!isOwner && currentUserId && !isGuest && listing.status === 'open' && !hasActiveMatch && (
              <TouchableOpacity
                style={styles.askRow}
                onPress={() => existingInquiryThread
                  ? navigation.navigate('InquiryChat', {
                      threadId: existingInquiryThread._id,
                      listingTitle: listing.title,
                      otherParticipantId: ownerData.ownerId,
                      listingId: listing._id,
                    })
                  : setModalVisible(true)
                }
              >
                <Ionicons name="help-circle-outline" size={18} color={INK} />
                <Text style={styles.askRowText}>{existingInquiryThread ? 'Continue Chat' : 'Ask a Question'}</Text>
              </TouchableOpacity>
            )}
          </>
        ) : (
          /* ============= BARTER / HIRE LAYOUT ============= */
          <>
            <View style={styles.mainCard}>
              <View style={styles.pill}>
                <Ionicons name={typeIcon} size={12} color={INK} style={{ marginRight: 4 }} />
                <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.pillText}>{typeLabel}</Text>
              </View>

              <Text style={styles.title}>{listing.title}</Text>

              <View style={styles.ownerRow}>
                {ownerData.profileImage ? (
                  <RemoteImage source={{ uri: ownerData.profileImage }} style={styles.ownerAvatar} size="avatar" />
                ) : (
                  <View style={[styles.ownerAvatar, styles.ownerAvatarFallback]}>
                    <Ionicons name="person" size={16} color={T.textFaint} />
                  </View>
                )}
                <View>
                  <Text style={styles.ownerName}>{ownerData.name}</Text>
                  <Text style={styles.ownerMeta}>Posted {timeAgo(listing.createdAt)}</Text>
                </View>
              </View>

              <View style={styles.divider} />
              <Text style={styles.bodyText}>{listing.description}</Text>
            </View>

            <Section title="Skill Offered">
              <SkillRow icon="apps-outline" label="Skill" value={listing.skillOffered?.skillName} />
              <SkillRow icon="briefcase-outline" label="Experience" value={`${listing.skillOffered?.yearsOfExperience || 0} years`} />
              <SkillRow icon="star-outline" label="Level" value={capitalize(listing.skillOffered?.proficiencyLevel)} />
              {listing.skillOffered?.portfolioLinks?.[0] && (
                <SkillRow
                  icon="link-outline"
                  label="Portfolio"
                  value="LinkedIn"
                  valueStyle={styles.linkValue}
                  onPress={() => handleOpenLink(listing.skillOffered.portfolioLinks[0])}
                  last
                />
              )}
            </Section>

            {isJob && (
              <Section title="Compensation">
                <SkillRow icon="cash-outline" label="Budget" value={`$${listing.budget}`} />
                <SkillRow
                  icon="people-outline"
                  label="Positions"
                  value={`${listing.positionsFilled || 0}/${listing.positionsAvailable || 1}`}
                  last
                />
              </Section>
            )}

            <Text style={styles.sectionLabelSmall}>pricing</Text>
            <View style={styles.mainCard}>
              <View style={styles.sectionHeaderRow}>
                <Ionicons name={isBarter ? 'swap-horizontal-outline' : 'briefcase-outline'} size={16} color={BRAND} />
                <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.sectionHeaderText}>
                  {isBarter ? 'Exchange Service' : 'Hire Position'}
                </Text>
              </View>

              {isBarter && !!listing.skillWanted?.skillName && (
                <View style={styles.wantedBox}>
                  <Text style={styles.wantedLabel}>in return</Text>
                  <Text style={styles.wantedValue}>{listing.skillWanted.skillName}</Text>
                </View>
              )}

              {isOwner ? (
                <TouchableOpacity
                  style={styles.ctaBtn}
                  onPress={() => navigation.navigate('ManageOffers', { id: listing._id, type: listing.type })}
                >
                  <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.ctaBtnText}>{isBarter ? 'Manage Offers' : 'Manage Applications'}</Text>
                </TouchableOpacity>
              ) : !currentUserId || isGuest ? (
                <TouchableOpacity style={styles.ctaBtn} onPress={goLogin}>
                  <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.ctaBtnText}>login to continue</Text>
                  <Ionicons name="arrow-forward" size={16} color={INK} />
                </TouchableOpacity>
              ) : listing.status !== 'open' ? (
                <View style={styles.closedPill}><Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.closedPillText}>listing closed</Text></View>
              ) : hasActiveMatch ? (
                <TouchableOpacity style={styles.ctaBtn} onPress={() => navigation.navigate('MatchChat', { listingId: listing._id })}>
                  <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.ctaBtnText}>chat now</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity style={styles.ctaBtn} onPress={() => navigation.navigate('CreateOffer', { listing })}>
                  <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.ctaBtnText}>{isBarter ? 'Propose Exchange' : 'Apply Now'}</Text>
                  <Ionicons name="arrow-forward" size={16} color={INK} />
                </TouchableOpacity>
              )}

              <Text style={styles.ctaFootnote}>
                {isBarter ? 'Proposing is free. You will discuss details in chat.' : 'Applying is free. You will discuss details in chat.'}
              </Text>

              {!isOwner && currentUserId && !isGuest && listing.status === 'open' && !hasActiveMatch && (
                <TouchableOpacity
                  style={styles.askRow}
                  onPress={() => existingInquiryThread
                    ? navigation.navigate('InquiryChat', {
                        threadId: existingInquiryThread._id,
                        listingTitle: listing.title,
                        otherParticipantId: ownerData.ownerId,
                        listingId: listing._id,
                      })
                    : setModalVisible(true)
                  }
                >
                  <Ionicons name="help-circle-outline" size={18} color={INK} />
                  <Text style={styles.askRowText}>{existingInquiryThread ? 'Continue Chat' : 'Ask a Question'}</Text>
                </TouchableOpacity>
              )}
            </View>
          </>
        )}
      </ScrollView>

      <Modal visible={modalVisible} transparent animationType="slide" onRequestClose={() => setModalVisible(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setModalVisible(false)} />
          <View style={[styles.modalContent, { paddingBottom: 24 + insets.bottom }]}>
            <View style={styles.modalHandle} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>ask question</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Ionicons name="close" size={24} color={MUTED} />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalSubtitle}>Ask the owner about this listing</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="What would you like to ask?"
              placeholderTextColor={MUTED}
              value={inquiryText}
              onChangeText={setInquiryText}
              multiline
              autoFocus
              numberOfLines={4}
            />
            <TouchableOpacity
              style={[styles.modalSendBtn, (!inquiryText.trim() || submittingInquiry) && { opacity: 0.5 }]}
              onPress={handleSendInquiry}
              disabled={!inquiryText.trim() || submittingInquiry}
            >
              {submittingInquiry ? <LoadingRing color={INK} /> : <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.modalSendBtnText}>send</Text>}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

function Section({ title, children }) {
  return (
    <View style={styles.mainCard}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function SkillRow({ icon, label, value, valueStyle, onPress, last }) {
  const Wrapper = onPress ? TouchableOpacity : View;
  return (
    <Wrapper onPress={onPress} style={[styles.skillRow, !last && styles.skillRowBorder]}>
      <View style={styles.skillRowLeft}>
        <Ionicons name={icon} size={15} color={MUTED} />
        <Text style={styles.skillRowLabel}>{label}</Text>
      </View>
      <Text style={[styles.skillRowValue, valueStyle]}>{value || '-'}</Text>
    </Wrapper>
  );
}

function capitalize(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: T.paper },
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: T.paper },
  loadingText: { marginTop: 12, fontSize: 15, fontFamily: F.body, color: MUTED },
  errorText: { fontSize: 15, fontFamily: F.body, color: T.danger, textAlign: 'center', marginVertical: 14 },
  retryButton: { backgroundColor: BRAND, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 14 },
  retryButtonText: { color: INK, fontFamily: F.bodyBold, fontSize: 14 },
  errorBack: { position: 'absolute', top: 12, left: 20, padding: 4 },

  topHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 8, paddingBottom: 10,
    backgroundColor: T.card, borderBottomWidth: 1, borderBottomColor: T.line,
  },
  topHeaderTitle: { fontSize: 18, fontFamily: F.heading, color: BRAND },

  content: { padding: 20, paddingBottom: 40 },

  pill: {
    flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start',
    backgroundColor: T.yellowSoft, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 12, marginBottom: 10,
  },
  pillText: { fontSize: 12, fontFamily: F.bodyBold, color: T.ink },

  paidTopRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  statusInlineRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: T.sand },
  statusDotOpen: { backgroundColor: T.success },
  statusInlineText: { fontSize: 12, color: MUTED, fontFamily: F.bodySemi },

  title: { fontSize: 22, fontFamily: F.heading, color: INK, lineHeight: 28, marginBottom: 10 },

  ownerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  ownerAvatar: { width: 34, height: 34, borderRadius: 17 },
  ownerAvatarFallback: { backgroundColor: T.sand, justifyContent: 'center', alignItems: 'center' },
  ownerName: { fontSize: 14, fontFamily: F.bodyBold, color: INK },
  ownerMeta: { fontSize: 11, fontFamily: F.body, color: MUTED, marginTop: 1 },

  heroWrap: { marginBottom: 16 },
  heroImageWrap: {
    width: HERO_WIDTH,
    height: 220,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: T.sand,
  },
  heroImage: { width: '100%', height: '100%' },
  attachmentVideoFallback: { justifyContent: 'center', alignItems: 'center', backgroundColor: T.ink },
  heroBadge: {
    position: 'absolute', top: 12, left: 12, flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: 'rgba(26,26,26,0.85)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12,
  },
  heroBadgeText: { fontSize: 11, fontFamily: F.bodyBold, color: T.white },
  heroDotsRow: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 10 },
  heroDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: T.sand },
  heroDotActive: { backgroundColor: BRAND, width: 16 },

  mainCard: {
    backgroundColor: T.card, borderRadius: 16, borderWidth: 1, borderColor: BORDER,
    padding: 16, marginBottom: 14,
  },
  divider: { height: 1, backgroundColor: T.sand, marginVertical: 12 },
  bodyText: { fontSize: 14, fontFamily: F.body, color: T.textMuted, lineHeight: 21 },

  sectionTitle: { fontSize: 16, fontFamily: F.bodyBold, color: INK, marginBottom: 12 },
  sectionLabelSmall: { fontSize: 11, fontFamily: F.bodyBold, color: MUTED, letterSpacing: 0.6, marginBottom: 8, marginLeft: 2 },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
  sectionHeaderText: { fontSize: 15, fontFamily: F.bodyBold, color: INK },

  skillRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10 },
  skillRowBorder: { borderBottomWidth: 1, borderBottomColor: T.line },
  skillRowLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  skillRowLabel: { fontSize: 13, color: MUTED, fontFamily: F.bodySemi },
  skillRowValue: { fontSize: 13, color: INK, fontFamily: F.bodyBold },
  linkValue: { color: BRAND, textDecorationLine: 'underline' },

  roadmapRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 12 },
  roadmapDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: T.sand, marginTop: 5 },
  roadmapDotActive: { backgroundColor: BRAND },
  roadmapText: { flex: 1, fontSize: 13, fontFamily: F.body, color: T.textMuted, lineHeight: 19 },

  priceCard: { backgroundColor: T.card, borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 18, marginBottom: 14, alignItems: 'center' },
  priceValue: { fontSize: 28, fontFamily: F.heading, color: INK },
  deliveryRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4, marginBottom: 14 },
  deliveryText: { fontSize: 12, color: MUTED, fontFamily: F.bodySemi },

  ctaBtn: {
    backgroundColor: BRAND, borderRadius: 14, paddingVertical: 14, paddingHorizontal: 24,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, alignSelf: 'stretch',
  },
  ctaBtnText: { fontSize: 15, fontFamily: F.bodyBold, color: INK },
  ctaFootnote: { fontSize: 11, fontFamily: F.body, color: MUTED, textAlign: 'center', marginTop: 10 },

  closedPill: { backgroundColor: T.sand, borderRadius: 14, paddingVertical: 14, alignItems: 'center', alignSelf: 'stretch' },
  closedPillText: { fontSize: 14, fontFamily: F.bodyBold, color: T.textFaint },

  wantedBox: { backgroundColor: T.sand, borderRadius: 12, padding: 12, marginBottom: 14 },
  wantedLabel: { fontSize: 10, fontFamily: F.bodyBold, color: MUTED, letterSpacing: 0.6, marginBottom: 4 },
  wantedValue: { fontSize: 14, fontFamily: F.bodyBold, color: INK },

  askRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 12, paddingVertical: 6 },
  askRowText: { fontSize: 13, fontFamily: F.bodyBold, color: INK },

  modalOverlay: { flex: 1, backgroundColor: T.overlay, justifyContent: 'flex-end' },
  modalContent: { backgroundColor: T.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24 },
  modalHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: T.sand, alignSelf: 'center', marginBottom: 16 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontSize: 19, fontFamily: F.heading, color: INK },
  modalSubtitle: { fontSize: 13, fontFamily: F.body, color: MUTED, marginTop: 4, marginBottom: 14 },
  modalInput: {
    backgroundColor: T.sand, borderRadius: 12, borderWidth: 1, borderColor: T.line,
    padding: 14, fontSize: 15, fontFamily: F.body, minHeight: 100, textAlignVertical: 'top', color: INK, marginBottom: 16,
  },
  modalSendBtn: { backgroundColor: BRAND, borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  modalSendBtnText: { color: INK, fontFamily: F.bodyBold, fontSize: 15 },
});