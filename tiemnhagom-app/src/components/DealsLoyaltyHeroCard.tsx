// src/components/DealsLoyaltyHeroCard.tsx
import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { GlazeFluidCard } from './GlazeFluidCard';
import { ScalePressable } from './ScalePressable';
import { CeramicCoinBadge } from './DailyCheckInCard';

const GIFT_BOX_3D_IMAGE = require('../../assets/images/loyalty_gift_box_3d.png');
const GIFT_GLOW_IMAGE = require('../../assets/images/loyalty_glow_burst.png');

export interface DealsLoyaltyHeroCardProps {
  points: number;
  tierName: string;
  tierDiscount: number;
  gradientColors: [string, string, ...string[]];
  couponsCount: number;
  onPressRedeem: () => void;
  onPressGiftVault: () => void;
  onPressQr: () => void;
  onPressHistory: () => void;
  onPressIntro: () => void;
  onPressTier?: () => void;
  Colors: any;
  isDark: boolean;
  t: (key: string, params?: Record<string, string | number>) => string;
}

export const DealsLoyaltyHeroCard: React.FC<DealsLoyaltyHeroCardProps> = ({
  points,
  tierName,
  tierDiscount,
  gradientColors,
  couponsCount,
  onPressRedeem,
  onPressGiftVault,
  onPressQr,
  onPressHistory,
  onPressIntro,
  onPressTier,
  Colors,
  isDark,
  t,
}) => {
  const styles = React.useMemo(
    () => getStyles(Colors, isDark, gradientColors[0]),
    [Colors, isDark, gradientColors]
  );

  const tierPillLabel =
    tierDiscount > 0
      ? t('dealsTierPillDiscount', { tier: tierName, discount: tierDiscount })
      : t('dealsTierPillMember', { tier: tierName });

  return (
    <View style={styles.outerWrap}>
      <View style={styles.cardShell}>
        {/* Lớp nền cắt bo góc 22px: Đúng màu & hiệu ứng ánh men của hạng gốm hiện tại (đồng bộ thẻ Profile) */}
        <View style={styles.cardBgClip} pointerEvents="none">
          <GlazeFluidCard
            gradientColors={gradientColors}
            borderRadius={22}
            style={StyleSheet.absoluteFill}
          />
          <Image
            source={GIFT_GLOW_IMAGE}
            style={styles.heroGlowImage}
            contentFit="contain"
            transition={0}
          />
        </View>

        {/* Ảnh 3D hộp quà bề mặt lì (matte) tràn nhẹ lên trên viền thẻ */}
        <Image
          source={GIFT_BOX_3D_IMAGE}
          style={styles.heroGiftBoxImage}
          contentFit="contain"
          transition={0}
          pointerEvents="none"
        />

        {/* ================= HÀNG TRÊN: SỐ ĐIỂM GỐM & VIÊN THUỐC HẠNG HỘI VIÊN ================= */}
        <View style={styles.topRow}>
          <View style={styles.pointsCol}>
            <View style={styles.pointsNumberRow}>
              <Text
                style={styles.pointsBigNumber}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
              >
                {points.toLocaleString('vi-VN')}
              </Text>
              <CeramicCoinBadge size={24} special />
            </View>

            <TouchableOpacity
              style={styles.tierPill}
              activeOpacity={0.82}
              onPress={onPressTier || onPressIntro}
            >
              <Text style={styles.tierPillText} numberOfLines={1}>
                {tierPillLabel}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* ================= KHỐI TRẮNG NỔI BÊN TRONG: 4 PHÍM TẮT TIỆN ÍCH ================= */}
        <View style={styles.quickActionsBox}>
          {/* 1. Đổi quà */}
          <ScalePressable
            style={styles.quickActionCol}
            activeScale={0.94}
            onPress={onPressRedeem}
          >
            <View style={[styles.quickIconCircle, { backgroundColor: isDark ? '#33281D' : '#F6E8D8' }]}>
              <Ionicons
                name="gift"
                size={20}
                color={isDark ? '#E8CCB2' : '#9C7156'}
              />
            </View>
            <Text style={styles.quickActionLabel} numberOfLines={2}>
              {t('dealsShortcutRedeem')}
            </Text>
          </ScalePressable>

          {/* 2. Kho quà (kèm số lượng voucher hiện có) */}
          <ScalePressable
            style={styles.quickActionCol}
            activeScale={0.94}
            onPress={onPressGiftVault}
          >
            <View style={[styles.quickIconCircle, { backgroundColor: isDark ? '#352B1E' : '#F7E7C8' }]}>
              <Ionicons
                name="ticket"
                size={20}
                color={isDark ? '#F0D095' : '#9E6A1C'}
              />
              {couponsCount > 0 && (
                <View style={styles.quickCountBadge}>
                  <Text style={styles.quickCountBadgeText}>
                    {couponsCount > 99 ? '99+' : couponsCount}
                  </Text>
                </View>
              )}
            </View>
            <Text style={styles.quickActionLabel} numberOfLines={2}>
              {t('giftVault')}
            </Text>
          </ScalePressable>

          {/* 3. Thẻ QR */}
          <ScalePressable
            style={styles.quickActionCol}
            activeScale={0.94}
            onPress={onPressQr}
          >
            <View style={[styles.quickIconCircle, { backgroundColor: isDark ? '#382522' : '#F6DDD7' }]}>
              <Ionicons
                name="qr-code"
                size={20}
                color={isDark ? '#EEA898' : '#B55736'}
              />
            </View>
            <Text style={styles.quickActionLabel} numberOfLines={2}>
              {t('dealsShortcutQr')}
            </Text>
          </ScalePressable>

          {/* 4. Lịch sử điểm */}
          <ScalePressable
            style={styles.quickActionCol}
            activeScale={0.94}
            onPress={onPressHistory}
          >
            <View style={[styles.quickIconCircle, { backgroundColor: isDark ? '#2D2A27' : '#EFEAE3' }]}>
              <Ionicons
                name="receipt"
                size={19}
                color={isDark ? '#E8CCB2' : '#7C5332'}
              />
            </View>
            <Text style={styles.quickActionLabel} numberOfLines={2}>
              {t('dealsShortcutPointsHistory')}
            </Text>
          </ScalePressable>
        </View>

        {/* ================= CHÂN THẺ: GIỚI THIỆU ĐIỂM GỐM & ĐẶC QUYỀN -> ================= */}
        <TouchableOpacity
          style={styles.footerIntroRow}
          activeOpacity={0.8}
          onPress={onPressIntro}
        >
          <Text style={styles.footerIntroText} numberOfLines={1}>
            {t('dealsIntroLink')}
          </Text>
          <Ionicons name="arrow-forward" size={14} color="rgba(255, 255, 255, 0.92)" />
        </TouchableOpacity>
      </View>
    </View>
  );
};

const getStyles = (Colors: any, isDark: boolean, tierBaseColor: string) =>
  StyleSheet.create({
    outerWrap: {
      marginHorizontal: 16,
      marginTop: 18,
      marginBottom: 18,
      borderRadius: 22,
      overflow: 'visible',
    },
    cardShell: {
      borderRadius: 22,
      overflow: 'visible',
      paddingTop: 18,
      paddingHorizontal: 16,
      paddingBottom: 15,
      position: 'relative',
    },
    cardBgClip: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      borderRadius: 22,
      overflow: 'hidden',
      backgroundColor: tierBaseColor || '#3E2718',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.18)',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: isDark ? 0 : 0.15,
      shadowRadius: 10,
      elevation: isDark ? 0 : 4,
    },
    heroGlowImage: {
      position: 'absolute',
      right: -46,
      top: -62,
      width: 264,
      height: 264,
      opacity: 0.78,
    },
    heroGiftBoxImage: {
      position: 'absolute',
      right: -4,
      top: -32,
      width: 158,
      height: 160,
      zIndex: 2,
    },

    // Hàng trên
    topRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      minHeight: 86,
      marginBottom: 14,
      zIndex: 3,
    },
    pointsCol: {
      flex: 1,
      minWidth: 0,
      paddingTop: 2,
      paddingRight: 136,
    },
    pointsNumberRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      marginBottom: 10,
    },
    pointsBigNumber: {
      fontSize: 36,
      fontWeight: '800',
      color: '#FFFFFF',
      letterSpacing: -0.8,
      lineHeight: 40,
      flexShrink: 1,
    },
    tierPill: {
      alignSelf: 'flex-start',
      maxWidth: '100%',
      paddingHorizontal: 11,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: 'rgba(255, 255, 255, 0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.30)',
    },
    tierPillText: {
      fontSize: 11.5,
      fontWeight: '600',
      color: 'rgba(255, 255, 255, 0.95)',
    },

    // Khối trắng nổi 4 phím tắt
    quickActionsBox: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      backgroundColor: isDark ? '#181818' : '#FFFFFF',
      borderRadius: 18,
      paddingVertical: 14,
      paddingHorizontal: 8,
      marginBottom: 13,
      zIndex: 4,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0 : 0.08,
      shadowRadius: 6,
      elevation: isDark ? 0 : 2,
    },
    quickActionCol: {
      flex: 1,
      alignItems: 'center',
      paddingHorizontal: 3,
    },
    quickIconCircle: {
      width: 42,
      height: 42,
      borderRadius: 21,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 7,
      position: 'relative',
    },
    quickCountBadge: {
      position: 'absolute',
      top: -3,
      right: -5,
      minWidth: 18,
      height: 18,
      borderRadius: 9,
      paddingHorizontal: 4,
      backgroundColor: '#9C7156',
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1.5,
      borderColor: isDark ? '#181818' : '#FFFFFF',
    },
    quickCountBadgeText: {
      fontSize: 9.5,
      fontWeight: '800',
      color: '#FFFFFF',
    },
    quickActionLabel: {
      fontSize: 11.5,
      fontWeight: '600',
      color: Colors.textPrimary,
      textAlign: 'center',
      lineHeight: 15,
    },

    // Dòng giới thiệu chân thẻ
    footerIntroRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 2,
      zIndex: 4,
    },
    footerIntroText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: 'rgba(255, 255, 255, 0.94)',
    },
  });
