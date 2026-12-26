// app/(tabs)/profile.tsx
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  Linking,
  Alert,
  Modal,
  Platform,
  Animated,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Stack, useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { CeramicPointIcon } from '../../../src/components/CeramicPointIcon';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useThemeColor } from '../../../src/constants/theme';
import { useLazyTabMount } from '../../../src/hooks/useLazyTabMount';
import { useAuth } from '../../../src/context/AuthContext';
import { useCart } from '../../../src/context/CartContext';
import { useWishlist } from '../../../src/context/WishlistContext';
import { useNotificationBadge } from '../../../src/context/NotificationBadgeContext';
import { usePageAnimation } from '../../../src/hooks/usePageAnimation';
import { getUserOrders } from '../../../src/services/orderService';
import { syncUserLoyaltyAndVouchers, calculateCeramicPoints } from '../../../src/services/loyaltyService';
import { getAllUserCoupons } from '../../../src/services/couponService';
import { formatCurrency } from '../../../src/utils/format';
import { openWebLink } from '../../../src/utils/openWebLink';
import { useSettings } from '../../../src/context/SettingsContext';
import { useDialog } from '../../../src/context/DialogContext';
import { getFullAppVersionString } from '../../../src/utils/appVersion';
import { resolveMemberJoinDate } from '../../../src/utils/joinDate';
import { useRealtimeData } from '../../../src/context/RealtimeDataContext';
import { BlurButton } from '../../../src/components/BlurButton';
import { LiquidGlassContainerView } from '../../../src/components/LiquidGlass';
import { GlazeFluidCard } from '../../../src/components/GlazeFluidCard';
import { AnimatedCenterModal } from '../../../src/components/AnimatedCenterModal';
import { AnimatedBottomSheetModal } from '../../../src/components/AnimatedBottomSheetModal';
import { ScalePressable } from '../../../src/components/ScalePressable';

// Cấu hình hạng thành viên đồng bộ chuẩn xác từ Website Tiệm Nhà Gốm
const MEMBERSHIP_TIERS = [
  {
    id: 'null',
    nameKey: 'tierGomMoc',
    defaultName: 'Gốm Mộc',
    min: 0,
    discount: 0,
    color: '#8A5A2B',
    gradientColors: ['#543824', '#3E2718', '#28170D'] as [string, string, ...string[]],
    watercolorBlobs: ['#8A5A2B', '#A16207', '#6B4226', '#B45309'],
    logoTint: '#E8D5C4',
    accentColor: '#D97706',
    flameColor: '#FDE68A',
    badge: '🪵',
    perkKey: 'tierPerkGomMoc',
    defaultPerk: 'Tích 1% điểm cho mọi đơn hàng',
  },
  {
    id: 'new',
    nameKey: 'tierGomNung',
    defaultName: 'Gốm Nung',
    min: 3000000,
    discount: 2,
    color: '#DC2626',
    gradientColors: ['#A31D1D', '#821414', '#520B0B'] as [string, string, ...string[]],
    watercolorBlobs: ['#DC2626', '#E11D48', '#D97706', '#991B1B'],
    logoTint: '#FFFFFF',
    accentColor: '#EF4444',
    flameColor: '#FDE68A',
    badge: '🔥',
    perkKey: 'tierPerkGomNung',
    defaultPerk: 'Giảm 0.5% - 2% theo danh mục + Quà sinh nhật',
  },
  {
    id: 'mem',
    nameKey: 'tierGomMen',
    defaultName: 'Gốm Men',
    min: 10000000,
    discount: 3,
    color: '#CA8A04',
    gradientColors: ['#B45309', '#92400E', '#5C2D07'] as [string, string, ...string[]],
    watercolorBlobs: ['#F59E0B', '#D97706', '#B45309', '#CA8A04'],
    logoTint: '#FEF08A',
    accentColor: '#FACC15',
    flameColor: '#FEF08A',
    badge: '✨',
    perkKey: 'tierPerkGomMen',
    defaultPerk: 'Giảm 1% - 3% theo danh mục + Miễn phí vận chuyển',
  },
  {
    id: 'vip',
    nameKey: 'tierGomDocBan',
    defaultName: 'Gốm Độc Bản',
    min: 25000000,
    discount: 5,
    color: '#EF4444',
    gradientColors: ['#27272A', '#18181B', '#09090B'] as [string, string, ...string[]],
    watercolorBlobs: ['#52525B', '#3F3F46', '#71717A', '#3F3F46'],
    logoTint: '#EF4444',
    accentColor: '#EF4444',
    flameColor: '#F59E0B',
    badge: '👑',
    perkKey: 'tierPerkGomDocBan',
    defaultPerk: 'Giảm 2% - 5% theo danh mục + Đặt trước không cọc',
  },
];

const formatD = (amount?: number | null) => `${new Intl.NumberFormat('vi-VN').format(Math.round(amount || 0))}đ`;
const formatNumberOnly = (amount?: number | null) => new Intl.NumberFormat('vi-VN').format(Math.round(amount || 0));

export default function ProfileScreen() {
  const mounted = useLazyTabMount();
  const Colors = useThemeColor();
  if (!mounted) {
    return <View style={{ flex: 1, backgroundColor: Colors.background }} />;
  }
  return <ProfileScreenContent />;
}

function ProfileScreenContent() {
  const router = useRouter();
  const Colors = useThemeColor();
  const isDark = Colors.cardBackground !== '#FFFFFF';
  const styles = useMemo(() => getStyles(Colors), [Colors]);
  const insets = useSafeAreaInsets();
  const { user, userProfile, refreshProfile, updateUserProfileData } = useAuth();
  const { favorites } = useWishlist();
  const { cartCount } = useCart();
  const { unreadCount } = useNotificationBadge();
  const { t } = useSettings();
  const dialog = useDialog();

  // Helper dịch hạng thành viên & quyền lợi
  const getTierName = (tier: (typeof MEMBERSHIP_TIERS)[0]) => t(tier.nameKey) || tier.defaultName;
  const getTierPerk = (tier: (typeof MEMBERSHIP_TIERS)[0]) => t(tier.perkKey) || tier.defaultPerk;

  // Loyalty calculations - khởi tạo giá trị ban đầu trực tiếp từ userProfile để tránh lệch hạng / lệch màu
  const [totalSpent, setTotalSpent] = useState<number>(() => {
    return Number(userProfile?.totalSpent || userProfile?.spentTotal || 0);
  });
  const [redeemedPoints, setRedeemedPoints] = useState<number>(() => {
    return Number((userProfile as any)?.redeemedPoints || 0);
  });
  const [, setLoadingOrders] = useState<boolean>(false);
  const [ordersLoaded, setOrdersLoaded] = useState<boolean>(() => Boolean(userProfile?.totalSpent));

  // Modals state
  const [qrModalVisible, setQrModalVisible] = useState(false);
  const [tierModalVisible, setTierModalVisible] = useState(false);
  const [pointsModalVisible, setPointsModalVisible] = useState(false);
  const [vouchersCount, setVouchersCount] = useState<number>(0);

  // Tải số lượng voucher/quà tặng khả dụng trong Kho quà (hoãn sau animation chuyển tab & giới hạn tần suất 30s để không gây đơ iOS)
  const lastFocusSyncRef = useRef<number>(0);
  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      const now = Date.now();
      if (now - lastFocusSyncRef.current < 30000) {
        return;
      }
      lastFocusSyncRef.current = now;

      const timer = setTimeout(() => {
        if (!isMounted) return;
        if (user?.uid) {
          refreshProfile().catch(() => {});
        }
        getAllUserCoupons(user?.uid)
          .then((res) => {
            if (isMounted && res && Array.isArray(res.unused)) {
              setVouchersCount(res.unused.length);
            }
          })
          .catch(() => {});
      }, 150);

      return () => {
        isMounted = false;
        clearTimeout(timer);
      };
    }, [user?.uid])
  );

  // Tính toán chi tiêu thực tế từ các đơn hàng đã hoàn thành để đồng bộ chuẩn xác với web
  const targetUid = userProfile?.uid || user?.uid || '';
  const profileSpent = Number(userProfile?.totalSpent || (userProfile as any)?.spentTotal || 0);
  useEffect(() => {
    let isMounted = true;
    if (targetUid) {
      const timer = setTimeout(() => {
        if (!isMounted) return;
        setLoadingOrders(true);
        syncUserLoyaltyAndVouchers(targetUid, userProfile)
          .then((res) => {
            if (!isMounted) return;
            setTotalSpent(res.totalSpent);
            setRedeemedPoints(res.redeemedPoints);
            setOrdersLoaded(true);
          })
          .catch(() => {
            if (!isMounted) return;
            setTotalSpent(profileSpent);
            setOrdersLoaded(true);
          })
          .finally(() => {
            if (isMounted) setLoadingOrders(false);
          });
      }, 150);
      return () => {
        isMounted = false;
        clearTimeout(timer);
      };
    } else {
      setTotalSpent(profileSpent);
      setRedeemedPoints(0);
      setOrdersLoaded(true);
    }
  }, [targetUid, profileSpent]);

  // Xác định hạng hội viên theo chi tiêu (đồng bộ chuẩn xác 100% với hệ thống Web Tiệm Nhà Gốm)
  // Mốc phân hạng:
  // - Gốm Mộc: Từ 0đ đến dưới 3.000.000đ
  // - Gốm Nung: Từ 3.000.000đ đến dưới 10.000.000đ
  // - Gốm Men: Từ 10.000.000đ đến dưới 25.000.000đ
  // - Gốm Độc Bản: Từ 25.000.000đ trở lên
  let currentTier = MEMBERSHIP_TIERS[0];
  let nextTier: (typeof MEMBERSHIP_TIERS)[0] | null = MEMBERSHIP_TIERS[1];

  for (let i = MEMBERSHIP_TIERS.length - 1; i >= 0; i--) {
    if (totalSpent >= MEMBERSHIP_TIERS[i].min) {
      currentTier = MEMBERSHIP_TIERS[i];
      nextTier = MEMBERSHIP_TIERS[i + 1] || null;
      break;
    }
  }

  // Chỉ ghi đè nếu admin gắn cờ manualTierOverride riêng (tránh kẹt hạng cũ khi nâng mốc chi tiêu 3tr/10tr/25tr)
  const manualTierRaw = (userProfile as any)?.manualTierOverride;
  if (manualTierRaw && typeof manualTierRaw === 'string') {
    const cTier = manualTierRaw.toLowerCase().trim();
    let manualIdx = -1;
    if (cTier === 'vip' || cTier.includes('độc bản') || cTier.includes('doc ban')) manualIdx = 3;
    else if (cTier === 'mem' || cTier.includes('men') || cTier.includes('gom men')) manualIdx = 2;
    else if (cTier === 'new' || cTier.includes('nung') || cTier.includes('gom nung')) manualIdx = 1;
    else if (cTier === 'null' || cTier.includes('mộc') || cTier.includes('moc')) manualIdx = 0;

    if (manualIdx > -1) {
      const currentIdx = MEMBERSHIP_TIERS.findIndex((t) => t.id === currentTier.id);
      if (manualIdx > currentIdx) {
        currentTier = MEMBERSHIP_TIERS[manualIdx];
        nextTier = MEMBERSHIP_TIERS[manualIdx + 1] || null;
      }
    }
  }

  // % thanh tiến độ thăng hạng chuẩn xác 100% theo mốc hiển thị (totalSpent / nextTier.min)
  const progressPercent = nextTier
    ? Math.min(100, Math.max(0, Math.round((totalSpent / nextTier.min) * 100)))
    : 100;

  // Hệ thống tính điểm: Đồng bộ 100% chuẩn xác giữa App và Web
  const points = calculateCeramicPoints(totalSpent, userProfile, redeemedPoints);
  const memberCode = `TNG-${(user?.uid || userProfile?.uid || '1612').substring(0, 8).toUpperCase()}`;
  const displayName = userProfile?.displayName || userProfile?.name || user?.displayName || 'Nguyễn Cường';

  // Định dạng ngày tham gia (Member Since)
  const joinedAt = resolveMemberJoinDate(userProfile, user);
  const memberSince = joinedAt ? `${joinedAt.getMonth() + 1}/${joinedAt.getFullYear()}` : '';
  const fullJoinDate = joinedAt ? joinedAt.toLocaleDateString('vi-VN') : '';

  // Số đơn đang giao (badge trên "Lịch sử mua hàng")
  const { orders: realtimeOrders } = useRealtimeData() as any;
  const shippingCount = (Array.isArray(realtimeOrders) ? realtimeOrders : []).filter((o: any) => {
    const s = String(o?.status || '').toLowerCase();
    return s === 'shipping' || s.includes('đang giao') || s.includes('vận chuyển');
  }).length;

  const openHotline = () => {
    Linking.openURL('tel:0777709662').catch(() => {
      dialog.alert(t('notification') || 'Thông báo', 'Hotline: 0777 709 662');
    });
  };

  const { pageStyle } = usePageAnimation();

  return (
    <View style={styles.safeArea}>
      <StatusBar barStyle={Colors.cardBackground !== '#FFFFFF' ? 'light-content' : 'dark-content'} />

      {/* ========================================================================= */}
      {/* 1. TOP HEADER: iOS NATIVE Stack.Toolbar.Button / ANDROID CUSTOM HEADER    */}
      {/* ========================================================================= */}
      {Platform.OS === 'ios' ? (
        <>
          <Stack.Toolbar placement="left">
            <Stack.Toolbar.View hidesSharedBackground>
              <Text style={styles.headerScreenTitle} numberOfLines={1}>
                {t('profileTab') || 'Tài khoản'}
              </Text>
            </Stack.Toolbar.View>
          </Stack.Toolbar>

          <Stack.Toolbar placement="right">
            <Stack.Toolbar.Button
              separateBackground
              accessibilityLabel={t('cartTab') || 'Giỏ hàng'}
              onPress={() => router.push('/cart')}
            >
              <Stack.Toolbar.Icon sf="cart" />
              {cartCount > 0 && (
                <Stack.Toolbar.Badge>
                  {cartCount > 99 ? '99+' : String(cartCount)}
                </Stack.Toolbar.Badge>
              )}
            </Stack.Toolbar.Button>
            <Stack.Toolbar.Button
              separateBackground
              icon="gearshape"
              accessibilityLabel={t('settingsTitle') || 'Cài đặt'}
              onPress={() => router.push('/settings')}
            />
          </Stack.Toolbar>

          <View
            style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + 56 + 24, zIndex: 40 }}
            pointerEvents="none"
          >
            <LinearGradient
              colors={
                Colors.cardBackground !== '#FFFFFF'
                  ? [
                      'rgba(0,0,0,0.85)',
                      'rgba(0,0,0,0.72)',
                      'rgba(0,0,0,0.45)',
                      'rgba(0,0,0,0.15)',
                      'rgba(0,0,0,0)',
                    ]
                  : [
                      'rgba(250,248,245,0.88)',
                      'rgba(250,248,245,0.75)',
                      'rgba(250,248,245,0.45)',
                      'rgba(250,248,245,0.15)',
                      'rgba(250,248,245,0)',
                    ]
              }
              locations={[0, 0.40, 0.70, 0.88, 1]}
              style={StyleSheet.absoluteFill}
            />
          </View>
        </>
      ) : (
      <View
        style={[
          styles.topHeader,
          {
            paddingTop: insets.top + 8,
            height: insets.top + 56,
          },
        ]}
      >
        <View style={[StyleSheet.absoluteFill, { height: insets.top + 56 + 24 }]} pointerEvents="none">
          <LinearGradient
            colors={
              Colors.cardBackground !== '#FFFFFF'
                ? [
                    'rgba(0,0,0,0.85)',
                    'rgba(0,0,0,0.72)',
                    'rgba(0,0,0,0.45)',
                    'rgba(0,0,0,0.15)',
                    'rgba(0,0,0,0)',
                  ]
                : [
                    'rgba(250,248,245,0.88)',
                    'rgba(250,248,245,0.75)',
                    'rgba(250,248,245,0.45)',
                    'rgba(250,248,245,0.15)',
                    'rgba(250,248,245,0)',
                  ]
            }
            locations={[0, 0.40, 0.70, 0.88, 1]}
            style={StyleSheet.absoluteFill}
          />
        </View>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerScreenTitle} numberOfLines={1}>
            {t('profileTab') || 'Tài khoản'}
          </Text>
        </View>

        {/* Nút icon tròn: Giỏ hàng trước, Cài đặt sau */}
        <LiquidGlassContainerView spacing={20} style={styles.headerRightButtons}>
          <BlurButton
            isDark={isDark}
            style={styles.roundHeaderBtn}
            onPress={() => router.push('/cart')}
            accessibilityLabel={t('cartTab') || 'Giỏ hàng'}
          >
            <Ionicons name="cart-outline" size={20} color={Colors.textPrimary} />
            {cartCount > 0 && (
              <View style={styles.notificationBadge} pointerEvents="none">
                <Text style={styles.notificationBadgeText}>
                  {cartCount > 99 ? '99+' : cartCount}
                </Text>
              </View>
            )}
          </BlurButton>

          <BlurButton
            isDark={isDark}
            style={styles.roundHeaderBtn}
            onPress={() => router.push('/settings')}
            accessibilityLabel={t('settingsTitle') || 'Cài đặt'}
          >
            <Ionicons name="settings-outline" size={20} color={Colors.textPrimary} />
          </BlurButton>
        </LiquidGlassContainerView>
      </View>
      )}

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top + 56 + 4 }]}
      >
        {/* ========================================================================= */}
        {/* 2. PRIMARY HERO CARD: UNIFIED PROFILE + VIP MEMBERSHIP CARD               */}
        {/* ========================================================================= */}
        <View style={[styles.cardShadowWrap, { shadowColor: currentTier.gradientColors[0] }]}>
          <GlazeFluidCard
            gradientColors={currentTier.gradientColors}
            blobs={currentTier.watercolorBlobs}
            borderRadius={24}
            style={styles.membershipCard}
          >
            {/* NỬA TRÊN: AVATAR + TÊN + SĐT/EMAIL + MŨI TÊN */}
            <TouchableOpacity
              style={styles.cardProfileSection}
              activeOpacity={0.82}
              onPress={() => ((user || userProfile) ? router.push('/edit-profile') : router.push('/auth/login'))}
            >
              <View style={styles.cardAvatarWrap}>
                {userProfile?.photoURL || userProfile?.avatar || user?.photoURL ? (
                  <Image
                    source={{ uri: userProfile?.photoURL || userProfile?.avatar || user?.photoURL || '' }}
                    style={styles.cardAvatarImg}
                    contentFit="cover"
                  />
                ) : (user || userProfile) && displayName ? (
                  <View style={styles.cardAvatarInitialCircle}>
                    <Text style={styles.cardAvatarInitialText}>
                      {displayName.trim().charAt(0).toUpperCase()}
                    </Text>
                  </View>
                ) : (
                  <View style={styles.cardAvatarInitialCircle}>
                    <Ionicons name="person" size={24} color="#231B15" />
                  </View>
                )}
              </View>

              <View style={styles.cardProfileTextCol}>
                <Text style={styles.cardProfileName} numberOfLines={1}>
                  {(user || userProfile) ? displayName : (t('loginRegister') || `${t('login')} / ${t('register')}`)}
                </Text>
                <Text style={styles.cardProfileSub} numberOfLines={1}>
                  {(user || userProfile)
                    ? (userProfile?.phone || user?.phoneNumber || userProfile?.email || user?.email || memberCode)
                    : t('exploreMemberPerks')}
                </Text>
              </View>

              <Ionicons name="chevron-forward" size={18} color="rgba(255, 255, 255, 0.72)" />
            </TouchableOpacity>

            {/* ĐƯỜNG KẺ MẢNH NGĂN CÁCH */}
            <View style={styles.cardHairlineDivider} />

            {/* NỬA DƯỚI: HẠNG THÀNH VIÊN + ĐIỂM + ĐẶC QUYỀN */}
            <TouchableOpacity
              style={styles.cardMemberSection}
              activeOpacity={0.85}
              onPress={() => router.push('/membership-privileges')}
            >
              <View style={styles.cardMemberTopRow}>
                <Text style={styles.cardMemberKicker}>
                  {t('tierPrefix') || 'Hạng thành viên'}{memberSince ? ` · ${memberSince}` : ''}
                </Text>

                <View style={styles.cardMemberRightActions}>
                  <TouchableOpacity
                    style={styles.cardPerksLink}
                    activeOpacity={0.75}
                    onPress={() => router.push('/membership-privileges')}
                  >
                    <Text style={styles.cardPerksLinkText}>
                      {t('memberPrivilegesUtility') || 'Đặc quyền'}
                    </Text>
                    <Ionicons name="chevron-forward" size={14} color="#E8CCB2" />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.qrScanIconBtn}
                    activeOpacity={0.8}
                    onPress={() => setQrModalVisible(true)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="qr-code-outline" size={18} color="rgba(255, 255, 255, 0.88)" />
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.cardMemberTitleRow}>
                <Text style={styles.cardTierTitle} numberOfLines={1}>
                  {getTierName(currentTier)}
                </Text>

                <TouchableOpacity
                  style={styles.pointsPill}
                  activeOpacity={0.8}
                  onPress={() => router.push('/points-history')}
                >
                  <Text style={styles.pointsNumber}>{points}</Text>
                  <CeramicPointIcon
                    size={14}
                    color={currentTier.flameColor || '#FDE68A'}
                    style={{ marginLeft: 3 }}
                  />
                </TouchableOpacity>
              </View>

              <Text style={styles.cardMemberSubDesc} numberOfLines={2}>
                {nextTier
                  ? `${t('spendMoreToUpgrade')} ${formatD(Math.max(0, nextTier.min - totalSpent))} ${t('toUpgradeTo')} ${getTierName(nextTier)}`
                  : t('highestTierReached')}
              </Text>

              <View style={styles.progressBarTrack}>
                <View
                  style={[
                    styles.progressBarFill,
                    {
                      width: `${progressPercent}%`,
                      backgroundColor: currentTier.accentColor || '#E8CCB2',
                    },
                  ]}
                />
              </View>
            </TouchableOpacity>
          </GlazeFluidCard>
        </View>

        {/* ========================================================================= */}
        {/* 3. SECONDARY BANNER: THẺ TIỆM NHÀ GỐM (KẾT NỐI BẠN BÈ & TẶNG ĐIỂM)        */}
        {/* ========================================================================= */}
        <View style={styles.secondaryCard}>
          <Image
            source={require('../../../assets/images/banner_card_profile.png')}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            contentPosition="right center"
          />

          <View style={styles.secondaryCardInner}>
            <View style={styles.secondaryCardLeft}>
              <Text style={styles.secondaryCardTitle}>{t('tiemNhaGomCard') || 'Thẻ Tiệm Nhà Gốm'}</Text>

              <View style={styles.secondaryActionsRow}>
                <TouchableOpacity
                  style={styles.pillActionBtn}
                  activeOpacity={0.8}
                  onPress={() => setPointsModalVisible(true)}
                >
                  <Ionicons name="scan-outline" size={16} color="#231B15" />
                  <Text style={styles.pillActionText}>{t('scanAction') || 'Quét'}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.pillActionBtn}
                  activeOpacity={0.8}
                  onPress={() => router.push('/friends')}
                >
                  <Ionicons name="gift-outline" size={16} color="#231B15" />
                  <Text style={styles.pillActionText}>{t('deals') || 'Ưu đãi'}</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={styles.manageCardLink}
                activeOpacity={0.7}
                onPress={() => router.push('/friends')}
              >
                <Text style={styles.manageCardText}>{t('manageCard') || 'Quản lý thẻ'}</Text>
                <Ionicons name="chevron-forward" size={14} color="#8A5A2B" />
              </TouchableOpacity>
            </View>

            {/* Right illustration / artwork touch area */}
            <TouchableOpacity
              style={styles.secondaryCardRight}
              activeOpacity={0.85}
              onPress={() => router.push('/friends')}
            />
          </View>
        </View>

        {/* ========================================================================= */}
        {/* 4. UTILITY ACTIONS GRID (2 ROWS X 4 COLUMNS = 8 ITEMS)                    */}
        {/* ========================================================================= */}
        <View style={styles.gridCard}>
          {/* Row 1 */}
          <View style={styles.gridRow}>
            <TouchableOpacity
              style={styles.gridItem}
              activeOpacity={0.7}
              onPress={() => ((user || userProfile) ? router.push('/edit-profile') : router.push('/auth/login'))}
            >
              <View style={[styles.gridIconWrap, { backgroundColor: isDark ? '#33281D' : '#F4E4CE' }]}>
                <Ionicons name="person" size={22} color={isDark ? '#E8CCB2' : '#7C5332'} />
              </View>
              <Text style={styles.gridLabel}>{t('profileUtility')}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.gridItem}
              activeOpacity={0.7}
              onPress={() => router.push('/membership-privileges')}
            >
              <View style={[styles.gridIconWrap, { backgroundColor: isDark ? '#352B1E' : '#F5E4C4' }]}>
                <Ionicons name="ribbon" size={22} color={isDark ? '#F0D095' : '#96681B'} />
              </View>
              <Text style={styles.gridLabel} numberOfLines={2}>
                {t('memberPrivilegesUtility')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.gridItem}
              activeOpacity={0.7}
              onPress={() => router.push('/vouchers')}
            >
              <View style={[styles.gridIconWrap, { backgroundColor: isDark ? '#382522' : '#F6DDD7' }]}>
                <Ionicons name="gift" size={22} color={isDark ? '#EEA898' : '#B5482B'} />
                {vouchersCount > 0 && (
                  <View style={styles.gridBadge}>
                    <Text style={styles.gridBadgeText}>
                      {vouchersCount > 99 ? '99+' : vouchersCount}
                    </Text>
                  </View>
                )}
              </View>
              <Text style={styles.gridLabel}>{t('rewardsWalletUtility')}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.gridItem}
              activeOpacity={0.7}
              onPress={() => router.push('/favorites')}
            >
              <View style={[styles.gridIconWrap, { backgroundColor: isDark ? '#362722' : '#F3DFD6' }]}>
                <Ionicons name="heart" size={22} color={isDark ? '#E8B8A2' : '#A64430'} />
                {favorites.length > 0 && (
                  <View style={styles.gridBadge}>
                    <Text style={styles.gridBadgeText}>{favorites.length}</Text>
                  </View>
                )}
              </View>
              <Text style={styles.gridLabel}>{t('favoriteItemsUtility')}</Text>
            </TouchableOpacity>
          </View>

          {/* Row 2 */}
          <View style={styles.gridRow}>
            <TouchableOpacity
              style={styles.gridItem}
              activeOpacity={0.7}
              onPress={() => router.push('/orders')}
            >
              <View style={[styles.gridIconWrap, { backgroundColor: isDark ? '#33281D' : '#F4E4CE' }]}>
                <Ionicons name="bag-handle" size={22} color={isDark ? '#E8CCB2' : '#7C5332'} />
                {shippingCount > 0 && (
                  <View
                    pointerEvents="none"
                    style={{ position: 'absolute', top: -4, right: -6, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: '#C2410C', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '700' }}>{shippingCount > 99 ? '99+' : shippingCount}</Text>
                  </View>
                )}
              </View>
              <Text style={styles.gridLabel} numberOfLines={2}>
                {t('purchaseHistoryUtility')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.gridItem}
              activeOpacity={0.7}
              onPress={() => router.push('/points-history')}
            >
              <View style={[styles.gridIconWrap, { backgroundColor: isDark ? '#352B1E' : '#F5E4C4' }]}>
                <CeramicPointIcon size={22} color={isDark ? '#F0D095' : '#96681B'} />
              </View>
              <Text style={styles.gridLabel} numberOfLines={2}>
                {t('pointsHistoryUtility')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.gridItem}
              activeOpacity={0.7}
              onPress={() => router.push('/stores')}
            >
              <View style={[styles.gridIconWrap, { backgroundColor: isDark ? '#33281D' : '#F2E2D5' }]}>
                <Ionicons name="storefront" size={22} color={isDark ? '#E8CCB2' : '#8A5A2B'} />
              </View>
              <Text style={styles.gridLabel}>{t('storeLocationsUtility')}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.gridItem}
              activeOpacity={0.7}
              onPress={() => ((user || userProfile) ? router.push('/address-book' as any) : router.push('/auth/login'))}
            >
              <View style={[styles.gridIconWrap, { backgroundColor: isDark ? '#2F2A26' : '#EDE5DC' }]}>
                <Ionicons name="location" size={22} color={isDark ? '#DCD0C4' : '#66584A'} />
              </View>
              <Text style={styles.gridLabel}>{t('addressBookUtility')}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* ========================================================================= */}
        {/* 5. SUPPORT & SETTINGS LIST (HỖ TRỢ & CÀI ĐẶT)                             */}
        {/* ========================================================================= */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>{t('supportSectionTitle')}</Text>
        </View>

        <View style={styles.supportListCard}>
          <TouchableOpacity
            style={styles.modernListRow}
            activeOpacity={0.7}
            onPress={() => router.push('/about' as any)}
          >
            <View style={[styles.modernIconCircle, { backgroundColor: isDark ? '#33281D' : '#F4E4CE' }]}>
              <Ionicons name="information-circle" size={20} color={isDark ? '#E8CCB2' : '#7C5332'} />
            </View>
            <View style={styles.modernRowTextCol}>
              <Text style={styles.modernRowTitle}>{t('aboutTiemNhaGom')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={Colors.textMuted || '#9E968D'} />
          </TouchableOpacity>

          <View style={styles.modernRowDivider} />

          <TouchableOpacity
            style={styles.modernListRow}
            activeOpacity={0.7}
            onPress={() => openWebLink('https://tiemnhagom.vn/faq.html', t('faqSupport'))}
          >
            <View style={[styles.modernIconCircle, { backgroundColor: isDark ? '#352B1E' : '#F5E4C4' }]}>
              <Ionicons name="help-circle" size={20} color={isDark ? '#F0D095' : '#96681B'} />
            </View>
            <View style={styles.modernRowTextCol}>
              <Text style={styles.modernRowTitle}>{t('faqSupport')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={Colors.textMuted || '#9E968D'} />
          </TouchableOpacity>

          <View style={styles.modernRowDivider} />

          <TouchableOpacity
            style={styles.modernListRow}
            activeOpacity={0.7}
            onPress={() => router.push('/contact' as any)}
          >
            <View style={[styles.modernIconCircle, { backgroundColor: isDark ? '#382522' : '#F6DDD7' }]}>
              <Ionicons name="chatbubbles" size={20} color={isDark ? '#EEA898' : '#B5482B'} />
            </View>
            <View style={styles.modernRowTextCol}>
              <Text style={styles.modernRowTitle}>{t('contactAndSocialTitle')}</Text>
              <Text style={styles.modernRowSub} numberOfLines={1}>{t('contactAndSocialSub')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={Colors.textMuted || '#9E968D'} />
          </TouchableOpacity>

          <View style={styles.modernRowDivider} />

          <TouchableOpacity
            style={styles.modernListRow}
            activeOpacity={0.7}
            onPress={() => router.push('/feedback' as any)}
          >
            <View style={[styles.modernIconCircle, { backgroundColor: isDark ? '#362722' : '#F3DFD6' }]}>
              <Ionicons name="megaphone" size={20} color={isDark ? '#E8B8A2' : '#9C5A3C'} />
            </View>
            <View style={styles.modernRowTextCol}>
              <Text style={styles.modernRowTitle} numberOfLines={1}>{t('feedbackTitle')}</Text>
              <Text style={styles.modernRowSub} numberOfLines={1}>{t('feedbackSub')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={Colors.textMuted || '#9E968D'} />
          </TouchableOpacity>

          <View style={styles.modernRowDivider} />

          <TouchableOpacity
            style={styles.modernListRow}
            activeOpacity={0.7}
            onPress={() => router.push('/version' as any)}
          >
            <View style={[styles.modernIconCircle, { backgroundColor: isDark ? '#352B1E' : '#F5E4C4' }]}>
              <Ionicons name="sparkles" size={20} color={isDark ? '#F0D095' : '#96681B'} />
            </View>
            <View style={styles.modernRowTextCol}>
              <Text style={styles.modernRowTitle} numberOfLines={1}>
                {t('whatsNewTitle')}
              </Text>
              <Text style={styles.modernRowSub} numberOfLines={1}>
                {t('versionPrefix')} v{getFullAppVersionString()}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={Colors.textMuted || '#9E968D'} />
          </TouchableOpacity>
        </View>

        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>{t('privacyTitle')}</Text>
        </View>

        <View style={styles.supportListCard}>
          <TouchableOpacity
            style={styles.modernListRow}
            activeOpacity={0.7}
            onPress={() => openWebLink('https://tiemnhagom.vn/chinh-sach/privacy-policy.html', t('termsAndPolicies'))}
          >
            <View style={[styles.modernIconCircle, { backgroundColor: isDark ? '#33281D' : '#F2E2D5' }]}>
              <Ionicons name="shield-checkmark" size={20} color={isDark ? '#E8CCB2' : '#8A5A2B'} />
            </View>
            <View style={styles.modernRowTextCol}>
              <Text style={styles.modernRowTitle}>{t('privacyText')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={Colors.textMuted || '#9E968D'} />
          </TouchableOpacity>

          <View style={styles.modernRowDivider} />

          <TouchableOpacity
            style={styles.modernListRow}
            activeOpacity={0.7}
            onPress={() => openWebLink('https://tiemnhagom.vn/chinh-sach/terms-of-service.html', t('termsAndPolicies'))}
          >
            <View style={[styles.modernIconCircle, { backgroundColor: isDark ? '#2F2A26' : '#EDE5DC' }]}>
              <Ionicons name="document-text" size={20} color={isDark ? '#DCD0C4' : '#66584A'} />
            </View>
            <View style={styles.modernRowTextCol}>
              <Text style={styles.modernRowTitle}>{t('termsText')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={Colors.textMuted || '#9E968D'} />
          </TouchableOpacity>
        </View>

        {/* Footer Thông tin Hộ kinh doanh & Phiên bản ứng dụng */}
        <View style={styles.footerWrap}>
          <Text style={styles.footerBizName}>HỘ KINH DOANH TIỆM NHÀ GỐM</Text>
          <Text style={styles.footerBizLine}>
            37 Nguyễn Duy, Phường Gia Định, TP. Hồ Chí Minh
          </Text>
          <Text style={styles.footerBizLine}>
            Mã số thuế: 079200029444 · Giấy phép ĐKKD: 079200029444
          </Text>
          <Text style={styles.footerBizLine}>
            Ngày đăng ký: 13/06/2025
          </Text>
          <Text style={styles.footerVersion}>
            Tiệm Nhà Gốm v{getFullAppVersionString()}
          </Text>
        </View>

      </ScrollView>

      {/* ========================================================================= */}
      {/* MODAL 1: QR CODE & MÃ THÀNH VIÊN                                          */}
      {/* ========================================================================= */}
      <AnimatedCenterModal
        visible={qrModalVisible}
        onClose={() => setQrModalVisible(false)}
        contentStyle={styles.qrCardModal}
      >
        <View style={styles.modalHeader}>
          <Text style={styles.modalTitle}>{t('memberCardModalTitle')}</Text>
          <ScalePressable
            onPress={() => setQrModalVisible(false)}
            style={styles.modalCloseBtn}
            activeScale={0.9}
          >
            <Ionicons name="close" size={20} color="#5D6160" />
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
            {displayName} • {t('tierPrefix')} {getTierName(currentTier)} • {points} {t('pointUnit') || 'Điểm'}
          </Text>
          {!!fullJoinDate && (
            <Text style={styles.qrJoinDateSub}>
              Ngày tham gia: {fullJoinDate}
            </Text>
          )}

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

          <Text style={styles.qrHelpText}>
            {t('scanAtCounterInstruction')}
          </Text>
        </View>
      </AnimatedCenterModal>

      {/* ========================================================================= */}
      {/* MODAL 2: ĐẶC QUYỀN CÁC HẠNG THÀNH VIÊN                                   */}
      {/* ========================================================================= */}
      <AnimatedBottomSheetModal
        visible={tierModalVisible}
        onClose={() => setTierModalVisible(false)}
        contentStyle={styles.tierSheetModal}
      >
        <View style={styles.modalHeader}>
          <View style={styles.modalHeaderTitleRow}>
            <Ionicons name="ribbon-outline" size={20} color="#8A5A2B" />
            <Text style={styles.modalTitle}>{t('memberPrivilegesModalTitle')}</Text>
          </View>
          <ScalePressable
            onPress={() => setTierModalVisible(false)}
            style={styles.modalCloseBtn}
            activeScale={0.9}
          >
            <Ionicons name="close" size={20} color="#5D6160" />
          </ScalePressable>
        </View>

        <ScrollView contentContainerStyle={styles.tierListContainer}>
          <Text style={styles.tierIntroText}>
            {t('memberPrivilegesIntro')}
          </Text>

          {MEMBERSHIP_TIERS.map((tier) => {
            const isCurrent = tier.id === currentTier.id;
            return (
              <View
                key={tier.id}
                style={[styles.tierDetailCard, isCurrent && styles.tierDetailCardActive]}
              >
                <View style={styles.tierHeader}>
                  <View style={styles.tierLeftBadge}>
                    <View style={[styles.tierColorDot, { backgroundColor: tier.color }]} />
                    <Text style={styles.tierCardTitle}>
                      {t('tierPrefix')} {getTierName(tier)}
                    </Text>
                    {isCurrent && (
                      <View style={styles.currentBadge}>
                        <Text style={styles.currentBadgeText}>{t('currentTierBadge')}</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.tierDiscountTag}>
                    {t('orderDiscount') || 'Giảm'} {tier.discount}%
                  </Text>
                </View>

                <Text style={styles.tierMinSpend}>
                  {t('spendConditionText')} {formatCurrency(tier.min)}
                </Text>
                <Text style={styles.tierPerkText}>{getTierPerk(tier)}</Text>
              </View>
            );
          })}
        </ScrollView>
      </AnimatedBottomSheetModal>

      {/* ========================================================================= */}
      {/* MODAL 3: LỊCH SỬ & QUY TẮC ĐIỂM THƯỞNG                                   */}
      {/* ========================================================================= */}
      <AnimatedBottomSheetModal
        visible={pointsModalVisible}
        onClose={() => setPointsModalVisible(false)}
        contentStyle={styles.tierSheetModal}
      >
        <View style={styles.modalHeader}>
          <View style={styles.modalHeaderTitleRow}>
            <CeramicPointIcon size={20} color="#E5B869" style={{ marginRight: 6 }} />
            <Text style={styles.modalTitle}>{t('potteryPointsModalTitle')}</Text>
          </View>
          <ScalePressable
            onPress={() => setPointsModalVisible(false)}
            style={styles.modalCloseBtn}
            activeScale={0.9}
          >
            <Ionicons name="close" size={20} color="#5D6160" />
          </ScalePressable>
        </View>

        <View style={styles.pointsSheetBody}>
          <View style={styles.pointsHighlightBox}>
            <Text style={styles.pointsBigNumber}>{points}</Text>
            <Text style={styles.pointsUnitLabel}>{t('availablePointsLabel')}</Text>
            <Text style={styles.pointsEquivText}>
              {t('pointsDiscountEquivText')} {formatCurrency(points * 1000)} {t('pointsDiscountEquivSuffix')}
            </Text>
          </View>

          <View style={styles.pointsRulesList}>
            <View style={styles.ruleItem}>
              <Ionicons name="checkmark-circle" size={18} color="#9C7156" />
              <Text style={styles.ruleText}>{t('pointRuleText1')}</Text>
            </View>
            <View style={styles.ruleItem}>
              <Ionicons name="checkmark-circle" size={18} color="#9C7156" />
              <Text style={styles.ruleText}>{t('pointRuleText2')}</Text>
            </View>
            <View style={styles.ruleItem}>
              <Ionicons name="checkmark-circle" size={18} color="#9C7156" />
              <Text style={styles.ruleText}>{t('pointRuleText3')}</Text>
            </View>
          </View>
        </View>
      </AnimatedBottomSheetModal>

    </View>
  );
}

const getStyles = (Colors: any) => {
  const isDark = Colors.cardBackground !== '#FFFFFF';

  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: Colors.background || (isDark ? '#121212' : '#FAF8F5'),
    },
    scrollContent: {
      paddingHorizontal: 16,
      paddingBottom: 80,
    },

    // 1. Top Header
    topHeader: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      zIndex: 50,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingBottom: Platform.OS === 'android' ? 8 : 4,
      backgroundColor: 'transparent',
    },
    headerTitleWrap: {
      flex: 1,
      marginRight: 12,
    },
    headerScreenTitle: {
      fontSize: 24,
      fontWeight: '800',
      color: Colors.textPrimary || (isDark ? '#F5F5F5' : '#231B15'),
      letterSpacing: -0.3,
    },
    headerRightButtons: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    roundHeaderBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
    },
    notificationBadge: {
      position: 'absolute',
      top: -1,
      right: -1,
      backgroundColor: '#9C7156',
      minWidth: 18,
      height: 18,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 4,
      zIndex: 99,
      elevation: 4,
    },
    notificationBadgeText: {
      color: '#FFFFFF',
      fontSize: 10.5,
      fontWeight: '700',
    },

    // 2. Primary Hero Card (Unified Profile + VIP Member Card)
    cardShadowWrap: {
      borderRadius: 24,
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: isDark ? 0.15 : 0.24,
      shadowRadius: 14,
      elevation: isDark ? 2 : 6,
      marginBottom: 16,
    },
    membershipCard: {
      borderRadius: 24,
      overflow: 'hidden',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : 'rgba(255, 255, 255, 0.14)',
    },
    cardProfileSection: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 18,
      paddingVertical: 18,
      gap: 14,
    },
    cardAvatarWrap: {
      width: 54,
      height: 54,
      borderRadius: 27,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#E8CCB2',
    },
    cardAvatarImg: {
      width: 54,
      height: 54,
      borderRadius: 27,
    },
    cardAvatarInitialCircle: {
      width: 54,
      height: 54,
      borderRadius: 27,
      backgroundColor: '#E8CCB2',
      alignItems: 'center',
      justifyContent: 'center',
    },
    cardAvatarInitialText: {
      fontSize: 22,
      fontWeight: '800',
      color: '#231B15',
    },
    cardProfileTextCol: {
      flex: 1,
      justifyContent: 'center',
    },
    cardProfileName: {
      fontSize: 18,
      fontWeight: '700',
      color: '#FFFFFF',
      letterSpacing: -0.2,
    },
    cardProfileSub: {
      fontSize: 13.5,
      color: 'rgba(255, 255, 255, 0.72)',
      marginTop: 3,
    },
    cardHairlineDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: 'rgba(255, 255, 255, 0.16)',
      width: '100%',
    },
    cardMemberSection: {
      paddingHorizontal: 18,
      paddingTop: 15,
      paddingBottom: 17,
    },
    cardMemberTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 4,
    },
    cardMemberKicker: {
      fontSize: 12.5,
      fontWeight: '600',
      color: 'rgba(255, 255, 255, 0.72)',
    },
    cardMemberRightActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    cardPerksLink: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
    },
    cardPerksLinkText: {
      fontSize: 13.5,
      fontWeight: '700',
      color: '#E8CCB2',
    },
    qrScanIconBtn: {
      padding: 2,
    },
    cardMemberTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 2,
    },
    cardTierTitle: {
      fontSize: 22,
      fontWeight: '800',
      color: '#FFFFFF',
      letterSpacing: -0.3,
      flex: 1,
      marginRight: 10,
    },
    pointsPill: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: 'rgba(0, 0, 0, 0.22)',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.12)',
    },
    pointsNumber: {
      fontSize: 14,
      fontWeight: '800',
      color: '#FFFFFF',
    },
    cardMemberSubDesc: {
      fontSize: 12.5,
      color: 'rgba(255, 255, 255, 0.78)',
      marginTop: 6,
      lineHeight: 17,
    },
    progressBarTrack: {
      height: 3.5,
      backgroundColor: 'rgba(255, 255, 255, 0.22)',
      borderRadius: 2,
      marginTop: 10,
      overflow: 'hidden',
    },
    progressBarFill: {
      height: 3.5,
      backgroundColor: '#E8CCB2',
      borderRadius: 2,
    },

    // 3. Secondary Card (Thẻ Tiệm Nhà Gốm)
    secondaryCard: {
      backgroundColor: '#FAF5EE',
      borderRadius: 20,
      marginBottom: 16,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : (Colors.border || '#E8E1D8'),
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0 : 0.04,
      shadowRadius: 6,
      elevation: isDark ? 0 : 2,
      overflow: 'hidden',
      position: 'relative',
    },
    secondaryCardInner: {
      padding: 16,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 120,
    },
    secondaryCardLeft: {
      flex: 1.15,
      zIndex: 2,
    },
    giftHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 4,
    },
    secondaryCardTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: '#231B15',
      marginBottom: 8,
    },
    pointsBadgePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: isDark ? 'rgba(232, 204, 178, 0.15)' : 'rgba(156, 113, 86, 0.10)',
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 12,
    },
    pointsBadgePillText: {
      fontSize: 11.5,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#9C7156',
    },
    giftSubtitleText: {
      fontSize: 12,
      color: Colors.textSecondary || (isDark ? '#B0B0B0' : '#6E665D'),
      marginBottom: 12,
      lineHeight: 16,
    },
    secondaryActionsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 12,
    },
    pillActionBtnPrimary: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: '#9C7156',
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 20,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.16,
      shadowRadius: 4,
      elevation: 2,
    },
    pillActionTextPrimary: {
      fontSize: 13,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    pillActionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: '#FFFFFF',
      paddingHorizontal: 13,
      paddingVertical: 8,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: 'rgba(232, 225, 216, 0.85)',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.06,
      shadowRadius: 3,
      elevation: 1,
    },
    pillActionText: {
      fontSize: 13,
      fontWeight: '600',
      color: '#231B15',
    },
    manageCardLink: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
    },
    manageCardText: {
      fontSize: 12.5,
      fontWeight: '700',
      color: '#8A5A2B',
    },
    secondaryCardRight: {
      flex: 0.85,
      alignSelf: 'stretch',
    },
    illustrationImg: {
      width: 100,
      height: 85,
      borderRadius: 16,
    },

    // 4. Utility Actions Grid (4 columns)
    gridCard: {
      backgroundColor: Colors.cardBackground || (isDark ? '#1E1E1E' : '#FFFFFF'),
      borderRadius: 20,
      paddingVertical: 14,
      paddingHorizontal: 8,
      marginBottom: 20,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : (Colors.border || '#E8E1D8'),
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0 : 0.04,
      shadowRadius: 6,
      elevation: isDark ? 0 : 2,
      gap: 16,
    },
    gridRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-around',
    },
    gridItem: {
      flex: 1,
      alignItems: 'center',
      paddingHorizontal: 4,
    },
    gridIconWrap: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : (Colors.background || '#FAF8F5'),
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 6,
      position: 'relative',
    },
    gridBadge: {
      position: 'absolute',
      top: -2,
      right: -2,
      backgroundColor: '#9C7156',
      minWidth: 16,
      height: 16,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 3,
      borderWidth: 1.5,
      borderColor: isDark ? '#121212' : '#FAF8F5',
      zIndex: 99,
      elevation: 4,
    },
    gridBadgeText: {
      color: '#FFFFFF',
      fontSize: 10,
      fontWeight: '800',
    },
    gridLabel: {
      fontSize: 11,
      color: Colors.textSecondary || (isDark ? '#B0B0B0' : '#6E665D'),
      textAlign: 'center',
      fontWeight: '500',
      lineHeight: 14,
    },

    // 5. Support Section
    sectionHeaderRow: {
      marginBottom: 10,
      paddingHorizontal: 4,
    },
    sectionTitle: {
      fontSize: 17,
      fontWeight: '700',
      color: Colors.textPrimary || (isDark ? '#F5F5F5' : '#231B15'),
    },
    supportListCard: {
      backgroundColor: Colors.cardBackground || (isDark ? '#1E1E1E' : '#FFFFFF'),
      borderRadius: 22,
      overflow: 'hidden',
      marginBottom: 20,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : (Colors.border || '#EFEAE2'),
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0 : 0.04,
      shadowRadius: 6,
      elevation: isDark ? 0 : 2,
    },
    supportListItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 14,
    },
    supportItemTitle: {
      fontSize: 14,
      fontWeight: '500',
      color: Colors.textPrimary || (isDark ? '#F5F5F5' : '#231B15'),
    },
    supportItemLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      flex: 1,
    },
    supportItemRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    currentLangText: {
      fontSize: 13,
      color: isDark ? '#E8CCB2' : '#8A5A2B',
      fontWeight: '600',
    },
    hotlineLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    hotlineNumber: {
      fontSize: 13,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#8A5A2B',
    },
    itemDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: isDark ? (Colors.divider || '#2A2A2A') : (Colors.borderLight || '#F0ECE6'),
    },
    logoutBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? 'rgba(239, 83, 80, 0.12)' : '#FEF2F2',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(239, 83, 80, 0.3)' : '#FCA5A5',
      borderRadius: 20,
      paddingVertical: 14,
      gap: 8,
      marginBottom: 20,
      marginTop: 4,
    },
    logoutBtnText: {
      fontSize: 13.5,
      fontWeight: '700',
      color: '#EF5350',
    },

    // Footer
    modernListRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 14,
      gap: 14,
    },
    modernIconCircle: {
      width: 42,
      height: 42,
      borderRadius: 21,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modernRowTextCol: {
      flex: 1,
      justifyContent: 'center',
    },
    modernRowTitle: {
      fontSize: 15.5,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    modernRowSub: {
      fontSize: 12.5,
      color: Colors.textMuted || '#7D756C',
      marginTop: 2,
    },
    modernRowRightVal: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    modernRowValText: {
      fontSize: 14,
      fontWeight: '500',
      color: Colors.textMuted || '#7D756C',
    },
    modernRowDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#EFEAE2',
      marginLeft: 16,
    },
    footerWrap: {
      alignItems: 'center',
      paddingHorizontal: 20,
      marginTop: 18,
      marginBottom: 16,
      gap: 3,
    },
    footerBizName: {
      fontSize: 11.5,
      fontWeight: '700',
      color: Colors.textSecondary || (isDark ? '#A8A29E' : '#6E665D'),
      letterSpacing: 0.4,
      marginBottom: 2,
      textAlign: 'center',
    },
    footerBizLine: {
      fontSize: 11,
      color: Colors.textMuted || '#888888',
      lineHeight: 16,
      textAlign: 'center',
    },
    footerLogoImg: {
      width: 110,
      height: 40,
      marginBottom: 6,
      opacity: isDark ? 0.7 : 0.85,
    },
    footerVersion: {
      fontSize: 10.5,
      color: Colors.textMuted || '#888888',
      marginTop: 6,
      opacity: 0.8,
    },

    // =========================================================================
    // MODAL STYLES
    // =========================================================================
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.65)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 20,
    },
    modalOverlayBottom: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.65)',
      justifyContent: 'flex-end',
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingTop: 18,
      paddingBottom: 14,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: isDark ? (Colors.divider || '#2A2A2A') : (Colors.border || '#E8E1D8'),
    },
    modalHeaderTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    modalTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: Colors.textPrimary || (isDark ? '#F5F5F5' : '#231B15'),
    },
    modalCloseBtn: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : (Colors.background || '#FAF8F5'),
      alignItems: 'center',
      justifyContent: 'center',
    },

    // QR Modal
    qrCardModal: {
      backgroundColor: Colors.cardBackground || (isDark ? '#1E1E1E' : '#FFFFFF'),
      width: '100%',
      maxWidth: 340,
      borderRadius: 24,
      overflow: 'hidden',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : (Colors.border || '#E8E1D8'),
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.25,
      shadowRadius: 16,
      elevation: 8,
    },
    qrModalBody: {
      padding: 20,
      alignItems: 'center',
    },
    qrBox: {
      padding: 14,
      backgroundColor: '#FAF8F5',
      borderRadius: 20,
      borderWidth: 1.2,
      borderColor: Colors.border || '#E8E1D8',
      marginBottom: 12,
    },
    qrCodeLabel: {
      fontSize: 17,
      fontWeight: '800',
      color: Colors.textPrimary || '#231B15',
      letterSpacing: 1.5,
    },
    qrTierName: {
      fontSize: 12.5,
      color: Colors.textMuted || '#9E968D',
      marginTop: 4,
      marginBottom: 6,
      textAlign: 'center',
    },
    qrJoinDateSub: {
      fontSize: 11,
      color: '#8A5A2B',
      marginBottom: 12,
      textAlign: 'center',
      fontWeight: '600',
    },
    barcodePlaceholder: {
      paddingVertical: 8,
      paddingHorizontal: 16,
      backgroundColor: '#FAF8F5',
      borderRadius: 12,
      borderWidth: 1,
      borderColor: Colors.border || '#E8E1D8',
      marginBottom: 12,
    },
    barcodeLinesRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
    },
    barcodeBar: {
      backgroundColor: '#2D3B34',
    },
    qrHelpText: {
      fontSize: 11,
      color: Colors.textMuted || '#9E968D',
      textAlign: 'center',
      lineHeight: 16,
      maxWidth: 260,
    },

    // Tier Sheet Modal
    tierSheetModal: {
      backgroundColor: Colors.cardBackground || '#FFFFFF',
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      maxHeight: '80%',
      paddingBottom: Platform.OS === 'ios' ? 34 : 20,
    },
    tierListContainer: {
      padding: 20,
      gap: 12,
    },
    tierIntroText: {
      fontSize: 12.5,
      color: Colors.textSecondary || '#6E665D',
      lineHeight: 18,
      marginBottom: 6,
    },
    tierDetailCard: {
      backgroundColor: Colors.background || '#FAF8F5',
      borderRadius: 16,
      padding: 14,
      borderWidth: 1,
      borderColor: Colors.border || '#E8E1D8',
    },
    tierDetailCardActive: {
      borderColor: '#8A5A2B',
      borderWidth: 1.5,
      backgroundColor: '#FFFDF9',
    },
    tierHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 6,
    },
    tierLeftBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    tierColorDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
    },
    tierCardTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: Colors.textPrimary || '#231B15',
    },
    currentBadge: {
      backgroundColor: '#8A5A2B',
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 10,
    },
    currentBadgeText: {
      color: '#FFFFFF',
      fontSize: 10,
      fontWeight: '700',
    },
    tierDiscountTag: {
      fontSize: 13,
      fontWeight: '800',
      color: '#B91C1C',
    },
    tierMinSpend: {
      fontSize: 11.5,
      color: Colors.textMuted || '#9E968D',
      marginBottom: 4,
    },
    tierPerkText: {
      fontSize: 12,
      color: Colors.textPrimary || '#231B15',
      fontWeight: '500',
    },

    // Points Sheet Modal
    pointsSheetBody: {
      padding: 20,
    },
    pointsHighlightBox: {
      backgroundColor: '#FFFDF9',
      borderRadius: 20,
      padding: 20,
      alignItems: 'center',
      borderWidth: 1.2,
      borderColor: '#E5B869',
      marginBottom: 20,
    },
    pointsBigNumber: {
      fontSize: 44,
      fontWeight: '800',
      color: '#8A5A2B',
    },
    pointsUnitLabel: {
      fontSize: 14,
      fontWeight: '700',
      color: Colors.textPrimary || '#231B15',
      marginTop: 2,
    },
    pointsEquivText: {
      fontSize: 12,
      color: '#9C7156',
      fontWeight: '600',
      marginTop: 8,
    },
    pointsRulesList: {
      gap: 12,
    },
    ruleItem: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
    },
    ruleText: {
      fontSize: 12.5,
      color: Colors.textSecondary || '#6E665D',
      flex: 1,
      lineHeight: 18,
    },

    // Language Modal Styles
    langModalContent: {
      padding: 20,
    },
    langModalSubtitle: {
      fontSize: 12.5,
      color: Colors.textSecondary || '#6E665D',
      marginBottom: 16,
    },
    langOptionsList: {
      gap: 10,
    },
    langOptionCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: Colors.background || '#FAF8F5',
      borderWidth: 1.2,
      borderColor: Colors.border || '#E8E1D8',
      borderRadius: 16,
      paddingVertical: 14,
      paddingHorizontal: 16,
    },
    langOptionCardActive: {
      borderColor: '#8A5A2B',
      backgroundColor: '#FFFDF9',
    },
    langOptionLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
    },
    langFlagEmoji: {
      fontSize: 24,
    },
    langOptionName: {
      fontSize: 14,
      fontWeight: '600',
      color: Colors.textPrimary || '#231B15',
    },
    langOptionNameActive: {
      color: '#8A5A2B',
      fontWeight: '700',
    },
    langOptionNativeName: {
      fontSize: 11,
      color: Colors.textMuted || '#9E968D',
      marginTop: 2,
    },
    radioCircle: {
      width: 20,
      height: 20,
      borderRadius: 10,
      borderWidth: 2,
      borderColor: Colors.border || '#D1D5DB',
      alignItems: 'center',
      justifyContent: 'center',
    },
    radioCircleActive: {
      borderColor: '#8A5A2B',
    },
    radioDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: '#8A5A2B',
    },

    // 6. Gửi Tặng & Nhận Điểm Gốm Modal Styles
    giftSheetModal: {
      backgroundColor: Colors.cardBackground || (isDark ? '#1E1E1E' : '#FFFFFF'),
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      maxHeight: '85%',
      paddingBottom: 20,
    },
    giftSheetBody: {
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: 32,
      gap: 16,
    },
    giftBalanceBox: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: isDark ? '#141414' : '#FAF8F5',
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderRadius: 20,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : (Colors.border || '#E8E1D8'),
    },
    giftBalanceLeft: {
      gap: 2,
    },
    giftBalanceLabel: {
      fontSize: 12.5,
      color: Colors.textSecondary || (isDark ? '#B0B0B0' : '#6E665D'),
    },
    giftBalanceNumber: {
      fontSize: 18,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#9C7156',
    },
    formSection: {
      gap: 8,
    },
    sectionSubLabel: {
      fontSize: 13,
      fontWeight: '700',
      color: Colors.textPrimary || (isDark ? '#F5F5F5' : '#231B15'),
    },
    quickPointsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    quickPointChip: {
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: isDark ? '#333333' : '#E8E1D8',
      backgroundColor: isDark ? '#141414' : '#FAF8F5',
    },
    quickPointChipActive: {
      backgroundColor: '#9C7156',
      borderColor: '#9C7156',
    },
    quickPointText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: Colors.textPrimary || (isDark ? '#F5F5F5' : '#231B15'),
    },
    quickPointTextActive: {
      color: '#FFFFFF',
      fontWeight: '700',
    },
    customPointsInput: {
      height: 48,
      borderRadius: 24,
      paddingHorizontal: 16,
      borderWidth: 1,
      borderColor: isDark ? '#333333' : '#E8E1D8',
      backgroundColor: isDark ? '#141414' : '#FAF8F5',
      fontSize: 13.5,
      color: Colors.textPrimary || (isDark ? '#F5F5F5' : '#231B15'),
    },
    themesGrid: {
      flexDirection: 'row',
      gap: 8,
    },
    themeCard: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: 10,
      paddingHorizontal: 4,
      borderRadius: 16,
      borderWidth: 1.2,
      borderColor: isDark ? '#2C2C2C' : '#E8E1D8',
      backgroundColor: isDark ? '#141414' : '#FAF8F5',
    },
    themeCardActive: {
      borderColor: '#9C7156',
      backgroundColor: isDark ? '#261E1A' : '#FFF9F5',
    },
    themeIconWrap: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 4,
    },
    themeIconWrapActive: {
      backgroundColor: isDark ? 'rgba(156, 113, 86, 0.25)' : 'rgba(156, 113, 86, 0.12)',
    },
    themeTitleText: {
      fontSize: 11,
      fontWeight: '600',
      color: Colors.textSecondary || (isDark ? '#B0B0B0' : '#6E665D'),
      textAlign: 'center',
    },
    themeTitleTextActive: {
      color: isDark ? '#E8CCB2' : '#9C7156',
      fontWeight: '700',
    },
    giftMessageInput: {
      minHeight: 80,
      borderRadius: 18,
      padding: 12,
      borderWidth: 1,
      borderColor: isDark ? '#333333' : '#E8E1D8',
      backgroundColor: isDark ? '#141414' : '#FAF8F5',
      fontSize: 13,
      color: Colors.textPrimary || (isDark ? '#F5F5F5' : '#231B15'),
      textAlignVertical: 'top',
    },
    recipientInput: {
      height: 48,
      borderRadius: 24,
      paddingHorizontal: 16,
      borderWidth: 1,
      borderColor: isDark ? '#333333' : '#E8E1D8',
      backgroundColor: isDark ? '#141414' : '#FAF8F5',
      fontSize: 13.5,
      color: Colors.textPrimary || (isDark ? '#F5F5F5' : '#231B15'),
    },
    primaryCtaButton: {
      height: 52,
      borderRadius: 26,
      backgroundColor: '#9C7156',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.16,
      shadowRadius: 8,
      elevation: 4,
      marginTop: 6,
    },
    primaryCtaButtonText: {
      fontSize: 15,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    giftSuccessCard: {
      alignItems: 'center',
      paddingVertical: 12,
      gap: 12,
    },
    giftSuccessIconWrap: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: isDark ? 'rgba(156, 113, 86, 0.2)' : '#FFF3EA',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 4,
    },
    giftSuccessTitle: {
      fontSize: 18,
      fontWeight: '700',
      color: Colors.textPrimary || (isDark ? '#F5F5F5' : '#231B15'),
    },
    giftSuccessHint: {
      fontSize: 12.5,
      color: Colors.textSecondary || (isDark ? '#B0B0B0' : '#6E665D'),
      textAlign: 'center',
      lineHeight: 18,
      paddingHorizontal: 12,
    },
    giftCodeDisplayBox: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: isDark ? '#261E1A' : '#FFF8F4',
      borderWidth: 1.5,
      borderColor: '#9C7156',
      borderRadius: 22,
      paddingHorizontal: 18,
      paddingVertical: 12,
      width: '100%',
      marginVertical: 4,
    },
    giftCodeHeaderLabel: {
      fontSize: 11,
      color: isDark ? '#E8CCB2' : '#8A5A2B',
      marginBottom: 2,
    },
    giftCodeDisplayText: {
      fontSize: 19,
      fontWeight: '800',
      color: '#9C7156',
      letterSpacing: 1.2,
    },
    copyCodeBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: isDark ? 'rgba(232, 204, 178, 0.15)' : 'rgba(156, 113, 86, 0.10)',
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 14,
    },
    copyCodeBtnText: {
      fontSize: 12,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#9C7156',
    },
    secondaryDoneBtn: {
      paddingVertical: 12,
      alignItems: 'center',
    },
    secondaryDoneBtnText: {
      fontSize: 14,
      fontWeight: '600',
      color: Colors.textSecondary || (isDark ? '#B0B0B0' : '#6E665D'),
    },

    // Claim Center Modal
    claimCenterModal: {
      width: '90%',
      maxWidth: 380,
      borderRadius: 24,
      backgroundColor: Colors.cardBackground || (isDark ? '#1E1E1E' : '#FFFFFF'),
      padding: 20,
    },
    claimModalBody: {
      paddingTop: 8,
      gap: 12,
    },
    claimSubtitle: {
      fontSize: 13,
      color: Colors.textSecondary || (isDark ? '#B0B0B0' : '#6E665D'),
      lineHeight: 18,
    },
    claimInputWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      height: 52,
      borderRadius: 26,
      borderWidth: 1,
      borderColor: isDark ? '#333333' : '#E8E1D8',
      backgroundColor: isDark ? '#141414' : '#FAF8F5',
      paddingHorizontal: 16,
      marginVertical: 4,
    },
    claimInput: {
      flex: 1,
      fontSize: 15,
      fontWeight: '700',
      color: Colors.textPrimary || (isDark ? '#F5F5F5' : '#231B15'),
      letterSpacing: 1,
    },
    pasteButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 14,
      backgroundColor: isDark ? 'rgba(232, 204, 178, 0.15)' : 'rgba(156, 113, 86, 0.10)',
    },
    pasteButtonText: {
      fontSize: 12,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#9C7156',
    },
  });
};
