// app/src/screens/ExchangeScreen.js
import LoadingRing from "../ui/LoadingRing";
import React, { useState, useEffect, useMemo, useContext, useRef } from 'react';
import { useOpenFromParams } from '../engagement/hooks/useOpenFromParams';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  RefreshControl,
  Alert,
  Modal,
  Linking,
  Animated,
  Dimensions,
  Platform,
  AppState,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FontAwesome5, Ionicons } from '@expo/vector-icons';
import { AuthContext } from '../context/AuthContext';
import { useGuestGate } from '../guest/GuestGate';
import api, { publicAPI } from "../api/api";
import { WebView } from 'react-native-webview';
import { LinearGradient } from "../ui/FlatGradient"; // flat fills, no gradients (design system)
import { engagementBus, ENGAGEMENT_EVENTS } from '../engagement/engagementBus';

import { color as T, font as F, MAX_FONT_SCALE } from "../theme/tokens";
import { ScreenHeader, HeaderIconButton, Input, Chip, EmptyState, Skeleton } from "../ui";
import { copyToClipboard } from '../utils/clipboard';
// feat/admissions (flag admissionsV1, off by default): an "admissions" tab, bookmarks with deadline reminders on
// scholarship programmes and admission calls, and "saved deadlines". Flag off: this screen is exactly as before.
import AdmissionsList from '../admissions/AdmissionsList';
import * as Admissions from '../admissions/admissionsApi';

// empty date fields are hidden, never shown as a placeholder
const isBlank = (v) => v === null || v === undefined || v === '';
const { width, height } = Dimensions.get('window');

// ─── DATE FORMATTER ───────────────────────────────────────────────────
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const formatDate = (value) => {
  const input = String(value ?? '').trim();
  if (!input) return '';

  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(input);
  if (iso) {
    const [, year, month, day] = iso;
    const date = new Date(`${year}-${month}-${day}T00:00:00Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso[0].slice(0, 10)) {
      return '';
    }
    return `${Number(day)} ${MONTHS_SHORT[Number(month) - 1]} ${year}`;
  }

  let date;
  if (/^\d+(?:\.\d+)?$/.test(input)) {
    const number = Number(input);
    if (/^(19|20|21)\d{2}$/.test(input)) return input;
    if (number >= 1e12 && number < 1e13) {
      date = new Date(number);
    } else if (number >= 1e9 && number < 1e10) {
      date = new Date(number * 1000);
    } else if (number >= 1 && number <= 2958465) {
      date = new Date(Date.UTC(1899, 11, 30) + Math.floor(number) * 86400000);
    }
  } else if (/[a-z]/i.test(input)) {
    return input;
  } else {
    date = new Date(input);
    if (Number.isNaN(date.getTime())) return '';
    return `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()}`;
  }

  if (!date || Number.isNaN(date.getTime())) return '';
  return `${date.getUTCDate()} ${MONTHS_SHORT[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
};

const getApplicationDates = (program) => [
  { label: 'application opens', value: formatDate(program?.appStart) },
  { label: 'application deadline', value: formatDate(program?.deadline), deadline: true },
  {
    label: 'scholarship deadline',
    value: program?.scholarship?.active === false ? '' : formatDate(program?.scholarship?.deadline),
    deadline: true,
  },
].filter(({ value }) => value);

const ExchangeScreen = ({ navigation }) => {
  const { token, isGuest, logout, user } = useContext(AuthContext);
  const { requireAccount } = useGuestGate();

  const [programs, setPrograms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedDegree, setSelectedDegree] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState(null);

  // feat/admissions: the flag, the tab, and what's saved (programme ids / admission ids)
  const [admissionsOn, setAdmissionsOn] = useState(false);
  const [tab, setTab] = useState('scholarships');
  const [savedPrograms, setSavedPrograms] = useState(() => new Set());
  const [savedAdmissions, setSavedAdmissions] = useState(() => new Set());

  // Details Modal State
  const [detailsVisible, setDetailsVisible] = useState(false);
  const [selectedProgram, setSelectedProgram] = useState(null);

  // WebView Modal State
  const [webViewVisible, setWebViewVisible] = useState(false);
  const [webViewUrl, setWebViewUrl] = useState('');
  const [webViewLoading, setWebViewLoading] = useState(true);
  const [webViewProgress, setWebViewProgress] = useState(0);

  // Animation values
  const webViewFade = useRef(new Animated.Value(0)).current;
  const webViewSlide = useRef(new Animated.Value(height)).current;
  const progressWidth = useRef(new Animated.Value(0)).current;

  const degrees = ['All', 'Bachelors', 'Masters', 'PhD', 'Exchange'];

  const getDegreeStyle = (degree) => {
    switch (degree) {
      case 'Masters': return { color: T.ink, bg: T.yellowSoft };
      case 'PhD': return { color: T.yellow, bg: T.ink };
      default: return { color: T.ink, bg: T.sand };
    }
  };

  // WebView animation - full screen
  useEffect(() => {
    if (webViewVisible) {
      Animated.parallel([
        Animated.timing(webViewFade, { toValue: 1, duration: 300, useNativeDriver: true }),
        Animated.spring(webViewSlide, { toValue: 0, tension: 70, friction: 12, useNativeDriver: true })
      ]).start();
    } else {
      Animated.timing(webViewFade, { toValue: 0, duration: 250, useNativeDriver: true }).start();
      Animated.timing(webViewSlide, { toValue: height, duration: 300, useNativeDriver: true }).start();
    }
  }, [webViewVisible]);

  // Progress bar animation
  useEffect(() => {
    if (webViewLoading) {
      Animated.timing(progressWidth, {
        toValue: webViewProgress / 100,
        duration: 200,
        useNativeDriver: false,
      }).start();
    }
  }, [webViewProgress]);

  // App foreground refresh — flips the Home Scholarships card if points were awarded elsewhere
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && !isGuest) {
        engagementBus.emit(ENGAGEMENT_EVENTS.PROFILE_REFRESH);
      }
    });
    return () => sub.remove();
  }, [isGuest]);

  // guest: the shared "sign up to continue" sheet
  const showGuestAlert = () => {
    requireAccount();
  };

  const fetchPrograms = async () => {
    try {
      setError(null);
      const response = await publicAPI.getExchangePrograms();
      const programsData = Array.isArray(response) ? response : [];
      const activePrograms = programsData.filter(p => p.active !== false);
      setPrograms(activePrograms);
      if (activePrograms.length === 0) {
        console.log('No active programs found');
      }
    } catch (err) {
      console.error('Error fetching programs:', err);
      if (err.response?.status === 401 && !isGuest) {
        Alert.alert("Session Expired", "Please login again to continue.");
        logout();
      } else if (err.response?.status === 404) {
        setError('Programs endpoint not found. Please try again later.');
        setPrograms([]);
      } else if (!isGuest) {
        Alert.alert('Network Error', 'Unable to load exchange programs. Please check your connection.', [
          { text: 'Retry', onPress: fetchPrograms }
        ]);
        setPrograms([]);
      } else {
        setPrograms([]);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchPrograms();
  }, []);

  // feat/admissions: signed in with the flag on → the tab and the bookmarks
  const loadSaved = async () => {
    try {
      const items = await Admissions.savedMine();
      setSavedPrograms(new Set(items.filter((i) => i.kind === 'scholarship').map((i) => String(i.id))));
      setSavedAdmissions(new Set(items.filter((i) => i.kind === 'admission').map((i) => String(i.id))));
    } catch (e) {
      console.log('[admissions] saved list not loaded:', e?.message);
    }
  };
  useEffect(() => {
    let live = true;
    if (isGuest) { setAdmissionsOn(false); return undefined; }
    Admissions.enabled().then((on) => { if (!live) return; setAdmissionsOn(!!on); if (on) loadSaved(); }).catch(() => {});
    return () => { live = false; };
  }, [isGuest]);

  // save / unsave (optimistic); reminders 14, 7 and 1 days before the deadline come from the server
  const toggleSave = async (kind, id) => {
    const key = String(id);
    const [set, setSet] = kind === 'admission' ? [savedAdmissions, setSavedAdmissions] : [savedPrograms, setSavedPrograms];
    const was = set.has(key);
    const next = new Set(set);
    if (was) next.delete(key); else next.add(key);
    setSet(next);
    try {
      if (was) await Admissions.unsave(kind, key);
      else await Admissions.save(kind, key);
    } catch (e) {
      setSet(set);
      Alert.alert('not saved', 'check your connection and try again.');
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    fetchPrograms();
  };

  const filteredPrograms = useMemo(() => {
    if (!Array.isArray(programs)) return [];
    return programs.filter(p => {
      const matchesDegree = selectedDegree === 'All' || p.degree === selectedDegree;
      const query = searchQuery.trim().toLowerCase();
      const matchesSearch =
        (p.title || '').toLowerCase().includes(query) ||
        (p.university || '').toLowerCase().includes(query) ||
        (p.location || '').toLowerCase().includes(query) ||
        (p.scholarship?.active !== false && (p.scholarship?.name || '').toLowerCase().includes(query));
      return matchesDegree && matchesSearch;
    });
  }, [selectedDegree, searchQuery, programs]);

  const handleViewDetails = (program) => {
    setSelectedProgram(program);
    setDetailsVisible(true);
  };

  // ✅ Updated: awards +50 pts (scholarship_applied) AND opens the university website
  const handleApplyNow = (program) => {
    if (isGuest) {
      showGuestAlert('apply for programs');
      return;
    }

    if (!program?.link) {
      Alert.alert(
        'No Website Available',
        'This program does not have a website link available.',
        [{ text: 'OK' }]
      );
      return;
    }

    let url = program.link;
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      url = 'https://' + url;
    }

    // 🔥 1. Fire the points award (async, non-blocking)
    (async () => {
      try {
        const res = await api.post(
          '/auth/exchange/track-external',
          { programId: program._id },
          { headers: { Authorization: `Bearer ${token}` } }
        );

        // 🎯 Celebration popups
        if (res?.data?.engagement?.popups?.length) {
          engagementBus.emit(
            ENGAGEMENT_EVENTS.POPUPS_QUEUED,
            res.data.engagement.popups
          );
        }

        // 🎯 Flip Home's Scholarships card to "sorted"
        engagementBus.emit(ENGAGEMENT_EVENTS.PROFILE_REFRESH);
      } catch (e) {
        console.log(
          '[track-external scholarship] failed:',
          e?.response?.data || e?.message
        );
      }
    })();

    // 🔥 2. Open the WebView immediately
    setWebViewUrl(url);
    setWebViewVisible(true);
    setWebViewLoading(true);
    setWebViewProgress(0);
  };

  const handleProfile = () => {
    if (isGuest) {
      showGuestAlert('view profile');
      return;
    }
    navigation.navigate('Profile');
  };

  const closeWebView = () => {
    setWebViewVisible(false);
    setWebViewUrl('');
    setWebViewLoading(true);
  };

  const openInBrowser = () => {
    if (webViewUrl) {
      Linking.openURL(webViewUrl).catch((err) => {
        console.error('Failed to open URL:', err);
        Alert.alert('Error', 'Unable to open in browser');
      });
    }
  };

  const progressWidthInterpolated = progressWidth.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  // Card Item Component with Animation
  const renderItem = ({ item }) => {
    const { color, bg } = getDegreeStyle(item.degree);
    const meta = [item.location, item.duration].filter(Boolean).join(' / ');
    const award = item.scholarship?.active !== false && item.scholarship?.name;
    const saved = savedPrograms.has(String(item._id));

    return (
      <View style={EX.card}>
        <View style={EX.cardTop}>
          <View style={EX.cardIcon}><FontAwesome5 name="university" size={16} color={T.ink} /></View>
          <View style={EX.cardCopy}>
            <Text style={EX.cardTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>{item.title || item.university || 'Program'}</Text>
            {!!item.university && !!item.title && <Text style={EX.cardSub} maxFontSizeMultiplier={MAX_FONT_SCALE}>{item.university}</Text>}
            {!!meta && <Text style={EX.cardMeta} maxFontSizeMultiplier={MAX_FONT_SCALE}>{meta}</Text>}
          </View>
        </View>
        {(!!item.degree || !!award) && (
          <View style={EX.cardTags}>
            {!!item.degree && <Text style={[EX.degreePill, EX.degreeText, { backgroundColor: bg, color }]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{item.degree}</Text>}
            {!!award && <Text style={EX.awardTag} maxFontSizeMultiplier={MAX_FONT_SCALE}>{award}</Text>}
          </View>
        )}
        <ProgramDates dates={getApplicationDates(item)} />
        <View style={EX.cardFoot}>
          <TouchableOpacity onPress={() => handleViewDetails(item)} style={EX.detailsButton} accessibilityRole="button" accessibilityLabel={`View details for ${item.title || item.university || "program"}`}>
            <Text style={EX.cardFootText} maxFontSizeMultiplier={MAX_FONT_SCALE}>View details</Text>
            <Ionicons name="arrow-forward" size={16} color={T.ink} />
          </TouchableOpacity>
          {admissionsOn && (
            <TouchableOpacity
              onPress={() => toggleSave('scholarship', item._id)}
              style={[EX.saveButton, saved && EX.savedButton]}
              accessibilityRole="button"
              accessibilityState={{ selected: saved }}
              accessibilityLabel={saved ? `remove ${item.title || 'program'} from saved` : `save ${item.title || 'program'} and get deadline reminders`}
            >
              <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={18} color={T.ink} />
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  // Daily Drop / push → navigate('Exchange', { openProgramId }) opens that program
  useOpenFromParams('openProgramId', (id) => {
    const program = (programs || []).find((p) => String(p._id) === String(id));
    if (!program) return !loading; // not loaded yet → retry; loaded but missing → give up
    handleViewDetails(program);
    return true;
  }, !loading);

  const selectedDates = getApplicationDates(selectedProgram);
  const selectedAward = selectedProgram?.scholarship?.active !== false ? selectedProgram?.scholarship : null;
  const requirements = Array.isArray(selectedProgram?.requirements) ? selectedProgram.requirements : [];
  const savedSelected = savedPrograms.has(String(selectedProgram?._id));
  const hasApplicationLink = typeof selectedProgram?.link === 'string' && !!selectedProgram.link.trim();

  if (error) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <StatusBar barStyle="dark-content" backgroundColor={T.paper} />
        <ScreenHeader title="study abroad" />
        <View style={EX.center}>
          <EmptyState mood="panic" title="something went wrong." line={String(error).toLowerCase()} actionLabel="try again" onAction={fetchPrograms} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor={T.paper} />

      {/* Header */}
      <ScreenHeader
        title="study abroad"
        right={admissionsOn ? <HeaderIconButton icon="bookmark-outline" label="saved deadlines" onPress={() => navigation.navigate('SavedDeadlines')} /> : undefined}
      />

      {admissionsOn && (
        <View style={EX.tabs} accessibilityRole="tablist">
          {[['scholarships', 'scholarships'], ['admissions', 'admissions']].map(([id, label]) => (
            <Chip key={id} label={label} selected={tab === id} onPress={() => setTab(id)} />
          ))}
        </View>
      )}

      {admissionsOn && tab === 'admissions' ? (
        <View style={styles.content}>
          <AdmissionsList navigation={navigation} savedIds={savedAdmissions} onToggleSave={toggleSave} />
        </View>
      ) : (<>
      <View style={EX.top}>
        <View style={EX.hero}>
          <View style={EX.heroIcon}><Ionicons name="globe-outline" size={23} color={T.ink} /></View>
          <View style={EX.cardCopy}>
            <Text style={EX.heroTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>Scholarships</Text>
            <Text style={EX.lead} maxFontSizeMultiplier={MAX_FONT_SCALE}>Explore programs and check when to apply.</Text>
          </View>
        </View>
        <Input
          placeholder="Search programs, universities, countries"
          accessibilityLabel="search programs"
          value={searchQuery}
          onChangeText={setSearchQuery}
          returnKeyType="search"
          style={{ marginTop: 12 }}
          left={<Ionicons name="search-outline" size={18} color={T.textMuted} style={{ marginRight: 8 }} />}
          right={
            searchQuery.length > 0 ? (
              <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="clear search">
                <Ionicons name="close-circle" size={20} color={T.textFaint} />
              </TouchableOpacity>
            ) : null
          }
        />

        {/* Guest note */}
        {isGuest && (
          <TouchableOpacity style={EX.guest} onPress={() => requireAccount()} accessibilityRole="button">
            <Ionicons name="person-circle-outline" size={18} color={T.ink} />
            <Text style={EX.guestText} maxFontSizeMultiplier={MAX_FONT_SCALE}>Sign in to apply for a program.</Text>
            <Ionicons name="chevron-forward" size={15} color={T.ink} />
          </TouchableOpacity>
        )}

        <View style={EX.filterHead}>
          <Text style={EX.h2} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
            Degree level
          </Text>
          {!loading && (
            <Text style={EX.count} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {filteredPrograms.length} {filteredPrograms.length === 1 ? 'program' : 'programs'}
            </Text>
          )}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={EX.chips}>
          {degrees.map((degree) => (
            <Chip
              key={degree}
              label={degree}
              selected={selectedDegree === degree}
              style={selectedDegree === degree ? EX.filterSelected : undefined}
              textStyle={selectedDegree === degree ? EX.filterSelectedText : undefined}
              onPress={() => setSelectedDegree(degree)}
            />
          ))}
        </ScrollView>
      </View>

      <View style={styles.content}>
        {loading ? (
          <View style={{ paddingTop: 4 }} accessibilityLabel="loading programs">
            <Skeleton rows={3} height={150} />
          </View>
        ) : (
          <FlatList
            data={filteredPrograms}
            keyExtractor={(item, index) => String(item._id || index)}
            renderItem={renderItem}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={T.ink} colors={[T.ink]} />
            }
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={
              <View style={{ paddingTop: 30 }}>
                <EmptyState
                  mood="sleepy"
                  title="no programs found."
                  line={searchQuery ? 'try a different search.' : 'check back soon for new programs.'}
                  actionLabel={searchQuery || selectedDegree !== 'All' ? 'clear filters' : undefined}
                  onAction={() => { setSearchQuery(''); setSelectedDegree('All'); }}
                />
              </View>
            }
          />
        )}
      </View>
      </>)}

      <Modal visible={detailsVisible} presentationStyle="fullScreen" animationType="none" onRequestClose={() => setDetailsVisible(false)}>
        <SafeAreaView style={styles.detailsScreen} edges={['top', 'bottom']}>
          <StatusBar barStyle="dark-content" backgroundColor={T.paper} />
          <ScreenHeader
            title="program details"
            onBack={() => setDetailsVisible(false)}
            right={admissionsOn && selectedProgram?._id ? (
              <HeaderIconButton
                icon={savedSelected ? 'bookmark' : 'bookmark-outline'}
                label={savedSelected ? 'remove saved program' : 'save program and get deadline reminders'}
                onPress={() => toggleSave('scholarship', selectedProgram._id)}
              />
            ) : undefined}
          />
          {selectedProgram && (
            <>
              <ScrollView style={styles.detailsContent} contentContainerStyle={styles.detailsBody} keyboardShouldPersistTaps="handled">
                <View style={styles.programHero}>
                  <View style={EX.heroIcon}><FontAwesome5 name="university" size={18} color={T.ink} /></View>
                  <View style={EX.cardCopy}>
                    <Text style={styles.detailsTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>{selectedProgram.title || selectedProgram.university || 'Program'}</Text>
                    {!!selectedProgram.university && selectedProgram.university !== selectedProgram.title && (
                      <Text style={styles.programMeta} maxFontSizeMultiplier={MAX_FONT_SCALE}>{selectedProgram.university}</Text>
                    )}
                    {!!(selectedProgram.location || selectedProgram.duration) && (
                      <Text style={styles.programMeta} maxFontSizeMultiplier={MAX_FONT_SCALE}>{[selectedProgram.location, selectedProgram.duration].filter(Boolean).join(' / ')}</Text>
                    )}
                    {!!selectedProgram.degree && (
                      <View style={styles.programTags}>
                        <Text style={EX.awardTag} maxFontSizeMultiplier={MAX_FONT_SCALE}>{selectedProgram.degree}</Text>
                      </View>
                    )}
                  </View>
                </View>

                {!!selectedAward?.name && (
                  <View style={styles.detailPanel}>
                    <View style={styles.detailHeader}>
                      <Ionicons name="school-outline" size={19} color={T.ink} />
                      <Text style={styles.detailHeading} maxFontSizeMultiplier={MAX_FONT_SCALE}>Scholarship</Text>
                    </View>
                    <Text style={styles.detailCopy} maxFontSizeMultiplier={MAX_FONT_SCALE}>{selectedAward.name}</Text>
                  </View>
                )}

                <View style={styles.detailPanel}>
                  <View style={styles.detailHeader}>
                    <Ionicons name="calendar-outline" size={18} color={T.ink} />
                    <Text style={styles.detailHeading} maxFontSizeMultiplier={MAX_FONT_SCALE}>Application dates</Text>
                  </View>
                  <ProgramDates dates={selectedDates} />
                  {!selectedDates.length && <Text style={styles.detailCopy} maxFontSizeMultiplier={MAX_FONT_SCALE}>No dates listed yet.</Text>}
                </View>

                <View style={styles.detailPanel}>
                  <View style={styles.detailHeader}>
                    <Ionicons name="list-outline" size={19} color={T.ink} />
                    <Text style={styles.detailHeading} maxFontSizeMultiplier={MAX_FONT_SCALE}>Requirements</Text>
                  </View>
                  {requirements.length ? requirements.map((requirement, index) => (
                    <View key={index} style={styles.requirement}>
                      <Ionicons name="checkmark-circle-outline" size={17} color={T.success} />
                      <Text style={[styles.detailCopy, EX.cardCopy]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{requirement}</Text>
                    </View>
                  )) : <Text style={styles.detailCopy} maxFontSizeMultiplier={MAX_FONT_SCALE}>No specific requirements listed.</Text>}
                </View>
              </ScrollView>

              <View style={styles.applicationFooter}>
                <TouchableOpacity
                  style={[styles.applyModalBtn, !hasApplicationLink && styles.applyModalDisabled]}
                  disabled={!hasApplicationLink}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !hasApplicationLink }}
                  onPress={() => {
                    setDetailsVisible(false);
                    setTimeout(() => handleApplyNow(selectedProgram), 300);
                  }}
                  activeOpacity={0.8}
                >
                  <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.applyModalBtnText}>
                    {!hasApplicationLink ? 'Application website unavailable' : isGuest ? 'Sign in to apply' : 'Open application website'}
                  </Text>
                  {hasApplicationLink && <Ionicons name={isGuest ? 'person-add-outline' : 'open-outline'} size={19} color={T.ink} />}
                </TouchableOpacity>
              </View>
            </>
          )}
        </SafeAreaView>
      </Modal>

      {/* WebView Modal - FULL SCREEN */}
      <Modal
        animationType="none"
        transparent={true}
        visible={webViewVisible}
        onRequestClose={closeWebView}
        statusBarTranslucent={true}
      >
        <View style={styles.webViewFullScreen}>
          <Animated.View
            style={[
              styles.webViewContainer,
              { opacity: webViewFade, transform: [{ translateY: webViewSlide }] }
            ]}
          >
            {/* WebView Header */}
            <View style={styles.webViewHeader}>
              <TouchableOpacity onPress={closeWebView} style={styles.webViewHeaderBtn} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="close website">
                <Ionicons name="close" size={24} color={T.ink} />
              </TouchableOpacity>

              <View style={styles.webViewHeaderCenter}>
                <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.webViewHeaderTitle}>university website</Text>
                <Text style={styles.webViewHeaderSubtitle} numberOfLines={1}>
                  {selectedProgram?.university || 'loading…'}
                </Text>
              </View>

              <TouchableOpacity onPress={openInBrowser} style={styles.webViewHeaderBtn} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="open in browser">
                <Ionicons name="open-outline" size={22} color={T.ink} />
              </TouchableOpacity>
            </View>

            {/* Progress Bar */}
            {webViewLoading && (
              <View style={styles.webViewProgressContainer}>
                <Animated.View style={[styles.webViewProgressBar, { width: progressWidthInterpolated }]}>
                  <LinearGradient colors={[T.ink, T.ink]} style={styles.webViewProgressGradient} />
                </Animated.View>
              </View>
            )}

            {/* WebView */}
            <View style={styles.webViewWrapper}>
              <WebView
                source={{ uri: webViewUrl }}
                onLoadStart={() => setWebViewLoading(true)}
                onLoadEnd={() => setWebViewLoading(false)}
                onLoadProgress={({ nativeEvent }) => setWebViewProgress(nativeEvent.progress * 100)}
                style={styles.webView}
                javaScriptEnabled={true}
                domStorageEnabled={true}
                startInLoadingState={true}
                scalesPageToFit={true}
                renderLoading={() => null}
                showsVerticalScrollIndicator={true}
                showsHorizontalScrollIndicator={true}
              />

              {/* Loading Overlay */}
              {webViewLoading && (
                <Animated.View style={[styles.webViewLoaderContainer, { opacity: webViewFade }]}>
                  <LinearGradient colors={[T.ink, T.ink]} style={styles.webViewLoaderIcon}>
                    <Ionicons name="school" size={36} color={T.yellow} />
                  </LinearGradient>
                  <Text style={styles.webViewLoadingTitle}>loading university website</Text>
                  <Text style={styles.webViewLoadingSubtitle}>fetching program details...</Text>
                  <LoadingRing size="small" style={{ marginTop: 16 }} />
                </Animated.View>
              )}

              {/* Bottom Toolbar */}
              <Animated.View style={[styles.webViewBottomBar, { opacity: webViewFade }]}>
                <TouchableOpacity style={styles.webViewToolbarBtn} onPress={closeWebView} activeOpacity={0.7}>
                  <Ionicons name="close-circle" size={24} color={T.textMuted} />
                </TouchableOpacity>

                <View style={{ flex: 1 }} />

                <TouchableOpacity style={styles.webViewToolbarBtn} onPress={openInBrowser} activeOpacity={0.7}>
                  <Ionicons name="compass-outline" size={22} color={T.ink} />
                </TouchableOpacity>

                <TouchableOpacity style={styles.webViewToolbarBtn} onPress={() => {
                  if (webViewUrl) {
                    Alert.alert(
                      'Share Link',
                      `Share this university website link: ${webViewUrl}`,
                      [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Copy Link', onPress: () => copyToClipboard(webViewUrl, { title: 'Copied!', message: 'Link copied to clipboard' }) }
                      ]
                    );
                  }
                }} activeOpacity={0.7}>
                  <Ionicons name="share-outline" size={22} color={T.ink} />
                </TouchableOpacity>
              </Animated.View>
            </View>
          </Animated.View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: T.paper },
  header: {
    backgroundColor: T.ink,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 24,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    ...Platform.select({
      ios: { shadowColor: T.ink, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.06, shadowRadius: 8 },
      android: { elevation: 2 },
    }),
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  backButton: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.1)',
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)',
  },
  headerCenter: { flex: 1, alignItems: 'center' },
  headerTitle: { fontSize: 22, fontFamily: F.heading, color: T.white, letterSpacing: 0.5, textAlign: 'center' },
  headerSubtitle: { fontSize: 10, fontFamily: F.body, color: T.textFaint, textTransform: 'none', letterSpacing: 1.5, marginBottom: 2, textAlign: 'center' },
  avatarCircle: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.1)',
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 2, borderColor: 'rgba(255,255,255,0.2)',
  },
  searchBarContainer: {
    flexDirection: 'row',
    backgroundColor: T.card,
    borderRadius: 16,
    paddingHorizontal: 16, paddingVertical: 12,
    alignItems: 'center', gap: 12,
  },
  searchInput: { flex: 1, fontSize: 15, fontFamily: F.body, color: T.ink, padding: 0 },
  guestBanner: {
    marginHorizontal: 20, marginTop: 16,
    backgroundColor: T.yellowSoft, borderRadius: 12,
    paddingHorizontal: 16, paddingVertical: 12,
    borderWidth: 1, borderColor: T.line,
  },
  guestBannerContent: { flexDirection: 'row', alignItems: 'center', gap: 10, justifyContent: 'center' },
  guestBannerText: { flex: 1, fontSize: 13, color: T.ink, fontFamily: F.bodyMedium, textAlign: 'center' },
  guestBannerLink: { fontFamily: F.bodyBold, textDecorationLine: 'underline' },
  content: { flex: 1, paddingHorizontal: 16 },
  filterWrapper: { paddingTop: 20, paddingBottom: 8 },
  filterHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  filterLabel: { fontSize: 14, fontFamily: F.bodyBold, color: T.ink },
  filterCount: { fontSize: 12, color: T.textMuted, fontFamily: F.bodyMedium },
  chipContainer: { paddingVertical: 4, gap: 8 },
  chip: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 24, borderWidth: 1.5, marginRight: 10 },
  chipText: { fontFamily: F.bodySemi, fontSize: 14 },
  cardWrapper: { marginBottom: 16 },
  card: {
    backgroundColor: T.card, borderRadius: 20, overflow: 'hidden',
    ...Platform.select({
      ios: { shadowColor: T.ink, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8 },
      android: { elevation: 2 },
    }),
  },
  cardGradient: { height: 4, width: '100%' },
  cardBody: { padding: 20 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  titleArea: { flex: 1, marginRight: 12 },
  programTitle: { fontSize: 17, fontFamily: F.bodyBold, color: T.ink, letterSpacing: -0.3 },
  universityRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  universityName: { fontSize: 14, color: T.textMuted, fontFamily: F.bodyMedium },
  locationRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6, gap: 6 },
  locationText: { fontSize: 12, color: T.textMuted, fontFamily: F.bodyMedium },
  dotSeparator: { width: 3, height: 3, borderRadius: 1.5, backgroundColor: T.sand },
  degreeBadge: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 8, borderWidth: 1 },
  degreeText: { fontSize: 10, fontFamily: F.bodyBold, textTransform: 'none', letterSpacing: 0.5 },
  dateContainer: {
    flexDirection: 'row', backgroundColor: T.sand,
    borderRadius: 14, padding: 14, marginTop: 14, marginBottom: 14,
  },
  dateBox: { flex: 1, alignItems: 'center' },
  dateDivider: { width: 1, backgroundColor: T.sand },
  dateLabel: { fontSize: 9, fontFamily: F.bodyBold, color: T.textFaint, marginBottom: 4, letterSpacing: 0.5 },
  dateValue: { fontSize: 13, fontFamily: F.bodyBold, color: T.ink },
  detailsBtn: {
    flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
    paddingVertical: 14, borderRadius: 14, backgroundColor: T.sand, gap: 8,
  },
  detailsBtnText: { color: T.textMuted, fontFamily: F.bodyBold, fontSize: 14 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  loadingText: { fontSize: 14, color: T.textMuted, fontFamily: F.bodyMedium },
  listContent: { paddingBottom: 30 },
  emptyContainer: { alignItems: 'center', marginTop: 60, paddingHorizontal: 40 },
  emptyIconContainer: {
    width: 100, height: 100, borderRadius: 50,
    backgroundColor: T.sand, justifyContent: 'center', alignItems: 'center', marginBottom: 24,
  },
  emptyTitle: { fontSize: 18, fontFamily: F.headingBold, color: T.ink, marginBottom: 8 },
  emptyText: { textAlign: 'center', color: T.textMuted, fontSize: 14, fontFamily: F.body, marginBottom: 24 },
  signUpButton: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: T.ink, paddingHorizontal: 24, paddingVertical: 14,
    borderRadius: 14, gap: 10,
  },
  signUpButtonText: { color: T.white, fontFamily: F.bodyBold, fontSize: 15 },
  detailsScreen: { flex: 1, backgroundColor: T.paper },
  detailsContent: { flex: 1 },
  detailsBody: { paddingHorizontal: 14, paddingTop: 4, paddingBottom: 16, gap: 12 },
  programHero: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 14, borderRadius: 16, backgroundColor: T.yellowSoft },
  detailsTitle: { fontFamily: F.heading, fontSize: 22, color: T.ink },
  programMeta: { fontFamily: F.body, fontSize: 14, color: T.textMuted, marginTop: 4 },
  programTags: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 },
  detailPanel: { padding: 12, borderRadius: 14, borderWidth: 1, borderColor: T.line, backgroundColor: T.card },
  detailHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  detailHeading: { flex: 1, fontFamily: F.headingBold, fontSize: 16, color: T.ink },
  detailCopy: { fontFamily: F.body, fontSize: 14, color: T.textMuted, marginTop: 3 },
  requirement: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 7 },
  applicationFooter: { paddingHorizontal: 14, paddingVertical: 9, borderTopWidth: 1, borderTopColor: T.line, backgroundColor: T.card },
  applyModalBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, minHeight: 48, borderRadius: 13, backgroundColor: T.yellow },
  applyModalDisabled: { backgroundColor: T.sand },
  applyModalBtnText: { flexShrink: 1, color: T.ink, fontFamily: F.bodyBold, fontSize: 15, textAlign: 'center' },
  errorContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 40 },
  errorTitle: { fontSize: 20, fontFamily: F.headingBold, color: T.ink, marginTop: 16, marginBottom: 8 },
  errorText: { textAlign: 'center', color: T.textMuted, fontSize: 14, fontFamily: F.body, marginBottom: 24 },
  retryButton: { backgroundColor: T.ink, paddingHorizontal: 32, paddingVertical: 14, borderRadius: 14 },
  retryButtonText: { color: T.white, fontFamily: F.bodyBold, fontSize: 16 },

  // WebView Styles - FULL SCREEN
  webViewFullScreen: { flex: 1, backgroundColor: T.overlay },
  webViewContainer: {
    flex: 1, backgroundColor: T.card,
    position: 'absolute', top: 37, left: 0, right: 0, bottom: 0,
  },
  webViewHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'ios' ? 50 : 12,
    paddingBottom: 12,
    borderBottomWidth: 1, borderBottomColor: T.line,
    backgroundColor: T.card, zIndex: 10,
  },
  webViewHeaderBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: T.sand, justifyContent: 'center', alignItems: 'center',
  },
  webViewHeaderCenter: { flex: 1, alignItems: 'center', paddingHorizontal: 8 },
  webViewHeaderTitle: { fontSize: 16, fontFamily: F.bodyBold, color: T.ink, letterSpacing: 0.3 },
  webViewHeaderSubtitle: { fontSize: 11, color: T.textFaint, fontFamily: F.bodyMedium, marginTop: 2, maxWidth: width * 0.6 },
  webViewProgressContainer: { height: 3, backgroundColor: T.sand, overflow: 'hidden', zIndex: 10 },
  webViewProgressBar: { height: '100%' },
  webViewProgressGradient: { width: '100%', height: '100%' },
  webViewWrapper: { flex: 1, backgroundColor: T.card },
  webView: { flex: 1 },
  webViewLoaderContainer: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    justifyContent: 'center', alignItems: 'center',
    backgroundColor: T.card, zIndex: 5,
  },
  webViewLoaderIcon: {
    width: 80, height: 80, borderRadius: 20,
    justifyContent: 'center', alignItems: 'center', marginBottom: 16,
  },
  webViewLoadingTitle: { fontSize: 18, fontFamily: F.heading, color: T.ink },
  webViewLoadingSubtitle: { fontSize: 13, color: T.textFaint, marginTop: 6, fontFamily: F.bodyMedium },
  webViewBottomBar: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 8,
    borderTopWidth: 1, borderTopColor: T.line,
    backgroundColor: T.card,
    paddingBottom: Platform.OS === 'ios' ? 30 : 8,
    zIndex: 10,
  },
  webViewToolbarBtn: { width: 44, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
});

export default ExchangeScreen;

// ─── Scholarships design layout ─────────────────────────────────────
function ProgramDates({ dates }) {
  if (!dates.length) return null;
  return (
    <View style={EX.dates}>
      {dates.map(({ label, value, deadline }) => (
        <View key={label} style={[EX.dateEntry, deadline && EX.dateDeadline]}>
          <Ionicons name={deadline ? 'hourglass-outline' : 'calendar-outline'} size={15} color={deadline ? T.danger : T.ink} />
          <View style={EX.cardCopy}>
            <Text style={EX.dateLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>{label}</Text>
            <Text style={EX.dateValue} maxFontSizeMultiplier={MAX_FONT_SCALE}>{value}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const EX = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', paddingHorizontal: 16 },
  top: { paddingHorizontal: 16 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 11, borderRadius: 16, backgroundColor: T.yellowSoft },
  heroIcon: { width: 42, height: 42, borderRadius: 13, backgroundColor: T.yellow, alignItems: 'center', justifyContent: 'center' },
  heroTitle: { fontFamily: F.heading, fontSize: 21, color: T.ink },
  lead: { fontFamily: F.body, fontSize: 13, color: T.textMuted, marginTop: 2 },
  guest: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 8, minHeight: 44, paddingHorizontal: 9, borderRadius: 10, backgroundColor: T.sand },
  guestText: { flex: 1, fontFamily: F.bodyMedium, fontSize: 13, color: T.ink },
  tabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 },
  filterHead: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', alignItems: 'baseline', gap: 4, marginTop: 12 },
  h2: { fontFamily: F.headingBold, fontSize: 16, color: T.ink },
  count: { fontFamily: F.bodySemi, fontSize: 12.5, color: T.textMuted },
  chips: { gap: 8, paddingTop: 8, paddingBottom: 10 },
  filterSelected: { backgroundColor: T.yellow, borderColor: T.yellow },
  filterSelectedText: { color: T.ink },
  card: { borderRadius: 16, backgroundColor: T.card, borderWidth: 1, borderColor: T.line, padding: 12, marginBottom: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  cardCopy: { flex: 1, minWidth: 0 },
  cardIcon: { width: 37, height: 37, borderRadius: 11, backgroundColor: T.yellowSoft, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontFamily: F.headingBold, fontSize: 17, color: T.ink },
  cardSub: { fontFamily: F.bodyMedium, fontSize: 13.5, color: T.textMuted, marginTop: 2 },
  cardMeta: { fontFamily: F.body, fontSize: 12.5, color: T.textMuted, marginTop: 2 },
  cardTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 9 },
  degreePill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 9 },
  degreeText: { fontFamily: F.bodyBold, fontSize: 12 },
  awardTag: { backgroundColor: T.successBg, color: T.success, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 9, fontFamily: F.bodyBold, fontSize: 12 },
  dates: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 9 },
  dateEntry: { flexDirection: 'row', alignItems: 'flex-start', flexGrow: 1, flexBasis: '45%', gap: 6, padding: 8, borderRadius: 10, backgroundColor: T.sand },
  dateDeadline: { backgroundColor: T.dangerBg },
  dateLabel: { fontFamily: F.bodySemi, fontSize: 11.5, color: T.textMuted },
  dateValue: { fontFamily: F.bodyBold, fontSize: 13, color: T.ink, marginTop: 2 },
  cardFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  detailsButton: { flexDirection: 'row', gap: 7, alignItems: 'center', minHeight: 44, paddingHorizontal: 9, backgroundColor: T.yellowSoft, borderRadius: 11 },
  cardFootText: { fontFamily: F.bodyBold, fontSize: 13, color: T.ink },
  saveButton: { width: 44, height: 44, borderRadius: 11, borderWidth: 1, borderColor: T.line, alignItems: 'center', justifyContent: 'center' },
  savedButton: { backgroundColor: T.yellowSoft, borderColor: T.yellow },
});
