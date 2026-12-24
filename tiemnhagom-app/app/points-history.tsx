import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  Modal,
  Platform,
  ActivityIndicator,
  Dimensions,
  Animated,
  RefreshControl,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { useRouter, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { CeramicPointIcon } from '../src/components/CeramicPointIcon';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../src/context/AuthContext';
import { useSettings } from '../src/context/SettingsContext';
import { useThemeColor } from '../src/constants/theme';
import { useDialog } from '../src/context/DialogContext';
import { BlurButton } from '../src/components/BlurButton';
import { Header } from '../src/components/Header';
import { FadingHeaderBackdrop } from '../src/components/FadingHeaderBackdrop';
import { SymbolView } from 'expo-symbols';
import { AnimatedCenterModal } from '../src/components/AnimatedCenterModal';
import { AnimatedBottomSheetModal } from '../src/components/AnimatedBottomSheetModal';
import { ScalePressable } from '../src/components/ScalePressable';
import { usePageAnimation } from '../src/hooks/usePageAnimation';
import { Order } from '../src/types';
import { PointHistorySkeleton } from '../src/components/ShimmerSkeleton';
import { getUserOrders, getCachedUserOrders } from '../src/services/orderService';
import { getUserGiftHistory } from '../src/services/giftPointsService';
import { getUserPointTransactions } from '../src/services/rewardService';
import { calculateCeramicPoints } from '../src/services/loyaltyService';
import { formatCurrency } from '../src/utils/format';

interface PointTransaction {
  id: string;
  type: 'earn' | 'redeem'; // 'earn' = Tích, 'redeem' = Đổi
  points: number;
  date: string;
  dateTimestamp: number;
  orderCode: string;
  store: string;
  orderValue: string;
  badgeLabel?: string;
}

type FilterType = 'all' | 'earn' | 'redeem';
type DatePreset = 'last30Days' | 'thisMonth' | 'last3Months' | 'all';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

// Helper định dạng ngày ngắn DD/MM/YYYY
const formatDisplayDate = (d: Date): string => {
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
};

// Helper định dạng ngày trên nút bộ lọc DD/MM/YY
const formatFilterPillDate = (d: Date): string => {
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const yearShort = String(d.getFullYear()).slice(-2);
  return `${day}/${month}/${yearShort}`;
};

const formatVND = (num: number) => {
  return `${new Intl.NumberFormat('vi-VN').format(Math.round(num))}đ`;
};

// Helper chuyển danh sách Order thành danh sách PointTransaction và số liệu chi tiêu
const parseOrdersToPointData = (orders: Order[]) => {
  const list: PointTransaction[] = [];
  let accCompletedSpent = 0;
  let accPendingPoints = 0;

  orders.forEach((o: Order, idx: number) => {
    const code = (o.orderCode || o.id || '').toUpperCase();
    const isPos = code.includes('POS') || (o as any).source === 'pos' || (o as any).channel === 'pos' || (o as any).inStore;
    const status = (o.status || '').toLowerCase();
    const isCancelled = status.includes('hủy') || status.includes('cancel');
    const isDone =
      !isCancelled && (
        isPos ||
        status.includes('hoàn') ||
        status.includes('thành công') ||
        status.includes('completed') ||
        status.includes('đã giao') ||
        status.includes('đã nhận') ||
        status.includes('nhận') ||
        status.includes('đã thanh toán') ||
        status.includes('paid')
      );

    let dateObj = new Date();
    const rawDate = o.orderDate || (o as any).createdAt || (o as any).date;
    if (rawDate) {
      if (typeof (rawDate as any).toDate === 'function') {
        dateObj = (rawDate as any).toDate();
      } else if (rawDate instanceof Date) {
        dateObj = rawDate;
      } else if (typeof rawDate === 'object' && (rawDate as any).seconds) {
        dateObj = new Date((rawDate as any).seconds * 1000);
      } else if (typeof rawDate === 'number') {
        dateObj = new Date(rawDate);
      } else if (typeof rawDate === 'string') {
        const cleaned = rawDate.trim().replace(' ', 'T');
        const d = new Date(cleaned);
        dateObj = isNaN(d.getTime()) ? new Date(rawDate) : d;
      }
    }
    if (isNaN(dateObj.getTime())) {
      dateObj = new Date();
    }

    const orderAmount = Number(o.totalAmount || 0);
    const pointsEarned = Math.floor(orderAmount / 10000);
    const orderCodeStr = o.orderCode || o.id || `2107012647664951${idx}`;
    const storeName = 'Tiệm Nhà Gốm - 37 Nguyễn Duy, Bình Thạnh';

    // Giao dịch tích điểm: CHỈ TÍCH KHI ĐƠN HÀNG ĐÃ HOÀN TẤT THÀNH CÔNG
    if (isDone && pointsEarned > 0) {
      accCompletedSpent += orderAmount;
      list.push({
        id: `earn_${o.id || idx}`,
        type: 'earn',
        points: pointsEarned,
        date: formatDisplayDate(dateObj),
        dateTimestamp: dateObj.getTime(),
        orderCode: orderCodeStr,
        store: storeName,
        orderValue: formatVND(orderAmount),
        badgeLabel: 'Tích điểm',
      });
    } else if (!isCancelled && !isDone && pointsEarned > 0) {
      accPendingPoints += pointsEarned;
    }

    // Giao dịch đổi điểm (nếu đơn có dùng điểm / mã giảm)
    let pointsRedeemed = 0;
    if ((o as any).pointsUsed && Number((o as any).pointsUsed) > 0) {
      pointsRedeemed = Number((o as any).pointsUsed);
    } else if (Number(o.discountAmount || 0) >= 10000 && !o.couponCode) {
      pointsRedeemed = Math.floor(Number(o.discountAmount) / 1000);
    }
    if (pointsRedeemed > 0 && !isCancelled) {
      list.push({
        id: `redeem_${o.id || idx}`,
        type: 'redeem',
        points: pointsRedeemed,
        date: formatDisplayDate(dateObj),
        dateTimestamp: dateObj.getTime(),
        orderCode: orderCodeStr,
        store: storeName,
        orderValue: formatVND(Number(o.discountAmount || pointsRedeemed * 1000)),
        badgeLabel: 'Đổi điểm',
      });
    }
  });

  list.sort((a, b) => b.dateTimestamp - a.dateTimestamp);
  return { transactions: list, completedSpent: accCompletedSpent, pendingPoints: accPendingPoints };
};

const runAfterTransition = (callback: () => void) => {
  if (typeof requestIdleCallback === 'function') {
    const handle = requestIdleCallback(callback, { timeout: 150 });
    return {
      cancel: () => {
        if (typeof cancelIdleCallback === 'function') {
          cancelIdleCallback(handle);
        }
      },
    };
  }
  const timer = setTimeout(callback, 80);
  return { cancel: () => clearTimeout(timer) };
};

export default function PointsHistoryScreen() {
  const router = useRouter();

  // Cờ isReady: Giúp màn hình hiện NGAY LẬP TỨC 0ms kèm Skeleton Shimmer, triệt tiêu hoàn toàn delay khi bấm
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setIsReady(true), 50);
    return () => clearTimeout(timer);
  }, []);
  const insets = useSafeAreaInsets();
  const Colors = useThemeColor();
  const isDark = Colors.cardBackground !== '#FFFFFF';
  const styles = getStyles(Colors, isDark);
  const { user, userProfile, refreshProfile, updateUserProfileData } = useAuth();
  const { t } = useSettings();
  const dialog = useDialog();

  const [filterType, setFilterType] = useState<FilterType>('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [dateModalVisible, setDateModalVisible] = useState(false);
  const [rulesModalVisible, setRulesModalVisible] = useState(false);
  const targetUid = userProfile?.uid || user?.uid;
  const initialCache = useMemo(() => {
    if (!isReady || !targetUid) return null;
    const cached = getCachedUserOrders(targetUid);
    if (cached && cached.length > 0) {
      return parseOrdersToPointData(cached);
    }
    return null;
  }, [isReady, targetUid]);

  const [loading, setLoading] = useState<boolean>(() => !initialCache);
  const [refreshing, setRefreshing] = useState(false);
  const [transactions, setTransactions] = useState<PointTransaction[]>(() => initialCache?.transactions || []);
  const [completedSpent, setCompletedSpent] = useState<number | null>(() => initialCache ? initialCache.completedSpent : null);
  const [orderRedeemedPoints, setOrderRedeemedPoints] = useState<number>(() =>
    initialCache ? initialCache.transactions.filter((t) => t.type === 'redeem').reduce((s, t) => s + t.points, 0) : 0
  );
  const [pendingPoints, setPendingPoints] = useState<number>(() => initialCache?.pendingPoints || 0);
  const [ordersLoaded, setOrdersLoaded] = useState<boolean>(() => Boolean(initialCache));

  // Tính số điểm hiện tại của người dùng (10.000đ = 1 điểm, chỉ tích lũy khi đơn đã hoàn thành)
  const totalSpent = completedSpent !== null ? completedSpent : Number(userProfile?.totalSpent || userProfile?.spentTotal || 0);

  const buildAllPointTransactions = (
    parsed: ReturnType<typeof parseOrdersToPointData>,
    accountPointTxs: Awaited<ReturnType<typeof getUserPointTransactions>>,
    gifts: { sent: any[]; received: any[] }
  ): PointTransaction[] => {
    const allTransactions: PointTransaction[] = [...parsed.transactions];

    let loggedCheckInPts = 0;
    let loggedRewardSpentPts = 0;

    accountPointTxs.forEach((tx) => {
      const isEarn = tx.points > 0 || tx.type === 'checkin';
      const absPts = Math.abs(tx.points);
      if (isEarn) {
        loggedCheckInPts += absPts;
      } else {
        loggedRewardSpentPts += absPts;
      }
      const dt = new Date(tx.createdAtMs);
      allTransactions.push({
        id: `acct_tx_${tx.id}`,
        type: isEarn ? 'earn' : 'redeem',
        points: absPts,
        date: formatDisplayDate(dt),
        dateTimestamp: tx.createdAtMs,
        orderCode: tx.code || tx.dateKey || (tx.streakDay ? `NGAY-${tx.streakDay}` : 'DIEM-DANH'),
        store: tx.title,
        orderValue: isEarn ? `+${absPts} Điểm Gốm` : `-${absPts} Điểm Gốm`,
        badgeLabel: tx.type === 'checkin' ? 'Điểm danh' : 'Đổi quà',
      });
    });

    gifts.sent.forEach((g) => {
      allTransactions.push({
        id: `gift_sent_${g.id || g.code}`,
        type: 'redeem',
        points: g.points,
        date: formatDisplayDate(new Date(g.createdAt)),
        dateTimestamp: new Date(g.createdAt).getTime(),
        orderCode: g.code,
        store: `Tặng Điểm Gốm: ${g.themeTitle || 'Quà tặng'}${g.recipientPhone ? ` (${g.recipientPhone})` : ''}`,
        orderValue: formatVND(g.points * 1000),
        badgeLabel: 'Tặng điểm',
      });

      // Nếu quà đã hết hạn hoặc bị từ chối và hoàn lại điểm
      if (g.status === 'refunded' || g.status === 'canceled') {
        const refDate = g.refundedAt
          ? new Date(g.refundedAt)
          : new Date(new Date(g.createdAt).getTime() + 24 * 60 * 60 * 1000);
        allTransactions.push({
          id: `gift_refund_${g.id || g.code}`,
          type: 'earn',
          points: g.points,
          date: formatDisplayDate(refDate),
          dateTimestamp: refDate.getTime(),
          orderCode: g.code,
          store:
            g.status === 'canceled'
              ? `Hoàn điểm: Món quà ${g.code} đã được từ chối & hoàn lại`
              : `Hoàn điểm: Mã ${g.code} hết hạn 24h`,
          orderValue: formatVND(g.points * 1000),
          badgeLabel: 'Hoàn điểm',
        });
      }
    });

    let loggedGiftBonusPts = 0;
    gifts.received.forEach((g) => {
      if (g.status === 'claimed') {
        loggedGiftBonusPts += Number(g.points || 0);
        allTransactions.push({
          id: `gift_recv_${g.id || g.code}`,
          type: 'earn',
          points: g.points,
          date: formatDisplayDate(new Date(g.claimedAt || g.createdAt)),
          dateTimestamp: new Date(g.claimedAt || g.createdAt).getTime(),
          orderCode: g.code,
          store: `Nhận Điểm Gốm từ: ${g.senderName || 'Bạn bè'}`,
          orderValue: formatVND(g.points * 1000),
          badgeLabel: 'Nhận điểm',
        });
      }
    });

    // Đối soát 100% các khoản điểm cấp tài khoản đã được tính trong calculateCeramicPoints
    // để tổng lịch sử Tích - Đổi luôn khớp tuyệt đối với số Điểm Gốm hiển thị ở mọi màn hình
    const fallbackTs = (() => {
      const rawUpdated = (userProfile as any)?.updatedAt || (userProfile as any)?.createdAt;
      if (rawUpdated && typeof rawUpdated?.toDate === 'function') return rawUpdated.toDate().getTime();
      if (rawUpdated && typeof rawUpdated === 'object' && rawUpdated.seconds) return rawUpdated.seconds * 1000;
      if (typeof rawUpdated === 'string') {
        const parsedMs = Date.parse(rawUpdated);
        if (!isNaN(parsedMs)) return parsedMs;
      }
      return Date.now();
    })();

    const orderEarnedTotal = Math.floor(Math.max(0, parsed.completedSpent) / 10000);
    const rawProfPts =
      userProfile?.points !== undefined && userProfile?.points !== null ? Number(userProfile.points) : 0;
    const cleanProfPts = rawProfPts === 50 && parsed.completedSpent < 500000 ? 0 : rawProfPts;
    if (cleanProfPts > orderEarnedTotal) {
      const bonusDiff = cleanProfPts - orderEarnedTotal;
      allTransactions.push({
        id: 'acct_profile_bonus',
        type: 'earn',
        points: bonusDiff,
        date: formatDisplayDate(new Date(fallbackTs)),
        dateTimestamp: fallbackTs,
        orderCode: 'DIEM-THUONG',
        store: 'Điểm cộng từ Tiệm Nhà Gốm',
        orderValue: `+${bonusDiff} Điểm Gốm`,
        badgeLabel: 'Điểm thưởng',
      });
    }

    const profileCheckInPts = Number((userProfile as any)?.checkInPointsEarned || 0);
    if (profileCheckInPts > loggedCheckInPts) {
      const checkInDiff = profileCheckInPts - loggedCheckInPts;
      const lastDateKey = (userProfile as any)?.lastCheckInDate;
      const checkInTs =
        typeof lastDateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(lastDateKey)
          ? Date.parse(`${lastDateKey}T09:00:00+07:00`) || fallbackTs
          : fallbackTs;
      allTransactions.push({
        id: 'acct_checkin_reconcile',
        type: 'earn',
        points: checkInDiff,
        date: formatDisplayDate(new Date(checkInTs)),
        dateTimestamp: checkInTs,
        orderCode: lastDateKey || 'DIEM-DANH',
        store: 'Điểm danh tích lũy Điểm Gốm',
        orderValue: `+${checkInDiff} Điểm Gốm`,
        badgeLabel: 'Điểm danh',
      });
    }

    const profileGiftBonusPts = Number((userProfile as any)?.giftPointsBonus || 0);
    if (profileGiftBonusPts > loggedGiftBonusPts) {
      const giftDiff = profileGiftBonusPts - loggedGiftBonusPts;
      allTransactions.push({
        id: 'acct_gift_bonus_reconcile',
        type: 'earn',
        points: giftDiff,
        date: formatDisplayDate(new Date(fallbackTs)),
        dateTimestamp: fallbackTs,
        orderCode: 'QUA-TANG',
        store: 'Nhận Điểm Gốm từ bạn bè',
        orderValue: `+${giftDiff} Điểm Gốm`,
        badgeLabel: 'Nhận điểm',
      });
    }

    const profileRewardSpentPts = Number((userProfile as any)?.rewardPointsSpent || 0);
    if (profileRewardSpentPts > loggedRewardSpentPts) {
      const redeemDiff = profileRewardSpentPts - loggedRewardSpentPts;
      allTransactions.push({
        id: 'acct_reward_spent_reconcile',
        type: 'redeem',
        points: redeemDiff,
        date: formatDisplayDate(new Date(fallbackTs)),
        dateTimestamp: fallbackTs,
        orderCode: 'DOI-QUA',
        store: 'Đổi quà / Ưu đãi bằng Điểm Gốm',
        orderValue: `-${redeemDiff} Điểm Gốm`,
        badgeLabel: 'Đổi quà',
      });
    }

    allTransactions.sort((a, b) => b.dateTimestamp - a.dateTimestamp);
    return allTransactions;
  };

  const fetchAccountPointTxsMerged = async () => {
    if (!targetUid) return [];
    const uids = Array.from(new Set([targetUid, user?.uid].filter(Boolean) as string[]));
    const results = await Promise.all(uids.map((uid) => getUserPointTransactions(uid).catch(() => [])));
    const seen = new Set<string>();
    const merged: Awaited<ReturnType<typeof getUserPointTransactions>> = [];
    for (const list of results) {
      for (const item of list) {
        const dedupKey = item.type === 'checkin' && item.dateKey ? `checkin_${item.dateKey}` : item.id;
        if (!seen.has(dedupKey)) {
          seen.add(dedupKey);
          merged.push(item);
        }
      }
    }
    return merged;
  };

  // Tải danh sách đơn hàng thực tế của người dùng để sinh lịch sử điểm
  useEffect(() => {
    let isMounted = true;
    const fetchHistory = async (force: boolean = false) => {
      if (!targetUid) {
        setTransactions([]);
        setPendingPoints(0);
        setCompletedSpent(0);
        setOrderRedeemedPoints(0);
        setOrdersLoaded(true);
        setLoading(false);
        return;
      }

      if (!initialCache && transactions.length === 0) {
        setLoading(true);
      }

      try {
        const userPhoneClean = userProfile?.phone || (user as any)?.phoneNumber || '';
        const [orders, gifts, accountPointTxs] = await Promise.all([
          getUserOrders(targetUid, userPhoneClean, user?.email || userProfile?.email, force),
          getUserGiftHistory(targetUid, userPhoneClean, user?.uid).catch(() => ({ sent: [], received: [] })),
          fetchAccountPointTxsMerged(),
        ]);
        if (!isMounted) return;
        const parsed = parseOrdersToPointData(orders);
        const orderRedeemed = parsed.transactions
          .filter((t) => t.type === 'redeem')
          .reduce((sum, t) => sum + t.points, 0);
        const allTransactions = buildAllPointTransactions(parsed, accountPointTxs, gifts);

        setTransactions(allTransactions);
        setCompletedSpent(parsed.completedSpent);
        setOrderRedeemedPoints(orderRedeemed);
        setPendingPoints(parsed.pendingPoints);
        setOrdersLoaded(true);
      } catch (err) {
        if (!isMounted) return;
        if (transactions.length === 0) {
          setTransactions([]);
        }
        setOrdersLoaded(true);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    let task: any = null;
    task = runAfterTransition(() => {
      fetchHistory();
    });
    return () => {
      isMounted = false;
      if (task && typeof task.cancel === 'function') task.cancel();
    };
  }, [
    targetUid,
    user?.uid,
    userProfile?.phone,
    user?.email,
    userProfile?.points,
    (userProfile as any)?.checkInPointsEarned,
    (userProfile as any)?.rewardPointsSpent,
    (userProfile as any)?.giftPointsBonus,
    (userProfile as any)?.giftPointsDeduction,
  ]);

  const onRefresh = async () => {
    if (!targetUid) return;
    setRefreshing(true);
    try {
      const userPhoneClean = userProfile?.phone || (user as any)?.phoneNumber || '';
      const [orders, gifts, accountPointTxs] = await Promise.all([
        getUserOrders(targetUid, userPhoneClean, user?.email || userProfile?.email, true),
        getUserGiftHistory(targetUid, userPhoneClean, user?.uid).catch(() => ({ sent: [], received: [] })),
        fetchAccountPointTxsMerged(),
        refreshProfile?.().catch(() => {}),
      ]);
      const parsed = parseOrdersToPointData(orders);
      const orderRedeemed = parsed.transactions
        .filter((t) => t.type === 'redeem')
        .reduce((sum, t) => sum + t.points, 0);
      const allTransactions = buildAllPointTransactions(parsed, accountPointTxs, gifts);

      setTransactions(allTransactions);
      setCompletedSpent(parsed.completedSpent);
      setOrderRedeemedPoints(orderRedeemed);
      setPendingPoints(parsed.pendingPoints);
      setOrdersLoaded(true);
    } catch (e) {
      console.warn('Lỗi refresh points history:', e);
    } finally {
      setRefreshing(false);
    }
  };

  // Tính tổng điểm tích & điểm đã đổi từ danh sách giao dịch
  const totalEarnedInHistory = useMemo(() => {
    return transactions.filter((t) => t.type === 'earn').reduce((sum, t) => sum + t.points, 0);
  }, [transactions]);

  const totalRedeemedInHistory = useMemo(() => {
    return transactions.filter((t) => t.type === 'redeem').reduce((sum, t) => sum + t.points, 0);
  }, [transactions]);

  // Đồng bộ 100% công thức tính Điểm Gốm với Trang chủ, Ưu đãi, Thành viên và Backend
  const availablePoints = useMemo(() => {
    if (!user) return 0;
    return calculateCeramicPoints(totalSpent, userProfile, orderRedeemedPoints);
  }, [user, totalSpent, userProfile, orderRedeemedPoints]);

  // Tính toán khoảng ngày hiển thị trên nút Pill theo DatePreset
  const dateRangeDisplay = useMemo(() => {
    const now = new Date();
    const endDateStr = formatFilterPillDate(now);

    let startDate = new Date(now);
    if (datePreset === 'last30Days') {
      startDate.setDate(now.getDate() - 30);
    } else if (datePreset === 'thisMonth') {
      startDate = new Date(now.getFullYear(), now.getMonth(), 1);
    } else if (datePreset === 'last3Months') {
      startDate.setMonth(now.getMonth() - 3);
    } else {
      // all
      return t('dateRangePresetAll') || 'Tất cả';
    }

    const startDateStr = formatFilterPillDate(startDate);
    return `${startDateStr} - ${endDateStr}`;
  }, [datePreset, t]);

  // Lọc danh sách giao dịch theo loại (Tích/Đổi) và theo thời gian
  const filteredList = useMemo(() => {
    if (!isReady) return [];
    const now = new Date();
    let minTimestamp = 0;

    if (datePreset === 'last30Days') {
      const d = new Date(now);
      d.setDate(now.getDate() - 30);
      minTimestamp = d.getTime();
    } else if (datePreset === 'thisMonth') {
      minTimestamp = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    } else if (datePreset === 'last3Months') {
      const d = new Date(now);
      d.setMonth(now.getMonth() - 3);
      minTimestamp = d.getTime();
    }

    return transactions.filter((item) => {
      // Lọc theo loại
      if (filterType !== 'all' && item.type !== filterType) {
        return false;
      }
      // Lọc theo ngày
      if (minTimestamp > 0 && item.dateTimestamp < minTimestamp) {
        return false;
      }
      return true;
    });
  }, [isReady, transactions, filterType, datePreset]);

  const toggleFilter = (type: 'earn' | 'redeem') => {
    if (filterType === type) {
      setFilterType('all'); // Bỏ chọn để xem tất cả
    } else {
      setFilterType(type);
    }
  };

  const [scrollY, setScrollY] = useState(0);
  const blurProgress = Math.min(1, Math.max(0, scrollY / 30));
  const { pageStyle } = usePageAnimation();

  return (
    <Animated.View style={[styles.container, pageStyle]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      <Header
        title={t('pointsHistoryTitle') || 'Lịch sử Điểm'}
        showBack={true}
        showCart={false}
        showSearch={false}
        rightComponent={
          <BlurButton
            onPress={() => setRulesModalVisible(true)}
            accessibilityLabel={t('pointsRulesInfo') || 'Quy tắc tích điểm'}
          >
            <Ionicons
              name="information-circle-outline"
              size={22}
              color={Colors.textPrimary}
            />
          </BlurButton>
        }
      />

      <View style={[styles.headerSafeArea, { paddingTop: 8 }]}>

        {/* BỘ LỌC PILLS (TÍCH / ĐỔI / KHOẢNG NGÀY) */}
        <View style={styles.filtersBar}>
          {/* NÚT LỌC "TÍCH" */}
          <TouchableOpacity
            style={[
              styles.filterPill,
              filterType === 'earn' && styles.filterPillActive,
            ]}
            activeOpacity={0.75}
            onPress={() => toggleFilter('earn')}
          >
            <Text
              style={[
                styles.filterPillText,
                filterType === 'earn' && styles.filterPillTextActive,
              ]}
            >
              {t('filterEarn') || 'Tích'}
            </Text>
          </TouchableOpacity>

          {/* NÚT LỌC "ĐỔI" */}
          <TouchableOpacity
            style={[
              styles.filterPill,
              filterType === 'redeem' && styles.filterPillActive,
            ]}
            activeOpacity={0.75}
            onPress={() => toggleFilter('redeem')}
          >
            <Text
              style={[
                styles.filterPillText,
                filterType === 'redeem' && styles.filterPillTextActive,
              ]}
            >
              {t('filterRedeem') || 'Đổi'}
            </Text>
          </TouchableOpacity>

          {/* NÚT LỌC KHOẢNG NGÀY + ICON LỊCH */}
          <TouchableOpacity
            style={styles.datePill}
            activeOpacity={0.75}
            onPress={() => setDateModalVisible(true)}
          >
            <Text style={styles.datePillText}>{dateRangeDisplay}</Text>
            <Ionicons
              name="calendar-outline"
              size={16}
              color={isDark ? '#9CA3AF' : '#6B7280'}
              style={{ marginLeft: 6 }}
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* DANH SÁCH CÁC THẺ GIAO DỊCH ĐIỂM (CARD LAYOUT CHUẨN XÁC THEO ẢNH) */}
      <ScrollView
        style={styles.contentScrollView}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[styles.scrollContentContainer, { paddingTop: 6 }]}
        showsVerticalScrollIndicator={false}
        onScroll={(e) => setScrollY(e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={isDark ? '#E8CCB2' : '#9C7156'}
            colors={['#9C7156']}
          />
        }
      >
        {/* THẺ ĐIỂM ĐANG CHỜ TÍCH LŨY (KHI CÓ ĐƠN HÀNG ĐANG XỬ LÝ / ĐANG VẬN CHUYỂN) */}
        {!loading && pendingPoints > 0 && filterType !== 'redeem' && (
          <View style={styles.pendingPointsCard}>
            <View style={styles.pendingPointsHeader}>
              <View style={[styles.pendingIconBox, { backgroundColor: isDark ? '#352B1E' : '#F5E4C4' }]}>
                <Ionicons name="time" size={16} color={isDark ? '#F0D095' : '#96681B'} />
              </View>
              <Text style={styles.pendingPointsTitle}>
                {t('pendingPointsTitle') || 'Điểm đang chờ tích lũy'}
              </Text>
              <Text style={styles.pendingPointsBadge}>
                +{pendingPoints} {t('points') || 'điểm'}
              </Text>
            </View>
            <Text style={styles.pendingPointsDesc}>
              {t('pendingPointsNotice', { points: pendingPoints }) ||
                `Bạn có ${pendingPoints} Điểm gốm sẽ được cộng ngay sau khi đơn hàng được giao và hoàn tất thành công.`}
            </Text>
          </View>
        )}

        {!isReady || (loading && transactions.length === 0) ? (
          <View style={{ paddingTop: 8 }}>
            <PointHistorySkeleton isDark={isDark} />
            <PointHistorySkeleton isDark={isDark} />
            <PointHistorySkeleton isDark={isDark} />
            <PointHistorySkeleton isDark={isDark} />
          </View>
        ) : filteredList.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Ionicons
              name="receipt-outline"
              size={56}
              color={isDark ? '#4B5563' : '#D1D5DB'}
              style={{ marginBottom: 14 }}
            />
            <Text style={styles.emptyTitle}>
              {t('emptyPointsHistory') || 'Chưa có lịch sử giao dịch điểm'}
            </Text>
            <Text style={styles.emptyDesc}>
              {t('emptyPointsHistoryDesc') ||
                'Mỗi đơn hàng thanh toán thành công từ 10.000đ sẽ tích ngay 1 Điểm Gốm.'}
            </Text>
          </View>
        ) : (
          filteredList.map((item) => {
            const isEarn = item.type === 'earn';

            return (
              <View key={item.id} style={styles.transactionCard}>
                {/* DÒNG TIÊU ĐỀ: LOẠI (TÍCH / ĐỔI / TẶNG / NHẬN / HOÀN ĐIỂM) & SỐ ĐIỂM (+/- X ĐIỂM) */}
                <View style={styles.cardHeaderRow}>
                  <Text style={styles.cardTypeTitle}>
                    {item.badgeLabel || (isEarn ? (t('filterEarn') || 'Tích') : (t('filterRedeem') || 'Đổi'))}
                  </Text>
                  <Text
                    style={[
                      styles.cardPointsValue,
                      isEarn ? styles.pointsEarnText : styles.pointsRedeemText,
                    ]}
                  >
                    {isEarn ? `+${item.points} Điểm` : `-${item.points} Điểm`}
                  </Text>
                </View>

                {/* DÒNG 1: NGÀY GIAO DỊCH */}
                <View style={styles.cardInfoRow}>
                  <Text style={styles.cardInfoLabel}>
                    {t('transactionDate') || 'Ngày giao dịch'}
                  </Text>
                  <Text style={styles.cardInfoValue}>{item.date}</Text>
                </View>

                {/* DÒNG 2: MÃ ĐƠN HÀNG HOẶC MÃ GIAO DỊCH */}
                {(() => {
                  const isGiftTx = item.id.startsWith('gift_');
                  const isAccountTx = item.id.startsWith('acct_');
                  const isNonOrderTx = isGiftTx || isAccountTx;
                  return (
                    <>
                      <View style={styles.cardInfoRow}>
                        <Text style={styles.cardInfoLabel}>
                          {isGiftTx
                            ? 'Mã quà tặng'
                            : isAccountTx
                            ? 'Mã giao dịch'
                            : (t('orderCode') || 'Mã đơn hàng')}
                        </Text>
                        <Text style={styles.cardInfoValue} numberOfLines={1}>
                          {item.orderCode}
                        </Text>
                      </View>

                      {/* DÒNG 3: CỬA HÀNG HOẶC NGUỒN ĐIỂM */}
                      <View style={styles.cardInfoRow}>
                        <Text style={styles.cardInfoLabel}>
                          {isAccountTx
                            ? 'Nguồn điểm'
                            : isGiftTx
                            ? 'Nội dung'
                            : (t('storeLabel') || 'Cửa hàng')}
                        </Text>
                        <Text style={styles.cardInfoValue} numberOfLines={2}>
                          {item.store}
                        </Text>
                      </View>

                      {/* DÒNG 4: GIÁ TRỊ ĐƠN HÀNG HOẶC BIẾN ĐỘNG ĐIỂM */}
                      <View style={styles.cardInfoRow}>
                        <Text style={styles.cardInfoLabel}>
                          {isNonOrderTx
                            ? 'Biến động điểm'
                            : (t('orderValue') || 'Giá trị đơn hàng')}
                        </Text>
                        <Text style={styles.cardOrderValueHighlight}>
                          {item.orderValue}
                        </Text>
                      </View>
                    </>
                  );
                })()}
              </View>
            );
          })
        )}
      </ScrollView>

      {/* ========================================================================= */}
      {/* MODAL 1: CHỌN KHOẢNG THỜI GIAN LỌC (DATE RANGE PICKER PRESETS)             */}
      {/* ========================================================================= */}
      <AnimatedCenterModal
        visible={dateModalVisible}
        onClose={() => setDateModalVisible(false)}
        contentStyle={styles.dateModalCard}
      >
        <View style={styles.modalTopHeader}>
          <Text style={styles.modalTitleText}>
            {t('selectDateRange') || 'Chọn khoảng thời gian'}
          </Text>
          <ScalePressable
            onPress={() => setDateModalVisible(false)}
            style={styles.modalCloseIconBtn}
            activeScale={0.9}
          >
            <Ionicons
              name="close"
              size={20}
              color={isDark ? '#9CA3AF' : '#6B7280'}
            />
          </ScalePressable>
        </View>

        <View style={styles.presetOptionsList}>
          {[
            {
              id: 'last30Days',
              label: t('dateRangePresetLast30Days') || '30 ngày qua',
            },
            {
              id: 'thisMonth',
              label: t('dateRangePresetThisMonth') || 'Tháng này',
            },
            {
              id: 'last3Months',
              label: t('dateRangePresetLast3Months') || '3 tháng qua',
            },
            {
              id: 'all',
              label: t('dateRangePresetAll') || 'Tất cả thời gian',
            },
          ].map((opt) => {
            const isSelected = datePreset === opt.id;
            return (
              <ScalePressable
                key={opt.id}
                style={[
                  styles.presetItem,
                  isSelected && styles.presetItemActive,
                ]}
                activeScale={0.96}
                onPress={() => {
                  setDatePreset(opt.id as DatePreset);
                  setDateModalVisible(false);
                }}
              >
                <Text
                  style={[
                    styles.presetItemLabel,
                    isSelected && styles.presetItemLabelActive,
                  ]}
                >
                  {opt.label}
                </Text>
                {isSelected && (
                  <Ionicons
                    name="checkmark-circle"
                    size={20}
                    color={isDark ? (Colors.accentGold || '#EFC050') : '#8A5A2B'}
                  />
                )}
              </ScalePressable>
            );
          })}
        </View>
      </AnimatedCenterModal>

      {/* ========================================================================= */}
      {/* MODAL 2: QUY TẮC TÍCH VÀ ĐỔI ĐIỂM (INFO RULES MODAL)                       */}
      {/* ========================================================================= */}
      <AnimatedBottomSheetModal
        visible={rulesModalVisible}
        onClose={() => setRulesModalVisible(false)}
        contentStyle={styles.rulesSheetModal}
      >
        <View style={styles.modalTopHeader}>
          <View style={styles.rulesTitleRow}>
            <CeramicPointIcon size={20} color="#E5B869" style={{ marginRight: 6 }} />
            <Text style={styles.modalTitleText}>
              {t('potteryPointsModalTitle') || 'Điểm Thưởng Gốm'}
            </Text>
          </View>
          <ScalePressable
            onPress={() => setRulesModalVisible(false)}
            style={styles.modalCloseIconBtn}
            activeScale={0.9}
          >
            <Ionicons
              name="close"
              size={20}
              color={isDark ? '#9CA3AF' : '#6B7280'}
            />
          </ScalePressable>
        </View>

        <View style={styles.rulesSheetBody}>
          <View style={styles.pointsHighlightBox}>
            <Text style={styles.pointsBigNumber}>{availablePoints}</Text>
            <Text style={styles.pointsUnitLabel}>
              {t('availablePointsLabel') || 'Điểm hiện có'}
            </Text>
            <Text style={styles.pointsEquivText}>
              {t('pointsDiscountEquivText')} {formatCurrency(availablePoints * 1000)} {t('pointsDiscountEquivSuffix')}
            </Text>
          </View>

          <View style={styles.pointsRulesList}>
            <View style={styles.ruleItem}>
              <Ionicons name="checkmark-circle" size={18} color="#9C7156" />
              <Text style={styles.ruleText}>
                {t('pointRuleText1') ||
                  'Mỗi 10.000đ thanh toán hoàn tất tích ngay 1 Điểm Gốm.'}
              </Text>
            </View>
            <View style={styles.ruleItem}>
              <Ionicons name="checkmark-circle" size={18} color="#9C7156" />
              <Text style={styles.ruleText}>
                {t('pointRuleText2') ||
                  'Điểm có thể dùng để khấu trừ trực tiếp khi thanh toán đơn hàng tiếp theo.'}
              </Text>
            </View>
            <View style={styles.ruleItem}>
              <Ionicons name="checkmark-circle" size={18} color="#9C7156" />
              <Text style={styles.ruleText}>
                {t('pointRuleText3') ||
                  'Điểm không hết hạn theo năm và được bảo lưu trọn đời tài khoản.'}
              </Text>
            </View>
          </View>
        </View>
      </AnimatedBottomSheetModal>
    </Animated.View>
  );
}

const getStyles = (Colors: any, isDark: boolean) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: isDark ? (Colors.background || '#121212') : '#FAF8F5',
    },
    headerSafeArea: {
      zIndex: 50,
      backgroundColor: 'transparent',
      elevation: 0,
      shadowOpacity: 0,
    },
    navHeaderTitle: {
      fontSize: 18,
      fontWeight: '700',
      color: Colors.textPrimary,
      letterSpacing: 0.3,
    },
    headerRightBtn: {
      padding: 6,
      marginRight: Platform.OS === 'ios' ? 0 : 4,
    },
    headerTitle: {
      fontSize: 20,
      fontWeight: '700',
      color: Colors.textPrimary || (isDark ? '#F5F5F5' : '#111827'),
      letterSpacing: 0.2,
      flex: 1,
    },
    roundHeaderBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
    },

    // Filters Bar
    filtersBar: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingBottom: 14,
      gap: 10,
    },
    filterPill: {
      paddingHorizontal: 18,
      paddingVertical: 7,
      borderRadius: 22,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#D1D5DB',
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : '#FFFFFF',
    },
    filterPillActive: {
      borderWidth: 1.2,
      borderColor: '#9C7156',
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : 'rgba(156, 113, 86, 0.1)',
    },
    filterPillText: {
      fontSize: 14,
      fontWeight: '600',
      color: isDark ? Colors.textMuted : '#4B5563',
    },
    filterPillTextActive: {
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#9C7156',
    },
    datePill: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 22,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#D1D5DB',
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : '#FFFFFF',
      marginLeft: 'auto',
    },
    datePillText: {
      fontSize: 13,
      fontWeight: '500',
      color: isDark ? Colors.textPrimary : '#374151',
    },

    // Content ScrollView
    contentScrollView: {
      flex: 1,
    },
    scrollContentContainer: {
      paddingHorizontal: 16,
      paddingTop: 16,
      paddingBottom: Platform.OS === 'ios' ? 44 : 28,
    },

    // Pending Points Card
    pendingPointsCard: {
      backgroundColor: isDark ? (Colors.surface || '#1E1E1E') : '#FAF8F5',
      borderRadius: 20,
      paddingHorizontal: 16,
      paddingVertical: 14,
      marginBottom: 16,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8CCB2',
    },
    pendingPointsHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 6,
    },
    pendingIconBox: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: isDark ? '#2A2521' : 'rgba(156, 113, 86, 0.12)',
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 8,
    },
    pendingPointsTitle: {
      fontSize: 14.5,
      fontWeight: '700',
      color: Colors.textPrimary || (isDark ? '#F5F5F5' : '#2B2928'),
      flex: 1,
    },
    pendingPointsBadge: {
      fontSize: 13.5,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#9C7156',
    },
    pendingPointsDesc: {
      fontSize: 13,
      lineHeight: 19,
      color: isDark ? Colors.textMuted : '#6E665D',
    },


    // Transaction Card
    transactionCard: {
      backgroundColor: isDark ? (Colors.cardBackground || '#1E1E1E') : '#FFFFFF',
      borderRadius: 18,
      paddingHorizontal: 18,
      paddingVertical: 16,
      marginBottom: 14,
      borderWidth: isDark ? 0 : 1.2,
      borderColor: isDark ? 'transparent' : '#F0ECE6',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0 : 0.035,
      shadowRadius: 6,
      elevation: isDark ? 0 : 1,
    },
    cardHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
    },
    cardTypeTitle: {
      fontSize: 16,
      fontWeight: '800',
      color: Colors.textPrimary || (isDark ? '#F5F5F5' : '#111827'),
    },
    cardPointsValue: {
      fontSize: 16,
      fontWeight: '800',
      letterSpacing: 0.2,
    },
    pointsEarnText: {
      color: isDark ? '#E8CCB2' : '#9C7156',
    },
    pointsRedeemText: {
      color: '#EF5350',
    },
    cardInfoRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      marginTop: 4,
    },
    cardInfoLabel: {
      fontSize: 13.5,
      color: isDark ? Colors.textMuted : '#6B7280',
      width: 124,
      lineHeight: 20,
    },
    cardInfoValue: {
      fontSize: 13.5,
      color: Colors.textPrimary || (isDark ? '#E5E7EB' : '#1F2937'),
      flex: 1,
      lineHeight: 20,
      fontWeight: '500',
    },
    cardOrderValueHighlight: {
      fontSize: 13.5,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#9C7156',
      flex: 1,
      lineHeight: 20,
    },

    // Empty state & loading
    loadingBox: {
      paddingVertical: 50,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyContainer: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 60,
      paddingHorizontal: 30,
    },
    emptyTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: Colors.textPrimary || (isDark ? '#F5F5F5' : '#1F2937'),
      marginBottom: 8,
      textAlign: 'center',
    },
    emptyDesc: {
      fontSize: 13,
      color: isDark ? Colors.textMuted : '#6B7280',
      textAlign: 'center',
      lineHeight: 20,
    },

    // Modal 1: Date Range Picker
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.65)',
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 24,
    },
    dateModalCard: {
      width: '100%',
      maxWidth: 380,
      backgroundColor: isDark ? (Colors.cardBackground || '#1E1E1E') : '#FFFFFF',
      borderRadius: 22,
      paddingHorizontal: 20,
      paddingVertical: 18,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E5E7EB',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: isDark ? 0 : 0.25,
      shadowRadius: 16,
      elevation: isDark ? 0 : 6,
    },
    modalTopHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingBottom: 14,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: isDark ? (Colors.divider || '#2A2A2A') : '#E5E7EB',
    },
    modalTitleText: {
      fontSize: 17,
      fontWeight: '700',
      color: Colors.textPrimary || (isDark ? '#F5F5F5' : '#111827'),
    },
    modalCloseIconBtn: {
      padding: 4,
    },
    presetOptionsList: {
      marginTop: 10,
      gap: 6,
    },
    presetItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 13,
      paddingHorizontal: 12,
      borderRadius: 14,
    },
    presetItemActive: {
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : 'rgba(156, 113, 86, 0.1)',
    },
    presetItemLabel: {
      fontSize: 14.5,
      color: Colors.textPrimary || (isDark ? '#E5E7EB' : '#1F2937'),
      fontWeight: '500',
    },
    presetItemLabelActive: {
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#9C7156',
    },

    // Modal 2: Rules Sheet
    modalOverlayBottom: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.65)',
      justifyContent: 'flex-end',
    },
    rulesSheetModal: {
      backgroundColor: isDark ? (Colors.cardBackground || '#1E1E1E') : '#FFFFFF',
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      paddingHorizontal: 20,
      paddingTop: 18,
      paddingBottom: Platform.OS === 'ios' ? 44 : 28,
      borderTopWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#F0ECE6',
    },
    rulesTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    rulesSheetBody: {
      paddingTop: 16,
    },
    pointsHighlightBox: {
      alignItems: 'center',
      paddingVertical: 18,
      borderRadius: 18,
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : '#FAF8F5',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#F0ECE6',
      marginBottom: 16,
    },
    pointsBigNumber: {
      fontSize: 42,
      fontWeight: '800',
      color: isDark ? '#E8CCB2' : '#9C7156',
      lineHeight: 48,
    },
    pointsUnitLabel: {
      fontSize: 13,
      fontWeight: '600',
      color: isDark ? Colors.textMuted : '#6B7280',
      marginTop: 2,
    },
    pointsEquivText: {
      fontSize: 12.5,
      color: isDark ? '#D4D4D8' : '#4B5563',
      marginTop: 8,
      fontWeight: '500',
    },
    pointsRulesList: {
      gap: 10,
    },
    ruleItem: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
    },
    ruleText: {
      fontSize: 13,
      color: isDark ? Colors.textSecondary : '#4B5563',
      lineHeight: 19,
      flex: 1,
    },
  });
