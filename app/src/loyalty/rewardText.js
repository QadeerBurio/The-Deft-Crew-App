// app/src/loyalty/rewardText.js (fix/loyalty-boxes D3): the words around a waiting reward, shared by the brand's
// loyalty card and "my loyalty".
//   rewardUseBy(reward)   "use by 14 Feb" for a reward with an end date ("" for older rewards: they have none)
//   HOW_TO_USE      how a student uses it (the brand applies it at the counter)
export const rewardUseBy = (r) => (r?.expiresAt ? `use by ${new Date(r.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : "");
export const HOW_TO_USE = "how to use it: show your tdc qr at the counter on your next visit. the brand applies the reward to your bill; you don't need a code.";
