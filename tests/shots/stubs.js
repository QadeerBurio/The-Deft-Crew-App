// tests/shots/stubs.js — what the screenshot build puts in place of native-only modules (the screens themselves are the
// real app code, rendered with react-native-web). Everything here is fake and local: no network, no storage.
import React, { createContext } from "react";
import { View, Text, StyleSheet } from "react-native";

// ---------- navigation: the route and the calls ----------
export const nav = { calls: [], navigate: (...a) => nav.calls.push(a), replace: (...a) => nav.calls.push(a), goBack: () => {}, dispatch: () => {}, setParams: () => {}, addListener: () => () => {} };
export const useNavigation = () => nav;
export const useRoute = () => ({ params: window.__scene?.params || {} });
export const usePreventRemove = () => {};
export const useFocusEffect = (cb) => React.useEffect(() => cb(), []); // eslint-disable-line react-hooks/exhaustive-deps
export const useIsFocused = () => true;
export const NavigationContainer = ({ children }) => children;

// ---------- icons: a small glyph per name (the real icon font isn't loaded on the web build) ----------
const GLYPH = { "checkmark-circle": "✓", checkmark: "✓", "alert-circle": "!", "chevron-forward": "›", "chevron-down": "⌄", "chevron-up": "⌃", close: "×", "create-outline": "✎", "cloud-upload-outline": "⇪", "person-circle-outline": "☺", "chatbubbles-outline": "✉", "document-text-outline": "▤", "arrow-forward": "→", "arrow-back": "←", "eye-outline": "◉", "checkmark-done": "✓", mic: "●", "mic-outline": "●" };
export const Ionicons = ({ name, size = 18, color = "#111" }) => <Text style={{ fontSize: size * 0.9, color, width: size, textAlign: "center", fontWeight: "700" }}>{GLYPH[name] || "•"}</Text>;
export const MaterialIcons = Ionicons; export const MaterialCommunityIcons = Ionicons; export const FontAwesome = Ionicons; export const Feather = Ionicons;

// ---------- layout helpers ----------
export const SafeAreaView = ({ children, style }) => <View style={[{ flex: 1 }, style]}>{children}</View>;
export const SafeAreaProvider = ({ children }) => children;
export const useSafeAreaInsets = () => ({ top: 0, bottom: 0, left: 0, right: 0 });
export const KeyboardAvoidingView = ({ children, style }) => <View style={style}>{children}</View>;
export const KeyboardStickyView = ({ children }) => <View>{children}</View>;
export const KeyboardAwareScrollView = ({ children, style, contentContainerStyle }) => <View style={[style, { overflow: "scroll" }]}><View style={contentContainerStyle}>{children}</View></View>;
export const KeyboardProvider = ({ children }) => children;

// ---------- the page meter's WebView: reports the measurement Chrome made of the same resume beforehand ----------
export const WebView = ({ onMessage, injectedJavaScript, style, source }) => {
  React.useEffect(() => {
    if (!onMessage || !/tdc-page/.test(injectedJavaScript || "")) return undefined;
    const p = window.__scene?.page;
    const t = setTimeout(() => p && onMessage({ nativeEvent: { data: JSON.stringify({ type: "tdc-page", ...p }) } }), 30);
    return () => clearTimeout(t);
  }, [onMessage, injectedJavaScript]);
  const st = StyleSheet.flatten(style) || {};
  // a template card: the real resume HTML, scaled into the card (the page meter's hidden one shows nothing)
  if (source?.html && !/tdc-page/.test(injectedJavaScript || "") && st.width) {
    const k = st.width / 794;
    return (
      <View style={[style, { overflow: "hidden", backgroundColor: "#fff" }]}>
        {React.createElement("iframe", { srcDoc: source.html.replace("<style>", "<style>@media screen { html { background: #fff !important; } body { padding: 0 !important; } .page { box-shadow: none !important; margin: 0 !important; } }"), title: "resume", style: { width: 794, height: 1123, border: 0, transform: `scale(${k})`, transformOrigin: "0 0", pointerEvents: "none" } })}
      </View>
    );
  }
  return <View style={[style, { backgroundColor: "#fff" }]} />;
};

// ---------- the app's own modules ----------
export const ResumeContext = createContext(null);
export const AuthContext = createContext(null);
export const useFlag = () => true;
export const funnel = () => {};
export const metaEvents = new Proxy({}, { get: () => () => {} });
export const getMyProfessionalProfile = async () => ({ profile: null });
export const finishShown = async () => false;
export const markFinishShown = async () => {};
export const hiddenTemplates = async () => [];
export const templateOutcomes = async () => ({ templates: [] });
export const knownFlag = () => true;
export const flagOn = async () => true;
export const subscribeFlags = () => () => {};
export const useGuestGate = () => ({ requireAccount: () => true, isGuest: false });
export const api = { get: async (url, cfg) => window.__scene.api("get", url, undefined, cfg), post: async (url, body, cfg) => window.__scene.api("post", url, body, cfg), put: async () => ({ data: {} }) };
export const AsyncStorage = { getItem: async () => null, setItem: async () => {}, removeItem: async () => {}, multiGet: async () => [], multiSet: async () => {} };
export const getDocumentAsync = async () => ({ canceled: true });
export const Audio = { requestPermissionsAsync: async () => ({ granted: true }), setAudioModeAsync: async () => {}, Recording: { createAsync: async () => ({ recording: { stopAndUnloadAsync: async () => {}, getURI: () => "" } }) }, RecordingOptionsPresets: { HIGH_QUALITY: {} } };
export const noop = () => {};
export default {};
