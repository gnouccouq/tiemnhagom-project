// src/services/flashSaleService.ts
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { db } from '../config/firebase';
import { Product } from '../types';
import { DEFAULT_CATEGORIES } from './productService';

export interface FlashSaleItemConfig {
  salePrice?: number;
  limit?: number;
  sold?: number;
  dealType?: 'sale' | 'bogo_same' | 'bogo_custom' | 'b2g1_same' | 'b2g1_custom';
  giftProductId?: string;
  giftVariant?: string;
  giftVariants?: string[];
  appliedVariants?: string[];
}

export interface FlashSaleSettings {
  isActive?: boolean;
  title?: string;
  subtitle?: string;
  startTime?: any;
  endTime?: any;
  priceGroups?: number[];
  items?: Record<string, FlashSaleItemConfig>;
  bannerUrl?: string;
}

export interface FlashSaleStatus {
  isRunning: boolean;
  isUpcoming: boolean;
  isEnded: boolean;
  hasValidCampaign?: boolean;
  startTime: Date | null;
  endTime: Date | null;
  title: string;
  subtitle: string;
}

export interface ProductWithFlashSale extends Product {
  flashSaleInfo?: {
    isRunning: boolean;
    isUpcoming: boolean;
    dealType: 'sale' | 'bogo_same' | 'bogo_custom' | 'b2g1_same' | 'b2g1_custom';
    isBogo: boolean;
    isB2G1?: boolean;
    buyQty?: number;
    getQty?: number;
    giftProductId?: string;
    giftVariant?: string;
    giftVariants?: string[];
    appliedVariants?: string[];
    isPartialVariants?: boolean;
    salePrice: number;
    limit: number;
    sold: number;
    isSoldOut: boolean;
    soldRatio: number;
  };
  effectivePrice: number;
  effectiveSalePercent: number;
  dealLabel?: string;
  variantKey?: string;
}

export interface FlashSaleStage {
  id: string;
  shortNav: string;
  crownTitle: string;
  theme: 'terracotta' | 'kiln';
  subCategories: string[];
  products: ProductWithFlashSale[];
  note: string;
}

export interface FlashSaleData {
  settings: FlashSaleSettings | null;
  status: FlashSaleStatus;
  stages: FlashSaleStage[];
  bogoProducts: ProductWithFlashSale[];
  shockCampaignProducts: ProductWithFlashSale[];
  priceGroupProducts: Record<number, ProductWithFlashSale[]>;
  otherSaleProducts: ProductWithFlashSale[];
  allProducts: ProductWithFlashSale[];
  categoryCounts: Record<string, number>;
  totalCount: number;
}

let cachedSettings: FlashSaleSettings | null = null;
let lastFetchTime = 0;
const CACHE_TTL = 30000;

function getDefaultHolidayWindow() {
  const now = new Date();
  const year = now.getFullYear();
  const targetYear = now > new Date(year, 11, 31, 23, 59, 59) ? year + 1 : year;
  return {
    start: new Date(targetYear, 11, 14, 0, 0, 0),
    end: new Date(targetYear, 11, 31, 23, 59, 59),
  };
}

export function getCachedFlashSaleSettings(): FlashSaleSettings | null {
  return cachedSettings;
}

export async function fetchFlashSaleSettings(forceRefresh = false): Promise<FlashSaleSettings | null> {
  const now = Date.now();
  if (cachedSettings && !forceRefresh && now - lastFetchTime < CACHE_TTL) {
    return cachedSettings;
  }
  try {
    const fsRef = doc(db, 'settings', 'flash_sale');
    const fsSnap = await getDoc(fsRef);
    if (fsSnap.exists()) {
      cachedSettings = fsSnap.data() as FlashSaleSettings;
      lastFetchTime = now;
      return cachedSettings;
    }
    return null;
  } catch (error) {
    console.error('Lỗi tải flash_sale settings:', error);
    return null;
  }
}

export function parseDate(val: any): Date | null {
  if (!val) return null;
  if (typeof val.toDate === 'function') return val.toDate();
  if (val.seconds) return new Date(val.seconds * 1000);
  const d = new Date(val);
  return isNaN(d.getTime()) ? null : d;
}

export function getFlashSaleStatus(settings: FlashSaleSettings | null): FlashSaleStatus {
  const now = new Date();
  const defHoliday = getDefaultHolidayWindow();

  let startTime = parseDate(settings?.startTime);
  let endTime = parseDate(settings?.endTime);

  const hasValidCampaign = Boolean(settings?.isActive && endTime && endTime > now);
  if (!hasValidCampaign) {
    startTime = defHoliday.start;
    endTime = defHoliday.end;
  }

  const isRunning = Boolean(startTime && endTime && now >= startTime && now <= endTime);
  const isUpcoming = Boolean(startTime && now < startTime);

  return {
    isRunning,
    isUpcoming,
    isEnded: !isRunning && !isUpcoming,
    hasValidCampaign,
    startTime,
    endTime,
    title:
      hasValidCampaign && settings?.title
        ? settings.title
        : 'Mùa Lễ Hội Ấm Áp — Săn Quà Gốm Thủ Công',
    subtitle:
      hasValidCampaign && settings?.subtitle
        ? settings.subtitle
        : 'Đón Giáng Sinh & năm mới an yên cùng các tác phẩm gốm ưu đãi hằng ngày. Miễn phí gói hộp quà từ 120K!',
  };
}

export function isVariantEligibleForFlashSale(
  appliedVariants?: string[],
  variantContext?: { type?: string; name?: string } | null
): boolean {
  if (!Array.isArray(appliedVariants) || appliedVariants.length === 0) return true;
  if (!variantContext || !variantContext.name) return true;
  const set = new Set(appliedVariants.map((v) => String(v).trim().toLowerCase()).filter(Boolean));
  if (set.size === 0) return true;
  const cleanName = String(variantContext.name).trim().toLowerCase();
  const type = variantContext.type ? String(variantContext.type).trim().toLowerCase() : '';
  if (set.has(cleanName)) return true;
  if (type && set.has(`${type}:${cleanName}`)) return true;
  if (!type && (set.has(`color:${cleanName}`) || set.has(`pattern:${cleanName}`) || set.has(`combo:${cleanName}`))) {
    return true;
  }
  return false;
}

export function getProductFlashSaleInfo(
  product: Product,
  settings: FlashSaleSettings | null,
  status: FlashSaleStatus,
  variantContext?: { type?: string; name?: string } | null
): ProductWithFlashSale['flashSaleInfo'] | undefined {
  const pid = product.parentProductId || product.id;
  const itemConfig = status.hasValidCampaign ? settings?.items?.[pid] : undefined;

  if (!itemConfig) {
    const groupPrice = Number((product as any).flashSaleGroup) || 0;
    if (groupPrice > 0) {
      return {
        isRunning: status.isRunning,
        isUpcoming: status.isUpcoming,
        dealType: 'sale',
        isBogo: false,
        isB2G1: false,
        buyQty: 0,
        getQty: 0,
        appliedVariants: [],
        isPartialVariants: false,
        salePrice: groupPrice,
        limit: Math.max(5, Math.min(20, product.stock || 10)),
        sold: Math.min(product.sold || 0, 5),
        isSoldOut: false,
        soldRatio: 0,
      };
    }
    return undefined;
  }

  const appliedVariants = Array.isArray(itemConfig.appliedVariants) ? itemConfig.appliedVariants.filter(Boolean) : [];
  const isPartialVariants = appliedVariants.length > 0;
  const effectiveVariant = variantContext ?? (product as any).selectedVariant ?? null;
  if (effectiveVariant && isPartialVariants && !isVariantEligibleForFlashSale(appliedVariants, effectiveVariant)) {
    return undefined;
  }

  const limit = itemConfig.limit !== undefined ? Number(itemConfig.limit) : 20;
  const sold = itemConfig.sold !== undefined ? Number(itemConfig.sold) : 0;
  const isSoldOut = limit > 0 && sold >= limit;
  const salePrice = Number(itemConfig.salePrice) || 0;
  const dealType = itemConfig.dealType || 'sale';
  const isBogo1 = dealType === 'bogo_same' || dealType === 'bogo_custom';
  const isB2G1 = dealType === 'b2g1_same' || dealType === 'b2g1_custom';
  const isBogo = isBogo1 || isB2G1;
  const buyQty = isB2G1 ? 2 : isBogo1 ? 1 : 0;
  const getQty = isBogo ? 1 : 0;
  const isSameGift = dealType === 'bogo_same' || dealType === 'b2g1_same';
  const giftProductId = itemConfig.giftProductId || (isSameGift ? pid : '');
  const giftVariants = Array.isArray(itemConfig.giftVariants)
    ? itemConfig.giftVariants.filter(Boolean)
    : itemConfig.giftVariant
    ? [itemConfig.giftVariant]
    : [];
  const giftVariant = giftVariants.length === 1 ? giftVariants[0] : (itemConfig.giftVariant || '');
  const soldRatio = limit > 0 ? Math.min(1, sold / limit) : 0;

  return {
    isRunning: status.isRunning,
    isUpcoming: status.isUpcoming,
    dealType,
    isBogo,
    isB2G1,
    buyQty,
    getQty,
    giftProductId,
    giftVariant,
    giftVariants,
    appliedVariants,
    isPartialVariants,
    salePrice: salePrice > 0 ? salePrice : 0,
    limit,
    sold,
    isSoldOut,
    soldRatio,
  };
}

function expandIndependentVariants(
  products: Product[],
  settings: FlashSaleSettings | null,
  status: FlashSaleStatus
): Product[] {
  const result: Product[] = [];
  products.forEach((p) => {
    const itemCfg = status.hasValidCampaign ? settings?.items?.[p.id] : undefined;
    const appliedVariants = Array.isArray(itemCfg?.appliedVariants)
      ? itemCfg!.appliedVariants.filter(Boolean)
      : [];
    const hasSpecificVariants = appliedVariants.length > 0;

    const buildVariantProduct = (v: any, type: string, idx: number): Product => {
      const label = (typeof v === 'string' ? v : (v.name || v.color || v.pattern || v.label || `Mẫu ${idx + 1}`)).trim();
      const vObj = v && typeof v === 'object' ? v : {};
      const vImg = vObj.imageUrl || vObj.image || vObj.thumbUrl || p.imageUrl;
      const vPrice = vObj.price !== undefined && vObj.price !== null && vObj.price !== '' && Number(vObj.price) > 0
        ? Number(vObj.price)
        : p.price;
      const vSalePrice = vObj.salePrice !== undefined && vObj.salePrice !== null && vObj.salePrice !== '' && Number(vObj.salePrice) > 0
        ? Number(vObj.salePrice)
        : p.salePrice;
      const vSale = vObj.sale !== undefined && vObj.sale !== null && vObj.sale !== '' ? Number(vObj.sale) : p.sale;

      return {
        ...p,
        id: `${p.id}__${type}_${idx}`,
        parentProductId: p.id,
        selectedVariant: { type, name: label, ...vObj },
        name: `${p.name} - ${label}`,
        imageUrl: vImg,
        price: vPrice,
        salePrice: vSalePrice,
        sale: vSale,
        stock: vObj.stock !== undefined && vObj.stock !== null && vObj.stock !== '' ? Number(vObj.stock) : p.stock,
      } as Product;
    };

    const anyP = p as any;
    if (hasSpecificVariants) {
      let matchedCount = 0;
      const pushEligible = (arr: any, type: string) => {
        if (!Array.isArray(arr)) return;
        arr.forEach((v: any, i: number) => {
          if (!v) return;
          const label = (typeof v === 'string' ? v : (v.name || v.color || v.pattern || v.label || `Mẫu ${i + 1}`)).trim();
          if (isVariantEligibleForFlashSale(appliedVariants, { type, name: label })) {
            result.push(buildVariantProduct(v, type, i));
            matchedCount++;
          }
        });
      };
      pushEligible(anyP.colorVariants, 'color');
      pushEligible(anyP.patternVariants || anyP.patterns, 'pattern');
      pushEligible(anyP.comboVariants, 'combo');
      if (matchedCount === 0) {
        result.push(p);
      }
      return;
    }

    result.push(p);

    const pushVariant = (v: any, type: string, idx: number) => {
      if (!v || !v.showOnProductPage) return;
      result.push(buildVariantProduct(v, type, idx));
    };

    if (Array.isArray(anyP.colorVariants)) anyP.colorVariants.forEach((v: any, i: number) => pushVariant(v, 'color', i));
    if (Array.isArray(anyP.patternVariants)) anyP.patternVariants.forEach((v: any, i: number) => pushVariant(v, 'pattern', i));
    if (Array.isArray(anyP.comboVariants)) anyP.comboVariants.forEach((v: any, i: number) => pushVariant(v, 'combo', i));
  });
  return result;
}

export async function fetchFlashSaleData(_selectedCategory = 'all', forceRefresh = false): Promise<FlashSaleData> {
  const settings = await fetchFlashSaleSettings(forceRefresh);
  const status = getFlashSaleStatus(settings);

  const collected: Product[] = [];
  const seenIds = new Set<string>();

  // 1. Nếu có chiến dịch Sale Ngày Lớn đang hiệu lực: lấy đúng sản phẩm chiến dịch
  //    Nếu chưa set chiến dịch (hoặc đã hết hạn): tự động lấy toàn bộ sản phẩm đang giảm giá thường hằng ngày
  const priceGroups = status.hasValidCampaign && Array.isArray(settings?.priceGroups)
    ? settings!.priceGroups.map(Number).filter((n) => n > 0).sort((a, b) => a - b)
    : [];

  if (status.hasValidCampaign) {
    const fsItemIds = settings?.items ? Object.keys(settings.items) : [];
    if (fsItemIds.length > 0) {
      await Promise.all(
        fsItemIds.map(async (pid) => {
          try {
            const snap = await getDoc(doc(db, 'products', pid));
            if (snap.exists()) {
              const data = snap.data() as Product;
              if (!data.isHidden && !data.isOnlyEvent && !seenIds.has(snap.id)) {
                collected.push({ ...data, id: snap.id });
                seenIds.add(snap.id);
              }
            }
          } catch (err) {
            console.warn(`Lỗi fetch fs product ${pid}:`, err);
          }
        })
      );
    }

    if (priceGroups.length > 0) {
      try {
        const qGroup = query(collection(db, 'products'), where('flashSaleGroup', '>', 0));
        const groupSnap = await getDocs(qGroup);
        groupSnap.docs.forEach((d) => {
          if (!seenIds.has(d.id)) {
            const p = { id: d.id, ...d.data() } as Product;
            if (!p.isHidden && !p.isOnlyEvent && priceGroups.includes(Number((p as any).flashSaleGroup))) {
              collected.push(p);
              seenIds.add(d.id);
            }
          }
        });
      } catch (err) {
        console.warn('Lỗi fetch đồng giá flashSaleGroup:', err);
      }
    }
  }

  // Fallback tự động: gom toàn bộ sản phẩm đang giảm giá thường hằng ngày
  if (collected.length === 0) {
    try {
      const hasVariantDiscount = (p: any) => {
        const base = Number(p.price) || 0;
        const lists = [p.variants, p.colorVariants, p.patternVariants, p.comboVariants, p.colors, p.patterns];
        return lists.some(
          (list) =>
            Array.isArray(list) &&
            list.some((v: any) => {
              if (!v || typeof v !== 'object') return false;
              const vBase = Number(v.price) > 0 ? Number(v.price) : base;
              return Number(v.sale) > 0 || (Number(v.salePrice) > 0 && vBase > 0 && Number(v.salePrice) < vBase);
            })
        );
      };

      const allSnap = await getDocs(collection(db, 'products'));
      allSnap.docs.forEach((d) => {
        if (seenIds.has(d.id)) return;
        const data = d.data() as any;
        if (data.isHidden || data.isOnlyEvent) return;
        const base = Number(data.price) || 0;
        const isDailySale =
          Number(data.sale) > 0 ||
          (Number(data.salePrice) > 0 && base > 0 && Number(data.salePrice) < base) ||
          hasVariantDiscount(data);
        if (isDailySale) {
          collected.push({ ...data, id: d.id } as Product);
          seenIds.add(d.id);
        }
      });
    } catch (err) {
      console.warn('Lỗi fetch sản phẩm giảm giá hằng ngày:', err);
    }
  }

  // 2. Tách biến thể hiển thị độc lập (hoặc lọc đúng các biến thể được chọn chạy Flash Sale)
  const expandedProducts = expandIndependentVariants(collected, settings, status);

  // 3. Nâng cấp metadata Flash Sale cho từng sản phẩm
  const bogoProducts: ProductWithFlashSale[] = [];
  const shockCampaignProducts: ProductWithFlashSale[] = [];
  const priceGroupProducts: Record<number, ProductWithFlashSale[]> = {};
  const otherSaleProducts: ProductWithFlashSale[] = [];
  const allEnhancedProducts: ProductWithFlashSale[] = [];

  priceGroups.forEach((pg) => {
    priceGroupProducts[pg] = [];
  });

  expandedProducts.forEach((p) => {
    const fsInfo = getProductFlashSaleInfo(p, settings, status);
    const basePrice = Number(p.price) || 0;
    let effectivePrice = basePrice;
    let dealLabel = 'ƯU ĐÃI MÙA LỄ HỘI';

    if (fsInfo) {
      const partialSuffix =
        !(p as any).selectedVariant && fsInfo.isPartialVariants && fsInfo.appliedVariants?.length
          ? ` · ${fsInfo.appliedVariants.length} phân loại`
          : '';
      if (fsInfo.isB2G1) {
        effectivePrice = fsInfo.salePrice > 0 ? fsInfo.salePrice : basePrice;
        const pct = fsInfo.salePrice > 0 && basePrice > effectivePrice
          ? Math.max(1, Math.round(((basePrice - effectivePrice) / basePrice) * 100))
          : 0;
        dealLabel = pct > 0 ? `MUA 2 TẶNG 1 • -${pct}%${partialSuffix}` : `MUA 2 TẶNG 1${partialSuffix}`;
      } else if (fsInfo.isBogo) {
        effectivePrice = fsInfo.salePrice > 0 ? fsInfo.salePrice : basePrice;
        const pct = fsInfo.salePrice > 0 && basePrice > effectivePrice
          ? Math.max(1, Math.round(((basePrice - effectivePrice) / basePrice) * 100))
          : 0;
        dealLabel = pct > 0 ? `MUA 1 TẶNG 1 • -${pct}%${partialSuffix}` : `MUA 1 TẶNG 1${partialSuffix}`;
      } else if (fsInfo.salePrice > 0) {
        effectivePrice = fsInfo.salePrice;
        const pct = basePrice > 0 ? Math.max(1, Math.round(((basePrice - effectivePrice) / basePrice) * 100)) : 0;
        dealLabel = `DEAL LỄ HỘI • -${pct}%${partialSuffix}`;
      }
    } else if (p.salePrice && p.salePrice > 0) {
      effectivePrice = p.salePrice;
      const pct = basePrice > 0 ? Math.max(1, Math.round(((basePrice - effectivePrice) / basePrice) * 100)) : 0;
      if (pct > 0) dealLabel = `ƯU ĐÃI GIÁNG SINH • -${pct}%`;
    } else if (p.sale && p.sale > 0) {
      effectivePrice = Math.round(basePrice * (1 - p.sale / 100));
      dealLabel = `ƯU ĐÃI GIÁNG SINH • -${p.sale}%`;
    }

    const effectiveSalePercent = fsInfo?.isB2G1
      ? 33
      : fsInfo?.isBogo
      ? 50
      : basePrice > 0 && effectivePrice < basePrice
      ? Math.round(((basePrice - effectivePrice) / basePrice) * 100)
      : p.sale || 0;

    const enhanced: ProductWithFlashSale = {
      ...p,
      flashSaleInfo: fsInfo,
      effectivePrice,
      effectiveSalePercent,
      dealLabel,
      variantKey: p.id,
    };

    allEnhancedProducts.push(enhanced);

    if (fsInfo?.isBogo) bogoProducts.push(enhanced);
    else if (fsInfo) shockCampaignProducts.push(enhanced);
    else otherSaleProducts.push(enhanced);

    const gVal = Number((p as any).flashSaleGroup) || effectivePrice;
    if (priceGroups.includes(gVal)) {
      if (!priceGroupProducts[gVal]) priceGroupProducts[gVal] = [];
      priceGroupProducts[gVal].push(enhanced);
    }
  });

  // 4. Xây dựng các Khối Kệ Phân Loại giống bản Web (Tâm điểm Lễ Hội + Nhóm danh mục)
  const stages: FlashSaleStage[] = [];
  const heroItems = status.hasValidCampaign
    ? allEnhancedProducts.filter((p) => {
        const rootId = p.parentProductId || p.id;
        return Boolean(settings?.items?.[rootId]);
      })
    : [];

  if (heroItems.length > 0) {
    const subSet = new Set<string>();
    heroItems.forEach((p) => {
      if (p.category) subSet.add(p.category);
    });
    stages.push({
      id: 'stage-hero-holiday',
      shortNav: 'Tâm điểm Lễ Hội',
      crownTitle: 'FLASH SALE • TÂM ĐIỂM GIÁNG SINH',
      theme: 'terracotta',
      subCategories: Array.from(subSet),
      products: heroItems,
      note: 'Suất ưu đãi đặc quyền Mùa Lễ Hội — Miễn phí gói hộp quà từ 120K',
    });
  }

  const assignedIds = new Set<string>();
  DEFAULT_CATEGORIES.forEach((cat, idx) => {
    if (cat.id === 'all') return;
    const subs = cat.subs || [];
    const matched = allEnhancedProducts.filter((p) => {
      const c = (p.category || '').trim();
      return c === cat.name || subs.includes(c);
    });
    if (matched.length > 0) {
      matched.forEach((p) => assignedIds.add(p.id));
      const activeSubs = subs.filter((s) => matched.some((p) => (p.category || '').trim() === s));
      stages.push({
        id: `stage-cat-${idx}`,
        shortNav: cat.name,
        crownTitle: `FLASH SALE • ${cat.name.toUpperCase()}`,
        theme: stages.length % 2 === 1 ? 'kiln' : 'terracotta',
        subCategories: activeSubs,
        products: matched,
        note: `Ưu đãi chuyên mục ${cat.name} Mùa Lễ Hội — Đóng gói 5 lớp chống sốc`,
      });
    }
  });

  const categoryCounts: Record<string, number> = { all: allEnhancedProducts.length };
  DEFAULT_CATEGORIES.forEach((cat) => {
    if (cat.id === 'all') return;
    categoryCounts[cat.name] = allEnhancedProducts.filter((p) =>
      cat.subs && cat.subs.length > 0 ? cat.subs.includes(p.category || '') || p.category === cat.name : p.category === cat.name
    ).length;
  });

  return {
    settings,
    status,
    stages,
    bogoProducts,
    shockCampaignProducts,
    priceGroupProducts,
    otherSaleProducts,
    allProducts: allEnhancedProducts,
    categoryCounts,
    totalCount: allEnhancedProducts.length,
  };
}
