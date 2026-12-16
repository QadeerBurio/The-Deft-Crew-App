// app/src/push/PushAskHost.js
// Plan N-3 (flag pushAskV2): the small sheet that asks for notifications after a good moment (push/pushAsk.js).
// Mounted once in App.js; shows nothing until pushMoment() fires. "turn on" → the OS prompt (the app tour waits
// for it, as on login) → the token is saved. "not now" → asked once more after 7 days, then only from Settings.
// pushReachV1 (ask.reach): the same sheet with push/reach.js's words; it holds the app tour while it shows; "turn on" →
// the phone's prompt, and its real answer is recorded (answerReach); the token is saved by the next sync (PushReach).
import React, { useEffect, useState } from "react";
import { COPY } from "./reach";
import { View, Text } from "react-native";
import Sheet from "../ui/Sheet";
import Button from "../ui/Button";
import api from "../api/api";
import { color as T, font as F, MAX_FONT_SCALE } from "../theme/tokens";
import { registerForPushNotificationsAsync, savePushTokenToServer } from "../utils/pushNotifications";
import { holdTour, releaseTour } from "../engagement/tour/tourGate";
import { onPushAsk, answer, answerReach } from "./pushAsk";
import * as afterOnboarding from "../onboarding/afterOnboarding"; // feat/ambassador-popup

export default function PushAskHost() {
  const [ask, setAsk] = useState(null); // { kind, reason }
  const [busy, setBusy] = useState(false);
  useEffect(() => onPushAsk(setAsk), []);
  // pushReachV1: the tour waits while the sheet is up
  useEffect(() => {
    if (!ask?.reach) return undefined;
    holdTour("push-ask-sheet");
    return () => releaseTour("push-ask-sheet");
  }, [ask]);

  const close = async (choice) => {
    if (busy) return;
    setBusy(true);
    holdTour("push-permission");
    try {
      if (ask?.reach) {
        await answerReach(choice, { counted: ask.counted !== false, register: () => registerForPushNotificationsAsync() });
      } else {
        await answer(choice, {
          register: () => registerForPushNotificationsAsync(),
          save: (token) => savePushTokenToServer(api, token),
        });
      }
    } finally {
      releaseTour("push-permission");
      setBusy(false);
      setAsk(null);
      if (afterOnboarding.showingNow() === "push") afterOnboarding.end("push"); // the next sheet may go
    }
  };

  if (!ask) return null;
  return (
    <Sheet visible onClose={() => close("not_now")} title={ask.reach ? COPY.title : "turn on notifications?"} scroll={false}>
      <View style={{ paddingHorizontal: 20, paddingBottom: 8 }}>
        <Text style={{ fontFamily: F.body, fontSize: 15, color: T.ink, lineHeight: 21, marginBottom: 16 }} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {ask.reach ? ask.reason : `${ask.reason}.`}
        </Text>
        <Button title={ask.reach ? COPY.on : "turn on"} onPress={() => close("on")} loading={busy} accessibilityLabel="turn on notifications" />
        <Button title={ask.reach ? COPY.notNow : "not now"} variant="ghost" onPress={() => close("not_now")} disabled={busy} style={{ marginTop: 8 }} />
      </View>
    </Sheet>
  );
}
