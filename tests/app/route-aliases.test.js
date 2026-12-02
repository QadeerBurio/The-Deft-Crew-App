// fix/app-batch1: route names the server used to send (pushes, popups, missions) open the real screens.
//   Crew, RewardsScreen → Points (the crew: points, levels, referrals); ExchangeScreen → Exchange
//   node tests/app/route-aliases.test.js
const path = require("path");
const H = require("./harness");
const { ok, done } = H.counter();
global.__DEV__ = false;

(async () => {
  const load = H.loader({});
  const routes = load(path.join(H.SRC, "navigation/routes.js"));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  ok(same(routes.pathTo("Crew", { tierId: "gold" }), routes.pathTo("Points", { tierId: "gold" })) && routes.pathTo("Crew") !== null, "Crew opens Points (with its params)");
  ok(same(routes.pathTo("RewardsScreen", {}), routes.pathTo("Points", {})), "RewardsScreen opens Points");
  ok(same(routes.pathTo("ExchangeScreen", {}), routes.pathTo("Exchange", {})) && routes.pathTo("Exchange") !== null, "ExchangeScreen opens Exchange");
  ok(routes.pathTo("Rewards") !== null && !same(routes.pathTo("Rewards"), routes.pathTo("Points")), "the real Rewards screen is untouched");
  ok(routes.pathTo("NoSuchScreen") === null, "an unknown name still opens nothing");
  ok(Object.keys(routes.ROUTE_ALIASES).every((k) => !routes.HOME_STACK.includes(k) && !routes.PROFILE.includes(k) && !routes.TABS.includes(k) && !routes.ROOT.includes(k)), "an alias never shadows a registered screen");
  const sent = [];
  ok(routes.navigateAnywhere({ isReady: () => true, getRootState: () => ({ routes: [{ name: "Drawer" }] }), navigate: (...a) => sent.push(a) }, "Crew", {}) === true && sent.length === 1, "navigateAnywhere follows the alias (the popup's 'view rewards')");
  done();
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
