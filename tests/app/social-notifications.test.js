// fix/social-notifications: the Social notifications screen shows only social notifications.
//   notifications/socialNotifications.js: the social type list; list / read-all / clear-all / unread URLs carry
//     ?category=social (and ?types= with the same list, for a server that doesn't know category yet); the cursor
//     after an item; a refreshed first page keeps older pages; the confession id of a notification
//   screens/Social/NotificationScreen: asks for social only, pages of 30 with ?before= at the end of the list, drops
//     any other type it is sent (a deal, a job, a loyalty reward, a SkillShare offer, a chat message), the header's
//     unread is the server's social count, "mark all read" / "clear all" send the social filter; a tap opens the
//     right place (post, confession, profile)
//   FeedScreen: the bell opens "SocialNotifications" (not the main centre) and its dot is the social unread count;
//     the main header bell (DrawerNavigator) still uses the app's whole count (unchanged)
//   node tests/app/social-notifications.test.js
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();

const S = H.loader({})(path.join(H.SRC, "notifications", "socialNotifications.js"));

const oid = (n) => String(n).padStart(24, "0");
const at = (min) => new Date(Date.UTC(2026, 11, 1, 12, 0) - min * 60e3).toISOString();
const row = (n, type, extra = {}) => ({ _id: oid(n), type, text: `${type} text`, createdAt: at(n), isUnread: true, sender: { _id: oid(900), name: "Fahad Khan" }, ...extra });

(async () => {
  console.log("-- helpers");
  ok(["like", "comment", "reply", "mention", "follow", "request", "connection_accepted", "request_declined", "confession_reply", "alert"].every((t) => S.SOCIAL_TYPES.includes(t)), "the social types");
  ok(["message", "new_offer", "offer_accepted", "Message", "System", "Offer", "Jobs", "loyalty"].every((t) => !S.SOCIAL_TYPES.includes(t)), "not social: chat messages, SkillShare offers, listing questions, deals, jobs, loyalty, system");
  const u = S.listUrl("https://srv/api/social");
  ok(/\/notifications\?category=social&types=like,comment,[a-z_,]+&limit=30$/.test(u), "list URL: category=social, the same types, a page of 30", u);
  ok(S.listUrl("https://srv/api/social", "2026-12-01T10:00:00.000Z|abc").endsWith("&before=2026-12-01T10%3A00%3A00.000Z%7Cabc"), "list URL with a cursor");
  ok(S.readAllUrl("B") === `B/notifications/read-all?${S.query()}` && S.clearAllUrl("B") === `B/notifications/clear-all?${S.query()}` && S.unreadUrl("B") === `B/notifications/unread-count?${S.query()}`, "read-all, clear-all and the unread count carry the social filter");
  ok(S.cursorOf(row(3, "like")) === `${at(3)}|${oid(3)}` && S.cursorOf({}) === null, "cursor: createdAt|id");
  ok(S.confessionIdOf({ metadata: { confessionId: oid(77) } }) === oid(77) && S.confessionIdOf({ metadata: { confessionId: "x" } }) === null && S.confessionIdOf({}) === null, "the confession id (only a real id)");
  const fullPage = Array.from({ length: S.PAGE }, (_, i) => row(i + 1, "like"));
  const older = [row(100, "comment"), row(101, "reply")];
  ok(S.mergeFirstPage([...fullPage, ...older], fullPage).length === S.PAGE + 2, "a refreshed full first page keeps the older pages already loaded");
  ok(S.mergeFirstPage([...fullPage, ...older], fullPage.slice(0, 5)).length === 5, "a short first page: nothing older exists any more");
  const http = { get: async (url) => ({ data: { unreadCount: url.includes("category=social") ? 4 : 99 } }) };
  ok((await S.fetchSocialUnread(http, "B", {})) === 4, "the social unread count");
  ok((await S.fetchSocialUnread({ get: async () => { throw new Error("down"); } }, "B", {})) === 0, "unread count: 0 when it can't be read");

  console.log("-- the screen");
  const { React, mount } = H.makeReact();
  const { rn, alerts } = H.makeRN();
  const gets = []; const writes = []; const navs = [];
  const page1 = [
    row(1, "like", { postId: { _id: oid(501), content: "my post" } }),
    row(2, "mention", { sender: null, text: "someone mentioned you in a confession", metadata: { confessionId: oid(601) } }),
    row(3, "confession_reply", { sender: null, text: "new reply on a confession you follow", metadata: { confessionId: oid(602) } }),
    row(4, "follow", { sender: { _id: oid(901), name: "Ali Raza" } }),
    row(5, "follow"),
    row(6, "alert", { text: "one of your posts broke tdc's community rules." }),
    // an older server could still send these: the screen drops them
    row(7, "new_offer"), row(8, "Offer"), row(9, "Jobs"), row(10, "loyalty"), row(12, "message", { conversationId: oid(701) }),
  ];
  // pad the first page to a full page of social rows, then a second (short) page
  for (let i = 13; i < 13 + (S.PAGE - 6); i += 1) page1.push(row(i, "comment", { postId: oid(500 + i) }));
  const page2 = [row(200, "reply", { postId: oid(800) }), row(201, "request", { status: "pending" })];
  const axios = {
    get: async (url) => {
      gets.push(url);
      if (url.includes("/unread-count")) return { data: { unreadCount: 41 } };
      return { data: url.includes("before=") ? page2 : page1 };
    },
    put: async (url) => { writes.push(`put ${url}`); return {}; },
    delete: async (url) => { writes.push(`delete ${url}`); return {}; },
    post: async () => ({ data: {} }),
  };
  const load = H.loader({
    react: React, "react-native": rn, axios,
    "react-native-safe-area-context": { SafeAreaView: "SafeAreaView" },
    "@react-navigation/native": { useFocusEffect: (cb) => React.useEffect(cb, [cb]) },
    "../../theme/tokens": { color: { paper: "#fff" } },
    "../../context/AuthContext": { AuthContext: { _default: { token: "tok", user: { _id: "me" }, setUser() {} } } },
    "../../components/notifications/NotifUI": { N: { dark: "#111" }, timeAgo: () => "now", withSections: (l) => l, NotifHeader: "NotifHeader", NotifFilters: "NotifFilters", NotifSection: "NotifSection", NotifRow: "NotifRow", NotifRequestActions: "NotifRequestActions", NotifSkeleton: "NotifSkeleton", NotifEmpty: "NotifEmpty" },
    "../../utils/plainError": { plainError: (e, d) => d },
    "../../config/server": { SERVER_ORIGIN: "https://srv" },
  });
  const Screen = load(path.join(H.SRC, "screens", "Social", "NotificationScreen.js")).default;
  const navigation = { navigate: (name, params) => navs.push({ name, params }), canGoBack: () => true, goBack() {} };
  const m = mount(React.createElement(Screen, { navigation }));
  await H.tick(20); m.rerender();
  const list = () => H.find(m.tree, (n) => n.type === "FlatList");
  const header = () => H.find(m.tree, (n) => n.type === "NotifHeader");

  const first = gets.find((g) => g.includes("/notifications?"));
  ok(!!first && first.startsWith("https://srv/api/social/notifications?category=social&") && first.includes("&limit=30") && !first.includes("before="), "asks the server for social only, a page of 30", first);
  ok(gets.some((g) => g.startsWith("https://srv/api/social/notifications/unread-count?category=social")), "and the social unread count");
  const shown = list().props.data;
  ok(shown.length === S.PAGE && shown.every((n) => S.SOCIAL_TYPES.includes(n.type)), "a deal, a job, a loyalty reward, a SkillShare offer and a chat message are not shown", shown.map((n) => n.type).join());
  ok(header().props.unread === 41, "the header's unread is the server's social count (older pages included)", header().props.unread);

  console.log("-- paging");
  list().props.onEndReached();
  await H.tick(20); m.rerender();
  const more = gets.find((g) => g.includes("before="));
  const lastShown = shown[shown.length - 1];
  ok(!!more && more.includes(`before=${encodeURIComponent(`${lastShown.createdAt}|${lastShown._id}`)}`) && more.includes("category=social"), "the end of the list asks for the next social page after the last row", more);
  ok(list().props.data.length === shown.length + 2 && list().props.data.slice(-2).map((n) => n._id).join() === [oid(200), oid(201)].join(), "the next page is added below, no repeats");
  const before = gets.length;
  list().props.onEndReached();
  await H.tick(20);
  ok(gets.length === before, "a short page: no more requests at the end");

  console.log("-- taps");
  const tap = (id) => { const item = list().props.data.find((n) => n._id === oid(id)); list().props.renderItem({ item }).props.onPress(); };
  tap(1); ok(navs.at(-1).name === "PostDetailScreen" && navs.at(-1).params.postId === oid(501), "a like opens the post", JSON.stringify(navs.at(-1)));
  tap(2); ok(navs.at(-1).name === "FeedScreen" && navs.at(-1).params.tab === "Confession" && navs.at(-1).params.postId === oid(601), "a confession mention opens that confession", JSON.stringify(navs.at(-1)));
  tap(3); ok(navs.at(-1).name === "FeedScreen" && navs.at(-1).params.postId === oid(602), "a followed confession's reply opens that confession");
  tap(4); ok(navs.at(-1).name === "UserProfile" && navs.at(-1).params.userId === oid(901), "a second follow opens that profile");
  tap(5); ok(navs.at(-1).name === "UserProfile" && navs.at(-1).params.userId === oid(900), "a follow opens the profile");
  const n = navs.length; tap(6);
  ok(navs.length === n && alerts.at(-1)?.title === "community rules", "a community warning shows its text (opens no one's profile)");
  ok(writes.includes(`put https://srv/api/social/notifications/read/${oid(1)}`), "a tap marks that row read");
  const rowEl = (id) => list().props.renderItem({ item: list().props.data.find((x) => x._id === oid(id)) }).props.item;
  ok(rowEl(3).name === "confessions" && rowEl(2).name === "someone" && rowEl(6).name === "tdc" && rowEl(5).name === "Fahad Khan", "who a row is from: never a confession writer's name");

  console.log("-- mark all read / clear all");
  header().props.onMarkAll(); await H.tick(5); m.rerender();
  ok(writes.some((w) => w === `put https://srv/api/social/notifications/read-all?${S.query()}`), "mark all read: social only", writes.join(" | "));
  ok(header().props.unread === 0, "and the header shows 0");
  header().props.onClear();
  const confirm = alerts.at(-1).buttons.find((b) => b.style === "destructive");
  await confirm.onPress(); await H.tick(10);
  ok(writes.some((w) => w === `delete https://srv/api/social/notifications/clear-all?${S.query()}`), "clear all: social only");
  m.unmount();

  console.log("-- wiring");
  const feed = H.read("app/src/screens/Social/FeedScreen.js");
  ok(/navigation\.navigate\("SocialNotifications"\);/.test(feed) && !/navigation\.navigate\("Notifications"\)/.test(feed), "the social feed's bell opens the social list (not the main centre)");
  ok(/fetchSocialUnread\(axios, API_URL, config\)/.test(feed) && /\{!isGuest && socialUnread > 0 && <View style=\{styles\.redBadge\} \/>\}/.test(feed) && !/unreadCount > 0/.test(feed), "the social bell's dot is the social unread count");
  const nav = H.read("app/src/navigation/DrawerNavigator.js");
  ok(/const showUnreadBadge = !isGuest && unreadCount > 0;/.test(nav), "the main header bell still uses the whole count (unchanged)");
  ok(/return unified \? <NotificationModal/.test(H.read("app/src/notifications/NotificationsRoute.js")), "the main centre route is unchanged");
  done();
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
