// app/src/update/openStore.js
// Opens this app's page in the Play Store / App Store: the store app first, the web page if that fails.
import { Linking, Platform } from "react-native";
import { STORES, PLAY_STORE_PACKAGE, APP_STORE_ID } from "./versionPolicy";

export async function openStore(stores = STORES) {
  const ios = Platform.OS === "ios";
  const web = (ios ? stores?.ios : stores?.android) || (ios ? STORES.ios : STORES.android);
  const native = ios ? `itms-apps://apps.apple.com/app/id${APP_STORE_ID}` : `market://details?id=${PLAY_STORE_PACKAGE}`;
  try {
    await Linking.openURL(native);
    return "native";
  } catch {
    try {
      await Linking.openURL(web);
      return "web";
    } catch {
      return null;
    }
  }
}
