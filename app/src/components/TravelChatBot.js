// app/src/screens/TravelChatBot.js
import LoadingRing from "../ui/LoadingRing";
import React, { useState, useRef, useEffect, useCallback, useContext, forwardRef, useImperativeHandle } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, TextInput,
  FlatList, Modal, KeyboardAvoidingView, Platform,
  Dimensions, Animated,
  Share, Keyboard, Linking, Image, Easing, ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons, Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import Svg, { Path, Circle } from 'react-native-svg';
import api from '../api/api';
import { AuthContext } from '../context/AuthContext';
import { useGuestGate } from '../guest/GuestGate';
import { engagementBus, ENGAGEMENT_EVENTS } from '../engagement/engagementBus';

import { color as T, font as F, MAX_FONT_SCALE } from "../theme/tokens";
import { copyToClipboard } from '../utils/clipboard';
import { metaEvents } from '../analytics/metaEvents';
import { TIMEOUT, TOO_LONG } from "../config/timeouts";
const { width, height } = Dimensions.get('window');

// ─── SUGGESTED PROMPT CHIPS ───────────────────────────────────────────
const SUGGESTED_CHIPS = [
  { icon: '🏔️', title: 'Plan Hunza Trip', message: 'Plan a 5-day trip to Hunza Valley with budget breakdown in PKR' },
  { icon: '✈️', title: 'Turkey Visa', message: 'What are the required documents and processing time for a Turkey tourist visa from Pakistan?' },
  { icon: '🏖️', title: 'Explore Maldives', message: 'Create a honeymoon travel itinerary for Maldives' },
  { icon: '🚌', title: 'Northern Areas', message: 'What are the best routes and safety guides for Pakistan Northern Areas?' },
  { icon: '🏨', title: 'Hotels Guide', message: 'Recommend standard hotels in Skardu and Hunza' },
  { icon: '🍽️', title: 'Food Guide', message: 'What are the local cuisines to try in Gilgit Baltistan?' },
  { icon: '💰', title: 'Budget Planner', message: 'Help me plan a budget in PKR for a 4-day trip to Swat' },
  { icon: '🎫', title: 'Attractions', message: 'Top places to visit in Pakistan' },
];

// ─── MARKDOWN PARSER ──────────────────────────────────────────────────
const parseInlineFormatting = (content) => {
  const parts = [];
  const boldParts = content.split('**');
  boldParts.forEach((part, index) => {
    const isBold = index % 2 === 1;
    const linkRegex = /\[([^\]]+)\]\(([^)]+)\)/g;
    let match;
    let lastIndex = 0;
    const localRegex = new RegExp(linkRegex);
    while ((match = localRegex.exec(part)) !== null) {
      const matchIndex = match.index;
      if (matchIndex > lastIndex) {
        parts.push(
          <Text key={`t-${index}-${matchIndex}`} style={isBold ? msgStyles.bold : msgStyles.normal}>
            {part.substring(lastIndex, matchIndex)}
          </Text>
        );
      }
      parts.push(
        <Text
          key={`l-${index}-${matchIndex}`}
          style={msgStyles.link}
          onPress={() => Linking.openURL(match[2]).catch(() => {})}
        >
          {match[1]}
        </Text>
      );
      lastIndex = localRegex.lastIndex;
    }
    if (lastIndex < part.length) {
      parts.push(
        <Text key={`e-${index}`} style={isBold ? msgStyles.bold : msgStyles.normal}>
          {part.substring(lastIndex)}
        </Text>
      );
    }
  });
  return parts;
};

const renderMarkdownContent = (text) => {
  const lines = text.split('\n');
  return lines.map((line, i) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('### ')) {
      return <Text key={i} style={msgStyles.h3}>{parseInlineFormatting(trimmed.replace('### ', ''))}</Text>;
    }
    if (trimmed.startsWith('## ')) {
      return <Text key={i} style={msgStyles.h2}>{parseInlineFormatting(trimmed.replace('## ', ''))}</Text>;
    }
    if (trimmed.startsWith('# ')) {
      return <Text key={i} style={msgStyles.h1}>{parseInlineFormatting(trimmed.replace('# ', ''))}</Text>;
    }
    if (trimmed.startsWith('- ') || trimmed.startsWith('• ') || trimmed.startsWith('* ')) {
      return (
        <View key={i} style={msgStyles.bulletRow}>
          <Text style={msgStyles.bullet}>•</Text>
          <Text style={msgStyles.bulletText}>{parseInlineFormatting(trimmed.substring(2))}</Text>
        </View>
      );
    }
    if (/^\d+\.\s/.test(trimmed)) {
      const numMatch = trimmed.match(/^(\d+)\.\s(.*)/);
      if (numMatch) {
        return (
          <View key={i} style={msgStyles.bulletRow}>
            <Text style={msgStyles.bullet}>{numMatch[1]}.</Text>
            <Text style={msgStyles.bulletText}>{parseInlineFormatting(numMatch[2])}</Text>
          </View>
        );
      }
    }
    if (trimmed === '') return <View key={i} style={{ height: 6 }} />;
    return <Text key={i} style={msgStyles.normal}>{parseInlineFormatting(trimmed)}</Text>;
  });
};

// ─── MESSAGE BUBBLE ──────────────────────────────────────────────────
const MessageBubble = React.memo(({ item, onCopy, onShare, isLast }) => {
  const isUser = item.role === 'user';
  const [showActions, setShowActions] = useState(false);
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(isUser ? 20 : -20)).current;
  const scaleAnim = useRef(new Animated.Value(0.95)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 300, useNativeDriver: true }),
      Animated.spring(slideAnim, { toValue: 0, friction: 8, tension: 60, useNativeDriver: true }),
      Animated.spring(scaleAnim, { toValue: 1, friction: 8, tension: 60, useNativeDriver: true }),
    ]).start();
  }, []);

  return (
    <Animated.View
      style={[
        msgStyles.row,
        isUser ? msgStyles.rowUser : msgStyles.rowAssistant,
        {
          opacity: fadeAnim,
          transform: [{ translateX: slideAnim }, { scale: scaleAnim }],
        },
      ]}
    >
      {isUser ? (
        <View style={msgStyles.bubbleWrapper}>
          <View style={[msgStyles.bubble, msgStyles.bubbleUser]}>
            <Text style={msgStyles.userText}>{item.content}</Text>
          </View>
        </View>
      ) : (
        <TouchableOpacity
          activeOpacity={0.95}
          onLongPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setShowActions(!showActions);
          }}
          style={msgStyles.bubbleWrapperAssistant}
        >
          <View style={[msgStyles.bubble, msgStyles.bubbleAssistant]}>
            <View>{renderMarkdownContent(item.content)}</View>
            {((item.content && showActions) || isLast) && !item.isStreaming && (
              <View style={msgStyles.actions}>
                <TouchableOpacity
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    onCopy(item.content);
                  }}
                  style={msgStyles.actionBtn}
                >
                  <Feather name="copy" size={13} color={T.textMuted} />
                  <Text style={msgStyles.actionText}>copy</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    onShare(item.content);
                  }}
                  style={msgStyles.actionBtn}
                >
                  <Feather name="share-2" size={13} color={T.textMuted} />
                  <Text style={msgStyles.actionText}>share</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </TouchableOpacity>
      )}
    </Animated.View>
  );
});
MessageBubble.displayName = 'MessageBubble';

// ─── TYPING INDICATOR ────────────────────────────────────────────────
const TypingIndicator = () => {
  const dot1 = useRef(new Animated.Value(0)).current;
  const dot2 = useRef(new Animated.Value(0)).current;
  const dot3 = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animate = (dot, delay) => {
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(dot, { toValue: -5, duration: 300, useNativeDriver: true }),
          Animated.timing(dot, { toValue: 0, duration: 300, useNativeDriver: true }),
        ])
      ).start();
    };
    animate(dot1, 0);
    animate(dot2, 150);
    animate(dot3, 300);
  }, []);

  return (
    <View style={msgStyles.typingRow} accessibilityLabel="travel ai is thinking">
      <View style={msgStyles.typingBubble}>
        <View style={msgStyles.typingDots}>
          {[dot1, dot2, dot3].map((dot, i) => (
            <Animated.View
              key={i}
              style={[msgStyles.dot, { transform: [{ translateY: dot }], backgroundColor: T.ink }]}
            />
          ))}
        </View>
      </View>
    </View>
  );
};

// ─── MAIN COMPONENT ──────────────────────────────────────────────────
const TravelChatBot = forwardRef((props, ref) => {
  const { onOpenChange } = props || {};
  const insets = useSafeAreaInsets();
  const { token, isGuest } = useContext(AuthContext);
  const { requireAccount } = useGuestGate();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const flatListRef = useRef(null);

  // Track whether we've already fired the travel_prompt for this session
  const travelPromptFiredRef = useRef(false);

  // Animation References
  const fabPulse = useRef(new Animated.Value(1)).current;
  const mascotFloatY = useRef(new Animated.Value(0)).current;
  const mascotScale = useRef(new Animated.Value(1)).current;
  const sparklesRotation = useRef(new Animated.Value(0)).current;
  const compassSpin = useRef(new Animated.Value(0)).current;
  const fabEntrance = useRef(new Animated.Value(0)).current;

  // Network status
  useEffect(() => {
    const unsub = NetInfo.addEventListener((state) => {
      setIsOnline(!!state.isConnected && !!state.isInternetReachable);
    });
    return () => unsub();
  }, []);

  // FAB entrance animation
  useEffect(() => {
    Animated.spring(fabEntrance, {
      toValue: 1,
      friction: 6,
      tension: 40,
      useNativeDriver: true,
    }).start();
  }, []);

  // Continuous FAB pulse
  useEffect(() => {
    if (!isOpen) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(fabPulse, {
            toValue: 1.08,
            duration: 1500,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(fabPulse, {
            toValue: 1,
            duration: 1500,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ])
      ).start();
    } else {
      fabPulse.stopAnimation();
      fabPulse.setValue(1);
    }
  }, [isOpen]);

  // Mascot floating animation (empty state)
  useEffect(() => {
    Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(mascotFloatY, { toValue: -6, duration: 2200, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
          Animated.timing(mascotFloatY, { toValue: 6, duration: 2200, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        ]),
        Animated.sequence([
          Animated.timing(mascotScale, { toValue: 1.03, duration: 2200, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
          Animated.timing(mascotScale, { toValue: 0.97, duration: 2200, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        ]),
      ])
    ).start();

    Animated.loop(
      Animated.timing(sparklesRotation, {
        toValue: 1,
        duration: 10000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    ).start();
  }, []);

  // Compass spin when AI is thinking
  useEffect(() => {
    let animation;
    if (isStreaming) {
      compassSpin.setValue(0);
      animation = Animated.loop(
        Animated.timing(compassSpin, {
          toValue: 1,
          duration: 1800,
          easing: Easing.linear,
          useNativeDriver: true,
        })
      );
      animation.start();
    } else {
      compassSpin.stopAnimation();
      compassSpin.setValue(0);
    }
    return () => animation?.stop();
  }, [isStreaming]);

  // Keyboard listener
  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', () => scrollToEnd());
    return () => showSub.remove();
  }, []);

  const openChat = useCallback(() => {
    if (!requireAccount()) return; // AI chat needs an account
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setIsOpen(true);
  }, [requireAccount]);

  // the answer being streamed right now: { xhr, stop(note) }
  const streamRef = useRef(null);
  useEffect(() => () => streamRef.current?.stop(), []); // leaving the screen ends it

  const closeChat = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Keyboard.dismiss();
    streamRef.current?.stop(); // closing the chat ends the answer and frees the input
    setIsOpen(false); // the modal slides itself out
  }, []);

  // the screen hears when the chat opens / closes (the menu's edge swipe is off while it's open)
  useEffect(() => { onOpenChange?.(isOpen); }, [isOpen]);

  const startNewTrip = useCallback(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    streamRef.current?.stop();
    setMessages([]);
    setInputText('');
    setIsStreaming(false);
  }, []);

  const handleCopy = useCallback((text) => {
    copyToClipboard(text); // old react-native Clipboard is deprecated
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, []);

  const handleShare = useCallback(async (text) => {
    try {
      await Share.share({ message: text, title: 'TDC Travel Assistant' });
    } catch { /* the share sheet was closed */ }
  }, []);

  const scrollToEnd = useCallback(() => {
    setTimeout(() => {
      flatListRef.current?.scrollToEnd({ animated: true });
    }, 100);
  }, []);

  // 🎯 Fire travel_prompt — awards +50 pts, flips Traveling card once per day
  //    Silent failure: chatbot works even if this endpoint 500s
  const fireTravelPrompt = useCallback(async () => {
    if (isGuest || !token) return;
    if (travelPromptFiredRef.current) return;
    travelPromptFiredRef.current = true;

    try {
      const res = await api.post('/traveler/travel-prompt', {}, {
        headers: { Authorization: `Bearer ${token}` },
      });

      // 🎯 Celebration popups
      if (res?.data?.engagement?.popups?.length) {
        engagementBus.emit(
          ENGAGEMENT_EVENTS.POPUPS_QUEUED,
          res.data.engagement.popups
        );
      }

      // 🎯 Refresh /engagement/me so Home's Traveling card flips to "sorted"
      engagementBus.emit(ENGAGEMENT_EVENTS.PROFILE_REFRESH);
    } catch (e) {
      console.log(
        '[travel-prompt] failed:',
        e?.response?.data || e?.message
      );
    }
  }, [isGuest, token]);

  // ─── SEND MESSAGE (SSE STREAMING) ────────────────────────────────
  const sendMessage = useCallback(async (text) => {
    const trimmed = (text || inputText).trim();
    if (!trimmed || isStreaming) return;

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Keyboard.dismiss();
    setInputText('');

    const userMsg = { id: Date.now().toString(), role: 'user', content: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setIsStreaming(true);
    scrollToEnd();

    // 🎯 Award travel_prompt points (non-blocking, once per session)
    fireTravelPrompt();

    const currentMessages = [...messages, userMsg];
    const conversationHistory = currentMessages.slice(-10).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const assistantId = (Date.now() + 1).toString();
    setMessages((prev) => [...prev, {
      id: assistantId,
      role: 'assistant',
      content: '',
      isStreaming: true
    }]);
    scrollToEnd();

    try {
      const baseURL = (api.defaults.baseURL || '').replace('/api', '');
      const url = `${baseURL}/api/v1/travel/stream`;

      const xhr = new XMLHttpRequest();
      xhr.open('POST', url);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.setRequestHeader('Accept', 'text/event-stream');

      const stores = await AsyncStorage.multiGet(['token', 'isGuest']);
      const token = stores[0][1];
      const isGuest = stores[1][1];
      // guests can't open the chat; no shared guest token is sent any more
      if (token && isGuest !== 'true') {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }

      let processedChars = 0;
      let buffer = '';
      let gotToken = false;
      let streamFailed = false;

      // One way to end the stream early: closing the chat, a new trip, leaving the screen, or
      // TIMEOUT.AI without any data. Later XHR events are ignored once it has ended.
      let ended = false;
      let idleTimer = null;
      const stop = (note) => {
        if (ended) return;
        ended = true;
        clearTimeout(idleTimer);
        if (streamRef.current?.xhr === xhr) streamRef.current = null;
        try { xhr.abort(); } catch { /* nothing useful to log here */ }
        setIsStreaming(false);
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== assistantId) return m;
            const content = note ? (m.content ? `${m.content}\n\n${note}` : note) : m.content || 'stopped.';
            return { ...m, content, isStreaming: false };
          })
        );
      };
      const armIdle = () => {
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => stop(TOO_LONG), TIMEOUT.AI);
      };
      streamRef.current = { xhr, stop };

      xhr.onreadystatechange = () => {
        if (ended) return;
        if (xhr.readyState === 3 || xhr.readyState === 4) {
          const currentText = xhr.responseText;
          const chunk = currentText.substring(processedChars);
          processedChars = currentText.length;
          if (chunk) armIdle();
          buffer += chunk;

          const parts = buffer.split('\n\n');
          buffer = parts.pop() || '';

          for (const frame of parts) {
            const cleanFrame = frame.trim();
            if (!cleanFrame || !cleanFrame.startsWith('data: ')) continue;
            const dataString = cleanFrame.replace('data: ', '').trim();

            if (dataString === '[DONE]') {
              // the server answered: once per Karachi day, no prompt text sent
              if (gotToken && !streamFailed && xhr.status < 400) metaEvents.travelAssistantUsed();
              setIsStreaming(false);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, isStreaming: false } : m
                )
              );
              scrollToEnd();
            } else {
              try {
                const dataObj = JSON.parse(dataString);
                if (dataObj.token) {
                  gotToken = true;
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === assistantId ? { ...m, content: m.content + dataObj.token } : m
                    )
                  );
                  scrollToEnd();
                }
                if (dataObj.error) {
                  streamFailed = true;
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === assistantId
                        ? { ...m, content: 'Sorry, something went wrong. Please try again.', isStreaming: false }
                        : m
                    )
                  );
                  setIsStreaming(false);
                }
              } catch { /* a frame split across chunks: the rest comes next */ }
            }
          }
        }

        if (xhr.readyState === 4) {
          if (buffer.trim()) {
            const cleanFrame = buffer.trim();
            if (cleanFrame.startsWith('data: ')) {
              const dataString = cleanFrame.replace('data: ', '').trim();
              if (dataString !== '[DONE]') {
                try {
                  const dataObj = JSON.parse(dataString);
                  if (dataObj.token) {
                    setMessages((prev) =>
                      prev.map((m) =>
                        m.id === assistantId ? { ...m, content: m.content + dataObj.token } : m
                      )
                    );
                  }
                } catch { /* a frame split across chunks: the rest comes next */ }
              }
            }
          }
          if (xhr.status >= 400) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: 'Travel assistant is temporarily unavailable. Please try again later.', isStreaming: false }
                  : m
              )
            );
          }
          setIsStreaming(false);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, isStreaming: false } : m
            )
          );
          scrollToEnd();
          ended = true;
          clearTimeout(idleTimer);
          if (streamRef.current?.xhr === xhr) streamRef.current = null;
        }
      };

      xhr.onerror = () => {
        if (ended) return;
        ended = true;
        clearTimeout(idleTimer);
        if (streamRef.current?.xhr === xhr) streamRef.current = null;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, content: 'Network error. Please check your connection and try again.', isStreaming: false }
              : m
          )
        );
        setIsStreaming(false);
      };

      xhr.send(JSON.stringify({ message: trimmed, conversationHistory }));
      armIdle();
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: 'Something went wrong. Please try again.', isStreaming: false }
            : m
        )
      );
      setIsStreaming(false);
    }
  }, [inputText, isStreaming, messages, scrollToEnd, fireTravelPrompt]);

  // Screen can open the chat, optionally sending a question right away
  const pendingMessageRef = useRef(null);
  useImperativeHandle(ref, () => ({
    open: (message) => {
      if (!requireAccount()) return;
      pendingMessageRef.current = message || null;
      openChat();
    },
    close: () => closeChat(),
    isOpen: () => isOpen,
  }), [openChat, closeChat, isOpen, requireAccount]);

  useEffect(() => {
    if (isOpen && pendingMessageRef.current) {
      const msg = pendingMessageRef.current;
      pendingMessageRef.current = null;
      setTimeout(() => sendMessage(msg), 250);
    }
  }, [isOpen, sendMessage]);

  // ─── RENDER ───────────────────────────────────────────────────────
  const renderItem = useCallback(({ item, index }) => {
    const isLast = index === messages.length - 1 && !isStreaming;
    return (
      <MessageBubble
        item={item}
        onCopy={handleCopy}
        onShare={handleShare}
        isLast={isLast}
      />
    );
  }, [messages.length, isStreaming, handleCopy, handleShare]);

  const keyExtractor = useCallback((item) => item.id, []);

  const spinVal = sparklesRotation.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const compassSpinVal = compassSpin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const fabEntranceScale = fabEntrance.interpolate({
    inputRange: [0, 1],
    outputRange: [0.3, 1],
  });

  const renderEmptyState = () => (
    <View style={styles.emptyContainer}>
      <View style={styles.trailContainer}>
        <Svg width="280" height="140" viewBox="0 0 280 140">
          <Path
            d="M 20 110 Q 80 20, 140 65 T 260 35"
            fill="none"
            stroke="rgba(249, 195, 73, 0.35)"
            strokeWidth="2"
            strokeDasharray="5 7"
          />
          <Circle cx="20" cy="110" r="4" fill={T.yellow} />
          <Circle cx="260" cy="35" r="4" fill={T.yellow} />
        </Svg>
        <View style={styles.pinIcon1}>
          <Ionicons name="location" size={16} color={T.danger} />
        </View>
        <Animated.View style={[styles.compassDecoration, { transform: [{ rotate: spinVal }] }]}>
          <Ionicons name="compass" size={20} color={T.yellow} />
        </Animated.View>
      </View>

      <View style={styles.mascotAnimationContainer}>
        <Animated.Image
          source={require('../../../assets/travel_mascot.webp')}
          style={[
            styles.emptyMascotImage,
            { transform: [{ translateY: mascotFloatY }, { scale: mascotScale }] },
          ]}
          resizeMode="contain"
        />
        <Animated.View style={[styles.sparklesOverlay, { transform: [{ rotate: spinVal }] }]}>
          <Ionicons name="sparkles" size={22} color={T.yellow} style={styles.sparkle1} />
          <Ionicons name="sparkles" size={14} color={T.yellow} style={styles.sparkle2} />
        </Animated.View>
      </View>

      <Text style={styles.emptyTitle}>where would you like to explore?</Text>
      <Text style={styles.emptySubtitle}>
        I can plan detailed itineraries, estimate budgets, explain visa requirements, and build your complete travel plan.
      </Text>
    </View>
  );

  return (
    <>
      {/* ── FAB ──────────────────────────────────────────────────────── */}
      {!isOpen && (
        <Animated.View
          style={[
            styles.fabContainer,
            {
              transform: [{ scale: Animated.multiply(fabEntranceScale, fabPulse) }],
              opacity: fabEntrance,
            },
          ]}
        >
          <TouchableOpacity onPress={openChat} activeOpacity={0.85} style={styles.fabBareTouch}>
            <Image
              source={require('../../../assets/travel_mascot.webp')}
              style={styles.fabBareMascotImage}
              resizeMode="contain"
            />
            <View style={styles.fabLabelWrap}>
              <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.fabLabel}>travel assist</Text>
            </View>
          </TouchableOpacity>
        </Animated.View>
      )}

      {/* ── CHAT MODAL ─────────────────────────────────────────────── */}
      {/* A full-screen modal with the system slide. The header is padded by the phone's insets
          (notch / Dynamic Island / status bar), read from the app's provider: a SafeAreaView
          measured while the old sheet was still off-screen got 0 and put the back button under
          the status bar on iPhone. The input bar adds the bottom inset itself. */}
      <Modal
        visible={isOpen}
        animationType="slide"
        presentationStyle="fullScreen"
        statusBarTranslucent
        onRequestClose={closeChat}
      >
        <View style={styles.modalContainer}>
            <View style={[styles.safeArea, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
              <KeyboardAvoidingView
                style={styles.flex}
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
                enabled
              >
                {/* Header */}
                <View style={styles.header}>
                  <TouchableOpacity
                    onPress={closeChat}
                    style={styles.headerLeftBtn}
                    activeOpacity={0.7}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    accessibilityRole="button"
                    accessibilityLabel="close travel chat"
                  >
                    <Ionicons name="chevron-back" size={22} color={T.ink} />
                  </TouchableOpacity>

                  <View style={styles.headerIconSmall}>
                    {isStreaming ? (
                      <Animated.View style={{ transform: [{ rotate: compassSpinVal }] }}>
                        <Ionicons name="compass" size={20} color={T.yellow} />
                      </Animated.View>
                    ) : (
                      <Image
                        source={require('../../../assets/travel_mascot.webp')}
                        style={styles.headerMascotImageSmall}
                        resizeMode="contain"
                      />
                    )}
                  </View>

                  <View style={styles.headerCenter}>
                    <Text style={styles.headerTitle} numberOfLines={1} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
                      travel ai<Text style={{ color: T.yellow }}>.</Text>
                    </Text>
                    <View style={styles.statusRow}>
                      <View
                        style={[
                          styles.statusDot,
                          {
                            backgroundColor: isStreaming
                              ? T.yellow
                              : isOnline
                              ? T.success
                              : T.danger,
                          },
                        ]}
                      />
                      <Text style={styles.statusText}>
                        {isStreaming ? 'thinking...' : isOnline ? 'here 24/7' : 'offline'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.headerRight}>
                    {messages.length > 0 ? (
                      <TouchableOpacity
                        onPress={startNewTrip}
                        style={styles.newTripBtn}
                        activeOpacity={0.7}
                        accessibilityRole="button"
                        accessibilityLabel="start a new trip"
                      >
                        <Ionicons name="refresh-outline" size={18} color={T.ink} />
                      </TouchableOpacity>
                    ) : (
                      <View style={styles.headerRightPlaceholder} />
                    )}
                  </View>
                </View>

                {/* Offline banner */}
                {!isOnline && (
                  <View style={styles.offlineBanner}>
                    <Ionicons name="cloud-offline" size={14} color={T.danger} />
                    <Text style={styles.offlineText}>no internet connection</Text>
                  </View>
                )}

                {/* Messages list */}
                <View style={[styles.flex, { backgroundColor: T.paper }]}>
                  <FlatList
                    ref={flatListRef}
                    data={messages}
                    renderItem={renderItem}
                    keyExtractor={keyExtractor}
                    contentContainerStyle={[
                      styles.messageList,
                      messages.length === 0 && styles.messageListEmpty,
                    ]}
                    ListEmptyComponent={renderEmptyState}
                    ListFooterComponent={isStreaming ? <TypingIndicator /> : null}
                    onContentSizeChange={scrollToEnd}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    removeClippedSubviews
                    maxToRenderPerBatch={10}
                    windowSize={10}
                    initialNumToRender={10}
                  />
                </View>

                {/* Suggested chips */}
                {!isStreaming && (
                  <View style={styles.quickPromptsRow}>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.chipsScrollContainer}
                    >
                      {SUGGESTED_CHIPS.map((chip, idx) => (
                        <TouchableOpacity
                          key={idx}
                          style={styles.pillChip}
                          onPress={() => sendMessage(chip.message)}
                          activeOpacity={0.75}
                        >
                          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.pillChipTitle}>{chip.title.toLowerCase()}</Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                )}

                {/* Input bar */}
                <View style={[styles.inputBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
                  <View style={styles.inputWrap}>
                    <TextInput
                      style={styles.textInput}
                      placeholder="ask about a trip, budget or visa..."
                      placeholderTextColor={T.textFaint}
                      value={inputText}
                      onChangeText={setInputText}
                      multiline
                      maxLength={1000}
                      editable={!isStreaming}
                      onSubmitEditing={() => sendMessage()}
                      blurOnSubmit
                    />
                    <TouchableOpacity
                      style={[
                        styles.sendBtn,
                        (!inputText.trim() || isStreaming) && styles.sendBtnDisabled,
                      ]}
                      onPress={() => sendMessage()}
                      disabled={!inputText.trim() || isStreaming}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityLabel="send"
                    >
                      {isStreaming ? (
                        <LoadingRing size="small" color={T.white} />
                      ) : (
                        <Ionicons name="arrow-up" size={20} color={T.white} />
                      )}
                    </TouchableOpacity>
                  </View>
                  <Text style={styles.footNote}>tdc ai plans it. you book it.</Text>
                </View>
              </KeyboardAvoidingView>
            </View>
        </View>
      </Modal>
    </>
  );
});
TravelChatBot.displayName = 'TravelChatBot';

// ─── MESSAGE STYLES ──────────────────────────────────────────────────
const msgStyles = StyleSheet.create({
  row: { flexDirection: 'row', marginBottom: 14, paddingHorizontal: 16, width: '100%' },
  rowUser: { justifyContent: 'flex-end' },
  rowAssistant: { justifyContent: 'flex-start' },
  avatarWrap: { position: 'relative', marginRight: 10, marginTop: 2 },
  avatar: {
    width: 42, height: 42, borderRadius: 21,
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 1.5, borderColor: '#fde047',
    shadowColor: T.ink,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06, shadowRadius: 4,
    elevation: 2,
  },
  avatarImage: { width: 34, height: 34 },
  responseIndicator: {
    position: 'absolute', bottom: -2, right: -2,
    backgroundColor: T.success, borderRadius: 10,
    width: 18, height: 18,
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 2, borderColor: T.white,
    shadowColor: T.ink,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06, shadowRadius: 3,
    elevation: 2,
  },
  bubbleWrapper: { maxWidth: '78%' },
  bubbleWrapperAssistant: { maxWidth: '88%' },
  bubble: { paddingVertical: 12, paddingHorizontal: 14 },
  bubbleUser: {
    backgroundColor: T.ink,
    borderTopLeftRadius: 20, borderBottomLeftRadius: 20,
    borderTopRightRadius: 20, borderBottomRightRadius: 6,
  },
  bubbleAssistant: {
    backgroundColor: T.card,
    borderTopLeftRadius: 20, borderBottomLeftRadius: 6,
    borderTopRightRadius: 20, borderBottomRightRadius: 20,
    borderWidth: 1, borderColor: T.line,
  },
  userText: { color: T.white, fontSize: 15, lineHeight: 21, fontFamily: F.body },
  normal: { color: T.ink, fontSize: 14, fontFamily: F.body, lineHeight: 20 },
  bold: { color: T.ink, fontSize: 14, lineHeight: 20, fontFamily: F.bodyBold },
  link: { color: T.ink, fontSize: 14, lineHeight: 20, textDecorationLine: 'underline', fontFamily: F.bodySemi },
  h1: { color: T.ink, fontSize: 16, fontFamily: F.heading, marginTop: 6, marginBottom: 4 },
  h2: { color: T.ink, fontSize: 15, fontFamily: F.bodyBold, marginTop: 5, marginBottom: 3 },
  h3: { color: T.ink, fontSize: 14, fontFamily: F.bodyBold, marginTop: 4, marginBottom: 2 },
  bulletRow: { flexDirection: 'row', marginTop: 3 },
  bullet: { color: T.textMuted, fontSize: 13, width: 14, fontFamily: F.bodySemi },
  bulletText: { color: T.ink, fontSize: 14, fontFamily: F.body, lineHeight: 20, flex: 1 },
  actions: {
    flexDirection: 'row', marginTop: 10, gap: 14,
    alignItems: 'center',
    borderTopWidth: 1, borderTopColor: T.lineSoft,
    paddingTop: 8,
  },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32 },
  actionText: { fontSize: 12, color: T.textMuted, fontFamily: F.bodySemi },
  tagBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    marginLeft: 'auto',
    backgroundColor: T.successBg,
    paddingHorizontal: 7, paddingVertical: 3,
    borderRadius: 8,
  },
  tagText: { fontSize: 9, color: T.success, fontFamily: F.bodyBold },
  typingRow: { flexDirection: 'row', paddingHorizontal: 16, marginBottom: 14 },
  typingBubble: {
    backgroundColor: T.card,
    borderTopLeftRadius: 20, borderBottomLeftRadius: 6,
    borderTopRightRadius: 20, borderBottomRightRadius: 20,
    paddingHorizontal: 16, paddingVertical: 14,
    borderWidth: 1, borderColor: T.line,
  },
  typingDots: { flexDirection: 'row', gap: 5, alignItems: 'center', height: 10 },
  dot: { width: 6, height: 6, borderRadius: 3 },
});

// ─── COMPONENT STYLES ────────────────────────────────────────────────
const styles = StyleSheet.create({
  flex: { flex: 1 },

  fabContainer: {
    position: 'absolute', bottom: 24, right: 12,
    zIndex: 9999, alignItems: 'center',
  },
  fabBareTouch: {
    width: 90, height: 90,
    justifyContent: 'center', alignItems: 'center',
  },
  fabBareMascotImage: { width: 95, height: 95 },
  fabLabelWrap: {
    backgroundColor: T.ink,
    paddingHorizontal: 10, paddingVertical: 3,
    borderRadius: 10, marginTop: -6,
    shadowColor: T.ink,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06, shadowRadius: 3,
    elevation: 2,
  },
  fabLabel: {
    fontSize: 10, fontFamily: F.bodyBold,
    color: T.yellow, letterSpacing: 0.2,
  },

  modalBackdrop: { flex: 1, backgroundColor: T.overlay },
  modalContainer: { flex: 1, backgroundColor: T.paper },
  safeArea: { flex: 1, backgroundColor: T.paper },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8,
    backgroundColor: T.paper,
  },
  headerLeftBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: T.card,
    borderWidth: 1, borderColor: T.line,
    justifyContent: 'center', alignItems: 'center',
  },
  headerCenter: { flex: 1 },
  headerIconSmall: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: T.ink,
    justifyContent: 'center', alignItems: 'center',
  },
  headerMascotImageSmall: { width: 30, height: 30 },
  headerTitle: { color: T.ink, fontSize: 20, fontFamily: F.heading },
  statusRow: {
    flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2,
  },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { color: T.textMuted, fontSize: 12, fontFamily: F.body },
  headerRight: { alignItems: 'flex-end', justifyContent: 'center' },
  headerRightPlaceholder: { width: 44 },
  newTripBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: T.card,
    borderWidth: 1, borderColor: T.line,
    alignItems: 'center', justifyContent: 'center',
  },

  offlineBanner: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: T.dangerBg, paddingVertical: 6, gap: 6,
  },
  offlineText: { color: T.danger, fontSize: 11.5, fontFamily: F.bodySemi },

  messageList: { paddingTop: 16, paddingBottom: 8 },
  messageListEmpty: { flexGrow: 1, justifyContent: 'center' },

  emptyContainer: {
    alignItems: 'center',
    paddingHorizontal: 24, paddingTop: 10, paddingBottom: 10,
  },
  trailContainer: {
    position: 'absolute', top: -20,
    width: '100%', alignItems: 'center', zIndex: 0,
  },
  pinIcon1: { position: 'absolute', top: 45, left: '22%' },
  compassDecoration: { position: 'absolute', top: 25, right: '18%' },

  mascotAnimationContainer: {
    width: 140, height: 140,
    justifyContent: 'center', alignItems: 'center',
    marginBottom: 12, zIndex: 1,
  },
  emptyMascotImage: { width: 130, height: 130 },
  sparklesOverlay: {
    position: 'absolute', width: 140, height: 140,
    top: 0, left: 0,
  },
  sparkle1: { position: 'absolute', top: 12, right: 12 },
  sparkle2: { position: 'absolute', bottom: 12, left: 12 },

  emptyTitle: {
    fontSize: 19, fontFamily: F.heading,
    color: T.ink, marginBottom: 8,
    letterSpacing: 0.1, zIndex: 1,
    textAlign: 'center', paddingHorizontal: 10,
  },
  emptySubtitle: {
    fontSize: 12.5, color: T.textMuted,
    textAlign: 'center', lineHeight: 19,
    marginBottom: 10, paddingHorizontal: 15,
    zIndex: 1, fontFamily: F.bodyMedium,
  },

  quickPromptsRow: { backgroundColor: T.paper },
  chipsScrollContainer: {
    paddingHorizontal: 16, paddingTop: 10, paddingBottom: 2, gap: 8,
  },
  pillChip: {
    height: 36,
    justifyContent: 'center',
    backgroundColor: T.card,
    borderWidth: 1, borderColor: T.line,
    paddingHorizontal: 14,
    borderRadius: 18,
  },
  pillChipTitle: { fontSize: 13, fontFamily: F.bodySemi, color: T.ink },

  inputBar: {
    backgroundColor: T.paper,
    paddingHorizontal: 16, paddingTop: 10,
  },
  inputWrap: {
    flexDirection: 'row', alignItems: 'center',
    minHeight: 56,
    backgroundColor: T.card,
    borderRadius: 28,
    borderWidth: 1, borderColor: T.line,
    paddingLeft: 6, paddingRight: 6, paddingVertical: 6,
  },
  textInput: {
    flex: 1, fontSize: 15, fontFamily: F.body, color: T.ink,
    maxHeight: 100,
    paddingLeft: 12, paddingRight: 8,
    paddingVertical: Platform.OS === 'ios' ? 10 : 8,
  },
  sendBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: T.ink,
    justifyContent: 'center', alignItems: 'center',
    marginLeft: 4,
  },
  sendBtnDisabled: { backgroundColor: T.textFaint },
  footNote: { textAlign: 'center', fontSize: 11.5, fontFamily: F.body, color: T.textMuted, marginTop: 8 },
});

export default TravelChatBot;