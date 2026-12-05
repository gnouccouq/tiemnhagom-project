import React, { useEffect, useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  StatusBar,
  Linking,
  ActivityIndicator,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { db } from '../config/firebase';
import { useThemeColor } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { ScalePressable } from './ScalePressable';

interface AppMaintenanceConfig {
  enabled: boolean;
  title: string;
  message: string;
  estimatedEndMs: number | null;
  hotline: string;
  allowAdminBypass: boolean;
}

const DEFAULT_TITLE = 'Hệ thống đang bảo trì';
const DEFAULT_MESSAGE =
  'Tiệm Nhà Gốm đang nâng cấp hệ thống để mang đến trải nghiệm mua sắm mượt mà hơn. Quý khách vui lòng quay lại sau ít phút nhé!';
const DEFAULT_HOTLINE = '0777 709 662';

function parseTimestampMs(raw: any): number | null {
  if (!raw) return null;
  if (typeof raw?.toDate === 'function') {
    const ms = raw.toDate().getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof raw === 'object' && typeof raw.seconds === 'number') {
    return raw.seconds * 1000;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw < 1e12 ? raw * 1000 : raw;
  }
  if (typeof raw === 'string') {
    const ms = Date.parse(raw);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

function parseMaintenanceDoc(data: any): AppMaintenanceConfig {
  return {
    enabled: Boolean(data?.enabled),
    title:
      typeof data?.title === 'string' && data.title.trim()
        ? data.title.trim()
        : DEFAULT_TITLE,
    message:
      typeof data?.message === 'string' && data.message.trim()
        ? data.message.trim()
        : DEFAULT_MESSAGE,
    estimatedEndMs: parseTimestampMs(data?.estimatedEndAt),
    hotline:
      typeof data?.hotline === 'string' && data.hotline.trim()
        ? data.hotline.trim()
        : DEFAULT_HOTLINE,
    allowAdminBypass: data?.allowAdminBypass !== false,
  };
}

function formatRemaining(targetMs: number, nowMs: number) {
  const diff = Math.max(0, targetMs - nowMs);
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    ended: diff <= 0,
    days,
    hours: pad(hours),
    minutes: pad(minutes),
    seconds: pad(seconds),
  };
}

function formatEstimatedDate(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())} • ${pad(d.getDate())}/${pad(
    d.getMonth() + 1
  )}/${d.getFullYear()}`;
}

export default function AppMaintenanceGate() {
  const Colors = useThemeColor();
  const isDark = Colors.cardBackground !== '#FFFFFF';
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => getStyles(Colors, isDark), [Colors, isDark]);
  const { userProfile } = useAuth();

  const [config, setConfig] = useState<AppMaintenanceConfig | null>(null);
  const [adminBypassed, setAdminBypassed] = useState(false);
  const [checking, setChecking] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const isAdmin = useMemo(() => {
    const role = String((userProfile as any)?.role || '').toLowerCase().trim();
    return role === 'admin' || role === 'superadmin';
  }, [userProfile]);

  useEffect(() => {
    const ref = doc(db, 'settings', 'app_maintenance');
    const unsubscribe = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          const parsed = parseMaintenanceDoc(snap.data());
          setConfig(parsed);
          if (!parsed.enabled) {
            setAdminBypassed(false);
          }
        } else {
          setConfig(null);
          setAdminBypassed(false);
        }
      },
      (err) => {
        console.warn('[AppMaintenanceGate] Snapshot error:', err);
      }
    );

    return () => unsubscribe();
  }, []);

  // Cập nhật đồng hồ đếm ngược mỗi giây khi có mốc thời gian dự kiến hoàn tất
  useEffect(() => {
    if (!config?.enabled || !config?.estimatedEndMs) return;
    setNowMs(Date.now());
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [config?.enabled, config?.estimatedEndMs]);

  const shouldShow = Boolean(config?.enabled && !(adminBypassed && isAdmin && config?.allowAdminBypass));

  if (!shouldShow || !config) return null;

  const countdown = config.estimatedEndMs ? formatRemaining(config.estimatedEndMs, nowMs) : null;

  const handleManualRecheck = async () => {
    if (checking) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setChecking(true);
    try {
      const snap = await getDoc(doc(db, 'settings', 'app_maintenance'));
      if (snap.exists()) {
        const parsed = parseMaintenanceDoc(snap.data());
        setConfig(parsed);
        if (!parsed.enabled) {
          setAdminBypassed(false);
        }
      } else {
        setConfig(null);
      }
    } catch {
      // Giữ nguyên trạng thái hiện tại nếu lỗi mạng
    } finally {
      setTimeout(() => setChecking(false), 350);
    }
  };

  const handleCallHotline = () => {
    const digits = config.hotline.replace(/[^\d+]/g, '');
    if (digits) {
      Linking.openURL(`tel:${digits}`).catch(() => {});
    }
  };

  return (
    <Modal
      visible={shouldShow}
      animationType="fade"
      statusBarTranslucent
      presentationStyle="fullScreen"
      onRequestClose={() => {}}
    >
      <View
        style={[
          styles.fullScreen,
          {
            paddingTop: Math.max(insets.top, 20) + 18,
            paddingBottom: Math.max(insets.bottom, 20) + 18,
          },
        ]}
      >
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

        {/* Nội dung chính trong ScrollView chống tràn / chồng đè trên mọi kích thước màn hình */}
        <ScrollView
          style={styles.scrollWrap}
          contentContainerStyle={styles.centerContent}
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          <View style={styles.iconOuterRing}>
            <View style={styles.iconContainer}>
              <Ionicons
                name="construct-outline"
                size={36}
                color={isDark ? '#E8CCB2' : '#9C7156'}
              />
            </View>
          </View>

          <View style={styles.statusPill}>
            <View style={styles.statusDot} />
            <Text style={styles.statusPillText}>ĐANG BẢO TRÌ HỆ THỐNG</Text>
          </View>

          <Text style={styles.title}>{config.title}</Text>
          <Text style={styles.message}>{config.message}</Text>

          {/* Khối thời gian dự kiến hoàn tất & đếm ngược (nếu có cấu hình trong DashBoard) */}
          {config.estimatedEndMs && countdown && (
            <View style={styles.countdownCard}>
              <Text style={styles.countdownLabel}>
                {countdown.ended ? 'Đang hoàn tất khởi động lại' : 'Thời gian dự kiến hoàn tất'}
              </Text>

              {!countdown.ended && (
                <View style={styles.countdownRow}>
                  {countdown.days > 0 && (
                    <>
                      <View style={styles.timeBox}>
                        <Text style={styles.timeNum}>{String(countdown.days).padStart(2, '0')}</Text>
                        <Text style={styles.timeUnit}>Ngày</Text>
                      </View>
                      <Text style={styles.timeColon}>:</Text>
                    </>
                  )}
                  <View style={styles.timeBox}>
                    <Text style={styles.timeNum}>{countdown.hours}</Text>
                    <Text style={styles.timeUnit}>Giờ</Text>
                  </View>
                  <Text style={styles.timeColon}>:</Text>
                  <View style={styles.timeBox}>
                    <Text style={styles.timeNum}>{countdown.minutes}</Text>
                    <Text style={styles.timeUnit}>Phút</Text>
                  </View>
                  <Text style={styles.timeColon}>:</Text>
                  <View style={styles.timeBox}>
                    <Text style={styles.timeNum}>{countdown.seconds}</Text>
                    <Text style={styles.timeUnit}>Giây</Text>
                  </View>
                </View>
              )}

              <Text style={styles.estimatedDateText}>
                Dự kiến mở lại: {formatEstimatedDate(config.estimatedEndMs)}
              </Text>
            </View>
          )}
        </ScrollView>

        {/* Cụm nút hành động ở đáy màn hình */}
        <View style={styles.footerActions}>
          <ScalePressable
            style={styles.primaryButton}
            onPress={handleManualRecheck}
            activeScale={0.97}
          >
            {checking ? (
              <ActivityIndicator size="small" color={isDark ? '#181411' : '#FFFFFF'} />
            ) : (
              <>
                <Ionicons
                  name="refresh-outline"
                  size={19}
                  color={isDark ? '#181411' : '#FFFFFF'}
                  style={{ marginRight: 8 }}
                />
                <Text style={styles.primaryButtonText}>Kiểm tra lại</Text>
              </>
            )}
          </ScalePressable>

          {!!config.hotline && (
            <ScalePressable
              style={styles.secondaryButton}
              onPress={handleCallHotline}
              activeScale={0.97}
            >
              <Ionicons
                name="call-outline"
                size={17}
                color={isDark ? '#E8CCB2' : '#9C7156'}
                style={{ marginRight: 8 }}
              />
              <Text style={styles.secondaryButtonText}>
                Hỗ trợ nhanh: {config.hotline}
              </Text>
            </ScalePressable>
          )}

          {isAdmin && config.allowAdminBypass && (
            <TouchableOpacity
              style={styles.adminBypassBtn}
              activeOpacity={0.75}
              onPress={() => setAdminBypassed(true)}
            >
              <Text style={styles.adminBypassText}>
                Vào chế độ xem trước (Quản trị viên)
              </Text>
            </TouchableOpacity>
          )}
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
    },
    scrollWrap: {
      flex: 1,
    },
    centerContent: {
      flexGrow: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingVertical: 16,
    },
    iconOuterRing: {
      width: 96,
      height: 96,
      borderRadius: 48,
      backgroundColor: isDark ? 'rgba(232, 204, 178, 0.08)' : 'rgba(156, 113, 86, 0.08)',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 18,
    },
    iconContainer: {
      width: 70,
      height: 70,
      borderRadius: 35,
      backgroundColor: isDark ? '#181411' : '#FFFFFF',
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: isDark ? 0 : 1,
      borderColor: '#EDE4DA',
    },
    statusPill: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: isDark ? '#1C1815' : '#F3EAE0',
      marginBottom: 16,
      gap: 7,
    },
    statusDot: {
      width: 7,
      height: 7,
      borderRadius: 3.5,
      backgroundColor: '#9C7156',
    },
    statusPillText: {
      fontSize: 11.5,
      fontWeight: '700',
      letterSpacing: 0.9,
      color: isDark ? '#E8CCB2' : '#7C5332',
    },
    title: {
      fontSize: 25,
      fontWeight: '800',
      color: Colors.textPrimary,
      textAlign: 'center',
      letterSpacing: -0.3,
      marginBottom: 12,
    },
    message: {
      fontSize: 15,
      lineHeight: 23,
      color: Colors.textSecondary,
      textAlign: 'center',
      maxWidth: 330,
      marginBottom: 24,
    },
    countdownCard: {
      width: '100%',
      maxWidth: 340,
      borderRadius: 20,
      backgroundColor: isDark ? '#121212' : '#FFFFFF',
      borderWidth: isDark ? 0 : 1,
      borderColor: '#EAE2D7',
      paddingVertical: 16,
      paddingHorizontal: 18,
      alignItems: 'center',
    },
    countdownLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: Colors.textSecondary,
      textTransform: 'uppercase',
      letterSpacing: 0.6,
      marginBottom: 12,
    },
    countdownRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 12,
    },
    timeBox: {
      minWidth: 52,
      paddingVertical: 8,
      paddingHorizontal: 6,
      borderRadius: 12,
      backgroundColor: isDark ? '#1D1916' : '#F6F1EB',
      alignItems: 'center',
    },
    timeNum: {
      fontSize: 20,
      fontWeight: '800',
      color: Colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    timeUnit: {
      fontSize: 10.5,
      fontWeight: '600',
      color: Colors.textSecondary,
      marginTop: 2,
    },
    timeColon: {
      fontSize: 18,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#9C7156',
      marginHorizontal: 6,
      marginBottom: 12,
    },
    estimatedDateText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: isDark ? '#E8CCB2' : '#7C5332',
    },
    footerActions: {
      width: '100%',
      gap: 10,
      paddingTop: 12,
    },
    primaryButton: {
      width: '100%',
      height: 54,
      borderRadius: 27,
      backgroundColor: isDark ? '#E8CCB2' : '#9C7156',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryButtonText: {
      fontSize: 15.5,
      fontWeight: '700',
      color: isDark ? '#181411' : '#FFFFFF',
    },
    secondaryButton: {
      width: '100%',
      height: 48,
      borderRadius: 24,
      backgroundColor: isDark ? '#121212' : '#F3ECE4',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryButtonText: {
      fontSize: 14,
      fontWeight: '600',
      color: isDark ? '#E8CCB2' : '#7C5332',
    },
    adminBypassBtn: {
      paddingVertical: 8,
      alignItems: 'center',
    },
    adminBypassText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: Colors.textSecondary,
      textDecorationLine: 'underline',
    },
  });
