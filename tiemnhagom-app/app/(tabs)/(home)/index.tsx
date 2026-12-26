// app/(tabs)/index.tsx
import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  ActivityIndicator,
  StatusBar,
  NativeSyntheticEvent,
  NativeScrollEvent,
  Dimensions,
  useWindowDimensions,
  Linking,
  Modal,
  Animated,
  Platform,
} from 'react-native';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Header } from '../../../src/components/Header';
import { BannerSlider, HERO_BANNER_HEIGHT, HERO_BANNER_OVERLAP } from '../../../src/components/BannerSlider';
import { ProductCard } from '../../../src/components/ProductCard';
import { FlashSaleCard } from '../../../src/components/FlashSaleCard';
import { fetchFlashSaleData, FlashSaleData } from '../../../src/services/flashSaleService';
import { ProductCardSkeleton } from '../../../src/components/ShimmerSkeleton';
import { CategoryChip } from '../../../src/components/CategoryChip';
import { CeramicCategoryIcon, resolveCeramicCategoryKey } from '../../../src/components/CeramicCategoryIcon';
import { AnimatedCenterModal } from '../../../src/components/AnimatedCenterModal';
import { ScalePressable } from '../../../src/components/ScalePressable';
import { LiquidGlass } from '../../../src/components/LiquidGlass';
import { LinearGradient } from 'expo-linear-gradient';
import {
  DEFAULT_CATEGORIES,
  getCategories,
  ProductCategoryItem,
  getCategoryDisplayName,
  getProducts,
  getCollections,
  getBestSellingProducts,
  getNewsArticles,
  CollectionItem,
  NewsArticle,
} from '../../../src/services/productService';
import { getUserOrders } from '../../../src/services/orderService';
import { syncUserLoyaltyAndVouchers, calculateCeramicPoints } from '../../../src/services/loyaltyService';
import { Product } from '../../../src/types';
import { useThemeColor, Colors } from '../../../src/constants/theme';
import { useAuth } from '../../../src/context/AuthContext';
import { useCart } from '../../../src/context/CartContext';
import { useSettings } from '../../../src/context/SettingsContext';
import { useRealtimeData } from '../../../src/context/RealtimeDataContext';
import { auth } from '../../../src/config/firebase';
import { trimImageMemory } from '../../../src/utils/memoryManager';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

// Đọc thời gian tạo sản phẩm (Timestamp / number / string) → ms, đồng bộ Web main.js
function parseCreatedTimeMs(p: any): number {
  const v = p?.createdAt ?? p?.created_at ?? p?.createdTime ?? p?.dateCreated;
  if (!v) return 0;
  try {
    if (typeof v === 'number') return v < 1e12 ? v * 1000 : v;
    if (typeof v === 'string') {
      const n = Date.parse(v);
      return isNaN(n) ? 0 : n;
    }
    if (typeof v.toMillis === 'function') return v.toMillis();
    if (typeof v.toDate === 'function') return v.toDate().getTime();
    if (typeof v.seconds === 'number') return v.seconds * 1000;
    if (typeof v._seconds === 'number') return v._seconds * 1000;
  } catch {}
  return 0;
}

// Ionicons đặc (filled) cho 6 danh mục cha — đồng bộ thiết kế vòng tròn pastel men gốm
const CATEGORY_ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  'Dining Decor': 'restaurant',
  'Teatime & Drinks': 'cafe',
  'Home Decor': 'flower',
  'Kitchenware': 'flame',
  'Lifestyle': 'sparkles',
  'Value Packs': 'gift',
  'Bàn ăn': 'restaurant',
  'Trà & Cà phê': 'cafe',
  'Trang trí': 'flower',
  'Dụng cụ': 'flame',
  'Phong cách': 'sparkles',
  'Combo': 'gift',
};

// Bảng màu pastel men gốm đồng bộ với Profile / Settings (Light & Dark)
const CATEGORY_THEME: Record<string, { lightBg: string; darkBg: string; lightColor: string; darkColor: string }> = {
  'Dining Decor': { lightBg: '#F4E4CE', darkBg: '#33281D', lightColor: '#7C5332', darkColor: '#E8CCB2' },
  'Teatime & Drinks': { lightBg: '#F5E4C4', darkBg: '#352B1E', lightColor: '#96681B', darkColor: '#F0D095' },
  'Home Decor': { lightBg: '#F3DFD6', darkBg: '#362722', lightColor: '#A64430', darkColor: '#E8B8A2' },
  'Kitchenware': { lightBg: '#EAE4DC', darkBg: '#2D2A27', lightColor: '#5E554C', darkColor: '#D5CBC0' },
  'Lifestyle': { lightBg: '#EDE5DC', darkBg: '#2F2A26', lightColor: '#66584A', darkColor: '#DCD0C4' },
  'Value Packs': { lightBg: '#F6DDD7', darkBg: '#382522', lightColor: '#B5482B', darkColor: '#EEA898' },
  'Bàn ăn': { lightBg: '#F4E4CE', darkBg: '#33281D', lightColor: '#7C5332', darkColor: '#E8CCB2' },
  'Trà & Cà phê': { lightBg: '#F5E4C4', darkBg: '#352B1E', lightColor: '#96681B', darkColor: '#F0D095' },
  'Trang trí': { lightBg: '#F3DFD6', darkBg: '#362722', lightColor: '#A64430', darkColor: '#E8B8A2' },
  'Dụng cụ': { lightBg: '#EAE4DC', darkBg: '#2D2A27', lightColor: '#5E554C', darkColor: '#D5CBC0' },
  'Phong cách': { lightBg: '#EDE5DC', darkBg: '#2F2A26', lightColor: '#66584A', darkColor: '#DCD0C4' },
  'Combo': { lightBg: '#F6DDD7', darkBg: '#382522', lightColor: '#B5482B', darkColor: '#EEA898' },
};

// Icon → emoji mapping đồng bộ từ tab danh mục
const CATEGORY_EMOJI: Record<string, string> = {
  'all': '🏷️',
  'Dining Decor': '🍜',
  'Teatime & Drinks': '🍵',
  'Home Decor': '🌸',
  'Kitchenware': '🔥',
  'Lifestyle': '✨',
  'Value Packs': '🎁',
  'Bàn ăn': '🍜',
  'Trà & Cà phê': '🍵',
  'Trang trí': '🌸',
  'Dụng cụ': '🔥',
  'Phong cách': '✨',
  'Combo': '🎁',
};

// Màu nền gốm men mộc chuẩn Brand Guidelines Tiệm Nhà Gốm
const CATEGORY_BG: Record<string, string> = {
  'all': '#F3ECE3',
  'Dining Decor': '#F7EFE6',
  'Teatime & Drinks': '#F4EAE0',
  'Home Decor': '#FBF6F0',
  'Kitchenware': '#EFE4D8',
  'Lifestyle': '#F5ECE3',
  'Value Packs': '#EEDECF',
  'Bàn ăn': '#F7EFE6',
  'Trà & Cà phê': '#F4EAE0',
  'Trang trí': '#FBF6F0',
  'Dụng cụ': '#EFE4D8',
  'Phong cách': '#F5ECE3',
  'Combo': '#EEDECF',
};

// Cấu hình 4 hạng thành viên đồng bộ chuẩn xác từ Website & Tab Ưu đãi
const MEMBERSHIP_TIERS = [
  { id: 'null', name: 'Gốm Mộc', badge: '🪵', min: 0, color: '#8A5A2B' },
  { id: 'new', name: 'Gốm Nung', badge: '🔥', min: 3000000, color: '#DC2626' },
  { id: 'mem', name: 'Gốm Men', badge: '✨', min: 10000000, color: '#CA8A04' },
  { id: 'vip', name: 'Gốm Độc Bản', badge: '👑', min: 25000000, color: '#EF4444' },
];

// Đồng hồ đếm ngược Flash Sale tách riêng để không re-render toàn bộ HomeScreen mỗi giây
const HomeFlashSaleCountdown = React.memo(function HomeFlashSaleCountdown({
  targetTimeMs,
  styles,
}: {
  targetTimeMs: number | null;
  styles: any;
}) {
  const [time, setTime] = useState({ d: '00', h: '00', m: '00', s: '00' });

  useEffect(() => {
    if (!targetTimeMs) return;
    const pad = (n: number) => String(n).padStart(2, '0');
    const tick = () => {
      const diff = Math.max(0, targetTimeMs - Date.now());
      setTime({
        d: pad(Math.floor(diff / (1000 * 60 * 60 * 24))),
        h: pad(Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))),
        m: pad(Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60))),
        s: pad(Math.floor((diff % (1000 * 60)) / 1000)),
      });
    };
    tick();
    const iv = setInterval(tick, 1000);
    return () => clearInterval(iv);
  }, [targetTimeMs]);

  return (
    <View style={styles.homeFsDarkTimerRow}>
      {[
        { v: time.d, u: 'NGÀY' },
        { v: time.h, u: 'GIỜ' },
        { v: time.m, u: 'PHÚT' },
        { v: time.s, u: 'GIÂY' },
      ].map((tile) => (
        <View key={tile.u} style={styles.homeFsDarkTile}>
          <Text style={styles.homeFsDarkNum}>{tile.v}</Text>
          <Text style={styles.homeFsDarkUnit}>{tile.u}</Text>
        </View>
      ))}
    </View>
  );
});

export default function HomeScreen() {
  const Colors = useThemeColor();
  const isDark = Colors.cardBackground !== '#FFFFFF';
  const styles = useMemo(() => getStyles(Colors, isDark), [Colors, isDark]);
  const router = useRouter();
  const { user, userProfile } = useAuth();
  const { cartCount } = useCart();
  const { t } = useSettings();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [categories, setCategories] = useState<ProductCategoryItem[]>(DEFAULT_CATEGORIES);
  const { products, news: realtimeNews, loadingProducts } = useRealtimeData();
  const [selectedSubCategory, setSelectedSubCategory] = useState<string>('');
  const [bestSellers, setBestSellers] = useState<Product[]>([]);
  const [newArrivals, setNewArrivals] = useState<Product[]>([]);
  const [featuredProducts, setFeaturedProducts] = useState<Product[]>([]);
  const [newsArticles, setNewsArticles] = useState<NewsArticle[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('all');

  // Xác định trạng thái đăng nhập thực tế (đồng bộ từ user, userProfile và Firebase Auth)
  const isLoggedIn = Boolean(user || userProfile || auth.currentUser);
  const effectiveUid = user?.uid || userProfile?.uid || auth.currentUser?.uid;

  // Tính toán dữ liệu người dùng thực tế (chi tiêu, điểm, hạng)
  const [totalSpent, setTotalSpent] = useState<number>(() => Number(userProfile?.totalSpent || (userProfile as any)?.spentTotal || 0));
  const [redeemedPoints, setRedeemedPoints] = useState<number>(() => Number((userProfile as any)?.redeemedPoints || 0));

  useEffect(() => {
    let isCancelled = false;
    if (effectiveUid) {
      syncUserLoyaltyAndVouchers(effectiveUid, userProfile)
        .then((res) => {
          if (!isCancelled) {
            setRedeemedPoints(res.redeemedPoints);
            setTotalSpent(res.totalSpent);
          }
        })
        .catch(() => {
          if (!isCancelled) {
            setTotalSpent(Number(userProfile?.totalSpent || (userProfile as any)?.spentTotal || 0));
          }
        });
    } else {
      setTotalSpent(0);
      setRedeemedPoints(0);
    }
    return () => {
      isCancelled = true;
    };
  }, [effectiveUid, userProfile]);

  // Nạp dữ liệu Flash Sale 12.12 cho khối Trang chủ
  const [homeFlashSale, setHomeFlashSale] = useState<FlashSaleData | null>(null);
  const [homeFsSubCat, setHomeFsSubCat] = useState<string>('all');

  useEffect(() => {
    let mounted = true;
    fetchFlashSaleData('all')
      .then((data) => {
        if (mounted) setHomeFlashSale(data);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const homeFsTargetMs = useMemo(() => {
    const st = homeFlashSale?.status;
    const target = st ? (st.isUpcoming ? st.startTime : st.endTime) : null;
    return target ? target.getTime() : null;
  }, [homeFlashSale]);

  // Xác định hạng hội viên theo chi tiêu tích lũy thực tế
  let currentTier = MEMBERSHIP_TIERS[0];
  for (let i = MEMBERSHIP_TIERS.length - 1; i >= 0; i--) {
    if (totalSpent >= MEMBERSHIP_TIERS[i].min) {
      currentTier = MEMBERSHIP_TIERS[i];
      break;
    }
  }

  // Nếu userProfile đã được gán hạng cụ thể từ backend
  if (userProfile?.tier) {
    const t = userProfile.tier.toLowerCase();
    if (t.includes('vip') || t.includes('độc bản') || t.includes('doc ban')) currentTier = MEMBERSHIP_TIERS[3];
    else if (t.includes('mem') || t.includes('men')) currentTier = MEMBERSHIP_TIERS[2];
    else if (t.includes('new') || t.includes('nung')) currentTier = MEMBERSHIP_TIERS[1];
  }

  // Cứ 10.000đ = 1 điểm + điểm danh 7 ngày + quà tặng điểm, trừ điểm đã dùng
  const points = calculateCeramicPoints(totalSpent, userProfile, redeemedPoints);

  const displayName =
    userProfile?.displayName ||
    userProfile?.name ||
    userProfile?.fullName ||
    user?.displayName ||
    auth.currentUser?.displayName ||
    (userProfile?.email ? userProfile.email.split('@')[0] : '') ||
    (user?.email ? user.email.split('@')[0] : '') ||
    userProfile?.phone ||
    'Khách hàng thân thiết';

  const avatarUrl =
    userProfile?.photoURL ||
    userProfile?.avatar ||
    user?.photoURL ||
    auth.currentUser?.photoURL ||
    '';

  // Modal dịch vụ (Hoa / Decor / Về Tiệm)
  const [serviceModal, setServiceModal] = useState<{
    visible: boolean;
    type: 'flower' | 'event' | 'about';
  }>({
    visible: false,
    type: 'flower',
  });

  const loadData = useCallback(async () => {
    try {
      const [colRes, catRes] = await Promise.allSettled([
        getCollections(),
        getCategories(),
      ]);

      if (colRes.status === 'fulfilled') {
        setCollections(colRes.value);
      }
      if (catRes.status === 'fulfilled' && catRes.value.length > 0) {
        setCategories(catRes.value);
      }
    } catch (e) {
      console.warn('Lỗi load home: ' + String(e));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    // Memory cache preserved on mount for smooth scroll
  }, [loadData]);

  useEffect(() => {
    // Derive bestSellers and featuredProducts from realtime products
    if (products.length > 0) {
      const inStock = products.filter((p: any) => {
        const stock = Number(p.stock ?? 0);
        return stock > 0 && !p.manualOutOfStock && !p.isOutOfStock;
      });
      const best = inStock
        .filter((p: any) => Number(p.sold || 0) >= 5 || Boolean(p.isBestSeller))
        .sort((a, b) => Number(b.sold || 0) - Number(a.sold || 0));
      setBestSellers(best.slice(0, 14));
      const newest = [...inStock].sort(
        (a: any, b: any) => parseCreatedTimeMs(b) - parseCreatedTimeMs(a)
      );
      setNewArrivals(newest.slice(0, 14));
      
      const feat = products.filter((p) => (p.sale && p.sale > 0) || p.salePrice).slice(0, 6);
      setFeaturedProducts(feat.length > 0 ? feat : products.slice(0, 6));
    }
  }, [products]);

  useEffect(() => {
    if (realtimeNews.length > 0) {
      setNewsArticles(realtimeNews.slice(0, 6));
    }
  }, [realtimeNews]);

  useEffect(() => {
    if (!loadingProducts) {
      setLoading(false);
    }
  }, [loadingProducts]);

  const onRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  // Chiều cao banner full 100% viewport thực tế (khớp chuẩn cả màn hình 9:16 Android lẫn iPhone 19.5:9)
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [viewportHeight, setViewportHeight] = useState<number>(windowHeight);
  const effectiveHeight = viewportHeight > 0 ? viewportHeight : windowHeight;
  const HERO_HEIGHT = effectiveHeight + HERO_BANNER_OVERLAP;
  const SNAP_Y = Math.max(0, effectiveHeight - (insets.top + 58));

  const mainScrollRef = useRef<any>(null);
  const dragStartYRef = useRef(0);
  const scrollY = useRef(new Animated.Value(0)).current;

  const snapToContent = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    mainScrollRef.current?.scrollTo({ y: SNAP_Y, animated: true });
  }, [SNAP_Y]);

  const handleDragEndSnap = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const currentY = e.nativeEvent.contentOffset.y;
      if (currentY <= 4 || currentY >= SNAP_Y - 4) return;

      const velocityY = e.nativeEvent.velocity?.y ?? 0;
      // Chỉ can thiệp khi người dùng kéo chậm chưa đủ quán tính cho native snapToOffsets
      if (Math.abs(velocityY) < 0.35) {
        const startY = dragStartYRef.current;
        if (startY < 60 && currentY > 45) {
          mainScrollRef.current?.scrollTo({ y: SNAP_Y, animated: true });
        } else if (startY >= SNAP_Y - 80 && currentY < SNAP_Y - 45) {
          mainScrollRef.current?.scrollTo({ y: 0, animated: true });
        }
      }
    },
    [SNAP_Y]
  );
  // Tối ưu hiệu năng 60fps trên Android: Chỉ trigger re-render khi vượt qua các ngưỡng chuyển trạng thái,
  // tuyệt đối không gọi setState trên từng khung hình 16ms!
  const isHeaderScrolledRef = useRef(false);
  const [isHeaderScrolled, setIsHeaderScrolled] = useState(false);
  const isBannerPastRef = useRef(false);
  const [isBannerPast, setIsBannerPast] = useState(false);

  // Hiệu ứng kéo dãn khi kéo xuống (overscroll elastic zoom ra)
  const heroScale = scrollY.interpolate({
    inputRange: [-HERO_HEIGHT, 0],
    outputRange: [2.0, 1.0],
    extrapolateLeft: 'extend',
    extrapolateRight: 'clamp',
  });

  // Khi kéo xuống (scrollY < 0): counter-translate để mép trên ảnh luôn ghim chặt ở top: 0, KHÔNG BAO GIỜ bị hở khoảng đen phía trên
  // Trên iOS: Giữ ảnh cố định (sticky parallax)
  // Trên Android: Cho banner cuộn tự nhiên lên phía trên khi scrollY > 0 để rời khỏi màn hình (viewport), giúp bộ render GPU (SurfaceFlinger/HWUI) không phải composite đè 2 lớp (banner + mainContentSheet) liên tục ở 16fps!
  const heroTranslateY = scrollY.interpolate({
    inputRange: [-HERO_HEIGHT, 0, HERO_HEIGHT],
    outputRange: Platform.OS === 'android'
      ? [-HERO_HEIGHT / 2, 0, 0]
      : [-HERO_HEIGHT / 2, 0, HERO_HEIGHT],
    extrapolateLeft: 'extend',
    extrapolateRight: 'clamp',
  });

  // Mờ dần nhẹ khi nội dung cuộn lên che qua (Chỉ áp dụng trên iOS vì trên Android, animating opacity trên View chứa video/image buộc GPU cấp phát Offscreen FBO Buffer tốn hàng chục ms mỗi frame gây tụt fps nghiêm trọng)
  const heroOpacity = Platform.OS === 'android'
    ? 1
    : scrollY.interpolate({
        inputRange: [0, HERO_HEIGHT * 0.85],
        outputRange: [1, 0.4],
        extrapolate: 'clamp',
      });

  const topGradientOpacity = scrollY.interpolate({
    inputRange: [0, 65],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  const handleScroll = Animated.event(
    [{ nativeEvent: { contentOffset: { y: scrollY } } }],
    {
      useNativeDriver: true,
      listener: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        const currentY = event.nativeEvent.contentOffset.y;
        const headerScrolled = currentY > 5;
        if (headerScrolled !== isHeaderScrolledRef.current) {
          isHeaderScrolledRef.current = headerScrolled;
          setIsHeaderScrolled(headerScrolled);
        }
        const bannerPast = currentY > HERO_HEIGHT * 0.45;
        if (bannerPast !== isBannerPastRef.current) {
          isBannerPastRef.current = bannerPast;
          setIsBannerPast(bannerPast);
        }
      },
    }
  );

  const handleCategoryPress = (catId: string) => {
    setSelectedCategory(catId);
    router.push({
      pathname: '/(tabs)/products',
      params: { category: catId === 'all' ? '' : catId },
    });
  };

  const handleCollectionPress = (colName: string) => {
    router.push({
      pathname: '/collection-detail' as any,
      params: { name: colName },
    });
  };

  const callHotline = () => {
    Linking.openURL('tel:0777709662');
  };
  const StatusBarComp = StatusBar as any;

  return (
    <View
      style={styles.safeArea}
      onLayout={(e) => {
        const h = Math.round(e.nativeEvent.layout.height);
        if (h > 200 && Math.abs(h - viewportHeight) > 2) {
          setViewportHeight(h);
        }
      }}
    >
      <StatusBarComp
        barStyle={isDark || !isBannerPast ? 'light-content' : 'dark-content'}
        translucent
        backgroundColor="transparent"
      />

      {/* Lớp nền fade-in mờ dần mượt đồng bộ với trang Thành viên (Profile) & Sản phẩm:
          - Trên video banner tối: mờ đen dịu dần xuống trong suốt, không viền cắt cứng
          - Khi cuộn xuống phần nội dung: chuyển mượt sang lớp mờ men gốm #FAF8F5 / #000000 */}
      {(() => {
        const fadeStart = Math.max(0, SNAP_Y - 140);
        const fadeEnd = Math.max(fadeStart + 1, SNAP_Y - 20);
        const heroFadeOpacity = scrollY.interpolate({
          inputRange: [fadeStart, fadeEnd],
          outputRange: [1, 0],
          extrapolate: 'clamp',
        });
        const contentFadeOpacity = scrollY.interpolate({
          inputRange: [fadeStart, fadeEnd],
          outputRange: [0, 1],
          extrapolate: 'clamp',
        });
        return (
          <View
            collapsable={false}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: insets.top + 56 + 24,
              zIndex: 40,
            }}
            pointerEvents="none"
          >
            <Animated.View style={[StyleSheet.absoluteFill, { opacity: heroFadeOpacity }]}>
              <LinearGradient
                colors={[
                  'rgba(0,0,0,0.58)',
                  'rgba(0,0,0,0.40)',
                  'rgba(0,0,0,0.20)',
                  'rgba(0,0,0,0.06)',
                  'rgba(0,0,0,0)',
                ]}
                locations={[0, 0.40, 0.70, 0.88, 1]}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>

            <Animated.View style={[StyleSheet.absoluteFill, { opacity: contentFadeOpacity }]}>
              <LinearGradient
                colors={
                  isDark
                    ? [
                        'rgba(0,0,0,0.85)',
                        'rgba(0,0,0,0.72)',
                        'rgba(0,0,0,0.45)',
                        'rgba(0,0,0,0.15)',
                        'rgba(0,0,0,0)',
                      ]
                    : [
                        'rgba(250,248,245,0.88)',
                        'rgba(250,248,245,0.75)',
                        'rgba(250,248,245,0.45)',
                        'rgba(250,248,245,0.15)',
                        'rgba(250,248,245,0)',
                      ]
                }
                locations={[0, 0.40, 0.70, 0.88, 1]}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
          </View>
        );
      })()}

      {/* Header nổi trong suốt 100% (headerShown: false -> không dính dải trắng đục của UINavigationBar iOS 26),
          2 nút Tìm kiếm & Giỏ hàng dùng expo-glass-effect GlassView Liquid Glass native của Apple */}
      <Header transparent isScrolled={isBannerPast} disableBlur />

      <Animated.ScrollView
        ref={mainScrollRef}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={styles.scrollContent}
        onScroll={handleScroll}
        onScrollBeginDrag={(e) => {
          dragStartYRef.current = e.nativeEvent.contentOffset.y;
        }}
        onScrollEndDrag={handleDragEndSnap}
        snapToOffsets={[0, SNAP_Y]}
        snapToEnd={false}
        decelerationRate="fast"
        scrollEventThrottle={16}
        nestedScrollEnabled={true}
        removeClippedSubviews={false}
        overScrollMode="never"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={Colors.textPrimary}
            colors={['#18181B']}
          />
        }
      >
        {/* 1. Full-Screen Hero Banner Slider bọc hiệu ứng Zoom & Sticky Parallax */}
        <Animated.View
          style={[
            styles.heroBannerWrap,
            {
              width: windowWidth,
              height: HERO_HEIGHT,
              opacity: heroOpacity,
              transform: [{ translateY: heroTranslateY }, { scale: heroScale }],
            },
          ]}
        >
          <BannerSlider
            scrollY={isBannerPast ? 200 : 0}
            containerHeight={HERO_HEIGHT}
            onExplorePress={snapToContent}
            onBannerPress={(slide) => {
              if (slide.link) {
                const match = slide.link.match(/id=([^&]+)/);
                if (match && match[1]) {
                  router.push(`/product/${match[1]}` as any);
                  return;
                }
                if (slide.link.includes('TNGCB01')) {
                  router.push('/product/TNGCB01' as any);
                  return;
                }
              }
              router.push('/(tabs)/products');
            }}
          />
        </Animated.View>

        {/* ================= 2. NỘI DUNG CHÍNH (MAIN SHEET TRƯỢT LÊN TRÊN BANNER) ================= */}
        <View style={[styles.mainContentSheet, { backgroundColor: Colors.background }]}>
          {/* 00. CỤM SIÊU SALE 12.12 TRÊN TRANG CHỦ — ĐỒNG BỘ 100% GIAO DIỆN EDITORIAL BẢN WEB */}
          {(() => {
            const fsProducts = homeFlashSale?.allProducts || [];
            if (fsProducts.length === 0) return null;
            const isUpcomingFs = Boolean(homeFlashSale?.status?.isUpcoming);
            const startTimeText = homeFlashSale?.status?.startTime && isUpcomingFs
              ? `Chính thức mở bán lúc ${homeFlashSale.status.startTime.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })} ${homeFlashSale.status.startTime.toLocaleDateString('vi-VN')} · Săn deal số lượng có hạn!`
              : 'Săn quà gốm thủ công ưu đãi Mùa Lễ Hội — Miễn phí gói quà từ 120K!';

            return (
              <View style={styles.homeFsEditorialWrap}>
                {/* Header: Thanh dọc đất nung + HOT DEAL + Tiêu đề & Phụ đề */}
                <View style={styles.homeFsEditorialHeader}>
                  <View style={styles.homeFsAccentBar} />
                  <View style={styles.homeFsTitleCol}>
                    <View style={styles.homeFsHotTag}>
                      <Text style={styles.homeFsHotTagText}>HOT DEAL</Text>
                    </View>
                    <ScalePressable onPress={() => router.push('/flash-sale')} activeScale={0.98}>
                      <View style={styles.homeFsHeadlineRow}>
                        <Ionicons
                          name={isUpcomingFs ? 'alarm-outline' : 'flash'}
                          size={18}
                          color={isDark ? '#E8CCB2' : '#2B2928'}
                        />
                        <Text style={styles.homeFsHeadline} numberOfLines={2}>
                          {isUpcomingFs
                            ? 'SIÊU SALE GỐM THỦ CÔNG - SẮP DIỄN RA!'
                            : 'SIÊU SALE GỐM THỦ CÔNG - ĐANG MỞ BÁN!'}
                        </Text>
                      </View>
                    </ScalePressable>
                    <Text style={styles.homeFsSubline} numberOfLines={2}>
                      {startTimeText}
                    </Text>
                  </View>
                </View>

                {/* Hàng 4 ô đồng hồ đen than chì + Nút Xem tất cả ↗ */}
                <View style={styles.homeFsMetaRow}>
                  <HomeFlashSaleCountdown targetTimeMs={homeFsTargetMs} styles={styles} />

                  <ScalePressable
                    style={styles.homeFsOutlineAllBtn}
                    onPress={() => router.push('/flash-sale')}
                    activeScale={0.94}
                  >
                    <Text style={styles.homeFsOutlineAllText}>Xem tất cả</Text>
                    <Ionicons name="arrow-up-outline" size={13} color="#9C7156" style={{ transform: [{ rotate: '45deg' }] }} />
                  </ScalePressable>
                </View>

                {/* Dải thẻ sản phẩm trắng cuộn ngang trực tiếp trên nền kem thoáng của Trang chủ */}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  decelerationRate="fast"
                  snapToInterval={172}
                  contentContainerStyle={styles.horizontalProducts}
                >
                  {fsProducts.map((p) => (
                    <View key={p.id} style={styles.homeFsCardWrap}>
                      <FlashSaleCard product={p} cardWidth={160} />
                    </View>
                  ))}
                </ScrollView>
              </View>
            );
          })()}

          {/* 01. SẢN PHẨM BÁN CHẠY (đồng bộ Web: còn hàng, sold>=5 hoặc isBestSeller, top 14) */}
          <View style={styles.sectionWrap}>
            <View style={styles.editorialSectionHeader}>
              <View style={styles.editorialHeaderLeft}>
                {/* Thanh dọc màu nhấn nghệ thuật (Warm Terracotta Bar) */}
                <View style={styles.editorialAccentBar} />

                {/* Chữ số mờ Watermark phía sau (01) */}
                <Text style={styles.editorialWatermark} pointerEvents="none">
                  01
                </Text>

                {/* Badge Tag bo tròn màu ấm (TOP 10) */}
                <View style={styles.secTagBadge}>
                  <Text style={styles.secTagText}>TOP 10</Text>
                </View>

                {/* Tiêu đề chính lớn */}
                <Text style={styles.editorialTitleText}>{t('bestSellers')}</Text>

                {/* Phụ đề thanh lịch */}
                <Text style={styles.editorialSubtitleText}>
                  {t('bestSellersSubtitle') || 'Top sản phẩm được khách hàng yêu thích và tin dùng nhiều nhất'}
                </Text>
              </View>

              <ScalePressable
                onPress={() =>
                  router.push({ pathname: '/(tabs)/products', params: { sortBy: 'popular' } })
                }
                activeScale={0.92}
                accessibilityLabel={t('viewAll')}
              >
                <LiquidGlass style={styles.seeAllBtn}>
                  <Text style={styles.seeAllText}>{t('viewAll')}</Text>
                  <Ionicons name="arrow-forward" size={12} color="#9C7156" />
                </LiquidGlass>
              </ScalePressable>
            </View>
            {loading ? (
              <View style={styles.gridContainer}>
                <ProductCardSkeleton />
                <ProductCardSkeleton />
                <ProductCardSkeleton />
                <ProductCardSkeleton />
              </View>
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.horizontalProducts}
              >
                {bestSellers.map((p) => (
                  <View key={p.id} style={styles.productHorizontalItem}>
                    <ProductCard product={p} cardWidth={160} />
                  </View>
                ))}
              </ScrollView>
            )}
          </View>

          {/* 02. MỚI LÊN KỆ (còn hàng, sắp xếp theo thời gian tạo mới nhất, top 14) */}
          {newArrivals.length > 0 && (
            <View style={styles.sectionWrap}>
              <View style={styles.editorialSectionHeader}>
                <View style={styles.editorialHeaderLeft}>
                  <View style={styles.editorialAccentBar} />
                  <Text style={styles.editorialWatermark} pointerEvents="none">
                    02
                  </Text>
                  <View style={styles.secTagBadge}>
                    <Text style={styles.secTagText}>NEW DROP</Text>
                  </View>
                  <Text style={styles.editorialTitleText}>{t('homeNewArrivalsTitle') || 'Mới lên kệ'}</Text>
                  <Text style={styles.editorialSubtitleText}>
                    {t('newArrivalsSubtitle') || 'Sản phẩm và mẫu thiết kế mới nhất tại Tiệm Nhà Gốm'}
                  </Text>
                </View>
                <ScalePressable
                  onPress={() =>
                    router.push({ pathname: '/(tabs)/products', params: { sortBy: 'newest' } })
                  }
                  activeScale={0.92}
                  accessibilityLabel={t('viewAll')}
                >
                  <LiquidGlass style={styles.seeAllBtn}>
                    <Text style={styles.seeAllText}>{t('viewAll')}</Text>
                    <Ionicons name="arrow-forward" size={12} color="#9C7156" />
                  </LiquidGlass>
                </ScalePressable>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.horizontalProducts}
              >
                {newArrivals.map((p) => (
                  <View key={p.id} style={styles.productHorizontalItem}>
                    <ProductCard product={p} cardWidth={160} />
                  </View>
                ))}
              </ScrollView>
            </View>
          )}

          {/* 2. BỘ SƯU TẬP TÂM ĐẮC (Lấy từ Firestore settings/collections) */}
        {collections.length > 0 && (
          <View style={styles.sectionWrap}>
            <View style={styles.editorialSectionHeader}>
              <View style={styles.editorialHeaderLeft}>
                <View style={styles.editorialAccentBar} />
                <Text style={styles.editorialWatermark} pointerEvents="none">
                  03
                </Text>
                <View style={styles.secTagBadge}>
                  <Text style={styles.secTagText}>COLLECTIONS</Text>
                </View>
                <Text style={styles.editorialTitleText}>{t('favoriteCollections')}</Text>
                <Text style={styles.editorialSubtitleText}>
                  {t('collectionsSubtitle') || 'Các bộ sưu tập gốm tuyển chọn, phối ghép hoàn hảo cho không gian'}
                </Text>
              </View>
              <ScalePressable
                onPress={() => router.push('/collections' as any)}
                activeScale={0.92}
                accessibilityLabel={t('seeAll')}
              >
                <LiquidGlass style={styles.seeAllBtn}>
                  <Text style={styles.seeAllText}>{t('seeAll')}</Text>
                  <Ionicons name="arrow-forward" size={12} color="#9C7156" />
                </LiquidGlass>
              </ScalePressable>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.collectionsScroll}
            >
              {collections.map((col, idx) => (
                <TouchableOpacity
                  key={col.id || idx}
                  style={styles.collectionCard}
                  activeOpacity={0.92}
                  onPress={() => handleCollectionPress(col.name)}
                >
                  <Image
                    source={{ uri: col.imageUrl }}
                    style={styles.collectionImage}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                    allowDownscaling={true}
                    decodeFormat={Platform.OS === 'android' ? 'rgb' : 'argb'}
                  />
                  <View style={styles.collectionFooter}>
                    <Text style={styles.collectionName} numberOfLines={1}>
                      {col.name}
                    </Text>
                    <View style={styles.collectionActionRow}>
                      <Text style={styles.collectionActionText}>{t('exploreNow')}</Text>
                      <Ionicons name="arrow-forward" size={12} color={Colors.textPrimary} />
                    </View>
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        {/* 3. DANH MỤC SẢN PHẨM (Đầy đủ cả danh mục cha và con từ Firestore) */}
        <View style={styles.sectionWrap}>
          <View style={styles.editorialSectionHeader}>
            <View style={styles.editorialHeaderLeft}>
              <View style={styles.editorialAccentBar} />
              <Text style={styles.editorialWatermark} pointerEvents="none">
                04
              </Text>
              <View style={styles.secTagBadge}>
                <Text style={styles.secTagText}>CATEGORIES</Text>
              </View>
              <Text style={styles.editorialTitleText}>{t('curatedSpace')}</Text>
              <Text style={styles.editorialSubtitleText}>
                {t('curatedSpaceSubtitle') || 'Khám phá các sản phẩm gốm theo từng không gian sống'}
              </Text>
            </View>
            <ScalePressable
              onPress={() =>
                router.push({
                  pathname: '/(tabs)/products',
                  params: {
                    category:
                      selectedSubCategory ||
                      (selectedCategory === 'all' ? '' : selectedCategory),
                  },
                })
              }
              activeScale={0.92}
              accessibilityLabel={t('viewAll')}
            >
              <LiquidGlass style={styles.seeAllBtn}>
                <Text style={styles.seeAllText}>{t('viewAll')}</Text>
                <Ionicons name="arrow-forward" size={12} color="#9C7156" />
              </LiquidGlass>
            </ScalePressable>
          </View>

          {/* Lưới 3 cột Không Gian Tuyển Chọn (Icon gốm tròn bo cong đồng bộ với tab Danh mục) */}
          <View style={styles.curatedGridCard}>
            <View style={styles.curatedGrid}>
              {categories
                .filter((cat) => cat.id !== 'all' && cat.name.toLowerCase() !== 'tất cả')
                .slice(0, 6)
                .map((cat) => {
                  const isSelected = selectedCategory === cat.id;
                  const iconName = (CATEGORY_ICON[cat.id] || CATEGORY_ICON[cat.name] || (cat.icon as any) || 'grid') as keyof typeof Ionicons.glyphMap;
                  const catTheme = CATEGORY_THEME[cat.id] || CATEGORY_THEME[cat.name] || {
                    lightBg: '#F4E4CE',
                    darkBg: '#33281D',
                    lightColor: '#7C5332',
                    darkColor: '#E8CCB2',
                  };
                  const bg = isDark ? catTheme.darkBg : catTheme.lightBg;
                  const iconColor = isDark ? catTheme.darkColor : catTheme.lightColor;
                  const displayName = getCategoryDisplayName(cat.name);
                  const ceramicKey = resolveCeramicCategoryKey(cat.id) || resolveCeramicCategoryKey(cat.name);

                  return (
                    <ScalePressable
                      key={cat.id}
                      style={styles.curatedGridItem}
                      onPress={() => handleCategoryPress(cat.id)}
                      activeScale={0.92}
                    >
                      <View
                        style={[
                          styles.curatedIconCircle,
                          { backgroundColor: bg },
                          isSelected ? styles.curatedIconCircleActive : styles.curatedIconCircleInactive,
                        ]}
                      >
                        {ceramicKey ? (
                          <CeramicCategoryIcon categoryKey={ceramicKey} size={32} color={iconColor} />
                        ) : (
                          <Ionicons name={iconName} size={26} color={iconColor} />
                        )}
                      </View>
                      <Text
                        style={[
                          styles.curatedItemName,
                          isSelected && styles.curatedItemNameSelected,
                        ]}
                        numberOfLines={2}
                      >
                        {displayName}
                      </Text>
                    </ScalePressable>
                  );
                })}
            </View>
          </View>
        </View>

        {/* 6. HOA NHÀ GỐM (Phong cách Card tiêu chuẩn của Deals Tab) */}
        <View style={styles.editorialCard}>
          <View style={styles.editorialImageWrap}>
            <Image
              source={require('../../../assets/images/hoa-nha-gom.webp')}
              style={styles.editorialImage}
              contentFit="cover"
              cachePolicy="memory-disk"
              allowDownscaling={true}
              decodeFormat={Platform.OS === 'android' ? 'rgb' : 'argb'}
            />
            <View style={styles.editorialTagBadge}>
              <Text style={styles.editorialTagBadgeText}>{t('flowerArt')}</Text>
            </View>
          </View>

          <View style={styles.editorialBody}>
            <Text style={styles.editorialOverline}>{t('flowerService')}</Text>
            <Text style={styles.editorialTitle}>{t('flowerHome')}</Text>
            <Text style={styles.editorialDesc}>
              {t('flowerDesc')}
            </Text>

            <View style={styles.pillTagRow}>
              <View style={styles.pillTag}>
                <Text style={styles.pillTagText}>{t('weddingFlower')}</Text>
              </View>
              <View style={styles.pillTag}>
                <Text style={styles.pillTagText}>{t('giftBouquet')}</Text>
              </View>
              <View style={styles.pillTag}>
                <Text style={styles.pillTagText}>{t('designBasket')}</Text>
              </View>
            </View>

            <TouchableOpacity
              style={styles.primaryDarkBtn}
              activeOpacity={0.88}
              onPress={() => router.push('/hoa-nha-gom' as any)}
            >
              <Text style={styles.primaryDarkBtnText}>{t('exploreFlowerService')}</Text>
              <Ionicons name="arrow-forward" size={15} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>

        {/* 7. DECOR SỰ KIỆN (Phong cách Card tiêu chuẩn của Deals Tab) */}
        <View style={styles.editorialCard}>
          <View style={styles.editorialImageWrap}>
            <Image
              source={require('../../../assets/images/decor-su-kien.jpg')}
              style={styles.editorialImage}
              contentFit="cover"
              cachePolicy="memory-disk"
              allowDownscaling={true}
              decodeFormat={Platform.OS === 'android' ? 'rgb' : 'argb'}
            />
            <View style={styles.editorialTagBadge}>
              <Text style={styles.editorialTagBadgeText}>{t('setupWorkshop')}</Text>
            </View>
          </View>

          <View style={styles.editorialBody}>
            <Text style={styles.editorialOverline}>{t('artSpace')}</Text>
            <Text style={styles.editorialTitle}>{t('eventDecor')}</Text>
            <Text style={styles.editorialDesc}>
              {t('eventDecorDesc')}
            </Text>

            <View style={styles.pillTagRow}>
              <View style={styles.pillTag}>
                <Text style={styles.pillTagText}>{t('partySetup')}</Text>
              </View>
              <View style={styles.pillTag}>
                <Text style={styles.pillTagText}>{t('decorWorkshop')}</Text>
              </View>
              <View style={styles.pillTag}>
                <Text style={styles.pillTagText}>{t('checkinCorner')}</Text>
              </View>
            </View>

            <TouchableOpacity
              style={styles.primaryDarkBtn}
              activeOpacity={0.88}
              onPress={() => router.push('/event-decor' as any)}
            >
              <Text style={styles.primaryDarkBtnText}>{t('viewDecorService')}</Text>
              <Ionicons name="arrow-forward" size={15} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>

        {/* 8. VỀ TIỆM NHÀ GỐM (Phong cách Card tiêu chuẩn của Deals Tab) */}
        <View style={styles.editorialCard}>
          <View style={styles.editorialImageWrap}>
            <Image
              source={require('../../../assets/images/about-story.jpg')}
              style={styles.editorialImage}
              contentFit="cover"
              cachePolicy="memory-disk"
              allowDownscaling={true}
              decodeFormat={Platform.OS === 'android' ? 'rgb' : 'argb'}
            />
            <View style={styles.editorialTagBadge}>
              <Text style={styles.editorialTagBadgeText}>{t('breathOfEarthAndFire')}</Text>
            </View>
          </View>

          <View style={styles.editorialBody}>
            <Text style={styles.editorialOverline}>{t('potteryStory')}</Text>
            <Text style={styles.editorialTitle}>{t('aboutTiemNhaGom')}</Text>
            <Text style={styles.editorialDesc}>
              {t('aboutTiemNhaGomDesc')}
            </Text>

            <TouchableOpacity
              style={styles.secondaryOutlineBtn}
              activeOpacity={0.88}
              onPress={() => router.push('/about' as any)}
            >
              <Text style={styles.secondaryOutlineBtnText}>{t('learnMoreAboutUs')}</Text>
              <Ionicons name="chevron-forward" size={15} color={Colors.textPrimary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* 9. TIN TỨC BÀI VIẾT (Lấy từ Firestore news) */}
        {newsArticles.length > 0 && (
          <View style={styles.sectionWrap}>
            <View style={styles.editorialSectionHeader}>
              <View style={styles.editorialHeaderLeft}>
                <View style={styles.editorialAccentBar} />
                <Text style={styles.editorialWatermark} pointerEvents="none">
                  05
                </Text>
                <View style={styles.secTagBadge}>
                  <Text style={styles.secTagText}>STORIES</Text>
                </View>
                <Text style={styles.editorialTitleText}>{t('latestArticles')}</Text>
                <Text style={styles.editorialSubtitleText}>
                  {t('articlesSubtitle') || 'Góc chia sẻ kiến thức, nghệ thuật gốm và phong cách sống'}
                </Text>
              </View>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.newsScroll}
            >
              {newsArticles.map((article) => (
                <TouchableOpacity
                  key={article.id}
                  style={styles.newsCard}
                  activeOpacity={0.92}
                  onPress={() => router.push(`/article/${article.id}` as any)}
                >
                  <View style={styles.newsImageWrap}>
                    <Image
                      source={{ uri: article.imageUrl }}
                      style={styles.newsImage}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                      allowDownscaling={true}
                      decodeFormat={Platform.OS === 'android' ? 'rgb' : 'argb'}
                    />
                    <View style={styles.newsBadge}>
                      <Text style={styles.newsBadgeText}>{t('blog')}</Text>
                    </View>
                  </View>

                  <View style={styles.newsBody}>
                    {article.dateStr ? (
                      <Text style={styles.newsDate}>{article.dateStr}</Text>
                    ) : null}
                    <Text style={styles.newsTitle} numberOfLines={2}>
                      {article.title}
                    </Text>
                    <Text style={styles.newsExcerpt} numberOfLines={2}>
                      {article.excerpt}
                    </Text>
                    <View style={styles.newsReadMore}>
                      <Text style={styles.newsReadMoreText}>{t('readMore')}</Text>
                      <Ionicons name="arrow-forward" size={13} color={Colors.textPrimary} />
                    </View>
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}
        </View>
      </Animated.ScrollView>


      {/* SERVICE / ABOUT MODAL (Phong cách Deals Tab) */}
      <AnimatedCenterModal
        visible={serviceModal.visible}
        onClose={() => setServiceModal({ ...serviceModal, visible: false })}
        contentStyle={styles.modalCard}
      >
        <View style={styles.modalHeader}>
          <View>
            <Text style={styles.modalBrandTag}>TIỆM NHÀ GỐM</Text>
            <Text style={styles.modalHeaderTitle}>
              {serviceModal.type === 'flower'
                ? t('serviceFlowerTitle')
                : serviceModal.type === 'event'
                ? t('serviceEventTitle')
                : t('serviceAboutTitle')}
            </Text>
          </View>
          <ScalePressable
            onPress={() => setServiceModal({ ...serviceModal, visible: false })}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={styles.modalCloseBtn}
            activeScale={0.9}
          >
            <Ionicons name="close" size={20} color={Colors.textPrimary} />
          </ScalePressable>
        </View>

        <ScrollView showsVerticalScrollIndicator={false} style={styles.modalBody}>
          {serviceModal.type === 'flower' && (
            <View>
              <Text style={styles.modalDesc}>
                {t('serviceFlowerDesc')}
              </Text>
              <View style={styles.modalFeatureList}>
                <View style={styles.modalFeatureRow}>
                  <Ionicons name="checkmark-circle" size={16} color={Colors.textPrimary} />
                  <Text style={styles.modalFeatureText}>{t('flowerFeature1')}</Text>
                </View>
                <View style={styles.modalFeatureRow}>
                  <Ionicons name="checkmark-circle" size={16} color={Colors.textPrimary} />
                  <Text style={styles.modalFeatureText}>{t('flowerFeature2')}</Text>
                </View>
                <View style={styles.modalFeatureRow}>
                  <Ionicons name="checkmark-circle" size={16} color={Colors.textPrimary} />
                  <Text style={styles.modalFeatureText}>{t('flowerFeature3')}</Text>
                </View>
                <View style={styles.modalFeatureRow}>
                  <Ionicons name="checkmark-circle" size={16} color={Colors.textPrimary} />
                  <Text style={styles.modalFeatureText}>{t('flowerFeature4')}</Text>
                </View>
              </View>
            </View>
          )}

          {serviceModal.type === 'event' && (
            <View>
              <Text style={styles.modalDesc}>
                {t('serviceEventDesc')}
              </Text>
              <View style={styles.modalFeatureList}>
                <View style={styles.modalFeatureRow}>
                  <Ionicons name="checkmark-circle" size={16} color={Colors.textPrimary} />
                  <Text style={styles.modalFeatureText}>{t('eventFeature1')}</Text>
                </View>
                <View style={styles.modalFeatureRow}>
                  <Ionicons name="checkmark-circle" size={16} color={Colors.textPrimary} />
                  <Text style={styles.modalFeatureText}>{t('eventFeature2')}</Text>
                </View>
                <View style={styles.modalFeatureRow}>
                  <Ionicons name="checkmark-circle" size={16} color={Colors.textPrimary} />
                  <Text style={styles.modalFeatureText}>{t('eventFeature3')}</Text>
                </View>
                <View style={styles.modalFeatureRow}>
                  <Ionicons name="checkmark-circle" size={16} color={Colors.textPrimary} />
                  <Text style={styles.modalFeatureText}>{t('eventFeature4')}</Text>
                </View>
              </View>
            </View>
          )}

          {serviceModal.type === 'about' && (
            <View>
              <Text style={styles.modalDesc}>
                Tiệm Nhà Gốm khởi đầu từ tình yêu với đất nung và mong muốn gìn giữ nét đẹp thủ
                công truyền thống trong nhịp sống hiện đại.
              </Text>
              <Text style={[styles.modalDesc, { marginTop: 10 }]}>
                Mỗi sản phẩm đều được người thợ gốm nung ở nhiệt độ cao 1280°C, an toàn cho sức
                khỏe, chịu nhiệt tốt và mang một dấu ấn độc bản riêng biệt.
              </Text>
              <View style={styles.modalStoreBox}>
                <Ionicons name="location-outline" size={18} color={Colors.textPrimary} />
                <Text style={styles.modalStoreText}>
                  37 Nguyễn Duy, Phường Gia Định, TP. Hồ Chí Minh
                </Text>
              </View>
            </View>
          )}

          <View style={styles.modalActionRow}>
            <ScalePressable style={styles.modalCallBtn} onPress={callHotline} activeScale={0.96}>
              <Ionicons name="call" size={16} color={Colors.textInverse} />
              <Text style={styles.modalCallBtnText}>{t('contactConsultTitle')}</Text>
            </ScalePressable>
          </View>
        </ScrollView>
      </AnimatedCenterModal>
    </View>
  );
}

const getStyles = (Colors: any, isDark: boolean) => StyleSheet.create({
  topGradientWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 140,
    zIndex: 90,
  },
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scrollContent: {
    paddingBottom: 40,
  },
  heroBannerWrap: {
    width: SCREEN_WIDTH,
    height: HERO_BANNER_HEIGHT,
    backgroundColor: '#000000',
    zIndex: 1,
    overflow: Platform.OS === 'android' ? 'hidden' : 'visible',
  },
  mainContentSheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: Colors.background,
    marginTop: -24,
    paddingTop: 10,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: isDark ? 0.35 : 0.08,
    shadowRadius: 12,
    elevation: isDark ? 0 : (Platform.OS === 'android' ? 2 : 6),
    zIndex: 2,
  },

  // SECTION TIÊU CHUẨN (Chuẩn khoảng cách 26px - 28px)
  sectionWrap: {
    marginTop: 28,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingHorizontal: 16,
    marginBottom: 14,
  },

  // TIÊU ĐỀ NGHỆ THUẬT TIỆM NHÀ GỐM (Accent Bar + Watermark 01/02/03 + Tag + Subtitle)
  editorialSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingHorizontal: 16,
    marginBottom: 16,
    gap: 12,
  },
  editorialHeaderLeft: {
    position: 'relative',
    flex: 1,
    paddingLeft: 16,
    justifyContent: 'center',
    minHeight: 74,
  },
  editorialAccentBar: {
    position: 'absolute',
    left: 0,
    top: 2,
    bottom: 2,
    width: 3.5,
    borderRadius: 2,
    backgroundColor: '#9C7156',
    zIndex: 3,
  },
  editorialWatermark: {
    position: 'absolute',
    left: 10,
    top: -4,
    fontSize: 72,
    fontWeight: '900',
    color: isDark ? 'rgba(232, 204, 178, 0.07)' : 'rgba(156, 113, 86, 0.11)',
    lineHeight: 72,
    zIndex: 1,
    letterSpacing: -2,
    includeFontPadding: false,
  },
  secTagBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: isDark ? 'rgba(232, 204, 178, 0.15)' : '#FEF3C7',
    borderWidth: 1,
    borderColor: isDark ? 'rgba(232, 204, 178, 0.28)' : '#FDE68A',
    marginBottom: 4,
    zIndex: 2,
  },
  secTagText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: isDark ? '#E8CCB2' : '#92400E',
    textTransform: 'uppercase',
  },
  editorialTitleText: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.textPrimary,
    letterSpacing: -0.4,
    lineHeight: 28,
    zIndex: 2,
    marginTop: 2,
  },
  editorialSubtitleText: {
    fontSize: 12.5,
    fontWeight: '400',
    color: Colors.textMuted,
    lineHeight: 18,
    marginTop: 3,
    zIndex: 2,
  },

  overlineBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  accentDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#9C7156',
    marginRight: 6,
  },
  sectionOverline: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.4,
    color: '#9C7156',
    textTransform: 'uppercase',
  },
  sectionTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: Colors.textPrimary,
    letterSpacing: -0.4,
    lineHeight: 27,
  },
  seeAllBtn: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 12,
    borderRadius: 16,
  },
  seeAllText: {
    fontSize: 11.5,
    color: '#9C7156',
    fontWeight: '700',
  },

  // BỘ SƯU TẬP TÂM ĐẮC (Bo cong chuẩn 20px)
  collectionsScroll: {
    paddingHorizontal: 16,
    gap: 12,
  },
  collectionCard: {
    width: 240,
    height: 164,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: Colors.cardBackground,
    borderWidth: isDark ? 0 : 1,
    borderColor: isDark ? 'transparent' : '#E8E1D8',
    shadowColor: '#2B2928',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: isDark ? 0 : 0.04,
    shadowRadius: 6,
    elevation: isDark ? 0 : 2,
  },
  collectionImage: {
    width: '100%',
    height: 114,
  },
  collectionFooter: {
    height: 50,
    paddingHorizontal: 14,
    backgroundColor: Colors.cardBackground,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: isDark ? '#2A2A2A' : '#F0ECE6',
  },
  collectionName: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textPrimary,
    flex: 1,
    marginRight: 8,
  },
  collectionActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  collectionActionText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#9C7156',
  },

  // CATEGORIES - LƯỚI KHÔNG GIAN TUYỂN CHỌN
  curatedGridCard: {
    backgroundColor: Colors.cardBackground,
    marginHorizontal: 16,
    borderRadius: 24,
    paddingTop: 20,
    paddingBottom: 16,
    paddingHorizontal: 8,
    borderWidth: isDark ? 0 : 1,
    borderColor: isDark ? 'transparent' : '#E8E1D8',
    shadowColor: '#2B2928',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: isDark ? 0 : 0.05,
    shadowRadius: 10,
    elevation: isDark ? 0 : 2,
  },
  curatedGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
    rowGap: 18,
  },
  curatedGridItem: {
    width: '33.333%',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  curatedIconCircle: {
    width: 66,
    height: 66,
    borderRadius: 33,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginBottom: 8,
    shadowColor: isDark ? '#000000' : '#9C7156',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: isDark ? 0 : 0.08,
    shadowRadius: 5,
    elevation: isDark ? 0 : 2,
  },
  curatedIconCircleInactive: {
    borderWidth: 0,
  },
  curatedIconCircleActive: {
    borderWidth: 2.5,
    borderColor: '#9C7156',
    shadowColor: '#9C7156',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 3,
  },
  curatedImage: {
    width: 62,
    height: 62,
    borderRadius: 31,
  },
  curatedEmoji: {
    fontSize: 28,
  },
  curatedItemName: {
    fontSize: 12.5,
    fontWeight: '600',
    color: Colors.textPrimary,
    textAlign: 'center',
    lineHeight: 16,
    minHeight: 32,
    width: '100%',
    paddingHorizontal: 2,
  },
  curatedItemNameSelected: {
    color: '#9C7156',
    fontWeight: '700',
  },
  categoriesScroll: {
    paddingHorizontal: 16,
    paddingVertical: 4,
  },

  // DEAL SECTION CONTAINER (Thẻ Ưu Đãi đồng bộ bo cong 20px và màu Gốm Mộc)
  dealContainer: {
    backgroundColor: Colors.cardBackground,
    marginHorizontal: 16,
    marginTop: 28,
    paddingVertical: 16,
    borderRadius: 20,
    borderWidth: isDark ? 0 : 1,
    borderColor: isDark ? 'transparent' : '#E8E1D8',
    shadowColor: '#2B2928',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: isDark ? 0 : 0.05,
    shadowRadius: 8,
    elevation: isDark ? 0 : 2,
  },
  dealHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 14,
  },
  dealTitleWrap: {
    gap: 3,
  },
  dealBadgeFire: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: isDark ? '#2C2C2C' : '#FAF4EF',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  dealBadgeFireText: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: '#9C7156',
  },
  dealMainTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.textPrimary,
    letterSpacing: -0.3,
  },
  horizontalProducts: {
    paddingHorizontal: 16,
    gap: 12,
  },
  productHorizontalItem: {
    width: 160,
  },

  // SẢN PHẨM BÁN CHẠY GRID
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginTop: 6,
  },
  loadingWrap: {
    padding: 32,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  loadingText: {
    color: Colors.textMuted,
    fontSize: 12,
  },

  // EDITORIAL CARDS (Bo cong 20px chuẩn GEMINI.md, nút bấm & tag đồng bộ bảng màu)
  editorialCard: {
    marginHorizontal: 16,
    marginTop: 26,
    backgroundColor: Colors.cardBackground,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: isDark ? 0 : 1,
    borderColor: isDark ? 'transparent' : '#E8E1D8',
    shadowColor: '#2B2928',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: isDark ? 0 : 0.05,
    shadowRadius: 8,
    elevation: isDark ? 0 : 2,
  },
  editorialImageWrap: {
    width: '100%',
    height: 185,
    position: 'relative',
    backgroundColor: isDark ? '#2C2C2C' : '#FAF8F5',
  },
  editorialImage: {
    width: '100%',
    height: '100%',
  },
  editorialTagBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: 'rgba(43, 41, 40, 0.82)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  editorialTagBadgeText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 1,
  },
  editorialBody: {
    padding: 18,
  },
  editorialOverline: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.4,
    color: '#9C7156',
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  editorialTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: Colors.textPrimary,
    letterSpacing: -0.3,
    marginBottom: 6,
  },
  editorialDesc: {
    fontSize: 13,
    lineHeight: 20,
    color: Colors.textSecondary,
    marginBottom: 14,
  },
  pillTagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  pillTag: {
    backgroundColor: isDark ? '#2C2C2C' : '#FAF8F5',
    borderWidth: isDark ? 0 : 1,
    borderColor: isDark ? 'transparent' : '#E8E1D8',
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 16,
  },
  pillTagText: {
    fontSize: 11.5,
    color: isDark ? '#E8CCB2' : '#6E665D',
    fontWeight: '600',
  },
  primaryDarkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#9C7156',
    paddingVertical: 13,
    paddingHorizontal: 20,
    borderRadius: 26,
    shadowColor: '#9C7156',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: isDark ? 0 : 0.22,
    shadowRadius: 6,
    elevation: isDark ? 0 : 3,
  },
  primaryDarkBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  secondaryOutlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: isDark ? '#2C2C2C' : '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#9C7156',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 26,
  },
  secondaryOutlineBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: isDark ? '#E8CCB2' : '#9C7156',
  },

  // TIN TỨC BÀI VIẾT (Bo cong 20px)
  newsScroll: {
    paddingHorizontal: 16,
    gap: 12,
  },
  newsCard: {
    width: 240,
    backgroundColor: Colors.cardBackground,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: isDark ? 0 : 1,
    borderColor: isDark ? 'transparent' : '#E8E1D8',
    shadowColor: '#2B2928',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: isDark ? 0 : 0.04,
    shadowRadius: 6,
    elevation: isDark ? 0 : 2,
  },
  newsImageWrap: {
    width: '100%',
    height: 130,
    position: 'relative',
    backgroundColor: isDark ? '#2C2C2C' : '#FAF8F5',
  },
  newsImage: {
    width: '100%',
    height: '100%',
  },
  newsBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: '#9C7156',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  newsBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.8,
  },
  newsBody: {
    padding: 14,
  },
  newsDate: {
    fontSize: 10.5,
    color: Colors.textMuted,
    marginBottom: 4,
  },
  newsTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: Colors.textPrimary,
    lineHeight: 18,
    marginBottom: 5,
  },
  newsExcerpt: {
    fontSize: 11.5,
    color: Colors.textSecondary,
    lineHeight: 16,
    marginBottom: 10,
  },
  newsReadMore: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  newsReadMoreText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#9C7156',
  },

  // FOOTER
  footerWrap: {
    marginHorizontal: 16,
    marginTop: 32,
    paddingTop: 24,
    paddingBottom: 16,
    borderTopWidth: 1,
    borderTopColor: isDark ? '#2A2A2A' : Colors.borderLight,
    alignItems: 'center',
    gap: 5,
  },
  footerLogo: {
    width: 86,
    height: 72,
    marginBottom: 6,
  },
  footerBrand: {
    fontSize: 11,
    fontWeight: '800',
    color: Colors.textPrimary,
    letterSpacing: 1.5,
  },
  footerInfo: {
    fontSize: 11,
    color: Colors.textMuted,
    textAlign: 'center',
  },
  footerCopyright: {
    fontSize: 10,
    color: Colors.textMuted,
    marginTop: 4,
  },

  // MODAL (Chuẩn Deals Tab)
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxHeight: '80%',
    backgroundColor: Colors.cardBackground,
    borderRadius: 20,
    padding: 20,
    borderWidth: isDark ? 0 : 1,
    borderColor: isDark ? 'transparent' : Colors.border,
    shadowColor: Colors.textPrimary,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: isDark ? 0 : 0.25,
    shadowRadius: 20,
    elevation: isDark ? 0 : 8,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: isDark ? '#2A2A2A' : Colors.borderLight,
    paddingBottom: 12,
  },
  modalBrandTag: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: Colors.textMuted,
    marginBottom: 2,
  },
  modalHeaderTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: {
    maxHeight: 380,
  },
  modalDesc: {
    fontSize: 13.5,
    lineHeight: 22,
    color: Colors.textPrimary,
  },
  modalFeatureList: {
    marginTop: 14,
    gap: 8,
    backgroundColor: Colors.surface,
    padding: 14,
    borderRadius: 16,
    borderWidth: isDark ? 0 : 1,
    borderColor: isDark ? 'transparent' : Colors.border,
  },
  modalFeatureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalFeatureText: {
    fontSize: 12.5,
    color: Colors.textPrimary,
    flex: 1,
  },
  modalStoreBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    backgroundColor: Colors.surface,
    padding: 12,
    borderRadius: 14,
    borderWidth: isDark ? 0 : 1,
    borderColor: isDark ? 'transparent' : Colors.border,
  },
  modalStoreText: {
    fontSize: 12,
    color: Colors.textPrimary,
    flex: 1,
  },
  modalActionRow: {
    marginTop: 20,
  },
  modalCallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#9C7156',
    paddingVertical: 13,
    borderRadius: 22,
  },
  modalCallBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  /* Cụm Siêu Sale 12.12 Editorial trên Trang chủ đồng bộ bản Web */
  homeFsEditorialWrap: {
    paddingTop: 18,
    paddingBottom: 10,
  },
  homeFsEditorialHeader: {
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingHorizontal: 16,
    gap: 10,
    marginBottom: 12,
  },
  homeFsAccentBar: {
    width: 3,
    borderRadius: 2,
    backgroundColor: '#9C7156',
  },
  homeFsTitleCol: {
    flex: 1,
    gap: 4,
  },
  homeFsHotTag: {
    alignSelf: 'flex-start',
    backgroundColor: isDark ? '#2B221B' : '#F6EFE6',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  homeFsHotTagText: {
    color: '#9C7156',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  homeFsHeadlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  homeFsHeadline: {
    flex: 1,
    fontSize: 16,
    fontWeight: '800',
    color: '#C26D47',
    letterSpacing: 0.2,
    lineHeight: 21,
  },
  homeFsSubline: {
    fontSize: 12,
    color: Colors.textSecondary,
    lineHeight: 16.5,
  },
  homeFsMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 14,
    gap: 10,
  },
  homeFsDarkTimerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  homeFsDarkTile: {
    width: 42,
    height: 44,
    borderRadius: 8,
    backgroundColor: isDark ? '#221E1B' : '#181615',
    alignItems: 'center',
    justifyContent: 'center',
  },
  homeFsDarkNum: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    lineHeight: 18,
  },
  homeFsDarkUnit: {
    color: 'rgba(255, 255, 255, 0.72)',
    fontSize: 8,
    fontWeight: '700',
    marginTop: 1,
  },
  homeFsOutlineAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: isDark ? '#332C27' : '#E5DDD2',
    backgroundColor: isDark ? '#141210' : '#FFFFFF',
  },
  homeFsOutlineAllText: {
    fontSize: 12,
    fontWeight: '600',
    color: isDark ? '#E8CCB2' : '#2B2928',
  },
  homeFsCardWrap: {
    marginRight: 12,
    borderRadius: 16,
    borderWidth: isDark ? 0 : 1,
    borderColor: '#EAE3D9',
  },
});
