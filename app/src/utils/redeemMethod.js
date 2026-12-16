// How a student redeems (feat/redeem-method), worded the same on every card.
//   reward / saved code: the server's redeemMethod; an older server sends none, so it follows from the voucher type
//                        (a QR brand voucher is scanned at the counter, anything else is a code)
//   offer:               in-store = QR at counter, online = promo code, or both
export const REDEEM_LABELS = { qr: 'QR at counter', code: 'Promo code' };

export const rewardRedeemMethod = (r) => r?.redeemMethod
  || (Number((r?.snapshot?.voucher ?? r?.voucher)?.version) === 2 || r?.voucherCampaign ? 'qr' : 'code');

export const rewardRedeemsBy = (r) => `Redeems by: ${REDEEM_LABELS[rewardRedeemMethod(r)]}`;

export const offerRedeemMethods = (o) => [o?.isInStore && 'qr', o?.isOnline && 'code'].filter(Boolean);

export const offerRedeemsBy = (o) => {
  const labels = offerRedeemMethods(o).map((m) => REDEEM_LABELS[m]);
  return labels.length ? `Redeems by: ${labels.join(' or ')}` : '';
};
