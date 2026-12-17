// app/src/navigation/campusGate.js (feat/university-rules): every navigator's screen layout (instead of the plain
// screenBoundary): the same error boundary, and a screen of a feature group switched off for the student's campus
// (by its route name: app/src/utils/featureGroups.js groupOfRoute) shows FeatureOffScreen instead. So an old link, a
// push or any forgotten entry point lands on a friendly screen. Settings, profile, privacy, help: never a group.
import React from "react";
import { screenBoundary } from "../ui/ErrorBoundary";
import { groupOfRoute } from "../utils/featureGroups";
import useFeatureAccess from "../hooks/useFeatureAccess";
import FeatureOffScreen from "../screens/FeatureOffScreen";

export function CampusGate({ route, children }) {
  const group = groupOfRoute(route?.name);
  const on = useFeatureAccess(group);
  return on ? children : <FeatureOffScreen />;
}

export const campusScreen = ({ children, route }) => screenBoundary({ route, children: <CampusGate route={route}>{children}</CampusGate> });
