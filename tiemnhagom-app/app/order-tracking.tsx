// app/order-tracking.tsx
import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Platform,
  StatusBar,
  Clipboard,
  Modal,
  Dimensions,
} from 'react-native';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as WebBrowser from 'expo-web-browser';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../src/config/firebase';
import { useThemeColor } from '../src/constants/theme';
import { useSettings } from '../src/context/SettingsContext';
import { BlurButton } from '../src/components/BlurButton';
import { FadingHeaderBackdrop } from '../src/components/FadingHeaderBackdrop';

const { width } = Dimensions.get('window');
const StatusBarComp = StatusBar as any;

interface TrackingTimelineItem {
  id: string;
  timeMs: number;
  dateLabel: string;
  timeLabel: string;
  title: string;
  location?: string;
  photoUrl?: string;
  isLatest?: boolean;
}

const toDateObj = (val: any): Date | null => {
  if (!val) return null;
  try {
    if (typeof val.toDate === 'function') return val.toDate();
    if (val instanceof Date) return val;
    if (typeof val === 'number') return new Date(val);
    if (typeof val === 'string') {
      const parsed = new Date(val);
      return isNaN(parsed.getTime()) ? null : parsed;
    }
    if (typeof val.seconds === 'number') return new Date(val.seconds * 1000);
    return null;
  } catch {
    return null;
  }
};

const formatDateParts = (d: Date | null): { dateLabel: string; timeLabel: string; timeMs: number } => {
  if (!d) return { dateLabel: '--/--', timeLabel: '--:--', timeMs: 0 };
  const day = String(d.getDate()).padStart(2, '0');
  const month = d.getMonth() + 1;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return {
    dateLabel: `${day} Thg ${month}`,
    timeLabel: `${hh}:${mm}`,
    timeMs: d.getTime(),
  };
};

const getCarrierLookupUrl = (carrier: string, code: string): string => {
  const cleanCode = encodeURIComponent(code.trim());
  const low = (carrier || '').toLowerCase();
  if (low.includes('spx') || low.includes('shopee')) {
    return `https://spx.vn/track?${cleanCode}`;
  }
  if (low.includes('viettel')) {
    return `https://viettelpost.com.vn/tra-cuu-hanh-trinh-don/`;
  }
  if (low.includes('vnpost') || low.includes('bưu điện')) {
    return `https://vietnampost.vn/vi/dinh-vi/buu-pham?key=${cleanCode}`;
  }
  if (low.includes('ghn') || low.includes('giao hàng nhanh')) {
    return `https://donhang.ghn.vn/?order_code=${cleanCode}`;
  }
  if (low.includes('ghtk')) {
    return `https://i.ghtk.vn/${cleanCode}`;
  }
  return `https://t.17track.net/vi#nums=${cleanCode}`;
};

export default function OrderTrackingScreen() {
  const { orderId, id } = useLocalSearchParams<{ orderId?: string; id?: string }>();
  const resolvedId = orderId || id || '';
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const Colors = useThemeColor();
  const isDark = Colors.cardBackground !== '#FFFFFF';
  const { t } = useSettings();
  const styles = useMemo(() => getStyles(Colors, isDark), [Colors, isDark]);

  const [order, setOrder] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);

  useEffect(() => {
    if (!resolvedId) {
      setLoading(false);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'orders', String(resolvedId)),
      (snap) => {
        if (snap.exists()) {
          setOrder({ id: snap.id, ...snap.data() });
        }
        setLoading(false);
      },
      () => {
        setLoading(false);
      }
    );
    return () => unsub();
  }, [resolvedId]);

  const handleSyncTracking = useCallback(async () => {
    if (!resolvedId) return;
    setRefreshing(true);
    Haptics.selectionAsync().catch(() => {});
    try {
      await fetch('https://tiemnhagom.vn/api/sync-tracking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: resolvedId }),
      });
    } catch {
      // ignore network error; Firestore snapshot still shows cached events
    } finally {
      setRefreshing(false);
    }
  }, [resolvedId]);

  const statusLower = String(order?.status || '').toLowerCase();
  const isPosOrder =
    String(order?.source || order?.channel || '').toLowerCase() === 'pos' ||
    String(order?.orderMethod || '').toLowerCase() === 'mua tại cửa hàng' ||
    String(order?.orderCode || order?.id || '').toUpperCase().startsWith('POS');
  const isDelivered =
    isPosOrder ||
    statusLower.includes('hoàn thành') ||
    statusLower.includes('completed') ||
    order?.trackingStatusCode === 'Delivered';
  const isShipping =
    !isDelivered &&
    (statusLower.includes('đang giao') ||
      statusLower.includes('shipping') ||
      order?.trackingStatusCode === 'InTransit' ||
      order?.trackingStatusCode === 'OutForDelivery' ||
      order?.trackingStatusCode === 'AvailableForPickup');

  const activeStageIndex = isDelivered ? 2 : isShipping ? 1 : 0;

  const timelineItems: TrackingTimelineItem[] = useMemo(() => {
    if (!order) return [];
    const list: TrackingTimelineItem[] = [];
    const deliveryPhoto = order.deliveryPhotoUrl || order.packingPhotoUrl || '';
    const orderDateObj = toDateObj(order.orderDate || order.createdAt);
    const updatedDateObj = toDateObj(order.trackingUpdatedAt || order.updatedAt) || orderDateObj;

    if (isPosOrder) {
      const pOrder = formatDateParts(orderDateObj);
      const pDone = formatDateParts(updatedDateObj);
      list.push({
        id: 'pos-received',
        timeMs: pDone.timeMs + 2000,
        dateLabel: pDone.dateLabel,
        timeLabel: pDone.timeLabel,
        title: 'Khách đã kiểm tra & nhận hàng trực tiếp tại cửa hàng',
        location: order.storeName || order.branchName || 'Tiệm Nhà Gốm',
        photoUrl: deliveryPhoto || undefined,
      });
      list.push({
        id: 'pos-paid',
        timeMs: pOrder.timeMs + 1000,
        dateLabel: pOrder.dateLabel,
        timeLabel: pOrder.timeLabel,
        title: 'Thanh toán thành công tại quầy POS',
      });
      list.push({
        id: 'pos-created',
        timeMs: pOrder.timeMs,
        dateLabel: pOrder.dateLabel,
        timeLabel: pOrder.timeLabel,
        title: 'Khởi tạo hóa đơn mua tại cửa hàng',
      });
      list.sort((a, b) => b.timeMs - a.timeMs);
      if (list.length > 0) list[0].isLatest = true;
      return list;
    }

    // 1. Mốc thật từ 17TRACK (nếu có)
    const rawEvents = Array.isArray(order.trackingEvents) ? order.trackingEvents : [];
    rawEvents.forEach((ev: any, idx: number) => {
      const d = toDateObj(ev.time);
      const parts = formatDateParts(d);
      list.push({
        id: `17t-${idx}-${parts.timeMs}`,
        timeMs: parts.timeMs,
        dateLabel: parts.dateLabel,
        timeLabel: parts.timeLabel,
        title: ev.description || 'Cập nhật hành trình vận chuyển',
        location: ev.location || '',
        photoUrl: idx === 0 && isDelivered && deliveryPhoto ? deliveryPhoto : undefined,
      });
    });

    // 2. Mốc nội bộ của Tiệm (luôn nối liền mạch ở cuối hoặc tự dựng cho đơn chưa có 17TRACK)

    if (rawEvents.length === 0) {
      if (isDelivered) {
        const p = formatDateParts(updatedDateObj);
        list.push({
          id: 'local-delivered',
          timeMs: p.timeMs + 3000,
          dateLabel: p.dateLabel,
          timeLabel: p.timeLabel,
          title: 'Giao hàng thành công',
          photoUrl: deliveryPhoto || undefined,
        });
      }
      if (isShipping || isDelivered) {
        const p = formatDateParts(updatedDateObj);
        list.push({
          id: 'local-shipping',
          timeMs: p.timeMs + 2000,
          dateLabel: p.dateLabel,
          timeLabel: p.timeLabel,
          title: order.shippingCarrier
            ? `Đơn vị vận chuyển (${order.shippingCarrier}) đã nhận hàng và đang giao`
            : 'Đơn hàng đã bàn giao cho đơn vị vận chuyển',
          photoUrl: !isDelivered && deliveryPhoto ? deliveryPhoto : undefined,
        });
      }
    }

    if (!statusLower.includes('chờ thanh toán') && !statusLower.includes('hủy')) {
      const p = formatDateParts(orderDateObj);
      list.push({
        id: 'local-packing',
        timeMs: p.timeMs + 1000,
        dateLabel: p.dateLabel,
        timeLabel: p.timeLabel,
        title: 'Tiệm Nhà Gốm đang kiểm tra và đóng gói chống sốc 3 lớp',
        photoUrl: order.packingPhotoUrl || undefined,
      });
    }

    if (orderDateObj) {
      const p = formatDateParts(orderDateObj);
      list.push({
        id: 'local-placed',
        timeMs: p.timeMs,
        dateLabel: p.dateLabel,
        timeLabel: p.timeLabel,
        title: 'Đơn hàng đã được đặt thành công',
      });
    }

    list.sort((a, b) => b.timeMs - a.timeMs);
    if (list.length > 0) {
      list[0].isLatest = true;
    }
    return list;
  }, [order, isDelivered, isShipping, statusLower]);

  const firstItemImg =
    order?.items?.[0]?.image ||
    order?.items?.[0]?.imageUrl ||
    'https://images.unsplash.com/photo-1612196808214-b8e1d6145a8c?q=80&w=400&auto=format&fit=crop';
  const carrierName = order?.shippingCarrier || order?.carrier || t('trackingStandardCarrier') || 'Vận chuyển Tiệm Nhà Gốm';
  const trackingCode = String(order?.trackingCode || '').trim();
  const trackingLink = String(order?.trackingLink || '').trim();

  const handleCopyCode = () => {
    if (!trackingCode) return;
    Clipboard.setString(trackingCode);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleOpenExternalTracking = async () => {
    const url = trackingLink || (trackingCode ? getCarrierLookupUrl(carrierName, trackingCode) : '');
    if (!url) return;
    Haptics.selectionAsync().catch(() => {});
    await WebBrowser.openBrowserAsync(url, {
      toolbarColor: isDark ? '#000000' : '#FAF8F5',
      controlsColor: '#9C7156',
    });
  };

  const headerTitle = isDelivered
    ? t('trackingStepDelivered') || 'Đã giao hàng'
    : isShipping
    ? t('trackingStepShipping') || 'Đang giao hàng'
    : t('orderTrackingTitle') || 'Hành trình đơn hàng';

  return (
    <View style={styles.container}>
      <StatusBarComp barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor="transparent" translucent />
      <Stack.Screen options={{ headerShown: false }} />
      <FadingHeaderBackdrop height={insets.top + 60} />

      {/* Header */}
      <View style={[styles.headerRow, { paddingTop: insets.top + (Platform.OS === 'android' ? 10 : 6) }]}>
        <BlurButton onPress={() => router.back()} accessibilityLabel="Quay lại">
          <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} style={{ marginLeft: -1 }} />
        </BlurButton>

        <Text style={styles.headerTitle} numberOfLines={1}>
          {headerTitle}
        </Text>

        <BlurButton onPress={handleSyncTracking} accessibilityLabel="Làm mới hành trình">
          {refreshing ? (
            <ActivityIndicator size="small" color="#9C7156" />
          ) : (
            <Ionicons name="refresh-outline" size={20} color={Colors.textPrimary} />
          )}
        </BlurButton>
      </View>

      {/* Thanh 3 chặng trạng thái trên cùng giống mẫu */}
      <View style={styles.stageTabsBar}>
        {[
          t('trackingStepConfirmed') || 'Đã tiếp nhận',
          t('trackingStepShipping') || 'Đang giao hàng',
          t('trackingStepDelivered') || 'Đã giao hàng',
        ].map((label, idx) => {
          const isCurrent = idx === activeStageIndex;
          const isDone = idx < activeStageIndex;
          return (
            <View key={label} style={styles.stageTabItem}>
              <Text
                style={[
                  styles.stageTabText,
                  isCurrent && styles.stageTabTextActive,
                  isDone && styles.stageTabTextDone,
                ]}
                numberOfLines={1}
              >
                {label}
              </Text>
              {isCurrent && <View style={styles.stageTabUnderline} />}
            </View>
          );
        })}
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#9C7156" />
        </View>
      ) : !order ? (
        <View style={styles.centerBox}>
          <Ionicons name="alert-circle-outline" size={44} color={Colors.textMuted} />
          <Text style={styles.emptyText}>Không tìm thấy thông tin vận chuyển</Text>
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 24 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleSyncTracking}
              tintColor="#9C7156"
              colors={['#9C7156']}
            />
          }
        >
          {/* Thẻ Hãng vận chuyển + Mã vận đơn + Nút Live Map / Tra cứu hãng */}
          <View style={styles.carrierCard}>
            <View style={styles.carrierTopRow}>
              <Image source={{ uri: firstItemImg }} style={styles.productThumb} contentFit="cover" />
              <View style={styles.carrierMeta}>
                <View style={styles.carrierNameRow}>
                  <MaterialCommunityIcons name="truck-delivery-outline" size={16} color="#9C7156" />
                  <Text style={styles.carrierName} numberOfLines={1}>
                    {carrierName}
                  </Text>
                </View>

                {trackingCode ? (
                  <TouchableOpacity
                    style={styles.trackingCodeRow}
                    activeOpacity={0.75}
                    onPress={handleCopyCode}
                  >
                    <Text style={styles.trackingCodeText} numberOfLines={1}>
                      {trackingCode}
                    </Text>
                    <Ionicons
                      name={copied ? 'checkmark-circle' : 'copy-outline'}
                      size={15}
                      color={copied ? '#9C7156' : Colors.textSecondary}
                    />
                  </TouchableOpacity>
                ) : (
                  <Text style={styles.noCodeText}>
                    {trackingLink
                      ? t('trackingLiveMapBtn') || 'Có liên kết theo dõi trực tiếp'
                      : t('trackingNoCodeYet') || 'Đang chuẩn bị mã vận đơn'}
                  </Text>
                )}
              </View>
            </View>

            {(trackingLink || trackingCode) && (
              <TouchableOpacity
                style={styles.externalTrackBtn}
                activeOpacity={0.85}
                onPress={handleOpenExternalTracking}
              >
                <Ionicons
                  name={trackingLink ? 'navigate-outline' : 'open-outline'}
                  size={16}
                  color="#FFFFFF"
                />
                <Text style={styles.externalTrackBtnText}>
                  {trackingLink
                    ? t('trackingLiveMapBtn') || 'Xem tài xế trực tiếp'
                    : t('trackingLookupBtn') || 'Tra cứu trên hãng vận chuyển'}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Timeline dọc chi tiết từng chặng hành trình */}
          <View style={styles.timelineCard}>
            {timelineItems.map((item, idx) => {
              const isLast = idx === timelineItems.length - 1;
              return (
                <View key={item.id} style={styles.timelineRow}>
                  {/* Cột trái: Ngày / Giờ */}
                  <View style={styles.timelineLeftCol}>
                    <Text style={[styles.timelineDateText, item.isLatest && styles.timelineDateTextActive]}>
                      {item.dateLabel}
                    </Text>
                    <Text style={[styles.timelineTimeText, item.isLatest && styles.timelineTimeTextActive]}>
                      {item.timeLabel}
                    </Text>
                  </View>

                  {/* Cột giữa: Chấm tròn & đường kẻ dọc */}
                  <View style={styles.timelineRailCol}>
                    <View
                      style={[
                        styles.timelineDot,
                        item.isLatest ? styles.timelineDotActive : styles.timelineDotPast,
                      ]}
                    />
                    {!isLast && <View style={styles.timelineLine} />}
                  </View>

                  {/* Cột phải: Nội dung chặng + vị trí + ảnh */}
                  <View style={[styles.timelineRightCol, !isLast && { paddingBottom: 22 }]}>
                    <Text style={[styles.timelineTitle, item.isLatest && styles.timelineTitleActive]}>
                      {item.title}
                    </Text>
                    {item.location ? (
                      <Text style={styles.timelineLocation}>{item.location}</Text>
                    ) : null}
                    {item.photoUrl ? (
                      <TouchableOpacity
                        style={styles.photoLinkBtn}
                        activeOpacity={0.75}
                        onPress={() => setPreviewPhoto(item.photoUrl || null)}
                      >
                        <Ionicons name="image-outline" size={14} color="#9C7156" />
                        <Text style={styles.photoLinkText}>
                          {t('trackingViewPhotoBtn') || 'Xem hình ảnh giao / đóng gói'}
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        </ScrollView>
      )}

      {/* Lightbox xem ảnh đóng gói / giao hàng */}
      <Modal
        visible={Boolean(previewPhoto)}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setPreviewPhoto(null)}
      >
        <TouchableOpacity
          activeOpacity={1}
          style={styles.previewOverlay}
          onPress={() => setPreviewPhoto(null)}
        >
          <TouchableOpacity
            style={[styles.previewCloseBtn, { top: insets.top + 14 }]}
            onPress={() => setPreviewPhoto(null)}
          >
            <Ionicons name="close" size={22} color="#FFFFFF" />
          </TouchableOpacity>
          {previewPhoto ? (
            <Image source={{ uri: previewPhoto }} style={styles.previewImage} contentFit="contain" />
          ) : null}
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const getStyles = (Colors: any, isDark: boolean) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: isDark ? '#000000' : '#FAF8F5',
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingBottom: 10,
      zIndex: 10,
    },
    headerTitle: {
      flex: 1,
      textAlign: 'center',
      fontSize: 17,
      fontWeight: '700',
      color: Colors.textPrimary,
      marginHorizontal: 8,
    },
    stageTabsBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-around',
      paddingHorizontal: 16,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? '#1E1E1E' : '#EAE4DC',
      backgroundColor: isDark ? '#000000' : '#FAF8F5',
    },
    stageTabItem: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: 11,
      position: 'relative',
    },
    stageTabText: {
      fontSize: 13,
      fontWeight: '500',
      color: Colors.textMuted,
    },
    stageTabTextDone: {
      color: Colors.textSecondary,
    },
    stageTabTextActive: {
      color: '#9C7156',
      fontWeight: '700',
    },
    stageTabUnderline: {
      position: 'absolute',
      bottom: 0,
      width: 44,
      height: 2.5,
      borderRadius: 2,
      backgroundColor: '#9C7156',
    },
    centerBox: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
    },
    emptyText: {
      fontSize: 14,
      color: Colors.textSecondary,
    },
    scrollContent: {
      padding: 16,
      gap: 12,
    },
    carrierCard: {
      backgroundColor: isDark ? '#121212' : '#FFFFFF',
      borderRadius: 18,
      padding: 14,
      borderWidth: isDark ? 0 : 1,
      borderColor: '#EAE4DC',
      gap: 12,
    },
    carrierTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    productThumb: {
      width: 50,
      height: 50,
      borderRadius: 12,
      backgroundColor: isDark ? '#1E1E1E' : '#FAF8F5',
    },
    carrierMeta: {
      flex: 1,
      gap: 4,
    },
    carrierNameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    carrierName: {
      fontSize: 14.5,
      fontWeight: '700',
      color: Colors.textPrimary,
      flexShrink: 1,
    },
    trackingCodeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    trackingCodeText: {
      fontSize: 13,
      fontWeight: '600',
      color: Colors.textSecondary,
      flexShrink: 1,
    },
    noCodeText: {
      fontSize: 12.5,
      color: Colors.textMuted,
    },
    externalTrackBtn: {
      height: 40,
      borderRadius: 20,
      backgroundColor: '#9C7156',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    externalTrackBtnText: {
      fontSize: 13.5,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    timelineCard: {
      backgroundColor: isDark ? '#121212' : '#FFFFFF',
      borderRadius: 18,
      paddingHorizontal: 14,
      paddingVertical: 18,
      borderWidth: isDark ? 0 : 1,
      borderColor: '#EAE4DC',
    },
    timelineRow: {
      flexDirection: 'row',
      alignItems: 'stretch',
    },
    timelineLeftCol: {
      width: 68,
      alignItems: 'flex-end',
      paddingRight: 10,
      paddingTop: 1,
    },
    timelineDateText: {
      fontSize: 11.5,
      fontWeight: '600',
      color: Colors.textMuted,
    },
    timelineDateTextActive: {
      color: Colors.textPrimary,
    },
    timelineTimeText: {
      fontSize: 11,
      color: Colors.textMuted,
      marginTop: 1,
    },
    timelineTimeTextActive: {
      color: '#9C7156',
      fontWeight: '600',
    },
    timelineRailCol: {
      width: 20,
      alignItems: 'center',
    },
    timelineDot: {
      marginTop: 4,
      zIndex: 2,
    },
    timelineDotActive: {
      width: 11,
      height: 11,
      borderRadius: 5.5,
      backgroundColor: '#9C7156',
      borderWidth: 2,
      borderColor: isDark ? '#3D2B1F' : '#E8CCB2',
    },
    timelineDotPast: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: isDark ? '#3A3A3A' : '#D5CCC2',
    },
    timelineLine: {
      flex: 1,
      width: 1.5,
      backgroundColor: isDark ? '#262626' : '#EAE4DC',
      marginTop: 2,
    },
    timelineRightCol: {
      flex: 1,
      paddingLeft: 8,
    },
    timelineTitle: {
      fontSize: 13.5,
      lineHeight: 19,
      fontWeight: '500',
      color: Colors.textSecondary,
    },
    timelineTitleActive: {
      fontSize: 14,
      fontWeight: '700',
      color: '#9C7156',
    },
    timelineLocation: {
      fontSize: 12,
      color: Colors.textMuted,
      marginTop: 3,
      lineHeight: 17,
    },
    photoLinkBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginTop: 6,
      alignSelf: 'flex-start',
      paddingVertical: 4,
      paddingHorizontal: 10,
      borderRadius: 12,
      backgroundColor: isDark ? '#241B15' : '#FAF3EC',
    },
    photoLinkText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: '#9C7156',
    },
    previewOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.92)',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 20,
    },
    previewCloseBtn: {
      position: 'absolute',
      right: 20,
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: 'rgba(255,255,255,0.16)',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 10,
    },
    previewImage: {
      width: width - 32,
      height: width - 32,
      borderRadius: 16,
    },
  });
