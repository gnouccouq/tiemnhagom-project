import React, { useState, useEffect } from 'react';
import * as Location from 'expo-location';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  Linking,
  Platform,
  Share,
  Animated,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Header } from '../src/components/Header';
import { useThemeColor } from '../src/constants/theme';
import { useSettings } from '../src/context/SettingsContext';
import { usePageAnimation } from '../src/hooks/usePageAnimation';

interface StoreBranch {
  id: string;
  name: string;
  badgeKey: string;
  defaultBadge: string;
  address: string;
  district: string;
  city: string;
  hoursKey: string;
  defaultHours: string;
  phone: string;
  mapUrl: string;
  lat: number;
  lng: number;
  image: any;
  features: { icon: keyof typeof Ionicons.glyphMap; labelKey: string; defaultLabel: string }[];
}

const calcDistanceKm = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const formatDistance = (km: number): string => {
  if (km < 1) {
    return `${Math.max(50, Math.round(km * 1000))} m`;
  }
  return `${km.toFixed(1)} km`;
};

const STORE_BRANCHES: StoreBranch[] = [
  {
    id: 'store-gia-dinh',
    name: 'Tiệm Nhà Gốm — Gia Định',
    badgeKey: 'mainShowroomBadge',
    defaultBadge: 'Showroom Chính',
    address: '37 Nguyễn Duy, Phường Gia Định, TP. Hồ Chí Minh',
    district: 'Bình Thạnh / Gia Định',
    city: 'Hồ Chí Minh',
    hoursKey: 'dailyHoursText',
    defaultHours: '10:30 — 21:00 (Hàng ngày)',
    phone: '0777 709 662',
    mapUrl: 'https://maps.app.goo.gl/7Jxw7yJyaQG8wkHeA',
    lat: 10.8035,
    lng: 106.6952,
    image: require('../assets/images/hero-bg.webp'),
    features: [
      { icon: 'diamond-outline', labelKey: 'featUniqueWorks', defaultLabel: 'Trưng bày tác phẩm độc bản' },
      { icon: 'flower-outline', labelKey: 'featFlowerArranging', defaultLabel: 'Cắm hoa nghệ thuật theo yêu cầu' },
      { icon: 'gift-outline', labelKey: 'featFreeGiftWrap', defaultLabel: 'Gói quà & Viết thiệp tay miễn phí' },
      { icon: 'card-outline', labelKey: 'featMultiplePayment', defaultLabel: 'Thanh toán thẻ / Chuyển khoản / Tiền mặt' },
      { icon: 'bicycle-outline', labelKey: 'featParkingConvenient', defaultLabel: 'Chỗ đỗ xe máy thuận tiện' },
    ],
  },
  {
    id: 'store-joy-hai-ba-trung',
    name: 'Joy Cooking Class & Homestore',
    badgeKey: 'consignmentStoreBadge',
    defaultBadge: 'Cửa hàng ký gửi',
    address: '74/10A Hai Bà Trưng, Phường Sài Gòn, TP. Hồ Chí Minh',
    district: 'Quận 1 / Sài Gòn',
    city: 'Hồ Chí Minh',
    hoursKey: 'joyHoursText',
    defaultHours: '08:00 — 22:00 (Hàng ngày)',
    phone: '0283 825 1676',
    mapUrl: 'https://www.google.com/maps/search/?api=1&query=74%2F10a+Hai+Ba+Trung+Sai+Gon+Ho+Chi+Minh',
    lat: 10.7782,
    lng: 106.7042,
    image: require('../assets/images/store2.png'),
    features: [
      { icon: 'storefront-outline', labelKey: 'featConsignmentDisplay', defaultLabel: 'Trưng bày & bán gốm thủ công Tiệm Nhà Gốm' },
      { icon: 'gift-outline', labelKey: 'featFreeGiftWrap', defaultLabel: 'Gói quà & Viết thiệp tay miễn phí' },
      { icon: 'card-outline', labelKey: 'featMultiplePayment', defaultLabel: 'Thanh toán thẻ / Chuyển khoản / Tiền mặt' },
    ],
  },
];

export default function StoresScreen() {
  const Colors = useThemeColor();
  const styles = getStyles(Colors);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useSettings();
  const [scrollY, setScrollY] = useState(0);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        let granted = perm.granted;
        if (!granted && perm.canAskAgain) {
          const req = await Location.requestForegroundPermissionsAsync();
          granted = req.granted;
        }
        if (!granted || !active) return;
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        if (active && pos?.coords) {
          setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        }
      } catch {}
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleOpenMap = (url: string) => {
    Linking.openURL(url).catch(() => { });
  };

  const handleCall = (phone: string) => {
    Linking.openURL(`tel:${phone}`).catch(() => { });
  };

  const handleShare = async (branch: StoreBranch) => {
    try {
      const hours = t(branch.hoursKey) || branch.defaultHours;
      await Share.share({
        title: branch.name,
        message: `${branch.name}\n📍 ${t('visitAddressLabel') || 'Địa chỉ'}: ${branch.address}\n⏰ ${t('openingHoursLabel') || 'Mở cửa'}: ${hours}\n📞 Hotline: ${branch.phone}\n🗺️ ${t('directionsGoogleMaps') || 'Chỉ đường'}: ${branch.mapUrl}`,
      });
    } catch { }
  };

  const isDark = Colors.cardBackground !== '#FFFFFF';
  const { pageStyle, getItemStyle } = usePageAnimation({ itemCount: STORE_BRANCHES.length + 3 });

  return (
    <Animated.View style={[styles.safeArea, pageStyle]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <Header
        title={t('storesScreenTitle') || t('storeLocationsUtility') || 'Hệ thống Cửa hàng'}
        showBack={true}
        showSearch={false}
        showCart={false}
        transparent
        scrollY={scrollY}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: insets.top + 54 + 14, paddingBottom: Math.max(insets.bottom, 16) + 32 },
        ]}
        onScroll={(e) => setScrollY(e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={16}
      >
        {/* Banner giới thiệu không gian gốm */}
        <View style={styles.heroIntroCard}>
          <Text style={styles.heroGreeting}>
            {t('storesHeroGreeting') || 'CHÀO MỪNG BẠN ĐẾN VỚI'}
          </Text>
          <Text style={styles.heroTitle}>
            {t('storesHeroTitle') || 'Không Gian Tiệm Nhà Gốm'}
          </Text>
          <Text style={styles.heroDesc}>
            {t('storesHeroDesc') || 'Nơi lưu giữ nét đẹp mộc mạc của đất và lửa. Mời bạn ghé tiệm để tận mắt ngắm nhìn, chạm tay vào từng đường vân men và thưởng trà trong không gian gốm ấm cúng.'}
          </Text>
        </View>

        {/* Danh sách các chi nhánh */}
        <Text style={styles.sectionHeaderTitle}>
          {t('activeStoresSection') || 'CỬA HÀNG ĐANG HOẠT ĐỘNG'}
        </Text>

        {STORE_BRANCHES.map((branch, branchIdx) => (
          <Animated.View key={branch.id} style={getItemStyle(branchIdx + 1)}>
          <View style={styles.storeCard}>
            {/* Ảnh đại diện chi nhánh */}
            <View style={styles.imageContainer}>
              <Image
                source={typeof branch.image === 'string' ? { uri: branch.image } : branch.image}
                style={styles.storeImage}
                contentFit="cover"
                transition={200}
              />
              <View style={styles.badgePill}>
                <Ionicons name="storefront-outline" size={12} color="#FFFFFF" style={{ marginRight: 4 }} />
                <Text style={styles.badgePillText}>
                  {t(branch.badgeKey) || branch.defaultBadge}
                </Text>
              </View>
            </View>

            {/* Thông tin chi tiết */}
            <View style={styles.cardBody}>
              <Text style={styles.storeName}>{branch.name}</Text>

              {/* Hàng Địa chỉ */}
              <TouchableOpacity
                style={styles.infoRow}
                activeOpacity={0.7}
                onPress={() => handleOpenMap(branch.mapUrl)}
              >
                <View style={[styles.iconCircle, { backgroundColor: isDark ? '#2F2A26' : '#EDE5DC' }]}>
                  <Ionicons name="location" size={18} color={isDark ? '#DCD0C4' : '#66584A'} />
                </View>
                <View style={styles.infoTextCol}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                    <Text style={styles.infoLabel}>
                      {t('visitAddressLabel') || 'Địa chỉ ghé thăm'}
                    </Text>
                    {userCoords && (
                      <Text style={{ fontSize: 12, fontWeight: '700', color: isDark ? '#E8CCB2' : '#9C7156' }}>
                        · Cách bạn {formatDistance(calcDistanceKm(userCoords.lat, userCoords.lng, branch.lat, branch.lng))}
                      </Text>
                    )}
                  </View>
                  <Text style={styles.infoValue}>{branch.address}</Text>
                </View>
              </TouchableOpacity>

              {/* Hàng Giờ mở cửa */}
              <View style={styles.infoRow}>
                <View style={[styles.iconCircle, { backgroundColor: isDark ? '#352B1E' : '#F5E4C4' }]}>
                  <Ionicons name="time" size={18} color={isDark ? '#F0D095' : '#96681B'} />
                </View>
                <View style={styles.infoTextCol}>
                  <Text style={styles.infoLabel}>
                    {t('openingHoursLabel') || 'Giờ mở cửa đón khách'}
                  </Text>
                  <Text style={styles.infoValue}>
                    {t(branch.hoursKey) || branch.defaultHours}
                  </Text>
                </View>
              </View>

              {/* Hàng Hotline */}
              <TouchableOpacity
                style={styles.infoRow}
                activeOpacity={0.7}
                onPress={() => handleCall(branch.phone)}
              >
                <View style={[styles.iconCircle, { backgroundColor: isDark ? '#382522' : '#F6DDD7' }]}>
                  <Ionicons name="call" size={18} color={isDark ? '#EEA898' : '#B5482B'} />
                </View>
                <View style={styles.infoTextCol}>
                  <Text style={styles.infoLabel}>
                    {t('hotlineConsultLabel') || 'Hotline / Zalo tư vấn'}
                  </Text>
                  <Text style={[styles.infoValue, styles.phoneHighlight]}>{branch.phone}</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
              </TouchableOpacity>

              {/* Đặc quyền khi ghé tiệm */}
              <View style={styles.featuresSection}>
                <Text style={styles.featuresTitle}>
                  {t('inStoreExperiences') || 'Trải nghiệm tại tiệm:'}
                </Text>
                <View style={styles.featuresList}>
                  {branch.features.map((feat, fIdx) => (
                    <View key={fIdx} style={styles.featureItem}>
                      <Ionicons name={feat.icon} size={15} color="#9C7156" style={{ marginRight: 6 }} />
                      <Text style={styles.featureLabel}>
                        {t(feat.labelKey) || feat.defaultLabel}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>

              {/* Các nút hành động chính (Pill CTA) */}
              <View style={styles.actionButtonsRow}>
                <TouchableOpacity
                  style={styles.primaryPillBtn}
                  activeOpacity={0.85}
                  onPress={() => handleOpenMap(branch.mapUrl)}
                >
                  <Ionicons name="map" size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.primaryPillBtnText}>
                    {t('directionsGoogleMaps') || 'Chỉ đường Google Maps'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.secondaryPillBtn}
                  activeOpacity={0.8}
                  onPress={() => handleShare(branch)}
                >
                  <Ionicons name="share-social-outline" size={19} color={Colors.textPrimary} />
                </TouchableOpacity>
              </View>
            </View>
          </View>
          </Animated.View>
        ))}

        {/* Hộp cam kết dịch vụ */}
        <View style={styles.supportNoteCard}>
          <Ionicons name="heart" size={20} color="#C86432" style={{ marginBottom: 6 }} />
          <Text style={styles.supportNoteTitle}>
            {t('storeSupportTitle') || 'Hỗ trợ đón tiếp chu đáo'}
          </Text>
          <Text style={styles.supportNoteText}>
            {t('storeSupportDesc') || 'Nếu bạn cần đặt trước quà tặng, cắm hoa trang trí sự kiện hoặc cần hỗ trợ tìm đường, hãy liên hệ hotline trước khi đến để Tiệm chuẩn bị chu đáo nhất nhé!'}
          </Text>
        </View>
      </ScrollView>
    </Animated.View>
  );
}

const getStyles = (Colors: any) => {
  const isDark = Colors.cardBackground !== '#FFFFFF';

  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: Colors.background || '#FAF8F5',
    },
    scrollContent: {
      paddingHorizontal: 16,
    },
    heroIntroCard: {
      backgroundColor: Colors.cardBackground || '#FFFFFF',
      borderRadius: 20,
      padding: 20,
      marginBottom: 20,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : (Colors.borderLight || '#E8E1D8'),
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: isDark ? 0 : 0.04,
      shadowRadius: 6,
      elevation: isDark ? 0 : 2,
    },
    heroGreeting: {
      fontSize: 11.5,
      fontWeight: '700',
      color: '#9C7156',
      letterSpacing: 1,
      marginBottom: 4,
    },
    heroTitle: {
      fontSize: 21,
      fontWeight: '700',
      color: Colors.textPrimary || '#231B15',
      marginBottom: 8,
    },
    heroDesc: {
      fontSize: 13.5,
      lineHeight: 20,
      color: Colors.textSecondary || '#6E665D',
    },
    sectionHeaderTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: Colors.textSecondary || '#6E665D',
      letterSpacing: 0.8,
      marginBottom: 12,
      marginLeft: 4,
    },
    distancePill: {
      position: 'absolute',
      top: 12,
      right: 12,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: 'rgba(24, 22, 21, 0.78)',
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
    },
    distancePillText: {
      color: '#FFFFFF',
      fontSize: 11.5,
      fontWeight: '700',
    },
    storeCard: {
      backgroundColor: Colors.cardBackground || '#FFFFFF',
      borderRadius: 20,
      overflow: 'hidden',
      marginBottom: 18,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : (Colors.borderLight || '#E8E1D8'),
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: isDark ? 0 : 0.06,
      shadowRadius: 8,
      elevation: isDark ? 0 : 3,
    },
    imageContainer: {
      position: 'relative',
      width: '100%',
      height: 180,
    },
    storeImage: {
      width: '100%',
      height: '100%',
    },
    badgePill: {
      position: 'absolute',
      top: 14,
      left: 14,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: 'rgba(35, 27, 21, 0.78)',
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 16,
    },
    badgePillText: {
      fontSize: 11.5,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    cardBody: {
      padding: 18,
    },
    storeName: {
      fontSize: 18,
      fontWeight: '700',
      color: Colors.textPrimary || '#231B15',
      marginBottom: 14,
    },
    infoRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: isDark ? (Colors.divider || '#2A2A2A') : '#F0ECE6',
    },
    iconCircle: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : '#FAF8F5',
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 12,
    },
    infoTextCol: {
      flex: 1,
    },
    infoLabel: {
      fontSize: 11.5,
      color: Colors.textMuted || '#9E968D',
      marginBottom: 2,
    },
    infoValue: {
      fontSize: 13.5,
      color: Colors.textPrimary || '#231B15',
      lineHeight: 18,
      fontWeight: '600',
    },
    phoneHighlight: {
      color: isDark ? '#E57373' : '#C86432',
      fontWeight: '700',
    },
    featuresSection: {
      marginTop: 14,
      marginBottom: 16,
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : '#FAF8F5',
      borderRadius: 14,
      padding: 12,
    },
    featuresTitle: {
      fontSize: 12.5,
      fontWeight: '700',
      color: Colors.textPrimary || '#231B15',
      marginBottom: 8,
    },
    featuresList: {
      gap: 6,
    },
    featureItem: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    featureLabel: {
      fontSize: 12.5,
      color: Colors.textSecondary || '#6E665D',
      flex: 1,
    },
    actionButtonsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginTop: 6,
    },
    primaryPillBtn: {
      flex: 1,
      height: 48,
      borderRadius: 24,
      backgroundColor: '#9C7156',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#9C7156',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: isDark ? 0 : 0.2,
      shadowRadius: 6,
      elevation: isDark ? 0 : 3,
    },
    primaryPillBtnText: {
      fontSize: 14,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    secondaryPillBtn: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : '#FFFFFF',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : (Colors.borderLight || '#E8E1D8'),
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0 : 0.05,
      shadowRadius: 4,
      elevation: isDark ? 0 : 2,
    },
    supportNoteCard: {
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : '#FAF8F5',
      borderRadius: 16,
      padding: 16,
      alignItems: 'center',
      borderWidth: isDark ? 0 : 1,
      borderStyle: 'dashed',
      borderColor: isDark ? 'transparent' : (Colors.borderLight || '#E8E1D8'),
      marginTop: 6,
      marginBottom: 20,
    },
    supportNoteTitle: {
      fontSize: 13.5,
      fontWeight: '700',
      color: Colors.textPrimary || '#231B15',
      marginBottom: 4,
    },
    supportNoteText: {
      fontSize: 12.5,
      lineHeight: 18,
      textAlign: 'center',
      color: Colors.textSecondary || '#6E665D',
    },
  });
};
