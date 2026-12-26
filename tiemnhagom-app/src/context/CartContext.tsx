import React, { createContext, useContext, useEffect, useState, useRef, useMemo, useCallback } from 'react';
import { Dimensions } from 'react-native';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc, getDoc, setDoc, onSnapshot } from 'firebase/firestore';
import { db } from '../config/firebase';
import { CartItem, GiftSelectionItem, Product, ProductVariant, UserAddress } from '../types';
import { CouponItem } from '../services/couponService';
import { useAuth } from './AuthContext';
import { FlyingCartOverlay, FlyingItemData } from '../components/FlyingCartOverlay';
import {
  isHCMProvince,
  getMemberTier,
  calculateMembershipDiscount,
  calculateAppShippingFee,
  calculatePackagingInfo,
  PackagingOption,
  PackagingInfo,
  MemberTierInfo,
} from '../utils/shipping';
import { syncUserLoyaltyAndVouchers } from '../services/loyaltyService';
import { checkOutOfStock } from '../utils/format';
import {
  fetchFlashSaleSettings,
  getCachedFlashSaleSettings,
  getFlashSaleStatus,
  getProductFlashSaleInfo,
  isVariantEligibleForFlashSale,
} from '../services/flashSaleService';

export type PaymentMethodType = 'cod' | 'banking';

interface CartContextType {
  cart: CartItem[];
  addToCart: (product: Product, quantity?: number, variant?: ProductVariant) => void;
  removeFromCart: (itemId: string) => void;
  updateQuantity: (itemId: string, quantity: number) => void;
  updateGiftSelections: (giftItemId: string, selections: GiftSelectionItem[]) => void;
  clearCart: () => void;
  cartCount: number;
  subtotal: number;
  shippingFee: number;
  discountAmount: number;
  memberDiscount: number;
  memberTier: MemberTierInfo;
  totalAmount: number;
  appliedCoupon: string | null;
  appliedCouponItem: CouponItem | null;
  applyCoupon: (code: string) => boolean;
  applyCouponItem: (coupon: CouponItem | null) => void;
  removeCoupon: () => void;
  shippingMethod: 'standard' | 'express_2h' | 'pickup';
  setShippingMethod: (method: 'standard' | 'express_2h' | 'pickup') => void;
  selectedAddress: UserAddress | null;
  setSelectedAddress: (addr: UserAddress | null) => void;
  isHCM: boolean;
  paymentMethod: PaymentMethodType;
  setPaymentMethod: (method: PaymentMethodType) => void;
  orderNote: string;
  setOrderNote: (note: string) => void;
  isGiftWrap: boolean;
  setIsGiftWrap: (val: boolean) => void;
  packagingOption: PackagingOption;
  setPackagingOption: (opt: PackagingOption) => void;
  packagingInfo: PackagingInfo;
  packagingFee: number;
  giftCardMessage: string;
  setGiftCardMessage: (msg: string) => void;
  cartBounceKey: number;
  triggerCartBounce: () => void;
  flyToCart: (imageUri: string, startX?: number, startY?: number, targetX?: number, targetY?: number) => void;
}

const STORAGE_KEY_GUEST = '@tiemnhagom_cart_guest';
const getCartStorageKey = (uid: string) => `@tiemnhagom_cart_${uid}`;
const CartContext = createContext<CartContextType>({} as CartContextType);

const extractAllProductVariants = (prod: any) => {
  if (!prod) return [] as { key: string; type: 'color' | 'pattern' | 'combo'; name: string; imageUrl: string; stock: number }[];
  const list: { key: string; type: 'color' | 'pattern' | 'combo'; name: string; imageUrl: string; stock: number }[] = [];
  const pushList = (arr: any, type: 'color' | 'pattern' | 'combo') => {
    if (!Array.isArray(arr)) return;
    arr.forEach((v: any, idx: number) => {
      if (!v) return;
      const name = (typeof v === 'string' ? v : (v.name || v.color || v.pattern || v.label || `Mẫu ${idx + 1}`)).trim();
      if (!name) return;
      const key = `${type}:${name}`;
      if (!list.some((x) => x.key === key)) {
        list.push({
          key,
          type,
          name,
          imageUrl: (typeof v === 'object' && (v.imageUrl || v.thumbUrl)) ? (v.imageUrl || v.thumbUrl) : (prod.thumbUrl || prod.imageUrl || ''),
          stock: (typeof v === 'object' && v.stock !== undefined && v.stock !== null && v.stock !== '') ? Number(v.stock) : (Number(prod.stock) || 0),
        });
      }
    });
  };
  pushList(prod.colorVariants, 'color');
  pushList(prod.patternVariants || prod.patterns, 'pattern');
  pushList(prod.comboVariants, 'combo');
  return list;
};

// Hàm chuẩn hóa dữ liệu giỏ hàng để lưu Firestore tương thích 100% với Web (không chứa trường undefined)
const sanitizeCartForFirestore = (items: CartItem[]) => {
  return items.map((item) => {
    const base: any = {
      id: item.id,
      productId: item.productId || item.id,
      name: item.name || 'Sản phẩm gốm',
      price: item.isGift ? 0 : (Number(item.price) || 0),
      originalPrice: Number(item.originalPrice ?? item.price) || 0,
      quantity: Math.max(1, Number(item.quantity) || 1),
      imageUrl: item.imageUrl || '',
      image: item.imageUrl || '', // Web sử dụng field image
      variant: item.variant?.name || (typeof item.variant === 'string' ? item.variant : ''), // Web hiển thị variant dạng chuỗi
      variantObj: item.variant
        ? {
          type: item.variant.type || '',
          name: item.variant.name || '',
          imageUrl: item.variant.imageUrl || '',
        }
        : null,
      maxStock: Number(item.maxStock) || 99,
      isGift: Boolean(item.isGift),
    };
    if (item.isGift) {
      base.realProductId = item.realProductId || item.productId || '';
      base.parentProductId = item.parentProductId || '';
      base.dealType = item.dealType || '';
      base.dealLabel = item.dealLabel || 'Quà tặng';
      base.buyQty = Number(item.buyQty) || 1;
      base.getQty = Number(item.getQty) || 1;
      base.giftVariantKey = item.giftVariantKey || '';
      base.allowedGiftVariants = Array.isArray(item.allowedGiftVariants) ? item.allowedGiftVariants : [];
      base.allowGiftVariantChoice = item.allowGiftVariantChoice !== false;
      base.giftSelections = Array.isArray(item.giftSelections)
        ? item.giftSelections.map((s) => ({
            key: s.key || '',
            type: s.type || '',
            name: s.name || '',
            imageUrl: s.imageUrl || '',
            qty: Number(s.qty) || 1,
          }))
        : [];
    }
    return base;
  });
};

// Hàm phân tích dữ liệu giỏ hàng từ Firestore (từ Web hoặc App khác) về chuẩn CartItem của App
const parseCartFromFirestore = (rawItems: any[]): CartItem[] => {
  if (!Array.isArray(rawItems)) return [];
  return rawItems.map((item) => {
    let variantObj: any = undefined;
    if (item.variantObj && typeof item.variantObj === 'object') {
      variantObj = {
        type: item.variantObj.type || 'pattern',
        name: item.variantObj.name || '',
        imageUrl: item.variantObj.imageUrl || '',
      };
    } else if (item.variant && typeof item.variant === 'string') {
      variantObj = {
        type: item.color ? 'color' : item.comboVariant ? 'combo' : 'pattern',
        name: item.variant,
        imageUrl: item.imageUrl || item.image || '',
      };
    } else if (item.variant && typeof item.variant === 'object') {
      variantObj = item.variant;
    }

    const isGift = Boolean(item.isGift);
    return {
      id: String(item.id || item.productId || `item_${Date.now()}`),
      productId: String(isGift ? (item.realProductId || item.productId || item.id || '') : (item.productId || item.id || '')),
      name: String(item.name || 'Sản phẩm gốm'),
      price: isGift ? 0 : (Number(item.price) || 0),
      originalPrice: Number(item.originalPrice || item.price) || 0,
      quantity: Math.max(1, Number(item.quantity) || 1),
      imageUrl: item.imageUrl || item.image || '',
      variant: variantObj,
      maxStock: Number(item.maxStock) || 99,
      ...(isGift
        ? {
            isGift: true,
            realProductId: String(item.realProductId || item.productId || ''),
            parentProductId: String(item.parentProductId || ''),
            dealType: item.dealType || '',
            dealLabel: item.dealLabel || 'Quà tặng',
            buyQty: Number(item.buyQty) || 1,
            getQty: Number(item.getQty) || 1,
            giftVariantKey: item.giftVariantKey || '',
            allowedGiftVariants: Array.isArray(item.allowedGiftVariants) ? item.allowedGiftVariants : [],
            allowGiftVariantChoice: item.allowGiftVariantChoice !== false,
            giftSelections: Array.isArray(item.giftSelections) ? item.giftSelections : [],
          }
        : {}),
    };
  });
};

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, userProfile } = useAuth();
  const currentUid = user?.uid || null;

  const [cart, setCart] = useState<CartItem[]>([]);
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);
  const [appliedCouponItem, setAppliedCouponItem] = useState<CouponItem | null>(null);
  const [shippingMethod, setShippingMethod] = useState<'standard' | 'express_2h' | 'pickup'>('standard');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodType>('cod');
  const [orderNote, setOrderNote] = useState<string>('');
  const [packagingOption, setPackagingOptionState] = useState<PackagingOption>('none');
  const isGiftWrap = packagingOption === 'gift_box';
  const setIsGiftWrap = useCallback((val: boolean) => {
    setPackagingOptionState(val ? 'gift_box' : 'none');
  }, []);
  const setPackagingOption = useCallback((opt: PackagingOption) => {
    setPackagingOptionState(opt);
  }, []);
  const [giftCardMessage, setGiftCardMessage] = useState<string>('');
  const [selectedAddress, setSelectedAddress] = useState<UserAddress | null>(null);

  const [cartBounceKey, setCartBounceKey] = useState<number>(0);
  const [flyingItems, setFlyingItems] = useState<FlyingItemData[]>([]);
  const isSyncingRef = useRef(false);
  const lastLocalWriteAtRef = useRef<number>(0);
  const pendingWritesRef = useRef<number>(0);
  const lastAddTapRef = useRef<Record<string, number>>({});
  const prevUidRef = useRef<string | null>(currentUid);

  // Xóa sạch địa chỉ giao hàng, mã giảm giá & ghi chú trong bộ nhớ khi đăng xuất hoặc đổi tài khoản
  useEffect(() => {
    if (prevUidRef.current !== currentUid) {
      prevUidRef.current = currentUid;
      setSelectedAddress(null);
      setAppliedCoupon(null);
      setAppliedCouponItem(null);
      setOrderNote('');
      setGiftCardMessage('');
      setPackagingOptionState('none');
    }
  }, [currentUid]);

  // Tự động khởi tạo địa chỉ mặc định từ hồ sơ người dùng nếu chưa chọn
  useEffect(() => {
    if (!currentUid || !userProfile) return;
    if (selectedAddress) return;

    if (userProfile?.addresses && userProfile.addresses.length > 0) {
      const defaultAddr = userProfile.addresses.find((a) => a.isDefault) || userProfile.addresses[0];
      setSelectedAddress(defaultAddr);
    } else if (userProfile?.address || userProfile?.streetAddress) {
      setSelectedAddress({
        fullName: userProfile.fullName || userProfile.displayName || '',
        phone: userProfile.phone || '',
        address: userProfile.address || userProfile.streetAddress || '',
        locationName: userProfile.locationName,
        provinceName: userProfile.locationName,
        isDefault: true,
      });
    }
  }, [currentUid, userProfile, selectedAddress]);

  // Kiểm tra địa chỉ đã chọn có thuộc TP. Hồ Chí Minh hay không
  const isHCM = useMemo(() => {
    if (!selectedAddress) return true; // Mặc định trong TP.HCM nếu chưa chọn
    return (
      isHCMProvince(selectedAddress.provinceName) ||
      isHCMProvince(selectedAddress.locationName) ||
      isHCMProvince(selectedAddress.address)
    );
  }, [selectedAddress]);

  // Nếu chuyển sang địa chỉ ngoại tỉnh nhưng đang chọn Hỏa tốc 4 giờ, tự động quay về Giao tiêu chuẩn
  useEffect(() => {
    if (!isHCM && shippingMethod === 'express_2h') {
      setShippingMethod('standard');
    }
  }, [isHCM, shippingMethod]);

  const [loyaltySpent, setLoyaltySpent] = useState<number>(() => {
    return Number(userProfile?.totalSpent || (userProfile as any)?.spentTotal || 0);
  });

  // Tự động đồng bộ chi tiêu thực tế từ các đơn hàng và thăng hạng thành viên
  useEffect(() => {
    let isCancelled = false;
    if (currentUid) {
      syncUserLoyaltyAndVouchers(userProfile?.uid || currentUid, userProfile)
        .then((res) => {
          if (!isCancelled) {
            setLoyaltySpent(res.totalSpent);
          }
        })
        .catch(() => { });
    } else {
      setLoyaltySpent(0);
    }
    return () => {
      isCancelled = true;
    };
  }, [currentUid, userProfile]);

  // Lấy thông tin hạng thành viên từ chi tiêu thực tế (Đồng bộ với Web)
  const memberTier = useMemo(() => {
    const profileSpent = Number(userProfile?.totalSpent || (userProfile as any)?.spentTotal || 0);
    const effectiveSpent = Math.max(loyaltySpent, profileSpent);
    return getMemberTier(effectiveSpent, (userProfile as any)?.manualTierOverride);
  }, [loyaltySpent, userProfile]);

  const triggerCartBounce = () => {
    setCartBounceKey((k) => k + 1);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
  };

  const flyToCart = (
    imageUri: string,
    startX?: number,
    startY?: number,
    targetX?: number,
    targetY?: number
  ) => {
    if (!imageUri) {
      triggerCartBounce();
      return;
    }
    const { width: winWidth, height: winHeight } = Dimensions.get('window');
    const newItem: FlyingItemData = {
      id: `fly_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      imageUri,
      startX: typeof startX === 'number' && !isNaN(startX) ? startX : winWidth / 2,
      startY: typeof startY === 'number' && !isNaN(startY) ? startY : winHeight * 0.45,
      targetX,
      targetY,
    };
    setFlyingItems((prev) => [...prev, newItem]);
  };

  const handleFlyingItemFinish = (id: string) => {
    setFlyingItems((prev) => prev.filter((item) => item.id !== id));
    triggerCartBounce();
  };

  // 1. Phục hồi và đồng bộ giỏ hàng khi người dùng thay đổi (Đăng nhập / Đăng xuất / Khởi động)
  useEffect(() => {
    let unsubscribeFirestore: (() => void) | undefined;
    let isCancelled = false;

    const initCart = async () => {
      if (currentUid) {
        // --- NGƯỜI DÙNG ĐÃ ĐĂNG NHẬP ---
        const cacheKey = getCartStorageKey(currentUid);
        try {
          // A. Đọc nhanh từ cache AsyncStorage để render ngay tức thì
          const cached = await AsyncStorage.getItem(cacheKey);
          if (cached && !isCancelled) {
            setCart(JSON.parse(cached));
          }

          // B. Kiểm tra xem có giỏ hàng khách lưu tạm trước khi login không
          let guestCart: CartItem[] = [];
          const guestCached = await AsyncStorage.getItem(STORAGE_KEY_GUEST);
          if (guestCached) {
            try {
              guestCart = JSON.parse(guestCached) || [];
            } catch { }
          }

          // C. Lắng nghe Realtime từ Firestore collection `carts/{uid}` (Đồng bộ trực tiếp 2 chiều với Web)
          const cartRef = doc(db, 'carts', currentUid);
          let hasMergedGuest = false;
          unsubscribeFirestore = onSnapshot(cartRef, async (snap) => {
            if (isCancelled) return;
            // Bỏ qua echo từ chính lượt ghi cục bộ hoặc khi client đang gửi setDoc (tránh ghi đè state cũ trên Android long-polling)
            if (snap.metadata.hasPendingWrites || pendingWritesRef.current > 0) return;

            const rawData = snap.exists() ? snap.data() : null;
            const serverUpdatedMs = Number(rawData?.updatedAtMs || (rawData?.updatedAt ? new Date(rawData.updatedAt).getTime() : 0) || 0);
            if (
              lastLocalWriteAtRef.current > 0 &&
              Date.now() - lastLocalWriteAtRef.current < 4000 &&
              serverUpdatedMs <= lastLocalWriteAtRef.current
            ) {
              return;
            }

            let firestoreItems: CartItem[] = [];
            if (snap.exists()) {
              firestoreItems = parseCartFromFirestore(rawData?.items || []);
            }

            // Nếu có giỏ hàng khách trước khi login, gộp ĐÚNG 1 LẦN duy nhất vào giỏ hàng tài khoản
            if (!hasMergedGuest && guestCart.length > 0) {
              hasMergedGuest = true;
              const itemsToMerge = [...guestCart];
              guestCart = [];
              const merged = [...firestoreItems];
              itemsToMerge.forEach((gItem) => {
                const exIdx = merged.findIndex((m) => m.id === gItem.id);
                if (exIdx > -1) {
                  merged[exIdx] = {
                    ...merged[exIdx],
                    quantity: Math.min(merged[exIdx].quantity + gItem.quantity, merged[exIdx].maxStock || 99),
                  };
                } else {
                  merged.push(gItem);
                }
              });
              await AsyncStorage.removeItem(STORAGE_KEY_GUEST).catch(() => { });
              const writeTime = Date.now();
              lastLocalWriteAtRef.current = writeTime;
              pendingWritesRef.current += 1;
              isSyncingRef.current = true;
              try {
                await setDoc(
                  cartRef,
                  { items: sanitizeCartForFirestore(merged), updatedAt: new Date(writeTime).toISOString(), updatedAtMs: writeTime },
                  { merge: true }
                );
              } catch { }
              finally {
                pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
                isSyncingRef.current = false;
              }
              firestoreItems = merged;
            }

            cartItemsRef.current = firestoreItems;
            setCart(firestoreItems);
            await AsyncStorage.setItem(cacheKey, JSON.stringify(firestoreItems)).catch(() => { });
          });
        } catch (e) {
          console.warn('Lỗi đọc giỏ hàng Firestore:', e);
        }
      } else {
        // --- KHÁCH CHƯA ĐĂNG NHẬP ---
        try {
          const guestCached = await AsyncStorage.getItem(STORAGE_KEY_GUEST);
          if (!isCancelled) {
            setCart(guestCached ? JSON.parse(guestCached) : []);
          }
        } catch (e) {
          console.warn('Lỗi đọc giỏ hàng khách:', e);
          if (!isCancelled) setCart([]);
        }
      }
      setAppliedCoupon(null);
      setAppliedCouponItem(null);
    };

    initCart();

    return () => {
      isCancelled = true;
      if (unsubscribeFirestore) {
        unsubscribeFirestore();
      }
    };
  }, [currentUid]);

  // Tham chiếu đồng bộ tức thì giỏ hàng mới nhất để các lệnh addToCart liên tiếp (như Phối bộ gốm) không bị ghi đè state cũ
  const cartItemsRef = useRef<CartItem[]>([]);
  cartItemsRef.current = cart;

  // Hàm trung gian cập nhật State, lưu AsyncStorage và đẩy Realtime lên Firestore
  const saveCartState = async (nextCart: CartItem[]) => {
    const writeTime = Date.now();
    lastLocalWriteAtRef.current = writeTime;
    cartItemsRef.current = nextCart;
    setCart(nextCart);
    try {
      if (currentUid) {
        const cacheKey = getCartStorageKey(currentUid);
        await AsyncStorage.setItem(cacheKey, JSON.stringify(nextCart));

        const cartRef = doc(db, 'carts', currentUid);
        pendingWritesRef.current += 1;
        try {
          await setDoc(
            cartRef,
            {
              items: sanitizeCartForFirestore(nextCart),
              updatedAt: new Date(writeTime).toISOString(),
              updatedAtMs: writeTime,
            },
            { merge: true }
          );
        } finally {
          pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
        }
      } else {
        await AsyncStorage.setItem(STORAGE_KEY_GUEST, JSON.stringify(nextCart));
      }
    } catch (err) {
      console.warn('Lỗi đồng bộ giỏ hàng lên Firestore:', err);
    }
  };

  const addToCart = (product: Product, quantity = 1, variant?: ProductVariant) => {
    // Chặn hoàn toàn nếu sản phẩm hoặc biến thể đã hết hàng
    if (checkOutOfStock(product, variant)) {
      console.warn('Sản phẩm hoặc phân loại đã hết hàng, không thể thêm vào giỏ');
      return;
    }

    const effectiveStock = (variant?.stock !== undefined && variant?.stock !== null)
      ? Number(variant.stock)
      : (product.stock !== undefined && product.stock !== null ? Number(product.stock) : 99);

    if (effectiveStock <= 0) {
      console.warn('Số lượng tồn kho bằng 0, không thể thêm vào giỏ');
      return;
    }

    const variantKey = variant ? `_${variant.type || 'var'}_${variant.name}` : '';
    const itemId = `${product.id}${variantKey}`;

    // Chống double-tap ngoài ý muốn cùng 1 sản phẩm trong 400ms (thường gặp trên máy Android cấu hình thấp)
    const nowTap = Date.now();
    if (lastAddTapRef.current[itemId] && nowTap - lastAddTapRef.current[itemId] < 400) {
      return;
    }
    lastAddTapRef.current[itemId] = nowTap;

    const basePrice = (variant?.price && variant.price > 0) ? variant.price : product.price;
    const cachedFs = getCachedFlashSaleSettings();
    const fsInfo = cachedFs
      ? getProductFlashSaleInfo(
          product,
          cachedFs,
          getFlashSaleStatus(cachedFs),
          variant ? { type: variant.type, name: variant.name } : null
        )
      : undefined;
    const flashSalePrice =
      Number((product as any)._flashSalePrice) > 0
        ? Number((product as any)._flashSalePrice)
        : fsInfo && fsInfo.isRunning && !fsInfo.isSoldOut && fsInfo.salePrice > 0
        ? fsInfo.salePrice
        : 0;

    let effectivePrice = basePrice;
    if (flashSalePrice > 0) {
      effectivePrice = flashSalePrice;
    } else if (variant?.salePrice && variant.salePrice > 0) {
      effectivePrice = variant.salePrice;
    } else if (variant?.sale !== undefined && variant.sale !== null && variant.sale > 0) {
      effectivePrice = Math.round(basePrice * (1 - variant.sale / 100));
    } else if (variant?.price && variant.price > 0) {
      effectivePrice = variant.price;
    } else if (product.salePrice && product.salePrice > 0) {
      effectivePrice = product.salePrice;
    } else if (product.sale && product.sale > 0) {
      effectivePrice = Math.round(product.price * (1 - product.sale / 100));
    } else {
      effectivePrice = product.price;
    }

    const currentCart = cartItemsRef.current;
    const existingIndex = currentCart.findIndex((item) => item.id === itemId);
    let nextCart: CartItem[];

    if (existingIndex > -1) {
      nextCart = [...currentCart];
      const maxAllowed = nextCart[existingIndex].maxStock > 0 ? nextCart[existingIndex].maxStock : effectiveStock;
      const newQty = Math.min(
        nextCart[existingIndex].quantity + quantity,
        maxAllowed || 99
      );
      nextCart[existingIndex] = {
        ...nextCart[existingIndex],
        quantity: newQty,
        maxStock: maxAllowed,
      };
    } else {
      const newItem: CartItem = {
        id: itemId,
        productId: product.id,
        name: product.name,
        price: effectivePrice,
        originalPrice: product.price,
        quantity: Math.max(1, Math.min(quantity, effectiveStock)),
        imageUrl: variant?.imageUrl || product.imageUrl || (product.images && product.images[0]) || '',
        category: product.category,
        parentCategory: (product as any).parentCategory,
        variant: variant
          ? {
            type: variant.type,
            name: variant.name,
            imageUrl: variant.imageUrl,
          }
          : undefined,
        maxStock: effectiveStock,
      };
      nextCart = [...currentCart, newItem];
    }

    saveCartState(nextCart);
    syncGiftItemsAsync(nextCart, product.id);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
  };

  // Tự động đồng bộ quà tặng Mua 1 Tặng 1 / Mua 2 Tặng 1 cho sản phẩm trong giỏ
  const syncGiftItemsAsync = async (baseCart: CartItem[], targetProductId: string) => {
    if (!targetProductId) return;
    try {
      const fsSettings = getCachedFlashSaleSettings() || (await fetchFlashSaleSettings());
      if (!fsSettings) return;
      const status = getFlashSaleStatus(fsSettings);
      const fsInfo = getProductFlashSaleInfo({ id: targetProductId } as Product, fsSettings, status);
      if (!fsInfo || !fsInfo.isRunning || fsInfo.isSoldOut || !fsInfo.isBogo) return;

      const buyQty = fsInfo.buyQty || 1;
      const getQty = fsInfo.getQty || 1;
      const dealLabel = fsInfo.isB2G1 ? 'Mua 2 Tặng 1' : 'Mua 1 Tặng 1';

      const eligibleItems = baseCart.filter(
        (it) =>
          !it.isGift &&
          it.productId === targetProductId &&
          isVariantEligibleForFlashSale(
            fsInfo.appliedVariants,
            it.variant ? { type: it.variant.type, name: it.variant.name } : null
          )
      );
      const totalEligibleQty = eligibleItems.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);
      const expectedGiftQty = Math.floor(totalEligibleQty / buyQty) * getQty;
      const giftPid = fsInfo.giftProductId || targetProductId;
      const giftCartId = `gift_${giftPid}_for_${targetProductId}`;

      const updatedCart = [...baseCart];
      const existingGiftIdx = updatedCart.findIndex(
        (it) => it.id === giftCartId || (it.isGift && it.parentProductId === targetProductId)
      );

      if (expectedGiftQty > 0) {
        if (existingGiftIdx > -1) {
          const eg = { ...updatedCart[existingGiftIdx] };
          eg.quantity = expectedGiftQty;
          eg.dealType = fsInfo.dealType;
          eg.dealLabel = dealLabel;
          eg.buyQty = buyQty;
          eg.getQty = getQty;
          const sels = Array.isArray(eg.giftSelections) ? eg.giftSelections.map((s) => ({ ...s })) : [];
          if (sels.length > 0) {
            const curSum = sels.reduce((s, x) => s + (Number(x.qty) || 0), 0);
            if (expectedGiftQty > curSum) {
              sels[0].qty += expectedGiftQty - curSum;
            } else if (expectedGiftQty < curSum) {
              let excess = curSum - expectedGiftQty;
              for (let i = sels.length - 1; i >= 0 && excess > 0; i--) {
                const take = Math.min(sels[i].qty, excess);
                sels[i].qty -= take;
                excess -= take;
                if (sels[i].qty <= 0) sels.splice(i, 1);
              }
            }
            eg.giftSelections = sels;
          }
          updatedCart[existingGiftIdx] = eg;
        } else if (eligibleItems.length > 0) {
          const refItem = eligibleItems[0];
          let giftData: any = null;
          try {
            const snap = await getDoc(doc(db, 'products', giftPid));
            if (snap.exists()) giftData = snap.data();
          } catch { }

          const allVars = extractAllProductVariants(giftData);
          const allowedKeys = Array.isArray(fsInfo.giftVariants)
            ? fsInfo.giftVariants.filter(Boolean)
            : fsInfo.giftVariant
            ? [fsInfo.giftVariant]
            : [];
          const eligibleVars =
            allowedKeys.length > 0
              ? allVars.filter((v) => isVariantEligibleForFlashSale(allowedKeys, { type: v.type, name: v.name }))
              : allVars;
          const chosenVar =
            eligibleVars.length > 0
              ? eligibleVars.find((v) => v.stock > 0) || eligibleVars[0]
              : null;

          const giftImg = chosenVar?.imageUrl || giftData?.thumbUrl || giftData?.imageUrl || refItem.imageUrl || '';
          const giftName = `${giftData?.name || refItem.name} (Quà tặng ${dealLabel})`;

          updatedCart.push({
            id: giftCartId,
            productId: giftPid,
            realProductId: giftPid,
            parentProductId: targetProductId,
            name: giftName,
            price: 0,
            originalPrice: giftData?.price || refItem.price,
            quantity: expectedGiftQty,
            imageUrl: giftImg,
            category: giftData?.category || refItem.category,
            variant: chosenVar
              ? { type: chosenVar.type, name: chosenVar.name, imageUrl: chosenVar.imageUrl }
              : undefined,
            maxStock: 99,
            isGift: true,
            dealType: fsInfo.dealType,
            dealLabel,
            buyQty,
            getQty,
            giftVariantKey: chosenVar?.key || '',
            allowedGiftVariants: allowedKeys,
            allowGiftVariantChoice: eligibleVars.length > 1,
            giftSelections: chosenVar
              ? [{ key: chosenVar.key, type: chosenVar.type, name: chosenVar.name, imageUrl: chosenVar.imageUrl, qty: expectedGiftQty }]
              : [],
          });
        }
        saveCartState(updatedCart);
      } else if (existingGiftIdx > -1) {
        updatedCart.splice(existingGiftIdx, 1);
        saveCartState(updatedCart);
      }
    } catch (err) {
      console.warn('Lỗi đồng bộ quà tặng giỏ hàng App:', err);
    }
  };

  const updateGiftSelections = (giftItemId: string, selections: GiftSelectionItem[]) => {
    const cleanSels = selections.filter((s) => s && s.qty > 0);
    const first = cleanSels[0];
    const nextCart = cartItemsRef.current.map((item) => {
      if (item.id !== giftItemId) return item;
      return {
        ...item,
        giftSelections: cleanSels,
        giftVariantKey: first?.key || '',
        imageUrl: first?.imageUrl || item.imageUrl,
        variant: first
          ? {
              type: (first.type || 'pattern') as 'color' | 'pattern' | 'combo',
              name: cleanSels.map((s) => `${s.name} (x${s.qty})`).join(', '),
              imageUrl: first.imageUrl,
            }
          : item.variant,
      };
    });
    saveCartState(nextCart);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
  };

  const removeFromCart = (itemId: string) => {
    const target = cartItemsRef.current.find((it) => it.id === itemId);
    let nextCart = cartItemsRef.current.filter((item) => item.id !== itemId);
    if (target && !target.isGift) {
      const hasOtherSame = nextCart.some((it) => !it.isGift && it.productId === target.productId);
      if (!hasOtherSame) {
        nextCart = nextCart.filter((it) => !(it.isGift && it.parentProductId === target.productId));
        saveCartState(nextCart);
      } else {
        saveCartState(nextCart);
        syncGiftItemsAsync(nextCart, target.productId);
      }
    } else {
      saveCartState(nextCart);
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
  };

  const updateQuantity = (itemId: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(itemId);
      return;
    }
    const target = cartItemsRef.current.find((it) => it.id === itemId);
    const nextCart = cartItemsRef.current.map((item) => {
      if (item.id === itemId) {
        return {
          ...item,
          quantity: Math.min(quantity, item.maxStock || 99),
        };
      }
      return item;
    });
    saveCartState(nextCart);
    if (target && !target.isGift) {
      syncGiftItemsAsync(nextCart, target.productId);
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
  };

  const clearCart = () => {
    saveCartState([]);
    setAppliedCoupon(null);
    setAppliedCouponItem(null);
    setPackagingOptionState('none');
    setGiftCardMessage('');
  };

  const applyCoupon = (code: string): boolean => {
    const clean = code.trim().toUpperCase();
    if (clean === 'GOMMOI' || clean === 'TIEMNHAGOM' || clean === 'CHAOBAN') {
      setAppliedCoupon(clean);
      setAppliedCouponItem(null);
      return true;
    }
    return false;
  };

  const applyCouponItem = (coupon: CouponItem | null) => {
    if (!coupon) {
      setAppliedCouponItem(null);
      setAppliedCoupon(null);
      return;
    }

    // Fail-safe: Không cho phép tự áp dụng voucher tặng người thân (khách mới) cho chính tài khoản của mình giống trên web
    const isFriendCode = Boolean(
      coupon.assignedBy ||
      coupon.forNewCustomerOnly ||
      coupon.id.startsWith('GIFT') ||
      coupon.code.startsWith('GIFT')
    );
    if (
      isFriendCode &&
      (coupon.assignedBy === currentUid ||
        (currentUid &&
          (coupon.id === `GIFT${currentUid.substring(0, 5).toUpperCase()}` ||
            coupon.code === `GIFT${currentUid.substring(0, 5).toUpperCase()}`)))
    ) {
      setAppliedCouponItem(null);
      setAppliedCoupon(null);
      return;
    }

    setAppliedCouponItem(coupon);
    setAppliedCoupon(coupon.code || coupon.id);
  };

  const removeCoupon = () => {
    setAppliedCoupon(null);
    setAppliedCouponItem(null);
  };

  const cartCount = cart.reduce((acc, item) => acc + item.quantity, 0);
  const subtotal = cart.reduce((acc, item) => acc + item.price * item.quantity, 0);

  // Phí ship: Chuẩn hóa theo bản web (Hỏa tốc <=6km từ 37 Nguyễn Duy: 30k, >6km: 40k)
  const selectedAddressText = `${selectedAddress?.wardName || ''} ${selectedAddress?.address || ''}`.trim();
  let shippingFee = calculateAppShippingFee(shippingMethod, isHCM, subtotal, memberTier.freeShipping, selectedAddressText);

  // Chiết khấu thành viên (Membership Discount): Tính theo Danh mục cha của từng sản phẩm
  const memberDiscount = calculateMembershipDiscount(cart, memberTier);

  // Giảm giá voucher
  let discountAmount = 0;
  if (appliedCouponItem) {
    if (appliedCouponItem.type === 'free_ship') {
      discountAmount = shippingFee;
      shippingFee = 0;
    } else if (appliedCouponItem.type === 'percent') {
      const raw = Math.round((subtotal * appliedCouponItem.value) / 100);
      discountAmount = appliedCouponItem.maxDiscount ? Math.min(raw, appliedCouponItem.maxDiscount) : raw;
    } else {
      // 'fixed'
      discountAmount = Math.min(appliedCouponItem.value, subtotal);
    }
  } else if (appliedCoupon === 'GOMMOI') {
    discountAmount = Math.min(30000, Math.round(subtotal * 0.1));
  } else if (appliedCoupon === 'TIEMNHAGOM') {
    discountAmount = 20000;
  } else if (appliedCoupon === 'CHAOBAN') {
    discountAmount = Math.min(50000, Math.round(subtotal * 0.15));
  }

  // Phí đóng gói / gói quà theo mốc 120.000đ (đồng bộ Web)
  const packagingInfo = calculatePackagingInfo(packagingOption, cart, subtotal, memberTier.freeShipping);
  const packagingFee = packagingInfo.fee;

  const totalAmount = Math.max(0, subtotal + shippingFee + packagingFee - discountAmount - memberDiscount);

  return (
    <CartContext.Provider
      value={{
        cart,
        addToCart,
        removeFromCart,
        updateQuantity,
        updateGiftSelections,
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
        applyCoupon,
        applyCouponItem,
        removeCoupon,
        shippingMethod,
        setShippingMethod,
        selectedAddress,
        setSelectedAddress,
        isHCM,
        paymentMethod,
        setPaymentMethod,
        orderNote,
        setOrderNote,
        isGiftWrap,
        setIsGiftWrap,
        packagingOption,
        setPackagingOption,
        packagingInfo,
        packagingFee,
        giftCardMessage,
        setGiftCardMessage,
        cartBounceKey,
        triggerCartBounce,
        flyToCart,
      }}
    >
      {children}
      <FlyingCartOverlay items={flyingItems} onFinish={handleFlyingItemFinish} />
    </CartContext.Provider>
  );
};

export const useCart = () => useContext(CartContext);
