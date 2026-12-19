// The-Deft-Crew-App/App.js
// FIXED: Push registration, cold-start deep link, external deep link, in-app sounds

import MetaEventsHost from "./app/src/analytics/MetaConsent"; // Meta App Events consent + switch
import { startAppUsage } from "./app/src/analytics/appUsage"; // feat/app-growth: anonymous install / open counts

import { installSafeConsole } from "./app/src/lib/safeConsole";

// Release builds: no console.log / info / debug output (warn and error stay).
if (!__DEV__) { console.log = () => {}; console.info = () => {}; console.debug = () => {}; }
// P5a: …and what warn / error print in release is scrubbed (no request bodies, tokens or Authorization headers)
if (!__DEV__) installSafeConsole(console);

// fix/app-batch3: crash reporting (Sentry), started before anything renders. Off without EXPO_PUBLIC_SENTRY_DSN and in
// development builds; what it sends is scrubbed (app/src/monitoring)
import { initSentry } from "./app/src/monitoring/sentry";
initSentry();

import React, { useEffect, useState, useRef, useContext, useCallback } from "react";
import * as SplashScreen from "expo-splash-screen";
import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import * as Linking from "expo-linking";
import * as Font from "expo-font";
import { Outfit_700Bold, Outfit_800ExtraBold } from "@expo-google-fonts/outfit";
import {
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_600SemiBold,
  DMSans_700Bold,
} from "@expo-google-fonts/dm-sans";

import { NavigationContainer, DarkTheme } from "@react-navigation/native";
import { color as T } from "./app/src/theme/tokens";
import AuthProvider, { AuthContext } from "./app/src/context/AuthContext";
import ChatProvider from "./app/src/context/ChatContext";
import AppNavigator from "./app/src/navigation/AuthNavigator";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { StatusBar, View, Platform, InteractionManager, AppState } from "react-native";
import { watchFlags, flagOn } from "./app/src/api/appFlags";
import { APP_VERSION } from "./app/src/utils/appVersion";
import ResumeProvider from "./app/src/context/ResumeContext";
import api from "./app/src/api/api";
import { SafeAreaProvider } from "react-native-safe-area-context";

// ─── Sound kit ───
import { configureAudio, preloadSounds } from "./app/src/lib/soundManager";
import { soundAppOpen } from "./app/src/lib/tdcSounds";
import { perfMark } from "./app/src/lib/perf";

// ─── Push utilities ───
import {
  registerForPushNotificationsAsync,
  savePushTokenToServer,
  removePushTokenFromServer,
  registerBackgroundNotificationTask,
  setupAndroidChannels,
  claimNotificationResponse,
  getRouteFromNotificationData,
  NOTIFICATION_TASK,
} from "./app/src/utils/pushNotifications";
import { reportPushOpened } from "./app/src/utils/pushOpened";

import GlobalNotificationLayer from "./app/src/components/GlobalNotificationLayer";
import PushAskHost from "./app/src/push/PushAskHost";
import PushReach from "./app/src/push/PushReach"; // push reach (flag pushReachV1, off by default)
import UpdateGate from "./app/src/update/UpdateGate"; // feat/app-update-screen: "update required" / "update available"
import LowDataImagesHost from "./app/src/lib/lowDataImages"; // Q-3i (flag lowDataImages)
import QueryPersistHost from "./app/src/lib/persistedQueries"; // Q-3c (flag persistCache)
import TabletFrame from "./app/src/ui/TabletFrame"; // Q-4 (flag tabletLayout)
import AmbassadorInviteHost from "./app/src/crew/AmbassadorInviteHost";
import AmbassadorPopupHost from "./app/src/crew/AmbassadorPopupHost"; // feat/ambassador-popup (ambassadorPopupV1)
import AppAlertHost, { installAppAlert } from "./app/src/components/AppAlert";
import ErrorBoundary from "./app/src/ui/ErrorBoundary"; // fix/app-batch1

// Every Alert.alert in the app now shows the tdc styled popup
installAppAlert();
import { navigationRef } from "./app/src/navigation/navigationRef";
export { navigationRef };

// ─── Engagement ───
import EngagementProvider from "./app/src/engagement/EngagementProvider";
import CelebrationHost from "./app/src/engagement/components/CelebrationHost";
import TourProvider from "./app/src/engagement/tour/TourProvider";
import TourOverlay from "./app/src/engagement/tour/TourOverlay";
import { holdTour, releaseTour } from "./app/src/engagement/tour/tourGate";

// ─── Guest mode: one gate + sign-in return ───
import { GuestGateProvider, openTarget } from "./app/src/guest";
import { inviteCodeFromUrl, handleInviteUrl } from "./app/src/growth/inviteLinks";
import { readInstallReferrerOnce } from "./app/src/growth/installReferrer"; // fix/invite-links (Android)

// ═══════════════════════════════════════════════════════════════
// 1. NOTIFICATION HANDLER — set ONCE at module load.
//    This file is the single source of truth for the handler.
//    (pushNotifications.js must NOT set its own handler.)
// ═══════════════════════════════════════════════════════════════
Notifications.setNotificationHandler({
  // Runs ONLY while the app is open (foreground).
  // App open   → TDC in-app popup (GlobalNotificationLayer) with mood icon + TDC sound.
  // App closed → Android/iOS system popup with the same title, emoji, image and sound.
  // So here we hide the system popup and its sound to avoid a double popup.
  handleNotification: async () => ({
    shouldShowBanner: false,
    shouldShowList: false,
    shouldPlaySound: false,
    shouldSetBadge: true,
  }),
});

// Create Android channels at launch, before login, so pushes that arrive
// while the app is killed always have a valid channel to show on.
setupAndroidChannels();

// ═══════════════════════════════════════════════════════════════
// 2. BACKGROUND TASK — defined at module scope so it's ready
//    even when the OS wakes the app in the background.
// ═══════════════════════════════════════════════════════════════
if (!TaskManager.isTaskDefined(NOTIFICATION_TASK)) {
  TaskManager.defineTask(NOTIFICATION_TASK, async ({ data, error }) => {
    if (error) {
      // warn, not error: no red error screen; kept in release logs (adb logcat)
      console.warn("[BG-Task] background notification task failed:", error?.message || String(error));
      return;
    }
    if (data?.notification) {
      const content = data.notification?.request?.content || {};
      console.log(
        "[BG-Task] received while app killed:",
        content.title,
        content.data
      );
    }
  });
}

SplashScreen.preventAutoHideAsync();

// ─── Sounds load after the splash ───
// tap + success right away (the first taps); the rest once the first screen has settled.
// A sound played before it is loaded still loads on demand (soundManager).
const HOT_SOUNDS = ["tdc_tap", "tdc_success"];
const LATER_SOUNDS = [
  "tdc_error",
  "tdc_nope",
  "tdc_like",
  "tdc_send",
  "tdc_popup_open",
  "tdc_popup_close",
  "tdc_notification_in_app",
  "tdc_push_default",
  "tdc_push_message",
  "tdc_push_deal",
  "tdc_push_confession",
  "tdc_push_streak",
  "tdc_push_level_up",
];

// fn once, after interactions settle or after `maxMs` (looping animations can keep
// InteractionManager busy)
function afterFirstScreen(fn, maxMs = 1500) {
  let done = false;
  const run = () => { if (!done) { done = true; fn(); } };
  InteractionManager.runAfterInteractions(run);
  setTimeout(run, maxMs);
}

function warmUpSounds(hiddenAt) {
  (async () => {
    await configureAudio();
    await preloadSounds(HOT_SOUNDS);
    // sonic logo ~300 ms after the splash, as before
    setTimeout(() => {
      try {
        soundAppOpen();
      } catch (e) {
        console.log("[App] soundAppOpen error:", e?.message);
      }
    }, Math.max(0, 300 - (Date.now() - hiddenAt)));
    afterFirstScreen(() => { preloadSounds(LATER_SOUNDS).catch(() => {}); });
  })().catch((e) => console.warn("[App] sound warm-up error:", e?.message));
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 30_000 },
  },
});

const MyTheme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: T.paper },
};

// ═══════════════════════════════════════════════════════════════
// 3. PUSH REGISTRATION
//    Registers device token once per auth session.
// ═══════════════════════════════════════════════════════════════
function PushRegistration() {
  const { token: authToken, isGuest } = useContext(AuthContext);
  const lastRegisteredUserRef = useRef(null);
  // the session + push token this phone was registered with, so logout can remove it
  const registeredRef = useRef({ authToken: null, pushToken: null });

  useEffect(() => {
    if (!authToken || isGuest) {
      lastRegisteredUserRef.current = null;
      // signed out (or switched to guest): this phone stops getting that account's pushes
      const { authToken: prevAuth, pushToken } = registeredRef.current;
      registeredRef.current = { authToken: null, pushToken: null };
      if (prevAuth && pushToken) removePushTokenFromServer(api.defaults.baseURL, prevAuth, pushToken);
      return;
    }

    if (lastRegisteredUserRef.current === authToken) return;
    lastRegisteredUserRef.current = authToken;

    (async () => {
      // the system permission prompt can appear during registration:
      // hold the app tour until it has been answered
      holdTour("push-permission");
      try {
        console.log("[PushRegistration] registering device...");
        await registerBackgroundNotificationTask();

        let expoPushToken = null;
        try {
          // N-3 (pushAskV2 on): no OS prompt on login; a phone that already allows notifications registers as
          // before, the others are asked at a good moment (PushAskHost). Off or unknown: as today.
          // pushReachV1 on: the same (the soft ask comes first; PushReach registers on every open)
          const askLater = (await flagOn("pushAskV2").catch(() => false)) || (await flagOn("pushReachV1").catch(() => false));
          expoPushToken = await registerForPushNotificationsAsync(askLater ? { prompt: false } : undefined);
        } finally {
          releaseTour("push-permission");
        }
        if (!expoPushToken) {
          console.log("[PushRegistration] no token returned");
          return;
        }

        const result = await savePushTokenToServer(api, expoPushToken);
        if (result?.ok) {
          registeredRef.current = { authToken, pushToken: expoPushToken };
          console.log("[PushRegistration] token registered ✅");
        } else {
          console.warn("[PushRegistration] token save failed:", result?.reason);
        }
      } catch (err) {
        console.warn("[PushRegistration] error:", err?.message);
      } finally {
        releaseTour("push-permission");
      }
    })();
  }, [authToken, isGuest]);

  // The phone's push token can change (reinstall data, Google rotation): save the new one
  useEffect(() => {
    if (!authToken || isGuest) return undefined;
    const sub = Notifications.addPushTokenListener(async () => {
      try {
        const fresh = await registerForPushNotificationsAsync();
        if (!fresh || fresh === registeredRef.current.pushToken) return;
        const result = await savePushTokenToServer(api, fresh);
        if (result?.ok) {
          registeredRef.current = { authToken, pushToken: fresh };
          console.log("[PushRegistration] new token saved after a change");
        }
      } catch (e) {
        console.warn("[PushRegistration] token change not saved:", e?.message);
      }
    });
    return () => sub.remove();
  }, [authToken, isGuest]);

  return null;
}

// ═══════════════════════════════════════════════════════════════
// 4. COLD-START DEEP LINK
//    User tapped a push notification while app was killed.
//    ✅ Uses FLAT navigationRef (NOT .current).
// ═══════════════════════════════════════════════════════════════
function ColdStartDeepLink() {
  const handledRef = useRef(false);

  useEffect(() => {
    if (handledRef.current) return;

    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (!response) return;
        if (!claimNotificationResponse(response)) return;

        const data = response?.notification?.request?.content?.data || {};
        reportPushOpened(data); // N-6: only pushes that carry a pushLogId (pushOpenTracking)
        const { route, params } = getRouteFromNotificationData(data);
        if (!route) return;

        console.log("[ColdStart] navigating to:", route, params);
        handledRef.current = true;
        // guest + login-only route → sign in first, then continue
        setTimeout(() => openTarget(route, params), 500);
      })
      .catch(() => {});
  }, []);

  return null;
}

// ═══════════════════════════════════════════════════════════════
// 5. EXTERNAL DEEP LINK
//    Handles tdcapp://... and https://... link opens.
// ═══════════════════════════════════════════════════════════════
function ExternalDeepLink() {
  useEffect(() => {
    const handleUrl = ({ url }) => {
      if (!url) return;
      // P1 invite links (tdcapp://i/CODE, gettdc.pk/i/CODE): save the code for signup; signed out → Signup opens
      if (inviteCodeFromUrl(url)) {
        handleInviteUrl(url, { navigationRef }).catch(() => {});
        return;
      }
      try {
        const parsed = Linking.parse(url);
        const parts = (parsed.path || "").split("/").filter(Boolean);

        if (!navigationRef?.isReady?.()) return;

        console.log("[ExternalDeepLink] handling:", url, "parts:", parts);

        if (parts[0] === "post" && parts[1]) {
          openTarget("PostDetailScreen", { postId: parts[1] });
        } else if (parts[0] === "user" && parts[1]) {
          openTarget("UserProfile", { userId: parts[1] });
        } else if (parts[0] === "offer" && parts[1]) {
          openTarget("OfferScreen", { offerId: parts[1] });
        } else if (parts[0] === "chat" && parts[1]) {
          openTarget("ChatDetailScreen", { chatId: parts[1] });
        } else if (parts[0] === "listing" && parts[1]) {
          openTarget("ListingDetail", { listingId: parts[1] });
        } else if (parts[0] === "match" && parts[1]) {
          openTarget("MatchChat", { matchId: parts[1] });
        } else if (parts[0] === "inquiry" && parts[1]) {
          openTarget("InquiryChat", { inquiryId: parts[1] });
        } else if (parts[0] === "confession" && /^[0-9a-f]{24}$/i.test(parts[1] || "")) {
          // P4c: "read the replies in the app" on a shared confession's page → the confession feed with it pinned
          // (the same screen a push or the Daily Drop opens)
          openTarget("FeedScreen", { tab: "Confession", postId: parts[1] });
          try { require("./app/src/analytics/funnel").funnel("confession_link_opened"); } catch { /* never blocks the link */ }
        }
      } catch (e) {
        console.warn("[ExternalDeepLink] parse error:", e.message);
      }
    };

    // fix/invite-links: installed from an invite link on Android → the Play install referrer has the code; read once
    // at the first launch and kept for signup (growth/installReferrer). An opened invite link (below) wins.
    readInstallReferrerOnce().catch(() => {});

    // Cold start via URL
    Linking.getInitialURL()
      .then((url) => {
        if (url) {
          // Delay so NavigationContainer is mounted
          setTimeout(() => handleUrl({ url }), 800);
        }
      })
      .catch(() => {});

    // While running
    const sub = Linking.addEventListener("url", handleUrl);
    return () => sub.remove();
  }, []);

  return null;
}

// ═══════════════════════════════════════════════════════════════
// 6. APP CONTENT
// ═══════════════════════════════════════════════════════════════
// feature flags: asked on app open and whenever the app comes back to the foreground (at most once a minute)
function FlagWatch() {
  useEffect(() => watchFlags(AppState, APP_VERSION), []);
  // feat/app-growth: anonymous install / open counts (random install id, platform, app version; app/src/analytics/appUsage.js)
  useEffect(() => startAppUsage(AppState), []);
  return null;
}

function AppContent() {
  return (
    <>
      <FlagWatch />
      <PushRegistration />
      <ColdStartDeepLink />
      <ExternalDeepLink />

      <ResumeProvider>
        <ChatProvider>
          <StatusBar barStyle="dark-content" backgroundColor={T.paper} />
          <View style={{ flex: 1 }}>
            {/* Q-4 (tabletLayout, off): on a tablet, a centred column of at most 600 pt; phones: no extra view */}
            <TabletFrame>
              <NavigationContainer ref={navigationRef} theme={MyTheme}>
                <AppNavigator />
              </NavigationContainer>
            </TabletFrame>

            {/* Banner layer — mounted AFTER NavigationContainer so
                navigationRef is always ready when a notification arrives */}
            <GlobalNotificationLayer />
            {/* N-3: "turn on notifications?" after a good moment (pushAskV2) */}
            <PushAskHost />
            {/* push reach (pushReachV1, off): register on every open, the soft ask after the first login */}
            <PushReach />
            {/* feat/app-update-screen: below the admin's minimum version a full update screen, below the recommended one a banner */}
            <UpdateGate />
            {/* P2-1: "be a tdc ambassador?" after a good moment (ambassadorV2; the server decides) */}
            <AmbassadorInviteHost />
            {/* feat/ambassador-popup: once, for a new student on this phone, after the tour and the permission asks */}
            <AmbassadorPopupHost />

            <CelebrationHost />
            <TourOverlay />
            {/* Meta App Events: server switch + the student's consent (asks once) */}
            <MetaEventsHost />
            {/* Q-3i (lowDataImages, off by default): smaller pictures on a slow mobile connection */}
            <LowDataImagesHost />
            {/* Q-3c (persistCache, off by default): Home opens with the last deals and points, then refreshes */}
            <QueryPersistHost />
          </View>
        </ChatProvider>
      </ResumeProvider>
    </>
  );
}

// ═══════════════════════════════════════════════════════════════
// 7. ROOT APP
// ═══════════════════════════════════════════════════════════════
export default function App() {
  const [appIsReady, setAppIsReady] = useState(false);
  const splashHidden = useRef(false);

  // fix/app-batch1: the splash hides once the first screen has laid out (was: before the first render, so one
  // blank frame showed between the splash and the app). A fallback hides it anyway after 3 s.
  const hideSplash = useCallback(async () => {
    if (splashHidden.current) return;
    splashHidden.current = true;
    try {
      await SplashScreen.hideAsync();
      perfMark("splash-hidden");
    } catch (e) {
      console.warn("[App] splash hide error:", e);
    }
    warmUpSounds(Date.now());
  }, []);

  useEffect(() => {
    async function prepare() {
      // Only the fonts hold the splash. Sounds load after it (warmUpSounds) and the
      // Android channels, started at module load, finish in the background.
      try {
        // Fonts for the new Home + tab bar (falls back to system font)
        try {
          await Font.loadAsync({
            Outfit_700Bold,
            Outfit_800ExtraBold,
            DMSans_400Regular,
            DMSans_500Medium,
            DMSans_600SemiBold,
            DMSans_700Bold,
          });
        } catch (e) {
          console.warn("[App] font load error:", e);
        }
      } catch (e) {
        console.warn("[App] prepare error:", e);
      }
      setAppIsReady(true); // the root view lays out next and hides the splash (hideSplash)
    }
    prepare();
    const fallback = setTimeout(hideSplash, 3000);
    return () => clearTimeout(fallback);
  }, [hideSplash]);

  if (!appIsReady) return null;

  return (
    <View style={{ flex: 1, backgroundColor: T.paper }} onLayout={hideSplash}>
    {/* fix/app-batch1: a render error anywhere shows "something went wrong" (try again / go home: the app remounts on
        Home) instead of a white screen; each screen also has its own boundary (navigators' screenLayout) */}
    <ErrorBoundary scope="root" onHome={() => {}}>
    <QueryClientProvider client={queryClient}>
      <KeyboardProvider>
        <SafeAreaProvider>
          <AuthProvider>
            <EngagementProvider>
              <TourProvider>
                <GuestGateProvider>
                  <AppContent />
                </GuestGateProvider>
              </TourProvider>
            </EngagementProvider>
          </AuthProvider>
          <AppAlertHost />
        </SafeAreaProvider>
      </KeyboardProvider>
    </QueryClientProvider>
    </ErrorBoundary>
    </View>
  );
}