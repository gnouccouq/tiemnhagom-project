// app/redeem-deals.tsx
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StatusBar,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Header } from '../src/components/Header';
import { ScalePressable } from '../src/components/ScalePressable';
import { CeramicPointIcon } from '../src/components/CeramicPointIcon';
import { CeramicCoinBadge } from '../src/components/DailyCheckInCard';
import { useAuth } from '../src/context/AuthContext';
import { useDialog } from '../src/context/DialogContext';
import { useSettings } from '../src/context/SettingsContext';
import { useThemeColor } from '../src/constants/theme';
import {
  syncUserLoyaltyAndVouchers,
  calculateCeramicPoints,
  getCachedLoyalty,
} from '../src/services/loyaltyService';
import {
  getDealsCatalog,
  claimOrRedeemDealSecure,
  DealCatalogItem,
} from '../src/services/rewardService';
import { formatCurrency } from '../src/utils/format';

function getDealHeroBadge(deal: DealCatalogItem): {
  headline: string;
  sub: string;
  colors: [string, string];
  icon: keyof typeof Ionicons.glyphMap;
} {
  if (deal.rewardKind === 'ceramic_gift') {
    return {
      headline: 'QUÀ GỐM',
      sub: 'Thủ công',
      colors: ['#9C7156', '#724E38'],
      icon: 'gift',
    };
  }
  if (deal.type === 'percent') {
    return {
      headline: `-${deal.value}%`,
      sub: deal.maxDiscount ? `Tối đa ${Math.round(deal.maxDiscount / 1000)}K` : 'E-Voucher',
      colors: ['#B5633B', '#874324'],
      icon: 'pricetag',
    };
  }
  if (deal.type === 'free_ship') {
    return {
      headline: 'FREESHIP',
      sub: 'Giao hàng',
      colors: ['#A6784B', '#7B5430'],
      icon: 'car',
    };
  }
  const amountText =
    deal.value >= 1000 ? `-${Math.round(deal.value / 1000)}K` : `-${deal.value}đ`;
  return {
    headline: amountText,
    sub: 'E-Voucher',
    colors: ['#8C5A3C', '#5E3924'],
    icon: 'ticket',
  };
}

export default function RedeemDealsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useSettings();
  const { user, userProfile, refreshProfile } = useAuth();
  const dialog = useDialog();
  const Colors = useThemeColor();
  const isDark = Colors.cardBackground !== '#FFFFFF';
  const styles = useMemo(() => getStyles(Colors, isDark), [Colors, isDark]);

  const effectiveUserId = userProfile?.uid || user?.uid || '';
  const isLoggedIn = Boolean(effectiveUserId);

  const initialCached = effectiveUserId ? getCachedLoyalty(effectiveUserId) : null;
  const [totalSpent, setTotalSpent] = useState<number>(
    () =>
      initialCached?.totalSpent ??
      Number(userProfile?.totalSpent || (userProfile as any)?.spentTotal || 0)
  );
  const [redeemedPoints, setRedeemedPoints] = useState<number>(
    () => initialCached?.redeemedPoints ?? Number((userProfile as any)?.redeemedPoints || 0)
  );

  const [dealsCatalog, setDealsCatalog] = useState<DealCatalogItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [dealFilter, setDealFilter] = useState<'all' | 'collect' | 'voucher' | 'gift'>('all');
  const [processingDealId, setProcessingDealId] = useState<string | null>(null);
  const [scrollY, setScrollY] = useState<number>(0);

  const points = calculateCeramicPoints(totalSpent, userProfile, redeemedPoints);

  const fetchData = useCallback(async () => {
    const activeUid = userProfile?.uid || user?.uid;
    try {
      const [catalogData, loyaltyRes] = await Promise.all([
        getDealsCatalog(activeUid, user?.uid),
        effectiveUserId ? syncUserLoyaltyAndVouchers(effectiveUserId, userProfile) : Promise.resolve(null),
      ]);
      setDealsCatalog(catalogData);
      if (loyaltyRes) {
        setTotalSpent(loyaltyRes.totalSpent);
        setRedeemedPoints(loyaltyRes.redeemedPoints);
      }
    } catch (e) {
      console.warn('Lỗi tải danh mục đổi quà:', String(e));
    } finally {
      setLoading(false);
    }
  }, [effectiveUserId, user, userProfile]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useFocusEffect(
    useCallback(() => {
      fetchData();
    }, [fetchData])
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refreshProfile(), fetchData()]);
    setRefreshing(false);
  };

  const executeClaimOrRedeem = async (deal: DealCatalogItem) => {
    if (processingDealId) return;
    setProcessingDealId(deal.id);
    try {
      const res = await claimOrRedeemDealSecure(deal.id);
      if (res.success) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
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
        Promise.all([refreshProfile(), fetchData()]).catch(() => {});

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

  const handlePressDeal = (deal: DealCatalogItem) => {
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

    if (points < deal.pointsCost) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      dialog.alert(
        'Chưa đủ Điểm Gốm',
        `Bạn cần ${deal.pointsCost} Điểm Gốm để đổi "${deal.name}" (hiện có ${points} điểm). Hãy mua sắm hoặc điểm danh thêm để tích lũy điểm nhé!`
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

  const filteredDeals = useMemo(() => {
    let list = dealsCatalog;
    if (dealFilter === 'collect') {
      list = list.filter((d) => d.claimMode === 'collect_free');
    } else if (dealFilter === 'gift') {
      list = list.filter((d) => d.rewardKind === 'ceramic_gift');
    } else if (dealFilter === 'voucher') {
      list = list.filter((d) => d.claimMode === 'redeem_points' && d.rewardKind === 'voucher');
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (d) =>
          (d.name || '').toLowerCase().includes(q) ||
          (d.conditions || '').toLowerCase().includes(q) ||
          (d.code || '').toLowerCase().includes(q)
      );
    }

    // Sắp xếp ưu tiên deal còn lượt & được đổi nhiều lên trước
    return [...list].sort((a, b) => {
      if (a.isOutOfStock !== b.isOutOfStock) return a.isOutOfStock ? 1 : -1;
      return (b.claimedCount || 0) - (a.claimedCount || 0);
    });
  }, [dealsCatalog, dealFilter, searchQuery]);

  const filterTabs: { key: 'all' | 'collect' | 'voucher' | 'gift'; label: string }[] = [
    { key: 'all', label: t('dealFilterAll') },
    { key: 'collect', label: t('dealFilterCollect') },
    { key: 'voucher', label: t('dealFilterVoucher') },
    { key: 'gift', label: t('dealFilterGift') },
  ];

  return (
    <View style={styles.screen}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <Header
        title={t('redeemDealsScreenTitle')}
        showBack={true}
        showSearch={false}
        showCart={false}
        transparent
        scrollY={scrollY}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: insets.top + 56 + 6, paddingBottom: Math.max(insets.bottom, 24) + 32 },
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
            tintColor="#9C7156"
            colors={['#9C7156']}
          />
        }
      >
        {/* ================= HÀNG TÌM KIẾM + HUY HIỆU ĐIỂM GỐM ================= */}
        <View style={styles.searchPointsRow}>
          <View style={styles.searchPill}>
            <Ionicons
              name="search"
              size={18}
              color={isDark ? '#B0B0B0' : '#6E665D'}
            />
            <TextInput
              style={styles.searchInput}
              placeholder={t('redeemDealsSearchPlaceholder')}
              placeholderTextColor={isDark ? 'rgba(245,245,245,0.55)' : 'rgba(43,41,40,0.52)'}
              value={searchQuery}
              onChangeText={setSearchQuery}
              returnKeyType="search"
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity
                onPress={() => setSearchQuery('')}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close-circle" size={17} color={Colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>

          <ScalePressable
            style={styles.pointsBalancePill}
            activeScale={0.95}
            onPress={() => router.push('/points-history')}
          >
            <Text style={styles.pointsBalanceText} numberOfLines={1}>
              {points.toLocaleString('vi-VN')}
            </Text>
            <CeramicCoinBadge size={20} special />
          </ScalePressable>
        </View>

        {/* ================= HÀNG LỌC DANH MỤC DẠNG VIÊN THUỐC ================= */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterChipsRow}
        >
          {filterTabs.map((tab) => {
            const active = dealFilter === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.filterChip, active && styles.filterChipActive]}
                activeOpacity={0.8}
                onPress={() => setDealFilter(tab.key)}
              >
                <Text
                  style={[styles.filterChipText, active && styles.filterChipTextActive]}
                  numberOfLines={1}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* ================= LƯỚI 2 CỘT TẤT CẢ ƯU ĐÃI HỆ THỐNG ================= */}
        {loading && dealsCatalog.length === 0 ? (
          <View style={styles.centerStateBox}>
            <ActivityIndicator size="small" color="#9C7156" />
          </View>
        ) : filteredDeals.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="gift-outline" size={32} color={isDark ? '#E8CCB2' : '#9C7156'} />
            </View>
            <Text style={styles.emptyTitle}>
              {searchQuery.trim() ? t('dealNoMatchingSearch') : t('comingSoonTitle')}
            </Text>
            <Text style={styles.emptyDesc}>{t('dealsComingSoonDesc')}</Text>
          </View>
        ) : (
          <View style={styles.gridWrap}>
            {filteredDeals.map((deal) => {
              const isBusy = processingDealId === deal.id;
              const isCollect = deal.claimMode === 'collect_free';
              const isGift = deal.rewardKind === 'ceramic_gift';
              const hero = getDealHeroBadge(deal);

              const footerNote = deal.isClaimed
                ? isCollect
                  ? 'Đã thu thập ✓'
                  : 'Đã đổi ✓'
                : deal.isOutOfStock
                ? 'Hết lượt'
                : deal.minOrder && deal.minOrder > 0
                ? `Đơn từ ${formatCurrency(deal.minOrder)}`
                : deal.claimedCount > 0
                ? t('dealClaimedCount', { count: deal.claimedCount })
                : 'Áp dụng mọi đơn';

              return (
                <ScalePressable
                  key={deal.id}
                  style={styles.gridItemTouch}
                  activeScale={0.97}
                  disabled={isBusy || deal.isOutOfStock}
                  onPress={() => handlePressDeal(deal)}
                >
                  <View style={[styles.dealGridCard, deal.isOutOfStock && styles.dealGridCardMuted]}>
                    {/* Ảnh hoặc thẻ E-voucher men gốm phía trên */}
                    <View style={styles.cardMediaBox}>
                      {deal.rewardImageUrl ? (
                        <Image
                          source={{ uri: deal.rewardImageUrl }}
                          style={styles.cardMediaImg}
                          contentFit="cover"
                        />
                      ) : (
                        <LinearGradient
                          colors={hero.colors}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 1 }}
                          style={styles.cardMediaFallback}
                        >
                          <View style={styles.cardMediaWatermark}>
                            <CeramicPointIcon size={46} color="rgba(255,255,255,0.12)" />
                          </View>
                          <View style={styles.cardMediaTopPill}>
                            <Ionicons name={hero.icon} size={11} color="#FFF8EE" />
                            <Text style={styles.cardMediaTopPillText} numberOfLines={1}>
                              {hero.sub}
                            </Text>
                          </View>
                          <Text
                            style={styles.cardMediaHeadline}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.75}
                          >
                            {hero.headline}
                          </Text>
                        </LinearGradient>
                      )}

                      {isBusy && (
                        <View style={styles.cardBusyOverlay}>
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        </View>
                      )}
                    </View>

                    {/* Nhãn thương hiệu / loại ưu đãi */}
                    <View style={styles.cardBrandRow}>
                      <CeramicPointIcon size={12} color={isDark ? '#E8CCB2' : '#9C7156'} />
                      <Text style={styles.cardBrandText} numberOfLines={1}>
                        {isCollect
                          ? t('dealFilterCollect')
                          : isGift
                          ? t('dealFilterGift')
                          : 'Tiệm Nhà Gốm'}
                      </Text>
                    </View>

                    {/* Tên ưu đãi */}
                    <Text style={styles.cardTitle} numberOfLines={2}>
                      {deal.name}
                    </Text>

                    {/* Giá điểm Xu Gốm hoặc Miễn phí */}
                    <View style={styles.cardPriceRow}>
                      {isCollect ? (
                        <Text style={styles.cardPriceText} numberOfLines={1}>
                          {t('dealFreeLabel')}
                        </Text>
                      ) : (
                        <>
                          <Text style={styles.cardPriceText} numberOfLines={1}>
                            {deal.pointsCost.toLocaleString('vi-VN')}
                          </Text>
                          <CeramicCoinBadge size={17} special={isGift} />
                        </>
                      )}
                    </View>

                    {/* Chân thẻ điều kiện / số lượt đổi */}
                    <View style={styles.cardFooterDivider} />
                    <Text
                      style={[
                        styles.cardFooterText,
                        deal.isClaimed && styles.cardFooterTextDone,
                      ]}
                      numberOfLines={1}
                    >
                      {footerNote}
                    </Text>
                  </View>
                </ScalePressable>
              );
            })}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const getStyles = (Colors: any, isDark: boolean) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: Colors.background,
    },
    scrollContent: {
      paddingHorizontal: 16,
    },

    // Hàng tìm kiếm + Điểm Gốm
    searchPointsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginBottom: 14,
    },
    searchPill: {
      flex: 1,
      height: 44,
      borderRadius: 22,
      backgroundColor: isDark ? '#181818' : '#FFFFFF',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8E1D8',
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      gap: 8,
    },
    searchInput: {
      flex: 1,
      fontSize: 13.5,
      fontWeight: '500',
      color: Colors.textPrimary,
      paddingVertical: 0,
    },
    pointsBalancePill: {
      height: 44,
      borderRadius: 22,
      paddingHorizontal: 13,
      backgroundColor: isDark ? '#181818' : '#FFFFFF',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8E1D8',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexShrink: 0,
    },
    pointsBalanceText: {
      fontSize: 14.5,
      fontWeight: '800',
      color: isDark ? '#E8CCB2' : '#9C7156',
    },

    // Hàng chip lọc danh mục
    filterChipsRow: {
      gap: 8,
      paddingBottom: 16,
    },
    filterChip: {
      height: 36,
      paddingHorizontal: 15,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? '#181818' : '#FFFFFF',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8E1D8',
    },
    filterChipActive: {
      backgroundColor: '#9C7156',
      borderColor: '#9C7156',
    },
    filterChipText: {
      fontSize: 13,
      fontWeight: '600',
      color: Colors.textSecondary,
    },
    filterChipTextActive: {
      color: '#FFFFFF',
      fontWeight: '700',
    },

    // Trạng thái loading / rỗng
    centerStateBox: {
      paddingVertical: 56,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyCard: {
      backgroundColor: isDark ? '#121212' : '#FFFFFF',
      borderRadius: 20,
      paddingVertical: 36,
      paddingHorizontal: 20,
      alignItems: 'center',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#EFEAE3',
    },
    emptyIconCircle: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: isDark ? '#2B221A' : '#F6ECE2',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 14,
    },
    emptyTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: Colors.textPrimary,
      marginBottom: 6,
      textAlign: 'center',
    },
    emptyDesc: {
      fontSize: 13,
      color: Colors.textMuted,
      textAlign: 'center',
      lineHeight: 19,
    },

    // Lưới 2 cột
    gridWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      rowGap: 12,
    },
    gridItemTouch: {
      width: '48.3%',
    },
    dealGridCard: {
      width: '100%',
      borderRadius: 18,
      padding: 10,
      backgroundColor: isDark ? '#121212' : '#FFFFFF',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#EFEAE3',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0 : 0.05,
      shadowRadius: 8,
      elevation: isDark ? 0 : 2,
    },
    dealGridCardMuted: {
      opacity: 0.62,
    },
    cardMediaBox: {
      width: '100%',
      height: 104,
      borderRadius: 13,
      overflow: 'hidden',
      backgroundColor: isDark ? '#1E1E1E' : '#F6F4EC',
      marginBottom: 9,
      position: 'relative',
    },
    cardMediaImg: {
      width: '100%',
      height: '100%',
    },
    cardMediaFallback: {
      flex: 1,
      padding: 10,
      justifyContent: 'space-between',
    },
    cardMediaWatermark: {
      position: 'absolute',
      right: -6,
      bottom: -8,
    },
    cardMediaTopPill: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: 'rgba(255, 255, 255, 0.18)',
    },
    cardMediaTopPillText: {
      fontSize: 10,
      fontWeight: '700',
      color: '#FFF8EE',
    },
    cardMediaHeadline: {
      fontSize: 22,
      fontWeight: '800',
      color: '#FFFFFF',
      letterSpacing: -0.3,
    },
    cardBusyOverlay: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0,0,0,0.38)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    cardBrandRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginBottom: 4,
    },
    cardBrandText: {
      fontSize: 11,
      fontWeight: '600',
      color: Colors.textMuted,
      flex: 1,
    },
    cardTitle: {
      fontSize: 13.5,
      fontWeight: '700',
      color: Colors.textPrimary,
      lineHeight: 18,
      minHeight: 36,
      marginBottom: 6,
    },
    cardPriceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginBottom: 8,
    },
    cardPriceText: {
      fontSize: 16,
      fontWeight: '800',
      color: isDark ? '#E8CCB2' : '#9C7156',
    },
    cardFooterDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: isDark ? '#262626' : '#EFEAE3',
      marginBottom: 7,
    },
    cardFooterText: {
      fontSize: 11.5,
      fontWeight: '600',
      color: Colors.textSecondary,
    },
    cardFooterTextDone: {
      color: isDark ? '#E8CCB2' : '#9C7156',
      fontWeight: '700',
    },
  });
