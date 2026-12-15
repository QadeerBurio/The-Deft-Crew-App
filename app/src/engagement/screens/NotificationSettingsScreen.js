// app/src/engagement/screens/NotificationSettingsScreen.js
import LoadingRing from "../../ui/LoadingRing";
import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Switch,
  ScrollView,
  TouchableOpacity,
  Linking,
  Animated,
  Platform,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from "../../ui/FlatGradient"; // flat fills, no gradients (design system)
import { useNavigation } from '@react-navigation/native';
import Dot from '../components/Dot';
import engagementApi from '../api/engagementApi';
import api from '../../api/api';
import {
  registerForPushNotificationsAsync,
  savePushTokenToServer,
} from '../../utils/pushNotifications';

import { color as T, font as F, MAX_FONT_SCALE } from "../../theme/tokens";
import { ScreenHeader, Skeleton } from "../../ui";
import { plainError } from "../../utils/plainError";
import useFlag from "../../hooks/useFlag";
import PushPermissionRow from "../../push/PushPermissionRow";
import NotifModes from "../../push/NotifModes";
// What went wrong with the push test, in plain words (the server's codes are not shown).
// data: GET /notification/test-push → { ok, problem, results: [{ ticket, receipt, error }] }
export function pushTestMessage(data) {
  if (data?.problem === "NO_TOKEN" || data?.problem === "NO_VALID_TOKEN") {
    return "this account has no phone saved for notifications yet. open the installed tdc app (not expo go), log in and allow notifications, then try again.";
  }
  const results = Array.isArray(data?.results) ? data.results : [];
  const failed = results.filter((r) => r.ticket !== "ok" || r.receipt === "error");
  const okCount = results.length - failed.length;
  const codes = new Set(failed.map((r) => r.error));
  if (["InvalidCredentials", "MismatchSenderId", "UNAUTHORIZED"].some((c) => codes.has(c))) {
    return "notifications aren't set up on our side for this version of the app yet. we're on it, please try again later.";
  }
  if (failed.length && failed.every((r) => r.error === "DeviceNotRegistered")) {
    return okCount
      ? `it was sent to ${okCount} of ${results.length} devices. an older install on this account no longer gets notifications, that's fine.`
      : "this phone's notification registration has expired. close tdc completely, open it again, then try the test again.";
  }
  if (okCount) return `it was sent to ${okCount} of ${results.length} devices. one didn't get it, try the test again in a minute.`;
  return "the test didn't go through. make sure notifications are allowed for tdc, then try again.";
}

// Re-saves this device's push token, then asks the server to push to it.
// Shows what is wrong, in plain words, if the push can't be delivered.
async function runPushTest(setTesting) {
  setTesting(true);
  try {
    const token = await registerForPushNotificationsAsync();
    if (!token) {
      Alert.alert('no push token', 'allow notifications for tdc in phone settings, and test on the installed app, not Expo Go.');
      return;
    }
    const saved = await savePushTokenToServer(api, token);
    if (!saved?.ok) {
      Alert.alert('push test', "this phone couldn't be saved for notifications. check your connection and try again.");
      return;
    }
    Alert.alert('test sent', 'minimise the app now. 4 notifications arrive over ~15 seconds, each with its own emoji and sound: new offer, message, streak, like.');
    const { data } = await api.get('/notification/test-push', { timeout: 30000 });
    // full result for whoever reads the device log (adb logcat); tokens are cut short by the server
    console.warn('[push test]', JSON.stringify({ ok: data?.ok, problem: data?.problem, results: data?.results }));
    if (!data?.ok) {
      Alert.alert('push failed', pushTestMessage(data));
    } else if (data?.legacyDevices) {
      Alert.alert('old build on a device', data.note);
    }
  } catch (e) {
    Alert.alert('push test error', plainError(e, "the test didn't go through. please try again."));
  } finally {
    setTesting(false);
  }
}

const GOLD = T.yellow;
const DARK = T.ink;
const MUTED = T.textFaint;
const LIGHT = T.sand;
const BORDER = T.line;
const WHITE = T.white;

const ROWS = [
  {
    key: 'streaks',
    label: 'streaks',
    sub: 'your daily streak reminders',
    mood: 'sleepy',
    color: T.textFaint,
  },
  {
    key: 'dailyDrop',
    label: 'daily drop',
    sub: '7pm daily. one surprise.',
    mood: 'excited',
    color: T.yellow,
  },
  {
    key: 'deals',
    label: 'deals',
    sub: 'new discounts near you',
    mood: 'broke',
    color: T.yellow,
  },
  {
    key: 'jobsScholarships',
    label: 'jobs & scholarships',
    sub: 'matched to your cv',
    mood: 'shook',
    color: T.yellow,
  },
  {
    key: 'social',
    label: 'social',
    sub: 'likes, comments, mentions',
    mood: 'sus',
    color: T.yellow,
  },
  // one push per new post / confession / listing (grouped, max 10 a day, quiet at night)
  {
    key: 'posts',
    label: 'new posts',
    sub: 'when someone posts on campus',
    mood: 'excited',
    color: T.yellow,
  },
  {
    key: 'confessions',
    label: 'confessions',
    sub: 'new confessions at your university',
    mood: 'cheeky',
    color: T.yellow,
  },
  {
    key: 'skillshare',
    label: 'skillshare',
    sub: 'new skillshare listings',
    mood: 'sorted',
    color: T.yellow,
  },
  // chat message pushes (CHAT-1, flag chatPushV1): shown only when the server sends the switch, which it does only
  // for accounts with the flag
  {
    key: 'messages',
    label: 'messages',
    sub: 'new chat messages',
    mood: 'cheeky',
    color: T.yellow,
    pilotOnly: true,
  },
  // loyalty visits, a new discount tier, a reversed visit (FLAG_LOYALTY_V2): shown only when the server sends
  // the switch, which it does for students in the loyalty pilot
  {
    key: 'loyalty',
    label: 'loyalty',
    sub: 'visits and new discounts at your brands',
    mood: 'money',
    color: T.yellow,
    pilotOnly: true,
  },
];

// push targeting phase 2 (flag pushTargeting): "what tdc sends you", one switch per kind of push tdc sends to many
// students. Shown only with the flag on here and when the server sends the switches (it does only for students with
// the flag); missing on the server = on. Off: the screen exactly as before.
export const TDC_ROWS = [
  { key: 'dealsNearMe', label: 'deals near you', sub: 'new discounts close to you', mood: 'broke', color: T.yellow },
  { key: 'myCampus', label: 'your campus', sub: "what's on at your university", mood: 'excited', color: T.yellow },
  { key: 'events', label: 'events', sub: 'events you can go to', mood: 'excited', color: T.yellow },
  { key: 'rewards', label: 'rewards', sub: 'rewards you can claim', mood: 'money', color: T.yellow },
  { key: 'tdcNews', label: 'tdc news', sub: "what's new in tdc", mood: 'sorted', color: T.yellow },
];

// ─── Single pref row ────────────────────────────────────────────────────
const PrefRow = ({ row, value, onToggle, index }) => {
  const fade = useRef(new Animated.Value(0)).current;
  const slide = useRef(new Animated.Value(12)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fade, {
        toValue: 1,
        duration: 320,
        delay: index * 45,
        useNativeDriver: true,
      }),
      Animated.timing(slide, {
        toValue: 0,
        duration: 320,
        delay: index * 45,
        useNativeDriver: true,
      }),
    ]).start();
  }, [index]);

  return (
    <Animated.View
      style={[
        styles.row,
        {
          opacity: fade,
          transform: [{ translateY: slide }],
        },
      ]}
    >
      <View style={styles.rowIconWrap}>
        <Dot mood={row.mood} size={26} animated={false} />
      </View>

      <View style={styles.rowBody}>
        <Text
          style={[
            styles.rowLabel,
            !value && styles.rowLabelOff,
          ]}
        >
          {row.label}
        </Text>
        <Text style={styles.rowSub} numberOfLines={1}>
          {row.sub}
        </Text>
      </View>

      <Switch
        value={value}
        onValueChange={onToggle}
        trackColor={{ false: T.line, true: T.ink }}
        thumbColor={Platform.OS === 'android' ? (value ? GOLD : WHITE) : undefined}
        ios_backgroundColor={T.line}
        accessibilityLabel={`${row.label} notifications`}
      />
    </Animated.View>
  );
};

// ─── Main screen ────────────────────────────────────────────────────────
export default function NotificationSettingsScreen() {
  const navigation = useNavigation();
  const [prefs, setPrefs] = useState({});
  const [osPermission, setOsPermission] = useState('undetermined');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    engagementApi
      .getNotificationPrefs()
      .then((res) => {
        setPrefs(res || {});
        setOsPermission(res?.osPermission || 'undetermined');
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const toggle = async (key, value) => {
    const prev = { ...prefs };
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    try {
      await engagementApi.updateNotificationPrefs({ [key]: value });
    } catch (e) {
      setPrefs(prev); // revert on error
    }
  };

  const [testing, setTesting] = useState(false);
  const reachOn = useFlag("pushReachV1") === true; // push reach: the row shows, with its words
  const askOn = useFlag("pushAskV2") === true || reachOn; // N-3: PushPermissionRow replaces the warning below
  const targetingOn = useFlag("pushTargeting") === true; // push targeting phase 2: "what tdc sends you"
  // N-5 (notifSettingsV2): the server sends "mode" only for accounts with the flag; then the modes and the digest
  // sit on top and the switches move under "fine-tune" (closed until tapped)
  const modesOn = !!prefs && typeof prefs.mode === 'string';
  const [fineTuneOpen, setFineTuneOpen] = useState(false);

  // the switches this account has (a pilot-only switch only when the server sends it)
  const rows = ROWS.filter((r) => !r.pilotOnly || (prefs && r.key in prefs));
  // phase 2: the category switches this account has (the flag on and the server sent them)
  const tdcRows = targetingOn ? TDC_ROWS.filter((r) => prefs && r.key in prefs) : [];
  // Count how many are ON
  const enabledCount = rows.filter((r) => prefs[r.key] !== false).length;
  const totalCount = rows.length;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <ScreenHeader title="notifications" onBack={() => navigation.goBack()} />

      {loading ? (
        <View style={{ padding: 16 }} accessibilityLabel="loading">
          <Skeleton rows={4} height={64} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          {/* ── HERO ─────────────────────────────────────────── */}
          <LinearGradient
            colors={[T.ink, T.ink]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.hero}
          >
            <View style={styles.heroTopRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.heroLabel}>your preferences</Text>
                <Text style={styles.heroAmount}>
                  {enabledCount}
                  <Text style={styles.heroSlash}>/{totalCount}</Text>
                </Text>
                <Text style={styles.heroSub}>turned on</Text>
              </View>

              <View style={styles.heroIconWrap}>
                <LinearGradient
                  colors={[GOLD + '30', GOLD + '10']}
                  style={styles.heroIconCircle}
                >
                  <Ionicons name="notifications" size={26} color={GOLD} />
                </LinearGradient>
              </View>
            </View>
          </LinearGradient>

          {/* ── OS PERMISSION WARNING ─────────────────────────── */}
          {/* N-3 (pushAskV2 on): this phone's own permission, with "turn on" or "turn on in settings" */}
          <PushPermissionRow />
          {!askOn && osPermission === 'denied' && (
            <TouchableOpacity
              style={styles.permissionRow}
              onPress={() => Linking.openSettings()}
              activeOpacity={0.85}
            >
              <View style={styles.permissionIconWrap}>
                <Ionicons name="alert-circle" size={20} color={T.danger} />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.permissionTitle}>
                  notifications are off
                </Text>
                <Text style={styles.permissionText}>
                  tap to enable them in settings.
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={T.danger} />
            </TouchableOpacity>
          )}

          {/* ── N-5: HOW OFTEN + DIGEST ──────────────────────── */}
          {modesOn && (
            <NotifModes
              mode={prefs.mode}
              digest={prefs.digest === true}
              onMode={(v) => toggle('mode', v)}
              onDigest={(v) => toggle('digest', v)}
            />
          )}

          {/* ── WHAT YOU GET ─────────────────────────────────── */}
          {modesOn ? (
            <TouchableOpacity
              style={[styles.sectionHeader, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}
              onPress={() => setFineTuneOpen((o) => !o)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityState={{ expanded: fineTuneOpen }}
              accessibilityLabel={`fine-tune, ${totalCount} switches`}
            >
              <Text style={styles.sectionTitle}>fine-tune · {totalCount}</Text>
              <Ionicons name={fineTuneOpen ? 'chevron-up' : 'chevron-down'} size={16} color={MUTED} />
            </TouchableOpacity>
          ) : (
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>what you get</Text>
              <View style={styles.sectionUnderline} />
            </View>
          )}

          {(!modesOn || fineTuneOpen) && (
          <View style={styles.card}>
            {rows.map((r, i) => (
              <PrefRow
                key={r.key}
                row={r}
                index={i}
                value={prefs[r.key] !== false}
                onToggle={(v) => toggle(r.key, v)}
              />
            ))}
          </View>
          )}

          {/* ── WHAT TDC SENDS YOU (push targeting phase 2) ──── */}
          {tdcRows.length > 0 && (
            <>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>what tdc sends you</Text>
                <View style={styles.sectionUnderline} />
              </View>
              <View style={styles.card}>
                {tdcRows.map((r, i) => (
                  <PrefRow
                    key={r.key}
                    row={r}
                    index={i}
                    value={prefs[r.key] !== false}
                    onToggle={(v) => toggle(r.key, v)}
                  />
                ))}
              </View>
            </>
          )}

          {/* ── PUSH TEST ─────────────────────────────────────── */}
          <TouchableOpacity
            style={styles.testBtn}
            onPress={() => runPushTest(setTesting)}
            disabled={testing}
            activeOpacity={0.85}
          >
            {testing ? (
              <LoadingRing color={DARK} />
            ) : (
              <>
                <Ionicons name="paper-plane" size={16} color={DARK} />
                <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.testBtnText}>send me a test notification</Text>
              </>
            )}
          </TouchableOpacity>

          {/* ── INFO NOTE ─────────────────────────────────────── */}
          <View style={styles.note}>
            <MaterialCommunityIcons
              name="shield-check-outline"
              size={16}
              color={MUTED}
            />
            <Text style={styles.noteText}>
              we only send what matters. max 2 a week.
            </Text>
          </View>

          <View style={{ height: 40 }} />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

// ─── Styles ────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  testBtn: {
    marginTop: 16,
    height: 48,
    borderRadius: 14,
    backgroundColor: GOLD,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  testBtnText: { color: DARK, fontFamily: F.bodyBold, fontSize: 14 },
  container: { flex: 1, backgroundColor: WHITE },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  headerBtn: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: LIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 17,
    fontFamily: F.bodyBold,
    color: DARK,
    letterSpacing: -0.2,
  },

  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: { fontSize: 13, color: MUTED, fontFamily: F.bodySemi },

  scroll: { paddingBottom: 20 },

  // ── Hero ─────────────────────────────────────────────────────────
  hero: {
    margin: 16,
    padding: 22,
    borderRadius: 22,
    overflow: 'hidden',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  heroLabel: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.55)',
    textTransform: 'none',
    letterSpacing: 1.4,
    fontFamily: F.bodyBold,
  },
  heroAmount: {
    fontSize: 42,
    color: T.white,
    fontFamily: F.heading,
    marginTop: 4,
    letterSpacing: -1.2,
  },
  heroSlash: {
    fontSize: 22,
    color: 'rgba(255,255,255,0.35)',
    fontFamily: F.heading,
  },
  heroSub: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.55)',
    fontFamily: F.bodySemi,
    marginTop: 2,
  },
  heroIconWrap: { marginTop: 2 },
  heroIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: GOLD + '40',
  },

  // ── Permission banner ────────────────────────────────────────────
  permissionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: T.dangerBg,
    marginHorizontal: 16,
    marginBottom: 20,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: T.dangerBg,
  },
  permissionIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: T.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permissionTitle: {
    fontSize: 13,
    fontFamily: F.bodyBold,
    color: T.danger,
    letterSpacing: -0.1,
  },
  permissionText: {
    fontSize: 12,
    color: T.danger,
    fontFamily: F.bodyMedium,
    marginTop: 1,
  },

  // ── Section header ──────────────────────────────────────────────
  sectionHeader: {
    paddingHorizontal: 20,
    marginTop: 4,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 15,
    fontFamily: F.bodyBold,
    color: DARK,
    letterSpacing: -0.2,
    textTransform: 'lowercase',
  },
  sectionUnderline: {
    width: 32,
    height: 3,
    borderRadius: 2,
    backgroundColor: GOLD,
    marginTop: 6,
  },

  // ── Card + rows ─────────────────────────────────────────────────
  card: {
    marginHorizontal: 16,
    borderRadius: 18,
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER,
    overflow: 'hidden',
    shadowColor: T.ink,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  rowIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: LIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  rowBody: { flex: 1, marginRight: 10 },
  rowLabel: {
    fontSize: 14,
    fontFamily: F.bodyBold,
    color: DARK,
    letterSpacing: -0.1,
    textTransform: 'lowercase',
  },
  rowLabelOff: { color: T.textFaint },
  rowSub: {
    fontSize: 11.5,
    color: MUTED,
    fontFamily: F.bodyMedium,
    marginTop: 2,
  },

  // ── Bottom note ─────────────────────────────────────────────────
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 20,
    marginHorizontal: 24,
  },
  noteText: {
    fontSize: 11.5,
    color: MUTED,
    fontFamily: F.bodySemi,
    letterSpacing: 0.1,
  },
});