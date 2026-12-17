// lib/suspension.js (feat/account-suspension)
// The app tells the server it has the suspended screen: every API call sends X-TDC-Suspension: 1 (axios, the api
// instances, fetch to the server). A suspended student then gets 403 ACCOUNT_SUSPENDED with until (Karachi time),
// permanent and the reason, and the app shows the suspended screen (AuthNavigator) instead of signing out. Older app
// builds don't send the header: the server answers them exactly as before (401 → sign out, the sign-in alert).
//   installSuspensionGuard(axios, ...instances)   once, from api/api.js
//   setSuspension(s) / getSuspension() / clearSuspension() / useSuspension() / loadSuspension()
//   untilLine(s)   "until 20 Dec 2026, 3:00 pm (Karachi time)" or "permanently"
import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { SERVER_ORIGIN } from "../config/server";

export const SUSPENSION_HEADER = "X-TDC-Suspension";
// feat/university-rules: the app also says it has the "not available for your campus yet" screen; the server then
// answers a switched-off feature with 403 FEATURE_OFF instead of an empty answer (kept for older apps)
export const FEATURES_HEADER = "X-TDC-Features";
export const FEATURES_VALUE = "uni-rules";
const KEY = "tdc.suspension";
const listeners = new Set();
let current = null;

const pick = (s) => (s ? {
  suspended: true,
  until: s.until || null,
  untilText: s.untilText || null,
  permanent: !!s.permanent || (!s.until && !s.untilText),
  reason: typeof s.reason === "string" ? s.reason : "",
  reasonCode: s.reasonCode || null,
} : null);

export function setSuspension(s) {
  current = pick(s);
  (current ? AsyncStorage.setItem(KEY, JSON.stringify(current)) : AsyncStorage.removeItem(KEY)).catch(() => {});
  listeners.forEach((fn) => fn(current));
}
export const getSuspension = () => current;
export const clearSuspension = () => setSuspension(null);

/** on app start: what the last session knew (the server confirms or clears it with /auth/me) */
export async function loadSuspension() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const s = raw ? JSON.parse(raw) : null;
    if (s && !current) { current = pick(s); listeners.forEach((fn) => fn(current)); }
  } catch { /* nothing kept */ }
  return current;
}

export function useSuspension() {
  const [s, set] = useState(current);
  useEffect(() => { listeners.add(set); set(current); return () => { listeners.delete(set); }; }, []);
  return s;
}

const isSuspendedReply = (status, data) => status === 403 && !!data && data.code === "ACCOUNT_SUSPENDED";

function setHeader(config) {
  config.headers = config.headers || {};
  if (typeof config.headers.set === "function") { config.headers.set(SUSPENSION_HEADER, "1"); config.headers.set(FEATURES_HEADER, FEATURES_VALUE); }
  else { config.headers[SUSPENSION_HEADER] = "1"; config.headers[FEATURES_HEADER] = FEATURES_VALUE; }
  return config;
}

export function guardAxios(instance) {
  if (!instance || instance.__tdcSuspensionGuard) return;
  instance.__tdcSuspensionGuard = true;
  instance.interceptors.request.use(setHeader);
  instance.interceptors.response.use((r) => r, (err) => {
    if (isSuspendedReply(err?.response?.status, err?.response?.data)) setSuspension(err.response.data);
    return Promise.reject(err);
  });
}

function guardFetch() {
  const g = typeof globalThis !== "undefined" ? globalThis : global;
  if (!g || typeof g.fetch !== "function" || g.fetch.__tdcSuspensionGuard || !SERVER_ORIGIN) return;
  const real = g.fetch.bind(g);
  const guarded = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input?.url;
    if (typeof url !== "string" || !url.startsWith(SERVER_ORIGIN)) return real(input, init);
    const headers = { ...(init.headers || {}), [SUSPENSION_HEADER]: "1", [FEATURES_HEADER]: FEATURES_VALUE };
    const res = await real(input, { ...init, headers });
    if (res && res.status === 403 && typeof res.clone === "function") {
      try { const data = await res.clone().json(); if (isSuspendedReply(403, data)) setSuspension(data); } catch { /* not JSON */ }
    }
    return res;
  };
  guarded.__tdcSuspensionGuard = true;
  g.fetch = guarded;
}

export function installSuspensionGuard(...instances) {
  instances.forEach(guardAxios);
  guardFetch();
}

// Karachi is UTC+5 all year (no daylight saving): the same answer on every phone, whatever its time zone
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "20 Dec 2026, 3:00 pm" in Karachi time */
export function karachiText(d) {
  const t = new Date(d).getTime();
  if (!Number.isFinite(t)) return "";
  const k = new Date(t + 5 * 3600e3);
  const h = k.getUTCHours();
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${k.getUTCDate()} ${MONTHS[k.getUTCMonth()]} ${k.getUTCFullYear()}, ${h12}:${String(k.getUTCMinutes()).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

/** "until 20 Dec 2026, 3:00 pm (Karachi time)" · "permanently" */
export function untilLine(s) {
  if (!s || s.permanent || (!s.until && !s.untilText)) return "permanently";
  if (s.untilText) return `until ${String(s.untilText).replace(/\s*\(Karachi time\)$/, "")} (Karachi time)`;
  return `until ${karachiText(s.until)} (Karachi time)`;
}
