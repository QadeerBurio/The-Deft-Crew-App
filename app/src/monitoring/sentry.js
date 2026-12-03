// app/src/monitoring/sentry.js — crash reporting (fix/app-batch3). One place that talks to @sentry/react-native.
//   initSentry()                 App.js, once, before anything renders. Returns true when reporting is on.
//                                Off (does nothing, the app works as before) when:
//                                  - EXPO_PUBLIC_SENTRY_DSN is empty (an EAS environment variable)
//                                  - a development build (__DEV__)
//   reportError(error, extra)    the error boundaries (ui/ErrorBoundary): the error + where (scope) + component stack
//   setReportUser(id)            AuthContext: { id } only, never an e-mail or name; null when signed out
// Privacy: sendDefaultPii false, every event / transaction / breadcrumb goes through monitoring/scrub. No session
// replay, no screenshots, no view hierarchy. 10% of transactions. Unhandled errors and unhandled promise rejections
// are reported (ReactNativeErrorHandlers, set explicitly).
// environment: the EAS update channel ("preview" → preview, anything else → production).
// release: <bundle id>@<version>+<build>, dist: <build>: the same names the source-map upload uses (the Expo plugin
// uploads under that release), so stack traces map back to the source.
import * as Sentry from "@sentry/react-native";
import * as Application from "expo-application";
import * as Updates from "expo-updates";
import { scrubEvent, scrubBreadcrumb } from "./scrub";

let on = false;

export const sentryDsn = () => String(process.env.EXPO_PUBLIC_SENTRY_DSN || "").trim();

export function environmentOf(channel) {
  return channel === "preview" ? "preview" : "production";
}

export function releaseOf(app = Application) {
  const id = app.applicationId || "com.aqkhan110.tdc";
  const version = app.nativeApplicationVersion || "0.0.0";
  const build = app.nativeBuildVersion || "0";
  return { release: `${id}@${version}+${build}`, dist: String(build) };
}

/** the options Sentry starts with (exported for the tests) */
export function sentryOptions(dsn, { channel = Updates.channel, app = Application } = {}) {
  const { release, dist } = releaseOf(app);
  return {
    dsn,
    environment: environmentOf(channel),
    release,
    dist,
    sendDefaultPii: false,
    tracesSampleRate: 0.1,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    attachScreenshot: false,
    attachViewHierarchy: false,
    beforeSend: (event) => scrubEvent(event),
    beforeSendTransaction: (event) => scrubEvent(event),
    beforeBreadcrumb: (crumb) => scrubBreadcrumb(crumb),
    // unhandled errors and unhandled promise rejections (set explicitly, replacing the default one)
    integrations: (defaults) => [
      ...defaults.filter((i) => i && i.name !== "ReactNativeErrorHandlers"),
      Sentry.reactNativeErrorHandlersIntegration({ onerror: true, onunhandledrejection: true, patchGlobalPromise: true }),
    ],
  };
}

export function initSentry({ dsn = sentryDsn(), dev = typeof __DEV__ !== "undefined" && __DEV__ } = {}) {
  if (on) return true;
  if (!dsn || dev) return false; // no DSN, or a development build: nothing is set up, nothing is sent
  try {
    Sentry.init(sentryOptions(dsn));
    on = true;
  } catch (e) {
    console.warn("[sentry] not started:", e?.message || e);
    on = false;
  }
  return on;
}

export const sentryOn = () => on;

export function reportError(error, { scope, componentStack } = {}) {
  if (!on) return;
  try {
    Sentry.withScope((s) => {
      if (scope) s.setTag("boundary", String(scope));
      if (componentStack) s.setContext("react", { componentStack: String(componentStack).slice(0, 4000) });
      Sentry.captureException(error);
    });
  } catch { /* reporting never breaks the app */ }
}

export function setReportUser(id) {
  if (!on) return;
  try { Sentry.setUser(id ? { id: String(id) } : null); } catch { /* reporting never breaks the app */ }
}

export default { initSentry, reportError, setReportUser, sentryOn };
