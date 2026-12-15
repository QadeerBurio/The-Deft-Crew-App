// ui/ShareCard.js: branded share cards (P1-5, flag shareCards). One card, shown in a sheet as a preview and shared as
// a 1080×1350 PNG (react-native-view-shot + expo-sharing). Every card has the tdc mark, a QR code and the student's
// store link (go.gettdc.pk), so each share brings people to tdc.
// Variants (only real data; nothing personal):
//   invite       "join me on tdc" + the code
//   levelUp      data.level: "I just reached <level> on tdc"
//   resumeReady  "my resume is ready" (no personal data at all)
//   savings      data.amount (PKR, from /offers/my-total-savings): "I saved rs X this month with tdc"
//   confession   data.text: the confession text only, never a handle or name (P4-5); with data.url (P4c) the QR and the
//                link are the confession's own page (gettdc.pk/c/<id>) and no invite code is printed, so the card can't
//                point at whoever shared it
// The sheet has a visible close button and closes with Android back.
import LoadingRing from "./LoadingRing";
import React, { useRef, useState } from "react";
import { View, Text, Modal, TouchableOpacity, Platform, ScrollView, StyleSheet, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ViewShot from "react-native-view-shot";
import * as Sharing from "expo-sharing";
import QRCode from "react-native-qrcode-svg";
import { Ionicons } from "@expo/vector-icons";
import { color as T, font as F, MAX_FONT_SCALE } from "../theme/tokens";
import { CREW_INVITE_OPTIONS, inviteLink } from "../growth/inviteLinks";
import useFlag from "../hooks/useFlag";

const W = 300; // preview width; captured at 1080 × 1350 (4:5)

function lines(variant, data) {
  switch (variant) {
    case "levelUp": return { big: `i just reached ${String(data?.level || "a new level").toLowerCase()}`, small: "on tdc, the student app" };
    case "resumeReady": return { big: "my resume is ready", small: "built on tdc, the student app" };
    case "savings": return { big: `i saved rs ${Number(data?.amount || 0).toLocaleString("en-US")} this month`, small: "with student deals on tdc" };
    case "confession": return { big: String(data?.text || "").slice(0, 220), small: "sent from tdc confessions", quote: true };
    default: return { big: "join me on tdc", small: "deals, jobs and your campus, in one app" };
  }
}

export function ShareCardView({ variant = "invite", code, data, links = false, width = W }) {
  const scale = width / W;
  const own = variant === "confession" && /^https:\/\//.test(String(data?.url || ""));
  // Crew invitation cards put the store link in the QR and print the referral code separately. Other sharing variants keep their existing link policy.
  const link = own ? String(data.url) : variant === "invite" && code ? inviteLink(code, "image", CREW_INVITE_OPTIONS) : inviteLink(code, "direct", { links, os: Platform.OS });
  if (own) code = null;
  const t = lines(variant, data);
  return (
    <View style={{ width, height: width * 1.25, backgroundColor: T.ink, borderRadius: 24 * scale, padding: 22 * scale, justifyContent: "space-between" }} collapsable={false}>
      <View style={{ alignSelf: "flex-start", backgroundColor: T.yellow, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 }}>
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={{ fontFamily: F.headingBold, fontSize: 16 * scale, color: T.ink }}>tdc</Text>
      </View>
      <View>
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={{ fontFamily: F.headingBold, fontSize: (t.quote ? 18 : 26) * scale, lineHeight: (t.quote ? 24 : 30) * scale, color: T.white }} numberOfLines={t.quote ? 8 : 3}>
          {t.quote ? `“${t.big}”` : t.big}
        </Text>
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={{ fontFamily: F.body, fontSize: 14 * scale, color: T.onInkMuted, marginTop: 8 * scale }}>{t.small}</Text>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          {!!code && <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={{ fontFamily: F.bodyBold, fontSize: 15 * scale, color: T.yellow, letterSpacing: 1 }}>code {String(code).toUpperCase()}</Text>}
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={{ fontFamily: F.body, fontSize: 11 * scale, color: T.onInkMuted, marginTop: 2 }} numberOfLines={1}>{link.replace(/^https:\/\//, "").replace(/\?.*$/, "")}</Text>
        </View>
        <View style={{ backgroundColor: T.white, padding: 6, borderRadius: 10 }}>
          <QRCode value={link} size={64 * scale} color={T.ink} backgroundColor={T.white} ecl="M" />
        </View>
      </View>
    </View>
  );
}

export default function ShareCardSheet({ visible, onClose, variant = "invite", code, data, onShared, onShareMessage }) {
  const links = useFlag("launchLinks") === true;
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const previewWidth = Math.max(1, Math.min(W, width - insets.left - insets.right - 40, Math.max(180, (height - insets.top - insets.bottom - 180) / 1.25)));
  const shot = useRef(null);
  const sharing = useRef(false);
  const [imageSelected, setImageSelected] = useState(false);
  const choosingFormat = Boolean(onShareMessage && !imageSelected);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const close = () => {
    if (sharing.current) return;
    setError("");
    setImageSelected(false);
    onClose();
  };
  const share = async () => {
    if (sharing.current) return;
    sharing.current = true;
    setBusy(true); setError("");
    try {
      if (!(await Sharing.isAvailableAsync())) {
        setError("Image sharing is unavailable on this device.");
        return;
      }
      const uri = await shot.current?.capture();
      if (!uri) throw new Error("Image capture did not produce a file.");
      await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: "Share image", UTI: "public.png" });
      onShared?.(variant);
    } catch {
      setError("Couldn’t share the image. Please try again.");
    } finally {
      sharing.current = false;
      setBusy(false);
    }
  };
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <View style={[styles.overlay, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
        <View style={[styles.sheet, { paddingBottom: Math.max(16, insets.bottom) }]}>
          <View style={styles.header}>
            <Text accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.title}>{choosingFormat ? "Share invite" : "Share as an image"}</Text>
            <TouchableOpacity onPress={close} disabled={busy} accessibilityRole="button" accessibilityLabel="close" style={styles.close}>
              <Ionicons name="close" size={22} color={T.ink} />
            </TouchableOpacity>
          </View>
          {choosingFormat ? (
            <View style={styles.formatOptions}>
              <TouchableOpacity onPress={onShareMessage} accessibilityRole="button" style={styles.formatButton}>
                <Ionicons name="chatbubble-outline" size={20} color={T.ink} />
                <Text style={styles.shareText} maxFontSizeMultiplier={MAX_FONT_SCALE}>Share as a message</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setImageSelected(true)} accessibilityRole="button" style={styles.formatButton}>
                <Ionicons name="image-outline" size={20} color={T.ink} />
                <Text style={styles.shareText} maxFontSizeMultiplier={MAX_FONT_SCALE}>Share as an image</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <ScrollView style={styles.previewScroll} contentContainerStyle={styles.preview}>
                <ViewShot ref={shot} options={{ format: "png", quality: 1, width: 1080, height: 1350 }}>
                  <ShareCardView variant={variant} code={code} data={data} links={links} width={previewWidth} />
                </ViewShot>
              </ScrollView>
              {!!error && <Text accessibilityRole="alert" maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.error}>{error}</Text>}
              <TouchableOpacity onPress={share} disabled={busy} accessibilityRole="button" accessibilityLabel="share the card" accessibilityState={{ disabled: busy, busy }} style={styles.share}>
                {busy ? <LoadingRing color={T.ink} /> : <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.shareText}>Share image</Text>}
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: T.overlay, justifyContent: "flex-end" },
  sheet: { flexShrink: 1, maxHeight: "100%", backgroundColor: T.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 12 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  title: { flexShrink: 1, marginRight: 12, fontFamily: F.headingBold, fontSize: 20, color: T.ink },
  close: { width: 44, height: 44, borderRadius: 22, backgroundColor: T.sand, alignItems: "center", justifyContent: "center" },
  formatOptions: { gap: 8 },
  formatButton: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, padding: 12, borderRadius: 14, backgroundColor: T.sand },
  previewScroll: { flexGrow: 0, flexShrink: 1 },
  preview: { alignItems: "center" },
  error: { fontFamily: F.body, fontSize: 13, color: T.danger, marginTop: 10 },
  share: { minHeight: 48, borderRadius: 24, backgroundColor: T.yellow, alignItems: "center", justifyContent: "center", marginTop: 16, paddingHorizontal: 16 },
  shareText: { fontFamily: F.bodyBold, fontSize: 15, color: T.ink },
});
