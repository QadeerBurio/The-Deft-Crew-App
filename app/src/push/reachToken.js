// app/src/push/reachToken.js
// Push reach (flag pushReachV1): this phone's Expo token WITHOUT any prompt, for PushReach's sync. Apart from
// push/reach.js so the rules there load without the native device modules.
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import Constants from "expo-constants";
import { isOn, errorTypeOf } from "./reach";

/** this phone's token without any prompt: { token } | { errorType } | {} (not allowed, or not a real phone) */
export async function tokenIfAllowed() {
  let perm = null;
  try { perm = await Notifications.getPermissionsAsync(); } catch { return {}; }
  if (!isOn(perm) || !Device.isDevice) return {};
  const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
  if (!projectId) return { errorType: "no_project_id" };
  try {
    const res = await Notifications.getExpoPushTokenAsync({ projectId });
    return res?.data ? { token: res.data } : { errorType: "empty_token" };
  } catch (err) {
    return { errorType: errorTypeOf(err) };
  }
}

