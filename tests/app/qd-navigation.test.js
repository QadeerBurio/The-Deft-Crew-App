// Q-3a (flag nativeStackDrawer, off by default): the home stack (67 screens) can run on the native stack.
//   chosen once per app start (useState initialiser) from the flags known then; unknown or off → the JS stack with
//   exactly its old options (no header, paper background, the fade); the native options match them (no header, paper,
//   fade, swipe back on); the same <HS.Screen> list under either; the other stacks are unchanged (JS stack)
//   @react-navigation/native-stack is an explicit dependency (approved in Q-3a), at the version already installed
//   node tests/app/qd-navigation.test.js
const H = require("./harness");
const { ok, done } = H.counter();

const d = H.read("app/src/navigation/DrawerNavigator.js").replace(/\r\n/g, "\n");
const pkg = JSON.parse(H.read("package.json"));
const span = d.slice(d.indexOf("function HomeStackNavigator() {"), d.indexOf("export default function DrawerNavigator()"));

// owner (29 Nov): 7.19 is intended; the ^7.3.16 in b104b4a was an unintended downgrade (restored, lockfile too)
const nsDeclared = pkg.dependencies["@react-navigation/native-stack"] || "";
let nsInstalled = "";
try { nsInstalled = JSON.parse(H.read("node_modules/@react-navigation/native-stack/package.json")).version; } catch { nsInstalled = ""; }
let nsLocked = "";
try { nsLocked = JSON.parse(H.read("package-lock.json")).packages["node_modules/@react-navigation/native-stack"].version; } catch { nsLocked = ""; }
// owner (2 Dec, fix/app-batch1): the declared range stays Expo's own (^7.3.16, what expo-doctor expects); the lockfile
// pins 7.19.0. So: a 7.x caret range that allows 7.19.0, and 7.19.0 locked and installed.
const allows7190 = (r) => { const m = /^\^7\.(\d+)\.(\d+)$/.exec(r); return !!m && (Number(m[1]) < 19 || (Number(m[1]) === 19 && Number(m[2]) === 0)); };
ok(allows7190(nsDeclared) && nsLocked === "7.19.0" && nsInstalled === "7.19.0", "native-stack is an explicit dependency: a range that allows 7.19.0 declared (^7.3.16), 7.19.0 locked and installed (the version expo-router brings)", `${nsDeclared} / lock ${nsLocked} / installed ${nsInstalled}`);
ok(/import \{ createNativeStackNavigator \} from '@react-navigation\/native-stack';/.test(d) && /const NativeStack = createNativeStackNavigator\(\);/.test(d), "the drawer file creates a native stack");
ok(/const \[native\] = useState\(\(\) => knownFlag\('nativeStackDrawer'\) === true\);\n\s*const HS = native \? NativeStack : Stack;/.test(span), "home stack: native only when the flag is known to be on at start (chosen once: a useState initialiser)");
ok(/screenOptions=\{native \? NATIVE_HOME_OPTIONS : \{\n\s*headerShown: false,\n\s*cardStyle: \{ backgroundColor: T\.paper \},\n\s*cardStyleInterpolator: \(\{ current: \{ progress \} \}\) => \(\{\n\s*cardStyle: \{ opacity: progress \},\n\s*\}\),\n\s*\}\}/.test(span), "flag off: the JS stack's options exactly as before (no header, paper, the fade)");
ok(/const NATIVE_HOME_OPTIONS = \{ headerShown: false, contentStyle: \{ backgroundColor: T\.paper \}, animation: 'fade', gestureEnabled: true \};/.test(d), "native options match: no header, paper background, fade, swipe back on");
const hs = (span.match(/<HS\.Screen/g) || []).length;
ok(hs === 68 && // 67: + AdmissionDetail, SavedDeadlines (feat/admissions); 68: + JobApplications (13 Dec)
   !/<Stack\.Screen/.test(span) && /<HS\.Navigator/.test(span) && /<\/HS\.Navigator>/.test(span), `all ${hs} home-stack screens render under the chosen stack`);
const rest = d.slice(0, d.indexOf("function HomeStackNavigator() {")) + d.slice(d.indexOf("export default function DrawerNavigator()"));
// feat/university-rules: the 10 settings screens left the social stack (the main stack has them): 44 → 34
ok((rest.match(/<Stack\.Screen/g) || []).length === 34 && !/<HS\./.test(rest), "the SkillShare and social stacks are unchanged (JS stack, 34 screens; settings moved to the main stack): one stack per release (plan Q-3a)");
done();
