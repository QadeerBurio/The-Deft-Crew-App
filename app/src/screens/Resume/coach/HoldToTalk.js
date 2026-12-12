// app/src/screens/Resume/coach/HoldToTalk.js
// P3-4b speak mode (flags resumeV2 + resumeSpeak): hold to talk, let go to stop (up to a minute); the answer is
// turned into text on the server and then treated exactly like typed text. The recording is deleted from the phone
// after it's sent, and the server doesn't keep it. Uses the installed expo-av (recording, like chat voice messages);
// owner backlog: move to expo-audio before the next SDK upgrade. Renders nothing with the flag off.
import LoadingRing from "../../../ui/LoadingRing";
import React, { useEffect, useRef, useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import useFlag from "../../../hooks/useFlag";
import { color as T, font as F, MAX_FONT_SCALE } from "../../../theme/tokens";
import { transcribe, SPEAK_FLAG } from "../../../resume/coach";

// expo-av and the file system load only when the button is used (nothing native is loaded for students who never talk)
const av = () => require("expo-av").Audio;
const fsLegacy = () => require("expo-file-system/legacy"); // SDK 54: the old API (deleteAsync) lives here

export const PRIVACY_LINE = "your voice is turned into text and not kept.";
const MAX_MS = 60000;

function durationLabel(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
const quietMode = () => av().setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true, shouldDuckAndroid: true, playThroughEarpieceAndroid: false }).catch(() => {});

export default function HoldToTalk({ onText, disabled = false, compact = false, onStatus }) {
  const on = useFlag(SPEAK_FLAG) === true;
  const rec = useRef(null);
  const held = useRef(false);
  const mounted = useRef(true);
  const starting = useRef(false);
  const onTextRef = useRef(onText);
  onTextRef.current = onText;
  const startedAt = useRef(0);
  const timer = useRef(null);
  const [state, setState] = useState("idle"); // idle | recording | working
  const [msg, setMsg] = useState("");
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (state !== "recording") return undefined;
    const tick = setInterval(() => {
      setElapsed(Math.floor(Math.min(MAX_MS, Date.now() - startedAt.current) / 1000));
    }, 250);
    return () => clearInterval(tick);
  }, [state]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      held.current = false;
      clearTimeout(timer.current);
      const recording = rec.current;
      rec.current = null;
      if (recording) {
        recording.stopAndUnloadAsync().catch(() => {}).finally(() => {
          const uri = recording.getURI();
          if (uri) fsLegacy().deleteAsync(uri, { idempotent: true }).catch(() => {});
          quietMode();
        });
      }
    };
  }, []);

  const start = async () => {
    if (state !== "idle" || starting.current || disabled) return;
    starting.current = true;
    held.current = true;
    setMsg("");
    setElapsed(0);
    try {
      const Audio = av();
      const perm = await Audio.requestPermissionsAsync();
      if (!mounted.current) return;
      if (!perm.granted) { setMsg("allow the microphone to answer by talking."); return; }
      if (!held.current) { setMsg("hold the button while you talk."); return; }
      await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true, staysActiveInBackground: false, shouldDuckAndroid: true, playThroughEarpieceAndroid: false });
      const preset = Audio.RecordingOptionsPresets.HIGH_QUALITY;
      const { recording } = await Audio.Recording.createAsync({
        ...preset,
        android: { ...preset.android, numberOfChannels: 1, bitRate: 64000 },
        ios: { ...preset.ios, numberOfChannels: 1, bitRate: 64000 },
      });
      rec.current = recording;
      startedAt.current = Date.now();
      if (!held.current || !mounted.current) {
        await stop();
        return;
      }
      setState("recording");
      timer.current = setTimeout(() => stop(), MAX_MS); // a minute at most
    } catch {
      await quietMode();
      if (mounted.current) {
        setMsg("couldn't start recording. try again in a moment.");
        setState("idle");
      }
    } finally {
      starting.current = false;
    }
  };

  const stop = async () => {
    held.current = false;
    clearTimeout(timer.current);
    const r = rec.current;
    rec.current = null;
    if (!r) return;
    if (mounted.current) setState("working");
    let uri = null;
    try {
      await r.stopAndUnloadAsync();
      uri = r.getURI();
      if (!mounted.current) return;
      const seconds = (Date.now() - startedAt.current) / 1000;
      setElapsed(Math.floor(Math.min(MAX_MS / 1000, seconds)));
      if (seconds < 1) { setMsg("hold the button while you talk."); return; }
      await quietMode();
      const text = await transcribe(uri, Math.min(60, seconds));
      if (!mounted.current) return;
      if (text) onTextRef.current?.(text); else setMsg("we didn't catch that. try again a little closer to the phone.");
    } catch (e) {
      if (mounted.current) setMsg(e?.response?.status === 413 ? "keep it under a minute." : "couldn't turn that into text. try again or type it.");
    } finally {
      uri = uri || r.getURI();
      if (uri) fsLegacy().deleteAsync(uri, { idempotent: true }).catch(() => {});
      await quietMode();
      if (mounted.current) setState("idle");
    }
  };

  const recording = state === "recording";
  const working = state === "working";
  const unavailable = working || (disabled && state === "idle");
  const duration = durationLabel(elapsed);
  const label = recording ? "Release to stop" : working ? "Transcribing..." : "Hold to talk";
  const status = msg || (recording ? "Listening. Release to stop." : working ? "Transcribing..." : "");
  const statusDuration = recording || working ? duration : null;
  useEffect(() => {
    if (!on || !compact || !onStatus) return undefined;
    onStatus(status ? { text: status, error: !!msg, duration: statusDuration, recording } : null);
    return () => onStatus(null);
  }, [on, compact, onStatus, status, msg, statusDuration, recording]);

  if (!on) return null;
  return (
    <View style={compact ? s.compact : s.wrap}>
      <Pressable
        onPressIn={start}
        onPressOut={stop}
        disabled={unavailable}
        style={({ pressed }) => [s.btn, compact && s.iconButton, recording && s.on, pressed && !recording && s.pressed, disabled && !recording && s.disabled]}
        accessibilityRole="button"
        accessibilityLabel="hold to talk: answer by speaking"
        accessibilityHint={compact ? "Hold to record. Release to stop. " + PRIVACY_LINE : PRIVACY_LINE}
        accessibilityState={{ busy: state !== "idle", disabled: unavailable }}
      >
        <View style={[s.micIcon, compact && s.compactMicIcon, recording && s.micIconRecording]}>
          {working ? <LoadingRing size="small" color={T.ink} /> : (
            <Ionicons name={recording ? "radio-button-on" : "mic"} size={compact ? 20 : 17} color={recording ? T.white : T.ink} />
          )}
        </View>
        {!compact && <Text style={[s.text, recording && s.recordingText]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{label}</Text>}
      </Pressable>
      {!compact && <Text style={[s.hint, msg && s.error]} accessibilityLiveRegion="polite" maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {msg || (recording ? "Listening..." : working ? "Preparing an editable draft..." : PRIVACY_LINE)}
      </Text>}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { marginVertical: 6 },
  compact: { flexShrink: 0 },
  iconButton: { width: 46, height: 46, borderRadius: 15, marginBottom: 3, padding: 0, paddingStart: 0, paddingEnd: 0, justifyContent: "center", backgroundColor: T.yellowSoft, borderWidth: 1, borderColor: T.yellow },
  btn: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, borderRadius: 15, paddingStart: 6, paddingEnd: 12, paddingVertical: 6, backgroundColor: T.yellowSoft },
  micIcon: { width: 30, height: 30, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: T.yellow },
  compactMicIcon: { backgroundColor: "transparent" },
  micIconRecording: { backgroundColor: "transparent" },
  on: { backgroundColor: T.danger, borderColor: T.danger },
  pressed: { backgroundColor: T.sand },
  disabled: { opacity: 0.55 },
  text: { flexShrink: 1, fontFamily: F.bodyBold, fontSize: 14, color: T.ink },
  recordingText: { color: T.white },
  hint: { fontFamily: F.body, fontSize: 12, color: T.textMuted, marginTop: 3 },
  error: { color: T.danger },
});
