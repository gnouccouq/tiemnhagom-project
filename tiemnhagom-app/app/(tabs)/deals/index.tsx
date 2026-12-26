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
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { CeramicPointIcon } from '../../../src/components/CeramicPointIcon';
import { Header } from '../../../src/components/Header';
import { GlazeFluidCard } from '../../../src/components/GlazeFluidCard';
import { DailyCheckInCard } from '../../../src/components/DailyCheckInCard';
import { DealsLoyaltyHeroCard } from '../../../src/components/DealsLoyaltyHeroCard';
import { HotDealsShowcase } from '../../../src/components/HotDealsShowcase';
import { PointsInfoStationCard } from '../../../src/components/PointsInfoStationCard';
import { AnimatedCenterModal } from '../../../src/components/AnimatedCenterModal';
import { ScalePressable } from '../../../src/components/ScalePressable';
import { useAuth } from '../../../src/context/AuthContext';
import { useDialog } from '../../../src/context/DialogContext';
import { getUserOrders } from '../../../src/services/orderService';
import { syncUserLoyaltyAndVouchers, calculateCeramicPoints, getCachedLoyalty } from '../../../src/services/loyaltyService';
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
import { useLazyTabMount } from '../../../src/hooks/useLazyTabMount';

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
    min: 3000000,
    discount: 2,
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
    min: 10000000,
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
    min: 25000000,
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
  const mounted = useLazyTabMount();
  const Colors = useThemeColor();
  if (!mounted) {
    return <View style={{ flex: 1, backgroundColor: Colors.background }} />;
  }
  return <DealsScreenContent />;
}

function DealsScreenContent() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useSettings();
  const { user, userProfile, refreshProfile } = useAuth();
  const dialog = useDialog();

  const effectiveUserId = userProfile?.uid || user?.uid || '';
  const isLoggedIn = Boolean(effectiveUserId);

  // Loyalty calculations (khởi tạo từ cache / userProfile để tránh nháy số điểm chưa trừ điểm đã dùng)
  const initialCachedLoyalty = effectiveUserId ? getCachedLoyalty(effectiveUserId) : null;
  const [totalSpent, setTotalSpent] = useState<number>(() =>
    initialCachedLoyalty?.totalSpent ??
    Number(userProfile?.totalSpent || (userProfile as any)?.spentTotal || 0)
  );
  const [redeemedPoints, setRedeemedPoints] = useState<number>(() =>
    initialCachedLoyalty?.redeemedPoints ??
    Number((userProfile as any)?.redeemedPoints || 0)
  );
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
    if (!effectiveUserId) {
      setTotalSpent(0);
      setRedeemedPoints(0);
      setLoadingLoyalty(false);
      return;
    }

    try {
      const res = await syncUserLoyaltyAndVouchers(effectiveUserId, userProfile);
      setRedeemedPoints(res.redeemedPoints);
      setTotalSpent(res.totalSpent);
    } catch {
      setTotalSpent(Number(userProfile?.totalSpent || (userProfile as any)?.spentTotal || 0));
    } finally {
      setLoadingLoyalty(false);
    }
  }, [effectiveUserId, userProfile]);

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

    if (!isLoggedIn) {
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

  // Chỉ ghi đè hạng nếu admin gắn cờ manualTierOverride riêng (tránh kẹt hạng cũ khi nâng mốc chi tiêu 3tr/10tr/25tr)
  const manualTierRaw = (userProfile as any)?.manualTierOverride;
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

    if (!isLoggedIn) {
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
        const earned = res.pointsEarned || 10;
        const streakVal = res.streak || 1;
        setLocalCheckInOverride({
          lastCheckInDate: res.dateKey,
          checkInStreak: streakVal,
          bonusPoints: earned,
        });
        // Đồng bộ nền về AuthContext + Firestore để không chặn thông báo thành công
        Promise.all([refreshProfile(), fetchLoyaltyData()]).catch(() => {});
        const isDay7 = streakVal === 7;
        dialog.alert(
          isDay7 ? 'Chúc mừng chuỗi 7 ngày!' : 'Điểm danh thành công!',
          isDay7
            ? `Tuyệt vời! Bạn vừa hoàn thành chuỗi 7 ngày liên tiếp và nhận ngay +${earned} Điểm Gốm vào tài khoản.`
            : `Bạn vừa nhận +${earned} Điểm Gốm (Chuỗi ${streakVal}/7 ngày). Nhớ quay lại ngày mai để giữ chuỗi và nhận +50 điểm ở ngày thứ 7 nhé!`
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
  const scrollViewRef = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const dealsSectionYRef = React.useRef<number>(0);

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
        ref={scrollViewRef}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + 56 + 8,
            paddingBottom: Platform.OS === 'ios' ? Math.max(insets.bottom, 20) + 76 : 16,
          },
        ]}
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
        {/* ================= KHỐI TỔNG QUAN ĐIỂM GỐM & 4 PHÍM TẮT (ĐỒNG BỘ BỐ CỤC HERO) ================= */}
        <DealsLoyaltyHeroCard
          points={points}
          tierName={getTierName(currentTier.id)}
          tierDiscount={currentTier.discount}
          gradientColors={currentTier.gradientColors}
          couponsCount={coupons.length || 0}
          onPressRedeem={() => router.push('/redeem-deals')}
          onPressGiftVault={() => router.push('/vouchers')}
          onPressQr={() => setQrModalVisible(true)}
          onPressHistory={() => router.push('/points-history')}
          onPressIntro={() => router.push('/points-intro')}
          onPressTier={() => router.push('/membership-privileges')}
          Colors={Colors}
          isDark={isDark}
          t={t}
        />

        {/* ================= KHỐI ĐIỂM DANH CHUỖI 7 NGÀY NHẬN ĐIỂM GỐM ================= */}
        <DailyCheckInCard
          checkInState={checkInState}
          checkingIn={checkingIn}
          onCheckIn={handleDailyCheckIn}
          Colors={Colors}
          isDark={isDark}
          t={t}
        />

        {/* ================= KHỐI DEAL HOT !!! (CÁC ƯU ĐÃI ĐƯỢC ĐỔI NHIỀU — BẤM > XEM TẤT CẢ) ================= */}
        <HotDealsShowcase
          deals={dealsCatalog}
          loading={loadingDeals}
          processingDealId={processingDealId}
          onPressSeeAll={() => router.push('/redeem-deals')}
          onPressDeal={handlePressDealAction}
          Colors={Colors}
          isDark={isDark}
          t={t}
        />

        {/* ================= TRẠM THÔNG TIN (FAQ ĐIỂM GỐM & HỘI VIÊN) ================= */}
        <PointsInfoStationCard
          Colors={Colors}
          isDark={isDark}
          t={t}
        />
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
      paddingBottom: 16,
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
