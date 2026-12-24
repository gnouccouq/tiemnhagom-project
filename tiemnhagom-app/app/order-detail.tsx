// app/order-detail.tsx
import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  StatusBar,
  Platform,
  Animated,
  Clipboard,
  Alert,
  Linking,
  Modal,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter, useLocalSearchParams, Stack } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import { doc, onSnapshot } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import * as WebBrowser from 'expo-web-browser';
import { app, db } from '../src/config/firebase';
import { ScalePressable } from '../src/components/ScalePressable';
import { GlazeFluidCard } from '../src/components/GlazeFluidCard';
import { AnimatedBottomSheetModal } from '../src/components/AnimatedBottomSheetModal';
import { BlurButton } from '../src/components/BlurButton';
import { Header } from '../src/components/Header';
import { LiquidGlass } from '../src/components/LiquidGlass';
import { FadingHeaderBackdrop } from '../src/components/FadingHeaderBackdrop';
import { FadingBottomBackdrop } from '../src/components/FadingBottomBackdrop';
import { SymbolView } from 'expo-symbols';
import { useAuth } from '../src/context/AuthContext';
import { useCart } from '../src/context/CartContext';
import { useRealtimeData } from '../src/context/RealtimeDataContext';
import { useSettings } from '../src/context/SettingsContext';
import { usePageAnimation } from '../src/hooks/usePageAnimation';
import { useThemeColor } from '../src/constants/theme';
import { promptStoreReviewIfEligible } from '../src/utils/storeReview';
import { cancelProcessingOrder } from '../src/services/orderService';

// Cấu hình hạng thành viên đồng bộ chuẩn xác từ Profile & Hệ thống Tiệm Nhà Gốm
const MEMBERSHIP_TIERS = [
  {
    id: 'null',
    nameKey: 'tierGomMoc',
    defaultName: 'Gốm Mộc',
    min: 0,
    gradientColors: ['#543824', '#3E2718', '#28170D'] as [string, string, ...string[]],
    watercolorBlobs: ['#8A5A2B', '#A16207', '#6B4226', '#B45309'],
  },
  {
    id: 'new',
    nameKey: 'tierGomNung',
    defaultName: 'Gốm Nung',
    min: 3000000,
    gradientColors: ['#A31D1D', '#821414', '#520B0B'] as [string, string, ...string[]],
    watercolorBlobs: ['#DC2626', '#E11D48', '#D97706', '#991B1B'],
  },
  {
    id: 'mem',
    nameKey: 'tierGomMen',
    defaultName: 'Gốm Men',
    min: 10000000,
    gradientColors: ['#B45309', '#92400E', '#5C2D07'] as [string, string, ...string[]],
    watercolorBlobs: ['#F59E0B', '#D97706', '#B45309', '#CA8A04'],
  },
  {
    id: 'vip',
    nameKey: 'tierGomDocBan',
    defaultName: 'Gốm Độc Bản',
    min: 25000000,
    gradientColors: ['#27272A', '#18181B', '#09090B'] as [string, string, ...string[]],
    watercolorBlobs: ['#52525B', '#3F3F46', '#71717A', '#3F3F46'],
  },
];

// Bảng màu chuẩn từ GEMINI.md & Brand Guidelines
const BRAND = {
  primary: '#9C7156', // Nâu Đất Nung / Gốm Mộc
  textPrimary: '#2B2928', // Nâu Đen Than Chì
  bgCream: '#FAF8F5', // Kem Gốm Mộc Sáng
  warmBeige: '#E8CCB2', // Men Gốm Be Ấm
  cardWhite: '#FFFFFF',
  mutedText: '#6E665D',
  borderSoft: '#E8E1D8',
  danger: '#DC2626',
  dangerBg: '#FEF2F2',
  dangerBorder: '#FECACA',
};

// Khôi phục URL Firebase Storage nếu bị giải mã nhầm qua URL router parameters
export const sanitizeFirebaseStorageUrl = (url?: string | null): string => {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed.includes('firebasestorage.googleapis.com')) return trimmed;

  try {
    const parts = trimmed.split('/o/');
    if (parts.length === 2) {
      const base = parts[0];
      const rest = parts[1];
      const queryIdx = rest.indexOf('?');
      let pathPart = queryIdx !== -1 ? rest.substring(0, queryIdx) : rest;
      const queryPart = queryIdx !== -1 ? rest.substring(queryIdx) : '';

      // Nếu pathPart chứa dấu '/', các ký tự phân cách thư mục bị giải mã nhầm -> mã hóa lại
      if (pathPart.includes('/')) {
        pathPart = pathPart
          .split('/')
          .map((seg) => encodeURIComponent(decodeURIComponent(seg)))
          .join('%2F');
      } else {
        pathPart = encodeURIComponent(decodeURIComponent(pathPart));
      }
      return `${base}/o/${pathPart}${queryPart}`;
    }
  } catch {}
  return trimmed;
};

// Kiểm tra URL ảnh có phải là placeholder không hợp lệ không
const isInvalidImage = (url?: string | null) => {
  if (!url || typeof url !== 'string') return true;
  const lower = url.trim().toLowerCase();
  return (
    lower === '' ||
    lower.includes('placehold.co') ||
    lower.includes('placeholder') ||
    lower.includes('no+image') ||
    lower.includes('no-image')
  );
};

// Fallback ảnh đồ gốm Tiệm Nhà Gốm
const FALLBACK_CERAMIC_IMAGE =
  'https://firebasestorage.googleapis.com/v0/b/tiemnhagom-project.firebasestorage.app/o/banners%2Fpc_1787036956318__MG_2524.webp?alt=media&token=a5fe7e87-ac93-4183-b7a4-88040ccb686d';

// Hàm giải quyết ảnh chuẩn xác cho từng món
const resolveItemImage = (item: any, productsCatalog: any[] = []): string => {
  if (!item) return FALLBACK_CERAMIC_IMAGE;

  // 1. Ảnh trực tiếp của item trong đơn (item.image, item.imageUrl, item.resolvedImage)
  if (item.resolvedImage && !isInvalidImage(item.resolvedImage)) {
    return sanitizeFirebaseStorageUrl(item.resolvedImage);
  }
  if (item.imageUrl && !isInvalidImage(item.imageUrl)) {
    return sanitizeFirebaseStorageUrl(item.imageUrl);
  }
  if (item.image && !isInvalidImage(item.image)) {
    return sanitizeFirebaseStorageUrl(item.image);
  }
  if (item.thumbUrl && !isInvalidImage(item.thumbUrl)) {
    return sanitizeFirebaseStorageUrl(item.thumbUrl);
  }

  // 2. Ảnh từ variant lưu trực tiếp trên item
  if (item.variant?.imageUrl && !isInvalidImage(item.variant.imageUrl)) {
    return sanitizeFirebaseStorageUrl(item.variant.imageUrl);
  }
  if (item.variant?.thumbUrl && !isInvalidImage(item.variant.thumbUrl)) {
    return sanitizeFirebaseStorageUrl(item.variant.thumbUrl);
  }

  const prodId = item.productId || item.id;
  const catalogProduct = productsCatalog.find(
    (p) =>
      p &&
      (p.id === prodId ||
        (item.id && p.id?.startsWith(item.id)) ||
        (prodId && p.id?.includes(prodId)) ||
        (p.name && item.name && p.name.trim().toLowerCase() === item.name.trim().toLowerCase()))
  );

  const variantName =
    item.variant?.name ||
    item.selectedPattern ||
    item.pattern ||
    item.selectedColor ||
    item.color ||
    item.variantName ||
    '';

  // 3. Tra cứu trong các biến thể của catalog Firestore
  if (catalogProduct && variantName) {
    const cleanVarName = String(variantName).trim().toLowerCase();

    // 3.1 Biến thể Họa Tiết (patternVariants)
    if (Array.isArray(catalogProduct.patternVariants)) {
      const matchPattern = catalogProduct.patternVariants.find(
        (v: any) => v && v.name && v.name.trim().toLowerCase() === cleanVarName
      );
      if (matchPattern) {
        const vImg = matchPattern.imageUrl || matchPattern.thumbUrl;
        if (!isInvalidImage(vImg)) return sanitizeFirebaseStorageUrl(vImg);
      }
    }

    // 3.2 Biến thể Màu Sắc (colorVariants)
    if (Array.isArray(catalogProduct.colorVariants)) {
      const matchColor = catalogProduct.colorVariants.find(
        (v: any) => v && v.name && v.name.trim().toLowerCase() === cleanVarName
      );
      if (matchColor) {
        const vImg = matchColor.imageUrl || matchColor.thumbUrl;
        if (!isInvalidImage(vImg)) return sanitizeFirebaseStorageUrl(vImg);
      }
    }

    // 3.3 Biến thể Combo (comboVariants)
    if (Array.isArray(catalogProduct.comboVariants)) {
      const matchCombo = catalogProduct.comboVariants.find(
        (v: any) => v && v.name && v.name.trim().toLowerCase() === cleanVarName
      );
      if (matchCombo) {
        const vImg = matchCombo.imageUrl || matchCombo.thumbUrl;
        if (!isInvalidImage(vImg)) return sanitizeFirebaseStorageUrl(vImg);
      }
    }
  }

  // 4. Ảnh sản phẩm từ catalog
  if (catalogProduct) {
    if (catalogProduct.imageUrl && !isInvalidImage(catalogProduct.imageUrl)) {
      return sanitizeFirebaseStorageUrl(catalogProduct.imageUrl);
    }
    if (Array.isArray(catalogProduct.images) && catalogProduct.images.length > 0) {
      const validFirst = catalogProduct.images.find((img: string) => !isInvalidImage(img));
      if (validFirst) return sanitizeFirebaseStorageUrl(validFirst);
    }

    const allVariants = [
      ...(catalogProduct.patternVariants || []),
      ...(catalogProduct.colorVariants || []),
      ...(catalogProduct.comboVariants || []),
    ];
    const firstVarWithImg = allVariants.find(
      (v: any) => v && (v.imageUrl || v.thumbUrl) && !isInvalidImage(v.imageUrl || v.thumbUrl)
    );
    if (firstVarWithImg) {
      return sanitizeFirebaseStorageUrl(firstVarWithImg.imageUrl || firstVarWithImg.thumbUrl);
    }
  }

  // 5. Fallback ảnh gốm Tiệm Nhà Gốm
  return FALLBACK_CERAMIC_IMAGE;
};

// Lấy nhãn biến thể hiển thị đồng bộ (Họa tiết, Màu sắc, Combo)
const getVariantDisplayLabel = (item: any): string => {
  if (item.variantDisplay) return item.variantDisplay;
  if (item.selectedPattern || item.pattern) {
    return `Họa tiết: ${item.selectedPattern || item.pattern}`;
  }
  if (item.selectedColor || item.color) {
    return `Màu sắc: ${item.selectedColor || item.color}`;
  }
  if (item.variant?.name) {
    const typeLabel =
      item.variant.type === 'color'
        ? 'Màu sắc'
        : item.variant.type === 'pattern'
        ? 'Họa tiết'
        : item.variant.type === 'combo'
        ? 'Combo'
        : 'Phân loại';
    return `${typeLabel}: ${item.variant.name}`;
  }
  if (item.variantName) {
    return `Phân loại: ${item.variantName}`;
  }
  return '';
};

// Định dạng giá tiền dạng "75.000đ"
const formatDisplayPrice = (amount?: number | null) => {
  if (amount === undefined || amount === null || isNaN(amount)) return '0đ';
  return new Intl.NumberFormat('vi-VN').format(Math.round(amount)) + 'đ';
};

// Định dạng giờ và ngày "12:15 02/10/2026"
const formatFullDateTime = (dateInput: any) => {
  if (!dateInput) return '12:15 02/10/2026';
  try {
    let d: Date;
    if (typeof dateInput.toDate === 'function') {
      d = dateInput.toDate();
    } else if (dateInput instanceof Date) {
      d = dateInput;
    } else if (typeof dateInput === 'number' || typeof dateInput === 'string') {
      d = new Date(dateInput);
    } else if (dateInput.seconds) {
      d = new Date(dateInput.seconds * 1000);
    } else {
      return '12:15 02/10/2026';
    }
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${hours}:${minutes} ${day}/${month}/${year}`;
  } catch {
    return '12:15 02/10/2026';
  }
};

// Định dạng ngày tháng năm & giờ rõ ràng "02/10/2026, 13:00"
const formatShortPickupTime = (dateInput: any) => {
  if (!dateInput) return '02/10/2026, 13:00';
  try {
    let d: Date;
    if (typeof dateInput.toDate === 'function') {
      d = dateInput.toDate();
    } else if (dateInput instanceof Date) {
      d = dateInput;
    } else if (typeof dateInput === 'number' || typeof dateInput === 'string') {
      d = new Date(dateInput);
    } else if (dateInput.seconds) {
      d = new Date(dateInput.seconds * 1000);
    } else {
      return '02/10/2026, 13:00';
    }
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}/${month}/${year}, ${hours}:${minutes}`;
  } catch {
    return '02/10/2026, 13:00';
  }
};

export default function OrderDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ orderId?: string; id?: string; orderData?: string }>();
  const insets = useSafeAreaInsets();
  const { userProfile } = useAuth();
  const { addToCart } = useCart();
  const { products: productsCatalog } = useRealtimeData();
  const { t } = useSettings();

  // Dữ liệu đơn hàng tải realtime từ Firestore (tự cập nhật khi ApiPay xác nhận thanh toán)
  const [firestoreOrder, setFirestoreOrder] = useState<any | null>(null);
  const [openingApiPay, setOpeningApiPay] = useState(false);
  const [cancellingUnpaid, setCancellingUnpaid] = useState(false);

  useEffect(() => {
    const rawId = params.orderId || params.id;
    if (!rawId) return;

    const unsub = onSnapshot(
      doc(db, 'orders', rawId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as any;
          setFirestoreOrder({ id: snap.id, ...data });
          if (data?.isPaid === true || data?.paymentStatus === 'paid') {
            WebBrowser.dismissBrowser().catch(() => {});
          }
        }
      },
      (err) => {
        console.warn('Lỗi đọc đơn từ Firestore:', err);
      }
    );

    return () => unsub();
  }, [params.orderId, params.id]);

  // Đọc dữ liệu đơn hàng từ params hoặc Firestore
  const order = useMemo(() => {
    if (firestoreOrder) {
      return firestoreOrder;
    }
    if (params.orderData) {
      try {
        return JSON.parse(params.orderData);
      } catch (e) {
        console.warn('Lỗi phân tích cú pháp orderData:', e);
      }
    }
    // Dữ liệu mẫu chuẩn nếu không có params
    return {
      id: '1227007156578',
      orderCode: '1227007156578',
      orderMethod: 'Tự đến lấy',
      orderDate: new Date('2026-10-02T12:15:00'),
      status: 'Đã hoàn thành',
      statusRaw: 'Đã hoàn thành',
      storeName: 'Tiệm Nhà Gốm - 37 Nguyễn Duy',
      storeAddress: '37 Nguyễn Duy, Phường Gia Định, TP.HCM',
      expectedTime: '15 phút',
      items: [
        {
          id: 'pot_matcha_1',
          name: 'Cốc Gốm Men Matcha Dừa Mây',
          variantDisplay: 'Họa tiết: Gấu Nâu',
          quantity: 1,
          price: 75000,
          resolvedImage:
            'https://firebasestorage.googleapis.com/v0/b/tiemnhagom-project.firebasestorage.app/o/banners%2Fpc_1784352576732_L%C3%B3t%20ly%20(1920%20x%201080%20px)%20(2).webp?alt=media&token=07e7c680-ebf7-48ea-8ef0-6313124ab082',
        },
        {
          id: 'pot_banh_mi_que',
          name: 'Khay Đỡ Đũa Gốm Mộc Nghệ Thuật',
          variantDisplay: '',
          quantity: 1,
          price: 19000,
          resolvedImage:
            'https://firebasestorage.googleapis.com/v0/b/tiemnhagom-project.firebasestorage.app/o/banners%2Fpc_1788589788688_TNGHANDMADE.webp?alt=media&token=9890f8cf-a2e0-436b-88b8-98ed7b894fb0',
        },
      ],
      couponCode: 'GIẢM 15K CHO HÓA ĐƠN TỪ 89K',
      discountAmount: 15000,
      subtotal: 94000,
      shippingFee: 0,
      totalAmount: 79000,
      paymentMethod: 'MoMo',
    };
  }, [firestoreOrder, params.orderData]);

  // Modals đánh giá
  const [ratingModalVisible, setRatingModalVisible] = useState(false);
  const [starCount, setStarCount] = useState(5);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewTags, setReviewTags] = useState<string[]>(['reviewTag1', 'reviewTag2']);
  const [reviewPhotos, setReviewPhotos] = useState<string[]>([]);

  const handlePickReviewPhoto = async () => {
    if (reviewPhotos.length >= 3) return;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: 3 - reviewPhotos.length,
        quality: 0.8,
      });
      if (!result.canceled && result.assets?.length) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        const newUris = result.assets.map((a) => a.uri);
        setReviewPhotos((prev) => [...prev, ...newUris].slice(0, 3));
      }
    } catch (err) {
      console.warn('Lỗi chọn ảnh đánh giá:', err);
    }
  };

  // Hiệu ứng cuộn
  const [scrollY, setScrollY] = useState(0);
  const blurProgress = Math.min(1, Math.max(0, scrollY / 60));
  const { pageStyle } = usePageAnimation({ itemCount: 8, delay: 35 });

  // Sao chép mã đơn hàng
  const handleCopyCode = () => {
    const code = order.orderCode || order.orderId || order.id || '';
    if (code) {
      Clipboard.setString(code);
      Alert.alert(t('copyCodeSuccess') || 'Đã sao chép', `#${code}`);
    }
  };

  // Đặt lại đơn này (Reorder)
  const handleReorder = () => {
    if (!order.items || order.items.length === 0) {
      Alert.alert(t('notification') || 'Thông báo', 'Đơn hàng này không có danh sách sản phẩm để đặt lại.');
      return;
    }

    let count = 0;
    order.items.forEach((item: any) => {
      const resolvedImg = resolveItemImage(item, productsCatalog);
      const productObj: any = {
        id: item.productId || item.id,
        name: item.name,
        price: item.price,
        stock: 50,
        imageUrl: resolvedImg,
      };
      addToCart(productObj, item.quantity || 1, item.variant);
      count += item.quantity || 1;
    });

    Alert.alert(
      t('reorderConfirmTitle') || 'Đã thêm vào giỏ hàng',
      t('reorderConfirmDesc') || 'Đã đưa các sản phẩm vào giỏ hàng của bạn. Bạn có muốn đến giỏ hàng ngay không?',
      [
        { text: t('continueBrowsingAction') || 'Tiếp tục xem', style: 'cancel' },
        { text: t('goToCartAction') || 'Đến Giỏ Hàng', onPress: () => router.push('/cart') },
      ]
    );
  };

  // Gửi đánh giá
  const handleSubmitRating = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    const code = String(order.orderCode || order.id || '');
    const photoCount = reviewPhotos.length;
    setRatingModalVisible(false);
    setReviewPhotos([]);
    Alert.alert(
      t('reviewThankYouTitle'),
      photoCount > 0
        ? t('reviewThankYouWithPhotosDesc')
            .replace('{stars}', String(starCount))
            .replace('{photos}', String(photoCount))
            .replace('{code}', code)
        : t('reviewThankYouDesc')
            .replace('{stars}', String(starCount))
            .replace('{code}', code)
    );
  };

  // Liên hệ hotline hỗ trợ
  const handleContactSupport = () => {
    Alert.alert('Hỗ trợ đơn hàng', 'Bạn muốn liên hệ Tiệm Nhà Gốm qua hình thức nào?', [
      { text: 'Gọi Hotline (0777.709.662)', onPress: () => Linking.openURL('tel:0777709662') },
      { text: 'Nhắn tin Fanpage', onPress: () => Linking.openURL('https://m.me/tiemnhagom') },
      { text: 'Hủy', style: 'cancel' },
    ]);
  };

  // Xác định trạng thái đơn
  const stText = (order.statusRaw || order.status || 'Hoàn tất').toLowerCase();
  const isCancelled = stText.includes('hủy') || stText.includes('cancel');
  const isShipping = stText.includes('giao') || stText.includes('ship');
  const isCompleted = !isCancelled && (stText.includes('hoàn') || stText.includes('complete') || stText.includes('thành công') || stText.includes('nhận'));

  // Hình thức nhận hàng
  const isPickup = order.orderMethod === 'Tự đến lấy' || order.shippingMethod === 'pickup';
  const isInStore =
    order.orderMethod === 'Mua tại cửa hàng' ||
    String(order.source || '').toLowerCase() === 'pos' ||
    String(order.channel || '').toLowerCase() === 'pos' ||
    String(order.orderCode || order.id || '').toUpperCase().startsWith('POS');

  // Tính điểm nhận được (10.000đ = 1 điểm)
  const earnedPoints = Math.floor((order.totalAmount || 0) / 10000);

  // Xác định đúng hạng thành viên của user
  const userTierConfig = useMemo(() => {
    const rawTier = (userProfile?.tier || '').toLowerCase();
    const totalSpent = Number(userProfile?.totalSpent || userProfile?.spentTotal || 0);

    // 1. Khớp theo tier ID trực tiếp nếu có
    if (rawTier === 'vip' || rawTier === 'diamond' || rawTier.includes('độc bản')) {
      return MEMBERSHIP_TIERS[3];
    }
    if (rawTier === 'mem' || rawTier === 'gold' || rawTier.includes('men')) {
      return MEMBERSHIP_TIERS[2];
    }
    if (rawTier === 'new' || rawTier === 'silver' || rawTier.includes('nung')) {
      return MEMBERSHIP_TIERS[1];
    }
    if (rawTier === 'null' || rawTier === 'moc' || rawTier.includes('mộc')) {
      return MEMBERSHIP_TIERS[0];
    }

    // 2. Tự động tính toán theo mốc chi tiêu giống ProfileScreen
    for (let i = MEMBERSHIP_TIERS.length - 1; i >= 0; i--) {
      if (totalSpent >= MEMBERSHIP_TIERS[i].min) {
        return MEMBERSHIP_TIERS[i];
      }
    }
    return MEMBERSHIP_TIERS[0];
  }, [userProfile]);

  const tierDisplayName = t(userTierConfig.nameKey) || userTierConfig.defaultName;

  // Xác định text voucher đang áp dụng
  const appliedVoucherText = useMemo(() => {
    if (order.couponCode && String(order.couponCode).trim() !== '') {
      return String(order.couponCode).trim();
    }
    if (order.discountCode && String(order.discountCode).trim() !== '') {
      return String(order.discountCode).trim();
    }
    if (order.voucherCode && String(order.voucherCode).trim() !== '') {
      return String(order.voucherCode).trim();
    }
    if (order.discountAmount && Number(order.discountAmount) > 0) {
      return `GIẢM ${formatDisplayPrice(order.discountAmount).toUpperCase()}`;
    }
    return t('noVoucherApplied') || 'Không áp dụng ưu đãi';
  }, [order, t]);

  const statusLowerForPay = String(order.status || order.statusRaw || '').toLowerCase();
  const isAwaitingPayment =
    order.isPaid !== true &&
    order.paymentStatus !== 'paid' &&
    !statusLowerForPay.includes('hủy') &&
    !statusLowerForPay.includes('cancel') &&
    (statusLowerForPay === 'chờ thanh toán' ||
      statusLowerForPay === 'pending_payment' ||
      statusLowerForPay === 'đợi thanh toán' ||
      order.paymentStatus === 'unpaid');

  const handlePayWithApiPay = async () => {
    const targetId = String(order.orderCode || order.orderId || order.id || '');
    if (!targetId || openingApiPay) return;
    setOpeningApiPay(true);
    try {
      let payUrl = order.apipayPayUrl || '';
      if (!payUrl) {
        const fns = getFunctions(app, 'asia-southeast1');
        const createApiPayCheckout = httpsCallable(fns, 'createApiPayCheckout');
        const res: any = await createApiPayCheckout({
          orderId: targetId,
          amount: Number(order.totalAmount || 0),
        });
        payUrl = res?.data?.payUrl || '';
      }
      if (!payUrl) {
        throw new Error('Không nhận được đường dẫn thanh toán từ ApiPay.');
      }
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      try {
        await WebBrowser.openBrowserAsync(payUrl, {
          presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
          controlsColor: '#9C7156',
        });
      } catch {
        await Linking.openURL(payUrl);
      }
      // Kiểm tra trạng thái ApiPay ngay khi đóng cửa sổ thanh toán để hủy đơn luôn nếu khách đã bấm Hủy
      try {
        fetch('https://tiemnhagom.vn/api/apipay-status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: targetId }),
        }).catch(() => {});
      } catch {}
    } catch (err: any) {
      Alert.alert('Lỗi thanh toán', err?.message || 'Không thể mở Cổng thanh toán ApiPay.');
    } finally {
      setOpeningApiPay(false);
    }
  };

  const handleCancelUnpaidFromDetail = () => {
    const targetId = String(order.orderCode || order.orderId || order.id || '');
    if (!targetId || cancellingUnpaid) return;
    Alert.alert(
      'Hủy thanh toán',
      'Bạn có chắc muốn hủy thanh toán và hủy đơn hàng này không?',
      [
        { text: 'Tiếp tục thanh toán', style: 'cancel' },
        {
          text: 'Hủy thanh toán',
          style: 'destructive',
          onPress: async () => {
            setCancellingUnpaid(true);
            try {
              await fetch('https://tiemnhagom.vn/api/cancel-unpaid-order', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderId: targetId, reason: 'user_cancelled' }),
              });
            } catch (e) {
              console.warn('[OrderDetail] Cancel unpaid error:', e);
            } finally {
              setCancellingUnpaid(false);
            }
          },
        },
      ]
    );
  };

  const canCancelProcessing =
    !isCancelled &&
    !isCompleted &&
    !isShipping &&
    !isAwaitingPayment &&
    !isInStore;

  const handleCancelProcessingOrder = () => {
    const targetId = String(order.orderCode || order.orderId || order.id || '');
    if (!targetId || cancellingUnpaid) return;
    Alert.alert(
      'Hủy đơn hàng',
      'Bạn có chắc chắn muốn hủy đơn hàng này không?',
      [
        { text: 'Giữ lại đơn', style: 'cancel' },
        {
          text: 'Xác nhận hủy',
          style: 'destructive',
          onPress: async () => {
            setCancellingUnpaid(true);
            try {
              const res = await cancelProcessingOrder(targetId, 'Khách hàng tự hủy đơn hàng');
              if (!res.success) {
                Alert.alert('Không thể hủy', res.error || 'Vui lòng liên hệ Tiệm Nhà Gốm để được hỗ trợ.');
              } else {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
              }
            } finally {
              setCancellingUnpaid(false);
            }
          },
        },
      ]
    );
  };

  const Colors = useThemeColor();
  const isDark = Colors.cardBackground !== '#FFFFFF';
  const styles = useMemo(() => getStyles(Colors, isDark), [Colors, isDark]);

  // Gợi ý đánh giá ứng dụng trên Store (tối đa 1 lần / 60 ngày) khi khách xem đơn hàng đã hoàn tất
  useEffect(() => {
    if (!firestoreOrder || !isCompleted) return;
    const timer = setTimeout(() => {
      promptStoreReviewIfEligible();
    }, 2000);
    return () => clearTimeout(timer);
  }, [firestoreOrder, isCompleted]);

  return (
    <Animated.View style={[styles.safeArea, pageStyle]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor="transparent" translucent />

      <Header
        title={t('orderDetailTitle') || 'Chi tiết đơn hàng'}
        showBack={true}
        showCart={false}
        showSearch={false}
        scrollY={scrollY}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: 12 },
        ]}
        onScroll={(e) => setScrollY(e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={16}
      >
        {/* ================= 1. THẺ TRẠNG THÁI & MÃ ĐƠN HÀNG (MODERN CERAMIC CARD) ================= */}
        <View style={{ paddingHorizontal: 16, marginBottom: 16 }}>
          <View style={styles.orderStatusCard}>
            {/* Hàng 1: Icon trạng thái trong vòng tròn pastel gốm + Tiêu đề trạng thái + Thời gian */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 }}>
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 24,
                  backgroundColor: isCancelled
                    ? (isDark ? 'rgba(192, 57, 43, 0.18)' : '#FBEAE7')
                    : isAwaitingPayment
                    ? (isDark ? '#352B1E' : '#F5E4C4')
                    : (isDark ? '#33281D' : '#F4E4CE'),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {isShipping ? (
                  <MaterialCommunityIcons name="truck-delivery" size={24} color="#9C7156" />
                ) : (
                  <Ionicons
                    name={
                      isCancelled
                        ? 'close-circle'
                        : isAwaitingPayment
                        ? 'time'
                        : isCompleted
                        ? 'checkmark-circle'
                        : 'cube'
                    }
                    size={24}
                    color={isCancelled ? BRAND.danger : '#9C7156'}
                  />
                )}
              </View>

              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.statusStateTitle,
                    { marginBottom: 3, fontSize: 20 },
                    isCancelled && { color: BRAND.danger },
                    isAwaitingPayment && { color: '#9C7156' },
                  ]}
                  numberOfLines={1}
                >
                  {isCancelled
                    ? t('statusCancelledTitle') || 'Đã hủy'
                    : isAwaitingPayment
                    ? 'Chờ thanh toán'
                    : isCompleted
                    ? t('statusCompletedTitle') || 'Hoàn tất'
                    : isShipping
                    ? t('statusShippingTitle') || 'Đang giao hàng'
                    : t('statusProcessingTitle') || 'Đang xử lý'}
                </Text>
                <Text style={styles.statusCardDateSub} numberOfLines={1}>
                  {t('orderDateLabel') || 'Thời gian đặt'}: {formatFullDateTime(order.orderDate)}
                </Text>
              </View>
            </View>

            {/* Hàng 2: Thanh Mã đơn hàng nguyên vẹn không cắt cụt + nút Copy */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={handleCopyCode}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: isDark ? '#1E1E1E' : '#FAF7F2',
                borderRadius: 14,
                paddingHorizontal: 14,
                paddingVertical: 11,
                borderWidth: isDark ? 0 : 1,
                borderColor: '#EFE6DA',
                marginBottom: isCancelled && !order.cancelReason ? 0 : 16,
              }}
            >
              <Text style={{ fontSize: 12.5, fontWeight: '600', color: isDark ? '#9E968D' : BRAND.mutedText, marginRight: 10 }}>
                {t('orderCode') || 'Mã đơn hàng'}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, justifyContent: 'flex-end' }}>
                <Text
                  style={[styles.statusCardCodeText, { flexShrink: 1, textAlign: 'right' }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {order.orderCode || order.orderId || order.id}
                </Text>
                <Ionicons
                  name="copy-outline"
                  size={16}
                  color={isDark ? '#E8CCB2' : '#9C7156'}
                  style={{ marginLeft: 7, flexShrink: 0 }}
                />
              </View>
            </TouchableOpacity>

            {/* Lý do hủy (nếu đơn đã hủy) */}
            {isCancelled && order.cancelReason ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  backgroundColor: isDark ? 'rgba(192, 57, 43, 0.12)' : '#FDF4F2',
                  borderRadius: 12,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                }}
              >
                <Ionicons name="information-circle-outline" size={16} color={BRAND.danger} />
                <Text style={{ flex: 1, fontSize: 12.5, color: isDark ? '#F5B7B1' : '#9C4221', lineHeight: 18 }}>
                  {order.cancelReason}
                </Text>
              </View>
            ) : null}

            {/* Nút Thanh toán ApiPay (chỉ hiện khi Chờ thanh toán) */}
            {isAwaitingPayment && (
              <View style={{ marginBottom: 16, gap: 10 }}>
                <TouchableOpacity
                  style={{
                    width: '100%',
                    height: 46,
                    paddingHorizontal: 20,
                    borderRadius: 999,
                    backgroundColor: '#9C7156',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexDirection: 'row',
                    gap: 8,
                  }}
                  activeOpacity={0.85}
                  disabled={openingApiPay}
                  onPress={handlePayWithApiPay}
                >
                  {openingApiPay ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="qr-code-outline" size={18} color="#FFFFFF" />
                  )}
                  <Text style={{ fontSize: 14.5, fontWeight: '700', color: '#FFFFFF' }}>
                    {openingApiPay ? 'Đang mở trang ApiPay...' : 'Thanh toán ngay qua ApiPay'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={{
                    width: '100%',
                    height: 42,
                    paddingHorizontal: 20,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: isDark ? 'rgba(192, 57, 43, 0.45)' : '#E5C4B6',
                    backgroundColor: isDark ? 'rgba(192, 57, 43, 0.12)' : '#FFF9F7',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexDirection: 'row',
                    gap: 6,
                  }}
                  activeOpacity={0.8}
                  disabled={cancellingUnpaid}
                  onPress={handleCancelUnpaidFromDetail}
                >
                  {cancellingUnpaid ? (
                    <ActivityIndicator size="small" color="#C0392B" />
                  ) : (
                    <Ionicons name="close-circle-outline" size={16} color="#C0392B" />
                  )}
                  <Text style={{ fontSize: 13.5, fontWeight: '600', color: '#C0392B' }}>
                    {cancellingUnpaid ? 'Đang hủy...' : 'Hủy thanh toán'}
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Hàng 3: Timeline tiến trình 3 bước có nhãn rõ ràng (Ẩn khi đơn đã hủy) */}
            {!isCancelled && (
              <View style={{ marginTop: 2 }}>
                <View style={[styles.timelineRow, { marginBottom: 8 }]}>
                  <View style={styles.timelineStepWrap}>
                    <View style={[styles.timelineIconCircle, styles.timelineIconCircleActive]}>
                      <Ionicons name="receipt" size={15} color="#FFFFFF" />
                    </View>
                  </View>
                  <View style={[styles.timelineTrackLine, (isShipping || isCompleted) && styles.timelineTrackLineActive]} />
                  <View style={styles.timelineStepWrap}>
                    <View style={[styles.timelineIconCircle, (isShipping || isCompleted) && styles.timelineIconCircleActive]}>
                      <Ionicons name="cube" size={15} color={isShipping || isCompleted ? '#FFFFFF' : '#A3998F'} />
                    </View>
                  </View>
                  <View style={[styles.timelineTrackLine, isCompleted && styles.timelineTrackLineActive]} />
                  <View style={styles.timelineStepWrap}>
                    <View style={[styles.timelineIconCircle, isCompleted && styles.timelineIconCircleActive]}>
                      <Ionicons name="checkmark-circle" size={17} color={isCompleted ? '#FFFFFF' : '#A3998F'} />
                    </View>
                  </View>
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 2 }}>
                  <Text style={{ fontSize: 11.5, fontWeight: '600', color: '#9C7156' }}>
                    {isAwaitingPayment ? 'Chờ thanh toán' : 'Tiếp nhận'}
                  </Text>
                  <Text style={{ fontSize: 11.5, fontWeight: (isShipping || isCompleted) ? '600' : '500', color: (isShipping || isCompleted) ? '#9C7156' : '#9E968D' }}>
                    Đóng gói & Giao
                  </Text>
                  <Text style={{ fontSize: 11.5, fontWeight: isCompleted ? '600' : '500', color: isCompleted ? '#9C7156' : '#9E968D' }}>
                    Hoàn tất
                  </Text>
                </View>
              </View>
            )}
          </View>
        </View>

        {/* ================= 2B. THẺ THÔNG TIN VẬN CHUYỂN (MỞ TRANG TRACKING CHI TIẾT) ================= */}
        {!isCancelled && !isInStore && (
          <View style={styles.sectionBlock}>
            <TouchableOpacity
              activeOpacity={0.82}
              onPress={() =>
                router.push({
                  pathname: '/order-tracking' as any,
                  params: { orderId: order.id },
                })
              }
              style={[
                styles.infoCard,
                {
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                },
              ]}
            >
              <View style={{ flex: 1, gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: BRAND.textPrimary }}>
                    {t('shippingInfoTitle') || 'Thông tin vận chuyển'}
                  </Text>
                  <Ionicons name="chevron-forward" size={18} color={BRAND.mutedText} />
                </View>

                {(order.shippingCarrier || order.carrier || order.trackingCode) ? (
                  <Text style={{ fontSize: 12.5, color: BRAND.mutedText }} numberOfLines={1}>
                    {[order.shippingCarrier || order.carrier, order.trackingCode].filter(Boolean).join(': ')}
                  </Text>
                ) : null}

                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 4 }}>
                  <MaterialCommunityIcons
                    name="truck-delivery-outline"
                    size={19}
                    color="#9C7156"
                    style={{ marginTop: 1 }}
                  />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{ fontSize: 13.5, fontWeight: '700', color: '#9C7156', lineHeight: 19 }}
                      numberOfLines={2}
                    >
                      {order.trackingLatestStatus ||
                        (isCompleted
                          ? 'Giao hàng thành công'
                          : isShipping
                          ? 'Đơn hàng đang trên đường giao đến bạn'
                          : isAwaitingPayment
                          ? 'Chờ xác nhận thanh toán'
                          : 'Tiệm đang kiểm tra & đóng gói chống sốc 3 lớp')}
                    </Text>
                    <Text style={{ fontSize: 11.5, color: BRAND.mutedText, marginTop: 2 }}>
                      {formatShortPickupTime(order.trackingLatestTime || order.trackingUpdatedAt || order.orderDate)}
                    </Text>
                  </View>
                </View>
              </View>
            </TouchableOpacity>
          </View>
        )}

        {/* ================= 3. THẺ 2: HÌNH THỨC NHẬN HÀNG ================= */}
        <View style={styles.sectionBlock}>
          {/* Tiêu đề phân khu có icon */}
          <View style={styles.sectionHeaderRow}>
            {isPickup || isInStore ? (
              <Ionicons
                name={isPickup ? 'storefront-outline' : 'bag-handle-outline'}
                size={20}
                color={BRAND.textPrimary}
                style={{ marginRight: 6 }}
              />
            ) : (
              <MaterialCommunityIcons
                name="truck-delivery-outline"
                size={22}
                color={BRAND.textPrimary}
                style={{ marginRight: 6 }}
              />
            )}
            <Text style={styles.sectionHeaderTitle}>
              {isPickup
                ? t('pickupPurchase') || 'Tự đến lấy'
                : isInStore
                ? t('inStorePurchase') || 'Mua tại cửa hàng'
                : t('deliveryPurchase') || 'Giao tận nơi'}
            </Text>
          </View>

          {/* Card thông tin địa chỉ giao / chi nhánh */}
          <View style={styles.infoCard}>
            <Text style={styles.storeBranchNameTitle}>
              {isPickup || isInStore
                ? (order.storeName || 'Tiệm Nhà Gốm - 37 Nguyễn Duy')
                : (order.shippingAddress?.fullName
                    ? `${order.shippingAddress.fullName}${order.shippingAddress?.phone ? ` • ${order.shippingAddress.phone}` : ''}`
                    : (t('shippingAddressTitle') || 'Địa chỉ giao hàng'))}
            </Text>

            <View style={[styles.storeAddressRow, isInStore && { marginBottom: 0 }]}>
              <Ionicons name="location-outline" size={16} color={BRAND.mutedText} style={{ marginRight: 4, marginTop: 2 }} />
              <Text style={styles.storeAddressText}>
                {isPickup || isInStore
                  ? (order.storeAddress || '37 Nguyễn Duy, Phường Gia Định, TP.HCM')
                  : (order.shippingAddress?.address || order.storeAddress || 'Chưa có địa chỉ giao hàng')}
              </Text>
            </View>

            {!isInStore && (
              <>
                <Text style={styles.expectedTimeTitle}>{t('expectedReceiveTitle') || 'Dự kiến nhận hàng'}</Text>
                <View style={styles.expectedTimeRow}>
                  <Ionicons name="time-outline" size={16} color={BRAND.textPrimary} style={{ marginRight: 5 }} />
                  <Text style={styles.expectedTimeVal}>
                    {order.expectedTime ||
                      (isPickup
                        ? `15 - 30 ${t('minutesUnit') || 'phút'}`
                        : order.shippingMethod === 'express_2h' || order.shippingMethod === 'express_4h'
                        ? (t('estimatedTime26m') || 'Sau 2 - 4 giờ')
                        : `2 - 3 ${t('businessDaysUnit') || 'ngày làm việc'}`)}
                  </Text>
                </View>
              </>
            )}
          </View>
        </View>

        {/* ================= 4. THẺ 3: THỜI GIAN ĐẾN LẤY HÀNG / GIAO HÀNG ================= */}
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionHeaderTitleNoIcon}>
            {isPickup ? t('pickupTimeLabel') || 'Thời gian đến lấy hàng' : t('orderDateLabel') || 'Thời gian đặt hàng'}
          </Text>

          <View style={styles.timePillCard}>
            <Ionicons name="time-outline" size={18} color={BRAND.textPrimary} style={{ marginRight: 8 }} />
            <Text style={styles.timePillText}>{formatShortPickupTime(order.orderDate)}</Text>
          </View>
        </View>

        {/* ================= 5. THẺ 4: DANH SÁCH MÓN ĐÃ ĐẶT ================= */}
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionHeaderTitleNoIcon}>{t('itemsSectionTitle') || 'Sản phẩm'}</Text>

          <View style={styles.itemsListContainer}>
            {order.items?.map((item: any, idx: number) => {
              const itemImg = resolveItemImage(item, productsCatalog);

              return (
                <View key={item.id || idx} style={styles.itemDetailCard}>
                  {/* Thumbnail ảnh sản phẩm / biến thể chuẩn xác 100% */}
                  <Image
                    source={{ uri: itemImg }}
                    style={styles.itemCardThumb}
                    contentFit="cover"
                    transition={150}
                    cachePolicy="disk"
                    recyclingKey={itemImg}
                  />

                  {/* Chi tiết tên, phân loại, số lượng */}
                  <View style={styles.itemCardCenter}>
                    <Text style={styles.itemCardName} numberOfLines={2}>
                      {item.name}
                    </Text>

                    {Boolean(getVariantDisplayLabel(item)) && (
                      <Text style={styles.itemCardVariant}>
                        {getVariantDisplayLabel(item)}
                      </Text>
                    )}

                    <Text style={styles.itemCardQuantity}>x {item.quantity || 1}</Text>
                  </View>

                  {/* Giá tiền của món */}
                  <Text style={styles.itemCardPrice}>
                    {formatDisplayPrice((item.price || 0) * (item.quantity || 1))}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>

        {/* ================= 6. THẺ 5: ƯU ĐÃI ================= */}
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionHeaderTitleNoIcon}>{t('dealsSectionTitle') || 'Ưu đãi'}</Text>

          <View style={styles.voucherCard}>
            <Ionicons name="gift-outline" size={22} color={BRAND.textPrimary} style={{ marginRight: 10 }} />
            <Text style={styles.voucherCodeText} numberOfLines={1}>
              {appliedVoucherText}
            </Text>
          </View>
        </View>

        {/* ================= 7. THẺ 6: PHƯƠNG THỨC THANH TOÁN ================= */}
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionHeaderTitleNoIcon}>{t('paymentMethodSectionTitle') || 'Phương thức thanh toán'}</Text>

          <View style={styles.paymentMethodCard}>
            {/* Icon phương thức thanh toán dạng vòng tròn pastel men gốm */}
            <View style={[styles.paymentIconWrap, { backgroundColor: isDark ? '#33281D' : '#F4E4CE' }]}>
              <Ionicons
                name={
                  String(order.paymentMethod || '').toLowerCase().includes('momo')
                    ? 'wallet'
                    : ['banking', 'bank', 'transfer', 'chuyển khoản', 'vnpay'].some((k) =>
                        String(order.paymentMethod || '').toLowerCase().includes(k)
                      )
                    ? 'qr-code'
                    : 'cash'
                }
                size={20}
                color={isDark ? '#E8CCB2' : '#7C5332'}
              />
            </View>
            <Text style={styles.paymentMethodText}>
              {(() => {
                const raw = String(order.paymentMethod || '').trim();
                const lower = raw.toLowerCase();
                if (lower === 'banking' || lower === 'bank_transfer' || lower === 'transfer' || lower.includes('chuyển khoản')) {
                  return t('bankTransfer') || 'Chuyển khoản ngân hàng';
                }
                if (lower === 'cod' || lower.includes('nhận hàng') || lower === 'cash') {
                  return t('codPayment') || 'Thanh toán khi nhận hàng (COD)';
                }
                if (lower === 'vnpay') return 'VNPay';
                if (lower === 'momo') return 'MoMo';
                return raw || (t('codPayment') || 'Thanh toán khi nhận hàng (COD)');
              })()}
            </Text>
          </View>
        </View>

        {/* ================= 8. THẺ 7: CHI TIẾT THANH TOÁN & ĐIỂM THƯỞNG ================= */}
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionHeaderTitleNoIcon}>{t('paymentDetailsSectionTitle') || 'Chi tiết thanh toán'}</Text>

          <View style={styles.billBreakdownWrap}>
            {/* Tạm tính */}
            <View style={styles.billLineRow}>
              <Text style={styles.billLineLabel}>{t('subtotalLabel') || 'Tạm tính'}</Text>
              <Text style={styles.billLineVal}>
                {formatDisplayPrice(order.subtotal || order.totalAmount + (order.discountAmount || 0))}
              </Text>
            </View>

            {/* Ưu đãi (nếu có) */}
            {Boolean(order.discountAmount) && (
              <View style={styles.billLineRow}>
                <Text style={styles.billLineLabel}>{t('dealsSectionTitle') || 'Ưu đãi'}</Text>
                <Text style={[styles.billLineVal, styles.discountVal]}>
                  -{formatDisplayPrice(order.discountAmount)}
                </Text>
              </View>
            )}

            {/* Phí giao hàng (nếu có) */}
            {Boolean(order.shippingFee) && (
              <View style={styles.billLineRow}>
                <Text style={styles.billLineLabel}>{t('shippingFeeLabel') || 'Phí giao hàng'}</Text>
                <Text style={styles.billLineVal}>
                  {formatDisplayPrice(order.shippingFee)}
                </Text>
              </View>
            )}

            {/* Tổng tiền thanh toán to đậm */}
            <View style={styles.totalPaymentRow}>
              <View>
                <Text style={styles.totalPaymentLabel}>{t('totalPaymentLabel') || 'Tổng tiền thanh toán'}</Text>
                <Text style={styles.vatSubtext}>{t('vatIncludedNotice') || '(Giá đã bao gồm VAT)'}</Text>
              </View>
              <Text style={styles.totalPaymentAmount}>
                {formatDisplayPrice(order.totalAmount)}
              </Text>
            </View>

            {/* Dòng tích điểm gốm */}
            {!isCancelled && earnedPoints > 0 && (
              <View style={styles.rewardPointsLine}>
                <Ionicons
                  name={isCompleted ? "checkmark-circle" : "time-outline"}
                  size={17}
                  color={BRAND.primary}
                  style={{ marginRight: 6 }}
                />
                <Text style={styles.rewardPointsText}>
                  {isCompleted ? (
                    <>
                      {t('orderCompletedPointsAwarded') || 'Đơn hàng đã hoàn tất, bạn đã được tích lũy'}{' '}
                      <Text style={styles.rewardPointsBold}>
                        +{earnedPoints} {t('rewardPointsUnit') || 'Điểm gốm'}
                      </Text>!
                    </>
                  ) : (
                    <>
                      {t('rewardPointsNotice') || 'Bạn sẽ nhận được'}{' '}
                      <Text style={styles.rewardPointsBold}>
                        +{earnedPoints} {t('rewardPointsUnit') || 'Điểm gốm'}
                      </Text>{' '}
                      {t('rewardPointsSuffix') || 'sau khi đơn hàng được giao và hoàn tất thành công.'}
                    </>
                  )}
                </Text>
              </View>
            )}

            {/* Link hỗ trợ */}
            <TouchableOpacity
              style={styles.supportLinkTouch}
              activeOpacity={0.7}
              onPress={handleContactSupport}
            >
              <Text style={styles.supportLinkText}>{t('needSupportPrompt') || 'Bạn cần hỗ trợ?'}</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={{ height: Math.max(insets.bottom, 20) + 100 }} />
      </ScrollView>

      {/* Lớp phủ mờ dần đáy màn hình bên dưới các nút hành động */}
      <FadingBottomBackdrop />

      {/* ── THANH HÀNH ĐỘNG ĐÁY NỔI DẠNG VIÊN THUỐC (Thông minh theo trạng thái đơn, không trùng nút) ── */}
      <View
        style={[styles.bottomBarWrapper, { bottom: Math.max(insets.bottom, 14) }]}
        pointerEvents="box-none"
      >
        <View style={styles.bottomBarRow}>
          {isAwaitingPayment ? (
            <>
              <TouchableOpacity
                style={[styles.bottomReviewBtn, { borderColor: isDark ? 'rgba(192, 57, 43, 0.45)' : '#E5C4B6' }]}
                activeOpacity={0.82}
                disabled={cancellingUnpaid}
                onPress={handleCancelUnpaidFromDetail}
              >
                <Ionicons name="close-circle-outline" size={17} color="#C0392B" />
                <Text
                  style={[styles.bottomReviewBtnText, { color: '#C0392B' }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                >
                  Hủy đơn
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.bottomReorderBtn}
                activeOpacity={0.88}
                disabled={openingApiPay}
                onPress={handlePayWithApiPay}
              >
                {openingApiPay ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="qr-code-outline" size={18} color="#FFFFFF" />
                )}
                <Text
                  style={styles.bottomReorderBtnText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                >
                  Thanh toán ngay
                </Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              {isCompleted && (
                <TouchableOpacity
                  style={styles.bottomReviewBtn}
                  activeOpacity={0.82}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    setRatingModalVisible(true);
                  }}
                >
                  <Ionicons name="star-outline" size={17} color={isDark ? '#E8CCB2' : '#9C7156'} />
                  <Text
                    style={styles.bottomReviewBtnText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                  >
                    {t('reviewAction') || 'Đánh giá'}
                  </Text>
                </TouchableOpacity>
              )}

              {canCancelProcessing && (
                <TouchableOpacity
                  style={[styles.bottomReviewBtn, { borderColor: isDark ? 'rgba(192, 57, 43, 0.45)' : '#E5C4B6' }]}
                  activeOpacity={0.82}
                  disabled={cancellingUnpaid}
                  onPress={handleCancelProcessingOrder}
                >
                  {cancellingUnpaid ? (
                    <ActivityIndicator size="small" color="#C0392B" />
                  ) : (
                    <Ionicons name="close-circle-outline" size={17} color="#C0392B" />
                  )}
                  <Text
                    style={[styles.bottomReviewBtnText, { color: '#C0392B' }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                  >
                    {cancellingUnpaid ? 'Đang hủy...' : 'Hủy đơn'}
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={styles.bottomReorderBtn}
                activeOpacity={0.88}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                  handleReorder();
                }}
              >
                <Ionicons name="refresh-outline" size={18} color="#FFFFFF" />
                <Text
                  style={styles.bottomReorderBtnText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                >
                  {t('reorderAction') || 'Mua lại sản phẩm'}
                </Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>

      {/* ── MODAL ĐÁNH GIÁ ĐƠN HÀNG (5 SAO, HÌNH ẢNH THỰC TẾ & NHẬN XÉT) ── */}
      <AnimatedBottomSheetModal
        visible={ratingModalVisible}
        onClose={() => setRatingModalVisible(false)}
        contentStyle={styles.ratingSheetCard}
        avoidKeyboard
      >
        <View style={styles.modalHeaderRow}>
          <Text style={styles.modalHeaderTitle}>{t('reviewAction') || 'Đánh giá đơn hàng'}</Text>
          <ScalePressable onPress={() => setRatingModalVisible(false)} activeScale={0.88}>
            <Ionicons name="close" size={22} color={Colors.textPrimary} />
          </ScalePressable>
        </View>

        <Text style={styles.ratingSubtitle}>
          {t('reviewOrderPrompt').replace('{code}', String(order.orderCode || order.id))}
        </Text>

        {/* 5 sao đánh giá */}
        <View style={styles.starsRow}>
          {[1, 2, 3, 4, 5].map((star) => (
            <ScalePressable
              key={star}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setStarCount(star);
              }}
              activeScale={0.85}
              style={{ padding: 6 }}
            >
              <Ionicons
                name={star <= starCount ? 'star' : 'star-outline'}
                size={36}
                color={star <= starCount ? '#E5B869' : '#D1C7BD'}
              />
            </ScalePressable>
          ))}
        </View>

        {/* Tags cảm nhận */}
        <View style={styles.tagsWrap}>
          {(['reviewTag1', 'reviewTag2', 'reviewTag3', 'reviewTag4'] as const).map((tagKey) => {
            const isSelected = reviewTags.includes(tagKey);
            return (
              <ScalePressable
                key={tagKey}
                style={[styles.tagPill, isSelected && styles.tagPillActive]}
                activeScale={0.92}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  if (isSelected) {
                    setReviewTags(reviewTags.filter((item) => item !== tagKey));
                  } else {
                    setReviewTags([...reviewTags, tagKey]);
                  }
                }}
              >
                <Text style={[styles.tagText, isSelected && styles.tagTextActive]}>{t(tagKey)}</Text>
              </ScalePressable>
            );
          })}
        </View>

        {/* Đính kèm ảnh thực tế nhận thêm Điểm Gốm */}
        <View style={styles.reviewPhotosBlock}>
          <View style={styles.reviewBonusRow}>
            <Image
              source={require('../assets/images/icon_ceramic_point.png')}
              style={{ width: 16, height: 16 }}
              contentFit="contain"
            />
            <Text style={styles.reviewBonusText}>{t('reviewPointsBonusHint')}</Text>
          </View>

          <View style={styles.reviewPhotosList}>
            {reviewPhotos.map((uri, idx) => (
              <View key={idx} style={styles.reviewPhotoThumbWrap}>
                <Image source={{ uri }} style={styles.reviewPhotoThumb} contentFit="cover" />
                <TouchableOpacity
                  style={styles.removePhotoBtn}
                  onPress={() => setReviewPhotos((prev) => prev.filter((_, i) => i !== idx))}
                >
                  <Ionicons name="close" size={12} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            ))}

            {reviewPhotos.length < 3 && (
              <TouchableOpacity
                style={styles.addPhotoBtn}
                onPress={handlePickReviewPhoto}
                activeOpacity={0.8}
              >
                <Ionicons name="camera-outline" size={20} color="#9C7156" />
                <Text style={styles.addPhotoBtnText}>
                  {t('addReviewPhotoBtn').replace('{count}', String(reviewPhotos.length))}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Ô ghi chú cảm nhận */}
        <TextInput
          style={styles.reviewTextInput}
          placeholder={t('reviewPlaceholderText')}
          placeholderTextColor="#9E968D"
          multiline
          numberOfLines={3}
          value={reviewNote}
          onChangeText={setReviewNote}
        />

        <ScalePressable style={styles.submitReviewBtn} activeScale={0.96} onPress={handleSubmitRating}>
          <Text style={styles.submitReviewBtnText}>{t('reviewAction') || 'Gửi đánh giá'}</Text>
        </ScalePressable>
      </AnimatedBottomSheetModal>
    </Animated.View>
  );
}

const getStyles = (Colors: any, isDark: boolean) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: Colors.background,
    },

    // ── HEADER ──
    header: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      zIndex: 60,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingBottom: 10,
      backgroundColor: 'transparent',
      borderBottomWidth: 0,
    },
    headerTitleWrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    navHeaderTitle: {
      fontSize: 18,
      fontWeight: '700',
      color: Colors.textPrimary,
      letterSpacing: 0.3,
    },
    headerTitleText: {
      fontSize: 18,
      fontWeight: '700',
      color: '#FFFFFF',
    },

    // ── CUỘN NỘI DUNG ──
    scrollContent: {
      paddingBottom: 50,
    },

    // ── 1. HERO BANNER HẠNG HỘI VIÊN FULL TRÀN QUA HEADER ──
    heroBannerWrap: {
      height: 250,
      overflow: 'hidden',
    },
    heroFluidBackground: {
      flex: 1,
      paddingHorizontal: 20,
      justifyContent: 'center',
    },
    heroContentRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 20,
    },
    heroLeft: {
      justifyContent: 'center',
    },
    heroTierSub: {
      fontSize: 18,
      color: '#FFFFFF',
      fontWeight: '600',
      opacity: 0.9,
    },
    heroTierTitle: {
      fontSize: 28,
      fontWeight: '800',
      color: '#FFFFFF',
      letterSpacing: 0.5,
    },
    heroRight: {
      alignItems: 'flex-end',
      justifyContent: 'center',
    },
    heroBrandLogo: {
      width: 140,
      height: 52,
    },

    // ── 2. THẺ 1: TRẠNG THÁI & MÃ ĐƠN (OVERLAPPING CARD) ──
    overlapCardContainer: {
      marginTop: -38,
      paddingHorizontal: 16,
      zIndex: 10,
    },
    orderStatusCard: {
      backgroundColor: Colors.cardBackground,
      borderRadius: 20,
      padding: 18,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : BRAND.borderSoft,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: isDark ? 0 : 0.06,
      shadowRadius: 10,
      elevation: isDark ? 0 : 3,
    },
    statusCardTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      marginBottom: 10,
    },
    statusCardCodeLabel: {
      fontSize: 15,
      fontWeight: '700',
      color: Colors.textPrimary,
      marginBottom: 2,
    },
    statusCardDateSub: {
      fontSize: 12,
      color: isDark ? '#9E968D' : BRAND.mutedText,
    },
    copyCodeTouch: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : '#FAF8F5',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 12,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : BRAND.borderSoft,
    },
    statusCardCodeText: {
      fontSize: 13,
      fontWeight: '700',
      color: Colors.textPrimary,
      maxWidth: 130,
    },
    statusStateTitle: {
      fontSize: 20,
      fontWeight: '800',
      color: Colors.textPrimary,
      marginTop: 6,
      marginBottom: 16,
    },

    // Timeline
    timelineRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      marginBottom: 20,
    },
    timelineStepWrap: {
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 2,
    },
    timelineIconCircle: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: isDark ? '#2C2C2C' : '#EBE5DE',
      alignItems: 'center',
      justifyContent: 'center',
    },
    timelineIconCircleActive: {
      backgroundColor: BRAND.primary,
    },
    timelineTrackLine: {
      flex: 1,
      height: 2.5,
      backgroundColor: isDark ? '#2C2C2C' : '#EBE5DE',
      marginHorizontal: -4,
      zIndex: 1,
    },
    timelineTrackLineActive: {
      backgroundColor: BRAND.primary,
    },

    // Nút hành động
    statusActionsRow: {
      flexDirection: 'row',
      gap: 12,
    },
    reviewPillBtn: {
      flex: 1,
      height: 42,
      borderRadius: 21,
      borderWidth: isDark ? 0 : 1.2,
      borderColor: isDark ? 'transparent' : BRAND.warmBeige,
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : BRAND.cardWhite,
      alignItems: 'center',
      justifyContent: 'center',
    },
    reviewPillBtnText: {
      fontSize: 14,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    reorderPillBtn: {
      flex: 1,
      height: 42,
      borderRadius: 21,
      borderWidth: 1.2,
      borderColor: BRAND.primary,
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : '#FFFDF9',
      alignItems: 'center',
      justifyContent: 'center',
    },
    reorderPillBtnText: {
      fontSize: 14,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : BRAND.primary,
    },

    // ── PHÂN KHU CHUNG ──
    sectionBlock: {
      paddingHorizontal: 16,
      marginTop: 22,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 10,
    },
    sectionHeaderTitle: {
      fontSize: 15.5,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    sectionHeaderTitleNoIcon: {
      fontSize: 15.5,
      fontWeight: '700',
      color: Colors.textPrimary,
      marginBottom: 10,
    },

    // Card thông tin địa chỉ / chi nhánh
    infoCard: {
      backgroundColor: Colors.cardBackground,
      borderRadius: 20,
      padding: 16,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : BRAND.borderSoft,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0 : 0.04,
      shadowRadius: 6,
      elevation: isDark ? 0 : 2,
    },
    storeBranchNameTitle: {
      fontSize: 15.5,
      fontWeight: '700',
      color: Colors.textPrimary,
      marginBottom: 6,
    },
    storeAddressRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      marginBottom: 14,
    },
    storeAddressText: {
      fontSize: 13,
      color: isDark ? '#9E968D' : BRAND.mutedText,
      lineHeight: 18,
      flex: 1,
    },
    expectedTimeTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: Colors.textPrimary,
      marginBottom: 4,
    },
    expectedTimeRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    expectedTimeVal: {
      fontSize: 13,
      color: Colors.textPrimary,
    },

    // Thẻ thời gian viên thuốc
    timePillCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: Colors.cardBackground,
      borderRadius: 20,
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : BRAND.borderSoft,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0 : 0.03,
      shadowRadius: 5,
      elevation: isDark ? 0 : 1,
    },
    timePillText: {
      fontSize: 14,
      fontWeight: '600',
      color: Colors.textPrimary,
    },

    // ── DANH SÁCH MÓN ──
    itemsListContainer: {
      gap: 12,
    },
    itemDetailCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: Colors.cardBackground,
      borderRadius: 20,
      padding: 14,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : BRAND.borderSoft,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0 : 0.04,
      shadowRadius: 6,
      elevation: isDark ? 0 : 2,
    },
    itemCardThumb: {
      width: 68,
      height: 68,
      borderRadius: 12,
      marginRight: 14,
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : '#FAF8F5',
      overflow: 'hidden',
    },
    itemCardCenter: {
      flex: 1,
      justifyContent: 'center',
    },
    itemCardName: {
      fontSize: 14.5,
      fontWeight: '700',
      color: Colors.textPrimary,
      lineHeight: 20,
      marginBottom: 2,
    },
    itemCardVariant: {
      fontSize: 12.5,
      color: isDark ? '#9E968D' : BRAND.mutedText,
      marginBottom: 4,
    },
    itemCardQuantity: {
      fontSize: 13,
      fontWeight: '600',
      color: Colors.textPrimary,
    },
    itemCardPrice: {
      fontSize: 15,
      fontWeight: '700',
      color: Colors.textPrimary,
      marginLeft: 10,
    },

    // ── ƯU ĐÃI ──
    voucherCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: Colors.cardBackground,
      borderRadius: 20,
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : BRAND.borderSoft,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0 : 0.03,
      shadowRadius: 5,
      elevation: isDark ? 0 : 1,
    },
    voucherCodeText: {
      fontSize: 14,
      fontWeight: '700',
      color: Colors.textPrimary,
      flex: 1,
      letterSpacing: 0.3,
    },

    // ── PHƯƠNG THỨC THANH TOÁN ──
    paymentMethodCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: Colors.cardBackground,
      borderRadius: 20,
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : BRAND.borderSoft,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0 : 0.03,
      shadowRadius: 5,
      elevation: isDark ? 0 : 1,
    },
    paymentIconWrap: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 12,
    },
    paymentMethodText: {
      fontSize: 14.5,
      fontWeight: '700',
      color: Colors.textPrimary,
    },

    // ── CHI TIẾT THANH TOÁN ──
    billBreakdownWrap: {
      paddingTop: 4,
    },
    billLineRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 12,
    },
    billLineLabel: {
      fontSize: 14.5,
      color: isDark ? '#9E968D' : BRAND.mutedText,
    },
    billLineVal: {
      fontSize: 14.5,
      fontWeight: '600',
      color: Colors.textPrimary,
    },
    discountVal: {
      color: BRAND.danger,
      fontWeight: '700',
    },
    totalPaymentRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 6,
      marginBottom: 14,
    },
    totalPaymentLabel: {
      fontSize: 16,
      fontWeight: '700',
      color: Colors.textPrimary,
      marginBottom: 2,
    },
    vatSubtext: {
      fontSize: 12,
      color: isDark ? '#9E968D' : BRAND.mutedText,
    },
    totalPaymentAmount: {
      fontSize: 20,
      fontWeight: '800',
      color: Colors.textPrimary,
    },
    rewardPointsLine: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : '#FFFDF9',
      borderRadius: 16,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : BRAND.warmBeige,
      marginTop: 8,
      marginBottom: 18,
    },
    rewardPointsText: {
      fontSize: 13,
      color: Colors.textPrimary,
    },
    rewardPointsBold: {
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : BRAND.primary,
    },
    supportLinkTouch: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 6,
    },
    supportLinkText: {
      fontSize: 14.5,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : BRAND.primary,
      textDecorationLine: 'underline',
    },

    // ── MODAL ĐÁNH GIÁ ──
    modalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.6)',
      justifyContent: 'flex-end',
    },
    ratingSheetCard: {
      backgroundColor: Colors.cardBackground,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingHorizontal: 20,
      paddingTop: 16,
      paddingBottom: 36,
    },
    modalHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    modalHeaderTitle: {
      fontSize: 17,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    ratingSubtitle: {
      fontSize: 13.5,
      color: isDark ? '#9E968D' : BRAND.mutedText,
      marginTop: 6,
      marginBottom: 12,
    },
    starsRow: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 8,
      marginBottom: 16,
    },
    tagsWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 14,
    },
    tagPill: {
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 18,
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : '#FAF8F5',
      borderWidth: 1,
      borderColor: isDark ? 'transparent' : BRAND.borderSoft,
    },
    tagPillActive: {
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : '#FFFDF9',
      borderColor: BRAND.primary,
    },
    tagText: {
      fontSize: 12.5,
      color: isDark ? '#9E968D' : BRAND.mutedText,
    },
    tagTextActive: {
      color: BRAND.primary,
      fontWeight: '700',
    },
    reviewTextInput: {
      height: 72,
      borderRadius: 16,
      backgroundColor: isDark ? (Colors.surface || '#2C2C2C') : '#FAF8F5',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : BRAND.borderSoft,
      paddingHorizontal: 14,
      paddingVertical: 10,
      fontSize: 13.5,
      color: Colors.textPrimary,
      textAlignVertical: 'top',
      marginBottom: 16,
    },
    submitReviewBtn: {
      height: 48,
      borderRadius: 24,
      backgroundColor: BRAND.primary,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: isDark ? 0 : 0.16,
      shadowRadius: 8,
      elevation: isDark ? 0 : 3,
    },
    submitReviewBtnText: {
      fontSize: 15,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    bottomBarWrapper: {
      position: 'absolute',
      left: 16,
      right: 16,
      zIndex: 100,
    },
    bottomBarRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    bottomReviewBtn: {
      flex: 1,
      height: 52,
      borderRadius: 26,
      borderWidth: 1.5,
      borderColor: isDark ? '#3A3A3A' : '#E8CCB2',
      backgroundColor: isDark ? '#1C1C1C' : '#FFFFFF',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: isDark ? 0.35 : 0.08,
      shadowRadius: 8,
      elevation: 4,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingHorizontal: 18,
    },
    bottomReviewBtnText: {
      fontSize: 14.5,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : BRAND.primary,
      flexShrink: 1,
    },
    bottomReorderBtn: {
      flex: 1.35,
      height: 52,
      borderRadius: 26,
      backgroundColor: BRAND.primary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      paddingHorizontal: 20,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.16,
      shadowRadius: 8,
      elevation: 4,
    },
    bottomReorderBtnText: {
      fontSize: 14.5,
      fontWeight: '700',
      color: '#FFFFFF',
      flexShrink: 1,
    },
    reviewPhotosBlock: {
      marginBottom: 14,
    },
    reviewBonusRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 8,
    },
    reviewBonusText: {
      fontSize: 12,
      color: BRAND.primary,
      fontWeight: '600',
      flex: 1,
    },
    reviewPhotosList: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      flexWrap: 'wrap',
    },
    reviewPhotoThumbWrap: {
      width: 64,
      height: 64,
      borderRadius: 14,
      position: 'relative',
    },
    reviewPhotoThumb: {
      width: '100%',
      height: '100%',
      borderRadius: 14,
    },
    removePhotoBtn: {
      position: 'absolute',
      top: -5,
      right: -5,
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: '#2B2928',
      alignItems: 'center',
      justifyContent: 'center',
    },
    addPhotoBtn: {
      height: 64,
      paddingHorizontal: 14,
      borderRadius: 14,
      borderWidth: 1.2,
      borderStyle: 'dashed',
      borderColor: BRAND.primary,
      backgroundColor: isDark ? '#1E1E1E' : '#FAF8F5',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    addPhotoBtnText: {
      fontSize: 12.5,
      fontWeight: '700',
      color: BRAND.primary,
    },
  });
