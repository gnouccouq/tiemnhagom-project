// src/components/HotDealsShowcase.tsx
import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { ScalePressable } from './ScalePressable';
import { CeramicPointIcon } from './CeramicPointIcon';
import { CeramicCoinBadge } from './DailyCheckInCard';
import { DealCatalogItem } from '../services/rewardService';
import { formatCurrency } from '../utils/format';

const DEAL_HOT_FLAME_IMAGE = require('../../assets/images/deal_hot_flame_3d.png');

export interface HotDealsShowcaseProps {
  deals: DealCatalogItem[];
  loading: boolean;
  processingDealId: string | null;
  onPressSeeAll: () => void;
  onPressDeal: (deal: DealCatalogItem) => void;
  Colors: any;
  isDark: boolean;
  t: (key: string, params?: Record<string, string | number>) => string;
}

function getHotDealBanner(deal: DealCatalogItem): {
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

export const HotDealsShowcase: React.FC<HotDealsShowcaseProps> = ({
  deals,
  loading,
  processingDealId,
  onPressSeeAll,
  onPressDeal,
  Colors,
  isDark,
  t,
}) => {
  const styles = useMemo(() => getStyles(Colors, isDark), [Colors, isDark]);

  // Ưu tiên deal còn lượt & được đổi nhiều nhất lên đầu (tối đa 8 deal hot)
  const hotDeals = useMemo(() => {
    return [...deals]
      .sort((a, b) => {
        if (a.isOutOfStock !== b.isOutOfStock) return a.isOutOfStock ? 1 : -1;
        return (b.claimedCount || 0) - (a.claimedCount || 0);
      })
      .slice(0, 8);
  }, [deals]);

  return (
    <View style={styles.outerWrap}>
      {/* Icon ngọn lửa đất sét lì nổi tràn góc trên bên trái khung */}
      <Image
        source={DEAL_HOT_FLAME_IMAGE}
        style={styles.protrudingFlame}
        contentFit="contain"
        transition={0}
        pointerEvents="none"
      />

      <View style={styles.container}>
        {/* Lớp nền gradient nâu đất nung ấm đặc trưng của Deal Hot */}
        <View style={styles.containerBgClip} pointerEvents="none">
          <LinearGradient
            colors={
              isDark
                ? ['#6E3F27', '#522E1C', '#3B2013']
                : ['#C4683B', '#A6522C', '#8A3F20']
            }
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        </View>

        {/* Header: DEAL HOT !!! + Mũi tên > xem tất cả */}
        <TouchableOpacity
          style={styles.headerRow}
          activeOpacity={0.82}
          onPress={onPressSeeAll}
        >
          <Text style={styles.headerTitle} numberOfLines={1}>
            {t('hotDealsTitle')}
          </Text>
          <Ionicons name="chevron-forward" size={22} color="#FFFFFF" />
        </TouchableOpacity>

        {/* Nội dung: Dải thẻ trắng bo lớn cuộn ngang */}
        {loading && hotDeals.length === 0 ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="small" color="#FFFFFF" />
          </View>
        ) : hotDeals.length === 0 ? (
          <TouchableOpacity
            style={styles.emptyBanner}
            activeOpacity={0.85}
            onPress={onPressSeeAll}
          >
            <Ionicons name="gift-outline" size={24} color="#FCE098" />
            <Text style={styles.emptyBannerText} numberOfLines={2}>
              {t('comingSoonTitle')}
            </Text>
          </TouchableOpacity>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.cardsScrollContent}
          >
            {hotDeals.map((deal) => {
              const isBusy = processingDealId === deal.id;
              const isCollect = deal.claimMode === 'collect_free';
              const isGift = deal.rewardKind === 'ceramic_gift';
              const banner = getHotDealBanner(deal);

              const footerNote = deal.isClaimed
                ? isCollect
                  ? 'Đã thu thập ✓'
                  : 'Đã đổi ✓'
                : deal.isOutOfStock
                ? 'Hết lượt'
                : deal.claimedCount > 0
                ? t('dealClaimedCount', { count: deal.claimedCount })
                : deal.minOrder && deal.minOrder > 0
                ? `Đơn từ ${formatCurrency(deal.minOrder)}`
                : 'Áp dụng mọi đơn';

              return (
                <ScalePressable
                  key={deal.id}
                  style={styles.cardTouch}
                  activeScale={0.97}
                  disabled={isBusy || deal.isOutOfStock}
                  onPress={() => onPressDeal(deal)}
                >
                  <View style={[styles.dealCard, deal.isOutOfStock && styles.dealCardMuted]}>
                    {/* Khu vực hình ảnh / thẻ ưu đãi phía trên */}
                    <View style={styles.mediaBox}>
                      {deal.rewardImageUrl ? (
                        <Image
                          source={{ uri: deal.rewardImageUrl }}
                          style={styles.mediaImg}
                          contentFit="cover"
                        />
                      ) : (
                        <LinearGradient
                          colors={banner.colors}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 1 }}
                          style={styles.mediaFallback}
                        >
                          <View style={styles.mediaWatermark}>
                            <CeramicPointIcon size={48} color="rgba(255,255,255,0.12)" />
                          </View>
                          <View style={styles.mediaTagPill}>
                            <Ionicons name={banner.icon} size={11} color="#FFF8EE" />
                            <Text style={styles.mediaTagText} numberOfLines={1}>
                              {banner.sub}
                            </Text>
                          </View>
                          <Text
                            style={styles.mediaHeadline}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.75}
                          >
                            {banner.headline}
                          </Text>
                        </LinearGradient>
                      )}

                      {isBusy && (
                        <View style={styles.busyOverlay}>
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        </View>
                      )}
                    </View>

                    {/* Phần thông tin dưới */}
                    <View style={styles.cardBody}>
                      <View style={styles.brandRow}>
                        <CeramicPointIcon size={13} color={isDark ? '#E8CCB2' : '#9C7156'} />
                        <Text style={styles.brandText} numberOfLines={1}>
                          {isCollect
                            ? t('dealFilterCollect')
                            : isGift
                            ? t('dealFilterGift')
                            : 'Tiệm Nhà Gốm'}
                        </Text>
                      </View>

                      <Text style={styles.cardTitle} numberOfLines={2}>
                        {deal.name}
                      </Text>

                      <View style={styles.priceRow}>
                        {isCollect ? (
                          <Text style={styles.priceText} numberOfLines={1}>
                            {t('dealFreeLabel')}
                          </Text>
                        ) : (
                          <>
                            <Text style={styles.priceText} numberOfLines={1}>
                              {deal.pointsCost.toLocaleString('vi-VN')}
                            </Text>
                            <CeramicCoinBadge size={20} special={isGift} />
                          </>
                        )}
                      </View>

                      <View style={styles.footerDivider} />
                      <Text
                        style={[
                          styles.footerText,
                          deal.isClaimed && styles.footerTextDone,
                        ]}
                        numberOfLines={1}
                      >
                        {footerNote}
                      </Text>
                    </View>
                  </View>
                </ScalePressable>
              );
            })}
          </ScrollView>
        )}
      </View>
    </View>
  );
};

const getStyles = (Colors: any, isDark: boolean) =>
  StyleSheet.create({
    outerWrap: {
      marginHorizontal: 16,
      marginTop: 12,
      marginBottom: 24,
      position: 'relative',
      overflow: 'visible',
    },
    protrudingFlame: {
      position: 'absolute',
      left: 4,
      top: -18,
      width: 54,
      height: 66,
      zIndex: 10,
    },
    container: {
      borderRadius: 24,
      overflow: 'visible',
      paddingTop: 14,
      paddingBottom: 14,
      position: 'relative',
    },
    containerBgClip: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      borderRadius: 24,
      overflow: 'hidden',
      backgroundColor: isDark ? '#522E1C' : '#A6522C',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: isDark ? 0 : 0.14,
      shadowRadius: 10,
      elevation: isDark ? 0 : 4,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingLeft: 66,
      paddingRight: 16,
      marginBottom: 13,
    },
    headerTitle: {
      fontSize: 19,
      fontWeight: '800',
      color: '#FFFFFF',
      letterSpacing: 0.4,
      textShadowColor: 'rgba(60, 24, 8, 0.32)',
      textShadowOffset: { width: 0, height: 1.5 },
      textShadowRadius: 3,
    },
    loadingWrap: {
      height: 190,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyBanner: {
      marginHorizontal: 14,
      paddingVertical: 22,
      paddingHorizontal: 16,
      borderRadius: 18,
      backgroundColor: 'rgba(255, 255, 255, 0.12)',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    emptyBannerText: {
      fontSize: 13.5,
      fontWeight: '600',
      color: '#FFFFFF',
      textAlign: 'center',
    },
    cardsScrollContent: {
      paddingHorizontal: 12,
      gap: 10,
    },
    cardTouch: {
      width: 190,
    },
    dealCard: {
      width: '100%',
      borderRadius: 20,
      overflow: 'hidden',
      backgroundColor: isDark ? '#181818' : '#FFFFFF',
    },
    dealCardMuted: {
      opacity: 0.65,
    },
    mediaBox: {
      width: '100%',
      height: 112,
      backgroundColor: isDark ? '#24201D' : '#F6F4EC',
      position: 'relative',
    },
    mediaImg: {
      width: '100%',
      height: '100%',
    },
    mediaFallback: {
      flex: 1,
      padding: 12,
      justifyContent: 'space-between',
    },
    mediaWatermark: {
      position: 'absolute',
      right: -6,
      bottom: -8,
    },
    mediaTagPill: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: 'rgba(255, 255, 255, 0.18)',
    },
    mediaTagText: {
      fontSize: 10.5,
      fontWeight: '700',
      color: '#FFF8EE',
    },
    mediaHeadline: {
      fontSize: 22,
      fontWeight: '800',
      color: '#FFFFFF',
      letterSpacing: -0.3,
    },
    busyOverlay: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0,0,0,0.38)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    cardBody: {
      paddingHorizontal: 13,
      paddingTop: 10,
      paddingBottom: 13,
    },
    brandRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginBottom: 5,
    },
    brandText: {
      fontSize: 12,
      fontWeight: '600',
      color: Colors.textMuted,
      flex: 1,
    },
    cardTitle: {
      fontSize: 14.5,
      fontWeight: '700',
      color: Colors.textPrimary,
      lineHeight: 19.5,
      minHeight: 39,
      marginBottom: 8,
    },
    priceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 10,
    },
    priceText: {
      fontSize: 19,
      fontWeight: '800',
      color: isDark ? '#E8CCB2' : '#9C7156',
      letterSpacing: -0.3,
    },
    footerDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: isDark ? '#2A2A2A' : '#ECE6DE',
      marginBottom: 8,
    },
    footerText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: Colors.textSecondary,
    },
    footerTextDone: {
      color: isDark ? '#E8CCB2' : '#9C7156',
      fontWeight: '700',
    },
  });
