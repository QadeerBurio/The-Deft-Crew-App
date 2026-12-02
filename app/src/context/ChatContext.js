// context/ChatContext.js
import React, { createContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useStableMethods } from '../hooks/useStableMethods';
import NetInfo from '@react-native-community/netinfo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import aiService from '../services/aiService';
import { metaEvents } from '../analytics/metaEvents';
// feat/app-growth: an AI chat reply is counted once a day, anonymously (app/src/analytics/appUsage.js). Loaded only when
// a reply arrives, so this file's imports stay as they were; a problem there never reaches the chat.
const reportAiChatUsed = () => { try { require('../analytics/appUsage').reportAiChatUsed().catch(() => {}); } catch { /* counting is best effort: the chat never waits on it or fails because of it */ } };
import { Alert } from 'react-native';
import { plainError } from '../utils/plainError';
import { isTimeout, TOO_LONG } from '../config/timeouts';

export const ChatContext = createContext();

export const ChatProvider = ({ children }) => {
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [isLoading, setIsLoading] = useState(false); // waiting for an answer to start
  const [historyLoading, setHistoryLoading] = useState(false); // opening a past chat
  // bumped by every send and every chat switch: an older history answer is dropped
  const viewSeq = useRef(0);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [offlineQueue, setOfflineQueue] = useState([]);
  // fix/app-batch2: the NetInfo listener and the queue read these, not state from an old render. Before, the
  // listener kept the render where the message was queued (isOnline false): on reconnect the flush re-queued every
  // message instead of sending it, and nothing flushed again.
  const queueRef = useRef([]);
  queueRef.current = offlineQueue;
  const onlineRef = useRef(true);
  const flushRef = useRef(null); // the latest flushOfflineQueue (set below)

  const activeStreamRef = useRef(null);

  // Subscribe to network connectivity changes
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = !!state.isConnected && !!state.isInternetReachable;
      onlineRef.current = online;
      setIsOnline(online);
      
      if (online && queueRef.current.length > 0) {
        flushRef.current?.();
      }
    });
    return () => unsubscribe();
  }, []);

  // Load local offline sync queue on launch
  useEffect(() => {
    AsyncStorage.getItem('chat_offline_queue').then((stored) => {
      if (stored) {
        setOfflineQueue(JSON.parse(stored));
      }
    }).catch(console.error);
  }, []);

  const saveOfflineQueue = async (queue) => {
    try {
      queueRef.current = queue;
      setOfflineQueue(queue);
      await AsyncStorage.setItem('chat_offline_queue', JSON.stringify(queue));
    } catch (e) {
      console.error('Error saving offline queue:', e);
    }
  };

  const loadSessions = useCallback(async (searchQuery = '') => {
    try {
      const res = await aiService.getSessions(searchQuery);
      if (res.success) {
        setSessions(res.data);
      }
    } catch (err) {
      console.error('loadSessions error:', err.message);
    }
  }, []);

  const loadSessionDetails = useCallback(async (sessionId) => {
    if (!sessionId) return;
    const seq = ++viewSeq.current;
    setHistoryLoading(true);
    try {
      setActiveSessionId(sessionId);
      
      const [historyRes, suggestionsRes] = await Promise.all([
        aiService.getHistory(sessionId),
        aiService.getSuggestions(sessionId),
      ]);
      if (seq !== viewSeq.current) return; // a message was sent or another chat opened meanwhile

      if (historyRes.success) {
        setMessages(historyRes.data);
      }
      if (suggestionsRes.success) {
        setSuggestions(suggestionsRes.data);
      }
    } catch (err) {
      console.warn('[ai chat] history not loaded:', err?.message);
      if (seq === viewSeq.current) Alert.alert("couldn't open this chat", plainError(err, 'please try again.'));
    } finally {
      if (seq === viewSeq.current) setHistoryLoading(false);
    }
  }, []);

  const startNewSession = useCallback(() => {
    setActiveSessionId(null);
    setMessages([]);
    setSuggestions([
      'Latest Brand Discounts',
      'Find Student Internships',
      'ATS Resume Templates',
      'Nearby Campus Events',
    ]);
  }, []);

  const queueOfflineMessage = async (messageText, category) => {
    const tempMessage = {
      _id: `temp-${Date.now()}`,
      sessionId: activeSessionId || 'new-session',
      role: 'user',
      message: messageText,
      createdAt: new Date(),
      isOffline: true,
    };

    setMessages((prev) => [...prev, tempMessage]);

    const updatedQueue = [...queueRef.current, { messageText, sessionId: activeSessionId, category }];
    await saveOfflineQueue(updatedQueue);

    setMessages((prev) => [
      ...prev,
      {
        _id: `warn-${Date.now()}`,
        role: 'assistant',
        message: '⚠️ Connection lost. Your message has been queued and will automatically send when you are back online.',
        createdAt: new Date(),
      },
    ]);
  };

  const flushOfflineQueue = async () => {
    const queueToProcess = [...queueRef.current];
    await saveOfflineQueue([]); // Clear queue to avoid loops
    for (const item of queueToProcess) {
      await sendMessageFlow(item.messageText, item.category);
    }
  };

  flushRef.current = flushOfflineQueue;

  const sendMessageFlow = async (messageText, category) => {
    if (!messageText || messageText.trim() === '') return;

    if (activeStreamRef.current) {
      activeStreamRef.current.abort();
    }

    if (!onlineRef.current) {
      await queueOfflineMessage(messageText, category);
      return;
    }

    viewSeq.current++; // a history still loading must not replace this message
    setHistoryLoading(false);
    setIsLoading(true);
    setSuggestions([]);

    const tempUserMsg = {
      _id: `user-${Date.now()}`,
      role: 'user',
      message: messageText,
      createdAt: new Date(),
    };

    setMessages((prev) => [...prev, tempUserMsg]);

    let assistantMsgId = `assistant-${Date.now()}`;
    let accumulatedReply = '';
    let streamFailed = false; // an error frame can still be followed by [DONE]

    const handleToken = (token) => {
      setIsLoading(false);
      setIsStreaming(true);
      accumulatedReply += token;

      setMessages((prev) => {
        const list = [...prev];
        const existingIdx = list.findIndex((m) => m._id === assistantMsgId);

        if (existingIdx !== -1) {
          list[existingIdx] = {
            ...list[existingIdx],
            message: accumulatedReply,
          };
        } else {
          list.push({
            _id: assistantMsgId,
            role: 'assistant',
            message: accumulatedReply,
            createdAt: new Date(),
          });
        }
        return list;
      });
    };

    const handleComplete = async () => {
      setIsStreaming(false);
      setIsLoading(false);
      activeStreamRef.current = null;

      // the server returned a reply: once per Karachi day
      if (!streamFailed && accumulatedReply.trim()) { metaEvents.aiChatUsed(); reportAiChatUsed(); } // feat/app-growth: once a day, anonymous

      try {
        const suggsRes = await aiService.getSuggestions(activeSessionId);
        if (suggsRes.success) {
          setSuggestions(suggsRes.data);
        }
        await loadSessions();
      } catch (err) {
        console.error('Post stream suggestions error:', err.message);
      }
    };

    const handleError = (err) => {
      streamFailed = true;
      console.error('Stream processing error:', err?.message || err || 'Unknown stream error');
      setIsStreaming(false);
      setIsLoading(false);
      activeStreamRef.current = null;

      setMessages((prev) => [
        ...prev,
        {
          _id: `error-${Date.now()}`,
          role: 'assistant',
          message: isTimeout(err) ? TOO_LONG : '❌ Failed to receive completion stream from server. Please retry.',
          createdAt: new Date(),
          isError: true,
        },
      ]);
    };

    activeStreamRef.current = aiService.streamMessage(
      messageText,
      activeSessionId || '',
      category,
      handleToken,
      handleComplete,
      handleError
    );
  };

  const deleteSession = async (sessionId) => {
    try {
      const res = await aiService.deleteSession(sessionId);
      if (res.success) {
        setSessions((prev) => prev.filter((s) => s.sessionId !== sessionId));
        if (activeSessionId === sessionId) {
          startNewSession();
        }
      }
    } catch (err) {
      console.warn('[ai chat] chat not deleted:', err?.message);
      Alert.alert('chat not deleted', plainError(err, 'please try again.'));
    }
  };

  const regenerateLastResponse = () => {
    const userMsgs = messages.filter((m) => m.role === 'user');
    if (userMsgs.length === 0) return;

    const lastUserQuery = userMsgs[userMsgs.length - 1].message;
    
    setMessages((prev) => {
      const list = [...prev];
      const lastIdx = list.map(m => m.role).lastIndexOf('assistant');
      if (lastIdx !== -1) {
        list.splice(lastIdx, 1);
      }
      return list;
    });

    sendMessageFlow(lastUserQuery);
  };

  // fix/app-batch1: the value changes only with its data; the functions keep one identity (useStableMethods)
  const methods = useStableMethods({ loadSessions, loadSessionDetails, startNewSession, sendMessage: sendMessageFlow, deleteSession, regenerateLastResponse });
  const value = useMemo(() => ({ sessions, activeSessionId, messages, suggestions, isLoading, historyLoading, isStreaming, isOnline, ...methods }),
    [sessions, activeSessionId, messages, suggestions, isLoading, historyLoading, isStreaming, isOnline, methods]);

  return (
    <ChatContext.Provider
      value={value}
    >
      {children}
    </ChatContext.Provider>
  );
};
export default ChatProvider;
