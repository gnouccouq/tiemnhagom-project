// app/checkout.tsx
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  StatusBar,
  Platform,
  Animated,
  ActivityIndicator,
  Switch,
  Keyboard,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurButton } from '../src/components/BlurButton';
import { LiquidGlass } from '../src/components/LiquidGlass';
import { Header } from '../src/components/Header';
import { FadingHeaderBackdrop } from '../src/components/FadingHeaderBackdrop';
import { FadingBottomBackdrop } from '../src/components/FadingBottomBackdrop';
import { SymbolView } from 'expo-symbols';
import { useThemeColor } from '../src/constants/theme';
import { useCart } from '../src/context/CartContext';
import { useAuth } from '../src/context/AuthContext';
import { useSettings } from '../src/context/SettingsContext';
import { useDialog } from '../src/context/DialogContext';
import { usePageAnimation } from '../src/hooks/usePageAnimation';
import { formatCurrency } from '../src/utils/format';
import { isWithinExpress6km } from '../src/utils/shipping';
import { getBestSellingProducts } from '../src/services/productService';
import { createOrder } from '../src/services/orderService';
import { createOrderPlacedNotification } from '../src/services/orderNotificationService';
import { Product } from '../src/types';

export default function CheckoutScreen() {
  const Colors = useThemeColor();
  const isDark = Colors.cardBackground !== '#FFFFFF';
  const styles = getStyles(Colors, isDark);
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const {
    cart,
    updateQuantity,
    removeFromCart,
    clearCart,
    cartCount,
    subtotal,
    shippingFee,
    discountAmount,
    memberDiscount,
    memberTier,
    totalAmount,
    appliedCoupon,
    appliedCouponItem,
    shippingMethod,
    setShippingMethod,
    selectedAddress,
    isHCM,
    paymentMethod,
    orderNote,
    setOrderNote,
    isGiftWrap,
    packagingOption,
    setPackagingOption,
    packagingInfo,
    packagingFee,
    giftCardMessage,
    setGiftCardMessage,
    flyToCart,
    addToCart,
    removeCoupon,
  } = useCart();

  const { user, userProfile } = useAuth();
  const { t } = useSettings();
  const dialog = useDialog();

  const { pageStyle } = usePageAnimation({ itemCount: 10, delay: 40 });

  const [suggestedProducts, setSuggestedProducts] = useState<Product[]>([]);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (e) => {
      setKeyboardHeight(e.endCoordinates?.height || 0);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    let isCancelled = false;
    getBestSellingProducts(6)
      .then((items) => {
        if (!isCancelled) {
          setSuggestedProducts(items);
        }
      })
      .catch(() => { });

    return () => {
      isCancelled = true;
    };
  }, []);

  const handlePlaceOrder = async () => {
    Keyboard.dismiss();
    if (cart.length === 0) {
      dialog.alert(t('error_2') || 'Giỏ hàng rỗng', t('errEmptyCart') || 'Giỏ hàng của bạn đang trống.');
      return;
    }

    if (!selectedAddress) {
      dialog.alert(
        t('error_2') || 'Thiếu thông tin',
        t('errMissingAddress') || 'Vui lòng chọn địa chỉ giao hàng.',
        [{ text: t('confirmBtn') || 'Đồng ý', onPress: () => router.push('/select-address') }]
      );
      return;
    }

    const recipientName = (selectedAddress.fullName || userProfile?.displayName || userProfile?.name || '').trim();
    const recipientPhone = (selectedAddress.phone || userProfile?.phone || '').trim();

    if (!recipientName) {
      dialog.alert(
        t('error_2') || 'Thiếu thông tin',
        t('errMissingName') || 'Vui lòng nhập họ và tên người nhận.',
        [{ text: t('confirmBtn') || 'Đồng ý', onPress: () => router.push('/select-address') }]
      );
      return;
    }

    if (!recipientPhone || recipientPhone.length < 9) {
      dialog.alert(
        t('error_2') || 'Thiếu thông tin',
        t('errInvalidPhone') || 'Số điện thoại không hợp lệ.',
        [{ text: t('confirmBtn') || 'Đồng ý', onPress: () => router.push('/select-address') }]
      );
      return;
    }

    setIsSubmittingOrder(true);
    try {
      const fullLoc =
        selectedAddress.locationName ||
        (selectedAddress.wardName && selectedAddress.provinceName
          ? `${selectedAddress.wardName}, ${selectedAddress.provinceName}`
          : selectedAddress.provinceName || '');

      const fullStreet = selectedAddress.address || '';
      const completeAddress = fullStreet + (fullLoc ? `, ${fullLoc}` : '');

      const combinedNoteParts: string[] = [];
      if (orderNote.trim()) combinedNoteParts.push(orderNote.trim());
      if (packagingOption === 'gift_box') {
        const feeTag = packagingFee > 0 ? ` (+${formatCurrency(packagingFee)})` : ' (Miễn phí)';
        combinedNoteParts.push(
          giftCardMessage.trim()
            ? `[Gói hộp quà cao cấp + ruy băng & thiệp${feeTag}: "${giftCardMessage.trim()}"]`
            : `[Yêu cầu gói hộp quà cao cấp + ruy băng & thiệp${feeTag}]`
        );
      } else if (packagingOption === 'paper_bag') {
        const feeTag = packagingFee > 0 ? ` (+${formatCurrency(packagingFee)})` : ' (Miễn phí)';
        combinedNoteParts.push(`[Thêm túi giấy Tiệm Nhà Gốm${feeTag}]`);
      }

      const orderPayload: any = {
        userId: userProfile?.uid || (user ? user.uid : 'guest'),
        customerName: recipientName,
        shippingAddress: {
          fullName: recipientName,
          phone: recipientPhone,
          address: completeAddress,
        },
        items: cart,
        subtotal,
        shippingFee,
        discountAmount,
        membershipDiscount: memberDiscount,
        totalAmount,
        couponCode: appliedCoupon || undefined,
        shippingMethod,
        paymentMethod: paymentMethod === 'banking' ? 'banking' : 'cod',
        actualPaymentMethod: paymentMethod,
        packagingOption,
        packagingFee,
        isGiftWrap: Boolean(isGiftWrap),
        giftCardMessage: isGiftWrap && giftCardMessage.trim() ? giftCardMessage.trim() : undefined,
        note: combinedNoteParts.length > 0 ? combinedNoteParts.join(' | ') : undefined,
      };

      const res = await createOrder(orderPayload);
      if (res.success && res.orderCode) {
        // Chỉ gửi thông báo đặt hàng thành công ngay nếu là COD; đơn chuyển khoản sẽ báo sau khi SePay xác nhận tiền về
        if (paymentMethod !== 'banking' && user && user.uid && res.orderId) {
          const firstItem = cart && cart.length > 0 ? cart[0] : null;
          const firstImg = firstItem?.imageUrl || (firstItem as any)?.image || undefined;
          createOrderPlacedNotification(user.uid, res.orderId, res.orderCode, totalAmount, firstImg, true).catch(() => { });
        }

        clearCart();
        router.replace({
          pathname: '/order-success',
          params: {
            orderId: res.orderId || res.orderCode,
            orderCode: res.orderCode,
            totalAmount: String(totalAmount),
            customerName: recipientName,
            paymentMethod: paymentMethod,
          },
        });
      } else {
        dialog.alert(t('error_2') || 'Lỗi', res.error || t('errCreateOrderFailed') || 'Không thể tạo đơn hàng.');
      }
    } catch (err: any) {
      console.error('Lỗi đặt hàng:', err);
      dialog.alert(t('error_2') || 'Lỗi', err.message || t('errOrderProcess') || 'Đã xảy ra sự cố khi đặt hàng.');
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  const getPaymentMethodDisplay = () => {
    if (paymentMethod === 'banking') {
      return {
        title: t('vietQR') || 'Chuyển khoản mã QR (VietQR)',
        icon: 'qr-code' as keyof typeof Ionicons.glyphMap,
      };
    }
    return {
      title: t('cod') || 'Tiền mặt khi nhận hàng (COD)',
      icon: 'cash' as keyof typeof Ionicons.glyphMap,
    };
  };

  const paymentDisplay = getPaymentMethodDisplay();

  const getEstimatedDeliveryText = () => {
    if (shippingMethod === 'express_2h') {
      return t('estimatedTime26m') || 'Sau 2 - 4 giờ';
    }
    if (shippingMethod === 'pickup') {
      return t('estimatedTimePickup') || 'Nhận ngay trong ngày';
    }
    return isHCM
      ? t('estimatedTime1_2d') || '1 - 2 ngày làm việc'
      : t('estimatedTime3_5d') || '3 - 5 ngày làm việc';
  };

  const recipientDisplayName = selectedAddress?.fullName || userProfile?.displayName || userProfile?.name || 'Nguyễn Cường';
  const recipientPhone = selectedAddress?.phone || userProfile?.phone || '0867291612';
  const recipientAddress = selectedAddress
    ? `${selectedAddress.address}${selectedAddress.locationName
      ? `, ${selectedAddress.locationName}`
      : selectedAddress.wardName && selectedAddress.provinceName
        ? `, ${selectedAddress.wardName}, ${selectedAddress.provinceName}`
        : ''
    }`
    : '474/2 Đ. Cô Giang, Cầu Kiệu, Hồ Chí Minh, Việt Nam';

  return (
    <Animated.View style={[styles.safeArea, pageStyle]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor="transparent" translucent />

      <Header
        title={t('orderHeader') || 'Đơn hàng'}
        showBack={true}
        showCart={false}
        showSearch={false}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: 10,
            paddingBottom: (keyboardHeight > 0 ? keyboardHeight : Math.max(insets.bottom, 16)) + 100,
          },
        ]}
      >
        {/* 1. KHỐI Giao đến */}
        <View style={styles.sectionCard}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderLeft}>
              <View style={[styles.headerIconCircle, { backgroundColor: isDark ? '#33281D' : '#F4E4CE' }]}>
                <Ionicons name="bicycle" size={17} color={isDark ? '#E8CCB2' : '#7C5332'} />
              </View>
              <Text style={styles.cardHeaderTitle}>{t('deliverTo') || 'Giao đến'}</Text>
            </View>
            <TouchableOpacity
              onPress={() => router.push('/select-address')}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.editActionText}>{t('changeAddressBtn') || 'Thay đổi'}</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.recipientNameText}>{recipientDisplayName}</Text>

          <View style={styles.addressRow}>
            <Ionicons name="location-sharp" size={17} color="#9C7156" style={{ marginTop: 2 }} />
            <Text style={styles.addressBodyText} numberOfLines={2}>
              {recipientAddress}
            </Text>
          </View>

          <View style={styles.phoneRow}>
            <Ionicons name="call-outline" size={15} color={Colors.textSecondary} />
            <Text style={styles.phoneBodyText}>{recipientPhone}</Text>
          </View>

          {/* Ô nhập ghi chú dạng viên thuốc (Pill shape) */}
          <View style={styles.noteInputWrapper}>
            <Ionicons name="document-text-outline" size={16} color={Colors.textMuted} style={{ marginRight: 8 }} />
            <TextInput
              style={styles.noteInput}
              placeholder={t('deliveryNotePlaceholder') || 'Ghi chú (0/120)'}
              placeholderTextColor={Colors.textMuted}
              value={orderNote}
              onChangeText={setOrderNote}
              maxLength={120}
            />
          </View>

          {/* Dự kiến giao hàng */}
          <View style={styles.estimateSection}>
            <Text style={styles.estimateTitle}>{t('estimatedDelivery') || 'Dự kiến giao hàng'}</Text>
            <View style={styles.estimateBadge}>
              <Ionicons name="time-outline" size={16} color="#9C7156" />
              <Text style={styles.estimateTimeText}>{getEstimatedDeliveryText()}</Text>
            </View>
          </View>
        </View>

        {/* 2. KHỐI Cửa hàng (tạm thời ẩn) */}
        {false && (
          <View style={styles.sectionCard}>
            <View style={styles.cardHeaderRow}>
              <View style={styles.cardHeaderLeft}>
                <View style={[styles.headerIconCircle, { backgroundColor: isDark ? '#33281D' : '#F2E2D5' }]}>
                  <Ionicons name="storefront" size={17} color={isDark ? '#E8CCB2' : '#8A5A2B'} />
                </View>
                <Text style={styles.cardHeaderTitle}>{t('storeSection') || 'Cửa hàng'}</Text>
              </View>
              <TouchableOpacity
                onPress={() => router.push('/stores')}
                activeOpacity={0.7}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={styles.editActionText}>{t('edit') || 'Chỉnh sửa'}</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.recipientNameText}>{t('storeNameDefault') || 'Tiệm Nhà Gốm — Gia Định'}</Text>

            <View style={styles.storeAddressRow}>
              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: 6 }}>
                <Ionicons name="business-outline" size={17} color="#9C7156" style={{ marginTop: 2 }} />
                <Text style={styles.addressBodyText}>
                  {t('storeAddressDefault') || '37 Nguyễn Duy, Phường Gia Định, TP. Hồ Chí Minh'}
                </Text>
              </View>
              <View style={styles.distanceBadge}>
                <Ionicons name="navigate-outline" size={12} color="#9C7156" style={{ marginRight: 3 }} />
                <Text style={styles.distanceBadgeText}>{t('storeDistanceDefault') || '49m'}</Text>
              </View>
            </View>
          </View>
        )}

        {/* 3. KHỐI CHỌN HÌNH THỨC GIAO HÀNG (4-Hour Express, Standard, Pickup) */}
        <View style={styles.sectionCard}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderLeft}>
              <View style={[styles.headerIconCircle, { backgroundColor: isDark ? '#2D2A27' : '#EAE4DC' }]}>
                <Ionicons name="cube" size={17} color={isDark ? '#D5CBC0' : '#5E554C'} />
              </View>
              <Text style={styles.cardHeaderTitle}>{t('shippingMethod') || 'Phương thức giao hàng'}</Text>
            </View>
          </View>

          <TouchableOpacity
            style={[
              styles.shippingPillOption,
              shippingMethod === 'standard' && styles.shippingPillOptionActive,
            ]}
            onPress={() => setShippingMethod('standard')}
            activeOpacity={0.85}
          >
            <View style={styles.shippingPillLeft}>
              <View style={[styles.radioCircle, shippingMethod === 'standard' && styles.radioCircleActive]}>
                {shippingMethod === 'standard' && <View style={styles.radioDot} />}
              </View>
              <View style={[styles.shippingIconBox, { backgroundColor: isDark ? '#2D2A27' : '#EAE4DC' }]}>
                <Ionicons
                  name="cube"
                  size={17}
                  color={isDark ? '#D5CBC0' : '#5E554C'}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.shippingPillTitle}>
                  {isHCM
                    ? (t('shippingStandardHcm') || 'Giao thông thường nội thành')
                    : (t('shippingStandardNationwide') || 'Giao tiêu chuẩn toàn quốc')}
                </Text>
                <Text style={styles.shippingPillSub}>
                  {isHCM
                    ? (t('shippingStandardHcmSub') || 'Nhận hàng trong 1-2 ngày làm việc')
                    : (t('shippingStandardNationwideSub') || 'Giao tận nơi 3-5 ngày làm việc')}
                </Text>
              </View>
            </View>
            <Text style={styles.shippingPillPrice}>
              {memberTier.freeShipping
                ? t('free') || 'Miễn phí'
                : formatCurrency(isHCM ? 20000 : 40000)}
            </Text>
          </TouchableOpacity>

          {isHCM && (
            <TouchableOpacity
              style={[
                styles.shippingPillOption,
                shippingMethod === 'express_2h' && styles.shippingPillOptionActive,
              ]}
              onPress={() => setShippingMethod('express_2h')}
              activeOpacity={0.85}
            >
              <View style={styles.shippingPillLeft}>
                <View style={[styles.radioCircle, shippingMethod === 'express_2h' && styles.radioCircleActive]}>
                  {shippingMethod === 'express_2h' && <View style={styles.radioDot} />}
                </View>
                <View style={[styles.shippingIconBox, { backgroundColor: isDark ? '#352B1E' : '#F5E4C4' }]}>
                  <Ionicons
                    name="flash"
                    size={17}
                    color={isDark ? '#F0D095' : '#96681B'}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.shippingPillTitle, { color: '#9C7156' }]}>
                    {t('shippingExpress2hTitle') || 'Giao nhanh 4 Giờ (Hỏa tốc)'}
                  </Text>
                  <Text style={styles.shippingPillSub}>
                    {t('shippingExpress2hSub') || 'Áp dụng nội thành TP.HCM (Khung 10h - 19h)'}
                  </Text>
                </View>
              </View>
              <Text style={[styles.shippingPillPrice, { color: '#9C7156' }]}>
                {memberTier.freeShipping
                  ? t('free') || 'Miễn phí'
                  : formatCurrency(
                      isWithinExpress6km(`${selectedAddress?.wardName || ''} ${selectedAddress?.address || ''}`)
                        ? 30000
                        : 40000
                    )}
              </Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[
              styles.shippingPillOption,
              shippingMethod === 'pickup' && styles.shippingPillOptionActive,
            ]}
            onPress={() => setShippingMethod('pickup')}
            activeOpacity={0.85}
          >
            <View style={styles.shippingPillLeft}>
              <View style={[styles.radioCircle, shippingMethod === 'pickup' && styles.radioCircleActive]}>
                {shippingMethod === 'pickup' && <View style={styles.radioDot} />}
              </View>
              <View style={[styles.shippingIconBox, { backgroundColor: isDark ? '#33281D' : '#F2E2D5' }]}>
                <Ionicons
                  name="storefront"
                  size={17}
                  color={isDark ? '#E8CCB2' : '#8A5A2B'}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.shippingPillTitle}>{t('shippingPickupTitle') || 'Nhận tại showroom'}</Text>
                <Text style={styles.shippingPillSub}>{t('shippingPickupSub') || '37 Nguyễn Duy, P. Gia Định, TP.HCM'}</Text>
              </View>
            </View>
            <Text style={[styles.shippingPillPrice, { color: '#9C7156' }]}>0đ</Text>
          </TouchableOpacity>
        </View>

        {/* 4. KHỐI DANH SÁCH MÓN */}
        <View style={styles.sectionCard}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderLeft}>
              <View style={[styles.headerIconCircle, { backgroundColor: isDark ? '#33281D' : '#F4E4CE' }]}>
                <Ionicons name="bag-handle" size={17} color={isDark ? '#E8CCB2' : '#7C5332'} />
              </View>
              <Text style={styles.cardHeaderTitle}>{t('dishes') || 'Sản phẩm'}</Text>
            </View>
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
                    <Text style={styles.itemName} numberOfLines={2}>{item.name}</Text>
                    {variantName ? (
                      <Text style={styles.itemVariantText}>{variantName}</Text>
                    ) : null}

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
                    <Text style={styles.itemPriceText}>{formatCurrency(itemTotal)}</Text>
                    <TouchableOpacity
                      style={styles.itemEditBtn}
                      onPress={() => removeFromCart(item.id)}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.itemEditBtnText}>{t('clear') || 'Xóa'}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </View>
        </View>

        {/* 4.5. KHỐI TÙY CHỌN ĐÓNG GÓI, TÚI GIẤY & HỘP QUÀ CAO CẤP (MỐC 120K) */}
        <View style={styles.sectionCard}>
          <View style={styles.giftTitleRow}>
            <View style={[styles.headerIconCircle, { backgroundColor: isDark ? '#362722' : '#F3DFD6' }]}>
              <Ionicons name="gift" size={17} color={isDark ? '#E8B8A2' : '#A64430'} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardHeaderTitle}>{t('giftWrapTitle') || 'Đóng gói & Gói quà'}</Text>
              <Text style={styles.giftSubtitleText}>
                {packagingInfo.qualifiesFreeBox
                  ? 'Miễn phí gói hộp quà cao cấp + giấy xịn, ruy băng & thiệp.'
                  : packagingInfo.isSaleOrder
                  ? 'Đơn sale dưới 120K: Túi giấy +15K · Gói hộp quà +20K (Miễn phí từ 120K).'
                  : 'Đơn nhỏ dưới 120K: Tặng miễn phí Túi giấy · Gói hộp quà +20K.'}
              </Text>
            </View>
          </View>

          <View style={{ marginTop: 12, gap: 8 }}>
            {[
              {
                key: 'none' as const,
                label: 'Đóng gói chống sốc tiêu chuẩn',
                priceText: '0đ',
              },
              {
                key: 'paper_bag' as const,
                label: 'Thêm túi giấy Tiệm Nhà Gốm',
                priceText: packagingInfo.paperBagFee > 0 ? `+${formatCurrency(packagingInfo.paperBagFee)}` : (t('free') || 'Miễn phí'),
              },
              {
                key: 'gift_box' as const,
                label: 'Gói hộp quà cao cấp + ruy băng & thiệp',
                priceText: packagingInfo.giftBoxFee > 0 ? `+${formatCurrency(packagingInfo.giftBoxFee)}` : (t('free') || 'Miễn phí'),
              },
            ].map((opt) => {
              const active = packagingOption === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  style={[
                    styles.shippingPillOption,
                    active && styles.shippingPillOptionActive,
                  ]}
                  activeOpacity={0.85}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
                    setPackagingOption(opt.key);
                  }}
                >
                  <View style={styles.shippingPillLeft}>
                    <View style={[styles.radioCircle, active && styles.radioCircleActive]}>
                      {active && <View style={styles.radioDot} />}
                    </View>
                    <Text style={[styles.shippingPillTitle, { flex: 1 }]} numberOfLines={2}>
                      {opt.label}
                    </Text>
                  </View>
                  <Text style={[styles.shippingPillPrice, { color: active ? '#9C7156' : Colors.textPrimary }]}>
                    {opt.priceText}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {isGiftWrap && (
            <View style={styles.giftCardInputWrap}>
              <View style={styles.giftCardLabelRow}>
                <Ionicons name="create-outline" size={15} color="#9C7156" />
                <Text style={styles.giftCardLabelText}>{t('giftCardMessageLabel')}</Text>
                <Text style={styles.giftCharCount}>{giftCardMessage.length}/150</Text>
              </View>
              <TextInput
                style={styles.giftTextArea}
                placeholder={t('giftCardMessagePlaceholder')}
                placeholderTextColor={Colors.textMuted}
                value={giftCardMessage}
                onChangeText={setGiftCardMessage}
                multiline
                maxLength={150}
              />
            </View>
          )}
        </View>

        {/* 5. GỢI Ý ĐỒ GỐM ("Món xịn phải thử") */}
        {suggestedProducts.length > 0 && (
          <View style={styles.crossSellSection}>
            <View style={styles.sectionHeaderRow}>
              <View style={[styles.headerIconCircle, { backgroundColor: isDark ? '#352B1E' : '#F5E4C4' }]}>
                <Ionicons name="flame" size={16} color={isDark ? '#F0D095' : '#96681B'} />
              </View>
              <Text style={styles.crossSellSectionTitle}>
                {t('mustTrySection') || 'Sản phẩm nổi bật'}
              </Text>
            </View>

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
                    <Text style={styles.crossSellName} numberOfLines={2}>
                      {p.name}
                    </Text>
                    <View style={styles.crossSellBottomRow}>
                      <Text style={styles.crossSellPrice}>{formatCurrency(effPrice)}</Text>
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

        {/* 6. KHỐI "Ưu đãi" (Mở trang riêng select-voucher) */}
        <View style={styles.sectionCard}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderLeft}>
              <View style={[styles.headerIconCircle, { backgroundColor: isDark ? '#382522' : '#F6DDD7' }]}>
                <Ionicons name="gift" size={17} color={isDark ? '#EEA898' : '#B5482B'} />
              </View>
              <Text style={styles.cardHeaderTitle}>{t('offersSection') || 'Ưu đãi'}</Text>
            </View>
            {(appliedCouponItem || appliedCoupon) && (
              <TouchableOpacity onPress={removeCoupon} activeOpacity={0.7} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Text style={styles.editActionText}>{t('removeVoucher') || 'Bỏ chọn'}</Text>
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity
            style={styles.actionRowCard}
            onPress={() => router.push('/select-voucher')}
            activeOpacity={0.85}
          >
            <View style={styles.actionRowLeft}>
              <View style={[styles.iconCircleBadge, { backgroundColor: isDark ? '#352B1E' : '#F5E4C4' }]}>
                <Ionicons name="pricetag" size={17} color={isDark ? '#F0D095' : '#96681B'} />
              </View>
              <View>
                <Text style={styles.actionRowTitle}>
                  {appliedCouponItem?.name || appliedCoupon || t('selectOfferBtn') || 'Chọn Ưu Đãi'}
                </Text>
                {discountAmount > 0 && (
                  <Text style={styles.actionRowSub}>-{formatCurrency(discountAmount)}</Text>
                )}
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
          </TouchableOpacity>
        </View>

        {/* 7. KHỐI "Phương thức thanh toán" (Mở trang riêng select-payment) */}
        <View style={styles.sectionCard}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderLeft}>
              <View style={[styles.headerIconCircle, { backgroundColor: isDark ? '#2F2A26' : '#EDE5DC' }]}>
                <Ionicons name="card" size={17} color={isDark ? '#DCD0C4' : '#66584A'} />
              </View>
              <Text style={styles.cardHeaderTitle}>
                {t('paymentMethodSection') || 'Phương thức thanh toán'}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.actionRowCard}
            onPress={() => router.push('/select-payment')}
            activeOpacity={0.85}
          >
            <View style={styles.actionRowLeft}>
              <View style={[styles.iconCircleBadge, { backgroundColor: isDark ? '#33281D' : '#F4E4CE' }]}>
                <Ionicons name={paymentDisplay.icon} size={17} color={isDark ? '#E8CCB2' : '#7C5332'} />
              </View>
              <Text style={styles.actionRowTitle}>{paymentDisplay.title}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
          </TouchableOpacity>
        </View>

        {/* 8. KHỐI "Chi tiết thanh toán" */}
        <View style={styles.summaryCard}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderLeft}>
              <View style={[styles.headerIconCircle, { backgroundColor: isDark ? '#2D2A27' : '#EAE4DC' }]}>
                <Ionicons name="receipt" size={17} color={isDark ? '#D5CBC0' : '#5E554C'} />
              </View>
              <Text style={styles.summaryTitle}>{t('paymentDetailsSection') || 'Chi tiết thanh toán'}</Text>
            </View>
          </View>

          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>{t('subtotal') || 'Tạm tính'}</Text>
            <Text style={styles.summaryValue}>{formatCurrency(subtotal)}</Text>
          </View>

          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>{t('shippingFee') || 'Phí giao hàng'}</Text>
            <Text style={styles.summaryValue}>
              {shippingFee === 0 ? (
                <Text style={{ color: '#9C7156', fontWeight: '700' }}>0đ ({t('free') || 'Miễn phí'})</Text>
              ) : (
                formatCurrency(shippingFee)
              )}
            </Text>
          </View>

          {memberDiscount > 0 && (
            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: '#9C7156' }]}>
                {t('memberTierDiscountLabel') || 'Ưu đãi hạng'} {memberTier.name}
              </Text>
              <Text style={[styles.summaryValue, { color: '#9C7156', fontWeight: '700' }]}>
                -{formatCurrency(memberDiscount)}
              </Text>
            </View>
          )}

          {discountAmount > 0 && (
            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: '#9C7156' }]}>
                {t('voucherDiscountAmount') || 'Giảm giá ưu đãi'}
              </Text>
              <Text style={[styles.summaryValue, { color: '#9C7156', fontWeight: '700' }]}>
                -{formatCurrency(discountAmount)}
              </Text>
            </View>
          )}

          {packagingOption !== 'none' && (
            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: '#9C7156' }]}>
                {packagingOption === 'gift_box'
                  ? 'Gói hộp quà cao cấp & thiệp'
                  : 'Túi giấy Tiệm Nhà Gốm'}
              </Text>
              <Text style={[styles.summaryValue, { color: '#9C7156', fontWeight: '700' }]}>
                {packagingFee > 0 ? `+${formatCurrency(packagingFee)}` : `0đ (${t('giftWrapFreeBadge') || 'Miễn phí'})`}
              </Text>
            </View>
          )}

          <View style={styles.divider} />

          <View style={styles.summaryTotalRow}>
            <Text style={styles.totalLabel}>{t('totalPayment') || 'Tổng tiền thanh toán'}</Text>
            <Text style={styles.totalValue}>{formatCurrency(totalAmount)}</Text>
          </View>

          <Text style={styles.vatSubtext}>{t('vatIncludedNotice') || '(Giá đã bao gồm VAT)'}</Text>

          <View style={styles.pointsNoticeRow}>
            <Image
              source={require('../assets/images/icon_ceramic_point.png')}
              style={styles.pointsNoticeIcon}
              contentFit="contain"
            />
            <Text style={styles.pointsNoticeText}>
              {(t('earnPointsMessage') || 'Tích thêm {points} Điểm gốm sau khi đơn hàng giao hoàn tất thành công!').replace(
                '{points}',
                String(Math.floor(totalAmount / 10000))
              )}
            </Text>
          </View>
        </View>

        {/* Ghi chú xác nhận Điều khoản & Chính sách đặt hàng chuẩn TMĐT */}
        <Text style={styles.legalConsentNote}>
          {t('checkoutLegalPrefix') || 'Bằng việc đặt hàng, bạn đồng ý với '}
          <Text
            style={styles.legalConsentLink}
            onPress={() =>
              router.push({
                pathname: '/webview',
                params: {
                  url: 'https://tiemnhagom.vn/chinh-sach/terms-of-service.html',
                  title: t('authTermsLink') || 'Điều khoản sử dụng',
                },
              } as any)
            }
          >
            {t('authTermsLink') || 'Điều khoản sử dụng'}
          </Text>
          {', '}
          <Text
            style={styles.legalConsentLink}
            onPress={() =>
              router.push({
                pathname: '/webview',
                params: {
                  url: 'https://tiemnhagom.vn/chinh-sach/return-refund-policy.html',
                  title: t('returnPolicyLink') || 'Chính sách đổi trả',
                },
              } as any)
            }
          >
            {t('returnPolicyLink') || 'Chính sách đổi trả'}
          </Text>
          {t('authAndWord') || ' và '}
          <Text
            style={styles.legalConsentLink}
            onPress={() =>
              router.push({
                pathname: '/webview',
                params: {
                  url: 'https://tiemnhagom.vn/chinh-sach/privacy-policy.html',
                  title: t('authPrivacyLink') || 'Chính sách bảo mật',
                },
              } as any)
            }
          >
            {t('authPrivacyLink') || 'Chính sách bảo mật'}
          </Text>
          {t('authConsentSuffix') || ' của Tiệm Nhà Gốm.'}
        </Text>
      </ScrollView>

      {/* Lớp phủ mờ dần đáy màn hình bên dưới nút đặt hàng */}
      <FadingBottomBackdrop />

      {/* 9. NÚT ĐẶT HÀNG DÍNH CHÂN TRANG (Tự đẩy lên trên bàn phím khi nhập liệu) */}
      <View
        style={[
          styles.bottomStickyWrapper,
          { bottom: keyboardHeight > 0 ? keyboardHeight + 10 : Math.max(insets.bottom, 14) },
        ]}
        pointerEvents="box-none"
      >
        <TouchableOpacity
          style={[styles.checkoutPillBtn, isSubmittingOrder && { opacity: 0.75 }]}
          onPress={handlePlaceOrder}
          disabled={isSubmittingOrder}
          activeOpacity={0.88}
        >
          {isSubmittingOrder ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <ActivityIndicator size="small" color="#FFFFFF" />
              <Text style={styles.checkoutBtnText}>Đang tạo đơn hàng...</Text>
            </View>
          ) : (
            <Text
              style={styles.checkoutBtnText}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {`${t('orderNowBtn') || 'Đặt hàng ngay'} • ${cartCount} ${t('dishes') || 'Sản phẩm'} • ${formatCurrency(totalAmount)}`}
            </Text>
          )}
        </TouchableOpacity>
      </View>
    </Animated.View>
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
      paddingBottom: 10,
      backgroundColor: 'transparent',
      borderBottomWidth: 0,
    },
    headerBackBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
    },
    navHeaderTitle: {
      fontSize: 18,
      fontWeight: '700',
      color: Colors.textPrimary,
      letterSpacing: 0.3,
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
      marginBottom: 10,
    },
    cardHeaderLeft: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    headerIconCircle: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: isDark ? '#33281D' : '#F4E4CE',
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 10,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 10,
    },
    cardHeaderTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    editActionText: {
      fontSize: 14,
      fontWeight: '700',
      color: '#9C7156',
    },
    recipientNameText: {
      fontSize: 15,
      fontWeight: '700',
      color: Colors.textPrimary,
      marginBottom: 4,
    },
    addressRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 6,
      marginBottom: 4,
    },
    addressBodyText: {
      fontSize: 13,
      color: Colors.textSecondary,
      lineHeight: 18,
      flex: 1,
    },
    phoneRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 12,
    },
    phoneBodyText: {
      fontSize: 13,
      color: Colors.textSecondary,
    },
    noteInputWrapper: {
      height: 52,
      borderRadius: 26,
      backgroundColor: isDark ? '#1E1E1E' : '#FAF8F5',
      borderWidth: 1,
      borderColor: isDark ? '#2E2E2E' : '#E8E1D8',
      paddingHorizontal: 16,
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 14,
    },
    noteInput: {
      fontSize: 14,
      color: Colors.textPrimary,
      flex: 1,
    },
    estimateSection: {
      paddingTop: 8,
      borderTopWidth: 1,
      borderTopColor: isDark ? '#242424' : '#F0ECE6',
    },
    estimateTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: Colors.textPrimary,
      marginBottom: 6,
    },
    estimateBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    estimateTimeText: {
      fontSize: 13,
      color: Colors.textSecondary,
      fontWeight: '600',
    },
    storeAddressRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    distanceBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: isDark ? '#1E1E1E' : '#F6F4EC',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: '#E8CCB2',
    },
    distanceBadgeText: {
      fontSize: 12,
      fontWeight: '700',
      color: '#9C7156',
    },
    sectionSubtitle: {
      fontSize: 15,
      fontWeight: '700',
      color: Colors.textPrimary,
      marginBottom: 12,
    },
    shippingPillOption: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: isDark ? '#121212' : '#FFFFFF',
      borderRadius: 16,
      padding: 12,
      marginBottom: 8,
      borderWidth: 1.2,
      borderColor: isDark ? '#242424' : '#E8E1D8',
    },
    shippingPillOptionActive: {
      borderColor: '#9C7156',
      backgroundColor: isDark ? '#1A1817' : '#FFFCFA',
    },
    shippingPillLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      flex: 1,
      marginRight: 8,
    },
    shippingIconBox: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: isDark ? '#2D2A27' : '#EAE4DC',
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 8,
    },
    shippingIconBoxActive: {
      backgroundColor: isDark ? '#2A201A' : '#FAF2EA',
      borderColor: '#9C7156',
    },
    shippingPillTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: Colors.textPrimary,
      marginBottom: 2,
    },
    shippingPillSub: {
      fontSize: 11,
      color: Colors.textMuted,
    },
    shippingPillPrice: {
      fontSize: 14,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    radioCircle: {
      width: 18,
      height: 18,
      borderRadius: 9,
      borderWidth: 1.8,
      borderColor: isDark ? '#4A4A4A' : '#C7BFB5',
      alignItems: 'center',
      justifyContent: 'center',
    },
    radioCircleActive: {
      borderColor: '#9C7156',
    },
    radioDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: '#9C7156',
    },
    itemList: {
      gap: 12,
    },
    cartItemRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? '#1E1E1E' : '#F6F4EC',
    },
    itemImg: {
      width: 68,
      height: 68,
      borderRadius: 14,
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
      marginBottom: 3,
    },
    itemVariantText: {
      fontSize: 12,
      color: Colors.textMuted,
      marginBottom: 6,
    },
    stepperContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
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
      gap: 8,
    },
    itemPriceText: {
      fontSize: 15,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    itemEditBtn: {
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: isDark ? '#333333' : '#E8E1D8',
    },
    itemEditBtnText: {
      fontSize: 12,
      fontWeight: '600',
      color: Colors.textSecondary,
    },
    giftHeaderTouch: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    giftLeftCol: {
      flex: 1,
      marginRight: 6,
    },
    giftTitleRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
    },
    giftFreeBadge: {
      backgroundColor: isDark ? '#2A201A' : '#F6F4EC',
      borderWidth: 1,
      borderColor: '#9C7156',
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 10,
    },
    giftFreeBadgeText: {
      fontSize: 11,
      fontWeight: '700',
      color: '#9C7156',
    },
    giftSubtitleText: {
      fontSize: 12.5,
      color: Colors.textSecondary,
      lineHeight: 17,
      marginTop: 4,
    },
    giftCardInputWrap: {
      marginTop: 14,
      paddingTop: 12,
      borderTopWidth: 1,
      borderTopColor: isDark ? '#242424' : '#F0ECE6',
    },
    giftCardLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginBottom: 8,
    },
    giftCardLabelText: {
      fontSize: 13.5,
      fontWeight: '700',
      color: Colors.textPrimary,
      flex: 1,
    },
    giftCharCount: {
      fontSize: 11.5,
      color: Colors.textMuted,
      fontWeight: '600',
    },
    giftTextArea: {
      minHeight: 84,
      borderRadius: 20,
      backgroundColor: isDark ? '#1E1E1E' : '#FAF8F5',
      borderWidth: 1,
      borderColor: isDark ? '#2E2E2E' : '#E8E1D8',
      paddingHorizontal: 16,
      paddingVertical: 12,
      fontSize: 14,
      color: Colors.textPrimary,
      textAlignVertical: 'top',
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
      fontSize: 13,
      fontWeight: '700',
      color: '#9C7156',
    },
    crossSellAddBtn: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: '#9C7156',
      alignItems: 'center',
      justifyContent: 'center',
    },
    actionRowCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 6,
    },
    actionRowLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    iconCircleBadge: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: isDark ? '#33281D' : '#F4E4CE',
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 4,
    },
    actionRowTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    actionRowSub: {
      fontSize: 12,
      color: '#9C7156',
      fontWeight: '700',
      marginTop: 2,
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
      gap: 10,
    },
    summaryTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    summaryLabel: {
      fontSize: 14,
      color: Colors.textSecondary,
    },
    summaryValue: {
      fontSize: 14,
      fontWeight: '600',
      color: Colors.textPrimary,
    },
    divider: {
      height: 1,
      backgroundColor: isDark ? '#242424' : '#F0ECE6',
      marginVertical: 4,
    },
    summaryTotalRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingTop: 2,
    },
    totalLabel: {
      fontSize: 16,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    totalValue: {
      fontSize: 20,
      fontWeight: '800',
      color: Colors.textPrimary,
    },
    vatSubtext: {
      fontSize: 12,
      color: Colors.textMuted,
      textAlign: 'right',
      marginTop: -4,
    },
    pointsNoticeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: isDark ? '#1E1E1E' : '#F6F4EC',
      padding: 10,
      borderRadius: 14,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8CCB2',
      marginTop: 4,
    },
    pointsNoticeIcon: {
      width: 18,
      height: 18,
      marginRight: 4,
    },
    pointsNoticeText: {
      fontSize: 12,
      color: '#9C7156',
      fontWeight: '600',
      flex: 1,
    },
    bottomStickyWrapper: {
      position: 'absolute',
      left: 16,
      right: 16,
      zIndex: 50,
    },
    bottomStickyBar: {
      borderRadius: 36,
      paddingHorizontal: 10,
      paddingVertical: 8,
      overflow: 'hidden',
    },
    checkoutPillBtn: {
      height: 52,
      borderRadius: 26,
      paddingHorizontal: 14,
      backgroundColor: '#9C7156',
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#9C7156',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.35,
      shadowRadius: 10,
      elevation: 5,
    },
    checkoutBtnText: {
      fontSize: 16,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    legalConsentNote: {
      fontSize: 12,
      lineHeight: 18,
      color: Colors.textSecondary,
      textAlign: 'center',
      paddingHorizontal: 14,
      marginTop: 4,
      marginBottom: 8,
    },
    legalConsentLink: {
      color: isDark ? '#E8CCB2' : '#9C7156',
      fontWeight: '600',
      textDecorationLine: 'underline',
    },
  });
