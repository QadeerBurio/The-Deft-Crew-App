// EventsScreen.js — Manual events (internal form) + Imported events (external link) — both award points
import LoadingRing from "../../ui/LoadingRing";
import React, {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
  memo,
} from "react";
import { useStableCallback } from "../../hooks/useStableCallback";
import {
  Alert,
  Animated,
  AppState,
  Dimensions,
  useWindowDimensions,
  Easing,
  FlatList,
  Keyboard,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import RemoteImage from "../../ui/RemoteImage";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import axios from "axios";
import { useQueryClient } from "@tanstack/react-query";
import { useJobsDeviceCity as useHomeDeviceCity } from "../../services/jobsDeviceCity";
import { useCampusEvents } from "./campus"; // Phase 2: My Campus
import UniversityPicker from "../../components/UniversityPicker"; // fix/university-match-contact: My Campus's "pick your university"
import { universitiesApi } from "../../api/universitiesApi";
import { useOpenFromParams } from "../../engagement/hooks/useOpenFromParams";
import { AuthContext } from "../../context/AuthContext";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import { LinearGradient } from "../../ui/FlatGradient"; // flat fills, no gradients (design system)
import { useGuestGate } from "../../guest/GuestGate";
import { PressScale, EmptyState, SkeletonBlock } from "../../ui";
import { imageUrl } from "../../utils/imageUrl";
import useSavedEvents from "./useSavedEvents";
import io from "socket.io-client";
import { engagementBus, ENGAGEMENT_EVENTS } from "../../engagement/engagementBus";

import { color as T, font as F, MAX_FONT_SCALE } from "../../theme/tokens";
import { plainError } from "../../utils/plainError";
import Sheet from "../../ui/Sheet";
import RegisterSheet, { ProofSheet } from "./RegisterSheet";
import PaidProblem from "./PaidProblem";
import { cancelBlocked } from "./paidEvents";
import TicketButton from "./TicketButton";
import {
  getTemplates,
  cachedTemplates,
  priceLabel,
  seatsLabel,
  closesLabel,
  registrationState,
  detailRows,
  formatRs,
  PAYMENT_LABEL,
  fetchEvent,
  LIST_FRESH_MS,
  prefetchEvent,
  takePrefetchedEvent,
  isCancelled,
} from "./eventsV2";
import useFlag from "../../hooks/useFlag";
import { SERVER_ORIGIN } from "../../config/server";
import { isImportedEvent, getCategoryTheme, COLORS, formatCategoryLabel, eventCityLabel, real, eventImage, eventWhen, dateText, eventMeta, isPastEvent } from "./eventsFormat";
import { styles, EV } from "./eventsStyles";
import { SkeletonList, SaveButton, EventRow, ModernHeader } from "./EventCards";
const { height, width } = Dimensions.get("window");

const API_BASE = `${SERVER_ORIGIN}/api/events`;

// Last loaded events, so opening Events again shows them at once. `at` = when they were
// loaded: older than LIST_FRESH_MS (30 s) → refetched on focus; pull-to-refresh always.
const eventsCache = { events: null, at: 0 };
// fix/app-batch1: the feed goes through the app's React Query client (App.js), like Home: one request at a time
// across mounts, kept fresh for LIST_FRESH_MS; a refresh (pull, a registration, live seat counts) always refetches.
// No cache-buster / no-cache header any more: the server sends only an ETag, so nothing serves a stale copy.
const EVENTS_FEED_KEY = ["events", "feed"];
const SOCKET_URL = `${SERVER_ORIGIN}`;






















// ─── Main Screen ──────────────────────────────────────────────────────────
export default function EventsScreen() {
  const { token, user, isGuest, setUser } = useContext(AuthContext);
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const queryClient = useQueryClient(); // the events feed (EVENTS_FEED_KEY)
  const { requireAccount } = useGuestGate();
  // saved events: this student's own device list (none for guests)
  const savedUserId = token && !isGuest ? user?._id || user?.id || null : null;
  const { savedIds, isSaved, toggle: toggleSaved, prune: pruneSaved } = useSavedEvents(savedUserId);
  const [feedComplete, setFeedComplete] = useState(false); // the feed returned every event
  const [feedLoaded, setFeedLoaded] = useState(false);
  const onSave = useCallback(
    (ev) => {
      if (!requireAccount()) return; // guests: the sign up sheet
      if (ev?._id) toggleSaved(ev._id);
    },
    [requireAccount, toggleSaved]
  );
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions(); // details sheet = 85% (follows rotation)

  const [events, setEvents] = useState(eventsCache.events || []);
  const [loading, setLoading] = useState(!eventsCache.events);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [activeTab, setActiveTab] = useState("All");
  const [manualCity, setManualCity] = useState(null);
  const [myEventsCity, setMyEventsCity] = useState("All");
  const deviceCity = useHomeDeviceCity(isGuest ? null : (user?._id || user?.id));
  const [search, setSearch] = useState("");
  const [showCategories, setShowCategories] = useState(false);
  const [showCities, setShowCities] = useState(false);
  const [registerEvent, setRegisterEvent] = useState(null);
  const [registeredEventIds, setRegisteredEventIds] = useState([]);
  const [showApplied, setShowApplied] = useState(false);
  const [appliedEventsData, setAppliedEventsData] = useState([]);
  const [userEventsCount, setUserEventsCount] = useState(0);
  const [loadError, setLoadError] = useState(false);
  // Phase 2: All Events (public) or My Campus (the student's own university's events, decided by the server)
  const [scope, setScope] = useState("all");
  // fix/university-match-contact: a student My Campus couldn't match picks their university from the shared list
  // right here (the same list as signup and profile edit; the account then stores its id), and My Campus reloads
  const [uniPickerOpen, setUniPickerOpen] = useState(false);
  const [uniSaving, setUniSaving] = useState(false);
  const campus = useCampusEvents({
    user, isGuest, apiBase: API_BASE,
    authGet: (url, cfg = {}) => axios.get(url, tokenRef.current && !isGuest ? { ...cfg, headers: { ...(cfg.headers || {}), Authorization: `Bearer ${tokenRef.current}` } } : cfg),
  });
  const pickCampusUniversity = async (u) => {
    setUniPickerOpen(false);
    if (!u?.id) {
      Alert.alert("couldn't save your university", "check your connection and pick it again.");
      return;
    }
    setUniSaving(true);
    try {
      const saved = (await universitiesApi.setMine(u.id))?.university || { id: u.id, name: u.name, shortName: u.shortName, city: u.city };
      setUser?.((current) => (current ? { ...current, university: { _id: saved.id, name: saved.name, shortName: saved.shortName, city: saved.city }, universityName: saved.name } : current));
      campus.refetch?.();
    } catch (e) {
      Alert.alert("couldn't save your university", e?.message || "check your connection and pick it again.");
    } finally {
      setUniSaving(false);
    }
  };
  const onCampus = scope === "campus" && !showApplied;

  // Dynamic categories fetched from backend
  const [categories, setCategories] = useState([]);

  const headerOpacity = useRef(new Animated.Value(0)).current;
  const headerTranslate = useRef(new Animated.Value(-20)).current;
  const filterOpacity = useRef(new Animated.Value(0)).current;
  const filterTranslate = useRef(new Animated.Value(20)).current;
  const listOpacity = useRef(new Animated.Value(0)).current;

  // events v2: category templates (labels for event details) and "send proof again"
  const [templates, setTemplates] = useState(cachedTemplates());
  const [proofFor, setProofFor] = useState(null); // { registration, event }
  const [detailStatus, setDetailStatus] = useState("fresh"); // loading | fresh | offline
  const openIdRef = useRef(null);
  const feedRequest = useRef(null); // one /feed request at a time
  useEffect(() => {
    let alive = true;
    getTemplates()
      .then((t) => alive && setTemplates(t))
      .catch(() => {}); // labels fall back to the detail keys
    return () => {
      alive = false;
    };
  }, []);

  const deviceCityLabel = eventCityLabel(deviceCity);
  const availableCities = useMemo(() => {
    const cities = new Map();
    for (const event of [...events, ...campus.events]) {
      const label = eventCityLabel(event.city);
      if (label) cities.set(label.toLowerCase(), label);
    }
    if (deviceCityLabel && !cities.has(deviceCityLabel.toLowerCase())) {
      cities.set(deviceCityLabel.toLowerCase(), deviceCityLabel);
    }
    return ["All", ...Array.from(cities.values()).sort((a, b) => a.localeCompare(b))];
  }, [events, campus.events, deviceCityLabel]);
  const nearbyCity = availableCities.find((city) => city !== "All" && city.toLowerCase() === deviceCityLabel.toLowerCase());
  const usingLocation = !showApplied && manualCity === null && !!nearbyCity;
  const activeCity = showApplied ? myEventsCity : (manualCity ?? nearbyCity ?? "All");
  const setActiveCity = showApplied ? setMyEventsCity : setManualCity;

  // Derive categories from the loaded events (like cities), merging with the
  // backend-provided list so nothing gets lost during a partial fetch.
  const availableCategories = useMemo(() => {
    const set = new Set();

    [...events, ...campus.events].forEach((ev) => {
      const push = (v) => {
        if (!v) return;
        const s = String(v).trim();
        if (!s) return;
        if (s.toLowerCase() === "general") return;
        set.add(s);
      };
      push(ev.type);
      if (Array.isArray(ev.categories)) ev.categories.forEach(push);
      if (Array.isArray(ev.tags)) ev.tags.forEach(push);
    });

    (categories || []).forEach((c) => {
      const s = String(c || "").trim();
      if (!s) return;
      if (s.toLowerCase() === "general") return;
      set.add(s);
    });

    return ["All", ...Array.from(set).sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: "base" })
    )];
  }, [events, categories, campus.events]);

  const handleRegister = (eventItem) => {
    if (!eventItem) return;
    // Event Creator (Phase 1): a cancelled event takes no registrations (the server refuses too)
    if (isCancelled(eventItem)) {
      Alert.alert("Event cancelled", "This event was cancelled, so registration is closed.");
      return;
    }
    if (!requireAccount()) return;

    if (isEventRegistered(eventItem._id)) {
      const targetUrl =
        eventItem.registrationUrl ||
        eventItem.externalUrl ||
        eventItem.organizerWebsite;

      if (targetUrl) {
        let formattedUrl = targetUrl.trim();
        if (!/^https?:\/\//i.test(formattedUrl)) {
          formattedUrl = `https://${formattedUrl}`;
        }
        Linking.openURL(formattedUrl).catch(() => {
          Alert.alert("Notice", "Unable to open registration link.");
        });
      } else {
        Alert.alert("Already Registered", "You're already registered for this event.");
      }
      return;
    }

    if (isImportedEvent(eventItem)) {
      (async () => {
        try {
          const res = await axios.post(
            `${API_BASE}/track-external/${eventItem._id}`,
            {},
            { headers: { Authorization: `Bearer ${token}` } }
          );

          if (res?.data?.engagement?.popups?.length) {
            engagementBus.emit(
              ENGAGEMENT_EVENTS.POPUPS_QUEUED,
              res.data.engagement.popups
            );
          }

          engagementBus.emit(ENGAGEMENT_EVENTS.PROFILE_REFRESH);
          await fetchRegisteredEvents();
        } catch (e) {
          console.log("[track-external] failed:", e?.response?.data || e?.message);
        }
      })();

      const targetUrl =
        eventItem.registrationUrl ||
        eventItem.externalUrl ||
        eventItem.organizerWebsite;

      if (targetUrl) {
        let formattedUrl = targetUrl.trim();
        if (!/^https?:\/\//i.test(formattedUrl)) {
          formattedUrl = `https://${formattedUrl}`;
        }
        Linking.openURL(formattedUrl).catch(() => {
          Alert.alert("Notice", "Unable to open registration link.");
        });
      } else {
        const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(
          (eventItem.title || "") + " " + (eventItem.organizer || "") + " event registration"
        )}`;
        Linking.openURL(searchUrl).catch(() => {
          Alert.alert("Notice", "No registration link available for this event.");
        });
      }
      return;
    }

    const state = registrationState(eventItem);
    if (!state.open) {
      Alert.alert(state.reason, state.reason === "sold out" ? "this event is full." : "registration for this event has closed.");
      return;
    }
    setRegisterEvent(eventItem);
  };

  // after POST /register (RegisterSheet): points popups, profile, lists
  const onRegistered = (data) => {
    if (data?.engagement?.popups?.length) {
      engagementBus.emit(ENGAGEMENT_EVENTS.POPUPS_QUEUED, data.engagement.popups);
    }
    engagementBus.emit(ENGAGEMENT_EVENTS.PROFILE_REFRESH);
    fetchRegisteredEvents();
    fetchEvents(); // seats left / tickets left
    // push reach (pushReachV1): a good moment to ask for notifications; nothing when off
    try { require("../../push/pushAsk").pushMoment("event"); } catch { /* never blocks the screen */ }
  };

  useEffect(() => {
    bootstrap();

    const socket = io(SOCKET_URL, { transports: ["websocket"] });
    socket.emit("subscribe_events");

    socket.on("events:new_imported", (data) => {
      if (data?.events && Array.isArray(data.events)) {
        setEvents((prev) => {
          const existingIds = new Set(prev.map((e) => e._id));
          const newUnique = data.events.filter((e) => !existingIds.has(e._id));
          return [...newUnique, ...prev];
        });
      } else {
        fetchEvents();
      }
      fetchCategories();
    });

    socket.on("events:expired", () => {
      fetchEvents();
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  // fix/app-batch2: signed in / out while this screen stays mounted (a guest signs in from here): "registered" is
  // loaded again with the new token (the first load is bootstrap's)
  const firstToken = useRef(true);
  useEffect(() => {
    if (firstToken.current) { firstToken.current = false; return; }
    fetchRegisteredEvents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        fetchRegisteredEvents();
      }
    });
    return () => sub.remove();
  }, [token]);

  // Events list decides when the screen shows; categories and "registered"
  // load alongside without holding the screen.
  const bootstrap = async () => {
    const hadCache = !!eventsCache.events;
    if (hadCache) runEntranceAnimations();
    else setLoading(true);
    fetchCategories();
    fetchRegisteredEvents();
    try {
      await fetchEvents(true);
    } finally {
      setLoading(false);
      if (!hadCache) runEntranceAnimations();
    }
  };

  const runEntranceAnimations = () => {
    headerOpacity.setValue(0);
    headerTranslate.setValue(-20);
    filterOpacity.setValue(0);
    filterTranslate.setValue(20);
    listOpacity.setValue(0);

    Animated.parallel([
      Animated.timing(headerOpacity, { toValue: 1, duration: 220, useNativeDriver: true }),
      Animated.spring(headerTranslate, { toValue: 0, friction: 8, tension: 60, useNativeDriver: true }),
    ]).start();

    setTimeout(() => {
      Animated.parallel([
        Animated.timing(filterOpacity, { toValue: 1, duration: 220, useNativeDriver: true }),
        Animated.spring(filterTranslate, { toValue: 0, friction: 8, tension: 60, useNativeDriver: true }),
      ]).start();
    }, 60);

    setTimeout(() => {
      Animated.timing(listOpacity, { toValue: 1, duration: 200, useNativeDriver: true }).start();
    }, 100);
  };

  const fetchEvents = async (isInitial = false) => {
    if (feedRequest.current) return feedRequest.current; // already loading
    const run = (async () => {
    try {
      if (!isInitial) setRefreshing(true);
      // a refresh marks the cached feed stale first (works even if the phone's clock went back since it was cached)
      if (!isInitial) await queryClient.invalidateQueries({ queryKey: EVENTS_FEED_KEY, refetchType: "none" });
      const data = await queryClient.fetchQuery({
        queryKey: EVENTS_FEED_KEY,
        queryFn: ({ signal }) => axios.get(`${API_BASE}/feed`, { signal }).then((r) => r.data),
        staleTime: LIST_FRESH_MS, // first load / back on the screen: the cached feed if fresh; a refresh: always new
      });
      const res = { data };
      const fetchedEvents = Array.isArray(res.data) ? res.data : res.data?.events || [];
      setEvents(fetchedEvents);
      eventsCache.events = fetchedEvents;
      eventsCache.at = Date.now();
      setLoadError(false);
      const total = Array.isArray(res.data) ? fetchedEvents.length : Number(res.data?.total);
      setFeedComplete(!Number.isFinite(total) || fetchedEvents.length >= total);
      setFeedLoaded(true);
    } catch (error) {
      // nothing cached to show → the error state (ui kit) instead of an alert
      if (!eventsCache.events) setLoadError(true);
    } finally {
      setRefreshing(false);
      feedRequest.current = null;
    }
    })();
    feedRequest.current = run;
    return run;
  };

  // Back on this screen: refetch when the list is older than LIST_FRESH_MS (30 s)
  useFocusEffect(
    useCallback(() => {
      if (eventsCache.at && Date.now() - eventsCache.at > LIST_FRESH_MS) {
        fetchEvents(true);
        fetchRegisteredEvents();
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );

  // Fetch the distinct category list from the backend.
  // Fails silently — the derived `availableCategories` still covers the UI.
  const fetchCategories = async () => {
    try {
      const res = await axios.get(`${API_BASE}/categories`);
      const list = Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.data?.categories)
        ? res.data.categories
        : [];
      setCategories(list);
    } catch (error) {
      console.log("fetchCategories failed:", error?.message);
    }
  };

  // reads the token through a ref: the focus refresh and the socket handlers are from the first render, and kept the
  // token of that render (fix/app-batch2: after a guest signed in, the focus refresh cleared "registered")
  const fetchRegisteredEvents = async () => {
    const token = tokenRef.current;
    if (!token) {
      setRegisteredEventIds([]);
      setAppliedEventsData([]);
      return;
    }
    try {
      const res = await axios.get(`${API_BASE}/my-registrations`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      const rawList = Array.isArray(res.data) ? res.data : [];

      const ids = rawList
        .map((r) => {
          if (!r) return null;
          if (typeof r === "string") return r;
          if (r.eventId && typeof r.eventId === "object") {
            return r.eventId._id || r.eventId.id || null;
          }
          return r.eventId || null;
        })
        .filter(Boolean)
        .map(String);

      setRegisteredEventIds(ids);

      const appliedList = rawList
        .filter((r) => r && r.eventId && typeof r.eventId === "object")
        .map((r) => ({ event: r.eventId, registration: r }));
      setAppliedEventsData(appliedList);
    } catch (error) {
      console.log("Error fetching registrations:", error);
      setRegisteredEventIds([]);
      setAppliedEventsData([]);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([fetchEvents(), fetchCategories(), fetchRegisteredEvents(), campus.view === "guest" ? null : campus.refetch()]);
  };

  const handleCancelRegistration = async (event) => {
    if (!token) {
      requireAccount();
      return;
    }

    Alert.alert(
      "Cancel Registration",
      `Are you sure you want to cancel your registration for "${event.title}"?`,
      [
        { text: "No", style: "cancel" },
        {
          text: "Yes, Cancel",
          style: "destructive",
          onPress: async () => {
            try {
              await axios.delete(`${API_BASE}/register/${event._id}`, {
                headers: { Authorization: `Bearer ${token}` },
              });
              Alert.alert("Success", "Registration cancelled successfully.");
              await fetchRegisteredEvents();
            } catch (error) {
              // Phase 3b: a paid organizer event: the money is with the organizer (refund contact shown)
              const blocked = cancelBlocked(error);
              if (blocked) {
                Alert.alert(blocked.title, blocked.message);
                return;
              }
              Alert.alert(
                "Error",
                plainError(error, "Failed to cancel registration.")
              );
            }
          },
        },
      ]
    );
  };

  const normalizeCategoryStr = (str) => {
    if (!str) return "";
    let s = str.toString().trim().toLowerCase();
    if (s.length > 3 && s.endsWith("s")) s = s.slice(0, -1);
    return s;
  };

  const isCategoryMatch = (event, category) => {
    if (!category || category === "All") return true;
    const normTab = normalizeCategoryStr(category);

    if (event.type) {
      const normType = normalizeCategoryStr(event.type);
      if (normType === normTab || normType.includes(normTab) || normTab.includes(normType)) {
        return true;
      }
    }
    if (Array.isArray(event.categories)) {
      if (event.categories.some((cat) => {
        const n = normalizeCategoryStr(cat);
        return n === normTab || n.includes(normTab) || normTab.includes(n);
      })) return true;
    }
    if (Array.isArray(event.tags)) {
      if (event.tags.some((tag) => {
        const n = normalizeCategoryStr(tag);
        return n === normTab || n.includes(normTab) || normTab.includes(n);
      })) return true;
    }
    return false;
  };

  const isCityMatch = (event, city) => city === "All"
    || eventCityLabel(event.city).toLowerCase() === city.toLowerCase();

  const searchQuery = search.trim().toLowerCase();
  const filteredEvents = useMemo(() => {
    if (showApplied) {
      return appliedEventsData
        .map((item) => ({ ...item.event, registration: item.registration }))
        .filter((ev) => isCityMatch(ev, activeCity));
    }

    let list = onCampus ? campus.events : events;
    if (activeTab && activeTab !== "All") list = list.filter((e) => isCategoryMatch(e, activeTab));
    if (activeCity && activeCity !== "All") list = list.filter((e) => isCityMatch(e, activeCity));
    if (searchQuery) {
      const terms = searchQuery.split(/\s+/);
      list = list.filter((event) => {
        const text = [event.title, event.name, event.type, event.city, event.venue, event.location,
          event.organizerName, event.universityName, event.description, event.categories, event.tags].flat()
          .filter((value) => typeof value === "string").join(" ").toLowerCase();
        return terms.every((term) => text.includes(term));
      });
    }
    return list;
  }, [activeTab, activeCity, searchQuery, events, showApplied, appliedEventsData, onCampus, campus.events]);
  // every event this screen knows: All Events + My Campus (saved events can be either)
  const knownEvents = useMemo(() => (campus.events.length ? [...events, ...campus.events] : events), [events, campus.events]);

  const isEventRegistered = (eventId) => registeredEventIds.includes(eventId);

  // Saved events that are gone or past are dropped quietly (only after a fresh feed;
  // with a partial feed an id that isn't in it is kept, just not shown)
  useEffect(() => {
    if (!feedLoaded || !savedIds.length) return;
    if (campus.view === "loading") return; // a saved campus event isn't in the public feed: wait for My Campus too
    const byId = new Map(knownEvents.map((e) => [String(e._id), e]));
    const keep = savedIds.filter((id) => {
      const ev = byId.get(id);
      if (ev) return !isPastEvent(ev);
      return !feedComplete;
    });
    if (keep.length !== savedIds.length) pruneSaved(keep);
  }, [feedLoaded, feedComplete, knownEvents, savedIds, pruneSaved, campus.view]);

  // live saved events (same city filter as "registered")
  const savedEvents = useMemo(() => {
    if (!savedIds.length) return [];
    const byId = new Map(knownEvents.map((e) => [String(e._id), e]));
    return savedIds
      .map((id) => byId.get(id))
      .filter((e) => e && !isPastEvent(e))
      .filter((e) => isCityMatch(e, activeCity));
  }, [savedIds, knownEvents, activeCity]);

  const appliedCount = registeredEventIds.length + savedEvents.length;

  // List rows. All events: featured + "coming up.". Mine: "registered." then "saved.",
  // each with its own empty line.
  const listRows = useMemo(() => {
    if (!showApplied) return filteredEvents.map((e) => ({ kind: "event", key: String(e._id), event: e }));
    const rows = [{ kind: "header", key: "h-registered", title: "registered" }];
    if (filteredEvents.length) filteredEvents.forEach((e) => rows.push({ kind: "event", key: `r-${e._id}`, event: e }));
    else rows.push({ kind: "empty", key: "e-registered", which: "registered" });
    rows.push({ kind: "header", key: "h-saved", title: "saved" });
    if (savedEvents.length) savedEvents.forEach((e) => rows.push({ kind: "event", key: `s-${e._id}`, event: e }));
    else rows.push({ kind: "empty", key: "e-saved", which: "saved" });
    return rows;
  }, [showApplied, filteredEvents, savedEvents]);

  // Phase 2: All Events / My Campus (not on "mine")
  const renderScopeToggle = () =>
    showApplied ? null : (
      <View style={EV.scopeToggle} accessibilityRole="tablist">
        {[["all", "All events", "calendar-outline"], ["campus", "My campus", "school-outline"]].map(([key, label, icon]) => {
          const active = scope === key;
          return (
            <TouchableOpacity
              key={key}
              style={[EV.scopeOption, active && EV.scopeOptionOn]}
              activeOpacity={0.8}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected: active }}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setScope(key);
              }}
            >
              <Ionicons name={icon} size={17} color={active ? T.ink : T.textMuted} />
              <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[EV.scopeText, active && EV.scopeTextOn]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    );

  const categoryLabel = activeTab === "All" ? "All categories" : formatCategoryLabel(activeTab);
  const resetFilters = () => { setSearch(""); setActiveCity("All"); setActiveTab("All"); };

  const renderSearch = () => showApplied ? null : (
    <Animated.View style={[EV.searchRow, { opacity: filterOpacity, transform: [{ translateY: filterTranslate }] }]}>
      <View style={EV.searchField}>
        <Ionicons name="search-outline" size={20} color={T.textMuted} />
        <TextInput style={EV.searchInput} value={search} onChangeText={setSearch} maxLength={120}
          placeholder="Search events" placeholderTextColor={T.textMuted} accessibilityLabel="Search events"
          returnKeyType="search" />
        {!!search && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8} onPress={() => setSearch("")}>
            <Ionicons name="close-circle" size={20} color={T.textMuted} />
          </TouchableOpacity>
        )}
      </View>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Filter by category, ${categoryLabel}`}
        style={[EV.filterButton, activeTab !== "All" && EV.filterButtonOn]}
        onPress={() => { Keyboard.dismiss(); setShowCities(false); setShowCategories(true); }}>
        <Ionicons name="options-outline" size={23} color={T.ink} />
      </TouchableOpacity>
    </Animated.View>
  );

  const renderCities = () => (
    <View style={EV.citySection}>
      <TouchableOpacity style={EV.cityButton} accessibilityRole="button"
        accessibilityLabel={`City, ${activeCity === "All" ? "All cities" : activeCity}`}
        accessibilityState={{ expanded: showCities }}
        onPress={() => { Keyboard.dismiss(); setShowCities((open) => !open); }}>
        <View style={EV.cityIcon}>
          <Ionicons name={usingLocation ? "navigate-outline" : "location-outline"} size={18} color={T.ink} />
        </View>
        <View style={EV.grow}>
          <Text style={EV.optionLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {activeCity === "All" ? "All cities" : activeCity}
          </Text>
          {usingLocation && <Text style={EV.citySource} maxFontSizeMultiplier={MAX_FONT_SCALE}>Based on your location</Text>}
        </View>
        <Ionicons name={showCities ? "chevron-up" : "chevron-down"} size={17} color={T.textMuted} />
      </TouchableOpacity>
      {showCities && (
        <ScrollView style={EV.cityOptions} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
          {!showApplied && nearbyCity && (
            <TouchableOpacity style={[EV.optionRow, usingLocation && EV.optionOn]} accessibilityRole="button"
              accessibilityState={{ selected: usingLocation }}
              onPress={() => { setManualCity(null); setShowCities(false); }}>
              <Ionicons name="navigate-outline" size={17} color={T.ink} />
              <Text style={[EV.optionLabel, EV.grow]} maxFontSizeMultiplier={MAX_FONT_SCALE}>Use my location</Text>
              {usingLocation && <Ionicons name="checkmark" size={19} color={T.ink} />}
            </TouchableOpacity>
          )}
          {availableCities.map((city) => (
            <TouchableOpacity key={city} style={[EV.optionRow, !usingLocation && activeCity === city && EV.optionOn]}
              accessibilityRole="button" accessibilityState={{ selected: !usingLocation && activeCity === city }}
              onPress={() => { setActiveCity(city); setShowCities(false); }}>
              <Text style={[EV.optionLabel, EV.grow]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{city === "All" ? "All cities" : city}</Text>
              {!usingLocation && activeCity === city && <Ionicons name="checkmark" size={19} color={T.ink} />}
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
    </View>
  );

  const handleMenuPress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setShowCities(false);
    setShowApplied(!showApplied);
    if (!showApplied) {
      setActiveTab("All");
      setMyEventsCity("All");
    }
  };

  const handleBackPress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (selectedEvent) {
      setSelectedEvent(null);
      return;
    }
    if (navigation.canGoBack && navigation.canGoBack()) {
      navigation.goBack();
    }
  };

  const closeDetail = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    openIdRef.current = null;
    setSelectedEvent(null);
  };

  // Details: show the list's copy at once, then the latest event (GET /api/events/:id).
  // The list's copy stays only while loading or when offline.
  // the details request with the student's token: a cancelled event they registered for still loads (guests: 404)
  const authGet = (url, cfg = {}) => axios.get(url, tokenRef.current && !isGuest ? { ...cfg, headers: { ...(cfg.headers || {}), Authorization: `Bearer ${tokenRef.current}` } } : cfg);
  const openEvent = (ev) => {
    if (!ev?._id) return;
    const id = String(ev._id);
    openIdRef.current = id;
    setSelectedEvent(ev);
    setDetailStatus("loading");
    // Q-3e: a request started when the finger touched the card (at most 5 s ago) is used; otherwise a new one
    ((prefetchFlag && takePrefetchedEvent(id)) || fetchEvent(id, authGet))
      .then((fresh) => {
        if (openIdRef.current !== id) return; // closed or another event opened
        setSelectedEvent((cur) => (cur && String(cur._id) === id ? { ...fresh, registration: cur.registration } : cur));
        setDetailStatus("fresh");
        // the list shows the same version from now on
        setEvents((list) => {
          const next = list.map((e) => (String(e._id) === id ? fresh : e));
          eventsCache.events = next;
          return next;
        });
      })
      .catch(() => {
        if (openIdRef.current === id) setDetailStatus("offline");
      });
  };

  // Daily Drop / push → navigate('Events', { openEventId }) opens that event
  useOpenFromParams("openEventId", async (id) => {
    let ev = events.find((e) => String(e._id) === String(id));
    if (!ev) {
      // signed in: the student's own token, so a cancelled event they registered for still opens (a guest gets 404)
      const res = await authGet(`${API_BASE}/${id}`);
      ev = res.data;
    }
    if (ev?._id) openEvent(ev);
    return true;
  }, !loading);

  // the ticket screen, ready to download (mine card, event details)
  const openTicket = (reg) => navigation.navigate("EventTicket", { registrationId: String(reg._id), download: true });

  // List rows (EventRow is memoised): stable callbacks and renderItem
  const rowOpen = useStableCallback((ev) => openEvent(ev));
  // Q-3e (flag prefetchDetails): touching a card starts the details request
  const prefetchFlag = useFlag("prefetchDetails") === true;
  const rowPressIn = useStableCallback((ev) => prefetchEvent(ev?._id));
  const rowRegister = useStableCallback((ev) => handleRegister(ev));
  const rowCancel = useStableCallback((ev) => handleCancelRegistration(ev));
  const rowTicket = useStableCallback((reg) => openTicket(reg));
  const rowSave = useStableCallback((ev) => onSave(ev));
  const rowProof = useStableCallback((reg, ev) => setProofFor({ registration: reg, event: ev }));
  const renderRow = useCallback(({ item: row, index }) => {
    if (row.kind === "header") {
      return (
        <Text style={EV.h2} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {row.title}<Text style={{ color: T.yellow }}>.</Text>
        </Text>
      );
    }
    if (row.kind === "empty") {
      return row.which === "saved" ? (
        <EmptyState mood="sleepy" title="nothing saved yet." line="save an event and it shows up here." style={EV.sectionEmpty} />
      ) : (
        <EmptyState mood="sleepy" title="no registrations yet." line="register for an event and it shows up here." style={EV.sectionEmpty} />
      );
    }
    const ev = row.event;
    return (
      <EventRow
        ev={ev}
        index={index}
        showApplied={showApplied}
        saved={isSaved(ev._id)}
        registered={registeredEventIds.includes(ev._id)}
        onOpen={rowOpen}
        onPressIn={prefetchFlag ? rowPressIn : undefined}
        onRegister={rowRegister}
        onCancel={rowCancel}
        onTicket={rowTicket}
        onSave={rowSave}
        onProof={rowProof}
      />
    );
  }, [showApplied, isSaved, registeredEventIds, rowOpen, rowRegister, rowCancel, rowTicket, rowSave, rowProof, prefetchFlag, rowPressIn]);
  const registrationFor = (eventId) =>
    appliedEventsData.find((x) => String(x?.event?._id || x?.event) === String(eventId))?.registration || null;

  // "your ticket is ready" (push, in-app list) → navigate('Events', { ticketRegistrationId })
  useOpenFromParams("ticketRegistrationId", (id) => {
    navigation.navigate("EventTicket", { registrationId: String(id) });
    return true;
  });

  if (loading) {
    return (
      <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
        <StatusBar barStyle="dark-content" backgroundColor={COLORS.page} />
        <ModernHeader
          onBack={handleBackPress}
          onMenuPress={handleMenuPress}
          showApplied={showApplied}
          appliedCount={appliedCount}
        />
        <SkeletonList />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.page} />

      <ModernHeader
        onBack={handleBackPress}
        onMenuPress={handleMenuPress}
        showApplied={showApplied}
        appliedCount={appliedCount}
      />

      {renderSearch()}
      {renderScopeToggle()}
      {renderCities()}

      <Sheet visible={showCategories} title="Categories" onClose={() => setShowCategories(false)}>
        <View style={EV.categoryOptions}>
          {availableCategories.map((category) => (
            <TouchableOpacity key={category} style={[EV.optionRow, activeTab === category && EV.optionOn]}
              accessibilityRole="button" accessibilityState={{ selected: activeTab === category }}
              onPress={() => { setActiveTab(category); setShowCategories(false); }}>
              <Ionicons name={category === "All" ? "grid-outline" : getCategoryTheme(category).icon} size={18} color={T.ink} />
              <Text style={[EV.optionLabel, EV.grow]} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                {category === "All" ? "All categories" : formatCategoryLabel(category)}
              </Text>
              {activeTab === category && <Ionicons name="checkmark" size={19} color={T.ink} />}
            </TouchableOpacity>
          ))}
        </View>
      </Sheet>

      <Animated.View style={[styles.feedContainer, { opacity: listOpacity }]}>
        <FlatList
          keyboardShouldPersistTaps="handled"
          data={listRows}
          keyExtractor={(row) => row.key}
          extraData={[savedIds, registeredEventIds]}
          renderItem={renderRow}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshing={refreshing}
          onRefresh={onRefresh}
          ListEmptyComponent={
            !refreshing ? (
              onCampus && campus.view !== "list" ? (
                campus.view === "guest" ? (
                  <EmptyState mood="sleepy" title="log in to see your campus events." line="events for your university's students show up here." actionLabel="log in" onAction={() => navigation.navigate("Login")} />
                ) : campus.view === "no_university" ? (
                  <EmptyState mood="sleepy" title="pick your university." line="choose it from the list so we can show your campus events." actionLabel={uniSaving ? "saving…" : "pick university"} onAction={() => { if (!uniSaving) setUniPickerOpen(true); }} />
                ) : campus.view === "error" ? (
                  <EmptyState mood="panic" title="couldn't load campus events." line="check your connection and try again." actionLabel="try again" onAction={() => campus.refetch()} />
                ) : campus.view === "loading" ? (
                  <SkeletonList />
                ) : activeCity !== "All" || activeTab !== "All" || searchQuery ? (
                  <EmptyState mood="sleepy" title="no campus events match." line="Try a different search, category, or city." actionLabel="Clear filters" onAction={resetFilters} />
                ) : (
                  <EmptyState mood="sleepy" title="no campus events yet." line="events for your university show up here. check back soon." />
                )
              ) : loadError && !showApplied ? (
                <EmptyState
                  mood="panic"
                  title="couldn't load events."
                  line="check your connection and try again."
                  actionLabel="try again"
                  onAction={() => fetchEvents()}
                />
              ) : showApplied ? (
                <EmptyState
                  mood="sleepy"
                  title="no registered events."
                  line="register for an event and it shows up here."
                  actionLabel="explore events"
                  onAction={() => setShowApplied(false)}
                />
              ) : activeCity !== "All" || activeTab !== "All" || searchQuery ? (
                <EmptyState mood="sleepy" title="No matching events" line="Try a different search, category, or city."
                  actionLabel="Clear filters" onAction={resetFilters} />
              ) : (
                <EmptyState mood="sleepy" title="no events yet." line="new events show up here. check back soon." />
              )
            ) : null
          }
        />
      </Animated.View>

      {/* ═══════════════════════════════════════════════════════════ */}
      {/* EVENT DETAIL — BOTTOM SHEET */}
      {/* ═══════════════════════════════════════════════════════════ */}
      <Modal
        visible={!!selectedEvent}
        animationType="slide"
        transparent={true}
        onRequestClose={closeDetail}
        statusBarTranslucent={true}
      >
        {/* The sheet is a plain View: it used to be a Pressable (to stop taps reaching the
            backdrop), which took the touch responder at touch start and stopped the
            ScrollView inside from scrolling on Android. The backdrop is now its own
            Pressable behind the sheet. */}
        <View style={styles.sheetBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={closeDetail}
            accessibilityRole="button"
            accessibilityLabel="close event details"
          />
          <View style={[styles.sheetContainer, { height: Math.round(windowHeight * 0.85) }]}>
            {selectedEvent && (
              <>
                <View style={styles.sheetHeader}>
                  <View style={styles.sheetGrabber} />
                  <View style={styles.sheetHeaderRow}>
                    <TouchableOpacity
                      onPress={closeDetail}
                      activeOpacity={0.7}
                      style={styles.sheetHeaderBtn}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      accessibilityRole="button"
                      accessibilityLabel="back to events"
                    >
                      <Ionicons name="arrow-back" size={20} color={COLORS.primary} />
                    </TouchableOpacity>

                    <View style={{ flex: 1, alignItems: "center" }}>
                      <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.sheetHeaderTitle} numberOfLines={1}>
                        event details
                      </Text>
                      {detailStatus === "loading" && (
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }} accessibilityLiveRegion="polite">
                          <LoadingRing size="small" />
                          <Text style={EV.statusMeta} maxFontSizeMultiplier={MAX_FONT_SCALE}>updating…</Text>
                        </View>
                      )}
                      {detailStatus === "offline" && (
                        <Text style={EV.statusMeta} maxFontSizeMultiplier={MAX_FONT_SCALE}>offline · showing saved details</Text>
                      )}
                    </View>

                    <TouchableOpacity
                      onPress={closeDetail}
                      activeOpacity={0.7}
                      style={styles.sheetHeaderBtn}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      accessibilityRole="button"
                      accessibilityLabel="close event details"
                    >
                      <Ionicons name="close" size={20} color={COLORS.primary} />
                    </TouchableOpacity>
                  </View>
                </View>

                <ScrollView
                  style={styles.sheetScroll}
                  contentContainerStyle={styles.sheetScrollContent}
                  showsVerticalScrollIndicator={true}
                  keyboardShouldPersistTaps="handled"
                  bounces={true}
                  nestedScrollEnabled={true}
                  overScrollMode="always"
                >
                  <View style={styles.sheetImageWrapper}>
                    {/* the event's own image only; no stock banner when it has none */}
                    {eventImage(selectedEvent) ? (
                      <RemoteImage
                        source={{ uri: eventImage(selectedEvent) }}
                        style={styles.sheetBanner}
                        resizeMode="cover"
                        size="banner"
                      />
                    ) : (
                      <View style={[styles.sheetBanner, { backgroundColor: T.sand, alignItems: "center", justifyContent: "center" }]}>
                        <MaterialCommunityIcons name="calendar-star" size={44} color={T.textFaint} />
                      </View>
                    )}
                    <LinearGradient
                      colors={["rgba(17,17,17,0.05)", "rgba(17,17,17,0.55)"]}
                      style={styles.sheetBannerOverlay}
                    />
                    {isEventRegistered(selectedEvent._id) && (
                      <View style={styles.sheetRegisteredBadge}>
                        <Ionicons name="checkmark-circle" size={12} color={COLORS.success} />
                        <Text style={styles.sheetRegisteredText}>registered</Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.sheetBody}>
                    <View style={styles.detailTopRow}>
                      {!!real(selectedEvent, "type") && (
                      <View
                        style={[
                          styles.detailTag,
                          { backgroundColor: getCategoryTheme(selectedEvent.type).bg },
                        ]}
                      >
                        <Ionicons
                          name={getCategoryTheme(selectedEvent.type).icon}
                          size={12}
                          color={getCategoryTheme(selectedEvent.type).color}
                        />
                        <Text maxFontSizeMultiplier={MAX_FONT_SCALE}
                          style={[
                            styles.detailTagText,
                            { color: getCategoryTheme(selectedEvent.type).color },
                          ]}
                          numberOfLines={1}
                        >
                          {String(real(selectedEvent, "type")).toLowerCase()}
                        </Text>
                      </View>
                      )}
                      {isEventRegistered(selectedEvent._id) && (
                        <View style={[styles.detailTag, { backgroundColor: T.successBg }]}>
                          <Ionicons name="checkmark-circle" size={12} color={COLORS.success} />
                          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.detailTagText, { color: COLORS.success }]}>
                            registered
                          </Text>
                        </View>
                      )}
                    </View>
                    {isEventRegistered(selectedEvent._id) && (
                      <TicketButton
                        registration={registrationFor(selectedEvent._id)}
                        onOpen={(reg) => {
                          setSelectedEvent(null);
                          openTicket(reg);
                        }}
                        style={{ marginBottom: 12 }}
                      />
                    )}
                    {/* Phase 3b (eventPaidV1): a paid organizer event: refund state and "report a problem" */}
                    {isEventRegistered(selectedEvent._id) && !!registrationFor(selectedEvent._id)?.payment && registrationFor(selectedEvent._id).payment.status !== "not_required" && (
                      <PaidProblem registrationId={String(registrationFor(selectedEvent._id)._id)} token={token} style={{ marginBottom: 12 }} />
                    )}

                    {isCancelled(selectedEvent) && (
                      <View style={[EV.infoPill, { backgroundColor: T.dangerBg, alignSelf: "flex-start", marginBottom: 8 }]} accessible accessibilityRole="text" accessibilityLabel="cancelled: this event was cancelled. your ticket is kept">
                        <Text style={[EV.infoPillText, { color: T.danger }]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{"Cancelled · this event won't take place"}</Text>
                      </View>
                    )}

                    <Text style={styles.detailTitle}>{selectedEvent.title}</Text>

                    {/* Event Creator (Phase 1): who runs it */}
                    {!!real(selectedEvent, "organizer") && (
                      <Text style={[styles.detailOrgLocationLarge, { marginBottom: 6 }]} maxFontSizeMultiplier={MAX_FONT_SCALE} accessibilityLabel={`organized by ${real(selectedEvent, "organizer")}`}>
                        by {real(selectedEvent, "organizer")}
                      </Text>
                    )}

                    {!!real(selectedEvent, "city") && (
                    <View style={styles.detailOrgRow}>
                      <LinearGradient
                        colors={[COLORS.gradientStart, COLORS.gradientEnd]}
                        style={styles.detailAvatarSmall}
                      >
                        <Ionicons name="location" size={16} color={T.white} />
                      </LinearGradient>
                      <Text style={styles.detailOrgLocationLarge}>
                        {real(selectedEvent, "city")}
                      </Text>
                    </View>
                    )}

                    {!!(eventWhen(selectedEvent) || real(selectedEvent, "deadline") || real(selectedEvent, "teamSize")) && (
                    <View style={styles.specRow}>
                      {!!eventWhen(selectedEvent) && (
                        <View style={styles.specCard}>
                          <View style={styles.specIcon}>
                            <Ionicons name="calendar" size={18} color={T.ink} />
                          </View>
                          <Text style={styles.specTitle}>date</Text>
                          <Text style={styles.specText}>{eventWhen(selectedEvent)}</Text>
                        </View>
                      )}

                      {!!real(selectedEvent, "deadline") && (
                      <View style={styles.specCard}>
                        <View style={styles.specIcon}>
                          <Ionicons name="hourglass" size={18} color={T.ink} />
                        </View>
                        <Text style={styles.specTitle}>deadline</Text>
                        <Text style={styles.specText}>{dateText(selectedEvent, "deadline")}</Text>
                      </View>
                      )}

                      {!!real(selectedEvent, "teamSize") && (
                      <View style={[styles.specCard, styles.specCardLast]}>
                        <View style={styles.specIcon}>
                          <Ionicons name="people" size={18} color={T.ink} />
                        </View>
                        <Text style={styles.specTitle}>team</Text>
                        <Text style={styles.specText}>{real(selectedEvent, "teamSize")}</Text>
                      </View>
                      )}
                    </View>
                    )}

                    {/* events v2: price, seats, closing date (not for external events) */}
                    {!isImportedEvent(selectedEvent) && (
                      <View style={EV.infoRow}>
                        <View style={[EV.infoPill, { backgroundColor: T.yellowSoft }]}>
                          <Text style={EV.infoPillText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{priceLabel(selectedEvent)}</Text>
                        </View>
                        {!!seatsLabel(selectedEvent) && (
                          <View style={[EV.infoPill, seatsLabel(selectedEvent) === "sold out" && { backgroundColor: T.dangerBg }]}>
                            <Text style={[EV.infoPillText, seatsLabel(selectedEvent) === "sold out" && { color: T.danger }]} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                              {seatsLabel(selectedEvent)}
                            </Text>
                          </View>
                        )}
                        {!!closesLabel(selectedEvent) && (
                          <View style={EV.infoPill}>
                            <Text style={EV.infoPillText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{closesLabel(selectedEvent)}</Text>
                          </View>
                        )}
                      </View>
                    )}

                    {detailRows(selectedEvent, templates).length > 0 && (
                      <View style={styles.sectionCard}>
                        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.sectionCardTitle}>details</Text>
                        {detailRows(selectedEvent, templates).map((row) => (
                          <View key={row.key} style={EV.detailRow}>
                            <Text style={EV.detailLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>{row.label}</Text>
                            <Text style={EV.detailValue} maxFontSizeMultiplier={MAX_FONT_SCALE}>{row.value}</Text>
                          </View>
                        ))}
                      </View>
                    )}

                    {!!String(selectedEvent.description || "").trim() && (
                    <View style={styles.sectionCard}>
                      <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.sectionCardTitle}>description</Text>
                      <Text style={styles.sectionCardBody}>{selectedEvent.description}</Text>
                    </View>
                    )}

                    {!!real(selectedEvent, "location") && (
                    <View style={styles.sectionCard}>
                      <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.sectionCardTitle}>location</Text>
                      <Text style={styles.sectionCardBody}>
                        <Ionicons name="location" size={14} color={T.ink} />{" "}
                        {real(selectedEvent, "location")}
                      </Text>
                    </View>
                    )}

                    {selectedEvent.university ? (
                      <View style={styles.sectionCard}>
                        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.sectionCardTitle}>university</Text>
                        <Text style={styles.sectionCardBody}>
                          <Ionicons name="school" size={14} color={T.ink} />{" "}
                          {selectedEvent.university}
                        </Text>
                      </View>
                    ) : null}

                    {real(selectedEvent, "prize") && !selectedEvent.details?.prizePool ? (
                      <View style={styles.sectionCard}>
                        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.sectionCardTitle}>prize pool</Text>
                        <Text style={styles.sectionCardBody}>
                          <Ionicons name="trophy" size={14} color={T.ink} />{" "}
                          {real(selectedEvent, "prize")}
                        </Text>
                      </View>
                    ) : null}

                    {selectedEvent.contact ? (
                      <View style={styles.sectionCard}>
                        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.sectionCardTitle}>contact</Text>
                        <Text style={styles.sectionCardBody}>
                          <Ionicons name="call" size={14} color={T.ink} />{" "}
                          {selectedEvent.contact}
                        </Text>
                      </View>
                    ) : null}

                    <View style={{ height: 24 }} />
                  </View>
                </ScrollView>

                <View
                  style={[
                    styles.sheetStickyFooter,
                    { paddingBottom: (insets.bottom || 0) + 12 },
                  ]}
                >
                  <View style={styles.sheetStickyContent}>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      {isImportedEvent(selectedEvent) ? (
                        <Text style={styles.stickyLabel}>external event</Text>
                      ) : !isImportedEvent(selectedEvent) && registrationState(selectedEvent).reason ? (
                        <Text style={styles.stickyLabel}>{registrationState(selectedEvent).reason}</Text>
                      ) : selectedEvent.registrationCloses ? (
                        <>
                          <Text style={styles.stickyLabel}>register before</Text>
                          <Text style={styles.stickyValue} numberOfLines={1}>
                            {(closesLabel(selectedEvent) || "").replace(/^registration closes /, "")}
                          </Text>
                        </>
                      ) : real(selectedEvent, "deadline") ? (
                        <>
                          <Text style={styles.stickyLabel}>register before</Text>
                          <Text style={styles.stickyValue} numberOfLines={1}>
                            {dateText(selectedEvent, "deadline")}
                          </Text>
                        </>
                      ) : null}
                    </View>
                    <View style={{ marginRight: 8 }}>
                      <SaveButton saved={isSaved(selectedEvent._id)} onPress={() => onSave(selectedEvent)} />
                    </View>
                    <TouchableOpacity
                      activeOpacity={0.88}
                      disabled={!isImportedEvent(selectedEvent) && !isEventRegistered(selectedEvent._id) && !registrationState(selectedEvent).open}
                      style={!isImportedEvent(selectedEvent) && !isEventRegistered(selectedEvent._id) && !registrationState(selectedEvent).open ? { opacity: 0.45 } : null}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: !isImportedEvent(selectedEvent) && !isEventRegistered(selectedEvent._id) && !registrationState(selectedEvent).open }}
                      onPress={() => {
                        const e = selectedEvent;
                        setSelectedEvent(null);
                        handleRegister(e);
                      }}
                    >
                      <LinearGradient
                        colors={
                          isImportedEvent(selectedEvent)
                            ? [T.ink, T.ink]
                            : [COLORS.primary, COLORS.gradientEnd]
                        }
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={styles.stickyButton}
                      >
                        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.stickyButtonText}>
                          {isImportedEvent(selectedEvent) ? "open link" : "Save my Spot"}
                        </Text>
                        <Ionicons
                          name={isImportedEvent(selectedEvent) ? "open-outline" : "arrow-forward"}
                          size={16}
                          color={COLORS.accent}
                        />
                      </LinearGradient>
                    </TouchableOpacity>
                  </View>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* My Campus: "pick university" (fix/university-match-contact) */}
      <UniversityPicker bare visible={uniPickerOpen} onDismiss={() => setUniPickerOpen(false)} value={null} onChange={pickCampusUniversity} />

      {/* ═══════════════════════════════════════════════════════════ */}
      {/* REGISTRATION (events v2): the event's own form, tickets, payment */}
      {/* ═══════════════════════════════════════════════════════════ */}
      {registerEvent && (
        <RegisterSheet
          event={registerEvent}
          token={token}
          user={user}
          onClose={() => setRegisterEvent(null)}
          onRegistered={onRegistered}
          onAlreadyRegistered={() => {
            Alert.alert("Notice", "You're already registered for this event.");
            setRegisterEvent(null);
            fetchRegisteredEvents();
          }}
        />
      )}
      {proofFor && (
        <ProofSheet
          registration={proofFor.registration}
          event={proofFor.event}
          token={token}
          onClose={() => setProofFor(null)}
          onSent={() => {
            setProofFor(null);
            fetchRegisteredEvents();
          }}
        />
      )}
    </SafeAreaView>
  );
}


