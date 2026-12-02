// app/src/engagement/components/CelebrationPopup.js
// Clean black card. Single popup. Auto-closes, then triggers onClosed.

import React, { useEffect, useRef, useCallback, useState } from 'react';
import useFlag from '../../hooks/useFlag'; // P5-3 (celebrationsPlus)
import {
  Modal,
  Text,
  TouchableOpacity,
  StyleSheet,
  Pressable,
  Animated,
  StatusBar,
} from 'react-native';
import Dot from './Dot';
import { pop, success as hapticSuccess } from '../utils/haptics';

import { color as T, font as F, MAX_FONT_SCALE } from "../../theme/tokens";
const GOLD = T.yellow;
const BLACK = T.ink;
const WHITE = T.white;
const MUTED = '#8b8b8b';

const AUTO_CLOSE_MS = 3000;

// P5-3 (flag celebrationsPlus): which celebrations get a "share" button, and the share card it opens (ui/ShareCard)
export function shareCardFor(popup) {
  if (!popup) return null;
  if (popup.kind === 'tier_unlocked') return { variant: 'levelUp', data: { level: popup.meta?.tierId || '' } };
  if (popup.kind === 'badge' && popup.payload?.badgeId === 'feature_resume') return { variant: 'resumeReady', data: {} };
  return null;
}

export default function CelebrationPopup({ popup, onClose, onNotNow, onClosed }) {
  const plus = useFlag('celebrationsPlus') === true;
  const share = plus ? shareCardFor(popup) : null;
  const hasShare = !!share;
  const [shareOpen, setShareOpen] = useState(false);
  const scale = useRef(new Animated.Value(0.92)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const firedRef = useRef(false);
  const timerRef = useRef(null);
  const shownIdRef = useRef(null); // 👈 guards against double-show

  // Stable close handler (defined BEFORE the effect)
  const handleClose = useCallback(
    (fn) => {
      if (firedRef.current) return;
      firedRef.current = true;

      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }

      Animated.parallel([
        Animated.timing(scale, {
          toValue: 0.92,
          duration: 150,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: 150,
          useNativeDriver: true,
        }),
      ]).start(() => {
        try {
          fn?.();
          onClosed?.(); // fires ONLY after popup fully hidden
        } catch (e) {
          console.log('[CelebrationPopup] close error:', e?.message);
        }
      });
    },
    [onClosed, scale, opacity]
  );

  useEffect(() => {
    if (!popup) return;

    // ✅ Only animate ONCE per popup identity
    const id = popup.id ?? popup.line ?? 'default';
    if (shownIdRef.current === id) return;
    shownIdRef.current = id;

    firedRef.current = false;
    scale.setValue(0.92);
    opacity.setValue(0);
    hapticSuccess();

    Animated.parallel([
      Animated.spring(scale, {
        toValue: 1,
        friction: 7,
        tension: 60,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start();

    // Auto-close after delay (P5-3: not when it can be shared; then the student closes it)
    if (!hasShare) {
      timerRef.current = setTimeout(() => {
        handleClose(onNotNow || onClose);
      }, AUTO_CLOSE_MS);
    }

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [popup, handleClose, onNotNow, onClose, scale, opacity, hasShare]);

  if (!popup) return null;

  const handleCta = () => {
    pop();
    handleClose(onClose);
  };

  const handleNotNow = () => {
    handleClose(onNotNow || onClose);
  };

  const handleBackdrop = () => {
    handleClose(onNotNow || onClose);
  };

  return (
    <Modal
      visible
      transparent
      animationType="none"
      onRequestClose={handleBackdrop}
      statusBarTranslucent
    >
      <StatusBar barStyle="light-content" backgroundColor="transparent" />
      <Pressable style={styles.backdrop} onPress={handleBackdrop}>
        <Animated.View
          style={[styles.card, { opacity, transform: [{ scale }] }]}
          onStartShouldSetResponder={() => true}
        >
          <Dot mood={popup.mood || 'sorted'} size={110} />

          <Text style={styles.line}>{popup.line || 'sorted.'}</Text>

          <TouchableOpacity
            style={styles.ctaBtn}
            onPress={handleCta}
            activeOpacity={0.85}
          >
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.ctaText}>{popup.cta?.label || 'ok'}</Text>
          </TouchableOpacity>

          {hasShare && (
            <TouchableOpacity
              style={styles.shareBtn}
              onPress={() => { if (timerRef.current) clearTimeout(timerRef.current); setShareOpen(true); }}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="share it"
            >
              <Text style={styles.notNowText}>share it</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.notNowBtn}
            onPress={handleNotNow}
            activeOpacity={0.7}
          >
            <Text style={styles.notNowText}>not now</Text>
          </TouchableOpacity>
        </Animated.View>
      </Pressable>
      {/* P5-3: the share card, inside this modal (one modal on top of another works this way on iOS); loaded only now */}
      {shareOpen && share && React.createElement(require('../../ui/ShareCard').default, {
        visible: true,
        variant: share.variant,
        data: share.data,
        onClose: () => { setShareOpen(false); handleClose(onClose); },
      })}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: T.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: BLACK,
    borderRadius: 24,
    paddingHorizontal: 28,
    paddingTop: 32,
    paddingBottom: 24,
    alignItems: 'center',
    width: '100%',
    maxWidth: 360,
    borderWidth: 1,
    borderColor: T.line,
    shadowColor: T.ink,
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 10 },
    elevation: 2,
  },
  line: {
    fontSize: 16,
    fontFamily: F.bodyBold,
    color: WHITE,
    textAlign: 'center',
    marginTop: 20,
    marginBottom: 24,
    lineHeight: 22,
    letterSpacing: -0.2,
  },
  ctaBtn: {
    backgroundColor: GOLD,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 14,
    width: '100%',
    alignItems: 'center',
  },
  ctaText: {
    fontSize: 15,
    fontFamily: F.bodyBold,
    color: BLACK,
    letterSpacing: 0.3,
    textTransform: 'lowercase',
  },
  notNowBtn: {
    marginTop: 12,
    paddingVertical: 8,
  },
  // P5-3: 44 pt to touch (P5-7)
  shareBtn: {
    marginTop: 12,
    minHeight: 44,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  notNowText: {
    fontSize: 13,
    color: MUTED,
    fontFamily: F.bodySemi,
    textTransform: 'lowercase',
  },
});