// app/src/growth/installReferrer.js (fix/invite-links): Android only. An invite link (go.gettdc.pk/i/<CODE>) sends an
// Android phone to the Play Store with the code in the install referrer (referrer=ref%3D<CODE>…; the app's own store
// link used utm_campaign=<CODE>). At the first launch after install the app reads it once (expo-application,
// getInstallReferrerAsync), keeps a valid code as the pending invite code (@tdc_pending_ref, the same place an opened
// invite link saves it) and Signup's referral field fills in from it (growth/InviteCodeExtras). The server credits
// the code at signup, as for a typed one. Never read again after the first try (a flag in storage), never on iOS (no
// install referrer there: the invite page copies the code instead), never over a code the student already has pending.
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Application from "expo-application";
import { PENDING_REF_KEY } from "./inviteLinks";

export const REFERRER_READ_KEY = "@tdc_install_referrer_read";
const CODE = /^[A-Z0-9]{4,12}$/;
const NOT_A_CODE = new Set(["TDC", "GOOGLE", "ORGANIC", "SHARE", "INVITE", "REFERRAL"]); // store defaults, never someone's code

/** the invite code in a Play install referrer string ("ref=ABC123&utm_source=invite…", "utm_campaign=ABC123"), or null */
export function codeFromReferrer(referrer) {
  let raw = String(referrer || "").trim();
  if (!raw) return null;
  // the referrer may arrive encoded once more (ref%3DABC%26…)
  if (!/[=&]/.test(raw) && /%3D/i.test(raw)) { try { raw = decodeURIComponent(raw); } catch { return null; } }
  const params = {};
  for (const part of raw.split("&")) {
    const i = part.indexOf("=");
    if (i <= 0) continue;
    let v = part.slice(i + 1);
    try { v = decodeURIComponent(v.replace(/\+/g, " ")); } catch { /* keep as is */ }
    params[part.slice(0, i).trim().toLowerCase()] = v.trim();
  }
  for (const key of ["ref", "utm_campaign"]) {
    const c = String(params[key] || "").toUpperCase();
    if (CODE.test(c) && !NOT_A_CODE.has(c)) return c;
  }
  return null;
}

/**
 * Once per install (Android): read the install referrer and keep its code for signup. Returns the code kept, or null.
 * deps (tests): { storage, app (expo-application), os }
 */
export async function readInstallReferrerOnce({ storage = AsyncStorage, app = Application, os = Platform.OS } = {}) {
  if (os !== "android" || typeof app?.getInstallReferrerAsync !== "function") return null;
  try {
    if (await storage.getItem(REFERRER_READ_KEY)) return null; // read already (or tried)
    await storage.setItem(REFERRER_READ_KEY, String(Date.now())); // first: a failure isn't retried on every launch
  } catch { return null; }
  let code = null;
  try { code = codeFromReferrer(await app.getInstallReferrerAsync()); } catch { return null; }
  if (!code) return null;
  try {
    const [token, guest, pending] = await Promise.all([storage.getItem("token"), storage.getItem("isGuest"), storage.getItem(PENDING_REF_KEY)]);
    if (token && guest !== "true") return null; // already signed in: an existing member
    if (pending) return null; // an opened invite link was first: keep that one
    await storage.setItem(PENDING_REF_KEY, code);
  } catch { return null; }
  return code;
}

export default readInstallReferrerOnce;
