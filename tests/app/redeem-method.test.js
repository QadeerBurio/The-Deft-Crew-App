// feat/redeem-method (app, JS only): every reward, saved code and offer card says how it is redeemed ("Redeems by: QR
// at counter" / "Promo code"); a held QR voucher says "Scan at counter" instead of "Ready to show". Works with an older
// server too: the method then follows from the voucher type. Which button a saved code shows is unchanged.
//   node tests/app/redeem-method.test.js
const fs = require("fs");
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();

console.log("── utils/redeemMethod");
const load = H.loader({});
const m = load(path.join(H.SRC, "utils", "redeemMethod.js"));
ok(m.rewardRedeemsBy({ redeemMethod: "qr" }) === "Redeems by: QR at counter" && m.rewardRedeemsBy({ redeemMethod: "code" }) === "Redeems by: Promo code", "the server's method is shown as is");
ok(m.rewardRedeemMethod({ voucher: { version: 2 } }) === "qr" && m.rewardRedeemMethod({ snapshot: { voucher: { version: 2 } } }) === "qr", "older server: a QR brand voucher (reward or saved code) → QR at counter");
ok(m.rewardRedeemMethod({ kind: "tdc_card_discount" }) === "code" && m.rewardRedeemMethod({ voucher: { totalStock: 3 } }) === "code" && m.rewardRedeemMethod({ snapshot: { title: "x" } }) === "code", "older server: everything else → Promo code");
ok(m.rewardRedeemMethod({ voucherCampaign: true }) === "qr", "a voucher campaign in the list → QR at counter");
ok(m.offerRedeemsBy({ isInStore: true }) === "Redeems by: QR at counter" && m.offerRedeemsBy({ isOnline: true }) === "Redeems by: Promo code", "offers: in-store → QR at counter, online → Promo code");
ok(m.offerRedeemsBy({ isInStore: true, isOnline: true }) === "Redeems by: QR at counter or Promo code" && m.offerRedeemsBy({}) === "", "…both, or nothing for an offer with neither");

console.log("── rewards screen");
const rewards = fs.readFileSync(path.join(H.SRC, "engagement", "screens", "RewardsScreen.js"), "utf8").replace(/\r/g, "");
ok(/\{r\.title\}<\/Text>\n\s+<Text style=\{R\.savedText\} maxFontSizeMultiplier=\{MAX_FONT_SCALE\}>\{rewardRedeemsBy\(r\)\}<\/Text>/.test(rewards), "every reward in the list says how it is redeemed (under its title)");
ok(rewards.includes("{active ? (canScan && canShowCode ? 'Scan or show code' : canScan ? 'Scan at counter' : 'Show code') : status}"), "a held QR voucher says \"Scan at counter\"; a code says \"Show code\" (both: \"Scan or show code\", feat/redeem-methods)");
ok(!rewards.includes("Ready to show"), "\"Ready to show\" is gone");
ok(/<Text style=\{R\.savedText\}>\{rewardRedeemsBy\(item\)\}<\/Text>/.test(rewards), "every saved code says how it is redeemed");
ok(rewards.includes("const methods = rewardRedeemMethods(item);"), "which buttons a saved code shows follows its methods (for an older code: as before, tests/app/redeem-methods.test.js)");

console.log("── offers");
const discounts = fs.readFileSync(path.join(H.SRC, "screens", "MyDiscountScreen.js"), "utf8");
ok(discounts.includes("{offerRedeemMethods(item).map((m) => REDEEM_LABELS[m]).join(' · ') || 'offer'}"), "the offer card's tag says QR at counter / Promo code (instead of in-store / online)");
ok(discounts.includes("{offerRedeemsBy(item)}") && !/'in-store discount'|'online discount'/.test(discounts), "the offer details say \"Redeems by: …\"");
ok(discounts.includes("'ready to save. scan the QR at the counter.'") && !discounts.includes("show this in-store."), "an in-store offer says to scan the QR at the counter");

done();
