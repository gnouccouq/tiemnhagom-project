// app/(tabs)/deals.tsx
import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  RefreshControl,
  Modal,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { CeramicPointIcon } from '../../../src/components/CeramicPointIcon';
import { Header } from '../../../src/components/Header';
import { GlazeFluidCard } from '../../../src/components/GlazeFluidCard';
import { AnimatedCenterModal } from '../../../src/components/AnimatedCenterModal';
import { ScalePressable } from '../../../src/components/ScalePressable';
import { useAuth } from '../../../src/context/AuthContext';
import { useDialog } from '../../../src/context/DialogContext';
import { getUserOrders } from '../../../src/services/orderService';
import { syncUserLoyaltyAndVouchers, calculateCeramicPoints } from '../../../src/services/loyaltyService';
import { getActiveCoupons, CouponItem } from '../../../src/services/couponService';
import {
  getDealsCatalog,
  claimOrRedeemDealSecure,
  dailyCheckInSecure,
  getCheckInUiState,
  DealCatalogItem,
} from '../../../src/services/rewardService';
import { formatCurrency } from '../../../src/utils/format';
import { useSettings } from '../../../src/context/SettingsContext';
import { useThemeColor } from '../../../src/constants/theme';

// Cấu hình 4 hạng thành viên đồng bộ chuẩn xác với trang Profile & Trang Đặc quyền
export const MEMBERSHIP_TIERS = [
  {
    id: 'null',
    name: 'Gốm Mộc',
    min: 0,
    discount: 0,
    badge: '🪵',
    gradientColors: ['#543824', '#3E2718', '#28170D'] as [string, string, ...string[]],
    watercolorBlobs: ['#8A5A2B', '#A16207', '#6B4226', '#B45309'],
    logoTint: '#FFFFFF',
    accentColor: '#D97706',
    flameColor: '#FFFFFF',
  },
  {
    id: 'new',
    name: 'Gốm Nung',
    min: 1000000,
    discount: 1,
    badge: '🔥',
    gradientColors: ['#A31D1D', '#821414', '#520B0B'] as [string, string, ...string[]],
    watercolorBlobs: ['#DC2626', '#E11D48', '#D97706', '#991B1B'],
    logoTint: '#FFFFFF',
    accentColor: '#EF4444',
    flameColor: '#FFFFFF',
  },
  {
    id: 'mem',
    name: 'Gốm Men',
    min: 5000000,
    discount: 3,
    badge: '✨',
    gradientColors: ['#B45309', '#92400E', '#5C2D07'] as [string, string, ...string[]],
    watercolorBlobs: ['#F59E0B', '#D97706', '#B45309', '#CA8A04'],
    logoTint: '#FFFFFF',
    accentColor: '#FACC15',
    flameColor: '#FFFFFF',
  },
  {
    id: 'vip',
    name: 'Gốm Độc Bản',
    min: 10000000,
    discount: 5,
    badge: '👑',
    gradientColors: ['#27272A', '#18181B', '#09090B'] as [string, string, ...string[]],
    watercolorBlobs: ['#52525B', '#3F3F46', '#71717A', '#3F3F46'],
    logoTint: '#FFFFFF',
    accentColor: '#EF4444',
    flameColor: '#FFFFFF',
  },
];

export default function DealsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useSettings();
  const { user, userProfile, refreshProfile } = useAuth();
  const dialog = useDialog();

  // Loyalty calculations
  const [totalSpent, setTotalSpent] = useState<number>(() => Number(userProfile?.totalSpent || (userProfile as any)?.spentTotal || 0));
  const [redeemedPoints, setRedeemedPoints] = useState<number>(0);
  const [, setLoadingLoyalty] = useState<boolean>(true);

  // Vouchers state from Firestore
  const [coupons, setCoupons] = useState<CouponItem[]>([]);
  const [, setLoadingCoupons] = useState<boolean>(true);
  const [dealsCatalog, setDealsCatalog] = useState<DealCatalogItem[]>([]);
  const [loadingDeals, setLoadingDeals] = useState<boolean>(true);
  const [dealFilter, setDealFilter] = useState<'all' | 'collect' | 'voucher' | 'gift'>('all');
  const [processingDealId, setProcessingDealId] = useState<string | null>(null);
  const [checkingIn, setCheckingIn] = useState<boolean>(false);
  const [localCheckInOverride, setLocalCheckInOverride] = useState<{
    lastCheckInDate: string;
    checkInStreak: number;
    bonusPoints: number;
  } | null>(null);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  // Modal QR mã thành viên
  const [qrModalVisible, setQrModalVisible] = useState<boolean>(false);

  // 1. Tải tổng chi tiêu thực tế từ các đơn hàng hoàn thành & đồng bộ voucher thăng hạng
  const fetchLoyaltyData = useCallback(async () => {
    if (!user) {
      setTotalSpent(0);
      setRedeemedPoints(0);
      setLoadingLoyalty(false);
      return;
    }

    try {
      const res = await syncUserLoyaltyAndVouchers(userProfile?.uid || user.uid, userProfile);
      setRedeemedPoints(res.redeemedPoints);
      setTotalSpent(res.totalSpent);
    } catch {
      setTotalSpent(Number(userProfile?.totalSpent || (userProfile as any)?.spentTotal || 0));
    } finally {
      setLoadingLoyalty(false);
    }
  }, [user, userProfile]);

  // 2. Tải danh sách Voucher (Kho quà) và Danh mục Đổi quà / Thu thập từ Firestore
  const fetchCouponsData = useCallback(async (forceRefresh = false) => {
    setLoadingCoupons(true);
    setLoadingDeals(true);
    const activeUid = userProfile?.uid || user?.uid;
    try {
      const [vaultData, catalogData] = await Promise.all([
        getActiveCoupons(activeUid, forceRefresh),
        getDealsCatalog(activeUid, user?.uid),
      ]);
      setCoupons(vaultData);
      setDealsCatalog(catalogData);
    } catch (e) {
      console.warn('Lỗi tải ưu đãi từ Firestore: ' + String(e));
    } finally {
      setLoadingCoupons(false);
      setLoadingDeals(false);
    }
  }, [user, userProfile?.uid]);

  useEffect(() => {
    fetchLoyaltyData();
    fetchCouponsData(false);
  }, [fetchLoyaltyData, fetchCouponsData]);

  useFocusEffect(
    useCallback(() => {
      fetchCouponsData(true);
    }, [fetchCouponsData])
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refreshProfile(), fetchLoyaltyData(), fetchCouponsData(true)]);
    setRefreshing(false);
  };

  // Xử lý đổi điểm hoặc thu thập voucher miễn phí (gọi Cloud Function Transaction bảo mật)
  const executeClaimOrRedeem = async (deal: DealCatalogItem) => {
    if (processingDealId) return;
    setProcessingDealId(deal.id);
    try {
      const res = await claimOrRedeemDealSecure(deal.id);
      if (res.success) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        // Cập nhật UI tức thì và đồng bộ nền Firestore (không chặn hộp thoại thành công)
        setDealsCatalog((prev) =>
          prev.map((item) => {
            if (item.id !== deal.id) return item;
            const nextUserCount = res.userClaimedCount ?? item.userClaimedCount + 1;
            const nextClaimedCount = item.claimedCount + 1;
            const nextRemaining =
              item.remainingSlots !== null ? Math.max(0, item.remainingSlots - 1) : null;
            return {
              ...item,
              userClaimedCount: nextUserCount,
              claimedCount: nextClaimedCount,
              remainingSlots: nextRemaining,
              isClaimed: nextUserCount >= item.maxPerUser,
              isOutOfStock: nextRemaining !== null && nextRemaining <= 0,
            };
          })
        );
        Promise.all([refreshProfile(), fetchLoyaltyData(), fetchCouponsData(true)]).catch(() => {});

        const title =
          deal.claimMode === 'collect_free'
            ? 'Thu thập thành công!'
            : deal.rewardKind === 'ceramic_gift'
            ? 'Đổi quà gốm thành công!'
            : 'Đổi ưu đãi thành công!';
        const desc =
          deal.claimMode === 'collect_free'
            ? `Voucher "${deal.name}" (${res.code}) đã được lưu vào Kho quà của tài khoản bạn.`
            : `Đã dùng ${res.pointsSpent} Điểm Gốm để đổi "${deal.name}". Mã ${res.code} đã được lưu trong Kho quà của bạn.`;

        dialog.alert(title, desc, [
          { text: 'Để sau', style: 'cancel' },
          { text: 'Mở Kho quà', onPress: () => router.push('/vouchers') },
        ]);
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        dialog.alert('Không thể thực hiện', res.message || 'Vui lòng thử lại sau.');
      }
    } finally {
      setProcessingDealId(null);
    }
  };

  const handlePressDealAction = (deal: DealCatalogItem) => {
    if (processingDealId) return;

    if (!user) {
      dialog.confirm(
        'Yêu cầu đăng nhập',
        'Vui lòng đăng nhập tài khoản Tiệm Nhà Gốm để đổi quà và lưu voucher vào Kho quà của bạn.',
        () => router.push('/auth/login' as any),
        'Đăng nhập',
        'Hủy'
      );
      return;
    }

    if (deal.isClaimed) {
      router.push('/vouchers');
      return;
    }

    if (deal.isOutOfStock) return;

    if (deal.claimMode === 'collect_free') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      executeClaimOrRedeem(deal);
      return;
    }

    // Đổi bằng Điểm Gốm
    if (points < deal.pointsCost) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      dialog.alert(
        'Chưa đủ Điểm Gốm',
        `Bạn cần ${deal.pointsCost} Điểm Gốm để đổi "${deal.name}" (hiện có ${points} điểm). Hãy mua sắm thêm để tích lũy điểm nhé!`
      );
      return;
    }

    dialog.confirm(
      deal.rewardKind === 'ceramic_gift' ? 'Xác nhận đổi quà gốm' : 'Xác nhận đổi ưu đãi',
      `Dùng ${deal.pointsCost} Điểm Gốm để đổi "${deal.name}"?\n\nĐiểm còn lại sau khi đổi: ${Math.max(0, points - deal.pointsCost)} điểm. Quà sẽ được lưu ngay vào Kho quà của tài khoản bạn.`,
      () => executeClaimOrRedeem(deal),
      'Đổi ngay',
      'Hủy'
    );
  };

  const filteredDeals = React.useMemo(() => {
    if (dealFilter === 'all') return dealsCatalog;
    if (dealFilter === 'collect') return dealsCatalog.filter((d) => d.claimMode === 'collect_free');
    if (dealFilter === 'gift') return dealsCatalog.filter((d) => d.rewardKind === 'ceramic_gift');
    return dealsCatalog.filter(
      (d) => d.claimMode === 'redeem_points' && d.rewardKind === 'voucher'
    );
  }, [dealsCatalog, dealFilter]);

  // Xác định hạng hội viên theo tổng chi tiêu
  let currentTier = MEMBERSHIP_TIERS[0];
  let nextTier: (typeof MEMBERSHIP_TIERS)[0] | null = MEMBERSHIP_TIERS[1];

  for (let i = MEMBERSHIP_TIERS.length - 1; i >= 0; i--) {
    if (totalSpent >= MEMBERSHIP_TIERS[i].min) {
      currentTier = MEMBERSHIP_TIERS[i];
      nextTier = MEMBERSHIP_TIERS[i + 1] || null;
      break;
    }
  }

  // Cứ 10.000đ = 1 điểm (kết hợp kiểm tra membershipTier / tier giống trang Profile)
  const manualTierRaw = userProfile?.membershipTier || userProfile?.tier;
  if (manualTierRaw && typeof manualTierRaw === 'string') {
    const cTier = manualTierRaw.toLowerCase().trim();
    let manualIdx = -1;
    if (cTier === 'vip' || cTier.includes('độc bản') || cTier.includes('doc ban')) manualIdx = 3;
    else if (cTier === 'mem' || cTier.includes('men') || cTier.includes('gom men')) manualIdx = 2;
    else if (cTier === 'new' || cTier.includes('nung') || cTier.includes('gom nung')) manualIdx = 1;
    if (manualIdx > -1) {
      const currentIdx = MEMBERSHIP_TIERS.findIndex((t) => t.id === currentTier.id);
      if (manualIdx > currentIdx) {
        currentTier = MEMBERSHIP_TIERS[manualIdx];
        nextTier = MEMBERSHIP_TIERS[manualIdx + 1] || null;
      }
    }
  }
  const points =
    calculateCeramicPoints(totalSpent, userProfile, redeemedPoints) +
    (localCheckInOverride &&
    String((userProfile as any)?.lastCheckInDate || '') !== localCheckInOverride.lastCheckInDate
      ? localCheckInOverride.bonusPoints
      : 0);
  const memberCode = `TNG-${(user?.uid || userProfile?.uid || 'GOM').substring(0, 8).toUpperCase()}`;

  const effectiveCheckInProfile = React.useMemo(() => {
    if (
      localCheckInOverride &&
      String((userProfile as any)?.lastCheckInDate || '') !== localCheckInOverride.lastCheckInDate
    ) {
      return {
        ...(userProfile || {}),
        lastCheckInDate: localCheckInOverride.lastCheckInDate,
        checkInStreak: localCheckInOverride.checkInStreak,
      };
    }
    return userProfile;
  }, [userProfile, localCheckInOverride]);

  const checkInState = React.useMemo(
    () => getCheckInUiState(effectiveCheckInProfile),
    [effectiveCheckInProfile]
  );

  const handleDailyCheckIn = async () => {
    if (checkingIn || checkInState.checkedInToday) return;

    if (!user) {
      dialog.confirm(
        'Yêu cầu đăng nhập',
        'Vui lòng đăng nhập tài khoản Tiệm Nhà Gốm để điểm danh chuỗi 7 ngày và tích lũy Điểm Gốm nhé!',
        () => router.push('/auth/login' as any),
        'Đăng nhập',
        'Hủy'
      );
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setCheckingIn(true);
    try {
      const res = await dailyCheckInSecure();
      if (res.success && res.dateKey) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setLocalCheckInOverride({
          lastCheckInDate: res.dateKey,
          checkInStreak: res.streak || 1,
          bonusPoints: res.pointsEarned || 10,
        });
        // Đồng bộ nền về AuthContext + Firestore để không chặn thông báo thành công
        Promise.all([refreshProfile(), fetchLoyaltyData()]).catch(() => {});
        const isDay7 = res.streak === 7;
        dialog.alert(
          isDay7 ? 'Chúc mừng chuỗi 7 ngày!' : 'Điểm danh thành công!',
          isDay7
            ? `Tuyệt vời! Bạn vừa hoàn thành chuỗi 7 ngày liên tiếp và nhận ngay +${res.pointsEarned} Điểm Gốm vào tài khoản.`
            : `Bạn vừa nhận +${res.pointsEarned} Điểm Gốm (Chuỗi ${res.streak}/7 ngày). Nhớ quay lại ngày mai để giữ chuỗi và nhận +50 điểm ở ngày thứ 7 nhé!`
        );
      } else {
        if (res.errorCode === 'ALREADY_CHECKED_IN' && res.dateKey) {
          setLocalCheckInOverride({
            lastCheckInDate: res.dateKey,
            checkInStreak: res.streak || 1,
            bonusPoints: 0,
          });
          refreshProfile().catch(() => {});
        }
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        dialog.alert('Thông báo', res.message || 'Không thể điểm danh lúc này.');
      }
    } finally {
      setCheckingIn(false);
    }
  };

  const [scrollY, setScrollY] = useState(0);

  const Colors = useThemeColor();
  const isDark = Colors.cardBackground !== '#FFFFFF';
  const styles = React.useMemo(() => getStyles(Colors, isDark), [Colors, isDark]);

  const getTierName = (tierId: string) => {
    switch (tierId) {
      case 'null': return t('tierGomMoc');
      case 'new': return t('tierGomNung');
      case 'mem': return t('tierGomMen');
      case 'vip': return t('tierGomDocBan');
      default: return t('tierGomMoc');
    }
  };

  return (
    <View style={styles.safeArea}>
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} backgroundColor={Colors.background} />
      <Header
        title={t('deals')}
        showBack={false}
        showSearch={false}
        showCart={true}
        transparent
        scrollY={scrollY}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top + 56 + 8 }]}
        onScroll={(e) => {
          const y = e.nativeEvent.contentOffset.y;
          setScrollY((prev) => (y > 60 && prev > 60 ? prev : y));
        }}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={currentTier.gradientColors[0]}
            colors={[currentTier.gradientColors[0]]}
          />
        }
      >
        {/* ================= KHỐI TỔNG QUAN ĐẦU TRANG (HIỆU ỨNG DÒNG CHẢY MEN GỐM / MÀU NƯỚC LOANG) ================= */}
        <View style={styles.topSummaryRow}>
          {/* Card 1: Hạng thành viên & Điểm tích lũy */}
          <ScalePressable
            style={styles.tierPointsTouch}
            activeScale={0.98}
            onPress={() => router.push('/membership-privileges')}
          >
            <GlazeFluidCard
              gradientColors={currentTier.gradientColors}
              blobs={currentTier.watercolorBlobs}
              borderRadius={20}
              style={styles.tierPointsCard}
            >
              <View style={styles.tierPointsLeft}>
                {/* Logo Tiệm Nhà Gốm đồng bộ chuẩn xác như trang chủ */}
                <Image
                  source={require('../../../assets/images/logongang.webp')}
                  style={styles.headerBrandLogo}
                  contentFit="contain"
                  contentPosition="left"
                  tintColor="#FFFFFF"
                />

                <Text style={styles.tierNameLabel}>
                  {t('tier') || 'Hạng'} {getTierName(currentTier.id)}
                </Text>

                <View style={styles.pointsRow}>
                  <Text style={styles.pointsNumber}>{points}</Text>
                  {/* Icon bình gốm đặc (Điểm Gốm) */}
                  <CeramicPointIcon
                    size={18}
                    color="#FFFFFF"
                    style={styles.flameIcon}
                  />
                </View>
              </View>

              {/* Nút tròn xem QR / Mã vạch thẻ */}
              <TouchableOpacity
                style={styles.qrScanBtn}
                activeOpacity={0.8}
                onPress={(e) => {
                  e.stopPropagation();
                  setQrModalVisible(true);
                }}
              >
                <Ionicons name="qr-code-outline" size={22} color="#FFFFFF" />
              </TouchableOpacity>
            </GlazeFluidCard>
          </ScalePressable>

          {/* Card 2: Kho quà (Hiệu ứng dòng chảy men gốm đồng bộ, chuyển sang /vouchers) */}
          <ScalePressable
            style={styles.giftVaultTouch}
            activeScale={0.98}
            onPress={() => router.push('/vouchers')}
          >
            <GlazeFluidCard
              gradientColors={currentTier.gradientColors}
              blobs={currentTier.watercolorBlobs}
              borderRadius={20}
              style={styles.giftVaultCard}
            >
              <Text style={styles.giftVaultTitle}>{t('giftVault')}</Text>

              {/* Hàng số lượng quà: Sử dụng icon quà phẳng vector đồng bộ */}
              <View style={styles.giftVaultCountRow}>
                <Text style={styles.giftVaultCount}>{coupons.length || 0}</Text>
                <Ionicons name="gift-outline" size={17} color="#FFFFFF" style={styles.giftFlatIcon} />
                <Ionicons name="chevron-forward" size={14} color="#FFFFFF" />
              </View>
            </GlazeFluidCard>
          </ScalePressable>
        </View>

        {/* ================= KHỐI ĐIỂM DANH CHUỖI 7 NGÀY NHẬN ĐIỂM GỐM ================= */}
        <View style={styles.checkInCard}>
          <View style={styles.checkInHeaderRow}>
            <View style={styles.checkInHeaderLeft}>
              <View
                style={[
                  styles.checkInIconCircle,
                  { backgroundColor: isDark ? '#33281D' : '#F4E4CE' },
                ]}
              >
                <Ionicons
                  name="calendar"
                  size={19}
                  color={isDark ? '#E8CCB2' : '#7C5332'}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.checkInTitle} numberOfLines={1}>Điểm danh hằng ngày</Text>
                <Text style={styles.checkInSubtitle} numberOfLines={1}>
                  {checkInState.streakBroken
                    ? 'Chuỗi trước đã ngắt · Bắt đầu lại'
                    : 'Chuỗi 7 ngày · Ngày 7 +50 điểm'}
                </Text>
              </View>
            </View>
            <View style={styles.checkInStreakPill}>
              <Text style={styles.checkInStreakPillText}>
                {checkInState.completedDays}/7 ngày
              </Text>
            </View>
          </View>

          {/* 7 ô mốc ngày liên tiếp (Ngày 1..6: +10 điểm, Ngày 7: +50 điểm) */}
          <View style={styles.checkInDaysRow}>
            {[1, 2, 3, 4, 5, 6, 7].map((dayNum) => {
              const isDay7 = dayNum === 7;
              const rewardAmt = isDay7 ? 50 : 10;
              const isDone = dayNum <= checkInState.completedDays;
              const isTodayTarget = !checkInState.checkedInToday && dayNum === checkInState.nextDay;

              return (
                <View key={dayNum} style={styles.checkInDayCol}>
                  <View
                    style={[
                      styles.checkInDayCell,
                      isDay7 && !isDone && styles.checkInDayCellSpecial,
                      isTodayTarget && styles.checkInDayCellToday,
                      isDone && styles.checkInDayCellDone,
                    ]}
                  >
                    <Text
                      style={[
                        styles.checkInDayReward,
                        isDay7 && !isDone && styles.checkInDayRewardSpecial,
                        isDone && styles.checkInDayRewardDone,
                      ]}
                    >
                      +{rewardAmt}
                    </Text>
                    <View style={styles.checkInDayIconSlot}>
                      {isDone ? (
                        <Ionicons name="checkmark-circle" size={16} color="#FFFFFF" />
                      ) : isDay7 ? (
                        <Ionicons
                          name="gift"
                          size={15}
                          color={isDark ? '#F0D095' : '#96681B'}
                        />
                      ) : (
                        <CeramicPointIcon
                          size={14}
                          color={
                            isTodayTarget
                              ? '#9C7156'
                              : isDark
                              ? '#A8A29E'
                              : '#8C847B'
                          }
                        />
                      )}
                    </View>
                  </View>
                  <Text
                    style={[
                      styles.checkInDayLabel,
                      (isDone || isTodayTarget) && styles.checkInDayLabelActive,
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                  >
                    Ngày {dayNum}
                  </Text>
                </View>
              );
            })}
          </View>

          <ScalePressable
            style={[
              styles.checkInActionBtn,
              checkInState.checkedInToday && styles.checkInActionBtnDone,
            ]}
            activeScale={0.97}
            disabled={checkingIn || checkInState.checkedInToday}
            onPress={handleDailyCheckIn}
          >
            {checkingIn ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : checkInState.checkedInToday ? (
              <>
                <Ionicons
                  name="checkmark-circle"
                  size={17}
                  color={isDark ? '#E8CCB2' : '#7C5332'}
                />
                <Text style={styles.checkInActionTextDone}>
                  Đã điểm danh hôm nay
                </Text>
              </>
            ) : (
              <>
                <CeramicPointIcon size={15} color="#FFFFFF" />
                <Text style={styles.checkInActionText}>
                  Điểm danh ngày {checkInState.nextDay} (+{checkInState.nextRewardPoints} Điểm Gốm)
                </Text>
              </>
            )}
          </ScalePressable>
        </View>

        {/* ================= PHÂN MỤC: ĐỔI QUÀ & THU THẬP ƯU ĐÃI (LIÊN KẾT VOUCHER DASHBOARD) ================= */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>{t('newDealsTitle') || 'Ưu đãi mới'}</Text>
          {dealsCatalog.length > 0 && (
            <Text style={styles.sectionCountLabel}>{filteredDeals.length} ưu đãi</Text>
          )}
        </View>

        {/* Bộ lọc nhanh theo loại ưu đãi */}
        {dealsCatalog.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.dealFilterRow}
          >
            {[
              { key: 'all' as const, label: 'Tất cả' },
              { key: 'collect' as const, label: 'Thu thập miễn phí' },
              { key: 'voucher' as const, label: 'Đổi Voucher' },
              { key: 'gift' as const, label: 'Đổi Quà gốm' },
            ].map((tab) => {
              const active = dealFilter === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  style={[styles.dealFilterChip, active && styles.dealFilterChipActive]}
                  activeOpacity={0.8}
                  onPress={() => setDealFilter(tab.key)}
                >
                  <Text
                    style={[styles.dealFilterText, active && styles.dealFilterTextActive]}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        {loadingDeals && dealsCatalog.length === 0 ? (
          <View style={styles.dealsLoadingBox}>
            <ActivityIndicator size="small" color="#9C7156" />
          </View>
        ) : filteredDeals.length > 0 ? (
          <View style={styles.dealsListWrap}>
            {filteredDeals.map((deal) => {
              const isBusy = processingDealId === deal.id;
              const isCollect = deal.claimMode === 'collect_free';
              const isCeramicGift = deal.rewardKind === 'ceramic_gift';
              const canAfford = isCollect || points >= deal.pointsCost;

              const valueHeadline = isCeramicGift
                ? 'Quà tặng gốm thủ công'
                : deal.type === 'percent'
                ? `Giảm ${deal.value}%${deal.maxDiscount ? ` (tối đa ${formatCurrency(deal.maxDiscount)})` : ''}`
                : deal.type === 'free_ship'
                ? 'Miễn phí vận chuyển'
                : `Giảm ${formatCurrency(deal.value)}`;

              return (
                <View key={deal.id} style={styles.dealCard}>
                  {/* Cột trái: Ảnh sản phẩm gốm hoặc vòng tròn icon pastel men gốm */}
                  {deal.rewardImageUrl ? (
                    <Image
                      source={{ uri: deal.rewardImageUrl }}
                      style={styles.dealThumbImg}
                      contentFit="cover"
                    />
                  ) : (
                    <View
                      style={[
                        styles.dealIconCircle,
                        {
                          backgroundColor: isDark
                            ? isCeramicGift
                              ? '#352B1E'
                              : isCollect
                              ? '#33281D'
                              : '#382522'
                            : isCeramicGift
                            ? '#F5E4C4'
                            : isCollect
                            ? '#F4E4CE'
                            : '#F6DDD7',
                        },
                      ]}
                    >
                      <Ionicons
                        name={isCeramicGift ? 'gift' : isCollect ? 'sparkles' : 'pricetag'}
                        size={24}
                        color={
                          isDark
                            ? isCeramicGift
                              ? '#F0D095'
                              : isCollect
                              ? '#E8CCB2'
                              : '#EEA898'
                            : isCeramicGift
                            ? '#96681B'
                            : isCollect
                            ? '#7C5332'
                            : '#B5482B'
                        }
                      />
                    </View>
                  )}

                  {/* Cột giữa & phải: Thông tin + Nút hành động */}
                  <View style={styles.dealBody}>
                    <View style={styles.dealBadgeRow}>
                      <View
                        style={[
                          styles.dealKindBadge,
                          isCollect
                            ? styles.dealKindBadgeCollect
                            : isCeramicGift
                            ? styles.dealKindBadgeGift
                            : styles.dealKindBadgePoints,
                        ]}
                      >
                        <Text
                          style={[
                            styles.dealKindBadgeText,
                            isCollect
                              ? styles.dealKindBadgeTextCollect
                              : isCeramicGift
                              ? styles.dealKindBadgeTextGift
                              : styles.dealKindBadgeTextPoints,
                          ]}
                        >
                          {isCollect
                            ? 'Thu thập miễn phí'
                            : isCeramicGift
                            ? 'Đổi quà gốm'
                            : 'Đổi Voucher'}
                        </Text>
                      </View>
                      {deal.userClaimedCount > 0 && !deal.isClaimed ? (
                        <Text style={styles.dealSlotsText}>
                          Đã đổi {deal.userClaimedCount}/{deal.maxPerUser}
                        </Text>
                      ) : deal.remainingSlots !== null && !deal.isOutOfStock ? (
                        <Text style={styles.dealSlotsText}>
                          Còn {deal.remainingSlots} lượt
                        </Text>
                      ) : null}
                    </View>

                    <Text style={styles.dealTitle} numberOfLines={2}>
                      {deal.name}
                    </Text>

                    <Text style={styles.dealSubtitle} numberOfLines={2}>
                      {deal.conditions || valueHeadline}
                    </Text>

                    <View style={styles.dealBottomRow}>
                      <View style={styles.dealMetaCol}>
                        {deal.expiryDate ? (
                          <Text style={styles.dealExpiryText}>
                            HSD: {deal.expiryDate}
                          </Text>
                        ) : (
                          <Text style={styles.dealExpiryText}>
                            {deal.minOrder && deal.minOrder > 0
                              ? `Đơn từ ${formatCurrency(deal.minOrder)}`
                              : 'Áp dụng mọi đơn'}
                          </Text>
                        )}
                      </View>

                      <ScalePressable
                        style={[
                          styles.dealActionBtn,
                          deal.isClaimed && styles.dealActionBtnClaimed,
                          deal.isOutOfStock && styles.dealActionBtnDisabled,
                          !deal.isClaimed && !deal.isOutOfStock && !canAfford && styles.dealActionBtnLocked,
                        ]}
                        activeScale={0.95}
                        disabled={isBusy || deal.isOutOfStock}
                        onPress={() => handlePressDealAction(deal)}
                      >
                        {isBusy ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : deal.isClaimed ? (
                          <>
                            <Ionicons
                              name="checkmark-circle"
                              size={15}
                              color={isDark ? '#E8CCB2' : '#7C5332'}
                            />
                            <Text style={styles.dealActionTextClaimed}>
                              {isCollect ? 'Đã thu thập' : 'Đã đổi'}
                            </Text>
                          </>
                        ) : deal.isOutOfStock ? (
                          <Text style={styles.dealActionTextDisabled}>Hết lượt</Text>
                        ) : isCollect ? (
                          <Text style={styles.dealActionText}>Thu thập</Text>
                        ) : (
                          <>
                            <CeramicPointIcon size={14} color="#FFFFFF" />
                            <Text style={styles.dealActionText}>
                              Đổi {deal.pointsCost}
                            </Text>
                          </>
                        )}
                      </ScalePressable>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        ) : (
          /* Khối trạng thái rỗng khi chưa có ưu đãi nào trong danh mục đang chọn */
          <View style={styles.comingSoonCenterCard}>
            <View style={[styles.comingSoonIconCircle, { backgroundColor: isDark ? '#382522' : '#F6DDD7' }]}>
              <Ionicons name="gift" size={36} color={isDark ? '#EEA898' : '#B5482B'} />
            </View>

            <Text style={styles.comingSoonMainTitle}>{t('comingSoonTitle')}</Text>

            <Text style={styles.comingSoonSubDesc}>
              {t('dealsComingSoonDesc')}
            </Text>

            {/* Badge hiển thị điểm gốm khả dụng */}
            <View style={styles.userPointsBadge}>
              <CeramicPointIcon size={16} color={currentTier.gradientColors[0]} />
              <Text style={styles.userPointsBadgeText}>
                {t('youHavePointsAvailable', { points })}
              </Text>
            </View>

            <ScalePressable
              style={[
                styles.explorePrivilegesBtn,
                { backgroundColor: currentTier.gradientColors[0] || '#9C7156' },
              ]}
              activeScale={0.97}
              onPress={() => router.push('/membership-privileges')}
            >
              <View style={styles.explorePrivilegesContent}>
                <Text
                  style={styles.explorePrivilegesText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.82}
                >
                  {t('exploreTierPrivileges', { tier: getTierName(currentTier.id) })}
                </Text>
                <Ionicons name="arrow-forward" size={16} color="#FFFFFF" style={{ flexShrink: 0 }} />
              </View>
            </ScalePressable>
          </View>
        )}
      </ScrollView>

      {/* ================= MODAL: MÃ THÀNH VIÊN SỐ (QR & BARCODE) ================= */}
      <AnimatedCenterModal
        visible={qrModalVisible}
        onClose={() => setQrModalVisible(false)}
        contentStyle={styles.qrCardModal}
      >
        <View style={styles.modalHeader}>
          <Text style={styles.modalTitle}>{t('digitalMemberCardTitle')}</Text>
          <ScalePressable
            onPress={() => setQrModalVisible(false)}
            style={styles.modalCloseBtn}
            activeScale={0.9}
          >
            <Ionicons name="close" size={20} color="#2B2928" />
          </ScalePressable>
        </View>

        <View style={styles.qrModalBody}>
          <View style={styles.qrBox}>
            <Image
              source={{
                uri: `https://api.qrserver.com/v1/create-qr-code/?size=360x360&margin=8&color=231B15&bgcolor=FFFFFF&data=${encodeURIComponent(
                  userProfile?.phone || user?.phoneNumber || memberCode
                )}`,
              }}
              style={{ width: 168, height: 168 }}
              contentFit="contain"
            />
          </View>

          <Text style={styles.qrCodeLabel}>{memberCode}</Text>
          <Text style={styles.qrTierName}>
            {userProfile?.displayName || user?.displayName || t('guest')} • {t('tier') || 'Hạng'} {getTierName(currentTier.id)} • {points} {t('pointsUnit')}
          </Text>

          <View style={styles.barcodePlaceholder}>
            <Image
              source={{
                uri: `https://bwipjs-api.metafloor.com/?bcid=code128&text=${encodeURIComponent(
                  memberCode
                )}&scale=3&height=12&includetext=false&barcolor=231B15&backgroundcolor=FFFFFF`,
              }}
              style={{ width: 220, height: 48 }}
              contentFit="contain"
            />
          </View>

          <Text style={styles.qrModalHint}>
            {t('qrModalScanHint')}
          </Text>

          <ScalePressable
            style={styles.qrCloseActionBtn}
            onPress={() => setQrModalVisible(false)}
            activeScale={0.96}
          >
            <GlazeFluidCard
              gradientColors={currentTier.gradientColors}
              blobs={currentTier.watercolorBlobs}
              borderRadius={26}
              style={styles.qrCloseActionGradient}
            >
              <Text style={styles.qrCloseActionText}>{t('close')}</Text>
            </GlazeFluidCard>
          </ScalePressable>
        </View>
      </AnimatedCenterModal>
    </View>
  );
}

const getStyles = (Colors: any, isDark: boolean) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: Colors.background,
    },
    scrollContent: {
      paddingBottom: 110,
    },

    // ================= KHỐI TỔNG QUAN ĐẦU TRANG =================
    topSummaryRow: {
      flexDirection: 'row',
      paddingHorizontal: 16,
      paddingTop: 0,
      marginBottom: 16,
      gap: 12,
      width: '100%',
    },
    // Card 1: Hạng & Điểm
    tierPointsTouch: {
      flex: 1.85,
      borderRadius: 20,
      height: 104,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: isDark ? 0 : 0.16,
      shadowRadius: 8,
      elevation: isDark ? 0 : 4,
    },
    tierPointsCard: {
      paddingVertical: 12,
      paddingHorizontal: 16,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      borderRadius: 20,
      height: 104,
      width: '100%',
    },
    tierPointsLeft: {
      flex: 1,
      justifyContent: 'space-between',
      height: '100%',
    },
    headerBrandLogo: {
      width: 86,
      height: 22,
      marginTop: 2,
    },
    tierNameLabel: {
      fontSize: 11.5,
      color: 'rgba(255, 255, 255, 0.92)',
      fontWeight: '600',
    },
    pointsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginBottom: 2,
    },
    pointsNumber: {
      fontSize: 20,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    flameIcon: {
      width: 18,
      height: 18,
      marginLeft: 2,
    },
    qrScanBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: 'rgba(255, 255, 255, 0.22)',
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.35)',
    },

    // Card 2: Kho quà
    giftVaultTouch: {
      flex: 1,
      borderRadius: 20,
      height: 104,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: isDark ? 0 : 0.16,
      shadowRadius: 8,
      elevation: isDark ? 0 : 4,
    },
    giftVaultCard: {
      paddingVertical: 14,
      paddingHorizontal: 14,
      justifyContent: 'space-between',
      borderRadius: 20,
      height: 104,
      width: '100%',
    },
    giftVaultTitle: {
      fontSize: 13,
      fontWeight: '600',
      color: 'rgba(255, 255, 255, 0.92)',
    },
    giftVaultCountRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginBottom: 2,
    },
    giftVaultCount: {
      fontSize: 20,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    giftFlatIcon: {
      marginHorizontal: 1,
    },

    // BANNER HỘI VIÊN
    membershipBanner: {
      marginHorizontal: 16,
      marginTop: 16,
      backgroundColor: Colors.cardBackground,
      borderRadius: 20,
      paddingVertical: 14,
      paddingHorizontal: 16,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8E1D8',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0 : 0.04,
      shadowRadius: 4,
      elevation: isDark ? 0 : 1,
    },
    membershipBannerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      flex: 1,
    },
    bannerIconCircle: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : '#FAF8F5',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8CCB2',
    },
    membershipBannerTitle: {
      fontSize: 12.5,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    membershipBannerSub: {
      fontSize: 11,
      color: isDark ? '#9E968D' : '#6E665D',
      marginTop: 2,
    },

    // SECTION HEADER
    sectionHeaderRow: {
      paddingHorizontal: 16,
      marginTop: 24,
      marginBottom: 12,
    },
    sectionTitle: {
      fontSize: 18,
      fontWeight: '700',
      color: Colors.textPrimary,
    },

    // ================= KHỐI CHÍNH GIỮA "SẮP RA MẮT" =================
    comingSoonCenterCard: {
      marginHorizontal: 16,
      backgroundColor: Colors.cardBackground,
      borderRadius: 20,
      paddingVertical: 36,
      paddingHorizontal: 20,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8E1D8',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: isDark ? 0 : 0.05,
      shadowRadius: 8,
      elevation: isDark ? 0 : 2,
    },
    comingSoonIconCircle: {
      width: 78,
      height: 78,
      borderRadius: 39,
      backgroundColor: isDark ? '#382522' : '#F6DDD7',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 16,
    },
    comingSoonMainTitle: {
      fontSize: 20,
      fontWeight: '700',
      color: Colors.textPrimary,
      letterSpacing: 1.5,
      textAlign: 'center',
      marginBottom: 10,
    },
    comingSoonSubDesc: {
      fontSize: 13,
      color: isDark ? '#9E968D' : '#6E665D',
      textAlign: 'center',
      lineHeight: 19,
      paddingHorizontal: 12,
      marginBottom: 20,
    },
    userPointsBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : '#F6F4EC',
      borderWidth: 1,
      borderColor: isDark ? '#9C7156' : '#E8CCB2',
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 20,
      marginBottom: 24,
    },
    userPointsBadgeText: {
      fontSize: 12.5,
      color: isDark ? '#9E968D' : '#6E665D',
    },
    userPointsBold: {
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#2B2928',
    },
    explorePrivilegesBtn: {
      width: '100%',
      height: 52,
      borderRadius: 26,
      justifyContent: 'center',
      alignItems: 'center',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: isDark ? 0 : 0.16,
      shadowRadius: 8,
      elevation: isDark ? 0 : 4,
    },
    explorePrivilegesContent: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingHorizontal: 18,
      width: '100%',
    },
    explorePrivilegesText: {
      fontSize: 14.5,
      fontWeight: '700',
      color: '#FFFFFF',
      textAlign: 'center',
      flexShrink: 1,
    },

    // ================= MODAL QR CODE =================
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.65)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 20,
    },
    modalHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      width: '100%',
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? (Colors.divider || '#2A2A2A') : '#F0ECE6',
    },
    modalTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    modalCloseBtn: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : '#F6F4EC',
      alignItems: 'center',
      justifyContent: 'center',
    },
    qrCardModal: {
      width: '100%',
      backgroundColor: Colors.cardBackground,
      borderRadius: 20,
      padding: 20,
      alignItems: 'center',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8E1D8',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: isDark ? 0 : 0.2,
      shadowRadius: 16,
      elevation: isDark ? 0 : 6,
    },
    qrModalBody: {
      alignItems: 'center',
      paddingTop: 16,
      width: '100%',
    },
    qrBox: {
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : '#F6F4EC',
      padding: 16,
      borderRadius: 16,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8CCB2',
      marginBottom: 12,
    },
    qrCodeLabel: {
      fontFamily: 'monospace',
      fontSize: 16,
      fontWeight: '700',
      color: Colors.textPrimary,
      letterSpacing: 2,
      marginBottom: 4,
    },
    qrTierName: {
      fontSize: 12,
      color: isDark ? '#9E968D' : '#6E665D',
      marginBottom: 16,
      textAlign: 'center',
    },
    barcodePlaceholder: {
      width: '100%',
      alignItems: 'center',
      marginBottom: 16,
    },
    barcodeLinesRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      height: 40,
      paddingHorizontal: 16,
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : '#FAF8F5',
      borderRadius: 10,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8CCB2',
    },
    barcodeBar: {
      backgroundColor: isDark ? '#E8CCB2' : '#2B2928',
      borderRadius: 1,
    },
    qrModalHint: {
      fontSize: 11,
      color: isDark ? '#9E968D' : '#6E665D',
      textAlign: 'center',
      lineHeight: 16,
      marginBottom: 18,
      paddingHorizontal: 8,
    },
    qrCloseActionBtn: {
      width: '100%',
      borderRadius: 26,
      overflow: 'hidden',
    },
    qrCloseActionGradient: {
      height: 52,
      alignItems: 'center',
      justifyContent: 'center',
      width: '100%',
    },
    qrCloseActionText: {
      fontSize: 14,
      fontWeight: '700',
      color: '#FFFFFF',
    },

    // Khối Điểm danh chuỗi 7 ngày nhận Điểm Gốm
    checkInCard: {
      marginHorizontal: 16,
      marginBottom: 22,
      padding: 16,
      borderRadius: 20,
      backgroundColor: isDark ? '#121212' : '#FFFFFF',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#EFEAE3',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0 : 0.04,
      shadowRadius: 8,
      elevation: isDark ? 0 : 2,
    },
    checkInHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      marginBottom: 14,
    },
    checkInHeaderLeft: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    checkInIconCircle: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkInTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: Colors.textPrimary,
      marginBottom: 1,
    },
    checkInSubtitle: {
      fontSize: 11.5,
      color: Colors.textMuted,
    },
    checkInStreakPill: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 12,
      backgroundColor: isDark ? '#2B221A' : '#F4E4CE',
    },
    checkInStreakPillText: {
      fontSize: 11.5,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#7C5332',
    },
    checkInDaysRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: 5,
      marginBottom: 14,
    },
    checkInDayCol: {
      flex: 1,
      alignItems: 'center',
      gap: 5,
    },
    checkInDayCell: {
      width: '100%',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 9,
      paddingHorizontal: 2,
      borderRadius: 12,
      backgroundColor: isDark ? '#1B1A19' : '#FAF7F2',
      borderWidth: 1,
      borderColor: isDark ? 'transparent' : '#EFEAE3',
    },
    checkInDayCellSpecial: {
      backgroundColor: isDark ? '#2C2318' : '#F5E4C4',
      borderColor: isDark ? 'transparent' : '#E8CFA2',
    },
    checkInDayCellToday: {
      borderWidth: 1.5,
      borderColor: '#9C7156',
      backgroundColor: isDark ? '#261E18' : '#FDF5EE',
    },
    checkInDayCellDone: {
      backgroundColor: '#9C7156',
      borderColor: '#9C7156',
    },
    checkInDayReward: {
      fontSize: 11,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    checkInDayRewardSpecial: {
      color: isDark ? '#F0D095' : '#96681B',
      fontWeight: '800',
    },
    checkInDayRewardDone: {
      color: '#FFFFFF',
    },
    checkInDayIconSlot: {
      height: 22,
      alignItems: 'center',
      justifyContent: 'center',
      marginVertical: 2,
    },
    checkInDayLabel: {
      fontSize: 10.5,
      fontWeight: '600',
      color: Colors.textMuted,
      textAlign: 'center',
    },
    checkInDayLabelActive: {
      color: isDark ? '#E8CCB2' : '#9C7156',
      fontWeight: '700',
    },
    checkInActionBtn: {
      height: 44,
      borderRadius: 22,
      backgroundColor: '#9C7156',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
    },
    checkInActionBtnDone: {
      backgroundColor: isDark ? '#2B221A' : '#F4E4CE',
    },
    checkInActionText: {
      fontSize: 14,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    checkInActionTextDone: {
      fontSize: 13.5,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#7C5332',
    },

    // Danh mục Đổi quà & Thu thập ưu đãi
    sectionCountLabel: {
      fontSize: 12.5,
      fontWeight: '600',
      color: Colors.textMuted,
    },
    dealFilterRow: {
      paddingHorizontal: 16,
      paddingBottom: 14,
      gap: 8,
    },
    dealFilterChip: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 18,
      backgroundColor: isDark ? '#181818' : '#FFFFFF',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8E1D8',
    },
    dealFilterChipActive: {
      backgroundColor: '#9C7156',
      borderColor: '#9C7156',
    },
    dealFilterText: {
      fontSize: 13,
      fontWeight: '600',
      color: Colors.textSecondary,
    },
    dealFilterTextActive: {
      color: '#FFFFFF',
    },
    dealsLoadingBox: {
      paddingVertical: 40,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dealsListWrap: {
      paddingHorizontal: 16,
      gap: 12,
      paddingBottom: 24,
    },
    dealCard: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 13,
      padding: 14,
      borderRadius: 20,
      backgroundColor: isDark ? '#121212' : '#FFFFFF',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#EFEAE3',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0 : 0.04,
      shadowRadius: 8,
      elevation: isDark ? 0 : 2,
    },
    dealThumbImg: {
      width: 68,
      height: 68,
      borderRadius: 16,
      backgroundColor: isDark ? '#1E1E1E' : '#F6F4EC',
    },
    dealIconCircle: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dealBody: {
      flex: 1,
      minWidth: 0,
    },
    dealBadgeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
      marginBottom: 5,
    },
    dealKindBadge: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 8,
    },
    dealKindBadgeCollect: {
      backgroundColor: isDark ? '#2B221A' : '#F4E4CE',
    },
    dealKindBadgeGift: {
      backgroundColor: isDark ? '#352B1E' : '#F5E4C4',
    },
    dealKindBadgePoints: {
      backgroundColor: isDark ? '#382522' : '#F6DDD7',
    },
    dealKindBadgeText: {
      fontSize: 11,
      fontWeight: '700',
    },
    dealKindBadgeTextCollect: {
      color: isDark ? '#E8CCB2' : '#7C5332',
    },
    dealKindBadgeTextGift: {
      color: isDark ? '#F0D095' : '#96681B',
    },
    dealKindBadgeTextPoints: {
      color: isDark ? '#EEA898' : '#B5482B',
    },
    dealSlotsText: {
      fontSize: 11,
      fontWeight: '600',
      color: Colors.textMuted,
    },
    dealTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: Colors.textPrimary,
      lineHeight: 20,
      marginBottom: 3,
    },
    dealSubtitle: {
      fontSize: 12.5,
      color: Colors.textSecondary,
      lineHeight: 18,
      marginBottom: 10,
    },
    dealBottomRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    dealMetaCol: {
      flex: 1,
    },
    dealExpiryText: {
      fontSize: 11.5,
      color: Colors.textMuted,
    },
    dealActionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      height: 36,
      paddingHorizontal: 14,
      borderRadius: 18,
      backgroundColor: '#9C7156',
      minWidth: 96,
    },
    dealActionBtnClaimed: {
      backgroundColor: isDark ? '#2B221A' : '#F4E4CE',
    },
    dealActionBtnLocked: {
      backgroundColor: isDark ? '#3A2E26' : '#C2A895',
    },
    dealActionBtnDisabled: {
      backgroundColor: isDark ? '#242424' : '#E7E5E4',
    },
    dealActionText: {
      fontSize: 13,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    dealActionTextClaimed: {
      fontSize: 12.5,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#7C5332',
    },
    dealActionTextDisabled: {
      fontSize: 12.5,
      fontWeight: '600',
      color: Colors.textMuted,
    },
  });
