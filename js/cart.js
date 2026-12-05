import {
    db, auth, initHeader, updateCartCount, showToast, formatPhoneNumber, fetchFlashSaleSettings,
    getProductCurrentPrice, getMembershipTier, sendEmailNotification, generateOrderId, showModalConfirm,
    isUserInHCM, fetchUserMembershipInfo
} from "./utils.js";
import {
    doc, getDoc, setDoc, collection, addDoc, serverTimestamp, updateDoc, increment, runTransaction,
    query, where, getDocs, limit, orderBy
} from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-functions.js";

// --- Logic xử lý giỏ hàng ---

// API Endpoints
const LOCAL_PROVINCES_URL = "../provinces.json";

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
        let baseDisc = (subtotal * userTier.discount) / 100;

        let catDiscPercent = 0;
        if (userTier.categoryDiscounts && itemCategory) {
            const matchingCat = Object.keys(userTier.categoryDiscounts).find(c => c.toLowerCase() === itemCategory.toLowerCase());
            if (matchingCat) {
                catDiscPercent = userTier.categoryDiscounts[matchingCat];
            }
        }

        totalDiscount += (baseDisc + (subtotal * catDiscPercent) / 100);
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

    // Đối chiếu tồn kho thực tế mới nhất từ Firestore cho toàn bộ sản phẩm trong giỏ
    const liveProductsMap = {};
    const uniqueIds = [...new Set(cart.map(i => i.id).filter(Boolean))];
    await Promise.all(uniqueIds.map(async (pid) => {
        try {
            const pSnap = await getDoc(doc(db, "products", pid));
            if (pSnap.exists()) liveProductsMap[pid] = pSnap.data();
        } catch (e) { }
    }));

    let hasStockIssue = false;
    let total = 0;
    const itemsHtml = cart.map((item, index) => {
        const pData = liveProductsMap[item.id];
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

        return `
            <div class="summary-item ${isGift ? 'is-bogo-gift-item' : ''}" style="${isGift ? 'background: #fffaf5; border: 1px dashed #E8CCB2; border-radius: 8px; padding: 10px; margin-bottom: 8px;' : (isItemOutOfStock ? 'opacity: 0.72;' : '')}">
                <img src="${item.image}" alt="${item.name}" class="summary-item-img" style="border-radius: 6px;">
                <div class="summary-item-details">
                    <h4 style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                        ${item.name}
                        ${isGift ? '<span style="font-size: 0.68rem; background: #9C7156; color: #fff; padding: 1px 6px; border-radius: 4px; font-weight: 700;">QUÀ TẶNG 20/10</span>' : ''}
                    </h4>
                    <p class="summary-item-variant">${item.variant || 'Mặc định'}</p>
                    ${stockNoticeHtml}
                    <div class="quantity-controls">
                        ${isGift ? `
                            <span class="qty-value" style="font-size: 0.82rem; color: #9C7156; font-weight: 700;">SL: ${item.quantity} (Tặng kèm)</span>
                        ` : `
                            <button class="q-btn" onclick="window.changeQty(${index}, -1)">-</button>
                            <span class="qty-value">${item.quantity}</span>
                            <button class="q-btn" ${isItemOutOfStock || item.quantity >= availableStock ? 'disabled style="opacity:0.4; cursor:not-allowed;"' : ''} onclick="window.changeQty(${index}, 1)">+</button>
                        `}
                    </div>
                </div>
                <div class="summary-item-price">
                    <p style="${isGift ? 'color: #9C7156; font-weight: 800;' : ''}">${isGift ? '0đ (Miễn phí)' : `${new Intl.NumberFormat('vi-VN').format(subtotal)}đ`}</p>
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

    const finalTotal = Math.max(0, total + shippingFee - discountAmount - membershipDiscountVal);

    priceBreakdownEl.innerHTML = `
        <div class="price-row"><span>Tạm tính (Gồm VAT)</span><span>${new Intl.NumberFormat('vi-VN').format(total)}đ</span></div>
        <div class="price-row"><span>${shippingLabel}</span><span>${shippingFee > 0 ? `${new Intl.NumberFormat('vi-VN').format(shippingFee)}đ` : '<span style="color: #16a34a; font-weight: 600;">0đ (Miễn phí)</span>'}</span></div>
        ${discountAmount > 0 ? `<div class="price-row discount"><span>Mã giảm giá</span><span>-${new Intl.NumberFormat('vi-VN').format(discountAmount)}đ</span></div>` : ''}
        ${membershipDiscountVal > 0 ? `<div class="price-row discount"><span>Ưu đãi hạng ${userTier.name}</span><span>-${new Intl.NumberFormat('vi-VN').format(membershipDiscountVal)}đ</span></div>` : ''}
        <div class="price-row total"><span>Tổng thanh toán</span><span>${new Intl.NumberFormat('vi-VN').format(finalTotal)}đ</span></div>
    `;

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
            
            <div id="cart-noel-giftwrap-box" style="margin-bottom: 12px;">
                <label class="noel-giftwrap-box" style="margin: 0;">
                    <input type="checkbox" id="cart-giftwrap-check" ${localStorage.getItem('tng_noel_giftwrap_opt') === '1' ? 'checked' : ''} onchange="window.toggleNoelGiftWrapOption ? window.toggleNoelGiftWrapOption(this.checked) : localStorage.setItem('tng_noel_giftwrap_opt', this.checked ? '1' : '0')">
                    <div class="noel-giftwrap-info">
                        <div class="noel-giftwrap-title"><i class="ti ti-gift"></i> <span>${((window.noelHolidaySettings && window.noelHolidaySettings.giftWrapText && !/noel|giáng sinh/i.test(window.noelHolidaySettings.giftWrapText)) ? window.noelHolidaySettings.giftWrapText : 'Miễn phí Gói quà & Kèm thiệp viết tay từ Tiệm').replace(/^🎁\s*/, '')}</span></div>
                        <div class="noel-giftwrap-desc">Tiệm hỗ trợ gói hộp quà chỉn chu, thắt nơ tinh tế và kèm thiệp viết tay miễn phí theo yêu cầu.</div>
                    </div>
                </label>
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
                    <span>Mã VietQR tự động điền <strong>chính xác số tiền</strong> và <strong>mã đơn hàng</strong> sẽ hiển thị ngay khi bạn nhấn nút "Đặt hàng" bên dưới để quét thanh toán tiện lợi trong 3 giây.</span>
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

    // Nếu sản phẩm này có quà tặng BOGO kèm theo, đồng bộ số lượng quà tặng
    const associatedGift = cart.find(g => g.isGift && g.parentProductId === item.id);
    if (associatedGift) {
        associatedGift.quantity = item.quantity;
    }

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
            // Xóa cả quà tặng đi kèm nếu là sản phẩm chính
            cart = cart.filter((item, idx) => {
                if (idx === index) return false;
                if (item.isGift && item.parentProductId === removedItem.id) return false;
                return true;
            });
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

    const finalTotal = Math.max(0, total + shippingFee - discountAmount - membershipDiscountVal);

    const isGiftWrapped = document.getElementById('cart-giftwrap-check')?.checked || localStorage.getItem('tng_noel_giftwrap_opt') === '1';
    let finalNote = note || "";
    if (isGiftWrapped && !finalNote.includes('GÓI QUÀ')) {
        finalNote = `[🎁 YÊU CẦU: GÓI QUÀ & KÈM THIỆP VIẾT TAY MIỄN PHÍ] ${finalNote}`.trim();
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
                const productRef = doc(db, "products", item.id);
                const productSnap = await transaction.get(productRef);

                if (!productSnap.exists()) {
                    throw new Error(`Sản phẩm ID ${item.id} không tồn tại.`);
                }
                const product = productSnap.data();
                productDocsMap[item.id] = { ref: productRef, product };
                productSnapshots.push({ item, productRef, product, isChild: false });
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
                    const currentUnitPrice = getProductCurrentPrice(mockProduct, fsSettings);
                    finalSubtotal += currentUnitPrice * item.quantity;

                    processedOrderItems.push({
                        id: item.id,
                        name: product.name,
                        price: currentUnitPrice,
                        image: variantImage,
                        quantity: item.quantity,
                        color: item.color || null,
                        pattern: item.pattern || null,
                        comboVariant: matchedComboName || item.comboVariant || null,
                        variant: item.variant || [matchedComboName, item.color, item.pattern].filter(Boolean).join(' / ') || null
                    });
                    productNames.push(product.name);
                }

                // Gom nhóm cập nhật kho theo Product ID
                const pId = item.id;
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

            // Gửi email xác nhận đơn hàng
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

            showToast("Đặt hàng thành công! Đang xử lý thanh toán...", "success");
            updateCartCount();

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
