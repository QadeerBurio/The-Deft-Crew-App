// app/src/notifications/socialNotifications.js
// fix/social-notifications: the Social notifications screen and the social feed's bell show only social notifications.
// The server filters (?category=social, server config/notificationCategories.js), so pages and unread counts are
// social-only; ?types= with the same list keeps an older server (which ignores category) to the same rows, and the
// screen also drops any other type it is sent. The main notification centre (the bell / NotificationModal) is not
// affected.
export const SOCIAL_TYPES = [
  "like", "comment", "reply", "mention", "tag", "follow", "request", "connection_accepted", "request_declined",
  "confession_reply", "alert",
];
export const PAGE = 30;
// anonymous confession notifications come from this id (no account), so they never name anyone
export const ANON_SENDER = "000000000000000000000a00";

export const isSocial = (n) => !!n && SOCIAL_TYPES.includes(n.type);
const FILTER = `category=social&types=${SOCIAL_TYPES.join(",")}`;
export const query = () => FILTER;

/** the list URL: newest first, one page; before = the cursor of the last item already shown */
export const listUrl = (base, before = null) =>
  `${base}/notifications?${FILTER}&limit=${PAGE}${before ? `&before=${encodeURIComponent(before)}` : ""}`;
export const readAllUrl = (base) => `${base}/notifications/read-all?${FILTER}`;
export const clearAllUrl = (base) => `${base}/notifications/clear-all?${FILTER}`;
export const unreadUrl = (base) => `${base}/notifications/unread-count?${FILTER}`;

/** the cursor after an item: its createdAt and id (ties on createdAt stay in order) */
export const cursorOf = (n) => {
  if (!n?._id || !n.createdAt) return null;
  const t = new Date(n.createdAt);
  return Number.isNaN(t.getTime()) ? null : `${t.toISOString()}|${n._id}`;
};

/** the confession a notification is about (a confession mention or a followed confession's reply), or null */
export const confessionIdOf = (n) => {
  const id = n?.metadata?.confessionId;
  return id && /^[0-9a-fA-F]{24}$/.test(String(id)) ? String(id) : null;
};

/**
 * After a refresh of the first page: the fresh page, then the older items already loaded below it (so a poll
 * doesn't throw away pages the student scrolled to). A short first page means nothing older exists.
 */
export function mergeFirstPage(prev, page) {
  if (page.length < PAGE) return page;
  const ids = new Set(page.map((n) => String(n._id)));
  const last = page[page.length - 1];
  const lastAt = new Date(last.createdAt).getTime();
  const older = (prev || []).filter((n) => {
    if (ids.has(String(n._id))) return false;
    const t = new Date(n.createdAt).getTime();
    return t < lastAt || (t === lastAt && String(n._id) < String(last._id));
  });
  return [...page, ...older];
}

/** the social unread count (0 when it can't be read) */
export async function fetchSocialUnread(http, base, config) {
  try {
    const res = await http.get(unreadUrl(base), config);
    return Math.max(0, Number(res?.data?.unreadCount) || 0);
  } catch {
    return 0;
  }
}
