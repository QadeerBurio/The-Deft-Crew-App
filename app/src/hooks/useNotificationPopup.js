// hooks/useNotificationPopup.js
import { useState, useCallback, useContext, useEffect, useRef } from 'react';
import { AuthContext } from '../context/AuthContext';
import { playSound } from '../lib/soundManager';
import { styleNotification } from '../utils/notificationStyle';
import { navigationRef } from '../navigation/navigationRef';
import { jobTarget } from '../utils/jobRoutes';
import { navigateAnywhere } from "../navigation/routes";

export const useNotificationPopup = () => {
  const { token, user, updateUnreadCount } = useContext(AuthContext);
  const accountId = String(user?._id || user?.id || '');
  const [queue, setQueue] = useState([]);
  const currentNotification = queue.find(item => item.accountId === accountId)?.notification || null;
  const bannerVisible = !!currentNotification;
  const lastPlayed = useRef(null);

  useEffect(() => {
    setQueue(items => items.filter(item => item.accountId === accountId));
  }, [accountId]);

  useEffect(() => {
    if (!currentNotification || lastPlayed.current === currentNotification) return;
    lastPlayed.current = currentNotification;
    try {
      playSound(currentNotification.soundKey || 'tdc_push_default');
    } catch (e) {
      console.log('[useNotificationPopup] sound error:', e?.message);
    }
    if (token && updateUnreadCount) updateUnreadCount(token);
  }, [currentNotification, token, updateUnreadCount]);

  const showNotificationBanner = useCallback((raw) => {
    const notification = styleNotification(raw || {});
    setQueue(items => [...items, { accountId, notification }]);
  }, [accountId]);

  const dismissBanner = useCallback(() => {
    if (currentNotification) setQueue(items => items.filter(item => item.notification !== currentNotification));
  }, [currentNotification]);

  // ✅ Navigate on tap — this is the missing piece for deep-linking
  const handleBannerPress = useCallback(
    (notification) => {
      const n = notification || currentNotification;
      if (!n) return dismissBanner();

      const data = n.metadata || n.data || {};
      const route =
        n.screenToOpen ||
        data.screen ||
        data.route ||
        n.metadata?.screen ||
        null;

      const params = {
        ...(data.params || n.metadata?.params || {}),
        ...(data.offerId ? { offerId: data.offerId } : {}),
        ...(data.listingId ? { listingId: data.listingId, id: data.listingId } : {}),
        ...(data.matchId ? { matchId: data.matchId } : {}),
        ...(data.conversationId ? { conversationId: data.conversationId } : {}),
        ...(data.postId ? { postId: data.postId } : {}),
        ...(data.userId ? { userId: data.userId } : {}),
      };

      dismissBanner();

      if (route && navigationRef?.isReady?.()) {
        setTimeout(() => {
          try {
            // job notifications (old names TDCCareers / MyApplications included) open the job
            const t = jobTarget(route, params, data);
            navigateAnywhere(navigationRef, t.route, t.params);
            console.log('[useNotificationPopup] navigated →', t.route, t.params);
          } catch (e) {
            console.warn('[useNotificationPopup] nav failed:', e.message);
          }
        }, 250);
      }
    },
    [currentNotification, dismissBanner]
  );

  const addNotification = useCallback(
    (notification) => {
      const data = notification.data || {};
      const formattedNotif = {
        _id: notification._id || `local-${Date.now()}`,
        title: notification.title || 'New Notification',
        description: notification.description || notification.body || '',
        type: notification.type || 'System',
        soundKey: notification.soundKey || data.soundKey || null,
        mood:
          notification.mood ||
          data.mood ||
          notification.request?.content?.data?.mood ||
          'sorted',
        iconUrl:
          notification.iconUrl ||
          data.iconUrl ||
          notification.request?.content?.data?.iconUrl ||
          null,
        time: notification.time || 'Just now',
        link: notification.link || data.link || null,
        conversationId:
          notification.conversationId || data.conversationId || null,
        screenToOpen:
          notification.screenToOpen || data.screen || data.route || null,
        metadata: notification.metadata || data,
        createdAt: notification.createdAt || new Date().toISOString(),
        isRead: false,
      };
      showNotificationBanner(styleNotification(formattedNotif));
    },
    [showNotificationBanner]
  );

  return {
    bannerVisible,
    currentNotification,
    showNotificationBanner,
    dismissBanner,
    handleBannerPress,
    addNotification,
  };
};