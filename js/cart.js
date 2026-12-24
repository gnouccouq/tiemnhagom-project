import {
    db, auth, initHeader, updateCartCount, showToast, formatPhoneNumber, fetchFlashSaleSettings,
    getProductCurrentPrice, getProductFlashSaleInfo, isVariantEligibleForFlashSale, getProductAllVariants, escapeHTML,
    getMembershipTier, sendEmailNotification, generateOrderId, showModalConfirm,
    isUserInHCM, fetchUserMembershipInfo, getCategoryDiscountPercent
} from "./utils.js";
import {
    doc, getDoc, setDoc, collection, addDoc, serverTimestamp, updateDoc, increment, runTransaction,
    query, where, getDocs, limit, orderBy
} from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-functions.js";

// --- Logic xử lý giỏ hàng ---

// API Endpoints
const LOCAL_PROVINCES_URL = "../provinces.json";

// Quy tắc đóng gói & gói quà (Mốc 120.000đ):
// - Đơn >= 120K hoặc hội viên Gốm Men / Gốm Độc Bản: Miễn phí cả Túi giấy & Gói hộp quà cao cấp
// - Đơn < 120K (hàng nguyên giá): Tặng miễn phí Túi giấy, Gói hộp quà +20.000đ
// - Đơn < 120K (có hàng Sale / Đồng giá rẻ): Túi giấy +15.000đ, Gói hộp quà +20.000đ
const FREE_GIFT_WRAP_THRESHOLD = 120000;
const PAPER_BAG_FEE = 15000;
const GIFT_BOX_FEE = 20000;

function getSelectedPackagingOption() {
    const saved = localStorage.getItem('tng_packaging_opt');
    if (saved === 'none' || saved === 'paper_bag' || saved === 'gift_box') return saved;
    if (localStorage.getItem('tng_noel_giftwrap_opt') === '1') return 'gift_box';
    return 'none';
}

function hasSaleItemInCart(cart) {
    return Array.isArray(cart) && cart.some(item => {
        const orig = Number(item.originalPrice) || 0;
        const price = Number(item.price) || 0;
        return (orig > 0 && price < orig) || Number(item.sale) > 0 || Boolean(item.isFlashSale);
    });
}

function getPackagingInfo(option, cart, subtotal, userTier) {
    const isFreeGiftTier = Boolean(userTier && userTier.freeShipping); // Gốm Men & Gốm Độc Bản
    const qualifiesFreeBox = subtotal >= FREE_GIFT_WRAP_THRESHOLD || isFreeGiftTier;
    const isSaleOrder = hasSaleItemInCart(cart);

    const paperBagFee = (qualifiesFreeBox || !isSaleOrder) ? 0 : PAPER_BAG_FEE;
    const giftBoxFee = qualifiesFreeBox ? 0 : GIFT_BOX_FEE;

    if (option === 'gift_box') {
        return { option, fee: giftBoxFee, label: 'Gói hộp quà cao cấp + ruy băng & thiệp', paperBagFee, giftBoxFee, qualifiesFreeBox, isSaleOrder };
    }
    if (option === 'paper_bag') {
        return { option, fee: paperBagFee, label: 'Túi giấy Tiệm Nhà Gốm', paperBagFee, giftBoxFee, qualifiesFreeBox, isSaleOrder };
    }
    return { option: 'none', fee: 0, label: 'Đóng gói chống sốc tiêu chuẩn', paperBagFee, giftBoxFee, qualifiesFreeBox, isSaleOrder };
}

window.setCartPackagingOption = (opt) => {
    const valid = (opt === 'paper_bag' || opt === 'gift_box') ? opt : 'none';
    localStorage.setItem('tng_packaging_opt', valid);
    localStorage.setItem('tng_noel_giftwrap_opt', valid === 'gift_box' ? '1' : '0');
    if (typeof renderCart === 'function') renderCart();
};

let savedAddressesLocal = [];

let appliedCoupon = null; // { code: '...', type: 'percent'|'fixed', value: 10 }

// Cache for location data to avoid repeated API calls
let fullLocationData = null;

async function loadLocationData() {
    if (fullLocationData) return fullLocationData;
    try {
        const response = await fetch(LOCAL_PROVINCES_URL);
        if (!response.ok) throw new Error("Failed to load provinces.json");
        fullLocationData = await response.json();
        return fullLocationData;
    } catch (e) {
        console.error("Lỗi tải dữ liệu tỉnh thành:", e);
        return [];
    }
}

// Hàm kiểm tra tỉnh thành có phải là TP. Hồ Chí Minh không
export function isHCMProvince(provinceName) {
    if (!provinceName) {
        return isUserInHCM();
    }
    const norm = provinceName.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return norm.includes('ho chi minh') || norm.includes('hcm') || norm.includes('sai gon') || norm.includes('saigon');
}

// Khu vực bán kính ~6km quanh tiệm 37 Nguyễn Duy, Phường Gia Định, TP.HCM
const EXPRESS_INNER_6KM_KEYWORDS = [
    'gia dinh', 'binh thanh', 'binh loi trung', 'binh quoi', 'thanh my tay', 'binh hoa',
    'phu nhuan', 'cau kieu', 'duc nhuan',
    'go vap', 'hanh thong', 'an nhon',
    'quan 1', 'sai gon', 'tan dinh', 'ben thanh', 'cau ong lanh',
    'quan 3', 'ban co', 'xuan hoa', 'nhieu loc',
    'thao dien', 'an khanh', 'tan son hoa', 'tan son nhat'
];

export function isWithinExpress6km(wardOrAddressText = '') {
    const normalized = String(wardOrAddressText || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd');
    if (!normalized.trim()) return true; // Mặc định 30k khi chưa chọn phường/xã
    return EXPRESS_INNER_6KM_KEYWORDS.some(k => normalized.includes(k));
}

// Hàm hỗ trợ tính phí ship dựa trên phương thức, tỉnh thành và phường/xã (bán kính 6km từ 37 Nguyễn Duy)
export function calculateShippingFee(method, provinceName, wardOrAddress = '') {
    if (method === 'pickup') return 0; // Nhận tại shop: 0đ

    const isHCM = isHCMProvince(provinceName);
    if (isHCM) {
        if (method === 'express_2h' || method === 'express_4h') {
            return isWithinExpress6km(wardOrAddress) ? 30000 : 40000; // ≤6km: 30k, >6km: 40k
        }
        return 20000; // Giao thông thường nội thành TP.HCM: 20k
    }

    // Ngoài TP. Hồ Chí Minh
    return 40000; // Phí ship ngoài TP.HCM: 40k
}

// Function to fetch provinces from API
async function fetchProvinces() {
    const data = await loadLocationData();
    return data.map(p => ({ id: p.code, name: p.name }));
}

// Function to fetch communes by province ID from API
async function fetchCommunesByProvinceId(provinceId) {
    const data = await loadLocationData();
    const province = data.find(p => p.code == provinceId);

    if (!province.wards) return [];
    return province.wards.map(w => ({ id: w.ward_code, name: w.name }));

}

async function calculateMembershipDiscount(cart, userTier) {
    if (!userTier || userTier.id === 'null') return 0;

    let totalDiscount = 0;
    for (const item of cart) {
        let itemCategory = item.category;
        if (!itemCategory) {
            try {
                const productSnap = await getDoc(doc(db, "products", item.id));
                if (productSnap.exists()) {
                    itemCategory = productSnap.data().category;
                    item.category = itemCategory;
                }
            } catch (e) { }
        }

        let subtotal = item.price * item.quantity;
        const catDiscPercent = getCategoryDiscountPercent(userTier, itemCategory || item);
        totalDiscount += (subtotal * catDiscPercent) / 100;
    }
    return Math.round(totalDiscount);
}

async function renderCart() {
    let cart = [];
    if (auth.currentUser) {
        const snap = await getDoc(doc(db, "carts", auth.currentUser.uid));
        if (snap.exists()) cart = snap.data().items || [];
    } else {
        cart = JSON.parse(localStorage.getItem('cart')) || [];
    }

    const cartItemsContainer = document.getElementById('cart-items-summary');
    const checkoutFormContainer = document.getElementById('checkout-form-container');
    const emptyMsg = document.getElementById('empty-cart-msg');
    const cartGrid = document.getElementById('cart-content');
    const priceBreakdownEl = document.getElementById('price-breakdown');

    if (cart.length === 0) {
        cartGrid.style.display = 'none';
        emptyMsg.style.display = 'block';
        return;
    }

    cartGrid.style.display = 'block';
    emptyMsg.style.display = 'none';

    // Đối chiếu tồn kho thực tế mới nhất từ Firestore cho toàn bộ sản phẩm trong giỏ (bao gồm cả SP quà tặng)
    const liveProductsMap = {};
    const uniqueIds = [...new Set(cart.map(i => i.isGift ? (i.realProductId || i.parentProductId || i.id) : i.id).filter(Boolean))];
    await Promise.all(uniqueIds.map(async (pid) => {
        try {
            const pSnap = await getDoc(doc(db, "products", pid));
            if (pSnap.exists()) liveProductsMap[pid] = pSnap.data();
        } catch (e) { }
    }));

    let hasStockIssue = false;
    let total = 0;
    const itemsHtml = cart.map((item, index) => {
        const lookupPid = item.isGift ? (item.realProductId || item.parentProductId || item.id) : item.id;
        const pData = liveProductsMap[lookupPid];
        let availableStock = Infinity;
        if (pData) {
            availableStock = (pData.isOutOfStock || pData.manualOutOfStock) ? 0 : Number(pData.stock ?? 0);
            if (item.color && Array.isArray(pData.colorVariants)) {
                const cv = pData.colorVariants.find(v => v.name === item.color);
                if (cv) availableStock = (cv.isOutOfStock || cv.manualOutOfStock) ? 0 : Number(cv.stock ?? availableStock);
            } else if (item.pattern && Array.isArray(pData.patternVariants)) {
                const pv = pData.patternVariants.find(v => v.name === item.pattern);
                if (pv) availableStock = (pv.isOutOfStock || pv.manualOutOfStock) ? 0 : Number(pv.stock ?? availableStock);
            } else if (pData.isCombo && Array.isArray(pData.comboVariants)) {
                const comboName = item.comboVariant || item.combo;
                const combov = comboName
                    ? pData.comboVariants.find(v => v.name === comboName)
                    : (pData.comboVariants.length === 1 ? pData.comboVariants[0] : null);
                if (combov) {
                    if (combov.isOutOfStock) availableStock = 0;
                    else if (combov.stock !== undefined && combov.stock !== null) availableStock = Number(combov.stock);
                }
            }
        }

        const isGift = Boolean(item.isGift);
        const isItemOutOfStock = !isGift && pData && availableStock <= 0;
        const isOverStock = !isGift && pData && !isItemOutOfStock && item.quantity > availableStock;
        if (isItemOutOfStock || isOverStock) hasStockIssue = true;

        const subtotal = isItemOutOfStock ? 0 : item.price * item.quantity;
        total += subtotal;
        const stockNoticeHtml = isItemOutOfStock
            ? `<div style="display:inline-block; margin-top:4px; padding:2px 8px; border-radius:999px; font-size:0.74rem; font-weight:700; background:#fef2f2; color:#dc2626; border:1px solid #fecaca;">Sản phẩm này đã hết hàng</div>`
            : (isOverStock
                ? `<div style="display:inline-block; margin-top:4px; padding:2px 8px; border-radius:999px; font-size:0.74rem; font-weight:700; background:#fffbeb; color:#b45309; border:1px solid #fde68a;">Kho chỉ còn ${availableStock} sản phẩm</div>`
                : '');

        // Giao diện thẻ quà tặng thông minh (Monochrome luxury, cho phép chọn nhiều mẫu quà khác nhau khi SL >= 2)
        if (isGift) {
            const allGiftVars = pData ? getProductAllVariants(pData) : [];
            const allowedGiftKeys = Array.isArray(item.allowedGiftVariants) ? item.allowedGiftVariants.filter(Boolean) : [];
            const eligibleGiftVars = allowedGiftKeys.length > 0
                ? allGiftVars.filter(v => isVariantEligibleForFlashSale(allowedGiftKeys, { type: v.type, name: v.name }))
                : allGiftVars;
            const canPickGift = item.allowGiftVariantChoice !== false && eligibleGiftVars.length > 1;
            const giftQty = Math.max(1, Number(item.quantity) || 1);

            let selections = Array.isArray(item.giftSelections) && item.giftSelections.length > 0
                ? item.giftSelections.filter(s => s && (Number(s.qty) || 0) > 0)
                : [];
            if (selections.length === 0 && (item.color || item.pattern || item.comboVariant)) {
                const vName = item.color || item.pattern || item.comboVariant;
                selections = [{
                    key: item.giftVariantKey || '',
                    name: vName,
                    imageUrl: item.image,
                    qty: giftQty
                }];
            }

            const selectedChipsHtml = selections.length > 0
                ? `<div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:8px;">
                    ${selections.map(s => `
                        <div style="display:inline-flex; align-items:center; gap:6px; background:#FFFFFF; border:1px solid #E4E4E7; border-radius:999px; padding:3px 10px 3px 4px; max-width:100%;">
                            <img src="${escapeHTML(s.imageUrl || item.image)}" alt="${escapeHTML(s.name)}" style="width:24px; height:24px; border-radius:999px; object-fit:cover; border:1px solid #F4F4F5; flex-shrink:0;">
                            <span style="font-size:0.78rem; font-weight:600; color:#111111; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:150px;">${escapeHTML(s.name)}</span>
                            <span style="font-size:0.72rem; font-weight:800; color:#FFFFFF; background:#111111; border-radius:999px; padding:1px 6px; flex-shrink:0;">&times;${s.qty}</span>
                        </div>
                    `).join('')}
                   </div>`
                : `<p class="summary-item-variant" style="margin-top:4px;">${escapeHTML(item.variant || 'Quà tặng kèm (0đ)')}</p>`;

            const pickBtnHtml = canPickGift
                ? `<button type="button" onclick="window.openCartGiftPicker(${index})" style="margin-top:10px; display:inline-flex; align-items:center; gap:6px; background:#111111; color:#FFFFFF; border:none; border-radius:999px; padding:7px 14px; font-size:0.76rem; font-weight:700; cursor:pointer; letter-spacing:0.2px; transition:opacity 0.15s;" onmouseover="this.style.opacity='0.86'" onmouseout="this.style.opacity='1'">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 12 20 22 4 22 4 12"/><rect x="2" y="7" width="20" height="5"/><line x1="12" y1="22" x2="12" y2="7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/></svg>
                        <span>${giftQty > 1 ? `Chọn ${giftQty} mẫu quà tùy ý` : 'Đổi mẫu quà'}</span>
                   </button>`
                : '';

            return `
                <div class="summary-item is-bogo-gift-item" style="display:flex; align-items:flex-start; gap:12px; background:#FAF9F6; border:1px solid #E5E2DC; border-radius:14px; padding:12px 14px; margin-bottom:10px;">
                    <img src="${escapeHTML(item.image)}" alt="${escapeHTML(item.name)}" class="summary-item-img" style="width:58px; height:58px; border-radius:10px; object-fit:cover; border:1px solid #EAE6DF; flex-shrink:0;">
                    <div class="summary-item-details" style="flex:1; min-width:0;">
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:3px;">
                            <span style="display:inline-flex; align-items:center; font-size:0.66rem; background:#111111; color:#FFFFFF; padding:2px 8px; border-radius:999px; font-weight:800; letter-spacing:0.4px; white-space:nowrap;">${escapeHTML(item.dealLabel ? item.dealLabel.toUpperCase() : 'QUÀ TẶNG')}</span>
                            <span style="display:inline-flex; align-items:center; font-size:0.7rem; background:#FFFFFF; color:#111111; border:1px solid #D4D4D8; padding:1px 8px; border-radius:999px; font-weight:700; white-space:nowrap;">Tặng ${giftQty} món</span>
                        </div>
                        <h4 style="margin:2px 0 0; font-size:0.9rem; font-weight:700; color:#111111; line-height:1.35;">${escapeHTML(item.name)}</h4>
                        ${selectedChipsHtml}
                        ${pickBtnHtml}
                    </div>
                    <div class="summary-item-price" style="flex-shrink:0; text-align:right; display:flex; flex-direction:column; align-items:flex-end; gap:6px;">
                        <p style="margin:0; color:#111111; font-weight:800; font-size:0.9rem; white-space:nowrap;">0đ</p>
                        <span style="font-size:0.7rem; color:#71717A; font-weight:600; white-space:nowrap;">Miễn phí</span>
                    </div>
                </div>
            `;
        }

        return `
            <div class="summary-item" style="${isItemOutOfStock ? 'opacity: 0.72;' : ''}">
                <img src="${item.image}" alt="${item.name}" class="summary-item-img" style="border-radius: 6px;">
                <div class="summary-item-details">
                    <h4 style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                        ${item.name}
                    </h4>
                    <p class="summary-item-variant">${item.variant || 'Mặc định'}</p>
                    ${stockNoticeHtml}
                    <div class="quantity-controls">
                        <button class="q-btn" onclick="window.changeQty(${index}, -1)">-</button>
                        <span class="qty-value">${item.quantity}</span>
                        <button class="q-btn" ${isItemOutOfStock || item.quantity >= availableStock ? 'disabled style="opacity:0.4; cursor:not-allowed;"' : ''} onclick="window.changeQty(${index}, 1)">+</button>
                    </div>
                </div>
                <div class="summary-item-price">
                    <p>${new Intl.NumberFormat('vi-VN').format(subtotal)}đ</p>
                    <button class="btn-remove-small" onclick="window.removeItem(${index})">Xóa</button>
                </div>
            </div>
        `;
    }).join('');

    const stockWarningBanner = hasStockIssue
        ? `<div style="padding: 10px 14px; margin-bottom: 12px; border-radius: 10px; background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; font-size: 0.85rem; font-weight: 600;">Có sản phẩm trong giỏ đã hết hàng hoặc vượt quá số lượng còn lại. Vui lòng điều chỉnh hoặc xóa trước khi đặt hàng.</div>`
        : '';
    cartItemsContainer.innerHTML = stockWarningBanner + itemsHtml;

    let discountAmount = 0;
    if (appliedCoupon) {
        const applicableTotal = await getCartItemCategoryTotal(cart, appliedCoupon.category);
        if (appliedCoupon.type === 'percent') {
            const rawDiscount = applicableTotal * appliedCoupon.value / 100;
            discountAmount = (appliedCoupon.maxDiscount && appliedCoupon.maxDiscount > 0)
                ? Math.min(rawDiscount, appliedCoupon.maxDiscount)
                : rawDiscount;
        } else {
            discountAmount = Math.min(appliedCoupon.value, applicableTotal);
        }
    }

    const shippingMethod = document.querySelector('input[name="shipping-method"]:checked')?.value || 'delivery';
    const selectedProvinceOption = document.getElementById('shipping-province')?.options[document.getElementById('shipping-province').selectedIndex];
    const selectedProvinceName = selectedProvinceOption ? selectedProvinceOption.text : '';
    let userTier = getMembershipTier(0);
    let membershipDiscountVal = 0;

    if (auth.currentUser) {
        const qOrders = query(collection(db, "orders"),
            where("userId", "==", auth.currentUser.uid));
        const orderSnaps = await getDocs(qOrders);
        let totalSpent = 0;
        orderSnaps.forEach(d => {
            if (['Đã hoàn thành', 'Hoàn thành'].includes(d.data().status)) {
                totalSpent += (d.data().totalAmount || 0);
            }
        });
        const memInfo = await fetchUserMembershipInfo(auth.currentUser); userTier = memInfo.tier;
        membershipDiscountVal = await calculateMembershipDiscount(cart, userTier);
    }

    const wardSelectEl = document.getElementById('cart-ward') || document.getElementById('ward');
    const selectedWardName = wardSelectEl && wardSelectEl.selectedIndex >= 0
        ? (wardSelectEl.options[wardSelectEl.selectedIndex]?.text || '')
        : '';
    const addressInputEl = document.getElementById('cart-address') || document.getElementById('address');
    const wardOrAddressText = `${selectedWardName} ${addressInputEl ? addressInputEl.value : ''}`.trim();

    let shippingFee = calculateShippingFee(shippingMethod, selectedProvinceName, wardOrAddressText);
    if (userTier && userTier.freeShipping) {
        shippingFee = 0;
    }

    let shippingLabel = 'Phí vận chuyển';
    if (shippingMethod === 'express_2h' || shippingMethod === 'express_4h') {
        shippingLabel = '<i class="ti ti-bolt-filled"></i> Phí giao nhanh 4 Giờ';
    } else if (shippingMethod === 'pickup') {
        shippingLabel = '<i class="ti ti-building-store"></i> Nhận tại cửa hàng';
    }

    const packagingOpt = getSelectedPackagingOption();
    const pkgInfo = getPackagingInfo(packagingOpt, cart, total, userTier);
    window.__tngLastPkgInfo = pkgInfo;

    const finalTotal = Math.max(0, total + shippingFee + pkgInfo.fee - discountAmount - membershipDiscountVal);

    priceBreakdownEl.innerHTML = `
        <div class="price-row"><span>Tạm tính (Gồm VAT)</span><span>${new Intl.NumberFormat('vi-VN').format(total)}đ</span></div>
        <div class="price-row"><span>${shippingLabel}</span><span>${shippingFee > 0 ? `${new Intl.NumberFormat('vi-VN').format(shippingFee)}đ` : '<span style="color: #9C7156; font-weight: 600;">0đ (Miễn phí)</span>'}</span></div>
        ${pkgInfo.option !== 'none' ? `<div class="price-row"><span>${pkgInfo.label}</span><span>${pkgInfo.fee > 0 ? `+${new Intl.NumberFormat('vi-VN').format(pkgInfo.fee)}đ` : '<span style="color: #9C7156; font-weight: 600;">0đ (Miễn phí)</span>'}</span></div>` : ''}
        ${discountAmount > 0 ? `<div class="price-row discount"><span>Mã giảm giá</span><span>-${new Intl.NumberFormat('vi-VN').format(discountAmount)}đ</span></div>` : ''}
        ${membershipDiscountVal > 0 ? `<div class="price-row discount"><span>Ưu đãi hạng ${userTier.name}</span><span>-${new Intl.NumberFormat('vi-VN').format(membershipDiscountVal)}đ</span></div>` : ''}
        <div class="price-row total"><span>Tổng thanh toán</span><span>${new Intl.NumberFormat('vi-VN').format(finalTotal)}đ</span></div>
    `;

    // Cập nhật giá hiển thị trên cụm chọn Gói quà / Túi giấy (nếu đã render)
    const bagFeeEl = document.getElementById('pkg-paper-bag-fee');
    const boxFeeEl = document.getElementById('pkg-gift-box-fee');
    const pkgHintEl = document.getElementById('pkg-threshold-hint');
    if (bagFeeEl) bagFeeEl.textContent = pkgInfo.paperBagFee > 0 ? `+${new Intl.NumberFormat('vi-VN').format(pkgInfo.paperBagFee)}đ` : 'Miễn phí';
    if (boxFeeEl) boxFeeEl.textContent = pkgInfo.giftBoxFee > 0 ? `+${new Intl.NumberFormat('vi-VN').format(pkgInfo.giftBoxFee)}đ` : 'Miễn phí';
    if (pkgHintEl) {
        pkgHintEl.textContent = pkgInfo.qualifiesFreeBox
            ? 'Đơn hàng đủ điều kiện Miễn phí gói hộp quà cao cấp + giấy gói, ruy băng & thiệp viết tay.'
            : (pkgInfo.isSaleOrder
                ? 'Đơn sale dưới 120.000đ: Túi giấy +15.000đ · Gói hộp quà cao cấp +20.000đ (Miễn phí từ 120.000đ).'
                : 'Đơn nhỏ dưới 120.000đ: Tặng miễn phí Túi giấy · Gói hộp quà cao cấp +20.000đ (Miễn phí từ 120.000đ).');
    }

    if (checkoutFormContainer) {
        renderCheckoutForm(checkoutFormContainer);
        fetchAvailableCoupons();
    }
}

export function updateShippingMethodOptions() {
    const group = document.getElementById('shipping-methods-group');
    if (!group) return;

    let selectedProvinceName = null;
    const provinceSelect = document.getElementById('shipping-province');
    if (window.tsProvince && window.tsProvince.getValue()) {
        const item = window.tsProvince.options[window.tsProvince.getValue()];
        if (item) selectedProvinceName = item.text;
    } else if (provinceSelect && provinceSelect.selectedIndex >= 0) {
        selectedProvinceName = provinceSelect.options[provinceSelect.selectedIndex]?.textContent;
    }

    const isHCM = isHCMProvince(selectedProvinceName);
    const currentChecked = document.querySelector('input[name="shipping-method"]:checked')?.value || 'delivery';
    let newSelected = currentChecked;

    if (!isHCM && newSelected === 'express_2h') {
        newSelected = 'delivery';
    }

    if (isHCM) {
        group.innerHTML = `
            <label class="shipping-method-option" style="display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; border: 1.5px solid ${newSelected === 'delivery' ? '#c2410c' : '#e2e8f0'}; border-radius: 8px; margin-bottom: 8px; background: ${newSelected === 'delivery' ? '#fffaf5' : '#fff'}; cursor: pointer; transition: all 0.2s;">
                <div style="display: flex; align-items: center; gap: 12px;">
                    <span style="width: 18px; height: 18px; border-radius: 50%; border: 2px solid ${newSelected === 'delivery' ? '#c2410c' : '#cbd5e1'}; background: ${newSelected === 'delivery' ? '#c2410c' : '#fff'}; display: flex; align-items: center; justify-content: center; flex-shrink: 0; box-sizing: border-box;">
                        ${newSelected === 'delivery' ? '<span style="width: 6px; height: 6px; border-radius: 50%; background: #ffffff;"></span>' : ''}
                    </span>
                    <div>
                        <strong style="color: #1e293b; font-size: 0.92rem;"><i class="ti ti-truck-delivery"></i> Giao thông thường nội thành</strong>
                        <div style="font-size: 0.78rem; color: #64748b; margin-top: 2px;">Nhận hàng trong 1-2 ngày làm việc</div>
                    </div>
                </div>
                <div style="font-weight: 700; color: #0284c7; white-space: nowrap; font-size: 0.95rem;">20.000đ</div>
                <input type="radio" name="shipping-method" value="delivery" ${newSelected === 'delivery' ? 'checked' : ''} style="display: none;">
            </label>

            <label class="shipping-method-option" style="display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; border: 1.5px solid ${newSelected === 'express_2h' ? '#c2410c' : '#fed7aa'}; border-radius: 8px; margin-bottom: 8px; background: ${newSelected === 'express_2h' ? '#fff7ed' : '#fffaf5'}; cursor: pointer; transition: all 0.2s;">
                <div style="display: flex; align-items: center; gap: 12px;">
                    <span style="width: 18px; height: 18px; border-radius: 50%; border: 2px solid ${newSelected === 'express_2h' ? '#c2410c' : '#cbd5e1'}; background: ${newSelected === 'express_2h' ? '#c2410c' : '#fff'}; display: flex; align-items: center; justify-content: center; flex-shrink: 0; box-sizing: border-box;">
                        ${newSelected === 'express_2h' ? '<span style="width: 6px; height: 6px; border-radius: 50%; background: #ffffff;"></span>' : ''}
                    </span>
                    <div>
                        <strong style="color: #c2410c; font-size: 0.92rem;"><i class="ti ti-bolt-filled"></i> Giao nhanh 4 Giờ (Hỏa tốc)</strong>
                        <div style="font-size: 0.78rem; color: #9a3412; margin-top: 2px;">Bán kính ≤ 6km từ 37 Nguyễn Duy: 30k · Hơn 6km: 40k (10h - 19h)</div>
                    </div>
                </div>
                <div style="font-weight: 700; color: #c2410c; white-space: nowrap; font-size: 0.95rem;">${(() => {
                    const wEl = document.getElementById('cart-ward') || document.getElementById('ward');
                    const wName = wEl && wEl.selectedIndex >= 0 ? (wEl.options[wEl.selectedIndex]?.text || '') : '';
                    const aEl = document.getElementById('cart-address') || document.getElementById('address');
                    const fee = isWithinExpress6km(`${wName} ${aEl ? aEl.value : ''}`) ? 30000 : 40000;
                    return `${new Intl.NumberFormat('vi-VN').format(fee)}đ`;
                })()}</div>
                <input type="radio" name="shipping-method" value="express_2h" ${newSelected === 'express_2h' ? 'checked' : ''} style="display: none;">
            </label>

            <label class="shipping-method-option" style="display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; border: 1.5px solid ${newSelected === 'pickup' ? '#c2410c' : '#e2e8f0'}; border-radius: 8px; background: ${newSelected === 'pickup' ? '#fffaf5' : '#fff'}; cursor: pointer; transition: all 0.2s;">
                <div style="display: flex; align-items: center; gap: 12px;">
                    <span style="width: 18px; height: 18px; border-radius: 50%; border: 2px solid ${newSelected === 'pickup' ? '#c2410c' : '#cbd5e1'}; background: ${newSelected === 'pickup' ? '#c2410c' : '#fff'}; display: flex; align-items: center; justify-content: center; flex-shrink: 0; box-sizing: border-box;">
                        ${newSelected === 'pickup' ? '<span style="width: 6px; height: 6px; border-radius: 50%; background: #ffffff;"></span>' : ''}
                    </span>
                    <div>
                        <strong style="color: #1e293b; font-size: 0.92rem;"><i class="ti ti-building-store"></i> Nhận tại cửa hàng</strong>
                        <div style="font-size: 0.78rem; color: #64748b; margin-top: 2px;">Số 37 Nguyễn Duy, P. Gia Định, TP.HCM</div>
                    </div>
                </div>
                <div style="font-weight: 700; color: #16a34a; white-space: nowrap; font-size: 0.95rem;">0đ</div>
                <input type="radio" name="shipping-method" value="pickup" ${newSelected === 'pickup' ? 'checked' : ''} style="display: none;">
            </label>
        `;
    } else {
        group.innerHTML = `
            <label class="shipping-method-option" style="display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; border: 1.5px solid ${newSelected === 'delivery' ? '#c2410c' : '#e2e8f0'}; border-radius: 8px; margin-bottom: 8px; background: ${newSelected === 'delivery' ? '#fffaf5' : '#fff'}; cursor: pointer; transition: all 0.2s;">
                <div style="display: flex; align-items: center; gap: 12px;">
                    <span style="width: 18px; height: 18px; border-radius: 50%; border: 2px solid ${newSelected === 'delivery' ? '#c2410c' : '#cbd5e1'}; background: ${newSelected === 'delivery' ? '#c2410c' : '#fff'}; display: flex; align-items: center; justify-content: center; flex-shrink: 0; box-sizing: border-box;">
                        ${newSelected === 'delivery' ? '<span style="width: 6px; height: 6px; border-radius: 50%; background: #ffffff;"></span>' : ''}
                    </span>
                    <div>
                        <strong style="color: #1e293b; font-size: 0.92rem;"><i class="ti ti-truck-delivery"></i> Giao hàng tiêu chuẩn toàn quốc</strong>
                        <div style="font-size: 0.78rem; color: #64748b; margin-top: 2px;">Giao hàng tận nơi toàn quốc (3-5 ngày)</div>
                    </div>
                </div>
                <div style="font-weight: 700; color: #0284c7; white-space: nowrap; font-size: 0.95rem;">40.000đ</div>
                <input type="radio" name="shipping-method" value="delivery" ${newSelected === 'delivery' ? 'checked' : ''} style="display: none;">
            </label>

            <label class="shipping-method-option" style="display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; border: 1.5px solid ${newSelected === 'pickup' ? '#c2410c' : '#e2e8f0'}; border-radius: 8px; background: ${newSelected === 'pickup' ? '#fffaf5' : '#fff'}; cursor: pointer; transition: all 0.2s;">
                <div style="display: flex; align-items: center; gap: 12px;">
                    <span style="width: 18px; height: 18px; border-radius: 50%; border: 2px solid ${newSelected === 'pickup' ? '#c2410c' : '#cbd5e1'}; background: ${newSelected === 'pickup' ? '#c2410c' : '#fff'}; display: flex; align-items: center; justify-content: center; flex-shrink: 0; box-sizing: border-box;">
                        ${newSelected === 'pickup' ? '<span style="width: 6px; height: 6px; border-radius: 50%; background: #ffffff;"></span>' : ''}
                    </span>
                    <div>
                        <strong style="color: #1e293b; font-size: 0.92rem;"><i class="ti ti-building-store"></i> Nhận tại cửa hàng</strong>
                        <div style="font-size: 0.78rem; color: #64748b; margin-top: 2px;">Số 37 Nguyễn Duy, P. Gia Định, TP.HCM</div>
                    </div>
                </div>
                <div style="font-weight: 700; color: #16a34a; white-space: nowrap; font-size: 0.95rem;">0đ</div>
                <input type="radio" name="shipping-method" value="pickup" ${newSelected === 'pickup' ? 'checked' : ''} style="display: none;">
            </label>
        `;
    }

    group.querySelectorAll('input[name="shipping-method"]').forEach(radio => {
        radio.addEventListener('change', () => {
            updateShippingMethodOptions();
            renderCart();
        });
    });
}

window.useSavedAddress = async (index) => {
    const addr = savedAddressesLocal[index];
    if (!addr) return;

    const nameInp = document.getElementById('shipping-name');
    const phoneInp = document.getElementById('shipping-phone');
    const addressInp = document.getElementById('shipping-address');
    const provinceSelect = document.getElementById('shipping-province');
    const wardSelect = document.getElementById('shipping-ward');

    if (nameInp) nameInp.value = addr.fullName || '';
    if (phoneInp) phoneInp.value = addr.phone || '';
    if (addressInp) addressInp.value = addr.address || '';

    if (provinceSelect) {
        if (window.tsProvince) {
            window.tsProvince.setValue(addr.provinceId, true);
        } else {
            provinceSelect.value = addr.provinceId;
        }

        wardSelect.innerHTML = '<option value="">-- Đang tải Phường/Xã --</option>';
        if (window.tsWard) {
            window.tsWard.clear(true);
            window.tsWard.clearOptions();
            window.tsWard.disable();
        }

        const communes = await fetchCommunesByProvinceId(addr.provinceId);

        if (window.tsWard) {
            window.tsWard.addOption({ value: '', text: '-- Chọn Phường/Xã --' });
            communes.forEach(c => window.tsWard.addOption({ value: c.id, text: c.name }));
            window.tsWard.setValue(addr.wardId, true);
            window.tsWard.enable();
        } else {
            wardSelect.innerHTML = '<option value="">-- Chọn Phường/Xã --</option>';
            communes.forEach(c => {
                wardSelect.innerHTML += `<option value="${c.id}" ${c.id == addr.wardId ? 'selected' : ''}>${c.name}</option>`;
            });
            wardSelect.disabled = false;
        }
        updateShippingMethodOptions();
        renderCart(); // Cập nhật phí ship dựa trên tỉnh thành mới
        showToast("Đã áp dụng địa chỉ từ sổ địa chỉ");
    }
}

async function renderCheckoutForm(container) {
    // Kiểm tra xem một phần tử đặc trưng của form đã tồn tại chưa thay vì kiểm tra innerHTML
    if (document.getElementById('shipping-name')) return;

    // Lấy thông tin user hiện tại nếu có login để auto-fill
    let userData = { displayName: '', email: '', phone: '' };
    if (auth.currentUser) {
        const userSnap = await getDoc(doc(db, "users", auth.currentUser.uid));
        if (userSnap.exists()) {
            const d = userSnap.data();
            userData = {
                displayName: auth.currentUser.displayName || d.displayName || '',
                email: auth.currentUser.email || d.email || '',
                phone: d.phone || auth.currentUser.phoneNumber || ''
            };
        }
    }

    let savedAddressesHtml = '';
    if (auth.currentUser) {
        const userSnap = await getDoc(doc(db, "users", auth.currentUser.uid));
        savedAddressesLocal = userSnap.exists() ? (userSnap.data().addresses || []) : [];
        if (savedAddressesLocal.length > 0) {
            savedAddressesHtml = `
                <div class="saved-addresses-selector" style="margin-bottom: 20px;">
                    <label style="font-size: 0.8rem; color: #888; margin-bottom: 10px; display: block;">Sử dụng địa chỉ đã lưu:</label>
                    <div class="address-tags-container" style="display: flex; gap: 10px; overflow-x: auto; padding-bottom: 10px;">
                        ${savedAddressesLocal.map((addr, idx) => `
                            <div class="address-tag" onclick="window.useSavedAddress(${idx})" style="background: #f9f9f9; border: 1px solid #ddd; padding: 10px; border-radius: 8px; min-width: 180px; cursor: pointer; font-size: 0.75rem; transition: 0.2s;">
                                <strong>${addr.fullName}</strong><br>${addr.phone}<br><small style="color: #666;">${addr.address}</small>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
        }
    }

    container.innerHTML = `
        <div class="checkout-section">
            <h3 class="checkout-title">Billing information | Thông tin thanh toán</h3>
            ${savedAddressesHtml}
            <div class="form-row">
                <div class="form-group"><label>Full Name *</label><input type="text" id="shipping-name" value="${userData.displayName}" required></div>
                <div class="form-group"><label>Email Address</label><input type="email" id="shipping-email" value="${userData.email}"></div>
            </div>
            <div class="form-group"><label>Phone Number *</label><input type="tel" id="shipping-phone" value="${userData.phone}" required></div>
            <div class="form-group">
                <label>Province / City | Tỉnh thành *</label>
                <select id="shipping-province" required>
                    <option value="">-- Chọn tỉnh thành --</option>
                </select>
            </div>
            <div class="form-row">
                <div class="form-group">
                    <label>Ward | Phường / Xã *</label>
                    <select id="shipping-ward" required disabled>
                        <option value="">-- Chọn Phường/Xã --</option>
                    </select>
                </div>
            </div>
            <div class="form-group"><label>Shipping Address | Địa chỉ nhận hàng *</label><input type="text" id="shipping-address" required></div>
            
            <div id="cart-noel-giftwrap-box" style="margin-bottom: 14px; padding: 14px; border-radius: 14px; background: #FAF8F5; border: 1px solid #E8E1D8;">
                <div style="font-weight: 700; font-size: 0.92rem; color: #2B2928; margin-bottom: 4px; display: flex; align-items: center; gap: 6px;">
                    <i class="ti ti-gift"></i> Tùy chọn Đóng gói &amp; Gói quà
                </div>
                <div id="pkg-threshold-hint" style="font-size: 0.78rem; color: #6E665D; margin-bottom: 10px; line-height: 1.5;">
                    Miễn phí gói hộp quà cao cấp + ruy băng &amp; thiệp cho đơn từ 120.000đ (hoặc hội viên Gốm Men / Gốm Độc Bản).
                </div>
                <div style="display: flex; flex-direction: column; gap: 8px;">
                    <label style="display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border-radius: 10px; background: #FFFFFF; border: 1px solid ${getSelectedPackagingOption() === 'none' ? '#111111' : '#E8E1D8'}; cursor: pointer; font-size: 0.85rem;">
                        <span style="display:flex; align-items:center; gap:8px;">
                            <input type="radio" name="cart-packaging-opt" value="none" ${getSelectedPackagingOption() === 'none' ? 'checked' : ''} onchange="window.setCartPackagingOption('none')">
                            <span>Đóng gói chống sốc tiêu chuẩn</span>
                        </span>
                        <strong style="color: #6E665D;">0đ</strong>
                    </label>
                    <label style="display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border-radius: 10px; background: #FFFFFF; border: 1px solid ${getSelectedPackagingOption() === 'paper_bag' ? '#111111' : '#E8E1D8'}; cursor: pointer; font-size: 0.85rem;">
                        <span style="display:flex; align-items:center; gap:8px;">
                            <input type="radio" name="cart-packaging-opt" value="paper_bag" ${getSelectedPackagingOption() === 'paper_bag' ? 'checked' : ''} onchange="window.setCartPackagingOption('paper_bag')">
                            <span>Thêm túi giấy Tiệm Nhà Gốm</span>
                        </span>
                        <strong id="pkg-paper-bag-fee" style="color: #2B2928;">${(window.__tngLastPkgInfo?.paperBagFee || 0) > 0 ? `+${new Intl.NumberFormat('vi-VN').format(window.__tngLastPkgInfo.paperBagFee)}đ` : 'Miễn phí'}</strong>
                    </label>
                    <label style="display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border-radius: 10px; background: #FFFFFF; border: 1px solid ${getSelectedPackagingOption() === 'gift_box' ? '#111111' : '#E8E1D8'}; cursor: pointer; font-size: 0.85rem;">
                        <span style="display:flex; align-items:center; gap:8px;">
                            <input type="radio" name="cart-packaging-opt" value="gift_box" ${getSelectedPackagingOption() === 'gift_box' ? 'checked' : ''} onchange="window.setCartPackagingOption('gift_box')">
                            <span>Gói hộp quà cao cấp + giấy xịn, ruy băng &amp; thiệp</span>
                        </span>
                        <strong id="pkg-gift-box-fee" style="color: #2B2928;">${(window.__tngLastPkgInfo?.giftBoxFee || 0) > 0 ? `+${new Intl.NumberFormat('vi-VN').format(window.__tngLastPkgInfo.giftBoxFee)}đ` : 'Miễn phí'}</strong>
                    </label>
                </div>
            </div>

            <div class="form-group">
                <label style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                    <span>Order Note | Ghi chú đơn hàng &amp; Thiệp quà tặng</span>
                    ${localStorage.getItem('tng_noel_gift_note') ? `<span style="background:#FAF8F5; color:#2B2928; border:1px solid #E8CCB2; padding:2px 10px; border-radius:999px; font-size:0.75rem; font-weight:700;"><i class="ti ti-gift"></i> Đã đính kèm lời chúc thiệp quà tặng</span>` : ''}
                </label>
                <textarea id="order-note" rows="3" placeholder="Ghi chú giao hàng hoặc nhắn nội dung lời chúc để Tiệm viết tay lên thiệp quà tặng...">${(localStorage.getItem('tng_noel_gift_note') || '').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</textarea>
            </div>
            
            <div class="form-group">
                <label>Delivery Method | Phương thức nhận hàng</label>
                <div class="radio-group" id="shipping-methods-group">
                    <!-- Được render tự động bởi updateShippingMethodOptions -->
                </div>
            </div>
            ${auth.currentUser ? `
            <div class="form-group" style="margin-top: 15px;">
                <label class="checkbox-container">Lưu địa chỉ này vào sổ địa chỉ để dùng lần sau
                    <input type="checkbox" id="save-address-checkbox">
                    <span class="checkmark"></span>
                </label>
            </div>` : ''}
        </div>

        <div class="checkout-section">
            <h3 class="checkout-title">Payment method | Thanh toán</h3>
            <div class="radio-group">
                <label class="radio-container">Cash on Delivery ( COD )
                    <input type="radio" name="payment-method" value="COD" checked>
                    <span class="radio-checkmark"></span>
                </label>
                <label class="radio-container">Bank transfer | Chuyển khoản
                    <input type="radio" name="payment-method" value="bank_transfer">
                    <span class="radio-checkmark"></span>
                </label>
                <!-- Tạm thời ẩn thanh toán VNPay -->
                <label class="radio-container" style="display: none;">Thanh toán qua VNPay
                    <input type="radio" name="payment-method" value="vnpay">
                    <span class="radio-checkmark"></span>
                </label>
            </div>
            <div id="bank-transfer-info" class="bank-transfer-card" style="display: none;">
                <div class="bank-card-header">
                    <span class="bank-badge">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>
                        Vietcombank (VCB)
                    </span>
                    <span style="font-size: 0.78rem; color: #888; font-weight: 500;">Chuyển nhanh Napas 24/7</span>
                </div>
                <div class="bank-row">
                    <span class="bank-row-label">Số tài khoản:</span>
                    <span class="bank-row-val">
                        <strong style="font-family: monospace; font-size: 1.05rem; letter-spacing: 0.5px; color: #000;">1059447798</strong>
                        <button type="button" class="bank-copy-btn" onclick="window.copyBankAcc('1059447798', this)">Sao chép</button>
                    </span>
                </div>
                <div class="bank-row">
                    <span class="bank-row-label">Chủ tài khoản:</span>
                    <span class="bank-row-val" style="font-size: 0.82rem;">HO KINH DOANH TIEM NHA GOM</span>
                </div>
                <div class="bank-row">
                    <span class="bank-row-label">Chi nhánh:</span>
                    <span class="bank-row-val" style="font-size: 0.8rem; color: #666;">VCB Tân Bình - PGD ETOWN</span>
                </div>
                <div class="bank-transfer-hint">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="flex-shrink:0; margin-top: 1px;"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
                    <span>Khi nhấn "Đặt hàng", bạn sẽ được chuyển sang <strong>Cổng thanh toán ApiPay</strong> với mã VietQR tự động điền sẵn số tiền và mã đơn hàng. Đơn hàng sẽ tự động xác nhận ngay khi chuyển khoản thành công.</span>
                </div>
            </div>
        </div>
    `;

    // Render danh sách phương thức giao hàng ban đầu
    updateShippingMethodOptions();

    const provinceSelect = document.getElementById('shipping-province');
    const wardSelect = document.getElementById('shipping-ward');

    // Populate provinces
    provinceSelect.innerHTML = '<option value="">-- Đang tải tỉnh thành --</option>';
    const provinces = await fetchProvinces();
    provinceSelect.innerHTML = '<option value="">-- Chọn tỉnh thành --</option>';
    provinces.forEach(p => {
        provinceSelect.innerHTML += `<option value="${p.id}">${p.name}</option>`;
    });

    if (window.TomSelect) {
        if (window.tsProvince) window.tsProvince.destroy();
        if (window.tsWard) window.tsWard.destroy();

        window.tsProvince = new TomSelect('#shipping-province', {
            create: false,
            sortField: { field: "text", direction: "asc" }
        });
        window.tsWard = new TomSelect('#shipping-ward', {
            create: false,
            sortField: { field: "text", direction: "asc" }
        });

        window.tsProvince.on('change', async (provinceId) => {
            if (window.tsWard) {
                window.tsWard.clear(true);
                window.tsWard.clearOptions();
                window.tsWard.disable();
            }
            if (provinceId) {
                const communes = await fetchCommunesByProvinceId(provinceId);
                if (window.tsWard) {
                    window.tsWard.addOption({ value: '', text: '-- Chọn Phường/Xã --' });
                    communes.forEach(c => window.tsWard.addOption({ value: c.id, text: c.name }));
                    window.tsWard.enable();
                }
            }
            updateShippingMethodOptions();
            renderCart();
        });
    }

    // Logic xử lý chọn Tỉnh -> Hiện Phường/Xã (Fallback)
    provinceSelect?.addEventListener('change', async (e) => {
        const provinceId = e.target.value;

        if (window.tsWard) {
            window.tsWard.clear(true);
            window.tsWard.clearOptions();
            window.tsWard.disable();
        } else {
            wardSelect.innerHTML = '<option value="">-- Đang tải Phường/Xã --</option>';
            wardSelect.disabled = true;
        }

        if (provinceId) {
            const communes = await fetchCommunesByProvinceId(provinceId);
            if (window.tsWard) {
                window.tsWard.addOption({ value: '', text: '-- Chọn Phường/Xã --' });
                communes.forEach(c => window.tsWard.addOption({ value: c.id, text: c.name }));
                window.tsWard.enable();
            } else {
                wardSelect.innerHTML = '<option value="">-- Chọn Phường/Xã --</option>';
                communes.forEach(c => {
                    wardSelect.innerHTML += `<option value="${c.id}">${c.name}</option>`;
                });
                wardSelect.disabled = false;
            }
        } else {
            if (!window.tsWard) {
                wardSelect.innerHTML = '<option value="">-- Chọn Phường/Xã --</option>';
            }
        }
        updateShippingMethodOptions();
        renderCart(); // Cập nhật phí ship
    });

    // Lắng nghe thay đổi phương thức thanh toán để hiện thông báo bank transfer
    container.querySelectorAll('input[name="payment-method"]').forEach(radio => {
        radio.addEventListener('change', (e) => {
            const infoBox = document.getElementById('bank-transfer-info');
            if (infoBox) infoBox.style.display = e.target.value === 'bank_transfer' ? 'block' : 'none';
        });
    });
}

window.copyBankAcc = (acc, btn) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(acc).then(() => {
            const originalText = btn.innerText;
            btn.innerText = 'Đã chép ✓';
            btn.style.background = '#28a745';
            btn.style.color = '#fff';
            btn.style.borderColor = '#28a745';
            setTimeout(() => {
                btn.innerText = originalText;
                btn.style.background = '';
                btn.style.color = '';
                btn.style.borderColor = '';
            }, 1800);
        }).catch(() => {
            prompt('Số tài khoản Vietcombank:', acc);
        });
    } else {
        prompt('Số tài khoản Vietcombank:', acc);
    }
};

async function fetchAvailableCoupons() {
    const listContainer = document.getElementById('coupons-list-render');
    if (!listContainer) return;

    try {
        const q = query(collection(db, "coupons"), orderBy("createdAt", "desc"));
        const snap = await getDocs(q);
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const validCoupons = [];
        snap.forEach(doc => {
            const data = doc.data();
            const id = doc.id;

            // Kiểm tra hạn sử dụng
            if (data.expiryDate && new Date(data.expiryDate) < today) return;
            // Kiểm tra lượt dùng
            if (data.limit > 0 && (data.usedCount || 0) >= data.limit) return;
            // Kiểm tra mã gán riêng cho tài khoản khác
            const effUid = sessionStorage.getItem('tng_effective_uid') || (auth.currentUser ? auth.currentUser.uid : null);
            if (data.assignedTo && (!auth.currentUser || (data.assignedTo !== auth.currentUser.uid && data.assignedTo !== effUid))) return;
            // Không hiển thị voucher tặng người thân trong danh sách khả dụng công khai - người nhận phải nhập thủ công
            if (data.assignedBy || data.forNewCustomerOnly || (data.isAutoGenerated && !data.assignedTo)) return;

            validCoupons.push({ id, ...data });
        });

        if (validCoupons.length === 0) {
            document.getElementById('available-coupons-container').style.display = 'none';
            return;
        }

        document.getElementById('available-coupons-container').style.display = 'block';

        listContainer.innerHTML = validCoupons.map(c => {
            const valueStr = c.type === 'percent' ? `${c.value}%` : `${new Intl.NumberFormat('vi-VN').format(c.value)}đ`;
            const minOrderStr = `cho đơn tối thiểu ${new Intl.NumberFormat('vi-VN').format(c.minOrder || 0)}đ`;
            const maxDiscountStr = (c.type === 'percent' && c.maxDiscount > 0) ? `, tối đa ${new Intl.NumberFormat('vi-VN').format(c.maxDiscount)}đ` : '';
            const summaryText = `Giảm ${valueStr} ${minOrderStr}${maxDiscountStr}`;
            const isActive = appliedCoupon && appliedCoupon.code === c.id;

            return `
                <div class="coupon-card ${isActive ? 'active' : ''}" onclick="window.selectCoupon('${c.id}')" style="display: flex; justify-content: space-between; align-items: center; padding: 10px; border-radius: 8px; border: 1px solid ${isActive ? 'var(--primary-color, #2c3e50)' : '#e0e0e0'}; background: ${isActive ? '#f4f6f8' : '#fff'}; cursor: pointer; transition: all 0.2s; text-align: left; margin-bottom: 5px;" onmouseover="this.style.borderColor='var(--primary-color, #2c3e50)';" onmouseout="this.style.borderColor='${isActive ? 'var(--primary-color, #2c3e50)' : '#e0e0e0'}';">
                    <div class="coupon-info" style="flex: 1; padding-right: 10px;">
                        <h5 style="margin: 0 0 4px 0; font-size: 0.85rem; font-weight: 600; color: #333;">${c.name || 'Mã giảm giá'}</h5>
                        <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 2px;">
                            <code style="font-family: monospace; font-size: 0.8rem; font-weight: 700; color: #2c3e50; background: #eef2f5; padding: 1px 5px; border-radius: 4px; border: 1px dashed #ced4da;">${c.id}</code>
                        </div>
                        <p style="font-size: 0.75rem; color: #666; margin: 3px 0 2px 0;">${summaryText}</p>
                        ${c.expiryDate ? `<p style="color: #e74c3c; font-size: 0.65rem; margin: 0;">HSD: ${new Date(c.expiryDate).toLocaleDateString('vi-VN')}</p>` : '<p style="color: #27ae60; font-size: 0.65rem; margin: 0;">Không giới hạn HSD</p>'}
                    </div>
                    <div class="btn-use-coupon" style="white-space: nowrap; font-size: 0.75rem; font-weight: 600; color: ${isActive ? '#fff' : '#2c3e50'}; background: ${isActive ? 'var(--primary-color, #2c3e50)' : '#f0f2f5'}; border: 1px solid ${isActive ? 'var(--primary-color, #2c3e50)' : '#e0e0e0'}; padding: 5px 12px; border-radius: 999px; transition: all 0.2s;">
                        ${isActive ? 'Đang dùng' : 'Dùng ngay'}
                    </div>
                </div>
            `;
        }).join('');
    } catch (e) { console.error("Lỗi tải mã giảm giá:", e); }
}

async function getCartItemCategoryTotal(cart, targetCategory) {
    if (!targetCategory || targetCategory === 'all') {
        return cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    }

    let total = 0;
    for (const item of cart) {
        let itemCategory = item.category;
        if (!itemCategory) {
            try {
                const productRef = doc(db, "products", item.id);
                const productSnap = await getDoc(productRef);
                if (productSnap.exists()) {
                    itemCategory = productSnap.data().category;
                    item.category = itemCategory;
                }
            } catch (err) {
                console.error("Lỗi lấy danh mục sản phẩm:", err);
            }
        }
        if (itemCategory === targetCategory) {
            total += item.price * item.quantity;
        }
    }
    return total;
}

window.selectCoupon = (code) => {
    const input = document.getElementById('coupon-input');
    if (input) {
        input.value = code;
        window.applyCoupon();
    }
};

// Đưa các hàm ra phạm vi window để gọi được từ HTML (do dùng type="module")
window.applyCoupon = async () => {
    const input = document.getElementById('coupon-input');
    const code = input.value.trim().toUpperCase();

    if (!code) {
        appliedCoupon = null;
        renderCart();
        return;
    }

    try {
        const couponSnap = await getDoc(doc(db, "coupons", code));
        if (couponSnap.exists()) {
            const data = couponSnap.data();

            // Lấy subtotal hiện tại của giỏ hàng
            let cart = [];
            if (auth.currentUser) {
                const snap = await getDoc(doc(db, "carts", auth.currentUser.uid));
                cart = snap.data()?.items || [];
            } else {
                cart = JSON.parse(localStorage.getItem('cart')) || [];
            }
            const subtotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);

            // Kiểm tra ngày hết hạn
            if (data.expiryDate) {
                const expiry = new Date(data.expiryDate);
                const today = new Date();
                today.setHours(0, 0, 0, 0); // Chỉ so sánh ngày, không so sánh giờ
                if (expiry < today) {
                    showToast("Mã giảm giá này đã hết hạn", "error");
                    appliedCoupon = null;
                    renderCart();
                    return;
                }
            }

            // Bắt buộc đăng nhập để sử dụng mã ưu đãi
            if (!auth.currentUser) {
                showToast("Vui lòng đăng nhập để sử dụng mã ưu đãi này.", "error");
                appliedCoupon = null;
                renderCart();
                return;
            }

            // Kiểm tra mã ưu đãi dành riêng cho cá nhân
            const effUidCoupon = sessionStorage.getItem('tng_effective_uid') || auth.currentUser.uid;
            if (data.assignedTo && data.assignedTo !== auth.currentUser.uid && data.assignedTo !== effUidCoupon) {
                showToast("Mã ưu đãi này dành riêng cho tài khoản khác.", "error");
                appliedCoupon = null;
                renderCart();
                return;
            }

            // Kiểm tra giới hạn 1 lần sử dụng cho mỗi khách hàng (Thành viên)
            const qUsed = query(
                collection(db, "orders"),
                where("userId", "==", auth.currentUser.uid),
                where("couponCode", "==", code),
                limit(1)
            );
            const usedSnap = await getDocs(qUsed);
            if (!usedSnap.empty) {
                showToast("Bạn đã sử dụng mã giảm giá này cho một đơn hàng trước đó", "error");
                appliedCoupon = null;
                renderCart();
                return;
            }

            // Kiểm tra giới hạn số lần sử dụng
            if (data.limit > 0 && (data.usedCount || 0) >= data.limit) {
                showToast("Mã giảm giá này đã hết lượt sử dụng", "error");
                appliedCoupon = null;
                renderCart();
                return;
            }

            // Kiểm tra voucher dành cho người thân (không cho phép chính chủ tự áp dụng cho chính mình)
            if (data.assignedBy && auth.currentUser && (data.assignedBy === auth.currentUser.uid || data.assignedBy === effUidCoupon)) {
                showToast("Mã ưu đãi này là quà tặng dành cho người thân/bạn bè. Bạn hãy gửi mã cho người thân sử dụng nhé!", "error");
                appliedCoupon = null;
                renderCart();
                return;
            }

            // Kiểm tra voucher dành cho người thân (khách mới chưa từng mua hàng)
            if (data.forNewCustomerOnly) {
                const phoneInput = document.getElementById('shipping-phone')?.value.trim();
                const checkId = auth.currentUser ? auth.currentUser.uid : (phoneInput ? formatPhoneNumber(phoneInput) : null);
                if (!checkId) {
                    showToast("Vui lòng đăng nhập hoặc điền Số điện thoại nhận hàng để sử dụng mã này.", "error");
                    appliedCoupon = null;
                    renderCart();
                    return;
                }
                const qPastOrders = query(collection(db, "orders"), where(auth.currentUser ? "userId" : "shippingAddress.phone", "==", checkId), limit(1));
                const pastOrderSnap = await getDocs(qPastOrders);
                if (!pastOrderSnap.empty) {
                    showToast("Mã ưu đãi này chỉ áp dụng cho khách hàng chưa từng mua hàng tại Tiệm Nhà Gốm.", "error");
                    appliedCoupon = null;
                    renderCart();
                    return;
                }
            }

            const applicableTotal = await getCartItemCategoryTotal(cart, data.category);

            if (data.category && data.category !== 'all' && applicableTotal === 0) {
                showToast(`Mã giảm giá này chỉ áp dụng cho sản phẩm thuộc danh mục: ${data.category}`, "error");
                appliedCoupon = null;
            } else if (applicableTotal < data.minOrder) {
                if (data.category && data.category !== 'all') {
                    showToast(`Tổng tiền các sản phẩm thuộc danh mục "${data.category}" phải tối thiểu ${new Intl.NumberFormat('vi-VN').format(data.minOrder)}đ`, "error");
                } else {
                    showToast(`Đơn hàng tối thiểu ${new Intl.NumberFormat('vi-VN').format(data.minOrder)}đ để dùng mã này`, "error");
                }
                appliedCoupon = null;
            } else {
                appliedCoupon = { code, ...data };
                showToast(`Đã áp dụng mã giảm giá ${code}`);
            }
        } else {
            showToast("Mã giảm giá không hợp lệ hoặc đã hết hạn", "error");
            appliedCoupon = null;
        }
        renderCart();
        fetchAvailableCoupons(); // Cập nhật lại danh sách để hiện trạng thái active và chạy animation

        // Thêm hiệu ứng nhịp đập cho phần tổng tiền khi giá thay đổi
        const priceEl = document.getElementById('total-price');
        if (priceEl) {
            priceEl.classList.add('heartbeat-anim');
            setTimeout(() => priceEl.classList.remove('heartbeat-anim'), 400);
        }
    } catch (e) {
        showToast("Lỗi hệ thống khi kiểm tra mã", "error");
    }
};

async function syncCartGiftForProduct(cart, productId) {
    if (!productId) return cart;
    try {
        const fsSettings = await fetchFlashSaleSettings();
        const fsInfo = getProductFlashSaleInfo({ id: productId }, productId, fsSettings);
        if (!fsInfo || !fsInfo.isRunning || fsInfo.isSoldOut || !fsInfo.isBogo) {
            return cart;
        }
        const buyQty = fsInfo.buyQty || 1;
        const getQty = fsInfo.getQty || 1;
        const dealLabelText = fsInfo.isB2G1 ? 'Mua 2 Tặng 1' : 'Mua 1 Tặng 1';
        const eligibleItems = cart.filter(it => !it.isGift && it.id === productId && isVariantEligibleForFlashSale(fsInfo.appliedVariants, {
            color: it.color || null,
            pattern: it.pattern || null,
            comboVariant: it.comboVariant || it.combo || null,
            variant: it.variant || null
        }));
        const totalEligibleQty = eligibleItems.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);
        const expectedGiftQty = Math.floor(totalEligibleQty / buyQty) * getQty;
        const giftPid = fsInfo.giftProductId || productId;
        const giftCartId = `gift_${giftPid}_for_${productId}`;
        const existingGiftIdx = cart.findIndex(g => g.id === giftCartId || (g.isGift && g.parentProductId === productId));

        if (expectedGiftQty > 0) {
            if (existingGiftIdx > -1) {
                const eg = cart[existingGiftIdx];
                eg.quantity = expectedGiftQty;
                eg.dealType = fsInfo.dealType;
                eg.dealLabel = dealLabelText;
                eg.buyQty = buyQty;
                eg.getQty = getQty;
                if (Array.isArray(eg.giftSelections) && eg.giftSelections.length > 0) {
                    const curSum = eg.giftSelections.reduce((s, x) => s + (Number(x.qty) || 0), 0);
                    if (expectedGiftQty > curSum) {
                        eg.giftSelections[0].qty = (Number(eg.giftSelections[0].qty) || 0) + (expectedGiftQty - curSum);
                    } else if (expectedGiftQty < curSum) {
                        let excess = curSum - expectedGiftQty;
                        for (let i = eg.giftSelections.length - 1; i >= 0 && excess > 0; i--) {
                            const take = Math.min(eg.giftSelections[i].qty, excess);
                            eg.giftSelections[i].qty -= take;
                            excess -= take;
                            if (eg.giftSelections[i].qty <= 0) eg.giftSelections.splice(i, 1);
                        }
                    }
                } else if (eg.giftVariantKey) {
                    eg.giftSelections = [{
                        key: eg.giftVariantKey,
                        type: eg.color ? 'color' : (eg.pattern ? 'pattern' : (eg.comboVariant ? 'combo' : '')),
                        name: eg.color || eg.pattern || eg.comboVariant || 'Mặc định',
                        imageUrl: eg.image || '',
                        qty: expectedGiftQty
                    }];
                }
            } else if (eligibleItems.length > 0) {
                const refItem = eligibleItems[0];
                let giftName = `${refItem.name} (Quà tặng ${dealLabelText})`;
                let giftImage = refItem.image;
                let giftData = null;
                try {
                    const giftSnap = await getDoc(doc(db, "products", giftPid));
                    if (giftSnap.exists()) {
                        giftData = giftSnap.data();
                        giftName = `${giftData.name} (Quà tặng ${dealLabelText})`;
                        giftImage = giftData.thumbUrl || giftData.imageUrl || refItem.image;
                    }
                } catch (e) { /* ignore */ }

                const allGiftVars = giftData ? getProductAllVariants(giftData) : [];
                const allowedGiftKeys = Array.isArray(fsInfo.giftVariants)
                    ? fsInfo.giftVariants.filter(Boolean)
                    : (fsInfo.giftVariant ? [fsInfo.giftVariant] : []);
                const eligibleGiftVars = allowedGiftKeys.length > 0
                    ? allGiftVars.filter(v => isVariantEligibleForFlashSale(allowedGiftKeys, { type: v.type, name: v.name }))
                    : allGiftVars;
                const allowGiftVariantChoice = eligibleGiftVars.length > 1;
                const chosenGiftVar = eligibleGiftVars.length > 0
                    ? (eligibleGiftVars.find(v => (v.stock || 0) > 0) || eligibleGiftVars[0])
                    : null;
                if (chosenGiftVar?.imageUrl) giftImage = chosenGiftVar.imageUrl;

                cart.push({
                    id: giftCartId,
                    realProductId: giftPid,
                    name: giftName,
                    price: 0,
                    originalPrice: giftData?.price || refItem.price,
                    image: giftImage,
                    quantity: expectedGiftQty,
                    variant: chosenGiftVar ? `Quà tặng (0đ) · ${chosenGiftVar.name}` : 'Quà tặng kèm (0đ)',
                    giftVariantKey: chosenGiftVar ? chosenGiftVar.key : '',
                    giftSelections: chosenGiftVar ? [{
                        key: chosenGiftVar.key,
                        type: chosenGiftVar.type,
                        name: chosenGiftVar.name,
                        imageUrl: chosenGiftVar.imageUrl || giftImage,
                        qty: expectedGiftQty
                    }] : [],
                    allowedGiftVariants: allowedGiftKeys,
                    color: chosenGiftVar?.type === 'color' ? chosenGiftVar.name : null,
                    pattern: chosenGiftVar?.type === 'pattern' ? chosenGiftVar.name : null,
                    comboVariant: chosenGiftVar?.type === 'combo' ? chosenGiftVar.name : null,
                    allowGiftVariantChoice,
                    isGift: true,
                    parentProductId: productId,
                    dealType: fsInfo.dealType,
                    dealLabel: dealLabelText,
                    buyQty,
                    getQty,
                    category: giftData?.category || refItem.category || 'Gifts'
                });
            }
        } else if (existingGiftIdx > -1) {
            cart.splice(existingGiftIdx, 1);
        }
    } catch (e) {
        console.error("Lỗi đồng bộ quà tặng giỏ hàng:", e);
    }
    return cart;
}

// Modal trực quan chọn 1 hoặc nhiều mẫu quà tặng (vd: mua 4 tặng 2 -> chọn 2 mẫu bất kỳ)
window.openCartGiftPicker = async (index) => {
    let cart = [];
    if (auth.currentUser) {
        const snap = await getDoc(doc(db, "carts", auth.currentUser.uid));
        cart = snap.exists() ? (snap.data().items || []) : [];
    } else {
        cart = JSON.parse(localStorage.getItem('cart')) || [];
    }

    const item = cart[index];
    if (!item || !item.isGift) return;

    const realPid = item.realProductId || item.parentProductId || item.id;
    let pData = null;
    try {
        const pSnap = await getDoc(doc(db, "products", realPid));
        if (pSnap.exists()) pData = pSnap.data();
    } catch (e) { /* ignore */ }
    if (!pData) return;

    const allVars = getProductAllVariants(pData);
    const allowedKeys = Array.isArray(item.allowedGiftVariants) ? item.allowedGiftVariants.filter(Boolean) : [];
    const eligibleVars = allowedKeys.length > 0
        ? allVars.filter(v => isVariantEligibleForFlashSale(allowedKeys, { type: v.type, name: v.name }))
        : allVars;
    if (eligibleVars.length === 0) return;

    const maxQty = Math.max(1, Number(item.quantity) || 1);
    const qtyMap = {};
    if (Array.isArray(item.giftSelections) && item.giftSelections.length > 0) {
        item.giftSelections.forEach(s => {
            if (s && s.key && (Number(s.qty) || 0) > 0) {
                qtyMap[s.key] = (qtyMap[s.key] || 0) + Number(s.qty);
            }
        });
    } else {
        const curKey = item.giftVariantKey
            || (item.color ? `color:${item.color}` : (item.pattern ? `pattern:${item.pattern}` : (item.comboVariant ? `combo:${item.comboVariant}` : '')));
        if (curKey && eligibleVars.some(v => v.key === curKey)) {
            qtyMap[curKey] = maxQty;
        }
    }

    let modal = document.getElementById('cart-gift-picker-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'cart-gift-picker-modal';
        modal.style.cssText = 'display:none; position:fixed; inset:0; z-index:99999; background:rgba(0,0,0,0.52); backdrop-filter:blur(3px); align-items:center; justify-content:center; padding:16px;';
        modal.innerHTML = `
            <div style="background:#FFFFFF; width:100%; max-width:580px; max-height:86vh; border-radius:16px; overflow:hidden; display:flex; flex-direction:column; box-shadow:0 24px 60px rgba(0,0,0,0.28);">
                <div style="padding:16px 20px; border-bottom:1px solid #EAEAEA; display:flex; align-items:center; justify-content:space-between; gap:12px;">
                    <div style="min-width:0;">
                        <h3 id="cgp-title" style="margin:0; font-size:1.05rem; font-weight:700; color:#111111;">Chọn quà tặng kèm (0đ)</h3>
                        <p id="cgp-sub" style="margin:3px 0 0; font-size:0.8rem; color:#71717A;"></p>
                    </div>
                    <button type="button" id="cgp-close" style="width:34px; height:34px; border-radius:999px; border:1px solid #E4E4E7; background:#FFFFFF; color:#111111; font-size:1.2rem; cursor:pointer; display:flex; align-items:center; justify-content:center; flex-shrink:0;">&times;</button>
                </div>
                <div style="padding:12px 20px; border-bottom:1px solid #F4F4F5; display:flex; align-items:center; gap:10px; flex-wrap:wrap; background:#FAFAFA;">
                    <input type="text" id="cgp-search" placeholder="Tìm nhanh mẫu quà tặng..." style="flex:1; min-width:180px; height:40px; border-radius:999px; border:1px solid #E4E4E7; background:#FFFFFF; padding:0 16px; font-size:0.85rem; color:#111111; outline:none;">
                    <span id="cgp-counter" style="font-size:0.78rem; font-weight:800; padding:6px 12px; border-radius:999px; white-space:nowrap;"></span>
                    <button type="button" id="cgp-clear" style="font-size:0.76rem; font-weight:600; color:#52525B; background:transparent; border:none; cursor:pointer; text-decoration:underline; padding:4px;">Chọn lại</button>
                </div>
                <div id="cgp-grid" style="padding:16px 20px; overflow-y:auto; flex:1; display:grid; grid-template-columns:repeat(auto-fill, minmax(150px, 1fr)); gap:12px;"></div>
                <div style="padding:14px 20px; border-top:1px solid #EAEAEA; display:flex; align-items:center; justify-content:space-between; gap:12px; background:#FFFFFF;">
                    <span id="cgp-footer-hint" style="font-size:0.8rem; color:#52525B;"></span>
                    <button type="button" id="cgp-confirm" style="border:none; border-radius:999px; padding:11px 24px; font-size:0.88rem; font-weight:700; cursor:pointer; transition:all 0.15s;">Xác nhận quà tặng</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
    }

    const titleEl = modal.querySelector('#cgp-title');
    const subEl = modal.querySelector('#cgp-sub');
    const searchEl = modal.querySelector('#cgp-search');
    const counterEl = modal.querySelector('#cgp-counter');
    const gridEl = modal.querySelector('#cgp-grid');
    const footerHintEl = modal.querySelector('#cgp-footer-hint');
    const confirmBtn = modal.querySelector('#cgp-confirm');

    if (titleEl) titleEl.textContent = `Chọn ${maxQty} mẫu quà: ${pData.name || item.name}`;
    if (subEl) subEl.textContent = maxQty > 1
        ? `Bạn được tặng ${maxQty} món (0đ) — Có thể chọn ${maxQty} mẫu giống hoặc khác nhau tùy ý.`
        : `Chạm vào mẫu bạn thích để chọn làm quà tặng 0đ.`;
    if (searchEl) searchEl.value = '';

    const getTotalSelected = () => Object.values(qtyMap).reduce((s, n) => s + (Number(n) || 0), 0);

    const renderGrid = () => {
        const kw = (searchEl?.value || '').trim().toLowerCase();
        const totalSel = getTotalSelected();
        const remaining = maxQty - totalSel;

        if (counterEl) {
            counterEl.textContent = `Đã chọn ${totalSel} / ${maxQty}`;
            counterEl.style.background = totalSel === maxQty ? '#111111' : '#F4F4F5';
            counterEl.style.color = totalSel === maxQty ? '#FFFFFF' : '#111111';
        }
        if (footerHintEl) {
            footerHintEl.textContent = remaining > 0
                ? `Còn chọn thêm ${remaining} món nữa`
                : `Đã chọn đủ ${maxQty} món quà tặng`;
        }
        if (confirmBtn) {
            const ready = totalSel === maxQty;
            confirmBtn.disabled = !ready;
            confirmBtn.style.background = ready ? '#111111' : '#E4E4E7';
            confirmBtn.style.color = ready ? '#FFFFFF' : '#71717A';
            confirmBtn.style.cursor = ready ? 'pointer' : 'not-allowed';
        }

        const filtered = eligibleVars.filter(v => !kw || v.name.toLowerCase().includes(kw) || v.typeLabel.toLowerCase().includes(kw));
        if (filtered.length === 0) {
            gridEl.innerHTML = `<div style="grid-column:1/-1; text-align:center; padding:32px 12px; color:#71717A; font-size:0.86rem;">Không tìm thấy mẫu quà phù hợp.</div>`;
            return;
        }

        gridEl.innerHTML = filtered.map(v => {
            const cur = Number(qtyMap[v.key]) || 0;
            const stock = Number(v.stock) || 0;
            const isOos = stock <= 0 && cur === 0;
            const canInc = !isOos && totalSel < maxQty && cur < Math.max(stock, 1);
            return `
                <div class="cgp-card" data-vkey="${escapeHTML(v.key)}" style="border:1.5px solid ${cur > 0 ? '#111111' : '#E4E4E7'}; border-radius:12px; overflow:hidden; background:${cur > 0 ? '#FAF9F6' : '#FFFFFF'}; opacity:${isOos ? '0.45' : '1'}; display:flex; flex-direction:column; transition:border-color 0.15s; cursor:${isOos ? 'not-allowed' : 'pointer'};">
                    <div style="position:relative; width:100%; aspect-ratio:1/1; background:#F4F4F5; overflow:hidden;">
                        <img src="${escapeHTML(v.imageUrl || pData.thumbUrl || pData.imageUrl || '')}" alt="${escapeHTML(v.name)}" style="width:100%; height:100%; object-fit:cover;">
                        ${cur > 0 ? `<span style="position:absolute; top:7px; right:7px; background:#111111; color:#FFFFFF; font-size:0.72rem; font-weight:800; padding:2px 8px; border-radius:999px;">&times;${cur}</span>` : ''}
                        ${isOos ? `<span style="position:absolute; inset:0; background:rgba(255,255,255,0.65); display:flex; align-items:center; justify-content:center; font-size:0.75rem; font-weight:700; color:#52525B;">Hết hàng</span>` : ''}
                    </div>
                    <div style="padding:8px 10px 10px; display:flex; flex-direction:column; gap:6px; flex:1; justify-content:space-between;">
                        <div style="font-size:0.8rem; font-weight:700; color:#111111; line-height:1.3; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;">${escapeHTML(v.name)}</div>
                        ${maxQty > 1 ? `
                            <div style="display:flex; align-items:center; justify-content:space-between; gap:4px; margin-top:2px;">
                                <button type="button" class="cgp-dec" data-vkey="${escapeHTML(v.key)}" ${cur <= 0 ? 'disabled' : ''} style="width:28px; height:28px; border-radius:999px; border:1px solid #D4D4D8; background:#FFFFFF; color:#111111; font-weight:700; cursor:${cur > 0 ? 'pointer' : 'not-allowed'}; opacity:${cur > 0 ? '1' : '0.35'};">-</button>
                                <span style="font-size:0.82rem; font-weight:800; color:#111111;">${cur}</span>
                                <button type="button" class="cgp-inc" data-vkey="${escapeHTML(v.key)}" ${!canInc ? 'disabled' : ''} style="width:28px; height:28px; border-radius:999px; border:1px solid ${canInc ? '#111111' : '#D4D4D8'}; background:${canInc ? '#111111' : '#FFFFFF'}; color:${canInc ? '#FFFFFF' : '#A1A1AA'}; font-weight:700; cursor:${canInc ? 'pointer' : 'not-allowed'};">+</button>
                            </div>
                        ` : `
                            <div style="font-size:0.72rem; font-weight:700; color:${cur > 0 ? '#111111' : '#71717A'};">${cur > 0 ? '✓ Đang chọn' : (isOos ? 'Hết hàng' : 'Chạm để chọn')}</div>
                        `}
                    </div>
                </div>
            `;
        }).join('');

        gridEl.querySelectorAll('.cgp-card').forEach(card => {
            card.addEventListener('click', (e) => {
                if (e.target.closest('.cgp-dec') || e.target.closest('.cgp-inc')) return;
                const key = card.getAttribute('data-vkey');
                const v = eligibleVars.find(x => x.key === key);
                if (!v || ((Number(v.stock) || 0) <= 0 && !(qtyMap[key] > 0))) return;

                if (maxQty === 1) {
                    Object.keys(qtyMap).forEach(k => delete qtyMap[k]);
                    qtyMap[key] = 1;
                    renderGrid();
                } else {
                    const cur = Number(qtyMap[key]) || 0;
                    if (getTotalSelected() < maxQty && cur < Math.max(Number(v.stock) || 0, 1)) {
                        qtyMap[key] = cur + 1;
                        renderGrid();
                    }
                }
            });
        });

        gridEl.querySelectorAll('.cgp-inc').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const key = btn.getAttribute('data-vkey');
                const v = eligibleVars.find(x => x.key === key);
                const cur = Number(qtyMap[key]) || 0;
                if (v && getTotalSelected() < maxQty && cur < Math.max(Number(v.stock) || 0, 1)) {
                    qtyMap[key] = cur + 1;
                    renderGrid();
                }
            });
        });

        gridEl.querySelectorAll('.cgp-dec').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const key = btn.getAttribute('data-vkey');
                const cur = Number(qtyMap[key]) || 0;
                if (cur > 1) qtyMap[key] = cur - 1;
                else delete qtyMap[key];
                renderGrid();
            });
        });
    };

    renderGrid();

    const closeModal = () => { modal.style.display = 'none'; };
    modal.querySelector('#cgp-close').onclick = closeModal;
    modal.onclick = (e) => { if (e.target === modal) closeModal(); };
    if (searchEl) searchEl.oninput = renderGrid;
    modal.querySelector('#cgp-clear').onclick = () => {
        Object.keys(qtyMap).forEach(k => delete qtyMap[k]);
        renderGrid();
    };
    confirmBtn.onclick = async () => {
        if (getTotalSelected() !== maxQty) return;
        const nextSelections = Object.entries(qtyMap)
            .filter(([, q]) => Number(q) > 0)
            .map(([k, q]) => {
                const v = eligibleVars.find(x => x.key === k);
                return {
                    key: k,
                    type: v?.type || '',
                    name: v?.name || k,
                    imageUrl: v?.imageUrl || pData.thumbUrl || pData.imageUrl || item.image,
                    qty: Number(q)
                };
            });

        const firstSel = nextSelections[0];
        item.giftSelections = nextSelections;
        item.giftVariantKey = firstSel?.key || '';
        item.color = firstSel?.type === 'color' ? firstSel.name : null;
        item.pattern = firstSel?.type === 'pattern' ? firstSel.name : null;
        item.comboVariant = firstSel?.type === 'combo' ? firstSel.name : null;
        item.variant = nextSelections.map(s => `${s.name} (x${s.qty})`).join(', ');
        if (firstSel?.imageUrl) item.image = firstSel.imageUrl;

        if (auth.currentUser) {
            await setDoc(doc(db, "carts", auth.currentUser.uid), { items: cart });
        } else {
            localStorage.setItem('cart', JSON.stringify(cart));
        }
        closeModal();
        await renderCart();
        showToast("Đã lưu danh sách mẫu quà tặng!");
    };

    modal.style.display = 'flex';
};

window.changeQty = async (index, delta) => {
    let cart = [];
    if (auth.currentUser) {
        const snap = await getDoc(doc(db, "carts", auth.currentUser.uid));
        cart = snap.exists() ? (snap.data().items || []) : [];
    } else {
        cart = JSON.parse(localStorage.getItem('cart')) || [];
    }

    const item = cart[index];
    if (!item) return;

    item.quantity += delta;
    if (item.quantity < 1) item.quantity = 1;

    // Đồng bộ số lượng quà tặng (Mua 1 Tặng 1 / Mua 2 Tặng 1) theo tổng số lượng biến thể hợp lệ
    cart = await syncCartGiftForProduct(cart, item.id);

    if (auth.currentUser) {
        await setDoc(doc(db, "carts", auth.currentUser.uid), { items: cart });
    } else {
        localStorage.setItem('cart', JSON.stringify(cart));
    }
    await renderCart();
    updateCartCount();
    const totalValueEl = document.querySelector('#price-breakdown .price-row.total span:last-child');
    window.tngPulsePrice?.(totalValueEl);
};

window.removeItem = async (index) => {
    const ok = await showModalConfirm(
        "Bạn có chắc chắn muốn xóa sản phẩm này khỏi giỏ hàng không?",
        "Xóa sản phẩm",
        { confirmText: "Xóa khỏi giỏ", cancelText: "Giữ lại", type: "warning" }
    );
    if (ok) {
        const rows = document.querySelectorAll('#cart-items-summary .summary-item');
        const targetRow = rows[index];
        if (targetRow) {
            targetRow.classList.add('tng-cart-removing');
            await new Promise(r => setTimeout(r, 220));
        }

        let cart = [];
        if (auth.currentUser) {
            const snap = await getDoc(doc(db, "carts", auth.currentUser.uid));
            cart = snap.exists() ? (snap.data().items || []) : [];
        } else {
            cart = JSON.parse(localStorage.getItem('cart')) || [];
        }

        const removedItem = cart[index];
        if (removedItem) {
            cart.splice(index, 1);
            if (!removedItem.isGift) {
                const hasOtherSameProduct = cart.some(it => !it.isGift && it.id === removedItem.id);
                if (!hasOtherSameProduct) {
                    cart = cart.filter(it => !(it.isGift && it.parentProductId === removedItem.id));
                } else {
                    cart = await syncCartGiftForProduct(cart, removedItem.id);
                }
            }
        }

        if (auth.currentUser) await setDoc(doc(db, "carts", auth.currentUser.uid), { items: cart });
        else localStorage.setItem('cart', JSON.stringify(cart));

        await renderCart();
        updateCartCount();
        const totalValueEl = document.querySelector('#price-breakdown .price-row.total span:last-child');
        window.tngPulsePrice?.(totalValueEl);
        showToast("Đã xóa sản phẩm khỏi giỏ hàng");
    }
};

window.placeOrder = async () => {
    const name = document.getElementById('shipping-name')?.value.trim();
    const phone = document.getElementById('shipping-phone')?.value.trim();
    const email = document.getElementById('shipping-email')?.value.trim();
    const formattedPhone = formatPhoneNumber(phone);

    const provinceSelect = document.getElementById('shipping-province');
    let provinceId = provinceSelect?.value;
    let provinceName = provinceSelect?.options[provinceSelect.selectedIndex]?.textContent;
    if (window.tsProvince && window.tsProvince.getValue()) {
        provinceId = window.tsProvince.getValue();
        const item = window.tsProvince.options[provinceId];
        if (item) provinceName = item.text;
    }

    const wardSelect = document.getElementById('shipping-ward');
    let wardId = wardSelect?.value;
    let wardName = wardSelect?.options[wardSelect.selectedIndex]?.textContent;
    if (window.tsWard && window.tsWard.getValue()) {
        wardId = window.tsWard.getValue();
        const item = window.tsWard.options[wardId];
        if (item) wardName = item.text;
    }

    const address = document.getElementById('shipping-address')?.value.trim();
    const note = document.getElementById('order-note')?.value.trim();
    const termsAccepted = document.getElementById('terms-agreement')?.checked;
    const saveAddressChecked = document.getElementById('save-address-checkbox')?.checked;

    const shippingMethod = document.querySelector('input[name="shipping-method"]:checked')?.value;
    const paymentMethod = document.querySelector('input[name="payment-method"]:checked')?.value;

    if (!name || !formattedPhone || !address || !provinceId || !wardId) { // Kiểm tra SĐT đã chuẩn hóa
        showToast("Vui lòng nhập đầy đủ thông tin giao hàng", "error");
        return;
    }

    if (!termsAccepted) {
        const termsLabel = document.querySelector('.terms-agreement');
        termsLabel.classList.add('heartbeat-anim');
        setTimeout(() => termsLabel.classList.remove('heartbeat-anim'), 400);
        showToast("Vui lòng đồng ý với điều khoản dịch vụ", "error");
        return;
    }

    let cart = [];
    if (auth.currentUser) {
        const snap = await getDoc(doc(db, "carts", auth.currentUser.uid));
        cart = snap.data().items;
    } else {
        cart = JSON.parse(localStorage.getItem('cart')) || [];
    }

    if (cart.length === 0) return;

    const total = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    let discountAmount = 0;
    if (appliedCoupon) {
        const applicableTotal = await getCartItemCategoryTotal(cart, appliedCoupon.category);
        if (appliedCoupon.type === 'percent') {
            const rawDiscount = applicableTotal * appliedCoupon.value / 100;
            discountAmount = (appliedCoupon.maxDiscount && appliedCoupon.maxDiscount > 0)
                ? Math.min(rawDiscount, appliedCoupon.maxDiscount)
                : rawDiscount;
        } else {
            discountAmount = Math.min(appliedCoupon.value, applicableTotal);
        }
    }

    let userTier = getMembershipTier(0);
    let membershipDiscountVal = 0;
    if (auth.currentUser) {
        const qOrders = query(collection(db, "orders"),
            where("userId", "==", auth.currentUser.uid));
        const orderSnaps = await getDocs(qOrders);
        let totalSpent = 0;
        orderSnaps.forEach(d => {
            if (['Đã hoàn thành', 'Hoàn thành'].includes(d.data().status)) {
                totalSpent += (d.data().totalAmount || 0);
            }
        });
        const memInfo = await fetchUserMembershipInfo(auth.currentUser); userTier = memInfo.tier;
        membershipDiscountVal = await calculateMembershipDiscount(cart, userTier);
    }

    let shippingFee = calculateShippingFee(shippingMethod, provinceName); // Pass name
    if (userTier && userTier.freeShipping) {
        shippingFee = 0;
    }

    const packagingOpt = document.querySelector('input[name="cart-packaging-opt"]:checked')?.value || getSelectedPackagingOption();
    const pkgInfo = getPackagingInfo(packagingOpt, cart, total, userTier);

    const finalTotal = Math.max(0, total + shippingFee + pkgInfo.fee - discountAmount - membershipDiscountVal);

    const isGiftWrapped = packagingOpt === 'gift_box';
    let finalNote = note || "";
    if (packagingOpt === 'gift_box' && !finalNote.includes('GÓI QUÀ')) {
        const feeTag = pkgInfo.fee > 0 ? `(+${new Intl.NumberFormat('vi-VN').format(pkgInfo.fee)}đ)` : '(MIỄN PHÍ)';
        finalNote = `[YÊU CẦU: GÓI HỘP QUÀ CAO CẤP + RUY BĂNG & THIỆP ${feeTag}] ${finalNote}`.trim();
    } else if (packagingOpt === 'paper_bag' && !finalNote.includes('TÚI GIẤY')) {
        const feeTag = pkgInfo.fee > 0 ? `(+${new Intl.NumberFormat('vi-VN').format(pkgInfo.fee)}đ)` : '(MIỄN PHÍ)';
        finalNote = `[YÊU CẦU: THÊM TÚI GIẤY TIỆM NHÀ GỐM ${feeTag}] ${finalNote}`.trim();
    }

    const orderData = {
        userId: auth.currentUser ? (sessionStorage.getItem('tng_effective_uid') || auth.currentUser.uid) : 'guest',
        productNames: cart.map(item => item.name),
        items: cart,
        totalAmount: finalTotal, // Sử dụng finalTotal sau khi tính toán giảm giá và phí ship
        shippingFee: shippingFee,
        discountAmount: discountAmount,
        membershipDiscount: membershipDiscountVal,
        couponCode: appliedCoupon ? appliedCoupon.code : null,
        status: "Đang xử lý",
        orderDate: serverTimestamp(),
        shippingAddress: {
            fullName: name,
            phone: formattedPhone, // Lưu SĐT đã chuẩn hóa
            email: email, // Added email to shipping address
            provinceId: provinceId, // Store ID
            province: provinceName, // Store Name
            wardId: wardId, // Store ID
            ward: wardName, // Store Name
            address: `${address}, ${wardName}, ${provinceName}` // Full address string
        },
        shippingMethod: shippingMethod,
        paymentMethod: paymentMethod || "COD",
        packagingOption: packagingOpt,
        packagingFee: pkgInfo.fee,
        isNoelGiftWrapped: !!isGiftWrapped,
        note: finalNote
    };

    if (paymentMethod === 'vnpay' || paymentMethod === 'bank_transfer') {
        orderData.status = "Chờ thanh toán";
        orderData.paymentStatus = "unpaid";
        orderData.isPaid = false;
    }

    try {
        const btn = document.querySelector('.btn-place-order');
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner-small"></span> Đang xử lý...';

        // 0. Kiểm tra cuối cùng: Mã giảm giá 1 lần sử dụng (Đặc biệt cho khách vãng lai check qua SĐT)
        if (appliedCoupon) {
            const checkField = auth.currentUser ? "userId" : "shippingAddress.phone";
            const checkVal = auth.currentUser ? auth.currentUser.uid : formattedPhone; // Sử dụng SĐT đã chuẩn hóa

            const qReCheck = query(
                collection(db, "orders"),
                where(checkField, "==", checkVal),
                where("couponCode", "==", appliedCoupon.code),
                limit(1)
            );
            const reCheckSnap = await getDocs(qReCheck);
            if (!reCheckSnap.empty) {
                showToast("Mã giảm giá này chỉ được sử dụng một lần duy nhất cho mỗi khách hàng.", "error");
                btn.disabled = false;
                btn.innerHTML = "Đặt hàng ngay";
                return;
            }
        }

        // 1. Thực hiện Transaction để đảm bảo trừ kho và tạo đơn đồng thời
        const transactionResult = await runTransaction(db, async (transaction) => {
            const orderId = generateOrderId();
            const newOrderRef = doc(db, "orders", orderId); // Sử dụng ID tùy chỉnh thay vì ID ngẫu nhiên của Firestore
            // Nạp cài đặt Flash Sale mới nhất trong transaction để check giá chính xác
            const fsSettings = await fetchFlashSaleSettings();

            let finalSubtotal = 0;
            const processedOrderItems = [];
            const productNames = [];

            // 1. Giai đoạn ĐỌC (READ): Thực hiện tất cả các lệnh get trước khi thực hiện bất kỳ lệnh ghi nào.
            const productSnapshots = [];
            const productDocsMap = {};
            for (const item of cart) {
                const lookupId = item.isGift ? (item.realProductId || item.parentProductId || item.id) : item.id;
                let productRef = productDocsMap[lookupId]?.ref;
                let product = productDocsMap[lookupId]?.product;
                if (!product) {
                    productRef = doc(db, "products", lookupId);
                    const productSnap = await transaction.get(productRef);
                    if (!productSnap.exists()) {
                        throw new Error(`Sản phẩm ID ${lookupId} không tồn tại.`);
                    }
                    product = productSnap.data();
                    productDocsMap[lookupId] = { ref: productRef, product };
                }

                // Nếu là quà tặng có nhiều mẫu quà đã chọn (vd: mua 4 tặng 2 -> 2 mẫu khác nhau) -> tách từng mẫu để ghi đơn & trừ kho chuẩn xác
                if (item.isGift && Array.isArray(item.giftSelections) && item.giftSelections.length > 0) {
                    item.giftSelections.forEach(sel => {
                        const q = Number(sel.qty) || 0;
                        if (q <= 0) return;
                        productSnapshots.push({
                            item: {
                                ...item,
                                quantity: q,
                                color: sel.type === 'color' ? sel.name : null,
                                pattern: sel.type === 'pattern' ? sel.name : null,
                                comboVariant: sel.type === 'combo' ? sel.name : null,
                                variant: `Quà tặng (0đ) · ${sel.name}`
                            },
                            productRef,
                            product,
                            lookupId,
                            isChild: false
                        });
                    });
                } else {
                    productSnapshots.push({ item, productRef, product, lookupId, isChild: false });
                }
            }

            // Second pass: Fetch child items of combo variants
            const initialLength = productSnapshots.length;
            for (let i = 0; i < initialLength; i++) {
                const { item, product } = productSnapshots[i];
                let matchedComboName = null;
                if (product.isCombo && Array.isArray(product.comboVariants) && product.comboVariants.length > 0) {
                    matchedComboName = item.comboVariant || item.combo;
                    if (!matchedComboName && item.variant) {
                        const matchedCV = product.comboVariants.find(cv => item.variant.includes(cv.name));
                        if (matchedCV) matchedComboName = matchedCV.name;
                    }
                    if (!matchedComboName && product.comboVariants.length === 1) {
                        matchedComboName = product.comboVariants[0].name;
                    }

                    if (matchedComboName) {
                        const cv = product.comboVariants.find(v => v.name === matchedComboName);
                        if (cv && cv.items) {
                            for (const child of cv.items) {
                                if (!productDocsMap[child.id]) {
                                    const childRef = doc(db, "products", child.id);
                                    const childSnap = await transaction.get(childRef);
                                    if (childSnap.exists()) {
                                        productDocsMap[child.id] = { ref: childRef, product: childSnap.data() };
                                    }
                                }

                                if (productDocsMap[child.id]) {
                                    const childQty = item.quantity * Math.max(1, parseInt(child.quantity, 10) || 1);
                                    const pseudoItem = {
                                        id: child.id,
                                        quantity: childQty,
                                        color: child.selectedColor || null,
                                        pattern: child.selectedPattern || null,
                                    };
                                    productSnapshots.push({
                                        item: pseudoItem,
                                        productRef: productDocsMap[child.id].ref,
                                        product: productDocsMap[child.id].product,
                                        isChild: true
                                    });
                                }
                            }
                        }
                    }
                }
            }

            // 2. Giai đoạn GHI (WRITE): Xử lý logic và thực hiện các lệnh set/update.
            const productUpdatesMap = {}; // pId -> { productRef, product, totalSold, colorQtyMap, patternQtyMap, comboQtyMap }

            for (const { item, productRef, product, isChild } of productSnapshots) {
                let currentStock = product.stock || 0;
                let variantImage = product.imageUrl;
                let variantPriceValue = null;
                let variantSaleValue = null;
                let variantSalePriceValue = null;

                // Kiểm tra biến thể combo nếu có
                let matchedComboName = null;
                if (product.isCombo && Array.isArray(product.comboVariants) && product.comboVariants.length > 0) {
                    matchedComboName = item.comboVariant || item.combo;
                    if (!matchedComboName && item.variant) {
                        const matchedCV = product.comboVariants.find(cv => item.variant.includes(cv.name));
                        if (matchedCV) matchedComboName = matchedCV.name;
                    }
                    if (!matchedComboName && product.comboVariants.length === 1) {
                        matchedComboName = product.comboVariants[0].name;
                    }
                    if (matchedComboName) {
                        const cv = product.comboVariants.find(v => v.name === matchedComboName);
                        if (cv) {
                            if (cv.imageUrl) variantImage = cv.imageUrl;
                            if (cv.price && Number(cv.price) > 0) variantPriceValue = Number(cv.price);
                            if (cv.sale !== undefined && cv.sale !== null && cv.sale !== '') variantSaleValue = Number(cv.sale);
                            if (cv.salePrice && Number(cv.salePrice) > 0) variantSalePriceValue = Number(cv.salePrice);
                            if (cv.stock !== undefined && cv.stock !== null) currentStock = cv.stock;
                            if (cv.isOutOfStock) currentStock = 0;
                        }
                    }
                }

                // Kiểm tra tồn kho biến thể màu sắc
                if (item.color && Array.isArray(product.colorVariants)) {
                    const variant = product.colorVariants.find(v => v.name === item.color);
                    if (!variant) throw new Error(`Biến thể màu "${item.color}" của sản phẩm ${product.name} không tồn tại.`);
                    currentStock = variant.stock || 0;
                    if (variant.imageUrl) variantImage = variant.imageUrl;
                    if (variant.price && Number(variant.price) > 0) variantPriceValue = Number(variant.price);
                    if (variant.sale !== undefined && variant.sale !== null && variant.sale !== '') variantSaleValue = Number(variant.sale);
                    if (variant.salePrice && Number(variant.salePrice) > 0) variantSalePriceValue = Number(variant.salePrice);
                }
                // Kiểm tra tồn kho biến thể họa tiết
                if (item.pattern && Array.isArray(product.patternVariants)) {
                    const variant = product.patternVariants.find(v => v.name === item.pattern);
                    if (!variant) throw new Error(`Biến thể họa tiết "${item.pattern}" của sản phẩm ${product.name} không tồn tại.`);
                    currentStock = variant.stock || 0;
                    if (variant.imageUrl) variantImage = variant.imageUrl;
                    if (variant.price && Number(variant.price) > 0) variantPriceValue = Number(variant.price);
                    if (variant.sale !== undefined && variant.sale !== null && variant.sale !== '') variantSaleValue = Number(variant.sale);
                    if (variant.salePrice && Number(variant.salePrice) > 0) variantSalePriceValue = Number(variant.salePrice);
                }

                if (!product.isCombo && currentStock < item.quantity) {
                    throw new Error(`Sản phẩm "${product.name}" (biến thể ${item.color || item.pattern || 'mặc định'}) đã hết hàng hoặc không đủ số lượng. Chỉ còn ${currentStock} sản phẩm.`);
                }

                const basePrice = (variantPriceValue !== null && variantPriceValue > 0) ? variantPriceValue : product.price;
                let effSale = 0;
                if (variantSaleValue !== null) {
                    effSale = Math.max(0, Math.min(100, variantSaleValue));
                } else {
                    effSale = product.sale || (product.salePrice ? Math.round((1 - product.salePrice / product.price) * 100) : 0);
                }

                let mockProduct = { ...product };
                mockProduct.price = basePrice;
                mockProduct.sale = effSale;
                if (variantSalePriceValue !== null && variantSalePriceValue > 0) {
                    mockProduct.salePrice = variantSalePriceValue;
                } else if (effSale > 0) {
                    if (product.salePrice && Number(product.salePrice) > 0 && variantPriceValue === null && variantSaleValue === null) {
                        mockProduct.salePrice = Number(product.salePrice);
                    } else {
                        mockProduct.salePrice = Math.round(basePrice * (1 - effSale / 100));
                    }
                } else {
                    mockProduct.salePrice = null;
                }
                if (!isChild) {
                    const realPid = item.isGift ? (item.realProductId || item.parentProductId || item.id) : item.id;
                    const itemVariantCtx = {
                        color: item.color || null,
                        pattern: item.pattern || null,
                        comboVariant: matchedComboName || item.comboVariant || null,
                        variant: item.variant || null
                    };
                    const currentUnitPrice = item.isGift ? 0 : getProductCurrentPrice(mockProduct, fsSettings, realPid, itemVariantCtx);
                    finalSubtotal += currentUnitPrice * item.quantity;

                    processedOrderItems.push({
                        id: realPid,
                        name: item.isGift ? (item.name || `${product.name} (Quà tặng)`) : product.name,
                        price: currentUnitPrice,
                        image: variantImage,
                        quantity: item.quantity,
                        isGift: Boolean(item.isGift),
                        parentProductId: item.parentProductId || null,
                        color: item.color || null,
                        pattern: item.pattern || null,
                        comboVariant: matchedComboName || item.comboVariant || null,
                        variant: item.variant || [matchedComboName, item.color, item.pattern].filter(Boolean).join(' / ') || null
                    });
                    productNames.push(product.name);
                }

                // Gom nhóm cập nhật kho theo Product ID
                const pId = item.isGift ? (item.realProductId || item.parentProductId || item.id) : item.id;
                if (!productUpdatesMap[pId]) {
                    productUpdatesMap[pId] = {
                        productRef,
                        product,
                        totalSold: 0,
                        colorQtyMap: {},
                        patternQtyMap: {},
                        comboQtyMap: {}
                    };
                }
                const pInfo = productUpdatesMap[pId];
                if (!isChild) {
                    pInfo.totalSold += item.quantity;
                } else {
                    pInfo.totalSold += item.quantity; // Update sold for child too
                }
                if (item.color) {
                    pInfo.colorQtyMap[item.color] = (pInfo.colorQtyMap[item.color] || 0) + item.quantity;
                }
                if (item.pattern) {
                    pInfo.patternQtyMap[item.pattern] = (pInfo.patternQtyMap[item.pattern] || 0) + item.quantity;
                }
                if (matchedComboName) {
                    pInfo.comboQtyMap[matchedComboName] = (pInfo.comboQtyMap[matchedComboName] || 0) + item.quantity;
                }
            }

            // Thực hiện update từng sản phẩm duy nhất 1 lần trong transaction
            for (const pId of Object.keys(productUpdatesMap)) {
                const { productRef, product, totalSold, colorQtyMap, patternQtyMap, comboQtyMap } = productUpdatesMap[pId];
                let updateProductData = {
                    sold: increment(totalSold)
                };
                if (!product.isCombo) {
                    updateProductData.stock = increment(-totalSold);
                }

                if (Array.isArray(product.colorVariants) && Object.keys(colorQtyMap).length > 0) {
                    updateProductData.colorVariants = product.colorVariants.map(v => {
                        const qty = colorQtyMap[v.name] || 0;
                        if (qty > 0) {
                            return {
                                ...v,
                                stock: Math.max(0, (v.stock || 0) - qty),
                                sold: (v.sold || 0) + qty
                            };
                        }
                        return v;
                    });
                }
                if (Array.isArray(product.patternVariants) && Object.keys(patternQtyMap).length > 0) {
                    updateProductData.patternVariants = product.patternVariants.map(v => {
                        const qty = patternQtyMap[v.name] || 0;
                        if (qty > 0) {
                            return {
                                ...v,
                                stock: Math.max(0, (v.stock || 0) - qty),
                                sold: (v.sold || 0) + qty
                            };
                        }
                        return v;
                    });
                }
                if (Array.isArray(product.comboVariants) && Object.keys(comboQtyMap).length > 0) {
                    updateProductData.comboVariants = product.comboVariants.map(v => {
                        const qty = comboQtyMap[v.name] || 0;
                        if (qty > 0) {
                            return {
                                ...v,
                                stock: Math.max(0, (v.stock || 0) - qty),
                                sold: (v.sold || 0) + qty
                            };
                        }
                        return v;
                    });
                }
                transaction.update(productRef, updateProductData);
            }

            // Cập nhật lượt dùng mã giảm giá
            if (appliedCoupon) {
                const couponRef = doc(db, "coupons", appliedCoupon.code);
                transaction.update(couponRef, { usedCount: increment(1) });
            }

            // Tự động cập nhật số lượng đã bán (sold) cho Flash Sale Items nếu có
            if (fsSettings && fsSettings.isActive && fsSettings.items) {
                let hasFsUpdates = false;
                const fsRef = doc(db, "settings", "flash_sale");
                const updatedFsItems = { ...fsSettings.items };

                processedOrderItems.forEach(item => {
                    if (updatedFsItems[item.id]) {
                        hasFsUpdates = true;
                        const currentFsSold = Number(updatedFsItems[item.id].sold || 0);
                        updatedFsItems[item.id] = {
                            ...updatedFsItems[item.id],
                            sold: currentFsSold + Number(item.quantity || 1)
                        };
                    }
                });

                if (hasFsUpdates) {
                    transaction.set(fsRef, { items: updatedFsItems }, { merge: true });
                }
            }

            // Lưu đơn hàng
            transaction.set(newOrderRef, { ...orderData, items: processedOrderItems, productNames, totalAmount: finalTotal });
            return { id: newOrderRef.id, items: processedOrderItems };
        });

        if (transactionResult && transactionResult.id) {
            const orderId = transactionResult.id;

            // Auto sync phone number to user profile & link past POS in-store orders
            if (auth.currentUser && formattedPhone) {
                try {
                    const userRef = doc(db, "users", auth.currentUser.uid);
                    const userSnap = await getDoc(userRef);
                    const uData = userSnap.exists() ? userSnap.data() : {};
                    if (!uData.phone) {
                        const p84 = formattedPhone.startsWith('0') ? '+84' + formattedPhone.substring(1) : formattedPhone;
                        const newIdentifiers = Array.from(new Set([...(uData.identifiers || []), formattedPhone, p84]));
                        await setDoc(userRef, { phone: formattedPhone, identifiers: newIdentifiers }, { merge: true });
                    }
                    if (typeof autoLinkOrdersByPhone === 'function') {
                        await autoLinkOrdersByPhone(auth.currentUser.uid, formattedPhone);
                    }
                } catch (e) { console.error("Checkout phone sync error:", e); }
            }

            // 1.5 Lưu địa chỉ vào sổ địa chỉ nếu khách chọn "Lưu địa chỉ"
            if (auth.currentUser && saveAddressChecked) {
                const userRef = doc(db, "users", auth.currentUser.uid);
                const userSnap = await getDoc(userRef);
                const currentAddresses = userSnap.exists() ? (userSnap.data().addresses || []) : [];

                const newAddress = {
                    fullName: name,
                    phone: formattedPhone,
                    provinceId: provinceId,
                    provinceName: provinceName,
                    wardId: wardId,
                    wardName: wardName,
                    address: address
                };

                const isDuplicate = currentAddresses.some(a => a.address === address && a.wardId === wardId);
                if (!isDuplicate) {
                    await updateDoc(userRef, { addresses: [newAddress, ...currentAddresses].slice(0, 10) });
                }
            }

            // 2. Xóa giỏ hàng sau khi đặt thành công
            if (auth.currentUser) {
                await setDoc(doc(db, "carts", auth.currentUser.uid), { items: [] });
            } else {
                localStorage.removeItem('cart');
            }

            const isOnlinePayment = paymentMethod === 'bank_transfer' || paymentMethod === 'vnpay';

            // Chỉ gửi email & báo "Đặt hàng thành công" ngay với đơn COD.
            // Đơn chuyển khoản / VNPay sẽ chỉ gửi email xác nhận sau khi thanh toán thành công.
            if (!isOnlinePayment) {
                const ordersForEmail = transactionResult.items.map(item => ({
                    image_url: item.image || 'https://via.placeholder.com/64',
                    name: item.name,
                    units: item.quantity,
                    price: new Intl.NumberFormat('vi-VN').format(item.price)
                }));

                sendEmailNotification('order', {
                    to_email: email || (auth.currentUser ? auth.currentUser.email : ''),
                    customer_name: name,
                    customer_phone: formattedPhone,
                    order_id: orderId,
                    subtotal_amount: new Intl.NumberFormat('vi-VN').format(total),
                    shipping_fee: new Intl.NumberFormat('vi-VN').format(shippingFee),
                    total_amount: new Intl.NumberFormat('vi-VN').format(finalTotal),
                    'cost.shipping': new Intl.NumberFormat('vi-VN').format(shippingFee), // Giữ lại để tránh lỗi template cũ
                    discount_amount: discountAmount > 0 ? new Intl.NumberFormat('vi-VN').format(discountAmount) : '0',
                    coupon_code: appliedCoupon ? appliedCoupon.code : 'Không có',
                    membership_discount: membershipDiscountVal > 0 ? new Intl.NumberFormat('vi-VN').format(membershipDiscountVal) : '0',
                    payment_method: paymentMethod || "Thanh toán khi nhận hàng (COD)",
                    note: note || "Không có ghi chú",
                    orders: ordersForEmail,
                    shipping_address: `${address}, ${wardName}, ${provinceName}`
                });

                showToast("Đặt hàng thành công!", "success");
            } else {
                showToast("Đang chuyển đến cổng thanh toán...", "info");
            }
            updateCartCount();

            if (paymentMethod === 'bank_transfer') {
                const functions = getFunctions(db.app, 'asia-southeast1');
                const createApiPayCheckout = httpsCallable(functions, 'createApiPayCheckout');
                try {
                    const result = await createApiPayCheckout({
                        orderId: orderId,
                        amount: finalTotal
                    });

                    if (result.data && result.data.success && result.data.payUrl) {
                        window.location.href = result.data.payUrl;
                        return;
                    } else {
                        throw new Error("Không nhận được đường dẫn thanh toán từ ApiPay");
                    }
                } catch (e) {
                    console.error("Lỗi tạo cổng thanh toán ApiPay:", e);
                    showToast("Chưa kết nối được cổng ApiPay. Đang chuyển sang trang đơn hàng...", "error");
                    setTimeout(() => {
                        window.location.href = `thank-you.html?id=${orderId}&apipay=error`;
                    }, 1200);
                    return;
                }
            }

            if (paymentMethod === 'vnpay') {
                const functions = getFunctions(db.app, 'asia-southeast1');
                const createVNPayUrl = httpsCallable(functions, 'createVNPayUrl');
                try {
                    const result = await createVNPayUrl({
                        orderId: orderId,
                        amount: finalTotal,
                        orderInfo: `Thanh toan don hang ${orderId} tai Tiem Nha Gom`
                    });

                    if (result.data && result.data.success && result.data.url) {
                        window.location.href = result.data.url;
                        return; // Ngăn không chạy tiếp logic chuyển sang thank-you bình thường
                    } else {
                        throw new Error("Không nhận được URL từ VNPay");
                    }
                } catch (e) {
                    console.error("Lỗi tạo VNPay URL:", e);
                    showToast("Có lỗi khi kết nối VNPay. Vui lòng liên hệ hỗ trợ.", "error");
                    const btn = document.querySelector('.btn-place-order');
                    if (btn) {
                        btn.disabled = false;
                        btn.innerHTML = "Đặt hàng ngay";
                    }
                    return;
                }
            }

            setTimeout(() => {
                window.location.href = `thank-you.html?id=${orderId}`;
            }, 1500);
        }
    } catch (error) {
        const btn = document.querySelector('.btn-place-order');
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = "Đặt hàng ngay";
        }
        showToast("Lỗi đặt hàng: " + error.message, "error");
        console.error(error);
    }
};

document.addEventListener('DOMContentLoaded', () => {
    // Bảo mật: Ngăn chặn index trang giỏ hàng và thanh toán
    let robotsTag = document.querySelector('meta[name="robots"]');
    if (!robotsTag) {
        robotsTag = document.createElement('meta');
        robotsTag.setAttribute('name', 'robots');
        document.head.appendChild(robotsTag);
    }
    robotsTag.setAttribute('content', 'noindex, nofollow');

    initHeader('../', (user) => {
        renderCart();

        // Thêm sự kiện nhấn Enter cho ô nhập mã giảm giá
        document.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && document.activeElement.id === 'coupon-input') {
                window.applyCoupon();
            }
        });
    });
});
