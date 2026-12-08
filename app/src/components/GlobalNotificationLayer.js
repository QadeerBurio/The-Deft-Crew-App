// app/src/components/GlobalNotificationLayer.js
// FIXED: Handles both foreground push and background/killed app notifications

import React, { useContext, useEffect, useCallback, useRef } from 'react';
import { AppState } from 'react-native';
import { AuthContext } from '../context/AuthContext';
import { useNotifications, resetNotificationBaseline } from '../hooks/useNotifications';
import { useNotificationPopup } from '../hooks/useNotificationPopup';
import NotificationBanner from './NotificationBanner';
import { openTarget } from '../guest/accountRoutes';
import * as Notifications from 'expo-notifications';
import { onRedemptionPush } from '../analytics/metaRedemptions';
import { reportPushOpened } from '../utils/pushOpened';
import { loyaltyChanged } from '../api/loyaltyApi';
import { isLoyaltyMoment, fromNotificationData as loyaltyMoment } from '../loyalty/celebrations';
import RewardCelebration from './RewardCelebration';
import RewardAnnouncementModal from './RewardAnnouncementModal';
import {
  claimNotificationResponse,
  getRouteFromNotificationData,
} from '../utils/pushNotifications';

// Long enough that the 10s poller doesn't re-show a push already on screen
const DEDUPE_WINDOW_MS = 5 * 60 * 1000;

// App open → only the TDC in-app popup. Set here (on mount) as well as in
// App.js so it always wins, even if an older App.js handler is still around.
export default function GlobalNotificationLayer() {
  const { token, user, isGuest, updateUnreadCount } = useContext(AuthContext);
  const accountId = String(user?._id || user?.id || '');
  const appStateRef = useRef(AppState.currentState);

  const {
    bannerVisible,
    currentNotification,
    handleBannerPress,
    dismissBanner,
    addNotification,
  } = useNotificationPopup();

  // ── Deduplication ──
  const seenRef = useRef(new Map());
  const isDuplicate = useCallback((id) => {
    if (!id) return false;
    const now = Date.now();
    const seen = seenRef.current;

    // Clean old entries
    for (const [k, t] of seen) {
      if (now - t > DEDUPE_WINDOW_MS) seen.delete(k);
    }

    if (seen.has(id)) {
      console.log('[GlobalNotificationLayer] Duplicate skipped:', id);
      return true;
    }
    seen.set(id, now);
    return false;
  }, []);

  // Conversations that just got a system push (avoid a 2nd in-app popup
  // when the 10s message poller notices the same message)
  const recentChatPushRef = useRef(new Map());

  // ── Handle new notification from polling ──
  const handleNewNotification = useCallback((notification) => {
    const convId = notification?.conversationId ? String(notification.conversationId) : null;
    if (convId && String(notification?.type).toLowerCase() === 'message') {
      const t = recentChatPushRef.current.get(convId);
      if (t && Date.now() - t < DEDUPE_WINDOW_MS) return;
    }
    if (isDuplicate(notification?._id)) return;
    // a loyalty moment (reward unlocked / used) found by polling: the celebration, once per reward
    if (isLoyaltyMoment(notification?.metadata)) {
      loyaltyChanged(notification.metadata.brandId || null);
      loyaltyMoment(notification.metadata).catch(() => {});
      return;
    }
    addNotification(notification);
  }, [addNotification, isDuplicate]);

  // ── Polling hook (works when app is open) ──
  useNotifications(handleNewNotification);

  // ═══════════════════════════════════════════════════════════════
  // FOREGROUND: Listen for push notifications while app is open
  // ═══════════════════════════════════════════════════════════════
  useEffect(() => {
    console.log('[GlobalNotificationLayer] Setting up foreground listener...');
    // The foreground handler is set once, in App.js (the only owner).

    const sub = Notifications.addNotificationReceivedListener((notification) => {
      // Skip if guest
      if (!token || isGuest) {
        console.log('[GlobalNotificationLayer] Guest - skipping notification');
        return;
      }

      const content = notification?.request?.content || {};
      const data = content.data || {};
      if (data.recipientId && String(data.recipientId) !== accountId &&
          (isLoyaltyMoment(data) || ['reward_available', 'points_reward_used'].includes(data.event))) return;

      // "payment successful." → report the redemption to Meta (consent and switch checked there)
      onRedemptionPush(data);
      // a redemption or a loyalty visit: the loyalty cards on screen reload ("1 of 2 visits" → "2 of 2")
      if (data.type === 'loyalty' || data.type === 'redemption' || data.pushType === 'redemption') loyaltyChanged(data.brandId || null);
      // "reward unlocked" (confetti) / "reward used, you saved PKR X": once per reward (loyalty/celebrations.js)
      // Only while the app is on screen. Otherwise the phone shows it.
      if (AppState.currentState !== 'active') return;

      // Safety net: if the phone still put it in the tray, remove it,
      // so the user only sees the in-app popup.
      const reqId = notification?.request?.identifier;
      if (reqId) {
        Notifications.dismissNotificationAsync(reqId).catch(() => {});
      }

      // Generate unique ID for deduplication
      const id =
        data.notificationId ||
        `push-${notification?.request?.identifier || Date.now()}`;

      console.log('[GlobalNotificationLayer] Foreground push received:', {
        id,
        title: content.title,
        type: data.type,
        mood: data.mood,
      });

      // App is open: show the TDC in-app popup (the system popup is hidden
      // in App.js). Same title, emoji, mood icon and sound as outside the app.
      if (isDuplicate(id)) return;
      if (data.conversationId) {
        recentChatPushRef.current.set(String(data.conversationId), Date.now());
      }

      if (isLoyaltyMoment(data)) {
        loyaltyMoment(data).catch(() => {});
        if (token && updateUnreadCount) updateUnreadCount(token);
        return;
      }
      addNotification({
        _id: id,
        title: content.title || 'notification',
        description: content.body || '',
        type: data.type || 'System',
        mood: data.mood || 'sorted',
        soundKey: data.soundKey || null,
        iconUrl: data.iconUrl || null,
        link: data.link || null,
        conversationId: data.conversationId || null,
        screenToOpen: data.route || data.screen || null,
        metadata: data,
        createdAt: new Date().toISOString(),
      });

      if (token && typeof updateUnreadCount === 'function') {
        try { updateUnreadCount(token); } catch {}
      }
    });

    return () => {
      console.log('[GlobalNotificationLayer] Removing foreground listener');
      sub.remove();
    };
  }, [accountId, isGuest, isDuplicate, addNotification, token, updateUnreadCount]);

  // ═══════════════════════════════════════════════════════════════
  // BACKGROUND TAP: Handle notification tap (app was background/killed)
  // ═══════════════════════════════════════════════════════════════
  useEffect(() => {
    console.log('[GlobalNotificationLayer] Setting up tap listener...');

    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const content = response?.notification?.request?.content || {};
      const data = content.data || {};
      
      console.log('[GlobalNotificationLayer] Notification tapped:', {
        title: content.title,
        data,
      });

      if (!claimNotificationResponse(response)) return;
      onRedemptionPush(data);
      if (token && !isGuest && (!data.recipientId || String(data.recipientId) === accountId)) {
        loyaltyMoment(data).catch(() => {});
      }
      reportPushOpened(data); // N-6: only pushes that carry a pushLogId (pushOpenTracking)

      const { route, params } = getRouteFromNotificationData(data);
      openTarget(route, params); // guest + login-only route → sign in first, then continue
    });

    return () => {
      console.log('[GlobalNotificationLayer] Removing tap listener');
      sub.remove();
    };
  }, [accountId, isGuest, token]);

  // ═══════════════════════════════════════════════════════════════
  // APP STATE: Reset baseline when app comes to foreground
  // This catches notifications that arrived while app was in background
  // ═══════════════════════════════════════════════════════════════
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextAppState;

      // App returned to foreground
      if (/inactive|background/.test(prevState || '') && nextAppState === 'active') {
        console.log('[GlobalNotificationLayer] App foregrounded - resetting baseline');
        
        // Reset the polling baseline so we catch any missed notifications
        if (token && !isGuest) {
          resetNotificationBaseline();
        }
      }
    });

    return () => subscription.remove();
  }, [token, isGuest]);

  // ═══════════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════════
  const reward = currentNotification?.metadata?.event === 'reward_available';
  const visible = bannerVisible && !!token && !isGuest;
  return (
    <>
      {reward ? (
        <RewardAnnouncementModal
          visible={visible}
          notification={currentNotification}
          onClose={dismissBanner}
          onRedeem={() => {
            dismissBanner();
            openTarget('Rewards', currentNotification.metadata.params);
          }}
        />
      ) : (
        <NotificationBanner
          visible={visible}
          notification={currentNotification}
          onPress={handleBannerPress}
          onDismiss={dismissBanner}
        />
      )}
      {!!token && !isGuest && <RewardCelebration key={accountId} paused={reward && visible} />}
    </>
  );
}