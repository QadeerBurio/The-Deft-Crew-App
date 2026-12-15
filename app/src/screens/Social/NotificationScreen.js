// app/src/screens/Social/NotificationScreen.js
// Social notifications: likes, comments, replies, mentions, follows, connection requests, replies on
// confessions you follow, community warnings (chat messages have their own screen and badge). Same design as the
// bell modal and SkillShare (components/notifications/NotifUI). SkillShare offer/match notifications live on their own screen, and deals,
// jobs, loyalty and other app notifications in the main notification centre; none of them show here.
// fix/social-notifications: the server filters (?category=social), pages of 30 (more load at the end of the list),
// the unread number, "mark all read" and "clear all" are social-only (notifications/socialNotifications.js).
//
// - Opens instantly from the last loaded list, refreshes in the background
// - Light polling (20s) only while this screen is open

import LoadingRing from "../../ui/LoadingRing";
import React, { useState, useEffect, useContext, useRef, useCallback, useMemo } from 'react';
import { View, FlatList, StatusBar, Alert, AppState, RefreshControl, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import axios from 'axios';
import { color as T } from '../../theme/tokens';
import { AuthContext } from '../../context/AuthContext';
import {
  N,
  timeAgo,
  withSections,
  NotifHeader,
  NotifFilters,
  NotifSection,
  NotifRow,
  NotifRequestActions,
  NotifSkeleton,
  NotifEmpty,
} from '../../components/notifications/NotifUI';
import { plainError } from "../../utils/plainError";
import { SERVER_ORIGIN } from "../../config/server";
import * as Social from "../../notifications/socialNotifications";

const API_URL = `${SERVER_ORIGIN}/api/social`;
const POLL_MS = 20000;

const cache = { userId: null, list: null, hasMore: false };

const objectId = (v) => {
  if (!v) return null;
  const s = typeof v === 'object' ? String(v._id || v) : String(v);
  return /^[0-9a-fA-F]{24}$/.test(s) ? s : null;
};
const postIdOf = (n) =>
  [n.postId, n.post, n.relatedId, n.targetId, n.metadata?.postId].map(objectId).find(Boolean) || null;

const ACTION = {
  like: ['liked your post', 'heart', 'gold'],
  comment: ['commented on your post', 'chatbubble', 'dark'],
  reply: ['replied to your comment', 'return-down-forward', 'dark'],
  mention: ['mentioned you', 'at', 'blue'],
  tag: ['tagged you', 'pricetag', 'blue'],
  message: ['sent you a message', 'paper-plane', 'dark'],
  follow: ['started following you', 'person-add', 'gold'],
  request: ['wants to connect', 'person-add', 'gold'],
  connection_accepted: ['accepted your request', 'checkmark', 'ok'],
  request_declined: ['declined your request', 'close', 'danger'],
  confession_reply: ['new reply on a confession you follow', 'chatbubbles', 'dark'],
  alert: ['a note about the community rules', 'warning', 'danger'],
};
// who a row is from, when it isn't a person (anonymous confessions, tdc's own notes)
const nameOf = (n) => {
  if (n.type === 'confession_reply') return 'confessions';
  if (n.type === 'alert') return 'tdc';
  if (Social.confessionIdOf(n)) return 'someone';
  return n.sender?.name || 'Someone';
};

// "likes & comments": activity on your posts and on confessions you follow
const ACTIVITY = ['like', 'comment', 'reply', 'confession_reply'];

const FILTERS = [
  { key: 'all', label: 'all' },
  { key: 'unread', label: 'unread' },
  { key: 'requests', label: 'requests' },
  { key: 'activity', label: 'likes & comments' },
  { key: 'mentions', label: 'mentions' },
];

export default function NotificationScreen({ navigation }) {
  const { token, user: currentUser, setUser } = useContext(AuthContext);
  const myId = currentUser?._id?.toString();
  const cached = cache.userId === myId ? cache.list : null;

  const [notifications, setNotifications] = useState(cached || []);
  const [loading, setLoading] = useState(!cached);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState('all');
  const [busy, setBusy] = useState({});
  const [hasMore, setHasMore] = useState(cached ? cache.hasMore : false);
  const [loadingMore, setLoadingMore] = useState(false);
  // the social unread number from the server (counts pages not loaded yet); null until known
  const [serverUnread, setServerUnread] = useState(null);

  const config = useMemo(() => ({ headers: { Authorization: `Bearer ${token}` } }), [token]);
  const pollRef = useRef(null);
  const focusedRef = useRef(false);
  const fetchingRef = useRef(false);
  const moreRef = useRef(false);

  const save = useCallback((updater) => {
    setNotifications((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      cache.userId = myId;
      cache.list = next;
      return next;
    });
  }, [myId]);
  const saveHasMore = useCallback((v) => {
    cache.hasMore = v;
    setHasMore(v);
  }, []);

  const shape = useCallback((raw) =>
    (Array.isArray(raw) ? raw : [])
      .filter(Social.isSocial)
      .map((n) => ({
        ...n,
        isUnread:
          typeof n.isUnread === 'boolean'
            ? n.isUnread
            : Array.isArray(n.readBy) && myId
            ? !n.readBy.some((id) => String(id) === myId)
            : true,
        status: n.type === 'request' ? n.status || 'pending' : n.status,
        isProcessed: n.isProcessed || false,
      })), [myId]);

  // the first page (on open, pull to refresh and each poll); pages already scrolled to are kept below it
  const fetchNotifications = useCallback(async () => {
    if (!token || fetchingRef.current) return;
    fetchingRef.current = true;
    try {
      const [res, unread] = await Promise.all([
        axios.get(Social.listUrl(API_URL), config),
        Social.fetchSocialUnread(axios, API_URL, config),
      ]);
      const raw = Array.isArray(res.data) ? res.data : [];
      const page = shape(raw);
      save((prev) => Social.mergeFirstPage(prev, page));
      // a full first page: there may be older ones (at worst one empty request at the end of the list)
      saveHasMore(raw.length >= Social.PAGE);
      setServerUnread(unread);
    } catch (err) {
      if (err.response?.status === 401) save([]);
    } finally {
      fetchingRef.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, [token, config, save, saveHasMore, shape]);

  // the next page, after the last item shown
  const loadMore = useCallback(async () => {
    if (!token || !hasMore || moreRef.current || fetchingRef.current) return;
    const before = Social.cursorOf(notifications[notifications.length - 1]);
    if (!before) return;
    moreRef.current = true;
    setLoadingMore(true);
    try {
      const res = await axios.get(Social.listUrl(API_URL, before), config);
      const raw = Array.isArray(res.data) ? res.data : [];
      const page = shape(raw);
      save((prev) => {
        const seen = new Set(prev.map((n) => String(n._id)));
        return [...prev, ...page.filter((n) => !seen.has(String(n._id)))];
      });
      saveHasMore(raw.length >= Social.PAGE);
    } catch {
      // try again at the next scroll to the end
    } finally {
      moreRef.current = false;
      setLoadingMore(false);
    }
  }, [token, hasMore, notifications, config, save, saveHasMore, shape]);

  // load on focus + light polling while focused
  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      fetchNotifications();
      pollRef.current = setInterval(() => {
        if (AppState.currentState === 'active') fetchNotifications();
      }, POLL_MS);
      return () => {
        focusedRef.current = false;
        clearInterval(pollRef.current);
      };
    }, [fetchNotifications])
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && focusedRef.current) fetchNotifications();
    });
    return () => sub.remove();
  }, [fetchNotifications]);

  // ── actions ──
  const markRead = (item) => {
    if (!item.isUnread) return;
    save((prev) => prev.map((n) => (n._id === item._id ? { ...n, isUnread: false } : n)));
    setServerUnread((u) => (u == null ? u : Math.max(0, u - 1)));
    axios.put(`${API_URL}/notifications/read/${item._id}`, {}, config).catch(() => {});
  };

  // social ones only (the server's category); SkillShare and the main centre's notifications stay unread
  const markAllRead = () => {
    save((prev) => prev.map((n) => ({ ...n, isUnread: false })));
    setServerUnread(0);
    axios.put(Social.readAllUrl(API_URL), {}, config).catch(() => {});
  };

  const clearAll = () => {
    Alert.alert('Clear all notifications?', 'Pending connection requests stay until you answer them.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear all',
        style: 'destructive',
        onPress: async () => {
          save((prev) => prev.filter((n) => n.type === 'request' && n.status === 'pending' && !n.isProcessed));
          saveHasMore(false);
          try {
            await axios.delete(Social.clearAllUrl(API_URL), config);
            fetchNotifications();
          } catch {
            Alert.alert('Error', 'Could not clear notifications.');
            fetchNotifications();
          }
        },
      },
    ]);
  };

  const deleteOne = (item) => {
    save((prev) => prev.filter((n) => n._id !== item._id));
    axios.delete(`${API_URL}/notifications/${item._id}`, config).catch(() => {});
  };

  const open = (item) => {
    markRead(item);
    const senderId = item.sender?._id;
    try {
      // a confession (a mention in one, or a new reply on one you follow): the confessions tab, that confession
      const confessionId = Social.confessionIdOf(item);
      if (confessionId) {
        navigation.navigate('FeedScreen', { tab: 'Confession', postId: confessionId });
        return;
      }
      switch (item.type) {
        case 'confession_reply':
          navigation.navigate('FeedScreen', { tab: 'Confession' });
          return;
        case 'alert':
          Alert.alert('community rules', item.text || 'please read the community guidelines.');
          return;
        case 'message':
          if (item.conversationId) {
            navigation.navigate('ChatDetailScreen', { conversationId: item.conversationId, recipient: item.sender });
          } else if (senderId) navigation.navigate('UserProfile', { userId: senderId });
          return;
        case 'like':
        case 'comment':
        case 'reply':
        case 'mention':
        case 'tag': {
          const postId = postIdOf(item);
          if (postId) navigation.navigate('PostDetailScreen', { postId, notification: item });
          else if (senderId) navigation.navigate('UserProfile', { userId: senderId });
          else Alert.alert('Not available', 'This post is no longer available.');
          return;
        }
        default:
          if (senderId) navigation.navigate('UserProfile', { userId: senderId });
      }
    } catch (e) {
      Alert.alert('Error', 'Could not open this notification.');
    }
  };

  const respond = async (item, action) => {
    if (busy[item._id]) return;
    setBusy((b) => ({ ...b, [item._id]: true }));
    try {
      const res = await axios.post(`${API_URL}/notifications/respond`, { notificationId: item._id, action }, config);
      if (res.data?.success) {
        const accepted = action === 'accepted';
        save((prev) =>
          prev.map((n) =>
            n._id === item._id
              ? { ...n, status: action, isUnread: false, isProcessed: true, type: accepted ? 'connection_accepted' : 'request_declined' }
              : n
          )
        );
        if (currentUser && setUser) {
          const other = res.data.sender?._id || item.sender?._id;
          setUser({
            ...currentUser,
            connections: accepted ? [...(currentUser.connections || []), other] : currentUser.connections || [],
            receivedRequests: (currentUser.receivedRequests || []).filter((id) => String(id) !== String(other)),
          });
        }
        Alert.alert(
          accepted ? 'Connected' : 'Request declined',
          accepted ? (item.sender?.name ? `You and ${item.sender.name} are now connected.` : 'You are now connected.') : ''
        );
      }
    } catch (err) {
      Alert.alert('Error', plainError(err, "Could not process request."));
      fetchNotifications();
    } finally {
      setBusy((b) => ({ ...b, [item._id]: false }));
    }
  };

  // ── list ──
  const counts = useMemo(() => {
    const c = { unread: 0, requests: 0, activity: 0, mentions: 0 };
    notifications.forEach((n) => {
      if (n.type === 'request' && n.status === 'pending' && !n.isProcessed) c.requests += 1;
      if (!n.isUnread) return;
      c.unread += 1;
      if (ACTIVITY.includes(n.type)) c.activity += 1;
      if (['mention', 'tag'].includes(n.type)) c.mentions += 1;
    });
    return c;
  }, [notifications]);

  const data = useMemo(() => {
    const list = notifications.filter((n) => {
      if (filter === 'unread') return n.isUnread;
      if (filter === 'requests') return ['request', 'connection_accepted', 'request_declined', 'follow'].includes(n.type);
      if (filter === 'activity') return ACTIVITY.includes(n.type);
      if (filter === 'mentions') return ['mention', 'tag'].includes(n.type);
      return true;
    });
    return withSections(list);
  }, [notifications, filter]);

  const renderItem = ({ item }) => {
    if (item._section) return <NotifSection label={item.label} />;
    const [action, icon, tone] = ACTION[item.type] || [item.text || 'sent you a notification', 'notifications', 'dark'];
    const pending = item.type === 'request' && item.status === 'pending' && !item.isProcessed;
    const processed = item.type === 'request' && item.isProcessed && item.status !== 'pending';
    const showsText = ['comment', 'reply', 'mention', 'message', 'alert'].includes(item.type) && item.text;

    let status = null;
    let statusTone = 'ok';
    if (item.type === 'connection_accepted' || (processed && item.status === 'accepted')) status = 'connected';
    if (item.type === 'request_declined' || (processed && item.status === 'declined')) {
      status = 'declined';
      statusTone = 'danger';
    }

    return (
      <NotifRow
        item={{
          name: nameOf(item),
          avatar: item.sender?.profileImage || null,
          title: action,
          preview: showsText ? item.text : null,
          time: timeAgo(item.createdAt),
          unread: item.isUnread,
          icon,
          tone,
          status,
          statusTone,
        }}
        onPress={() => open(item)}
        onDelete={pending ? null : () => deleteOne(item)}
      >
        {pending ? (
          <NotifRequestActions
            busy={!!busy[item._id]}
            onAccept={() => respond(item, 'accepted')}
            onDecline={() => respond(item, 'declined')}
          />
        ) : null}
      </NotifRow>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor={T.paper} />
      <NotifHeader
        unread={serverUnread == null ? counts.unread : Math.max(serverUnread, counts.unread)}
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('HomeTabs'))}
        onMarkAll={notifications.length ? markAllRead : null}
        onClear={notifications.length ? clearAll : null}
      />
      <View>
        <NotifFilters filters={FILTERS} value={filter} onChange={setFilter} counts={counts} />
      </View>

      {loading ? (
        <NotifSkeleton />
      ) : (
        <FlatList
          data={data}
          keyExtractor={(item) => String(item._id)}
          renderItem={renderItem}
          contentContainerStyle={[{ paddingBottom: 30 }, data.length === 0 && { flexGrow: 1 }]}
          showsVerticalScrollIndicator={false}
          initialNumToRender={12}
          windowSize={7}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          ListFooterComponent={loadingMore ? <View style={styles.more}><LoadingRing /></View> : null}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                fetchNotifications();
              }}
              colors={[N.dark]}
              tintColor={N.dark}
            />
          }
          ListEmptyComponent={
            filter === 'all' ? (
              <NotifEmpty sub="likes, comments and connection requests show up here." />
            ) : (
              <NotifEmpty title="nothing here" sub="no notifications in this filter right now." icon="funnel-outline" />
            )
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: T.paper },
  more: { paddingVertical: 16, alignItems: 'center' },
});
