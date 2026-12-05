import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Linking,
  Platform,
  Modal,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../config/firebase';
import { getNativeStoreVersion } from '../utils/appVersion';
import { useThemeColor } from '../constants/theme';
import { Ionicons } from '@expo/vector-icons';
import { ScalePressable } from './ScalePressable';

function compareVersions(v1: string, v2: string) {
  const parts1 = v1.split('.').map(Number);
  const parts2 = v2.split('.').map(Number);
  for (let i = 0; i < Math.max(parts1.length, parts2.length); i++) {
    const p1 = parts1[i] || 0;
    const p2 = parts2[i] || 0;
    if (p1 > p2) return 1;
    if (p1 < p2) return -1;
  }
  return 0;
}

export default function ForceUpdateChecker() {
  const Colors = useThemeColor();
  const isDark = Colors.cardBackground !== '#FFFFFF';
  const insets = useSafeAreaInsets();
  const styles = getStyles(Colors, isDark);

  const [isUpdateRequired, setIsUpdateRequired] = useState(false);
  const [storeUrl, setStoreUrl] = useState('');
  const [currentVersionText, setCurrentVersionText] = useState('');
  const [requiredVersionText, setRequiredVersionText] = useState('');
  const [customMessage, setCustomMessage] = useState<string | null>(null);

  useEffect(() => {
    const checkVersion = async () => {
      try {
        const configDocRef = doc(db, 'app_config', 'settings');
        const configSnap = await getDoc(configDocRef);

        if (configSnap.exists()) {
          const data = configSnap.data();
          const minAppVersion =
            (Platform.OS === 'ios' ? data.min_app_version_ios : data.min_app_version_android) ||
            data.min_app_version;
          const iosUrl = data.store_url_ios || 'itms-apps://itunes.apple.com/app/idYOUR_APP_ID';
          const androidUrl =
            data.store_url_android || 'https://play.google.com/store/apps/details?id=vn.tiemnhagom.app&pcampaignid=web_share';

          // Luôn lấy phiên bản gốc của file cài đặt từ Google Play / App Store (không lấy version của bản OTA)
          const currentVersion = getNativeStoreVersion();
          const targetVersion = minAppVersion ? String(minAppVersion).trim() : '';

          if (targetVersion && compareVersions(currentVersion, targetVersion) < 0) {
            setCurrentVersionText(currentVersion);
            setRequiredVersionText(targetVersion);
            if (typeof data.update_message === 'string' && data.update_message.trim()) {
              setCustomMessage(data.update_message.trim());
            }
            setStoreUrl(Platform.OS === 'ios' ? iosUrl : androidUrl);
            setIsUpdateRequired(true);
          }
        }
      } catch (error) {
        console.error('Error checking app version:', error);
      }
    };

    checkVersion();
  }, []);

  if (!isUpdateRequired) return null;

  const handleOpenStore = () => {
    if (storeUrl) {
      Linking.openURL(storeUrl).catch(() => {});
    }
  };

  return (
    <Modal
      visible={isUpdateRequired}
      animationType="fade"
      statusBarTranslucent
      presentationStyle="fullScreen"
      onRequestClose={() => {}}
    >
      <View
        style={[
          styles.fullScreen,
          {
            paddingTop: Math.max(insets.top, 20) + 16,
            paddingBottom: Math.max(insets.bottom, 20) + 16,
          },
        ]}
      >
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

        {/* Nội dung chính căn giữa toàn màn hình */}
        <View style={styles.centerContent}>
          <View style={styles.iconOuterRing}>
            <View style={styles.iconContainer}>
              <Ionicons
                name="cloud-download"
                size={44}
                color={isDark ? '#E8CCB2' : '#9C7156'}
              />
            </View>
          </View>

          {!!requiredVersionText && (
            <View style={styles.versionBadge}>
              <Text style={styles.versionBadgeText}>
                Phiên bản mới v{requiredVersionText}
              </Text>
            </View>
          )}

          <Text style={styles.title}>Cập nhật phiên bản mới</Text>

          <Text style={styles.message}>
            {customMessage ||
              'Tiệm Nhà Gốm vừa ra mắt phiên bản mới với giao diện tinh gọn, tối ưu hiệu năng và trải nghiệm mượt mà hơn. Vui lòng cập nhật để tiếp tục sử dụng nhé!'}
          </Text>

          {!!currentVersionText && !!requiredVersionText && (
            <View style={styles.versionCompareCard}>
              <View style={styles.versionCol}>
                <Text style={styles.versionColLabel}>Hiện tại</Text>
                <Text style={styles.versionColValue}>v{currentVersionText}</Text>
              </View>
              <Ionicons
                name="arrow-forward"
                size={18}
                color={isDark ? '#E8CCB2' : '#9C7156'}
              />
              <View style={styles.versionCol}>
                <Text style={styles.versionColLabel}>Mới nhất</Text>
                <Text style={[styles.versionColValue, styles.versionColValueNew]}>
                  v{requiredVersionText}
                </Text>
              </View>
            </View>
          )}
        </View>

        {/* Nút CTA ghim sát đáy màn hình */}
        <View style={styles.footerArea}>
          <ScalePressable
            style={styles.button}
            onPress={handleOpenStore}
            activeScale={0.97}
          >
            <Text style={styles.buttonText}>Cập nhật ngay</Text>
            <Ionicons name="arrow-forward" size={18} color="#FFFFFF" style={{ marginLeft: 8 }} />
          </ScalePressable>
        </View>
      </View>
    </Modal>
  );
}

const getStyles = (Colors: any, isDark: boolean) =>
  StyleSheet.create({
    fullScreen: {
      flex: 1,
      backgroundColor: isDark ? '#000000' : '#FAF8F5',
      paddingHorizontal: 24,
      justifyContent: 'space-between',
    },
    brandHeader: {
      alignItems: 'center',
      paddingTop: 4,
    },
    brandLogo: {
      width: 140,
      height: 52,
    },
    centerContent: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 8,
    },
    iconOuterRing: {
      width: 112,
      height: 112,
      borderRadius: 56,
      backgroundColor: isDark ? 'rgba(232, 204, 178, 0.08)' : 'rgba(156, 113, 86, 0.10)',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 24,
    },
    iconContainer: {
      width: 84,
      height: 84,
      borderRadius: 42,
      backgroundColor: isDark ? '#2B221A' : '#F4E4CE',
      justifyContent: 'center',
      alignItems: 'center',
    },
    versionBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 14,
      paddingVertical: 6,
      borderRadius: 16,
      backgroundColor: isDark ? '#1E1A16' : '#F2E7DC',
      marginBottom: 14,
    },
    versionBadgeText: {
      fontSize: 13,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#7C5332',
    },
    title: {
      fontSize: 26,
      fontWeight: '800',
      color: Colors.textPrimary,
      marginBottom: 12,
      textAlign: 'center',
      letterSpacing: -0.3,
    },
    message: {
      fontSize: 15,
      color: Colors.textSecondary,
      textAlign: 'center',
      lineHeight: 23,
      marginBottom: 28,
      maxWidth: 320,
    },
    versionCompareCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 24,
      paddingVertical: 14,
      paddingHorizontal: 28,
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
    versionCol: {
      alignItems: 'center',
    },
    versionColLabel: {
      fontSize: 12,
      fontWeight: '500',
      color: Colors.textMuted,
      marginBottom: 3,
    },
    versionColValue: {
      fontSize: 16,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    versionColValueNew: {
      color: isDark ? '#E8CCB2' : '#9C7156',
    },
    footerArea: {
      width: '100%',
      alignItems: 'center',
    },
    button: {
      flexDirection: 'row',
      backgroundColor: '#9C7156',
      height: 54,
      borderRadius: 27,
      width: '100%',
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: isDark ? 0.35 : 0.16,
      shadowRadius: 10,
      elevation: 4,
    },
    buttonText: {
      color: '#FFFFFF',
      fontSize: 16,
      fontWeight: '700',
    },
    storeCaption: {
      marginTop: 10,
      fontSize: 12.5,
      color: Colors.textMuted,
    },
  });
