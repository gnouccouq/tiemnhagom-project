import {
    db, auth, storage, initHeader, showToast, updateCartCount, updateFavoriteCount,
    renderProductCard, renderProductCardWithVariants, addToCart, addToHistory, initAutocomplete, updateSEO, escapeHTML,
    fetchFlashSaleSettings, getProductCurrentPrice, getProductEffectiveSale, getProductFlashSaleInfo, COLOR_MAP, getColorHex,
    isUserInHCM, updateExpressDeliveryBadges, getExpressDeliveryStatus, toCategorySlug, getCategoryDiscountPercent
} from "./utils.js";
import { doc, getDoc, collection, query, where, getDocs, setDoc, addDoc, updateDoc, serverTimestamp, orderBy, limit, increment } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";
import { ref, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-storage.js";
import { trackProductView, renderDecorMatchRecommendations } from "./ai-recommendations.js";

// Biến toàn cục để quản lý gallery
let allImages = [];
let currentIndex = 0;
let autoSlideInterval;
let selectedColor = null; // Biến lưu màu sắc đang chọn
let selectedComboVariant = null; // Biến lưu phân loại combo đang chọn
let currentProductData = null; // Lưu trữ dữ liệu sản phẩm để truy xuất kho biến thể
let selectedPattern = null; // Biến lưu họa tiết đang chọn
let isAdmin = false;

// Đã xóa khai báo COLOR_MAP nội bộ để dùng chung từ utils.js

// Hàm khởi tạo/đặt lại bộ đếm tự động chuyển ảnh
function startAutoSlide() {
    if (autoSlideInterval) clearInterval(autoSlideInterval);
    if (allImages.length > 1) {
        autoSlideInterval = setInterval(() => {
            window.moveImage(1, false); // false để không tạo vòng lặp vô tận của startAutoSlide
        }, 5000);
    }
}

// Hàm toggle yêu thích
window.toggleFavoriteDetail = async (productId) => {
    // Hiệu ứng heartbeat cho nút
    const btn = document.querySelector('.detail-fav-btn');
    if (btn) {
        btn.classList.add('heartbeat-anim');
        setTimeout(() => btn.classList.remove('heartbeat-anim'), 400);
    }

    let favs = [];
    const user = auth.currentUser;
    if (user) {
        const favRef = doc(db, "favorites", user.uid);
        const favSnap = await getDoc(favRef);
        favs = favSnap.exists() ? favSnap.data().productIds : [];

        if (favs.includes(productId)) {
            favs = favs.filter(id => id !== productId);
            showToast("Đã xóa khỏi danh sách yêu thích");
        } else {
            favs.push(productId);
            showToast("Đã thêm vào danh sách yêu thích");
        }

        await setDoc(favRef, { productIds: favs });
    } else {
        favs = JSON.parse(localStorage.getItem('favorites')) || [];
        if (favs.includes(productId)) {
            favs = favs.filter(id => id !== productId);
            showToast("Đã xóa khỏi danh sách yêu thích");
        } else {
            favs.push(productId);
            showToast("Đã thêm vào danh sách yêu thích");
        }
        localStorage.setItem('favorites', JSON.stringify(favs));
    }
    updateFavoriteCount();
    fetchProductDetail(); // Reload UI
};

function updateOutOfStockBadge(isOut) {
    const badge = document.getElementById('detail-out-of-stock-badge');
    if (badge) {
        badge.style.display = isOut ? 'flex' : 'none';
    }
    const restockBtn = document.getElementById('btn-notify-restock');
    if (restockBtn) {
        restockBtn.style.display = isOut ? 'flex' : 'none';
    }
}
window.updateOutOfStockBadge = updateOutOfStockBadge;

// Hàm đổi ảnh chính khi nhấn vào thumbnail
window.changeMainImage = (src, index, isUserAction = true) => {
    const mainImg = document.getElementById('main-product-img');
    if (!mainImg || (currentIndex === index && isUserAction)) return;

    if (isUserAction) startAutoSlide();

    currentIndex = index;

    // Hiệu ứng Fade out
    mainImg.style.opacity = '0';
    setTimeout(() => {
        mainImg.src = src;
        mainImg.style.opacity = '1'; // Hiệu ứng Fade in
    }, 300); // 300ms khớp với thời gian transition trong CSS

    // Cập nhật trạng thái active cho thumbnail và cuộn tới ảnh đó
    const gallery = document.getElementById('product-image-gallery');
    document.querySelectorAll('.thumbnail').forEach((t, i) => {
        t.classList.toggle('active', i === index);
        if (i === index && gallery) {
            // Cuộn thanh thumbnail ngang sao cho ảnh active nằm ở giữa
            const scrollLeft = t.offsetLeft - gallery.offsetWidth / 2 + t.offsetWidth / 2;
            gallery.scrollTo({ left: scrollLeft, behavior: 'smooth' });
        }
    });

    if (currentProductData) {
        let matchedVariantIsOut = null;
        if (currentProductData.comboVariants) {
            const cv = currentProductData.comboVariants.find(v => (v && (v.imageUrl === src || v.thumbUrl === src)));
            if (cv) matchedVariantIsOut = cv.isOutOfStock || (cv.stock !== undefined && cv.stock !== null && cv.stock <= 0);
        }
        if (matchedVariantIsOut === null && currentProductData.colorVariants) {
            const cv = currentProductData.colorVariants.find(v => v && v.imageUrl === src);
            if (cv) matchedVariantIsOut = cv.isOutOfStock || (cv.stock !== undefined && cv.stock !== null && cv.stock <= 0);
        }
        if (matchedVariantIsOut === null && currentProductData.patternVariants) {
            const pv = currentProductData.patternVariants.find(v => v && v.imageUrl === src);
            if (pv) matchedVariantIsOut = pv.isOutOfStock || (pv.stock !== undefined && pv.stock !== null && pv.stock <= 0);
        }
        if (matchedVariantIsOut !== null) {
            updateOutOfStockBadge(matchedVariantIsOut);
        }
    }
};

// Hàm bấm nút qua lại trên ảnh lớn
window.moveImage = (direction, isUserAction = true) => {
    if (allImages.length <= 1) return;

    if (isUserAction) startAutoSlide();

    let nextIndex = currentIndex + direction;
    if (nextIndex < 0) nextIndex = allImages.length - 1;
    if (nextIndex >= allImages.length) nextIndex = 0;

    window.changeMainImage(allImages[nextIndex], nextIndex, isUserAction);
};

async function fetchProductDetail() {
    const urlParams = new URLSearchParams(window.location.search);
    const productId = urlParams.get('id');
    const container = document.getElementById('product-detail-content');

    if (!productId || !container) {
        container.innerHTML = "<p>Không tìm thấy sản phẩm.</p>";
        return;
    }

    // Tự động đồng bộ thanh địa chỉ sang link xem trước để khi copy link trực tiếp trên trình duyệt vẫn hiện đầy đủ ảnh & tên
    if (productId && window.history && window.history.replaceState) {
        window.history.replaceState(null, '', `/share?type=product&id=${encodeURIComponent(productId)}`);
    }

    // HIỂN THỊ LOADING SKELETON NGAY LẬP TỨC
    container.innerHTML = `
        <div class="product-detail-grid">
            <div class="product-detail-image">
                <div class="skeleton skeleton-detail-img"></div>
                <div style="display: flex; gap: 10px;">
                    <div class="skeleton" style="width: 60px; height: 60px; border-radius: 4px;"></div>
                    <div class="skeleton" style="width: 60px; height: 60px; border-radius: 4px;"></div>
                </div>
            </div>
            <div class="product-detail-info">
                <div class="skeleton" style="width: 30%; height: 1rem; margin-bottom: 1rem;"></div>
                <div class="skeleton skeleton-detail-title"></div>
                <div class="skeleton" style="width: 40%; height: 2rem; margin-bottom: 2rem;"></div>
                <div class="skeleton skeleton-detail-text"></div>
                <div class="skeleton skeleton-detail-text" style="width: 90%;"></div>
                <div class="skeleton" style="width: 100%; height: 50px; margin-top: 2rem;"></div>
            </div>
        </div>
    `;

    try {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const qCoupons = query(collection(db, "coupons"), orderBy("createdAt", "desc"));

        let usedCouponsPromise = Promise.resolve({ empty: true, forEach: () => { } });
        if (auth.currentUser) {
            usedCouponsPromise = getDocs(query(collection(db, "orders"), where("userId", "==", auth.currentUser.uid)));
        }

        const [docSnap, fsSettings, snapCoupons, usedOrdersSnap] = await Promise.all([
            getDoc(doc(db, "products", productId)),
            fetchFlashSaleSettings(),
            getDocs(qCoupons),
            usedCouponsPromise
        ]);

        const usedCoupons = [];
        if (!usedOrdersSnap.empty) {
            usedOrdersSnap.forEach(d => {
                if (d.data().couponCode) usedCoupons.push(d.data().couponCode);
            });
        }

        if (docSnap.exists()) {
            const p = docSnap.data();

            // Nếu không có ảnh đại diện, hoặc ảnh là placeholder thì lấy ảnh từ biến thể combo / màu sắc / họa tiết
            const isPlaceholder = !p.imageUrl || p.imageUrl.includes('placehold.co') || p.imageUrl.includes('via.placeholder.com');
            if (isPlaceholder) {
                let variantImage = null;
                if (p.isCombo && Array.isArray(p.comboVariants) && p.comboVariants.length > 0) {
                    const firstComboWithImage = p.comboVariants.find(v => v && (v.imageUrl || v.thumbUrl));
                    if (firstComboWithImage) variantImage = firstComboWithImage.imageUrl || firstComboWithImage.thumbUrl;
                }
                if (!variantImage && p.colorVariants && p.colorVariants.length > 0) {
                    const firstColorWithImage = p.colorVariants.find(v => v && v.imageUrl);
                    if (firstColorWithImage) variantImage = firstColorWithImage.imageUrl;
                }
                if (!variantImage && p.patternVariants && p.patternVariants.length > 0) {
                    const firstPatternWithImage = p.patternVariants.find(v => v && v.imageUrl);
                    if (firstPatternWithImage) variantImage = firstPatternWithImage.imageUrl;
                }
                if (!variantImage && p.patterns && typeof p.patterns[0] === 'object') {
                    const firstPatternWithImage = p.patterns.find(v => v && v.imageUrl);
                    if (firstPatternWithImage) variantImage = firstPatternWithImage.imageUrl;
                }

                if (variantImage) {
                    p.imageUrl = variantImage;
                } else if (!p.imageUrl) {
                    p.imageUrl = 'https://placehold.co/800x800?text=No+Image';
                }
            }

            currentProductData = p;

            let isOutOfStock = (p.stock || 0) <= 0; // Default to main product stock
            const colorVariants = p.colorVariants || [];
            const availablePatterns = p.patterns || [];
            // Lưu vào lịch sử kèm danh mục để tối ưu gợi ý ở trang chủ
            addToHistory(productId, p.category);
            try {
                updateDoc(doc(db, "products", productId), { views: increment(1) }).catch(() => { });
            } catch (e) { }

            const currentPrice = getProductCurrentPrice(p, fsSettings);
            const displaySale = getProductEffectiveSale(p, fsSettings);
            const hasSale = displaySale > 0;
            const soldCount = p.sold || 0;

            let starsHtml = '';
            const displayRating = (p.rating !== undefined && p.rating !== null) ? p.rating : 5;
            for (let i = 1; i <= 5; i++) starsHtml += i <= Math.round(displayRating) ? '<i class="ti ti-star-filled"></i>' : '<i class="ti ti-star"></i>';

            // Lấy tham số biến thể từ URL
            const urlColor = urlParams.get('color');
            const urlPattern = urlParams.get('pattern');
            const urlCombo = urlParams.get('combo');

            // Thiết lập màu/họa tiết mặc định nếu có
            if (colorVariants.length > 0) {
                const targetColor = urlColor ? (colorVariants.find(c => c.name === urlColor) || colorVariants[0]) : colorVariants[0];
                selectedColor = targetColor.name;
                // Cập nhật isOutOfStock dựa trên biến thể được chọn
                const cStock = (targetColor.stock !== undefined && targetColor.stock !== null) ? Number(targetColor.stock) : (Number(p.stock) || 0);
                const cOut = Boolean(targetColor.manualOutOfStock) || (Boolean(targetColor.isOutOfStock) && cStock <= 0);
                if (cOut || cStock <= 0) isOutOfStock = true;
                else isOutOfStock = false;
            }

            // Ưu tiên lấy pattern từ patternVariants mới, nếu không có thì fallback sang patterns cũ
            const patternsToUse = (p.patternVariants && p.patternVariants.length > 0) ? p.patternVariants : (p.patterns || []);
            if (patternsToUse.length > 0) {
                const targetPat = urlPattern ? (patternsToUse.find(pat => (typeof pat === 'string' ? pat : pat.name) === urlPattern) || patternsToUse[0]) : patternsToUse[0];
                selectedPattern = typeof targetPat === 'string' ? targetPat : targetPat.name;
                if (typeof targetPat !== 'string') {
                    const patStock = (targetPat.stock !== undefined && targetPat.stock !== null) ? Number(targetPat.stock) : (Number(p.stock) || 0);
                    const patOut = Boolean(targetPat.manualOutOfStock) || (Boolean(targetPat.isOutOfStock) && patStock <= 0);
                    if (patOut || patStock <= 0) isOutOfStock = true;
                    else isOutOfStock = false;
                }
            }

            // Thiết lập combo mặc định và tính toán tồn kho thực tế từ các sản phẩm con
            if (p.isCombo) {
                if (!p.comboVariants || p.comboVariants.length === 0) {
                    if (p.comboItems && p.comboItems.length > 0) {
                        p.comboVariants = [{ name: 'Mặc định', items: p.comboItems }];
                    }
                }

                if (p.comboVariants && p.comboVariants.length > 0) {
                    // Thu thập toàn bộ ID sản phẩm con cần tra cứu tồn kho
                    const subProductIds = new Set();
                    p.comboVariants.forEach(v => {
                        if (Array.isArray(v.items)) {
                            v.items.forEach(it => { if (it && it.id) subProductIds.add(it.id); });
                        }
                    });

                    // Tải tồn kho mới nhất của các sản phẩm con
                    const subProductMap = {};
                    if (subProductIds.size > 0) {
                        try {
                            const fetchPromises = Array.from(subProductIds).map(subId => getDoc(doc(db, "products", subId)));
                            const subSnaps = await Promise.all(fetchPromises);
                            subSnaps.forEach(snap => {
                                if (snap.exists()) {
                                    subProductMap[snap.id] = snap.data();
                                }
                            });
                        } catch (err) {
                            console.warn("Không thể tải chi tiết tồn kho sản phẩm con của combo:", err);
                        }
                    }

                    // Tính lại tồn kho thực tế cho từng phân loại combo
                    p.comboVariants.forEach(v => {
                        if (!v.items || v.items.length === 0) {
                            v.stock = (v.stock !== undefined && v.stock !== null) ? Number(v.stock) : (Number(p.stock) || 0);
                            v.isOutOfStock = Boolean(v.manualOutOfStock) || v.stock <= 0;
                            return;
                        }

                        let minSets = Infinity;
                        let hasOutOfStock = false;

                        v.items.forEach(item => {
                            const subData = subProductMap[item.id] || item;
                            let subStock = subData.stock !== undefined ? Number(subData.stock) : 0;
                            let subIsOut = subData.isOutOfStock || false;

                            if (item.selectedColor && Array.isArray(subData.colorVariants)) {
                                const cv = subData.colorVariants.find(c => c.name === item.selectedColor);
                                if (cv) {
                                    subStock = cv.stock !== undefined ? Number(cv.stock) : 0;
                                    if (cv.isOutOfStock) subIsOut = true;
                                }
                            }

                            const pvs = (subData.patternVariants && subData.patternVariants.length > 0) ? subData.patternVariants : (subData.patterns || []);
                            if (item.selectedPattern && pvs.length > 0) {
                                const pv = pvs.find(pat => (typeof pat === 'string' ? pat : pat.name) === item.selectedPattern);
                                if (pv && typeof pv === 'object') {
                                    subStock = pv.stock !== undefined ? Number(pv.stock) : 0;
                                    if (pv.isOutOfStock) subIsOut = true;
                                }
                            }

                            item.realStock = Math.max(0, subStock);
                            item.realIsOutOfStock = subIsOut || subStock <= 0;

                            const qtyNeeded = Math.max(1, parseInt(item.quantity, 10) || 1);
                            if (item.realIsOutOfStock || item.realStock <= 0) {
                                hasOutOfStock = true;
                                minSets = 0;
                            } else {
                                const possibleSets = Math.floor(item.realStock / qtyNeeded);
                                if (possibleSets < minSets) minSets = possibleSets;
                            }
                        });

                        if (minSets === Infinity) minSets = 0;
                        v.stock = Math.max(0, minSets);
                        v.isOutOfStock = Boolean(v.manualOutOfStock) || hasOutOfStock || v.stock <= 0;
                    });

                    const matchedComboIdx = urlCombo ? p.comboVariants.findIndex(v => v.name === urlCombo) : -1;
                    const initialComboVariant = (matchedComboIdx !== -1) ? p.comboVariants[matchedComboIdx] : p.comboVariants[0];
                    selectedComboVariant = initialComboVariant.name || 'Phân loại 1';

                    if ((initialComboVariant.stock || 0) <= 0 || initialComboVariant.isOutOfStock) {
                        isOutOfStock = true;
                    } else {
                        isOutOfStock = false;
                    }
                }
            }

            // Nếu không phải combo hoặc không có biến thể, giữ nguyên isOutOfStock
            if (!p.isCombo && (colorVariants.length === 0 && patternsToUse.length === 0)) {
                isOutOfStock = (p.stock || 0) <= 0;
            }

            window.renderComboItemsHTML = (items) => {
                if (!items || items.length === 0) return '<div style="color: #666; font-size: 0.85rem; text-align: center; padding: 10px;">Phân loại combo này chưa có sản phẩm.</div>';
                return items.map(item => {
                    let displayImg = item.thumbUrl || item.imageUrl || 'https://placehold.co/60';
                    if (item.selectedPattern && item.patternVariants) {
                        const pv = item.patternVariants.find(v => (v.name === item.selectedPattern || v === item.selectedPattern) && v.imageUrl);
                        if (pv) displayImg = pv.imageUrl;
                    } else if (item.selectedColor && item.colorVariants) {
                        const cv = item.colorVariants.find(v => v.name === item.selectedColor && v.imageUrl);
                        if (cv) displayImg = cv.imageUrl;
                    }

                    const isSubOut = item.realIsOutOfStock || (item.realStock !== undefined && item.realStock <= 0);

                    return `
                        <div style="display: flex; align-items: center; gap: 10px; background: ${isSubOut ? '#fff5f5' : '#fff'}; padding: 8px 10px; border-radius: 6px; border: 1px solid ${isSubOut ? '#fca5a5' : '#e2e8f0'};">
                            <a href="?id=${item.id}" target="_blank" style="flex-shrink: 0;">
                                <img src="${displayImg}" style="width: 50px; height: 50px; object-fit: cover; border-radius: 4px; border: 1px solid #eee; transition: transform 0.2s;">
                            </a>
                            <div style="flex: 1;">
                                <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 4px;">
                                    <a href="?id=${item.id}" target="_blank" style="font-weight: 600; font-size: 0.9rem; color: #2c3e50; text-decoration: none; display: block; margin-bottom: 2px;">${item.name}</a>
                                    ${isSubOut ? '<span style="font-size: 0.72rem; color: #ef4444; background: #fee2e2; padding: 2px 6px; border-radius: 4px; font-weight: 600; white-space: nowrap;">Tạm hết</span>' : ''}
                                </div>
                                <div style="font-size: 0.85rem; color: #64748b; display: flex; justify-content: space-between;">
                                    <span>Số lượng: <strong style="color: #0f172a;">${item.quantity || 1}</strong></span>
                                    <span>Đơn giá: <strong style="color: #e74c3c;">${new Intl.NumberFormat('vi-VN').format(item.price)}đ</strong></span>
                                </div>
                                ${item.selectedColor || item.selectedPattern ? `
                                    <div style="font-size: 0.75rem; color: #5a8f79; margin-top: 4px; background: #e8f5e9; padding: 2px 6px; border-radius: 4px; display: inline-block;">
                                        ${item.selectedColor ? `Màu: <strong>${item.selectedColor}</strong>` : ''} 
                                        ${item.selectedColor && item.selectedPattern ? ' | ' : ''}
                                        ${item.selectedPattern ? `Họa tiết: <strong>${item.selectedPattern}</strong>` : ''}
                                    </div>
                                ` : ''}
                            </div>
                        </div>
                    `;
                }).join('');
            };

            const additionalImages = p.additionalImages || [];
            allImages = [p.imageUrl, ...additionalImages];

            // Thêm ảnh từ biến thể màu sắc vào danh sách ảnh
            if (p.colorVariants) {
                p.colorVariants.forEach(v => {
                    if (v && v.imageUrl && !allImages.includes(v.imageUrl)) {
                        allImages.push(v.imageUrl);
                    }
                });
            }

            // Thêm ảnh từ biến thể họa tiết vào danh sách ảnh
            if (p.patternVariants) {
                p.patternVariants.forEach(v => {
                    if (v && v.imageUrl && !allImages.includes(v.imageUrl)) {
                        allImages.push(v.imageUrl);
                    }
                });
            }

            // Thêm ảnh từ biến thể combo vào danh sách ảnh
            if (p.comboVariants) {
                p.comboVariants.forEach(v => {
                    if (v && v.imageUrl && !allImages.includes(v.imageUrl)) {
                        allImages.push(v.imageUrl);
                    }
                });
            }

            currentIndex = 0;
            startAutoSlide();

            // Xác định trạng thái yêu thích từ Firestore nếu đã đăng nhập, ngược lại dùng LocalStorage
            let isFav = false;
            if (auth.currentUser) {
                const favSnap = await getDoc(doc(db, "favorites", auth.currentUser.uid));
                if (favSnap.exists()) {
                    isFav = favSnap.data().productIds.includes(productId);
                }
            } else {
                const favs = JSON.parse(localStorage.getItem('favorites')) || [];
                isFav = favs.includes(productId);
            }

            let galleryHtml = '';
            if (allImages.length > 1) {
                galleryHtml = `
                    <div class="thumbnail-slider-wrapper">
                        <button class="thumb-nav-btn left" onclick="window.scrollThumbnails(-1)" aria-label="Cuộn trái">&#10094;</button>
                        <div class="product-image-gallery" id="product-image-gallery">
                            ${allImages.map((img, idx) => `
                                <img src="${img}" class="thumbnail ${idx === 0 ? 'active' : ''}" 
                                     onclick="window.changeMainImage('${img}', ${idx})" 
                                     alt="${p.name} - ảnh chi tiết ${idx + 1}">
                            `).join('')}
                        </div>
                        <button class="thumb-nav-btn right" onclick="window.scrollThumbnails(1)" aria-label="Cuộn phải">&#10095;</button>
                    </div>
                `;
            }

            window.scrollThumbnails = (direction) => {
                const gallery = document.getElementById('product-image-gallery');
                if (gallery) {
                    const scrollAmount = 200; // Khoảng cách mỗi lần cuộn
                    gallery.scrollBy({ left: direction * scrollAmount, behavior: 'smooth' });
                }
            };

            const validCoupons = [];
            snapCoupons.forEach(doc => {
                const data = doc.data();
                if (data.expiryDate && new Date(data.expiryDate) < today) return;
                if (data.limit > 0 && (data.usedCount || 0) >= data.limit) return;
                // Bỏ qua nếu user đã sử dụng mã này
                if (usedCoupons.includes(doc.id)) return;
                // Bỏ qua các mã cá nhân (sinh nhật, hạng thành viên) và mã tặng người thân từ membership (chỉ hiển thị trong ví/membership của chủ sở hữu và chỉ áp dụng khi người nhận tự nhập mã)
                if (data.isAutoGenerated || data.assignedTo || data.assignedBy || data.forNewCustomerOnly) return;
                // Lọc theo danh mục của sản phẩm hiện tại
                if (data.category && data.category !== 'all' && data.category !== p.category) return;
                validCoupons.push({ id: doc.id, ...data });
            });

            window.copyDetailCoupon = (code) => {
                navigator.clipboard.writeText(code).then(() => {
                    showToast("Đã sao chép mã ưu đãi: " + code);
                }).catch(() => {
                    showToast("Lỗi sao chép mã", "error");
                });
            };

            let couponsHtml = '';
            if (validCoupons.length > 0) {
                const listItems = validCoupons.map(c => {
                    const valueStr = c.type === 'percent' ? `${c.value}%` : `${new Intl.NumberFormat('vi-VN').format(c.value)}đ`;
                    const minOrderStr = `đơn tối thiểu ${new Intl.NumberFormat('vi-VN').format(c.minOrder || 0)}đ`;
                    const maxDiscountStr = (c.type === 'percent' && c.maxDiscount > 0) ? `, tối đa ${new Intl.NumberFormat('vi-VN').format(c.maxDiscount)}đ` : '';
                    const descText = `Giảm ${valueStr} cho ${minOrderStr}${maxDiscountStr}`;

                    return `
                        <div style="display: flex; justify-content: space-between; align-items: center; background: #fafafa; padding: 10px; border-radius: 8px; border: 1px solid #f0f0f0; margin-bottom: 5px;">
                            <div style="flex: 1; padding-right: 10px; text-align: left;">
                                <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 3px; flex-wrap: wrap;">
                                    <code style="font-family: monospace; font-size: 0.85rem; font-weight: 700; color: #2c3e50; background: #eef2f5; padding: 2px 6px; border-radius: 4px; border: 1px dashed #ced4da;">${c.id}</code>
                                    <span style="font-size: 0.8rem; font-weight: 600; color: #333;">${c.name || 'Mã giảm giá'}</span>
                                </div>
                                <div style="font-size: 0.75rem; color: #555; line-height: 1.3;">${descText}</div>
                                <div style="font-size: 0.65rem; color: #888; margin-top: 3px;">
                                    ${c.expiryDate ? `HSD: ${new Date(c.expiryDate).toLocaleDateString('vi-VN')}` : 'Không giới hạn HSD'}
                                </div>
                            </div>
                            <button class="btn-minimal" style="padding: 4px 10px; font-size: 0.75rem; border-radius: 4px; height: auto; border-color: #2c3e50; color: #2c3e50; background: transparent; cursor: pointer; font-weight: 600; display: flex; align-items: center; gap: 2px; white-space: nowrap;" onclick="window.copyDetailCoupon('${c.id}')">
                                Sao chép
                                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                            </button>
                        </div>
                    `;
                }).join('');

                couponsHtml = `
                    <div class="product-coupons-box" style="margin-top: 1.5rem; padding: 15px; background: #fff; border-radius: 8px; border: 1px dashed #2c3e50; font-size: 0.85rem; margin-bottom: 1.5rem;">
                        <h5 style="margin-top: 0; margin-bottom: 12px; font-family: var(--font-serif); text-transform: uppercase; font-size: 0.75rem; letter-spacing: 1px; color: #2c3e50; display: flex; align-items: center; gap: 5px;">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line></svg>
                            Mã ưu đãi khả dụng
                        </h5>
                        <div style="display: flex; flex-direction: column; gap: 4px; max-height: 200px; overflow-y: auto;">
                            ${listItems}
                        </div>
                    </div>
                `;
            }

            let initialStockText = isOutOfStock ? 'Rất tiếc, sản phẩm đã hết hàng' : `Trong kho: ${p.stock || 0} sản phẩm`;
            if (!isOutOfStock) {
                if (p.isCombo && p.comboVariants && p.comboVariants.length > 0) {
                    const c0 = p.comboVariants[0];
                    const cStock = c0.stock !== undefined ? c0.stock : 0;
                    const cName = c0.name || 'Phân loại 1';
                    initialStockText = c0.isOutOfStock || cStock <= 0
                        ? 'Rất tiếc, phân loại combo này đã hết hàng'
                        : `Trong kho: ${cStock} sản phẩm (${cName})`;
                } else if (colorVariants.length > 0) {
                    initialStockText = `Trong kho: ${colorVariants[0].stock || 0} sản phẩm (màu ${colorVariants[0].name})`;
                } else if (patternsToUse.length > 0) {
                    const p0 = patternsToUse[0];
                    const pStock = typeof p0 === 'string' ? 0 : (p0.stock || 0);
                    const pName = typeof p0 === 'string' ? p0 : p0.name;
                    initialStockText = pStock <= 0 ? 'Rất tiếc, họa tiết này đã hết hàng' : `Trong kho: ${pStock} sản phẩm (họa tiết ${pName})`;
                }
            }

            const fsInfo = getProductFlashSaleInfo(p, productId, fsSettings);
            let detailFlashSaleBarHtml = '';
            if (fsInfo && fsInfo.isRunning) {
                if (fsInfo.isSoldOut) {
                    detailFlashSaleBarHtml = `
                        <div class="flashsale-progress-wrapper" style="margin-top: 12px; margin-bottom: 8px;">
                            <div class="flashsale-progress-bar sold-out" style="height: 22px;">
                                <div class="flashsale-progress-fill" style="width: 100%;"></div>
                                <span class="flashsale-progress-text" style="font-size: 0.78rem;">ĐÃ HẾT SUẤT ƯU ĐÃI (${fsInfo.sold}/${fsInfo.limit})</span>
                            </div>
                        </div>
                    `;
                } else {
                    const percentSold = fsInfo.limit > 0 ? Math.min(100, Math.round((fsInfo.sold / fsInfo.limit) * 100)) : 0;
                    const statusText = percentSold >= 80 ? `<i class="ti ti-bolt-filled"></i> SẮP CHÁY HÀNG ${fsInfo.sold}/${fsInfo.limit}` : `<i class="ti ti-flame-filled"></i> ĐÃ BÁN ${fsInfo.sold}/${fsInfo.limit}`;
                    const badgeText = fsInfo.isB2G1
                        ? '<i class="ti ti-gift"></i> MUA 2 TẶNG 1'
                        : (fsInfo.isBogo
                            ? '<i class="ti ti-gift"></i> MUA 1 TẶNG 1'
                            : (fsSettings?.title ? `<i class="ti ti-bolt-filled"></i> ${fsSettings.title.toUpperCase()}` : '<i class="ti ti-bolt-filled"></i> FLASH SALE'));
                    const rightHintText = fsInfo.isB2G1
                        ? 'Mua 2 tặng 1 sản phẩm kèm theo'
                        : (fsInfo.isBogo ? 'Tặng 1 sản phẩm kèm theo' : 'Ưu đãi có hạn');
                    const partialNote = fsInfo.isPartialVariants ? ` (${fsInfo.appliedVariants.length} phân loại)` : '';
                    detailFlashSaleBarHtml = `
                        <div class="flashsale-progress-wrapper" style="margin-top: 12px; margin-bottom: 8px;">
                            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; gap: 6px; flex-wrap: wrap;">
                                <span class="flashsale-badge-pill" style="background: linear-gradient(135deg, #9C7156, #2B2928); color: #fff;">${badgeText}</span>
                                <span style="font-size: 0.75rem; color: #9C7156; font-weight: 700;">${rightHintText}${partialNote}</span>
                            </div>
                            <div class="flashsale-progress-bar" style="height: 22px; background: #E8CCB2;">
                                <div class="flashsale-progress-fill" style="width: ${percentSold}%; background: linear-gradient(90deg, #9C7156, #2B2928);"></div>
                                <span class="flashsale-progress-text" style="font-size: 0.78rem;">${statusText}</span>
                            </div>
                        </div>
                    `;
                }
            } else if (fsInfo && fsInfo.isUpcoming) {
                detailFlashSaleBarHtml = `
                    <div class="flashsale-progress-wrapper" style="margin-top: 12px; margin-bottom: 8px;">
                        <div class="flashsale-progress-bar" style="height: 22px; background: #fffaf5; border-color: #E8CCB2;">
                            <span class="flashsale-progress-text" style="color: #9C7156; text-shadow: none; font-size: 0.78rem;"><i class="ti ti-alarm"></i> Sắp mở bán 20/10 (${fsInfo.limit} suất ưu đãi)</span>
                        </div>
                    </div>
                `;
            }

            // Kiểm tra hàng mới: Được tạo trong vòng 14 ngày (2 tuần)
            const FOURTEEN_DAYS_MS = 1209600000;
            const createdAtMs = p.createdAt ? new Date(p.createdAt).getTime() : NaN;
            const isNewArrival = !isOutOfStock && !isNaN(createdAtMs) && ((Date.now() - createdAtMs) <= FOURTEEN_DAYS_MS) && ((Date.now() - createdAtMs) >= 0);
            const isBestSeller = !isOutOfStock && ((Number(p.sold) || 0) >= 5 || Boolean(p.isBestSeller));
            const deliveryInfo = getExpressDeliveryStatus();

            // Bao bọc toàn bộ nội dung thật trong div .fade-in-content để tạo hiệu ứng mượt mà
            container.innerHTML = `
            <div class="fade-in-content">
                <div class="product-detail-grid">
                    <div class="product-detail-image">
                        <div class="main-img-container">
                            ${allImages.length > 1 ? `
                                <button class="gallery-nav-btn left" onclick="window.moveImage(-1)" aria-label="Ảnh trước">&#10094;</button>
                                <button class="gallery-nav-btn right" onclick="window.moveImage(1)" aria-label="Ảnh sau">&#10095;</button>
                            ` : ''}
                            <img id="main-product-img" src="${p.imageUrl}" alt="${p.name}" fetchpriority="high" onclick="window.openFullScreen(this.src)">
                            <div id="detail-out-of-stock-badge" class="out-of-stock-badge" style="display: ${isOutOfStock ? 'flex' : 'none'};">Hết hàng</div>
                            ${(isBestSeller || isNewArrival) ? `
                                <div class="product-badges-corner" style="position: absolute; top: 12px; right: 12px; z-index: 10; display: flex; flex-direction: column; gap: 8px; align-items: flex-end; pointer-events: none;">
                                    ${isBestSeller ? `<div class="product-badge-circle badge-hot" title="Sản phẩm bán chạy"><span style="font-size: 0.56rem; font-weight: 700; text-transform: uppercase; line-height: 1; opacity: 0.85;">Bán</span><span style="font-size: 0.68rem; font-weight: 800; text-transform: uppercase; line-height: 1.1;">Chạy</span></div>` : ''}
                                    ${isNewArrival ? `<div class="product-badge-circle badge-new" title="Hàng mới về trong 2 tuần"><span style="font-size: 0.56rem; font-weight: 700; text-transform: uppercase; line-height: 1; opacity: 0.85;">Hàng</span><span style="font-size: 0.72rem; font-weight: 800; text-transform: uppercase; line-height: 1.1;">Mới</span></div>` : ''}
                                </div>
                            ` : ''}
                        </div>
                        ${galleryHtml}
                    </div>
                    <div class="product-info-sticky">
                        <div class="product-main-meta">
                            <div style="display: flex; gap: 8px; align-items: center; margin-bottom: 6px; flex-wrap: wrap;">
                                <span class="category-tag" style="margin-bottom: 0;">${p.category}</span>
                                ${isNewArrival ? `<span class="product-badge badge-new" style="background: #d6e8dc; color: #1e4b2d; font-size: 0.72rem; font-weight: 700; padding: 3px 10px; border-radius: 12px; border: 1px solid rgba(30,75,45,0.2); display: inline-flex; align-items: center; gap: 3px;"><i class="ti ti-sparkles"></i> Hàng mới</span>` : ''}
                                ${isBestSeller ? `<span class="product-badge badge-hot" style="background: #fcd9c6; color: #9c3615; font-size: 0.72rem; font-weight: 700; padding: 3px 10px; border-radius: 12px; border: 1px solid rgba(156,54,21,0.2); display: inline-flex; align-items: center; gap: 3px;"><i class="ti ti-flame-filled"></i> Bán chạy</span>` : ''}
                            </div>
                            <div style="margin-bottom: 12px;">
                                <span class="product-sku" style="margin-bottom: 0; display: inline-block;">Mã: ${productId}</span>
                            </div>
                            <h1>${p.name}</h1>
                            <div class="rating">
                                <span id="product-sold-display" style="color: #888; font-size: 0.85rem; font-weight:400;">Đã bán ${soldCount}</span>
                            </div>
                            <div class="product-price-row">
                                <span class="main-price">${new Intl.NumberFormat('vi-VN').format(currentPrice)} VND</span>
                                ${hasSale ? `<span class="old-price">${new Intl.NumberFormat('vi-VN').format(p.price)} VND</span>` : ''}
                                ${hasSale ? `<span class="sale-label">-${displaySale}%</span>` : ''}
                            </div>
                            ${detailFlashSaleBarHtml}
                            ${(() => {
                    try {
                        const tierStr = sessionStorage.getItem('tng_current_tier');
                        if (tierStr) {
                            const tier = JSON.parse(tierStr);
                            const discPct = getCategoryDiscountPercent(tier, product);
                            if (tier && discPct > 0) {
                                const memPrice = Math.round(currentPrice * (1 - discPct / 100));
                                return `
                                            <div class="dynamic-membership-price" data-price="${currentPrice}" data-category="${escapeHTML(product.parentCategory || product.category || '')}">
                                                <div style="font-size: 0.9rem; display: flex; justify-content: space-between; align-items: center; padding: 6px 12px; border-radius: 8px; border: 1px solid #f0f0f0; background: #fafafa; margin-top: 12px; margin-bottom: 5px;">
                                                    <span style="color: ${tier.color}; font-weight: 600; display: flex; align-items: center; gap: 5px;">
                                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"></path></svg>
                                                        Giá ${tier.name} (-${discPct}%)
                                                    </span> 
                                                    <strong style="color: #e74c3c; font-size: 1.1rem;">${new Intl.NumberFormat('vi-VN').format(memPrice)}đ</strong>
                                                </div>
                                            </div>`;
                            }
                        }
                    } catch (e) { }
                    return `<div class="dynamic-membership-price" data-price="${currentPrice}"></div>`;
                })()}
                        </div>
                        
                        <!-- Variant Selectors (Colors/Patterns) -->
                        <div id="variant-selectors">
                            <!-- Rendered by JS -->
                        </div>

                        <div class="purchase-card">
                            <div class="stock-info ${isOutOfStock ? 'out' : ''}" style="width: 100%; margin-bottom: 0.5rem; display: flex; align-items: center; gap: 5px;">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="flex-shrink: 0;"><path d="M21 8V21H3V8M1 3H23V8H1V3ZM10 12H14"/></svg>
                                <span style="font-size: 0.85rem;">${initialStockText}</span>
                            </div>
                            <div class="quantity-box">
                                <div class="quantity-controls">
                                    <button type="button" class="q-btn" onclick="const input = document.getElementById('product-quantity'); if(parseInt(input.value) > 1) input.stepDown()" ${isOutOfStock ? 'disabled' : ''}>&minus;</button>
                                    <input type="number" id="product-quantity" value="1" min="1" max="${p.stock}" readonly>
                                    <button type="button" class="q-btn" onclick="document.getElementById('product-quantity').stepUp()" ${isOutOfStock ? 'disabled' : ''} id="qty-plus-btn">&plus;</button>
                                </div>                                
                            </div>

                            <div class="action-group">
                                <button id="btn-buy-now" class="btn-dark" ${isOutOfStock ? 'disabled' : ''}>${isOutOfStock ? 'Hết hàng' : 'Mua ngay'}</button>
                                <button id="btn-add-to-cart" class="btn-outline" ${isOutOfStock ? 'disabled' : ''}>
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:8px"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
                                    Giỏ hàng
                                </button>
                                <button class="detail-fav-btn ${isFav ? 'active' : ''}" onclick="toggleFavoriteDetail('${productId}')" style="border-radius:8px">
                                    <svg viewBox="0 0 24 24" width="22" height="22" fill="${isFav ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l8.82-8.82 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
                                </button>
                                <button class="detail-share-btn" onclick="window.shareProduct()" style="border-radius:8px" title="Chia sẻ sản phẩm">
                                    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13"/></svg>
                                </button>
                            </div>

                            <button id="btn-notify-restock" class="btn-notify-restock" onclick="window.openRestockModal()" style="display: ${isOutOfStock ? 'flex' : 'none'}; width: 100%; margin-top: 10px; padding: 10px 14px; background: #faf5eb; border: 1px dashed #d97706; color: #b45309; border-radius: 8px; font-weight: 600; font-size: 0.88rem; align-items: center; justify-content: center; gap: 6px; cursor: pointer; transition: all 0.2s;">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
                                Nhận thông báo khi có hàng lại
                            </button>
                        </div>

                        <!-- Safe Delivery & Packaging Guarantee Badge -->
                        <div class="safe-delivery-badge" style="margin-top: 1.2rem; padding: 12px 14px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 0.8rem; color: #334155;">
                            <div style="font-weight: 600; color: #0f172a; margin-bottom: 8px; display: flex; align-items: center; gap: 6px;">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2.5"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                                Cam kết an tâm khi nhận hàng tại Tiệm
                            </div>
                            <div style="display: grid; grid-template-columns: 1fr; gap: 6px;">
                                <div style="display: flex; align-items: center; gap: 6px;">
                                    <span><i class="ti ti-package"></i> <strong>Đóng gói 5 lớp chuẩn gốm:</strong> Màng bóng khí & xốp định hình dày</span>
                                </div>
                                <div style="display: flex; align-items: center; gap: 6px;">
                                    <span><i class="ti ti-shield-check"></i> <strong>Bảo hiểm 100% vỡ nứt:</strong> Đổi mới ngay lập tức không phụ phí</span>
                                </div>
                                <div style="display: flex; align-items: center; gap: 6px;">
                                    <span><i class="ti ti-search"></i> <strong>Đồng kiểm khi nhận:</strong> Mở hộp kiểm tra trước khi thanh toán</span>
                                </div>
                                <div class="express-2h-detail-item" style="display: ${isUserInHCM() ? 'flex' : 'none'}; align-items: center; gap: 8px; margin-top: 2px;">
                                    <span class="express-2h-badge" style="margin-top: 0; padding: 2px 6px; font-size: 0.68rem;" title="${deliveryInfo.fullDesc}">
                                        <svg viewBox="0 0 20 16" fill="currentColor"><path d="M1 4h3v1.5H1V4zm-1 3.5h4V9H0V7.5zm2 3.5h3v1.5H2V11z"/><path d="M6 3h8v6h3.5l2.5 3v3h-2a2 2 0 0 1-4 0h-4a2 2 0 0 1-4 0H5V3h1zm9.5 2.5V8H18l-1.67-2.5H15.5zM7.5 15a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm8 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2z"/></svg>
                                        <span>4 Giờ</span>
                                    </span>
                                    <span><i class="ti ti-bolt-filled"></i> <strong>Giao nhanh 4 Giờ:</strong> <span class="express-detail-time-text" style="color: #c2410c; font-weight: 700;">${deliveryInfo.timeText}</span> <span class="express-detail-desc-text" style="color: #64748b; font-size: 0.78rem;">(${deliveryInfo.fullDesc})</span></span>
                                </div>
                            </div>
                        </div>

                        ${couponsHtml}
                        
                        ${p.isCombo && p.comboVariants && p.comboVariants.length > 0 ? `
                            <div class="product-combo-section" style="margin-top: 1.5rem; padding: 15px; background: #f4f8fb; border-radius: 8px; border: 1px solid #d0e8ff; margin-bottom: 1.5rem;">
                                <h4 style="margin-top: 0; margin-bottom: 12px; font-family: var(--font-serif); font-size: 1.1rem; color: #0056b3; display: flex; align-items: center; gap: 8px;">
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
                                    Combo này gồm có
                                </h4>
                                <div id="combo-items-display" style="display: flex; flex-direction: column; gap: 8px; max-height: 250px; overflow-y: auto; padding-right: 5px;" class="custom-scrollbar">
                                    ${window.renderComboItemsHTML(p.comboVariants[0].items)}
                                </div>
                            </div>
                        ` : ''}

                        <!-- Specs and Safety Usage Icons Box (Phương án 2: Metric Tiles - Thẻ Ô Vuông Trực Quan) -->
                        <div class="product-specs-box">
                            <div class="product-specs-header">
                                <div class="product-specs-title">
                                    <i class="ti ti-clipboard-list" style="color: #111111; font-size: 1.05rem;"></i>
                                    <span>Thông số sản phẩm</span>
                                </div>
                                <span class="product-specs-subtitle">Chế tác thủ công</span>
                            </div>

                            <div class="product-specs-tiles-grid">
                                <div class="product-spec-tile">
                                    <div class="spec-tile-icon"><i class="ti ti-cup"></i></div>
                                    <div class="spec-tile-label">Chất liệu</div>
                                    <div class="spec-tile-value">${p.details?.material || 'Gốm men bóng'}</div>
                                </div>

                                ${(p.dimensions && (p.dimensions.length || p.dimensions.width || p.dimensions.height)) ? `
                                    <div class="product-spec-tile">
                                        <div class="spec-tile-icon"><i class="ti ti-ruler"></i></div>
                                        <div class="spec-tile-label">Kích thước (cm)</div>
                                        <div class="spec-tile-value">${[p.dimensions.length, p.dimensions.width, p.dimensions.height].filter(Boolean).join(' &times; ')}</div>
                                    </div>
                                ` : ''}

                                ${p.specs?.capacity ? `
                                    <div class="product-spec-tile">
                                        <div class="spec-tile-icon"><i class="ti ti-droplet"></i></div>
                                        <div class="spec-tile-label">Dung tích</div>
                                        <div class="spec-tile-value highlight">${p.specs.capacity} ml</div>
                                    </div>
                                ` : ''}

                                ${p.specs?.weight ? `
                                    <div class="product-spec-tile">
                                        <div class="spec-tile-icon"><i class="ti ti-scale"></i></div>
                                        <div class="spec-tile-label">Trọng lượng</div>
                                        <div class="spec-tile-value">${p.specs.weight} g</div>
                                    </div>
                                ` : ''}

                                ${p.details?.origin ? `
                                    <div class="product-spec-tile">
                                        <div class="spec-tile-icon"><i class="ti ti-map-pin"></i></div>
                                        <div class="spec-tile-label">Xuất xứ</div>
                                        <div class="spec-tile-value">${p.details.origin}</div>
                                    </div>
                                ` : ''}
                            </div>

                            ${(p.usage?.isDishwasherSafe !== false || p.usage?.isMicrowaveSafe !== false || p.usage?.isFoodSafe !== false) ? `
                                <div class="product-safety-icons-wrap">
                                    ${p.usage?.isDishwasherSafe !== false ? `
                                        <div class="safety-icon-tooltip-wrap">
                                            <img src="../Asset/icons/dishwashersafe.webp" alt="Dishwasher safe" class="safety-icon-img">
                                            <div class="safety-icon-tooltip">Dishwasher safe | An toàn cho máy rửa chén</div>
                                        </div>
                                    ` : ''}
                                    ${p.usage?.isMicrowaveSafe !== false ? `
                                        <div class="safety-icon-tooltip-wrap">
                                            <img src="../Asset/icons/microwavesafe.webp" alt="Microwave safe" class="safety-icon-img">
                                            <div class="safety-icon-tooltip">Microwave safe | An toàn cho lò vi sóng</div>
                                        </div>
                                    ` : ''}
                                    ${p.usage?.isFoodSafe !== false ? `
                                        <div class="safety-icon-tooltip-wrap">
                                            <img src="../Asset/icons/foodsafe.webp" alt="Food safe" class="safety-icon-img">
                                            <div class="safety-icon-tooltip">Food safe | An toàn thực phẩm</div>
                                        </div>
                                    ` : ''}
                                </div>
                            ` : ''}
                        </div>

                        <div class="product-description" id="product-description-container">
                            <h4>Mô tả sản phẩm</h4>
                            <div class="product-description-wrapper" id="desc-wrapper">
                                <div class="product-description-content" id="desc-content">${p.description ? p.description : 'Hiện tại chưa có thông tin.'}</div>
                                <div class="desc-fade-overlay" id="desc-fade-overlay"></div>
                            </div>
                            <div class="desc-toggle-wrapper" id="desc-toggle-wrapper" style="display: none;">
                                <button type="button" class="btn-toggle-desc" id="btn-toggle-desc" onclick="window.toggleProductDescription()">
                                    <span id="desc-toggle-text">Xem thêm mô tả</span>
                                    <svg id="desc-toggle-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
                
            </div>`;

            // Tối ưu SEO: Cập nhật Title và các thẻ Meta (Description, Open Graph)
            const seoTitle = p.seoTitle || `${p.name} | ${p.category} | Tiệm Nhà Gốm`;
            document.title = seoTitle;

            const seoDesc = p.seoDescription || (p.description
                ? p.description.substring(0, 160).replace(/\s+/g, ' ').trim()
                : `Sản phẩm ${p.name} thủ công tinh xảo từ Tiệm Nhà Gốm. Khám phá ngay bộ sưu tập gốm sứ ${p.category} độc đáo.`);

            updateSEO(seoTitle, seoDesc, p.imageUrl);

            // Tối ưu SEO: Dữ liệu có cấu trúc Schema.org (JSON-LD)
            const productUrl = window.location.href;
            const productSchema = {
                "@context": "https://schema.org/",
                "@type": "Product",
                "name": p.name,
                "image": allImages,
                "description": seoDesc,
                "url": productUrl, // Thêm URL sản phẩm vào schema
                "sku": productId,
                "brand": {
                    "@type": "Brand",
                    "name": "Tiệm Nhà Gốm"
                },
                "offers": {
                    "@type": "Offer",
                    "url": productUrl,
                    "priceCurrency": "VND",
                    "price": currentPrice,
                    "availability": p.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
                    "itemCondition": "https://schema.org/NewCondition",
                    "hasMerchantReturnPolicy": {
                        "@type": "MerchantReturnPolicy",
                        "applicableCountry": "VN",
                        "returnPolicyCategory": "https://schema.org/MerchantReturnFiniteReturnWindow",
                        "merchantReturnDays": 2,
                        "returnMethod": "https://schema.org/ReturnByMail",
                        "returnFees": "https://schema.org/FreeReturn",
                        "customerRemorseReturnFees": "https://schema.org/ReturnFeesCustomerResponsibility"
                    },
                    "shippingDetails": {
                        "@type": "OfferShippingDetails",
                        "shippingRate": {
                            "@type": "MonetaryAmount",
                            "value": "30000",
                            "currency": "VND"
                        },
                        "shippingDestination": {
                            "@type": "DefinedRegion",
                            "addressCountry": "VN"
                        },
                        "deliveryTime": {
                            "@type": "ShippingDeliveryTime",
                            "handlingTime": {
                                "@type": "QuantitativeValue",
                                "minValue": 0,
                                "maxValue": 1,
                                "unitCode": "d"
                            },
                            "transitTime": {
                                "@type": "QuantitativeValue",
                                "minValue": 1,
                                "maxValue": 3,
                                "unitCode": "d"
                            }
                        }
                    }
                }
            };
            if (Number(p.reviewCount || 0) > 0 && Number(p.rating || 0) > 0) {
                productSchema.aggregateRating = {
                    "@type": "AggregateRating",
                    "ratingValue": Number(p.rating).toFixed(1),
                    "bestRating": "5",
                    "worstRating": "1",
                    "reviewCount": String(Number(p.reviewCount))
                };
            }

            // Tối ưu SEO: Breadcrumb Schema
            const baseUrl = window.location.origin;
            const breadcrumbSchema = {
                "@context": "https://schema.org/",
                "@type": "BreadcrumbList",
                "itemListElement": [
                    {
                        "@type": "ListItem",
                        "position": 1,
                        "name": "Trang chủ",
                        "item": baseUrl + "/"
                    },
                    {
                        "@type": "ListItem",
                        "position": 2,
                        "name": p.category,
                        "item": `${baseUrl}/products/?category=${toCategorySlug(p.category)}`
                    },
                    {
                        "@type": "ListItem",
                        "position": 3,
                        "name": p.name,
                        "item": window.location.href
                    }
                ]
            };

            // Hiển thị Breadcrumbs trên giao diện
            const breadcrumbContainer = document.getElementById('breadcrumb-container');
            if (breadcrumbContainer) {
                breadcrumbContainer.innerHTML = `
                    <a href="${baseUrl}/">Trang chủ</a>
                    <span class="separator">&rsaquo;</span>
                    <a href="${baseUrl}/products/">Sản phẩm</a>
                    <span class="separator">&rsaquo;</span>
                    <a href="${baseUrl}/products/?category=${toCategorySlug(p.category)}">${escapeHTML(p.category)}</a>
                    <span class="separator">&rsaquo;</span>
                    <span class="current">${escapeHTML(p.name)}</span>
                `;
            }

            let scriptTag = document.getElementById('product-schema');
            if (!scriptTag) {
                scriptTag = document.createElement('script');
                scriptTag.id = 'product-schema';
                scriptTag.type = 'application/ld+json';
                document.head.appendChild(scriptTag);
            }
            scriptTag.textContent = JSON.stringify([productSchema, breadcrumbSchema]);

            // Gán sự kiện cho nút thêm vào giỏ hàng
            document.getElementById('btn-add-to-cart').onclick = async () => {
                if (!auth.currentUser) {
                    showToast("Bạn cần đăng nhập để thực hiện chức năng này", "error");
                    setTimeout(() => {
                        window.location.href = '../login/';
                    }, 1000);
                    return;
                }

                const qty = parseInt(document.getElementById('product-quantity').value);

                let variantImage = p.imageUrl;
                let variantPriceValue = null;
                let variantSaleValue = null;
                let variantSalePriceValue = null;
                if (selectedComboVariant && p.comboVariants) {
                    const cv = p.comboVariants.find(v => (v.name || v) === selectedComboVariant);
                    if (cv && cv.imageUrl) variantImage = cv.imageUrl;
                    if (cv && cv.price && Number(cv.price) > 0) variantPriceValue = Number(cv.price);
                    if (cv && cv.sale !== undefined && cv.sale !== null && cv.sale !== '') variantSaleValue = Number(cv.sale);
                    if (cv && cv.salePrice && Number(cv.salePrice) > 0) variantSalePriceValue = Number(cv.salePrice);
                }
                if (selectedColor && p.colorVariants) {
                    const c = p.colorVariants.find(v => v.name === selectedColor);
                    if (c && c.imageUrl) variantImage = c.imageUrl;
                    if (c && c.price && Number(c.price) > 0) variantPriceValue = Number(c.price);
                    if (c && c.sale !== undefined && c.sale !== null && c.sale !== '') variantSaleValue = Number(c.sale);
                    if (c && c.salePrice && Number(c.salePrice) > 0) variantSalePriceValue = Number(c.salePrice);
                }
                if (selectedPattern && p.patternVariants) {
                    const pattern = p.patternVariants.find(v => v.name === selectedPattern);
                    if (pattern && pattern.imageUrl) variantImage = pattern.imageUrl;
                    if (pattern && pattern.price && Number(pattern.price) > 0) variantPriceValue = Number(pattern.price);
                    if (pattern && pattern.sale !== undefined && pattern.sale !== null && pattern.sale !== '') variantSaleValue = Number(pattern.sale);
                    if (pattern && pattern.salePrice && Number(pattern.salePrice) > 0) variantSalePriceValue = Number(pattern.salePrice);
                }

                let mockProduct = { ...p };
                const basePrice = (variantPriceValue !== null && variantPriceValue > 0) ? variantPriceValue : p.price;
                let effSale = 0;
                if (variantSalePriceValue !== null && variantSalePriceValue > 0 && basePrice > 0) {
                    effSale = Math.round((1 - variantSalePriceValue / basePrice) * 100);
                } else if (variantSaleValue !== null) {
                    effSale = Math.max(0, Math.min(100, variantSaleValue));
                } else {
                    effSale = p.sale || (p.salePrice ? Math.round((1 - p.salePrice / p.price) * 100) : 0);
                }
                mockProduct.price = basePrice;
                mockProduct.sale = effSale;
                if (variantSalePriceValue !== null && variantSalePriceValue > 0) {
                    mockProduct.salePrice = variantSalePriceValue;
                } else if (effSale > 0) {
                    if (p.salePrice && Number(p.salePrice) > 0 && variantPriceValue === null && variantSaleValue === null) {
                        mockProduct.salePrice = Number(p.salePrice);
                    } else {
                        mockProduct.salePrice = Math.round(basePrice * (1 - effSale / 100));
                    }
                } else {
                    mockProduct.salePrice = null;
                }

                const currentVariantPrice = getProductCurrentPrice(mockProduct, fsSettings);

                await addToCart({
                    id: productId,
                    name: p.name,
                    price: currentVariantPrice,
                    image: variantImage,
                    quantity: qty,
                    color: selectedColor || null,
                    pattern: selectedPattern || null,
                    comboVariant: selectedComboVariant || null,
                    variant: [selectedComboVariant, selectedColor, selectedPattern].filter(Boolean).join(' / ') || null,
                    category: p.category
                });
            };

            // Nút Mua ngay
            document.getElementById('btn-buy-now').onclick = async (e) => {
                const btn = e.currentTarget;

                if (!auth.currentUser) {
                    showToast("Bạn cần đăng nhập để thực hiện chức năng này", "error");
                    setTimeout(() => {
                        window.location.href = '../login/';
                    }, 1000);
                    return;
                }

                const qty = parseInt(document.getElementById('product-quantity').value);

                let variantImage = p.imageUrl;
                let variantPriceValue = null;
                let variantSaleValue = null;
                let variantSalePriceValue = null;
                if (selectedComboVariant && p.comboVariants) {
                    const cv = p.comboVariants.find(v => (v.name || v) === selectedComboVariant);
                    if (cv && cv.imageUrl) variantImage = cv.imageUrl;
                    if (cv && cv.price && Number(cv.price) > 0) variantPriceValue = Number(cv.price);
                    if (cv && cv.sale !== undefined && cv.sale !== null && cv.sale !== '') variantSaleValue = Number(cv.sale);
                    if (cv && cv.salePrice && Number(cv.salePrice) > 0) variantSalePriceValue = Number(cv.salePrice);
                }
                if (selectedColor && p.colorVariants) {
                    const c = p.colorVariants.find(v => v.name === selectedColor);
                    if (c && c.imageUrl) variantImage = c.imageUrl;
                    if (c && c.price && Number(c.price) > 0) variantPriceValue = Number(c.price);
                    if (c && c.sale !== undefined && c.sale !== null && c.sale !== '') variantSaleValue = Number(c.sale);
                    if (c && c.salePrice && Number(c.salePrice) > 0) variantSalePriceValue = Number(c.salePrice);
                }
                if (selectedPattern && p.patternVariants) {
                    const pattern = p.patternVariants.find(v => v.name === selectedPattern);
                    if (pattern && pattern.imageUrl) variantImage = pattern.imageUrl;
                    if (pattern && pattern.price && Number(pattern.price) > 0) variantPriceValue = Number(pattern.price);
                    if (pattern && pattern.sale !== undefined && pattern.sale !== null && pattern.sale !== '') variantSaleValue = Number(pattern.sale);
                    if (pattern && pattern.salePrice && Number(pattern.salePrice) > 0) variantSalePriceValue = Number(pattern.salePrice);
                }

                let mockProduct = { ...p };
                const basePrice = (variantPriceValue !== null && variantPriceValue > 0) ? variantPriceValue : p.price;
                let effSale = 0;
                if (variantSaleValue !== null) {
                    effSale = Math.max(0, Math.min(100, variantSaleValue));
                } else {
                    effSale = p.sale || (p.salePrice ? Math.round((1 - p.salePrice / p.price) * 100) : 0);
                }
                mockProduct.price = basePrice;
                mockProduct.sale = effSale;
                if (variantSalePriceValue !== null && variantSalePriceValue > 0) {
                    mockProduct.salePrice = variantSalePriceValue;
                } else if (effSale > 0) {
                    if (p.salePrice && Number(p.salePrice) > 0 && variantPriceValue === null && variantSaleValue === null) {
                        mockProduct.salePrice = Number(p.salePrice);
                    } else {
                        mockProduct.salePrice = Math.round(basePrice * (1 - effSale / 100));
                    }
                } else {
                    mockProduct.salePrice = null;
                }

                const currentVariantPrice = getProductCurrentPrice(mockProduct, fsSettings);

                // Hiển thị trạng thái loading
                btn.disabled = true;
                btn.innerHTML = '<span class="spinner-small"></span> Đang xử lý...';

                await addToCart({ // Thêm vào giỏ hàng trước khi chuyển trang
                    id: productId,
                    name: p.name,
                    price: currentVariantPrice,
                    image: variantImage,
                    quantity: qty,
                    color: selectedColor || null,
                    pattern: selectedPattern || null,
                    comboVariant: selectedComboVariant || null,
                    variant: [selectedComboVariant, selectedColor, selectedPattern].filter(Boolean).join(' / ') || null,
                    category: p.category
                });
                window.location.href = '../cart/'; // Chuyển hướng thẳng tới giỏ hàng
            };

            fetchRelatedProducts(productId, p.category); // Gọi hàm lấy sản phẩm liên quan
            fetchRecentlyViewed(productId); // Gọi hàm lấy sản phẩm đã xem gần đây
            trackProductView(p); // Lưu vết AI học thói quen người dùng
            renderDecorMatchRecommendations(p, 'ai-decor-match-container'); // AI Gợi ý phối không gian
            renderVariantSelectors(p); // Render bộ chọn biến thể

            // Tự động chọn biến thể từ URL
            if (urlColor && p.colorVariants) {
                const colorV = p.colorVariants.find(v => v.name === urlColor);
                if (colorV) window.selectColor(colorV.name, colorV.imageUrl);
            }
            if (urlPattern && p.patternVariants) {
                const patternV = p.patternVariants.find(v => v.name === urlPattern);
                if (patternV) window.selectPattern(patternV.name, patternV.imageUrl);
            }
            if (urlCombo && p.comboVariants) {
                const comboIdx = p.comboVariants.findIndex(v => v.name === urlCombo);
                if (comboIdx !== -1) window.selectComboVariant(comboIdx);
            }

            // Gọi updateDisplayPrice để hiển thị đúng giá của biến thể mặc định (nếu có)
            if (window.updateDisplayPrice) window.updateDisplayPrice();

            // Khởi tạo tính năng Xem thêm / Thu gọn mô tả sản phẩm
            initProductDescriptionToggle();
        } else {
            container.innerHTML = "<p>Sản phẩm không tồn tại.</p>";
        }
    } catch (error) {
        console.error("Lỗi:", error);
        container.innerHTML = "<p>Đã xảy ra lỗi khi tải dữ liệu.</p>";
    }
}

// Hàm lấy sản phẩm liên quan
async function fetchRelatedProducts(currentProductId, currentCategory) {
    const relatedSection = document.getElementById('related-products-section');
    const relatedGrid = document.getElementById('related-product-grid');
    try {
        const q = query(
            collection(db, "products"),
            where("category", "==", currentCategory),
            limit(11) // Lấy dư 1 để phòng trường hợp trùng sản phẩm hiện tại
        );
        const querySnapshot = await getDocs(q);

        let htmlContent = '';
        let count = 0;
        querySnapshot.forEach((doc) => {
            if (doc.data().isHidden || doc.data().isOnlyEvent) return;
            if (doc.id !== currentProductId && count < 10) { // Hiển thị tối đa 10 sản phẩm (2 hàng x 5 cột)
                // Truyền '/product/index.html' làm linkBase tuyệt đối
                htmlContent += renderProductCardWithVariants(doc.data(), doc.id, [], '/product/index.html');
                count++;
            }
        });

        if (htmlContent) {
            relatedGrid.innerHTML = htmlContent;
            relatedSection.style.display = 'block';
            if (window.updateMembershipPrices) window.updateMembershipPrices();
        }
    } catch (error) {
        console.error("Lỗi lấy sản phẩm liên quan:", error);
    }
}

// Hàm lấy sản phẩm vừa xem từ LocalStorage
async function fetchRecentlyViewed(currentProductId) {
    const viewedSection = document.getElementById('recently-viewed-section');
    const viewedGrid = document.getElementById('recently-viewed-grid');
    const history = JSON.parse(localStorage.getItem('viewed_products')) || [];

    // Lọc bỏ sản phẩm đang xem hiện tại và lấy tối đa 4 sản phẩm
    const historyToShow = history
        .map(item => typeof item === 'string' ? item : item.id) // Trích xuất ID từ object
        .filter(id => id !== currentProductId)
        .slice(0, 10); // Lấy tối đa 10 sản phẩm để chia đều 2 hàng x 5 cột

    if (historyToShow.length === 0) return;

    try {
        let htmlContent = '';
        for (const id of historyToShow) {
            const pSnap = await getDoc(doc(db, "products", id));
            if (pSnap.exists() && !pSnap.data().isHidden && !pSnap.data().isOnlyEvent) {
                // Dùng renderProductCardWithVariants từ utils, linkBase là '/product/index.html'
                htmlContent += renderProductCardWithVariants(pSnap.data(), id, [], '/product/index.html');
            }
        }

        if (htmlContent) {
            viewedGrid.innerHTML = htmlContent;
            viewedSection.style.display = 'block';
            if (window.updateMembershipPrices) window.updateMembershipPrices();
        }
    } catch (error) {
        console.error("Lỗi lấy lịch sử xem:", error);
    }
}

// Hàm render bộ chọn màu sắc và họa tiết
function renderVariantSelectors(product) {
    const container = document.getElementById('variant-selectors');
    if (!container) return;

    let html = '';

    // Render Color Selectors
    if (product.colorVariants && product.colorVariants.length > 0) {
        html += `
            <div class="variant-selection">
                <div class="variant-title">Màu sắc: <span id="selected-color-display" style="font-weight: 500; color: var(--text-black);">${selectedColor || product.colorVariants[0].name}</span></div>
                <div class="variant-options">
                    ${product.colorVariants.map(variant => {
            const colorHex = variant.hex || (typeof getColorHex === 'function' ? getColorHex(variant.name, '#CCCCCC') : (COLOR_MAP[variant.name] || '#CCCCCC'));
            const isLightColor = ["#FFFFFF", "#FFFDD0", "#F5F5DC", "#FAFAFA", "#F8FAFC"].includes(colorHex.toUpperCase()) || colorHex.toLowerCase() === '#ffffff';
            const isOut = variant.isOutOfStock || (variant.stock !== undefined && variant.stock !== null && variant.stock <= 0);
            return `
                            <div class="color-chip ${variant.name === selectedColor ? 'active' : ''} ${isOut ? 'disabled-variant' : ''}"
                                 style="background: ${colorHex}; ${isLightColor ? 'border-color: #ccc;' : ''} position: relative; display: inline-flex; align-items: center; justify-content: center;"
                                 data-color-name="${variant.name}"
                                 data-color-hex="${colorHex}"
                                 data-variant-image="${variant.imageUrl || ''}"
                                 data-stock="${variant.stock || 0}"
                                 onclick="window.selectColor('${variant.name}', '${variant.imageUrl || ''}')"
                                 title="${variant.name}${isOut ? ' (Hết hàng)' : ''}">
                                ${isOut ? '<span style="font-size:0.6rem; background:rgba(220,38,38,0.85); color:#fff; padding:1px 3px; border-radius:3px; position:absolute; z-index:3;">Hết</span>' : ''}
                            </div>
                        `;
        }).join('')}
                </div>
            </div>
        `;
    }

    // Render Pattern Selectors
    const patternsToUse = (product.patternVariants && product.patternVariants.length > 0) ? product.patternVariants : (product.patterns || []);
    if (patternsToUse.length > 0) {
        html += `
            <div class="variant-selection">
                <div class="variant-title">Họa tiết: <span id="selected-pattern-display" style="font-weight: 500; color: var(--text-black);">${selectedPattern || (typeof patternsToUse[0] === 'string' ? patternsToUse[0] : patternsToUse[0].name)}</span></div>
                <div class="variant-options">
                    ${patternsToUse.map(item => {
            const isString = typeof item === 'string';
            const name = isString ? item : item.name;
            const imageUrl = isString ? '' : (item.imageUrl || '');
            const stock = isString ? 0 : (item.stock || 0);
            const isOut = isString ? false : (item.isOutOfStock || (item.stock !== undefined && item.stock <= 0));
            return `
                            <div class="variant-chip pattern-chip ${name === selectedPattern ? 'active' : ''} ${isOut ? 'disabled-variant' : ''}"
                                 data-stock="${stock}"
                                 onclick="window.selectPattern('${name}', '${imageUrl}')"
                                 title="${name}${isOut ? ' (Hết hàng)' : ''}">
                                ${name}${isOut ? ' <small style="color:#ef4444; font-weight:bold;">(Hết)</small>' : ''}
                            </div>
                        `;
        }).join('')}
                </div>
            </div>
        `;
    }

    // Render Combo Variants Selectors
    if (product.isCombo && product.comboVariants && product.comboVariants.length > 1) {
        html += `
            <div class="variant-selection">
                <div class="variant-title">Phân loại Combo: <span id="selected-combo-variant-display" style="font-weight: 500; color: var(--text-black);">${selectedComboVariant || product.comboVariants[0].name || 'Phân loại 1'}</span></div>
                <div class="variant-options" style="display: flex; flex-wrap: wrap; gap: 8px;">
                    ${product.comboVariants.map((v, i) => {
            const name = v.name || `Phân loại ${i + 1}`;
            const isActive = name === selectedComboVariant;
            const isOut = v.isOutOfStock || (v.stock !== undefined && v.stock !== null && v.stock <= 0);
            return `
                            <div class="variant-chip combo-variant-chip ${isActive ? 'active' : ''} ${isOut ? 'disabled-variant' : ''}"
                                 style="display: flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 20px; font-size: 0.85rem;"
                                 onclick="window.selectComboVariant(${i})"
                                 title="${name}${isOut ? ' (Hết hàng)' : ''}">
                                ${v.imageUrl ? `<img src="${v.imageUrl}" style="width: 20px; height: 20px; border-radius: 50%; object-fit: cover;">` : ''}
                                ${name}${isOut ? ' <small style="color:#ef4444; font-weight:bold;">(Hết)</small>' : ''}
                            </div>
                        `;
        }).join('')}
                </div>
            </div>
        `;
    }

    container.innerHTML = html;
}

// Hàm chọn Combo Variant
window.selectComboVariant = (idx) => {
    if (!currentProductData || !currentProductData.comboVariants || !currentProductData.comboVariants[idx]) return;
    const variant = currentProductData.comboVariants[idx];
    selectedComboVariant = variant.name || `Phân loại ${idx + 1}`;

    const displayEl = document.getElementById('selected-combo-variant-display');
    if (displayEl) displayEl.innerText = selectedComboVariant;

    // Cập nhật lượt đã bán hiển thị theo biến thể combo
    const soldSpan = document.getElementById('product-sold-display');
    if (soldSpan) {
        const vSold = variant.sold !== undefined ? variant.sold : (currentProductData.sold || 0);
        soldSpan.innerText = `Đã bán ${vSold} (${selectedComboVariant})`;
    }

    document.querySelectorAll('.combo-variant-chip').forEach((chip, i) => {
        chip.classList.toggle('active', i === idx);
    });

    if (window.updateDisplayPrice) {
        window.updateDisplayPrice();
    } else if (variant.price && Number(variant.price) > 0) {
        const priceEl = document.querySelector('.main-price');
        if (priceEl) priceEl.innerText = `${new Intl.NumberFormat('vi-VN').format(variant.price)} VND`;
    } else if (currentProductData) {
        const baseP = currentProductData.salePrice || currentProductData.price;
        const priceEl = document.querySelector('.main-price');
        if (priceEl) priceEl.innerText = `${new Intl.NumberFormat('vi-VN').format(baseP)} VND`;
    }

    const itemsContainer = document.getElementById('combo-items-display');
    if (itemsContainer) {
        itemsContainer.innerHTML = window.renderComboItemsHTML(variant.items);
    }

    const isOut = variant.isOutOfStock || (variant.stock !== undefined && variant.stock !== null && variant.stock <= 0);
    const stock = variant.stock !== undefined && variant.stock !== null ? variant.stock : (currentProductData.stock || 0);

    const stockSpan = document.querySelector('.stock-info span');
    const stockDiv = document.querySelector('.stock-info');
    const qtyInput = document.getElementById('product-quantity');
    const addToCartBtn = document.getElementById('btn-add-to-cart');
    const buyNowBtn = document.getElementById('btn-buy-now');
    const qtyPlusBtn = document.getElementById('qty-plus-btn');

    if (stockSpan) stockSpan.innerText = isOut ? 'Rất tiếc, phân loại combo này đã hết hàng' : `Trong kho: ${stock} sản phẩm (${selectedComboVariant})`;
    if (stockDiv) stockDiv.classList.toggle('out', isOut);

    updateOutOfStockBadge(isOut);

    const isDisabled = isOut;
    if (qtyInput) {
        qtyInput.value = 1;
        qtyInput.max = stock;
        qtyInput.disabled = isDisabled;
    }
    if (addToCartBtn) {
        addToCartBtn.disabled = isDisabled;
        addToCartBtn.innerText = isDisabled ? 'Hết hàng' : 'Giỏ hàng';
    }
    if (buyNowBtn) {
        buyNowBtn.disabled = isDisabled;
        buyNowBtn.innerText = isDisabled ? 'Hết hàng' : 'Mua ngay';
    }
    if (qtyPlusBtn) qtyPlusBtn.disabled = isDisabled;

    if (variant.imageUrl) {
        const index = allImages.indexOf(variant.imageUrl);
        if (index !== -1) {
            window.changeMainImage(variant.imageUrl, index, true);
        } else {
            const mainImg = document.getElementById('main-product-img');
            if (mainImg) mainImg.src = variant.imageUrl;
        }
    }
};

// Hàm chọn màu sắc
window.selectColor = (colorName, imageUrl) => {
    selectedColor = colorName;
    document.getElementById('selected-color-display').innerText = colorName;

    document.querySelectorAll('.color-chip').forEach(chip => {
        chip.classList.toggle('active', chip.dataset.colorName === colorName);
    });

    // Cập nhật thông tin kho hàng dựa trên biến thể được chọn
    const variant = currentProductData.colorVariants ? currentProductData.colorVariants.find(v => v.name === colorName) : null;
    const isOut = variant ? (variant.isOutOfStock || (variant.stock !== undefined && variant.stock !== null && variant.stock <= 0)) : (currentProductData.stock || 0) <= 0;
    const stock = variant ? (variant.stock !== undefined && variant.stock !== null ? variant.stock : 0) : (currentProductData.stock || 0);

    // Cập nhật lượt đã bán hiển thị theo biến thể màu
    const soldSpan = document.getElementById('product-sold-display');
    if (soldSpan) {
        const vSold = variant && variant.sold !== undefined ? variant.sold : (currentProductData.sold || 0);
        soldSpan.innerText = `Đã bán ${vSold} (màu ${colorName})`;
    }

    const stockSpan = document.querySelector('.stock-info span');
    const stockDiv = document.querySelector('.stock-info');
    const qtyInput = document.getElementById('product-quantity');
    const addToCartBtn = document.getElementById('btn-add-to-cart');
    const buyNowBtn = document.getElementById('btn-buy-now');
    const qtyPlusBtn = document.getElementById('qty-plus-btn');

    if (stockSpan) stockSpan.innerText = isOut ? 'Rất tiếc, màu này đã hết hàng' : `Trong kho: ${stock} sản phẩm (màu ${colorName})`;
    if (stockDiv) stockDiv.classList.toggle('out', isOut);

    updateOutOfStockBadge(isOut);

    const isDisabled = isOut;
    if (qtyInput) {
        qtyInput.value = 1;
        qtyInput.max = stock;
        qtyInput.disabled = isDisabled;
    }
    if (addToCartBtn) {
        addToCartBtn.disabled = isDisabled;
        addToCartBtn.innerText = isDisabled ? 'Hết hàng' : 'Giỏ hàng';
    }
    if (buyNowBtn) {
        buyNowBtn.disabled = isDisabled;
        buyNowBtn.innerText = isDisabled ? 'Hết hàng' : 'Mua ngay';
    }
    if (qtyPlusBtn) qtyPlusBtn.disabled = isDisabled;

    // Đổi ảnh chính nếu biến thể có ảnh đi kèm
    if (imageUrl) {
        const index = allImages.indexOf(imageUrl);
        if (index !== -1) {
            window.changeMainImage(imageUrl, index, true);
        } else {
            const mainImg = document.getElementById('main-product-img');
            if (mainImg) mainImg.src = imageUrl;
        }
    }

    if (window.updateDisplayPrice) window.updateDisplayPrice();
};

// Hàm chọn họa tiết
window.selectPattern = (patternName, imageUrl) => {
    selectedPattern = patternName;
    document.getElementById('selected-pattern-display').innerText = patternName;
    document.querySelectorAll('.pattern-chip').forEach(chip => {
        chip.classList.toggle('active', chip.innerText.trim().startsWith(patternName));
    });

    // Cập nhật thông tin kho hàng dựa trên biến thể được chọn
    let stock = currentProductData.stock || 0;
    let isOut = stock <= 0;
    let variant = null;
    if (currentProductData.patternVariants) {
        variant = currentProductData.patternVariants.find(v => v.name === patternName);
        if (variant) {
            stock = variant.stock !== undefined && variant.stock !== null ? variant.stock : 0;
            isOut = variant.isOutOfStock || stock <= 0;
        }
    }

    // Cập nhật lượt đã bán hiển thị theo biến thể họa tiết
    const soldSpan = document.getElementById('product-sold-display');
    if (soldSpan) {
        const vSold = variant && variant.sold !== undefined ? variant.sold : (currentProductData.sold || 0);
        soldSpan.innerText = `Đã bán ${vSold} (họa tiết ${patternName})`;
    }

    const stockSpan = document.querySelector('.stock-info span');
    const stockDiv = document.querySelector('.stock-info');
    const qtyInput = document.getElementById('product-quantity');
    const addToCartBtn = document.getElementById('btn-add-to-cart');
    const buyNowBtn = document.getElementById('btn-buy-now');
    const qtyPlusBtn = document.getElementById('qty-plus-btn');

    if (stockSpan) stockSpan.innerText = isOut ? 'Rất tiếc, họa tiết này đã hết hàng' : `Trong kho: ${stock} sản phẩm (họa tiết ${patternName})`;
    if (stockDiv) stockDiv.classList.toggle('out', isOut);

    updateOutOfStockBadge(isOut);

    const isDisabled = isOut;
    if (qtyInput) {
        qtyInput.value = 1;
        qtyInput.max = stock;
        qtyInput.disabled = isDisabled;
    }
    if (addToCartBtn) {
        addToCartBtn.disabled = isDisabled;
        addToCartBtn.innerText = isDisabled ? 'Hết hàng' : 'Giỏ hàng';
    }
    if (buyNowBtn) {
        buyNowBtn.disabled = isDisabled;
        buyNowBtn.innerText = isDisabled ? 'Hết hàng' : 'Mua ngay';
    }
    if (qtyPlusBtn) qtyPlusBtn.disabled = isDisabled;

    // Đổi ảnh chính nếu biến thể có ảnh đi kèm
    if (imageUrl) {
        const index = allImages.indexOf(imageUrl);
        if (index !== -1) {
            window.changeMainImage(imageUrl, index, true);
        } else {
            const mainImg = document.getElementById('main-product-img');
            if (mainImg) mainImg.src = imageUrl;
        }
    }

    if (window.updateDisplayPrice) window.updateDisplayPrice();
};

window.updateDisplayPrice = () => {
    if (!currentProductData) return;
    let variantPriceValue = null;
    let variantSaleValue = null;
    let variantSalePriceValue = null;

    if (selectedComboVariant && currentProductData.comboVariants) {
        const cv = currentProductData.comboVariants.find(v => (v.name || v) === selectedComboVariant);
        if (cv) {
            if (cv.price && Number(cv.price) > 0) variantPriceValue = Number(cv.price);
            if (cv.sale !== undefined && cv.sale !== null && cv.sale !== '') variantSaleValue = Number(cv.sale);
            if (cv.salePrice && Number(cv.salePrice) > 0) variantSalePriceValue = Number(cv.salePrice);
        }
    }
    if (selectedColor && currentProductData.colorVariants) {
        const c = currentProductData.colorVariants.find(v => v.name === selectedColor);
        if (c) {
            if (c.price && Number(c.price) > 0) variantPriceValue = Number(c.price);
            if (c.sale !== undefined && c.sale !== null && c.sale !== '') variantSaleValue = Number(c.sale);
            if (c.salePrice && Number(c.salePrice) > 0) variantSalePriceValue = Number(c.salePrice);
        }
    }
    if (selectedPattern && currentProductData.patternVariants) {
        const pattern = currentProductData.patternVariants.find(v => v.name === selectedPattern);
        if (pattern) {
            if (pattern.price && Number(pattern.price) > 0) variantPriceValue = Number(pattern.price);
            if (pattern.sale !== undefined && pattern.sale !== null && pattern.sale !== '') variantSaleValue = Number(pattern.sale);
            if (pattern.salePrice && Number(pattern.salePrice) > 0) variantSalePriceValue = Number(pattern.salePrice);
        }
    }

    let mockProduct = { ...currentProductData };
    const basePrice = (variantPriceValue !== null && variantPriceValue > 0) ? variantPriceValue : currentProductData.price;

    // Nếu biến thể có giảm % riêng (kể cả 0%): dùng mức giảm riêng đó
    // Nếu không nhập giảm % riêng: lấy mức giảm chính của sản phẩm
    let effSale = 0;
    if (variantSaleValue !== null) {
        effSale = Math.max(0, Math.min(100, variantSaleValue));
    } else {
        effSale = currentProductData.sale || (currentProductData.salePrice ? Math.round((1 - currentProductData.salePrice / currentProductData.price) * 100) : 0);
    }

    mockProduct.price = basePrice;
    mockProduct.sale = effSale;
    if (variantSalePriceValue !== null && variantSalePriceValue > 0) {
        mockProduct.salePrice = variantSalePriceValue;
    } else if (effSale > 0) {
        if (currentProductData.salePrice && Number(currentProductData.salePrice) > 0 && variantPriceValue === null && variantSaleValue === null) {
            mockProduct.salePrice = Number(currentProductData.salePrice);
        } else {
            mockProduct.salePrice = Math.round(basePrice * (1 - effSale / 100));
        }
    } else {
        mockProduct.salePrice = null;
    }
    const currentPrice = getProductCurrentPrice(mockProduct);

    const priceSpan = document.querySelector('.main-price');
    if (priceSpan) priceSpan.innerText = new Intl.NumberFormat('vi-VN').format(currentPrice) + ' VND';

    const oldPriceSpan = document.querySelector('.old-price');
    const saleLabel = document.querySelector('.sale-label');

    if (mockProduct.sale > 0) {
        if (oldPriceSpan) {
            oldPriceSpan.style.display = 'inline';
            oldPriceSpan.innerText = new Intl.NumberFormat('vi-VN').format(mockProduct.price) + ' VND';
        }
        if (saleLabel) {
            saleLabel.style.display = 'inline';
            saleLabel.innerText = '-' + mockProduct.sale + '%';
        }
    } else {
        if (oldPriceSpan) oldPriceSpan.style.display = 'none';
        if (saleLabel) saleLabel.style.display = 'none';
    }

    const dynamicPriceDivs = document.querySelectorAll('.dynamic-membership-price');
    dynamicPriceDivs.forEach(div => {
        div.dataset.price = currentPrice;
        div.setAttribute('data-price', currentPrice);
    });
    if (window.updateMembershipPrices) window.updateMembershipPrices();
};

// Hàm chia sẻ sản phẩm sử dụng Web Share API hoặc Fallback Copy Link
window.shareProduct = async () => {
    const urlParams = new URLSearchParams(window.location.search);
    const pid = urlParams.get('id');
    const shareUrl = pid ? `https://tiemnhagom.vn/share?type=product&id=${pid}` : window.location.href;

    const shareData = {
        title: document.title,
        text: 'Mời bạn xem sản phẩm gốm sứ thủ công tinh xảo tại Tiệm Nhà Gốm!',
        url: shareUrl
    };
    try {
        if (navigator.share) {
            await navigator.share(shareData);
        } else {
            await navigator.clipboard.writeText(shareUrl);
            showToast("Đã sao chép liên kết chia sẻ!");
        }
    } catch (err) {
        if (err.name !== 'AbortError') showToast("Lỗi chia sẻ: " + err.message, "error");
    }
};

window.zoomReviewImg = (url) => {
    let modal = document.getElementById('img-zoom-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'img-zoom-modal';
        modal.className = 'modal';
        document.body.appendChild(modal);
    }
    modal.innerHTML = `
        <div class="modal-content" style="background: none; box-shadow: none; text-align: center;">
            <span class="modal-close" style="color: #fff;" onclick="this.closest('.modal').classList.remove('active')">&times;</span>
            <img src="${url}" class="review-modal-img">
        </div>
    `;
    modal.classList.add('active');
    modal.onclick = (e) => { if (e.target === modal) modal.classList.remove('active'); };
};

// Hàm xem ảnh toàn màn hình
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

// Modal Đăng ký nhận tin khi có hàng lại (Back in Stock Alert)
window.openRestockModal = () => {
    if (!currentProductData) return;
    let modal = document.getElementById('restock-alert-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'restock-alert-modal';
        modal.className = 'modal';
        document.body.appendChild(modal);
    }

    const urlParams = new URLSearchParams(window.location.search);
    const pid = urlParams.get('id');
    const selectedVariantName = [selectedComboVariant, selectedColor, selectedPattern].filter(Boolean).join(' / ') || 'Tiêu chuẩn';

    modal.innerHTML = `
        <div class="modal-content" style="max-width: 440px; border-radius: 12px; padding: 25px; text-align: left; background: #fff;">
            <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 12px;">
                <div>
                    <h4 style="margin: 0 0 4px; font-size: 1.15rem; color: #2c3e50; font-family: var(--font-serif);">Nhận thông báo khi có hàng</h4>
                    <p style="margin: 0; font-size: 0.85rem; color: #64748b;">Tiệm sẽ nhắn bạn ngay khi sản phẩm này về đợt mới nhé!</p>
                </div>
                <span class="modal-close" style="cursor: pointer; font-size: 1.5rem; line-height: 1; color: #94a3b8;" onclick="this.closest('.modal').classList.remove('active')">&times;</span>
            </div>

            <div style="padding: 10px 12px; background: #f8fafc; border-radius: 8px; margin-bottom: 15px; border: 1px solid #edf2f7; font-size: 0.85rem;">
                <div style="font-weight: 600; color: #1e293b;">${escapeHTML(currentProductData.name)}</div>
                <div style="color: #64748b; font-size: 0.8rem; margin-top: 2px;">Phân loại: <strong style="color: #0f172a;">${escapeHTML(selectedVariantName)}</strong></div>
            </div>

            <form id="restock-form" onsubmit="window.submitRestockAlert(event)">
                <div style="margin-bottom: 12px;">
                    <label style="display: block; font-size: 0.82rem; font-weight: 600; color: #334155; margin-bottom: 4px;">Họ và tên</label>
                    <input type="text" id="restock-name" placeholder="Tên của bạn..." style="width: 100%; padding: 8px 12px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 0.88rem; box-sizing: border-box;">
                </div>

                <div style="margin-bottom: 12px;">
                    <label style="display: block; font-size: 0.82rem; font-weight: 600; color: #334155; margin-bottom: 4px;">Số điện thoại / Zalo <span style="color: #ef4444;">*</span></label>
                    <input type="tel" id="restock-phone" required placeholder="Số điện thoại nhận tin..." style="width: 100%; padding: 8px 12px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 0.88rem; box-sizing: border-box;">
                </div>

                <div style="margin-bottom: 16px;">
                    <label style="display: block; font-size: 0.82rem; font-weight: 600; color: #334155; margin-bottom: 4px;">Email (tùy chọn)</label>
                    <input type="email" id="restock-email" placeholder="Địa chỉ email nhận thông báo..." style="width: 100%; padding: 8px 12px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 0.88rem; box-sizing: border-box;">
                </div>

                <button type="submit" id="btn-submit-restock" class="btn-dark" style="width: 100%; padding: 10px; font-weight: 600; font-size: 0.9rem; border-radius: 6px;">Đăng ký nhận thông báo</button>
            </form>
        </div>
    `;
    modal.classList.add('active');
    modal.onclick = (e) => { if (e.target === modal) modal.classList.remove('active'); };
};

window.submitRestockAlert = async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btn-submit-restock');
    const name = document.getElementById('restock-name').value.trim();
    const phone = document.getElementById('restock-phone').value.trim();
    const email = document.getElementById('restock-email').value.trim();

    if (!phone) {
        showToast("Vui lòng nhập số điện thoại hoặc Zalo để Tiệm thông báo!", "error");
        return;
    }

    const urlParams = new URLSearchParams(window.location.search);
    const pid = urlParams.get('id');
    const selectedVariantName = [selectedComboVariant, selectedColor, selectedPattern].filter(Boolean).join(' / ') || 'Tiêu chuẩn';

    try {
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<span class="spinner-small"></span> Đang gửi...';
        }

        await addDoc(collection(db, "restock_alerts"), {
            productId: pid,
            productName: currentProductData.name,
            variant: selectedVariantName,
            color: selectedColor || null,
            pattern: selectedPattern || null,
            combo: selectedComboVariant || null,
            customerName: name || 'Khách hàng',
            phone: phone,
            email: email || null,
            createdAt: serverTimestamp(),
            status: "pending"
        });

        showToast("Đã ghi nhận! Tiệm sẽ liên hệ bạn ngay khi có hàng đợt mới nhé.");
        const modal = document.getElementById('restock-alert-modal');
        if (modal) modal.classList.remove('active');
    } catch (err) {
        console.error("Lỗi gửi thông báo restock:", err);
        showToast("Có lỗi xảy ra khi gửi yêu cầu. Vui lòng thử lại!", "error");
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerText = "Đăng ký nhận thông báo";
        }
    }
};

function initProductDescriptionToggle() {
    const wrapper = document.getElementById('desc-wrapper');
    const content = document.getElementById('desc-content');
    const toggleWrapper = document.getElementById('desc-toggle-wrapper');
    const toggleBtn = document.getElementById('btn-toggle-desc');
    const toggleText = document.getElementById('desc-toggle-text');
    const fadeOverlay = document.getElementById('desc-fade-overlay');

    if (!wrapper || !content || !toggleWrapper) return;

    const MAX_COLLAPSED_HEIGHT = 240;

    const checkHeight = () => {
        if (content.scrollHeight > MAX_COLLAPSED_HEIGHT + 30) {
            if (!wrapper.classList.contains('is-expanded')) {
                wrapper.style.maxHeight = MAX_COLLAPSED_HEIGHT + 'px';
                toggleWrapper.style.display = 'block';
                if (fadeOverlay) fadeOverlay.style.display = 'block';
            }
        } else {
            wrapper.classList.add('is-expanded');
            wrapper.style.maxHeight = 'none';
            toggleWrapper.style.display = 'none';
            if (fadeOverlay) fadeOverlay.style.display = 'none';
        }
    };

    checkHeight();

    // Tính lại chiều cao sau khi các ảnh trong mô tả tải xong
    const descImages = content.querySelectorAll('img');
    descImages.forEach(img => {
        if (!img.complete) {
            img.addEventListener('load', checkHeight, { once: true });
        }
    });

    window.toggleProductDescription = () => {
        const isExpanded = wrapper.classList.toggle('is-expanded');
        if (isExpanded) {
            wrapper.style.maxHeight = (content.scrollHeight + 50) + 'px';
            if (toggleText) toggleText.textContent = 'Thu gọn';
            if (toggleBtn) toggleBtn.classList.add('expanded');
        } else {
            wrapper.style.maxHeight = MAX_COLLAPSED_HEIGHT + 'px';
            if (toggleText) toggleText.textContent = 'Xem thêm mô tả';
            if (toggleBtn) toggleBtn.classList.remove('expanded');

            const container = document.getElementById('product-description-container');
            if (container) {
                container.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
        }
    };
}

document.addEventListener('DOMContentLoaded', () => {
    initHeader('../', async (user) => {
        if (user) {
            try {
                const adminSnap = await getDoc(doc(db, "admins", user.uid));
                isAdmin = adminSnap.exists();
            } catch (e) { console.error("Lỗi kiểm tra quyền admin:", e); }
        }
        fetchProductDetail();
    });
});
