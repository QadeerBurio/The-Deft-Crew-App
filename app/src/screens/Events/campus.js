// screens/Events/campus.js — "My Campus" on the Events screen (Phase 2: event audience).
// The server decides which university a student belongs to (their saved university, matched exactly against the
// directory) and returns only that university's events: GET /api/events/feed?scope=campus, with the student's sign-in.
//   guest                 → "log in to see your campus events" (nothing is asked)
//   { state: no_university } → "update your university in your profile"
//   matched, no events    → "no campus events yet"
// The list is cached per account AND saved university (campusKey): a different account, signing out or a changed
// profile university never shows the previous campus's events; older entries are removed when the key changes.
import { useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

export const CAMPUS_ROOT = ["events", "campus"];

/** the saved university as the app knows it (an id, a populated row or just the typed name) */
export const universityKeyOf = (user) => {
  const u = user?.university;
  const id = u && typeof u === "object" ? u._id || u.id || "" : u || "";
  return `${String(id)}|${String(user?.universityName || (u && typeof u === "object" ? u.name : "") || "").trim().toLowerCase()}`;
};

/** the cache key for this account's campus list, or null for a guest */
export const campusKey = (user, isGuest) => {
  const uid = user?._id || user?.id;
  if (isGuest || !uid) return null;
  return [...CAMPUS_ROOT, String(uid), universityKeyOf(user)];
};

/** what My Campus shows: guest | loading | error | no_university | empty | list */
export function campusView({ key, isLoading, isError, data }) {
  if (!key) return "guest";
  if (isLoading && !data) return "loading";
  if (isError && !data) return "error";
  if (data?.campus?.state === "no_university") return "no_university";
  return (data?.events || []).length ? "list" : "empty";
}

/**
 * The campus list for the signed-in student. authGet(url, cfg): a GET with the student's token.
 * → { view, events, university, refetch }
 */
export function useCampusEvents({ user, isGuest, authGet, apiBase, enabled = true }) {
  const queryClient = useQueryClient();
  const key = campusKey(user, isGuest);
  const keyText = key ? JSON.stringify(key) : "";
  // a different account / university / signed out: drop every other campus list from the cache
  useEffect(() => {
    queryClient.removeQueries({ queryKey: CAMPUS_ROOT, predicate: (q) => JSON.stringify(q.queryKey) !== keyText });
  }, [keyText, queryClient]);
  const q = useQuery({
    queryKey: key || [...CAMPUS_ROOT, "guest"],
    enabled: !!key && enabled,
    queryFn: ({ signal }) => authGet(`${apiBase}/feed`, { params: { scope: "campus" }, signal }).then((r) => r.data),
    staleTime: 30 * 1000,
    retry: (n, err) => err?.response?.status !== 401 && n < 1,
  });
  const view = campusView({ key, isLoading: q.isLoading, isError: q.isError, data: q.data });
  const events = useMemo(() => (key && Array.isArray(q.data?.events) ? q.data.events : []), [key, q.data]);
  return { view, events, university: q.data?.campus?.university || null, refetch: q.refetch };
}
