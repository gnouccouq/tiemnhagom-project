// app/version.tsx
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  StatusBar,
  Animated,
  TouchableOpacity,
  ActivityIndicator,
  LayoutAnimation,
} from 'react-native';
import * as Updates from 'expo-updates';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { Header } from '../src/components/Header';
import { FadingBottomBackdrop } from '../src/components/FadingBottomBackdrop';
import { useThemeColor } from '../src/constants/theme';
import { useSettings } from '../src/context/SettingsContext';
import { useDialog } from '../src/context/DialogContext';
import { usePageAnimation } from '../src/hooks/usePageAnimation';
import { CHANGELOG_HISTORY } from '../src/constants/changelog';
import { getAppVersion, getOtaVersion } from '../src/utils/appVersion';

const CERAMIC_BADGE_THEMES = (isDark: boolean) => [
  { icon: 'sparkles' as const, bg: isDark ? '#352B1E' : '#F5E4C4', color: isDark ? '#F0D095' : '#96681B' },
  { icon: 'gift' as const, bg: isDark ? '#382522' : '#F6DDD7', color: isDark ? '#EEA898' : '#B5482B' },
  { icon: 'layers' as const, bg: isDark ? '#33281D' : '#F4E4CE', color: isDark ? '#E8CCB2' : '#7C5332' },
  { icon: 'notifications' as const, bg: isDark ? '#2D2A27' : '#EAE4DC', color: isDark ? '#D5CBC0' : '#5E554C' },
  { icon: 'shield-checkmark' as const, bg: isDark ? '#362722' : '#F3DFD6', color: isDark ? '#E8B8A2' : '#8F4D32' },
];

export default function VersionScreen() {
  const insets = useSafeAreaInsets();
  const Colors = useThemeColor();
  const isDark = Colors.cardBackground !== '#FFFFFF';
  const styles = getStyles(Colors, isDark);
  const { t } = useSettings();
  const dialog = useDialog();
  const { pageStyle } = usePageAnimation();
  const [scrollY, setScrollY] = useState(0);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [showOlderReleases, setShowOlderReleases] = useState(false);

  const visibleReleases = showOlderReleases ? CHANGELOG_HISTORY : CHANGELOG_HISTORY.slice(0, 1);
  const olderCount = Math.max(0, CHANGELOG_HISTORY.length - 1);

  const toggleOlderReleases = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setShowOlderReleases((prev) => !prev);
  };

  const appVersion = getAppVersion();
  const otaBuild = getOtaVersion();
  const currentYear = new Date().getFullYear();
  const badgeThemes = CERAMIC_BADGE_THEMES(isDark);

  const handleCheckUpdate = async () => {
    if (checkingUpdate) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

    if (__DEV__ || !Updates.isEnabled) {
      dialog.alert(
        t('whatsNewTitle') || 'Có gì mới',
        `Version ${appVersion} · Build ${otaBuild}\n\nBạn đang sử dụng phiên bản mới nhất.`
      );
      return;
    }

    setCheckingUpdate(true);
    try {
      const result = await Updates.checkForUpdateAsync();
      if (result.isAvailable) {
        await Updates.fetchUpdateAsync();
        dialog.alert(
          t('whatsNewTitle') || 'Có bản cập nhật mới',
          'Bản cập nhật mới đã được tải xong. Khởi động lại ứng dụng ngay để áp dụng?',
          [
            { text: t('laterBtn') || 'Để sau', style: 'cancel' },
            {
              text: t('restartNowBtn') || 'Cập nhật ngay',
              onPress: () => {
                Updates.reloadAsync().catch(() => {});
              },
            },
          ]
        );
      } else {
        dialog.alert(
          t('whatsNewTitle') || 'Có gì mới',
          `Bạn đang dùng phiên bản mới nhất (Version ${appVersion} · Build ${otaBuild}).`
        );
      }
    } catch (err: any) {
      dialog.alert(
        t('error_2') || 'Thông báo',
        err?.message || 'Không thể kiểm tra cập nhật lúc này. Vui lòng thử lại sau.'
      );
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <Animated.View style={[styles.safeArea, pageStyle]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      <Header
        title={t('whatsNewTitle') || 'Có gì mới'}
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
          styles.scrollContent,
          {
            paddingTop: insets.top + 56 + 10,
            paddingBottom: Math.max(insets.bottom, 20) + 110,
          },
        ]}
        onScroll={(e) => setScrollY(e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={16}
      >
        {visibleReleases.map((release, rIdx) => (
          <View key={`${release.version}-${release.otaVersion}-${rIdx}`} style={styles.releaseBlock}>
            <Text style={styles.releaseHeading}>
              {t('releasePrefix') || 'Bản'} {release.version} ({release.otaVersion}) · {release.releaseDate}
            </Text>

            <View style={styles.groupCard}>
              {release.changes.map((change, cIdx) => {
                const theme = badgeThemes[(rIdx * 3 + cIdx) % badgeThemes.length];
                return (
                  <React.Fragment key={`${rIdx}-${cIdx}`}>
                    {cIdx > 0 && <View style={styles.rowDivider} />}
                    <View style={styles.changeRow}>
                      <View style={[styles.iconSquare, { backgroundColor: theme.bg }]}>
                        <Ionicons name={theme.icon} size={19} color={theme.color} />
                      </View>
                      <View style={styles.changeTextCol}>
                        <Text style={styles.changeTitle}>{change.title}</Text>
                        <Text style={styles.changeDesc}>{change.description}</Text>
                      </View>
                    </View>
                  </React.Fragment>
                );
              })}
            </View>
          </View>
        ))}

        {/* Nút mở rộng / thu gọn lịch sử các phiên bản cũ để trang luôn gọn */}
        {olderCount > 0 && (
          <TouchableOpacity
            style={styles.historyToggleBtn}
            activeOpacity={0.75}
            onPress={toggleOlderReleases}
          >
            <Text style={styles.historyToggleText}>
              {showOlderReleases
                ? 'Thu gọn lịch sử phiên bản cũ'
                : `Xem lịch sử phiên bản cũ (${olderCount})`}
            </Text>
            <Ionicons
              name={showOlderReleases ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={isDark ? '#E8CCB2' : '#9C7156'}
            />
          </TouchableOpacity>
        )}

        {/* Khối hiển thị Version + Build (Mã OTA) & Bản quyền tối giản */}
        <View style={styles.versionFooter}>
          <Text style={styles.versionHeading}>Version {appVersion}</Text>
          <Text style={styles.buildSubText}>Build: {otaBuild}</Text>

          <View style={styles.copyrightWrap}>
            <Text style={styles.copyrightText}>Copyright {currentYear} Tiệm Nhà Gốm</Text>
            <Text style={styles.copyrightText}>All Rights Reserved</Text>
          </View>

          <View style={styles.studioCreditWrap}>
            <Text style={styles.studioCreditLabel}>
              {t('developedByLabel') || 'Phát triển bởi'}
            </Text>
            <View style={styles.studioLogoPill}>
              <Image
                source={require('../assets/images/logoc16.png')}
                style={styles.studioLogoImg}
                contentFit="contain"
              />
            </View>
          </View>
        </View>
      </ScrollView>

      <FadingBottomBackdrop />

      {/* Nút Kiểm tra bản cập nhật dạng viên thuốc trực tiếp (không bọc LiquidGlass) */}
      <View
        style={[
          styles.bottomActionWrap,
          { bottom: Math.max(insets.bottom, 14) },
        ]}
        pointerEvents="box-none"
      >
        <TouchableOpacity
          style={styles.checkUpdateBtn}
          activeOpacity={0.85}
          disabled={checkingUpdate}
          onPress={handleCheckUpdate}
        >
          {checkingUpdate ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Ionicons name="refresh-circle" size={20} color="#FFFFFF" />
          )}
          <Text style={styles.checkUpdateBtnText}>
            {checkingUpdate
              ? (t('checkingUpdate') || 'Đang kiểm tra...')
              : (t('checkUpdateBtn') || 'Kiểm tra bản cập nhật mới')}
          </Text>
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
}

const getStyles = (Colors: any, isDark: boolean) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: Colors.background || (isDark ? '#121212' : '#FAF8F5'),
    },
    scrollContent: {
      paddingHorizontal: 16,
    },
    releaseBlock: {
      marginBottom: 22,
    },
    releaseHeading: {
      fontSize: 14,
      fontWeight: '700',
      color: Colors.textMuted || '#7D756C',
      marginBottom: 10,
      marginLeft: 6,
    },
    groupCard: {
      backgroundColor: Colors.cardBackground || (isDark ? '#1E1E1E' : '#FFFFFF'),
      borderRadius: 22,
      overflow: 'hidden',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#EFEAE2',
    },
    changeRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      paddingHorizontal: 16,
      paddingVertical: 15,
      gap: 14,
    },
    iconSquare: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 1,
    },
    changeTextCol: {
      flex: 1,
    },
    changeTitle: {
      fontSize: 15.5,
      fontWeight: '700',
      color: Colors.textPrimary,
      lineHeight: 21,
    },
    changeDesc: {
      fontSize: 13.5,
      color: Colors.textMuted || '#7D756C',
      marginTop: 3,
      lineHeight: 19,
    },
    rowDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#EFEAE2',
      marginLeft: 16,
    },
    versionFooter: {
      alignItems: 'center',
      paddingTop: 18,
      paddingBottom: 12,
    },
    historyToggleBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      alignSelf: 'center',
      gap: 6,
      paddingHorizontal: 18,
      paddingVertical: 10,
      borderRadius: 20,
      backgroundColor: isDark ? '#1A1715' : '#F2ECE4',
      marginBottom: 8,
    },
    historyToggleText: {
      fontSize: 13.5,
      fontWeight: '600',
      color: isDark ? '#E8CCB2' : '#9C7156',
    },
    versionHeading: {
      fontSize: 20,
      fontWeight: '700',
      color: isDark ? '#B8B0A6' : '#6E665D',
      letterSpacing: 0.2,
    },
    buildSubText: {
      fontSize: 14.5,
      fontWeight: '500',
      color: isDark ? '#8E867E' : '#7D756C',
      marginTop: 6,
      letterSpacing: 0.3,
    },
    copyrightWrap: {
      alignItems: 'center',
      marginTop: 22,
      gap: 3,
    },
    copyrightText: {
      fontSize: 13,
      color: isDark ? '#706963' : '#8C847B',
      fontWeight: '400',
    },
    studioCreditWrap: {
      alignItems: 'center',
      marginTop: 22,
      gap: 8,
    },
    studioCreditLabel: {
      fontSize: 11.5,
      fontWeight: '500',
      color: isDark ? '#706963' : '#8C847B',
      letterSpacing: 0.3,
    },
    studioLogoPill: {
      backgroundColor: '#FFFFFF',
      paddingHorizontal: 16,
      paddingVertical: 6,
      borderRadius: 14,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#EFEAE2',
    },
    studioLogoImg: {
      width: 76,
      height: 44,
    },
    bottomActionWrap: {
      position: 'absolute',
      left: 16,
      right: 16,
      zIndex: 100,
    },
    checkUpdateBtn: {
      height: 52,
      borderRadius: 26,
      backgroundColor: '#9C7156',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: isDark ? 0 : 0.16,
      shadowRadius: 8,
      elevation: isDark ? 0 : 4,
    },
    checkUpdateBtnText: {
      color: '#FFFFFF',
      fontSize: 15.5,
      fontWeight: '700',
    },
  });
