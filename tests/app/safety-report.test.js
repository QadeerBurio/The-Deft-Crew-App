const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();
const { React, mount } = H.makeReact();
const { rn } = H.makeRN({ ScrollView: "ScrollView", Pressable: "Pressable", KeyboardAvoidingView: "KAV", Linking: { openURL: async () => {} } });
const requests = [];
let complete;
const load = H.loader({
  react: React,
  "react-native": rn,
  "@expo/vector-icons": { Ionicons: "Icon" },
  "react-native-safe-area-context": { SafeAreaView: "SafeAreaView" },
  "../context/AuthContext": { AuthContext: { _default: { token: "mock-token" } } },
  axios: { post: (url, body) => {
    requests.push({ url, body });
    return new Promise((resolve, reject) => { complete = { resolve, reject }; });
  } },
});
const SafetyReport = load(path.join(H.SRC, "components", "SafetyReport.js")).default;
const root = mount(React.createElement(SafetyReport, { onClose() {} }));
const input = () => H.find(root.tree, (node) => node?.props?.accessibilityLabel === "Description");
const text = () => JSON.stringify(root.tree);
const button = (label) => H.find(root.tree, (node) => node?.type === "Pressable" &&
  H.find(node.props.children, (child) => child?.props?.children === label));

(async () => {
  button("Child sexual abuse or exploitation").props.onPress();
  input().props.onChangeText("Harmless test description");
  const submit = button("Submit report").props.onPress;
  const first = submit();
  await submit();
  ok(requests.length === 1, "only one request is sent while submitting");
  ok(!text().includes("Thank you for your report"), "confirmation waits for persistence receipt");
  complete.reject(new Error("offline"));
  await first;
  ok(input().props.value === "Harmless test description" && text().includes("Your details are still here"), "network failure keeps the draft and shows a retry error");
  const retry = button("Submit report").props.onPress();
  ok(requests[0].body.submissionId === requests[1].body.submissionId && !requests[1].body.targetId, "general report retries with the same submission key and no content ID");
  complete.resolve({ data: { success: true, reportId: "stored-mock-report" } });
  await retry;
  ok(text().includes("Thank you for your report."), "successful submission confirms inside the app");
  root.unmount();
  done();
})().catch((error) => { console.error(error); process.exitCode = 1; });
