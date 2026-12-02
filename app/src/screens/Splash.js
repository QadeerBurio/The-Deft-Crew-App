// app/src/screens/Splash.js
// Shown when there is no student and no guest yet (first install, or right after logout).
//   1. tdc video (1.5s), once per app session. The intro flag is read while it plays.
//   2. First install → 7 intro cards → Home as a guest.
//      Seen before    → Home as a guest.
// No terms, guidelines or sign in before Home; sign up shows the terms line instead.

import React, { useEffect, useRef, useState, useCallback, useContext } from 'react';
import {
  View,
  Text,
  Animated,
  StyleSheet,
  StatusBar,
  Dimensions,
  FlatList,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Video, ResizeMode } from 'expo-av';

import { color as T, font as F, MAX_FONT_SCALE } from "../theme/tokens";
import { AuthContext } from "../context/AuthContext";
import { hasSeenIntro, markIntroSeen } from "../guest/firstRun";
import { markTourPendingForNewInstall } from "../engagement/tour/TourProvider";
const { width, height } = Dimensions.get('window');

const GOLD = T.yellow;
const DARK = T.ink;
const MUTED = T.textFaint;
const TEXT2 = T.textMuted;

const SLIDES = [
  {
    id: '1',
    title: 'student deals',
    description: 'discounts at your favourite cafes, restaurants, salons and stores. show your card, pay student prices.',
    icon: 'pricetags',
    stat: 'up to 50% off',
    category: 'savings',
  },
  {
    id: '2',
    title: 'jobs & internships',
    description: 'find internships, mentorship and career workshops before everyone else does.',
    icon: 'briefcase',
    stat: 'career hub',
    category: 'careers',
  },
  {
    id: '3',
    title: 'skill share',
    description: "teach what you know, learn what you don't. team up with students on real projects.",
    icon: 'school',
    stat: 'learn, share, earn',
    category: 'learning',
  },
  {
    id: '4',
    title: 'resume builder',
    description: 'build a clean, ats-friendly resume in minutes with ai suggestions.',
    icon: 'document-text',
    stat: 'ai powered',
    category: 'careers',
  },
  {
    id: '5',
    title: 'events',
    description: 'workshops, seminars and networking events. meet people who can open doors.',
    icon: 'calendar',
    stat: 'near you',
    category: 'events',
  },
  {
    id: '6',
    title: 'travel with ai',
    description: 'plan trips, routes and budgets in pkr in seconds with your ai travel assistant.',
    icon: 'airplane',
    stat: 'ai planner',
    category: 'travel',
  },
  {
    id: '7',
    title: 'go global',
    description: 'discover exchange programs, scholarships and international university options.',
    icon: 'globe',
    stat: 'study abroad',
    category: 'scholarships',
  },
];

// the video plays once per app session (not again after a logout)
let videoPlayed = false;

// Stable component, so the video never remounts
const VideoSplash = React.memo(({ onDone }) => (
  <View style={styles.videoWrap}>
    <StatusBar barStyle="light-content" backgroundColor={T.ink} />
    <Video
      source={require('../../../assets/tdc.mp4')}
      style={styles.video}
      resizeMode={ResizeMode.COVER}
      shouldPlay
      isLooping={false}
      isMuted={false}
      onPlaybackStatusUpdate={(s) => {
        if ((s.isLoaded && s.didJustFinish) || s.error) onDone();
      }}
      onError={onDone}
    />
  </View>
));
VideoSplash.displayName = 'VideoSplash';

// One intro card
const SlideCard = ({ item, index, total }) => (
  <View style={styles.card} accessible accessibilityLabel={`${item.title}, ${item.stat}, ${index + 1} of ${total}`}>
    <View style={styles.cardGlow} />
    <View style={styles.cardTop}>
      <View style={styles.cardIcon}>
        <Ionicons name={item.icon} size={26} color={DARK} />
      </View>
      <View style={styles.statPill}>
        <Text style={styles.statText}>{item.stat}</Text>
      </View>
    </View>

    <View style={styles.cardMid}>
      <Text style={styles.cardKicker}>tdc<Text style={{ color: GOLD }}>.</Text> privilege</Text>
      <Text style={styles.cardBig} numberOfLines={2}>{item.title}</Text>
    </View>

    <View style={styles.cardBottom}>
      <View>
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.cardLabel}>category</Text>
        <Text style={styles.cardValue}>{item.category}</Text>
      </View>
      <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.cardCount}>
        {String(index + 1).padStart(2, '0')}<Text style={{ fontFamily: F.bodySemi }}> / {String(total).padStart(2, '0')}</Text>
      </Text>
    </View>
  </View>
);

export default function Splash() {
  const { loginAsGuest } = useContext(AuthContext);
  const [phase, setPhase] = useState(videoPlayed ? 'wait' : 'video'); // video | wait | intro
  const [index, setIndex] = useState(0);
  const listRef = useRef(null);
  const fade = useRef(new Animated.Value(0)).current;
  const doneRef = useRef(false);
  const enteredRef = useRef(false);
  const seenRef = useRef(null); // intro flag, read while the video plays

  // Home as a guest (switches the root navigator to the Drawer)
  const enterApp = useCallback(async () => {
    if (enteredRef.current) return;
    enteredRef.current = true;
    try {
      await loginAsGuest();
    } catch {
      enteredRef.current = false;
    }
  }, [loginAsGuest]);

  const finishVideo = useCallback(async () => {
    if (doneRef.current) return;
    doneRef.current = true;
    videoPlayed = true;
    if (seenRef.current === null) seenRef.current = await hasSeenIntro();
    if (seenRef.current) {
      enterApp();
      return;
    }
    setPhase('intro');
    Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }).start();
  }, [enterApp, fade]);

  // read the intro flag during the video (or straight away after a logout)
  useEffect(() => {
    (async () => {
      seenRef.current = await hasSeenIntro();
      if (phase === 'wait') finishVideo();
    })();
    // safety: never stay on the video more than 4s
    const t = setTimeout(() => finishVideo(), 4000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const complete = useCallback(async () => {
    await markIntroSeen();
    // fresh install: the app tour runs once on Home (guests too)
    await markTourPendingForNewInstall();
    enterApp();
  }, [enterApp]);

  const next = () => {
    if (index < SLIDES.length - 1) listRef.current?.scrollToIndex({ index: index + 1, animated: true });
    else complete();
  };

  const onViewable = useRef(({ viewableItems }) => {
    if (viewableItems?.length) setIndex(viewableItems[0].index ?? 0);
  }).current;

  if (phase === 'video') return <VideoSplash onDone={finishVideo} />;
  if (phase === 'wait') return <View style={styles.wait} />;

  const last = index === SLIDES.length - 1;
  const item = SLIDES[index];

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <StatusBar barStyle="dark-content" backgroundColor={T.paper} />
      <Animated.View style={{ flex: 1, opacity: fade }}>
        {/* top bar */}
        <View style={styles.topBar}>
          <Text style={styles.brand}>
            tdc<Text style={{ color: GOLD }}>.</Text>
          </Text>
          {!last ? (
            <TouchableOpacity onPress={complete} style={styles.skipBtn} activeOpacity={0.7} hitSlop={10} accessibilityRole="button" accessibilityLabel="skip intro">
              <Text style={styles.skipText}>skip</Text>
            </TouchableOpacity>
          ) : (
            <View style={{ height: 34 }} />
          )}
        </View>

        {/* cards */}
        <FlatList
          ref={listRef}
          data={SLIDES}
          horizontal
          pagingEnabled
          bounces={false}
          showsHorizontalScrollIndicator={false}
          keyExtractor={(s) => s.id}
          onViewableItemsChanged={onViewable}
          viewabilityConfig={{ itemVisiblePercentThreshold: 55 }}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          renderItem={({ item: s, index: i }) => (
            <View style={styles.page}>
              <SlideCard item={s} index={i} total={SLIDES.length} />
            </View>
          )}
          style={{ flexGrow: 0 }}
        />

        {/* text for the current card */}
        <View style={styles.textBlock}>
          <Text style={styles.title} accessibilityRole="header">{item.title}<Text style={{ color: GOLD }}>.</Text></Text>
          <Text style={styles.desc}>{item.description}</Text>
        </View>

        {/* footer */}
        <View style={styles.footer}>
          <View style={styles.bars}>
            {SLIDES.map((s, i) => (
              <View key={s.id} style={[styles.bar, i <= index && styles.barOn, i === index && styles.barCurrent]} />
            ))}
          </View>
          <TouchableOpacity style={styles.button} onPress={next} activeOpacity={0.88} accessibilityRole="button">
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.buttonText}>{last ? 'get started' : 'next'}</Text>
            <Ionicons name={last ? 'checkmark' : 'arrow-forward'} size={18} color={GOLD} />
          </TouchableOpacity>
        </View>
      </Animated.View>
    </SafeAreaView>
  );
}

const CARD_W = width - 48;
const CARD_H = Math.min(height * 0.42, 360);

const styles = StyleSheet.create({
  videoWrap: { flex: 1, backgroundColor: T.ink },
  wait: { flex: 1, backgroundColor: T.paper },
  video: { position: 'absolute', top: 0, left: 0, width, height },

  container: { flex: 1, backgroundColor: T.paper },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 14,
  },
  brand: { fontSize: 24, fontFamily: F.heading, color: DARK, letterSpacing: -0.6 },
  skipBtn: {
    height: 36,
    paddingHorizontal: 16,
    borderRadius: 18,
    backgroundColor: T.card,
    borderWidth: 1,
    borderColor: T.line,
    justifyContent: 'center',
  },
  skipText: { fontSize: 13, fontFamily: F.bodyBold, color: DARK },

  page: { width, alignItems: 'center' },
  card: {
    width: CARD_W,
    height: CARD_H,
    borderRadius: 28,
    backgroundColor: DARK,
    padding: 22,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  cardGlow: {
    position: 'absolute',
    right: -60,
    bottom: -60,
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: GOLD,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', zIndex: 1 },
  cardIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: GOLD,
    justifyContent: 'center',
    alignItems: 'center',
  },
  statPill: { backgroundColor: T.inkSoft, borderWidth: 1, borderColor: T.inkLine, paddingHorizontal: 12, height: 30, borderRadius: 15, justifyContent: 'center' },
  statText: { color: GOLD, fontSize: 12.5, fontFamily: F.bodyBold },
  cardMid: { zIndex: 1 },
  cardKicker: { color: T.onInkMuted, fontSize: 12.5, fontFamily: F.bodyBold, letterSpacing: 0.5 },
  cardBig: { color: T.white, fontSize: 34, fontFamily: F.heading, letterSpacing: -1, marginTop: 6 },
  cardBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', zIndex: 1 },
  cardLabel: { color: T.onInkMuted, fontSize: 11.5, fontFamily: F.bodyBold, letterSpacing: 0.5 },
  cardValue: { color: T.white, fontSize: 14, fontFamily: F.bodyBold, marginTop: 3 },
  cardCount: { color: DARK, fontSize: 15, fontFamily: F.heading },

  textBlock: { paddingHorizontal: 28, paddingTop: 26, flex: 1 },
  title: { fontSize: 28, fontFamily: F.heading, color: DARK, letterSpacing: -0.8 },
  desc: { fontSize: 15, fontFamily: F.body, color: TEXT2, lineHeight: 22, marginTop: 10 },

  footer: { paddingHorizontal: 24, paddingBottom: 12 },
  bars: { flexDirection: 'row', gap: 6, marginBottom: 18 },
  bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: T.sand },
  barOn: { backgroundColor: T.handle },
  barCurrent: { backgroundColor: DARK },
  button: {
    height: 56,
    borderRadius: 28,
    backgroundColor: DARK,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  buttonText: { color: T.white, fontSize: 16, fontFamily: F.bodyBold },
});
