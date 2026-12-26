import { db, auth, analytics, storage, googleProvider, rtdb } from './config.js';
export { db, auth, analytics, storage, googleProvider, rtdb };
import {
    ref as rtdbRef, onValue as rtdbOnValue, onDisconnect, set as rtdbSet, update as rtdbUpdate, serverTimestamp as rtdbServerTimestamp
} from "https://www.gstatic.com/firebasejs/11.0.1/firebase-database.js";
import {
    doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, serverTimestamp,
    collection, query, where, limit, getDocs, onSnapshot, orderBy
} from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";
import {
    signInWithPopup, signInWithRedirect, signOut, onAuthStateChanged,
    signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail,
    RecaptchaVerifier, signInWithPhoneNumber, OAuthProvider
} from "https://www.gstatic.com/firebasejs/11.0.1/firebase-auth.js";
import * as emailjs from 'https://cdn.jsdelivr.net/npm/@emailjs/browser@4/+esm';
import { initGeminiAssistant } from "./gemini-assistant.js";
import { initNoelTheme, noelEngine } from "./noel-theme.js?v=13";
export { initNoelTheme, noelEngine };
import { initWebNotifications } from "./notifications.js";
export { initWebNotifications };
import { initSearchModal, openSearchModal, closeSearchModal } from "./search-modal.js";
export { initSearchModal, openSearchModal, closeSearchModal };
import { initTngMotion, prefersReducedMotion, triggerOtpShake, animateCartBadgePop, pulsePriceHighlight } from "./motion.js";
export { initTngMotion, triggerOtpShake, animateCartBadgePop, pulsePriceHighlight };

// Default/initial category structure (used if Firestore document doesn't exist)
export const DEFAULT_PRODUCT_CATEGORIES = [
    { name: "Dining Decor", order: 1, subs: ["Bát & Chén", "Dĩa & Khay", "Thìa Muỗng & Đũa", "Gia Vị & Nước Chấm", "Gác Đũa & Phụ Kiện"] },
    { name: "Teatime & Drinks", order: 2, subs: ["Ấm Trà", "Ly & Tách", "Lót Ly & Đế Lót"] },
    { name: "Home Decor", order: 3, subs: ["Lọ Hoa Nghệ Thuật", "Đèn & Tượng Decor", "Khay Bánh Mứt"] },
    { name: "Kitchenware", order: 4, subs: ["Nồi & Chảo", "Dao & Kéo", "Thớt", "Dụng Cụ Sơ Chế"] },
    { name: "Lifestyle", order: 5, subs: ["Phụ Kiện Phòng Tắm", "Tạp Vật Tinh Tế", "Vật Phẩm Cá Nhân"] },
    { name: "Value Packs", order: 6, subs: ["Combo Bàn Ăn", "Set Matcha & Trà Đạo"] }
];

// Biến toàn cục để lưu trữ danh mục động, được cập nhật từ Firestore
export let dynamicCategories = [];

// Ánh xạ màu sắc sang mã hex để hiển thị swatch (Dùng chung)
export const COLOR_MAP = {
    "Trắng": "#FFFFFF",
    "Đen": "#1C1D21",
    "Xám": "#808080",
    "Xanh": "#0000FF",
    "Đỏ": "#FF0000",
    "Vàng": "#FFFF00",
    "Hồng": "#FFC0CB",
    "Tím": "#800080",
    "Nâu": "#A52A2A",
    "Kem": "#FFFDD0",
    "Beige": "#F5F5DC",
    "Xanh lá": "#16B54E",
    "Xanh tím": "#6E7CB9",
    "Hồng sen": "#CD4C95",
    "Vàng mù tạt": "#BCA211",
    "Xanh bạc hà": "#7BB29A",
    "Xanh đọt chuối": "#BED809",
    "Tím nhạt": "#BC94CD",
    "Xanh dương đậm": "#2A54B4",
    "Vàng rêu": "#B4BD1B",
    "Hồng đậm": "#C11D6F",
    "Tím đậm": "#7A42B8",
    "Xanh biển": "#2997BA",
    "Hồng san hô": "#E35875",
    "Màu be": "#B39B7C",
    "Đỏ gạch": "#A6131C",
    "Trắng kem": "#E6E4DB",
    "Xanh coban": "#1D17B6",
    "Vàng tươi": "#ECD22A",
    "Cam": "#E6732B",
    "Hồng tím đậm": "#A30953",
    "Hồng đất": "#A88E89",
    "Xanh rêu đậm": "#2E4D36",
    "Xám rêu": "#6E6D68",
    "Đỏ rượu": "#6C292E",
    "Nâu Đất": "#77563D",
    "Xanh Men Ngọc": "#B0E6AC",
    "Đỏ Ruby": "#A51C1C",
    "Vàng Cam": "#FFA500",
    "Xanh Cốm": "#9ACD32",
    "Xám Đậm": "#4A4A4A",
    "Kem Sữa": "#FFF8DC",
    "San Hô": "#FF7F50",
    "Xanh Lục": "#2E8B57",
    "Xanh Pastel": "#AEC6CF",
    "Hồng Pastel": "#FFB7B2",
    "Vàng Pastel": "#FFFFB3",
    "Tím Pastel": "#C3B1E1",
    "Xanh Dương": "#1E90FF",
    "Xanh Ngọc": "#00CED1",
    "Cam Đất": "#D35400",
    "Nâu Tây": "#8B5A2B",
    "Nâu Cafe": "#4A2C2A",
    "Bạc": "#C0C0C0",
    "Vàng Đồng": "#B8860B"
};

export function getColorHex(colorName, fallback = '#CCCCCC') {
    if (!colorName) return fallback;
    const nameTrim = colorName.trim();
    if (COLOR_MAP[nameTrim]) return COLOR_MAP[nameTrim];

    const lower = nameTrim.toLowerCase();
    for (const [key, hex] of Object.entries(COLOR_MAP)) {
        if (key.toLowerCase() === lower) return hex;
    }

    if (/^#([0-9A-F]{3}){1,2}$/i.test(nameTrim)) {
        return nameTrim;
    }
    return fallback;
}

export function removeVietnameseTones(str) {
    if (!str) return '';
    return str
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd').replace(/Đ/g, 'D')
        .toLowerCase()
        .trim();
}

/**
 * Chuyển đổi tên danh mục / phân loại thành slug URL thân thiện (clean SEO slug, không dấu, không ký tự đặc biệt, không %)
 * Ví dụ: "Đĩa Ăn & Decor" -> "dia-an-decor", "Tô, Bát & Chén" -> "to-bat-chen", "Dining Decor" -> "dining-decor"
 */
export function toCategorySlug(str) {
    if (!str) return '';
    return removeVietnameseTones(String(str))
        .replace(/&/g, ' ')
        .replace(/[^a-z0-9\s-]/g, '')
        .trim()
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-');
}

// Bảng ánh xạ các bí danh (alias) & từ khóa cũ phổ biến về danh mục chuẩn
export const CATEGORY_SLUG_ALIASES = {
    'binh-hoa': 'Lọ Hoa Nghệ Thuật',
    'bình hoa': 'Lọ Hoa Nghệ Thuật',
    'binh hoa': 'Lọ Hoa Nghệ Thuật',
    'lo-hoa': 'Lọ Hoa Nghệ Thuật',
    'lọ hoa': 'Lọ Hoa Nghệ Thuật',
    'lo hoa': 'Lọ Hoa Nghệ Thuật',
    'binh-lo-hoa': 'Lọ Hoa Nghệ Thuật',
    'bình & lọ hoa': 'Lọ Hoa Nghệ Thuật',
    'chen-bat': 'Bát & Chén',
    'chén bát': 'Bát & Chén',
    'chen bat': 'Bát & Chén',
    'bat-dia': 'Bát & Chén',
    'bát đĩa': 'Bát & Chén',
    'bat dia': 'Bát & Chén',
    'to-bat-chen': 'Bát & Chén',
    'tô, bát & chén': 'Bát & Chén',
    'dia-an-decor': 'Dĩa & Khay',
    'đĩa ăn & decor': 'Dĩa & Khay',
    'dia-an': 'Dĩa & Khay',
    'am-tra': 'Ấm Trà',
    'ấm trà': 'Ấm Trà',
    'am tra': 'Ấm Trà',
    'am-chen': 'Ấm Trà',
    'ấm chén': 'Ấm Trà',
    'am chen': 'Ấm Trà',
    'ly-tach': 'Ly & Tách',
    'ly tách': 'Ly & Tách',
    'ly tach': 'Ly & Tách',
    'coc': 'Ly & Tách',
    'cốc': 'Ly & Tách',
    'noi-chao': 'Nồi & Chảo',
    'nồi chảo': 'Nồi & Chảo',
    'noi-dat': 'Nồi & Chảo',
    'nồi đất': 'Nồi & Chảo'
};

/**
 * Giải mã tham số danh mục từ URL (hỗ trợ cả slug mới như "dia-an-decor", "dia-khay" lẫn tên cũ "Đĩa Ăn & Decor", "Đĩa%20Ăn%20%26%20Decor")
 * Trả về: { group, sub, name, canonicalSlug, isGroup, isSub, isAll, isCustom }
 */
export function resolveCategoryFromParam(catParam, categories = dynamicCategories) {
    if (!catParam || catParam === 'all') {
        return { group: null, sub: null, name: 'all', canonicalSlug: 'all', isAll: true };
    }

    let decoded = '';
    try {
        decoded = decodeURIComponent(catParam).trim();
    } catch (_) {
        decoded = String(catParam).trim();
    }
    const cleanSlug = toCategorySlug(decoded);
    const lowerDecoded = decoded.toLowerCase();

    const catList = (categories && categories.length > 0) ? categories : DEFAULT_PRODUCT_CATEGORIES;

    // 1. Tìm trực tiếp trong danh sách danh mục (so khớp slug hoặc tên chính xác)
    for (const g of catList) {
        if (toCategorySlug(g.name) === cleanSlug || g.name.toLowerCase() === lowerDecoded) {
            return { group: g, sub: null, name: g.name, canonicalSlug: toCategorySlug(g.name), isGroup: true };
        }
    }
    for (const g of catList) {
        if (g.subs && g.subs.length > 0) {
            for (const s of g.subs) {
                if (toCategorySlug(s) === cleanSlug || s.toLowerCase() === lowerDecoded) {
                    return { group: g, sub: s, name: s, canonicalSlug: toCategorySlug(s), isSub: true };
                }
            }
        }
    }

    // 2. Tra cứu alias nếu chưa tìm thấy trực tiếp
    const aliasTarget = CATEGORY_SLUG_ALIASES[cleanSlug] || CATEGORY_SLUG_ALIASES[lowerDecoded];
    if (aliasTarget) {
        const aliasSlug = toCategorySlug(aliasTarget);
        for (const g of catList) {
            if (toCategorySlug(g.name) === aliasSlug || g.name.toLowerCase() === aliasTarget.toLowerCase()) {
                return { group: g, sub: null, name: g.name, canonicalSlug: toCategorySlug(g.name), isGroup: true };
            }
        }
        for (const g of catList) {
            if (g.subs && g.subs.length > 0) {
                for (const s of g.subs) {
                    if (toCategorySlug(s) === aliasSlug || s.toLowerCase() === aliasTarget.toLowerCase()) {
                        return { group: g, sub: s, name: s, canonicalSlug: toCategorySlug(s), isSub: true };
                    }
                }
            }
        }
        return {
            group: null,
            sub: aliasTarget,
            name: aliasTarget,
            canonicalSlug: aliasSlug,
            isCustom: true
        };
    }

    // 3. Fallback danh mục tùy chỉnh
    return {
        group: null,
        sub: decoded,
        name: decoded,
        canonicalSlug: cleanSlug,
        isCustom: true
    };
}

/**
 * Thuật toán tìm kiếm thông minh & chấm điểm độ liên quan (Smart Product Matching & Scoring)
 * Cho phép gõ đảo từ, không dấu, từ không liền nhau (ví dụ: "bình gốm", "gốm hoa", "hoa gốm" đều khớp "Bình hoa gốm")
 */
export function matchAndScoreProduct(product, queryStr) {
    if (!product || !queryStr) return null;
    const rawQuery = String(queryStr).trim().toLowerCase();
    if (!rawQuery) return null;

    const cleanQuery = removeVietnameseTones(rawQuery);
    const cleanTokens = cleanQuery.split(/\s+/).filter(Boolean);
    const rawTokens = rawQuery.split(/\s+/).filter(Boolean);
    if (cleanTokens.length === 0) return null;

    const nameRaw = String(product.name || '').toLowerCase();
    const nameClean = removeVietnameseTones(nameRaw);

    const skuRaw = String(product.sku || product.id || '').toLowerCase();
    const skuClean = removeVietnameseTones(skuRaw);

    const parentIdRaw = String(product.parentProductId || product.parentId || '').toLowerCase();
    const parentIdClean = removeVietnameseTones(parentIdRaw);

    const barcode = String(product.barcode || '').toLowerCase();
    const code = String(product.code || '').toLowerCase();

    const catClean = removeVietnameseTones(product.category || product.categoryName || '');
    const subCatClean = removeVietnameseTones(product.subCategory || '');

    let variantsText = '';
    if (product.selectedVariant || product.isIndependentVariant) {
        // Biến thể độc lập: Chỉ tìm theo đúng tên biến thể của chính nó, không gộp biến thể của các sản phẩm anh em
        const selName = product.selectedVariant?.name || product.variantName || '';
        variantsText = ' ' + selName;
    } else {
        if (Array.isArray(product.colorVariants)) {
            variantsText += ' ' + product.colorVariants.map(v => v.name || v.color || '').join(' ');
        }
        if (Array.isArray(product.patternVariants)) {
            variantsText += ' ' + product.patternVariants.map(v => v.name || v.pattern || '').join(' ');
        }
        if (Array.isArray(product.patterns)) {
            variantsText += ' ' + product.patterns.join(' ');
        }
        if (Array.isArray(product.comboVariants)) {
            variantsText += ' ' + product.comboVariants.map(v => v.name || v.title || '').join(' ');
        }
        if (Array.isArray(product.comboItems)) {
            variantsText += ' ' + product.comboItems.map(v => v.name || v.title || '').join(' ');
        }
    }
    const variantsClean = removeVietnameseTones(variantsText);
    const descClean = removeVietnameseTones(product.description || '');

    const nameWords = nameClean.split(/\s+/).filter(Boolean);
    const allSearchable = `${nameClean} ${skuClean} ${parentIdClean} ${barcode} ${code} ${catClean} ${subCatClean} ${variantsClean} ${descClean}`;

    let score = 0;

    // 1. Khớp chính xác Barcode / SKU / Code / ID / Parent ID
    if (barcode === rawQuery || skuClean === cleanQuery || code === cleanQuery || skuRaw === rawQuery || parentIdRaw === rawQuery || parentIdClean === cleanQuery) {
        return { isMatch: true, score: 3000 };
    }
    if ((barcode && barcode.includes(cleanQuery)) || (skuClean && skuClean.includes(cleanQuery)) || (code && code.includes(cleanQuery)) || (parentIdClean && parentIdClean.includes(cleanQuery))) {
        score += 1500;
    }

    // 2. Khớp trọn vẹn cụm từ trong tên (Exact Phrase)
    if (nameClean.includes(cleanQuery)) {
        score += 800;
        if (nameRaw.includes(rawQuery)) score += 200;
        if (nameClean.startsWith(cleanQuery)) score += 250;
    }

    // 3. Khớp từng token (từ khóa) không phụ thuộc thứ tự
    let tokensInName = 0;
    let tokensInProduct = 0;
    let firstMatchedIndexInName = -1;
    let lastMatchedIndexInName = -1;
    let isSameOrderInName = true;

    for (let i = 0; i < cleanTokens.length; i++) {
        const token = cleanTokens[i];
        const rawToken = rawTokens[i];

        const posInName = nameClean.indexOf(token);
        if (posInName !== -1) {
            tokensInName++;
            if (firstMatchedIndexInName === -1) {
                firstMatchedIndexInName = posInName;
            }
            if (lastMatchedIndexInName !== -1 && posInName < lastMatchedIndexInName) {
                isSameOrderInName = false;
            }
            lastMatchedIndexInName = posInName;

            const isExactWord = nameWords.includes(token);
            score += isExactWord ? 120 : 70;

            if (nameRaw.includes(rawToken)) {
                score += 30;
            }
        }

        if (allSearchable.includes(token)) {
            tokensInProduct++;
        }
    }

    const totalTokens = cleanTokens.length;
    let isQualified = false;

    if (totalTokens === 1) {
        isQualified = tokensInProduct >= 1;
    } else if (totalTokens === 2) {
        isQualified = tokensInProduct === 2;
    } else {
        isQualified = tokensInProduct >= Math.ceil(totalTokens * 0.7) || tokensInName >= Math.ceil(totalTokens * 0.6);
    }

    if (!isQualified) return null;

    if (tokensInName === totalTokens) {
        score += 500;
        if (isSameOrderInName) score += 100;
        const density = Math.min(1, totalTokens / Math.max(1, nameWords.length));
        score += Math.round(density * 150);
    } else if (tokensInName > 0) {
        score += (tokensInName / totalTokens) * 300;
    }

    if (catClean.includes(cleanQuery) || subCatClean.includes(cleanQuery)) {
        score += 120;
    }
    if (variantsClean.includes(cleanQuery)) {
        score += 100;
    }

    const popularity = Number(product.sold || 0) + Number(product.views || 0) * 0.1;
    score += Math.min(50, Math.round(popularity));

    return {
        isMatch: true,
        score: score,
        tokensInName: tokensInName,
        tokensInProduct: tokensInProduct
    };
}

export function searchAndRankProducts(products, queryStr, maxResults = 50) {
    if (!Array.isArray(products) || products.length === 0) return [];
    if (!queryStr || !String(queryStr).trim()) return products.slice(0, maxResults);

    const scored = [];
    for (let i = 0; i < products.length; i++) {
        const p = products[i];
        const res = matchAndScoreProduct(p, queryStr);
        if (res && res.isMatch) {
            scored.push({ product: p, score: res.score });
        }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, maxResults).map(item => item.product);
}

/**
 * Tách và mở rộng danh sách sản phẩm bao gồm cả các sản phẩm biến thể độc lập (showOnProductPage === true).
 * Giúp tìm kiếm, hiển thị và liên kết trực tiếp tới từng biến thể độc lập chuẩn xác trên Web & App.
 */
export function expandProductsWithVariants(products) {
    if (!Array.isArray(products) || products.length === 0) return [];

    const expanded = [];

    for (let i = 0; i < products.length; i++) {
        const p = products[i];
        if (!p) continue;

        // Thêm sản phẩm gốc (parent)
        expanded.push(p);

        const addVariantItem = (v, type) => {
            if (!v || !v.showOnProductPage) return;
            const hasOwnStock = (v.stock !== undefined && v.stock !== null && v.stock !== '');
            const vStock = hasOwnStock ? Number(v.stock) : (Number(p.stock) || 0);
            const isManualOut = Boolean(v.manualOutOfStock);
            const vIsOutOfStock = isManualOut || Boolean(v.isOutOfStock) || vStock <= 0;
            const vSold = Number(v.sold) || 0;
            const vIsBestSeller = !vIsOutOfStock && (vSold >= 5 || Boolean(v.isBestSeller));

            const vPrice = (v.price && Number(v.price) > 0) ? Number(v.price) : (Number(p.price) || 0);
            let vSale = 0;
            let vSalePrice = null;
            if (v.salePrice && Number(v.salePrice) > 0 && vPrice > 0) {
                vSalePrice = Number(v.salePrice);
                vSale = Math.round((1 - vSalePrice / vPrice) * 100);
            } else if (v.sale !== undefined && v.sale !== null && v.sale !== '') {
                vSale = Number(v.sale);
                vSalePrice = vSale > 0 ? Math.round(vPrice * (1 - vSale / 100)) : null;
            } else {
                vSale = p.sale || 0;
                vSalePrice = p.salePrice || (vSale > 0 ? Math.round(vPrice * (1 - vSale / 100)) : null);
            }

            const variantOverride = {
                type: type,
                name: v.name,
                imageUrl: v.imageUrl || v.thumbUrl || p.imageUrl,
                hoverImageUrl: v.hoverImageUrl || null,
                price: vPrice,
                sale: vSale,
                salePrice: vSalePrice,
                hex: v.hex || null,
                stock: vStock,
                sold: vSold,
                manualOutOfStock: v.manualOutOfStock,
                isOutOfStock: vIsOutOfStock,
                isBestSeller: vIsBestSeller
            };

            const variantProduct = {
                ...p,
                id: `${p.id}_${type}_${v.name}`,
                parentProductId: p.id,
                parentId: p.id,
                parentProduct: p,
                isIndependentVariant: true,
                variantType: type,
                variantName: v.name,
                name: `${p.name || ''} - ${v.name || ''}`,
                imageUrl: v.imageUrl || v.thumbUrl || p.imageUrl,
                thumbUrl: v.thumbUrl || v.imageUrl || p.thumbUrl,
                price: vPrice,
                sale: vSale,
                salePrice: vSalePrice,
                stock: vStock,
                sold: vSold,
                isOutOfStock: vIsOutOfStock,
                isBestSeller: vIsBestSeller,
                selectedVariant: { ...v, type },
                variantOverride: variantOverride,
                // Không kế thừa danh sách biến thể anh em để tránh tìm kiếm nhầm từ khóa
                colorVariants: type === 'color' ? [v] : [],
                patternVariants: type === 'pattern' ? [v] : [],
                comboVariants: type === 'combo' ? [v] : [],
                patterns: []
            };

            expanded.push(variantProduct);
        };

        if (Array.isArray(p.colorVariants)) {
            p.colorVariants.forEach(v => addVariantItem(v, 'color'));
        }
        if (Array.isArray(p.patternVariants)) {
            p.patternVariants.forEach(v => addVariantItem(v, 'pattern'));
        }
        if (Array.isArray(p.comboVariants)) {
            p.comboVariants.forEach(v => addVariantItem(v, 'combo'));
        }
    }

    return expanded;
}

// Gắn vào window để các script khác có thể dùng
if (typeof window !== 'undefined') {
    window.matchAndScoreProduct = matchAndScoreProduct;
    window.searchAndRankProducts = searchAndRankProducts;
    window.expandProductsWithVariants = expandProductsWithVariants;
    window.removeVietnameseTones = removeVietnameseTones;
    window.toCategorySlug = toCategorySlug;
    window.resolveCategoryFromParam = resolveCategoryFromParam;
}

export function addCustomColorHex(colorName, hexCode) {
    if (colorName && hexCode) {
        COLOR_MAP[colorName.trim()] = hexCode.trim();
    }
}

// 1.1 Cấu hình hạng thành viên (Membership Tiers — Giảm giá theo Danh mục cha từ 0.5% đến 5%)
export const MEMBERSHIP_TIERS = [
    {
        id: 'null', name: "Gốm Mộc", min: 0, discount: 0, color: '#95a5a6',
        icon: '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>',
        freeShipping: false,
        categoryDiscounts: {},
        serviceDiscountPercent: 0,
        serviceDiscountMax: 0,
        tierUpVoucher: 0,
        birthdayVoucher: 0,
        friendVoucher: false
    },
    {
        id: 'new', name: "Gốm Nung", min: 3000000, discount: 2, color: '#3498db',
        icon: '<circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/>',
        freeShipping: false,
        categoryDiscounts: {
            "Value Packs": 0.5,
            "Kitchenware": 0.5,
            "Dining Decor": 1,
            "Teatime & Drinks": 1,
            "Home Decor": 2,
            "Lifestyle": 2
        },
        serviceDiscountPercent: 5,
        serviceDiscountMax: 100000,
        tierUpVoucher: 50000,
        birthdayVoucher: 50000,
        friendVoucher: false
    },
    {
        id: 'mem', name: "Gốm Men", min: 10000000, discount: 3, color: '#f1c40f',
        icon: '<circle cx="12" cy="8" r="6"/><path d="M15.477 12.89L17 22l-5-3-5 3 1.523-9.11"/>',
        freeShipping: true,
        categoryDiscounts: {
            "Value Packs": 1,
            "Kitchenware": 1,
            "Dining Decor": 2,
            "Teatime & Drinks": 2,
            "Home Decor": 3,
            "Lifestyle": 3
        },
        serviceDiscountPercent: 5,
        serviceDiscountMax: 200000,
        tierUpVoucher: 100000,
        birthdayVoucher: 200000,
        friendVoucher: true
    },
    {
        id: 'vip', name: "Gốm Độc Bản", min: 25000000, discount: 5, color: '#e74c3c',
        icon: '<path d="M5 16L3 5l5.5 5L12 2l3.5 8L21 5l-2 11H5zm14 3c0 1.1-.9 2-2 2H7c-1.1 0-2-.9-2-2v-1h14v1z"/>',
        freeShipping: true,
        categoryDiscounts: {
            "Value Packs": 2,
            "Kitchenware": 2,
            "Dining Decor": 3,
            "Teatime & Drinks": 3,
            "Home Decor": 5,
            "Lifestyle": 5
        },
        serviceDiscountPercent: 5,
        serviceDiscountMax: 300000,
        tierUpVoucher: 300000,
        birthdayVoucher: 500000,
        friendVoucher: true
    }
];

/**
 * Chuẩn hóa tên danh mục sản phẩm (hoặc danh mục con) về 1 trong 6 Danh mục cha chuẩn:
 * Dining Decor | Teatime & Drinks | Home Decor | Kitchenware | Lifestyle | Value Packs
 */
export function resolveParentCategory(categoryInput) {
    if (!categoryInput) return '';
    const raw = typeof categoryInput === 'object'
        ? (categoryInput.parentCategory || categoryInput.categoryGroup || categoryInput.category || '')
        : String(categoryInput);
    const norm = raw.trim().toLowerCase();
    if (!norm) return '';

    const groups = (Array.isArray(dynamicCategories) && dynamicCategories.length > 0)
        ? dynamicCategories
        : DEFAULT_PRODUCT_CATEGORIES;
    for (const grp of groups) {
        if (!grp?.name) continue;
        if (grp.name.toLowerCase() === norm) return grp.name;
        if (Array.isArray(grp.subs) && grp.subs.some(s => String(s).trim().toLowerCase() === norm)) {
            return grp.name;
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
export function getCategoryDiscountPercent(tier, categoryOrProduct) {
    if (!tier || !tier.categoryDiscounts || Object.keys(tier.categoryDiscounts).length === 0) return 0;
    const parentCat = resolveParentCategory(categoryOrProduct);
    if (parentCat) {
        const matchedKey = Object.keys(tier.categoryDiscounts).find(k => k.toLowerCase() === parentCat.toLowerCase());
        if (matchedKey) return Number(tier.categoryDiscounts[matchedKey]) || 0;
    }
    // Fallback cho sản phẩm chưa gắn danh mục cha rõ ràng: áp dụng mức nhóm chủ lực (Dining Decor)
    return Number(tier.categoryDiscounts['Dining Decor'] ?? tier.categoryDiscounts['Value Packs'] ?? 0);
}

export function isCompletedOrderForLoyalty(order) {
    if (!order) return false;
    const statusLower = String(order.status || '').trim().toLowerCase();
    if (statusLower.includes('hủy') || statusLower.includes('cancel') || statusLower.includes('hoàn trả')) return false;
    return (
        statusLower.includes('hoàn thành') ||
        statusLower.includes('thành công') ||
        statusLower.includes('completed') ||
        statusLower.includes('đã giao') ||
        statusLower.includes('đã nhận') ||
        statusLower.includes('success')
    );
}

export function getMembershipTier(totalSpent = 0, tierOverride = null) {
    const numericSpent = Number(totalSpent) || 0;
    let calculatedIndex = 0;
    for (let i = MEMBERSHIP_TIERS.length - 1; i >= 0; i--) {
        if (numericSpent >= MEMBERSHIP_TIERS[i].min) {
            calculatedIndex = i;
            break;
        }
    }
    if (tierOverride && typeof tierOverride === 'string') {
        const lower = tierOverride.toLowerCase().trim();
        let manualIndex = -1;
        if (lower === 'vip' || lower.includes('độc bản') || lower.includes('doc ban')) manualIndex = 3;
        else if (lower === 'mem' || lower.includes('gốm men') || lower.includes('gom men') || lower === 'men') manualIndex = 2;
        else if (lower === 'new' || lower.includes('gốm nung') || lower.includes('gom nung') || lower === 'nung') manualIndex = 1;
        if (manualIndex > calculatedIndex) {
            calculatedIndex = manualIndex;
        }
    }
    return MEMBERSHIP_TIERS[calculatedIndex] || MEMBERSHIP_TIERS[0];
}

export async function fetchUserMembershipInfo(userOrUid = null) {
    const currentUser = (userOrUid && typeof userOrUid === 'object') ? userOrUid : auth.currentUser;
    const rawUid = typeof userOrUid === 'string' ? userOrUid : (currentUser ? currentUser.uid : null);
    if (!rawUid || rawUid === 'guest') {
        const defaultTier = MEMBERSHIP_TIERS[0];
        return { effectiveUid: null, totalSpent: 0, tier: defaultTier, points: 0, userData: {} };
    }

    try {
        let effectiveUid = rawUid;
        let userSnap = await getDoc(doc(db, "users", rawUid));
        let userData = userSnap.exists() ? userSnap.data() : {};

        if (userData.mergedTo && userData.mergedTo !== rawUid) {
            const primarySnap = await getDoc(doc(db, "users", userData.mergedTo));
            if (primarySnap.exists()) {
                effectiveUid = userData.mergedTo;
                userSnap = primarySnap;
                userData = primarySnap.data();
            }
        }

        const uidsToQuery = Array.from(new Set([
            effectiveUid,
            rawUid,
            ...(Array.isArray(userData.mergedAccounts) ? userData.mergedAccounts : [])
        ].filter(Boolean)));

        const ordersMap = new Map();
        await Promise.all(uidsToQuery.map(async (uid) => {
            try {
                const qOrders = query(collection(db, "orders"), where("userId", "==", uid));
                const snap = await getDocs(qOrders);
                snap.forEach(d => ordersMap.set(d.id, d.data()));
            } catch (e) { }
        }));

        let orderSpent = 0;
        let redeemedPoints = 0;
        ordersMap.forEach((o) => {
            if (isCompletedOrderForLoyalty(o)) {
                orderSpent += (Number(o.totalAmount) || 0);
            }
            const status = (o.status || '').toLowerCase();
            const isCancelled = status.includes('hủy') || status.includes('cancel');
            if (!isCancelled && o.pointsUsed && Number(o.pointsUsed) > 0) {
                redeemedPoints += Number(o.pointsUsed);
            }
        });

        const profileSpent = Number(userData.totalSpent || userData.spentTotal || 0);
        const totalSpent = Math.max(orderSpent, profileSpent);
        const tier = getMembershipTier(totalSpent, userData.manualTierOverride || null);
        const effectiveSpentForTier = Math.max(totalSpent, tier.min || 0);

        const earnedPoints = Math.floor(totalSpent / 10000);
        const rawProfilePoints = userData.points !== undefined && userData.points !== null ? Number(userData.points) : 0;
        const cleanProfilePoints = (rawProfilePoints === 50 && totalSpent < 500000) ? 0 : rawProfilePoints;
        const giftBonus = Number(userData.giftPointsBonus || 0);
        const giftDeduction = Number(userData.giftPointsDeduction || 0);
        const points = Math.max(0, Math.max(earnedPoints, cleanProfilePoints) - redeemedPoints + giftBonus - giftDeduction);

        sessionStorage.setItem('tng_current_tier', JSON.stringify(tier));
        sessionStorage.setItem('tng_effective_uid', effectiveUid);
        sessionStorage.setItem('tng_total_spent', String(totalSpent));
        sessionStorage.setItem('tng_user_points', String(points));

        if (window.updateMembershipPrices) {
            window.updateMembershipPrices(tier);
        }

        // Đồng bộ ngược lại vào document users/{effectiveUid} nếu chi tiêu, điểm hoặc hạng thẻ chưa khớp
        if (userSnap.exists()) {
            const updates = {};
            if (userData.totalSpent !== totalSpent) updates.totalSpent = totalSpent;
            if (userData.points !== points) updates.points = points;
            if (userData.tier !== tier.id) updates.tier = tier.id;
            if (userData.membershipTier !== tier.name) updates.membershipTier = tier.name;
            if (Object.keys(updates).length > 0) {
                updates.updatedAt = new Date().toISOString();
                setDoc(doc(db, "users", effectiveUid), updates, { merge: true }).catch(() => { });
            }
        }

        return { effectiveUid, totalSpent, effectiveSpentForTier, tier, points, userData };
    } catch (err) {
        console.error("Lỗi đồng bộ hạng thành viên:", err);
        let fallbackTier = MEMBERSHIP_TIERS[0];
        try {
            const cached = sessionStorage.getItem('tng_current_tier');
            if (cached) fallbackTier = JSON.parse(cached);
        } catch (_) { }
        return { effectiveUid: rawUid, totalSpent: fallbackTier.min || 0, tier: fallbackTier, points: 0, userData: {} };
    }
}
window.fetchUserMembershipInfo = fetchUserMembershipInfo;

export function getMembershipTierLegacy(totalSpent) {
    return MEMBERSHIP_TIERS.find((t, idx) => {
        const nextTier = MEMBERSHIP_TIERS[idx + 1];
        if (!nextTier) return true; // Hạng cao nhất
        return totalSpent >= t.min && totalSpent < nextTier.min;
    }) || MEMBERSHIP_TIERS[0];
}

export async function generateAutomaticVouchers(userId, currentTier, totalSpent = 0) {
    if (!userId || userId === 'guest') return;
    if (!currentTier || currentTier.id === 'null') {
        currentTier = getMembershipTier(totalSpent);
    }
    if (!currentTier || currentTier.id === 'null') return;

    try {
        const userRef = doc(db, "users", userId);
        const userSnap = await getDoc(userRef);
        const userData = userSnap.exists() ? userSnap.data() : null;

        // 1. Voucher thăng hạng (Tier-up Voucher) cho tất cả các mốc hạng đã đạt được
        for (const tier of MEMBERSHIP_TIERS) {
            if (tier.tierUpVoucher > 0 && totalSpent >= tier.min) {
                const tierCode = `UP${tier.id.toUpperCase()}${userId.substring(0, 5).toUpperCase()}`;
                const couponRef = doc(db, "coupons", tierCode);
                const couponSnap = await getDoc(couponRef);
                if (!couponSnap.exists()) {
                    await setDoc(couponRef, {
                        name: `Voucher thăng hạng ${tier.name}`,
                        type: "fixed",
                        value: tier.tierUpVoucher,
                        limit: 1,
                        usedCount: 0,
                        category: "all",
                        minOrder: 0,
                        createdAt: serverTimestamp(),
                        isAutoGenerated: true,
                        assignedTo: userId,
                        conditions: `Mã ưu đãi đặc quyền khi đạt hạng ${tier.name}.\nÁp dụng cho mọi đơn hàng.\nChỉ sử dụng 1 lần duy nhất.`
                    });
                }
            }
        }

        if (userData) {
            // 2. Voucher sinh nhật
            const userBday = userData.birthday || userData.dob;
            if (currentTier.birthdayVoucher > 0 && userBday) {
                const today = new Date();
                let birthMonth = -1;
                if (typeof userBday === 'string' && userBday.includes('-')) {
                    const parts = userBday.split('-');
                    if (parts.length >= 2) birthMonth = parseInt(parts[1], 10) - 1;
                } else {
                    birthMonth = new Date(userBday).getMonth();
                }

                if (today.getMonth() === birthMonth) {
                    const yearStr = today.getFullYear().toString();
                    const bdayCode = `BDAY${yearStr}${userId.substring(0, 5).toUpperCase()}`;

                    const bdayCouponRef = doc(db, "coupons", bdayCode);
                    const bdaySnap = await getDoc(bdayCouponRef);

                    if (!bdaySnap.exists()) {
                        const expiryDate = new Date(today.getFullYear(), today.getMonth() + 1, 0, 23, 59, 59);
                        await setDoc(bdayCouponRef, {
                            name: `Quà tặng sinh nhật hạng ${currentTier.name}`,
                            type: "fixed",
                            value: currentTier.birthdayVoucher,
                            limit: 1,
                            usedCount: 0,
                            category: "all",
                            minOrder: currentTier.birthdayVoucher * 2,
                            expiryDate: expiryDate.toISOString(),
                            createdAt: serverTimestamp(),
                            isAutoGenerated: true,
                            assignedTo: userId,
                            conditions: `Mã ưu đãi mừng sinh nhật dành cho thành viên ${currentTier.name}.\nÁp dụng cho đơn hàng tối thiểu gấp đôi giá trị mã (${new Intl.NumberFormat('vi-VN').format(currentTier.birthdayVoucher * 2)}đ).\nHạn dùng trong tháng sinh nhật.`
                        });
                    }
                }
            }

            // 3. Voucher người thân
            if (currentTier.friendVoucher) {
                const friendCode = `GIFT${userId.substring(0, 5).toUpperCase()}`;
                const friendCouponRef = doc(db, "coupons", friendCode);
                const friendSnap = await getDoc(friendCouponRef);

                if (!friendSnap.exists()) {
                    await setDoc(friendCouponRef, {
                        name: `Voucher tặng người thân (từ ${userData.displayName || 'Khách hàng'})`,
                        type: "percent",
                        value: 10,
                        maxDiscount: 150000,
                        limit: 1,
                        usedCount: 0,
                        category: "all",
                        minOrder: 0,
                        createdAt: serverTimestamp(),
                        isAutoGenerated: true,
                        assignedBy: userId,
                        forNewCustomerOnly: true,
                        conditions: `Mã ưu đãi giảm 10% (tối đa 150.000đ) tặng người thân, bạn bè.\nChỉ áp dụng cho khách hàng mới chưa từng mua hàng tại Tiệm Nhà Gốm.`
                    });
                }
            }
        }
    } catch (e) {
        console.error("Lỗi sinh voucher tự động:", e);
    }
}

// 1.1 Quản lý trạng thái Flash Sale toàn cục
export let globalFlashSaleSettings = null;

export async function fetchFlashSaleSettings(forceRefresh = false) {
    if (globalFlashSaleSettings && !forceRefresh) return globalFlashSaleSettings;
    if (!db) return null;
    const fsRef = doc(db, "settings", "flash_sale");
    const fsSnap = await getDoc(fsRef);
    if (fsSnap.exists()) {
        globalFlashSaleSettings = fsSnap.data();
    }
    return globalFlashSaleSettings;
}

// 1.2 Khởi tạo Scroll Reveal Observer toàn cục để dùng cho các phần tử nạp động (ví dụ bộ sưu tập ở trang chủ)
export const revealObserver = (typeof IntersectionObserver !== 'undefined') ? new IntersectionObserver((entries) => {
    entries.forEach(entry => {
        if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            revealObserver.unobserve(entry.target);
        }
    });
}, { threshold: 0.15 }) : null;

// Gán vào window để các module nạp dữ liệu động (như main.js) có thể sử dụng
if (revealObserver) window.revealObserver = revealObserver;

export function getProductAllVariants(product) {
    if (!product) return [];
    const list = [];
    const pushList = (arr, type, typeLabel) => {
        if (!Array.isArray(arr)) return;
        arr.forEach((v, idx) => {
            if (!v) return;
            const name = (typeof v === 'string' ? v : (v.name || v.color || v.pattern || v.label || `Mẫu ${idx + 1}`)).trim();
            if (!name) return;
            const key = `${type}:${name}`;
            if (!list.some(item => item.key === key)) {
                list.push({
                    key,
                    type,
                    typeLabel,
                    name,
                    price: (typeof v === 'object' && v.price && Number(v.price) > 0) ? Number(v.price) : (Number(product.price) || 0),
                    stock: (typeof v === 'object' && v.stock !== undefined && v.stock !== null && v.stock !== '') ? Number(v.stock) : (Number(product.stock) || 0),
                    imageUrl: (typeof v === 'object' && (v.imageUrl || v.thumbUrl)) ? (v.imageUrl || v.thumbUrl) : (product.thumbUrl || product.imageUrl || '')
                });
            }
        });
    };
    pushList(product.colorVariants, 'color', 'Màu');
    pushList(product.patternVariants || product.patterns, 'pattern', 'Họa tiết');
    pushList(product.comboVariants, 'combo', 'Combo');
    return list;
}

export function isVariantEligibleForFlashSale(appliedVariants, variantContext) {
    // Nếu không chọn biến thể nào (mảng rỗng hoặc undefined) -> áp dụng cho TẤT CẢ biến thể của sản phẩm
    if (!Array.isArray(appliedVariants) || appliedVariants.length === 0) return true;
    // Nếu không truyền biến thể cụ thể (hiển thị tổng quan sản phẩm) -> trả về true (sản phẩm có tham gia chương trình)
    if (!variantContext) return true;

    const normalizedSet = new Set(appliedVariants.map(v => String(v).trim().toLowerCase()).filter(Boolean));
    if (normalizedSet.size === 0) return true;

    const matchName = (type, name) => {
        if (!name) return false;
        const clean = String(name).trim().toLowerCase();
        if (!clean) return false;
        if (normalizedSet.has(clean)) return true;
        if (type && normalizedSet.has(`${type}:${clean}`)) return true;
        return false;
    };

    if (typeof variantContext === 'string') {
        const parts = variantContext.split('/').map(s => s.trim()).filter(Boolean);
        return parts.some(part => {
            const lower = part.toLowerCase();
            return normalizedSet.has(lower)
                || normalizedSet.has(`color:${lower}`)
                || normalizedSet.has(`pattern:${lower}`)
                || normalizedSet.has(`combo:${lower}`);
        });
    }

    if (typeof variantContext === 'object') {
        if (variantContext.name) {
            const type = variantContext.type || '';
            if (matchName(type, variantContext.name)) return true;
            if (!type && (matchName('color', variantContext.name) || matchName('pattern', variantContext.name) || matchName('combo', variantContext.name))) {
                return true;
            }
            return false;
        }
        const hasSpecific = Boolean(variantContext.color || variantContext.pattern || variantContext.combo || variantContext.comboVariant || variantContext.variant);
        if (!hasSpecific) return false;
        if (variantContext.color && matchName('color', variantContext.color)) return true;
        if (variantContext.pattern && matchName('pattern', variantContext.pattern)) return true;
        if ((variantContext.combo || variantContext.comboVariant) && matchName('combo', variantContext.combo || variantContext.comboVariant)) return true;
        if (variantContext.variant && typeof variantContext.variant === 'string') {
            return isVariantEligibleForFlashSale(appliedVariants, variantContext.variant);
        }
        return false;
    }

    return true;
}

export function getProductFlashSaleInfo(product, id, fsSettings = globalFlashSaleSettings, variantContext = null) {
    if (!fsSettings || !fsSettings.isActive) return null;
    const now = new Date();
    const startTime = fsSettings.startTime?.toDate ? fsSettings.startTime.toDate() : (fsSettings.startTime ? new Date(fsSettings.startTime) : null);
    const endTime = fsSettings.endTime?.toDate ? fsSettings.endTime.toDate() : (fsSettings.endTime ? new Date(fsSettings.endTime) : null);

    const isRunning = (!startTime || now >= startTime) && (!endTime || now <= endTime);
    const isUpcoming = startTime && now < startTime;

    const productId = id || product.id;
    const itemConfig = (fsSettings.items && productId) ? fsSettings.items[productId] : null;

    if (!itemConfig) {
        // Hỗ trợ chế độ đồng giá cũ nếu có
        if (isRunning && product.flashSaleGroup) {
            return {
                isRunning: true,
                isUpcoming: false,
                dealType: 'sale',
                isBogo: false,
                isB2G1: false,
                buyQty: 0,
                getQty: 0,
                appliedVariants: [],
                isPartialVariants: false,
                salePrice: product.flashSaleGroup,
                limit: product.stock || 999,
                sold: 0,
                isSoldOut: false
            };
        }
        return null;
    }

    const appliedVariants = Array.isArray(itemConfig.appliedVariants) ? itemConfig.appliedVariants.filter(Boolean) : [];
    const isPartialVariants = appliedVariants.length > 0;

    // Nếu có truyền biến thể cụ thể mà sản phẩm chỉ áp dụng cho danh sách biến thể nhất định -> kiểm tra khớp
    if (variantContext && isPartialVariants && !isVariantEligibleForFlashSale(appliedVariants, variantContext)) {
        return null;
    }

    const limit = itemConfig.limit !== undefined ? Number(itemConfig.limit) : 20;
    const sold = itemConfig.sold !== undefined ? Number(itemConfig.sold) : 0;
    const isSoldOut = limit > 0 && sold >= limit;
    const salePrice = Number(itemConfig.salePrice) || 0;
    const dealType = itemConfig.dealType || 'sale'; // 'sale' | 'bogo_same' | 'bogo_custom' | 'b2g1_same' | 'b2g1_custom'
    const isBogo1 = dealType === 'bogo_same' || dealType === 'bogo_custom';
    const isB2G1 = dealType === 'b2g1_same' || dealType === 'b2g1_custom';
    const isBogo = isBogo1 || isB2G1;
    const buyQty = isB2G1 ? 2 : (isBogo1 ? 1 : 0);
    const getQty = isBogo ? 1 : 0;
    const isSameGift = dealType === 'bogo_same' || dealType === 'b2g1_same';
    const giftProductId = itemConfig.giftProductId || (isSameGift ? productId : '');
    const giftVariants = Array.isArray(itemConfig.giftVariants)
        ? itemConfig.giftVariants.filter(Boolean)
        : (itemConfig.giftVariant ? [itemConfig.giftVariant] : []);
    const giftVariant = giftVariants.length === 1 ? giftVariants[0] : (itemConfig.giftVariant || '');
    const dealBadgeText = isB2G1 ? 'MUA 2 TẶNG 1' : (isBogo1 ? 'TẶNG 1' : '');
    const dealLabel = isB2G1 ? 'MUA 2 TẶNG 1' : (isBogo1 ? 'MUA 1 TẶNG 1' : '');

    return {
        isRunning,
        isUpcoming,
        dealType,
        isBogo,
        isB2G1,
        buyQty,
        getQty,
        dealBadgeText,
        dealLabel,
        giftProductId,
        giftVariant,
        giftVariants,
        appliedVariants,
        isPartialVariants,
        salePrice: salePrice > 0 ? salePrice : 0,
        limit,
        sold,
        isSoldOut,
        startTime,
        endTime
    };
}

export function getProductCurrentPrice(product, fsSettings = globalFlashSaleSettings, id = null, variantContext = null) {
    const fsInfo = getProductFlashSaleInfo(product, id || product.id, fsSettings, variantContext);
    if (fsInfo && fsInfo.isRunning && !fsInfo.isSoldOut && fsInfo.salePrice > 0) {
        return fsInfo.salePrice;
    }
    // Ưu tiên 1: Giá sale cố định đã nhập (ví dụ 99.000đ)
    if (product.salePrice !== undefined && product.salePrice !== null && Number(product.salePrice) > 0) {
        return Number(product.salePrice);
    }
    // Ưu tiên 2: Giảm theo % sale nếu không có giá sale cố định
    if (product.sale > 0) {
        return Math.round(product.price * (1 - product.sale / 100));
    }
    return product.price;
}

export function getProductEffectiveSale(product, fsSettings = globalFlashSaleSettings, id = null, variantContext = null) {
    const fsInfo = getProductFlashSaleInfo(product, id || product.id, fsSettings, variantContext);
    if (fsInfo && fsInfo.isRunning && !fsInfo.isSoldOut && fsInfo.salePrice > 0 && product.price > 0 && fsInfo.salePrice < product.price) {
        return Math.round((1 - fsInfo.salePrice / product.price) * 100);
    }
    return product.sale || 0;
}

// Hàm để lấy danh mục hiện tại (có thể dùng trong các module khác)
export function getDynamicCategories() {
    return dynamicCategories;
}

// Hàm hỗ trợ bảo mật: Chống tấn công XSS bằng cách mã hóa các ký tự đặc biệt
export function escapeHTML(str) { // Đảm bảo hàm này được export
    if (!str) return "";
    return str.toString().replace(/[&<>"']/g, function (m) {
        return {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        }[m];
    });
}

// Hàm hỗ trợ định dạng số điện thoại về chuẩn Việt Nam (bắt đầu bằng 0)
export function formatPhoneNumber(phone) {
    if (!phone) return '';
    // Xóa tất cả ký tự không phải số và dấu +
    let cleaned = phone.toString().replace(/[^\d+]/g, '');

    // Nếu bắt đầu bằng +84, đổi thành 0
    if (cleaned.startsWith('+84')) {
        return '0' + cleaned.substring(3);
    }
    // Nếu bắt đầu bằng 84 (không có +) và có vẻ là số di động VN (10-11 số)
    if (cleaned.startsWith('84') && cleaned.length >= 10) {
        return '0' + cleaned.substring(2);
    }
    // Nếu người dùng nhập 9xx... (thiếu số 0), thêm 0 vào đầu
    if (/^[1-9]/.test(cleaned) && cleaned.length >= 9 && cleaned.length <= 11) {
        return '0' + cleaned;
    }
    return cleaned;
}

/**
 * Hàm tạo Mã đơn hàng an toàn cho hệ thống lớn: 
 * Định dạng: TNG + DDMMYYYY + HHMMSSlll (mili giây) + -XXXX (ngẫu nhiên 4 ký tự chữ/số)
 */
export function generateOrderId() {
    const now = new Date();
    const pad = (n, l = 2) => String(n).padStart(l, '0');
    const dateStr = `${pad(now.getDate())}${pad(now.getMonth() + 1)}${now.getFullYear()}`;
    const timeStr = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}${pad(now.getMilliseconds(), 3)}`;
    // Sử dụng chuỗi ngẫu nhiên alphanumeric để tăng entropy (độ hỗn loạn), tránh trùng lặp
    const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `TNG-${dateStr}${timeStr}-${randomSuffix}`;
}

// 2. Logic UI: Thông báo Toast Cao cấp (Boutique Ceramic Style)
export function showToast(message, type = 'success', duration = 3500) {
    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        container.className = 'toast-container';
        document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    // Chọn biểu tượng theo nội dung hoặc phân loại
    let iconSvg = '';
    const msgStr = String(message || '').toLowerCase();
    const isFav = msgStr.includes('yêu thích');
    const isCart = msgStr.includes('giỏ hàng');

    if (isFav) {
        iconSvg = `<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l8.82-8.82 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`;
    } else if (isCart) {
        iconSvg = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>`;
    } else if (type === 'error' || type === 'danger') {
        iconSvg = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`;
    } else if (type === 'info') {
        iconSvg = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`;
    } else if (type === 'warning') {
        iconSvg = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;
    } else {
        iconSvg = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
    }

    toast.innerHTML = `
        <div class="toast-icon-badge">${iconSvg}</div>
        <div class="toast-content">${message}</div>
        <button type="button" class="toast-close-btn" aria-label="Đóng">&times;</button>
        <div class="toast-progress-bar" style="animation-duration: ${duration}ms;"></div>
    `;

    const closeBtn = toast.querySelector('.toast-close-btn');
    if (closeBtn) {
        closeBtn.onclick = () => dismissToast(toast);
    }

    container.appendChild(toast);

    const timer = setTimeout(() => dismissToast(toast), duration);

    function dismissToast(el) {
        clearTimeout(timer);
        if (!el || el.classList.contains('toast-exit')) return;
        el.classList.add('toast-exit');
        setTimeout(() => {
            if (el && el.parentNode) el.parentNode.removeChild(el);
        }, 300);
    }
}
window.showToast = showToast;

// ==========================================================================
// 2.1 HỆ THỐNG POPUP THÔNG BÁO / HỘP THOẠI CAO CẤP (PREMIUM DIALOGS)
// ==========================================================================
function getOrCreateDialogOverlay() {
    let overlay = document.getElementById('tng-dialog-overlay');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'tng-dialog-overlay';
        overlay.className = 'tng-dialog-overlay';
        overlay.innerHTML = `
            <div class="tng-dialog-card" id="tng-dialog-card">
                <div class="tng-dialog-icon-wrapper" id="tng-dialog-icon"></div>
                <h3 class="tng-dialog-title" id="tng-dialog-title">Thông báo</h3>
                <div class="tng-dialog-body" id="tng-dialog-body"></div>
                <div class="tng-dialog-input-wrapper" id="tng-dialog-input-wrap" style="display: none;">
                    <input type="text" class="tng-dialog-input" id="tng-dialog-input" />
                </div>
                <div class="tng-dialog-actions" id="tng-dialog-actions"></div>
            </div>
        `;
        document.body.appendChild(overlay);
    }
    return overlay;
}

const DIALOG_ICONS = {
    success: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>`,
    info: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`,
    warning: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
    danger: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`
};

/**
 * Hiển thị Popup Thông báo đẹp (Thay thế window.alert)
 * @param {string} message - Nội dung thông báo
 * @param {string} title - Tiêu đề thông báo
 * @param {'success'|'info'|'warning'|'danger'} type - Loại thông báo
 * @param {string} okText - Chữ nút Đóng
 * @returns {Promise<void>}
 */
export function showModalAlert(message, title = 'Thông báo', type = 'info', okText = 'Đã hiểu') {
    return new Promise((resolve) => {
        const overlay = getOrCreateDialogOverlay();
        const iconEl = document.getElementById('tng-dialog-icon');
        const titleEl = document.getElementById('tng-dialog-title');
        const bodyEl = document.getElementById('tng-dialog-body');
        const inputWrap = document.getElementById('tng-dialog-input-wrap');
        const actionsEl = document.getElementById('tng-dialog-actions');

        const safeType = DIALOG_ICONS[type] ? type : 'info';
        iconEl.className = `tng-dialog-icon-wrapper ${safeType}`;
        iconEl.innerHTML = DIALOG_ICONS[safeType];

        titleEl.innerText = title;
        bodyEl.innerText = message;
        bodyEl.className = message.length < 80 && !message.includes('\n') ? 'tng-dialog-body text-center' : 'tng-dialog-body';
        if (inputWrap) inputWrap.style.display = 'none';

        const btnClass = safeType === 'danger' ? 'tng-dialog-btn-danger' : (safeType === 'success' ? 'tng-dialog-btn-success' : 'tng-dialog-btn-primary');
        actionsEl.innerHTML = `<button type="button" class="tng-dialog-btn ${btnClass}" id="tng-dialog-btn-ok">${okText}</button>`;

        requestAnimationFrame(() => {
            overlay.classList.add('active');
        });

        const btnOk = document.getElementById('tng-dialog-btn-ok');
        const close = () => {
            overlay.classList.remove('active');
            resolve();
        };

        if (btnOk) {
            btnOk.onclick = close;
        }

        const handleKeyDown = (e) => {
            if (e.key === 'Escape' || e.key === 'Enter') {
                document.removeEventListener('keydown', handleKeyDown);
                close();
            }
        };
        document.addEventListener('keydown', handleKeyDown, { once: true });
    });
}

/**
 * Hiển thị Popup Xác nhận đẹp (Thay thế window.confirm)
 * @param {string} message - Câu hỏi xác nhận
 * @param {string} title - Tiêu đề
 * @param {object} options - Tùy chọn { confirmText, cancelText, type }
 * @returns {Promise<boolean>}
 */
export function showModalConfirm(message, title = 'Xác nhận', options = {}) {
    const {
        confirmText = 'Đồng ý',
        cancelText = 'Hủy bỏ',
        type = 'warning'
    } = options;

    return new Promise((resolve) => {
        const overlay = getOrCreateDialogOverlay();
        const iconEl = document.getElementById('tng-dialog-icon');
        const titleEl = document.getElementById('tng-dialog-title');
        const bodyEl = document.getElementById('tng-dialog-body');
        const inputWrap = document.getElementById('tng-dialog-input-wrap');
        const actionsEl = document.getElementById('tng-dialog-actions');

        const safeType = DIALOG_ICONS[type] ? type : 'warning';
        iconEl.className = `tng-dialog-icon-wrapper ${safeType}`;
        iconEl.innerHTML = DIALOG_ICONS[safeType];

        titleEl.innerText = title;
        bodyEl.innerText = message;
        bodyEl.className = message.length < 90 && !message.includes('\n') ? 'tng-dialog-body text-center' : 'tng-dialog-body';
        if (inputWrap) inputWrap.style.display = 'none';

        const btnConfirmClass = safeType === 'danger' ? 'tng-dialog-btn-danger' : (safeType === 'success' ? 'tng-dialog-btn-success' : 'tng-dialog-btn-primary');
        actionsEl.innerHTML = `
            <button type="button" class="tng-dialog-btn tng-dialog-btn-cancel" id="tng-dialog-btn-cancel">${cancelText}</button>
            <button type="button" class="tng-dialog-btn ${btnConfirmClass}" id="tng-dialog-btn-confirm">${confirmText}</button>
        `;

        requestAnimationFrame(() => {
            overlay.classList.add('active');
        });

        const btnConfirm = document.getElementById('tng-dialog-btn-confirm');
        const btnCancel = document.getElementById('tng-dialog-btn-cancel');

        const finish = (result) => {
            overlay.classList.remove('active');
            resolve(result);
        };

        if (btnConfirm) btnConfirm.onclick = () => finish(true);
        if (btnCancel) btnCancel.onclick = () => finish(false);

        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                finish(false);
            }
        };
        document.addEventListener('keydown', handleKeyDown, { once: true });
    });
}

/**
 * Hiển thị Popup Nhập liệu đẹp (Thay thế window.prompt)
 * @param {string} message - Hướng dẫn nhập
 * @param {string} defaultValue - Giá trị mặc định
 * @param {string} title - Tiêu đề
 * @param {object} options - Tùy chọn { placeholder, confirmText, cancelText, type }
 * @returns {Promise<string|null>}
 */
export function showModalPrompt(message, defaultValue = '', title = 'Nhập thông tin', options = {}) {
    const {
        placeholder = 'Nhập tại đây...',
        confirmText = 'Xác nhận',
        cancelText = 'Hủy',
        type = 'info'
    } = options;

    return new Promise((resolve) => {
        const overlay = getOrCreateDialogOverlay();
        const iconEl = document.getElementById('tng-dialog-icon');
        const titleEl = document.getElementById('tng-dialog-title');
        const bodyEl = document.getElementById('tng-dialog-body');
        const inputWrap = document.getElementById('tng-dialog-input-wrap');
        const inputEl = document.getElementById('tng-dialog-input');
        const actionsEl = document.getElementById('tng-dialog-actions');

        const safeType = DIALOG_ICONS[type] ? type : 'info';
        iconEl.className = `tng-dialog-icon-wrapper ${safeType}`;
        iconEl.innerHTML = DIALOG_ICONS[safeType];

        titleEl.innerText = title;
        bodyEl.innerText = message;
        bodyEl.className = 'tng-dialog-body text-center';

        if (inputWrap && inputEl) {
            inputWrap.style.display = 'block';
            inputEl.value = defaultValue || '';
            inputEl.placeholder = placeholder;
        }

        actionsEl.innerHTML = `
            <button type="button" class="tng-dialog-btn tng-dialog-btn-cancel" id="tng-dialog-btn-cancel">${cancelText}</button>
            <button type="button" class="tng-dialog-btn tng-dialog-btn-primary" id="tng-dialog-btn-confirm">${confirmText}</button>
        `;

        overlay.classList.add('active');

        const btnConfirm = document.getElementById('tng-dialog-btn-confirm');
        const btnCancel = document.getElementById('tng-dialog-btn-cancel');

        const finish = (result) => {
            overlay.classList.remove('active');
            resolve(result);
        };

        if (btnConfirm) {
            btnConfirm.onclick = () => {
                const val = inputEl ? inputEl.value : '';
                finish(val);
            };
        }
        if (btnCancel) btnCancel.onclick = () => finish(null);

        if (inputEl) {
            setTimeout(() => {
                inputEl.focus();
                inputEl.select();
            }, 50);

            inputEl.onkeydown = (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    finish(inputEl.value);
                } else if (e.key === 'Escape') {
                    finish(null);
                }
            };
        }
    });
}

// Gán toàn cục để mọi script có thể gọi trực tiếp
if (typeof window !== 'undefined') {
    window.showModalAlert = showModalAlert;
    window.showModalConfirm = showModalConfirm;
    window.showModalPrompt = showModalPrompt;
    window.showCustomAlert = showModalAlert;
    window.showCustomConfirm = showModalConfirm;
    window.showCustomPrompt = showModalPrompt;
    window.handleHeaderAvatarError = function (img) {
        if (!img) return;
        img.onerror = null;
        const placeholder = document.createElement('div');
        placeholder.id = 'header-user-avatar-img';
        placeholder.innerHTML = '<div class="header-user-avatar-placeholder" style="width:30px;height:30px;border-radius:50%;background:rgba(156,113,86,0.22);border:1.5px solid currentColor;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg></div>';
        img.replaceWith(placeholder);
    };
}

/**
 * Saves a contact message to Firestore.
 * @param {string} name - The name of the sender.
 * @param {string} phone - The phone number of the sender.
 * @param {string} message - The message content.
 */
export async function saveContactMessage(name, phone, message) {
    if (!db) {
        console.error("Firestore is not initialized.");
        throw new Error("Firestore not available.");
    }
    try {
        await addDoc(collection(db, "contact_messages"), {
            name: name,
            phone: phone,
            message: message,
            timestamp: serverTimestamp(),
            status: "new" // e.g., new, read, replied
        });
        console.log("Contact message saved to Firestore.");
    } catch (error) {
        console.error("Error saving contact message to Firestore:", error);
        throw error;
    }
}

/**
 * Hàm gửi Email thông báo dùng chung
 * @param {string} type - Loại thông báo (order, welcome, password, phone, promo)
 * @param {Object} params - Các biến dữ liệu đổ vào template email
 */
export async function sendEmailNotification(type, params) {
    const serviceId = "service_tiemnhagom"; // Cấu hình Service ID trong EmailJS gắn với gmail của bạn
    let templateId = "";

    switch (type) {
        case 'order': templateId = "template_order_confirm"; break;
        case 'welcome': templateId = "template_welcome"; break;
        case 'password': templateId = "template_password_reset"; break;
        case 'phone': templateId = "template_phone_update"; break;
        case 'promo': templateId = "template_promotion"; break;
    }

    try {
        await emailjs.send(serviceId, templateId, params);
    } catch (error) {
        console.error("Lỗi gửi email:", error);
    }
}

// Logic UI: Xem ảnh toàn màn hình dùng chung cho Gallery
export function setupFullScreenImages() {
    window.openFullScreen = (src) => {
        let overlay = document.getElementById('fullscreen-image-overlay');
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.id = 'fullscreen-image-overlay';
            overlay.className = 'fullscreen-overlay';
            overlay.innerHTML = `<img src="" alt="Toàn màn hình">`;
            overlay.onclick = () => overlay.style.display = 'none';
            document.body.appendChild(overlay);
        }
        const img = overlay.querySelector('img');
        img.src = src;
        overlay.style.display = 'flex';
    };
}

// 3. Logic UI: Nút cuộn lên đầu trang
export function setupScrollToTop() {
    const btnScrollTop = document.getElementById('btn-scroll-top');
    if (!btnScrollTop) return;
    window.addEventListener('scroll', () => {
        if (window.scrollY > 300) btnScrollTop.classList.add('show');
        else btnScrollTop.classList.remove('show');
    });
    btnScrollTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
}

// 3.1 Logic UI: Xử lý hiệu ứng header trong suốt khi ở đầu trang (áp dụng cho trang có Hero)
export function setupHeaderScroll() {
    const nav = document.querySelector('.navbar');
    const bottomNav = document.querySelector('.mobile-bottom-nav');
    if (!nav) return;

    // Kiểm tra xem trang có Hero Section (như trang chủ, trang Noel, trang Giới thiệu,...) không
    const hasHero = document.querySelector('.hero-carousel, .hero, #col-hero, .noel-landing-hero, .app-hero, .lookbook-hero, .about-hero');

    const handleScroll = () => {
        if (window.scrollY > 40) {
            nav.classList.add('scrolled');
            nav.classList.remove('transparent');
            if (hasHero && bottomNav) bottomNav.classList.add('scrolled-show');
        } else {
            if (hasHero) {
                nav.classList.add('transparent');
                if (bottomNav) bottomNav.classList.remove('scrolled-show');
            } else {
                nav.classList.remove('transparent');
            }
            nav.classList.remove('scrolled');
        }
    };

    if (window._tngHeaderScrollHandler) {
        window.removeEventListener('scroll', window._tngHeaderScrollHandler);
    }
    window._tngHeaderScrollHandler = handleScroll;
    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll(); // Cập nhật trạng thái ngay khi khởi tạo
}

// 3.2 Logic: Tự động liên kết đơn hàng vãng lai/tại shop vào UID tài khoản dựa trên SĐT
export async function autoLinkOrdersByPhone(userId, phone) {
    if (!phone || !db) return 0;
    try {
        const p0 = formatPhoneNumber(phone);
        const p84 = p0.startsWith('0') ? '+84' + p0.substring(1) : p0;
        const phoneVariants = [p0, p84];

        // 1. Tìm các tài khoản khách hàng cũ tạo trên POS (ghost users e.g. cust_...)
        const usersRef = collection(db, "users");
        const oldCustIds = [];
        try {
            const qUsers = query(usersRef, where("phone", "in", phoneVariants));
            const usersSnap = await getDocs(qUsers);
            usersSnap.forEach(uSnap => {
                if (uSnap.id !== userId) {
                    oldCustIds.push(uSnap.id);
                    const uData = uSnap.data();
                    if (uData.displayName || uData.address) {
                        updateDoc(doc(db, "users", userId), {
                            displayName: uData.displayName || '',
                            address: uData.address || ''
                        }, { merge: true }).catch(() => { });
                    }
                    if (uData.isGhost === true || uSnap.id.startsWith('cust_')) {
                        updateDoc(uSnap.ref, { isMerged: true, mergedTo: userId }).catch(() => { });
                    }
                }
            });
        } catch (e) { }

        // 2. Tìm tất cả đơn hàng theo SĐT (shippingAddress.phone, customerPhone, phone) hoặc oldCustIds
        const ordersRef = collection(db, "orders");
        const orderDocsToUpdate = new Map();

        try {
            const q1 = query(ordersRef, where("shippingAddress.phone", "in", phoneVariants));
            const s1 = await getDocs(q1);
            s1.forEach(d => { if (d.data().userId !== userId) orderDocsToUpdate.set(d.id, d.ref); });
        } catch (e) { }

        try {
            const q2 = query(ordersRef, where("customerPhone", "in", phoneVariants));
            const s2 = await getDocs(q2);
            s2.forEach(d => { if (d.data().userId !== userId) orderDocsToUpdate.set(d.id, d.ref); });
        } catch (e) { }

        try {
            const q3 = query(ordersRef, where("phone", "in", phoneVariants));
            const s3 = await getDocs(q3);
            s3.forEach(d => { if (d.data().userId !== userId) orderDocsToUpdate.set(d.id, d.ref); });
        } catch (e) { }

        if (oldCustIds.length > 0) {
            try {
                const q4 = query(ordersRef, where("customerId", "in", oldCustIds));
                const s4 = await getDocs(q4);
                s4.forEach(d => { if (d.data().userId !== userId) orderDocsToUpdate.set(d.id, d.ref); });
            } catch (e) { }
        }

        const updatePromises = [];
        orderDocsToUpdate.forEach((ref) => {
            updatePromises.push(updateDoc(ref, { userId: userId, customerId: userId }));
        });

        if (updatePromises.length > 0) await Promise.all(updatePromises);
        return updatePromises.length;
    } catch (e) { console.error("Auto-link orders error:", e); return 0; }
}

// 4. Logic Auth: Đăng nhập & Đăng xuất
export async function loginWithGoogle() {
    try {
        await signInWithPopup(auth, googleProvider);
        showToast("Đăng nhập thành công!");
        await new Promise(r => setTimeout(r, 500)); // Đợi Firebase cập nhật IndexedDB
        return true;
    } catch (error) {
        console.error(error);
        if (error?.code !== 'auth/popup-closed-by-user') {
            showToast("Lỗi đăng nhập Google: " + error.message, "error");
        }
        return false;
    }
}

export async function loginWithApple() {
    try {
        const appleProvider = new OAuthProvider('apple.com');
        appleProvider.addScope('email');
        appleProvider.addScope('name');
        await signInWithPopup(auth, appleProvider);
        showToast("Đăng nhập Apple thành công!");
        await new Promise(r => setTimeout(r, 500));
        return true;
    } catch (error) {
        console.error(error);
        if (error?.code === 'auth/popup-closed-by-user' || error?.code === 'auth/cancelled-popup-request') {
            return false;
        }
        if (error?.code === 'auth/operation-not-allowed') {
            showToast("Đăng nhập Apple trên Web chưa được bật trong Firebase Console.", "error");
        } else {
            showToast("Lỗi đăng nhập Apple: " + (error?.message || "Vui lòng thử lại."), "error");
        }
        return false;
    }
}

// Đăng nhập bằng Email/Password
export async function loginEmail(email, password) {
    try {
        await signInWithEmailAndPassword(auth, email, password);
        showToast("Đăng nhập thành công!");
        await new Promise(r => setTimeout(r, 500)); // Đợi Firebase cập nhật IndexedDB
        window.location.href = "../";
    } catch (error) {
        throw error;
    }
}

// Đăng ký tài khoản mới
export async function registerEmail(email, password) {
    try {
        await createUserWithEmailAndPassword(auth, email, password);
        showToast("Đăng ký tài khoản thành công!");
        window.location.href = "../";
    } catch (error) {
        throw error;
    }
}

// Quên mật khẩu
export async function resetPassword(email) {
    try {
        await sendPasswordResetEmail(auth, email);
        showToast("Link đặt lại mật khẩu đã được gửi vào Email của bạn.");
    } catch (error) {
        throw error;
    }
}

export async function logout() {
    try {
        await signOut(auth);
        localStorage.removeItem('tng_user_hint'); // Xóa gợi ý khi logout
        sessionStorage.removeItem('tng_current_tier'); sessionStorage.removeItem('tng_effective_uid'); sessionStorage.removeItem('tng_total_spent'); // Xóa cache hạng thẻ
        if (window.updateMembershipPrices) window.updateMembershipPrices(null);
        showToast("Đã đăng xuất");
        await new Promise(r => setTimeout(r, 500)); // Quan trọng: Đợi IndexedDB lưu trạng thái đăng xuất trước khi reload trang
    } catch (error) {
        showToast("Đăng xuất thất bại!", "error");
    }
}

// 5. Logic Giỏ hàng: Cập nhật số lượng
let lastCartBadgeTotal = null;
export async function updateCartCount(user = auth.currentUser) {
    let cart = [];
    if (user) {
        const cartSnap = await getDoc(doc(db, "carts", user.uid));
        if (cartSnap.exists()) cart = cartSnap.data().items || [];
    } else {
        cart = JSON.parse(localStorage.getItem('cart')) || [];
    }
    const total = cart.reduce((sum, item) => sum + (item.quantity || 0), 0);
    const countEls = document.querySelectorAll('.cart-count-badge');
    countEls.forEach(el => {
        el.innerText = total;
        el.style.display = total > 0 ? 'flex' : 'none';
    });
    if (lastCartBadgeTotal !== null && total !== lastCartBadgeTotal && total > 0) {
        animateCartBadgePop();
    }
    lastCartBadgeTotal = total;
}

// 6. Logic Yêu thích: Cập nhật số lượng
export async function updateFavoriteCount(user = auth.currentUser) {
    let favs = [];
    if (user) {
        const favSnap = await getDoc(doc(db, "favorites", user.uid));
        if (favSnap.exists()) favs = favSnap.data().productIds || [];
    } else {
        favs = JSON.parse(localStorage.getItem('favorites')) || [];
    }
    const countEls = document.querySelectorAll('.fav-count-badge');
    countEls.forEach(el => {
        el.innerText = favs.length;
        el.style.display = favs.length > 0 ? 'flex' : 'none';
    });
}

// 7. Logic Yêu thích: Toggle
export async function toggleFavoriteLogic(productId, callback) {
    let favs = [];
    const user = auth.currentUser;
    if (user) {
        const favRef = doc(db, "favorites", user.uid);
        const favSnap = await getDoc(favRef);
        favs = favSnap.exists() ? favSnap.data().productIds : [];
        if (favs.includes(productId)) favs = favs.filter(id => id !== productId);
        else favs.push(productId);
        await setDoc(favRef, { productIds: favs });
    } else {
        favs = JSON.parse(localStorage.getItem('favorites')) || [];
        if (favs.includes(productId)) favs = favs.filter(id => id !== productId);
        else favs.push(productId);
        localStorage.setItem('favorites', JSON.stringify(favs));
    }
    await updateFavoriteCount();
    if (callback) callback();
}

// 8. Logic Lịch sử: Lưu sản phẩm đã xem
export function addToHistory(productId, category = null) {
    let history = JSON.parse(localStorage.getItem('viewed_products')) || [];
    // Lọc bỏ mục cũ (hỗ trợ cả định dạng chuỗi cũ và object mới để tránh lỗi dữ liệu)
    history = history.filter(item => {
        const id = typeof item === 'string' ? item : item.id;
        return id !== productId;
    });
    // Lưu object kèm category để trang chủ không cần query lại Firestore
    history.unshift({ id: productId, category: category });
    if (history.length > 10) history.pop(); // Giữ tối đa 10 sản phẩm gần nhất
    localStorage.setItem('viewed_products', JSON.stringify(history));
}

// 9. Logic Tìm kiếm tức thì dùng chung (Autocomplete)
export async function initAutocomplete(inputId, suggestionsId, pathPrefix = '') {
    const input = document.getElementById(inputId);
    const box = document.getElementById(suggestionsId);
    let timer;

    if (!input || !box) return;

    input.addEventListener('input', () => {
        clearTimeout(timer);
        const val = input.value.trim().toLowerCase(); // Chuyển sang chữ thường để tìm kiếm
        // Chỉ tìm kiếm khi người dùng nhập từ 2 ký tự trở lên để tránh query quá rộng
        if (val.length < 2) { box.style.display = 'none'; return; }

        timer = setTimeout(async () => {
            box.innerHTML = `<div style="padding: 15px; text-align: center;"><div class="spinner"></div></div>`;
            box.style.display = 'block';

            try {
                // Để hỗ trợ tìm kiếm "chữ cái bất kỳ" (substring search) như "đũa" trong "gác đũa",
                // chúng ta sẽ lấy một số lượng lớn sản phẩm (ví dụ 100) được sắp xếp theo tên,
                // sau đó lọc client-side bằng includes().
                // LƯU Ý: Cách này có giới hạn. Nếu sản phẩm chứa từ khóa nằm ngoài 100 sản phẩm đầu tiên
                // theo thứ tự alphabet, nó sẽ không được tìm thấy. Để tìm kiếm chính xác hơn trên toàn bộ dữ liệu,
                // cần sử dụng dịch vụ tìm kiếm chuyên biệt như Algolia hoặc triển khai N-grams.
                const q = query(
                    collection(db, "products"),
                    limit(500)
                );

                const snap = await getDocs(q);
                const valClean = removeVietnameseTones(val);

                const rawCandidates = snap.docs
                    .map(d => ({ id: d.id, ...d.data() }))
                    .filter(p => !p.isHidden && !p.isOnlyEvent);

                // Mở rộng tìm kiếm cả sản phẩm biến thể độc lập (showOnProductPage === true)
                const candidates = expandProductsWithVariants(rawCandidates);

                // Tìm kiếm thông minh đa năng: Hỗ trợ đảo từ, không dấu, từ không liền nhau (ví dụ: "bình gốm", "gốm hoa", "hoa gốm")
                const results = searchAndRankProducts(candidates, val, 8);

                if (results.length === 0) {
                    box.innerHTML = `<div style="padding: 15px; text-align: center; color: #888; font-size: 0.85rem;">Không tìm thấy sản phẩm phù hợp</div>`;
                    return;
                }

                box.innerHTML = results.map(p => {
                    const hasSale = p.sale > 0;
                    const currentPrice = hasSale ? (p.salePrice || Math.round(p.price * (1 - p.sale / 100))) : p.price;
                    const safeName = escapeHTML(p.name);
                    const isOutOfStock = (p.stock || 0) <= 0;

                    let displayImg = p.imageUrl || p.thumbUrl;
                    if (!displayImg || displayImg.includes('placehold.co') || displayImg === 'https://placehold.co/400?text=No+Image') {
                        if (p.colorVariants && p.colorVariants[0] && p.colorVariants[0].imageUrl) displayImg = p.colorVariants[0].imageUrl;
                        else if (p.patternVariants && p.patternVariants[0] && p.patternVariants[0].imageUrl) displayImg = p.patternVariants[0].imageUrl;
                        else displayImg = 'https://placehold.co/100?text=No+Image';
                    }

                    const targetId = p.parentId || p.parentProductId || p.id;
                    let targetUrl = `${pathPrefix}product/index.html?id=${targetId}`;
                    if (p.isIndependentVariant && p.variantType && p.variantName) {
                        targetUrl += `&${p.variantType}=${encodeURIComponent(p.variantName)}`;
                    }

                    const displaySku = p.sku || targetId;

                    return `
                        <a href="${targetUrl}" class="suggestion-item">
                            <img src="${displayImg}" alt="${safeName}">
                            <div class="suggestion-info">
                                <h5>${safeName}</h5>
                                <div style="display: flex; gap: 10px; font-size: 0.7rem; margin-bottom: 2px;">
                                    <span style="color: #888;">Mã: ${displaySku}</span>
                                    <span style="color: ${isOutOfStock ? '#e74c3c' : '#27ae60'}; font-weight: 600;">${isOutOfStock ? 'Hết hàng' : 'Còn hàng'}</span>
                                </div>
                                <div class="suggestion-price-container">
                                    ${hasSale ? `<span class="suggestion-old-price">${new Intl.NumberFormat('vi-VN').format(p.price)} VND</span>` : ''}
                                    <span class="suggestion-current-price ${hasSale ? 'sale' : ''}">${new Intl.NumberFormat('vi-VN').format(currentPrice)} VND</span>
                                    ${hasSale ? `<span class="suggestion-sale-tag">-${p.sale}%</span>` : ''}
                                </div>
                            </div>
                        </a>`;
                }).join('');
            } catch (e) { console.error(e); }
        }, 200);
    });

    // Hỗ trợ nhấn phím Enter để chuyển đến trang danh sách sản phẩm với từ khóa tìm kiếm
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            const searchVal = input.value.trim();
            if (searchVal) {
                window.location.href = `${pathPrefix}products/index.html?search=${encodeURIComponent(searchVal)}`;
            }
        }
    });

    document.addEventListener('click', (e) => {
        if (!input.contains(e.target) && !box.contains(e.target)) box.style.display = 'none';
    });
}

// 10. Logic: Cookie Consent Popup
function setupCookieConsent(pathPrefix) {
    if (localStorage.getItem('cookie_choice_v1')) return;

    const consentDiv = document.createElement('div');
    consentDiv.className = 'cookie-consent';
    consentDiv.innerHTML = `
        <div class="cookie-content">
            <div class="cookie-text">
                <p>
                    <strong><i class="ti ti-cookie"></i> Tiệm Nhà Gốm:</strong> Chúng tôi sử dụng cookie để mang lại trải nghiệm tốt nhất. Bằng cách tiếp tục, bạn đồng ý với 
                    <a href="${pathPrefix}chinh-sach/privacy-policy.html">Chính sách bảo mật</a> của chúng tôi.
                </p>
            </div>
            <div class="cookie-actions">
                <button id="btn-decline-cookie" class="btn-outline">Từ chối</button>
                <button id="btn-accept-cookie" class="btn-dark">Chấp nhận</button>
            </div>
        </div>
    `;
    document.body.appendChild(consentDiv);

    setTimeout(() => consentDiv.classList.add('show'), 2000);

    const handleChoice = (choice) => {
        localStorage.setItem('cookie_choice_v1', choice);
        consentDiv.classList.remove('show');
        setTimeout(() => consentDiv.remove(), 600);
    };

    document.getElementById('btn-accept-cookie').onclick = () => handleChoice('accepted');
    document.getElementById('btn-decline-cookie').onclick = () => handleChoice('declined');
}

// 10.1 Logic: Thông báo yêu cầu truy cập vị trí của khách hàng (Location Permission Prompt)
export function setupLocationPrompt() {
    const savedConsent = localStorage.getItem('tng_location_consent');
    const dismissed = sessionStorage.getItem('tng_location_prompt_dismissed');

    // Nếu người dùng đã từng cho phép, tự động đồng bộ tọa độ ngầm
    if (savedConsent === 'granted' && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                const lat = pos.coords.latitude;
                const lon = pos.coords.longitude;
                sessionStorage.setItem('tng_user_lat', lat.toString());
                sessionStorage.setItem('tng_user_lon', lon.toString());
                const isHcm = isUserInHCM(null, lat, lon);
                if (isHcm) sessionStorage.setItem('tng_user_location', 'TP. Hồ Chí Minh');
                updateExpressDeliveryBadges(isHcm);
            },
            () => { },
            { timeout: 5000, maximumAge: 300000 }
        );
        return;
    }

    // Nếu đã từ chối hoặc người dùng bấm "Để sau" trong phiên này thì không hiện lại
    if (savedConsent === 'denied' || dismissed) {
        return;
    }

    // Nếu đang có popup rồi thì không tạo thêm
    if (document.getElementById('tng-location-prompt')) return;

    const promptDiv = document.createElement('div');
    promptDiv.className = 'tng-location-prompt';
    promptDiv.id = 'tng-location-prompt';
    promptDiv.innerHTML = `
        <div class="tng-loc-inner">
            <button class="tng-loc-close" id="btn-close-loc-prompt" title="Đóng">&times;</button>
            <div class="tng-loc-header">
                <div class="tng-loc-icon-wrap">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
                        <circle cx="12" cy="10" r="3"></circle>
                    </svg>
                </div>
                <div>
                    <h4 class="tng-loc-title">Xác định vị trí của bạn</h4>
                </div>
            </div>
            <p class="tng-loc-desc">
                Cho phép Tiệm Nhà Gốm biết vị trí của bạn để tự động kích hoạt dịch vụ <strong>Giao nhanh 4 Giờ</strong> (nội thành TP.HCM) và ước tính phí ship nhanh nhất.
            </p>
            <div class="tng-loc-actions">
                <button id="btn-later-location" class="tng-loc-btn-later">Để sau</button>
                <button id="btn-allow-location" class="tng-loc-btn-allow">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="3 11 22 2 13 21 11 13 3 11"></polygon></svg>
                    <span>Chia sẻ vị trí</span>
                </button>
            </div>
        </div>
    `;
    document.body.appendChild(promptDiv);

    // Hiển thị mượt mà sau 1.2s
    setTimeout(() => {
        if (promptDiv) promptDiv.classList.add('show');
    }, 1200);

    const closePrompt = () => {
        promptDiv.classList.remove('show');
        setTimeout(() => promptDiv.remove(), 500);
    };

    const handleAllow = () => {
        const btnAllow = document.getElementById('btn-allow-location');
        if (btnAllow) {
            btnAllow.innerHTML = `<span>Đang xác định...</span>`;
            btnAllow.disabled = true;
        }

        if (typeof navigator !== 'undefined' && navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
                (pos) => {
                    const lat = pos.coords.latitude;
                    const lon = pos.coords.longitude;
                    sessionStorage.setItem('tng_user_lat', lat.toString());
                    sessionStorage.setItem('tng_user_lon', lon.toString());
                    localStorage.setItem('tng_user_lat', lat.toString());
                    localStorage.setItem('tng_user_lon', lon.toString());
                    localStorage.setItem('tng_location_consent', 'granted');

                    const isHcm = isUserInHCM(null, lat, lon);
                    if (isHcm) {
                        sessionStorage.setItem('tng_user_location', 'TP. Hồ Chí Minh');
                        showToast('<i class="ti ti-confetti"></i> Vị trí: Nội thành TP.HCM (Hỗ trợ Giao nhanh 4 Giờ!)', 'success');
                    } else {
                        showToast('<i class="ti ti-map-pin"></i> Đã cập nhật vị trí của bạn thành công.', 'info');
                    }
                    updateExpressDeliveryBadges(isHcm);
                    closePrompt();
                },
                (err) => {
                    console.warn('Geolocation error / denied:', err);
                    localStorage.setItem('tng_location_consent', 'denied');
                    // Fallback qua IP
                    fetchUserLocation().then(loc => {
                        const isHcm = isUserInHCM(loc);
                        updateExpressDeliveryBadges(isHcm);
                    });
                    showToast('Chưa thể lấy GPS chính xác. Tiệm sẽ dùng vị trí ước lượng qua mạng.', 'info');
                    closePrompt();
                },
                { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
            );
        } else {
            localStorage.setItem('tng_location_consent', 'unsupported');
            closePrompt();
        }
    };

    document.getElementById('btn-allow-location')?.addEventListener('click', handleAllow);
    document.getElementById('btn-later-location')?.addEventListener('click', () => {
        sessionStorage.setItem('tng_location_prompt_dismissed', '1');
        closePrompt();
    });
    document.getElementById('btn-close-loc-prompt')?.addEventListener('click', () => {
        sessionStorage.setItem('tng_location_prompt_dismissed', '1');
        closePrompt();
    });
}
window.setupLocationPrompt = setupLocationPrompt;

// 8. Logic UI: Render thẻ sản phẩm dùng chung
export function updateMembershipPrices(tier) {
    try {
        if (!tier) {
            try {
                const tierStr = sessionStorage.getItem('tng_current_tier');
                if (tierStr) tier = JSON.parse(tierStr);
            } catch (e) { }
        }
        if (typeof window.updateV2PriceDisplay === 'function') {
            try { window.updateV2PriceDisplay(); } catch (_) { }
        }
        const containers = document.querySelectorAll('.dynamic-membership-price');
        if (!containers || containers.length === 0) return;

        // Nếu khách hàng chưa có hạng thành viên hoặc hạng chưa có chiết khấu (<= 0%), ẩn dòng giá thành viên
        if (!tier || !tier.discount || tier.discount <= 0) {
            containers.forEach(container => {
                container.innerHTML = '';
            });
            return;
        }

        const effectiveTier = tier;
        containers.forEach(container => {
            const currentPrice = parseInt(container.getAttribute('data-price')) || 0;
            if (!currentPrice) return;
            const itemCat = container.getAttribute('data-category') || '';
            const discPct = getCategoryDiscountPercent(effectiveTier, itemCat);
            if (!discPct || discPct <= 0) {
                container.innerHTML = '';
                return;
            }
            const memPrice = Math.round(currentPrice * (1 - discPct / 100));
            const isDetail = Boolean(container.closest('.product-detail-info') || container.closest('#product-detail-container') || container.closest('.product-detail') || container.closest('.product-price-row'));
            if (isDetail) {
                container.innerHTML = `
                    <div style="font-size: 0.9rem; display: flex; justify-content: space-between; align-items: center; padding: 6px 12px; border-radius: 8px; border: 1px solid #f0f0f0; background: #fafafa; margin-top: 10px; margin-bottom: 5px;">
                        <span style="color: ${effectiveTier.color || '#9C7156'}; font-weight: 600; display: flex; align-items: center; gap: 5px;">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"></path></svg>
                            Giá ${effectiveTier.name}
                        </span> 
                        <strong style="color: #9C7156; font-size: 1.1rem; font-weight: 800;">${new Intl.NumberFormat('vi-VN').format(memPrice)}đ</strong>
                    </div>`;
            } else {
                container.innerHTML = `
                    <div style="margin-top: 3px; font-size: 0.76rem; color: #9C7156; font-weight: 600; display: flex; align-items: center; gap: 4px;">
                        <span>Giá ${effectiveTier.name}</span>
                        <strong style="color: #9C7156; font-weight: 800;">${new Intl.NumberFormat('vi-VN').format(memPrice)}đ</strong>
                    </div>`;
            }
        });
    } catch (err) {
        console.warn("Lỗi khi cập nhật giá thành viên:", err);
    }
}
window.updateMembershipPrices = updateMembershipPrices;

// 8.1 Kiểm tra vị trí khách hàng tại nội thành TP. Hồ Chí Minh để hiển thị nhãn Giao Nhanh 4h
// Danh sách các khu vực ngoại thành hoặc tỉnh lân cận KHÔNG hỗ trợ giao hỏa tốc 4h
const EXCLUDED_OUTER_AREAS = [
    'hoc mon', 'hóc môn',
    'cu chi', 'củ chi',
    'binh chanh', 'bình chánh',
    'nha be', 'nhà bè',
    'can gio', 'cần giờ',
    'dong nai', 'đồng nai', 'bien hoa', 'biên hòa', 'long thanh', 'nhon trach', 'trang bom', 'vinh cuu',
    'vung tau', 'vũng tàu', 'ba ria', 'bà rịa', 'phu my', 'phú mỹ', 'con dao', 'côn đảo',
    'binh duong', 'bình dương', 'thu dau mot', 'thủ dầu một', 'di an', 'dĩ an', 'thuan an', 'thuận an', 'ben cat', 'bến cát', 'tan uyen', 'tân uyên', 'bau bang', 'bàu bàng',
    'long an', 'tan an', 'tân an', 'duc hoa', 'đức hòa', 'ben luc', 'bến lức', 'can giuoc', 'cần giuộc',
    'tay ninh', 'tây ninh',
    'tien giang', 'tiền giang', 'my tho', 'mỹ tho',
    'ha noi', 'hà nội', 'da nang', 'đà nẵng', 'can tho', 'cần thơ', 'hai phong', 'hải phòng'
];

function getDistanceFromHcmCenter(lat, lon) {
    if (!lat || !lon) return null;
    const HCM_LAT = 10.7769; // Tọa độ trung tâm TP.HCM (Quận 1 / Bến Thành)
    const HCM_LON = 106.7009;
    const R = 6371; // Bán kính Trái Đất theo km
    const dLat = (lat - HCM_LAT) * Math.PI / 180;
    const dLon = (lon - HCM_LON) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(HCM_LAT * Math.PI / 180) * Math.cos(lat * Math.PI / 180) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c; // Khoảng cách tính bằng km
}

export function isUserInHCM(locStr = null, lat = null, lon = null) {
    const loc = locStr || sessionStorage.getItem('tng_user_location') || '';
    if (!loc && lat === null && lon === null) return false;

    const norm = loc.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    // 1. Loại trừ ngay nếu chuỗi vị trí chứa huyện ngoại thành hoặc tỉnh lân cận
    const isExcluded = EXCLUDED_OUTER_AREAS.some(area => {
        const normArea = area.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        return norm.includes(normArea);
    });
    if (isExcluded) return false;

    // 2. Kiểm tra tọa độ GPS / IP nếu có (Bán kính nội thành HCM <= 16km từ Quận 1)
    if (lat === null || lon === null) {
        try {
            const rawLat = sessionStorage.getItem('tng_user_lat');
            const rawLon = sessionStorage.getItem('tng_user_lon');
            if (rawLat && rawLon) {
                lat = parseFloat(rawLat);
                lon = parseFloat(rawLon);
            }
        } catch (e) { }
    }

    if (lat !== null && lon !== null && !isNaN(lat) && !isNaN(lon)) {
        const dist = getDistanceFromHcmCenter(lat, lon);
        if (dist !== null) {
            // Nếu khoảng cách > 16km từ trung tâm TP.HCM -> Ngoại thành hoặc tỉnh khác -> Không giao 4h
            if (dist > 16) return false;
            // Nếu trong bán kính <= 16km -> Thuộc nội thành TP.HCM
            return true;
        }
    }

    // 3. Kiểm tra từ khóa TP.HCM hợp lệ
    const isHCM = norm.includes('ho chi minh') || norm.includes('hcm') || norm.includes('sai gon') || norm.includes('saigon') || norm.includes('tp.hcm');
    return isHCM;
}

export function getExpressDeliveryStatus() {
    const now = new Date();
    const hour = now.getHours();

    if (hour < 10) {
        return {
            badgeText: '4 Giờ',
            timeText: 'Giao trước 12h',
            fullDesc: 'Giao nhanh trước 12:00 trưa hôm nay (đặt từ sáng sớm trước 10h)',
            status: 'morning_before_10'
        };
    } else if (hour >= 10 && hour < 19) {
        return {
            badgeText: '4 Giờ',
            timeText: 'Giao trong 4h',
            fullDesc: 'Giao hỏa tốc nhận hàng trong 4 giờ tại nội thành TP.HCM (khung giờ 10h - 19h)',
            status: 'active_window'
        };
    } else {
        return {
            badgeText: '4 Giờ',
            timeText: 'Giao vào ngày mai',
            fullDesc: 'Giao nhanh trước 12:00 trưa ngày mai (áp dụng đơn đặt sau 19h tối)',
            status: 'evening_after_19'
        };
    }
}

export function updateExpressDeliveryBadges(isHcm = null) {
    if (isHcm === null) {
        isHcm = isUserInHCM();
    }
    const info = getExpressDeliveryStatus();

    // 1. Cập nhật các dòng thông tin trên thẻ sản phẩm
    const rows = document.querySelectorAll('.product-express-delivery-row');
    rows.forEach(r => {
        r.style.display = isHcm ? 'flex' : 'none';
        const timeEl = r.querySelector('.express-2h-time-text');
        if (timeEl) {
            timeEl.textContent = info.timeText;
        }
        const badgeEl = r.querySelector('.express-2h-badge');
        if (badgeEl) {
            badgeEl.setAttribute('title', info.fullDesc);
        }
    });

    // 2. Cập nhật dòng chi tiết trên trang chi tiết sản phẩm
    const detailItems = document.querySelectorAll('.express-2h-detail-item');
    detailItems.forEach(item => {
        item.style.display = isHcm ? 'flex' : 'none';
        const timeSpan = item.querySelector('.express-detail-time-text');
        if (timeSpan) {
            timeSpan.textContent = info.timeText;
        }
        const descSpan = item.querySelector('.express-detail-desc-text');
        if (descSpan) {
            descSpan.textContent = `(${info.fullDesc})`;
        }
        const badgeEl = item.querySelector('.express-2h-badge');
        if (badgeEl) {
            badgeEl.setAttribute('title', info.fullDesc);
        }
    });
}
window.updateExpressDeliveryBadges = updateExpressDeliveryBadges;
window.getExpressDeliveryStatus = getExpressDeliveryStatus;

export function getProductDisplayPrice(product = {}) {
    const base = Number(product.price) || 0;
    const salePrice = Number(product.salePrice) || (product.sale > 0 ? Math.round(base * (1 - Number(product.sale) / 100)) : base);
    return { minPrice: salePrice || base, maxPrice: base };
}

export function renderProductCardWithVariants(product, id, favsList = [], linkBase = 'product/index.html', options = {}) {
    const onlyBestSellers = Boolean(options.onlyBestSellers);
    const productIsBestSeller = !((product.stock || 0) <= 0) && ((Number(product.sold) || 0) >= 5 || Boolean(product.isBestSeller));

    let cardsHtml = '';
    if (!onlyBestSellers || productIsBestSeller) {
        cardsHtml += renderProductCard(product, id, favsList, linkBase);
    }

    // Render independent color variants
    if (product.colorVariants && Array.isArray(product.colorVariants)) {
        product.colorVariants.forEach(v => {
            const hasOwnStock = (v.stock !== undefined && v.stock !== null && v.stock !== '');
            const vStock = hasOwnStock ? Number(v.stock) : (Number(product.stock) || 0);
            const isManualOut = Boolean(v.manualOutOfStock);
            const vIsOutOfStock = isManualOut || Boolean(v.isOutOfStock) || vStock <= 0;
            const vSold = Number(v.sold) || 0;
            const vIsBestSeller = !vIsOutOfStock && (vSold >= 5 || Boolean(v.isBestSeller));
            const shouldShow = onlyBestSellers ? (v.showOnProductPage && vIsBestSeller) : v.showOnProductPage;

            if (shouldShow) {
                cardsHtml += renderProductCard(product, id, favsList, linkBase, {
                    type: 'color',
                    name: v.name,
                    imageUrl: v.imageUrl,
                    hoverImageUrl: v.hoverImageUrl || null,
                    price: v.price,
                    sale: v.sale,
                    salePrice: v.salePrice,
                    hex: v.hex,
                    stock: vStock,
                    sold: vSold,
                    manualOutOfStock: v.manualOutOfStock,
                    isOutOfStock: vIsOutOfStock,
                    isBestSeller: v.isBestSeller
                });
            }
        });
    }

    // Render independent pattern variants
    if (product.patternVariants && Array.isArray(product.patternVariants)) {
        product.patternVariants.forEach(v => {
            const hasOwnStock = (v.stock !== undefined && v.stock !== null && v.stock !== '');
            const vStock = hasOwnStock ? Number(v.stock) : (Number(product.stock) || 0);
            const isManualOut = Boolean(v.manualOutOfStock);
            const vIsOutOfStock = isManualOut || Boolean(v.isOutOfStock) || vStock <= 0;
            const vSold = Number(v.sold) || 0;
            const vIsBestSeller = !vIsOutOfStock && (vSold >= 5 || Boolean(v.isBestSeller));
            const shouldShow = onlyBestSellers ? (v.showOnProductPage && vIsBestSeller) : v.showOnProductPage;

            if (shouldShow) {
                cardsHtml += renderProductCard(product, id, favsList, linkBase, {
                    type: 'pattern',
                    name: v.name,
                    imageUrl: v.imageUrl,
                    hoverImageUrl: v.hoverImageUrl || null,
                    price: v.price,
                    sale: v.sale,
                    salePrice: v.salePrice,
                    stock: vStock,
                    sold: vSold,
                    manualOutOfStock: v.manualOutOfStock,
                    isOutOfStock: vIsOutOfStock,
                    isBestSeller: v.isBestSeller
                });
            }
        });
    }

    // Render independent combo variants
    if (product.comboVariants && Array.isArray(product.comboVariants)) {
        product.comboVariants.forEach(v => {
            const hasOwnStock = (v.stock !== undefined && v.stock !== null && v.stock !== '');
            const vStock = hasOwnStock ? Number(v.stock) : (Number(product.stock) || 0);
            const isManualOut = Boolean(v.manualOutOfStock);
            const vIsOutOfStock = isManualOut || Boolean(v.isOutOfStock) || vStock <= 0;
            const vSold = Number(v.sold) || 0;
            const vIsBestSeller = !vIsOutOfStock && (vSold >= 5 || Boolean(v.isBestSeller));
            const shouldShow = onlyBestSellers ? (v.showOnProductPage && vIsBestSeller) : v.showOnProductPage;

            if (shouldShow) {
                cardsHtml += renderProductCard(product, id, favsList, linkBase, {
                    type: 'combo',
                    name: v.name,
                    imageUrl: v.imageUrl || v.thumbUrl,
                    hoverImageUrl: v.hoverImageUrl || null,
                    price: v.price,
                    sale: v.sale,
                    salePrice: v.salePrice,
                    stock: vStock,
                    sold: vSold,
                    manualOutOfStock: v.manualOutOfStock,
                    isOutOfStock: vIsOutOfStock,
                    isBestSeller: v.isBestSeller
                });
            }
        });
    }

    return cardsHtml;
}

export function renderProductCard(product, id, favsList = [], linkBase = 'product/index.html', variantOverride = null) {
    const rating = product.rating || 5;
    let starsHtml = '';
    for (let i = 1; i <= 5; i++) starsHtml += i <= Math.round(rating) ? '<i class="ti ti-star-filled"></i>' : '<i class="ti ti-star"></i>';

    let variantPriceValue = null;
    let variantSaleValue = null;
    let variantSalePriceValue = null;
    if (variantOverride) {
        if (variantOverride.price && Number(variantOverride.price) > 0) variantPriceValue = Number(variantOverride.price);
        if (variantOverride.sale !== undefined && variantOverride.sale !== null && variantOverride.sale !== '') variantSaleValue = Number(variantOverride.sale);
        if (variantOverride.salePrice && Number(variantOverride.salePrice) > 0) variantSalePriceValue = Number(variantOverride.salePrice);
    }

    const basePrice = (variantPriceValue !== null && variantPriceValue > 0) ? variantPriceValue : product.price;
    let effSale = 0;
    if (variantSalePriceValue !== null && variantSalePriceValue > 0 && basePrice > 0) {
        effSale = Math.round((1 - variantSalePriceValue / basePrice) * 100);
    } else if (variantSaleValue !== null) {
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
        // Nếu sản phẩm có giá sale cố định và không có biến thể ghi đè giá riêng -> Giữ đúng giá salePrice cố định
        if (product.salePrice && Number(product.salePrice) > 0 && variantPriceValue === null && variantSaleValue === null) {
            mockProduct.salePrice = Number(product.salePrice);
        } else {
            mockProduct.salePrice = Math.round(basePrice * (1 - effSale / 100));
        }
    } else {
        mockProduct.salePrice = null;
    }

    const cardVariantContext = variantOverride ? { type: variantOverride.type, name: variantOverride.name } : null;
    const fsInfo = getProductFlashSaleInfo(mockProduct, id, globalFlashSaleSettings, cardVariantContext);
    const currentPrice = getProductCurrentPrice(mockProduct, globalFlashSaleSettings, id, cardVariantContext);
    const displaySale = getProductEffectiveSale(mockProduct, globalFlashSaleSettings, id, cardVariantContext);
    const hasSale = displaySale > 0;
    let isOutOfStock = Boolean(product.manualOutOfStock) || Boolean(product.isOutOfStock) || (product.stock || 0) <= 0;
    if (product.isCombo && Array.isArray(product.comboVariants) && product.comboVariants.length > 0) {
        const hasAnyAvailable = product.comboVariants.some(v => {
            const hasOwn = (v.stock !== undefined && v.stock !== null && v.stock !== '');
            const vStock = hasOwn ? Number(v.stock) : (Number(product.stock) || 0);
            const vOut = Boolean(v.manualOutOfStock) || Boolean(v.isOutOfStock);
            return !vOut && vStock > 0;
        });
        isOutOfStock = !hasAnyAvailable;
    }
    if (variantOverride) {
        const isManualOut = Boolean(variantOverride.manualOutOfStock);
        const hasOwnStock = (variantOverride.stock !== undefined && variantOverride.stock !== null && variantOverride.stock !== '');
        const vStock = hasOwnStock ? Number(variantOverride.stock) : (Number(product.stock) || 0);
        isOutOfStock = isManualOut || Boolean(variantOverride.isOutOfStock) || vStock <= 0;
    }
    const effectiveSold = (variantOverride && variantOverride.sold !== undefined)
        ? (Number(variantOverride.sold) || 0)
        : (Number(product.sold) || 0);

    const isBestSeller = !isOutOfStock && (
        variantOverride
            ? ((Number(variantOverride.sold) || 0) >= 5 || Boolean(variantOverride.isBestSeller))
            : ((Number(product.sold) || 0) >= 5 || Boolean(product.isBestSeller))
    );

    // Kiểm tra hàng mới: Được tạo trong vòng 14 ngày (2 tuần)
    const FOURTEEN_DAYS_MS = 1209600000;
    const createdAtMs = product.createdAt ? new Date(product.createdAt).getTime() : NaN;
    const isNewArrival = !isOutOfStock && !isNaN(createdAtMs) && ((Date.now() - createdAtMs) <= FOURTEEN_DAYS_MS) && ((Date.now() - createdAtMs) >= 0);

    const bestSellerBadge = isBestSeller ? `<div class="product-badge-circle badge-hot" title="Sản phẩm bán chạy"><span style="font-size: 0.56rem; font-weight: 700; text-transform: uppercase; line-height: 1; opacity: 0.85;">Bán</span><span style="font-size: 0.68rem; font-weight: 800; text-transform: uppercase; line-height: 1.1;">Chạy</span></div>` : '';
    const newArrivalBadge = isNewArrival ? `<div class="product-badge-circle badge-new" title="Hàng mới về trong 2 tuần"><span style="font-size: 0.56rem; font-weight: 700; text-transform: uppercase; line-height: 1; opacity: 0.85;">Hàng</span><span style="font-size: 0.72rem; font-weight: 800; text-transform: uppercase; line-height: 1.1;">Mới</span></div>` : '';
    const isNoelProduct = !isOutOfStock && Boolean(product.isNoel);
    const noelBadge = isNoelProduct ? `<div class="product-badge-circle badge-noel" title="Bộ sưu tập Giáng Sinh"><span style="font-size: 0.68rem; line-height: 1;"><i class="ti ti-christmas-tree"></i></span><span style="font-size: 0.6rem; font-weight: 800; text-transform: uppercase; line-height: 1.1; letter-spacing: 0.3px;">Noel</span></div>` : '';

    const isFsItem = fsInfo && fsInfo.isRunning && !fsInfo.isSoldOut;
    const hasLeftBadge = isOutOfStock || (isFsItem && fsInfo.isBogo) || hasSale;
    const showCornerRibbon = isNoelProduct && !hasLeftBadge && (window.noelHolidaySettings ? window.noelHolidaySettings.showCornerRibbon !== false : true);
    const cornerRibbonHtml = showCornerRibbon ? `
        <div class="noel-corner-ribbon-wrap">
            <div class="noel-corner-ribbon"><i class="ti ti-gift" style="font-size:0.6rem;"></i> Noel</div>
        </div>
    ` : '';

    const badgesCorner = (isBestSeller || isNewArrival || isNoelProduct) ? `
        <div class="product-badges-corner" style="position: absolute; top: 10px; right: 10px; z-index: 10; display: flex; flex-direction: column; gap: 6px; align-items: flex-end; pointer-events: none;">
            ${noelBadge}
            ${bestSellerBadge}
            ${newArrivalBadge}
        </div>
    ` : '';

    const priceHtml = hasSale
        ? `<p class="price" style="margin-bottom: 2px; display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px; white-space: nowrap;"><span class="current-price" style="color: #e53935; font-weight: 700; font-size: 1.05rem;">${new Intl.NumberFormat('vi-VN').format(currentPrice)}đ</span><span class="old-price" style="text-decoration: line-through; color: #94a3b8; font-size: 0.82rem; font-weight: 400;">${new Intl.NumberFormat('vi-VN').format(mockProduct.price)}đ</span></p>`
        : `<p class="price" style="margin-bottom: 2px; display: flex; align-items: baseline; gap: 6px; white-space: nowrap;"><span class="current-price" style="color: var(--text-black, #1c1d21); font-weight: 700; font-size: 1.05rem;">${new Intl.NumberFormat('vi-VN').format(mockProduct.price)}đ</span></p>`;

    // Render Progress Bar nếu có cấu hình Flash Sale
    let flashSaleBarHtml = '';
    if (fsInfo && fsInfo.isRunning) {
        if (fsInfo.isSoldOut) {
            flashSaleBarHtml = `
                <div class="flashsale-progress-wrapper">
                    <div class="flashsale-progress-bar sold-out">
                        <div class="flashsale-progress-fill" style="width: 100%;"></div>
                        <span class="flashsale-progress-text">ĐÃ HẾT SUẤT SALE (${fsInfo.sold}/${fsInfo.limit})</span>
                    </div>
                </div>
            `;
        } else {
            const percentSold = fsInfo.limit > 0 ? Math.min(100, Math.round((fsInfo.sold / fsInfo.limit) * 100)) : 0;
            const statusText = percentSold >= 80 ? `<i class="ti ti-bolt-filled"></i> SẮP CHÁY HÀNG ${fsInfo.sold}/${fsInfo.limit}` : `<i class="ti ti-flame-filled"></i> ĐÃ BÁN ${fsInfo.sold}/${fsInfo.limit}`;
            const textContrastStyle = percentSold < 45 ? 'color: #7C2D12; text-shadow: none;' : 'color: #FFFFFF;';
            flashSaleBarHtml = `
                <div class="flashsale-progress-wrapper">
                    <div class="flashsale-progress-bar">
                        <div class="flashsale-progress-fill" style="width: ${percentSold}%;"></div>
                        <span class="flashsale-progress-text" style="${textContrastStyle}">${statusText}</span>
                    </div>
                </div>
            `;
        }
    } else if (fsInfo && fsInfo.isUpcoming) {
        flashSaleBarHtml = `
            <div class="flashsale-progress-wrapper">
                <div class="flashsale-progress-bar" style="background: #FAF5EF; border-color: #E8CCB2;">
                    <span class="flashsale-progress-text" style="color: #7D563D; text-shadow: none;"><i class="ti ti-alarm"></i> Sắp mở bán Flash Sale (${fsInfo.limit} suất)</span>
                </div>
            </div>
        `;
    }

    let memPriceHtml = '';
    try {
        let activeTier = null;
        const tierStr = sessionStorage.getItem('tng_current_tier');
        if (tierStr) {
            const parsed = JSON.parse(tierStr);
            if (parsed && parsed.discount > 0) activeTier = parsed;
        }
        // Chỉ hiển thị giá thành viên nếu tài khoản thực tế đạt hạng có chiết khấu (> 0%)
        const cardCatAttr = escapeHTML(product.parentCategory || product.category || '');
        const cardDiscPct = activeTier ? getCategoryDiscountPercent(activeTier, product) : 0;
        if (activeTier && cardDiscPct > 0) {
            const memPrice = Math.round(currentPrice * (1 - cardDiscPct / 100));
            memPriceHtml = `
                <div class="dynamic-membership-price" data-price="${currentPrice}" data-category="${cardCatAttr}" style="margin-top: 3px; font-size: 0.76rem; color: #9C7156; font-weight: 600; display: flex; align-items: center; gap: 4px;">
                    <span>Giá ${activeTier.name} (-${cardDiscPct}%)</span>
                    <strong style="color: #9C7156; font-weight: 800;">${new Intl.NumberFormat('vi-VN').format(memPrice)}đ</strong>
                </div>
            `;
        } else {
            memPriceHtml = `<div class="dynamic-membership-price" data-price="${currentPrice}" data-category="${cardCatAttr}"></div>`;
        }
    } catch (e) { }

    let saleBadge = '';
    if (isFsItem && fsInfo.isBogo) {
        const badgeText = fsInfo.isB2G1 ? 'MUA 2 TẶNG 1' : 'TẶNG 1';
        saleBadge = `<div class="sale-badge" style="background: linear-gradient(135deg, #9C7156, #2B2928); color: #FFFFFF; width: auto; height: auto; border-radius: 999px; font-size: 0.66rem; font-weight: 800; padding: 4px 9px; letter-spacing: 0.35px; white-space: nowrap;">${badgeText}</div>`;
    } else if (hasSale) {
        saleBadge = `<div class="sale-badge" style="${isFsItem ? 'background: linear-gradient(135deg, #9C7156, #2B2928); color: #FFFFFF; font-weight: 800;' : ''}">-${displaySale}%</div>`;
    }
    const stockBadge = isOutOfStock ? `<div class="out-of-stock-badge">Hết hàng</div>` : '';
    const isFav = favsList.includes(id);
    const sparkleClass = ''; // hasSale ? 'sale-sparkle' : '';
    const outOfStockClass = isOutOfStock ? 'is-out-of-stock' : '';

    let finalImageUrl = product.thumbUrl || product.imageUrl;
    let displayName = product.name;
    let linkUrl = `${linkBase}?id=${id}`;

    if (variantOverride) {
        if (variantOverride.imageUrl) finalImageUrl = variantOverride.imageUrl;
        displayName = `${product.name} - ${variantOverride.name}`;
        linkUrl += `&${variantOverride.type}=${encodeURIComponent(variantOverride.name)}`;
    }

    const isPlaceholder = !finalImageUrl || finalImageUrl.includes('placehold.co') || finalImageUrl.includes('via.placeholder.com');

    if (isPlaceholder && !variantOverride) {
        let variantImage = null;
        if (product.isCombo && Array.isArray(product.comboVariants) && product.comboVariants.length > 0) {
            const firstComboWithImage = product.comboVariants.find(v => v && (v.imageUrl || v.thumbUrl));
            if (firstComboWithImage) variantImage = firstComboWithImage.imageUrl || firstComboWithImage.thumbUrl;
        }
        if (!variantImage && product.colorVariants && product.colorVariants.length > 0) {
            const firstColorWithImage = product.colorVariants.find(v => v && v.imageUrl);
            if (firstColorWithImage) variantImage = firstColorWithImage.imageUrl;
        }
        if (!variantImage && product.patternVariants && product.patternVariants.length > 0) {
            const firstPatternWithImage = product.patternVariants.find(v => v && v.imageUrl);
            if (firstPatternWithImage) variantImage = firstPatternWithImage.imageUrl;
        }
        if (!variantImage && product.patterns && typeof product.patterns[0] === 'object') {
            const firstPatternWithImage = product.patterns.find(v => v && v.imageUrl);
            if (firstPatternWithImage) variantImage = firstPatternWithImage.imageUrl;
        }

        if (variantImage) {
            finalImageUrl = variantImage;
        } else if (!finalImageUrl) {
            finalImageUrl = 'https://placehold.co/300x300?text=No+Image';
        }
    }

    // Ảnh thứ 2 khi di chuột: Nếu là biến thể độc lập thì lấy ảnh hover riêng của biến thể đó, ngược lại lấy ảnh hover chung của sản phẩm
    const secondaryImageUrl = variantOverride
        ? (variantOverride.hoverImageUrl || null)
        : (product.hoverImageUrl || product.hoverImage || null);

    const isHcm = isUserInHCM();
    const deliveryInfo = getExpressDeliveryStatus();
    const express2hBadge = `
        <div class="product-express-delivery-row" style="margin-top: 5px; display: ${isHcm ? 'flex' : 'none'}; align-items: center; gap: 6px; flex-wrap: wrap;">
            <div class="express-2h-badge" title="${deliveryInfo.fullDesc}">
                <svg viewBox="0 0 20 16" fill="currentColor">
                    <path d="M1 4h3v1.5H1V4zm-1 3.5h4V9H0V7.5zm2 3.5h3v1.5H2V11z"/>
                    <path d="M6 3h8v6h3.5l2.5 3v3h-2a2 2 0 0 1-4 0h-4a2 2 0 0 1-4 0H5V3h1zm9.5 2.5V8H18l-1.67-2.5H15.5zM7.5 15a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm8 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2z"/>
                </svg>
                <span>${deliveryInfo.badgeText}</span>
            </div>
            <span class="express-2h-time-text" style="font-size: 0.72rem; color: #c2410c; font-weight: 600;">${deliveryInfo.timeText}</span>
        </div>
    `;

    return `
    <div class="product-card ${sparkleClass} ${outOfStockClass}">
        <div class="product-card-image">
            <a href="${linkUrl}">
                <img class="product-card-img-primary" src="${finalImageUrl}" 
                     alt="${displayName}" loading="lazy" width="300" height="300">
                ${secondaryImageUrl ? `
                <img class="product-card-img-secondary" src="${secondaryImageUrl}" 
                     alt="${displayName} - Chi tiết" loading="lazy" width="300" height="300">
                ` : ''}
            </a>
            ${cornerRibbonHtml}
            ${isOutOfStock ? stockBadge : saleBadge}
            ${badgesCorner}
        </div>
        <div class="product-card-info">
            <div class="product-sku-row">
                <span class="product-sku">Mã: ${id}</span>
                ${effectiveSold > 0 ? `<span class="product-sold-mini">Đã bán ${effectiveSold}</span>` : ''}
            </div>
            <a href="${linkUrl}" class="product-title-link">
                <h3>${displayName}</h3>
            </a>
            <div class="product-rating-row">
                <div class="rating-mini" style="display: none;">${starsHtml}</div>
            </div>
            <div class="product-price-block">
                <div class="product-price-foot">
                    ${priceHtml}
                    <a href="${linkUrl}" class="tng-pc-arrow" aria-label="Xem ${displayName}">&#8599;</a>
                </div>
                ${flashSaleBarHtml}
                ${memPriceHtml}
            </div>
            ${express2hBadge}
        </div>
    </div>
    `;
}

// Hiệu ứng bay vào giỏ hàng (Fly-to-Cart) với quỹ đạo Parabol & Cart Bounce
export function flyToCart(sourceEl, imageUrl, options = {}) {
    return new Promise((resolve) => {
        try {
            const targetEl = document.getElementById('btn-open-cart') ||
                             document.querySelector('.nav-icon-btn[title="Giỏ hàng"]') ||
                             document.querySelector('.cart-icon-wrapper');

            if (!targetEl) {
                resolve();
                return;
            }

            if (prefersReducedMotion()) {
                animateCartBadgePop();
                resolve();
                return;
            }

            const targetRect = targetEl.getBoundingClientRect();
            if (!targetRect || targetRect.width === 0) {
                resolve();
                return;
            }

            let startRect = null;
            if (sourceEl && typeof sourceEl.getBoundingClientRect === 'function') {
                startRect = sourceEl.getBoundingClientRect();
            }

            if (!startRect || startRect.width === 0 || startRect.height === 0) {
                const mainImg = document.getElementById('v2-main-img') || document.getElementById('main-product-image');
                if (mainImg) {
                    startRect = mainImg.getBoundingClientRect();
                } else {
                    startRect = {
                        left: window.innerWidth / 2 - 32,
                        top: window.innerHeight / 2 - 32,
                        width: 64,
                        height: 64
                    };
                }
            }

            const imgUrl = imageUrl || (sourceEl && sourceEl.tagName === 'IMG' ? sourceEl.src : '') || '../Asset/icons/favicon.png';

            const flyer = document.createElement('img');
            flyer.src = imgUrl;
            flyer.className = 'flying-cart-item';

            const startSize = 64;
            const startX = startRect.left + (startRect.width / 2) - (startSize / 2);
            const startY = startRect.top + (startRect.height / 2) - (startSize / 2);

            flyer.style.left = `${startX}px`;
            flyer.style.top = `${startY}px`;
            flyer.style.transform = 'translate3d(0, 0, 0) scale(1)';
            flyer.style.opacity = '1';

            document.body.appendChild(flyer);

            const targetX = targetRect.left + (targetRect.width / 2) - (startSize / 2);
            const targetY = targetRect.top + (targetRect.height / 2) - (startSize / 2);
            const deltaX = targetX - startX;
            const deltaY = targetY - startY;
            const dist = Math.hypot(deltaX, deltaY);
            const arcLift = Math.min(130, Math.max(48, dist * 0.22));
            const midX = deltaX * 0.45;
            const midY = Math.min(0, deltaY) * 0.45 - arcLift;

            let finished = false;
            const finalizeFlight = () => {
                if (finished) return;
                finished = true;
                if (flyer && flyer.parentNode) {
                    flyer.parentNode.removeChild(flyer);
                }
                animateCartBadgePop();
                targetEl.classList.remove('cart-bounce');
                void targetEl.offsetWidth;
                targetEl.classList.add('cart-bounce');

                setTimeout(() => {
                    targetEl.classList.remove('cart-bounce');
                }, 680);

                resolve();
            };

            if (typeof flyer.animate === 'function') {
                const anim = flyer.animate([
                    { transform: 'translate3d(0px, 0px, 0) scale(1) rotate(0deg)', opacity: 1, offset: 0 },
                    { transform: `translate3d(${midX.toFixed(1)}px, ${midY.toFixed(1)}px, 0) scale(0.72) rotate(160deg)`, opacity: 0.94, offset: 0.48 },
                    { transform: `translate3d(${deltaX.toFixed(1)}px, ${deltaY.toFixed(1)}px, 0) scale(0.24) rotate(320deg)`, opacity: 0.25, offset: 1 }
                ], {
                    duration: 620,
                    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                    fill: 'forwards'
                });
                anim.onfinish = finalizeFlight;
                anim.oncancel = finalizeFlight;
                setTimeout(finalizeFlight, 680);
            } else {
                requestAnimationFrame(() => {
                    flyer.style.transition = 'transform 0.58s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.58s ease';
                    flyer.style.transform = `translate3d(${deltaX.toFixed(1)}px, ${deltaY.toFixed(1)}px, 0) scale(0.24)`;
                    flyer.style.opacity = '0.25';
                });
                setTimeout(finalizeFlight, 620);
            }
        } catch (err) {
            console.error('Lỗi hiệu ứng flyToCart:', err);
            resolve();
        }
    });
}
window.flyToCart = flyToCart;

// 9. Logic Giỏ hàng: Thêm sản phẩm
export async function addToCart(productData, options = {}) {
    window.addToCart = addToCart;
    let cart = [];
    const user = auth.currentUser;

    if (user) {
        const cartRef = doc(db, "carts", user.uid);
        const cartSnap = await getDoc(cartRef);
        cart = cartSnap.exists() ? cartSnap.data().items : [];
    } else {
        cart = JSON.parse(localStorage.getItem('cart')) || [];
    }

    const variantStr = productData.variant || '';
    const itemVariantContext = {
        color: productData.color || null,
        pattern: productData.pattern || null,
        comboVariant: productData.comboVariant || productData.combo || null,
        variant: variantStr || null
    };
    const existingItem = cart.find(item => item.id === productData.id && (item.variant || '') === variantStr && !item.isGift);
    if (existingItem) existingItem.quantity += productData.quantity;
    else cart.push(productData);

    // Kiểm tra cấu hình Flash Sale để áp dụng ưu đãi Mua 1 Tặng 1 / Mua 2 Tặng 1
    let bogoGiftAdded = false;
    let bogoNeedMoreHint = '';
    try {
        const fsSettings = await fetchFlashSaleSettings();
        const fsInfo = getProductFlashSaleInfo(
            { id: productData.id, price: productData.price },
            productData.id,
            fsSettings,
            itemVariantContext
        );
        if (fsInfo && fsInfo.isRunning && !fsInfo.isSoldOut && fsInfo.isBogo) {
            const buyQty = fsInfo.buyQty || 1;
            const getQty = fsInfo.getQty || 1;
            const dealLabelText = fsInfo.isB2G1 ? 'Mua 2 Tặng 1' : 'Mua 1 Tặng 1';
            const targetItem = existingItem || productData;
            targetItem.isBogoMain = true;
            targetItem.dealType = fsInfo.dealType;
            targetItem.buyQty = buyQty;
            targetItem.getQty = getQty;
            targetItem.dealNote = dealLabelText;

            // Tính tổng số lượng các item hợp lệ của sản phẩm này trong giỏ
            const totalEligibleQty = cart
                .filter(item => !item.isGift && item.id === productData.id && isVariantEligibleForFlashSale(fsInfo.appliedVariants, {
                    color: item.color || null,
                    pattern: item.pattern || null,
                    comboVariant: item.comboVariant || item.combo || null,
                    variant: item.variant || null
                }))
                .reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);

            const expectedGiftQty = Math.floor(totalEligibleQty / buyQty) * getQty;
            const giftPid = fsInfo.giftProductId || productData.id;
            const giftCartId = `gift_${giftPid}_for_${productData.id}`;
            const existingGiftIdx = cart.findIndex(item => item.id === giftCartId || (item.isGift && item.parentProductId === productData.id));

            if (expectedGiftQty > 0) {
                if (existingGiftIdx > -1) {
                    const existingGift = cart[existingGiftIdx];
                    const prevQty = Number(existingGift.quantity) || 0;
                    existingGift.quantity = expectedGiftQty;
                    existingGift.dealType = fsInfo.dealType;
                    existingGift.buyQty = buyQty;
                    existingGift.getQty = getQty;
                    existingGift.dealLabel = dealLabelText;
                    if (Array.isArray(existingGift.giftSelections) && existingGift.giftSelections.length > 0) {
                        const curSum = existingGift.giftSelections.reduce((s, x) => s + (Number(x.qty) || 0), 0);
                        if (expectedGiftQty > curSum) {
                            existingGift.giftSelections[0].qty = (Number(existingGift.giftSelections[0].qty) || 0) + (expectedGiftQty - curSum);
                        } else if (expectedGiftQty < curSum) {
                            let excess = curSum - expectedGiftQty;
                            for (let i = existingGift.giftSelections.length - 1; i >= 0 && excess > 0; i--) {
                                const take = Math.min(existingGift.giftSelections[i].qty, excess);
                                existingGift.giftSelections[i].qty -= take;
                                excess -= take;
                                if (existingGift.giftSelections[i].qty <= 0) existingGift.giftSelections.splice(i, 1);
                            }
                        }
                    } else if (prevQty !== expectedGiftQty && existingGift.giftVariantKey) {
                        existingGift.giftSelections = [{
                            key: existingGift.giftVariantKey,
                            type: existingGift.color ? 'color' : (existingGift.pattern ? 'pattern' : (existingGift.comboVariant ? 'combo' : '')),
                            name: existingGift.color || existingGift.pattern || existingGift.comboVariant || 'Mặc định',
                            imageUrl: existingGift.image || '',
                            qty: expectedGiftQty
                        }];
                    }
                } else {
                    let giftName = `${productData.name} (Quà tặng ${dealLabelText})`;
                    let giftImage = productData.image;
                    let giftData = null;
                    try {
                        const giftSnap = await getDoc(doc(db, "products", giftPid));
                        if (giftSnap.exists()) {
                            giftData = giftSnap.data();
                            giftName = `${giftData.name} (Quà tặng ${dealLabelText})`;
                            giftImage = giftData.thumbUrl || giftData.imageUrl || productData.image;
                        }
                    } catch (e) {
                        console.error("Lỗi lấy thông tin quà tặng BOGO:", e);
                    }

                    const allGiftVariants = giftData ? getProductAllVariants(giftData) : [];
                    const allowedGiftKeys = Array.isArray(fsInfo.giftVariants)
                        ? fsInfo.giftVariants.filter(Boolean)
                        : (fsInfo.giftVariant ? [fsInfo.giftVariant] : []);
                    const eligibleGiftVariants = allowedGiftKeys.length > 0
                        ? allGiftVariants.filter(v => isVariantEligibleForFlashSale(allowedGiftKeys, { type: v.type, name: v.name }))
                        : allGiftVariants;
                    const allowGiftVariantChoice = eligibleGiftVariants.length > 1;
                    let chosenGiftVar = null;

                    if (eligibleGiftVariants.length > 0) {
                        if (giftPid === productData.id) {
                            chosenGiftVar = eligibleGiftVariants.find(v =>
                                (productData.color && v.type === 'color' && v.name === productData.color) ||
                                (productData.pattern && v.type === 'pattern' && v.name === productData.pattern) ||
                                ((productData.comboVariant || productData.combo) && v.type === 'combo' && v.name === (productData.comboVariant || productData.combo))
                            ) || null;
                        }
                        if (!chosenGiftVar) {
                            chosenGiftVar = eligibleGiftVariants.find(v => (v.stock || 0) > 0) || eligibleGiftVariants[0];
                        }
                    }

                    if (chosenGiftVar?.imageUrl) giftImage = chosenGiftVar.imageUrl;

                    cart.push({
                        id: giftCartId,
                        realProductId: giftPid,
                        name: giftName,
                        price: 0,
                        originalPrice: giftData?.price || productData.price,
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
                        parentProductId: productData.id,
                        dealType: fsInfo.dealType,
                        dealLabel: dealLabelText,
                        buyQty,
                        getQty,
                        category: giftData?.category || productData.category || 'Gifts'
                    });
                }
                bogoGiftAdded = true;
            } else {
                if (existingGiftIdx > -1) {
                    cart.splice(existingGiftIdx, 1);
                }
                if (buyQty > 1) {
                    const needMore = buyQty - (totalEligibleQty % buyQty);
                    bogoNeedMoreHint = ` — Mua thêm ${needMore} sản phẩm để nhận ngay 1 quà tặng 0đ (${dealLabelText})!`;
                }
            }
        }
    } catch (err) {
        console.error("Lỗi kiểm tra ưu đãi tặng quà khi thêm giỏ hàng:", err);
    }

    if (user) await setDoc(doc(db, "carts", user.uid), { items: cart });
    else localStorage.setItem('cart', JSON.stringify(cart));

    await updateCartCount();

    // Kích hoạt Micro-animation Fly-to-Cart
    const sourceEl = options.sourceEl || document.getElementById('v2-main-img') || document.getElementById('main-product-image');
    if (sourceEl && productData.image) {
        flyToCart(sourceEl, productData.image);
    }

    if (options.skipDrawer) {
        return;
    }

    // Mở Drawer giỏ hàng sau khi sản phẩm bay tới đích để tạo cảm giác mượt mà
    setTimeout(() => {
        if (bogoNeedMoreHint) {
            showToast(`Đã thêm ${productData.name}${bogoNeedMoreHint}`);
        }
        if (typeof openDrawerCart === 'function') {
            openDrawerCart();
        } else if (window.openDrawerCart) {
            window.openDrawerCart();
        } else if (!bogoNeedMoreHint) {
            const giftNotice = bogoGiftAdded ? ' (Kèm quà tặng 0đ)' : '';
            showToast(`Đã thêm ${productData.quantity} ${productData.name}${giftNotice} vào giỏ hàng!`);
        }
    }, 450);
}

// 8. Logic Tổng hợp: Khởi tạo Header & Auth cho mọi trang
export async function initHeader(pathPrefix = './', onAuthChangeCallback = null) {
    // HIỂN THỊ NHANH: Kiểm tra gợi ý đăng nhập từ localStorage để hiện icon ngay lập tức (Skeleton/Placeholder)
    const userHint = JSON.parse(localStorage.getItem('tng_user_hint'));

    // Chạy song song: Tải component và Lắng nghe Auth
    const componentsPromise = loadSharedComponents(pathPrefix);

    // Tải trước cài đặt Flash Sale để render thẻ sản phẩm đúng giá
    const fsPromise = fetchFlashSaleSettings();

    // KIỂM TRA CHẾ ĐỘ BẢO TRÌ (Chạy độc lập để redirect nhanh nhất có thể cho cả khách và thành viên)
    const maintenancePromise = (async () => {
        try {
            const systemSnap = await getDoc(doc(db, "settings", "system"));
            if (systemSnap.exists()) {
                const settings = systemSnap.data();
                if (noelEngine && typeof noelEngine.applySystemSettings === 'function') {
                    noelEngine.applySystemSettings(settings);
                }
                const now = new Date();
                const countdownDate = settings.countdownDate ? settings.countdownDate.toDate() : null;
                // Bảo trì hoạt động khi: Mode bật VÀ (không có ngày hẹn HOẶC chưa tới ngày hẹn)
                const isMaintenanceActive = settings.maintenanceMode && (!countdownDate || now < countdownDate);

                if (isMaintenanceActive) {
                    // Nếu đang ở trang bảo trì/admin/login thì không redirect nữa để tránh vòng lặp
                    const isExcludedPage = window.location.pathname.includes('/maintenance/') ||
                        window.location.pathname.includes('/DashBoard/') ||
                        window.location.pathname.includes('/admin/') ||
                        window.location.pathname.includes('/login/');
                    if (isExcludedPage) return false;

                    return true; // Trả về true để báo hiệu cần kiểm tra quyền admin trước khi redirect
                }
            }
        } catch (err) {
            console.error("Lỗi kiểm tra trạng thái hệ thống:", err);
        }
        return false;
    })();

    onAuthStateChanged(auth, async (user) => {
        // Đợi component load xong để có chỗ inject HTML, nhưng không đợi Admin check
        await componentsPromise;

        // Đợi cài đặt Flash Sale xong để render giá chính xác
        await fsPromise;

        // Kích hoạt quan sát cho các phần tử có sẵn trong DOM ngay khi khởi tạo Header
        document.querySelectorAll('.reveal-on-scroll').forEach(r => window.revealObserver?.observe(r));
        initTngMotion();

        // LUÔN chạy callback sớm nhất có thể để trang web load dữ liệu chính (Sản phẩm,...)
        // Không để các tác vụ Admin/Sync bên dưới làm chậm việc hiển thị dữ liệu
        if (onAuthChangeCallback) onAuthChangeCallback(user);

        const authSection = document.getElementById('auth-section');
        const loginPath = pathPrefix === './' ? 'login/' : `${pathPrefix}login/`;
        if (!authSection) return;

        if (user) {
            // Lưu hint để lần sau vào web sẽ hiện icon đăng nhập nhanh
            localStorage.setItem('tng_user_hint', JSON.stringify({
                loggedIn: true,
                displayName: user.displayName || (user.email ? user.email.split('@')[0] : (user.phoneNumber || 'Thành viên'))
            }));

            const profilePath = pathPrefix === './' ? 'profile/' : `${pathPrefix}profile/`;
            const adminPath = pathPrefix === './' ? 'DashBoard/' : `${pathPrefix}DashBoard/`;
            const membershipPath = pathPrefix === './' ? 'membership/' : `${pathPrefix}membership/`;
            const displayName = user.displayName || (user.email ? user.email.split('@')[0] : (user.phoneNumber || 'Thành viên'));

            const isProfilePage = window.location.pathname.includes('profile');
            const isOrdersTab = window.location.hash === '#orders';
            const isFavsTab = window.location.hash === '#favs';

            // Lấy avatar từ hint lưu trước đó hoặc từ Firebase Auth user
            const cachedAvatar = userHint?.avatar || user.photoURL;
            const defaultAvatarHTML = `<div class="header-user-avatar-placeholder" style="width:30px;height:30px;border-radius:50%;background:rgba(156,113,86,0.22);border:1.5px solid currentColor;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg></div>`;
            const avatarContentHTML = cachedAvatar ?
                `<img id="header-user-avatar-img" src="${cachedAvatar}" alt="${displayName}" class="header-user-avatar" onerror="if(typeof window.handleHeaderAvatarError==='function'){window.handleHeaderAvatarError(this);}else{this.style.display='none';}">` :
                `<div id="header-user-avatar-img">${defaultAvatarHTML}</div>`;

            // HIỂN THỊ NGAY icon/avatar người dùng (Chưa cần biết có phải admin hay không)
            authSection.innerHTML = `
                <div class="user-dropdown">
                    <a href="${profilePath}" class="user-icon-link" title="Tài khoản">
                        ${avatarContentHTML}
                        <span id="admin-badge-placeholder"></span>
                    </a>
                    <ul class="user-dropdown-menu">
                        <li class="dropdown-user-info">
                            <div id="user-name-display" class="user-name-display">
                               <span class="user-display-name" title="${displayName}">${displayName}</span>
                          </div>
                      </li>
                        <li><a href="${profilePath}" class="${isProfilePage && !isOrdersTab && !isFavsTab ? 'active' : ''}">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 10px;"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                            Trang cá nhân
                        </a></li>
                        <li><a href="${profilePath}#favs" class="${isProfilePage && isFavsTab ? 'active' : ''}">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 10px;"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l8.82-8.82 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
                            Danh sách yêu thích
                        </a></li>
                        <li><a href="${profilePath}#orders" class="${isProfilePage && isOrdersTab ? 'active' : ''}">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 10px;"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
                            Lịch sử đơn hàng
                        </a></li>
                        <li><a href="${membershipPath}" class="${window.location.pathname.includes('membership') ? 'active' : ''}">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 10px;"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"></path></svg>
                            Gốm Membership
                        </a></li>
                        <li id="admin-link-placeholder"></li>
                        <li><hr></li>
                        <li><button id="btn-logout-header" class="btn-minimal">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 10px;"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
                            Đăng xuất
                        </button></li>
                    </ul>
                </div>
            `;
            document.getElementById('btn-logout-header').onclick = () => logout().then(() => window.location.href = `${pathPrefix}index.html`);

            // ===== Cập nhật Mobile Bottom Nav Dropdown =====
            const bottomAuthBtn = document.getElementById('bottom-auth-btn');
            const bottomAuthMenu = document.getElementById('bottom-auth-menu');
            if (bottomAuthBtn && bottomAuthMenu) {
                // Đổi thành link # để kích hoạt dropdown
                bottomAuthBtn.href = "#";

                bottomAuthMenu.innerHTML = `
                    <li class="dropdown-user-info" style="padding: 10px 20px; border-bottom: 1px solid #eee; margin-bottom: 5px;">
                        <div style="font-weight: 600; font-size: 0.95rem; color: var(--text-black);">${displayName}</div>
                    </li>
                    <li><a href="${profilePath}">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 10px;"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                        Trang cá nhân
                    </a></li>
                    <li><a href="${profilePath}#favs">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 10px;"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l8.82-8.82 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
                        Danh sách yêu thích
                    </a></li>
                    <li><a href="${profilePath}#orders">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 10px;"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
                        Lịch sử đơn hàng
                    </a></li>
                    <li><a href="${membershipPath}">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 10px;"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"></path></svg>
                        Gốm Membership
                    </a></li>
                    <li id="mobile-admin-link-placeholder"></li>
                    <li><hr style="margin: 5px 0;"></li>
                    <li><button id="btn-logout-bottom" class="btn-minimal" style="width: 100%; text-align: left; padding: 10px 20px; display: flex; align-items: center; color: var(--text-black);">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 10px;"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
                        Đăng xuất
                    </button></li>
                `;

                document.getElementById('btn-logout-bottom').onclick = () => logout().then(() => window.location.href = `${pathPrefix}index.html`);

                // Click để toggle dropdown
                bottomAuthBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    if (bottomAuthMenu.style.display === 'block') {
                        bottomAuthMenu.style.display = 'none';
                        bottomAuthBtn.classList.remove('active');
                    } else {
                        bottomAuthMenu.style.display = 'block';
                        bottomAuthBtn.classList.add('active');
                    }
                });

                // Click ra ngoài để đóng
                document.addEventListener('click', (e) => {
                    if (!bottomAuthBtn.contains(e.target) && !bottomAuthMenu.contains(e.target)) {
                        bottomAuthMenu.style.display = 'none';
                        bottomAuthBtn.classList.remove('active');
                    }
                });
            }
            // ===============================================

            // CHẠY NGẦM: Kiểm tra quyền Admin và các xử lý dữ liệu nặng
            (async () => {
                try {
                    const adminSnap = await getDoc(doc(db, "admins", user.uid));
                    if (adminSnap.exists()) {
                        // Cập nhật Badge Admin
                        document.getElementById('admin-badge-placeholder').innerHTML = `
                            <span class="admin-badge" title="Quản trị viên">
                                <svg viewBox="0 0 24 24" width="8" height="8" fill="currentColor"><path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4z"/></svg>
                            </span>`;
                        document.getElementById('user-name-display').innerHTML += `<span class="admin-text-badge">Admin</span>`;
                        document.getElementById('admin-link-placeholder').innerHTML = `
                            <a href="${adminPath}">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 10px;"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                                Trang quản trị
                            </a>`;

                        const mobileAdminPlaceholder = document.getElementById('mobile-admin-link-placeholder');
                        if (mobileAdminPlaceholder) {
                            mobileAdminPlaceholder.innerHTML = `
                            <a href="${adminPath}">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 10px;"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                                Trang quản trị
                            </a>`;
                        }
                    }

                    // Xử lý kết quả kiểm tra bảo trì cho user đã đăng nhập
                    const needsRedirect = await maintenancePromise;
                    if (needsRedirect && !adminSnap.exists()) {
                        window.location.href = pathPrefix + "maintenance/";
                    }

                    // Lấy hạng thành viên và cập nhật UI thẻ sản phẩm
                    try {
                        const earlyMemInfo = await fetchUserMembershipInfo(user); const qOrders = query(collection(db, "orders"), where("userId", "==", earlyMemInfo.effectiveUid || user.uid));
                        const orderSnaps = await getDocs(qOrders);
                        let totalSpent = 0;
                        orderSnaps.forEach(docSnap => {
                            const o = docSnap.data();
                            if (['Đã hoàn thành', 'Hoàn thành'].includes(o.status)) {
                                totalSpent += (o.totalAmount || 0);
                            }
                        });
                        const tier = earlyMemInfo.tier;
                        sessionStorage.setItem('tng_current_tier', JSON.stringify(tier));
                        if (window.updateMembershipPrices) {
                            window.updateMembershipPrices(tier);
                        }
                        // Tự động cấp voucher thăng hạng, sinh nhật, người thân nếu đủ điều kiện
                        generateAutomaticVouchers(earlyMemInfo.effectiveUid || user.uid, tier, earlyMemInfo.effectiveSpentForTier || earlyMemInfo.totalSpent);
                    } catch (e) {
                        console.error("Lỗi lấy hạng thành viên & tạo voucher:", e);
                    }

                    // Đồng bộ dữ liệu & ghost records
                    await syncLocalToCloud(user.uid);
                    let targetUid = user.uid;
                    const userRef = doc(db, "users", user.uid);
                    let userSnap = await getDoc(userRef);

                    // Nếu tài khoản hiện tại đã được gộp sang tài khoản chính
                    if (userSnap.exists() && userSnap.data().mergedTo) {
                        targetUid = userSnap.data().mergedTo;
                        const targetSnap = await getDoc(doc(db, "users", targetUid));
                        if (targetSnap.exists()) {
                            userSnap = targetSnap;
                        }
                    }

                    const authCreationIso = (user.metadata && user.metadata.creationTime && !isNaN(new Date(user.metadata.creationTime).getTime()))
                        ? new Date(user.metadata.creationTime).toISOString()
                        : null;
                    const googleProviderInfo = user.providerData?.find(p => p && p.providerId === 'google.com') || null;
                    const hasGoogleProvider = Boolean(googleProviderInfo);
                    const googleProviderEmail = googleProviderInfo?.email || (hasGoogleProvider ? (user.email || null) : null);

                    if (!userSnap.exists()) {
                        const rawPhone = user.phoneNumber || '';
                        const p0 = rawPhone ? formatPhoneNumber(rawPhone) : '';
                        const p84 = p0.startsWith('0') ? '+84' + p0.substring(1) : p0;
                        const phoneVariants = [p0, p84].filter(Boolean);

                        // Tìm xem SĐT này đã có tài khoản gốc (đặc biệt là tài khoản Email) tạo trước đó chưa
                        let existingPrimaryDoc = null;
                        if (phoneVariants.length > 0) {
                            for (const p of phoneVariants) {
                                const qP = query(collection(db, "users"), where("phone", "==", p));
                                const sP = await getDocs(qP);
                                const found = sP.docs.find(d => d.id !== user.uid && d.data().email);
                                if (found) {
                                    existingPrimaryDoc = found;
                                    break;
                                }
                            }
                            if (!existingPrimaryDoc) {
                                for (const p of phoneVariants) {
                                    const qP = query(collection(db, "users"), where("identifiers", "array-contains", p));
                                    const sP = await getDocs(qP);
                                    const found = sP.docs.find(d => d.id !== user.uid && d.data().email);
                                    if (found) {
                                        existingPrimaryDoc = found;
                                        break;
                                    }
                                }
                            }
                        }

                        if (existingPrimaryDoc) {
                            // Gán tài khoản SĐT mới này liên kết vào tài khoản chính có Email
                            targetUid = existingPrimaryDoc.data().mergedTo || existingPrimaryDoc.id;
                            const firstRegIso = authCreationIso || new Date().toISOString();
                            await setDoc(userRef, {
                                uid: user.uid,
                                phone: p0,
                                identifiers: phoneVariants,
                                isMerged: true,
                                mergedTo: targetUid,
                                createdAt: firstRegIso,
                                registeredAt: firstRegIso,
                                lastLogin: new Date().toISOString()
                            }, { merge: true });

                            // Cập nhật SĐT vào tài khoản chính nếu chưa có
                            await setDoc(doc(db, "users", targetUid), {
                                phone: p0,
                                identifiers: Array.from(new Set([...(existingPrimaryDoc.data().identifiers || []), ...phoneVariants])),
                                mergedAccounts: Array.from(new Set([...(existingPrimaryDoc.data().mergedAccounts || []), user.uid])),
                                updatedAt: new Date().toISOString()
                            }, { merge: true });

                            userSnap = await getDoc(doc(db, "users", targetUid));
                        } else {
                            const identifiers = [];
                            if (user.email) identifiers.push(user.email);
                            if (phoneVariants.length > 0) identifiers.push(...phoneVariants);
                            const firstRegIso = authCreationIso || new Date().toISOString();

                            await setDoc(userRef, {
                                uid: user.uid,
                                email: user.email,
                                phone: p0,
                                identifiers: identifiers,
                                googleLinked: hasGoogleProvider,
                                ...(googleProviderEmail ? { googleEmail: googleProviderEmail } : {}),
                                isGhost: false,
                                createdAt: firstRegIso,
                                registeredAt: firstRegIso,
                                lastLogin: new Date().toISOString()
                            }, { merge: true });

                            if (p0) await autoLinkOrdersByPhone(user.uid, p0);
                        }
                    } else {
                        const userData = userSnap.data();
                        const loginUpdatePayload = { lastLogin: new Date().toISOString() };
                        if (targetUid === user.uid) {
                            if (user.email && !userData.email) {
                                loginUpdatePayload.email = user.email;
                            }
                            loginUpdatePayload.googleLinked = hasGoogleProvider;
                            if (hasGoogleProvider && googleProviderEmail) {
                                loginUpdatePayload.googleEmail = googleProviderEmail;
                            }
                        }
                        if (authCreationIso && targetUid === user.uid) {
                            if (!userData.registeredAt) {
                                loginUpdatePayload.registeredAt = authCreationIso;
                            }
                            const rawCreated = userData.createdAt;
                            const existingCreatedMs = rawCreated
                                ? (typeof rawCreated.toDate === 'function'
                                    ? rawCreated.toDate().getTime()
                                    : (typeof rawCreated.seconds === 'number'
                                        ? rawCreated.seconds * 1000
                                        : (typeof rawCreated._seconds === 'number'
                                            ? rawCreated._seconds * 1000
                                            : new Date(rawCreated).getTime())))
                                : NaN;
                            const authCreatedMs = new Date(authCreationIso).getTime();
                            if (!userData.createdAt || isNaN(existingCreatedMs) || authCreatedMs < existingCreatedMs) {
                                loginUpdatePayload.createdAt = authCreationIso;
                            }
                        }
                        await updateDoc(doc(db, "users", targetUid), loginUpdatePayload);
                        // Tự động cập nhật liên kết đơn hàng nếu user đã có SĐT lưu sẵn
                        if (userData.phone) await autoLinkOrdersByPhone(targetUid, userData.phone);

                        // Cập nhật avatar từ Firestore nếu có (Đồng bộ 2 chiều giữa App photoURL và Web avatar)
                        const latestAvatar = userData.photoURL || userData.avatar || user.photoURL;
                        if (latestAvatar) {
                            localStorage.setItem('tng_user_hint', JSON.stringify({
                                loggedIn: true,
                                displayName: displayName,
                                avatar: latestAvatar
                            }));
                            const headerAvatarImg = document.getElementById('header-user-avatar-img');
                            if (headerAvatarImg) {
                                if (headerAvatarImg.tagName === 'IMG') {
                                    headerAvatarImg.src = latestAvatar;
                                } else {
                                    headerAvatarImg.outerHTML = `<img id="header-user-avatar-img" src="${latestAvatar}" alt="${displayName}" class="header-user-avatar" onerror="if(typeof window.handleHeaderAvatarError==='function'){window.handleHeaderAvatarError(this);}else{this.style.display='none';}">`;
                                }
                            }
                        }
                    }
                    // Đồng bộ hạng thành viên sau khi đã xác định tài khoản chính (targetUid) và liên kết đơn SĐT
                    try {
                        const memInfo = await fetchUserMembershipInfo(targetUid);
                        const tier = memInfo.tier;
                        if (tier && tier.id !== 'null') {
                            const userNameEl = document.getElementById('user-name-display');
                            if (userNameEl && !userNameEl.querySelector('.member-tier-header-pill')) {
                                userNameEl.insertAdjacentHTML('beforeend', `<span class="member-tier-header-pill" style="margin-left: 6px; font-size: 0.68rem; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: #111; color: #fff; white-space: nowrap;">${tier.name}</span>`);
                            }
                        }
                        await generateAutomaticVouchers(memInfo.effectiveUid || targetUid, tier, memInfo.effectiveSpentForTier || memInfo.totalSpent);
                    } catch (memErr) {
                        console.error("Lỗi đồng bộ hạng thành viên:", memErr);
                    }
                } catch (e) { console.error("Background auth tasks error:", e); }
            })();

            // Lắng nghe thay đổi hash để cập nhật trạng thái active tức thì khi đang ở trang profile
            window.addEventListener('hashchange', () => {
                if (window.location.pathname.includes('profile')) {
                    const hash = window.location.hash;
                    const links = authSection.querySelectorAll('.user-dropdown-menu a');
                    links.forEach(link => {
                        const href = link.getAttribute('href');
                        const isOrders = hash === '#orders' && href.includes('#orders');
                        const isFavs = hash === '#favs' && href.includes('#favs');
                        const isProfile = !hash && !href.includes('#') && href.includes('profile');
                        link.classList.toggle('active', isOrders || isFavs || isProfile);
                    });
                }
            });
        } else {
            const loginPath = pathPrefix === './' ? 'login/' : `${pathPrefix}login/`;
            authSection.innerHTML = `
                <a href="${loginPath}" class="header-login-btn" title="Đăng nhập">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                        <circle cx="12" cy="7" r="4"></circle>
                    </svg>
                    <span>Đăng nhập</span>
                </a>`;

            // Xử lý kết quả kiểm tra bảo trì cho khách (vãng lai)
            const needsRedirect = await maintenancePromise;
            if (needsRedirect) {
                window.location.href = pathPrefix + "maintenance/";
            }
        }


        // Luôn cập nhật con số trên icon giỏ hàng/yêu thích
        updateCartCount(user);
        updateFavoriteCount(user);

        // Lấy vị trí địa lý của khách hàng để hiển thị nhãn Giao Nhanh 4 Giờ nếu ở nội thành TP. Hồ Chí Minh
        fetchUserLocation().then(loc => {
            const isHcm = isUserInHCM(loc);
            updateExpressDeliveryBadges(isHcm);
        });

        // Nếu trình duyệt hỗ trợ Geolocation và đã được cấp quyền, tối ưu kiểm tra theo GPS thực tế
        if (typeof navigator !== 'undefined' && navigator.geolocation && !sessionStorage.getItem('tng_gps_checked')) {
            sessionStorage.setItem('tng_gps_checked', '1');
            navigator.geolocation.getCurrentPosition(
                (pos) => {
                    const lat = pos.coords.latitude;
                    const lon = pos.coords.longitude;
                    sessionStorage.setItem('tng_user_lat', lat.toString());
                    sessionStorage.setItem('tng_user_lon', lon.toString());
                    const isHcm = isUserInHCM(null, lat, lon);
                    updateExpressDeliveryBadges(isHcm);
                },
                () => { },
                { timeout: 3000, maximumAge: 600000 }
            );
        }

        // Khởi tạo popup Cookie
        setupCookieConsent(pathPrefix);

        // Khởi tạo thông báo yêu cầu truy cập vị trí
        setupLocationPrompt();

        // Khởi tạo tính năng xem ảnh full screen
        setupFullScreenImages();

        // Khởi tạo Modal Tìm kiếm Command Palette cao cấp (Apple / Zara Style)
        initSearchModal(pathPrefix);

        // Khởi tạo nút cuộn lên đầu trang
        setupScrollToTop();

        // Khởi tạo hiệu ứng Header trong suốt khi ở đầu trang
        setupHeaderScroll();

    });
}


// Hàm phụ: Đồng bộ dữ liệu LocalStorage lên Firestore
async function syncLocalToCloud(userId) {
    // Đồng bộ Giỏ hàng
    const localCart = JSON.parse(localStorage.getItem('cart')) || [];
    if (localCart.length > 0) {
        const cartRef = doc(db, "carts", userId);
        const cartSnap = await getDoc(cartRef);
        let firebaseCart = cartSnap.exists() ? cartSnap.data().items : [];
        localCart.forEach(localItem => {
            const variantStr = localItem.variant || '';
            const existing = firebaseCart.find(i => i.id === localItem.id && (i.variant || '') === variantStr);
            if (existing) {
                existing.quantity += localItem.quantity;
            } else {
                firebaseCart.push(localItem);
            }
        });
        await setDoc(cartRef, { items: firebaseCart });
        localStorage.removeItem('cart');
    }

    // Đồng bộ Yêu thích
    const localFavs = JSON.parse(localStorage.getItem('favorites')) || [];
    if (localFavs.length > 0) {
        const favRef = doc(db, "favorites", userId);
        const favSnap = await getDoc(favRef);
        let firebaseFavs = favSnap.exists() ? favSnap.data().productIds : [];
        localFavs.forEach(id => {
            if (!firebaseFavs.includes(id)) firebaseFavs.push(id);
        });
        await setDoc(favRef, { productIds: firebaseFavs });
        localStorage.removeItem('favorites');
    }
}

// 11. Logic SEO: Cập nhật Meta tags dùng chung
export function updateSEO(title, description, imageUrl, url = window.location.href) {
    document.title = title;
    const metaMap = [
        { attr: 'name', key: 'robots', content: 'index, follow' },
        { attr: 'name', key: 'description', content: description },
        { attr: 'property', key: 'og:title', content: title },
        { attr: 'property', key: 'og:description', content: description },
        { attr: 'property', key: 'og:image', content: imageUrl },
        { attr: 'property', key: 'og:url', content: url },
        { attr: 'name', key: 'twitter:card', content: 'summary_large_image' },
        { attr: 'name', key: 'twitter:title', content: title },
        { attr: 'name', key: 'twitter:description', content: description },
        { attr: 'name', key: 'twitter:image', content: imageUrl }
    ];

    metaMap.forEach(({ attr, key, content }) => {
        if (!content) return;
        let el = document.querySelector(`meta[${attr}="${key}"]`);
        if (!el) {
            el = document.createElement('meta');
            el.setAttribute(attr, key);
            document.head.appendChild(el);
        }
        el.setAttribute('content', content);
    });

    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
        canonical = document.createElement('link');
        canonical.setAttribute('rel', 'canonical');
        document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', url);
}

// 8. Logic Component: Tải Header/Footer dùng chung
export async function loadSharedComponents(pathPrefix = './') {
    try {
        const cacheBuster = `?v=${new Date().getTime()}`;
        const [h, f] = await Promise.all([
            fetch(`${pathPrefix}components/header.html${cacheBuster}`),
            fetch(`${pathPrefix}components/footer.html${cacheBuster}`)
        ]);

        const fixPaths = (html) => {
            // Tự động điều chỉnh đường dẫn dựa trên vị trí trang
            return html
                .replace(/src="Asset\//g, `src="${pathPrefix}Asset/`)
                .replace(/data-preview="Asset\//g, `data-preview="${pathPrefix}Asset/`)
                .replace(/href="css\//g, `href="${pathPrefix}css/`)
                .replace(/href="\.\/"/g, `href="${pathPrefix}"`)
                .replace(/href="login\//g, `href="${pathPrefix}login/`)
                .replace(/href="products\//g, `href="${pathPrefix}products/`)
                .replace(/href="collections\//g, `href="${pathPrefix}collections/`)
                .replace(/href="about\//g, `href="${pathPrefix}about/`)
                .replace(/href="membership\//g, `href="${pathPrefix}membership/`)
                .replace(/href="noel\//g, `href="${pathPrefix}noel/`)
                .replace(/href="flash-sale\//g, `href="${pathPrefix}flash-sale/`)
                .replace(/href="lookbook\//g, `href="${pathPrefix}lookbook/`)
                .replace(/href="blog\//g, `href="${pathPrefix}blog/`)
                .replace(/href="maintenance\//g, `href="${pathPrefix}maintenance/`)
                .replace(/href="cart\//g, `href="${pathPrefix}cart/`)
                .replace(/href="checkout\//g, `href="${pathPrefix}checkout/`)
                .replace(/href="search\//g, `href="${pathPrefix}search/`)
                .replace(/href="profile\//g, `href="${pathPrefix}profile/`)
                .replace(/href="hoa-nha-gom\//g, `href="${pathPrefix}hoa-nha-gom/`)
                .replace(/href="trang-tri-su-kien\//g, `href="${pathPrefix}trang-tri-su-kien/`)
                .replace(/href="contact\//g, `href="${pathPrefix}contact/`)
                .replace(/href="chinh-sach\//g, `href="${pathPrefix}chinh-sach/`)
                .replace(/href="index\.html"/g, `href="${pathPrefix}index.html"`)
                .replace(/href="tra-cuu-don-hang\.html"/g, `href="${pathPrefix}tra-cuu-don-hang.html"`)
                .replace(/href="faq\.html"/g, `href="${pathPrefix}faq.html"`)
                .replace(/href="privacy-policy\.html"/g, `href="${pathPrefix}chinh-sach/privacy-policy.html"`)
                .replace(/href="terms-of-service\.html"/g, `href="${pathPrefix}chinh-sach/terms-of-service.html"`)
                .replace(/href="buying-guide\.html"/g, `href="${pathPrefix}chinh-sach/buying-guide.html"`)
                .replace(/href="payment-policy\.html"/g, `href="${pathPrefix}chinh-sach/payment-policy.html"`)
                .replace(/href="shipping-policy\.html"/g, `href="${pathPrefix}chinh-sach/shipping-policy.html"`)
                .replace(/href="return-refund-policy\.html"/g, `href="${pathPrefix}chinh-sach/return-refund-policy.html"`)
                .replace(/href="chinh-sach-gia\.html"/g, `href="${pathPrefix}chinh-sach/chinh-sach-gia.html"`)
                .replace(/href="giai-quyet-khieu-nai\.html"/g, `href="${pathPrefix}chinh-sach/giai-quyet-khieu-nai.html"`)
                .replace(/href="ho-tro-truc-tuyen\.html"/g, `href="${pathPrefix}ho-tro-truc-tuyen.html"`)
                .replace(/href="download\.html"/g, `href="${pathPrefix}download.html"`);
        };

        if (h.ok) {
            const headerHTML = fixPaths(await h.text());
            document.getElementById('header-placeholder').innerHTML = headerHTML;
            const prefix = pathPrefix === './' ? '' : pathPrefix;

            // Khởi tạo hiệu ứng Header trong suốt khi ở đầu trang ngay sau khi inject
            setupHeaderScroll();

            // Khởi tạo lại các event listener cho giỏ hàng sau khi load header
            if (typeof initDrawerCart === 'function') {
                initDrawerCart();
            }

            // Khởi tạo Hệ thống Thông báo Web (Đồng bộ 100% Mobile App)
            if (typeof initWebNotifications === 'function') {
                initWebNotifications(prefix);
            }

            // Khởi tạo Modal Tìm kiếm Command Palette cao cấp (Apple / Zara Style)
            if (typeof initSearchModal === 'function') {
                initSearchModal(prefix);
            }

            // Khởi tạo Google Translate và nút đổi ngôn ngữ (chỉ nạp khi dropdown ngôn ngữ đang hiển thị)
            const langWrapper = document.querySelector('.lang-dropdown');
            const isLangVisible = langWrapper && window.getComputedStyle(langWrapper).display !== 'none';

            if (isLangVisible && !window.googleTranslateElementInit) {
                window.googleTranslateElementInit = function () {
                    try {
                        new google.translate.TranslateElement({ pageLanguage: 'vi', includedLanguages: 'en,vi', autoDisplay: false }, 'google_translate_element');
                    } catch (_) { }
                };
                const gtScript = document.createElement('script');
                gtScript.src = "https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit";
                document.head.appendChild(gtScript);
            }

            // Logic nút Toggle Ngôn ngữ
            const langText = document.getElementById('custom-lang-text');
            const langOptions = document.querySelectorAll('.lang-option');
            if (langText) {
                // Kiểm tra cookie xem đang ở ngôn ngữ nào
                const match = document.cookie.match(/(^|;) ?googtrans=([^;]*)(;|$)/);
                let currentLang = 'vi';
                if (match && match[2] && match[2].includes('/en')) {
                    currentLang = 'en';
                }
                langText.innerText = currentLang === 'en' ? 'EN' : 'VI';

                langOptions.forEach(option => {
                    option.addEventListener('click', (e) => {
                        e.preventDefault();
                        const nextLang = option.getAttribute('data-lang');

                        if (nextLang === 'vi') {
                            // Trở về ngôn ngữ gốc: Xóa cookie googtrans
                            document.cookie = "googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
                            document.cookie = `googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; domain=${window.location.hostname}; path=/;`;
                            document.cookie = `googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; domain=.${window.location.hostname}; path=/;`;
                        } else {
                            // Chuyển sang tiếng Anh: Đặt cookie googtrans
                            document.cookie = `googtrans=/vi/${nextLang}; path=/`;
                            document.cookie = `googtrans=/vi/${nextLang}; domain=${window.location.hostname}; path=/`;
                            document.cookie = `googtrans=/vi/${nextLang}; domain=.${window.location.hostname}; path=/`;
                        }
                        location.reload(); // Tải lại trang để áp dụng ngôn ngữ mới
                    });
                });
            }

            // Tự động thêm class active cho link đang mở
            const currentPath = window.location.pathname;
            const links = document.querySelectorAll('.nav-links .nav-item');
            links.forEach(link => {
                const href = link.getAttribute('href');
                // Nếu path hiện tại chứa href của link (và href không phải là trang chủ)
                if (href !== './' && currentPath.includes(href.replace('../', ''))) {
                    link.classList.add('active');
                }
            });

            // Kích hoạt Full-Screen Glaze Menu (Phương án 2) nếu có
            const fsMenu = document.getElementById('tng-fs-menu');
            const fsBody = document.getElementById('tng-fs-body');
            const fsClose = document.getElementById('tng-fs-close');
            const fsPreviewImg = document.getElementById('tng-fs-preview-img');
            const fsPreviewCap = document.getElementById('tng-fs-preview-cap');
            const menuToggle = document.getElementById('tng-fs-open') || document.getElementById('menu-toggle');
            const bottomMenuToggle = document.getElementById('mobile-bottom-menu-toggle');
            const navLinks = document.getElementById('nav-links');

            if (fsMenu) {
                const fsLinks = Array.from(fsMenu.querySelectorAll('[data-fs-key]'));
                const openFsMenu = () => {
                    if (fsBody) fsBody.classList.remove('is-mega-open');
                    fsLinks.forEach(a => a.classList.remove('is-active'));
                    fsMenu.classList.add('is-open');
                    fsMenu.setAttribute('aria-hidden', 'false');
                    document.body.classList.add('tng-fs-open');
                    if (menuToggle) menuToggle.setAttribute('aria-expanded', 'true');
                };
                const closeFsMenu = () => {
                    fsMenu.classList.remove('is-open');
                    fsMenu.setAttribute('aria-hidden', 'true');
                    document.body.classList.remove('tng-fs-open');
                    if (menuToggle) menuToggle.setAttribute('aria-expanded', 'false');
                };
                if (menuToggle) menuToggle.onclick = () => fsMenu.classList.contains('is-open') ? closeFsMenu() : openFsMenu();
                if (bottomMenuToggle) bottomMenuToggle.onclick = () => fsMenu.classList.contains('is-open') ? closeFsMenu() : openFsMenu();
                if (fsClose) fsClose.onclick = closeFsMenu;

                document.addEventListener('keydown', (e) => {
                    if (e.key === 'Escape' && fsMenu.classList.contains('is-open')) closeFsMenu();
                });

                // Hiệu ứng Magnetic Spring toàn trang (giống scaleupvn.com) cho toàn bộ Button & CTA
                const isFinePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
                const isReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                if (isFinePointer && !isReducedMotion && !window.__tngMagneticInit) {
                    window.__tngMagneticInit = true;
                    const MAG_SEL = [
                        'button:not(:disabled):not(.auth-pw-toggle-btn):not(.no-magnetic):not(.btn-minimal)',
                        '.btn:not(:disabled):not(.no-magnetic)',
                        '.btn-dark:not(:disabled)',
                        '.btn-google:not(:disabled)',
                        '.tng-sec-cta',
                        '.tng-hdr2__search-pill',
                        '.tng-hdr2__right .nav-icon-btn',
                        '.tng-hdr2__menu-btn',
                        '.tng-fs-menu__close',
                        '#auth-section .header-login-btn',
                        '#auth-section .user-icon-link',
                        '#auth-section .user-avatar-btn',
                        '#auth-section .user-profile-trigger',
                        '.tng-ft__social-btn',
                        '.tng-ft__app-btn',
                        '.tng-ft__pill',
                        '.float-btn'
                    ].join(', ');
                    let activeMag = null;
                    const resetMag = (el) => {
                        if (!el) return;
                        el.style.transition = 'transform 0.7s cubic-bezier(0.34, 1.56, 0.64, 1), background-color 0.25s ease, color 0.25s ease, border-color 0.25s ease, box-shadow 0.25s ease';
                        el.style.transform = '';
                    };
                    document.addEventListener('pointermove', (e) => {
                        if (e.pointerType !== 'mouse') return;
                        const target = e.target && e.target.closest ? e.target.closest(MAG_SEL) : null;
                        if (activeMag && activeMag !== target) resetMag(activeMag);
                        activeMag = target;
                        if (!target || target.closest('.user-dropdown-menu, .contact-fab-menu, .tng-fs-mega')) {
                            if (activeMag) { resetMag(activeMag); activeMag = null; }
                            return;
                        }
                        const r = target.getBoundingClientRect();
                        const isWide = r.width > 180;
                        const factorX = isWide ? 0.06 : 0.22;
                        const factorY = isWide ? 0.16 : 0.3;
                        const dx = Math.max(-10, Math.min(10, (e.clientX - r.left - r.width / 2) * factorX));
                        const dy = Math.max(-7, Math.min(7, (e.clientY - r.top - r.height / 2) * factorY));
                        target.style.transition = 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), background-color 0.25s ease, color 0.25s ease, border-color 0.25s ease, box-shadow 0.25s ease';
                        target.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
                    }, { passive: true });
                    document.addEventListener('pointerleave', () => {
                        resetMag(activeMag);
                        activeMag = null;
                    });
                    document.addEventListener('pointerout', (e) => {
                        if (activeMag && !activeMag.contains(e.relatedTarget)) {
                            resetMag(activeMag);
                            activeMag = null;
                        }
                    });

                    // Bong bóng con trỏ "Xem" toàn trang (60fps lerp mượt, không giật)
                    if (!document.getElementById('tng-cursor-bubble') && !document.body.classList.contains('admin-dashboard-layout')) {
                        const bubble = document.createElement('div');
                        bubble.id = 'tng-cursor-bubble';
                        bubble.className = 'tng-cursor-bubble';
                        bubble.setAttribute('aria-hidden', 'true');
                        bubble.textContent = 'Xem';
                        document.body.appendChild(bubble);

                        const CURSOR_SEL = [
                            '[data-cursor]',
                            '.product-card-image',
                            '.collection-banner',
                            '.collection-card',
                            '.lookbook-preview-card',
                            '.tng-eco-card',
                            '.home-blog-card .home-blog-img-wrapper',
                            '.flw-card-media',
                            '[data-drag]'
                        ].join(', ');

                        let cx = -200, cy = -200, tx = -200, ty = -200;
                        let bubbleVisible = false;
                        let bubbleRaf = 0;

                        const tickBubble = () => {
                            cx += (tx - cx) * 0.18;
                            cy += (ty - cy) * 0.18;
                            bubble.style.transform = `translate3d(${cx.toFixed(2)}px, ${cy.toFixed(2)}px, 0)`;
                            if (bubbleVisible || Math.abs(tx - cx) > 0.2 || Math.abs(ty - cy) > 0.2) {
                                bubbleRaf = requestAnimationFrame(tickBubble);
                            } else {
                                bubbleRaf = 0;
                            }
                        };

                        const getCursorLabel = (el) => {
                            if (el.dataset && el.dataset.cursor && el.dataset.cursor !== 'view') return el.dataset.cursor;
                            if (el.matches('[data-drag]')) return 'Kéo';
                            if (el.matches('.home-blog-img-wrapper')) return 'Đọc';
                            return 'Xem';
                        };

                        document.addEventListener('pointermove', (e) => {
                            if (e.pointerType !== 'mouse') return;
                            tx = e.clientX;
                            ty = e.clientY;

                            const hit = e.target && e.target.closest ? e.target.closest(CURSOR_SEL) : null;
                            const blocked = e.target && e.target.closest && e.target.closest('#tng-fs-menu, #tng-search-backdrop, button');
                            if (hit && !blocked) {
                                const lbl = getCursorLabel(hit);
                                if (bubble.textContent !== lbl) bubble.textContent = lbl;
                                if (!bubbleVisible) {
                                    // Snap nhẹ gần vị trí vào để không bay ngang từ mép cũ
                                    cx = tx;
                                    cy = ty;
                                    bubble.style.transform = `translate3d(${cx.toFixed(2)}px, ${cy.toFixed(2)}px, 0)`;
                                    bubbleVisible = true;
                                    bubble.classList.add('is-visible');
                                }
                                if (!bubbleRaf) bubbleRaf = requestAnimationFrame(tickBubble);
                            } else if (bubbleVisible) {
                                bubbleVisible = false;
                                bubble.classList.remove('is-visible');
                            }
                        }, { passive: true });

                        document.addEventListener('pointerleave', () => {
                            bubbleVisible = false;
                            bubble.classList.remove('is-visible');
                        });
                    }
                }

                fsLinks.forEach(link => {
                    link.addEventListener('pointerenter', () => {
                        if (window.innerWidth <= 960) return;
                        const key = link.dataset.fsKey;
                        fsLinks.forEach(a => a.classList.toggle('is-active', a === link));
                        if (fsPreviewImg && link.dataset.preview) fsPreviewImg.src = link.dataset.preview;
                        if (fsPreviewCap && link.dataset.cap) fsPreviewCap.textContent = link.dataset.cap;
                        if (fsBody) fsBody.classList.toggle('is-mega-open', key === 'products');
                    });
                    if (link.dataset.fsKey === 'products') {
                        link.addEventListener('click', (e) => {
                            if (window.innerWidth <= 960 && fsBody) {
                                const willOpen = !fsBody.classList.contains('is-mega-open');
                                if (willOpen) {
                                    e.preventDefault();
                                    fsBody.classList.add('is-mega-open');
                                    link.classList.add('is-active');
                                }
                            }
                        });
                    }
                });
            } else if (navLinks) {
                const navbar = document.querySelector('.navbar');
                const toggleMenu = () => {
                    const isActive = navLinks.classList.toggle('active');
                    if (menuToggle) menuToggle.classList.toggle('active', isActive);
                    document.body.classList.toggle('menu-open', isActive);

                    if (navbar) {
                        navbar.classList.toggle('menu-active', isActive);
                        if (isActive) {
                            if (navbar.classList.contains('transparent')) {
                                navbar.dataset.wasTransparent = 'true';
                                navbar.classList.remove('transparent');
                            }
                        } else {
                            if (navbar.dataset.wasTransparent === 'true' && window.scrollY <= 40) {
                                navbar.classList.add('transparent');
                                delete navbar.dataset.wasTransparent;
                            }
                        }
                    }
                };

                if (menuToggle) menuToggle.onclick = toggleMenu;


                // Đóng menu khi click ra ngoài hoặc vào link
                document.addEventListener('click', (e) => {
                    if (navLinks.classList.contains('active') && !navLinks.contains(e.target) &&
                        (!menuToggle || !menuToggle.contains(e.target)) &&
                        (!bottomMenuToggle || !bottomMenuToggle.contains(e.target))) {
                        navLinks.classList.remove('active');
                        if (menuToggle) menuToggle.classList.remove('active');
                        if (bottomMenuToggle) bottomMenuToggle.classList.remove('active');
                        document.body.classList.remove('menu-open');
                        if (navbar) {
                            navbar.classList.remove('menu-active');
                            if (navbar.dataset.wasTransparent === 'true' && window.scrollY <= 40) {
                                navbar.classList.add('transparent');
                                delete navbar.dataset.wasTransparent;
                            }
                        }
                    }
                });

                // Logic Accordion cho menu danh mục trên Mobile
                const dropdowns = navLinks.querySelectorAll('.dropdown');
                dropdowns.forEach(dropdown => {
                    const toggleBtn = dropdown.querySelector('.nav-item');
                    if (toggleBtn) {
                        toggleBtn.addEventListener('click', (e) => {
                            if (window.innerWidth <= 992) {
                                e.preventDefault(); // Ngăn chuyển trang ngay lập tức
                                dropdown.classList.toggle('mobile-expanded');
                            }
                        });
                    }
                });
            }
        }

        // Bước 2: Tải và chèn nội dung Footer vào placeholder
        if (f.ok) {
            const footerHTML = fixPaths(await f.text());
            const footerPlaceholder = document.getElementById('footer-placeholder');
            if (footerPlaceholder) {
                footerPlaceholder.innerHTML = footerHTML;
                // Đưa cụm floating widgets ra trực tiếp thẻ <body> để cố định chuẩn viewport
                const floatingWidgets = footerPlaceholder.querySelector('.floating-widgets');
                if (floatingWidgets) {
                    document.body.appendChild(floatingWidgets);
                }
                setupScrollToTop();
                const contactFab = document.getElementById('contact-fab-group');
                if (contactFab && !window.__tngContactFabBound) {
                    window.__tngContactFabBound = true;
                    document.addEventListener('click', (e) => {
                        const fab = document.getElementById('contact-fab-group');
                        if (fab && fab.classList.contains('is-open') && !fab.contains(e.target)) {
                            fab.classList.remove('is-open');
                            fab.querySelector('.contact-fab-trigger')?.setAttribute('aria-expanded', 'false');
                        }
                    });
                }
            }
        }

        // Bước 2.5: Khởi tạo giao diện Giáng Sinh / Noel & Tuyết rơi
        try {
            initNoelTheme(pathPrefix);
        } catch (noelErr) {
            console.warn("Lỗi khởi tạo Noel theme:", noelErr);
        }

        // Bước 3: Lắng nghe và render danh mục động từ Firestore
        onSnapshot(doc(db, "settings", "product_categories"), async (snapshot) => {
            const data = snapshot.data();
            if (snapshot.exists() && data && data.groups) {
                const sorted = data.groups.sort((a, b) => a.order - b.order);
                // Cập nhật mảng tại chỗ (in-place) để giữ nguyên tham chiếu cho các module khác
                dynamicCategories.length = 0;
                dynamicCategories.push(...sorted);
            } else {
                // Fallback về mặc định nếu không có dữ liệu
                dynamicCategories.length = 0;
                dynamicCategories.push(...DEFAULT_PRODUCT_CATEGORIES);
                // Lưu lại cấu trúc mặc định vào Firestore
                await setDoc(doc(db, "settings", "product_categories"), { groups: dynamicCategories });
            }

            // Render Footer Categories
            const footerList = document.getElementById('footer-categories');
            if (footerList) {
                let footerHtml = `
                    <li><a href="${pathPrefix}products/">Tất cả sản phẩm</a></li>
                    <li><a href="${pathPrefix}noel/"><i class="ti ti-christmas-tree"></i> Góc Giáng Sinh</a></li>
                    <li><a href="${pathPrefix}flash-sale/">Flash Sale</a></li>
                `;
                dynamicCategories.forEach(group => { // Iterate over array
                    footerHtml += `<li><a href="${pathPrefix}products/?category=${toCategorySlug(group.name)}">${group.name}</a></li>`;
                });
                footerList.innerHTML = footerHtml;
            }

            // Render Header Mega Menu Categories
            const megaMenuContainer = document.getElementById('mega-menu-categories');
            if (megaMenuContainer) {
                megaMenuContainer.innerHTML = dynamicCategories.map(group => `
                    <div class="mega-col">
                        <a href="${pathPrefix}products/?category=${toCategorySlug(group.name)}" class="mega-group-link">
                            <h4>${group.name}</h4>
                        </a>
                        ${group.subs.map(sub => `
                            <a href="${pathPrefix}products/?category=${toCategorySlug(sub)}">${sub}</a>
                        `).join('')}
                    </div>
                `).join('');
            }
        });
    } catch (err) {
        console.error("Lỗi tải components:", err);
    }
}

// 12. Logic: Quản lý Cooldown gửi OTP (Tránh spam SMS)
export function getOtpCooldown(key, durationSeconds = 60) {
    const lastSent = localStorage.getItem(key);
    if (!lastSent) return 0;
    const diff = Math.floor((Date.now() - parseInt(lastSent, 10)) / 1000);
    return Math.max(0, durationSeconds - diff);
}

export function saveOtpTimestamp(key) {
    localStorage.setItem(key, Date.now().toString());
}

export function startOtpCountdown(btn, key, duration = 60) {
    if (!btn) return;
    const originalText = btn.dataset.originalText || btn.innerText;
    if (!btn.dataset.originalText) btn.dataset.originalText = originalText;

    const update = () => {
        const cooldown = getOtpCooldown(key, duration);
        if (cooldown > 0) {
            btn.disabled = true;
            btn.innerText = `Gửi lại sau ${cooldown}s`;
            return true;
        } else {
            btn.disabled = false;
            btn.innerText = btn.dataset.originalText;
            return false;
        }
    };

    if (update()) {
        const interval = setInterval(() => {
            if (!update()) clearInterval(interval);
        }, 1000);
    }
}

// 13. Logic: Giao diện OTP 6 ô vuông
function triggerOtpDigitPop(input) {
    if (!input || prefersReducedMotion()) return;
    input.classList.remove('tng-otp-pop');
    void input.offsetWidth;
    input.classList.add('tng-otp-pop');
    clearTimeout(input._tngOtpPopTimer);
    input._tngOtpPopTimer = setTimeout(() => input.classList.remove('tng-otp-pop'), 240);
}

export function setupOtpInputs(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;
    const inputs = container.querySelectorAll('.otp-digit');
    inputs.forEach((input, index) => {
        if (input.dataset.tngOtpBound === '1') return;
        input.dataset.tngOtpBound = '1';
        input.addEventListener('input', (e) => {
            if (!/^\d*$/.test(e.target.value)) { e.target.value = ''; return; }
            if (e.target.value) {
                triggerOtpDigitPop(e.target);
                if (index < inputs.length - 1) inputs[index + 1].focus();
            }
        });
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Backspace' && !e.target.value && index > 0) { inputs[index - 1].focus(); }
        });
        input.addEventListener('paste', (e) => {
            const data = e.clipboardData.getData('text').trim().slice(0, 6);
            if (/^\d+$/.test(data)) {
                data.split('').forEach((char, i) => {
                    if (inputs[i]) {
                        inputs[i].value = char;
                        triggerOtpDigitPop(inputs[i]);
                    }
                });
                const nextFocus = Math.min(data.length, inputs.length - 1);
                inputs[nextFocus].focus();
            }
            e.preventDefault();
        });
    });
}

export function getOtpValue(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return '';
    return Array.from(container.querySelectorAll('.otp-digit')).map(i => i.value).join('');
}

// 14. Logic: Realtime Presence & Page View Tracking
function detectDeviceInfo() {
    const ua = navigator.userAgent || '';

    // OS Detection
    let os = 'Khác';
    if (/android/i.test(ua)) os = 'Android';
    else if (/iphone|ipad|ipod/i.test(ua)) os = 'iOS';
    else if (/win/i.test(ua)) os = 'Windows';
    else if (/mac/i.test(ua)) os = 'macOS';
    else if (/linux/i.test(ua)) os = 'Linux';

    // Device Type
    let deviceType = 'Desktop';
    if (/mobile/i.test(ua) || /android/i.test(ua) || /iphone/i.test(ua)) {
        deviceType = 'Mobile';
    } else if (/tablet|ipad/i.test(ua)) {
        deviceType = 'Tablet';
    }

    // Browser Detection
    let browser = 'Trình duyệt khác';
    if (/zalo/i.test(ua)) browser = 'Zalo App';
    else if (/fbav|fban|instagram/i.test(ua)) browser = 'Facebook App';
    else if (/edg/i.test(ua)) browser = 'MS Edge';
    else if (/coc_coc|coc-coc/i.test(ua)) browser = 'Cốc Cốc';
    else if (/opr|opera/i.test(ua)) browser = 'Opera';
    else if (/crios|chrome/i.test(ua)) browser = 'Google Chrome';
    else if (/safari/i.test(ua) && !/chrome|crios/i.test(ua)) browser = 'Safari';
    else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';

    return { os, deviceType, browser };
}

function getCleanPageTitle() {
    let title = document.title || 'Trang web';
    title = title.replace(/\s*[-|]\s*Tiệm Nhà Gốm.*$/i, '').trim();
    return title || 'Trang chủ';
}

let pendingLocationPromise = null;

async function fetchUserLocation() {
    let cached = localStorage.getItem('tng_user_location') || sessionStorage.getItem('tng_user_location');
    if (cached) return cached;

    if (localStorage.getItem('tng_user_location_failed') || sessionStorage.getItem('tng_user_location_failed')) {
        return 'Việt Nam';
    }

    if (pendingLocationPromise) {
        return pendingLocationPromise;
    }

    pendingLocationPromise = (async () => {
        try {
            const res = await fetch('https://get.geojs.io/v1/ip/geo.json', { signal: AbortSignal.timeout(2500) });
            if (res.ok) {
                const data = await res.json();
                const loc = `${data.city || data.region || ''}, ${data.country_code || data.country || ''}`.replace(/^,\s*/, '').trim();
                if (data.latitude && data.longitude) {
                    sessionStorage.setItem('tng_user_lat', data.latitude.toString());
                    sessionStorage.setItem('tng_user_lon', data.longitude.toString());
                }
                if (loc) {
                    localStorage.setItem('tng_user_location', loc);
                    sessionStorage.setItem('tng_user_location', loc);
                    return loc;
                }
            } else {
                localStorage.setItem('tng_user_location_failed', '1');
                sessionStorage.setItem('tng_user_location_failed', '1');
            }
        } catch (e) {
            localStorage.setItem('tng_user_location_failed', '1');
            sessionStorage.setItem('tng_user_location_failed', '1');
        }

        // Mặc định an toàn cho khách hàng tại Việt Nam và lưu cache để không lặp lại request
        localStorage.setItem('tng_user_location', 'Việt Nam');
        sessionStorage.setItem('tng_user_location', 'Việt Nam');
        return 'Việt Nam';
    })().finally(() => {
        pendingLocationPromise = null;
    });

    return pendingLocationPromise;
}

function getLiveCartInfo() {
    try {
        const raw = localStorage.getItem('cart');
        if (!raw) return { cartCount: 0, cartTotal: 0 };
        const items = JSON.parse(raw);
        if (!Array.isArray(items)) return { cartCount: 0, cartTotal: 0 };
        let count = 0;
        let total = 0;
        items.forEach(item => {
            const qty = Number(item.quantity) || 1;
            const price = Number(item.price) || 0;
            count += qty;
            total += (price * qty);
        });
        return { cartCount: count, cartTotal: total };
    } catch (e) {
        return { cartCount: 0, cartTotal: 0 };
    }
}

function getUtmInfo() {
    try {
        const params = new URLSearchParams(window.location.search);
        let source = params.get('utm_source');
        let medium = params.get('utm_medium');
        let campaign = params.get('utm_campaign');

        if (source || campaign) {
            const utmData = {
                source: source || 'Direct',
                medium: medium || '',
                campaign: campaign || ''
            };
            sessionStorage.setItem('tng_utm_data', JSON.stringify(utmData));
            return utmData;
        }

        const saved = sessionStorage.getItem('tng_utm_data');
        if (saved) return JSON.parse(saved);
    } catch (e) { }

    return { source: null, medium: null, campaign: null };
}

function updateJourneyHistory(pageTitle) {
    try {
        let history = JSON.parse(sessionStorage.getItem('tng_session_history') || '[]');
        if (!Array.isArray(history)) history = [];
        if (history.length === 0 || history[history.length - 1] !== pageTitle) {
            history.push(pageTitle);
            if (history.length > 5) history.shift();
            sessionStorage.setItem('tng_session_history', JSON.stringify(history));
        }
        return history;
    } catch (e) {
        return [pageTitle];
    }
}

export function initPresence() {
    if (!rtdb) return;
    const connectedRef = rtdbRef(rtdb, '.info/connected');

    let sessionId = sessionStorage.getItem('tng_session_id');
    if (!sessionId) {
        sessionId = 'session_' + Math.random().toString(36).substring(2, 11) + '_' + Date.now().toString(36);
        sessionStorage.setItem('tng_session_id', sessionId);
    }
    const myConnectionsRef = rtdbRef(rtdb, `presence/${sessionId}`);

    const deviceInfo = detectDeviceInfo();
    const pageTitle = getCleanPageTitle();
    const pageUrl = window.location.pathname + window.location.search;
    const utmInfo = getUtmInfo();
    const journeyHistory = updateJourneyHistory(pageTitle);

    let referrerHost = 'Trực tiếp';
    if (document.referrer) {
        try {
            referrerHost = new URL(document.referrer).hostname.replace('www.', '');
        } catch (e) {
            referrerHost = document.referrer;
        }
    }

    const updatePresenceData = () => {
        const user = auth.currentUser;
        const currentLocation = sessionStorage.getItem('tng_user_location') || 'Đang xác định...';
        const cartInfo = getLiveCartInfo();

        const data = {
            online: true,
            sessionId: sessionId,
            pageTitle: pageTitle,
            pageUrl: pageUrl,
            os: deviceInfo.os,
            deviceType: deviceInfo.deviceType,
            browser: deviceInfo.browser,
            referrer: referrerHost,
            location: currentLocation,
            cartCount: cartInfo.cartCount,
            cartTotal: cartInfo.cartTotal,
            utmSource: utmInfo.source,
            utmCampaign: utmInfo.campaign,
            journeyHistory: journeyHistory,
            lastChanged: rtdbServerTimestamp(),
            startTime: Number(sessionStorage.getItem('tng_session_start')) || Date.now(),
            userId: user ? user.uid : null,
            userName: user ? (user.displayName || user.email.split('@')[0]) : 'Khách vãng lai',
            userEmail: user ? user.email : null,
            isGuest: !user
        };

        if (!sessionStorage.getItem('tng_session_start')) {
            sessionStorage.setItem('tng_session_start', Date.now().toString());
            data.startTime = Date.now();
        }

        rtdbSet(myConnectionsRef, data);

        // Lấy vị trí địa lý bất đồng bộ và cập nhật lại
        fetchUserLocation().then(loc => {
            if (loc && loc !== sessionStorage.getItem('tng_user_location_synced')) {
                sessionStorage.setItem('tng_user_location_synced', loc);
                rtdbUpdate(myConnectionsRef, { location: loc });
            }
        });
    };

    // Lắng nghe sự kiện giỏ hàng thay đổi trên cùng trình duyệt
    window.addEventListener('storage', (e) => {
        if (e.key === 'cart') {
            const cInfo = getLiveCartInfo();
            rtdbUpdate(myConnectionsRef, {
                cartCount: cInfo.cartCount,
                cartTotal: cInfo.cartTotal,
                lastChanged: rtdbServerTimestamp()
            });
        }
    });

    rtdbOnValue(connectedRef, (snap) => {
        if (snap.val() === true) {
            onDisconnect(myConnectionsRef).remove().then(() => {
                updatePresenceData();
            });
        }
    });

    // Cập nhật khi Auth thay đổi (Đăng nhập / Đăng xuất)
    onAuthStateChanged(auth, () => {
        if (sessionStorage.getItem('tng_session_id')) {
            updatePresenceData();
        }
    });
}

// Tự động khởi chạy khi load utils
initPresence();// 15. Logic: Drawer Cart
export function initDrawerCart() {
    const btnOpen = document.getElementById('btn-open-cart');
    const btnClose = document.getElementById('btn-close-cart');
    const drawer = document.getElementById('drawer-cart');
    const overlay = document.getElementById('drawer-cart-overlay');

    if (!btnOpen || !drawer || !overlay) return;

    btnOpen.addEventListener('click', (e) => {
        e.preventDefault();
        openDrawerCart();
    });

    if (btnClose) btnClose.addEventListener('click', closeDrawerCart);
    overlay.addEventListener('click', closeDrawerCart);
}

export function openDrawerCart() {
    const drawer = document.getElementById('drawer-cart');
    const overlay = document.getElementById('drawer-cart-overlay');
    if (drawer) drawer.classList.add('active');
    if (overlay) overlay.classList.add('active');
    renderDrawerCart();
}

export function closeDrawerCart() {
    const drawer = document.getElementById('drawer-cart');
    const overlay = document.getElementById('drawer-cart-overlay');
    if (drawer) drawer.classList.remove('active');
    if (overlay) overlay.classList.remove('active');
}

export async function renderDrawerCart() {
    const container = document.getElementById('drawer-cart-items');
    const totalEl = document.getElementById('drawer-cart-total-amount');
    if (!container || !totalEl) return;

    container.innerHTML = '<div style="text-align:center; padding: 20px;"><div class="spinner"></div></div>';

    try {
        let cart = [];
        const user = auth.currentUser;
        if (user) {
            const cartSnap = await getDoc(doc(db, "carts", user.uid));
            if (cartSnap.exists()) cart = cartSnap.data().items || [];
        } else {
            cart = JSON.parse(localStorage.getItem('cart')) || [];
        }

        const footerEl = document.querySelector('#drawer-cart .drawer-cart-footer');
        const cartLinkAttr = document.querySelector('#drawer-cart .drawer-cart-footer a')?.getAttribute('href') || 'cart/';
        const pathPrefix = cartLinkAttr.replace(/cart\/?.*$/, '');
        const shopUrl = `${pathPrefix}products/`;

        if (cart.length === 0) {
            container.innerHTML = `
                <div class="tng-empty-cart tng-empty-cart--drawer">
                    <div class="tng-empty-cart-icon">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <circle cx="9" cy="21" r="1.5"></circle>
                            <circle cx="20" cy="21" r="1.5"></circle>
                            <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path>
                        </svg>
                    </div>
                    <h4 class="tng-empty-cart-title">Giỏ hàng trống</h4>
                    <p class="tng-empty-cart-desc">Hãy thêm sản phẩm để bắt đầu mua sắm. Hàng trăm tác phẩm gốm sứ thủ công và hoa tươi nghệ thuật đang chờ bạn!</p>
                    <a href="${shopUrl}" class="tng-empty-cart-btn">
                        <span>Khám phá cửa hàng</span>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                            <line x1="5" y1="12" x2="19" y2="12"></line>
                            <polyline points="12 5 19 12 12 19"></polyline>
                        </svg>
                    </a>
                </div>
            `;
            totalEl.innerText = '0đ';
            if (footerEl) footerEl.style.display = 'none';
            const giftWrapEl = document.getElementById('drawer-noel-giftwrap');
            if (giftWrapEl) giftWrapEl.innerHTML = '';
            return;
        }

        if (footerEl) footerEl.style.display = 'block';

        let html = '';
        let totalAmount = 0;
        const baseUrl = window.location.pathname.includes('/tiemnhagom-project') ? '/tiemnhagom-project' : '';

        for (const item of cart) {
            const pSnap = await getDoc(doc(db, "products", item.id));
            if (!pSnap.exists()) continue;
            const pData = pSnap.data();

            // Kiểm tra tồn kho thực tế theo sản phẩm / biến thể
            let availableStock = (pData.isOutOfStock || pData.manualOutOfStock) ? 0 : Number(pData.stock ?? 0);
            if (item.color && Array.isArray(pData.colorVariants)) {
                const cv = pData.colorVariants.find(v => v.name === item.color);
                if (cv) {
                    availableStock = (cv.isOutOfStock || cv.manualOutOfStock) ? 0 : Number(cv.stock ?? availableStock);
                }
            } else if (item.pattern && Array.isArray(pData.patternVariants)) {
                const pv = pData.patternVariants.find(v => v.name === item.pattern);
                if (pv) {
                    availableStock = (pv.isOutOfStock || pv.manualOutOfStock) ? 0 : Number(pv.stock ?? availableStock);
                }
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

            const isItemOutOfStock = availableStock <= 0;
            const isOverStock = !isItemOutOfStock && item.quantity > availableStock;
            const stockBadgeHtml = isItemOutOfStock
                ? `<div style="display:inline-block; margin-top:4px; padding:2px 8px; border-radius:999px; font-size:0.72rem; font-weight:700; background:#fef2f2; color:#dc2626; border:1px solid #fecaca;">Đã hết hàng</div>`
                : (isOverStock
                    ? `<div style="display:inline-block; margin-top:4px; padding:2px 8px; border-radius:999px; font-size:0.72rem; font-weight:700; background:#fffbeb; color:#b45309; border:1px solid #fde68a;">Chỉ còn ${availableStock} sản phẩm</div>`
                    : (availableStock <= 5
                        ? `<div style="font-size:0.72rem; color:#b45309; margin-top:3px;">Chỉ còn ${availableStock} sản phẩm</div>`
                        : ''));

            const hasSale = pData.sale > 0;
            const currentPrice = hasSale ? (pData.salePrice || Math.round(pData.price * (1 - pData.sale / 100))) : pData.price;

            const itemTotal = isItemOutOfStock ? 0 : currentPrice * item.quantity;
            totalAmount += itemTotal;

            const variantText = (item.color || item.pattern) ? ` - ${item.color || ''} ${item.pattern || ''}`.trim() : '';

            html += `
                <div class="drawer-cart-item" style="${isItemOutOfStock ? 'opacity: 0.72;' : ''}">
                    <img src="${pData.imageUrl}" alt="${escapeHTML(pData.name)}">
                    <div class="drawer-cart-item-info">
                        <a href="${baseUrl}/product/index.html?id=${item.id}" class="drawer-cart-item-title">${escapeHTML(pData.name)}${variantText}</a>
                        <div class="drawer-cart-item-price">${new Intl.NumberFormat('vi-VN').format(currentPrice)}đ</div>
                        ${stockBadgeHtml}
                        <div class="drawer-cart-actions">
                            <div class="drawer-cart-qty">
                                <button type="button" aria-label="Giảm số lượng" onclick="window.updateDrawerCartItem('${item.id}', '${item.color || ''}', '${item.pattern || ''}', -1)">-</button>
                                <input type="number" value="${item.quantity}" readonly>
                                <button type="button" aria-label="Tăng số lượng" ${isItemOutOfStock || item.quantity >= availableStock ? 'disabled style="opacity:0.4; cursor:not-allowed;"' : ''} onclick="window.updateDrawerCartItem('${item.id}', '${item.color || ''}', '${item.pattern || ''}', 1)">+</button>
                            </div>
                            <button type="button" class="btn-remove-item" onclick="window.removeDrawerCartItem('${item.id}', '${item.color || ''}', '${item.pattern || ''}', this)"><i class="ti ti-trash"></i> Xóa</button>
                        </div>
                    </div>
                </div>
            `;
        }

        container.innerHTML = html;
        totalEl.innerText = new Intl.NumberFormat('vi-VN').format(totalAmount) + 'đ';

        // Tùy chọn Miễn phí Gói quà & Kèm thiệp viết tay (Áp dụng quanh năm cho mọi đơn hàng)
        const giftWrapEl = document.getElementById('drawer-noel-giftwrap');
        if (giftWrapEl) {
            const hs = window.noelHolidaySettings;
            const isGiftWrapActive = hs ? (hs.enableFreeGiftWrap !== false) : true;
            if (isGiftWrapActive && cart.length > 0) {
                const isChecked = localStorage.getItem('tng_noel_giftwrap_opt') === '1';
                const rawGiftText = (hs && hs.giftWrapText && !/noel|giáng sinh/i.test(hs.giftWrapText))
                    ? hs.giftWrapText
                    : 'Miễn phí Gói quà & Kèm thiệp viết tay từ Tiệm';
                const cleanGiftText = rawGiftText.replace(/^🎁\s*/, '');
                giftWrapEl.innerHTML = `
                    <label class="noel-giftwrap-box">
                        <input type="checkbox" id="drawer-giftwrap-check" ${isChecked ? 'checked' : ''} onchange="window.toggleNoelGiftWrapOption(this.checked)">
                        <div class="noel-giftwrap-info">
                            <div class="noel-giftwrap-title"><i class="ti ti-gift"></i> <span>${escapeHTML(cleanGiftText)}</span></div>
                            <div class="noel-giftwrap-desc">Tiệm hỗ trợ gói hộp quà chỉn chu, thắt nơ tinh tế và kèm thiệp viết tay miễn phí theo yêu cầu.</div>
                        </div>
                    </label>
                `;
            } else {
                giftWrapEl.innerHTML = '';
            }
        }
    } catch (error) {
        console.error("Lỗi render drawer cart:", error);
        container.innerHTML = '<div style="text-align:center; padding: 20px; color: red;">Đã có lỗi xảy ra.</div>';
    }
}

window.toggleNoelGiftWrapOption = function(checked) {
    localStorage.setItem('tng_noel_giftwrap_opt', checked ? '1' : '0');
    const cartCheck = document.getElementById('cart-giftwrap-check');
    if (cartCheck) cartCheck.checked = checked;
    const drawerCheck = document.getElementById('drawer-giftwrap-check');
    if (drawerCheck) drawerCheck.checked = checked;
};

window.updateDrawerCartItem = async (id, color, pattern, change) => {
    try {
        let cart = [];
        const user = auth.currentUser;
        if (user) {
            const cartRef = doc(db, "carts", user.uid);
            const cartSnap = await getDoc(cartRef);
            if (cartSnap.exists()) cart = cartSnap.data().items || [];

            const idx = cart.findIndex(i => i.id === id && (i.color || '') === color && (i.pattern || '') === pattern);
            if (idx !== -1) {
                cart[idx].quantity += change;
                if (cart[idx].quantity <= 0) cart.splice(idx, 1);
                await setDoc(cartRef, { items: cart });
            }
        } else {
            cart = JSON.parse(localStorage.getItem('cart')) || [];
            const idx = cart.findIndex(i => i.id === id && (i.color || '') === color && (i.pattern || '') === pattern);
            if (idx !== -1) {
                cart[idx].quantity += change;
                if (cart[idx].quantity <= 0) cart.splice(idx, 1);
                localStorage.setItem('cart', JSON.stringify(cart));
            }
        }
        await updateCartCount();
        await renderDrawerCart();
        pulsePriceHighlight(document.getElementById('drawer-cart-total-amount'));
    } catch (e) { console.error(e); }
};

window.removeDrawerCartItem = async (id, color, pattern, triggerBtn = null) => {
    try {
        const drawerItemEl = triggerBtn?.closest?.('.drawer-cart-item') ||
            Array.from(document.querySelectorAll('#drawer-cart-items .drawer-cart-item .btn-remove-item'))
                .find(b => (b.getAttribute('onclick') || '').includes(`'${id}'`))
                ?.closest('.drawer-cart-item');
        if (drawerItemEl && !prefersReducedMotion()) {
            drawerItemEl.classList.add('tng-cart-removing');
            await new Promise(r => setTimeout(r, 220));
        }

        let cart = [];
        const user = auth.currentUser;
        if (user) {
            const cartRef = doc(db, "carts", user.uid);
            const cartSnap = await getDoc(cartRef);
            if (cartSnap.exists()) cart = cartSnap.data().items || [];
            cart = cart.filter(i => !(i.id === id && (i.color || '') === color && (i.pattern || '') === pattern));
            await setDoc(cartRef, { items: cart });
        } else {
            cart = JSON.parse(localStorage.getItem('cart')) || [];
            cart = cart.filter(i => !(i.id === id && (i.color || '') === color && (i.pattern || '') === pattern));
            localStorage.setItem('cart', JSON.stringify(cart));
        }
        await updateCartCount();
        await renderDrawerCart();
        pulsePriceHighlight(document.getElementById('drawer-cart-total-amount'));
    } catch (e) { console.error(e); }
};

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDrawerCart);
} else {
    initDrawerCart();
}

// --- Mobile Hover Fix for Collection Banners ---
document.addEventListener('click', function (e) {
    if (window.innerWidth <= 768) {
        const banner = e.target.closest('.collection-banner');
        if (banner) {
            if (!banner.classList.contains('hover-active')) {
                e.preventDefault(); // Ngăn chuyển trang ở lần nhấn đầu
                // Tắt hết hover-active cũ
                document.querySelectorAll('.collection-banner').forEach(b => b.classList.remove('hover-active'));
                banner.classList.add('hover-active'); // Hiện overlay
            }
        } else {
            // Click ra ngoài thì tắt
            document.querySelectorAll('.collection-banner').forEach(b => b.classList.remove('hover-active'));
        }
    }
});

// --- Initialize Gemini AI Shopping Assistant Widget ---
initGeminiAssistant();


