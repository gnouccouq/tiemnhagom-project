import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  Dimensions,
  Animated,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../src/context/AuthContext';
import { useSettings } from '../src/context/SettingsContext';
import { openWebLink } from '../src/utils/openWebLink';
import { formatCurrency } from '../src/utils/format';
import { getUserOrders } from '../src/services/orderService';
import { Header } from '../src/components/Header';
import { GlazeFluidCard } from '../src/components/GlazeFluidCard';
import { useThemeColor } from '../src/constants/theme';
import { usePageAnimation } from '../src/hooks/usePageAnimation';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const CARD_HORIZONTAL_PADDING = 22;
const CARD_GAP = 12;
const CARD_WIDTH = SCREEN_WIDTH - CARD_HORIZONTAL_PADDING * 2;
const SNAP_INTERVAL = CARD_WIDTH + CARD_GAP;

interface BenefitItem {
  id: string;
  icon: keyof typeof Ionicons.glyphMap;
  titleKey: string;
  defaultTitle: string;
  bulletKeys: string[];
  defaultBullets: string[];
}

interface TierConfig {
  id: string;
  name: string;
  nameKey: string;
  spendRange: string;
  spendRangeKey: string;
  min: number;
  gradientColors: [string, string, ...string[]];
  watercolorBlobs: string[];
  bottomColor: string;
  logoTint: string;
  accentColor: string;
  cardAccentColor: string;
  badge: string;
  benefits: BenefitItem[];
}

// Cấu hình 4 hạng thành viên đồng bộ chuẩn xác 100% từ hệ thống Web Tiệm Nhà Gốm
export const MEMBERSHIP_TIER_CONFIGS: TierConfig[] = [
  {
    id: 'null',
    name: 'Gốm Mộc',
    nameKey: 'tierGomMoc',
    spendRange: '0 - 3 triệu',
    spendRangeKey: 'spendRangeMoc',
    min: 0,
    gradientColors: ['#543824', '#3E2718', '#28170D'],
    watercolorBlobs: ['#8A5A2B', '#A16207', '#6B4226', '#B45309'],
    bottomColor: '#28170D',
    logoTint: '#E8D5C4',
    accentColor: '#D97706',
    cardAccentColor: '#8A5A2B',
    badge: '🪵',
    benefits: [
      {
        id: 'starting_tier',
        icon: 'person',
        titleKey: 'privilegeStartingTierTitle',
        defaultTitle: 'Hạng khởi đầu',
        bulletKeys: ['privilegeStartingTierDesc'],
        defaultBullets: ['Hạng khởi đầu dành cho mọi khách hàng tạo tài khoản.'],
      },
      {
        id: 'accumulate_spend',
        icon: 'wallet',
        titleKey: 'privilegeAccumulateSpendTitle',
        defaultTitle: 'Tích lũy chi tiêu',
        bulletKeys: ['privilegeAccumulateSpendDesc'],
        defaultBullets: ['Tích lũy chi tiêu trên từng đơn hàng để thăng hạng tự động.'],
      },
    ],
  },
  {
    id: 'new',
    name: 'Gốm Nung',
    nameKey: 'tierGomNung',
    spendRange: '3 - 10 triệu',
    spendRangeKey: 'spendRangeNung',
    min: 3000000,
    gradientColors: ['#A31D1D', '#821414', '#520B0B'],
    watercolorBlobs: ['#DC2626', '#E11D48', '#D97706', '#991B1B'],
    bottomColor: '#520B0B',
    logoTint: '#FFFFFF',
    accentColor: '#EF4444',
    cardAccentColor: '#DC2626',
    badge: '🔥',
    benefits: [
      {
        id: 'discount_order',
        icon: 'pricetag',
        titleKey: 'privilegeMemberPerksTitle',
        defaultTitle: 'Ưu đãi theo danh mục',
        bulletKeys: ['privilegeNungOrderDiscount', 'privilegeNungCategoryDiscount', 'privilegeNungHighCatDiscount'],
        defaultBullets: [
          'Giảm 0.5% nhóm Value Packs & Kitchenware.',
          'Giảm 1% nhóm Dining Decor & Teatime & Drinks.',
          'Giảm 2% nhóm Home Decor & Lifestyle.',
        ],
      },
      {
        id: 'service_perk',
        icon: 'sparkles',
        titleKey: 'privilegeServicePerksTitle',
        defaultTitle: 'Ưu đãi dịch vụ Tiệm',
        bulletKeys: ['privilegeNungServiceDiscount'],
        defaultBullets: ['Giảm thêm 5% (tối đa 100.000đ) dịch vụ Hoa Nhà Gốm hoặc gói quà thủ công cao cấp.'],
      },
      {
        id: 'upgrade_voucher',
        icon: 'trophy',
        titleKey: 'privilegeUpgradeGiftTitle',
        defaultTitle: 'Quà thăng hạng',
        bulletKeys: ['privilegeUpgradeVoucher50k'],
        defaultBullets: ['Tặng voucher 50.000đ khi lên hạng.'],
      },
      {
        id: 'birthday_voucher',
        icon: 'gift',
        titleKey: 'privilegeBirthdayGiftTitle',
        defaultTitle: 'Quà sinh nhật',
        bulletKeys: ['privilegeBirthdayVoucher50k'],
        defaultBullets: ['Tặng voucher sinh nhật 50.000đ (áp dụng đơn hàng từ 100.000đ).'],
      },
    ],
  },
  {
    id: 'mem',
    name: 'Gốm Men',
    nameKey: 'tierGomMen',
    spendRange: '10 - 25 triệu',
    spendRangeKey: 'spendRangeMen',
    min: 10000000,
    gradientColors: ['#B45309', '#92400E', '#5C2D07'],
    watercolorBlobs: ['#F59E0B', '#D97706', '#B45309', '#CA8A04'],
    bottomColor: '#5C2D07',
    logoTint: '#FEF08A',
    accentColor: '#FACC15',
    cardAccentColor: '#CA8A04',
    badge: '✨',
    benefits: [
      {
        id: 'discount_order',
        icon: 'pricetag',
        titleKey: 'privilegeMemberPerksTitle',
        defaultTitle: 'Ưu đãi theo danh mục',
        bulletKeys: ['privilegeMenOrderDiscount', 'privilegeMenMidCatDiscount', 'privilegeMenHighCatDiscount'],
        defaultBullets: [
          'Giảm 1% nhóm Value Packs & Kitchenware.',
          'Giảm 2% nhóm Dining Decor & Teatime & Drinks.',
          'Giảm 3% nhóm Home Decor & Lifestyle.',
        ],
      },
      {
        id: 'service_perk',
        icon: 'sparkles',
        titleKey: 'privilegeServicePerksTitle',
        defaultTitle: 'Ưu đãi dịch vụ Tiệm',
        bulletKeys: ['privilegeMenServiceDiscount'],
        defaultBullets: ['Giảm thêm 5% (tối đa 200.000đ) dịch vụ Hoa Nhà Gốm hoặc Trang trí sự kiện.', 'Miễn phí gói quà thủ công & thiệp viết tay theo yêu cầu.'],
      },
      {
        id: 'free_shipping',
        icon: 'car',
        titleKey: 'privilegeFreeShippingTitle',
        defaultTitle: 'Miễn phí vận chuyển',
        bulletKeys: ['privilegeMenFreeShipping'],
        defaultBullets: ['Miễn phí vận chuyển toàn quốc cho mọi đơn hàng.'],
      },
      {
        id: 'upgrade_voucher',
        icon: 'trophy',
        titleKey: 'privilegeUpgradeGiftTitle',
        defaultTitle: 'Quà thăng hạng',
        bulletKeys: ['privilegeUpgradeVoucher100k'],
        defaultBullets: ['Tặng voucher 100.000đ khi lên hạng.'],
      },
      {
        id: 'birthday_voucher',
        icon: 'gift',
        titleKey: 'privilegeBirthdayGiftTitle',
        defaultTitle: 'Quà sinh nhật',
        bulletKeys: ['privilegeBirthdayVoucher200k'],
        defaultBullets: ['Tặng phiếu sinh nhật trị giá 200.000đ (áp dụng đơn hàng từ 400.000đ).'],
      },
      {
        id: 'friend_voucher',
        icon: 'people',
        titleKey: 'privilegeFriendVoucherTitle',
        defaultTitle: 'Voucher tặng bạn bè',
        bulletKeys: ['privilegeFriendVoucherDesc'],
        defaultBullets: ['Tặng voucher 10% (tối đa 150k) cho người thân, bạn bè chưa từng mua hàng tại Tiệm.'],
      },
    ],
  },
  {
    id: 'vip',
    name: 'Gốm Độc Bản',
    nameKey: 'tierGomDocBan',
    spendRange: 'Trên 25 triệu',
    spendRangeKey: 'spendRangeDocBan',
    min: 25000000,
    gradientColors: ['#27272A', '#18181B', '#09090B'],
    watercolorBlobs: ['#52525B', '#3F3F46', '#71717A', '#3F3F46'],
    bottomColor: '#09090B',
    logoTint: '#EF4444',
    accentColor: '#EF4444',
    cardAccentColor: '#991B1B',
    badge: '👑',
    benefits: [
      {
        id: 'discount_order',
        icon: 'pricetag',
        titleKey: 'privilegeMemberPerksTitle',
        defaultTitle: 'Ưu đãi theo danh mục',
        bulletKeys: ['privilegeDocBanOrderDiscount', 'privilegeDocBanMidCatDiscount', 'privilegeDocBanHighCatDiscount'],
        defaultBullets: [
          'Giảm 2% nhóm Value Packs & Kitchenware.',
          'Giảm 3% nhóm Dining Decor & Teatime & Drinks.',
          'Giảm 5% nhóm Home Decor & Lifestyle.',
        ],
      },
      {
        id: 'service_perk',
        icon: 'sparkles',
        titleKey: 'privilegeServicePerksTitle',
        defaultTitle: 'Ưu đãi dịch vụ Tiệm',
        bulletKeys: ['privilegeDocBanServiceDiscount'],
        defaultBullets: ['Giảm thêm 5% (tối đa 300.000đ) dịch vụ Hoa Nhà Gốm hoặc Trang trí sự kiện.', 'Miễn phí gói quà thủ công & thiệp viết tay cho mọi đơn hàng.'],
      },
      {
        id: 'free_shipping',
        icon: 'car',
        titleKey: 'privilegeFreeDeliveryTitle',
        defaultTitle: 'Miễn phí giao hàng',
        bulletKeys: ['privilegeDocBanFreeDelivery'],
        defaultBullets: ['Miễn phí giao hàng toàn quốc mọi đơn hàng (bao gồm ưu tiên Giao nhanh 4 Giờ TP.HCM).'],
      },
      {
        id: 'upgrade_voucher',
        icon: 'trophy',
        titleKey: 'privilegeUpgradeGiftTitle',
        defaultTitle: 'Quà thăng hạng',
        bulletKeys: ['privilegeUpgradeVoucher300k'],
        defaultBullets: ['Tặng voucher 300.000đ khi lên hạng.'],
      },
      {
        id: 'birthday_voucher',
        icon: 'gift',
        titleKey: 'privilegeBirthdayGiftTitle',
        defaultTitle: 'Quà sinh nhật',
        bulletKeys: ['privilegeBirthdayVoucher500k'],
        defaultBullets: ['Ưu đãi sinh nhật: Tặng phiếu quà tặng 500.000đ (áp dụng đơn hàng từ 1.000.000đ).'],
      },
      {
        id: 'friend_voucher',
        icon: 'people',
        titleKey: 'privilegeFriendVoucherTitle',
        defaultTitle: 'Voucher tặng bạn bè',
        bulletKeys: ['privilegeFriendVoucherDesc'],
        defaultBullets: ['Tặng voucher 10% (tối đa 150k) cho người thân, bạn bè chưa từng mua hàng tại Tiệm.'],
      },
      {
        id: 'priority_preorder',
        icon: 'ribbon',
        titleKey: 'privilegePriorityPreorderTitle',
        defaultTitle: 'Chính sách phục vụ đặc biệt',
        bulletKeys: ['privilegePriorityPreorderDesc'],
        defaultBullets: [
          'Đặt trước tác phẩm gốm độc bản / BST mới không cần đặt cọc (giữ hàng ưu tiên 24h–48h).',
          'Kênh chăm sóc & tư vấn phối gốm 1-1 ưu tiên, xử lý đổi trả bể vỡ hỏa tốc.',
        ],
      },
    ],
  },
];

// Bảng màu pastel men gốm đồng bộ cho icon đặc quyền
const BENEFIT_ICON_PALETTE: Record<
  string,
  { lightBg: string; darkBg: string; lightColor: string; darkColor: string }
> = {
  starting_tier: { lightBg: '#F4E4CE', darkBg: '#33281D', lightColor: '#7C5332', darkColor: '#E8CCB2' },
  accumulate_spend: { lightBg: '#F5E4C4', darkBg: '#352B1E', lightColor: '#96681B', darkColor: '#F0D095' },
  discount_order: { lightBg: '#F6DDD7', darkBg: '#382522', lightColor: '#B5482B', darkColor: '#EEA898' },
  service_perk: { lightBg: '#F4E4CE', darkBg: '#33281D', lightColor: '#7C5332', darkColor: '#E8CCB2' },
  free_shipping: { lightBg: '#EAE4DC', darkBg: '#2D2A27', lightColor: '#5E554C', darkColor: '#D5CBC0' },
  upgrade_voucher: { lightBg: '#F5E4C4', darkBg: '#352B1E', lightColor: '#96681B', darkColor: '#F0D095' },
  birthday_voucher: { lightBg: '#F3DFD6', darkBg: '#362722', lightColor: '#A64430', darkColor: '#E8B8A2' },
  friend_voucher: { lightBg: '#F2E2D5', darkBg: '#33281D', lightColor: '#8A5A2B', darkColor: '#E8CCB2' },
  priority_preorder: { lightBg: '#F6DDD7', darkBg: '#382522', lightColor: '#9C4B36', darkColor: '#EEA898' },
};

export default function MembershipPrivilegesScreen() {
  const insets = useSafeAreaInsets();
  const Colors = useThemeColor();
  const isDark = Colors.cardBackground !== '#FFFFFF';
  const styles = getStyles(Colors, isDark);
  const { user, userProfile } = useAuth();
  const { t } = useSettings();
  const { pageStyle } = usePageAnimation();

  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [scrollY, setScrollY] = useState<number>(0);
  const [userTotalSpent, setUserTotalSpent] = useState<number>(() => {
    return Number(userProfile?.totalSpent || userProfile?.spentTotal || 0);
  });

  const carouselRef = useRef<any>(null);
  const scrollX = useRef(new Animated.Value(0)).current;

  // Tính chi tiêu người dùng để xác định hạng hiện tại
  useEffect(() => {
    const profileSpent = Number(userProfile?.totalSpent || userProfile?.spentTotal || 0);
    if (user) {
      getUserOrders(user.uid)
        .then((orders) => {
          let orderSpent = 0;
          orders.forEach((o) => {
            const status = (o.status || '').toLowerCase();
            if (
              status.includes('hoàn thành') ||
              status.includes('thành công') ||
              status.includes('completed')
            ) {
              orderSpent += Number(o.totalAmount || 0);
            }
          });
          const total = Math.max(orderSpent, profileSpent);
          setUserTotalSpent(total);

          for (let i = MEMBERSHIP_TIER_CONFIGS.length - 1; i >= 0; i--) {
            if (total >= MEMBERSHIP_TIER_CONFIGS[i].min) {
              setActiveIndex(i);
              setTimeout(() => {
                carouselRef.current?.scrollTo({ x: i * SNAP_INTERVAL, animated: false });
              }, 100);
              break;
            }
          }
        })
        .catch(() => {
          setUserTotalSpent(profileSpent);
        });
    } else {
      setUserTotalSpent(profileSpent);
    }
  }, [user, userProfile]);

  const activeTier = MEMBERSHIP_TIER_CONFIGS[activeIndex];

  const onMomentumScrollEnd = (e: any) => {
    const idx = Math.round(e.nativeEvent.contentOffset.x / SNAP_INTERVAL);
    if (idx >= 0 && idx < MEMBERSHIP_TIER_CONFIGS.length && idx !== activeIndex) {
      Haptics.selectionAsync().catch(() => {});
      setActiveIndex(idx);
    }
  };

  const handleSelectTier = (index: number) => {
    if (index === activeIndex) return;
    Haptics.selectionAsync().catch(() => {});
    setActiveIndex(index);
    carouselRef.current?.scrollTo({ x: index * SNAP_INTERVAL, animated: true });
  };

  const openMembershipPolicy = () => {
    openWebLink(
      'https://tiemnhagom.vn/chinh-sach/terms-of-service.html',
      t('memberPolicyLink') || 'Chính sách thành viên'
    );
  };

  // Tính tiến độ đạt hạng đang xem
  const isTierUnlocked = user ? userTotalSpent >= activeTier.min : activeTier.min === 0;
  const remainingToTier = Math.max(0, activeTier.min - userTotalSpent);
  const progressRatio =
    activeTier.min <= 0 ? 1 : Math.min(1, Math.max(0, userTotalSpent / activeTier.min));

  return (
    <Animated.View style={[styles.container, pageStyle]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      <Header
        title={t('memberBenefitsTitle') || 'Quyền lợi thành viên'}
        showBack={true}
        showCart={false}
        showSearch={false}
        transparent
        scrollY={scrollY}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[
          styles.mainScrollContent,
          {
            paddingTop: insets.top + 56 + 10,
            paddingBottom: Math.max(insets.bottom, 20) + 36,
          },
        ]}
        onScroll={(e) => setScrollY(e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={16}
      >
        {/* ── CAROUSEL THẺ HẠNG THÀNH VIÊN (CARD STYLE VỚI PEEK 2 BÊN) ── */}
        <View style={styles.carouselSection}>
          <Animated.ScrollView
            ref={carouselRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            decelerationRate="fast"
            snapToInterval={SNAP_INTERVAL}
            snapToAlignment="start"
            disableIntervalMomentum
            contentContainerStyle={styles.carouselContent}
            scrollEventThrottle={16}
            onScroll={Animated.event(
              [{ nativeEvent: { contentOffset: { x: scrollX } } }],
              { useNativeDriver: false }
            )}
            onMomentumScrollEnd={onMomentumScrollEnd}
          >
            {MEMBERSHIP_TIER_CONFIGS.map((item, idx) => {
              const isUserCurrentTier =
                Boolean(user) &&
                userTotalSpent >= item.min &&
                (item.id === 'vip' ||
                  userTotalSpent <
                    (MEMBERSHIP_TIER_CONFIGS[idx + 1]?.min || Infinity));

              const cardScale = scrollX.interpolate({
                inputRange: [
                  (idx - 1) * SNAP_INTERVAL,
                  idx * SNAP_INTERVAL,
                  (idx + 1) * SNAP_INTERVAL,
                ],
                outputRange: [0.94, 1, 0.94],
                extrapolate: 'clamp',
              });

              const cardOpacity = scrollX.interpolate({
                inputRange: [
                  (idx - 1) * SNAP_INTERVAL,
                  idx * SNAP_INTERVAL,
                  (idx + 1) * SNAP_INTERVAL,
                ],
                outputRange: [0.72, 1, 0.72],
                extrapolate: 'clamp',
              });

              return (
                <Animated.View
                  key={item.id}
                  style={[
                    styles.tierCardOuter,
                    {
                      marginRight: idx < MEMBERSHIP_TIER_CONFIGS.length - 1 ? CARD_GAP : 0,
                      opacity: cardOpacity,
                      transform: [{ scale: cardScale }],
                    },
                  ]}
                >
                  <TouchableOpacity
                    activeOpacity={0.95}
                    onPress={() => handleSelectTier(idx)}
                    style={styles.tierCardShadow}
                  >
                    <GlazeFluidCard
                      gradientColors={item.gradientColors}
                      blobs={item.watercolorBlobs}
                      borderRadius={24}
                      style={styles.tierCardSurface}
                    >
                      {/* Đường viền ánh sáng mảnh phía trong thẻ */}
                      <View style={styles.tierCardInnerBorder} pointerEvents="none" />

                      {/* Hàng trên: Nhãn Hạng + Badge hiện tại + Logo thương hiệu */}
                      <View style={styles.cardTopRow}>
                        <View style={styles.tierPrefixRow}>
                          <Text style={styles.tierPrefixText}>
                            {t('tierPrefix') || 'Hạng'}
                          </Text>
                          {isUserCurrentTier && (
                            <View style={styles.userTierBadge}>
                              <Text style={styles.userTierBadgeText}>
                                {t('yourTierBadge') || 'Hạng của bạn'}
                              </Text>
                            </View>
                          )}
                        </View>

                        <Image
                          source={require('../assets/images/textlogo.webp')}
                          style={styles.cardLogoImg}
                          contentFit="contain"
                          tintColor={item.logoTint}
                        />
                      </View>

                      {/* Giữa: Tên hạng thành viên nổi bật */}
                      <View style={styles.cardCenter}>
                        <Text style={styles.tierNameText} numberOfLines={1}>
                          {t(item.nameKey) || item.name}
                        </Text>
                      </View>

                      {/* Hàng dưới: Mức chi tiêu & Số lượng đặc quyền */}
                      <View style={styles.cardBottomRow}>
                        <View style={styles.spendPill}>
                          <Text style={styles.spendPillText}>
                            {t(item.spendRangeKey) || item.spendRange}
                          </Text>
                        </View>

                        <View style={styles.perkCountPill}>
                          <Ionicons name="sparkles" size={12} color="#FFFFFF" />
                          <Text style={styles.perkCountPillText}>
                            {item.benefits.length} {t('privilegesCountUnit') || 'đặc quyền'}
                          </Text>
                        </View>
                      </View>
                    </GlazeFluidCard>
                  </TouchableOpacity>
                </Animated.View>
              );
            })}
          </Animated.ScrollView>

          {/* Morphing Pill Dots */}
          <View style={styles.dotsWrap}>
            {MEMBERSHIP_TIER_CONFIGS.map((item, i) => {
              const width = scrollX.interpolate({
                inputRange: [
                  (i - 1) * SNAP_INTERVAL,
                  i * SNAP_INTERVAL,
                  (i + 1) * SNAP_INTERVAL,
                ],
                outputRange: [6, 24, 6],
                extrapolate: 'clamp',
              });

              const dotBg = scrollX.interpolate({
                inputRange: [
                  (i - 1) * SNAP_INTERVAL,
                  i * SNAP_INTERVAL,
                  (i + 1) * SNAP_INTERVAL,
                ],
                outputRange: [
                  isDark ? 'rgba(255,255,255,0.22)' : 'rgba(43,41,40,0.18)',
                  item.accentColor,
                  isDark ? 'rgba(255,255,255,0.22)' : 'rgba(43,41,40,0.18)',
                ],
                extrapolate: 'clamp',
              });

              return (
                <TouchableOpacity
                  key={item.id}
                  onPress={() => handleSelectTier(i)}
                  activeOpacity={0.7}
                  hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
                >
                  <Animated.View
                    style={[
                      styles.dotBase,
                      { width, backgroundColor: dotBg },
                    ]}
                  />
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* ── THẺ TIẾN ĐỘ CHI TIÊU HẠNG ĐANG XEM ── */}
        {Boolean(user) && (
          <View style={styles.progressCard}>
            <View style={styles.progressHeaderRow}>
              <View>
                <Text style={styles.progressLabel}>
                  {t('accumulatedSpendLabel') || 'Chi tiêu tích lũy'}
                </Text>
                <Text style={styles.progressAmount}>
                  {formatCurrency(userTotalSpent)}
                </Text>
              </View>

              <View
                style={[
                  styles.statusBadge,
                  isTierUnlocked ? styles.statusBadgeUnlocked : styles.statusBadgeLocked,
                ]}
              >
                <Ionicons
                  name={isTierUnlocked ? 'checkmark-circle' : 'lock-closed'}
                  size={13}
                  color={
                    isTierUnlocked
                      ? isDark
                        ? '#E8CCB2'
                        : '#7C5332'
                      : isDark
                      ? '#9CA3AF'
                      : '#78716C'
                  }
                />
                <Text
                  style={[
                    styles.statusBadgeText,
                    isTierUnlocked
                      ? styles.statusBadgeTextUnlocked
                      : styles.statusBadgeTextLocked,
                  ]}
                >
                  {isTierUnlocked
                    ? t('tierUnlockedBadge') || 'Đã mở khóa'
                    : t('tierLockedBadge') || 'Chưa đạt'}
                </Text>
              </View>
            </View>

            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${Math.round(progressRatio * 100)}%`,
                    backgroundColor: activeTier.accentColor,
                  },
                ]}
              />
            </View>

            {!isTierUnlocked && remainingToTier > 0 && (
              <Text style={styles.progressHint}>
                {(t('spendMoreToReach') || 'Còn thiếu {amount} để đạt hạng này').replace(
                  '{amount}',
                  formatCurrency(remainingToTier)
                )}
              </Text>
            )}
          </View>
        )}

        {/* ── TIÊU ĐỀ DANH SÁCH THẺ ĐẶC QUYỀN ── */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            {t('tierPrivilegesHeading') || 'Đặc quyền hạng'}{' '}
            {t(activeTier.nameKey) || activeTier.name}
          </Text>
          <View style={styles.sectionCountBadge}>
            <Text style={styles.sectionCountText}>
              {activeTier.benefits.length}
            </Text>
          </View>
        </View>

        {/* ── DANH SÁCH THẺ ĐẶC QUYỀN DẠNG CARD MỞ SẴN ── */}
        <View style={styles.benefitsGrid}>
          {activeTier.benefits.map((benefit) => {
            const iconTone = BENEFIT_ICON_PALETTE[benefit.id] || {
              lightBg: '#F4E4CE',
              darkBg: '#33281D',
              lightColor: '#7C5332',
              darkColor: '#E8CCB2',
            };

            return (
              <View key={benefit.id} style={styles.benefitCard}>
                <View
                  style={[
                    styles.benefitIconWrap,
                    { backgroundColor: isDark ? iconTone.darkBg : iconTone.lightBg },
                  ]}
                >
                  <Ionicons
                    name={benefit.icon}
                    size={21}
                    color={isDark ? iconTone.darkColor : iconTone.lightColor}
                  />
                </View>

                <View style={styles.benefitBody}>
                  <Text style={styles.benefitTitle}>
                    {t(benefit.titleKey) || benefit.defaultTitle}
                  </Text>

                  {benefit.bulletKeys.length === 1 ? (
                    <Text style={styles.benefitDesc}>
                      {t(benefit.bulletKeys[0]) || benefit.defaultBullets[0]}
                    </Text>
                  ) : (
                    <View style={styles.bulletsWrap}>
                      {benefit.bulletKeys.map((bKey, idx) => (
                        <View key={idx} style={styles.bulletRow}>
                          <View
                            style={[
                              styles.bulletDot,
                              { backgroundColor: activeTier.accentColor },
                            ]}
                          />
                          <Text style={styles.benefitDesc}>
                            {t(bKey) || benefit.defaultBullets[idx]}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              </View>
            );
          })}
        </View>

        {/* ── FOOTER LINK: CHÍNH SÁCH THÀNH VIÊN ── */}
        <View style={styles.footerArea}>
          <Text style={styles.footerNoteText}>
            {t('referMemberPolicy') ||
              'Để tìm hiểu thêm về chính sách thành viên, vui lòng tham khảo'}
          </Text>
          <TouchableOpacity
            onPress={openMembershipPolicy}
            activeOpacity={0.7}
            style={styles.policyLinkWrap}
          >
            <Text style={styles.policyLinkText}>
              {t('memberPolicyLink') || 'Chính sách thành viên'}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </Animated.View>
  );
}

const getStyles = (Colors: any, isDark: boolean) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: Colors.background,
    },
    mainScrollContent: {
      flexGrow: 1,
    },

    // Carousel thẻ hạng thành viên
    carouselSection: {
      marginBottom: 18,
    },
    carouselContent: {
      paddingHorizontal: CARD_HORIZONTAL_PADDING,
      paddingVertical: 6,
    },
    tierCardOuter: {
      width: CARD_WIDTH,
    },
    tierCardShadow: {
      borderRadius: 24,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: isDark ? 0.45 : 0.22,
      shadowRadius: 18,
      elevation: 10,
    },
    tierCardSurface: {
      width: '100%',
      height: 196,
      paddingHorizontal: 22,
      paddingVertical: 20,
      justifyContent: 'space-between',
      overflow: 'hidden',
    },
    tierCardInnerBorder: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      borderRadius: 24,
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.16)',
    },
    cardTopRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
    },
    tierPrefixRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    tierPrefixText: {
      fontSize: 14,
      fontWeight: '600',
      color: 'rgba(255, 255, 255, 0.85)',
      letterSpacing: 0.3,
    },
    userTierBadge: {
      backgroundColor: 'rgba(255, 255, 255, 0.22)',
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: 10,
    },
    userTierBadgeText: {
      fontSize: 10.5,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    cardLogoImg: {
      width: 108,
      height: 44,
    },
    cardCenter: {
      justifyContent: 'center',
      marginTop: -6,
    },
    tierNameText: {
      fontSize: 28,
      fontWeight: '800',
      color: '#FFFFFF',
      letterSpacing: -0.3,
    },
    cardBottomRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    spendPill: {
      backgroundColor: 'rgba(0, 0, 0, 0.28)',
      paddingHorizontal: 13,
      paddingVertical: 6,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.10)',
    },
    spendPillText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: 'rgba(255, 255, 255, 0.96)',
    },
    perkCountPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: 'rgba(255, 255, 255, 0.16)',
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: 14,
    },
    perkCountPillText: {
      fontSize: 12,
      fontWeight: '600',
      color: '#FFFFFF',
    },

    // Morphing Pill Dots
    dotsWrap: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 7,
      marginTop: 14,
    },
    dotBase: {
      height: 6,
      borderRadius: 3,
    },

    // Thẻ tiến độ chi tiêu
    progressCard: {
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
    progressHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 12,
    },
    progressLabel: {
      fontSize: 12,
      fontWeight: '500',
      color: Colors.textMuted,
      marginBottom: 2,
    },
    progressAmount: {
      fontSize: 17,
      fontWeight: '800',
      color: Colors.textPrimary,
      letterSpacing: -0.2,
    },
    statusBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 12,
    },
    statusBadgeUnlocked: {
      backgroundColor: isDark ? '#2B221A' : '#F4E4CE',
    },
    statusBadgeLocked: {
      backgroundColor: isDark ? '#1E1E1E' : '#F2EFEA',
    },
    statusBadgeText: {
      fontSize: 12,
      fontWeight: '700',
    },
    statusBadgeTextUnlocked: {
      color: isDark ? '#E8CCB2' : '#7C5332',
    },
    statusBadgeTextLocked: {
      color: isDark ? '#9CA3AF' : '#78716C',
    },
    progressTrack: {
      height: 6,
      borderRadius: 3,
      backgroundColor: isDark ? '#242424' : '#EFEAE3',
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      borderRadius: 3,
    },
    progressHint: {
      marginTop: 8,
      fontSize: 12.5,
      color: Colors.textSecondary,
      lineHeight: 18,
    },

    // Section Header
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      marginBottom: 12,
    },
    sectionTitle: {
      fontSize: 16,
      fontWeight: '800',
      color: Colors.textPrimary,
      letterSpacing: -0.2,
    },
    sectionCountBadge: {
      minWidth: 24,
      height: 24,
      borderRadius: 12,
      paddingHorizontal: 8,
      backgroundColor: isDark ? '#1E1E1E' : '#EFEAE3',
      alignItems: 'center',
      justifyContent: 'center',
    },
    sectionCountText: {
      fontSize: 12,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#7C5332',
    },

    // Danh sách thẻ đặc quyền dạng Card mở sẵn
    benefitsGrid: {
      paddingHorizontal: 16,
      gap: 12,
    },
    benefitCard: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 14,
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
    benefitIconWrap: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
    },
    benefitBody: {
      flex: 1,
      paddingTop: 1,
    },
    benefitTitle: {
      fontSize: 15.5,
      fontWeight: '700',
      color: Colors.textPrimary,
      marginBottom: 5,
      letterSpacing: -0.1,
    },
    benefitDesc: {
      flex: 1,
      fontSize: 13.5,
      color: Colors.textSecondary,
      lineHeight: 20,
    },
    bulletsWrap: {
      gap: 6,
    },
    bulletRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
    },
    bulletDot: {
      width: 5,
      height: 5,
      borderRadius: 2.5,
      marginTop: 8,
    },

    // Footer Link
    footerArea: {
      alignItems: 'center',
      marginTop: 28,
      paddingHorizontal: 24,
    },
    footerNoteText: {
      fontSize: 12.5,
      color: Colors.textMuted,
      textAlign: 'center',
      lineHeight: 18,
    },
    policyLinkWrap: {
      marginTop: 4,
      paddingVertical: 4,
    },
    policyLinkText: {
      fontSize: 13,
      fontWeight: '600',
      color: isDark ? '#E8CCB2' : '#9C7156',
      textDecorationLine: 'underline',
    },
  });
