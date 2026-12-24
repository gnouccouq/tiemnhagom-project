// src/components/DailyCheckInCard.tsx
import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  Pressable,
} from 'react-native';
import Svg, {
  Defs,
  LinearGradient as SvgLinearGradient,
  Stop,
  Rect,
  Path,
  Circle,
  G,
} from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { CeramicPointIcon } from './CeramicPointIcon';
import { ScalePressable } from './ScalePressable';
import { CheckInUiState } from '../services/rewardService';

export interface DailyCheckInCardProps {
  checkInState: CheckInUiState;
  checkingIn: boolean;
  onCheckIn: () => void;
  Colors: any;
  isDark: boolean;
  t: (key: string, params?: Record<string, string | number>) => string;
}

/** Ngôi sao 4 cánh trang trí lì dịu */
const SparkleStar: React.FC<{ size?: number; color?: string }> = ({
  size = 13,
  color = '#D9A14A',
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path
      d="M12 1.5L14.4 9.6L22.5 12L14.4 14.4L12 22.5L9.6 14.4L1.5 12L9.6 9.6L12 1.5Z"
      fill={color}
    />
  </Svg>
);

/** Đồng xu Điểm Gốm (Xu Gốm) bề mặt lì mịn (matte), không bóng loá */
export const CeramicCoinBadge: React.FC<{ size?: number; muted?: boolean; special?: boolean }> = ({
  size = 24,
  muted = false,
  special = false,
}) => {
  const iconSize = Math.round(size * 0.56);
  const rimStops = muted
    ? ['#EADAC0', '#D7BC8D', '#C09F6B']
    : special
    ? ['#EBC26C', '#D6993A', '#B57724']
    : ['#E8C374', '#D49A42', '#B57C2E'];
  const faceStops = muted
    ? ['#F1E3C9', '#DFC495']
    : special
    ? ['#E8BA5D', '#C98A2E']
    : ['#E5BC68', '#CA8F38'];
  const gradId = muted ? 'muted' : special ? 'special' : 'normal';

  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 28 28" style={StyleSheet.absoluteFill}>
        <Defs>
          <SvgLinearGradient id={`coinRim_${gradId}`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={rimStops[0]} />
            <Stop offset="0.55" stopColor={rimStops[1]} />
            <Stop offset="1" stopColor={rimStops[2]} />
          </SvgLinearGradient>
          <SvgLinearGradient id={`coinFace_${gradId}`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={faceStops[0]} />
            <Stop offset="1" stopColor={faceStops[1]} />
          </SvgLinearGradient>
        </Defs>
        <Circle cx="14" cy="14" r="13.2" fill={`url(#coinRim_${gradId})`} />
        <Circle cx="14" cy="14" r="10.4" fill={`url(#coinFace_${gradId})`} />
      </Svg>
      <CeramicPointIcon
        size={iconSize}
        color={muted ? '#FFF8EB' : '#FFFBF2'}
      />
    </View>
  );
};

export const DailyCheckInCard: React.FC<DailyCheckInCardProps> = ({
  checkInState,
  checkingIn,
  onCheckIn,
  Colors,
  isDark,
  t,
}) => {
  const styles = React.useMemo(() => getStyles(Colors, isDark), [Colors, isDark]);

  return (
    <View style={styles.card}>
      {/* Nền ánh men ấm rất dịu ở phần đầu thẻ */}
      <LinearGradient
        colors={
          isDark
            ? ['rgba(156, 113, 86, 0.12)', 'rgba(156, 113, 86, 0.02)', 'rgba(18, 18, 18, 0)']
            : ['rgba(244, 228, 206, 0.30)', 'rgba(250, 247, 242, 0.12)', 'rgba(255, 255, 255, 0)']
        }
        locations={[0, 0.55, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.9, y: 0.9 }}
        style={styles.cardAmbientBg}
        pointerEvents="none"
      />

      {/* ================= PHẦN HERO: LỊCH 3D LÌ MỊN + XU GỐM + TIÊU ĐỀ ================= */}
      <View style={styles.heroRow}>
        {/* Bên trái: Cuốn lịch 3D bề mặt lì (không vệt bóng loá) + 3 đồng Xu Gốm + vệt gió dịu */}
        <View style={styles.heroIllustrationWrap} pointerEvents="none">
          <View style={styles.calendarGroundShadow} />

          {/* Vệt xé gió vuốt nhọn mềm, sắc lì dịu mắt */}
          <View style={styles.speedRaysWrap}>
            <Svg width={66} height={74} viewBox="0 0 66 74">
              <Defs>
                <SvgLinearGradient id="swooshTop" x1="0" y1="0.8" x2="1" y2="0.2">
                  <Stop offset="0" stopColor="#D6A254" stopOpacity="0" />
                  <Stop offset="0.4" stopColor="#DFB268" stopOpacity="0.32" />
                  <Stop offset="0.88" stopColor="#CE9540" stopOpacity="0.62" />
                  <Stop offset="1" stopColor="#E6C27D" stopOpacity="0.15" />
                </SvgLinearGradient>
                <SvgLinearGradient id="swooshMid" x1="0" y1="0.5" x2="1" y2="0.5">
                  <Stop offset="0" stopColor="#C99242" stopOpacity="0" />
                  <Stop offset="0.35" stopColor="#DBAE64" stopOpacity="0.30" />
                  <Stop offset="0.85" stopColor="#C88E3C" stopOpacity="0.65" />
                  <Stop offset="1" stopColor="#E6C27D" stopOpacity="0.15" />
                </SvgLinearGradient>
                <SvgLinearGradient id="swooshBot" x1="0" y1="0.2" x2="1" y2="0.8">
                  <Stop offset="0" stopColor="#D6A254" stopOpacity="0" />
                  <Stop offset="0.4" stopColor="#DFB268" stopOpacity="0.30" />
                  <Stop offset="0.88" stopColor="#C88E3C" stopOpacity="0.60" />
                  <Stop offset="1" stopColor="#E6C27D" stopOpacity="0.12" />
                </SvgLinearGradient>
              </Defs>

              <Path
                d="M2 27 C17 20, 32 14, 49 7 C50 9.5, 50.5 11.5, 48.5 13 C32 17, 17 22, 2 27 Z"
                fill="url(#swooshTop)"
              />
              <Path
                d="M12 16 C23 11, 34 7, 45 4 C35 8.5, 24 12.5, 12 16 Z"
                fill="url(#swooshTop)"
                opacity={0.55}
              />

              <Path
                d="M0 40 C18 37, 36 35, 54 34 C54.5 36.5, 54.5 39, 53 40.5 C36 39, 18 39.5, 0 40 Z"
                fill="url(#swooshMid)"
              />
              <Path
                d="M14 45 C26 44, 38 43.5, 49 44 C38 45.2, 26 45.5, 14 45 Z"
                fill="url(#swooshMid)"
                opacity={0.5}
              />

              <Path
                d="M3 50 C17 53, 30 57, 45 62 C44 64.5, 42.5 66, 40.5 66.5 C28 60, 16 54.5, 3 50 Z"
                fill="url(#swooshBot)"
              />
              <Path
                d="M14 59 C23 62.5, 31 66, 39 70 C30.5 67.5, 22 63.5, 14 59 Z"
                fill="url(#swooshBot)"
                opacity={0.5}
              />

              <Circle cx="34" cy="18" r="1.3" fill="#DDB065" opacity={0.65} />
              <Circle cx="24" cy="34" r="1.0" fill="#D29D4C" opacity={0.55} />
              <Circle cx="30" cy="54" r="1.2" fill="#DDB065" opacity={0.6} />
            </Svg>
          </View>

          {/* Khối lịch 3D bề mặt lì (matte) */}
          <View style={styles.calendarSvgWrap}>
            <Svg width={78} height={82} viewBox="0 0 84 88">
              <Defs>
                <SvgLinearGradient id="calDepth" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor="#7C523A" />
                  <Stop offset="1" stopColor="#5D3C29" />
                </SvgLinearGradient>
                <SvgLinearGradient id="calHeader" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#A87454" />
                  <Stop offset="1" stopColor="#8E5E42" />
                </SvgLinearGradient>
                <SvgLinearGradient id="calPage" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={isDark ? '#2E2824' : '#FCF9F5'} />
                  <Stop offset="1" stopColor={isDark ? '#231E1B' : '#F3ECE2'} />
                </SvgLinearGradient>
                <SvgLinearGradient id="checkGrad" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#D89E4A" />
                  <Stop offset="1" stopColor="#A6673D" />
                </SvgLinearGradient>
              </Defs>

              {/* Cạnh dày 3D phía sau/trái của lịch */}
              <Rect x="5" y="14" width="66" height="68" rx="14" fill="url(#calDepth)" />

              {/* Mặt lịch chính lì mịn */}
              <Rect
                x="11"
                y="11"
                width="66"
                height="68"
                rx="14"
                fill="url(#calPage)"
                stroke={isDark ? '#3F352E' : '#E7DCD0'}
                strokeWidth="1"
              />

              {/* Thanh đầu lịch màu nâu đất nung lì */}
              <Path
                d="M11 25 C11 17.2 17.2 11 25 11 H63 C70.8 11 77 17.2 77 25 V29 H11 V25 Z"
                fill="url(#calHeader)"
              />

              {/* 2 móc gáy lò xo lì mịn (bỏ vệt bóng trắng) */}
              <Rect x="24" y="4" width="8" height="16" rx="4" fill={isDark ? '#D8BE9F' : '#EFE0CE'} />
              <Rect x="55" y="4" width="8" height="16" rx="4" fill={isDark ? '#D8BE9F' : '#EFE0CE'} />

              {/* Lưới các ô ngày tối giản trên trang lịch */}
              <G fill={isDark ? '#3C342F' : '#EAE2D7'}>
                <Rect x="19" y="36" width="13" height="10" rx="3.5" />
                <Rect x="37" y="36" width="13" height="10" rx="3.5" />
                <Rect x="55" y="36" width="13" height="10" rx="3.5" />

                <Rect x="19" y="50" width="13" height="10" rx="3.5" />
                <Rect x="37" y="50" width="13" height="10" rx="3.5" />
                <Rect x="55" y="50" width="13" height="10" rx="3.5" />

                <Rect x="19" y="64" width="13" height="9" rx="3.5" />
                <Rect x="37" y="64" width="13" height="9" rx="3.5" />
                <Rect x="55" y="64" width="13" height="9" rx="3.5" />
              </G>

              {/* Dấu tích lì mềm, đổ bóng rất nhẹ (bỏ hẳn vệt bóng trắng nhựa) */}
              <Path
                d="M29 51.5 L40.5 62.5 L61.5 39.5"
                stroke="#6E442B"
                strokeWidth="8.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
                opacity={0.2}
                transform="translate(0, 2)"
              />
              <Path
                d="M29 51.5 L40.5 62.5 L61.5 39.5"
                stroke="url(#checkGrad)"
                strokeWidth="8.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </Svg>
          </View>

          {/* 3 đồng Xu Gốm lì mịn bên phải lịch */}
          <View style={styles.floatingCoin1}>
            <CeramicCoinBadge size={23} />
          </View>
          <View style={styles.floatingCoin2}>
            <CeramicCoinBadge size={26} />
          </View>
          <View style={styles.floatingCoin3}>
            <CeramicCoinBadge size={20} />
          </View>

          {/* 3 ngôi sao nhỏ trang trí dịu */}
          <View style={styles.sparkleTop}>
            <SparkleStar size={12} color="#D9A14A" />
          </View>
          <View style={styles.sparkleMid}>
            <SparkleStar size={9} color="#BD845A" />
          </View>
          <View style={styles.sparkleBottom}>
            <SparkleStar size={10} color="#D9A14A" />
          </View>
        </View>

        {/* Bên phải: Tiêu đề nổi bật 2 dòng + Huy hiệu chuỗi ngày */}
        <View style={styles.heroTextCol}>
          <View style={styles.streakPillRow}>
            <View style={styles.streakPill}>
              <Ionicons
                name="flame"
                size={12}
                color={isDark ? '#E8CCB2' : '#B5653B'}
              />
              <Text style={styles.streakPillText} numberOfLines={1}>
                {t('checkInStreakCount', { days: checkInState.completedDays })}
              </Text>
            </View>
          </View>

          <Text
            style={styles.heroHeadlineAccent}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
          >
            {t('checkInHeroTitle')}
          </Text>
          <Text
            style={styles.heroHeadlineMain}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
          >
            {t('checkInHeroSubtitle')}
          </Text>
          <Text style={styles.heroSubHint} numberOfLines={1}>
            {checkInState.streakBroken
              ? t('checkInStreakBroken')
              : t('checkInStreakInfo')}
          </Text>
        </View>
      </View>

      {/* ================= HÀNG 7 NGÀY LIÊN TIẾP ================= */}
      <View style={styles.daysRow}>
        {[1, 2, 3, 4, 5, 6, 7].map((dayNum) => {
          const isDay7 = dayNum === 7;
          const rewardAmt = isDay7 ? 50 : 10;
          const isDone = dayNum <= checkInState.completedDays;
          const isTodayTarget = !checkInState.checkedInToday && dayNum === checkInState.nextDay;

          const cellBody = (
            <View
              style={[
                styles.dayCell,
                isDay7 && !isDone && styles.dayCellSpecial,
                isTodayTarget && styles.dayCellToday,
                isDone && styles.dayCellDone,
              ]}
            >
              <Text
                style={[
                  styles.dayRewardText,
                  isDay7 && !isDone && styles.dayRewardSpecial,
                  isTodayTarget && styles.dayRewardToday,
                  isDone && styles.dayRewardDone,
                ]}
                numberOfLines={1}
              >
                +{rewardAmt}
              </Text>

              <View style={styles.dayCoinSlot}>
                {isDone ? (
                  <View style={[styles.dayCoinCircle, styles.dayCoinCircleDone]}>
                    <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                  </View>
                ) : (
                  <CeramicCoinBadge
                    size={28}
                    special={isDay7}
                    muted={!isTodayTarget && !isDay7}
                  />
                )}
              </View>
            </View>
          );

          return (
            <View key={dayNum} style={styles.dayCol}>
              {isTodayTarget ? (
                <Pressable
                  onPress={onCheckIn}
                  disabled={checkingIn}
                  style={{ width: '100%' }}
                >
                  {cellBody}
                </Pressable>
              ) : (
                cellBody
              )}
              <Text
                style={[
                  styles.dayLabel,
                  (isDone || isTodayTarget) && styles.dayLabelActive,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {t('checkInDayLabel', { day: dayNum })}
              </Text>
            </View>
          );
        })}
      </View>

      {/* ================= NÚT BẤM ĐIỂM DANH / TRẠNG THÁI HOÀN THÀNH ================= */}
      <ScalePressable
        style={[
          styles.actionBtn,
          checkInState.checkedInToday && styles.actionBtnDone,
        ]}
        activeScale={0.97}
        disabled={checkingIn || checkInState.checkedInToday}
        onPress={onCheckIn}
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
            <Text style={styles.actionTextDone} numberOfLines={1}>
              {t('checkInDoneTomorrow')}
            </Text>
          </>
        ) : (
          <>
            <CeramicPointIcon size={15} color="#FFFFFF" />
            <Text
              style={styles.actionText}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {t('checkInCtaAction', {
                day: checkInState.nextDay,
                points: checkInState.nextRewardPoints,
              })}
            </Text>
          </>
        )}
      </ScalePressable>
    </View>
  );
};

const getStyles = (Colors: any, isDark: boolean) =>
  StyleSheet.create({
    card: {
      marginHorizontal: 16,
      marginBottom: 22,
      padding: 16,
      borderRadius: 22,
      backgroundColor: isDark ? '#121212' : '#FFFFFF',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#EFEAE3',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: isDark ? 0 : 0.05,
      shadowRadius: 10,
      elevation: isDark ? 0 : 2,
      overflow: 'hidden',
    },
    cardAmbientBg: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: 126,
    },

    // Hero Section
    heroRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginBottom: 14,
    },
    heroIllustrationWrap: {
      width: 118,
      height: 92,
      justifyContent: 'center',
      alignItems: 'flex-start',
      position: 'relative',
    },
    calendarGroundShadow: {
      position: 'absolute',
      bottom: 4,
      left: 12,
      width: 58,
      height: 9,
      borderRadius: 999,
      backgroundColor: isDark ? 'rgba(0, 0, 0, 0.45)' : 'rgba(124, 83, 50, 0.11)',
    },
    calendarSvgWrap: {
      zIndex: 2,
      marginLeft: 2,
      transform: [{ rotate: '-5deg' }],
    },
    speedRaysWrap: {
      position: 'absolute',
      left: 52,
      top: 9,
      zIndex: 3,
    },
    floatingCoin1: {
      position: 'absolute',
      right: 6,
      top: 6,
      zIndex: 4,
      transform: [{ rotate: '12deg' }],
    },
    floatingCoin2: {
      position: 'absolute',
      right: 0,
      top: 34,
      zIndex: 5,
      transform: [{ rotate: '-8deg' }],
    },
    floatingCoin3: {
      position: 'absolute',
      right: 12,
      bottom: 6,
      zIndex: 4,
      transform: [{ rotate: '16deg' }],
    },
    sparkleTop: {
      position: 'absolute',
      left: 74,
      top: 2,
      zIndex: 6,
    },
    sparkleMid: {
      position: 'absolute',
      right: 26,
      top: 25,
      zIndex: 6,
    },
    sparkleBottom: {
      position: 'absolute',
      right: 2,
      bottom: 18,
      zIndex: 6,
    },

    heroTextCol: {
      flex: 1,
      minWidth: 0,
      justifyContent: 'center',
    },
    streakPillRow: {
      flexDirection: 'row',
      marginBottom: 5,
    },
    streakPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 9,
      paddingVertical: 3.5,
      borderRadius: 999,
      backgroundColor: isDark ? '#2B221A' : '#F4E4CE',
    },
    streakPillText: {
      fontSize: 11,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#7C5332',
    },
    heroHeadlineAccent: {
      fontSize: 18,
      fontWeight: '800',
      color: isDark ? '#E8CCB2' : '#9C7156',
      letterSpacing: -0.2,
      lineHeight: 22,
    },
    heroHeadlineMain: {
      fontSize: 17,
      fontWeight: '800',
      color: Colors.textPrimary,
      letterSpacing: -0.2,
      lineHeight: 22,
      marginBottom: 3,
    },
    heroSubHint: {
      fontSize: 11.5,
      color: Colors.textMuted,
      fontWeight: '500',
    },

    // 7-Day Row
    daysRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: 5,
      marginBottom: 14,
    },
    dayCol: {
      flex: 1,
      alignItems: 'center',
      gap: 5,
    },
    dayCell: {
      width: '100%',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 8,
      paddingHorizontal: 2,
      borderRadius: 14,
      backgroundColor: isDark ? '#1B1A19' : '#FAF7F2',
      borderWidth: 1,
      borderColor: isDark ? 'transparent' : '#EFEAE3',
    },
    dayCellSpecial: {
      backgroundColor: isDark ? '#2B2217' : '#F8EBCD',
      borderColor: isDark ? 'transparent' : '#E8CFA2',
    },
    dayCellToday: {
      borderWidth: 1.6,
      borderColor: '#9C7156',
      backgroundColor: isDark ? '#281E17' : '#FDF4EC',
      shadowColor: '#9C7156',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0 : 0.14,
      shadowRadius: 5,
      elevation: isDark ? 0 : 2,
    },
    dayCellDone: {
      backgroundColor: isDark ? '#261E18' : '#F6ECE2',
      borderColor: isDark ? 'transparent' : '#E5CDB8',
    },
    dayRewardText: {
      fontSize: 10.5,
      fontWeight: '700',
      color: Colors.textMuted,
      marginBottom: 5,
    },
    dayRewardSpecial: {
      color: isDark ? '#F2CE84' : '#966518',
      fontWeight: '800',
    },
    dayRewardToday: {
      color: isDark ? '#E8CCB2' : '#9C7156',
      fontWeight: '800',
    },
    dayRewardDone: {
      color: isDark ? '#E8CCB2' : '#8A5E42',
      fontWeight: '700',
    },
    dayCoinSlot: {
      width: 28,
      height: 28,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayCoinCircle: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayCoinCircleDone: {
      backgroundColor: '#9C7156',
    },
    dayLabel: {
      fontSize: 10.5,
      fontWeight: '600',
      color: Colors.textMuted,
      textAlign: 'center',
    },
    dayLabelActive: {
      color: isDark ? '#E8CCB2' : '#9C7156',
      fontWeight: '700',
    },

    // Bottom CTA Button
    actionBtn: {
      height: 46,
      borderRadius: 23,
      backgroundColor: '#9C7156',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      paddingHorizontal: 16,
    },
    actionBtnDone: {
      backgroundColor: isDark ? '#231D18' : '#F4ECE2',
    },
    actionText: {
      fontSize: 14,
      fontWeight: '700',
      color: '#FFFFFF',
      flexShrink: 1,
    },
    actionTextDone: {
      fontSize: 13.5,
      fontWeight: '700',
      color: isDark ? '#B9A390' : '#8C7A6B',
    },
  });
