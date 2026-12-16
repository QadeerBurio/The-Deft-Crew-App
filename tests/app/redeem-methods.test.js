// feat/redeem-methods (app, JS only): a saved reward can redeem by QR at counter, promo code or both. Its buttons follow
// the server's redeemMethods: "Scan brand counter QR" with QR, the code and "Copy code" with promo code, both with both.
// Older codes (no methods from the server) show exactly what they did before: a QR brand voucher scans, anything else
// shows its code.
//   node tests/app/redeem-methods.test.js
const fs = require("fs");
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();

console.log("── utils/redeemMethod");
const m = H.loader({})(path.join(H.SRC, "utils", "redeemMethod.js"));
const ms = (x) => m.rewardRedeemMethods(x).join();
ok(ms({ redeemMethods: ["code", "qr"] }) === "qr,code", "both from the server, in a fixed order");
ok(ms({ redeemMethods: ["code"], snapshot: { voucher: { version: 2 } } }) === "code", "a brand voucher by promo code: the code");
ok(ms({ redeemMethods: ["qr"] }) === "qr", "a reward campaign by QR: the scan");
// older codes: what qrOnly (snapshot.voucher.version === 2) decided before
ok(ms({ snapshot: { voucher: { version: 2 } } }) === "qr" && ms({ snapshot: { title: "x" } }) === "code" && ms({ redeemMethod: "qr" }) === "qr", "older codes: a QR voucher scans, anything else shows its code (as before)");
ok(m.rewardRedeemsBy({ redeemMethods: ["qr", "code"] }) === "Redeems by: QR at counter · Promo code", "the card says both");
ok(m.rewardRedeemsBy({ redeemMethods: ["code"] }) === "Redeems by: Promo code", "…or one");

console.log("── rewards screen");
const src = fs.readFileSync(path.join(H.SRC, "engagement", "screens", "RewardsScreen.js"), "utf8").replace(/\r/g, "");
ok(src.includes("const methods = rewardRedeemMethods(item);") && src.includes("const canScan = methods.includes('qr');") && src.includes("const canShowCode = methods.includes('code');"), "each saved code reads its methods");
ok(/\{active && canScan && \(\n\s+<TouchableOpacity style=\{R\.counterAction\}/.test(src), "with QR: the Scan brand counter QR button");
ok(src.includes("{active && canShowCode && item.code && <Text selectable style={R.savedCode}>{item.code}</Text>}") && /\{active && canShowCode && item\.code && \(\n\s+<TouchableOpacity\n\s+style=\{R\.savedCopy\}/.test(src), "with promo code: the code and Copy code");
ok(!/qrOnly/.test(src), "no button is decided by the voucher type any more");
ok(src.includes("'Scan or show code'"), "both: the label says either way");

done();
