// app/cart.tsx
// Màn hình Giỏ hàng riêng biệt (Standalone Screen) - Tách khỏi Tab Bar, có nút quay lại
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  Platform,
  Modal,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../src/config/firebase';
import { isVariantEligibleForFlashSale } from '../src/services/flashSaleService';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { EmptyState } from '../src/components/EmptyState';
import { BlurButton } from '../src/components/BlurButton';
import { HeaderBackButton } from '../src/components/HeaderBackButton';
import { FadingBottomBackdrop } from '../src/components/FadingBottomBackdrop';
import { LiquidGlass, LiquidGlassContainerView } from '../src/components/LiquidGlass';
import { useThemeColor } from '../src/constants/theme';
import { useCart } from '../src/context/CartContext';
import { useSettings } from '../src/context/SettingsContext';
import { useDialog } from '../src/context/DialogContext';
import { usePageAnimation } from '../src/hooks/usePageAnimation';
import { formatCurrency } from '../src/utils/format';
import { getRecentlyViewed, RecentlyViewedItem } from '../src/utils/recentViews';
import { getBestSellingProducts } from '../src/services/productService';
import { CartItem, GiftSelectionItem, Product } from '../src/types';

export default function CartScreen() {
  const Colors = useThemeColor();
  const isDark = Colors.cardBackground !== '#FFFFFF';
  const styles = getStyles(Colors, isDark);
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const {
    cart,
    updateQuantity,
    removeFromCart,
    updateGiftSelections,
    clearCart,
    cartCount,
    subtotal,
    memberTier,
    flyToCart,
    addToCart,
    appliedCoupon,
    appliedCouponItem,
    discountAmount,
    removeCoupon,
  } = useCart();

  const { t } = useSettings();
  const dialog = useDialog();

  const [scrollY, setScrollY] = useState(0);
  const { pageStyle } = usePageAnimation({ itemCount: 10, delay: 40 });

  // Modal chọn nhiều mẫu quà tặng (vd: mua 4 tặng 2 -> chọn 2 mẫu bất kỳ)
  const [giftPickerItem, setGiftPickerItem] = useState<CartItem | null>(null);
  const [giftPickerVariants, setGiftPickerVariants] = useState<
    { key: string; type: 'color' | 'pattern' | 'combo'; typeLabel: string; name: string; imageUrl: string; stock: number }[]
  >([]);
  const [giftPickerLoading, setGiftPickerLoading] = useState(false);
  const [giftPickerSearch, setGiftPickerSearch] = useState('');
  const [giftQtyMap, setGiftQtyMap] = useState<Record<string, number>>({});

  const openGiftPickerModal = async (item: CartItem) => {
    setGiftPickerItem(item);
    setGiftPickerSearch('');
    setGiftPickerLoading(true);

    const initMap: Record<string, number> = {};
    if (Array.isArray(item.giftSelections) && item.giftSelections.length > 0) {
      item.giftSelections.forEach((s) => {
        if (s && s.key && s.qty > 0) initMap[s.key] = (initMap[s.key] || 0) + s.qty;
      });
    } else if (item.giftVariantKey) {
      initMap[item.giftVariantKey] = Math.max(1, item.quantity || 1);
    }
    setGiftQtyMap(initMap);

    try {
      const realPid = item.realProductId || item.productId || item.id;
      const snap = await getDoc(doc(db, 'products', realPid));
      if (snap.exists()) {
        const pData: any = snap.data();
        const allVars: { key: string; type: 'color' | 'pattern' | 'combo'; typeLabel: string; name: string; imageUrl: string; stock: number }[] = [];
        const pushList = (arr: any, type: 'color' | 'pattern' | 'combo', typeLabel: string) => {
          if (!Array.isArray(arr)) return;
          arr.forEach((v: any, idx: number) => {
            if (!v) return;
            const name = (typeof v === 'string' ? v : (v.name || v.color || v.pattern || v.label || `Mẫu ${idx + 1}`)).trim();
            if (!name) return;
            const key = `${type}:${name}`;
            if (!allVars.some((x) => x.key === key)) {
              allVars.push({
                key,
                type,
                typeLabel,
                name,
                imageUrl: (typeof v === 'object' && (v.imageUrl || v.thumbUrl)) ? (v.imageUrl || v.thumbUrl) : (pData.thumbUrl || pData.imageUrl || ''),
                stock: (typeof v === 'object' && v.stock !== undefined && v.stock !== null && v.stock !== '') ? Number(v.stock) : (Number(pData.stock) || 0),
              });
            }
          });
        };
        pushList(pData.colorVariants, 'color', 'Màu');
        pushList(pData.patternVariants || pData.patterns, 'pattern', 'Họa tiết');
        pushList(pData.comboVariants, 'combo', 'Combo');

        const allowed = Array.isArray(item.allowedGiftVariants) ? item.allowedGiftVariants.filter(Boolean) : [];
        const eligible =
          allowed.length > 0
            ? allVars.filter((v) => isVariantEligibleForFlashSale(allowed, { type: v.type, name: v.name }))
            : allVars;
        setGiftPickerVariants(eligible);
      } else {
        setGiftPickerVariants([]);
      }
    } catch {
      setGiftPickerVariants([]);
    } finally {
      setGiftPickerLoading(false);
    }
  };

  const giftTotalSelected = Object.values(giftQtyMap).reduce((s, n) => s + (Number(n) || 0), 0);
  const giftMaxQty = Math.max(1, giftPickerItem?.quantity || 1);

  const handleConfirmGiftPicker = () => {
    if (!giftPickerItem || giftTotalSelected !== giftMaxQty) return;
    const selections: GiftSelectionItem[] = Object.entries(giftQtyMap)
      .filter(([, q]) => Number(q) > 0)
      .map(([k, q]) => {
        const v = giftPickerVariants.find((x) => x.key === k);
        return {
          key: k,
          type: (v?.type || 'pattern') as 'color' | 'pattern' | 'combo',
          name: v?.name || k,
          imageUrl: v?.imageUrl || giftPickerItem.imageUrl || '',
          qty: Number(q),
        };
      });
    updateGiftSelections(giftPickerItem.id, selections);
    setGiftPickerItem(null);
  };

  const [suggestedProducts, setSuggestedProducts] = useState<Product[]>([]);
  const [recentProducts, setRecentProducts] = useState<RecentlyViewedItem[]>([]);

  useEffect(() => {
    let isCancelled = false;
    getBestSellingProducts(6)
      .then((items) => {
        if (!isCancelled) {
          setSuggestedProducts(items);
        }
      })
      .catch(() => {});

    getRecentlyViewed()
      .then((recents) => {
        if (!isCancelled) {
          setRecentProducts(recents);
        }
      })
      .catch(() => {});

    return () => {
      isCancelled = true;
    };
  }, []);

  const handleGoBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  const confirmClearCart = () => {
    dialog.confirm(
      t('clearCartTitle') || 'Xóa toàn bộ giỏ hàng',
      t('clearCartMsg') || 'Bạn có chắc muốn xóa tất cả sản phẩm đang có trong giỏ hàng không?',
      clearCart,
      t('clearAll') || 'Xóa ngay',
      t('cancel') || 'Hủy',
      true
    );
  };

  const handleProceedToCheckout = () => {
    if (cart.length === 0) return;
    router.push('/checkout');
  };

  if (cart.length === 0) {
    return (
      <View style={styles.safeArea}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor="transparent" translucent />
        {/* Header với nút quay lại khi giỏ hàng trống */}
        <View style={[styles.customHeader, { paddingTop: insets.top + (Platform.OS === 'android' ? 8 : 4), height: insets.top + 56 }]}>
          <HeaderBackButton onPress={handleGoBack} />
          <Text style={styles.headerTitle} numberOfLines={1} ellipsizeMode="tail">
            {t('cartHeader') || 'Giỏ hàng'}
          </Text>
          <View style={{ width: 40 }} />
        </View>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={{
            paddingTop: insets.top + 64,
            paddingBottom: Math.max(insets.bottom, 24) + 32,
          }}
        >
          <View style={styles.emptyContainer}>
            <EmptyState
              icon="bag-handle-outline"
              title={t('emptyCartTitle') || 'Giỏ hàng trống'}
              message={t('emptyCartMsg') || 'Bạn chưa có sản phẩm gốm nào trong giỏ. Hãy dạo quanh cửa hàng và chọn những sản phẩm ưng ý nhé!'}
              buttonText={t('exploreCeramics') || 'Khám phá đồ gốm ngay'}
              onButtonPress={() => router.push('/(tabs)/products')}
            />
          </View>

          {recentProducts.length > 0 && (
            <View style={[styles.crossSellSection, { paddingHorizontal: 16, marginTop: 12 }]}>
              <Text style={styles.crossSellSectionTitle}>{t('recentlyViewedCeramics')}</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.crossSellScrollContent}
              >
                {recentProducts.map((item) => (
                  <TouchableOpacity
                    key={item.id}
                    style={styles.crossSellCard}
                    onPress={() => router.push(`/product/${item.id}`)}
                    activeOpacity={0.85}
                  >
                    <Image
                      source={{ uri: item.imageUrl }}
                      style={styles.crossSellImg}
                      contentFit="cover"
                    />
                    <Text style={styles.crossSellName} numberOfLines={2} ellipsizeMode="tail">
                      {item.name}
                    </Text>
                    <View style={styles.crossSellBottomRow}>
                      <Text
                        style={styles.crossSellPrice}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.8}
                      >
                        {formatCurrency(item.salePrice || item.price)}
                      </Text>
                      <Ionicons name="arrow-forward-circle" size={24} color="#9C7156" />
                    </View>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}
        </ScrollView>
      </View>
    );
  }

  // Vị trí thanh thanh toán dính đáy: dock sát mép đáy màn hình (không có bottom bar)
  const bottomBarOffset = Math.max(insets.bottom, 14);

  return (
    <View style={styles.safeArea}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor="transparent" translucent />

      {/* Header không có vạch kẻ đáy theo chuẩn GEMINI.md, đồng bộ chiều cao insets.top + 56 */}
      <View style={[styles.customHeader, { paddingTop: insets.top + (Platform.OS === 'android' ? 8 : 4), height: insets.top + 56 }]}>
        <View style={[StyleSheet.absoluteFill, { height: insets.top + 56 + 24 }]} pointerEvents="none">
          <LinearGradient
            colors={
              Colors.cardBackground !== '#FFFFFF'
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

        {/* Nhóm tiêu đề bên trái chuẩn GEMINI.md Mục 1: Nút quay lại + Tiêu đề cạnh nhau */}
        <View style={styles.headerLeftGroup}>
          <HeaderBackButton onPress={handleGoBack} />

          <Text style={styles.headerTitle} numberOfLines={1} ellipsizeMode="tail">
            {t('cartHeader') || 'Giỏ hàng'}
          </Text>
        </View>

        {/* Nút xoá tất cả bên phải bọc LiquidGlassContainerView */}
        <LiquidGlassContainerView spacing={20} style={styles.headerRightGroup}>
          <BlurButton
            onPress={confirmClearCart}
            accessibilityLabel={t('clear') || 'Xóa tất cả'}
          >
            <Ionicons name="trash-outline" size={20} color={Colors.error || '#DC2626'} />
          </BlurButton>
        </LiquidGlassContainerView>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + 56 + 4,
            paddingBottom: bottomBarOffset + 85,
          },
        ]}
        onScroll={(e) => setScrollY(e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={16}
      >
        {/* Banner đặc quyền Freeship cho hội viên Gốm Men & Gốm Độc Bản */}
        {memberTier.freeShipping && (
          <View style={styles.freeShipNoticeCard}>
            <Ionicons name="checkmark-circle" size={20} color="#9C7156" />
            <Text style={styles.freeShipNoticeText}>
              {`${t('memberTierDiscountLabel') || 'Đặc quyền hạng'} ${memberTier.name}: ${t('freeShipQualifiedNotice') || 'Miễn phí vận chuyển toàn quốc!'}`}
            </Text>
          </View>
        )}

        {/* Danh sách các sản phẩm trong giỏ để khách kiểm tra */}
        <View style={styles.sectionCard}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardHeaderTitle} numberOfLines={1} ellipsizeMode="tail">
              {`${t('dishes') || 'Sản phẩm'} (${cartCount})`}
            </Text>
            <TouchableOpacity
              onPress={() => router.push('/(tabs)/products')}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.editActionText}>+ {t('addMoreItems') || 'Thêm sản phẩm'}</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.itemList}>
            {cart.map((item) => {
              if (item.isGift) {
                const giftQty = Math.max(1, Number(item.quantity) || 1);
                const sels =
                  Array.isArray(item.giftSelections) && item.giftSelections.length > 0
                    ? item.giftSelections.filter((s) => s && s.qty > 0)
                    : item.variant?.name
                    ? [{ key: item.giftVariantKey || '', type: item.variant.type || '', name: item.variant.name, imageUrl: item.imageUrl, qty: giftQty }]
                    : [];

                return (
                  <View
                    key={item.id}
                    style={{
                      backgroundColor: isDark ? '#1A1816' : '#FAF8F5',
                      borderRadius: 16,
                      padding: 12,
                      marginBottom: 10,
                      borderWidth: isDark ? 0 : 1,
                      borderColor: '#E8CCB2',
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                      <Image
                        source={item.imageUrl ? { uri: item.imageUrl } : require('../assets/images/tiemnhagom.png')}
                        style={{ width: 58, height: 58, borderRadius: 12, backgroundColor: isDark ? '#1E1E1E' : '#F6F4EC' }}
                        contentFit="cover"
                      />
                      <View style={{ flex: 1, marginRight: 8 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
                          <View style={{ backgroundColor: '#9C7156', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 }}>
                            <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '800' }}>
                              {(item.dealLabel || 'QUÀ TẶNG').toUpperCase()}
                            </Text>
                          </View>
                          <View style={{ backgroundColor: isDark ? '#2B2622' : '#FFFFFF', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, borderWidth: isDark ? 0 : 1, borderColor: '#E8CCB2' }}>
                            <Text style={{ color: isDark ? '#E8CCB2' : '#9C7156', fontSize: 10.5, fontWeight: '700' }}>
                              Tặng {giftQty} món
                            </Text>
                          </View>
                        </View>

                        <Text style={[styles.itemName, { fontSize: 14 }]} numberOfLines={2} ellipsizeMode="tail">
                          {item.name}
                        </Text>

                        {sels.length > 0 ? (
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                            {sels.map((s, idx) => (
                              <View
                                key={`${s.key}_${idx}`}
                                style={{
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  gap: 5,
                                  backgroundColor: isDark ? '#121212' : '#FFFFFF',
                                  borderRadius: 999,
                                  paddingVertical: 3,
                                  paddingLeft: 4,
                                  paddingRight: 8,
                                  borderWidth: isDark ? 0 : 1,
                                  borderColor: '#E8E1D8',
                                }}
                              >
                                <Image
                                  source={s.imageUrl ? { uri: s.imageUrl } : require('../assets/images/tiemnhagom.png')}
                                  style={{ width: 22, height: 22, borderRadius: 11 }}
                                  contentFit="cover"
                                />
                                <Text
                                  style={{ color: Colors.textPrimary, fontSize: 12, fontWeight: '600', maxWidth: 130 }}
                                  numberOfLines={1}
                                  ellipsizeMode="tail"
                                >
                                  {s.name}
                                </Text>
                                <View style={{ backgroundColor: '#9C7156', borderRadius: 999, paddingHorizontal: 5, paddingVertical: 1 }}>
                                  <Text style={{ color: '#FFFFFF', fontSize: 10.5, fontWeight: '800' }}>×{s.qty}</Text>
                                </View>
                              </View>
                            ))}
                          </View>
                        ) : null}

                        {item.allowGiftVariantChoice !== false ? (
                          <TouchableOpacity
                            style={{
                              marginTop: 10,
                              alignSelf: 'flex-start',
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 5,
                              backgroundColor: '#9C7156',
                              paddingHorizontal: 12,
                              paddingVertical: 6,
                              borderRadius: 999,
                            }}
                            onPress={() => openGiftPickerModal(item)}
                            activeOpacity={0.85}
                          >
                            <Ionicons name="gift-outline" size={13} color="#FFFFFF" />
                            <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>
                              {giftQty > 1 ? `Chọn ${giftQty} mẫu quà tùy ý` : 'Đổi mẫu quà'}
                            </Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>

                      <View style={{ alignItems: 'flex-end', flexShrink: 0 }}>
                        <Text style={{ color: '#9C7156', fontSize: 15, fontWeight: '800' }}>0đ</Text>
                        <Text style={{ color: Colors.textSecondary, fontSize: 11, marginTop: 2 }}>Miễn phí</Text>
                      </View>
                    </View>
                  </View>
                );
              }

              const itemTotal = item.price * item.quantity;
              const variantName = item.variant?.name || (typeof item.variant === 'string' ? item.variant : '');

              return (
                <View key={item.id} style={styles.cartItemRow}>
                  <Image
                    source={item.imageUrl ? { uri: item.imageUrl } : require('../assets/images/tiemnhagom.png')}
                    style={styles.itemImg}
                    contentFit="cover"
                  />

                  <View style={styles.itemInfo}>
                    <Text style={styles.itemName} numberOfLines={2} ellipsizeMode="tail">
                      {item.name}
                    </Text>
                    {variantName ? (
                      <Text style={styles.itemVariantText} numberOfLines={1} ellipsizeMode="tail">
                        {variantName}
                      </Text>
                    ) : null}

                    {/* Stepper (-) qty (+) */}
                    <View style={styles.stepperContainer}>
                      <TouchableOpacity
                        style={styles.stepBtn}
                        onPress={() => updateQuantity(item.id, item.quantity - 1)}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="remove" size={16} color={Colors.textPrimary} />
                      </TouchableOpacity>

                      <Text style={styles.stepQtyText}>{item.quantity}</Text>

                      <TouchableOpacity
                        style={styles.stepBtn}
                        onPress={() => updateQuantity(item.id, item.quantity + 1)}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="add" size={16} color={Colors.textPrimary} />
                      </TouchableOpacity>
                    </View>
                  </View>

                  <View style={styles.itemRightCol}>
                    <Text
                      style={styles.itemPriceText}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {formatCurrency(itemTotal)}
                    </Text>
                    <TouchableOpacity
                      style={styles.itemDeleteBtn}
                      onPress={() => removeFromCart(item.id)}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="trash-outline" size={16} color={Colors.textMuted} />
                      <Text style={styles.itemDeleteText}>{t('clear') || 'Xóa'}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </View>
        </View>

        {/* Khối gợi ý đồ gốm đi kèm ("Món xịn phải thử") */}
        {suggestedProducts.length > 0 && (
          <View style={styles.crossSellSection}>
            <Text style={styles.crossSellSectionTitle}>
              {t('mustTrySection') || 'Sản phẩm nổi bật'}
            </Text>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.crossSellScrollContent}
            >
              {suggestedProducts.map((p) => {
                const effPrice = p.salePrice || (p.sale ? Math.round(p.price * (1 - p.sale / 100)) : p.price);

                return (
                  <View key={p.id} style={styles.crossSellCard}>
                    <Image
                      source={p.imageUrl ? { uri: p.imageUrl } : require('../assets/images/tiemnhagom.png')}
                      style={styles.crossSellImg}
                      contentFit="cover"
                    />
                    <Text style={styles.crossSellName} numberOfLines={2} ellipsizeMode="tail">
                      {p.name}
                    </Text>
                    <View style={styles.crossSellBottomRow}>
                      <Text
                        style={styles.crossSellPrice}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.8}
                      >
                        {formatCurrency(effPrice)}
                      </Text>
                      <TouchableOpacity
                        style={styles.crossSellAddBtn}
                        onPress={() => {
                          addToCart(p, 1);
                          flyToCart(p.imageUrl || '');
                        }}
                        activeOpacity={0.85}
                      >
                        <Ionicons name="add" size={18} color="#FFFFFF" />
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* Khối Mã ưu đãi / Voucher (Đồng bộ với Kho quà & Web) */}
        <View style={styles.sectionCard}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderLeft}>
              <View style={[styles.headerIconCircle, { backgroundColor: isDark ? '#382522' : '#F6DDD7' }]}>
                <Ionicons name="gift" size={17} color={isDark ? '#EEA898' : '#B5482B'} />
              </View>
              <Text style={styles.cardHeaderTitle} numberOfLines={1} ellipsizeMode="tail">
                {t('cartVoucherHeader') || 'Mã giảm giá / Ưu đãi'}
              </Text>
            </View>
            {(appliedCouponItem || appliedCoupon) && (
              <TouchableOpacity onPress={removeCoupon} activeOpacity={0.7} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Text style={styles.removeVoucherText}>{t('removeVoucher') || 'Bỏ chọn'}</Text>
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity
            style={styles.voucherActionRow}
            onPress={() => router.push('/select-voucher')}
            activeOpacity={0.85}
          >
            <View style={styles.voucherActionLeft}>
              <View style={[styles.voucherIconCircle, { backgroundColor: isDark ? '#352B1E' : '#F5E4C4' }]}>
                <Ionicons name="pricetag" size={18} color={isDark ? '#F0D095' : '#96681B'} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.voucherActionTitle} numberOfLines={1} ellipsizeMode="tail">
                  {appliedCouponItem?.name || appliedCoupon || t('cartVoucherSelect') || 'Chọn hoặc nhập mã ưu đãi'}
                </Text>
                {discountAmount > 0 ? (
                  <Text style={styles.voucherActionSub} numberOfLines={1} ellipsizeMode="tail">
                    -{formatCurrency(discountAmount)} ({appliedCouponItem?.code || appliedCoupon})
                  </Text>
                ) : (
                  <Text style={styles.voucherActionHint} numberOfLines={1} ellipsizeMode="tail">
                    {t('singleUseOnlyNotice') || 'Mỗi voucher chỉ áp dụng 1 lần duy nhất'}
                  </Text>
                )}
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
          </TouchableOpacity>
        </View>

        {/* Tóm tắt tạm tính giỏ hàng */}
        <View style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>{t('subtotal') || 'Tạm tính'}</Text>
            <Text style={styles.summaryValue}>{formatCurrency(subtotal)}</Text>
          </View>

          {discountAmount > 0 && (
            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: '#9C7156' }]} numberOfLines={1} ellipsizeMode="tail">
                {t('voucherDiscountAmount') || 'Giảm giá Voucher'}{' '}
                {appliedCouponItem?.code || appliedCoupon ? `(${appliedCouponItem?.code || appliedCoupon})` : ''}
              </Text>
              <Text style={[styles.summaryValue, { color: '#9C7156', fontWeight: '700' }]}>
                -{formatCurrency(discountAmount)}
              </Text>
            </View>
          )}

          {memberTier.discount > 0 && (
            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: '#9C7156' }]} numberOfLines={1} ellipsizeMode="tail">
                {t('memberTierDiscountLabel') || 'Ưu đãi hạng'} {memberTier.name}
              </Text>
              <Text style={[styles.summaryValue, { color: '#9C7156', fontWeight: '700' }]}>
                {t('appliedAtCheckoutNotice')}
              </Text>
            </View>
          )}

          <Text style={styles.vatNoteText}>{t('vatIncludedNotice') || '(Giá đã bao gồm VAT)'}</Text>
        </View>

        {/* Tác phẩm bạn vừa ngắm (Recently Viewed) */}
        {recentProducts.length > 0 && (
          <View style={styles.crossSellSection}>
            <Text style={styles.crossSellSectionTitle}>{t('recentlyViewedCeramics')}</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.crossSellScrollContent}
            >
              {recentProducts.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  style={styles.crossSellCard}
                  onPress={() => router.push(`/product/${item.id}`)}
                  activeOpacity={0.85}
                >
                  <Image
                    source={{ uri: item.imageUrl }}
                    style={styles.crossSellImg}
                    contentFit="cover"
                  />
                  <Text style={styles.crossSellName} numberOfLines={2} ellipsizeMode="tail">
                    {item.name}
                  </Text>
                  <View style={styles.crossSellBottomRow}>
                    <Text
                      style={styles.crossSellPrice}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {formatCurrency(item.salePrice || item.price)}
                    </Text>
                    <Ionicons name="arrow-forward-circle" size={24} color="#9C7156" />
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}
      </ScrollView>

      {/* Lớp phủ mờ dần đáy màn hình bên dưới thanh thanh toán */}
      <FadingBottomBackdrop height={bottomBarOffset + 68 + 36} />

      {/* Thanh thanh toán dính đáy màn hình dạng nút nổi (Không bọc LiquidGlass) */}
      <View
        style={[styles.bottomStickyWrapper, { bottom: bottomBarOffset }]}
        pointerEvents="box-none"
      >
        <View style={styles.bottomBarContent}>
          <View style={styles.bottomSubtotalCol}>
            <Text style={styles.bottomSubtotalLabel}>{t('subtotal') || 'Tạm tính'}</Text>
            <Text
              style={styles.bottomSubtotalValue}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {formatCurrency(Math.max(0, subtotal - discountAmount))}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.proceedPillBtn}
            onPress={handleProceedToCheckout}
            activeOpacity={0.88}
          >
            <Text style={styles.proceedBtnText}>{t('proceedToCheckout') || 'Tiến hành đặt hàng'}</Text>
            <Ionicons name="arrow-forward" size={18} color="#FFFFFF" style={{ marginLeft: 6 }} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Modal chọn nhiều mẫu quà tặng trực quan (vd: mua 4 tặng 2 -> chọn 2 mẫu tùy ý) */}
      <Modal
        visible={giftPickerItem !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setGiftPickerItem(null)}
      >
        <View style={{ flex: 1, backgroundColor: Colors.background }}>
          <View
            style={{
              paddingTop: Math.max(insets.top, 14) + 6,
              paddingHorizontal: 16,
              paddingBottom: 12,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <TouchableOpacity onPress={() => setGiftPickerItem(null)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Text style={{ color: Colors.textSecondary, fontSize: 15, fontWeight: '600' }}>Đóng</Text>
            </TouchableOpacity>
            <Text style={{ color: Colors.textPrimary, fontSize: 16.5, fontWeight: '700', flex: 1, textAlign: 'center', marginHorizontal: 8 }} numberOfLines={1}>
              Chọn {giftMaxQty} mẫu quà (0đ)
            </Text>
            <TouchableOpacity onPress={() => setGiftQtyMap({})}>
              <Text style={{ color: '#9C7156', fontSize: 13.5, fontWeight: '700' }}>Chọn lại</Text>
            </TouchableOpacity>
          </View>

          <View style={{ paddingHorizontal: 16, paddingBottom: 10, gap: 10 }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: isDark ? '#1E1E1E' : '#FAF8F5',
                borderRadius: 26,
                height: 44,
                paddingHorizontal: 14,
                borderWidth: isDark ? 0 : 1,
                borderColor: '#E8E1D8',
                gap: 8,
              }}
            >
              <Ionicons name="search-outline" size={18} color={Colors.textSecondary} />
              <TextInput
                style={{ flex: 1, color: Colors.textPrimary, fontSize: 14 }}
                placeholder="Tìm nhanh mẫu quà tặng..."
                placeholderTextColor={Colors.textSecondary}
                value={giftPickerSearch}
                onChangeText={setGiftPickerSearch}
              />
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ color: Colors.textSecondary, fontSize: 12.5, flex: 1, marginRight: 8 }} numberOfLines={2}>
                {giftMaxQty > 1
                  ? `Bạn được tặng ${giftMaxQty} món 0đ — chọn mẫu giống hoặc khác nhau tùy ý.`
                  : 'Chạm vào mẫu bạn muốn nhận làm quà tặng 0đ.'}
              </Text>
              <View
                style={{
                  backgroundColor: giftTotalSelected === giftMaxQty ? '#9C7156' : isDark ? '#1E1E1E' : '#F6F4EC',
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 999,
                }}
              >
                <Text
                  style={{
                    color: giftTotalSelected === giftMaxQty ? '#FFFFFF' : Colors.textPrimary,
                    fontSize: 12,
                    fontWeight: '800',
                  }}
                >
                  {giftTotalSelected}/{giftMaxQty} món
                </Text>
              </View>
            </View>
          </View>

          {giftPickerLoading ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator size="large" color="#9C7156" />
            </View>
          ) : (
            <ScrollView
              contentContainerStyle={{
                paddingHorizontal: 14,
                paddingBottom: Math.max(insets.bottom, 20) + 96,
                flexDirection: 'row',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                rowGap: 12,
              }}
            >
              {giftPickerVariants
                .filter((v) => !giftPickerSearch.trim() || v.name.toLowerCase().includes(giftPickerSearch.trim().toLowerCase()))
                .map((v) => {
                  const cur = Number(giftQtyMap[v.key]) || 0;
                  const isOos = v.stock <= 0 && cur === 0;
                  const canInc = !isOos && giftTotalSelected < giftMaxQty && cur < Math.max(v.stock, 1);

                  return (
                    <TouchableOpacity
                      key={v.key}
                      activeOpacity={0.85}
                      disabled={isOos}
                      onPress={() => {
                        if (isOos) return;
                        if (giftMaxQty === 1) {
                          setGiftQtyMap({ [v.key]: 1 });
                        } else if (canInc) {
                          setGiftQtyMap((prev) => ({ ...prev, [v.key]: (prev[v.key] || 0) + 1 }));
                        }
                      }}
                      style={{
                        width: '48.2%',
                        backgroundColor: isDark ? Colors.cardBackground : '#FFFFFF',
                        borderRadius: 16,
                        overflow: 'hidden',
                        borderWidth: cur > 0 ? 1.5 : isDark ? 0 : 1,
                        borderColor: cur > 0 ? '#9C7156' : '#E8E1D8',
                        opacity: isOos ? 0.45 : 1,
                      }}
                    >
                      <View style={{ width: '100%', aspectRatio: 1, backgroundColor: isDark ? '#1E1E1E' : '#F6F4EC' }}>
                        <Image
                          source={v.imageUrl ? { uri: v.imageUrl } : require('../assets/images/tiemnhagom.png')}
                          style={{ width: '100%', height: '100%' }}
                          contentFit="cover"
                        />
                        {cur > 0 ? (
                          <View
                            style={{
                              position: 'absolute',
                              top: 8,
                              right: 8,
                              backgroundColor: '#9C7156',
                              borderRadius: 999,
                              paddingHorizontal: 8,
                              paddingVertical: 2,
                            }}
                          >
                            <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }}>×{cur}</Text>
                          </View>
                        ) : null}
                      </View>

                      <View style={{ padding: 10, gap: 8 }}>
                        <Text style={{ color: Colors.textPrimary, fontSize: 13, fontWeight: '700', lineHeight: 17 }} numberOfLines={2}>
                          {v.name}
                        </Text>

                        {giftMaxQty > 1 ? (
                          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                            <TouchableOpacity
                              disabled={cur <= 0}
                              onPress={() =>
                                setGiftQtyMap((prev) => {
                                  const next = { ...prev };
                                  if ((next[v.key] || 0) > 1) next[v.key] -= 1;
                                  else delete next[v.key];
                                  return next;
                                })
                              }
                              style={{
                                width: 30,
                                height: 30,
                                borderRadius: 15,
                                alignItems: 'center',
                                justifyContent: 'center',
                                backgroundColor: isDark ? '#1E1E1E' : '#F6F4EC',
                                opacity: cur > 0 ? 1 : 0.35,
                              }}
                            >
                              <Ionicons name="remove" size={16} color={Colors.textPrimary} />
                            </TouchableOpacity>
                            <Text style={{ color: Colors.textPrimary, fontSize: 14, fontWeight: '800' }}>{cur}</Text>
                            <TouchableOpacity
                              disabled={!canInc}
                              onPress={() =>
                                setGiftQtyMap((prev) => ({ ...prev, [v.key]: (prev[v.key] || 0) + 1 }))
                              }
                              style={{
                                width: 30,
                                height: 30,
                                borderRadius: 15,
                                alignItems: 'center',
                                justifyContent: 'center',
                                backgroundColor: canInc ? '#9C7156' : isDark ? '#1E1E1E' : '#EAE4DC',
                              }}
                            >
                              <Ionicons name="add" size={16} color={canInc ? '#FFFFFF' : Colors.textSecondary} />
                            </TouchableOpacity>
                          </View>
                        ) : (
                          <Text style={{ color: cur > 0 ? '#9C7156' : Colors.textSecondary, fontSize: 11.5, fontWeight: '700' }}>
                            {cur > 0 ? '✓ Đang chọn' : isOos ? 'Hết hàng' : 'Chạm để chọn'}
                          </Text>
                        )}
                      </View>
                    </TouchableOpacity>
                  );
                })}
            </ScrollView>
          )}

          <View
            style={{
              position: 'absolute',
              left: 16,
              right: 16,
              bottom: Math.max(insets.bottom, 16),
            }}
          >
            <TouchableOpacity
              disabled={giftTotalSelected !== giftMaxQty}
              onPress={handleConfirmGiftPicker}
              activeOpacity={0.85}
              style={{
                height: 52,
                borderRadius: 26,
                backgroundColor: giftTotalSelected === giftMaxQty ? '#9C7156' : isDark ? '#2B2928' : '#E4E4E7',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text
                style={{
                  color: giftTotalSelected === giftMaxQty ? '#FFFFFF' : Colors.textSecondary,
                  fontSize: 15.5,
                  fontWeight: '700',
                }}
              >
                {giftTotalSelected === giftMaxQty
                  ? `Xác nhận ${giftMaxQty} mẫu quà tặng`
                  : `Còn chọn thêm ${giftMaxQty - giftTotalSelected} món`}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const getStyles = (Colors: any, isDark: boolean) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: Colors.background,
    },
    customHeader: {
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
      borderBottomWidth: 0,
    },
    headerLeftGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      flex: 1,
      marginRight: 8,
    },
    headerRightGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    headerTitle: {
      fontSize: 18,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    scrollContent: {
      paddingHorizontal: 16,
      gap: 14,
    },
    freeShipNoticeCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: isDark ? '#1E1E1E' : '#F6F4EC',
      padding: 14,
      borderRadius: 18,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8CCB2',
    },
    freeShipNoticeText: {
      fontSize: 13,
      color: '#9C7156',
      fontWeight: '600',
      flex: 1,
      lineHeight: 18,
    },
    sectionCard: {
      backgroundColor: Colors.cardBackground,
      borderRadius: 20,
      padding: 16,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8E1D8',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0 : 0.04,
      shadowRadius: 6,
      elevation: isDark ? 0 : 2,
    },
    cardHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 12,
    },
    cardHeaderLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      flex: 1,
      marginRight: 8,
    },
    headerIconCircle: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: isDark ? '#1E1E1E' : '#FAF7F2',
      alignItems: 'center',
      justifyContent: 'center',
    },
    cardHeaderTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: Colors.textPrimary,
      flexShrink: 1,
    },
    removeVoucherText: {
      fontSize: 13,
      fontWeight: '600',
      color: Colors.error || '#DC2626',
    },
    voucherActionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: isDark ? '#1A1817' : '#FAF8F5',
      padding: 12,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: isDark ? '#262422' : '#E8E1D8',
    },
    voucherActionLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      flex: 1,
      marginRight: 8,
    },
    voucherIconCircle: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: isDark ? '#261F1A' : '#F6F0EA',
      alignItems: 'center',
      justifyContent: 'center',
    },
    voucherActionTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    voucherActionSub: {
      fontSize: 12.5,
      fontWeight: '700',
      color: '#9C7156',
      marginTop: 2,
    },
    voucherActionHint: {
      fontSize: 11.5,
      color: Colors.textMuted || '#71717A',
      marginTop: 2,
    },
    editActionText: {
      fontSize: 14,
      fontWeight: '700',
      color: '#9C7156',
    },
    itemList: {
      gap: 12,
    },
    cartItemRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? '#1E1E1E' : '#F6F4EC',
    },
    itemImg: {
      width: 72,
      height: 72,
      borderRadius: 16,
      backgroundColor: isDark ? '#1E1E1E' : '#F4EFEB',
      marginRight: 12,
    },
    itemInfo: {
      flex: 1,
      marginRight: 10,
    },
    itemName: {
      fontSize: 14,
      fontWeight: '700',
      color: Colors.textPrimary,
      lineHeight: 18,
      marginBottom: 4,
    },
    itemVariantText: {
      fontSize: 12,
      color: Colors.textMuted,
      marginBottom: 8,
    },
    stepperContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    stepBtn: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: isDark ? '#1E1E1E' : '#FAF8F5',
      borderWidth: 1,
      borderColor: isDark ? '#2E2E2E' : '#E8E1D8',
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepQtyText: {
      fontSize: 14,
      fontWeight: '700',
      color: Colors.textPrimary,
      minWidth: 20,
      textAlign: 'center',
    },
    itemRightCol: {
      alignItems: 'flex-end',
      gap: 10,
      flexShrink: 0,
    },
    itemPriceText: {
      fontSize: 15,
      fontWeight: '700',
      color: '#9C7156',
    },
    itemDeleteBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 4,
    },
    itemDeleteText: {
      fontSize: 12,
      color: Colors.textMuted,
      fontWeight: '600',
    },
    crossSellSection: {
      marginVertical: 4,
    },
    crossSellSectionTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: Colors.textPrimary,
      marginBottom: 10,
    },
    crossSellScrollContent: {
      gap: 12,
    },
    crossSellCard: {
      width: 156,
      backgroundColor: Colors.cardBackground,
      borderRadius: 20,
      padding: 10,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8E1D8',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0 : 0.04,
      shadowRadius: 6,
      elevation: isDark ? 0 : 2,
    },
    crossSellImg: {
      width: '100%',
      height: 105,
      borderRadius: 14,
      backgroundColor: isDark ? '#1E1E1E' : '#F4EFEB',
      marginBottom: 8,
    },
    crossSellName: {
      fontSize: 13,
      fontWeight: '700',
      color: Colors.textPrimary,
      lineHeight: 16,
      height: 32,
      marginBottom: 6,
    },
    crossSellBottomRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    crossSellPrice: {
      fontSize: 14,
      fontWeight: '700',
      color: '#9C7156',
      flexShrink: 1,
      marginRight: 6,
    },
    crossSellAddBtn: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: '#9C7156',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    summaryCard: {
      backgroundColor: Colors.cardBackground,
      borderRadius: 20,
      padding: 16,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8E1D8',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0 : 0.04,
      shadowRadius: 6,
      elevation: isDark ? 0 : 2,
      gap: 8,
    },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    summaryLabel: {
      fontSize: 14,
      color: Colors.textSecondary,
      flex: 1,
      marginRight: 8,
    },
    summaryValue: {
      fontSize: 15,
      fontWeight: '700',
      color: Colors.textPrimary,
      flexShrink: 0,
    },
    vatNoteText: {
      fontSize: 12,
      color: Colors.textMuted,
      textAlign: 'right',
      marginTop: 2,
    },
    bottomStickyWrapper: {
      position: 'absolute',
      left: 14,
      right: 14,
      zIndex: 50,
    },
    bottomStickyBar: {
      borderRadius: 36,
      paddingHorizontal: 18,
      paddingVertical: 10,
      overflow: 'hidden',
    },
    bottomBarContent: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 14,
    },
    bottomSubtotalCol: {
      justifyContent: 'center',
      flexShrink: 0,
    },
    bottomSubtotalLabel: {
      fontSize: 12,
      color: Colors.textSecondary,
      marginBottom: 2,
    },
    bottomSubtotalValue: {
      fontSize: 18,
      fontWeight: '700',
      color: '#9C7156',
    },
    proceedPillBtn: {
      flex: 1,
      height: 52,
      borderRadius: 26,
      backgroundColor: '#9C7156',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.16,
      shadowRadius: 8,
      elevation: 4,
    },
    proceedBtnText: {
      fontSize: 15,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    emptyContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingBottom: 40,
    },
  });
