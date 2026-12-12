// Google Play child safety (1.3.0): every in-app place to report, and that each one submits to the server's report
// intake without leaving the app. Fails if any entry point disappears.
//   Privacy & Safety, Contact us: "Report a safety concern" → the in-app form (SafetyReport, a Modal)
//   a profile: report the account (ReportModal, contentType User)
//   chat: report the conversation and a received message (SafetyReport inline, targets Conversation / Message)
//   a post: report the post (ReportModal, Post) and a comment (SafetyReport inline, Comment)
//   a confession: report the confession (ReportModal, Confession / ConfessionComment)
//   ReportModal: the child-safety reason ("Child sexual abuse or exploitation") switches to the same in-app form
//   the form: POST /api/safety/reports (the server mounts it), confirmation inside the app, no Linking to submit
//   node tests/app/safety-entry-points.test.js
const fs = require("fs");
const path = require("path");
const H = require("./harness");
const { SERVER } = require("../paths");
const { ok, done } = H.counter();
const src = (rel) => H.read(rel).replace(/\r\n/g, "\n");

(async () => {
  console.log("── the form itself");
  const form = src("app/src/components/SafetyReport.js");
  const submit = form.slice(form.indexOf("export default function SafetyReport"));
  ok(/axios\.post\(`\$\{SERVER_ORIGIN\}\/api\/safety\/reports`/.test(submit), "the form submits to POST /api/safety/reports (the server's report intake)");
  ok(!/Linking\.openURL/.test(submit.slice(0, submit.indexOf("return inline ?"))), "…without leaving the app (no link or mail app to submit)");
  ok(/<Modal visible animationType="slide"/.test(submit) && /inline \? form/.test(submit), "…in a full-screen in-app form (or inline in a sheet)");
  ok(/\["child_exploitation", CHILD_SAFETY_LABEL\]/.test(form) && /export const CHILD_SAFETY_LABEL = "Child sexual abuse or exploitation"/.test(form), "…with 'Child sexual abuse or exploitation' as a reason");
  if (fs.existsSync(path.join(SERVER, "server.js"))) {
    const srv = fs.readFileSync(path.join(SERVER, "server.js"), "utf8");
    const route = fs.readFileSync(path.join(SERVER, "routes", "safetyReports.routes.js"), "utf8");
    ok(/app\.use\("\/api\/safety", require\("\.\/routes\/safetyReports\.routes"\)\.intake\)/.test(srv) && /intake\.post\("\/reports"/.test(route), "the server mounts the intake: POST /api/safety/reports");
  } else ok(true, "server repo not beside the app: the intake route is checked by the server's safety-reports suite");

  console.log("── every entry point");
  const helpCenter = src("app/src/screens/Social/HelpCenter.js");
  ok(helpCenter.includes("<WebView") && !helpCenter.includes("SafetyLinks"), "Help Center shows the WebView without the safety links block");
  const ENTRY = [
    ["Privacy & Safety", "app/src/screens/Social/PrivacyAndSafety.js", /import \{ SafetyLinks \} from "\.\.\/\.\.\/components\/SafetyReport"/, /<SafetyLinks cards \/>/],
    ["Contact us", "app/src/components/ContactUs.js", /import \{ SafetyLinks \} from "\.\/SafetyReport"/, /<SafetyLinks cards \/>/], // the card layout since 377e3e5
    ["a profile (report the account)", "app/src/screens/Social/UserProfile.js", /import ReportModal from "\.\/ReportModal"/, /<ReportModal visible=\{reportOpen\} contentType="User" contentId=\{targetId\}/],
    ["chat: the conversation", "app/src/screens/Social/ChatDetails.js", /import SafetyReport from "\.\.\/\.\.\/components\/SafetyReport"/, /label="report conversation"[\s\S]{0,120}targetType: "Conversation"/],
    ["chat: a received message", "app/src/screens/Social/ChatDetails.js", /<SafetyReport inline target=\{report\}/, /targetType: "Message", targetId: selectedMessage\._id, parentId: conversationId/],
    ["a post", "app/src/screens/Social/PostCard.js", /import ReportModal from "\.\/ReportModal"/, /<ReportModal[\s\S]{0,160}contentType="Post"\s*contentId=\{post\._id\}/],
    ["a comment", "app/src/screens/Social/PostCard.js", /import SafetyReport from "\.\.\/\.\.\/components\/SafetyReport"/, /<SafetyReport inline target=\{\{ targetType: "Comment", targetId: reportedComment, parentId: post\._id \}\}/],
    ["a confession", "app/src/screens/Social/ConfessionScreen.js", /import ReportModal from "\.\/ReportModal"/, /<ReportModal[\s\S]{0,80}contentType=\{reportTarget\?\.type \|\| "Confession"\}/],
  ];
  for (const [name, file, imp, use] of ENTRY) {
    const s = src(file);
    ok(imp.test(s) && use.test(s), `${name}: report entry point present (${path.basename(file)})`);
  }
  const rm = src("app/src/screens/Social/ReportModal.js");
  ok(/import SafetyReport, \{ CHILD_SAFETY_LABEL \} from '\.\.\/\.\.\/components\/SafetyReport'/.test(rm) && /showSafety \? <SafetyReport inline target=\{target\} initialReason=\{childSafety \? "child_exploitation" : ""\}/.test(rm), "the report dialog (profile, post, confession): the child-safety reason switches to the same in-app form");
  ok(/\/posts\/report\/\$\{contentId\}/.test(rm) && /\/user\/report\/\$\{contentId\}/.test(rm) && /\/confessions\/\$\{contentId\}\/report/.test(rm), "…its other reasons still go to the server's report endpoints (post, account, confession)");

  console.log("── the general entry point, rendered");
  const { React, mount } = H.makeReact();
  const { rn } = H.makeRN({ ScrollView: "ScrollView", Pressable: "Pressable", KeyboardAvoidingView: "KAV", Modal: "Modal", Linking: { openURL: async () => { throw new Error("left the app"); } } });
  const posts = [];
  const load = H.loader({
    react: React, "react-native": rn, "@expo/vector-icons": { Ionicons: "Icon" },
    "react-native-safe-area-context": { SafeAreaView: "SafeAreaView" },
    "../context/AuthContext": { AuthContext: { _default: { token: "t" } } },
    axios: { post: async (url, body) => { posts.push({ url, body }); return { data: { reportId: "r1" } }; } },
  });
  const { SafetyLinks } = load(path.join(H.SRC, "components", "SafetyReport.js"));
  const m = mount(React.createElement(SafetyLinks));
  const btn = H.find(m.tree, (n) => n.type === "Pressable" && n.props.accessibilityRole === "button" && /Report a safety concern/.test(H.textOf(n)));
  ok(!!btn, "'Report a safety concern' is a button on the screen");
  btn.props.onPress(); await H.tick(5); m.rerender();
  ok(H.find(m.tree, (n) => n.type === "Modal") && /Report a safety concern/.test(H.textOf(m.tree)) && /Child sexual abuse or exploitation/.test(H.textOf(m.tree)), "…and opens the form inside the app, with the child-safety reason");
  m.unmount();
  done();
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
