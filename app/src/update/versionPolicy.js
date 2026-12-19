// app/src/update/versionPolicy.js
// The update rules (feat/app-update-screen). The admin sets them (portal: Feature switches → app version);
// the server sends them at GET /api/app/version-policy.
//   below minimum      → "required": a full screen with "update now" (it can't be closed)
//   below recommended  → "recommended": a banner the student can close (once per recommended version)
//   otherwise, or no / broken policy → nothing (a server problem never blocks the app)
// No React Native here, so the rules are tested on their own (tests/app/app-update.test.js).
const VERSION_RE = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;

export const PLAY_STORE_PACKAGE = "com.aqkhan110.tdc";
export const APP_STORE_ID = "6765877675";
export const STORES = {
  android: `https://play.google.com/store/apps/details?id=${PLAY_STORE_PACKAGE}`,
  ios: `https://apps.apple.com/app/id${APP_STORE_ID}`,
};

export const isVersion = (v) => VERSION_RE.test(String(v || ""));

/** -1 | 0 | 1, by numbers (1.3.10 > 1.3.9) */
export function compareVersions(a, b) {
  const pa = String(a).split(".").map(Number);
  const pb = String(b).split(".").map(Number);
  for (let i = 0; i < 3; i += 1) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

/** { state: "required" | "recommended" | null, target, message } */
export function decide(current, policy) {
  const none = { state: null, target: null, message: "" };
  if (!isVersion(current) || !policy || typeof policy !== "object") return none;
  const message = typeof policy.message === "string" ? policy.message.slice(0, 200) : "";
  if (isVersion(policy.minimum) && compareVersions(current, policy.minimum) < 0) {
    return { state: "required", target: isVersion(policy.recommended) ? policy.recommended : policy.minimum, message };
  }
  if (isVersion(policy.recommended) && compareVersions(current, policy.recommended) < 0) {
    return { state: "recommended", target: policy.recommended, message };
  }
  return none;
}

/** the key that remembers "later" for one recommended version (a newer one shows the banner again) */
export const dismissKey = (target) => `tdc_update_later_${target}`;

