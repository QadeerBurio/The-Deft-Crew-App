// app/src/engagement/screens/RewardsScreen.js
// Modern design · WHITE #ffffff · GOLD #f9c349 · BLACK #0f0f0f
// Live ledger + recent activity + View All modal + CSV export.

import LoadingRing from "../../ui/LoadingRing";
import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  AccessibilityInfo,
  Animated,
  Easing,
  Alert,
  RefreshControl,
  Modal,
  FlatList,
  Share,
} from 'react-native';
import RemoteImage from "../../ui/RemoteImage";
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import * as FileSystem from 'expo-file-system/legacy'; // SDK 54: the old API lives here
import * as Sharing from 'expo-sharing';
import engagementApi from '../api/engagementApi';
import { useEngagement } from '../hooks/useEngagement';
import { success as hapticSuccess, warn, pop } from '../utils/haptics';

import { CameraView, useCameraPermissions } from "expo-camera";
import CameraAccess, { EVENT_QR_REASON, COUNTER_QR_REASON } from "../../components/CameraAccess";
// the unlock code, gift code, birthday and gift e-mail fields stay above the keyboard (fix/app-suite-green), the
// project's pattern (RegisterSheet, JobApplicationForm): react-native-keyboard-controller, KeyboardProvider in App.js
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { color as T, font as F, MAX_FONT_SCALE } from "../../theme/tokens";
import { ScreenHeader, HeaderIconButton } from "../../ui";
import { brandLogoUrl, fixLegacyImageUrl, imageUrl } from "../../utils/imageUrl";
import { copyToClipboard } from "../../utils/clipboard";
import { plainError } from "../../utils/plainError";
import { rewardRedeemsBy, rewardRedeemMethods } from "../../utils/redeemMethod";
const GOLD = T.yellow;
const BLACK = T.ink;
const WHITE = T.white;

function RewardBrandOption({ brand, onChoose }) {
  const offerImage = fixLegacyImageUrl(imageUrl(brand.offerImage));
  const logo = fixLegacyImageUrl(brandLogoUrl(brand.logo));
  const [failedImages, setFailedImages] = useState([]);
  const picture = [offerImage, logo].find((url) => url && !failedImages.includes(url));
  const unavailable = brand.claimed || brand.stockLeft === 0;
  const status = brand.claimed ? "Claim limit reached" : brand.stockLeft === 0 ? "Sold out"
    : brand.stockLeft != null ? brand.stockLeft + " left" : null;
  const benefit = benefitLabel(brand.benefit);
  return (
    <TouchableOpacity style={R.brandCard} disabled={unavailable} accessibilityRole="button"
      accessibilityState={{ disabled: !!unavailable }} onPress={onChoose} activeOpacity={0.82}>
      <View style={R.brandTop}>
        <View style={R.brandLogoTile}>
          {picture ? (
            <RemoteImage source={{ uri: picture }} style={R.brandLogo} size="logo"
              resizeMode={picture === offerImage ? "cover" : "contain"}
              placeholder={null} accessible={false} onError={() => setFailedImages((urls) => [...urls, picture])} />
          ) : <Ionicons name="storefront-outline" size={26} color={T.ink} />}
        </View>
        <View style={R.brandTitleGroup}>
          <Text style={R.brandName} maxFontSizeMultiplier={MAX_FONT_SCALE}>{brand.name}</Text>
          {!!benefit && <Text style={R.brandBenefit} maxFontSizeMultiplier={MAX_FONT_SCALE}>{benefit}</Text>}
        </View>
        {!unavailable && <View style={R.brandArrow}><Ionicons name="chevron-forward" size={17} color={T.ink} /></View>}
      </View>
      {(!!brand.terms || !!status) && (
        <View style={R.brandDetails}>
          {!!brand.terms && <Text style={R.brandTerms} maxFontSizeMultiplier={MAX_FONT_SCALE}>{brand.terms}</Text>}
          {!!status && (
            <View style={[R.brandStatus, unavailable && R.brandStatusOff]}>
              <Text style={[R.brandStatusText, unavailable && R.brandStatusTextOff]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{status}</Text>
            </View>
          )}
        </View>
      )}
    </TouchableOpacity>
  );
}

const RECENT_LIMIT = 10;
const PAGE_SIZE = 200;

const claimLabel = (reward) => reward.claimMode === 'free' ? 'Free to claim' : `${reward.costPoints.toLocaleString()} Crew Points`;
const benefitLabel = (benefit) => benefit?.kind === 'percent' ? `${benefit.value}% off${benefit.maxDiscountAmount != null ? `, up to PKR ${benefit.maxDiscountAmount.toLocaleString('en-PK')} off` : ''}${benefit.minBillAmount != null ? ` on bills of PKR ${benefit.minBillAmount.toLocaleString()} or more` : ''}${benefit.maxBillAmount != null ? ` on the first PKR ${benefit.maxBillAmount.toLocaleString()}` : ''}`
  : benefit?.kind === 'amount' ? `PKR ${benefit.value.toLocaleString()} off`
        : benefit?.kind === 'item' ? `Free item: ${benefit.item}`
      : benefit?.kind === 'bogo' ? `Buy ${benefit.buyQty}, get ${benefit.getQty} free: ${benefit.item}`
        : benefit?.kind === 'combo' ? `${benefit.item || 'Combo'} for PKR ${benefit.value}`
          : benefit?.kind === 'cashback' ? `${benefit.value} Crew Points cashback` : benefit?.item || '';

const voucherTerms = (voucher) => {
  if (!voucher) return '';
  const days = voucher.weekdays?.map(day => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][day]);
  return [
    voucher.minimumOrder ? `Minimum order PKR ${voucher.minimumOrder.toLocaleString('en-PK')}` : null,
    voucher.orderModes?.length ? voucher.orderModes.map(mode => ({ dine_in: 'Dine-in', takeaway: 'Takeaway', delivery: 'Delivery' }[mode])).join(', ')
      : voucher.dineInOnly ? 'Dine-in only' : null,
    voucher.regularDiscountPercent ? `Can be combined with the agreed ${voucher.regularDiscountPercent}% counter discount` : 'Cannot be combined with other offers',
    voucher.eligibleItems?.length ? `Eligible: ${voucher.eligibleItems.join(', ')}` : null,
    voucher.excludedItems?.length ? `Excluded: ${voucher.excludedItems.join(', ')}` : null,
    days?.length ? days.join(', ') : null,
    voucher.blackoutDates?.length ? `Unavailable on ${voucher.blackoutDates.join(', ')}` : null,
    voucher.startTime ? `${voucher.startTime}–${voucher.endTime} Pakistan time` : null,
    voucher.branches?.length ? voucher.branches.map(branch => branch.name).join(', ')
      : voucher.branchIds?.length ? 'Selected branches only' : null,
  ].filter(Boolean).join(' · ');
};

const rewardBrandLabel = (reward) => reward.brands?.length
  ? reward.brands.map(brand => brand.name).filter(Boolean).join(', ')
  : reward.brand?.name || (reward.voucherCampaign ? 'Voucher campaign' : 'All brands');

const savedRewardStatus = (item) =>
  item.status === 'active' && Date.parse(item.expiresAt) <= Date.now() ? 'expired' : item.status;

const rewardExpiry = (value) => {
  const date = new Date(value);
  return value && Number.isFinite(date.getTime())
    ? date.toLocaleString('en-PK', {
        timeZone: 'Asia/Karachi', day: 'numeric', month: 'short', year: 'numeric',
        hour: 'numeric', minute: '2-digit',
      }) + ' PKT'
    : '';
};

const LEVELS = [
  { id: 'member',              label: 'member',              min: 0 },
  { id: 'deft rookie',         label: 'deft rookie',         min: 300 },
  { id: 'deft main character', label: 'deft main character', min: 1000 },
  { id: 'deft pro',            label: 'deft pro',            min: 3000 },
  { id: 'deft goat',           label: 'deft goat',           min: 6000 },
  { id: 'founder circle',      label: 'founder circle',      min: 10000 },
];

// ─── Reason → icon + label + detail ──────────────────────────────────
// Full-reason keys checked BEFORE prefix keys.
const REASON_MAP = {
  // Earn: missions
  mission_sorted:      { icon: 'trophy-outline',                label: 'mission sorted',     detail: 'sorted a card' },
  fully_sorted:        { icon: 'checkmark-done-outline',        label: 'fully sorted',       detail: 'all 8 missions complete' },

  // Earn: streaks
  streak_milestone:    { icon: 'flame-outline',                 label: 'streak milestone',   detail: '7 / 30 / 100 day streak' },

  // Earn: referrals (full keys win)
  'referral:signup_bonus': { icon: 'person-add-outline',        label: 'friend joined',      detail: '+50 for the invite' },
  'referral:verified':     { icon: 'checkmark-circle-outline',  label: 'referral verified',  detail: 'friend sorted their first card' },
  'referral:welcome':      { icon: 'sparkles-outline',          label: 'welcome bonus',      detail: 'you joined via a friend' },
  'referral:welcome_bonus':{ icon: 'sparkles-outline',          label: 'welcome bonus',      detail: 'you joined via a friend' },
  referral:                { icon: 'share-social-outline',      label: 'referral bonus',     detail: 'friend joined or sorted' },

  // Earn: wallet / system
  welcome_bonus:       { icon: 'sparkles-outline',              label: 'welcome bonus',      detail: 'joined the crew' },
  admin_adjust:        { icon: 'construct-outline',             label: 'admin adjustment',   detail: 'manual change' },

  // Earn: badges (full keys)
  badge:               { icon: 'ribbon-outline',                label: 'badge unlocked',     detail: 'achievement bonus' },
  'badge:fully_sorted':{ icon: 'checkmark-done-outline',        label: 'fully sorted badge', detail: 'all 8 missions complete' },
  'badge:saved_5k':    { icon: 'cash-outline',                  label: 'saved 5k badge',     detail: 'kept money in your pocket' },
  'badge:saved_10k':   { icon: 'cash-outline',                  label: 'saved 10k badge',    detail: 'big saver' },
  'badge:streak_7':    { icon: 'flame-outline',                 label: '7-day badge',        detail: 'kept showing up' },
  'badge:streak_30':   { icon: 'flame-outline',                 label: '30-day badge',       detail: 'a month of consistency' },
  'badge:streak_100':  { icon: 'flame-outline',                 label: '100-day badge',      detail: 'unreal' },

  // Earn: social
  drop_reacted:        { icon: 'chatbubble-ellipses-outline',   label: "today's drop",       detail: 'reacted to the drop' },

  // Spend
  reward_redeemed:     { icon: 'gift-outline',                  label: 'reward redeemed',    detail: 'spent points' },
  reward_refund:       { icon: 'refresh-outline',               label: 'reward refund',      detail: 'points returned' },
};

const getReasonMeta = (reason) => {
  if (!reason) return { icon: 'star-outline', label: 'earned', detail: '' };
  if (REASON_MAP[reason]) return REASON_MAP[reason];
  const key = reason.split(':')[0];
  if (REASON_MAP[key]) return REASON_MAP[key];
  return { icon: 'star-outline', label: key.replace(/_/g, ' '), detail: '' };
};

// ─── CSV export ──────────────────────────────────────────────────────
const csvEscape = (v) => {
  if (v == null) return '';
  const s = String(v).replace(/"/g, '""');
  return /[",\n]/.test(s) ? `"${s}"` : s;
};

const buildCsv = (rows) => {
  const headers = ['Date', 'Reason', 'Detail', 'Delta (pts)', 'Balance After'];
  const lines = [headers.join(',')];
  for (const t of rows) {
    const meta = getReasonMeta(t.reason);
    lines.push([
      csvEscape(new Date(t.createdAt).toISOString()),
      csvEscape(meta.label),
      csvEscape(meta.detail),
      csvEscape(t.delta),
      csvEscape(t.balanceAfter ?? ''),
    ].join(','));
  }
  return lines.join('\n');
};

export default function RewardsScreen() {
  const navigation = useNavigation();
  const { params } = useRoute();
  const requestedRewardId = params?.rewardId;
  const { me, refresh } = useEngagement();

  const [rewards, setRewards] = useState([]);
  const [myRedemptions, setMyRedemptions] = useState([]);
  const [savedRewardsError, setSavedRewardsError] = useState(false);
  const [showSavedRewards, setShowSavedRewards] = useState(false);
  const [copiedCode, setCopiedCode] = useState(null);
  const [ledger, setLedger] = useState([]);
  const [ledgerCursor, setLedgerCursor] = useState(null);
  const [ledgerLoaded, setLedgerLoaded] = useState(false);
  const [ledgerFull, setLedgerFull] = useState(null);
  const [ledgerFullCursor, setLedgerFullCursor] = useState(null);
  const [ledgerFullLoading, setLedgerFullLoading] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(null);

  const [counterClaim, setCounterClaim] = useState(null);
  const [birthday, setBirthday] = useState(null);
  const [birthdayBusy, setBirthdayBusy] = useState(false);
  const [giftDraft, setGiftDraft] = useState(null);
  const [giftEmail, setGiftEmail] = useState('');
  const [giftToken, setGiftToken] = useState('');
  const [showGiftEntry, setShowGiftEntry] = useState(false);
  const [giftBusy, setGiftBusy] = useState(false);
  const [spinResult, setSpinResult] = useState(null);
  const [reduceMotion, setReduceMotion] = useState(true);
  const spinMotion = useRef(new Animated.Value(0)).current;
  const [scanCampaign, setScanCampaign] = useState(false);
  const [brandCredential, setBrandCredential] = useState(null);
  const [unlock, setUnlock] = useState(null);
  const [unlockCode, setUnlockCode] = useState('');
  const [cameraPermission, requestCameraPermission, recheckCameraPermission] = useCameraPermissions();
  const scannedUnlock = useRef(false);
  const [brandReward, setBrandReward] = useState(null);
  const [showAllModal, setShowAllModal] = useState(false);

  const balance = me?.points?.balance || 0;
  const lifetime = me?.points?.lifetime || 0;
  const levelId = me?.level?.id || me?.points?.level || 'member';

  const currentIdx = Math.max(0, LEVELS.findIndex((l) => l.id === levelId));
  const currentLevel = LEVELS[currentIdx] || LEVELS[0];
  const nextLevel = LEVELS[currentIdx + 1] || null;
  const pointsToNext = nextLevel ? Math.max(0, nextLevel.min - lifetime) : 0;
  const progressPct = nextLevel
    ? Math.min(1, (lifetime - currentLevel.min) / (nextLevel.min - currentLevel.min))
    : 1;

  // ─── Load ────────────────────────────────────────────────────────
  const load = useCallback(async () => {
    try {
      const [list, mine, led] = await Promise.all([
        engagementApi.getRewards().catch((e) => {
          console.log('[Rewards] rewards failed:', e?.message);
          return [];
        }),
        engagementApi.getMyRedemptions().catch(() => null),
        (async () => {
          try {
            const res = await engagementApi.getPointsLedger(null, PAGE_SIZE);
            console.log('[Rewards] ledger rows:', res?.items?.length || 0);
            return res;
          } catch (e) {
            console.log(
              '[Rewards] ledger failed:',
              e?.response?.status,
              e?.message
            );
            return { items: [], nextCursor: null };
          }
        })(),
      ]);

      setRewards(Array.isArray(list) ? list : []);
      setSavedRewardsError(!Array.isArray(mine));
      if (Array.isArray(mine)) setMyRedemptions(mine);

      const items = Array.isArray(led?.items)
        ? led.items
        : Array.isArray(led)
        ? led
        : [];
      setLedger(items);
      setLedgerCursor(led?.nextCursor || null);
      setLedgerLoaded(true);
    } catch (e) {
      console.log('[Rewards] load error:', e?.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, requestedRewardId]);

  useEffect(() => {
    if (!params?.usedRedemptionId) return;
    setCopiedCode(null);
    setRefreshing(true);
    setShowSavedRewards(true);
    load();
    navigation.setParams({ usedRedemptionId: undefined });
  }, [params?.usedRedemptionId, load, navigation]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    setLedgerLoaded(false);
    setLedgerFull(null);
    setLedgerFullCursor(null);
    refresh();
    load();
  }, [refresh, load]);

  // ─── Full ledger pagination ──────────────────────────────────────
  const loadFullLedgerFirstPage = useCallback(async () => {
    setLedgerFullLoading(true);
    try {
      const res = await engagementApi.getPointsLedger(null, PAGE_SIZE);
      const items = Array.isArray(res?.items) ? res.items : [];
      setLedgerFull(items);
      setLedgerFullCursor(res?.nextCursor || null);
    } catch (e) {
      console.log('[Rewards] full ledger error:', e?.message);
      setLedgerFull([]);
      setLedgerFullCursor(null);
    } finally {
      setLedgerFullLoading(false);
    }
  }, []);

  const loadFullLedgerMore = useCallback(async () => {
    if (!ledgerFullCursor || ledgerFullLoading) return;
    setLedgerFullLoading(true);
    try {
      const res = await engagementApi.getPointsLedger(ledgerFullCursor, PAGE_SIZE);
      const more = Array.isArray(res?.items) ? res.items : [];
      setLedgerFull((prev) => [...(prev || []), ...more]);
      setLedgerFullCursor(res?.nextCursor || null);
    } catch (e) {
      console.log('[Rewards] full ledger more error:', e?.message);
    } finally {
      setLedgerFullLoading(false);
    }
  }, [ledgerFullCursor, ledgerFullLoading]);

  const openViewAll = useCallback(() => {
    pop();
    setShowAllModal(true);
    if (ledgerFull === null) loadFullLedgerFirstPage();
  }, [ledgerFull, loadFullLedgerFirstPage]);

  // ─── CSV export ──────────────────────────────────────────────────
  const exportCsv = useCallback(async () => {
    const rows = ledgerFull || ledger || [];
    if (rows.length === 0) {
      Alert.alert('nothing to export', 'no transactions yet.');
      return;
    }

    try {
      const csv = buildCsv(rows);
      const filename = `tdc-points-${Date.now()}.csv`;
      const fileUri = `${FileSystem.cacheDirectory}${filename}`;

      await FileSystem.writeAsStringAsync(fileUri, csv, {
        encoding: FileSystem.EncodingType.UTF8,
      });

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, {
          mimeType: 'text/csv',
          dialogTitle: 'export your transactions',
          UTI: 'public.comma-separated-values-text',
        });
      } else {
        await Share.share({ message: csv, title: filename });
      }
    } catch (e) {
      console.log('[Rewards] export error:', e?.message);
      Alert.alert('export failed', plainError(e, "couldn't export. please try again."));
    }
  }, [ledgerFull, ledger]);

  // ─── Earn breakdown — group by FULL reason ───────────────────────
  const { earnByReason, totalEarned, totalSpent } = useMemo(() => {
    const earned = {};
    let earnedSum = 0;
    let spentSum = 0;

    for (const t of ledger) {
      const delta = Number(t.delta) || 0;
      if (delta > 0) {
        const key = t.reason || 'other'; // full reason, not split
        if (!earned[key]) earned[key] = { count: 0, total: 0 };
        earned[key].count += 1;
        earned[key].total += delta;
        earnedSum += delta;
      } else if (delta < 0) {
        spentSum += Math.abs(delta);
      }
    }

    return { earnByReason: earned, totalEarned: earnedSum, totalSpent: spentSum };
  }, [ledger]);

  const breakdownRows = useMemo(() => {
    const rows = Object.entries(earnByReason)
      .map(([reason, stats]) => ({
        reason,
        meta: getReasonMeta(reason),
        count: stats.count,
        total: stats.total,
      }))
      .sort((a, b) => b.total - a.total);

    console.log(
      '[Rewards] earn rows:',
      rows.map((r) => `${r.reason}=${r.total}`).join(' | ') || '(none)'
    );
    return rows;
  }, [earnByReason]);

  const recentLedger = useMemo(
    () => (ledger || []).slice(0, RECENT_LIMIT),
    [ledger]
  );

  // ─── Redeem ──────────────────────────────────────────────────────
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted) setReduceMotion(value); }).catch(() => {});
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { mounted = false; listener.remove(); };
  }, []);

  const revealSpin = (title) => {
    setSpinResult({ title, ready: reduceMotion });
    if (reduceMotion) return;
    spinMotion.setValue(0);
    Animated.timing(spinMotion, { toValue: 1, duration: 850, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(({ finished }) => {
      if (finished) setSpinResult(current => current ? { ...current, ready: true } : null);
    });
  };

  const onRedeem = async (reward, brand, credential) => {
    if (busy) return;
    if ((reward.requiresBrand || reward.redemptionMode === 'per_brand') && !brand) {
      setBrandCredential(credential || null);
      setBrandReward(reward);
      return;
    }
    setBrandReward(null);
    if (['promo', 'event_qr'].includes(reward.distribution) && !credential) {
      scannedUnlock.current = false;
      setUnlockCode('');
      setUnlock({ reward, brand });
      return;
    }
    setUnlock(null);
    setBusy(reward._id);
    pop();
    try {
      if (reward.distribution === 'draw') {
        await engagementApi.enterVoucherDraw(reward._id);
        hapticSuccess();
        await load();
        Alert.alert('Draw entry confirmed', 'If you win, your voucher will appear in My rewards.');
        return;
      }
      const res = reward.voucherCampaign
        ? await engagementApi.claimVoucherCampaign(reward._id, brand?._id, credential)
        : await engagementApi.redeemReward(reward._id, brand?._id);
      const redeemed = res?.redemption;
      if (redeemed?._id) {
        setMyRedemptions((items) => [
          { ...redeemed, rewardBrand: brand, snapshot: redeemed.snapshot || { title: reward.title, benefit: brand?.benefit || reward.benefit, terms: brand?.terms, voucher: reward.voucher }, status: redeemed.status || 'active' },
          ...items.filter((item) => item._id !== redeemed._id),
        ]);
      }
      hapticSuccess();
      setCopiedCode(null);
      if (reward.distribution === 'spin' && redeemed?.snapshot?.title) revealSpin(redeemed.snapshot.title);
      else setShowSavedRewards(true);
      await Promise.allSettled([refresh(), load()]);
      setLedgerFull(null);
      setLedgerFullCursor(null);
    } catch (e) {
      warn();
      Alert.alert(
        'redeem failed',
        plainError(e, "please try again.")
      );
    } finally {
      setBusy(null);
    }
  };

  const featuredReward = requestedRewardId
    ? rewards.find(item => String(item._id) === String(requestedRewardId))
    : null;
  const featuredCanRedeem = featuredReward && featuredReward.canRedeem !== false &&
    featuredReward.stockLeft !== 0 && balance >= featuredReward.costPoints;

  const activeRewardCount = myRedemptions.filter((item) => savedRewardStatus(item) === 'active').length;
  const savedRewards = [...myRedemptions].sort(
    (left, right) => Number(savedRewardStatus(right) === 'active') - Number(savedRewardStatus(left) === 'active')
  );

  async function editBirthday() {
    setBirthdayBusy(true);
    try {
      const result = await engagementApi.getVoucherBirthday();
      setBirthday(result.birthday || '');
    } catch (error) {
      Alert.alert('Could not load birthday preferences', plainError(error, 'Please try again.'));
    } finally {
      setBirthdayBusy(false);
    }
  }

  async function saveBirthday(value) {
    setBirthdayBusy(true);
    try {
      await engagementApi.setVoucherBirthday(value);
      setBirthday(null);
    } catch (error) {
      Alert.alert('Could not save birthday preferences', plainError(error, 'Enter a valid month and day.'));
    } finally {
      setBirthdayBusy(false);
    }
  }

  async function shareGift() {
    if (!giftDraft || giftBusy || !giftEmail.trim()) return;
    setGiftBusy(true);
    try {
      const { token } = await engagementApi.createVoucherGift(giftDraft, giftEmail.trim());
      await Share.share({ message: `I?m giving you a voucher on tdc. Sign in with the email I invited, then open My rewards and choose Accept a gift.

Gift code: ${token}

https://go.gettdc.pk` });
      setGiftDraft(null);
      setGiftEmail('');
    } catch (error) {
      Alert.alert('Could not share the gift', plainError(error, 'Please try again.'));
    } finally {
      setGiftBusy(false);
    }
  }

  async function cancelGiftInvite(id) {
    setGiftBusy(true);
    try {
      await engagementApi.cancelVoucherGift(id);
      setGiftDraft(null);
      setGiftEmail('');
      Alert.alert('Gift invitation cancelled', 'You can still use the voucher at the counter.');
    } catch (error) {
      Alert.alert('Could not cancel the invitation', plainError(error, 'Refresh My rewards and try again.'));
    } finally {
      setGiftBusy(false);
    }
  }

  async function acceptGift() {
    if (giftBusy || !giftToken.trim()) return;
    const token = /gift code:\s*([A-Za-z0-9_-]{24})(?![A-Za-z0-9_-])/i.exec(giftToken)?.[1] || giftToken.trim();
    if (!/^[A-Za-z0-9_-]{24}$/.test(token)) {
      Alert.alert('Check the gift code', 'Paste the invitation message or its 24-character code.');
      return;
    }
    setGiftBusy(true);
    try {
      const result = await engagementApi.acceptVoucherGift(token);
      setGiftToken('');
      setShowGiftEntry(false);
      await load();
      Alert.alert('Gift added', `${result.title} is ready in My rewards.`);
    } catch (error) {
      Alert.alert('Could not accept the gift', plainError(error, 'Check your verified email and the gift code.'));
    } finally {
      setGiftBusy(false);
    }
  }

  const copyRewardCode = async (code) => {
    if (await copyToClipboard(code)) {
      setCopiedCode(code);
    } else {
      Alert.alert('Could not copy', 'You can show the code directly from this screen.');
    }
  };

  // ─── Render ──────────────────────────────────────────────────────
  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScreenHeader
        title="rewards"
        onBack={() => navigation.goBack()}
        right={
          <HeaderIconButton label="refresh rewards" onPress={onRefresh}>
            {refreshing ? (
              <LoadingRing size="small" />
            ) : (
              <Ionicons name="refresh" size={19} color={T.ink} />
            )}
          </HeaderIconButton>
        }
      />

      {loading ? (
        <View style={styles.center}>
          <LoadingRing />
          <Text style={styles.loadingText}>loading rewards…</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={T.ink}
              colors={[T.ink]}
            />
          }
        >
          {/* BALANCE (yellow, Rewards design) */}
          <View style={R.section}>
            <View style={R.balance}>
              <View style={{ flex: 1 }}>
                <Text style={R.balanceLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>your balance</Text>
                <Text style={R.balanceValue} maxFontSizeMultiplier={MAX_FONT_SCALE}>{balance.toLocaleString()}</Text>
                <Text style={R.balanceSub} maxFontSizeMultiplier={MAX_FONT_SCALE}>points ready to spend</Text>
                <Text style={R.balanceMeta} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                  {currentLevel.label} · lifetime {lifetime.toLocaleString()} pts
                </Text>
              </View>
              <View style={R.balanceIcon}>
                <MaterialCommunityIcons name="gift-outline" size={30} color={GOLD} />
              </View>
            </View>
            {nextLevel ? (
              <View style={R.progressWrap}>
                <View style={R.progressBar}>
                  <View style={[R.progressFill, { width: `${Math.round(progressPct * 100)}%` }]} />
                </View>
                <Text style={R.progressText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                  {pointsToNext.toLocaleString()} pts to <Text style={R.bold}>{nextLevel.label}</Text>
                </Text>
              </View>
            ) : (
              <Text style={R.progressText}>{"you've hit the top. legend."}</Text>
            )}
          </View>

          <View style={R.section}>
            <TouchableOpacity
              style={R.savedEntry}
              accessibilityRole="button"
              accessibilityLabel={`My rewards, ${activeRewardCount} active codes`}
              onPress={() => { setCopiedCode(null); setRefreshing(true); setShowSavedRewards(true); load(); }}
            >
              <View style={R.savedIcon}><MaterialCommunityIcons name="ticket-percent-outline" size={22} color={T.ink} /></View>
              <View style={R.savedEntryText}>
                <Text style={R.savedTitle}>My rewards</Text>
                <Text style={R.savedText}>{activeRewardCount
                  ? `${activeRewardCount} active ${activeRewardCount === 1 ? 'code' : 'codes'} ready to show`
                  : 'Find and show your saved reward codes'}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={T.ink} />
            </TouchableOpacity>
          </View>

          <View style={R.section}>
            <TouchableOpacity style={R.savedEntry} accessibilityRole="button" onPress={() => {
              scannedUnlock.current = false;
              setScanCampaign(true);
            }}>
              <View style={R.savedIcon}><Ionicons name="qr-code-outline" size={22} color={T.ink} /></View>
              <View style={R.savedEntryText}><Text style={R.savedTitle}>Scan event reward QR</Text>
                <Text style={R.savedText}>Unlock a reward from a QR displayed at an event.</Text></View>
              <Ionicons name="chevron-forward" size={20} color={T.ink} />
            </TouchableOpacity>
          </View>
          {!!requestedRewardId && (
            <View style={R.section}>
              <View style={R.featuredReward}>
                {featuredReward?.image && <RemoteImage source={{ uri: featuredReward.image }} style={R.featuredImage} size="card" resizeMode="cover" />}
                <Text style={R.h2} accessibilityRole="header">{featuredReward?.title || 'Reward unavailable'}</Text>
                <Text style={R.savedText}>{featuredReward
                  ? `${rewardBrandLabel(featuredReward)} · ${claimLabel(featuredReward)}`
                  : 'This reward is no longer available to your account.'}</Text>
                {!!featuredReward?.voucher && <Text style={R.savedText}>{voucherTerms(featuredReward.voucher)}</Text>}
                {!!featuredReward?.benefit && <Text style={R.savedTitle}>{benefitLabel(featuredReward.benefit)}</Text>}
                {!!featuredReward?.description && <Text style={R.savedText}>{featuredReward.description}</Text>}
                {!!featuredReward && (
                  <TouchableOpacity
                    style={[R.savedCopy, !featuredCanRedeem && R.redeemOff]}
                    disabled={!featuredCanRedeem || !!busy}
                    accessibilityRole="button"
                    onPress={() => Alert.alert(
                      'Redeem reward?',
                      featuredReward.claimMode === 'free' ? `Claim ${featuredReward.title} for free?` : `Use ${claimLabel(featuredReward)} for ${featuredReward.title}?`,
                      [{ text: 'Cancel', style: 'cancel' }, { text: 'Redeem', onPress: () => onRedeem(featuredReward) }]
                    )}
                  >
                    <Text style={R.savedTitle}>{busy === featuredReward._id ? 'Redeeming...' : featuredCanRedeem ? 'Redeem reward' : 'Unavailable to redeem'}</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity accessibilityRole="button" style={R.featuredDismiss} onPress={() => navigation.setParams({ rewardId: undefined })}>
                  <Text style={R.savedText}>Browse all rewards</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* SPEND YOUR POINTS */}
          <View style={R.section}>
            <Text style={R.h2} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
              spend your points<Text style={{ color: GOLD }}>.</Text>
            </Text>
          </View>
          {rewards.length === 0 ? (
            <View style={[R.section, { paddingTop: 10 }]}>
              <View style={R.emptyCard}>
                <Text style={R.emptyTitle}>no rewards yet.</Text>
                <Text style={R.emptySub}>keep earning — new drops every week.</Text>
              </View>
            </View>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={R.perkRail}>
              {rewards.map((r) => {
                const affordable = balance >= r.costPoints;
                const busyThis = busy === r._id;
                const stockLeft = typeof r.stockLeft === 'number' ? r.stockLeft : null;
                const soldOut = stockLeft !== null && stockLeft <= 0;
                const limitReached = r.redemptionMode === 'per_brand' ? !r.brands?.some(brand => !brand.claimed) : (r.perUserLimit ?? 1) > 0 && (r.userRedeemed ?? 0) >= (r.perUserLimit ?? 1);
                const unavailable = !affordable || soldOut || limitReached || r.canRedeem === false;
                const disabled = busyThis || unavailable;
                const actionLabel = r.entered ? 'entered' : soldOut ? 'sold out' : limitReached ? 'limit reached' : unavailable ? 'locked' : (r.requiresBrand || r.redemptionMode === 'per_brand') ? 'choose a brand' : r.distribution === 'draw' ? 'enter draw' : r.distribution === 'spin' ? 'spin to reveal' : 'redeem';
                return (
                  <View key={r._id} style={R.perk}>
                    <View style={R.perkImage}>
                      {r.image ? (
                        <RemoteImage source={{ uri: r.image }} style={R.perkImg} resizeMode="cover" size="card" />
                      ) : (
                        <MaterialCommunityIcons name="gift-outline" size={24} color={T.textMuted} />
                      )}
                    </View>
                    <Text style={R.perkBrand} numberOfLines={1}>{rewardBrandLabel(r)}</Text>
                    {r.personal && <Text style={R.perkPersonal}>Just for you</Text>}
                    <Text style={R.perkTitle} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>{r.title}</Text>
                    <Text style={R.savedText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{rewardRedeemsBy(r)}</Text>
                    {!!r.voucher && <Text style={R.savedText}>{voucherTerms(r.voucher)}</Text>}
                    {!!r.benefit && <Text style={R.savedText} numberOfLines={2}>{benefitLabel(r.benefit)}</Text>}
                    <View style={R.perkMeta}>
                      <View style={R.costPill}>
                        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={R.costPillText}>{r.claimMode === 'free' ? 'Free' : `${r.costPoints.toLocaleString()} pts`}</Text>
                      </View>
                      {stockLeft !== null && (
                        <Text style={R.stock}>{soldOut ? 'sold out' : `${stockLeft} left`}</Text>
                      )}
                    </View>
                    <TouchableOpacity
                      style={[R.redeem, unavailable && R.redeemOff]}
                      disabled={disabled}
                      onPress={() => onRedeem(r)}
                      activeOpacity={0.85}
                      accessibilityRole="button"
                      accessibilityLabel={unavailable ? actionLabel : `redeem ${r.title}`}
                    >
                      {busyThis ? (
                        <LoadingRing size="small" color={T.ink} />
                      ) : (
                        <Text style={[R.redeemText, unavailable && R.redeemTextOff]}>
                          {actionLabel}
                        </Text>
                      )}
                    </TouchableOpacity>
                  </View>
                );
              })}
            </ScrollView>
          )}

          {/* RECENT ACTIVITY */}
          {recentLedger.length > 0 && (
            <View style={R.section}>
              <View style={R.rowBetween}>
                <Text style={R.h2} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
                  recent activity<Text style={{ color: GOLD }}>.</Text>
                </Text>
                <TouchableOpacity onPress={openViewAll} hitSlop={10} accessibilityRole="button" accessibilityLabel="view all transactions">
                  <Text style={R.link}>view all</Text>
                </TouchableOpacity>
              </View>
              <View style={R.list}>
                {recentLedger.map((t, i) => {
                  const meta = getReasonMeta(t.reason);
                  const isSpend = Number(t.delta) < 0;
                  return (
                    <View key={t._id || i} style={[R.txRow, i > 0 && R.txLine]}>
                      <View style={R.txIcon}>
                        <Ionicons name={isSpend ? 'gift-outline' : meta.icon} size={15} color={T.ink} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={R.txLabel} numberOfLines={1}>{isSpend ? 'reward redeemed' : meta.label}</Text>
                        <Text style={R.txWhen}>
                          {new Date(t.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                        </Text>
                      </View>
                      <Text style={[R.txPts, { color: isSpend ? T.ink : T.success }]}>
                        {t.delta >= 0 ? `+${t.delta}` : t.delta}
                      </Text>
                    </View>
                  );
                })}
              </View>
              <TouchableOpacity onPress={exportCsv} style={R.export} accessibilityRole="button" accessibilityLabel="export csv or excel">
                <Text style={R.exportText}>export csv / excel</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* HOW YOU EARNED */}
          <View style={R.section}>
            <Text style={R.h2} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
              how you earned<Text style={{ color: GOLD }}>.</Text>
            </Text>
            {!ledgerLoaded ? (
              <View style={R.emptyCard}><LoadingRing /></View>
            ) : breakdownRows.length === 0 ? (
              <View style={R.emptyCard}>
                <Text style={R.emptyTitle}>no earnings yet.</Text>
                <Text style={R.emptySub}>sort your first mission to start earning.</Text>
              </View>
            ) : (
              <View style={R.list}>
                {breakdownRows.map((row, i) => (
                  <View key={row.reason} style={[R.txRow, i > 0 && R.txLine]}>
                    <View style={[R.txIcon, row.reason.startsWith('referral') && { backgroundColor: T.yellowSoft }]}>
                      <Ionicons name={row.meta.icon} size={15} color={T.ink} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={R.txLabel} numberOfLines={1}>{row.meta.label}</Text>
                      <Text style={R.txWhen} numberOfLines={1}>
                        {row.count} {row.count === 1 ? 'time' : 'times'}
                        {row.meta.detail ? ` · ${row.meta.detail}` : ''}
                      </Text>
                    </View>
                    <Text style={[R.txPts, { color: T.success }]}>+{row.total}</Text>
                  </View>
                ))}
                <View style={[R.txRow, R.txLine]}>
                  <View style={{ flex: 1 }}>
                    <Text style={R.txLabel}>net total</Text>
                    <Text style={R.txWhen}>earned {totalEarned} · spent {totalSpent}</Text>
                  </View>
                  <Text style={R.txPts}>{(totalEarned - totalSpent).toLocaleString()}</Text>
                </View>
              </View>
            )}
          </View>

          <View style={{ height: 40 }} />
        </ScrollView>
      )}

      <Modal visible={!!spinResult} transparent animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={() => setSpinResult(null)}>
        <View style={R.spinBackdrop}>
          <View style={R.spinCard} accessibilityViewIsModal>
            <Animated.View style={{ transform: [{ rotate: spinMotion.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '1080deg'] }) }] }}>
              <Ionicons name="gift" size={48} color={T.ink} />
            </Animated.View>
            <Text style={R.savedTitle} accessibilityLiveRegion="polite">
              {spinResult?.ready ? spinResult.title : 'Revealing your voucher'}
            </Text>
            {spinResult?.ready && <TouchableOpacity style={R.savedCopy} accessibilityRole="button" onPress={() => {
              setSpinResult(null);
              setShowSavedRewards(true);
            }}><Text style={R.savedTitle}>Open My rewards</Text></TouchableOpacity>}
            <TouchableOpacity onPress={() => setSpinResult(null)} accessibilityRole="button" style={R.savedCopy}>
              <Text style={R.savedText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      <Modal visible={scanCampaign} animationType="slide" onRequestClose={() => setScanCampaign(false)}>
        <SafeAreaView style={styles.modalContainer} edges={['top', 'bottom']}>
          <ScreenHeader title="Scan event reward QR" onBack={() => setScanCampaign(false)} />
          <Text style={R.walletNotice}>Point your camera at the event QR. To spend a saved voucher, show its QR to staff instead.</Text>
          {scanCampaign && (cameraPermission?.granted ? (
            <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={({ data }) => {
                if (scannedUnlock.current) return;
                const match = /^tdc-voucher-event:([a-f0-9]{24}):[A-Z0-9-]{6,40}$/i.exec(data);
                scannedUnlock.current = true;
                setScanCampaign(false);
                const reward = match && rewards.find(item => String(item._id) === match[1] && item.distribution === 'event_qr');
                if (!reward || reward.canRedeem === false) {
                  Alert.alert('Event reward unavailable', 'Refresh Rewards and try again. For an older QR, open the event campaign and scan from there.');
                  return;
                }
                onRedeem(reward, undefined, data);
              }} />
          ) : <CameraAccess permission={cameraPermission} onAllow={requestCameraPermission} onRecheck={recheckCameraPermission} reason={EVENT_QR_REASON} />)}
        </SafeAreaView>
      </Modal>
      <Modal visible={!!unlock} animationType="slide" onRequestClose={() => setUnlock(null)} presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalContainer} edges={['top', 'bottom']}>
          <ScreenHeader title={unlock?.reward.distribution === 'event_qr' ? 'Scan event QR' : 'Enter promo code'} onBack={() => setUnlock(null)} />
          {unlock?.reward.distribution === 'event_qr' ? (
            cameraPermission?.granted ? (
              <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={({ data }) => {
                  if (scannedUnlock.current || !data.startsWith('tdc-voucher-event:')) return;
                  scannedUnlock.current = true;
                  onRedeem(unlock.reward, unlock.brand, data);
                }} />
            ) : <CameraAccess permission={cameraPermission} onAllow={requestCameraPermission} onRecheck={recheckCameraPermission} reason={EVENT_QR_REASON} />
          ) : unlock && (
            <KeyboardAwareScrollView style={{ flex: 1 }} contentContainerStyle={R.savedList} keyboardShouldPersistTaps="handled" bottomOffset={24}>
              <TextInput value={unlockCode} onChangeText={setUnlockCode} autoCapitalize="characters" autoCorrect={false} maxLength={40}
                accessibilityLabel="Promo code" placeholder="Promo code" style={R.savedCard} />
              <TouchableOpacity style={R.savedCopy} disabled={!unlockCode.trim()} accessibilityRole="button"
                onPress={() => onRedeem(unlock.reward, unlock.brand, unlockCode.trim())}>
                <Text style={R.savedTitle}>Unlock voucher</Text>
              </TouchableOpacity>
            </KeyboardAwareScrollView>
          )}
        </SafeAreaView>
      </Modal>
      <Modal visible={!!brandReward} animationType="slide" onRequestClose={() => setBrandReward(null)} presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalContainer} edges={['top', 'bottom']}>
          <ScreenHeader title="Choose a brand" onBack={() => setBrandReward(null)} />
          <FlatList
            data={brandReward?.brands || []}
            keyExtractor={brand => String(brand._id)}
            contentContainerStyle={R.brandList}
            ListHeaderComponent={brandReward ? (
              <View style={R.brandIntro}>
                <View style={R.brandIntroIcon}><Ionicons name="gift-outline" size={22} color={T.ink} /></View>
                <View style={R.brandTitleGroup}>
                  <Text style={R.brandName} maxFontSizeMultiplier={MAX_FONT_SCALE}>{brandReward.title}</Text>
                  <Text style={R.brandTerms} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                    {brandReward.costPoints ? brandReward.costPoints.toLocaleString() + " Crew Points per claim" : "Free to claim"}
                  </Text>
                </View>
              </View>
            ) : null}
            ListEmptyComponent={<Text style={R.brandEmpty} maxFontSizeMultiplier={MAX_FONT_SCALE}>No brands are available for this reward.</Text>}
            renderItem={({ item }) => <RewardBrandOption brand={item} onChoose={() => onRedeem(brandReward, item, brandCredential)} />}
          />
        </SafeAreaView>
      </Modal>
      <Modal
        visible={showSavedRewards}
        animationType="slide"
        onRequestClose={() => { setCounterClaim(null); setShowSavedRewards(false); }}
        presentationStyle="pageSheet"
      >
        <SafeAreaView style={styles.modalContainer} edges={['top', 'bottom']}>
          <ScreenHeader
            title="My rewards"
            onBack={() => { setCounterClaim(null); setShowSavedRewards(false); }}
            right={<HeaderIconButton label="Refresh saved rewards" onPress={onRefresh}>
              {refreshing ? <LoadingRing /> : <Ionicons name="refresh" size={19} color={T.ink} />}
            </HeaderIconButton>}
          />
          {counterClaim ? (
            <View style={{ flex: 1 }}>
              <Text style={R.walletNotice}>Scan the QR on the brand counter screen. Staff will review and confirm your voucher.</Text>
              {cameraPermission?.granted ? (
                <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                  onBarcodeScanned={async ({ data }) => {
                    if (scannedUnlock.current || !data.startsWith('tdc-voucher:')) return;
                    scannedUnlock.current = true;
                    try {
                      await engagementApi.presentVoucherAtCounter(counterClaim, data);
                      setCounterClaim(null);
                      Alert.alert('Voucher sent to the counter', 'Staff must confirm before the voucher is used.');
                    } catch (error) {
                      setCounterClaim(null);
                      Alert.alert('Could not send the voucher', plainError(error, 'Ask staff for a fresh counter QR.'));
                    }
                  }} />
              ) : <CameraAccess permission={cameraPermission} onAllow={requestCameraPermission} onRecheck={recheckCameraPermission} reason={COUNTER_QR_REASON} />}
              <TouchableOpacity style={R.walletPrimary} accessibilityRole="button" onPress={() => setCounterClaim(null)}>
                <Text style={R.savedTitle}>Close scanner</Text>
              </TouchableOpacity>
            </View>
          ) : <FlatList
            data={savedRewards}
            keyExtractor={(item) => String(item._id || item.code)}
            // the list scrolls in a keyboard-aware view: the gift code, birthday and gift e-mail fields in it stay
            // above the keyboard (the library's way for a FlatList)
            renderScrollComponent={(props) => <KeyboardAwareScrollView {...props} keyboardShouldPersistTaps="handled" bottomOffset={24} />}
            contentContainerStyle={R.savedList}
            ListHeaderComponent={
              <View style={R.savedIntro}>
                <Text style={R.savedText}>Show your voucher QR or reward code to staff before it expires.</Text>
                <TouchableOpacity style={R.savedEntry} accessibilityRole="button" accessibilityState={{ expanded: showGiftEntry }}
                  onPress={() => { setBirthday(null); setShowGiftEntry(value => !value); }}>
                  <View style={R.savedIcon}><Ionicons name="gift-outline" size={21} color={T.ink} /></View>
                  <View style={R.savedEntryText}><Text style={R.savedTitle}>Accept a gift</Text><Text style={R.savedText}>Add a voucher someone sent you.</Text></View>
                  <Ionicons name={showGiftEntry ? 'chevron-up' : 'chevron-down'} size={18} color={T.ink} />
                </TouchableOpacity>
                {showGiftEntry && (
                  <View style={R.walletPanel}>
                    <Text style={R.savedText}>Enter the invitation code using the email address your sender invited.</Text>
                    <TextInput accessibilityLabel="Gift code" placeholder="Gift code" value={giftToken} onChangeText={setGiftToken}
                      autoCapitalize="none" autoCorrect={false} maxLength={600} style={R.savedCard} />
                    <TouchableOpacity style={R.savedCopy} accessibilityRole="button" disabled={giftBusy || !giftToken.trim()} onPress={acceptGift}>
                      <Text style={R.savedTitle}>{giftBusy ? 'Accepting…' : 'Confirm gift'}</Text>
                    </TouchableOpacity>
                  </View>
                )}
                {birthday === null ? (
                  <TouchableOpacity style={R.savedEntry} accessibilityRole="button" disabled={birthdayBusy} onPress={() => {
                    setShowGiftEntry(false);
                    editBirthday();
                  }}>
                    <View style={R.savedIcon}><Ionicons name="calendar-outline" size={21} color={T.ink} /></View>
                    <View style={R.savedEntryText}><Text style={R.savedTitle}>Birthday rewards</Text><Text style={R.savedText}>Opt in with your birth month and day.</Text></View>
                    <Ionicons name="chevron-down" size={18} color={T.ink} />
                  </TouchableOpacity>
                ) : (
                  <View style={R.walletPanel}>
                    <Text style={R.savedTitle}>Birthday rewards</Text>
                    <Text style={R.savedText}>Enter your month and day. If you qualify for an active birthday campaign, your voucher will appear here.</Text>
                    <TextInput accessibilityLabel="Birthday month and day" placeholder="MM-DD" value={birthday}
                      onChangeText={text => {
                        const digits = text.replace(/[^0-9]/g, "").slice(0, 4);
                        setBirthday(digits.length > 2 ? digits.slice(0, 2) + "-" + digits.slice(2) : digits);
                      }} keyboardType="number-pad" maxLength={5} style={R.savedCard} editable={!birthdayBusy} />
                    <TouchableOpacity style={R.savedCopy} accessibilityRole="button" disabled={birthdayBusy || birthday.length !== 5} onPress={() => saveBirthday(birthday)}>
                      <Text style={R.savedTitle}>Save birthday</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={R.savedCopy} accessibilityRole="button" disabled={birthdayBusy} onPress={() => saveBirthday(null)}>
                      <Text style={R.savedTitle}>Remove my birthday</Text>
                    </TouchableOpacity>
                    <TouchableOpacity accessibilityRole="button" onPress={() => setBirthday(null)} disabled={birthdayBusy}><Text style={R.savedText}>Cancel</Text></TouchableOpacity>
                  </View>
                )}
                {savedRewardsError && <Text accessibilityRole="alert" style={R.savedText}>Could not refresh saved codes. Tap refresh to try again.</Text>}
              </View>
            }
            ListEmptyComponent={refreshing ? <LoadingRing /> : !savedRewardsError && (
              <View style={R.emptyCard}>
                <Text style={R.emptyTitle}>No saved codes yet</Text>
                <Text style={R.emptySub}>Claim a reward, accept a gift, or receive a voucher from an eligible campaign.</Text>
              </View>
            )}
            renderItem={({ item }) => {
              const status = savedRewardStatus(item);
              const active = status === 'active';
              // how this code redeems (feat/redeem-methods): scan the brand's counter QR, show the code, or either
              const methods = rewardRedeemMethods(item);
              const canScan = methods.includes('qr');
              const canShowCode = methods.includes('code');
              const expiry = rewardExpiry(item.expiresAt);
              return (
                <View style={R.savedCard}>
                  <View style={R.savedCardHeading}>
                    <Text style={R.savedTitle}>{item.snapshot?.title || item.reward?.title || 'Reward'}</Text>
                    <View style={[R.statusPill, !active && R.savedInactive]}>
                      <Text style={R.statusText}>{active ? (canScan && canShowCode ? 'Scan or show code' : canScan ? 'Scan at counter' : 'Show code') : status}</Text>
                    </View>
                  </View>
                  <Text style={R.savedText}>{rewardRedeemsBy(item)}</Text>
                  {!!(item.rewardBrand?.brandName || item.rewardBrand?.name) && <Text style={R.savedText}>{item.rewardBrand.brandName || item.rewardBrand.name}</Text>}
                  {!!benefitLabel(item.snapshot?.benefit) && <Text style={R.savedText}>{benefitLabel(item.snapshot.benefit)}</Text>}
                  {!!item.snapshot?.voucher && <Text style={R.savedText}>{voucherTerms(item.snapshot.voucher)}</Text>}
                  {!!item.snapshot?.terms && <Text style={R.savedText}>{item.snapshot.terms}</Text>}
                  {!!item.wallet?.entries?.length && (
                    <View style={R.savedIntro}>
                      <Text style={R.savedTitle}>{item.wallet.mode === 'repeat'
                        ? item.wallet.usesLeft == null ? 'Repeat-use voucher' : `${item.wallet.usesLeft} uses left`
                        : item.wallet.mode === 'pass' ? 'One use at each brand' : 'Use once at any available brand'}</Text>
                      {['day', 'week', 'month'].includes(item.wallet.frequency) &&
                        <Text style={R.savedText}>Once per {item.wallet.frequency} (Pakistan time)</Text>}
                      {item.wallet.entries.map(entry => (
                        <View key={String(entry.id)}>
                          <Text style={R.savedTitle}>{entry.name} · {entry.state}</Text>
                          {!!benefitLabel(entry.benefit) && <Text style={R.savedText}>{benefitLabel(entry.benefit)}</Text>}
                          {!!entry.description && <Text style={R.savedText}>{entry.description}</Text>}
                        </View>
                      ))}
                    </View>
                  )}
                  {active && item.voucherGiftable && !item.giftedAt && (
                    <>
                      <TouchableOpacity style={R.savedCopy} accessibilityRole="button" onPress={() => {
                        setGiftEmail('');
                        setGiftDraft(giftDraft === item._id ? null : item._id);
                      }}><Text style={R.savedTitle}>Gift this voucher</Text></TouchableOpacity>
                      {giftDraft === item._id && (
                        <>
                          <TextInput accessibilityLabel="Recipient email" placeholder="Recipient email" value={giftEmail} onChangeText={setGiftEmail}
                            keyboardType="email-address" autoCapitalize="none" autoCorrect={false} style={R.savedCard} />
                          <TouchableOpacity style={R.savedCopy} accessibilityRole="button" disabled={giftBusy || !giftEmail.trim()} onPress={shareGift}>
                            <Text style={R.savedTitle}>{giftBusy ? 'Preparing…' : 'Share gift invitation'}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={R.savedCopy} accessibilityRole="button" disabled={giftBusy} onPress={() => cancelGiftInvite(item._id)}>
                            <Text style={R.savedText}>Cancel any existing invitation</Text>
                          </TouchableOpacity>
                        </>
                      )}
                    </>
                  )}
                  {active && canScan && (
                    <TouchableOpacity style={R.counterAction} accessibilityRole="button"
                      onPress={() => {
                        scannedUnlock.current = false;
                        setCounterClaim(item._id);
                      }}>
                      <View style={R.counterIcon}><Ionicons name="scan-outline" size={22} color={T.ink} /></View>
                      <View style={R.brandTitleGroup}>
                        <Text style={R.savedTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>Scan brand counter QR</Text>
                        <Text style={R.counterHint} maxFontSizeMultiplier={MAX_FONT_SCALE}>Ask staff to show the QR at checkout.</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={T.ink} />
                    </TouchableOpacity>
                  )}
                  {active && canShowCode && item.code && <Text selectable style={R.savedCode}>{item.code}</Text>}
                  {!!expiry && <Text style={R.savedText}>{status === 'expired' ? 'Expired' : 'Expires'} {expiry}</Text>}
                  {active && canShowCode && item.code && (
                    <TouchableOpacity
                      style={R.savedCopy}
                      accessibilityRole="button"
                      accessibilityLabel={copiedCode === item.code ? 'Code copied' : 'Copy reward code'}
                      onPress={() => copyRewardCode(item.code)}
                    >
                      <Ionicons name={copiedCode === item.code ? 'checkmark' : 'copy-outline'} size={17} color={T.ink} />
                      <Text style={R.savedTitle}>{copiedCode === item.code ? 'Copied' : 'Copy code'}</Text>
                    </TouchableOpacity>
                  )}
                </View>
              );
            }}
          />}
        </SafeAreaView>
      </Modal>

      {/* VIEW ALL MODAL */}
      <Modal
        visible={showAllModal}
        animationType="slide"
        onRequestClose={() => setShowAllModal(false)}
        presentationStyle="pageSheet"
      >
        <SafeAreaView style={styles.modalContainer} edges={['top']}>
          <View style={styles.modalHeader}>
            <TouchableOpacity
              onPress={() => setShowAllModal(false)}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              style={styles.headerBtn}
              accessibilityRole="button"
              accessibilityLabel="close transactions"
            >
              <Ionicons name="close" size={22} color={BLACK} />
            </TouchableOpacity>
            <Text style={styles.title} accessibilityRole="header">all transactions</Text>
            <TouchableOpacity
              onPress={exportCsv}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              style={styles.headerBtn}
              accessibilityRole="button"
              accessibilityLabel="export transactions as csv"
            >
              <MaterialCommunityIcons
                name="microsoft-excel"
                size={20}
                color={BLACK}
              />
            </TouchableOpacity>
          </View>

          {ledgerFullLoading && (ledgerFull || []).length === 0 ? (
            <View style={styles.center}>
              <LoadingRing />
              <Text style={styles.loadingText}>loading transactions…</Text>
            </View>
          ) : (
            <>
              <View style={styles.exportBar}>
                <TouchableOpacity
                  style={styles.exportBtn}
                  onPress={exportCsv}
                  activeOpacity={0.85}
                >
                  <MaterialCommunityIcons
                    name="download-outline"
                    size={16}
                    color={BLACK}
                  />
                  <Text style={styles.exportText}>export csv / excel</Text>
                </TouchableOpacity>
              </View>

              <FlatList
                data={ledgerFull || []}
                keyExtractor={(item, idx) => item._id || String(idx)}
                contentContainerStyle={styles.modalList}
                onEndReachedThreshold={0.4}
                onEndReached={loadFullLedgerMore}
                ListFooterComponent={
                  ledgerFullLoading && (ledgerFull || []).length > 0 ? (
                    <LoadingRing
                      style={{ paddingVertical: 16 }}
                    />
                  ) : !ledgerFullCursor && (ledgerFull || []).length > 0 ? (
                    <Text style={styles.endText}>— end —</Text>
                  ) : null
                }
                renderItem={({ item: t }) => {
                  const meta = getReasonMeta(t.reason);
                  const isSpend = Number(t.delta) < 0;
                  return (
                    <View style={styles.fullRow}>
                      <View style={styles.fullIconWrap}>
                        <Ionicons
                          name={isSpend ? 'gift-outline' : meta.icon}
                          size={16}
                          color={BLACK}
                        />
                      </View>

                      <View style={{ flex: 1 }}>
                        <Text style={styles.fullLabel} numberOfLines={1}>
                          {isSpend ? 'reward redeemed' : meta.label}
                        </Text>
                        <Text style={styles.fullDate}>
                          {new Date(t.createdAt).toLocaleString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </Text>
                      </View>

                      <View style={styles.fullDeltaWrap}>
                        <MaterialCommunityIcons
                          name="circle-multiple"
                          size={12}
                          color={BLACK}
                          style={isSpend && { opacity: 0.35 }}
                        />
                        <Text
                          style={[
                            styles.fullDelta,
                            isSpend && styles.fullDeltaSpend,
                          ]}
                        >
                          {t.delta >= 0 ? `+${t.delta}` : t.delta}
                        </Text>
                      </View>
                    </View>
                  );
                }}
                ListEmptyComponent={
                  !ledgerFullLoading && (
                    <View style={styles.emptyBox}>
                      <MaterialCommunityIcons
                        name="chart-timeline-variant"
                        size={40}
                        color={BLACK}
                      />
                      <Text style={styles.empty}>no transactions yet.</Text>
                      <Text style={styles.emptySub}>
                        your activity will appear here.
                      </Text>
                    </View>
                  )
                }
              />
            </>
          )}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: WHITE },

  headerBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: WHITE,
    borderWidth: 1.5,
    borderColor: BLACK + '15',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 17,
    fontFamily: F.bodyBold,
    color: BLACK,
    letterSpacing: -0.3,
  },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  loadingText: { fontSize: 13, color: BLACK, opacity: 0.55, fontFamily: F.bodySemi },

  scroll: { paddingBottom: 20 },

  hero: {
    margin: 16,
    padding: 22,
    borderRadius: 24,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: BLACK,
  },
  heroOrb1: {
    position: 'absolute',
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: GOLD + '10',
    top: -70,
    right: -50,
  },
  heroOrb2: {
    position: 'absolute',
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: GOLD + '06',
    bottom: -40,
    left: -30,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    position: 'relative',
    zIndex: 1,
  },
  heroLabel: {
    fontSize: 10,
    color: BLACK,
    textTransform: 'none',
    letterSpacing: 2,
    fontFamily: F.bodyBold,
  },
  levelChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: GOLD + '20',
    borderWidth: 1,
    borderColor: GOLD,
  },
  levelChipText: {
    fontSize: 10,
    fontFamily: F.bodyBold,
    color: BLACK,
    letterSpacing: 0.4,
    textTransform: 'none',
  },
  heroAmountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    position: 'relative',
    zIndex: 1,
  },
  heroAmount: {
    fontSize: 46,
    color: WHITE,
    fontFamily: F.heading,
    letterSpacing: -1.4,
  },
  heroLifetimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 6,
    position: 'relative',
    zIndex: 1,
  },
  heroLifetime: {
    fontSize: 12,
    color: WHITE,
    opacity: 0.55,
    fontFamily: F.bodyMedium,
  },
  progressWrap: { marginTop: 18, position: 'relative', zIndex: 1 },
  progressBar: {
    height: 8,
    borderRadius: 4,
    backgroundColor: WHITE + '15',
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 4, backgroundColor: GOLD },
  progressText: {
    marginTop: 10,
    fontSize: 11,
    color: WHITE,
    opacity: 0.65,
    fontFamily: F.bodySemi,
  },
  progressTextBold: { color: BLACK, fontFamily: F.bodyBold },
  maxLevelText: {
    marginTop: 16,
    fontSize: 12,
    color: BLACK,
    fontFamily: F.bodyBold,
    fontStyle: 'italic',
    position: 'relative',
    zIndex: 1,
  },

  sectionHeader: {
    paddingHorizontal: 20,
    marginTop: 8,
    marginBottom: 12,
  },
  sectionHeaderWithAction: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingHorizontal: 20,
    marginTop: 8,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 15,
    fontFamily: F.bodyBold,
    color: BLACK,
    letterSpacing: -0.2,
    textTransform: 'lowercase',
  },
  sectionUnderline: {
    width: 32,
    height: 3,
    borderRadius: 2,
    backgroundColor: GOLD,
    marginTop: 6,
  },
  viewAllBtn: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  viewAllText: {
    fontSize: 12,
    fontFamily: F.bodyBold,
    color: BLACK,
    letterSpacing: 0.2,
    textTransform: 'lowercase',
  },

  earnCard: {
    marginHorizontal: 16,
    marginBottom: 14,
    backgroundColor: WHITE,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: BLACK + '12',
    overflow: 'hidden',
  },
  earnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: BLACK + '06',
    gap: 10,
  },
  earnRowLast: { borderBottomWidth: 0 },
  earnIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD,
  },
  earnIconWrapReferral: {
    backgroundColor: WHITE,
    borderWidth: 1.5,
    borderColor: GOLD,
  },
  earnTextWrap: { flex: 1, marginRight: 6 },
  earnLabel: {
    fontSize: 13,
    fontFamily: F.bodyBold,
    color: BLACK,
    letterSpacing: -0.1,
    textTransform: 'lowercase',
  },
  earnDetail: {
    fontSize: 10.5,
    fontFamily: F.bodyMedium,
    color: BLACK,
    opacity: 0.55,
    marginTop: 1,
  },
  earnPointsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: BLACK,
    minWidth: 60,
    justifyContent: 'center',
  },
  earnPointsText: {
    fontSize: 11,
    fontFamily: F.bodyBold,
    color: GOLD,
    letterSpacing: 0.3,
  },

  totalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 20,
    paddingHorizontal: 18,
    paddingVertical: 16,
    backgroundColor: BLACK,
    borderRadius: 18,
  },
  totalLeft: { flex: 1 },
  totalLabel: {
    fontSize: 11,
    fontFamily: F.bodyBold,
    color: GOLD,
    letterSpacing: 2,
  },
  totalSub: {
    fontSize: 11,
    color: WHITE,
    opacity: 0.55,
    fontFamily: F.bodyMedium,
    marginTop: 3,
  },
  totalPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: GOLD,
  },
  totalText: {
    fontSize: 14,
    fontFamily: F.bodyBold,
    color: BLACK,
    letterSpacing: -0.2,
  },

  ledgerCard: {
    marginHorizontal: 16,
    marginBottom: 12,
    backgroundColor: WHITE,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: BLACK + '12',
    overflow: 'hidden',
  },
  ledgerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: BLACK + '06',
    gap: 10,
  },
  ledgerRowLast: { borderBottomWidth: 0 },
  ledgerIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD + '25',
  },
  ledgerTextWrap: { flex: 1 },
  ledgerLabel: {
    fontSize: 12.5,
    fontFamily: F.bodyBold,
    color: BLACK,
    textTransform: 'lowercase',
  },
  ledgerDate: {
    fontSize: 10,
    color: BLACK,
    opacity: 0.5,
    fontFamily: F.bodyMedium,
    marginTop: 1,
  },
  ledgerDeltaWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  ledgerDelta: {
    fontSize: 13,
    fontFamily: F.bodyBold,
    color: BLACK,
    letterSpacing: -0.1,
  },
  ledgerDeltaSpend: { color: BLACK, opacity: 0.45 },

  viewAllFullBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 22,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: GOLD + '20',
    borderWidth: 1.5,
    borderColor: GOLD,
  },
  viewAllFullText: {
    fontSize: 13,
    fontFamily: F.bodyBold,
    color: BLACK,
    letterSpacing: 0.1,
    textTransform: 'lowercase',
  },

  rewardCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    marginHorizontal: 16,
    marginBottom: 10,
    borderRadius: 16,
    backgroundColor: WHITE,
    borderWidth: 1.5,
    borderColor: BLACK + '10',
  },
  rewardImageWrap: {
    width: 56,
    height: 56,
    borderRadius: 14,
    overflow: 'hidden',
    marginRight: 12,
  },
  rewardImage: { width: '100%', height: '100%' },
  rewardImageFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD + '25',
  },
  rewardBody: { flex: 1, marginRight: 10 },
  rewardBrand: {
    fontSize: 10,
    fontFamily: F.bodyBold,
    color: BLACK,
    opacity: 0.55,
    letterSpacing: 0.5,
    textTransform: 'none',
    marginBottom: 2,
  },
  rewardTitle: {
    fontSize: 14,
    fontFamily: F.bodyBold,
    color: BLACK,
    lineHeight: 18,
  },
  rewardDesc: {
    fontSize: 11.5, fontFamily: F.body,
    color: BLACK,
    opacity: 0.65,
    marginTop: 3,
    lineHeight: 15,
  },
  rewardMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  costPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: BLACK,
  },
  costPillText: { fontSize: 10.5, fontFamily: F.bodyBold, color: GOLD },
  stockText: {
    fontSize: 10,
    fontFamily: F.bodyBold,
    color: BLACK,
    opacity: 0.5,
    textTransform: 'none',
    letterSpacing: 0.4,
  },
  redeemBtn: {
    backgroundColor: GOLD,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    minWidth: 74,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: BLACK,
  },
  redeemBtnDisabled: {
    backgroundColor: WHITE,
    borderColor: BLACK + '15',
  },
  redeemText: {
    fontSize: 12,
    fontFamily: F.bodyBold,
    color: BLACK,
    letterSpacing: 0.2,
  },
  redeemTextDisabled: { color: BLACK, opacity: 0.35 },

  myRewardCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 8,
    padding: 14,
    borderRadius: 14,
    backgroundColor: WHITE,
    borderWidth: 1.5,
    borderColor: GOLD,
  },
  myRewardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  myRewardTitle: { fontSize: 13, fontFamily: F.bodyBold, color: BLACK },
  myRewardCode: {
    fontSize: 12,
    fontFamily: F.bodyBold,
    color: BLACK,
    marginTop: 2,
    letterSpacing: 0.6,
  },
  myRewardStatusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: BLACK,
  },
  myRewardStatus: {
    fontSize: 10,
    fontFamily: F.bodyBold,
    color: BLACK,
    letterSpacing: 0.6,
    textTransform: 'none',
  },

  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    marginHorizontal: 16,
  },
  empty: { marginTop: 10, color: BLACK, fontSize: 14, fontFamily: F.bodyBold },
  emptySub: {
    marginTop: 4,
    color: BLACK,
    opacity: 0.4,
    fontSize: 12,
    fontFamily: F.bodyMedium,
  },

  modalContainer: { flex: 1, backgroundColor: WHITE },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: BLACK + '12',
  },
  exportBar: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
  },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: GOLD,
    borderWidth: 1.5,
    borderColor: BLACK,
  },
  exportText: {
    fontSize: 13,
    fontFamily: F.bodyBold,
    color: BLACK,
    letterSpacing: 0.2,
    textTransform: 'lowercase',
  },
  modalList: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 40,
  },
  fullRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: BLACK + '08',
    gap: 12,
  },
  fullIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD + '25',
  },
  fullLabel: {
    fontSize: 13.5,
    fontFamily: F.bodyBold,
    color: BLACK,
    textTransform: 'lowercase',
  },
  fullDate: {
    fontSize: 11,
    color: BLACK,
    opacity: 0.5,
    fontFamily: F.bodyMedium,
    marginTop: 2,
  },
  fullDeltaWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  fullDelta: {
    fontSize: 14,
    fontFamily: F.bodyBold,
    color: BLACK,
    letterSpacing: -0.1,
  },
  fullDeltaSpend: { color: BLACK, opacity: 0.45 },
  endText: {
    textAlign: 'center',
    fontSize: 11,
    color: BLACK,
    opacity: 0.35,
    fontFamily: F.bodyBold,
    paddingVertical: 16,
    letterSpacing: 2,
  },
});

// ─── Rewards design layout ───────────────────────────────────────────
const R = StyleSheet.create({
  brandList: { padding: 16, paddingBottom: 24, gap: 10 },
  brandIntro: { padding: 14, borderRadius: 19, marginBottom: 2, flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: T.yellowSoft },
  brandIntroIcon: { width: 43, height: 43, borderRadius: 13, backgroundColor: T.yellow, alignItems: "center", justifyContent: "center" },
  brandCard: { backgroundColor: T.card, borderColor: T.line, borderWidth: 1, borderRadius: 19, padding: 13 },
  brandTop: { flexDirection: "row", alignItems: "center", gap: 11 },
  brandLogoTile: { width: 57, height: 57, borderRadius: 13, borderWidth: 1, borderColor: T.line, backgroundColor: T.white, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  brandLogo: { width: "100%", height: "100%" },
  brandTitleGroup: { flex: 1, minWidth: 0, gap: 3 },
  brandName: { color: T.ink, fontFamily: F.heading, fontSize: 17 },
  brandBenefit: { color: T.ink, fontFamily: F.bodyBold, fontSize: 13 },
  brandArrow: { width: 32, height: 32, borderRadius: 10, backgroundColor: T.yellowSoft, alignItems: "center", justifyContent: "center" },
  brandDetails: { marginTop: 11, paddingTop: 10, gap: 8, borderTopWidth: 1, borderTopColor: T.line },
  brandTerms: { color: T.textMuted, fontFamily: F.body, fontSize: 13, lineHeight: 19 },
  brandStatus: { alignSelf: "flex-start", borderRadius: 9, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: T.successBg },
  brandStatusOff: { backgroundColor: T.dangerBg },
  brandStatusText: { color: T.success, fontFamily: F.bodySemi, fontSize: 12 },
  brandStatusTextOff: { color: T.danger },
  brandEmpty: { textAlign: "center", padding: 20, color: T.textMuted, fontFamily: F.body },

  section: { paddingHorizontal: 16, paddingTop: 16 },
  h2: { fontFamily: F.heading, fontSize: 17, color: T.ink },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  link: { fontFamily: F.bodySemi, fontSize: 13, color: T.textMuted },
  bold: { fontFamily: F.bodyBold, color: T.ink },

  balance: {
    borderRadius: 28,
    backgroundColor: T.yellow,
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  balanceLabel: { fontFamily: F.bodyBold, fontSize: 11.5, color: T.ink },
  balanceValue: { fontFamily: F.heading, fontSize: 44, lineHeight: 48, letterSpacing: -1.4, color: T.ink },
  balanceSub: { fontFamily: F.bodySemi, fontSize: 13, color: T.ink },
  balanceMeta: { fontFamily: F.body, fontSize: 12, color: T.ink, marginTop: 6 },
  balanceIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: T.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressWrap: { marginTop: 12 },
  progressBar: { height: 6, borderRadius: 3, backgroundColor: T.sand, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: T.ink, borderRadius: 3 },
  progressText: { fontFamily: F.body, fontSize: 12.5, color: T.textMuted, marginTop: 6 },

  perkRail: { paddingHorizontal: 16, paddingTop: 10, gap: 10 },
  perk: {
    width: 160,
    borderRadius: 22,
    backgroundColor: T.card,
    borderWidth: 1,
    borderColor: T.line,
    padding: 12,
  },
  perkImage: {
    height: 64,
    borderRadius: 14,
    backgroundColor: T.lineSoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  perkImg: { width: '100%', height: '100%' },
  perkBrand: { fontFamily: F.bodySemi, fontSize: 11.5, color: T.textMuted, marginTop: 8 },
  perkPersonal: { fontFamily: F.bodyBold, fontSize: 11, color: T.ink, backgroundColor: T.yellow, alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 },
  perkTitle: { fontFamily: F.bodyBold, fontSize: 14, color: T.ink, marginTop: 2, minHeight: 36 },
  perkMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  costPill: { height: 24, paddingHorizontal: 8, borderRadius: 12, backgroundColor: T.ink, justifyContent: 'center' },
  costPillText: { fontFamily: F.bodyBold, fontSize: 11.5, color: T.yellow },
  stock: { fontFamily: F.body, fontSize: 11.5, color: T.textMuted },
  redeem: {
    marginTop: 10,
    height: 36,
    borderRadius: 18,
    backgroundColor: T.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  redeemOff: { backgroundColor: T.sand },
  redeemText: { fontFamily: F.bodyBold, fontSize: 13, color: T.ink },
  redeemTextOff: { color: T.textFaint },

  list: {
    marginTop: 10,
    borderRadius: 22,
    backgroundColor: T.card,
    borderWidth: 1,
    borderColor: T.line,
    overflow: 'hidden',
  },
  txRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingHorizontal: 14, paddingVertical: 8 },
  txLine: { borderTopWidth: 1, borderTopColor: T.lineSoft },
  txIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: T.sand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txLabel: { fontFamily: F.bodyBold, fontSize: 14, color: T.ink },
  txWhen: { fontFamily: F.body, fontSize: 12, color: T.textMuted, marginTop: 1 },
  txPts: { fontFamily: F.heading, fontSize: 16, color: T.ink },
  featuredReward: { padding: 16, gap: 10, borderRadius: 18, backgroundColor: T.card, borderWidth: 1, borderColor: T.line },
  featuredImage: { height: 130, width: '100%', borderRadius: 12, backgroundColor: T.yellowSoft },
  featuredDismiss: { alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center' },
  savedEntry: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: T.line, backgroundColor: T.card },
  savedIcon: { backgroundColor: T.yellowSoft, width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 13 },
  savedEntryText: { flex: 1 },
  savedTitle: { flexShrink: 1, fontFamily: F.bodyBold, color: T.ink, fontSize: 15 },
  savedText: { color: T.textMuted, fontFamily: F.body, fontSize: 13 },
  savedList: { padding: 16, gap: 12 },
  savedIntro: { gap: 8 },
  savedCard: { gap: 10, padding: 16, borderRadius: 18, borderWidth: 1, borderColor: T.line, backgroundColor: T.card },
  savedCardHeading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
  savedInactive: { backgroundColor: T.lineSoft },
  spinBackdrop: { flex: 1, backgroundColor: T.overlay, justifyContent: 'center', alignItems: 'center', padding: 24 },
  spinCard: { width: '100%', maxWidth: 360, borderRadius: 24, backgroundColor: T.yellowSoft, padding: 24, alignItems: 'center', gap: 14 },
  walletPanel: { backgroundColor: T.yellowSoft, borderRadius: 18, padding: 16, gap: 10 },
  walletNotice: { padding: 16, fontFamily: F.body, color: T.ink },
  walletPrimary: { alignItems: "center", margin: 16, padding: 14, borderRadius: 14, backgroundColor: T.yellow },
  savedCode: { textAlign: 'center', backgroundColor: T.yellowSoft, borderRadius: 12, padding: 12, fontFamily: F.bodyBold, color: T.ink, fontSize: 23, letterSpacing: 1 },
  counterAction: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 58, padding: 10, borderRadius: 14, backgroundColor: T.yellow },
  counterIcon: { width: 38, height: 38, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.yellowSoft },
  counterHint: { fontFamily: F.body, fontSize: 12, color: T.ink },
  savedCopy: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: T.yellow, paddingVertical: 11, paddingHorizontal: 14, borderRadius: 12 },
  statusPill: { height: 24, paddingHorizontal: 9, borderRadius: 12, backgroundColor: T.yellowSoft, justifyContent: 'center' },
  statusText: { fontFamily: F.bodyBold, fontSize: 11.5, color: T.ink },
  export: { alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 16, minHeight: 44, justifyContent: 'center' },
  exportText: { fontFamily: F.bodySemi, fontSize: 13, color: T.textMuted },

  emptyCard: {
    marginTop: 10,
    borderRadius: 22,
    backgroundColor: T.card,
    borderWidth: 1,
    borderColor: T.line,
    padding: 18,
    alignItems: 'center',
  },
  emptyTitle: { fontFamily: F.headingBold, fontSize: 16, color: T.ink },
  emptySub: { fontFamily: F.body, fontSize: 13, color: T.textMuted, marginTop: 4, textAlign: 'center' },
});
