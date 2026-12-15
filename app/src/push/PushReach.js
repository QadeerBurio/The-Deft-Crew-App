// app/src/push/PushReach.js
// Push reach (flag pushReachV1, off by default). Mounted once in App.js; renders nothing.
//   sync: on launch and every return to the app, for a signed-in student: the permission is reported to the server when
//         it changed; with notifications allowed, the token is saved when it changed or wasn't saved for 24 h; a failed
//         save is retried (30 s, 2 min, 10 min, then every 30 min, only while the app is open); a token Expo can't
//         give is reported once a day (the error code only). Also right after the sheet's answer, and on return from
//         the phone's settings (the banner's "open settings").
//   the soft ask once after the first login: when Home has been shown and the app tour, the goals sheet and any other
//         popup are out of the way (checked twice, 2 s apart), if no ask has been made on this phone yet
// Flag off, signed out, a guest or not a student: does nothing.
import { useContext, useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import * as Notifications from "expo-notifications";
import api from "../api/api";
import useFlag from "../hooks/useFlag";
import { AuthContext } from "../context/AuthContext";
import { TourContext } from "../engagement/tour/TourProvider";
import { isTourHeld } from "../engagement/tour/tourGate";
import { engagementApi } from "../engagement/api/engagementApi";
import { savePushTokenToServer } from "../utils/pushNotifications";
import { isGoalsSheetOpen } from "../screens/home/GoalsSheet";
import { reachMoment } from "./pushAsk";
import * as reach from "./reach";
import { tokenIfAllowed } from "./reachToken";

const WELCOME_FIRST_CHECK_MS = 3000;
const WELCOME_EVERY_MS = 2000;
const WELCOME_GIVE_UP_MS = 5 * 60 * 1000;

export default function PushReach() {
  const on = useFlag(reach.FLAG) === true;
  const { token, isGuest, user } = useContext(AuthContext) || {};
  const tour = useContext(TourContext);
  const tourRef = useRef(tour);
  tourRef.current = tour;
  const accountId = String(user?._id || user?.id || "");
  const active = on && !!token && !isGuest && !!accountId && (user?.role || "student") === "student";

  // sync on every open
  useEffect(() => {
    if (!active) return undefined;
    let alive = true; let busy = false; let attempt = 0; let timer = null;
    const run = async () => {
      if (!alive || busy) return;
      busy = true;
      clearTimeout(timer);
      try {
        const r = await reach.syncOnce({
          accountId,
          getPermissions: () => Notifications.getPermissionsAsync(),
          getToken: tokenIfAllowed,
          save: (t) => savePushTokenToServer(api, t),
          report: (status) => engagementApi.reportPushPermission(status),
          reportProblem: (errorType) => api.post("/notification/token-problem", { kind: "fetch_failed", errorType, platform: Platform.OS }),
        });
        if (r.failed && alive && AppState.currentState === "active") { timer = setTimeout(run, reach.retryDelay(attempt)); attempt += 1; } else if (!r.failed) attempt = 0;
      } finally {
        busy = false;
      }
    };
    run();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") { attempt = 0; run(); } else clearTimeout(timer);
    });
    const off = reach.on("sync", run);
    return () => { alive = false; clearTimeout(timer); sub?.remove?.(); off(); };
  }, [active, accountId]);

  // the soft ask once after the first login
  useEffect(() => {
    if (!active) return undefined;
    let cancelled = false; let timer = null; let clear = 0;
    const started = Date.now();
    const check = async () => {
      if (cancelled || Date.now() - started > WELCOME_GIVE_UP_MS) return;
      const t = tourRef.current;
      const ready = reach.wasHomeSeen() && AppState.currentState === "active" && !t?.running && t?.hasEverCompleted !== false && !isTourHeld() && !isGoalsSheetOpen();
      clear = ready ? clear + 1 : 0;
      if (clear >= 2) {
        const st = await reach.readState();
        if (!cancelled && st.asks === 0) await reachMoment("welcome");
        return;
      }
      timer = setTimeout(check, WELCOME_EVERY_MS);
    };
    timer = setTimeout(check, WELCOME_FIRST_CHECK_MS);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [active, accountId]);

  return null;
}
