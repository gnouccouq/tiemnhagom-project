// app/(tabs)/products.tsx
import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  FlatList,
  ActivityIndicator,
  StatusBar,
  Modal,
  RefreshControl,
  Dimensions,
  Alert,
  Platform,
  Animated,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { ScalePressable } from '../../../src/components/ScalePressable';
import { BlurButton } from '../../../src/components/BlurButton';
import { LiquidGlass, LiquidGlassContainerView } from '../../../src/components/LiquidGlass';
import * as Haptics from 'expo-haptics';
import { ProductCard } from '../../../src/components/ProductCard';
import { ProductCardSkeleton } from '../../../src/components/ShimmerSkeleton';
import { AnimatedBottomSheetModal } from '../../../src/components/AnimatedBottomSheetModal';
import { PriceRangeSlider, SLIDER_MAX_LIMIT } from '../../../src/components/PriceRangeSlider';
import { CeramicCategoryIcon, resolveCeramicCategoryKey } from '../../../src/components/CeramicCategoryIcon';
import { DEFAULT_CATEGORIES, getCategories, ProductCategoryItem, getProducts } from '../../../src/services/productService';
import { Product } from '../../../src/types';
import { formatCurrency, removeVietnameseTones, checkOutOfStock } from '../../../src/utils/format';
import { searchAndRankProducts } from '../../../src/utils/searchHelper';
import { useCart } from '../../../src/context/CartContext';
import { useNotificationBadge } from '../../../src/context/NotificationBadgeContext';
import { useWishlist } from '../../../src/context/WishlistContext';
import { useSettings } from '../../../src/context/SettingsContext';
import { useDialog } from '../../../src/context/DialogContext';
import { useRealtimeData } from '../../../src/context/RealtimeDataContext';
import { usePageAnimation } from '../../../src/hooks/usePageAnimation';
import { useLazyTabMount } from '../../../src/hooks/useLazyTabMount';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const CARD_WIDTH = (SCREEN_WIDTH - 32 - 12) / 2;
const M3_PRIMARY_WIDTH = Math.min(218, Math.round(SCREEN_WIDTH * 0.56));
const M3_SUB_LEFT = 16 + M3_PRIMARY_WIDTH - 14;
const M3_SUB_WIDTH = Math.max(150, Math.min(192, SCREEN_WIDTH - M3_SUB_LEFT - 12));
const M3_ROW_HEIGHT = 48;

// Ionicons đặc (filled) & bảng màu pastel men gốm đồng bộ với Profile / Home
const CATEGORY_ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  'all': 'grid',
  'flash-sale': 'flash',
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

const CATEGORY_THEME: Record<string, { lightBg: string; darkBg: string; lightColor: string; darkColor: string }> = {
  'all': { lightBg: '#F2E2D5', darkBg: '#33281D', lightColor: '#8A5A2B', darkColor: '#E8CCB2' },
  'flash-sale': { lightBg: '#FBEAE7', darkBg: '#3B2320', lightColor: '#C0392B', darkColor: '#F1948A' },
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

const SORT_OPTIONS = [
  { id: 'newest', label: 'Mới nhất' },
  { id: 'popular', label: 'Bán chạy' },
  { id: 'price-asc', label: 'Giá tăng ↑' },
  { id: 'price-desc', label: 'Giá giảm ↓' },
];

export type PriceRangeOption = 'all' | 'under-150k' | '150k-350k' | '350k-700k' | 'above-700k';

export function getProductTimestamp(p: Product): number {
  if (!p) return 0;
  const candidates = [
    p.createdAt,
    p.updatedAt,
    (p as any).createdDate,
    (p as any).date,
    (p as any).timestamp,
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    if (typeof raw === 'number') {
      return raw < 100000000000 ? raw * 1000 : raw;
    }
    if (typeof raw === 'string') {
      const num = Number(raw);
      if (!isNaN(num) && num > 1000000) {
        return num < 100000000000 ? num * 1000 : num;
      }
      const ms = Date.parse(raw);
      if (!isNaN(ms) && ms > 0) return ms;
    }
    if (raw instanceof Date) {
      const ms = raw.getTime();
      if (!isNaN(ms) && ms > 0) return ms;
    }
    if (typeof raw.toMillis === 'function') {
      try {
        const ms = raw.toMillis();
        if (typeof ms === 'number' && ms > 0) return ms;
      } catch (_) {}
    }
    if (typeof raw.toDate === 'function') {
      try {
        const ms = raw.toDate().getTime();
        if (typeof ms === 'number' && ms > 0) return ms;
      } catch (_) {}
    }
    if (typeof raw.seconds === 'number' && raw.seconds > 0) {
      return raw.seconds * 1000 + Math.round((raw.nanoseconds || 0) / 1e6);
    }
    if (typeof raw._seconds === 'number' && raw._seconds > 0) {
      return raw._seconds * 1000 + Math.round((raw._nanoseconds || 0) / 1e6);
    }
  }

  const digits = (p.id || '').replace(/\D/g, '');
  if (digits.length >= 4) {
    const num = Number(digits);
    if (!isNaN(num)) return num;
  }
  return 0;
}

export function getProductPrice(p: Product): number {
  if (p.salePrice && p.salePrice > 0) return p.salePrice;
  if (p.sale && p.sale > 0 && p.price > 0) {
    return Math.round(p.price * (1 - p.sale / 100));
  }
  return p.price || 0;
}

import { useThemeColor } from '../../../src/constants/theme';

// ─── Category Bubble ─────────────────────────────────────────────────────────
function CategoryBubble({
  cat,
  isSelected,
  onPress,
  isDark,
}: {
  cat: ProductCategoryItem;
  isSelected: boolean;
  onPress: () => void;
  isDark: boolean;
}) {
  const iconName = (CATEGORY_ICON[cat.id] || CATEGORY_ICON[cat.name] || 'grid') as keyof typeof Ionicons.glyphMap;
  const catTheme = CATEGORY_THEME[cat.id] || CATEGORY_THEME[cat.name] || CATEGORY_THEME['all'];
  const bg = isDark ? catTheme.darkBg : catTheme.lightBg;
  const iconColor = isDark ? catTheme.darkColor : catTheme.lightColor;
  const ceramicKey = resolveCeramicCategoryKey(cat.id) || resolveCeramicCategoryKey(cat.name);
  const isFlashSale = cat.id === 'flash-sale';

  return (
    <ScalePressable style={bubbleStyles.wrap} onPress={onPress} activeScale={0.92}>
      <View
        style={[
          bubbleStyles.circle,
          { backgroundColor: bg },
          isFlashSale
            ? { borderWidth: 1.5, borderColor: isDark ? 'rgba(241, 148, 138, 0.55)' : 'rgba(192, 57, 43, 0.35)' }
            : isSelected
            ? bubbleStyles.circleActive
            : (isDark ? bubbleStyles.circleInactiveDark : bubbleStyles.circleInactive),
        ]}
      >
        {isFlashSale ? (
          <View style={{ alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="flash" size={12} color={iconColor} style={{ marginBottom: -1 }} />
            <Text style={{ fontSize: 13, fontWeight: '900', color: iconColor, letterSpacing: 0.4, lineHeight: 16 }}>
              NOEL
            </Text>
            <Text style={{ fontSize: 8, fontWeight: '800', color: iconColor, letterSpacing: 1.1, opacity: 0.85, marginTop: -1 }}>
              SALE
            </Text>
          </View>
        ) : ceramicKey ? (
          <CeramicCategoryIcon categoryKey={ceramicKey} size={28} color={iconColor} />
        ) : cat.imageUrl ? (
          <Image source={{ uri: cat.imageUrl }} style={bubbleStyles.image} contentFit="cover" />
        ) : (
          <Ionicons name={iconName} size={24} color={iconColor} />
        )}
      </View>
      <Text
        style={[
          bubbleStyles.label,
          {
            color: isFlashSale ? iconColor : isSelected ? '#9C7156' : (isDark ? '#B0B0B0' : '#6E665D'),
            fontWeight: isFlashSale || isSelected ? '700' : '500',
          },
        ]}
        numberOfLines={2}
      >
        {cat.name}
      </Text>
      {isSelected && <View style={bubbleStyles.activeIndicator} />}
    </ScalePressable>
  );
}

const bubbleStyles = StyleSheet.create({
  wrap: {
    width: 72,
    alignItems: 'center',
    marginRight: 12,
  },
  circle: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  circleInactive: {
    borderWidth: 1.5,
    borderColor: '#E8E1D8',
    backgroundColor: '#FAF8F5',
  },
  circleInactiveDark: {
    borderWidth: 0,
    borderColor: 'transparent',
    backgroundColor: '#2C2C2C',
  },
  circleActive: {
    borderWidth: 2.5,
    borderColor: '#9C7156',
    backgroundColor: '#FFFFFF',
    shadowColor: '#9C7156',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 3,
  },
  image: {
    width: 58,
    height: 58,
    borderRadius: 29,
  },
  emoji: {
    fontSize: 26,
  },
  label: {
    fontSize: 11.5,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 15,
  },
  activeIndicator: {
    width: 14,
    height: 2.5,
    borderRadius: 1.5,
    backgroundColor: '#9C7156',
    marginTop: 3,
  },
});

// ─── Main Screen ──────────────────────────────────────────────────────────────
export default function ProductsScreen() {
  const mounted = useLazyTabMount();
  const Colors = useThemeColor();
  if (!mounted) {
    return <View style={{ flex: 1, backgroundColor: Colors.background }} />;
  }
  return <ProductsScreenContent />;
}

function ProductsScreenContent() {
  const insets = useSafeAreaInsets();
  const Colors = useThemeColor();
  const isDark = Colors.cardBackground !== '#FFFFFF';
  const styles = React.useMemo(() => getStyles(Colors, isDark), [Colors, isDark]);
  const modalStyles = React.useMemo(() => getModalStyles(Colors, isDark), [Colors, isDark]);
  const filterModalStyles = React.useMemo(() => getFilterModalStyles(Colors, isDark), [Colors, isDark]);
  const params = useLocalSearchParams<{ category?: string; search?: string; collection?: string }>();
  const router = useRouter();
  const { t } = useSettings();

  const SORT_OPTIONS = [
    { id: 'newest', label: t('sortNewest') },
    { id: 'popular', label: t('sortPopular') },
    { id: 'price-asc', label: t('sortPriceAsc') },
    { id: 'price-desc', label: t('sortPriceDesc') },
  ];

  const { products: realtimeProducts, loadingProducts } = useRealtimeData();
  const [categories, setCategories] = useState<ProductCategoryItem[]>(DEFAULT_CATEGORIES);
  const [selectedCategory, setSelectedCategory] = useState<string>(params.category || 'all');
  const [selectedSubCategory, setSelectedSubCategory] = useState<string>('');
  const [allProducts, setAllProducts] = useState<Product[]>([]); // toàn bộ kết quả
  const [products, setProducts] = useState<Product[]>([]); // hiển thị theo page
  const [page, setPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<'newest' | 'price-asc' | 'price-desc' | 'popular'>('newest');

  // ─── Bộ lọc chuyên sâu (Advanced Filter State) ───
  const [filterModalVisible, setFilterModalVisible] = useState<boolean>(false);
  const [minPrice, setMinPrice] = useState<number>(0);
  const [maxPrice, setMaxPrice] = useState<number>(SLIDER_MAX_LIMIT);
  const [saleOnly, setSaleOnly] = useState<boolean>(false);
  const [comboOnly, setComboOnly] = useState<boolean>(false);
  const [inStockOnly, setInStockOnly] = useState<boolean>(false);
  const [sliderDragging, setSliderDragging] = useState<boolean>(false);

  // Draft filter state trong modal
  const [tempMinPrice, setTempMinPrice] = useState<number>(0);
  const [tempMaxPrice, setTempMaxPrice] = useState<number>(SLIDER_MAX_LIMIT);
  const [tempSaleOnly, setTempSaleOnly] = useState<boolean>(false);
  const [tempComboOnly, setTempComboOnly] = useState<boolean>(false);
  const [tempInStockOnly, setTempInStockOnly] = useState<boolean>(false);
  const [tempSortBy, setTempSortBy] = useState<'newest' | 'price-asc' | 'price-desc' | 'popular'>('newest');

  const [modalVisible, setModalVisible] = useState(false);
  const [expandedParentCat, setExpandedParentCat] = useState<ProductCategoryItem | null>(null);
  const [expandedRowIndex, setExpandedRowIndex] = useState<number>(0);
  const [primaryScrollY, setPrimaryScrollY] = useState<number>(0);
  const backdropAnim = useRef(new Animated.Value(0)).current;
  const sheetScale = useRef(new Animated.Value(0.92)).current;
  const subMenuAnim = useRef(new Animated.Value(0)).current;

  const openCategoryModal = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setExpandedParentCat(null);
    setExpandedRowIndex(0);
    setPrimaryScrollY(0);
    subMenuAnim.setValue(0);
    setModalVisible(true);
    backdropAnim.setValue(0);
    sheetScale.setValue(0.92);

    Animated.parallel([
      Animated.timing(backdropAnim, {
        toValue: 1,
        duration: 140,
        useNativeDriver: true,
      }),
      Animated.spring(sheetScale, {
        toValue: 1,
        damping: 26,
        stiffness: 400,
        mass: 0.7,
        useNativeDriver: true,
      }),
    ]).start();
  }, [backdropAnim, sheetScale, subMenuAnim]);

  const closeCategoryModal = useCallback((callback?: () => void) => {
    Animated.parallel([
      Animated.timing(backdropAnim, {
        toValue: 0,
        duration: 130,
        useNativeDriver: true,
      }),
      Animated.timing(sheetScale, {
        toValue: 0.92,
        duration: 130,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setModalVisible(false);
      setExpandedParentCat(null);
      if (callback) callback();
    });
  }, [backdropAnim, sheetScale]);

  const openSubMenu = useCallback((cat: ProductCategoryItem, rowIdx: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (expandedParentCat?.id === cat.id) {
      // Bấm lại đúng danh mục đang mở → đóng submenu
      Animated.timing(subMenuAnim, {
        toValue: 0,
        duration: 120,
        useNativeDriver: true,
      }).start(() => {
        setExpandedParentCat(null);
      });
      return;
    }
    setExpandedParentCat(cat);
    setExpandedRowIndex(rowIdx);
    subMenuAnim.setValue(0);
    Animated.spring(subMenuAnim, {
      toValue: 1,
      damping: 24,
      stiffness: 340,
      mass: 0.7,
      useNativeDriver: true,
    }).start();
  }, [expandedParentCat, subMenuAnim]);

  const closeSubMenu = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    Animated.timing(subMenuAnim, {
      toValue: 0,
      duration: 140,
      useNativeDriver: true,
    }).start(() => {
      setExpandedParentCat(null);
    });
  }, [subMenuAnim]);

  const [searchVisible, setSearchVisible] = useState(false);
  const { cartCount } = useCart();
  const { unreadCount } = useNotificationBadge();
  const { favorites } = useWishlist();
  const favoriteCount = favorites ? favorites.length : 0;

  const PAGE_SIZE = 30; // số sản phẩm mỗi lần tải thêm

  // Tất cả danh mục bao gồm 'all' để hiển thị trong 1 hàng
  const allCatsWithAll = categories; // đã bao gồm 'all' từ DEFAULT_CATEGORIES

  // Tải danh mục từ Firestore
  useEffect(() => {
    getCategories().then(cats => {
      if (cats && cats.length > 0) setCategories(cats);
    });
  }, []);

  // Cập nhật category từ route params
  useEffect(() => {
    if (params.category) setSelectedCategory(params.category);
  }, [params.category]);

  // Cập nhật sắp xếp từ route params (sortBy: newest | popular | price-asc | price-desc)
  useEffect(() => {
    const s = (params as any).sortBy as string | undefined;
    if (s === 'newest' || s === 'popular' || s === 'price-asc' || s === 'price-desc') {
      setSortBy(s);
      setTempSortBy(s);
    }
  }, [(params as any).sortBy]);

  // ─── Filter Modal Handlers & Logic ───
  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (minPrice > 0 || maxPrice < SLIDER_MAX_LIMIT) count++;
    if (saleOnly) count++;
    if (comboOnly) count++;
    if (inStockOnly) count++;
    return count;
  }, [minPrice, maxPrice, saleOnly, comboOnly, inStockOnly]);

  const openFilterModal = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setTempMinPrice(minPrice);
    setTempMaxPrice(maxPrice);
    setTempSaleOnly(saleOnly);
    setTempComboOnly(comboOnly);
    setTempInStockOnly(inStockOnly);
    setTempSortBy(sortBy);
    setFilterModalVisible(true);
  }, [minPrice, maxPrice, saleOnly, comboOnly, inStockOnly, sortBy]);

  const closeFilterModal = useCallback(() => {
    setFilterModalVisible(false);
  }, []);

  const handleApplyFilter = useCallback(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setMinPrice(tempMinPrice);
    setMaxPrice(tempMaxPrice);
    setSaleOnly(tempSaleOnly);
    setComboOnly(tempComboOnly);
    setInStockOnly(tempInStockOnly);
    setSortBy(tempSortBy);
    setFilterModalVisible(false);
  }, [tempMinPrice, tempMaxPrice, tempSaleOnly, tempComboOnly, tempInStockOnly, tempSortBy]);

  const handleResetFilters = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setTempMinPrice(0);
    setTempMaxPrice(SLIDER_MAX_LIMIT);
    setTempSaleOnly(false);
    setTempComboOnly(false);
    setTempInStockOnly(false);
    setTempSortBy('newest');
  }, []);

  const handleClearAllActiveFilters = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setMinPrice(0);
    setMaxPrice(SLIDER_MAX_LIMIT);
    setSaleOnly(false);
    setComboOnly(false);
    setInStockOnly(false);
  }, []);

  const previewCount = useMemo(() => {
    if (!filterModalVisible) return allProducts.length;

    let items = [...realtimeProducts];

    // Lọc theo category
    const catTarget = (selectedSubCategory || selectedCategory).toLowerCase().trim();
    if (catTarget && catTarget !== 'all') {
      const matchedGroup = categories.find(
        (g) =>
          g.id.toLowerCase() === catTarget ||
          g.name.toLowerCase() === catTarget ||
          (g.enName && g.enName.toLowerCase() === catTarget)
      );

      const targetSubs = matchedGroup?.subs ? matchedGroup.subs.map((s) => s.toLowerCase()) : [];
      const matchCriteria = [
        catTarget,
        ...(matchedGroup?.id ? [matchedGroup.id.toLowerCase()] : []),
        ...(matchedGroup?.name ? [matchedGroup.name.toLowerCase()] : []),
        ...(matchedGroup?.enName ? [matchedGroup.enName.toLowerCase()] : []),
        ...targetSubs,
      ];

      items = items.filter((p) => {
        const pCat = (p.category || '').toLowerCase();
        return matchCriteria.some((c) => pCat.includes(c) || c.includes(pCat));
      });
    }

    // Lọc theo search
    if (params.search && params.search.trim() !== '') {
      items = searchAndRankProducts(items, params.search.trim(), 1000);
    }

    // Lọc theo khoảng giá tạm thời
    if (tempMinPrice > 0 || tempMaxPrice < SLIDER_MAX_LIMIT) {
      items = items.filter((p) => {
        const price = getProductPrice(p);
        if (price < tempMinPrice) return false;
        if (tempMaxPrice < SLIDER_MAX_LIMIT && price > tempMaxPrice) return false;
        return true;
      });
    }

    // Lọc theo giảm giá
    if (tempSaleOnly) {
      items = items.filter((p) => {
        const hasSale = (p.sale && p.sale > 0) || (p.salePrice && p.price && p.salePrice < p.price);
        return Boolean(hasSale);
      });
    }

    // Lọc theo combo
    if (tempComboOnly) {
      items = items.filter((p) =>
        Boolean(
          (p as any).isCombo ||
          (p.category || '').toLowerCase().includes('combo') ||
          (p.category || '').toLowerCase().includes('value')
        )
      );
    }

    // Lọc theo còn hàng
    if (tempInStockOnly) {
      items = items.filter((p) => !checkOutOfStock(p));
    }

    return items.length;
  }, [
    filterModalVisible,
    realtimeProducts,
    selectedCategory,
    selectedSubCategory,
    categories,
    params.search,
    tempMinPrice,
    tempMaxPrice,
    tempSaleOnly,
    tempComboOnly,
    tempInStockOnly,
    allProducts.length,
  ]);

  const fetchItems = useCallback(() => {
    let items = [...realtimeProducts];

    // Lọc theo category
    const catTarget = (selectedSubCategory || selectedCategory).toLowerCase().trim();
    if (catTarget && catTarget !== 'all') {
      const matchedGroup = categories.find(
        (g) =>
          g.id.toLowerCase() === catTarget ||
          g.name.toLowerCase() === catTarget ||
          (g.enName && g.enName.toLowerCase() === catTarget)
      );

      const targetSubs = matchedGroup?.subs ? matchedGroup.subs.map((s) => s.toLowerCase()) : [];
      const matchCriteria = [
        catTarget,
        ...(matchedGroup?.id ? [matchedGroup.id.toLowerCase()] : []),
        ...(matchedGroup?.name ? [matchedGroup.name.toLowerCase()] : []),
        ...(matchedGroup?.enName ? [matchedGroup.enName.toLowerCase()] : []),
        ...targetSubs,
      ];

      items = items.filter((p) => {
        const pCat = (p.category || '').toLowerCase();
        return matchCriteria.some((c) => pCat.includes(c) || c.includes(pCat));
      });
    }

    // Lọc theo search (hỗ trợ đảo từ, không dấu, từ không liền nhau)
    if (params.search && params.search.trim() !== '') {
      items = searchAndRankProducts(items, params.search.trim(), 1000);
    }

    // Lọc theo khoảng giá
    if (minPrice > 0 || maxPrice < SLIDER_MAX_LIMIT) {
      items = items.filter((p) => {
        const price = getProductPrice(p);
        if (price < minPrice) return false;
        if (maxPrice < SLIDER_MAX_LIMIT && price > maxPrice) return false;
        return true;
      });
    }

    // Lọc theo giảm giá
    if (saleOnly) {
      items = items.filter((p) => {
        const hasSale = (p.sale && p.sale > 0) || (p.salePrice && p.price && p.salePrice < p.price);
        return Boolean(hasSale);
      });
    }

    // Lọc theo combo quà tặng
    if (comboOnly) {
      items = items.filter((p) =>
        Boolean(
          (p as any).isCombo ||
          (p.category || '').toLowerCase().includes('combo') ||
          (p.category || '').toLowerCase().includes('value')
        )
      );
    }

    // Lọc theo còn hàng
    if (inStockOnly) {
      items = items.filter((p) => !checkOutOfStock(p));
    }

    // Sắp xếp
    if (sortBy === 'price-asc') {
      items.sort((a, b) => getProductPrice(a) - getProductPrice(b));
    } else if (sortBy === 'price-desc') {
      items.sort((a, b) => getProductPrice(b) - getProductPrice(a));
    } else if (sortBy === 'popular') {
      items.sort((a, b) => {
        const soldDiff = (b.sold || 0) - (a.sold || 0);
        if (soldDiff !== 0) return soldDiff;
        return getProductTimestamp(b) - getProductTimestamp(a);
      });
    } else {
      // newest (mặc định sản phẩm mới nhất lên đầu)
      items.sort((a, b) => {
        const tA = getProductTimestamp(a);
        const tB = getProductTimestamp(b);
        if (tB !== tA) {
          return tB - tA;
        }
        return (b.id || '').localeCompare(a.id || '');
      });
    }

    setAllProducts(items);
    setPage(1);
    setProducts(items.slice(0, PAGE_SIZE));
    setLoading(false);
    setRefreshing(false);
  }, [
    selectedCategory,
    selectedSubCategory,
    params.search,
    sortBy,
    minPrice,
    maxPrice,
    saleOnly,
    comboOnly,
    inStockOnly,
    realtimeProducts,
    categories,
  ]);

  // Load thêm khi cuộn xuống gần cuối
  const loadMore = useCallback(() => {
    if (loadingMore || products.length >= allProducts.length) return;
    setLoadingMore(true);
    const nextPage = page + 1;
    const nextSlice = allProducts.slice(0, nextPage * PAGE_SIZE);
    setProducts(nextSlice);
    setPage(nextPage);
    setLoadingMore(false);
  }, [loadingMore, page, products.length, allProducts]);

  useEffect(() => {
    if (loadingProducts) {
      setLoading(true);
    } else {
      fetchItems();
    }
  }, [fetchItems, loadingProducts]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchItems();
  };

  const activeCatName = categories.find(c => c.id === selectedCategory)?.name || t('all');
  const activeCat = categories.find(c => c.id === selectedCategory);
  const subs = activeCat?.subs || [];

  const [scrollY, setScrollY] = useState(0);
  const blurProgress = Math.min(1, Math.max(0, scrollY / 30));
  const { pageStyle } = usePageAnimation();

  const activeParentCat = categories.find((c) => c.id === selectedCategory);
  const activeMenuLabel =
    selectedSubCategory ||
    (selectedCategory && selectedCategory !== 'all' && activeParentCat?.name) ||
    t('categories');

  return (
    <View style={styles.safeArea}>
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />

      {/* ── iOS 26 NATIVE SYSTEM UIMenu (Stack.Toolbar.Menu Liquid Glass gốc của Apple) ── */}
      {Platform.OS === 'ios' && (
        <>
          <Stack.Toolbar placement="left">
            <Stack.Toolbar.Menu title={activeMenuLabel}>
              <Stack.Toolbar.Label>{`${activeMenuLabel} ▾`}</Stack.Toolbar.Label>
              {allCatsWithAll.map((cat) => {
                const hasSubs = Boolean(cat.id !== 'all' && cat.subs && cat.subs.length > 0);
                if (!hasSubs) {
                  return (
                    <Stack.Toolbar.MenuAction
                      key={cat.id}
                      isOn={selectedCategory === cat.id && !selectedSubCategory}
                      onPress={() => {
                        setSelectedCategory(cat.id);
                        setSelectedSubCategory('');
                      }}
                    >
                      {cat.name}
                    </Stack.Toolbar.MenuAction>
                  );
                }

                return (
                  <Stack.Toolbar.Menu key={cat.id} title={cat.name}>
                    <Stack.Toolbar.MenuAction
                      isOn={selectedCategory === cat.id && !selectedSubCategory}
                      onPress={() => {
                        setSelectedCategory(cat.id);
                        setSelectedSubCategory('');
                      }}
                    >
                      {`${t('all') || 'Tất cả'} ${cat.name}`}
                    </Stack.Toolbar.MenuAction>
                    {(cat.subs || []).map((sub) => (
                      <Stack.Toolbar.MenuAction
                        key={sub}
                        isOn={selectedCategory === cat.id && selectedSubCategory === sub}
                        onPress={() => {
                          setSelectedCategory(cat.id);
                          setSelectedSubCategory(sub);
                        }}
                      >
                        {sub}
                      </Stack.Toolbar.MenuAction>
                    ))}
                  </Stack.Toolbar.Menu>
                );
              })}
            </Stack.Toolbar.Menu>
          </Stack.Toolbar>

          <Stack.Toolbar placement="right">
            <Stack.Toolbar.Button
              separateBackground
              icon="magnifyingglass"
              accessibilityLabel="Tìm kiếm"
              onPress={() => router.push('/search' as any)}
            />
            <Stack.Toolbar.Button
              separateBackground
              accessibilityLabel="Yêu thích"
              onPress={() => router.push('/favorites' as any)}
            >
              <Stack.Toolbar.Icon sf="heart" />
              {favoriteCount > 0 && (
                <Stack.Toolbar.Badge>
                  {favoriteCount > 99 ? '99+' : String(favoriteCount)}
                </Stack.Toolbar.Badge>
              )}
            </Stack.Toolbar.Button>
            <Stack.Toolbar.Button
              separateBackground
              accessibilityLabel={t('cartTab') || 'Giỏ hàng'}
              onPress={() => router.push('/cart' as any)}
            >
              <Stack.Toolbar.Icon sf="cart" />
              {cartCount > 0 && (
                <Stack.Toolbar.Badge>
                  {cartCount > 99 ? '99+' : String(cartCount)}
                </Stack.Toolbar.Badge>
              )}
            </Stack.Toolbar.Button>
          </Stack.Toolbar>
        </>
      )}

      {/* ── Lớp nền mờ dần đầu trang (iOS & Android) ── */}
      {Platform.OS === 'ios' ? (
        <View
          style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + 56 + 24, zIndex: 40 }}
          pointerEvents="none"
        >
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
        </View>
      ) : (
      /* ── Header cho Android ── */
      <View style={[styles.header, { paddingTop: insets.top + 8, height: insets.top + 56 }]}>
        <View style={[StyleSheet.absoluteFill, { height: insets.top + 56 + 24 }]} pointerEvents="none">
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
        </View>
        {/* Cụm tiêu đề Danh mục dạng Pill nổi chuẩn Material 3 trên Android — giữ hiển thị khi mở menu */}
        {(() => {
          const activeParent = categories.find((c) => c.id === selectedCategory);
          const triggerLabel =
            selectedSubCategory ||
            (selectedCategory && selectedCategory !== 'all' && activeParent?.name) ||
            t('categories');
          return (
            <ScalePressable
              onPress={modalVisible ? () => closeCategoryModal() : openCategoryModal}
              activeScale={0.95}
              style={{ maxWidth: SCREEN_WIDTH - 188 }}
            >
              <View style={styles.categoryGlassPill}>
                <Text style={styles.headerTitleText} numberOfLines={1} ellipsizeMode="tail">
                  {triggerLabel}
                </Text>
                <Ionicons
                  name={modalVisible ? 'chevron-up' : 'chevron-down'}
                  size={16}
                  color={Colors.textPrimary}
                  style={{ marginLeft: 6 }}
                />
              </View>
            </ScalePressable>
          );
        })()}

        <LiquidGlassContainerView spacing={20} style={styles.headerActions}>
          <BlurButton
            isDark={isDark}
            style={styles.iconBtn}
            onPress={() => router.push('/search' as any)}
            accessibilityLabel="Tìm kiếm"
          >
            <Ionicons name="search-outline" size={20} color={Colors.textPrimary} />
          </BlurButton>
          <BlurButton
            isDark={isDark}
            style={styles.iconBtn}
            onPress={() => router.push('/favorites' as any)}
            accessibilityLabel="Yêu thích"
          >
            <Ionicons name="heart-outline" size={20} color={Colors.textPrimary} />
            {favoriteCount > 0 && (
              <View style={styles.notificationBadge} pointerEvents="none">
                <Text style={styles.notificationBadgeText}>
                  {favoriteCount > 99 ? '99+' : favoriteCount}
                </Text>
              </View>
            )}
          </BlurButton>
          <BlurButton
            isDark={isDark}
            style={styles.iconBtn}
            onPress={() => router.push('/cart' as any)}
            accessibilityLabel={t('cartTab') || 'Giỏ hàng'}
          >
            <Ionicons name="cart-outline" size={20} color={Colors.textPrimary} />
            {cartCount > 0 && (
              <View style={styles.notificationBadge} pointerEvents="none">
                <Text style={styles.notificationBadgeText}>
                  {cartCount > 99 ? '99+' : cartCount}
                </Text>
              </View>
            )}
          </BlurButton>
        </LiquidGlassContainerView>
      </View>
      )}

      {/* ── Product FlatList dạng lưới 2 cột card dọc chuẩn trang chủ ── */}
      <FlatList
        key="products-2-col-grid"
        numColumns={2}
        columnWrapperStyle={styles.columnWrapper}
        data={loading ? [] : products}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <ProductCard product={item} cardWidth={CARD_WIDTH} />}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{ paddingTop: insets.top + 56 + 4, paddingBottom: 110 }}
        onScroll={(e) => {
          const y = e.nativeEvent.contentOffset.y;
          setScrollY((prev) => (y > 60 && prev > 60 ? prev : y));
        }}
        scrollEventThrottle={16}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        windowSize={5}
        maxToRenderPerBatch={6}
        initialNumToRender={6}
        removeClippedSubviews={Platform.OS === 'android'}
        updateCellsBatchingPeriod={50}
        ListHeaderComponent={
          <View>
            {/* ── Category Bubbles: 1 hàng ngang cuộn ── */}
            <View style={styles.bubblesSection}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.bubbleRow}
              >
                {allCatsWithAll.map((cat, idx) => (
                  <React.Fragment key={cat.id}>
                    <CategoryBubble
                      cat={cat}
                      isSelected={selectedCategory === cat.id}
                      isDark={isDark}
                      onPress={() => {
                        setSelectedCategory(cat.id);
                        setSelectedSubCategory('');
                      }}
                    />
                    {idx === 0 && (
                      <CategoryBubble
                        cat={{ id: 'flash-sale', name: 'Sale Lễ Hội', subs: [] }}
                        isSelected={false}
                        isDark={isDark}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                          router.push('/flash-sale' as any);
                        }}
                      />
                    )}
                  </React.Fragment>
                ))}
              </ScrollView>
            </View>

            {/* ── Sub-category chips ── */}
            {subs.length > 0 && (
              <View style={styles.subChipsContainer}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.subChipList}
                >
                  <ScalePressable
                    style={[styles.subChip, selectedSubCategory === '' && styles.subChipActive]}
                    onPress={() => setSelectedSubCategory('')}
                    activeScale={0.93}
                  >
                    <Text style={[styles.subChipText, selectedSubCategory === '' && styles.subChipTextActive]}>
                      {t('all')}
                    </Text>
                  </ScalePressable>
                  {subs.map((sub, i) => (
                    <ScalePressable
                      key={i}
                      style={[styles.subChip, selectedSubCategory === sub && styles.subChipActive]}
                      onPress={() => setSelectedSubCategory(selectedSubCategory === sub ? '' : sub)}
                      activeScale={0.93}
                    >
                      <Text style={[styles.subChipText, selectedSubCategory === sub && styles.subChipTextActive]}>
                        {sub}
                      </Text>
                    </ScalePressable>
                  ))}
                </ScrollView>
              </View>
            )}

            {/* ── Section Title + Sort ── */}
            <View style={styles.sectionTitleRow}>
              <Text style={styles.sectionTitle}>
                {selectedSubCategory || (activeCatName === t('all') ? t('allProducts') : activeCatName)}
              </Text>
              <Text style={styles.countText}>{allProducts.length} {t('productsCount')}</Text>
            </View>
            <View style={styles.sortContainer}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sortRow}>
                {/* Nút Kích hoạt Bộ lọc chuyên sâu */}
                <ScalePressable
                  style={[styles.filterTriggerChip, activeFilterCount > 0 && styles.filterTriggerChipActive]}
                  onPress={openFilterModal}
                  activeScale={0.93}
                >
                  <Ionicons
                    name="options-outline"
                    size={15}
                    color={activeFilterCount > 0 ? '#FFFFFF' : (isDark ? '#E8CCB2' : '#9C7156')}
                  />
                  <Text style={[styles.filterTriggerText, activeFilterCount > 0 && styles.filterTriggerTextActive]}>
                    {t('filterBtn')}
                  </Text>
                  {activeFilterCount > 0 && (
                    <View style={styles.filterTriggerBadge}>
                      <Text style={styles.filterTriggerBadgeText}>{activeFilterCount}</Text>
                    </View>
                  )}
                </ScalePressable>

                {/* Nút Xóa nhanh tất cả bộ lọc */}
                {activeFilterCount > 0 && (
                  <ScalePressable
                    style={styles.clearFilterChip}
                    onPress={handleClearAllActiveFilters}
                    activeScale={0.93}
                  >
                    <Ionicons name="close-circle" size={14} color="#9C7156" />
                    <Text style={styles.clearFilterText}>{t('clearActiveFilters')}</Text>
                  </ScalePressable>
                )}

                {SORT_OPTIONS.map(opt => {
                  const isActive = sortBy === opt.id;
                  return (
                    <ScalePressable
                      key={opt.id}
                      style={[styles.sortChip, isActive && styles.sortChipActive]}
                      onPress={() => setSortBy(opt.id as any)}
                      activeScale={0.93}
                    >
                      {isActive && <View style={styles.sortActiveDot} />}
                      <Text style={[styles.sortText, isActive && styles.sortTextActive]}>{opt.label}</Text>
                    </ScalePressable>
                  );
                })}
              </ScrollView>
            </View>
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <View style={styles.skeletonGrid}>
              {[1, 2, 3, 4, 5, 6].map((key) => (
                <ProductCardSkeleton key={key} cardWidth={CARD_WIDTH} />
              ))}
            </View>
          ) : (
            <View style={styles.emptyWrap}>
              <Ionicons name="cube-outline" size={48} color="#C8B89A" />
              <Text style={styles.emptyTitle}>{t('noProducts')}</Text>
              <Text style={styles.emptyDesc}>{t('noProductsDesc')}</Text>
            </View>
          )
        }
        ListFooterComponent={
          loadingMore ? (
            <View style={{ paddingVertical: 20, alignItems: 'center' }}>
              <ActivityIndicator size="small" color="#111111" />
            </View>
          ) : undefined
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#111111"
            colors={['#111111']}
          />
        }
      />

      {/* ── Android Material 3 Cascading Dropdown Menu: Danh mục cha & Submenu xếp tầng bên phải ── */}
      <Modal
        visible={modalVisible}
        transparent
        statusBarTranslucent
        animationType="none"
        onRequestClose={() => (expandedParentCat ? closeSubMenu() : closeCategoryModal())}
      >
        <Animated.View style={[modalStyles.backdrop, { opacity: backdropAnim }]}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => closeCategoryModal()}
          />

          {(() => {
            const dropdownTop = insets.top + 56 + 6;
            const maxPrimaryHeight = Math.min(440, SCREEN_HEIGHT - dropdownTop - insets.bottom - 108);
            const subItemCount = expandedParentCat ? (expandedParentCat.subs?.length || 0) + 1 : 0;
            const estimatedSubHeight = Math.min(280, subItemCount * M3_ROW_HEIGHT + 16);
            const rawSubTop = dropdownTop + 8 + expandedRowIndex * M3_ROW_HEIGHT - primaryScrollY;
            const minSubTop = dropdownTop + 4;
            const maxSubTop = Math.max(
              minSubTop,
              SCREEN_HEIGHT - insets.bottom - 102 - estimatedSubHeight
            );
            const subMenuTop = Math.max(minSubTop, Math.min(rawSubTop, maxSubTop));

            return (
              <>
                {/* Menu cấp 1 — thả ngay dưới nút Pill */}
                <Animated.View
                  style={[
                    modalStyles.popoverAnchor,
                    {
                      top: dropdownTop,
                      opacity: backdropAnim,
                      transformOrigin: 'top left',
                      transform: [{ scale: sheetScale }],
                    },
                  ]}
                >
                  <View style={modalStyles.popoverCard}>
                    <ScrollView
                      showsVerticalScrollIndicator={false}
                      bounces={false}
                      style={[modalStyles.popoverScroll, { maxHeight: maxPrimaryHeight }]}
                      onScroll={(e) => setPrimaryScrollY(e.nativeEvent.contentOffset.y)}
                      scrollEventThrottle={16}
                    >
                      {allCatsWithAll.map((cat, idx) => {
                        const hasSubs = Boolean(cat.id !== 'all' && cat.subs && cat.subs.length > 0);
                        const isSelected = selectedCategory === cat.id;
                        const isExpanded = expandedParentCat?.id === cat.id;

                        return (
                          <React.Fragment key={cat.id}>
                            <TouchableOpacity
                              style={[
                                modalStyles.menuRow,
                                isExpanded && modalStyles.menuRowExpanded,
                              ]}
                              activeOpacity={0.7}
                              onPress={() => {
                                if (hasSubs) {
                                  openSubMenu(cat, idx);
                                } else {
                                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                                  closeCategoryModal(() => {
                                    setSelectedCategory(cat.id);
                                    setSelectedSubCategory('');
                                  });
                                }
                              }}
                            >
                              <Text
                                style={[
                                  modalStyles.menuRowText,
                                  (isSelected || isExpanded) && modalStyles.menuRowTextActive,
                                ]}
                                numberOfLines={1}
                              >
                                {cat.name}
                              </Text>
                              {isSelected && !hasSubs && (
                                <Ionicons name="checkmark" size={17} color="#9C7156" />
                              )}
                              {hasSubs && (
                                <View style={modalStyles.menuRightGroup}>
                                  {isSelected && !isExpanded && (
                                    <Ionicons name="checkmark" size={15} color="#9C7156" style={{ marginRight: 4 }} />
                                  )}
                                  <Ionicons
                                    name="chevron-forward"
                                    size={15}
                                    color={
                                      isExpanded
                                        ? Colors.textPrimary
                                        : isDark
                                        ? 'rgba(255,255,255,0.55)'
                                        : 'rgba(43,41,40,0.5)'
                                    }
                                  />
                                </View>
                              )}
                            </TouchableOpacity>
                            {idx === 0 && <View style={modalStyles.menuDivider} />}
                          </React.Fragment>
                        );
                      })}
                    </ScrollView>
                  </View>
                </Animated.View>

                {/* Menu cấp 2 — xếp tầng nổi bên phải, căn ngang hàng danh mục cha đang chọn */}
                {expandedParentCat && (
                  <Animated.View
                    style={[
                      modalStyles.subMenuAnchor,
                      {
                        top: subMenuTop,
                        opacity: subMenuAnim,
                        transformOrigin: 'top left',
                        transform: [
                          {
                            scale: subMenuAnim.interpolate({
                              inputRange: [0, 1],
                              outputRange: [0.92, 1],
                            }),
                          },
                          {
                            translateX: subMenuAnim.interpolate({
                              inputRange: [0, 1],
                              outputRange: [-8, 0],
                            }),
                          },
                        ],
                      },
                    ]}
                  >
                    <View style={modalStyles.subMenuCard}>
                      <ScrollView
                        showsVerticalScrollIndicator={false}
                        bounces={false}
                        style={modalStyles.subMenuScroll}
                      >
                        {/* Mục chọn tất cả trong danh mục cha */}
                        <TouchableOpacity
                          style={modalStyles.subRow}
                          activeOpacity={0.7}
                          onPress={() => {
                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                            const parentId = expandedParentCat.id;
                            closeCategoryModal(() => {
                              setSelectedCategory(parentId);
                              setSelectedSubCategory('');
                            });
                          }}
                        >
                          <Text
                            style={[
                              modalStyles.subRowText,
                              selectedCategory === expandedParentCat.id &&
                                !selectedSubCategory &&
                                modalStyles.menuRowTextActive,
                            ]}
                            numberOfLines={1}
                          >
                            {t('all') || 'Tất cả'} {expandedParentCat.name}
                          </Text>
                          {selectedCategory === expandedParentCat.id && !selectedSubCategory && (
                            <Ionicons name="checkmark" size={16} color="#9C7156" />
                          )}
                        </TouchableOpacity>

                        {/* Danh sách các danh mục con */}
                        {(expandedParentCat.subs || []).map((sub) => {
                          const isSubActive =
                            selectedCategory === expandedParentCat.id && selectedSubCategory === sub;
                          return (
                            <TouchableOpacity
                              key={sub}
                              style={modalStyles.subRow}
                              activeOpacity={0.7}
                              onPress={() => {
                                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                                const parentId = expandedParentCat.id;
                                closeCategoryModal(() => {
                                  setSelectedCategory(parentId);
                                  setSelectedSubCategory(sub);
                                });
                              }}
                            >
                              <Text
                                style={[
                                  modalStyles.subRowText,
                                  isSubActive && modalStyles.menuRowTextActive,
                                ]}
                                numberOfLines={1}
                              >
                                {sub}
                              </Text>
                              {isSubActive && (
                                <Ionicons name="checkmark" size={16} color="#9C7156" />
                              )}
                            </TouchableOpacity>
                          );
                        })}
                      </ScrollView>
                    </View>
                  </Animated.View>
                )}
              </>
            );
          })()}
        </Animated.View>
      </Modal>

      {/* ── Modal: Bộ lọc chuyên sâu (Advanced Filter Bottom Sheet) ── */}
      <AnimatedBottomSheetModal
        visible={filterModalVisible}
        onClose={closeFilterModal}
        contentStyle={{ paddingHorizontal: 0 }}
      >
        <View style={filterModalStyles.container}>
          {/* Header */}
          <View style={filterModalStyles.header}>
            <View style={filterModalStyles.titleGroup}>
              <View style={filterModalStyles.iconCircle}>
                <Ionicons name="options" size={17} color="#9C7156" />
              </View>
              <Text style={filterModalStyles.title}>{t('filterModalTitle')}</Text>
            </View>

            <View style={filterModalStyles.headerActions}>
              {(tempMinPrice > 0 || tempMaxPrice < SLIDER_MAX_LIMIT || tempSaleOnly || tempComboOnly || tempInStockOnly || tempSortBy !== 'newest') && (
                <TouchableOpacity
                  onPress={handleResetFilters}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  style={filterModalStyles.resetBtn}
                >
                  <Text style={filterModalStyles.resetBtnText}>{t('resetFilterBtn')}</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                onPress={closeFilterModal}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={filterModalStyles.closeBtn}
              >
                <Ionicons name="close" size={18} color={Colors.textPrimary} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Scrollable Content */}
          <ScrollView
            showsVerticalScrollIndicator={false}
            scrollEnabled={!sliderDragging}
            style={filterModalStyles.scrollBody}
            contentContainerStyle={filterModalStyles.scrollContent}
          >
            {/* 1. Khoảng giá với thanh Progress Range Slider */}
            <View style={filterModalStyles.section}>
              <View style={filterModalStyles.sectionHeader}>
                <Ionicons name="pricetag" size={15} color="#9C7156" />
                <Text style={filterModalStyles.sectionTitle}>{t('priceRangeSection')}</Text>
              </View>
              <PriceRangeSlider
                minPrice={tempMinPrice}
                maxPrice={tempMaxPrice}
                maxLimit={SLIDER_MAX_LIMIT}
                onChange={(min, max) => {
                  setTempMinPrice(min);
                  setTempMaxPrice(max);
                }}
                onDragStateChange={setSliderDragging}
                isDark={isDark}
              />
            </View>

            {/* 2. Ưu đãi & Kiểu loại */}
            <View style={filterModalStyles.section}>
              <View style={filterModalStyles.sectionHeader}>
                <Ionicons name="ticket" size={15} color="#9C7156" />
                <Text style={filterModalStyles.sectionTitle}>{t('filterOffersSection')}</Text>
              </View>
              <View style={filterModalStyles.chipsGrid}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setTempSaleOnly((prev) => !prev);
                  }}
                  style={[
                    filterModalStyles.filterPill,
                    tempSaleOnly && filterModalStyles.filterPillActive,
                  ]}
                >
                  {tempSaleOnly && <View style={filterModalStyles.pillActiveDot} />}
                  <Ionicons
                    name="pricetag"
                    size={14}
                    color={tempSaleOnly ? '#9C7156' : isDark ? '#E8CCB2' : '#7C5332'}
                  />
                  <Text
                    style={[
                      filterModalStyles.filterPillText,
                      tempSaleOnly && filterModalStyles.filterPillTextActive,
                    ]}
                  >
                    {t('filterSaleOnly')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setTempComboOnly((prev) => !prev);
                  }}
                  style={[
                    filterModalStyles.filterPill,
                    tempComboOnly && filterModalStyles.filterPillActive,
                  ]}
                >
                  {tempComboOnly && <View style={filterModalStyles.pillActiveDot} />}
                  <Ionicons
                    name="gift"
                    size={14}
                    color={tempComboOnly ? '#9C7156' : isDark ? '#E8CCB2' : '#7C5332'}
                  />
                  <Text
                    style={[
                      filterModalStyles.filterPillText,
                      tempComboOnly && filterModalStyles.filterPillTextActive,
                    ]}
                  >
                    {t('filterComboOnly')}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* 3. Tình trạng hàng */}
            <View style={filterModalStyles.section}>
              <View style={filterModalStyles.sectionHeader}>
                <Ionicons name="cube" size={15} color="#9C7156" />
                <Text style={filterModalStyles.sectionTitle}>{t('stockSection')}</Text>
              </View>
              <View style={filterModalStyles.chipsGrid}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setTempInStockOnly(false);
                  }}
                  style={[
                    filterModalStyles.filterPill,
                    !tempInStockOnly && filterModalStyles.filterPillActive,
                  ]}
                >
                  {!tempInStockOnly && <View style={filterModalStyles.pillActiveDot} />}
                  <Text
                    style={[
                      filterModalStyles.filterPillText,
                      !tempInStockOnly && filterModalStyles.filterPillTextActive,
                    ]}
                  >
                    {t('filterAllStock')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setTempInStockOnly(true);
                  }}
                  style={[
                    filterModalStyles.filterPill,
                    tempInStockOnly && filterModalStyles.filterPillActive,
                  ]}
                >
                  {tempInStockOnly && <View style={filterModalStyles.pillActiveDot} />}
                  <Ionicons
                    name="cube"
                    size={14}
                    color={tempInStockOnly ? '#9C7156' : isDark ? '#E8CCB2' : '#7C5332'}
                  />
                  <Text
                    style={[
                      filterModalStyles.filterPillText,
                      tempInStockOnly && filterModalStyles.filterPillTextActive,
                    ]}
                  >
                    {t('filterInStockOnly')}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* 4. Sắp xếp hiển thị */}
            <View style={filterModalStyles.section}>
              <View style={filterModalStyles.sectionHeader}>
                <Ionicons name="swap-vertical" size={15} color="#9C7156" />
                <Text style={filterModalStyles.sectionTitle}>{t('sortSection')}</Text>
              </View>
              <View style={filterModalStyles.chipsGrid}>
                {SORT_OPTIONS.map((opt) => {
                  const isSelected = tempSortBy === opt.id;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      activeOpacity={0.8}
                      onPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        setTempSortBy(opt.id as any);
                      }}
                      style={[
                        filterModalStyles.filterPill,
                        isSelected && filterModalStyles.filterPillActive,
                      ]}
                    >
                      {isSelected && <View style={filterModalStyles.pillActiveDot} />}
                      <Text
                        style={[
                          filterModalStyles.filterPillText,
                          isSelected && filterModalStyles.filterPillTextActive,
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </ScrollView>

          {/* Footer CTA */}
          <View style={filterModalStyles.footer}>
            <TouchableOpacity
              activeOpacity={0.88}
              onPress={handleApplyFilter}
              style={filterModalStyles.applyBtn}
            >
              <Text style={filterModalStyles.applyBtnText}>
                {t('applyFilterBtn').replace('{count}', String(previewCount))}
              </Text>
              <Ionicons name="arrow-forward" size={17} color="#FFFFFF" style={{ marginLeft: 6 }} />
            </TouchableOpacity>
          </View>
        </View>
      </AnimatedBottomSheetModal>
    </View>
  );
}

const getStyles = (Colors: any, isDark: boolean) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: Colors.background,
    },

    // Header
    header: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      zIndex: 50,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingBottom: Platform.OS === 'android' ? 8 : 4,
      backgroundColor: 'transparent',
    },
    categoryGlassPill: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      height: 44,
      paddingHorizontal: 18,
      borderRadius: 22,
      backgroundColor: isDark ? '#1E1E1E' : '#FFFFFF',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0.35 : 0.08,
      shadowRadius: 8,
      elevation: 4,
    },
    headerTitleText: {
      fontSize: 17,
      fontWeight: '700',
      color: Colors.textPrimary,
      letterSpacing: -0.2,
      flexShrink: 1,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    iconBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
      backgroundColor: isDark ? '#121212' : '#FFFFFF',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8E1D8',
    },
    notificationBadge: {
      position: 'absolute',
      top: -1,
      right: -1,
      backgroundColor: '#9C7156',
      minWidth: 18,
      height: 18,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 4,
      zIndex: 99,
    },
    notificationBadgeText: {
      color: '#FFFFFF',
      fontSize: 10.5,
      fontWeight: '700',
    },
    badge: {
      backgroundColor: '#9C7156',
      alignItems: 'center',
      justifyContent: 'center',
    },

    // Bubbles
    bubblesSection: {
      paddingTop: 4,
      paddingBottom: 8,
      backgroundColor: Colors.background,
    },
    bubbleRow: {
      paddingHorizontal: 16,
      paddingBottom: 4,
    },

    // Sub-category chips
    subChipsContainer: {
      backgroundColor: Colors.background,
      paddingVertical: 2,
    },
    subChipList: {
      paddingHorizontal: 16,
      paddingVertical: 6,
      flexDirection: 'row',
      alignItems: 'center',
    },
    subChip: {
      height: 38,
      borderRadius: 19,
      paddingHorizontal: 16,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: isDark ? '#2C2C2C' : '#FFFFFF',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8E1D8',
      marginRight: 8,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: isDark ? 0 : 0.04,
      shadowRadius: 3,
      elevation: isDark ? 0 : 1,
    },
    subChipActive: {
      backgroundColor: '#9C7156',
      borderColor: '#9C7156',
      shadowColor: '#9C7156',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.22,
      shadowRadius: 5,
      elevation: 3,
    },
    subChipText: {
      fontSize: 13,
      fontWeight: '600',
      color: isDark ? '#E8CCB2' : '#6E665D',
    },
    subChipTextActive: {
      color: '#FFFFFF',
      fontWeight: '700',
    },

    // Section Header + Sort
    sectionTitleRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 8,
    },
    sectionTitle: {
      fontSize: 18,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    countText: {
      fontSize: 12,
      color: Colors.textMuted,
      fontWeight: '500',
    },
    sortContainer: {
      paddingBottom: 8,
    },
    sortRow: {
      paddingHorizontal: 16,
      flexDirection: 'row',
      alignItems: 'center',
    },
    // Nút Bộ lọc trigger
    filterTriggerChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      height: 34,
      paddingHorizontal: 13,
      borderRadius: 17,
      backgroundColor: isDark ? '#1E1E1E' : '#FAF8F5',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(232, 204, 178, 0.22)' : '#E8E1D8',
      marginRight: 8,
    },
    filterTriggerChipActive: {
      backgroundColor: '#9C7156',
      borderColor: '#9C7156',
    },
    filterTriggerText: {
      fontSize: 12,
      fontWeight: '600',
      color: isDark ? '#E8CCB2' : '#9C7156',
    },
    filterTriggerTextActive: {
      color: '#FFFFFF',
      fontWeight: '700',
    },
    filterTriggerBadge: {
      minWidth: 17,
      height: 17,
      borderRadius: 8.5,
      backgroundColor: '#FFFFFF',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 3,
      marginLeft: 2,
    },
    filterTriggerBadgeText: {
      fontSize: 10,
      fontWeight: '800',
      color: '#9C7156',
      lineHeight: 12,
    },
    clearFilterChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      height: 34,
      paddingHorizontal: 11,
      borderRadius: 17,
      backgroundColor: isDark ? '#231C18' : '#F6EFEB',
      borderWidth: 1,
      borderColor: '#9C7156',
      marginRight: 8,
    },
    clearFilterText: {
      fontSize: 12,
      fontWeight: '600',
      color: '#9C7156',
    },

    // Sort chips
    sortChip: {
      height: 34,
      borderRadius: 17,
      paddingHorizontal: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? '#2C2C2C' : '#FFFFFF',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8E1D8',
      marginRight: 8,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: isDark ? 0 : 0.03,
      shadowRadius: 2,
      elevation: isDark ? 0 : 1,
    },
    sortChipActive: {
      backgroundColor: isDark ? '#2C2C2C' : '#F6F4EC',
      borderWidth: 1.5,
      borderColor: '#9C7156',
    },
    sortActiveDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: '#9C7156',
      marginRight: 6,
    },
    sortText: {
      fontSize: 12,
      color: isDark ? '#B0B0B0' : '#6E665D',
      fontWeight: '500',
    },
    sortTextActive: {
      color: isDark ? '#E8CCB2' : '#9C7156',
      fontWeight: '700',
    },

    // Lưới 2 cột & Skeleton Grid
    columnWrapper: {
      justifyContent: 'space-between',
      paddingHorizontal: 16,
    },
    skeletonGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingTop: 6,
    },

    // Loading / Empty
    loadingWrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
    },
    loadingText: {
      fontSize: 13,
      color: Colors.textMuted,
    },
    emptyWrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 32,
      gap: 12,
    },
    emptyTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    emptyDesc: {
      fontSize: 13,
      color: Colors.textMuted,
      textAlign: 'center',
      lineHeight: 20,
    },
  });

const getModalStyles = (Colors: any, isDark: boolean) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'transparent',
    },
    popoverAnchor: {
      position: 'absolute',
      left: 16,
      width: M3_PRIMARY_WIDTH,
      zIndex: 10,
    },
    popoverCard: {
      borderRadius: 12,
      backgroundColor: isDark ? '#1C1B1A' : '#F2EFEA',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: isDark ? 0.5 : 0.16,
      shadowRadius: 18,
      elevation: 10,
      overflow: 'hidden',
    },
    popoverScroll: {
      paddingVertical: 8,
    },
    menuRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      height: M3_ROW_HEIGHT,
      paddingHorizontal: 16,
      marginHorizontal: 6,
      borderRadius: 8,
    },
    menuRowExpanded: {
      backgroundColor: isDark ? '#2E2B28' : '#E2DDD5',
    },
    menuRowText: {
      flex: 1,
      fontSize: 15.5,
      fontWeight: '500',
      color: Colors.textPrimary,
      marginRight: 8,
    },
    menuRowTextActive: {
      fontWeight: '600',
      color: isDark ? '#E8CCB2' : '#2B2928',
    },
    menuRightGroup: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    menuDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(43, 41, 40, 0.10)',
      marginHorizontal: 12,
      marginVertical: 4,
    },
    subMenuAnchor: {
      position: 'absolute',
      left: M3_SUB_LEFT,
      width: M3_SUB_WIDTH,
      zIndex: 20,
    },
    subMenuCard: {
      borderRadius: 12,
      backgroundColor: isDark ? '#242220' : '#F7F5F0',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: isDark ? 0.55 : 0.18,
      shadowRadius: 20,
      elevation: 16,
      overflow: 'hidden',
    },
    subMenuScroll: {
      maxHeight: 280,
      paddingVertical: 8,
    },
    subRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      height: M3_ROW_HEIGHT,
      paddingHorizontal: 16,
    },
    subRowText: {
      flex: 1,
      fontSize: 15.5,
      fontWeight: '500',
      color: Colors.textPrimary,
      marginRight: 8,
    },
  });

const getFilterModalStyles = (Colors: any, isDark: boolean) =>
  StyleSheet.create({
    container: {
      paddingTop: 2,
    },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 20,
      paddingBottom: 14,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? '#222222' : '#F0ECE6',
    },
    titleGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    iconCircle: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: isDark ? 'rgba(156, 113, 86, 0.2)' : '#FAF4EF',
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      fontSize: 17,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    resetBtn: {
      paddingVertical: 4,
      paddingHorizontal: 8,
    },
    resetBtnText: {
      fontSize: 13,
      fontWeight: '600',
      color: '#9C7156',
    },
    closeBtn: {
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: isDark ? '#1E1E1E' : '#F0ECE6',
      alignItems: 'center',
      justifyContent: 'center',
    },
    scrollBody: {
      maxHeight: Dimensions.get('window').height * 0.48,
    },
    scrollContent: {
      paddingHorizontal: 20,
      paddingTop: 14,
      paddingBottom: 10,
    },
    section: {
      marginBottom: 16,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 10,
    },
    sectionTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    chipsGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    filterPill: {
      height: 38,
      borderRadius: 19,
      paddingHorizontal: 15,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? '#1E1E1E' : '#FAF8F5',
      borderWidth: 1,
      borderColor: isDark ? 'transparent' : '#E8E1D8',
    },
    filterPillActive: {
      borderColor: '#9C7156',
      borderWidth: 1.5,
      backgroundColor: isDark ? 'rgba(156, 113, 86, 0.22)' : 'rgba(156, 113, 86, 0.08)',
    },
    pillActiveDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: '#9C7156',
      marginRight: 6,
    },
    filterPillText: {
      fontSize: 13,
      color: Colors.textPrimary,
    },
    filterPillTextActive: {
      fontWeight: '700',
      color: '#9C7156',
    },
    footer: {
      paddingHorizontal: 20,
      paddingTop: 8,
      paddingBottom: Platform.OS === 'ios' ? 0 : 4,
      borderTopWidth: 1,
      borderTopColor: isDark ? '#222222' : '#F0ECE6',
    },
    applyBtn: {
      height: 52,
      borderRadius: 26,
      backgroundColor: '#9C7156',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.16,
      shadowRadius: 8,
      elevation: 4,
    },
    applyBtnText: {
      fontSize: 15,
      fontWeight: '700',
      color: '#FFFFFF',
    },
  });
