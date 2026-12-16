// The-Deft-Crew-App/app/src/context/AuthContext.js
import React, {
  createContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import api, {
  injectLogout,
  setGuestMode,
  notifyUserChanged,
} from "../api/api";
import { jwtDecode } from "jwt-decode";
import { resetNotificationBaseline } from "../hooks/useNotifications";
import { clearClaimedRegistry } from "../screens/OfferScreen";
import { QUERY_CACHE_KEY } from "../lib/queryCacheKey"; // Q-3c: removed on sign-out
import { refreshFlags, clearFlags, knownFlag } from "../api/appFlags";
import { setSuspension, clearSuspension, loadSuspension } from "../lib/suspension"; // feat/account-suspension

export const AuthContext = createContext();

// ─────────────────────────────────────────────────────────
// FRESH-INSTALL GUARD
// Android "auto backup" restores app storage (including the saved login)
// when the app is installed again on a phone with the same Google account.
// That is why a new install opened already signed in to an old account.
// We save the install time next to the login; if the app was installed
// again, the times don't match and we start signed out.
// (app.json also sets android.allowBackup = false for new builds.)
// ─────────────────────────────────────────────────────────
const INSTALL_KEY = "@tdc_install_stamp";

async function isRestoredFromBackup() {
  let installedAt = null;
  try {
    const Application = require("expo-application");
    const d = await Application.getInstallationTimeAsync();
    installedAt = d ? new Date(d).getTime() : null;
  } catch (e) {
    return false; // can't tell; keep the old behaviour
  }
  if (!installedAt) return false;

  const stamp = await AsyncStorage.getItem(INSTALL_KEY);
  await AsyncStorage.setItem(INSTALL_KEY, String(installedAt));

  if (stamp) return stamp !== String(installedAt);
  // First launch with this check: a saved login on an app installed in the
  // last 15 minutes can only come from a restored backup.
  return Date.now() - installedAt < 15 * 60 * 1000;
}

// Legacy key from pre-per-user builds — remove on any clear
const LEGACY_CLAIM_KEY = "@tdc_claimed_offer_ids";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isGuest, setIsGuest] = useState(false);

  // Prevents the save() effect from re-persisting during logout
  const isLoggingOutRef = useRef(false);
  const flagsTokenRef = useRef(null); // the token whose features were last asked for

  // Refs to avoid dependency churn in callbacks
  const userRef = useRef(null);
  const tokenRef = useRef(null);
  useEffect(() => { userRef.current = user; }, [user]);
  // fix/app-batch3: crash reports carry the account id only (never the e-mail or name); none for guests / signed out
  const reportUserId = isGuest ? null : user?._id || user?.id || null;
  useEffect(() => {
    try { require("../monitoring/sentry").setReportUser(reportUserId); } catch { /* reporting is optional */ }
  }, [reportUserId]);
  useEffect(() => { tokenRef.current = token; }, [token]);

  // ─────────────────────────────────────────────────────────
  // CLEAR ALL DATA (used by logout + guest login)
  // ─────────────────────────────────────────────────────────
  const clearAllData = useCallback(async () => {
    isLoggingOutRef.current = true;
    // this account's feature flags go with it (memory and phone)
    clearFlags();
    clearSuspension(); // feat/account-suspension: the next account starts without the suspended screen

    // Capture the outgoing user BEFORE nulling state
    const outgoing = userRef.current;
    const outgoingUserId =
      outgoing?._id || outgoing?.id || outgoing?.userId || null;

    // Reset auth state
    setUser(null);
    setToken(null);
    setUnreadCount(0);
    setIsGuest(false);
    setGuestMode(false);

    // Non-fatal: notification baseline
    try {
      resetNotificationBaseline();
    } catch (e) {
      console.warn("Notification reset warning (non-fatal):", e?.message);
    }

    // ✅ Clear the outgoing user's claim registry (memory + AsyncStorage)
    if (outgoingUserId) {
      try {
        await clearClaimedRegistry(outgoingUserId);
      } catch (e) {
        console.warn("clearClaimedRegistry warning (non-fatal):", e?.message);
      }
    }

    // Q-3c (persistCache): the saved copy of Home's data belongs to the outgoing account; nothing to remove when the
    // flag was never on
    try {
      await AsyncStorage.removeItem(QUERY_CACHE_KEY);
    } catch (e) {
      console.warn("saved query copy not removed (non-fatal):", e?.message);
    }

    // ✅ Remove legacy unscoped key (pre-per-user builds)
    try {
      await AsyncStorage.removeItem(LEGACY_CLAIM_KEY);
    } catch (e) { console.warn("[auth] clearing the previous account's data failed:", e?.message || e); }

    // Persisted auth storage
    try {
      await AsyncStorage.multiRemove(["user", "token", "isGuest"]);
    } catch (e) {
      console.error("Storage clear error:", e?.message);
    }

    isLoggingOutRef.current = false;
  }, []); // ✅ stable

  // ─────────────────────────────────────────────────────────
  // LOGOUT
  // ─────────────────────────────────────────────────────────
  const logout = useCallback(async () => {
    try {
      await clearAllData();
    } catch (e) {
      console.error("Logout Error:", e);
      setUser(null);
      setToken(null);
      setUnreadCount(0);
      setIsGuest(false);
      setGuestMode(false);
      try {
        await AsyncStorage.multiRemove(["user", "token", "isGuest"]);
      } catch (_) { console.warn("[auth] clearing the session on logout failed:", _?.message || _); }
      isLoggingOutRef.current = false;
    }
  }, [clearAllData]);

  // ─────────────────────────────────────────────────────────
  // GUEST LOGIN
  // ─────────────────────────────────────────────────────────
  const loginAsGuest = useCallback(async () => {
    try {
      // Always reset — safe even if no auth state existed
      await clearAllData();
      setIsGuest(true);
      setGuestMode(true);
      await AsyncStorage.setItem("isGuest", "true");
    } catch (e) {
      console.error("Guest Login Error:", e);
    }
  }, [clearAllData]);

  // ─────────────────────────────────────────────────────────
  // TOKEN HELPERS
  // ─────────────────────────────────────────────────────────
  const isTokenExpired = (tk) => {
    try {
      const decoded = jwtDecode(tk);
      const currentTime = Date.now() / 1000;
      return decoded.exp < currentTime;
    } catch (e) {
      return true;
    }
  };

  const verifyToken = async (activeToken) => {
    try {
      const r = await api.get("/auth/me", {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      // feat/account-suspension: /me says whether this account is suspended now (the suspended screen)
      if (tokenRef.current === activeToken) {
        if (r?.data?.suspension) setSuspension(r.data.suspension);
        else clearSuspension();
      }
    } catch (e) {
      if (e.response && e.response.status === 401) {
        // ✅ Only clear if we still hold the same token
        if (tokenRef.current === activeToken) {
          await clearAllData();
        }
      }
    }
  };

  // ─────────────────────────────────────────────────────────
  // LOAD FROM STORAGE ON BOOT
  // ─────────────────────────────────────────────────────────
  const loadStorage = async () => {
    try {
      // New install with restored storage → start signed out
      try {
        if (await isRestoredFromBackup()) {
          console.log("[auth] restored backup on a fresh install, clearing saved login");
          await AsyncStorage.multiRemove(["user", "token", "isGuest"]);
        }
      } catch (e) {
        console.log("[auth] install check failed:", e?.message);
      }

      // one storage read for the three keys (fix/app-batch1: was three reads one after another)
      const saved = Object.fromEntries(await AsyncStorage.multiGet(["isGuest", "user", "token"]));
      const wasGuest = saved.isGuest;
      if (wasGuest === "true") {
        setIsGuest(true);
        setGuestMode(true);
        setLoading(false);
        return;
      }

      const storedUser = saved.user;
      const storedToken = saved.token;

      if (storedUser && storedToken) {
        if (isTokenExpired(storedToken)) {
          console.log("Token expired, logging out...");
          await clearAllData();
        } else {
          const parsedUser = JSON.parse(storedUser);
          await loadSuspension(); // feat/account-suspension: shown at once; /me below confirms or clears it
          setUser(parsedUser);
          setToken(storedToken);
          setGuestMode(false);
          verifyToken(storedToken);
        }
      }
    } catch (error) {
      console.log("Storage Load Error:", error);
    } finally {
      setLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────
  // UNREAD COUNT
  // ─────────────────────────────────────────────────────────
  // Stable between renders (was a new function each time: the header's effect, which lists
  // it as a dependency, refetched and restarted its 30 s timer on every provider render)
  const updateUnreadCount = useCallback(async (authToken) => {
    const activeToken = authToken || token;
    if (!activeToken || isTokenExpired(activeToken) || isGuest) return 0;

    try {
      // just the number (was the last 100 notifications, every 30 s, to count them here)
      // N-4 (unifiedInbox on): one number for the bell and social lists; the server ignores scope otherwise
      const res = await api.get("/notification/unread-count", {
        headers: { Authorization: `Bearer ${activeToken}` },
        ...(knownFlag("unifiedInbox") ? { params: { scope: "all" } } : {}),
      });
      const unread = Number(res.data?.count) || 0;
      setUnreadCount(unread);
      return unread;
    } catch (e) {
      console.log("Error updating unread count:", e);
      return 0;
    }
  }, [token, isGuest]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─────────────────────────────────────────────────────────
  // BOOT
  // ─────────────────────────────────────────────────────────
  useEffect(() => {
    injectLogout(logout);
    loadStorage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logout]);

  // ─────────────────────────────────────────────────────────
  // PERSIST USER + TOKEN
  // ─────────────────────────────────────────────────────────
  useEffect(() => {
    const save = async () => {
      if (isLoggingOutRef.current) return;
      if (user && token) {
        setIsGuest(false);
        setGuestMode(false);
        try {
          await AsyncStorage.multiRemove(["isGuest"]);
          await AsyncStorage.setItem("user", JSON.stringify(user));
          await AsyncStorage.setItem("token", token);
        } catch (e) {
          console.log("Storage save error:", e);
        }
        // a new sign-in (or another account): ask for its features now
        if (flagsTokenRef.current !== token) {
          flagsTokenRef.current = token;
          refreshFlags({ force: true });
        }
      }
    };
    save();
  }, [user, token]);

  // ─────────────────────────────────────────────────────────
  // UNREAD REFRESH
  // ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (token && user && !isGuest) {
      updateUnreadCount(token);
    }
  }, [token, user, isGuest]);

  // ─────────────────────────────────────────────────────────
  // ✅ BROADCAST "user:changed" ON IDENTITY SWITCH
  // Screens (Brands, OfferScreen, MyDiscountScreen) listen for this
  // and drop their module-level caches.
  // ─────────────────────────────────────────────────────────
  const lastUserIdRef = useRef(undefined); // undefined = "never set"

  useEffect(() => {
    if (loading) return; // wait until storage load completes

    const currentId = isGuest
      ? "__guest__"
      : user?._id || user?.id || user?.userId || null;

    if (lastUserIdRef.current === undefined) {
      lastUserIdRef.current = currentId;
      return;
    }

    if (lastUserIdRef.current === currentId) return;

    lastUserIdRef.current = currentId;
    try {
      notifyUserChanged(currentId);
    } catch (e) {
      console.log("notifyUserChanged error:", e);
    }
  }, [user, isGuest, loading]);

  // ─────────────────────────────────────────────────────────
  // HELPERS
  // ─────────────────────────────────────────────────────────
  const getCurrentUserId = useCallback(() => {
    if (isGuest) return "guest-user";
    if (!user) return null;
    return user._id || user.id || user.userId || null;
  }, [user, isGuest]);

  const isAuthenticated = useCallback(() => {
    return !!(user && !isGuest && token);
  }, [user, isGuest, token]);

  const getUserEmail = useCallback(() => {
    if (isGuest) return "guest@example.com";
    if (!user) return null;
    return user.email || null;
  }, [user, isGuest]);

  const getUserName = useCallback(() => {
    if (isGuest) return "Guest User";
    if (!user) return null;
    return user.name || user.fullName || user.username || "User";
  }, [user, isGuest]);

  const getUser = useCallback(() => user, [user]);

  // The same object until one of these changes (was a new object on every render, so every
  // screen using the context re-rendered whenever the provider did)
  const value = useMemo(
    () => ({
      user,
      setUser,
      token,
      setToken,
      loading,
      logout,
      unreadCount,
      setUnreadCount,
      updateUnreadCount,
      isGuest,
      setIsGuest,
      loginAsGuest,
      getCurrentUserId,
      isAuthenticated,
      getUserEmail,
      getUserName,
      getUser,
    }),
    [user, token, loading, logout, unreadCount, updateUnreadCount, isGuest, loginAsGuest, getCurrentUserId, isAuthenticated, getUserEmail, getUserName, getUser]
  );

  if (loading) return null;

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export default AuthProvider;