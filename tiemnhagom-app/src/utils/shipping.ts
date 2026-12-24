// src/utils/shipping.ts
// Đồng bộ 100% công thức tính phí giao hàng và chiết khấu hạng hội viên từ Web (js/cart.js & js/utils.js)

export interface MemberTierInfo {
  id: string;
  name: string;
  min: number;
  discount: number; // Tỷ lệ % giảm tối đa theo danh mục cha (0, 2, 3, 5)
  categoryDiscounts: Record<string, number>; // % giảm theo 6 danh mục cha (0.5% -> 5%)
  serviceDiscountPercent?: number;
  serviceDiscountMax?: number;
  freeShipping: boolean; // Miễn phí vận chuyển
  color?: string;
  badge?: string;
  tierUpVoucher: number;
  birthdayVoucher: number;
  friendVoucher: boolean;
}

export const APP_MEMBERSHIP_TIERS: MemberTierInfo[] = [
  {
    id: 'null',
    name: 'Gốm Mộc',
    min: 0,
    discount: 0,
    categoryDiscounts: {},
    serviceDiscountPercent: 0,
    serviceDiscountMax: 0,
    freeShipping: false,
    color: '#95a5a6',
    badge: '🪵',
    tierUpVoucher: 0,
    birthdayVoucher: 0,
    friendVoucher: false,
  },
  {
    id: 'new',
    name: 'Gốm Nung',
    min: 3000000,
    discount: 2,
    categoryDiscounts: {
      'Value Packs': 0.5,
      'Kitchenware': 0.5,
      'Dining Decor': 1,
      'Teatime & Drinks': 1,
      'Home Decor': 2,
      'Lifestyle': 2,
    },
    serviceDiscountPercent: 5,
    serviceDiscountMax: 100000,
    freeShipping: false,
    color: '#DC2626',
    badge: '🔥',
    tierUpVoucher: 50000,
    birthdayVoucher: 50000,
    friendVoucher: false,
  },
  {
    id: 'mem',
    name: 'Gốm Men',
    min: 10000000,
    discount: 3,
    categoryDiscounts: {
      'Value Packs': 1,
      'Kitchenware': 1,
      'Dining Decor': 2,
      'Teatime & Drinks': 2,
      'Home Decor': 3,
      'Lifestyle': 3,
    },
    serviceDiscountPercent: 5,
    serviceDiscountMax: 200000,
    freeShipping: true,
    color: '#CA8A04',
    badge: '✨',
    tierUpVoucher: 100000,
    birthdayVoucher: 200000,
    friendVoucher: true,
  },
  {
    id: 'vip',
    name: 'Gốm Độc Bản',
    min: 25000000,
    discount: 5,
    categoryDiscounts: {
      'Value Packs': 2,
      'Kitchenware': 2,
      'Dining Decor': 3,
      'Teatime & Drinks': 3,
      'Home Decor': 5,
      'Lifestyle': 5,
    },
    serviceDiscountPercent: 5,
    serviceDiscountMax: 300000,
    freeShipping: true,
    color: '#EF4444',
    badge: '👑',
    tierUpVoucher: 300000,
    birthdayVoucher: 500000,
    friendVoucher: true,
  },
];

const PARENT_CATEGORY_SUBS: Record<string, string[]> = {
  'Dining Decor': ['bát & chén', 'dĩa & khay', 'thìa muỗng & đũa', 'gia vị & nước chấm', 'gác đũa & phụ kiện'],
  'Teatime & Drinks': ['ấm trà', 'ly & tách', 'lót ly & đế lót'],
  'Home Decor': ['lọ hoa nghệ thuật', 'đèn & tượng decor', 'khay bánh mứt'],
  'Kitchenware': ['nồi & chảo', 'dao & kéo', 'thớt', 'dụng cụ sơ chế'],
  'Lifestyle': ['phụ kiện phòng tắm', 'tạp vật tinh tế', 'vật phẩm cá nhân'],
  'Value Packs': ['combo bàn ăn', 'set matcha & trà đạo'],
};

/**
 * Chuẩn hóa tên danh mục sản phẩm (hoặc danh mục con) về 1 trong 6 Danh mục cha chuẩn
 */
export function resolveParentCategory(
  categoryInput?: string | { parentCategory?: string; categoryGroup?: string; category?: string } | null
): string {
  if (!categoryInput) return '';
  const raw =
    typeof categoryInput === 'object'
      ? categoryInput.parentCategory || categoryInput.categoryGroup || categoryInput.category || ''
      : String(categoryInput);
  const norm = raw.trim().toLowerCase();
  if (!norm) return '';

  for (const [parentName, subs] of Object.entries(PARENT_CATEGORY_SUBS)) {
    if (parentName.toLowerCase() === norm || subs.includes(norm)) {
      return parentName;
    }
  }

  if (norm.includes('value pack') || norm.includes('combo') || norm.includes('set ')) return 'Value Packs';
  if (norm.includes('kitchen') || norm.includes('nồi') || norm.includes('chảo') || norm.includes('dao') || norm.includes('thớt') || norm.includes('sơ chế')) return 'Kitchenware';
  if (norm.includes('dining') || norm.includes('bàn ăn') || norm.includes('bát') || norm.includes('chén') || norm.includes('dĩa') || norm.includes('đĩa') || norm.includes('khay') || norm.includes('đũa') || norm.includes('muỗng') || norm.includes('thìa') || norm.includes('nước chấm')) return 'Dining Decor';
  if (norm.includes('teatime') || norm.includes('drink') || norm.includes('trà') || norm.includes('ly') || norm.includes('tách') || norm.includes('cốc') || norm.includes('lót ly')) return 'Teatime & Drinks';
  if (norm.includes('home decor') || norm.includes('homedecor') || norm.includes('lọ hoa') || norm.includes('bình hoa') || norm.includes('tượng') || norm.includes('đèn') || norm.includes('bánh mứt')) return 'Home Decor';
  if (norm.includes('lifestyle') || norm.includes('túi') || norm.includes('móc khoá') || norm.includes('móc khóa') || norm.includes('phòng tắm') || norm.includes('tạp vật') || norm.includes('cá nhân')) return 'Lifestyle';
  return '';
}

/**
 * Lấy % chiết khấu hội viên theo Danh mục cha của sản phẩm (0.5% -> 5%)
 */
export function getCategoryDiscountPercent(
  tier?: MemberTierInfo | null,
  categoryOrProduct?: string | { parentCategory?: string; categoryGroup?: string; category?: string } | null
): number {
  if (!tier || !tier.categoryDiscounts || Object.keys(tier.categoryDiscounts).length === 0) return 0;
  const parentCat = resolveParentCategory(categoryOrProduct);
  if (parentCat) {
    const matchedKey = Object.keys(tier.categoryDiscounts).find(
      (k) => k.toLowerCase() === parentCat.toLowerCase()
    );
    if (matchedKey) return Number(tier.categoryDiscounts[matchedKey]) || 0;
  }
  return Number(tier.categoryDiscounts['Dining Decor'] ?? tier.categoryDiscounts['Value Packs'] ?? 0);
}

/**
 * Kiểm tra tỉnh thành hoặc địa chỉ có thuộc TP. Hồ Chí Minh hay không
 * Đồng bộ với hàm isHCMProvince(provinceName) trong js/cart.js của Web
 */
export function isHCMProvince(text?: string | null): boolean {
  if (!text) return false;
  const norm = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return (
    norm.includes('ho chi minh') ||
    norm.includes('hcm') ||
    norm.includes('sai gon') ||
    norm.includes('saigon')
  );
}

/**
 * Lấy thông tin hạng hội viên dựa trên tổng chi tiêu hoặc tên hạng đã lưu
 */
export function getMemberTier(totalSpent: number = 0, tierNameOrId?: string): MemberTierInfo {
  let calculatedIdx = 0;
  for (let i = APP_MEMBERSHIP_TIERS.length - 1; i >= 0; i--) {
    if (totalSpent >= APP_MEMBERSHIP_TIERS[i].min) {
      calculatedIdx = i;
      break;
    }
  }
  if (tierNameOrId) {
    const lower = tierNameOrId.toLowerCase().trim();
    let manualIdx = -1;
    if (lower.includes('vip') || lower.includes('độc bản') || lower.includes('doc ban')) manualIdx = 3;
    else if (lower.includes('mem') || lower.includes('men')) manualIdx = 2;
    else if (lower.includes('new') || lower.includes('nung')) manualIdx = 1;
    if (manualIdx > calculatedIdx) {
      calculatedIdx = manualIdx;
    }
  }
  return APP_MEMBERSHIP_TIERS[calculatedIdx] || APP_MEMBERSHIP_TIERS[0];
}
function _unusedGetMemberTierLegacy(totalSpent: number = 0, tierNameOrId?: string): MemberTierInfo {
  if (tierNameOrId) {
    const lower = tierNameOrId.toLowerCase();
    if (lower.includes('vip') || lower.includes('độc bản') || lower.includes('doc ban')) {
      return APP_MEMBERSHIP_TIERS[3];
    }
    if (lower.includes('mem') || lower.includes('men')) {
      return APP_MEMBERSHIP_TIERS[2];
    }
    if (lower.includes('new') || lower.includes('nung')) {
      return APP_MEMBERSHIP_TIERS[1];
    }
  }

  for (let i = APP_MEMBERSHIP_TIERS.length - 1; i >= 0; i--) {
    if (totalSpent >= APP_MEMBERSHIP_TIERS[i].min) {
      return APP_MEMBERSHIP_TIERS[i];
    }
  }
  return APP_MEMBERSHIP_TIERS[0];
}

/**
 * Tính số tiền chiết khấu thành viên theo Danh mục cha của từng sản phẩm trong giỏ hàng
 */
export function calculateMembershipDiscount(
  itemsOrSubtotal:
    | Array<{ price: number; quantity: number; category?: string; parentCategory?: string }>
    | number,
  tier: MemberTierInfo
): number {
  if (!tier || !tier.categoryDiscounts || Object.keys(tier.categoryDiscounts).length === 0) return 0;
  if (typeof itemsOrSubtotal === 'number') {
    if (itemsOrSubtotal <= 0) return 0;
    const fallbackPct = getCategoryDiscountPercent(tier, null);
    return Math.round((itemsOrSubtotal * fallbackPct) / 100);
  }
  let totalDiscount = 0;
  for (const item of itemsOrSubtotal) {
    const lineSubtotal = (Number(item.price) || 0) * (Number(item.quantity) || 0);
    if (lineSubtotal <= 0) continue;
    const pct = getCategoryDiscountPercent(tier, item);
    totalDiscount += (lineSubtotal * pct) / 100;
  }
  return Math.round(totalDiscount);
}

/**
 * Tính phí vận chuyển đồng bộ tuyệt đối với js/cart.js:
 * 1. Nhận tại showroom: 0đ
 * 2. Hạng Gốm Men & Gốm Độc Bản (freeShipping: true): 0đ
 * 3. Nội thành TP.HCM:
 *    - Giao nhanh 4 Giờ (express_2h): 30.000đ (<= 6km) / 40.000đ (> 6km)
 *    - Giao thông thường (standard): 20.000đ
 * 4. Toàn quốc ngoài TP.HCM:
 *    - Giao tiêu chuẩn: 40.000đ
 *    - Hỏa tốc 4 giờ: Không khả dụng (quay về tiêu chuẩn)
 */
const EXPRESS_INNER_6KM_KEYWORDS = [
  'gia dinh', 'binh thanh', 'binh loi trung', 'binh quoi', 'thanh my tay', 'binh hoa',
  'phu nhuan', 'cau kieu', 'duc nhuan',
  'go vap', 'hanh thong', 'an nhon',
  'quan 1', 'sai gon', 'tan dinh', 'ben thanh', 'cau ong lanh',
  'quan 3', 'ban co', 'xuan hoa', 'nhieu loc',
  'thao dien', 'an khanh', 'tan son hoa', 'tan son nhat',
];

export function isWithinExpress6km(wardOrAddressText?: string): boolean {
  const normalized = String(wardOrAddressText || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
  if (!normalized.trim()) return true;
  return EXPRESS_INNER_6KM_KEYWORDS.some((k) => normalized.includes(k));
}

export function calculateAppShippingFee(
  method: 'standard' | 'express_2h' | 'pickup',
  isHCM: boolean,
  subtotal: number,
  hasFreeShippingTier: boolean = false,
  wardOrAddressText?: string
): number {
  if (method === 'pickup') return 0;
  if (hasFreeShippingTier) return 0;

  if (isHCM) {
    if (method === 'express_2h') return isWithinExpress6km(wardOrAddressText) ? 30000 : 40000;
    return 20000;
  }

  // Ngoài TP.HCM
  return 40000;
}

export type PackagingOption = 'none' | 'paper_bag' | 'gift_box';

export const FREE_GIFT_WRAP_THRESHOLD = 120000;
export const PAPER_BAG_FEE = 15000;
export const GIFT_BOX_FEE = 20000;

export interface PackagingInfo {
  option: PackagingOption;
  fee: number;
  paperBagFee: number;
  giftBoxFee: number;
  qualifiesFreeBox: boolean;
  isSaleOrder: boolean;
}

/**
 * Quy tắc đóng gói & gói quà (Mốc 120.000đ, đồng bộ 100% với js/cart.js):
 * - Đơn >= 120K hoặc hội viên Gốm Men / Gốm Độc Bản: Miễn phí Túi giấy & Gói hộp quà cao cấp
 * - Đơn < 120K (hàng nguyên giá): Tặng miễn phí Túi giấy, Gói hộp quà +20.000đ
 * - Đơn < 120K (có hàng Sale / Đồng giá rẻ): Túi giấy +15.000đ, Gói hộp quà +20.000đ
 */
export function calculatePackagingInfo(
  option: PackagingOption,
  items: Array<{ price: number; originalPrice?: number; sale?: number }>,
  subtotal: number,
  hasFreeGiftTier: boolean = false
): PackagingInfo {
  const qualifiesFreeBox = subtotal >= FREE_GIFT_WRAP_THRESHOLD || hasFreeGiftTier;
  const isSaleOrder = items.some((it) => {
    const orig = Number(it.originalPrice) || 0;
    const price = Number(it.price) || 0;
    return (orig > 0 && price < orig) || Number((it as any).sale) > 0;
  });

  const paperBagFee = qualifiesFreeBox || !isSaleOrder ? 0 : PAPER_BAG_FEE;
  const giftBoxFee = qualifiesFreeBox ? 0 : GIFT_BOX_FEE;

  const fee =
    option === 'gift_box' ? giftBoxFee : option === 'paper_bag' ? paperBagFee : 0;

  return {
    option,
    fee,
    paperBagFee,
    giftBoxFee,
    qualifiesFreeBox,
    isSaleOrder,
  };
}
