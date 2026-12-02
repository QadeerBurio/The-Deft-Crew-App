// PostCard.js - Complete with auto-refresh + fixed mention search + full sound kit

import React, { useState, useContext, useRef, useEffect, useMemo, useCallback } from "react";
import {
  View, Text, StyleSheet, TouchableOpacity, Modal,
  TextInput, FlatList, KeyboardAvoidingView, Platform, Alert, ActivityIndicator,
  TouchableWithoutFeedback, Dimensions, BackHandler, Animated, Share,
  Keyboard, AppState
} from "react-native";
import RemoteImage from "../../ui/RemoteImage";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "../../ui/FlatGradient"; // flat fills, no gradients (design system)
import axios from "axios";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AuthContext } from '../../context/AuthContext';
import { useGuestGate } from "../../guest/GuestGate";
import ReportModal from "./ReportModal";
import SafetyReport from "../../components/SafetyReport";

// ═══════════════════════════════════════════
// TDC SOUND KIT
// ═══════════════════════════════════════════
import {
  soundLike,
  soundTap,
  soundSend,
  soundSheetUp,
  soundSheetDown,
  soundCopy,
  soundSuccess,
  soundError,
  soundNope,
  soundConfirm,
  soundSwipe,
} from "../../lib/tdcSounds";

import BadgePip from '../../engagement/components/BadgePip';

import { color as T, font as F, MAX_FONT_SCALE } from "../../theme/tokens";
import { plainError } from "../../utils/plainError";
import { metaEvents } from "../../analytics/metaEvents";
import { SERVER_ORIGIN } from "../../config/server";
import { acceptRequestFrom } from "../../utils/connectionRequests";
import useFlag from "../../hooks/useFlag"; // Q-3d (optimisticActions)
import { toggleId } from "../../utils/toggleId";
const { width, height } = Dimensions.get('window');
const API_URL = `${SERVER_ORIGIN}/api/social`;

const COMMENT_POLL_INTERVAL = 6000;

// ============ SKELETON ============
export const PostCardSkeleton = () => {
  const shimmerAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmerAnim, { toValue: 1, duration: 1000, useNativeDriver: true }),
        Animated.timing(shimmerAnim, { toValue: 0, duration: 1000, useNativeDriver: true }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, []);

  const shimmerOpacity = shimmerAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.3, 0.7],
  });

  return (
    <View style={styles.skeletonCard}>
      <View style={styles.skeletonHeader}>
        <Animated.View style={[styles.skeletonAvatar, { opacity: shimmerOpacity }]} />
        <View style={styles.skeletonHeaderText}>
          <Animated.View style={[styles.skeletonLine, { width: 120, height: 12, opacity: shimmerOpacity }]} />
          <Animated.View style={[styles.skeletonLine, { width: 80, height: 10, marginTop: 6, opacity: shimmerOpacity }]} />
        </View>
      </View>
      <Animated.View style={[styles.skeletonLine, { width: '90%', height: 14, marginTop: 12, opacity: shimmerOpacity }]} />
      <Animated.View style={[styles.skeletonLine, { width: '70%', height: 14, marginTop: 8, opacity: shimmerOpacity }]} />
      <Animated.View style={[styles.skeletonLine, { width: '60%', height: 14, marginTop: 8, opacity: shimmerOpacity }]} />
      <View style={styles.skeletonFooter}>
        <Animated.View style={[styles.skeletonAction, { opacity: shimmerOpacity }]} />
        <Animated.View style={[styles.skeletonAction, { opacity: shimmerOpacity }]} />
      </View>
    </View>
  );
};

// ============ HELPERS ============
const normalizeLikes = (likesData) => {
  if (!likesData) return [];
  if (Array.isArray(likesData)) {
    return likesData.map(item => {
      if (item && typeof item === 'object' && item._id) return item._id.toString();
      return item ? item.toString() : null;
    }).filter(Boolean);
  }
  if (typeof likesData === 'object') {
    return Object.values(likesData).map(item => {
      if (item && typeof item === 'object' && item._id) return item._id.toString();
      return item ? item.toString() : null;
    }).filter(Boolean);
  }
  return [];
};

const normalizeComments = (raw) => {
  if (!Array.isArray(raw)) return [];
  return raw.map(c => ({
    ...c,
    _id: c._id?.toString(),
    user: c.user ? { ...c.user, _id: c.user._id?.toString() } : c.user,
    parentComment: c.parentComment ? c.parentComment.toString() : null,
  }));
};

const commentsChanged = (oldComments, newComments) => {
  if (!Array.isArray(oldComments) || !Array.isArray(newComments)) return true;
  if (oldComments.length !== newComments.length) return true;
  for (let i = 0; i < newComments.length; i++) {
    const a = oldComments[i];
    const b = newComments[i];
    if (!a || !b) return true;
    if (a._id !== b._id) return true;
    if (a.text !== b.text) return true;
    if (a.parentComment !== b.parentComment) return true;
  }
  return false;
};

function PostCard({ post, onBlock, onReport, onPostUpdate }) {
  const { user, token, setUser } = useContext(AuthContext);
  const { requireAccount } = useGuestGate();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const inputRef = useRef(null);
  const flatListRef = useRef(null);

  const [likes, setLikes] = useState(() => normalizeLikes(post.likes));
  const [favorites, setFavorites] = useState(() => Array.isArray(post.favorites) ? post.favorites : []);
  const optimisticFlag = useFlag("optimisticActions") === true; // Q-3d: save shows at once
  const [commentsList, setCommentsList] = useState(() => normalizeComments(post.comments));
  const [commentText, setCommentText] = useState("");
  const [showComments, setShowComments] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportedComment, setReportedComment] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [likeCount, setLikeCount] = useState(() => {
    const normalizedLikes = normalizeLikes(post.likes);
    return post.likeCount || normalizedLikes.length || 0;
  });
  const [isExpanded, setIsExpanded] = useState(false);
  const [textLines, setTextLines] = useState(0);
  const [collapsedThreads, setCollapsedThreads] = useState({});
  const [isBlocked, setIsBlocked] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  // Mention state
  const [mentionResults, setMentionResults] = useState([]);
  const [showMentionSuggestions, setShowMentionSuggestions] = useState(false);
  const [selectedMentions, setSelectedMentions] = useState([]);
  const mentionSearchTimeout = useRef(null);

  // Polling refs
  const pollIntervalRef = useRef(null);
  const appStateRef = useRef(AppState.currentState);
  const isMountedRef = useRef(true);
  const lastCommentsFetchRef = useRef(0);

  const [connectionStatus, setConnectionStatus] = useState(() => {
    const userId = user?._id;
    const authorId = post.author?._id;
    if (userId && authorId && userId === authorId) return 'self';
    if (post.author?.connectionStatus) return post.author.connectionStatus;
    if (userId && user?.sentRequests?.includes(authorId)) return 'pending';
    if (userId && user?.receivedRequests?.includes(authorId)) return 'received';
    if (post.author?.isConnected) return 'connected';
    if (post.author?.isPending) return 'pending';
    if (post.author?.isReceived) return 'received';
    return 'none';
  });

  const likeScale = useRef(new Animated.Value(1)).current;
  const saveScale = useRef(new Animated.Value(1)).current;
  const commentSlide = useRef(new Animated.Value(height)).current;
  const menuSlide = useRef(new Animated.Value(200)).current;
  const cardFade = useRef(new Animated.Value(0)).current;

  const config = useMemo(() => ({ headers: { Authorization: `Bearer ${token}` } }), [token]);

  // Organize comments into tree
  const organizedComments = useMemo(() => {
    if (!Array.isArray(commentsList)) return [];

    const parents = [];
    const repliesMap = {};

    commentsList.forEach(comment => {
      const parentId = comment.parentComment || comment.parentId;
      if (!parentId) {
        parents.push(comment);
      } else {
        const pid = parentId.toString();
        if (!repliesMap[pid]) repliesMap[pid] = [];
        repliesMap[pid].push(comment);
      }
    });

    parents.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

    return parents.map(parent => ({
      ...parent,
      replies: (repliesMap[parent._id.toString()] || []).sort(
        (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
      ),
    }));
  }, [commentsList]);

  const totalCommentsCount = useMemo(() => commentsList.length, [commentsList]);

  // Fetch comments
  const fetchComments = useCallback(async (silent = false) => {
    if (!token || !post?._id || !isMountedRef.current) return;

    const now = Date.now();
    if (silent && now - lastCommentsFetchRef.current < 2000) return;
    lastCommentsFetchRef.current = now;

    try {
      const res = await axios.get(`${API_URL}/posts/${post._id}`, config);
      if (!isMountedRef.current) return;

      const freshComments = normalizeComments(res.data?.comments || []);

      setCommentsList(prev => {
        if (commentsChanged(prev, freshComments)) return freshComments;
        return prev;
      });

      if (res.data?.likes) {
        const normalizedLikes = normalizeLikes(res.data.likes);
        setLikes(prev => {
          const same = prev.length === normalizedLikes.length &&
            prev.every((id, i) => id === normalizedLikes[i]);
          return same ? prev : normalizedLikes;
        });
      }
    } catch (err) {
      if (!silent) console.error("Fetch comments error:", err);
    }
  }, [token, post?._id, config]);

  // Effects
  useEffect(() => {
    Animated.timing(cardFade, { toValue: 1, duration: 400, useNativeDriver: true }).start();
  }, []);

  useEffect(() => {
    const backAction = () => {
      if (showComments) { closeComments(); return true; }
      if (showReportModal) { setShowReportModal(false); return true; }
      return false;
    };
    const backHandler = BackHandler.addEventListener("hardwareBackPress", backAction);
    return () => backHandler.remove();
  }, [showComments, showReportModal]);

  useEffect(() => {
    if (showComments) {
      commentSlide.setValue(height);
      Animated.spring(commentSlide, {
        toValue: 0,
        friction: 9,
        tension: 50,
        useNativeDriver: true,
      }).start();
    }
  }, [showComments]);

  useEffect(() => {
    if (showMenu) {
      menuSlide.setValue(200);
      Animated.spring(menuSlide, { toValue: 0, friction: 7, tension: 40, useNativeDriver: true }).start();
    }
  }, [showMenu]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => setKeyboardHeight(e.endCoordinates.height));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardHeight(0));

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    const userId = user?._id;
    const authorId = post.author?._id;
    if (!userId || !authorId || userId === authorId) {
      setConnectionStatus('self');
      return;
    }
    if (user?.sentRequests?.includes(authorId)) { setConnectionStatus('pending'); return; }
    if (user?.receivedRequests?.includes(authorId)) { setConnectionStatus('received'); return; }
    if (post.author?.connectionStatus) setConnectionStatus(post.author.connectionStatus);
    else if (post.author?.isConnected) setConnectionStatus('connected');
    else if (post.author?.isPending) setConnectionStatus('pending');
    else if (post.author?.isReceived) setConnectionStatus('received');
    else setConnectionStatus('none');
  }, [user, post.author]);

  useEffect(() => {
    if (post.likes !== undefined) {
      const normalizedLikes = normalizeLikes(post.likes);
      setLikes(normalizedLikes);
      if (post.likeCount !== undefined && post.likeCount !== null) setLikeCount(post.likeCount);
      else setLikeCount(normalizedLikes.length);
    }
    if (post.favorites) setFavorites(Array.isArray(post.favorites) ? post.favorites : []);
    if (post.comments) {
      const normalized = normalizeComments(post.comments);
      setCommentsList(prev => commentsChanged(prev, normalized) ? normalized : prev);
    }
  }, [post.likes, post.likeCount, post.favorites, post.comments]);

  // Comment polling
  useEffect(() => {
    if (!showComments || !token || !post?._id) {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
      return;
    }

    fetchComments(true);

    pollIntervalRef.current = setInterval(() => {
      if (appStateRef.current === 'active') {
        fetchComments(true);
      }
    }, COMMENT_POLL_INTERVAL);

    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
    };
  }, [showComments, token, post?._id, fetchComments]);

  // AppState
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextAppState;

      if (prevState.match(/inactive|background/) && nextAppState === 'active') {
        if (showComments) fetchComments(true);
      }
    });

    return () => subscription.remove();
  }, [showComments, fetchComments]);

  // Cleanup
  useEffect(() => {
    return () => {
      isMountedRef.current = false;
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
      if (mentionSearchTimeout.current) {
        clearTimeout(mentionSearchTimeout.current);
      }
    };
  }, []);

  // Helpers
  const formatPostTime = (dateString) => {
    if (!dateString) return "";
    const date = new Date(dateString);
    const now = new Date();
    const diff = Math.floor((now - date) / 1000);
    if (diff < 60) return "Just now";
    if (diff < 3600) return `${Math.floor(diff / 60)}m`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
    const days = Math.floor(diff / 86400);
    if (days < 7) return `${days}d`;
    const day = date.getDate();
    const monthNames = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    const month = monthNames[date.getMonth()];
    const year = date.getFullYear();
    if (year === now.getFullYear()) return `${month} ${day < 10 ? '0' + day : day}`;
    return `${month} ${day}, ${year}`;
  };

  const userId = user?._id;
  const isLoggedIn = !!userId && !!token;
  const uid = userId?.toString();

  const isLiked = isLoggedIn && Array.isArray(likes) && likes.some(id => id?.toString() === uid);
  const isSaved = isLoggedIn && Array.isArray(favorites) && favorites.some(id => id?.toString() === uid);
  const isOwnPost = isLoggedIn && post.author?._id === userId;

  const showConnectButton = isLoggedIn && !isOwnPost &&
    connectionStatus !== 'connected' && connectionStatus !== 'pending' &&
    connectionStatus !== 'received' && connectionStatus !== 'self';

  const getStatusDisplay = () => {
    if (isOwnPost) return null;
    if (connectionStatus === 'connected') return { text: 'connected', color: T.ink };
    if (connectionStatus === 'pending') return { text: 'request sent', color: T.ink };
    if (connectionStatus === 'received') return { text: 'request received', color: T.success };
    return null;
  };
  const statusDisplay = getStatusDisplay();

  // ═══════════════════════════════════════════
  // LIKE — with sound branching
  // ═══════════════════════════════════════════
  const likeInFlight = useRef(false);
  const handleLike = async () => {
    if (!requireAccount()) return;
    if (likeInFlight.current) return; // the first tap's request is still on its way
    if (!isLoggedIn) {
      soundNope();
      Alert.alert("Sign In", "Please sign in to like posts");
      return;
    }

    // 🔔 Sound: like vs unlike
    if (isLiked) {
      soundTap();          // subtle tap when unliking
    } else {
      soundLike();         // happy pop when liking
    }

    const wasLiked = isLiked;
    const currentLikes = [...likes];
    const currentCount = likeCount;

    if (wasLiked) {
      setLikes(prev => prev.filter(id => id?.toString() !== uid));
      setLikeCount(prev => Math.max(0, prev - 1));
    } else {
      setLikes(prev => [...prev, uid]);
      setLikeCount(prev => prev + 1);
      Animated.sequence([
        Animated.spring(likeScale, { toValue: 1.5, friction: 3, useNativeDriver: true }),
        Animated.spring(likeScale, { toValue: 1, friction: 3, useNativeDriver: true }),
      ]).start();
    }

    likeInFlight.current = true;
    try {
      const res = await axios.put(`${API_URL}/posts/like/${post._id}`, {}, config);
      if (res.data.success) {
        if (res.data.liked === true) metaEvents.socialEngaged("like"); // unlikes send nothing
        if (typeof res.data.likes === 'number') setLikeCount(res.data.likes);
        if (res.data.likedBy && Array.isArray(res.data.likedBy)) {
          setLikes(res.data.likedBy.map(u => (u?._id || u).toString()).filter(Boolean));
        }
        if (onPostUpdate) onPostUpdate();
      }
    } catch (err) {
      soundError();
      setLikes(currentLikes);
      setLikeCount(currentCount);
    } finally {
      likeInFlight.current = false;
    }
  };

  // ═══════════════════════════════════════════
  // SAVE / SHARE — with sounds
  // ═══════════════════════════════════════════
  const handleSave = async () => {
    if (!requireAccount()) return;
    if (!isLoggedIn) {
      soundNope();
      Alert.alert("Sign In", "Please sign in to save posts");
      return;
    }

    // 🔔 Sound
    soundCopy();           // save = small "ding" copy-like

    Animated.sequence([
      Animated.timing(saveScale, { toValue: 1.3, duration: 100, useNativeDriver: true }),
      Animated.timing(saveScale, { toValue: 1, duration: 100, useNativeDriver: true }),
    ]).start();

    // Q-3d (flag optimisticActions): the bookmark changes at once, the server confirms, a failure puts it back.
    // Flag off: exactly as before (the bookmark changes when the server answers).
    const before = favorites;
    if (optimisticFlag) {
      setFavorites((list) => toggleId(list, uid));
      setShowMenu(false);
    }
    try {
      const res = await axios.post(`${API_URL}/posts/favorite/${post._id}`, {}, config);
      if (res.data.success) {
        setFavorites(Array.isArray(res.data.favorites) ? res.data.favorites : []);
        setShowMenu(false);
      } else if (optimisticFlag) {
        setFavorites(before);
      }
    } catch (err) {
      if (optimisticFlag) setFavorites(before);
      soundError();
      Alert.alert("Error", "Save action failed");
    }
  };

  const handleShare = async () => {
    setShowMenu(false);

    // 🔔 Sound
    soundTap();

    try {
      await Share.share({
        message: `${post.content || 'Check out this post on TDC!'}\n\nShared from TDC App`,
      });
    } catch (err) {}
  };

  // ═══════════════════════════════════════════
  // BLOCK / REPORT
  // ═══════════════════════════════════════════
  const handleBlockUser = () => {
    if (!requireAccount()) return;
    setShowMenu(false);
    if (isOwnPost) {
      soundNope();
      Alert.alert("Info", "You cannot block yourself");
      return;
    }
    soundConfirm();
    Alert.alert(
      "Block User",
      `Are you sure you want to block ${post.author?.name || 'this user'}?`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Block", style: "destructive", onPress: performBlock },
      ]
    );
  };

  const performBlock = async () => {
    try {
      const res = await axios.post(`${API_URL}/user/block/${post.author._id}`, {}, config);
      if (res.data.success) {
        setIsBlocked(true);
        soundSwipe();      // "removed" sound
        Alert.alert("Blocked", `You have blocked ${post.author?.name || 'this user'}.`,
          [{ text: "OK", onPress: () => { if (onBlock) onBlock(post.author._id); navigation.goBack(); } }]
        );
      }
    } catch (err) {
      soundError();
      Alert.alert("Error", plainError(err, "Could not block user."));
    }
  };

  const handleReportPost = () => {
    if (!requireAccount()) return;
    setShowMenu(false);
    if (isOwnPost) {
      soundNope();
      Alert.alert("Info", "You cannot report your own post");
      return;
    }
    soundTap();
    setShowReportModal(true);
  };

  // ═══════════════════════════════════════════
  // COMMENTS — sheet open/close sounds
  // ═══════════════════════════════════════════
  const openComments = () => {
    soundSheetUp();        // 🔔 bottom sheet opening sound
    setReplyTo(null);
    setCommentText("");
    setSelectedMentions([]);
    setShowMentionSuggestions(false);
    setShowComments(true);
  };

  const closeComments = useCallback(() => {
    soundSheetDown();      // 🔔 bottom sheet closing sound
    setShowComments(false);
    setReplyTo(null);
    setCommentText("");
    setSelectedMentions([]);
    setShowMentionSuggestions(false);
    Keyboard.dismiss();
  }, []);

  // ═══════════════════════════════════════════
  // MENTION SEARCH
  // ═══════════════════════════════════════════
  const handleCommentTextChange = (text) => {
    // ⚠️ No sound on keystrokes — only on send
    setCommentText(text);

    const lastAtIndex = text.lastIndexOf('@');
    if (lastAtIndex === -1) {
      setShowMentionSuggestions(false);
      setMentionResults([]);
      return;
    }

    const afterAt = text.substring(lastAtIndex + 1);

    if (
      afterAt.includes(' ') ||
      afterAt.includes('\n') ||
      afterAt.includes('@') ||
      afterAt.length === 0
    ) {
      setShowMentionSuggestions(false);
      setMentionResults([]);
      return;
    }

    setShowMentionSuggestions(true);

    if (mentionSearchTimeout.current) clearTimeout(mentionSearchTimeout.current);
    mentionSearchTimeout.current = setTimeout(async () => {
      try {
        const res = await axios.get(
          `${API_URL}/users/mention-search?q=${encodeURIComponent(afterAt)}`,
          config
        );
        if (!isMountedRef.current) return;
        setMentionResults(res.data.users || []);
      } catch (err) {
        console.error("Mention search error:", err);
        if (isMountedRef.current) setMentionResults([]);
      }
    }, 200);
  };

  const handleMentionSelect = (user) => {
    // 🔔 Sound for mention pick
    soundTap();

    const lastAtIndex = commentText.lastIndexOf('@');
    if (lastAtIndex === -1) return;

    const firstName = user.name.split(' ')[0];
    const before = commentText.substring(0, lastAtIndex);
    const newText = `${before}@${firstName} `;
    setCommentText(newText);

    setSelectedMentions(prev => {
      if (prev.some(m => m._id === user._id)) return prev;
      return [...prev, { _id: user._id, name: user.name }];
    });

    setShowMentionSuggestions(false);
    setMentionResults([]);

    setTimeout(() => inputRef.current?.focus(), 100);
  };

  // ═══════════════════════════════════════════
  // SUBMIT COMMENT — send sound
  // ═══════════════════════════════════════════
  const handleComment = async () => {
    if (!requireAccount()) return;
    if (!isLoggedIn) {
      soundNope();
      Alert.alert("Sign In", "Please sign in to comment");
      return;
    }
    if (!commentText.trim()) {
      soundNope();
      Alert.alert("Info", "Please write a comment");
      return;
    }

    // 🔔 Send sound plays FIRST (feels responsive)
    soundSend();

    setIsSubmitting(true);
    try {
      const mentionIdsInText = selectedMentions
        .filter(m => {
          const firstName = m.name.split(' ')[0];
          return commentText.includes(`@${firstName}`);
        })
        .map(m => m._id);

      const payload = {
        text: commentText.trim(),
        mentions: mentionIdsInText,
      };
      if (replyTo?.commentId) payload.parentComment = replyTo.commentId;

      const res = await axios.post(
        `${API_URL}/posts/comment/${post._id}`,
        payload,
        config
      );

      if (res.data.success && res.data.comments) {
        metaEvents.socialEngaged("comment");
        const normalizedComments = normalizeComments(res.data.comments);

        setCommentsList(normalizedComments);
        setCommentText("");
        setSelectedMentions([]);
        setShowMentionSuggestions(false);
        const replyTargetId = replyTo?.commentId;
        setReplyTo(null);
        Keyboard.dismiss();

        if (replyTargetId) {
          setCollapsedThreads(prev => ({ ...prev, [replyTargetId]: false }));
        }

        setTimeout(() => {
          flatListRef.current?.scrollToEnd({ animated: true });
        }, 300);

        if (onPostUpdate) onPostUpdate();
      }
    } catch (err) {
      soundError();
      Alert.alert("Error", plainError(err, "Comment failed to post."));
    } finally {
      setIsSubmitting(false);
    }
  };

  // ═══════════════════════════════════════════
  // DELETE COMMENT — swipe sound
  // ═══════════════════════════════════════════
  const handleDeleteComment = (commentId) => {
    soundConfirm();
    Alert.alert(
      "Delete Comment",
      "Are you sure? All replies to this comment will also be deleted.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              const res = await axios.delete(
                `${API_URL}/posts/comment/${post._id}/${commentId}`,
                config
              );

              if (res.data.success && res.data.comments) {
                soundSwipe();      // removal sound
                const normalized = normalizeComments(res.data.comments);
                setCommentsList(normalized);
                if (onPostUpdate) onPostUpdate();
              }
            } catch (err) {
              soundError();
              Alert.alert("Error", plainError(err, "Could not delete comment."));
            }
          }
        }
      ]
    );
  };

  const onReplyPress = (comment, parentCommentId) => {
    if (!requireAccount()) return;
    // 🔔 Small tap sound for reply selection
    soundTap();

    const authorName = comment.user?.name || "User";
    const targetId = parentCommentId || comment._id;

    const parentComment = commentsList.find(
      c => c._id?.toString() === targetId?.toString()
    );
    const mentionName = parentComment?.user?.name || authorName;

    setReplyTo({
      commentId: targetId?.toString(),
      userName: mentionName,
      userId: parentComment?.user?._id || comment.user?._id,
    });
    setCommentText(`@${mentionName.split(' ')[0]} `);
    setSelectedMentions(prev => {
      const mentionUserId = parentComment?.user?._id || comment.user?._id;
      if (!mentionUserId) return prev;
      if (prev.some(m => m._id === mentionUserId)) return prev;
      return [...prev, { _id: mentionUserId, name: mentionName }];
    });
    setCollapsedThreads(prev => ({ ...prev, [targetId]: false }));
    setTimeout(() => inputRef.current?.focus(), 150);
  };

  const toggleThread = (commentId) => {
    soundTap();             // 🔔 small tap when expand/collapse
    setCollapsedThreads(prev => ({ ...prev, [commentId]: !prev[commentId] }));
  };

  const navigateToProfile = (id) => {
    if (!id) return;
    soundTap();             // 🔔 tap when navigating
    closeComments();
    navigation.navigate("UserProfile", { userId: id });
  };

  // ═══════════════════════════════════════════
  // CONNECTION
  // ═══════════════════════════════════════════
  const handleConnect = async () => {
    if (!requireAccount()) return;
    if (!isLoggedIn) {
      soundNope();
      Alert.alert("Sign In", "Please sign in to connect");
      return;
    }
    if (isConnecting) return;

    soundSend();            // 🔔 request sent = send sound
    setIsConnecting(true);

    try {
      const res = await axios.post(`${API_URL}/user/connect/${post.author._id}`, {}, config);
      if (res.data.success) {
        setConnectionStatus('pending');
        if (setUser && user) {
          setUser({ ...user, sentRequests: [...(user.sentRequests || []), post.author._id] });
        }
        soundSuccess();
        Alert.alert("Success", "Connection request sent!");
      }
    } catch (err) {
      const msg = err.response?.data?.error || "";
      if (msg.includes("Already connected")) {
        soundNope();
        setConnectionStatus('connected');
        Alert.alert("Info", "Already connected");
      } else if (msg.includes("Request already sent")) {
        soundNope();
        setConnectionStatus('pending');
        Alert.alert("Info", "Request already sent");
      } else if (msg.includes("Request already received")) {
        soundNope();
        setConnectionStatus('received');
        Alert.alert("Info", "Pending request from user");
      } else {
        soundError();
        Alert.alert("Error", msg || "Could not send request");
      }
    } finally {
      setIsConnecting(false);
    }
  };

  const handleAcceptRequest = async () => {
    if (!requireAccount()) return;
    if (!isLoggedIn) return;
    setIsConnecting(true);

    try {
      // the server accepts through the request's notification (utils/connectionRequests.js)
      const res = await acceptRequestFrom(axios, API_URL, config, post.author._id);
      if (!res.ok && res.reason === "not_pending") {
        Alert.alert("Request", "This request isn't waiting any more. It may have been answered already.");
        return;
      }
      if (!res.ok) throw res.error;
      {
        setConnectionStatus('connected');
        soundSuccess();
        if (setUser && user) {
          setUser({
            ...user,
            receivedRequests: (user.receivedRequests || []).filter(id => id !== post.author._id),
            connections: [...(user.connections || []), post.author._id],
          });
        }
        Alert.alert("Success", "Connected!");
      }
    } catch (err) {
      soundError();
      Alert.alert("Error", plainError(err, "Could not accept request."));
    } finally {
      setIsConnecting(false);
    }
  };

  // ============ RENDER COMMENT ============
  const renderComment = ({ item }) => {
    const isCollapsed = collapsedThreads[item._id] === true;
    const replies = item.replies || [];
    const hasReplies = replies.length > 0;
    const visibleReplies = isCollapsed ? [] : replies;
    const isMyComment = item.user?._id?.toString() === uid;

    return (
      <View style={styles.threadContainer}>
        <View style={styles.parentRow}>
          <TouchableOpacity onPress={() => navigateToProfile(item.user?._id)} activeOpacity={0.8}>
            {item.user?.profileImage ? (
              <RemoteImage source={{ uri: item.user.profileImage }} style={styles.avatarLg} size="avatar" />
            ) : (
              <LinearGradient colors={[T.yellow, T.yellow]} style={styles.avatarLgPlaceholder}>
                <Text style={styles.avatarLgText}>
                  {item.user?.name?.charAt(0)?.toUpperCase() || 'U'}
                </Text>
              </LinearGradient>
            )}
          </TouchableOpacity>

          <View style={styles.parentContent}>
            <View style={styles.bubbleLg}>
              <Text style={styles.authorNameLg}>{item.user?.name || "User"}</Text>
              <Text style={styles.commentText}>{item.text}</Text>
            </View>

            <View style={styles.metaRowLg}>
              <Text style={styles.metaText}>{formatPostTime(item.createdAt)}</Text>
              {isLoggedIn && (
                <>
                  <Text style={styles.metaDot}>·</Text>
                  <TouchableOpacity onPress={() => onReplyPress(item, item._id)}>
                    <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.replyBtn}>reply</Text>
                  </TouchableOpacity>
                </>
              )}
              {isLoggedIn && !isMyComment && item._id && (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="report comment" hitSlop={8}
                  onPress={() => { Keyboard.dismiss(); setReportedComment(item._id); }}>
                  <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.replyBtn}>report</Text>
                </TouchableOpacity>
              )}
              {isMyComment && (
                <>
                  <Text style={styles.metaDot}>·</Text>
                  <TouchableOpacity onPress={() => handleDeleteComment(item._id)}>
                    <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.replyBtn, styles.deleteBtnText]}>delete</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </View>
        </View>

        {hasReplies && (
          <View style={styles.treeWrapper}>
            <View style={styles.verticalLine} />

            <TouchableOpacity
              style={styles.viewRepliesBtn}
              onPress={() => toggleThread(item._id)}
              activeOpacity={0.7}
            >
              <Ionicons
                name={isCollapsed ? "chevron-down" : "chevron-up"}
                size={14}
                color={T.ink}
              />
              <Text style={styles.viewRepliesText}>
                {isCollapsed
                  ? `View ${replies.length} ${replies.length === 1 ? 'reply' : 'replies'}`
                  : `Hide ${replies.length} ${replies.length === 1 ? 'reply' : 'replies'}`}
              </Text>
            </TouchableOpacity>

            {visibleReplies.map((reply, index) => {
              const replyAuthorName = reply.user?.name || "User";
              const mentionMatch = reply.text?.match(/^@(\S+)\s/);
              const mention = mentionMatch ? mentionMatch[1] : null;
              const displayText = mention
                ? reply.text.replace(/^@\S+\s/, '')
                : reply.text;
              const isLast = index === visibleReplies.length - 1;
              const isMyReply = reply.user?._id?.toString() === uid;

              return (
                <View key={reply._id} style={styles.treeBranch}>
                  <View style={[
                    styles.branchConnector,
                    isLast && styles.branchConnectorLast,
                  ]} />

                  <TouchableOpacity
                    onPress={() => navigateToProfile(reply.user?._id)}
                    activeOpacity={0.8}
                    style={styles.replyAvatarWrap}
                  >
                    {reply.user?.profileImage ? (
                      <RemoteImage source={{ uri: reply.user.profileImage }} style={styles.avatarSm} size="avatar" />
                    ) : (
                      <LinearGradient colors={[T.yellow, T.yellow]} style={styles.avatarSmPlaceholder}>
                        <Text style={styles.avatarSmText}>
                          {replyAuthorName.charAt(0).toUpperCase()}
                        </Text>
                      </LinearGradient>
                    )}
                  </TouchableOpacity>

                  <View style={styles.replyContent}>
                    <View style={styles.bubbleSm}>
                      <Text style={styles.authorNameSm}>{replyAuthorName}</Text>
                      <Text style={styles.replyTextContent}>
                        {mention && (
                          <Text style={styles.mentionText}>@{mention} </Text>
                        )}
                        {displayText}
                      </Text>
                    </View>

                    <View style={styles.metaRowSm}>
                      <Text style={styles.metaTextSm}>{formatPostTime(reply.createdAt)}</Text>
                      {isLoggedIn && (
                        <>
                          <Text style={styles.metaDot}>·</Text>
                          <TouchableOpacity onPress={() => onReplyPress(reply, item._id)}>
                            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.replyBtnSm}>reply</Text>
                          </TouchableOpacity>
                        </>
                      )}
                      {isLoggedIn && !isMyReply && reply._id && (
                        <TouchableOpacity accessibilityRole="button" accessibilityLabel="report reply" hitSlop={8}
                          onPress={() => { Keyboard.dismiss(); setReportedComment(reply._id); }}>
                          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.replyBtnSm}>report</Text>
                        </TouchableOpacity>
                      )}
                      {isMyReply && (
                        <>
                          <Text style={styles.metaDot}>·</Text>
                          <TouchableOpacity onPress={() => handleDeleteComment(reply._id)}>
                            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.replyBtnSm, styles.deleteBtnText]}>delete</Text>
                          </TouchableOpacity>
                        </>
                      )}
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>
    );
  };

  if (isBlocked) return null;

  // ============ MAIN RENDER ============
  return (
    <Animated.View style={[styles.card, { opacity: cardFade }]}>
      {/* Header */}
      <View style={styles.headerRow}>
        <TouchableOpacity
          style={styles.userInfo}
          onPress={() => navigateToProfile(post.author?._id)}
          activeOpacity={0.7}
        >
          <View style={styles.avatarContainer}>
            {post.author?.profileImage ? (
              <RemoteImage source={{ uri: post.author.profileImage }} style={styles.avatarImg} size="avatar" />
            ) : (
              <LinearGradient colors={[T.ink, T.ink]} style={styles.avatarPlaceholder}>
                <Text style={styles.avatarText}>{post.author?.name?.charAt(0)?.toUpperCase()}</Text>
              </LinearGradient>
            )}
            {isLoggedIn && !isOwnPost && connectionStatus === 'received' && (
              <TouchableOpacity
                style={[styles.plusBadge, styles.acceptBadge]}
                onPress={handleAcceptRequest}
                disabled={isConnecting}
              >
                <LinearGradient colors={[T.success, T.success]} style={styles.plusBadgeGradient}>
                  {isConnecting ? <ActivityIndicator size={10} color={T.white} /> : <Ionicons name="checkmark" size={14} color={T.white} />}
                </LinearGradient>
              </TouchableOpacity>
            )}
            {showConnectButton && (
              <TouchableOpacity style={styles.plusBadge} onPress={handleConnect} disabled={isConnecting}>
                <LinearGradient colors={[T.yellow, T.yellow]} style={styles.plusBadgeGradient}>
                  {isConnecting ? <ActivityIndicator size={10} color={T.white} /> : <Ionicons name="add" size={14} color={T.white} />}
                </LinearGradient>
              </TouchableOpacity>
            )}
          </View>
          <View style={styles.userMeta}>
            <View style={styles.userNameRow}>
              <Text style={styles.userName}>{post.author?.name || "TDC User"}</Text>
              {post.author?.topBadge && (
                <BadgePip mood={post.author.topBadge.mood || 'sorted'} />
              )}
              {statusDisplay && (
                <View style={[styles.statusBadge, { backgroundColor: statusDisplay.color + '20' }]}>
                  <Text style={[styles.statusText, { color: statusDisplay.color }]}>
                    {statusDisplay.text}
                  </Text>
                </View>
              )}
            </View>
            <Text style={styles.subText}>
              {post.author?.university?.name || "TDC"} • {formatPostTime(post.createdAt)}
            </Text>
          </View>
        </TouchableOpacity>
        {isLoggedIn && (
          <TouchableOpacity
            onPress={() => { soundTap(); setShowMenu(true); }}
            style={styles.menuBtn}
           accessibilityRole="button" accessibilityLabel="post options" hitSlop={8}>
            <Ionicons name="ellipsis-vertical" size={20} color={T.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      {/* Content */}
      <View style={styles.contentContainer}>
        {post.content && (
          <TouchableOpacity onPress={() => setIsExpanded(!isExpanded)} activeOpacity={0.9}>
            <Text
              style={styles.postText}
              numberOfLines={isExpanded ? undefined : 10}
              onTextLayout={(e) => {
                if (e.nativeEvent.lines.length > 10) setTextLines(e.nativeEvent.lines.length);
              }}
            >
              {post.content}
            </Text>
            {textLines > 10 && (
              <Text style={styles.showMoreText}>{isExpanded ? "Show less" : "Show more"}</Text>
            )}
          </TouchableOpacity>
        )}
        {post.image && (
          <View style={styles.imageContainer}>
            {!imageLoaded && (
              <View style={styles.imageLoading}>
                <ActivityIndicator color={T.yellow} />
              </View>
            )}
            <RemoteImage
              source={{ uri: post.image }}
              style={styles.postImage}
              resizeMode="cover"
              onLoad={() => setImageLoaded(true)}
              size="banner"
            />
          </View>
        )}
      </View>

      {/* Action Bar */}
      <View style={styles.actionBar}>
        <View style={styles.leftActions}>
          <TouchableOpacity
            style={[styles.actionBtn, isLiked && styles.actionBtnActive]}
            onPress={handleLike}
            activeOpacity={0.7}
          hitSlop={{ top: 5, bottom: 5 }}>
            <Animated.View style={{ transform: [{ scale: likeScale }] }}>
              <Ionicons
                name={isLiked ? "heart" : "heart-outline"}
                size={20}
                color={isLiked ? T.yellow : T.ink}
              />
            </Animated.View>
            <Text style={[styles.actionCount, isLiked && styles.actionCountActive]}>
              {likeCount}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.actionBtn} onPress={openComments} activeOpacity={0.7} hitSlop={{ top: 5, bottom: 5 }}>
            <Ionicons name="chatbubble-outline" size={20} color={T.textMuted} />
            <Text style={styles.actionCount}>{totalCommentsCount}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.actionBtn} onPress={handleShare} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="share post" hitSlop={8}>
            <Ionicons name="share-social-outline" size={20} color={T.textMuted} />
          </TouchableOpacity>
        </View>
        {isLoggedIn && (
          <Animated.View style={{ transform: [{ scale: saveScale }] }}>
            <TouchableOpacity
              onPress={handleSave}
              activeOpacity={0.7}
              style={[styles.saveBtn, isSaved && styles.saveBtnActive]}
             accessibilityRole="button" accessibilityLabel={isSaved ? "unsave post" : "save post"} hitSlop={8}>
              <Ionicons
                name={isSaved ? "bookmark" : "bookmark-outline"}
                size={20}
                color={isSaved ? T.yellow : T.textMuted}
              />
            </TouchableOpacity>
          </Animated.View>
        )}
      </View>

      {/* ============ COMMENTS MODAL ============ */}
      <Modal
        visible={showComments}
        animationType="none"
        transparent
        onRequestClose={reportedComment ? () => {} : closeComments}
        statusBarTranslucent
      >
        {reportedComment ? <SafetyReport inline target={{ targetType: "Comment", targetId: reportedComment, parentId: post._id }}
          onClose={() => setReportedComment(null)} /> : <View style={styles.modalOverlay}>
          <TouchableWithoutFeedback onPress={closeComments}>
            <View style={styles.modalBackdrop} />
          </TouchableWithoutFeedback>

          <Animated.View
            style={[
              styles.commentSheet,
              {
                height: height * 0.85,
                transform: [{ translateY: commentSlide }],
                paddingBottom: keyboardHeight > 0 ? keyboardHeight : insets.bottom,
              },
            ]}
          >
            <View style={styles.dragHandle} />
            <View style={styles.modalHeader}>
              <View style={styles.modalHeaderLeft}>
                <Ionicons name="chatbubbles" size={20} color={T.yellow} />
                <Text style={styles.modalTitle}>comments</Text>
                <View style={styles.commentCountBadge}>
                  <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.commentCountBadgeText}>{totalCommentsCount}</Text>
                </View>
              </View>
              <TouchableOpacity onPress={closeComments} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel="close comments" hitSlop={8}>
                <Ionicons name="close" size={22} color={T.ink} />
              </TouchableOpacity>
            </View>

            <FlatList
              ref={flatListRef}
              data={organizedComments}
              keyExtractor={(item) => item._id?.toString() || Math.random().toString()}
              renderItem={renderComment}
              keyboardDismissMode="interactive"
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.commentListContent}
              ListEmptyComponent={
                <View style={styles.emptyComments}>
                  <View style={styles.emptyIconCircle}>
                    <Ionicons name="chatbubble-outline" size={40} color={T.textFaint} />
                  </View>
                  <Text style={styles.emptyText}>no comments yet</Text>
                  <Text style={styles.emptySubtext}>be the first to comment!</Text>
                </View>
              }
            />

            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
              keyboardVerticalOffset={0}
            >
              <View style={styles.inputWrapper}>
                {replyTo && (
                  <View style={styles.replyNotifier}>
                    <View style={styles.replyNotifierLeft}>
                      <Ionicons name="return-down-forward" size={14} color={T.yellow} />
                      <Text style={styles.replyNotifierText}>
                        replying to <Text style={styles.replyNotifierName}>{replyTo.userName}</Text>
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => {
                        soundTap();
                        setReplyTo(null);
                        setCommentText("");
                        setSelectedMentions([]);
                      }}
                     accessibilityRole="button" accessibilityLabel="cancel reply" hitSlop={8}>
                      <Ionicons name="close-circle" size={18} color={T.textFaint} />
                    </TouchableOpacity>
                  </View>
                )}

                {showMentionSuggestions && mentionResults.length > 0 && (
                  <View style={styles.mentionSuggestions}>
                    <FlatList
                      data={mentionResults}
                      keyExtractor={(u) => u._id}
                      keyboardShouldPersistTaps="always"
                      renderItem={({ item }) => (
                        <TouchableOpacity
                          style={styles.mentionItem}
                          onPress={() => handleMentionSelect(item)}
                          activeOpacity={0.7}
                        >
                          {item.profileImage ? (
                            <RemoteImage source={{ uri: item.profileImage }} style={styles.mentionAvatar} size="avatar" />
                          ) : (
                            <LinearGradient colors={[T.yellow, T.yellow]} style={styles.mentionAvatarPlaceholder}>
                              <Text style={styles.mentionAvatarText}>
                                {item.name?.charAt(0)?.toUpperCase()}
                              </Text>
                            </LinearGradient>
                          )}
                          <View style={{ flex: 1 }}>
                            <Text style={styles.mentionName}>{item.name}</Text>
                            {item.username && (
                              <Text style={styles.mentionUsername}>@{item.username}</Text>
                            )}
                          </View>
                          <Ionicons name="at" size={18} color={T.ink} />
                        </TouchableOpacity>
                      )}
                    />
                  </View>
                )}

                <View style={styles.inputArea}>
                  <TextInput
                    ref={inputRef}
                    style={styles.commentInput}
                    placeholder={isLoggedIn ? "Write a comment... Use @ to mention" : "Sign in to comment"}
                    placeholderTextColor={T.textFaint}
                    value={commentText}
                    onChangeText={handleCommentTextChange}
                    multiline
                    maxLength={500}
                    editable={isLoggedIn}
                  />
                  {isLoggedIn && (
                    <TouchableOpacity
                      onPress={handleComment}
                      disabled={isSubmitting || !commentText.trim()}
                      style={[styles.postBtn, !commentText.trim() && styles.postBtnDisabled]}
                    >
                      <LinearGradient
                        colors={commentText.trim() ? [T.yellow, T.yellow] : [T.sand, T.sand]}
                        style={styles.postBtnGradient}
                      >
                        {isSubmitting ? (
                          <ActivityIndicator size="small" color={T.white} />
                        ) : (
                          <Ionicons name="send" size={16} color={T.white} />
                        )}
                      </LinearGradient>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            </KeyboardAvoidingView>
          </Animated.View>
        </View>
        }
      </Modal>

      {/* ============ MENU MODAL ============ */}
      <Modal visible={showMenu} transparent animationType="fade" onRequestClose={() => setShowMenu(false)}>
        <TouchableWithoutFeedback onPress={() => setShowMenu(false)}>
          <View style={styles.modalOverlay}>
            <Animated.View style={[styles.menuBox, { transform: [{ translateY: menuSlide }] }]}>
              <View style={styles.menuHeader}>
                <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.menuHeaderText}>post options</Text>
              </View>

              <TouchableOpacity style={styles.menuItem} onPress={handleSave}>
                <View style={styles.menuIconCircle}>
                  <Ionicons
                    name={isSaved ? "bookmark" : "bookmark-outline"}
                    size={20}
                    color={T.ink}
                  />
                </View>
                <Text style={styles.menuText}>{isSaved ? "Remove from Saved" : "Save Post"}</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.menuItem} onPress={handleShare}>
                <View style={styles.menuIconCircle}>
                  <Ionicons name="share-social-outline" size={20} color={T.ink} />
                </View>
                <Text style={styles.menuText}>share post</Text>
              </TouchableOpacity>

              {!isOwnPost && (
                <TouchableOpacity style={styles.menuItem} onPress={handleReportPost}>
                  <View style={[styles.menuIconCircle, styles.menuReportCircle]}>
                    <Ionicons name="flag-outline" size={20} color={T.danger} />
                  </View>
                  <Text style={[styles.menuText, styles.menuBlockText]}>report post</Text>
                </TouchableOpacity>
              )}

              {!isOwnPost && (
                <TouchableOpacity style={styles.menuItem} onPress={handleBlockUser}>
                  <View style={[styles.menuIconCircle, styles.menuBlockCircle]}>
                    <Ionicons name="ban-outline" size={20} color={T.danger} />
                  </View>
                  <Text style={[styles.menuText, styles.menuBlockText]}>block user</Text>
                </TouchableOpacity>
              )}

              <View style={styles.menuDivider} />

              <TouchableOpacity
                style={styles.menuItem}
                onPress={() => { soundTap(); setShowMenu(false); }}
              >
                <View style={[styles.menuIconCircle, styles.menuCancelCircle]}>
                  <Ionicons name="close-outline" size={20} color={T.textFaint} />
                </View>
                <Text style={[styles.menuText, styles.menuCancelText]}>cancel</Text>
              </TouchableOpacity>
            </Animated.View>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      <ReportModal
        visible={showReportModal}
        onClose={() => setShowReportModal(false)}
        contentType="Post"
        contentId={post._id}
        reportedUserId={post.author?._id}
        onSuccess={() => {
          Alert.alert("Report Submitted", "Thank you for your report.");
          if (onReport) onReport(post._id);
        }}
      />
    </Animated.View>
  );
}

// ============ STYLES ============
const styles = StyleSheet.create({
  card: {
    backgroundColor: T.card,
    marginHorizontal: 16,
    marginTop: 10,
    paddingVertical: 14,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: T.line,
  },
  skeletonCard: {
    backgroundColor: T.card,
    marginBottom: 10,
    paddingVertical: 16,
    borderRadius: 16,
    marginHorizontal: 12,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: T.line,
  },
  skeletonHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  skeletonAvatar: { width: 44, height: 44, borderRadius: 14, backgroundColor: T.sand },
  skeletonHeaderText: { marginLeft: 12, flex: 1 },
  skeletonLine: { backgroundColor: T.sand, borderRadius: 4 },
  skeletonFooter: { flexDirection: 'row', marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: T.line, gap: 24 },
  skeletonAction: { width: 60, height: 20, backgroundColor: T.sand, borderRadius: 10 },

  headerRow: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 16, alignItems: "center" },
  userInfo: { flexDirection: "row", alignItems: "center", flex: 1 },
  avatarContainer: { position: "relative" },
  avatarImg: { width: 38, height: 38, borderRadius: 19 },
  avatarPlaceholder: { width: 38, height: 38, borderRadius: 19, justifyContent: "center", alignItems: "center" },
  avatarText: { color: T.white, fontFamily: F.heading, fontSize: 18 },
  plusBadge: { position: "absolute", bottom: -3, right: -3, borderRadius: 9, overflow: 'hidden', borderWidth: 2, borderColor: T.white },
  acceptBadge: { bottom: -3, right: -3 },
  plusBadgeGradient: { width: 20, height: 20, borderRadius: 9, justifyContent: 'center', alignItems: 'center' },
  userMeta: { marginLeft: 12, flex: 1 },
  userNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  userName: { fontFamily: F.bodyBold, fontSize: 15, color: T.ink },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  statusText: { fontSize: 10, fontFamily: F.bodySemi },
  subText: { fontSize: 11, color: T.textFaint, marginTop: 2, fontFamily: F.bodyMedium },
  menuBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'transparent', justifyContent: 'center', alignItems: 'center', marginLeft: 4 },

  contentContainer: { paddingHorizontal: 16, marginTop: 10 },
  postText: { fontSize: 15, color: T.ink, lineHeight: 22, fontFamily: F.body },
  showMoreText: { fontSize: 14, color: T.yellow, fontFamily: F.bodyBold, marginTop: 4, paddingVertical: 4 },
  imageContainer: { marginTop: 12, borderRadius: 14, overflow: 'hidden', backgroundColor: T.sand, position: 'relative' },
  imageLoading: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', alignItems: 'center', zIndex: 1 },
  postImage: { width: "100%", height: 280, borderRadius: 14 },

  actionBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, marginTop: 12 },
  leftActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  actionBtn: { flexDirection: "row", alignItems: "center", height: 34, paddingHorizontal: 12, borderRadius: 17, borderWidth: 1, borderColor: T.line, gap: 6 },
  actionBtnActive: { backgroundColor: T.yellowSoft, borderColor: T.yellow },
  actionCount: { fontSize: 13, color: T.ink, fontFamily: F.bodyBold },
  actionCountActive: { color: T.yellow },
  saveBtn: { padding: 6, borderRadius: 20 },
  saveBtnActive: { backgroundColor: T.yellowSoft },

  modalOverlay: { flex: 1, backgroundColor: T.overlay, justifyContent: "flex-end" },
  modalBackdrop: { ...StyleSheet.absoluteFillObject },

  commentSheet: {
    backgroundColor: T.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  dragHandle: { width: 40, height: 4, backgroundColor: T.handle, borderRadius: 2, alignSelf: 'center', marginTop: 12, marginBottom: 8 },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: T.line,
    alignItems: "center",
  },
  modalHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  modalTitle: { fontSize: 18, fontFamily: F.headingBold, color: T.ink },
  commentCountBadge: { backgroundColor: T.sand, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  commentCountBadgeText: { fontSize: 12, fontFamily: F.bodySemi, color: T.textMuted },
  closeBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: T.card, borderWidth: 1, borderColor: T.line, justifyContent: 'center', alignItems: 'center' },
  commentListContent: { padding: 16, paddingBottom: 20, flexGrow: 1 },

  threadContainer: { marginBottom: 20 },

  parentRow: { flexDirection: "row", alignItems: "flex-start" },
  avatarLg: { width: 38, height: 38, borderRadius: 19 },
  avatarLgPlaceholder: { width: 38, height: 38, borderRadius: 19, justifyContent: "center", alignItems: "center" },
  avatarLgText: { fontFamily: F.bodyBold, color: T.ink, fontSize: 14 },
  parentContent: { flex: 1, marginLeft: 10 },
  bubbleLg: {
    backgroundColor: T.sand,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
    borderTopLeftRadius: 4,
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  authorNameLg: { fontFamily: F.bodyBold, fontSize: 13, marginBottom: 3, color: T.ink },
  commentText: { fontSize: 14, fontFamily: F.body, color: T.ink, lineHeight: 20 },
  metaRowLg: { flexDirection: 'row', marginTop: 5, marginLeft: 14, alignItems: 'center' },
  metaText: { fontSize: 11, color: T.textMuted, fontFamily: F.bodyMedium },
  metaDot: { fontSize: 11, fontFamily: F.body, color: T.textMuted, marginHorizontal: 6 },
  replyBtn: { fontSize: 12, color: T.ink, fontFamily: F.bodyBold },
  deleteBtnText: { color: T.danger },

  treeWrapper: {
    marginTop: 4,
    marginLeft: 18,
    paddingLeft: 20,
    position: 'relative',
  },
  verticalLine: {
    position: 'absolute',
    left: 0,
    top: -8,
    bottom: 18,
    width: 2,
    backgroundColor: T.handle,
    borderRadius: 1,
  },
  viewRepliesBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: T.sand,
    alignSelf: 'flex-start',
    marginBottom: 12,
    marginLeft: -4,
  },
  viewRepliesText: { fontSize: 12, color: T.ink, fontFamily: F.bodyBold },

  treeBranch: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12, position: 'relative' },
  branchConnector: {
    position: 'absolute',
    left: -20,
    top: 0,
    width: 18,
    height: 15,
    borderLeftWidth: 2,
    borderBottomWidth: 2,
    borderColor: T.line,
    borderBottomLeftRadius: 10,
  },
  branchConnectorLast: {},

  replyAvatarWrap: { marginRight: 8 },
  avatarSm: { width: 30, height: 30, borderRadius: 15 },
  avatarSmPlaceholder: { width: 30, height: 30, borderRadius: 15, justifyContent: "center", alignItems: "center" },
  avatarSmText: { fontFamily: F.bodyBold, color: T.ink, fontSize: 12 },
  replyContent: { flex: 1 },
  bubbleSm: {
    backgroundColor: T.sand,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    borderTopLeftRadius: 4,
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  authorNameSm: { fontFamily: F.bodyBold, fontSize: 12, marginBottom: 2, color: T.ink },
  replyTextContent: { fontSize: 13, fontFamily: F.body, color: T.ink, lineHeight: 18 },
  mentionText: { color: T.ink, fontFamily: F.bodySemi },
  metaRowSm: { flexDirection: 'row', marginTop: 4, marginLeft: 12, alignItems: 'center' },
  metaTextSm: { fontSize: 10, color: T.textMuted, fontFamily: F.bodyMedium },
  replyBtnSm: { fontSize: 11, color: T.ink, fontFamily: F.bodyBold },

  emptyComments: { alignItems: 'center', paddingVertical: 60, flex: 1, justifyContent: 'center' },
  emptyIconCircle: { width: 70, height: 70, borderRadius: 20, backgroundColor: T.sand, justifyContent: 'center', alignItems: 'center', marginBottom: 12 },
  emptyText: { fontSize: 16, fontFamily: F.bodyBold, color: T.textFaint, marginTop: 4 },
  emptySubtext: { fontSize: 13, fontFamily: F.body, color: T.textMuted, marginTop: 2 },

  inputWrapper: { borderTopWidth: 1, borderTopColor: T.line, backgroundColor: T.card, marginBottom: 20 },
  replyNotifier: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: T.yellowSoft,
    borderBottomWidth: 1,
    borderBottomColor: T.line,
  },
  replyNotifierLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  replyNotifierText: { fontSize: 12, fontFamily: F.body, color: T.textMuted },
  replyNotifierName: { fontFamily: F.bodyBold, color: T.yellow },
  inputArea: { flexDirection: "row", paddingHorizontal: 12, paddingVertical: 10, alignItems: "flex-end", gap: 8 },
  commentInput: {
    flex: 1,
    backgroundColor: T.paper,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 14, fontFamily: F.body,
    color: T.ink,
    maxHeight: 100,
    minHeight: 40,
  },
  postBtn: { borderRadius: 20, overflow: 'hidden' },
  postBtnGradient: { width: 38, height: 38, justifyContent: 'center', alignItems: 'center', borderRadius: 19 },
  postBtnDisabled: { opacity: 0.5 },

  mentionSuggestions: {
    backgroundColor: T.card,
    borderTopWidth: 1,
    borderTopColor: T.line,
    maxHeight: 200,
  },
  mentionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: T.line,
  },
  mentionAvatar: { width: 32, height: 32, borderRadius: 16 },
  mentionAvatarPlaceholder: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  mentionAvatarText: { color: T.ink, fontFamily: F.bodyBold, fontSize: 13 },
  mentionName: { fontSize: 14, fontFamily: F.bodySemi, color: T.ink },
  mentionUsername: { fontSize: 12, fontFamily: F.body, color: T.textFaint, marginTop: 1 },

  menuBox: {
    backgroundColor: T.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: Platform.OS === 'ios' ? 34 : 20,
    shadowColor: T.ink,
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  menuHeader: { borderBottomWidth: 1, borderBottomColor: T.line, paddingBottom: 12, marginBottom: 4 },
  menuHeaderText: { fontSize: 13, color: T.textFaint, fontFamily: F.bodySemi, textAlign: 'center', letterSpacing: 0.5 },
  menuItem: { flexDirection: "row", alignItems: "center", paddingVertical: 14, paddingHorizontal: 4 },
  menuIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: T.sand,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  menuBlockCircle: { backgroundColor: T.dangerBg },
  menuReportCircle: { backgroundColor: T.dangerBg },
  menuCancelCircle: { backgroundColor: T.sand },
  menuText: { fontSize: 15, color: T.ink, fontFamily: F.bodyMedium, flex: 1 },
  menuBlockText: { color: T.danger },
  menuCancelText: { color: T.textFaint, fontFamily: F.body },
  menuDivider: { height: 1, backgroundColor: T.sand, marginVertical: 4 },
});

// Memoised: a feed render no longer re-renders every visible post (same post object → skipped)
export default React.memo(PostCard);
