// app/src/analytics/appUsage.js (feat/app-growth): anonymous install and open counts for tdc's own "app growth" page.
// Nothing here identifies a person or a phone: a random install id this app makes for itself (kept on the phone; a
// reinstall makes a new one), the platform (ios / android) and the app version. No advertising ID, no device name.
// The server adds the Karachi day. Privacy Center: "we count app installs and opens anonymously to understand how many
// people use tdc."
//   reportFirstOpen()   once per install, at launch, signed in or not (POST /api/app/first-open)
//   reportAppOpen()     once per Karachi day while signed in (POST /api/engagement/events "app_open")
//   reportAiChatUsed()  once per Karachi day after an AI chat reply (POST /api/engagement/events "ai_chat_used")
//   startAppUsage(AppState)  launch + each return to the app; returns the unsubscribe
// Every function catches its own errors (a failed report is tried again next time) and never blocks the app.
import AsyncStorage from "@react-native-async-storage/async-storage";
import axios from "axios";
import { Platform } from "react-native";
import api, { BASE_URL } from "../api/api";

export const KEYS = {
  installId: "tdc.installId.v1",
  firstOpen: "tdc.firstOpenReported.v1", // "1" once the server has it
  appOpenDay: "tdc.appOpenDay.v1",       // Karachi day of the last app_open sent
  aiChatDay: "tdc.aiChatDay.v1",         // Karachi day of the last ai_chat_used sent
};

const KARACHI_OFFSET = 5 * 60 * 60 * 1000; // Asia/Karachi is UTC+5 all year
export const karachiDay = (now = new Date()) => new Date(now.getTime() + KARACHI_OFFSET).toISOString().slice(0, 10);

// a random id: the platform's UUID when there is one, else 128 random bits from Math.random (not a secret, only unique)
function randomId() {
  try {
    if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  } catch {}
  const hex = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, "0");
  return `${hex()}${hex()}-${hex()}-4${hex().slice(1)}-${((8 + Math.floor(Math.random() * 4)).toString(16))}${hex().slice(1)}-${hex()}${hex()}${hex()}`;
}

// the app version, read only when a report is sent (not when this file loads: screens that import it, and their
// tests, never touch the native modules)
function appVersion() {
  try {
    const v = require("expo-application").nativeApplicationVersion;
    if (v) return v;
  } catch {}
  try {
    return require("expo-constants").default?.expoConfig?.version || "";
  } catch {
    return "";
  }
}

export const deps = {
  storage: AsyncStorage,
  postPublic: (url, body) => axios.post(url, body, { timeout: 10000 }),
  postEvent: (body) => api.post("/engagement/events", body, { timeout: 10000 }),
  url: () => `${String(BASE_URL || "").replace(/\/$/, "")}/app/first-open`,
  platform: () => Platform.OS,
  version: appVersion,
  now: () => new Date(),
  randomId,
};

/** this install's random id (made once, kept on the phone) */
export async function installId() {
  const have = await deps.storage.getItem(KEYS.installId);
  if (have && /^[A-Za-z0-9-]{16,64}$/.test(have)) return have;
  const id = deps.randomId();
  await deps.storage.setItem(KEYS.installId, id);
  return id;
}

/** the anonymous fields every report carries */
async function fields() {
  const platform = deps.platform();
  if (!["ios", "android"].includes(platform)) return null; // web / tests: nothing to count
  const v = String(deps.version() || "");
  return { installId: await installId(), platform, ...( /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(v) ? { appVersion: v } : {}) };
}

async function signedIn() {
  const [token, guest] = await Promise.all([deps.storage.getItem("token"), deps.storage.getItem("isGuest")]);
  return !!token && guest !== "true";
}

/** once per install. "sent" | "already" | "skipped" | "error" */
export async function reportFirstOpen() {
  try {
    if ((await deps.storage.getItem(KEYS.firstOpen)) === "1") return "already";
    const f = await fields();
    if (!f) return "skipped";
    try {
      await deps.postPublic(deps.url(), f);
    } catch (err) {
      const status = err?.response?.status;
      // the server refused this report for good (400): don't send it again every launch; busy (429) or offline: retry
      if (status !== 400) return "error";
    }
    await deps.storage.setItem(KEYS.firstOpen, "1");
    return "sent";
  } catch {
    return "error";
  }
}

async function oncePerDay(key, name) {
  try {
    if (!["ios", "android"].includes(deps.platform())) return "skipped"; // web / tests: nothing to count
    if (!(await signedIn())) return "skipped";
    const today = karachiDay(deps.now());
    if ((await deps.storage.getItem(key)) === today) return "already";
    const f = await fields();
    if (!f) return "skipped";
    await deps.postEvent({ name, meta: f });
    await deps.storage.setItem(key, today);
    return "sent";
  } catch {
    return "error";
  }
}

/** once per Karachi day, signed in only */
export const reportAppOpen = () => oncePerDay(KEYS.appOpenDay, "app_open");
/** after an AI chat reply; once per Karachi day, signed in only */
export const reportAiChatUsed = () => oncePerDay(KEYS.aiChatDay, "ai_chat_used");

/** at launch and whenever the app comes back to the front */
export function startAppUsage(AppState) {
  reportFirstOpen().then(() => reportAppOpen());
  const sub = AppState?.addEventListener?.("change", (s) => { if (s === "active") reportAppOpen(); });
  return () => sub?.remove?.();
}

export default { reportFirstOpen, reportAppOpen, reportAiChatUsed, startAppUsage, installId, karachiDay };
