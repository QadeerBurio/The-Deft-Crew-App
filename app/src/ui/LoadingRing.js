import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { color as T } from "../theme/tokens";

export default function LoadingRing({ size = "small", color = T.yellow, style, accessibilityLabel = "Loading", ...props }) {
  const rotation = useRef(null);
  const diameter = size === "large" ? 32 : 16;
  const stroke = size === "large" ? 3 : 2;
  const track = color === T.white ? "rgba(255,255,255,0.28)" :
    color === T.ink ? "rgba(17,17,17,0.18)" : T.line;

  if (rotation.current === null) rotation.current = new Animated.Value(0);

  useEffect(() => {
    const loop = Animated.loop(Animated.timing(rotation.current, {
      toValue: 1,
      duration: 850,
      easing: Easing.linear,
      isInteraction: false,
      useNativeDriver: true,
    }));
    loop.start();
    return () => loop.stop();
  }, []);

  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={accessibilityLabel}
      accessibilityState={{ busy: true }} {...props} style={[styles.container, style]}>
      <Animated.View style={{
        width: diameter, height: diameter, borderRadius: diameter / 2, borderWidth: stroke,
        borderColor: track, borderTopColor: color, borderRightColor: color,
        transform: [{ rotate: rotation.current.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }],
      }} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: "center", justifyContent: "center" },
});
