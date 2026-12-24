// app/product/[id].tsx
import React, { useEffect, useState, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Dimensions,
  ActivityIndicator,
  StatusBar,
  Share,
  Platform,
  Clipboard,
  Modal,
  Animated as RNAnimated,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn, FadeInDown, SlideInDown, ZoomIn } from 'react-native-reanimated';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useThemeColor, Typography, Spacing, BorderRadius, Shadows } from '../../src/constants/theme';
import { getProductById, getProducts, getCachedProductById, incrementProductViews } from '../../src/services/productService';
import { getActiveCoupons, CouponItem } from '../../src/services/couponService';
import {
  fetchFlashSaleSettings,
  getCachedFlashSaleSettings,
  getFlashSaleStatus,
  getProductFlashSaleInfo,
  FlashSaleSettings,
} from '../../src/services/flashSaleService';
import { Product, ProductVariant } from '../../src/types';
import { formatCurrency, checkOutOfStock } from '../../src/utils/format';
import { getCategoryDiscountPercent } from '../../src/utils/shipping';
import { addRecentlyViewed, getRecentlyViewed, RecentlyViewedItem } from '../../src/utils/recentViews';
import { useCart } from '../../src/context/CartContext';
import { useWishlist } from '../../src/context/WishlistContext';
import { useAuth } from '../../src/context/AuthContext';
import { ScalePressable } from '../../src/components/ScalePressable';
import { BlurButton } from '../../src/components/BlurButton';
import { FadingHeaderBackdrop } from '../../src/components/FadingHeaderBackdrop';
import { FadingBottomBackdrop } from '../../src/components/FadingBottomBackdrop';
import { LiquidGlass, LiquidGlassContainerView } from '../../src/components/LiquidGlass';
import { SymbolView } from 'expo-symbols';
import { ProductCard } from '../../src/components/ProductCard';
import { AnimatedBottomSheetModal } from '../../src/components/AnimatedBottomSheetModal';
import { ProductDetailSkeleton } from '../../src/components/ShimmerSkeleton';
import { RichDescription } from '../../src/components/RichDescription';
import { ProductReviewsSection } from '../../src/components/ProductReviewsSection';
import { useDialog } from '../../src/context/DialogContext';
import { useSettings } from '../../src/context/SettingsContext';

const { width, height: windowHeight } = Dimensions.get('window');

const AnimatedTouchableOpacity = Animated.createAnimatedComponent(TouchableOpacity);
const StatusBarComp = StatusBar as any;

export default function ProductDetailScreen() {
  const { id, variant: variantParam } = useLocalSearchParams<{ id: string; variant?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const Colors = useThemeColor();
  const isDark = Colors.cardBackground !== '#FFFFFF';
  const styles = React.useMemo(() => getStyles(Colors, isDark), [Colors, isDark]);
  const { t } = useSettings();
  const { user } = useAuth();
  const { addToCart, cartCount, applyCoupon, flyToCart, memberTier } = useCart();
  const { isFavorite, toggleFavorite } = useWishlist();
  const dialog = useDialog();

  const scrollViewRef = useRef<any>(null);
  const thumbnailScrollRef = useRef<any>(null);
  const headerCartRef = useRef<any>(null);
  const ctaBtnRef = useRef<any>(null);

  // Hiệu ứng nảy giỏ hàng ở header
  const headerCartScale = useRef(new RNAnimated.Value(1)).current;

  const triggerHeaderCartBounce = () => {
    RNAnimated.sequence([
      RNAnimated.timing(headerCartScale, { toValue: 1.4, duration: 120, useNativeDriver: true }),
      RNAnimated.spring(headerCartScale, { toValue: 1, friction: 3, tension: 120, useNativeDriver: true }),
    ]).start();
  };

  const cachedInitial = useMemo(() => (id ? getCachedProductById(id) : null), [id]);
  const [product, setProduct] = useState<Product | null>(cachedInitial);
  const [flashSaleSettings, setFlashSaleSettings] = useState<FlashSaleSettings | null>(() => getCachedFlashSaleSettings());
  const [loading, setLoading] = useState<boolean>(!cachedInitial);
  const [selectedVariant, setSelectedVariant] = useState<ProductVariant | undefined>(undefined);
  const [quantity, setQuantity] = useState<number>(1);
  const [activeImageIndex, setActiveImageIndex] = useState<number>(0);
  const isAutoPlayPaused = useRef(false);

  // Modal biến thể chọn mua
  const [variantModalVisible, setVariantModalVisible] = useState<boolean>(false);
  const [modalActionType, setModalActionType] = useState<'cart' | 'buy'>('cart');
  const [modalVariant, setModalVariant] = useState<ProductVariant | undefined>(undefined);
  const [modalQuantity, setModalQuantity] = useState<number>(1);
  const [variantViewMode, setVariantViewMode] = useState<'large' | 'list'>('large');
  const [previewVariantImage, setPreviewVariantImage] = useState<{ uri: string; name: string; price: number } | null>(null);

  // Vouchers, Gợi ý, Lịch sử đã xem, Phối theo bộ & Chia sẻ
  const [availableCoupons, setAvailableCoupons] = useState<CouponItem[]>([]);
  const [copiedCoupon, setCopiedCoupon] = useState<string | null>(null);
  const [suggestedProducts, setSuggestedProducts] = useState<Product[]>([]);
  const [recentProducts, setRecentProducts] = useState<RecentlyViewedItem[]>([]);
  const [selectedBundleIds, setSelectedBundleIds] = useState<string[]>([]);
  const [shareModalVisible, setShareModalVisible] = useState<boolean>(false);
  const [copiedShareLink, setCopiedShareLink] = useState<boolean>(false);
  const [quickMenuVisible, setQuickMenuVisible] = useState<boolean>(false);

  useEffect(() => {
    if (id) {
      if (!cachedInitial) {
        setLoading(true);
      }
      getProductById(id)
        .then((res) => {
          setProduct(res);
          if (res) {
            // Lưu vào danh sách đã xem gần đây & ghi nhận lượt xem thật lên Firestore
            addRecentlyViewed(res);
            incrementProductViews(res.id);

            // Tìm và chọn biến thể: Nếu được mở từ card biến thể (có variantParam) thì chọn đúng biến thể đó
            if (variantParam) {
              const decodedParam = decodeURIComponent(variantParam).trim().toLowerCase();
              const matchColor = res.colorVariants?.find((v) => v.name?.trim().toLowerCase() === decodedParam);
              const matchPattern = res.patternVariants?.find((v) => v.name?.trim().toLowerCase() === decodedParam);
              const matchCombo = res.comboVariants?.find((v) => v.name?.trim().toLowerCase() === decodedParam);
              if (matchColor) {
                setSelectedVariant({ ...matchColor, type: 'color' });
                setModalVariant({ ...matchColor, type: 'color' });
              } else if (matchPattern) {
                setSelectedVariant({ ...matchPattern, type: 'pattern' });
                setModalVariant({ ...matchPattern, type: 'pattern' });
              } else if (matchCombo) {
                setSelectedVariant({ ...matchCombo, type: 'combo' });
                setModalVariant({ ...matchCombo, type: 'combo' });
              }
            } else {
              // Bấm vào card sản phẩm gốc: Giữ hiển thị sản phẩm gốc bình thường (ảnh đại diện gốc, giá gốc, tên sản phẩm gốc)
              setSelectedVariant(undefined);
              const defaultVariant = (res.colorVariants && res.colorVariants[0])
                ? { ...res.colorVariants[0], type: 'color' as const }
                : (res.patternVariants && res.patternVariants[0])
                ? { ...res.patternVariants[0], type: 'pattern' as const }
                : (res.comboVariants && res.comboVariants[0])
                ? { ...res.comboVariants[0], type: 'combo' as const }
                : undefined;
              setModalVariant(defaultVariant);
            }

            // Tải sản phẩm gợi ý cùng danh mục
            getProducts({ category: res.category, maxItems: 8, expandVariants: false })
              .then((sugg) => {
                const filtered = sugg.filter((p) => p.id !== res.id).slice(0, 6);
                setSuggestedProducts(filtered);
                const availablePairings = filtered.filter((p) => !checkOutOfStock(p)).slice(0, 2);
                setSelectedBundleIds(availablePairings.map((p) => p.id));
              })
              .catch(() => {});
          }
        })
        .finally(() => setLoading(false));

      // Tải danh sách đã xem gần đây
      getRecentlyViewed(id)
        .then((recents) => setRecentProducts(recents))
        .catch(() => {});

      // Tải cấu hình Flash Sale 12.12 song song để áp đúng giá sale ngay khi mở trang sản phẩm
      fetchFlashSaleSettings()
        .then((fsCfg) => {
          if (fsCfg) setFlashSaleSettings(fsCfg);
        })
        .catch(() => {});

      // Tải voucher khả dụng
      getActiveCoupons(user?.uid)
        .then((coupons) => {
          setAvailableCoupons(coupons.slice(0, 5));
        })
        .catch(() => {});
    }
  }, [id, variantParam, user?.uid]);

  // Chuẩn hóa đường dẫn ảnh (bỏ query token) để lọc trùng 100% khi ảnh biến thể chọn lại từ ảnh gốc
  const normalizeImageKey = (url?: string): string => {
    if (!url || typeof url !== 'string') return '';
    const trimmed = url.trim();
    try {
      return decodeURIComponent(trimmed.split('?')[0].split('#')[0]).toLowerCase();
    } catch {
      return trimmed.split('?')[0].toLowerCase();
    }
  };

  // Danh sách hình ảnh gốc của sản phẩm (imageUrl + additionalImages + images) — giữ thứ tự ổn định, không nhân bản ảnh biến thể
  const images = (() => {
    if (!product) return [];
    const seen = new Set<string>();
    const result: string[] = [];

    const pushUnique = (u?: string) => {
      if (typeof u !== 'string' || u.trim().length === 0) return;
      const key = normalizeImageKey(u);
      if (!key || seen.has(key)) return;
      seen.add(key);
      result.push(u.trim());
    };

    pushUnique(product.imageUrl);
    if (Array.isArray(product.additionalImages)) product.additionalImages.forEach(pushUnique);
    if (Array.isArray(product.images)) product.images.forEach(pushUnique);

    // Chỉ lấy ảnh từ biến thể khi sản phẩm hoàn toàn chưa có ảnh gốc nào
    if (result.length === 0) {
      const collectVariantImages = (variants?: ProductVariant[]) => {
        if (!Array.isArray(variants)) return;
        variants.forEach((v) => pushUnique(v.imageUrl || v.thumbUrl));
      };
      collectVariantImages(product.colorVariants);
      collectVariantImages(product.patternVariants);
      collectVariantImages(product.comboVariants);
    }

    return result.length > 0
      ? result
      : ['https://images.unsplash.com/photo-1612196808214-b8e1d6145a8c?q=80&w=800&auto=format&fit=crop'];
  })();

  // Khi selectedVariant thay đổi (mở từ link biến thể hoặc chọn trong modal), cuộn ảnh lớn tới đúng ảnh biến thể đó
  useEffect(() => {
    const vImg = selectedVariant?.imageUrl || selectedVariant?.thumbUrl;
    if (!vImg || images.length <= 1) return;
    const targetKey = normalizeImageKey(vImg);
    const matchIdx = images.findIndex((u) => normalizeImageKey(u) === targetKey);
    if (matchIdx >= 0 && matchIdx !== activeImageIndex) {
      setActiveImageIndex(matchIdx);
      scrollViewRef.current?.scrollTo({ x: matchIdx * width, animated: true });
      thumbnailScrollRef.current?.scrollTo({
        x: Math.max(0, matchIdx * 76 - width / 2 + 38),
        animated: true,
      });
    }
  }, [selectedVariant?.name, selectedVariant?.imageUrl, selectedVariant?.thumbUrl]);

  // Tự động lướt slider và cuộn hàng ảnh nhỏ theo ảnh đang hiện
  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (images.length > 1) {
      interval = setInterval(() => {
        if (!isAutoPlayPaused.current) {
          setActiveImageIndex((prevIndex) => {
            const nextIndex = (prevIndex + 1) % images.length;
            scrollViewRef.current?.scrollTo({ x: nextIndex * width, animated: true });
            // Tự động cuộn hàng thumbnail theo ảnh đang hiện
            thumbnailScrollRef.current?.scrollTo({
              x: Math.max(0, nextIndex * 76 - width / 2 + 38),
              animated: true,
            });
            return nextIndex;
          });
        }
      }, 4000);
    }
    return () => clearInterval(interval);
  }, [images.length]);

  // Khi activeImageIndex thay đổi từ thao tác vuốt tay, cuộn thumbnail tương ứng
  const handleCarouselScroll = (idx: number) => {
    setActiveImageIndex(idx);
    thumbnailScrollRef.current?.scrollTo({
      x: Math.max(0, idx * 76 - width / 2 + 38),
      animated: true,
    });
  };

  if (loading) {
    return (
      <View style={styles.safeArea}>
        <StatusBarComp barStyle={isDark ? "light-content" : "dark-content"} backgroundColor="transparent" translucent />
        {/* Thanh điều hướng gốc iOS UINavigationBar */}
        <Stack.Screen
          options={{
            headerShown: false,
          }}
        />
        <View
          style={[
            styles.floatingHeader,
            { top: insets.top + (Platform.OS === 'android' ? 8 : 4) },
          ]}
          pointerEvents="box-none"
        >
          <BlurButton
            onPress={() => router.back()}
            accessibilityLabel="Quay lại"
          >
            <SymbolView
              name="chevron.left"
              size={20}
              tintColor={Colors.textPrimary}
              fallback={<Ionicons name="chevron-back" size={22} color={Colors.textPrimary} style={{ marginLeft: -1 }} />}
            />
          </BlurButton>
        </View>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={{ paddingBottom: 40, paddingTop: insets.top + 48 }}
        >
          <ProductDetailSkeleton />
        </ScrollView>
      </View>
    );
  }

  if (!product) {
    return (
      <View style={styles.loadingContainer}>
        <Ionicons name="alert-circle-outline" size={48} color={Colors.error} />
        <Text style={styles.errorTitle}>{t('productNotFound')}</Text>
        <TouchableOpacity style={styles.backHomeBtn} onPress={() => router.back()}>
          <Text style={styles.backHomeText}>{t('productBack')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const favorite = isFavorite(product.id);

  // Biến thể
  const allVariants: ProductVariant[] = [
    ...(product.colorVariants?.map((v) => ({ ...v, type: 'color' as const })) || []),
    ...(product.patternVariants?.map((v) => ({ ...v, type: 'pattern' as const })) || []),
    ...(product.comboVariants?.map((v) => ({ ...v, type: 'combo' as const })) || []),
  ];
  const hasVariants = allVariants.length > 0;

  const variantGroups: {
    key: 'color' | 'pattern' | 'combo';
    title: string;
    items: ProductVariant[];
  }[] = [];
  if (product.colorVariants && product.colorVariants.length > 0) {
    variantGroups.push({
      key: 'color',
      title: t('colorLabel').replace(':', ''),
      items: product.colorVariants.map((v) => ({ ...v, type: 'color' as const })),
    });
  }
  if (product.patternVariants && product.patternVariants.length > 0) {
    variantGroups.push({
      key: 'pattern',
      title: t('patternLabel').replace(':', ''),
      items: product.patternVariants.map((v) => ({ ...v, type: 'pattern' as const })),
    });
  }
  if (product.comboVariants && product.comboVariants.length > 0) {
    variantGroups.push({
      key: 'combo',
      title: t('comboLabel') || 'Combo',
      items: product.comboVariants.map((v) => ({ ...v, type: 'combo' as const })),
    });
  }
  const isCompactScreen = windowHeight < 720;
  const modalSheetMaxHeight = Math.round(windowHeight * 0.78);
  const modalScrollMaxHeight = Math.max(200, Math.min(370, Math.round(windowHeight * 0.42)));
  const largeVariantCardWidth = isCompactScreen
    ? Math.min(98, Math.max(86, Math.round((width - 56) / 3.35)))
    : Math.min(116, Math.max(100, Math.round((width - 52) / 3.05)));

  // Kiểm tra giá Flash Sale 12.12 đang diễn ra cho sản phẩm hiện tại
  const flashSaleStatus = getFlashSaleStatus(flashSaleSettings);
  const activeFlashSale = getProductFlashSaleInfo(
    product,
    flashSaleSettings,
    flashSaleStatus,
    selectedVariant ? { type: selectedVariant.type, name: selectedVariant.name } : null
  );
  const activeFlashSalePrice =
    activeFlashSale &&
    activeFlashSale.isRunning &&
    !activeFlashSale.isSoldOut &&
    activeFlashSale.salePrice > 0
      ? activeFlashSale.salePrice
      : 0;

  // Tính giá hiệu lực trang chính (ưu tiên giá Flash Sale 12.12 đang diễn ra)
  const getVariantEffectivePrice = (v?: ProductVariant, p?: Product) => {
    if (!p) return 0;
    if (activeFlashSalePrice > 0) {
      return activeFlashSalePrice;
    }
    const basePrice = (v?.price && v.price > 0) ? v.price : p.price;
    if (v?.salePrice && v.salePrice > 0) {
      return v.salePrice;
    }
    if (v?.sale !== undefined && v.sale !== null && v.sale > 0) {
      return Math.round(basePrice * (1 - v.sale / 100));
    }
    if (v?.price && v.price > 0) {
      // Biến thể có giá riêng nhưng không giảm giá
      return v.price;
    }
    if (p.salePrice && p.salePrice > 0) {
      return p.salePrice;
    }
    if (p.sale && p.sale > 0) {
      return Math.round(p.price * (1 - p.sale / 100));
    }
    return p.price;
  };

  const currentPrice = getVariantEffectivePrice(selectedVariant, product);
  const currentOriginalPrice = (selectedVariant?.price && selectedVariant.price > 0) ? selectedVariant.price : product.price;
  const hasDiscount = currentPrice < currentOriginalPrice;
  const maxStock = (selectedVariant?.stock !== undefined && selectedVariant?.stock !== null)
    ? Number(selectedVariant.stock)
    : (Number(product.stock) || 0);
  const isOutOfStock = checkOutOfStock(product, selectedVariant);

  // Chiết khấu thành viên theo Danh mục cha của sản phẩm (0.5% -> 5%)
  const memberDiscountPercent = currentPrice > 0 ? getCategoryDiscountPercent(memberTier, product as any) : 0;
  const hasMemberDiscount = Boolean(memberTier && memberDiscountPercent > 0 && currentPrice > 0);
  const memberPrice = hasMemberDiscount
    ? Math.round(currentPrice * (1 - memberDiscountPercent / 100))
    : currentPrice;

  // Tính giá & tồn kho của modal biến thể
  const activeModalVariant = modalVariant || selectedVariant;
  const modalEffectivePrice = getVariantEffectivePrice(activeModalVariant, product);
  const modalMemberPrice = hasMemberDiscount
    ? Math.round(modalEffectivePrice * (1 - memberDiscountPercent / 100))
    : modalEffectivePrice;

  const modalStock = (activeModalVariant?.stock !== undefined && activeModalVariant?.stock !== null)
    ? Number(activeModalVariant.stock)
    : (Number(product.stock) || 0);
  const modalSold = activeModalVariant?.sold ?? product.sold ?? 0;
  const isModalOutOfStock = checkOutOfStock(product, activeModalVariant);

  const modalVariantImage =
    activeModalVariant?.imageUrl ||
    activeModalVariant?.thumbUrl ||
    product.imageUrl ||
    (product.images && product.images[0]) ||
    'https://images.unsplash.com/photo-1612196808214-b8e1d6145a8c?q=80&w=800&auto=format&fit=crop';

  const modalOriginalPrice =
    activeModalVariant?.price && activeModalVariant.price > 0 ? activeModalVariant.price : product.price;
  const modalUnitPrice = hasMemberDiscount ? modalMemberPrice : modalEffectivePrice;
  const modalTotalPrice = isModalOutOfStock ? 0 : modalUnitPrice * modalQuantity;

  const handleSelectModalVariant = (v: ProductVariant, nextQty?: number) => {
    Haptics.selectionAsync().catch(() => {});
    const vStock = v.stock !== undefined && v.stock !== null ? Number(v.stock) : Number(product.stock) || 0;
    setModalVariant(v);
    if (vStock <= 0) {
      setModalQuantity(1);
    } else if (typeof nextQty === 'number') {
      setModalQuantity(Math.max(1, Math.min(vStock, nextQty)));
    } else {
      setModalQuantity((prev) => Math.max(1, Math.min(vStock, prev || 1)));
    }
  };

  // Kích hoạt animation bay vào giỏ hàng ở header
  const triggerFlyToHeaderCart = (imageUrl: string) => {
    headerCartRef.current?.measureInWindow((hx: number, hy: number, hw: number, hh: number) => {
      const targetX = typeof hx === 'number' && !isNaN(hx) ? hx + hw / 2 : width - 40;
      const targetY = typeof hy === 'number' && !isNaN(hy) ? hy + hh / 2 : 44 + 20;

      ctaBtnRef.current?.measureInWindow((cx: number, cy: number, cw: number, ch: number) => {
        const startX = typeof cx === 'number' && !isNaN(cx) ? cx + cw / 2 : width / 2;
        const startY = typeof cy === 'number' && !isNaN(cy) ? cy + ch / 2 : Dimensions.get('window').height - 60;
        flyToCart(imageUrl, startX, startY, targetX, targetY);
      });
    });

    // Sau khi bay tới (khoảng 620ms), nảy icon giỏ hàng ở header
    setTimeout(() => {
      triggerHeaderCartBounce();
    }, 620);
  };

  // Xử lý mở Modal biến thể hoặc thực hiện mua
  const handleOpenActionModal = (action: 'cart' | 'buy') => {
    if (hasVariants) {
      setModalActionType(action);
      // Ưu tiên chọn biến thể đang chọn, hoặc biến thể đầu tiên còn hàng
      const initialVariant = selectedVariant || allVariants.find((v) => !checkOutOfStock(product, v)) || allVariants[0];
      setModalVariant(initialVariant);
      setModalQuantity(1);
      setVariantModalVisible(true);
    } else {
      if (isOutOfStock) {
        dialog.alert(t('notification'), t('outOfStockAlert'));
        return;
      }
      if (action === 'cart') {
        performAddToCart(product, quantity, undefined);
      } else {
        performBuyNow(product, quantity, undefined);
      }
    }
  };

  const performAddToCart = (prod: Product, qty: number, variant?: ProductVariant) => {
    if (checkOutOfStock(prod, variant)) {
      dialog.alert(t('notification'), t('outOfStockAlert'));
      return;
    }
    const prodWithFlashSale =
      activeFlashSalePrice > 0
        ? ({ ...prod, salePrice: activeFlashSalePrice, _flashSalePrice: activeFlashSalePrice } as Product)
        : prod;
    addToCart(prodWithFlashSale, qty, variant);

    // Bắn animation hình ảnh bay lên icon giỏ hàng ở Header
    const flyImg = variant?.imageUrl || variant?.thumbUrl || prod.imageUrl || (prod.images && prod.images[0]) || '';
    triggerFlyToHeaderCart(flyImg);
  };

  const performBuyNow = (prod: Product, qty: number, variant?: ProductVariant) => {
    if (checkOutOfStock(prod, variant)) {
      dialog.alert(t('notification'), t('outOfStockAlert'));
      return;
    }
    const prodWithFlashSale =
      activeFlashSalePrice > 0
        ? ({ ...prod, salePrice: activeFlashSalePrice, _flashSalePrice: activeFlashSalePrice } as Product)
        : prod;
    addToCart(prodWithFlashSale, qty, variant);
    router.push('/checkout');
  };

  const handleConfirmModalAction = () => {
    if (!activeModalVariant) {
      dialog.alert(t('notification'), t('selectVariantRequired'));
      return;
    }
    if (isModalOutOfStock) {
      dialog.alert(t('notification'), t('outOfStockAlert'));
      return;
    }
    setSelectedVariant(activeModalVariant);
    setQuantity(modalQuantity);
    setVariantModalVisible(false);

    if (modalActionType === 'cart') {
      performAddToCart(product, modalQuantity, activeModalVariant);
    } else {
      performBuyNow(product, modalQuantity, activeModalVariant);
    }
  };

  const dimParts: string[] = [];
  if (product.dimensions?.length) dimParts.push(`Dài ${product.dimensions.length}cm`);
  if (product.dimensions?.width) dimParts.push(`Rộng ${product.dimensions.width}cm`);
  if (product.dimensions?.height) dimParts.push(`Cao ${product.dimensions.height}cm`);
  const dimString = dimParts.join(' × ');

  const shareUrl = `https://tiemnhagom.vn/product/?id=${product.id}`;
  const shareQrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&color=2B2928&bgcolor=FFFFFF&data=${encodeURIComponent(shareUrl)}`;

  const handleShareProduct = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setShareModalVisible(true);
  };

  const handleNativeShare = async () => {
    try {
      const message = `${product.name} - ${formatCurrency(currentPrice)}\nKhám phá tác phẩm gốm mộc tinh tuyển tại Tiệm Nhà Gốm: ${shareUrl}`;
      await Share.share({
        title: product.name,
        message: message,
        url: shareUrl,
      });
    } catch (err) {
      console.warn('Lỗi chia sẻ sản phẩm:', err);
    }
  };

  const handleCopyShareLink = () => {
    Clipboard.setString(shareUrl);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setCopiedShareLink(true);
    setTimeout(() => setCopiedShareLink(false), 2200);
  };

  const bundleCandidates = suggestedProducts.filter((p) => !checkOutOfStock(p)).slice(0, 3);
  const selectedBundleProducts = bundleCandidates.filter((p) => selectedBundleIds.includes(p.id));
  const bundleTotalPrice =
    (!isOutOfStock ? currentPrice : 0) +
    selectedBundleProducts.reduce((sum, p) => sum + (p.salePrice || p.price), 0);
  const bundleTotalCount = (!isOutOfStock ? 1 : 0) + selectedBundleProducts.length;

  const toggleBundleItem = (itemId: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setSelectedBundleIds((prev) =>
      prev.includes(itemId) ? prev.filter((x) => x !== itemId) : [...prev, itemId]
    );
  };

  const handleAddBundleToCart = () => {
    if (bundleTotalCount === 0) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    if (!isOutOfStock) {
      addToCart(product, 1, selectedVariant);
    }
    selectedBundleProducts.forEach((p) => {
      addToCart(p, 1);
    });
    const flyImg =
      selectedVariant?.imageUrl ||
      product.imageUrl ||
      (product.images && product.images[0]) ||
      '';
    triggerFlyToHeaderCart(flyImg);
  };

  return (
    <View style={styles.safeArea}>
      <StatusBarComp barStyle={isDark ? "light-content" : "dark-content"} backgroundColor="transparent" translucent />

      {/* Thanh điều hướng: iOS dùng <Stack.Toolbar.Button separateBackground> gốc, Android dùng floatingHeader */}
      {Platform.OS === 'ios' ? (
        <>
          <Stack.Screen
            options={{
              headerShown: true,
              headerTransparent: true,
              headerShadowVisible: false,
              headerBackVisible: false,
              headerTitle: '',
            }}
          />
          <Stack.Toolbar placement="left">
            <Stack.Toolbar.Button
              separateBackground
              icon="chevron.left"
              accessibilityLabel="Quay lại"
              onPress={() => router.back()}
            />
          </Stack.Toolbar>
          <Stack.Toolbar placement="right">
            <Stack.Toolbar.Button
              icon="magnifyingglass"
              accessibilityLabel={t('quickMenuSearch')}
              onPress={() => router.push('/search')}
            />
            <Stack.Toolbar.Button
              accessibilityLabel={t('quickMenuCart')}
              onPress={() => router.push('/cart')}
            >
              <Stack.Toolbar.Icon sf="cart" />
              {cartCount > 0 && (
                <Stack.Toolbar.Badge>
                  {cartCount > 99 ? '99+' : String(cartCount)}
                </Stack.Toolbar.Badge>
              )}
            </Stack.Toolbar.Button>
            <Stack.Toolbar.Button
              icon="square.and.arrow.up"
              accessibilityLabel="Chia sẻ sản phẩm"
              onPress={handleShareProduct}
            />
            <Stack.Toolbar.Button
              icon="ellipsis"
              accessibilityLabel={t('quickAccessTitle')}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setQuickMenuVisible(true);
              }}
            />
          </Stack.Toolbar>
          <FadingHeaderBackdrop height={insets.top + 56 + 24} />
        </>
      ) : (
        <>
          <Stack.Screen
            options={{
              headerShown: false,
            }}
          />
          <FadingHeaderBackdrop height={insets.top + 56 + 24} />

          {/* Header nổi Android */}
          <View
            style={[
              styles.floatingHeader,
              { top: insets.top + 8 },
            ]}
            pointerEvents="box-none"
          >
            <BlurButton
              onPress={() => router.back()}
              accessibilityLabel="Quay lại"
            >
              <SymbolView
                name="chevron.left"
                size={20}
                tintColor={Colors.textPrimary}
                fallback={<Ionicons name="chevron-back" size={22} color={Colors.textPrimary} style={{ marginLeft: -1 }} />}
              />
            </BlurButton>

            <LiquidGlassContainerView spacing={8} style={styles.headerRightGroup} pointerEvents="box-none">
              <BlurButton
                onPress={() => router.push('/search')}
                accessibilityLabel={t('quickMenuSearch')}
              >
                <SymbolView
                  name="magnifyingglass"
                  size={19}
                  tintColor={Colors.textPrimary}
                  fallback={<Ionicons name="search-outline" size={20} color={Colors.textPrimary} />}
                />
              </BlurButton>

              <View ref={headerCartRef} collapsable={false}>
                <RNAnimated.View style={{ transform: [{ scale: headerCartScale }] }}>
                  <BlurButton
                    onPress={() => router.push('/cart')}
                    accessibilityLabel={t('quickMenuCart')}
                  >
                    <SymbolView
                      name="cart"
                      size={19}
                      tintColor={Colors.textPrimary}
                      fallback={<Ionicons name="cart-outline" size={21} color={Colors.textPrimary} />}
                    />
                    {cartCount > 0 && (
                      <View style={styles.cartBadge} pointerEvents="none">
                        <Text style={styles.cartBadgeText}>{cartCount > 99 ? '99+' : cartCount}</Text>
                      </View>
                    )}
                  </BlurButton>
                </RNAnimated.View>
              </View>

              <BlurButton
                onPress={handleShareProduct}
                accessibilityLabel="Chia sẻ sản phẩm"
              >
                <SymbolView
                  name="square.and.arrow.up"
                  size={19}
                  tintColor={Colors.textPrimary}
                  fallback={<Ionicons name="share-social-outline" size={20} color={Colors.textPrimary} />}
                />
              </BlurButton>

              <BlurButton
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  setQuickMenuVisible(true);
                }}
                accessibilityLabel={t('quickAccessTitle')}
              >
                <SymbolView
                  name="ellipsis"
                  size={19}
                  tintColor={Colors.textPrimary}
                  fallback={<Ionicons name="ellipsis-horizontal" size={20} color={Colors.textPrimary} />}
                />
              </BlurButton>
            </LiquidGlassContainerView>
          </View>
        </>
      )}

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + (Platform.OS === 'android' ? 16 : 0),
            paddingBottom: Math.max(insets.bottom, 16) + 96,
          },
        ]}
      >
        {/* Images Carousel */}
        <Animated.View entering={FadeInDown.duration(400).delay(100)} style={styles.carouselContainer}>
          <ScrollView
            ref={scrollViewRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onScroll={(e) => {
              const idx = Math.round(e.nativeEvent.contentOffset.x / width);
              handleCarouselScroll(idx);
            }}
            onScrollBeginDrag={() => { isAutoPlayPaused.current = true; }}
            onScrollEndDrag={() => { isAutoPlayPaused.current = false; }}
            scrollEventThrottle={16}
          >
            {images.map((imgUri, index) => (
              <View key={index} style={styles.carouselItem}>
                <Image
                  source={{ uri: imgUri }}
                  style={styles.carouselImage}
                  contentFit="cover"
                />
              </View>
            ))}
          </ScrollView>

          {/* Chỉ số ảnh dạng "01/10" thanh lịch thay thế các dot */}
          {images.length > 1 && (
            <View style={styles.counterBadge}>
              <Text style={styles.counterText}>
                {String(activeImageIndex + 1).padStart(2, '0')}/{String(images.length).padStart(2, '0')}
              </Text>
            </View>
          )}
        </Animated.View>

        {/* Thumbnails tự động trượt theo ảnh đang hiện */}
        {images.length > 1 && (
          <View style={styles.thumbnailContainer}>
            <ScrollView
              ref={thumbnailScrollRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.thumbnailList}
            >
              {images.map((imgUri, index) => (
                <AnimatedTouchableOpacity
                  key={index}
                  entering={ZoomIn.delay(200 + index * 40).springify()}
                  style={[styles.thumbnailWrap, activeImageIndex === index && styles.thumbnailActive]}
                  onPress={() => {
                    isAutoPlayPaused.current = true;
                    setActiveImageIndex(index);
                    scrollViewRef.current?.scrollTo({ x: index * width, animated: true });
                    thumbnailScrollRef.current?.scrollTo({
                      x: Math.max(0, index * 76 - width / 2 + 38),
                      animated: true,
                    });
                    // Nếu ảnh thumbnail trùng với ảnh của 1 biến thể -> chọn nhanh luôn biến thể đó
                    const tappedKey = normalizeImageKey(imgUri);
                    const matchedVariant = allVariants.find(
                      (v) => normalizeImageKey(v.imageUrl || v.thumbUrl) === tappedKey
                    );
                    if (matchedVariant) {
                      Haptics.selectionAsync().catch(() => {});
                      setSelectedVariant(matchedVariant);
                      setModalVariant(matchedVariant);
                    }
                  }}
                  activeOpacity={0.8}
                >
                  <Image source={{ uri: imgUri }} style={styles.thumbnailImage} contentFit="cover" />
                </AnimatedTouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Content Details trong Khối Card bo tròn 20px chuẩn GEMINI.md */}
        <Animated.View entering={FadeInDown.duration(500).delay(200)} style={styles.detailContainer}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <Text style={styles.categoryBadge}>{product.category || 'Gốm sứ thủ công'}</Text>
            <Text style={{ fontSize: 13, color: '#7A827E', fontWeight: '600' }}>
              {t('productCodeLabel')} {product.parentProductId || product.id}
            </Text>
          </View>
          <Text style={styles.productTitle}>
            {product.name}
            {selectedVariant?.name ? (
              <Text style={{ color: '#9C7156', fontWeight: '700' }}>
                {' '}• {selectedVariant.name}
              </Text>
            ) : null}
          </Text>

          {/* Rating & Sold count */}
          <View style={styles.statsRow}>
            <Text style={styles.soldText}>{t('soldCount')} {product.sold || 0}</Text>
            <Text style={styles.bullet}>•</Text>
            <Text style={styles.stockStatusText}>
              {isOutOfStock ? t('outOfStock') : `${t('stockRemaining')} ${maxStock}`}
            </Text>
          </View>

          {/* Price Row */}
          <View style={styles.priceRow}>
            {hasMemberDiscount ? (
              <>
                <Text style={styles.mainPrice}>{formatCurrency(memberPrice)}</Text>
                <Text style={styles.strikePrice}>{formatCurrency(currentPrice)}</Text>
                <View style={styles.memberPerkBadge}>
                  <Text style={styles.memberPerkBadgeText}>
                    {memberTier.name} -{memberDiscountPercent}%
                  </Text>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.mainPrice}>{formatCurrency(currentPrice)}</Text>
                {hasDiscount && (
                  <Text style={styles.strikePrice}>{formatCurrency(currentOriginalPrice)}</Text>
                )}
                {product.sale && product.sale > 0 ? (
                  <View style={styles.saleTag}>
                    <Text style={styles.saleTagText}>-{product.sale}%</Text>
                  </View>
                ) : null}
              </>
            )}
          </View>

          {/* RÚT GỌN BIẾN THỂ TRÊN TRANG CHI TIẾT DẠNG COMPACT PILL BAR */}
          {hasVariants && (
            <TouchableOpacity
              style={styles.variantCompactBar}
              onPress={() => handleOpenActionModal('cart')}
              activeOpacity={0.85}
            >
              <View style={styles.variantCompactLeft}>
                <Text style={styles.variantCompactLabel}>{t('variantLabel')}</Text>
                <View style={styles.variantCompactPreview}>
                  {selectedVariant?.type === 'color' && selectedVariant.hex ? (
                    <View style={[styles.variantCompactColorDot, { backgroundColor: selectedVariant.hex }]} />
                  ) : selectedVariant?.imageUrl ? (
                    <Image source={{ uri: selectedVariant.imageUrl }} style={styles.variantCompactThumb} contentFit="cover" />
                  ) : null}
                  <Text style={styles.variantCompactValue} numberOfLines={1}>
                    {selectedVariant?.name || t('selectVariantPrompt')}
                  </Text>
                  {selectedVariant && isOutOfStock ? (
                    <View style={styles.compactOutOfStockBadge}>
                      <Text style={styles.compactOutOfStockText}>{t('outOfStock')}</Text>
                    </View>
                  ) : null}
                </View>
              </View>
              <View style={styles.variantCompactRight}>
                <Text style={styles.variantCompactCount}>+{allVariants.length} {t('variantCountSuffix')}</Text>
                <Ionicons name="chevron-forward" size={16} color="#9C7156" />
              </View>
            </TouchableOpacity>
          )}

          {/* Vouchers Khả Dụng */}
          {availableCoupons.length > 0 && (
            <View style={styles.voucherSection}>
              <View style={styles.voucherHeaderRow}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="ticket-outline" size={18} color="#9C7156" />
                  <Text style={styles.voucherSectionTitle}>{t('availableVouchersTitle')}</Text>
                </View>
                <TouchableOpacity onPress={() => router.push('/vouchers' as any)}>
                  <Text style={styles.voucherSeeAll}>{t('viewAll')}</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.voucherList}>
                {availableCoupons.slice(0, 3).map((c, i) => {
                  const isApplied = copiedCoupon === c.code;
                  return (
                    <View key={c.code || i} style={styles.voucherCard}>
                      <View style={styles.voucherLeft}>
                        <Text style={styles.voucherCode} numberOfLines={1} ellipsizeMode="tail">
                          {c.code}
                        </Text>
                        <Text style={styles.voucherDesc} numberOfLines={1} ellipsizeMode="tail">
                          {c.name || 'Giảm giá đơn hàng'}
                        </Text>
                        {c.minOrder ? (
                          <Text style={styles.voucherCondition} numberOfLines={1}>
                            Đơn từ {formatCurrency(c.minOrder)}
                          </Text>
                        ) : null}
                      </View>
                      <TouchableOpacity
                        style={[styles.voucherApplyBtn, isApplied && styles.voucherAppliedBtn]}
                        activeOpacity={0.82}
                        onPress={() => {
                          applyCoupon(c.code);
                          setCopiedCoupon(c.code);
                          dialog.showDialog({
                            title: t('voucherSavedTitle'),
                            message: t('voucherSavedMsg'),
                            type: 'success',
                            buttons: [{ text: t('agree'), style: 'primary' }],
                          });
                        }}
                      >
                        <Text style={[styles.voucherApplyText, isApplied && styles.voucherAppliedText]}>
                          {isApplied ? t('savedVoucherBtn') : t('useVoucherBtn')}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </View>
            </View>
          )}

          {/* Safety Icons: Chỉ hiển thị các icon được tick trong dashboard admin */}
          {Boolean(
            product.usage &&
            (product.usage.isMicrowaveSafe !== false ||
              product.usage.isDishwasherSafe !== false ||
              product.usage.isFoodSafe !== false ||
              product.usage.isOvenSafe === true)
          ) && (
            <View style={styles.safetyBox}>
              <Text style={styles.safetyBoxTitle}>{t('safetyTitle')}</Text>
              <View style={styles.safetyIconsRow}>
                {/* 1. Lò vi sóng */}
                {product.usage?.isMicrowaveSafe !== false && (
                  <View style={styles.safetyItem}>
                    <View style={styles.safetyIconWrapper}>
                      <Image
                        source={require('../../assets/images/microwavesafe.webp')}
                        style={styles.safetyImg}
                        contentFit="contain"
                      />
                    </View>
                    <Text style={styles.safetyItemTitle}>{t('safetyMicrowave')}</Text>
                    <Text style={styles.safetyItemSub}>{t('safetyMicrowaveSub')}</Text>
                  </View>
                )}

                {/* 2. Đút lò / Lò nướng */}
                {product.usage?.isOvenSafe === true && (
                  <View style={styles.safetyItem}>
                    <View style={[styles.safetyIconWrapper, { backgroundColor: isDark ? '#352B1E' : '#F5E4C4' }]}>
                      <Ionicons name="flame" size={24} color={isDark ? '#F0D095' : '#96681B'} />
                    </View>
                    <Text style={styles.safetyItemTitle}>{t('safetyOven')}</Text>
                    <Text style={styles.safetyItemSub}>{t('safetyOvenSub')}</Text>
                  </View>
                )}

                {/* 3. Máy rửa chén */}
                {product.usage?.isDishwasherSafe !== false && (
                  <View style={styles.safetyItem}>
                    <View style={styles.safetyIconWrapper}>
                      <Image
                        source={require('../../assets/images/dishwashersafe.webp')}
                        style={styles.safetyImg}
                        contentFit="contain"
                      />
                    </View>
                    <Text style={styles.safetyItemTitle}>{t('safetyDishwasher')}</Text>
                    <Text style={styles.safetyItemSub}>{t('safetyDishwasherSub')}</Text>
                  </View>
                )}

                {/* 4. An toàn thực phẩm */}
                {product.usage?.isFoodSafe !== false && (
                  <View style={styles.safetyItem}>
                    <View style={styles.safetyIconWrapper}>
                      <Image
                        source={require('../../assets/images/foodsafe.webp')}
                        style={styles.safetyImg}
                        contentFit="contain"
                      />
                    </View>
                    <Text style={styles.safetyItemTitle}>{t('safetyFood')}</Text>
                    <Text style={styles.safetyItemSub}>{t('safetyFoodSub')}</Text>
                  </View>
                )}
              </View>
            </View>
          )}

          {/* Description */}
          <View style={styles.descSection}>
            <Text style={styles.descTitle}>{t('productDescTitle')}</Text>
            <RichDescription
              htmlContent={product.description || t('defaultProductDesc')}
              isDark={isDark}
              textColor={Colors.textPrimary}
              cardBackground={Colors.cardBackground}
            />
          </View>

          {/* Specifications */}
          {Boolean(product.details?.material || dimString || product.specs?.weight || product.specs?.capacity) && (
            <View style={styles.descSection}>
              <Text style={styles.descTitle}>{t('productSpecsTitle')}</Text>
              <View style={styles.specsContainer}>
                {Boolean(product.details?.material) && (
                  <View style={styles.specRow}>
                    <Text style={styles.specLabel}>{t('materialLabel')}</Text>
                    <Text style={styles.specValue}>{product.details?.material}</Text>
                  </View>
                )}
                {Boolean(product.details?.origin) && (
                  <View style={styles.specRow}>
                    <Text style={styles.specLabel}>{t('originLabel')}</Text>
                    <Text style={styles.specValue}>{product.details?.origin}</Text>
                  </View>
                )}
                {Boolean(dimString) && (
                  <View style={styles.specRow}>
                    <Text style={styles.specLabel}>{t('dimensionLabel')}</Text>
                    <Text style={styles.specValue}>{dimString}</Text>
                  </View>
                )}
                {Boolean(product.specs?.weight) && (
                  <View style={styles.specRow}>
                    <Text style={styles.specLabel}>{t('weightLabel')}</Text>
                    <Text style={styles.specValue}>{product.specs?.weight} g</Text>
                  </View>
                )}
                {Boolean(product.specs?.capacity) && (
                  <View style={styles.specRow}>
                    <Text style={styles.specLabel}>{t('capacityLabel')}</Text>
                    <Text style={styles.specValue}>{product.specs?.capacity} ml</Text>
                  </View>
                )}
              </View>
            </View>
          )}

          {/* Care Guide */}
          <View style={styles.descSection}>
            <Text style={styles.descTitle}>{t('careGuideTitle')}</Text>
            <View style={styles.careGrid}>
              <View style={styles.careRow}>
                <View style={styles.careCard}>
                  <Ionicons name="thermometer-outline" size={24} color="#9C7156" style={styles.careIcon} />
                  <Text style={styles.careTitle}>{t('careThermalShock')}</Text>
                  <Text style={styles.careText}>{t('careThermalShockSub')}</Text>
                </View>
                <View style={styles.careCard}>
                  <Ionicons name="water-outline" size={24} color="#9C7156" style={styles.careIcon} />
                  <Text style={styles.careTitle}>{t('careCleaning')}</Text>
                  <Text style={styles.careText}>{t('careCleaningSub')}</Text>
                </View>
              </View>
              <View style={styles.careRow}>
                <View style={styles.careCard}>
                  <Ionicons name="snow-outline" size={24} color="#9C7156" style={styles.careIcon} />
                  <Text style={styles.careTitle}>{t('careDishwasher')}</Text>
                  <Text style={styles.careText}>{t('careDishwasherSub')}</Text>
                </View>
                <View style={styles.careCard}>
                  <Ionicons name="cube-outline" size={24} color="#9C7156" style={styles.careIcon} />
                  <Text style={styles.careTitle}>{t('careStorage')}</Text>
                  <Text style={styles.careText}>{t('careStorageSub')}</Text>
                </View>
              </View>
            </View>
          </View>

          {/* Quality Guarantees */}
          <View style={styles.guaranteeBox}>
            <View style={styles.guaranteeItem}>
              <Ionicons name="shield-checkmark-outline" size={20} color="#9C7156" />
              <Text style={styles.guaranteeText}>{t('guaranteeHealth')}</Text>
            </View>
            <View style={styles.guaranteeItem}>
              <Ionicons name="cube-outline" size={20} color="#9C7156" />
              <Text style={styles.guaranteeText}>{t('guaranteePackage')}</Text>
            </View>
            <View style={styles.guaranteeItem}>
              <Ionicons name="refresh-outline" size={20} color="#9C7156" />
              <Text style={styles.guaranteeText}>{t('guaranteeReturn')}</Text>
            </View>
          </View>

          {/* Phối cùng bộ gốm đồng điệu (Complete the Set) */}
          {bundleCandidates.length > 0 && (
            <View style={styles.bundleCard}>
              <View style={styles.bundleHeader}>
                <View style={styles.bundleIconWrap}>
                  <Ionicons name="layers-outline" size={18} color="#9C7156" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.bundleTitle}>{t('completeTheSetTitle')}</Text>
                  <Text style={styles.bundleSubtitle}>{t('completeTheSetSubtitle')}</Text>
                </View>
              </View>

              <View style={styles.bundleItemsList}>
                {bundleCandidates.map((item) => {
                  const isChecked = selectedBundleIds.includes(item.id);
                  const itemEffPrice = item.salePrice || item.price;
                  const itemImg = item.imageUrl || (item.images && item.images[0]) || '';

                  return (
                    <TouchableOpacity
                      key={item.id}
                      style={[styles.bundleItemRow, isChecked && styles.bundleItemRowActive]}
                      onPress={() => toggleBundleItem(item.id)}
                      activeOpacity={0.84}
                    >
                      <View style={[styles.bundleCheckbox, isChecked && styles.bundleCheckboxActive]}>
                        {isChecked && <Ionicons name="checkmark" size={14} color="#FFFFFF" />}
                      </View>
                      <Image source={{ uri: itemImg }} style={styles.bundleItemThumb} contentFit="cover" />
                      <View style={{ flex: 1, marginRight: 8 }}>
                        <Text style={styles.bundleItemName} numberOfLines={1} ellipsizeMode="tail">
                          {item.name}
                        </Text>
                        <Text style={styles.bundleItemPrice}>{formatCurrency(itemEffPrice)}</Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => router.push(`/product/${item.id}`)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons name="chevron-forward" size={17} color={Colors.textMuted} />
                      </TouchableOpacity>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {selectedBundleProducts.length > 0 && (
                <TouchableOpacity
                  style={styles.bundleAddBtn}
                  onPress={handleAddBundleToCart}
                  activeOpacity={0.88}
                >
                  <Ionicons name="bag-add-outline" size={18} color="#FFFFFF" style={{ flexShrink: 0 }} />
                  <Text
                    style={styles.bundleAddBtnText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {`${t('addBundleToCartBtn').replace('{count}', String(bundleTotalCount))} • ${formatCurrency(bundleTotalPrice)}`}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Gợi ý sản phẩm tương tự (Suggested Products) */}
          {suggestedProducts.length > 0 && (
            <View style={styles.suggestedSection}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionHeading}>{t('suggestedForYou')}</Text>
                <TouchableOpacity onPress={() => router.push('/products')}>
                  <Text style={styles.sectionSeeAll}>{t('viewAll')}</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.suggestedGrid}>
                {suggestedProducts.map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    cardWidth={(width - 32 - 12) / 2}
                  />
                ))}
              </View>
            </View>
          )}

          {/* Đánh giá sản phẩm theo tài khoản người dùng */}
          <ProductReviewsSection
            productId={product.id}
            productName={product.name}
            productImage={product.imageUrl}
          />

          {/* Lịch sử sản phẩm đã xem (Recently Viewed) */}
          {recentProducts.length > 0 && (
            <View style={styles.recentSection}>
              <Text style={styles.sectionHeading}>{t('recentlyViewedTitle')}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.recentList}>
                {recentProducts.map((item) => (
                  <TouchableOpacity
                    key={item.id}
                    style={styles.recentCard}
                    onPress={() => router.push(`/product/${item.id}`)}
                    activeOpacity={0.8}
                  >
                    <Image source={{ uri: item.imageUrl }} style={styles.recentImg} contentFit="cover" />
                    <Text style={styles.recentName} numberOfLines={1}>{item.name}</Text>
                    <Text style={styles.recentPrice}>{formatCurrency(item.salePrice || item.price)}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}
        </Animated.View>
      </ScrollView>

      {/* Lớp phủ mờ dần đáy màn hình bên dưới các nút hành động */}
      <FadingBottomBackdrop />

      {/* Bottom Sticky CTA bo tròn dạng viên thuốc (Không bọc LiquidGlass) */}
      <Animated.View
        entering={SlideInDown.duration(500).delay(300)}
        style={[styles.bottomBarWrapper, { bottom: Math.max(insets.bottom, 14) }]}
        pointerEvents="box-none"
      >
        <View style={styles.bottomBarContent}>
          <TouchableOpacity
            style={[
              styles.favoriteBottomBtn,
              favorite && styles.favoriteBottomBtnActive,
            ]}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              toggleFavorite(product.id);
            }}
            activeOpacity={0.82}
            accessibilityLabel={t('quickMenuFavorites')}
          >
            <Ionicons
              name={favorite ? 'heart' : 'heart-outline'}
              size={22}
              color={favorite ? Colors.badgeSale : (isDark ? '#E8CCB2' : '#9C7156')}
            />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.addToCartBtn, isOutOfStock && styles.btnDisabled]}
            onPress={() => handleOpenActionModal('cart')}
            disabled={isOutOfStock}
            activeOpacity={0.84}
          >
            <Text
              style={[styles.addToCartText, isOutOfStock && { color: isDark ? '#6E665D' : '#A8A096' }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {isOutOfStock ? t('outOfStock') : t('addToCartAction')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.buyNowBtn, isOutOfStock && styles.btnDisabled]}
            onPress={() => handleOpenActionModal('buy')}
            disabled={isOutOfStock}
            activeOpacity={0.88}
          >
            <Text
              style={styles.buyNowText}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {isOutOfStock ? t('outOfStock') : t('buyNowAction')}
            </Text>
          </TouchableOpacity>
        </View>
      </Animated.View>

      {/* ── MODAL CHỌN BIẾN THỂ TRƯỚC KHI THÊM GIỎ HOẶC MUA NGAY (ANIMATED BOTTOM SHEET MODAL UX) ── */}
      <AnimatedBottomSheetModal
        visible={variantModalVisible}
        onClose={() => {
          setPreviewVariantImage(null);
          setVariantModalVisible(false);
        }}
        showHandle={true}
        contentStyle={[styles.modalSheet, { maxHeight: modalSheetMaxHeight }]}
      >
        <View style={{ paddingBottom: 6 }}>
          {/* Header Modal */}
          <View style={styles.modalHeader}>
            <View style={styles.modalProductInfo}>
              <TouchableOpacity
                activeOpacity={0.85}
                style={styles.modalThumbWrap}
                onPress={() =>
                  setPreviewVariantImage({
                    uri: modalVariantImage,
                    name: activeModalVariant?.name || product.name,
                    price: modalUnitPrice,
                  })
                }
              >
                <Image
                  source={{ uri: modalVariantImage }}
                  style={styles.modalThumbnail}
                  contentFit="cover"
                />
                <View style={styles.modalThumbZoomBadge}>
                  <Ionicons name="resize-outline" size={12} color="#FFFFFF" />
                </View>
              </TouchableOpacity>
              <View style={styles.modalMetaWrap}>
                <View style={styles.modalPriceRow}>
                  <Text style={styles.modalPriceText} numberOfLines={1} adjustsFontSizeToFit>
                    {formatCurrency(modalUnitPrice)}
                  </Text>
                  {hasMemberDiscount ? (
                    <Text style={[styles.strikePrice, { fontSize: 12.5 }]} numberOfLines={1}>
                      {formatCurrency(modalEffectivePrice)}
                    </Text>
                  ) : modalEffectivePrice < modalOriginalPrice ? (
                    <Text style={[styles.strikePrice, { fontSize: 12.5 }]} numberOfLines={1}>
                      {formatCurrency(modalOriginalPrice)}
                    </Text>
                  ) : null}
                </View>
                <Text style={styles.modalSelectedVariantText} numberOfLines={1}>
                  {t('variantLabel')}{' '}
                  <Text style={{ color: '#9C7156', fontWeight: '700' }}>
                    {activeModalVariant?.name || t('modalDefaultVariant')}
                  </Text>
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 }}>
                  <Text style={[styles.modalStockText, isModalOutOfStock && { color: '#DC2626', fontWeight: '600' }]}>
                    {isModalOutOfStock ? t('outOfStock') : `${t('modalInventoryLabel')} ${modalStock}`}
                  </Text>
                  {modalSold > 0 ? (
                    <>
                      <Text style={{ color: isDark ? '#3A3A3A' : '#D4CECA' }}>·</Text>
                      <Text style={styles.modalSoldText}>
                        {t('soldCount')} {modalSold}
                      </Text>
                    </>
                  ) : null}
                </View>
              </View>
            </View>
            <TouchableOpacity
              style={styles.modalCloseBtn}
              onPress={() => {
                setPreviewVariantImage(null);
                setVariantModalVisible(false);
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close" size={20} color={Colors.textPrimary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={{ maxHeight: modalScrollMaxHeight }} showsVerticalScrollIndicator={false}>
            {variantGroups.map((group, groupIdx) => {
              const splitTwoRows = group.items.length >= 4;
              const halfCount = Math.ceil(group.items.length / 2);
              const topRowItems = splitTwoRows ? group.items.slice(0, halfCount) : group.items;
              const bottomRowItems = splitTwoRows ? group.items.slice(halfCount) : [];

              const renderLargeVariantCard = (v: ProductVariant, cardKey: string) => {
                const isSelected = activeModalVariant?.name === v.name && activeModalVariant?.type === v.type;
                const isVOutOfStock = checkOutOfStock(product, v);
                const vImg = v.imageUrl || v.thumbUrl;
                const vFsInfo = getProductFlashSaleInfo(
                  product,
                  flashSaleSettings,
                  flashSaleStatus,
                  { type: v.type, name: v.name }
                );
                const isVFsActive = Boolean(vFsInfo && vFsInfo.isRunning && !vFsInfo.isSoldOut);
                const vBase = v.price && v.price > 0 ? v.price : product.price;
                const vPrice =
                  isVFsActive && vFsInfo!.salePrice > 0
                    ? vFsInfo!.salePrice
                    : getVariantEffectivePrice(v, product);
                let vSaleTag = '';
                if (isVFsActive) {
                  if (vFsInfo!.isB2G1) vSaleTag = '2+1';
                  else if (vFsInfo!.isBogo) vSaleTag = '1+1';
                  else if (vFsInfo!.salePrice > 0 && vBase > vFsInfo!.salePrice) {
                    vSaleTag = `-${Math.max(1, Math.round(((vBase - vFsInfo!.salePrice) / vBase) * 100))}%`;
                  } else {
                    vSaleTag = 'Sale';
                  }
                } else if (v.salePrice && v.salePrice > 0 && vBase > v.salePrice) {
                  vSaleTag = `-${Math.max(1, Math.round(((vBase - v.salePrice) / vBase) * 100))}%`;
                } else if (v.sale && v.sale > 0) {
                  vSaleTag = `-${v.sale}%`;
                }
                const showPriceBadge = vPrice !== product.price && vPrice > 0;
                return (
                  <TouchableOpacity
                    key={cardKey}
                    style={[
                      styles.modalLargeCard,
                      { width: largeVariantCardWidth },
                      isSelected && styles.modalLargeCardSelected,
                      isVOutOfStock && styles.modalVariantCardDisabled,
                    ]}
                    activeOpacity={0.88}
                    onPress={() => handleSelectModalVariant(v)}
                  >
                    <View
                      style={[
                        styles.modalLargeImgWrap,
                        { width: largeVariantCardWidth, height: largeVariantCardWidth },
                      ]}
                    >
                      {vImg ? (
                        <Image
                          source={{ uri: vImg }}
                          style={styles.modalLargeImg}
                          contentFit="cover"
                        />
                      ) : (
                        <View style={styles.modalLargeFallback}>
                          {group.key === 'color' ? (
                            <View
                              style={[
                                styles.modalLargeColorDot,
                                { backgroundColor: v.hex || '#E8CCB2' },
                              ]}
                            />
                          ) : (
                            <Ionicons
                              name={group.key === 'combo' ? 'gift-outline' : 'color-palette-outline'}
                              size={30}
                              color="#9C7156"
                            />
                          )}
                        </View>
                      )}

                      {/* Tag ưu đãi Sale / 1+1 / 2+1 góc trên trái */}
                      {vSaleTag ? (
                        <View
                          style={{
                            position: 'absolute',
                            top: 5,
                            left: 5,
                            backgroundColor: '#9C7156',
                            paddingHorizontal: 6,
                            paddingVertical: 2,
                            borderRadius: 999,
                            zIndex: 5,
                          }}
                        >
                          <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '800', letterSpacing: 0.2 }}>
                            {vSaleTag}
                          </Text>
                        </View>
                      ) : null}

                      {/* Nút phóng to ảnh biến thể */}
                      {vImg ? (
                        <TouchableOpacity
                          style={styles.modalCardZoomBtn}
                          activeOpacity={0.8}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          onPress={() =>
                            setPreviewVariantImage({
                              uri: vImg,
                              name: v.name,
                              price: vPrice,
                            })
                          }
                        >
                          <Ionicons name="resize-outline" size={12} color="#FFFFFF" />
                        </TouchableOpacity>
                      ) : null}

                      {/* Badge đang chọn */}
                      {isSelected && !isVOutOfStock ? (
                        <View style={styles.modalCardCheckBadge}>
                          <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                        </View>
                      ) : null}

                      {/* Badge giá riêng nếu biến thể khác giá gốc */}
                      {showPriceBadge && !isVOutOfStock ? (
                        <View style={styles.modalCardPricePill}>
                          <Text style={styles.modalCardPricePillText} numberOfLines={1}>
                            {formatCurrency(vPrice)}
                          </Text>
                        </View>
                      ) : null}

                      {/* Lớp phủ hết hàng */}
                      {isVOutOfStock ? (
                        <View style={styles.modalLargeOosOverlay}>
                          <View style={styles.modalOutOfStockTag}>
                            <Text style={styles.modalOutOfStockTagText}>{t('outOfStock')}</Text>
                          </View>
                        </View>
                      ) : null}
                    </View>

                    {/* Thanh tên biến thể phía dưới (nổi bật màu nâu gốm khi được chọn) */}
                    <View
                      style={[
                        styles.modalLargeLabelBar,
                        isSelected && styles.modalLargeLabelBarSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.modalLargeLabelText,
                          isSelected && styles.modalLargeLabelTextSelected,
                          isVOutOfStock && !isSelected && { color: Colors.textMuted },
                        ]}
                        numberOfLines={1}
                      >
                        {v.name}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              };

              return (
              <View key={group.key} style={styles.modalSection}>
                {/* Hàng tiêu đề nhóm biến thể + nút chuyển đổi Hình ảnh lớn / Danh sách */}
                <View style={styles.modalSectionHeaderRow}>
                  <View style={styles.modalSectionTitleWrap}>
                    <Text style={styles.modalSectionTitle} numberOfLines={1}>
                      {group.title}
                    </Text>
                    <Text style={styles.modalSectionCount}>({group.items.length})</Text>
                  </View>

                  {groupIdx === 0 && (
                    <TouchableOpacity
                      style={styles.viewModeToggleBtn}
                      activeOpacity={0.78}
                      onPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        setVariantViewMode((prev) => (prev === 'large' ? 'list' : 'large'));
                      }}
                    >
                      <Ionicons
                        name={variantViewMode === 'large' ? 'list-outline' : 'grid-outline'}
                        size={14}
                        color={Colors.textPrimary}
                      />
                      <Text style={styles.viewModeToggleText}>
                        {variantViewMode === 'large' ? t('variantViewList') : t('variantViewLarge')}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>

                {variantViewMode === 'large' ? (
                  /* ── CHẾ ĐỘ ẢNH LỚN LƯỚT NGANG 2 HÀNG (MẶC ĐỊNH) ── */
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    decelerationRate="fast"
                    contentContainerStyle={styles.modalLargeCarouselContent}
                  >
                    <View style={styles.modalLargeTwoRowsWrap}>
                      <View style={styles.modalLargeRow}>
                        {topRowItems.map((v, i) => renderLargeVariantCard(v, `${group.key}-r1-${i}`))}
                      </View>
                      {bottomRowItems.length > 0 ? (
                        <View style={styles.modalLargeRow}>
                          {bottomRowItems.map((v, i) => renderLargeVariantCard(v, `${group.key}-r2-${i}`))}
                        </View>
                      ) : null}
                    </View>
                  </ScrollView>
                ) : (
                  /* ── CHẾ ĐỘ DANH SÁCH DỌC (KÈM TỒN KHO & BỘ ĐẾM SỐ LƯỢNG TRỰC TIẾP) ── */
                  <View style={styles.modalListWrap}>
                    {group.items.map((v, i) => {
                      const isSelected = activeModalVariant?.name === v.name && activeModalVariant?.type === v.type;
                      const isVOutOfStock = checkOutOfStock(product, v);
                      const vImg = v.imageUrl || v.thumbUrl;
                      const vStock =
                        v.stock !== undefined && v.stock !== null ? Number(v.stock) : Number(product.stock) || 0;
                      const vPrice = getVariantEffectivePrice(v, product);
                      const rowQty = isSelected && !isVOutOfStock ? modalQuantity : 0;

                      return (
                        <TouchableOpacity
                          key={`${group.key}-list-${i}`}
                          style={[
                            styles.modalListRow,
                            isSelected && styles.modalListRowSelected,
                            isVOutOfStock && styles.modalVariantCardDisabled,
                          ]}
                          activeOpacity={0.85}
                          onPress={() => handleSelectModalVariant(v, isSelected ? modalQuantity : 1)}
                        >
                          {/* Ảnh thumbnail nhỏ có thể phóng to */}
                          <TouchableOpacity
                            activeOpacity={0.85}
                            disabled={!vImg}
                            style={styles.modalListThumbWrap}
                            onPress={() => {
                              if (vImg) {
                                setPreviewVariantImage({ uri: vImg, name: v.name, price: vPrice });
                              }
                            }}
                          >
                            {vImg ? (
                              <>
                                <Image
                                  source={{ uri: vImg }}
                                  style={styles.modalListThumb}
                                  contentFit="cover"
                                />
                                <View style={styles.modalListZoomBadge}>
                                  <Ionicons name="resize-outline" size={10} color="#FFFFFF" />
                                </View>
                              </>
                            ) : group.key === 'color' ? (
                              <View style={[styles.modalColorDot, { backgroundColor: v.hex || '#E8CCB2' }]} />
                            ) : (
                              <Ionicons
                                name={group.key === 'combo' ? 'gift-outline' : 'color-palette-outline'}
                                size={22}
                                color="#9C7156"
                              />
                            )}
                          </TouchableOpacity>

                          {/* Tên biến thể + tồn kho + giá */}
                          <View style={styles.modalListInfo}>
                            <Text
                              style={[
                                styles.modalListName,
                                isSelected && styles.modalVariantNameSelected,
                                isVOutOfStock && { color: Colors.textMuted },
                              ]}
                              numberOfLines={2}
                            >
                              {v.name}
                            </Text>
                            <View style={styles.modalListMetaRow}>
                              <Text
                                style={[
                                  styles.modalListStockText,
                                  isVOutOfStock && { color: '#DC2626', fontWeight: '600' },
                                ]}
                              >
                                {isVOutOfStock ? t('outOfStock') : `${t('modalInventoryLabel')} ${vStock}`}
                              </Text>
                              <Text style={styles.modalListDot}>·</Text>
                              <Text style={styles.modalListPriceText}>{formatCurrency(vPrice)}</Text>
                            </View>
                          </View>

                          {/* Bộ tăng giảm số lượng trực tiếp trên từng dòng */}
                          {isVOutOfStock ? (
                            <View style={styles.modalOutOfStockTag}>
                              <Text style={styles.modalOutOfStockTagText}>{t('outOfStock')}</Text>
                            </View>
                          ) : (
                            <View style={styles.modalListStepper}>
                              <TouchableOpacity
                                style={[
                                  styles.modalListStepBtn,
                                  (!isSelected || modalQuantity <= 1) && styles.modalListStepBtnDisabled,
                                ]}
                                onPress={() => {
                                  if (isSelected && modalQuantity > 1) {
                                    Haptics.selectionAsync().catch(() => {});
                                    setModalQuantity((q) => Math.max(1, q - 1));
                                  }
                                }}
                                disabled={!isSelected || modalQuantity <= 1}
                              >
                                <Ionicons
                                  name="remove"
                                  size={14}
                                  color={!isSelected || modalQuantity <= 1 ? Colors.textMuted : Colors.textPrimary}
                                />
                              </TouchableOpacity>

                              <Text
                                style={[
                                  styles.modalListQtyText,
                                  rowQty > 0 && { color: '#9C7156', fontWeight: '700' },
                                ]}
                              >
                                {rowQty}
                              </Text>

                              <TouchableOpacity
                                style={[
                                  styles.modalListStepBtn,
                                  isSelected && modalQuantity >= vStock && styles.modalListStepBtnDisabled,
                                ]}
                                onPress={() => {
                                  if (!isSelected) {
                                    handleSelectModalVariant(v, 1);
                                  } else if (modalQuantity < vStock) {
                                    Haptics.selectionAsync().catch(() => {});
                                    setModalQuantity((q) => Math.min(vStock, q + 1));
                                  }
                                }}
                                disabled={isSelected && modalQuantity >= vStock}
                              >
                                <Ionicons
                                  name="add"
                                  size={14}
                                  color={isSelected && modalQuantity >= vStock ? Colors.textMuted : Colors.textPrimary}
                                />
                              </TouchableOpacity>
                            </View>
                          )}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </View>
              );
            })}

            {/* Chọn số lượng (chỉ hiện riêng ở chế độ Ảnh lớn vì chế độ Danh sách đã có stepper ngay trên từng dòng) */}
            {variantViewMode === 'large' && (
              <View style={styles.modalQuantityRow}>
                <Text style={styles.modalSectionTitle}>{t('quantityLabel').replace(':', '')}</Text>
                <View style={styles.stepper}>
                  <TouchableOpacity
                    style={styles.stepBtn}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setModalQuantity((q) => Math.max(1, q - 1));
                    }}
                    disabled={isModalOutOfStock || modalQuantity <= 1}
                  >
                    <Ionicons
                      name="remove"
                      size={16}
                      color={isModalOutOfStock || modalQuantity <= 1 ? Colors.textMuted : Colors.textPrimary}
                    />
                  </TouchableOpacity>
                  <Text style={[styles.qtyNumber, isModalOutOfStock && { color: Colors.textMuted }]}>
                    {isModalOutOfStock ? 0 : modalQuantity}
                  </Text>
                  <TouchableOpacity
                    style={styles.stepBtn}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setModalQuantity((q) => Math.min(modalStock, q + 1));
                    }}
                    disabled={isModalOutOfStock || modalQuantity >= modalStock}
                  >
                    <Ionicons
                      name="add"
                      size={16}
                      color={isModalOutOfStock || modalQuantity >= modalStock ? Colors.textMuted : Colors.textPrimary}
                    />
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </ScrollView>

          {/* Thanh tổng kết Đã chọn + Nút hành động chính */}
          <View style={styles.modalFooterBar}>
            <View style={styles.modalSummaryRow}>
              <View style={styles.modalSummaryLeft}>
                <Ionicons name="bag-check-outline" size={16} color="#9C7156" />
                <Text style={styles.modalSummaryLabel} numberOfLines={1}>
                  {t('modalSelectedSummary')}:{' '}
                  <Text style={styles.modalSummaryVariant}>
                    {activeModalVariant?.name || t('modalDefaultVariant')}
                  </Text>
                  {!isModalOutOfStock ? ` × ${modalQuantity}` : ''}
                </Text>
              </View>
              <Text style={styles.modalSummaryTotal}>{formatCurrency(modalTotalPrice)}</Text>
            </View>

            <TouchableOpacity
              style={[
                styles.modalConfirmBtn,
                isModalOutOfStock && styles.btnDisabled,
                modalActionType === 'buy'
                  ? { backgroundColor: '#9C7156' }
                  : { backgroundColor: isDark ? '#9C7156' : '#2B2928' },
              ]}
              onPress={handleConfirmModalAction}
              disabled={isModalOutOfStock}
              activeOpacity={0.88}
            >
              <Text style={styles.modalConfirmBtnText}>
                {isModalOutOfStock
                  ? t('outOfStock')
                  : modalActionType === 'buy'
                  ? t('confirmBuyNow')
                  : t('confirmAddToCart')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </AnimatedBottomSheetModal>

      {/* ── MODAL TRUY CẬP NHANH CÁC CHỨC NĂNG (NÚT 3 CHẤM HEADER) ── */}
      <AnimatedBottomSheetModal
        visible={quickMenuVisible}
        onClose={() => setQuickMenuVisible(false)}
        showHandle={true}
        contentStyle={styles.modalSheet}
      >
        <View style={{ paddingBottom: 14 }}>
          <View style={styles.quickMenuHeaderRow}>
            <Text style={styles.quickMenuTitle}>{t('quickAccessTitle')}</Text>
            <TouchableOpacity
              style={styles.modalCloseBtn}
              onPress={() => setQuickMenuVisible(false)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close" size={20} color={Colors.textPrimary} />
            </TouchableOpacity>
          </View>

          <View style={styles.quickMenuGrid}>
            {[
              {
                key: 'home',
                label: t('quickMenuHome'),
                icon: 'home' as const,
                bg: isDark ? '#33281D' : '#F2E2D5',
                color: isDark ? '#E8CCB2' : '#8B5E3C',
                onPress: () => router.push('/(tabs)/(home)'),
              },
              {
                key: 'cart',
                label: t('quickMenuCart'),
                icon: 'cart' as const,
                bg: isDark ? '#352B1E' : '#F5E4C4',
                color: isDark ? '#F0D095' : '#96681B',
                badge: cartCount > 0 ? (cartCount > 99 ? '99+' : String(cartCount)) : undefined,
                onPress: () => router.push('/cart'),
              },
              {
                key: 'search',
                label: t('quickMenuSearch'),
                icon: 'search' as const,
                bg: isDark ? '#2E2824' : '#EFE7DF',
                color: isDark ? '#E0D4C8' : '#5C4A3D',
                onPress: () => router.push('/search'),
              },
              {
                key: 'favorites',
                label: t('quickMenuFavorites'),
                icon: 'heart' as const,
                bg: isDark ? '#362722' : '#F3DFD6',
                color: isDark ? '#E8B8A2' : '#A64430',
                onPress: () => router.push('/favorites'),
              },
              {
                key: 'orders',
                label: t('quickMenuOrders'),
                icon: 'bag-handle' as const,
                bg: isDark ? '#33281D' : '#F4E4CE',
                color: isDark ? '#E8CCB2' : '#7C5332',
                onPress: () => router.push('/orders'),
              },
              {
                key: 'qr',
                label: t('quickMenuQrShare'),
                icon: 'qr-code' as const,
                bg: isDark ? '#2D2722' : '#EDE4DA',
                color: isDark ? '#DFCBB8' : '#6B4F3B',
                onPress: () => {
                  setTimeout(() => setShareModalVisible(true), 220);
                },
              },
              {
                key: 'feedback',
                label: t('quickMenuFeedback'),
                icon: 'create' as const,
                bg: isDark ? '#352820' : '#F4E2D4',
                color: isDark ? '#EAC2A2' : '#9C5D34',
                onPress: () => router.push('/feedback'),
              },
              {
                key: 'support',
                label: t('quickMenuSupport'),
                icon: 'chatbubbles' as const,
                bg: isDark ? '#382520' : '#F5DCD5',
                color: isDark ? '#EEA898' : '#B5482B',
                onPress: () => router.push('/contact'),
              },
            ].map((item) => (
              <TouchableOpacity
                key={item.key}
                style={styles.quickMenuItem}
                activeOpacity={0.78}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setQuickMenuVisible(false);
                  item.onPress();
                }}
              >
                <View style={[styles.quickMenuIconBox, { backgroundColor: item.bg }]}>
                  <Ionicons name={item.icon} size={23} color={item.color} />
                  {item.badge ? (
                    <View style={styles.quickMenuBadge}>
                      <Text style={styles.quickMenuBadgeText}>{item.badge}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.quickMenuItemLabel} numberOfLines={2}>
                  {item.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </AnimatedBottomSheetModal>

      {/* ── LIGHTBOX XEM ẢNH BIẾN THỂ PHÓNG TO ── */}
      <Modal
        visible={Boolean(previewVariantImage)}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setPreviewVariantImage(null)}
      >
        <TouchableOpacity
          activeOpacity={1}
          style={styles.previewOverlay}
          onPress={() => setPreviewVariantImage(null)}
        >
          <View style={[styles.previewTopBar, { top: insets.top + 12 }]}>
            <TouchableOpacity
              style={styles.previewCloseBtn}
              onPress={() => setPreviewVariantImage(null)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="close" size={22} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          {previewVariantImage ? (
            <View style={styles.previewCard}>
              <Image
                source={{ uri: previewVariantImage.uri }}
                style={styles.previewImage}
                contentFit="contain"
              />
              <View style={styles.previewCaptionWrap}>
                <Text style={styles.previewCaptionName} numberOfLines={2}>
                  {previewVariantImage.name}
                </Text>
                <Text style={styles.previewCaptionPrice}>
                  {formatCurrency(previewVariantImage.price)}
                </Text>
              </View>
            </View>
          ) : null}
        </TouchableOpacity>
      </Modal>

      {/* ── MODAL THẺ CHIA SẺ TÁC PHẨM GỐM (CERAMIC SHARE CARD PREVIEW) ── */}
      <AnimatedBottomSheetModal
        visible={shareModalVisible}
        onClose={() => setShareModalVisible(false)}
        showHandle={true}
        contentStyle={styles.modalSheet}
      >
        <View style={{ paddingBottom: 12 }}>
          <View style={styles.shareModalHeaderRow}>
            <Text style={styles.shareModalTitle}>{t('shareCeramicCardTitle')}</Text>
            <TouchableOpacity
              style={styles.modalCloseBtn}
              onPress={() => setShareModalVisible(false)}
            >
              <Ionicons name="close" size={20} color={Colors.textPrimary} />
            </TouchableOpacity>
          </View>

          {/* Thẻ gốm nghệ thuật màu Kem Gốm Mộc #F6F4EC */}
          <View style={styles.sharePreviewCard}>
            <View style={styles.shareCardImageWrap}>
              <Image
                source={{ uri: images[activeImageIndex] || images[0] }}
                style={styles.shareCardImage}
                contentFit="cover"
              />
              <View style={styles.shareBrandBadge}>
                <Text style={styles.shareBrandBadgeText}>{t('handcraftedAtTiemNhaGom')}</Text>
              </View>
            </View>

            <View style={styles.shareCardBottomRow}>
              <View style={{ flex: 1, marginRight: 12 }}>
                <Text style={styles.shareCardCategory}>{product.category || 'Gốm sứ thủ công'}</Text>
                <Text style={styles.shareCardProductName} numberOfLines={2}>
                  {product.name}
                </Text>
                <Text style={styles.shareCardPrice}>{formatCurrency(currentPrice)}</Text>
                <Text style={styles.shareCardQrHint}>{t('scanToViewProduct')}</Text>
              </View>

              <View style={styles.shareQrBox}>
                <Image source={{ uri: shareQrUrl }} style={styles.shareQrImg} contentFit="contain" />
              </View>
            </View>
          </View>

          {/* Hàng nút Chia sẻ & Sao chép liên kết */}
          <View style={styles.shareActionsRow}>
            <TouchableOpacity
              style={styles.copyLinkBtn}
              onPress={handleCopyShareLink}
              activeOpacity={0.84}
            >
              <Ionicons
                name={copiedShareLink ? 'checkmark-circle' : 'link-outline'}
                size={18}
                color="#9C7156"
              />
              <Text style={styles.copyLinkBtnText} numberOfLines={1}>
                {copiedShareLink ? t('copiedShort') : t('copyProductLinkBtn')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.shareNowBtn}
              onPress={handleNativeShare}
              activeOpacity={0.88}
            >
              <Ionicons name="share-social-outline" size={18} color="#FFFFFF" />
              <Text style={styles.shareNowBtnText} numberOfLines={1}>
                {t('shareCeramicNowBtn')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </AnimatedBottomSheetModal>
    </View>
  );
}

const getStyles = (Colors: any, isDark: boolean) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.background,
    padding: Spacing.xl,
  },
  loadingText: {
    marginTop: Spacing.md,
    color: Colors.textSecondary,
    fontSize: 14,
    },
  errorTitle: {
    fontSize: Typography.fontSize.lg,
    fontWeight: '700',
    color: Colors.textPrimary,
    marginVertical: Spacing.md,
  },
  backHomeBtn: {
    backgroundColor: '#9C7156',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 26,
  },
  backHomeText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  /* Header chuẩn GEMINI.md: Không vạch kẻ đáy (borderBottomWidth: 0), nút tròn 40px */
  floatingHeader: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 100,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cartBadge: {
    position: 'absolute',
    top: -1,
    right: -1,
    backgroundColor: '#9C7156',
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    zIndex: 10,
  },
  cartBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    },
  scrollContent: {
    paddingBottom: 110,
  },
  carouselContainer: {
    width: width,
    height: width,
    marginTop: 32,
    backgroundColor: 'transparent',
    position: 'relative',
  },
  carouselItem: {
    width: width,
    height: width,
    padding: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  carouselImage: {
    width: '100%',
    height: '100%',
    borderRadius: 24,
    overflow: 'hidden',
  },
  counterBadge: {
    position: 'absolute',
    bottom: 26,
    right: 28,
    backgroundColor: 'rgba(43, 41, 40, 0.72)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
  },
  counterText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.8,
  },
  thumbnailContainer: {
    marginTop: 12,
  },
  thumbnailList: {
    paddingHorizontal: 16,
    gap: 12,
  },
  thumbnailWrap: {
    width: 64,
    height: 64,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: 'transparent',
    overflow: 'hidden',
    backgroundColor: isDark ? '#2C2C2C' : '#FAF8F5',
  },
  thumbnailActive: {
    borderColor: '#9C7156',
  },
  thumbnailImage: {
    width: '100%',
    height: '100%',
  },
  detailContainer: {
    padding: 16,
  },
  categoryBadge: {
    fontSize: 12,
    color: '#9C7156',
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  productTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: Colors.textPrimary,
    lineHeight: 28,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    gap: 6,
  },
  bullet: {
    color: Colors.textMuted,
    fontSize: 12,
  },
  soldText: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  stockStatusText: {
    fontSize: 12,
    color: Colors.textSecondary,
    fontWeight: '500',
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 14,
    gap: 10,
  },
  mainPrice: {
    fontSize: 24,
    fontWeight: '800',
    color: '#9C7156',
  },
  strikePrice: {
    fontSize: 15,
    color: Colors.textMuted,
    textDecorationLine: 'line-through',
  },
  saleTag: {
    backgroundColor: '#C86432',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  saleTagText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  memberPerkBadge: {
    backgroundColor: isDark ? '#2D1B13' : '#F7ECE1',
    borderWidth: 0.8,
    borderColor: isDark ? '#5C2D07' : '#E8CCB2',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  memberPerkBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#9C7156',
    letterSpacing: 0.2,
  },

  /* Rút gọn biến thể dạng Compact Pill Bar */
  variantCompactBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.cardBackground,
    borderRadius: 20,
    borderWidth: isDark ? 0 : 1,
    borderColor: isDark ? 'transparent' : '#E8E1D8',
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: isDark ? 0 : 0.04,
    shadowRadius: 6,
    elevation: isDark ? 0 : 2,
  },
  variantCompactLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  variantCompactLabel: {
    fontSize: 13,
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  variantCompactPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  variantCompactColorDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: isDark ? 'transparent' : '#E8E1D8',
  },
  variantCompactThumb: {
    width: 20,
    height: 20,
    borderRadius: 4,
  },
  variantCompactValue: {
    fontSize: 13.5,
    fontWeight: '700',
    color: Colors.textPrimary,
    flex: 1,
  },
  compactOutOfStockBadge: {
    backgroundColor: isDark ? 'rgba(220, 38, 38, 0.2)' : '#FEE2E2',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    marginLeft: 6,
  },
  compactOutOfStockText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#DC2626',
  },
  variantCompactRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  variantCompactCount: {
    fontSize: 12,
    color: '#9C7156',
    fontWeight: '700',
  },

  /* Vouchers */
  voucherSection: {
    marginVertical: 10,
    backgroundColor: Colors.cardBackground,
    padding: 14,
    borderRadius: 20,
    borderWidth: isDark ? 0 : 1,
    borderColor: isDark ? 'transparent' : '#E8E1D8',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: isDark ? 0 : 0.04,
    shadowRadius: 6,
    elevation: isDark ? 0 : 2,
  },
  voucherHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  voucherSectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  voucherSeeAll: {
    fontSize: 12,
    color: '#9C7156',
    fontWeight: '700',
  },
  voucherList: {
    gap: 8,
  },
  voucherCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: isDark ? '#1E1E1E' : '#FAF8F5',
    borderRadius: 14,
    borderWidth: isDark ? 0 : 1,
    borderColor: isDark ? 'transparent' : '#E8CCB2',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  voucherLeft: {
    flex: 1,
    minWidth: 0,
  },
  voucherCode: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#9C7156',
    letterSpacing: 0.3,
  },
  voucherDesc: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  voucherCondition: {
    fontSize: 11,
    color: Colors.textMuted,
    marginTop: 2,
  },
  voucherApplyBtn: {
    flexShrink: 0,
    backgroundColor: '#9C7156',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
  },
  voucherAppliedBtn: {
    backgroundColor: isDark ? '#2C2C2C' : '#FAF4EF',
    borderWidth: 1,
    borderColor: '#9C7156',
  },
  voucherApplyText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  voucherAppliedText: {
    color: '#9C7156',
  },

  /* Safety Icons */
  safetyBox: {
    backgroundColor: Colors.cardBackground,
    padding: 16,
    borderRadius: 20,
    borderWidth: isDark ? 0 : 1,
    borderColor: isDark ? 'transparent' : '#E8E1D8',
    marginVertical: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: isDark ? 0 : 0.04,
    shadowRadius: 6,
    elevation: isDark ? 0 : 2,
  },
  safetyBoxTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#9C7156',
    letterSpacing: 0.8,
    textAlign: 'center',
    marginBottom: 14,
  },
  safetyIconsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'flex-start',
  },
  safetyItem: {
    alignItems: 'center',
    width: '32%',
  },
  safetyIconWrapper: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: isDark ? '#2C2C2C' : '#F6F4EC',
    borderWidth: isDark ? 0 : 1,
    borderColor: isDark ? 'transparent' : '#E8CCB2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  safetyImg: {
    width: 26,
    height: 26,
  },
  safetyItemTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  safetyItemSub: {
    fontSize: 10,
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: 2,
  },

  quantitySection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 12,
    backgroundColor: Colors.cardBackground,
    padding: 14,
    borderRadius: 20,
    borderWidth: isDark ? 0 : 1,
    borderColor: isDark ? 'transparent' : '#E8E1D8',
  },
  sectionHeaderTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: isDark ? '#2C2C2C' : '#FAF8F5',
    borderRadius: 26,
    borderWidth: isDark ? 0 : 1.2,
    borderColor: isDark ? 'transparent' : '#E8E1D8',
    overflow: 'hidden',
  },
  stepBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: isDark ? '#1E1E1E' : '#F6F4EC',
  },
  qtyNumber: {
    minWidth: 40,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  descSection: {
    marginVertical: 10,
    backgroundColor: Colors.cardBackground,
    padding: 16,
    borderRadius: 20,
    borderWidth: isDark ? 0 : 1,
    borderColor: isDark ? 'transparent' : '#E8E1D8',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: isDark ? 0 : 0.04,
    shadowRadius: 6,
    elevation: isDark ? 0 : 2,
  },
  descTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.textPrimary,
    marginBottom: 10,
  },
  descText: {
    fontSize: 14,
    color: Colors.textPrimary,
    lineHeight: 22,
  },
  specsContainer: {
    gap: 8,
  },
  specRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: isDark ? '#2A2A2A' : '#F0ECE6',
  },
  specLabel: {
    fontSize: 13.5,
    color: Colors.textSecondary,
    width: 100,
  },
  specValue: {
    flex: 1,
    fontSize: 13.5,
    color: Colors.textPrimary,
    fontWeight: '600',
  },
  careGrid: {
    gap: 10,
  },
  careRow: {
    flexDirection: 'row',
    gap: 10,
  },
  careCard: {
    flex: 1,
    backgroundColor: isDark ? '#2C2C2C' : '#FAF8F5',
    borderRadius: 16,
    padding: 12,
    borderWidth: isDark ? 0 : 1,
    borderColor: isDark ? 'transparent' : '#E8E1D8',
    alignItems: 'center',
  },
  careIcon: {
    marginBottom: 6,
  },
  careTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#9C7156',
    marginBottom: 4,
  },
  careText: {
    fontSize: 11.5,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 16,
  },
  guaranteeBox: {
    backgroundColor: isDark ? '#2C2C2C' : '#F6F4EC',
    padding: 16,
    borderRadius: 20,
    gap: 10,
    marginTop: 10,
    borderWidth: isDark ? 0 : 1.2,
    borderColor: isDark ? 'transparent' : '#E8CCB2',
  },
  guaranteeItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  guaranteeText: {
    fontSize: 12.5,
    color: Colors.textPrimary,
    flex: 1,
  },

  /* Suggested Products Grid */
  suggestedSection: {
    marginTop: 20,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionHeading: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  sectionSeeAll: {
    fontSize: 13,
    fontWeight: '700',
    color: '#9C7156',
  },
  suggestedGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },

  /* Recently Viewed List */
  recentSection: {
    marginTop: 20,
  },
  recentList: {
    gap: 12,
    paddingTop: 10,
  },
  recentCard: {
    width: 116,
    backgroundColor: Colors.cardBackground,
    borderRadius: 18,
    borderWidth: isDark ? 0 : 1,
    borderColor: isDark ? 'transparent' : '#E8E1D8',
    padding: 8,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: isDark ? 0 : 0.04,
    shadowRadius: 4,
    elevation: isDark ? 0 : 2,
  },
  recentImg: {
    width: 96,
    height: 96,
    borderRadius: 12,
    backgroundColor: isDark ? '#2C2C2C' : '#FAF8F5',
  },
  recentName: {
    fontSize: 11.5,
    fontWeight: '600',
    color: Colors.textPrimary,
    marginTop: 6,
    textAlign: 'center',
  },
  recentPrice: {
    fontSize: 12,
    fontWeight: '700',
    color: '#9C7156',
    marginTop: 2,
  },

  /* Bottom Bar bo tròn dạng viên thuốc bọc Liquid Glass chuẩn GEMINI.md */
  bottomBarWrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 50,
  },
  bottomBarContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  favoriteBottomBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1.5,
    borderColor: isDark ? '#3A3A3A' : '#E8CCB2',
    backgroundColor: isDark ? '#1C1C1C' : '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: isDark ? 0.35 : 0.08,
    shadowRadius: 8,
    elevation: 4,
  },
  favoriteBottomBtnActive: {
    borderColor: isDark ? '#5C232A' : '#F3C6CB',
    backgroundColor: isDark ? '#241416' : '#FFF5F6',
  },
  addToCartBtn: {
    flex: 1,
    height: 52,
    borderRadius: 26,
    borderWidth: 1.5,
    borderColor: isDark ? '#3A3A3A' : '#E8CCB2',
    backgroundColor: isDark ? '#1C1C1C' : '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: isDark ? 0.35 : 0.08,
    shadowRadius: 8,
    elevation: 4,
  },
  addToCartText: {
    color: isDark ? '#E8CCB2' : '#9C7156',
    fontWeight: '700',
    fontSize: 14,
  },
  buyNowBtn: {
    flex: 1.2,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#9C7156',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    shadowColor: '#9C7156',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 4,
  },
  buyNowText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
  btnDisabled: {
    opacity: 0.5,
  },

  /* Modal chọn biến thể (BottomSheet) */
  modalSheet: {
    paddingHorizontal: 16,
    paddingTop: 8,
    backgroundColor: Colors.cardBackground,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: isDark ? '#2A2A2A' : '#F0ECE6',
  },
  modalProductInfo: {
    flexDirection: 'row',
    gap: 12,
    flex: 1,
  },
  modalThumbWrap: {
    position: 'relative',
    width: windowHeight < 720 ? 64 : 74,
    height: windowHeight < 720 ? 64 : 74,
    borderRadius: 14,
    overflow: 'hidden',
  },
  modalThumbnail: {
    width: windowHeight < 720 ? 64 : 74,
    height: windowHeight < 720 ? 64 : 74,
    borderRadius: 14,
    backgroundColor: isDark ? '#2C2C2C' : '#FAF8F5',
    borderWidth: isDark ? 0 : 1,
    borderColor: isDark ? 'transparent' : '#E8E1D8',
  },
  modalThumbZoomBadge: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalMetaWrap: {
    flex: 1,
    justifyContent: 'center',
    minHeight: windowHeight < 720 ? 64 : 74,
  },
  modalPriceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    height: 26,
  },
  modalPriceText: {
    fontSize: 20,
    fontWeight: '800',
    color: '#9C7156',
  },
  modalSelectedVariantText: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  modalStockText: {
    fontSize: 11.5,
    color: Colors.textSecondary,
  },
  modalSoldText: {
    fontSize: 11.5,
    color: Colors.textMuted,
  },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: isDark ? '#242424' : '#F6F4EC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSection: {
    marginTop: 14,
  },
  modalSectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  modalSectionTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
  },
  modalSectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  modalSectionCount: {
    fontSize: 12.5,
    fontWeight: '500',
    color: Colors.textMuted,
  },
  viewModeToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: isDark ? '#202020' : '#F6F4EC',
    borderWidth: isDark ? 0 : 1,
    borderColor: '#E8E1D8',
  },
  viewModeToggleText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  /* Chế độ ảnh lớn lướt ngang 2 hàng */
  modalLargeCarouselContent: {
    paddingRight: 8,
    paddingVertical: 2,
  },
  modalLargeTwoRowsWrap: {
    flexDirection: 'column',
    gap: 10,
  },
  modalLargeRow: {
    flexDirection: 'row',
    gap: 10,
  },
  modalLargeCard: {
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: isDark ? '#1A1A1A' : '#FAF8F5',
    borderWidth: 1.5,
    borderColor: isDark ? 'transparent' : '#EAE4DC',
  },
  modalLargeCardSelected: {
    borderColor: '#9C7156',
  },
  modalLargeImgWrap: {
    position: 'relative',
    backgroundColor: isDark ? '#1F1F1F' : '#F5F2EC',
    overflow: 'hidden',
  },
  modalLargeImg: {
    width: '100%',
    height: '100%',
  },
  modalLargeFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalLargeColorDot: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.1)',
  },
  modalCardZoomBtn: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.42)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCardCheckBadge: {
    position: 'absolute',
    top: 7,
    left: 7,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#9C7156',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCardPricePill: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    backgroundColor: 'rgba(20, 18, 16, 0.72)',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 8,
    maxWidth: '88%',
  },
  modalCardPricePillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  modalLargeOosOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0,0,0,0.38)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalLargeLabelBar: {
    height: windowHeight < 720 ? 30 : 34,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: isDark ? '#1E1E1E' : '#F6F4EC',
  },
  modalLargeLabelBarSelected: {
    backgroundColor: '#9C7156',
  },
  modalLargeLabelText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  modalLargeLabelTextSelected: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  /* Chế độ danh sách dọc */
  modalListWrap: {
    gap: 8,
  },
  modalListRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 9,
    borderRadius: 14,
    backgroundColor: isDark ? '#181818' : '#FAF8F5',
    borderWidth: 1.5,
    borderColor: isDark ? 'transparent' : '#EFEAE3',
  },
  modalListRowSelected: {
    borderColor: '#9C7156',
    backgroundColor: isDark ? '#211B17' : '#FAF4EF',
  },
  modalListThumbWrap: {
    position: 'relative',
    width: 54,
    height: 54,
    borderRadius: 12,
    backgroundColor: isDark ? '#262626' : '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  modalListThumb: {
    width: '100%',
    height: '100%',
  },
  modalListZoomBadge: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalListInfo: {
    flex: 1,
    marginHorizontal: 10,
    justifyContent: 'center',
  },
  modalListName: {
    fontSize: 13.5,
    fontWeight: '600',
    color: Colors.textPrimary,
    lineHeight: 18,
  },
  modalListMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 3,
    flexWrap: 'wrap',
  },
  modalListStockText: {
    fontSize: 11.5,
    color: Colors.textMuted,
  },
  modalListDot: {
    fontSize: 11.5,
    color: Colors.textMuted,
  },
  modalListPriceText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#9C7156',
  },
  modalListStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: isDark ? '#262626' : '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 4,
    paddingVertical: 3,
    borderWidth: isDark ? 0 : 1,
    borderColor: '#E8E1D8',
  },
  modalListStepBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: isDark ? '#323232' : '#F6F4EC',
  },
  modalListStepBtnDisabled: {
    opacity: 0.45,
  },
  modalListQtyText: {
    minWidth: 24,
    textAlign: 'center',
    fontSize: 13.5,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  modalVariantCardDisabled: {
    opacity: 0.52,
    borderColor: isDark ? 'transparent' : '#E5E0DA',
  },
  modalColorDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.1)',
  },
  modalVariantNameSelected: {
    color: '#9C7156',
    fontWeight: '700',
  },
  modalOutOfStockTag: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
  },
  modalOutOfStockTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#DC2626',
  },
  modalQuantityRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: isDark ? '#242424' : '#F0ECE6',
  },
  modalFooterBar: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: isDark ? '#242424' : '#F0ECE6',
  },
  modalSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 24,
    marginBottom: 10,
    gap: 10,
  },
  modalSummaryLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  modalSummaryLabel: {
    fontSize: 12.5,
    color: Colors.textSecondary,
    flexShrink: 1,
  },
  modalSummaryVariant: {
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  modalSummaryTotal: {
    fontSize: 16.5,
    fontWeight: '800',
    color: '#9C7156',
  },
  modalConfirmBtn: {
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: isDark ? 0 : 0.14,
    shadowRadius: 6,
    elevation: isDark ? 0 : 3,
  },
  modalConfirmBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  /* Modal Truy cập nhanh (nút 3 chấm header) */
  quickMenuHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  quickMenuTitle: {
    fontSize: 16.5,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  quickMenuGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 18,
  },
  quickMenuItem: {
    width: '25%',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  quickMenuIconBox: {
    position: 'relative',
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 7,
  },
  quickMenuBadge: {
    position: 'absolute',
    top: -5,
    right: -5,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: Colors.cardBackground,
  },
  quickMenuBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  quickMenuItemLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 16,
  },
  /* Lightbox phóng to ảnh biến thể */
  previewOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  previewTopBar: {
    position: 'absolute',
    right: 20,
    zIndex: 10,
  },
  previewCloseBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewCard: {
    width: '100%',
    alignItems: 'center',
  },
  previewImage: {
    width: width - 40,
    height: width - 40,
    borderRadius: 20,
    backgroundColor: '#161616',
  },
  previewCaptionWrap: {
    marginTop: 16,
    alignItems: 'center',
    gap: 4,
  },
  previewCaptionName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    textAlign: 'center',
  },
  previewCaptionPrice: {
    fontSize: 15,
    fontWeight: '700',
    color: '#E8CCB2',
  },
  bundleCard: {
    marginTop: 18,
    backgroundColor: isDark ? '#181615' : '#FAF7F2',
    borderRadius: 20,
    padding: 16,
    borderWidth: isDark ? 0 : 1,
    borderColor: isDark ? 'transparent' : '#E8CCB2',
  },
  bundleHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 12,
  },
  bundleIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: isDark ? '#2A201A' : '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E8CCB2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bundleTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  bundleSubtitle: {
    fontSize: 12.5,
    color: Colors.textSecondary,
    marginTop: 2,
    lineHeight: 17,
  },
  bundleItemsList: {
    gap: 8,
  },
  bundleItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.cardBackground,
    borderRadius: 16,
    padding: 10,
    borderWidth: 1.2,
    borderColor: isDark ? 'transparent' : '#E8E1D8',
  },
  bundleItemRowActive: {
    borderColor: '#9C7156',
  },
  bundleCheckbox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: '#9C7156',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  bundleCheckboxActive: {
    backgroundColor: '#9C7156',
  },
  bundleItemThumb: {
    width: 48,
    height: 48,
    borderRadius: 10,
    backgroundColor: Colors.surface,
    marginRight: 10,
  },
  bundleItemName: {
    fontSize: 13.5,
    fontWeight: '700',
    color: Colors.textPrimary,
    marginBottom: 2,
  },
  bundleItemPrice: {
    fontSize: 13,
    fontWeight: '700',
    color: '#9C7156',
  },
  bundleAddBtn: {
    marginTop: 12,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#9C7156',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 3,
  },
  bundleAddBtnText: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  shareModalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  shareModalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  sharePreviewCard: {
    backgroundColor: '#F6F4EC',
    borderRadius: 22,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E8CCB2',
    marginBottom: 16,
  },
  shareCardImageWrap: {
    width: '100%',
    height: 210,
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
    marginBottom: 12,
  },
  shareCardImage: {
    width: '100%',
    height: '100%',
  },
  shareBrandBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: 'rgba(43, 41, 40, 0.78)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  shareBrandBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  shareCardBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  shareCardCategory: {
    fontSize: 11,
    fontWeight: '700',
    color: '#9C7156',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  shareCardProductName: {
    fontSize: 16,
    fontWeight: '800',
    color: '#2B2928',
    lineHeight: 20,
    marginBottom: 4,
  },
  shareCardPrice: {
    fontSize: 17,
    fontWeight: '700',
    color: '#9C7156',
    marginBottom: 4,
  },
  shareCardQrHint: {
    fontSize: 11,
    color: '#6E665D',
  },
  shareQrBox: {
    width: 76,
    height: 76,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    padding: 6,
    borderWidth: 1,
    borderColor: '#E8E1D8',
  },
  shareQrImg: {
    width: '100%',
    height: '100%',
  },
  shareActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  copyLinkBtn: {
    flex: 1,
    height: 50,
    borderRadius: 25,
    borderWidth: 1.2,
    borderColor: '#9C7156',
    backgroundColor: isDark ? '#1E1E1E' : '#FAF8F5',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
  },
  copyLinkBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: isDark ? '#E8CCB2' : '#9C7156',
  },
  shareNowBtn: {
    flex: 1.25,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#9C7156',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
    elevation: 4,
  },
  shareNowBtnText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
