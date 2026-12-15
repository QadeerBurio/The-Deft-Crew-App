// app/src/components/AppAlert.js
// One styled popup for the whole app.
//
// installAppAlert() swaps React Native's Alert.alert for this popup, so every
// existing Alert.alert(title, message, buttons, options) call in the app shows
// the tdc design without changing those screens. Mount <AppAlertHost /> once
// at the root (App.js). If the host is not mounted yet, the native alert is used.
//
// Look is picked from the title / buttons:
//   error   → "Error", "Failed", "Invalid", ❌
//   success → "Success", "Saved", "Copied", "Verified", "Sent", ✅ 🎉
//   warning → "Required", "Limit", "Blocked", "Permission", "Login", ⚠️
//   danger  → any button with style 'destructive'
//   confirm → 2+ buttons
//   info    → everything else
//
// Sound: open plays soundPopupOpen once (skipped if another sound started < 250 ms ago,
// e.g. an error sound right before an error popup); any close plays soundPopupClose once.
// Alert.alert(title, message, buttons, { sound: false }) shows it silently (copy popup).

import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Alert,
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Pressable,
  Animated,
  useWindowDimensions,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { color as T, font as F, MAX_FONT_SCALE } from "../theme/tokens";
import { holdTour, releaseTour } from "../engagement/tour/tourGate";
import { soundPopupOpen, soundPopupClose } from "../lib/tdcSounds";
import { msSinceLastSound } from "../lib/soundManager";
const DARK = T.ink;

const VARIANTS = {
  success: { icon: 'checkmark', color: T.success, bg: T.successBg },
  error: { icon: 'close', color: T.danger, bg: T.dangerBg },
  warning: { icon: 'alert', color: DARK, bg: T.yellowSoft },
  danger: { icon: 'warning-outline', color: T.danger, bg: T.dangerBg },
  confirm: { icon: 'help', color: DARK, bg: T.yellowSoft },
  info: { icon: 'information', color: DARK, bg: T.yellowSoft },
};

const nativeAlert = Alert.alert.bind(Alert);
let pushAlert = null; // set by the mounted host

// Emoji at the start / end of a title are dropped; the icon shows the mood.
const EDGE_EMOJI = /^(?:[☀-➿⬀-⯿ℹ‼⁉️‍\s]|[\uD83C-\uDBFF][\uDC00-\uDFFF])+|(?:[☀-➿⬀-⯿ℹ‼⁉️‍\s]|[\uD83C-\uDBFF][\uDC00-\uDFFF])+$/g;

function cleanTitle(t) {
  if (t == null) return '';
  const s = String(t).replace(EDGE_EMOJI, '').trim();
  return s || String(t).trim();
}

function sentenceCase(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function pickVariant(title, buttons) {
  const t = String(title || '').toLowerCase();
  if ((buttons || []).some((b) => b?.style === 'destructive')) return 'danger';
  if (/❌|\b(?:error|fail\w*|invalid|went wrong|unable|couldn|could not|denied|expired)\b/.test(t)
    || /\b(?:not|never)\s+(?:be\s+)?(?:saved|sent|cancelled|updated|claimed|redeemed|verified|submitted|copied|deleted|removed|completed)\b/.test(t)) return 'error';
  if (/\b(?:required|limit|blocked|locked|permission|login|sign in|missing|not connected|coming soon|notice|already|empty|disconnected)\b/.test(t)) return 'warning';
  if (/[✅🎉🚀]|\b(?:success\w*|saved|copied|verified|sent|submitted|done|added|updated|accepted|unblocked|removed|cancelled|declined|claimed|redeemed|deleted|completed)\b/u.test(t)) return 'success';
  if ((buttons || []).length >= 2) return 'confirm';
  return 'info';
}

let idSeq = 0;

function appAlert(title, message, buttons, options) {
  if (!pushAlert) return nativeAlert(title, message, buttons, options);
  const suppliedButtons = Array.isArray(buttons) ? buttons.filter(Boolean) : [];
  const list = suppliedButtons.length ? suppliedButtons : [{ text: 'OK' }];
  pushAlert({
    id: ++idSeq,
    title: cleanTitle(title),
    message: message == null ? '' : String(message),
    buttons: list,
    options: options || {},
    variant: pickVariant(title, list),
  });
}

export function installAppAlert() {
  if (Alert.alert !== appAlert) Alert.alert = appAlert;
}

export const showAppAlert = appAlert;

export function AppAlertHost() {
  const { width, height, fontScale } = useWindowDimensions();
  const [queue, setQueue] = useState([]);
  const current = queue[0] || null;

  // Hold the app tour while an alert is on screen
  useEffect(() => {
    if (current) holdTour("app-alert");
    else releaseTour("app-alert");
    return () => releaseTour("app-alert");
  }, [current]);
  const fade = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.94)).current;
  const busyRef = useRef(false);
  const currentRef = useRef(null);
  currentRef.current = current;

  useEffect(() => {
    pushAlert = (a) => setQueue((q) => [...q, a]);
    return () => {
      pushAlert = null;
    };
  }, []);

  useEffect(() => {
    if (!current) return;
    busyRef.current = false;
    if (current.options?.sound !== false && msSinceLastSound() > 250) soundPopupOpen();
    fade.setValue(0);
    scale.setValue(0.94);
    const animation = Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 140, useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, friction: 8, tension: 140, useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [current, fade, scale]);

  const finish = useCallback(
    (cb) => {
      if (busyRef.current) return;
      busyRef.current = true;
      if (currentRef.current?.options?.sound !== false) soundPopupClose();
      Animated.timing(fade, { toValue: 0, duration: 110, useNativeDriver: true }).start(() => {
        setQueue((q) => q.slice(1));
        // run after the popup is gone, so a follow-up Alert or navigation works
        if (typeof cb === 'function') setTimeout(() => {
          try { cb(); } catch (e) { console.log('[AppAlert] button error', e?.message); }
        }, 0);
      });
    },
    [fade]
  );

  const onBackdrop = useCallback(() => {
    if (!current) return;
    const { buttons, options } = current;
    const cancelBtn = buttons.find((b) => b.style === 'cancel');
    if (cancelBtn) return finish(cancelBtn.onPress);
    if (buttons.length === 1 && buttons[0].style !== 'destructive') return finish(buttons[0].onPress);
    if (options.cancelable) return finish(options.onDismiss);
  }, [current, finish]);

  // Android back always closes the popup: the cancel action if there is one,
  // otherwise it just dismisses (no other button's action runs).
  const onBack = useCallback(() => {
    if (!current) return;
    const { buttons, options } = current;
    const cancelBtn = buttons.find((b) => b.style === 'cancel');
    if (cancelBtn) return finish(cancelBtn.onPress);
    if (buttons.length === 1 && buttons[0].style !== 'destructive') return finish(buttons[0].onPress);
    return finish(options.onDismiss);
  }, [current, finish]);

  if (!current) return null;

  const v = VARIANTS[current.variant] || VARIANTS.info;
  const { buttons } = current;
  const stacked = buttons.length > 2 || (buttons.length > 1 && (fontScale >= 1.35 || width < 350));
  const ordered = buttons.length > 2
    ? buttons
    : [...buttons.filter((b) => b.style === 'cancel'), ...buttons.filter((b) => b.style !== 'cancel')];
  const icon = current.variant === 'danger' && /\b(?:delete|remove)\b/i.test(current.title) ? 'trash-outline' : v.icon;

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onBack}
    >
      <Animated.View style={[styles.backdrop, { opacity: fade }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onBackdrop} accessible={false} />
        <Animated.View accessibilityViewIsModal style={[styles.card, { width: Math.min(width - 48, 380), maxHeight: height * 0.85, transform: [{ scale }] }]}>
          <ScrollView bounces={false} style={styles.content} contentContainerStyle={styles.contentInner}>
            <View style={styles.headingRow}>
              <View style={[styles.iconWrap, { backgroundColor: v.bg }]}>
                <Ionicons name={icon} size={24} color={v.color} />
              </View>
              {!!current.title && (
                <Text style={styles.title} maxFontSizeMultiplier={MAX_FONT_SCALE} accessibilityRole="header">
                  {sentenceCase(current.title)}
                </Text>
              )}
            </View>
            {!!current.message && (
              <Text style={styles.message} maxFontSizeMultiplier={MAX_FONT_SCALE}>{current.message}</Text>
            )}

            <View style={[styles.btnRow, stacked && styles.btnCol]}>
              {ordered.map((b, i) => {
                const isCancel = b.style === 'cancel';
                const secondary = isCancel || (ordered.length === 2 && i === 0 && ordered[1].style !== 'cancel');
                const isDanger = b.style === 'destructive';
                const btnStyle = isDanger ? styles.btnDanger : secondary ? styles.btnGhost : styles.btnPrimary;
                const txtStyle = isDanger ? styles.btnDangerText : secondary ? styles.btnGhostText : styles.btnPrimaryText;
                return (
                  <TouchableOpacity
                    key={`${b.text || 'btn'}-${i}`}
                    activeOpacity={0.85}
                    style={[styles.btn, btnStyle, !stacked && { flex: 1 }]}
                    onPress={() => finish(b.onPress)}
                    accessibilityRole="button"
                  >
                    <Text style={[txtStyle, styles.btnText]} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                      {sentenceCase(String(b.text || 'OK'))}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: T.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  card: {
    backgroundColor: T.paper,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: T.line,
    shadowColor: T.ink,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.16,
    shadowRadius: 22,
    elevation: 8,
  },
  content: { flexGrow: 0, flexShrink: 1 },
  contentInner: { padding: 20 },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconWrap: {
    width: 46,
    height: 46,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    flex: 1,
    fontSize: 21,
    fontFamily: F.heading,
    color: DARK,
    letterSpacing: -0.3,
  },
  message: {
    marginTop: 12,
    fontSize: 15,
    fontFamily: F.body,
    lineHeight: 22,
    color: T.ink,
  },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 20 },
  btnCol: { flexDirection: 'column' },
  btn: {
    minHeight: 50,
    paddingVertical: 10,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  // primary = tdc yellow; destructive = solid red with white text (clearly different);
  // cancel = sand outline
  btnPrimary: { backgroundColor: T.yellow },
  btnDanger: { backgroundColor: T.danger },
  btnGhost: { backgroundColor: T.sand, borderWidth: 1, borderColor: T.line },
  btnText: { textAlign: 'center' },
  btnPrimaryText: { color: DARK, fontSize: 15, fontFamily: F.bodyBold },
  btnDangerText: { color: T.white, fontSize: 15, fontFamily: F.bodyBold },
  btnGhostText: { color: DARK, fontSize: 15, fontFamily: F.bodyBold },
});

export default AppAlertHost;
