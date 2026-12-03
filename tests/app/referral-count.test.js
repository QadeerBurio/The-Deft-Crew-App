// fix/referral-count (app side): the crew screen's members card shows what the server counts now
// (GET /api/engagement/referrals/me):
//   referralCount (rawCount)  everyone who joined with the code
//   verifiedCount             past the e-mail check: "N verified" (was "N completed", counted from a first mission)
//   pendingCount              joined, e-mail code not entered yet: "N awaiting email" (was "awaiting first sort")
//   heldCount                 over the daily referral limit, an admin checks it: "N held for review" (new; 0 from an
//                             older server)
//   node tests/app/referral-count.test.js
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();
global.__DEV__ = false;

const { React, mount } = H.makeReact();
const { rn } = H.makeRN({ InteractionManager: { runAfterInteractions: (cb) => { cb && cb(); return { cancel() {} }; } } });
const load = H.loader({
  react: React, "react-native": rn,
  "@expo/vector-icons": { Ionicons: "Icon", MaterialCommunityIcons: "MIcon" },
  "/ui/FlatGradient": { LinearGradient: "LinearGradient" },
  "react-native-safe-area-context": { SafeAreaView: "SafeAreaView", useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) },
  "/engagement/components/Dot": { __esModule: true, default: "Dot" },
});
const Cards = load(path.join(H.SRC, "components/crew/PointsCards.js"));
const MembersCard = Cards.MembersCard || Cards.default?.MembersCard;
const text = (props) => H.textOf(mount(React.createElement(MembersCard, { onShare() {}, ...props })).tree).replace(/\s+/g, " ");

(() => {
  console.log("── the members card");
  ok(typeof MembersCard === "function" || typeof MembersCard === "object", "MembersCard is exported");
  let t = text({ referralCount: 4, verifiedCount: 4, pendingCount: 0, heldCount: 0 });
  ok(/4 members/.test(t) && /4 verified/.test(t) && !/awaiting|held|completed/.test(t) && /All 4 referrals are verified\./.test(t), "an older referrer whose friends joined before e-mail verification: 4 members, 4 verified (was 1 completed)", t);
  t = text({ referralCount: 4, verifiedCount: 1, pendingCount: 1, heldCount: 1 });
  ok(/4 members/.test(t) && /1 verified/.test(t) && /1 awaiting email/.test(t) && /1 held for review/.test(t), "since the e-mail gate: joined 4, 1 verified, 1 awaiting email, 1 held for review", t);
  ok(/A referral counts once your friend verifies their email\./.test(t) && !/first sort/.test(t), "…and what makes a referral count (no 'first sort')", t);
  t = text({ referralCount: 2, verifiedCount: 1, pendingCount: 1 });
  ok(/1 verified/.test(t) && /1 awaiting email/.test(t) && !/held/.test(t), "an older server (no heldCount): nothing held shown", t);
  t = text({ referralCount: 0, verifiedCount: 0, pendingCount: 0 });
  ok(/0 members/.test(t) && /No joins yet/.test(t), "nobody yet: the empty card, as before", t);

  console.log("── wiring (source)");
  const hook = H.read("app/src/engagement/hooks/useReferrals.js");
  ok(/heldCount: data\?\.heldCount \|\| 0,/.test(hook) && /heldCount: 0,/.test(hook), "useReferrals passes heldCount on (0 when the server doesn't send it)");
  const pts = H.read("app/src/components/Points.js").replace(/\r\n/g, "\n");
  ok(/pendingCount,\n\s*heldCount,\n\s*hasReferralData,\n\s*isError: referralsFailed,\n\s*refresh: refreshReferrals,/.test(pts) && /heldCount=\{heldCount\}/.test(pts), "the crew screen gives the card the held count");
  ok(/referralCount=\{rawCount\}/.test(pts) && /verifiedCount=\{verifiedCount\}/.test(pts), "…joined is rawCount, verified is verifiedCount");
  ok(pts.includes("hasReferralData ? <MembersCard") && pts.includes("Could not load your referrals."), "the crew card waits for confirmed referral data before showing a count");
  done();
})();
