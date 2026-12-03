// app/src/ui/ErrorBoundary.js (fix/app-batch1)
// A render error shows "something went wrong" with "try again" and "go home" instead of a white screen.
//   <ErrorBoundary scope="root" onHome={...}>        the whole app (App.js): "go home" remounts it
//   screenBoundary                                    for a navigator's screenLayout: one boundary per screen
// The error is logged ("[error-boundary] <scope>: ...") and sent to crash reporting (monitoring/sentry, batch 3: with the
// scope and the component stack; nothing when reporting is off). The fallback uses
// react-native primitives and the design tokens only, so it can't fail the way the screen did.
import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { color as T, font as F, MAX_FONT_SCALE } from "../theme/tokens";
// (the navigation pieces load when "go home" is pressed: no load-time link between the ui kit and the navigators)

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null, attempt: 0 };
    this.retry = this.retry.bind(this);
    this.goHome = this.goHome.bind(this);
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error(`[error-boundary] ${this.props.scope || "screen"}: ${error?.message || error}`, info?.componentStack || "");
    // loaded here (like the navigation pieces): the ui kit has no load-time link to the SDK, and reporting can't break the fallback
    try { require("../monitoring/sentry").reportError(error, { scope: this.props.scope || "screen", componentStack: info?.componentStack }); } catch { /* reporting is optional */ }
  }

  retry() {
    // a new key remounts the children from scratch
    this.setState((s) => ({ error: null, attempt: s.attempt + 1 }));
  }

  goHome() {
    if (this.props.onHome) {
      this.props.onHome();
    } else {
      try {
        const { navigationRef } = require("../navigation/navigationRef");
        const { navigateAnywhere } = require("../navigation/routes");
        navigateAnywhere(navigationRef, "Home", {});
      } catch (e) {
        console.warn("[error-boundary] go home failed:", e?.message);
      }
    }
    this.retry();
  }

  render() {
    if (!this.state.error) return <React.Fragment key={this.state.attempt}>{this.props.children}</React.Fragment>;
    return (
      <View style={s.wrap} accessibilityRole="alert" testID="error-boundary">
        <Text style={s.title} maxFontSizeMultiplier={MAX_FONT_SCALE}>something went wrong</Text>
        <Text style={s.line} maxFontSizeMultiplier={MAX_FONT_SCALE}>this screen had a problem. try again, or go back home.</Text>
        <TouchableOpacity style={[s.btn, s.primary]} onPress={this.retry} accessibilityRole="button" accessibilityLabel="try again">
          <Text style={[s.btnText, s.primaryText]} maxFontSizeMultiplier={MAX_FONT_SCALE}>try again</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.btn} onPress={this.goHome} accessibilityRole="button" accessibilityLabel="go home">
          <Text style={s.btnText} maxFontSizeMultiplier={MAX_FONT_SCALE}>go home</Text>
        </TouchableOpacity>
      </View>
    );
  }
}

/** a navigator's screenLayout: each screen in its own boundary (a crash stays on that screen) */
export const screenBoundary = ({ children, route }) => <ErrorBoundary scope={route?.name}>{children}</ErrorBoundary>;

const s = StyleSheet.create({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: T.paper },
  title: { fontFamily: F.heading, fontSize: 22, color: T.ink, marginBottom: 8, textAlign: "center" },
  line: { fontFamily: F.body, fontSize: 15, color: T.textMuted, textAlign: "center", marginBottom: 24 },
  btn: { minHeight: 48, minWidth: 200, borderRadius: 24, alignItems: "center", justifyContent: "center", paddingHorizontal: 24, marginTop: 10, borderWidth: 1, borderColor: T.ink },
  primary: { backgroundColor: T.ink },
  btnText: { fontFamily: F.bodyBold, fontSize: 15, color: T.ink },
  primaryText: { color: T.paper },
});
