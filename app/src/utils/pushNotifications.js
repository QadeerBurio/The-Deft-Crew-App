// app/src/utils/pushNotifications.js
// Push setup for TDC: Android channels, permission, Expo token, tap routing.
//
// Rules that make notifications show OUTSIDE the app (background / killed):
//   • Android channels must exist BEFORE the first push arrives, so we create
//     them at app start (see setupAndroidChannels call in App.js), not after login.
//   • The channelId sent by the backend must be one of the IDs below.
//   • Channel importance MAX/HIGH = heads-up popup. Android freezes a channel's
//     settings after first creation, so reinstall the app after changing them.
//   • The foreground handler lives ONLY in App.js.

import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { jobTarget } from './jobRoutes';
import { navigateAnywhere, pathTo } from "../navigation/routes";

// ═══════════════════════════════════════════════════════════════
// ANDROID CHANNELS: one per sound
// On Android a background/killed notification plays the sound of its
// channel, not a per-message sound. So every sound the in-app banner can
// play (see lib/tdcSounds.js playSoundForNotification) gets its own
// channel "snd_<sound>". The backend (utils/pushNotification.js
// resolveSoundKey) picks the same sound with the same rule, so the
// notification outside the app sounds exactly like the one inside.
// Every file below must also be listed in app.json → expo-notifications → sounds.
// ═══════════════════════════════════════════════════════════════
const SOUND_CHANNELS = {
  // mood sounds (used first, same as in-app)
  tdc_mood_sorted:     'Sorted',
  tdc_mood_excited:    'Excited',
  tdc_mood_panic:      'Panic',
  tdc_mood_broke:      'Broke',
  tdc_mood_sleepy:     'Sleepy',
  tdc_mood_shook:      'Shook',
  tdc_mood_sus:        'Sus',
  tdc_mood_cheeky:     'Cheeky',
  tdc_mood_rs:         'Rs',
  // type sounds (used when the mood has no sound)
  tdc_push_default:    'General',
  tdc_push_deal:       'Deals & offers',
  tdc_push_message:    'Messages',
  tdc_push_internship: 'Jobs & internships',
  tdc_push_reminder:   'Reminders',
  tdc_push_points:     'Points',
  tdc_push_streak:     'Streaks',
  tdc_push_confession: 'Confessions',
  tdc_push_event:      'Events',
  tdc_push_level_up:   'Level up',
  tdc_like:            'Likes',
  tdc_nope:            'Declined',
};

// v2 IDs: fresh channels so no old/broken channel keeps the wrong sound
export const channelForSound = (soundKey) => `tdc2_${soundKey}`;

// Sent with the push token so the backend knows this build has the snd_* channels
export const CHANNEL_SET = 'snd_v2';

// Old channel IDs from earlier builds. Removed so Settings stays clean.
const LEGACY_CHANNELS = [
  'engagement', 'default', 'messages', 'deals', 'jobs', 'reminders',
  'points', 'streaks', 'confessions', 'events', 'levelup',
  // v1 sound channels (may have been created before the sounds were bundled)
  ...Object.keys(SOUND_CHANNELS).map((k) => `snd_${k}`),
];

let channelsPromise = null;

// Old channels never come back once removed, so the removal runs once per channel set
// (CHANNEL_SET), not on every start (32 native calls).
const LEGACY_CLEANED_KEY = 'tdc.legacyChannelsCleaned';

export function setupAndroidChannels() {
  if (Platform.OS !== 'android') return Promise.resolve();
  if (channelsPromise) return channelsPromise;

  channelsPromise = (async () => {
    for (const [soundKey, name] of Object.entries(SOUND_CHANNELS)) {
      const id = channelForSound(soundKey);
      try {
        await Notifications.setNotificationChannelAsync(id, {
          name: `tdc · ${name}`,
          importance: Notifications.AndroidImportance.MAX, // heads-up popup
          sound: `${soundKey}.wav`,                         // from res/raw (app.json sounds)
          vibrationPattern: [0, 250, 250, 250],
          enableVibrate: true,
          lightColor: '#f9c349',
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
          showBadge: true,
        });
      } catch (e) {
        console.warn(`[push] channel "${id}" failed:`, e?.message);
      }
    }

    let cleaned = null;
    try { cleaned = await AsyncStorage.getItem(LEGACY_CLEANED_KEY); } catch (e) { console.warn("[push] reading the channel cleanup flag failed:", e?.message || e); }
    if (cleaned !== CHANNEL_SET) {
      for (const id of LEGACY_CHANNELS) {
        try { await Notifications.deleteNotificationChannelAsync(id); } catch (e) { console.warn("[push] removing an old notification channel failed:", e?.message || e); }
      }
      try { await AsyncStorage.setItem(LEGACY_CLEANED_KEY, CHANNEL_SET); } catch (e) { console.warn("[push] saving the channel cleanup flag failed:", e?.message || e); }
    }

    console.log('[push] android sound channels ready');
  })();

  return channelsPromise;
}

// ═══════════════════════════════════════════════════════════════
// PERMISSION + EXPO TOKEN
// ═══════════════════════════════════════════════════════════════
// prompt: false (N-3, pushAskV2 on login): no OS prompt; a phone that hasn't allowed notifications yet returns null
export async function registerForPushNotificationsAsync({ prompt = true } = {}) {
  await setupAndroidChannels();

  if (!Device.isDevice) {
    console.log('[push] skipped: not a physical device');
    return null;
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== 'granted' && !prompt) {
    console.log('[push] not asking on login (pushAskV2): asked at a good moment instead');
    return null;
  }
  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: true, allowSound: true },
    });
    finalStatus = status;
  }
  if (finalStatus !== 'granted') {
    console.log('[push] permission not granted:', finalStatus);
    return null;
  }

  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;

  if (!projectId) {
    console.warn('[push] missing EAS projectId in app.json → extra.eas.projectId');
    return null;
  }

  try {
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    // the token itself is never printed (any build)
    console.log('[push] token received');
    return data;
  } catch (err) {
    // Most common cause on Android: FCM V1 credentials not uploaded to EAS
    console.log('[push] getExpoPushTokenAsync failed:', err?.message);
    return null;
  }
}

// Plain reason for the log (no raw server text on screen; console.warn is kept in
// release builds and shows in: adb logcat -s ReactNativeJS)
const pushSaveReason = (err) => {
  const s = err?.response?.status;
  if (!err?.response) return 'no connection to the server';
  if (s === 401 || s === 403) return 'not signed in any more';
  return `server answered ${s}`;
};

export async function savePushTokenToServer(axiosInstance, token) {
  try {
    const res = await axiosInstance.put('/notification/save-token', {
      token,
      platform: Platform.OS,
      channels: CHANNEL_SET,
      // the EAS project this build belongs to: the server sends with that project's access
      // token (APKs exist from two projects). Old servers ignore it.
      projectId: Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId || undefined,
    });
    console.log('[push] token saved:', res.status);
    return { ok: true };
  } catch (err) {
    const reason = pushSaveReason(err);
    // warn, not error: console.error shows a red error screen in development builds
    console.warn('[push] this phone could not be saved for notifications:', reason);
    return { ok: false, reason };
  }
}

// Logout: tell the server this phone should stop getting the previous user's pushes.
// Uses the previous session's token explicitly (the app's api client has already
// dropped it, or is in guest mode). Never throws.
export async function removePushTokenFromServer(baseURL, authToken, pushToken) {
  if (!baseURL || !authToken || !pushToken) return { ok: false, reason: 'nothing to remove' };
  try {
    // plain axios: no app interceptors (guest mode / 401 logout handling)
    const axios = require('axios').default || require('axios');
    await axios.delete(`${String(baseURL).replace(/\/$/, '')}/notification/remove-token`, {
      headers: { Authorization: `Bearer ${authToken}` },
      data: { token: pushToken },
      timeout: 10000,
    });
    console.log('[push] this phone removed from the signed-out account');
    return { ok: true };
  } catch (err) {
    console.warn('[push] could not remove this phone on logout:', pushSaveReason(err));
    return { ok: false, reason: pushSaveReason(err) };
  }
}

// ═══════════════════════════════════════════════════════════════
// TAP ROUTING (shared by App.js cold start + GlobalNotificationLayer)
// ═══════════════════════════════════════════════════════════════
const handledResponses = new Set();

// Returns true the first time a given notification tap is seen, false after.
// Stops the same tap from navigating twice (cold start + listener).
export function claimNotificationResponse(response) {
  const id =
    response?.notification?.request?.identifier ||
    response?.notification?.request?.content?.data?.notificationId;
  if (!id) return true;
  if (handledResponses.has(id)) return false;
  handledResponses.add(id);
  return true;
}

// the "app update" push (server copyKey app_update, screen AppUpdate): opens the store, not a screen
export const isUpdatePush = (data = {}) => data?.type === 'app_update' || data?.screen === 'AppUpdate' || data?.route === 'AppUpdate';

export function getRouteFromNotificationData(data = {}) {
  // the "app update" push opens the store (guest/accountRoutes.js openTarget → update/openStore.js), not Home
  if (isUpdatePush(data)) return { route: 'AppUpdate', params: { version: data.version || data.params?.version || null } };
  // "your ticket is ready": the ticket itself (the server also sends route "Events" for
  // builds that have no ticket screen)
  if (data.ticketRegistrationId) {
    return { route: 'EventTicket', params: { registrationId: String(data.ticketRegistrationId) } };
  }
  const route = data.route || data.screen || null;
  const params = {
    ...(data.params && typeof data.params === 'object' ? data.params : {}),
    ...(data.offerId ? { offerId: data.offerId } : {}),
    ...(data.listingId ? { listingId: data.listingId, id: data.listingId } : {}),
    ...(data.matchId ? { matchId: data.matchId } : {}),
    ...(data.conversationId ? { conversationId: data.conversationId } : {}),
    ...(data.inquiryId ? { inquiryId: data.inquiryId } : {}),
    ...(data.postId ? { postId: data.postId } : {}),
    ...(data.userId ? { userId: data.userId } : {}),
  };
  // job pushes (old names TDCCareers / MyApplications included) open the job: utils/careerNav.jobTarget
  return jobTarget(route, params, data);
}

// Open the push's screen from wherever the app is: the full nested path (navigation/routes.js).
// Waits (up to ~15 s) while the container isn't ready or the app is still behind Splash / login.
export function navigateWhenReady(navigationRef, route, params, attempt = 0) {
  if (!route) return;
  if (!pathTo(route, params)) {
    console.warn(`[push] "${route}" is not a screen in this app`);
    return;
  }
  if (navigationRef?.isReady?.()) {
    try {
      if (navigateAnywhere(navigationRef, route, params)) {
        console.log('[push] navigated →', route);
        return;
      }
    } catch (e) {
      console.warn(`[push] navigate("${route}") failed:`, e?.message);
      return;
    }
  }
  if (attempt < 150) {
    setTimeout(() => navigateWhenReady(navigationRef, route, params, attempt + 1), 100);
  }
}

// ═══════════════════════════════════════════════════════════════
// BACKGROUND TASK (runs for data pushes while app is backgrounded)
// The task itself is defined at module scope in App.js.
// ═══════════════════════════════════════════════════════════════
export const NOTIFICATION_TASK = 'BACKGROUND_NOTIFICATION_TASK';

export async function registerBackgroundNotificationTask() {
  try {
    await Notifications.registerTaskAsync(NOTIFICATION_TASK);
    console.log('[push] background task registered');
  } catch (err) {
    console.log('[push] background task registration failed:', err?.message);
  }
}