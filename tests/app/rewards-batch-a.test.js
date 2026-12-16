// fix/rewards-batch-a (app, JS only): a promo code past its expiry date shows as expired (the student gets a new code
// instead of one the brand will refuse), the broken "?" characters on the rewards screen are the real characters again,
// and the app no longer asks for the student-shown voucher QR (the server endpoint is gone; students scan the brand's
// counter QR).
//   node tests/app/rewards-batch-a.test.js
const fs = require("fs");
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();
const read = (rel) => fs.readFileSync(path.join(H.SRC, rel), "utf8");

console.log("── promo codes past their expiry date");
const discounts = read("screens/MyDiscountScreen.js");
const fnSrc = discounts.match(/export const promoStatusOf = ([\s\S]*?\n\};)/)?.[1];
ok(!!fnSrc, "MyDiscountScreen has promoStatusOf");
// eslint-disable-next-line no-new-func
const promoStatusOf = new Function(`return ${fnSrc.replace(/;\s*$/, "")}`)();
const NOW = Date.parse("2026-12-16T10:00:00Z");
ok(promoStatusOf({ status: "active", expiresAt: "2026-12-15T10:00:00Z" }, NOW) === "expired", "active but past its expiry → expired");
ok(promoStatusOf({ status: "active", expiresAt: "2026-12-16T10:00:00Z" }, NOW) === "expired", "expiring this very moment → expired");
ok(promoStatusOf({ status: "active", expiresAt: "2026-12-20T10:00:00Z" }, NOW) === "active", "active and not expired → active");
ok(promoStatusOf({ status: "used", expiresAt: "2026-12-15T10:00:00Z" }, NOW) === "used", "a used code stays used");
ok(promoStatusOf({ status: "expired" }, NOW) === "expired" && promoStatusOf({ status: "active" }, NOW) === "active", "no expiry date: the stored status");
ok(promoStatusOf(null, NOW) === null && promoStatusOf({}, NOW) === null, "no code → null");
ok(/const promoStatus = promoStatusOf\(offerPromo\);/.test(discounts) &&
  /hasActivePromo: promoStatus === 'active',/.test(discounts) && /\n\s+promoStatus,\n/.test(discounts.replace(/\r/g, "")),
  "the discount list uses it for hasActivePromo and promoStatus (so tapping an expired code generates a new one)");
ok(/activePromoDetails: offerPromo \? \{ \.\.\.offerPromo, status: promoStatus \} : null/.test(discounts), "…and the code details shown carry the same status (the expired view appears)");

console.log("── rewards screen characters");
const rewards = read("engagement/screens/RewardsScreen.js");
ok(rewards.includes("`${voucher.startTime}–${voucher.endTime} Pakistan time`"), "voucher hours: 10:00–18:00 (en dash), not 10:00?18:00");
ok(rewards.includes("].filter(Boolean).join(' · ');"), "voucher terms are separated by · , not ?");
ok(rewards.includes("'Accepting…'") && rewards.includes("'Preparing…'"), "busy labels end in …, not ?");
ok(rewards.includes("{entry.name} · {entry.state}"), "wallet entries: name · state");
const stray = rewards.split(/\r?\n/).map((l, i) => [i + 1, l]).filter(([, l]) =>
  /\}\?\$\{|join\(' \? '\)|[a-z]ing\?'|\} \? \{/.test(l));
ok(stray.length === 0, "no other broken ? separators left", stray.map(([n]) => n).join(","));
ok(!/�/.test(rewards), "no replacement characters");

console.log("── student-shown voucher QR");
const api = read("engagement/api/engagementApi.js");
ok(!/voucherQr|\/qr`/.test(api), "engagementApi no longer calls GET /rewards/redemptions/:id/qr");
ok(/presentVoucherAtCounter/.test(api) && /\/counter`/.test(api), "the counter flow (student scans the brand's QR) is still there");
const callers = [];
const walk = (dir) => { for (const f of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, f.name); if (f.isDirectory()) walk(p); else if (/\.(js|jsx|ts|tsx)$/.test(f.name) && /voucherQr\(|redemptions\/\$\{[^}]+\}\/qr/.test(fs.readFileSync(p, "utf8"))) callers.push(path.relative(H.SRC, p)); } };
walk(H.SRC);
ok(callers.length === 0, "nothing in the app calls it", callers.join(", "));

done();
