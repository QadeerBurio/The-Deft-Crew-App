// What a scanner shows until the camera is allowed (fix/camera-permission).
//   ask      → why tdc needs the camera + "Allow camera access" (the system prompt)
//   blocked  → the phone won't ask again (denied, "don't ask again", or turned off in Settings):
//              explain + "Open Settings"; coming back to the app checks again
//   checking → a short wait while the permission is read
// `permission` is expo-camera's PermissionResponse ({ granted, status, canAskAgain }) or null.
import React, { useEffect, useRef } from 'react';
import { AppState, Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import LoadingRing from '../ui/LoadingRing';
import { color as T, font as F, MAX_FONT_SCALE } from '../theme/tokens';

export const COUNTER_QR_REASON = "tdc uses the camera to scan a brand's QR at the counter.";
export const EVENT_QR_REASON = "tdc uses the camera to scan the event's QR.";

export function cameraAccessState(permission) {
  if (!permission) return 'checking';
  if (permission.granted) return 'granted';
  return permission.canAskAgain === false ? 'blocked' : 'ask';
}

export function openCameraSettings() {
  return Linking.openSettings().catch(() => {});
}

export default function CameraAccess({ permission, onAllow, onRecheck, reason = COUNTER_QR_REASON, dark = false }) {
  const state = cameraAccessState(permission);
  const appState = useRef(AppState.currentState);

  // back from Settings → read the permission again, so the scanner opens without closing the screen
  useEffect(() => {
    if (!onRecheck || state === 'granted') return undefined;
    const sub = AppState.addEventListener('change', (next) => {
      if (appState.current !== 'active' && next === 'active') onRecheck();
      appState.current = next;
    });
    return () => sub.remove();
  }, [onRecheck, state]);

  if (state === 'granted') return null;
  const ink = dark ? T.white : T.ink;
  const muted = dark ? T.onInkMuted : T.ink;

  if (state === 'checking') {
    return (
      <View style={s.box} accessibilityLiveRegion="polite">
        <LoadingRing size="large" />
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[s.title, { color: ink }]}>Checking camera access…</Text>
      </View>
    );
  }

  const blocked = state === 'blocked';
  return (
    <View style={s.box}>
      <Ionicons name={blocked ? 'camera-off' : 'camera'} size={44} color={ink} />
      <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[s.title, { color: ink }]} accessibilityRole="header">
        {blocked ? 'Camera access is off' : 'Allow the camera to scan'}
      </Text>
      <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[s.body, { color: muted }]}>
        {blocked ? `${reason} Turn on Camera for tdc in your phone's Settings, then come back here.` : reason}
      </Text>
      <TouchableOpacity
        style={s.button}
        onPress={blocked ? openCameraSettings : onAllow}
        accessibilityRole="button"
        accessibilityLabel={blocked ? 'Open Settings to turn on the camera' : 'Allow camera access'}
      >
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={s.buttonText}>{blocked ? 'Open Settings' : 'Allow camera access'}</Text>
      </TouchableOpacity>
    </View>
  );
}

const s = StyleSheet.create({
  box: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, paddingVertical: 24, gap: 10 },
  title: { fontFamily: F.bodyBold, fontSize: 17, textAlign: 'center' },
  body: { fontFamily: F.body, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  button: { marginTop: 8, minHeight: 48, paddingHorizontal: 24, borderRadius: 24, backgroundColor: T.yellow, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: F.bodyBold, fontSize: 15, color: T.ink },
});
