import {
    db, auth, storage, initHeader, showToast, updateCartCount, updateFavoriteCount,
    renderProductCard, renderProductCardWithVariants, addToCart, addToHistory, initAutocomplete, updateSEO, escapeHTML,
    fetchFlashSaleSettings, getProductCurrentPrice, getProductEffectiveSale, getProductFlashSaleInfo, COLOR_MAP, getColorHex,
    isUserInHCM, updateExpressDeliveryBadges, getExpressDeliveryStatus, toCategorySlug, getCategoryDiscountPercent
} from "./utils.js";
import { doc, getDoc, collection, query, where, getDocs, setDoc, addDoc, updateDoc, deleteDoc, serverTimestamp, orderBy, limit, increment } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";
import { ref as storageRef, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-storage.js";
import { trackProductView, renderDecorMatchRecommendations } from "./ai-recommendations.js";

// Global state
let allImages = [];
let currentIndex = 0;
let autoSlideInterval = null;
let selectedColor = null;
let selectedPattern = null;
let selectedComboVariant = null;
let currentProductData = null;
let currentProductId = null;
let isAdmin = false;
let fsSettingsGlobal = null;

// Tab Switching Logic
function initTabs() {
    const nav = document.getElementById('v2-tabs-nav');
    if (!nav) return;
    const tabBtns = nav.querySelectorAll('.v2-tab-btn');
    const panes = document.querySelectorAll('.v2-tab-pane');

    tabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const target = btn.dataset.tab;
            tabBtns.forEach(b => b.classList.remove('active'));
            panes.forEach(p => p.classList.remove('active'));

            btn.classList.add('active');
            const targetPane = document.getElementById(target);
            if (targetPane) targetPane.classList.add('active');
        });
    });

    window.switchV2Tab = (tabId) => {
        const btn = document.querySelector(`.v2-tab-btn[data-tab="${tabId}"]`);
        if (btn) btn.click();
        const section = document.getElementById('v2-middle-section');
        if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
}

// Lightbox Logic
window.openV2Lightbox = (src) => {
    const modal = document.getElementById('v2-lightbox-modal');
    const img = document.getElementById('v2-lightbox-img');
    if (!modal || !img) return;
    img.src = src;
    modal.classList.add('active');
};

window.closeV2Lightbox = () => {
    const modal = document.getElementById('v2-lightbox-modal');
    if (modal) modal.classList.remove('active');
};

window.openV2SizeGuide = () => {
    const modal = document.getElementById('v2-size-guide-modal');
    if (modal) modal.classList.add('active');
};

window.closeV2SizeGuide = () => {
    const modal = document.getElementById('v2-size-guide-modal');
    if (modal) modal.classList.remove('active');
};

// Auto slide
function startAutoSlide() {
    if (autoSlideInterval) clearInterval(autoSlideInterval);
    if (allImages.length > 1) {
        autoSlideInterval = setInterval(() => {
            window.moveV2Image(1, false);
        }, 5000);
    }
}

// Gallery image switcher
window.changeV2MainImage = (src, index, isUserAction = true) => {
    const mainImg = document.getElementById('v2-main-img');
    if (!mainImg || (currentIndex === index && isUserAction)) return;

    if (isUserAction) startAutoSlide();
    currentIndex = index;

    mainImg.classList.add('v2-img-switching');
    clearTimeout(mainImg._tngSwitchTimer);
    mainImg._tngSwitchTimer = setTimeout(() => {
        mainImg.src = src;
        requestAnimationFrame(() => mainImg.classList.remove('v2-img-switching'));
    }, 150);

    // Update counter
    const counter = document.getElementById('v2-img-counter');
    if (counter) counter.innerText = `${currentIndex + 1} / ${allImages.length}`;

    // Update active thumbnail
    const track = document.getElementById('v2-thumb-track');
    document.querySelectorAll('.v2-thumb-item').forEach((item, i) => {
        item.classList.toggle('active', i === index);
        if (i === index && track) {
            const scrollLeft = item.offsetLeft - track.offsetWidth / 2 + item.offsetWidth / 2;
            track.scrollTo({ left: scrollLeft, behavior: 'smooth' });
        }
    });

    // Update sticky thumbnail
    const stickyThumb = document.getElementById('v2-sticky-thumb');
    if (stickyThumb) stickyThumb.src = src;
};

window.scrollV2Thumbnails = (direction) => {
    const track = document.getElementById('v2-thumb-track');
    if (track) {
        track.scrollBy({ left: direction * 220, behavior: 'smooth' });
    }
};

window.moveV2Image = (dir, isUserAction = true) => {
    if (allImages.length <= 1) return;
    let nextIdx = currentIndex + dir;
    if (nextIdx < 0) nextIdx = allImages.length - 1;
    if (nextIdx >= allImages.length) nextIdx = 0;
    window.changeV2MainImage(allImages[nextIdx], nextIdx, isUserAction);
};

// Favorite toggle
window.toggleV2Favorite = async () => {
    const btn = document.getElementById('v2-btn-fav');
    if (btn) {
        btn.classList.add('heartbeat-anim');
        setTimeout(() => btn.classList.remove('heartbeat-anim'), 400);
        window.tngHeartRipple?.(btn);
    }

    let favs = [];
    const user = auth.currentUser;
    if (user) {
        const favRef = doc(db, "favorites", user.uid);
        const favSnap = await getDoc(favRef);
        favs = favSnap.exists() ? favSnap.data().productIds : [];

        if (favs.includes(currentProductId)) {
            favs = favs.filter(id => id !== currentProductId);
            showToast("Đã xóa khỏi danh sách yêu thích");
            if (btn) btn.classList.remove('active');
        } else {
            favs.push(currentProductId);
            showToast("Đã thêm vào danh sách yêu thích");
            if (btn) btn.classList.add('active');
        }
        await setDoc(favRef, { productIds: favs });
    } else {
        favs = JSON.parse(localStorage.getItem('favorites')) || [];
        if (favs.includes(currentProductId)) {
            favs = favs.filter(id => id !== currentProductId);
            showToast("Đã xóa khỏi danh sách yêu thích");
            if (btn) btn.classList.remove('active');
        } else {
            favs.push(currentProductId);
            showToast("Đã thêm vào danh sách yêu thích");
            if (btn) btn.classList.add('active');
        }
        localStorage.setItem('favorites', JSON.stringify(favs));
    }
    updateFavoriteCount();
};

// Share product
window.shareV2Product = async () => {
    const shareUrl = window.location.href;
    const shareData = {
        title: document.title,
        text: `Mời bạn xem ${document.title} tại Tiệm Nhà Gốm!`,
        url: shareUrl
    };
    try {
        if (navigator.share) {
            await navigator.share(shareData);
        } else {
            await navigator.clipboard.writeText(shareUrl);
            showToast("Đã sao chép liên kết sản phẩm!");
        }
    } catch (err) {
        if (err.name !== 'AbortError') showToast("Lỗi chia sẻ: " + err.message, "error");
    }
};

// Render Combo items HTML table
window.renderComboItemsHTML = (items) => {
    if (!items || !Array.isArray(items) || items.length === 0) {
        return '<p style="color: #666; font-size: 0.85rem;">Combo này chưa có danh sách chi tiết.</p>';
    }

    return `
        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px;">
            ${items.map(it => {
        // Xác định ảnh chuẩn của biến thể sản phẩm con
        let displayImg = it.thumbUrl || it.imageUrl || it.image || '../Asset/icons/favicon.png';

        // 1. Kiểm tra họa tiết (Pattern variant)
        let availablePatterns = (it.patternVariants && it.patternVariants.length > 0) ? it.patternVariants : (it.patterns || []);
        if (it.selectedPattern && availablePatterns.length > 0) {
            const patternMatch = availablePatterns.find(v => (typeof v === 'string' ? v : v.name) === it.selectedPattern);
            if (patternMatch && typeof patternMatch === 'object') {
                const pImg = patternMatch.imageUrl || patternMatch.thumbUrl || patternMatch.image;
                if (pImg) displayImg = pImg;
            }
        }

        // 2. Kiểm tra màu sắc (Color variant) nếu chưa có ảnh hoặc ưu tiên màu sắc được chọn
        if (it.selectedColor && Array.isArray(it.colorVariants)) {
            const colorMatch = it.colorVariants.find(v => (v.name || v) === it.selectedColor);
            if (colorMatch && typeof colorMatch === 'object') {
                const cImg = colorMatch.imageUrl || colorMatch.thumbUrl || colorMatch.image;
                if (cImg && (!it.selectedPattern || !displayImg || displayImg.includes('favicon'))) {
                    displayImg = cImg;
                }
            }
        }

        const variantBadges = [];
        if (it.selectedColor) {
            variantBadges.push(`<span style="font-size: 0.73rem; background: #f5ede6; padding: 2px 7px; border-radius: 4px; color: #9C7156; font-weight: 500; display: inline-flex; align-items: center; gap: 3px;">Màu: <strong>${escapeHTML(it.selectedColor)}</strong></span>`);
        }
        if (it.selectedPattern) {
            variantBadges.push(`<span style="font-size: 0.73rem; background: #eef2f5; padding: 2px 7px; border-radius: 4px; color: #3b5998; font-weight: 500; display: inline-flex; align-items: center; gap: 3px;">Họa tiết: <strong>${escapeHTML(it.selectedPattern)}</strong></span>`);
        }

        const priceStr = it.price ? `<span style="font-size: 0.78rem; color: #9C7156; font-weight: 600;"> • ${new Intl.NumberFormat('vi-VN').format(it.price)}₫</span>` : '';

        return `
                <div style="display: flex; gap: 12px; padding: 12px; background: #FAF8F5; border-radius: 10px; border: 1px solid #E8E1D8; align-items: center; transition: transform 0.2s, box-shadow 0.2s;">
                    <a href="${it.id ? `../product/?id=${it.id}` : '#'}" target="_blank" style="flex-shrink: 0; display: block; overflow: hidden; border-radius: 8px; border: 1px solid #E8E1D8; width: 60px; height: 60px; background: #fff;">
                        <img src="${displayImg}" alt="${escapeHTML(it.name)}" style="width: 100%; height: 100%; object-fit: cover; display: block;" onerror="this.src='../Asset/icons/favicon.png'">
                    </a>
                    <div style="flex: 1; min-width: 0;">
                        <a href="${it.id ? `../product/?id=${it.id}` : '#'}" target="_blank" style="font-weight: 600; font-size: 0.88rem; color: #2B2928; margin-bottom: 3px; display: block; text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${escapeHTML(it.name)}">
                            ${escapeHTML(it.name)}
                        </a>
                        <div style="font-size: 0.78rem; color: #6E665D;">Số lượng: <strong style="color: #2B2928;">x${it.quantity || 1}</strong>${priceStr}</div>
                        ${variantBadges.length > 0 ? `
                            <div style="display: flex; flex-wrap: wrap; gap: 4px; margin-top: 5px;">
                                ${variantBadges.join('')}
                            </div>
                        ` : ''}
                    </div>
                </div>
                `;
    }).join('')}
        </div>
    `;
};

// Price and Variant calculations
function getEffectiveVariantPrice() {
    if (!currentProductData) return 0;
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
        const pat = currentProductData.patternVariants.find(v => v.name === selectedPattern);
        if (pat) {
            if (pat.price && Number(pat.price) > 0) variantPriceValue = Number(pat.price);
            if (pat.sale !== undefined && pat.sale !== null && pat.sale !== '') variantSaleValue = Number(pat.sale);
            if (pat.salePrice && Number(pat.salePrice) > 0) variantSalePriceValue = Number(pat.salePrice);
        }
    }

    const mockProduct = { ...currentProductData, id: currentProductId };
    const basePrice = (variantPriceValue !== null && variantPriceValue > 0) ? variantPriceValue : currentProductData.price;
    let effSale = 0;
    if (variantSalePriceValue !== null && variantSalePriceValue > 0 && basePrice > 0) {
        effSale = Math.round((1 - variantSalePriceValue / basePrice) * 100);
    } else if (variantSaleValue !== null) {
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

    const variantContext = {
        color: selectedColor || null,
        pattern: selectedPattern || null,
        comboVariant: selectedComboVariant || null
    };
    const fsInfo = getProductFlashSaleInfo(mockProduct, currentProductId, fsSettingsGlobal, variantContext);
    const finalCurrentPrice = getProductCurrentPrice(mockProduct, fsSettingsGlobal, currentProductId, variantContext);
    const finalSalePercent = (basePrice > 0 && finalCurrentPrice < basePrice)
        ? Math.max(effSale, Math.round((1 - finalCurrentPrice / basePrice) * 100))
        : effSale;

    return {
        basePrice,
        salePercent: finalSalePercent,
        currentPrice: finalCurrentPrice,
        fsInfo
    };
}

function updatePriceDisplay() {
    const { basePrice, salePercent, currentPrice, fsInfo } = getEffectiveVariantPrice();
    const mainPriceEl = document.getElementById('v2-main-price');
    const oldPriceEl = document.getElementById('v2-old-price');
    const salePillEl = document.getElementById('v2-sale-pill');
    const savingRowEl = document.getElementById('v2-price-saving-row');
    const stickyPriceEl = document.getElementById('v2-sticky-price');

    const formattedCurrent = new Intl.NumberFormat('vi-VN').format(currentPrice) + ' VND';
    const formattedBase = new Intl.NumberFormat('vi-VN').format(basePrice) + ' VND';

    if (mainPriceEl) {
        const hadPrev = mainPriceEl.dataset.tngPriceInit === '1';
        const prevText = mainPriceEl.innerText;
        mainPriceEl.innerText = formattedCurrent;
        mainPriceEl.dataset.tngPriceInit = '1';
        if (hadPrev && prevText !== formattedCurrent) {
            window.tngPulsePrice?.(mainPriceEl);
        }
    }
    if (stickyPriceEl) stickyPriceEl.innerText = formattedCurrent;

    const isActiveGiftDeal = Boolean(fsInfo && fsInfo.isRunning && !fsInfo.isSoldOut && fsInfo.isBogo);
    if (isActiveGiftDeal) {
        const hasCashDiscount = basePrice > currentPrice && salePercent > 0;
        if (oldPriceEl) {
            oldPriceEl.style.display = hasCashDiscount ? 'inline-block' : 'none';
            if (hasCashDiscount) oldPriceEl.innerText = formattedBase;
        }
        if (salePillEl) {
            salePillEl.style.display = 'inline-flex';
            const baseTag = fsInfo.isB2G1 ? 'MUA 2 TẶNG 1' : 'MUA 1 TẶNG 1';
            salePillEl.innerText = hasCashDiscount ? `${baseTag} (-${salePercent}%)` : baseTag;
        }
        if (savingRowEl) {
            savingRowEl.style.display = 'flex';
            const savePrefix = hasCashDiscount
                ? `Tiết kiệm <strong>${new Intl.NumberFormat('vi-VN').format(basePrice - currentPrice)} VND</strong> + `
                : '';
            savingRowEl.innerHTML = fsInfo.isB2G1
                ? `<span>${savePrefix}Ưu đãi <strong>Mua 2 Tặng 1</strong> — Tặng ngay 1 quà 0đ khi mua từ 2 sản phẩm</span>`
                : `<span>${savePrefix}Ưu đãi <strong>Mua 1 Tặng 1</strong> — Tặng ngay 1 sản phẩm 0đ kèm theo</span>`;
        }
    } else if (salePercent > 0) {
        if (oldPriceEl) {
            oldPriceEl.style.display = 'inline-block';
            oldPriceEl.innerText = formattedBase;
        }
        if (salePillEl) {
            salePillEl.style.display = 'inline-flex';
            salePillEl.innerText = `-${salePercent}%`;
        }
        if (savingRowEl) {
            const savingAmount = basePrice - currentPrice;
            if (savingAmount > 0) {
                savingRowEl.style.display = 'flex';
                savingRowEl.innerHTML = `<span>Tiết kiệm <strong>${new Intl.NumberFormat('vi-VN').format(savingAmount)} VND</strong></span>`;
            } else {
                savingRowEl.style.display = 'none';
            }
        }
    } else {
        if (oldPriceEl) oldPriceEl.style.display = 'none';
        if (salePillEl) salePillEl.style.display = 'none';
        if (savingRowEl) savingRowEl.style.display = 'none';
    }

    // Dynamic membership price badge
    const memberBadge = document.getElementById('v2-member-price-badge');
    if (memberBadge) {
        try {
            const tierStr = sessionStorage.getItem('tng_current_tier');
            if (tierStr) {
                const tier = JSON.parse(tierStr);
                const discPct = getCategoryDiscountPercent(tier, currentProductData);
                if (tier && discPct > 0) {
                    const memPrice = Math.round(currentPrice * (1 - discPct / 100));
                    memberBadge.innerHTML = `
                        <div class="tier-label" style="color: ${tier.color};">
                            <i class="ti ti-star-filled"></i> Giá dành riêng cho ${tier.name} (-${discPct}%)
                        </div>
                        <div class="tier-price">${new Intl.NumberFormat('vi-VN').format(memPrice)}đ</div>
                    `;
                    memberBadge.style.display = 'flex';
                } else {
                    memberBadge.style.display = 'none';
                }
            } else {
                memberBadge.style.display = 'none';
            }
        } catch (e) {
            memberBadge.style.display = 'none';
        }
    }
}

// Cập nhật URL trên thanh địa chỉ & Meta SEO khi người dùng chọn biến thể
function syncVariantStateToUrlAndSEO() {
    window.updateV2PriceDisplay = updatePriceDisplay;
    if (!currentProductData || !currentProductId) return;
    const p = currentProductData;

    // 1. Đồng bộ URL trên thanh địa chỉ trình duyệt
    const url = new URL(window.location.href);
    url.searchParams.set('id', currentProductId);

    if (selectedColor) {
        url.searchParams.set('color', selectedColor);
    } else {
        url.searchParams.delete('color');
    }

    if (selectedPattern) {
        url.searchParams.set('pattern', selectedPattern);
    } else {
        url.searchParams.delete('pattern');
    }

    if (selectedComboVariant) {
        url.searchParams.set('combo', selectedComboVariant);
    } else {
        url.searchParams.delete('combo');
    }

    try {
        window.history.replaceState(null, '', url.toString());
    } catch (_) { }

    // 2. Tìm ảnh và tiêu đề chính xác của biến thể đang chọn
    let variantImg = null;
    const variantTitleParts = [p.name];
    const variantDescParts = [];

    if (selectedComboVariant && p.comboVariants) {
        const cv = p.comboVariants.find(v => (v.name || v) === selectedComboVariant);
        if (cv) {
            if (cv.imageUrl) variantImg = cv.imageUrl;
            variantTitleParts.push(`Phân loại: ${cv.name}`);
            variantDescParts.push(`Phân loại: ${cv.name}`);
        }
    }

    if (selectedColor && p.colorVariants) {
        const c = p.colorVariants.find(v => (v.name || v) === selectedColor);
        if (c) {
            const cImg = c.imageUrl || c.thumbUrl || c.image;
            if (cImg && !variantImg) variantImg = cImg;
            variantTitleParts.push(`Màu: ${c.name}`);
            variantDescParts.push(`Màu: ${c.name}`);
        }
    }

    if (selectedPattern && p.patternVariants) {
        const pat = p.patternVariants.find(v => (v.name || v) === selectedPattern);
        if (pat) {
            const patImg = pat.imageUrl || pat.thumbUrl || pat.image;
            if (patImg && !variantImg) variantImg = patImg;
            variantTitleParts.push(`Họa tiết: ${pat.name}`);
            variantDescParts.push(`Họa tiết: ${pat.name}`);
        }
    }

    const hasVariantSelection = Boolean(selectedComboVariant || selectedColor || selectedPattern);
    const customSeoTitle = p.seoTitle && String(p.seoTitle).trim();
    const finalImg = variantImg || p.imageUrl || (p.additionalImages && p.additionalImages[0]) || 'https://tiemnhagom.vn/Asset/images/hero-bg.jpg';
    const finalTitle = (!hasVariantSelection && customSeoTitle)
        ? customSeoTitle
        : (hasVariantSelection && customSeoTitle
            ? `${customSeoTitle.replace(/\s*\|\s*Tiệm Nhà Gốm\s*$/i, '')} - ${variantTitleParts.slice(1).join(' - ')} | Tiệm Nhà Gốm`
            : `${variantTitleParts.join(' - ')} | Tiệm Nhà Gốm`);

    const priceResult = getEffectiveVariantPrice();
    const currentPrice = typeof priceResult === 'object' ? (priceResult.currentPrice || 0) : (Number(priceResult) || 0);
    if (currentPrice > 0) {
        variantDescParts.push(`Giá: ${new Intl.NumberFormat('vi-VN').format(currentPrice)}₫`);
    }

    const baseDesc = (p.description || 'Chi tiết sản phẩm gốm sứ thủ công nghệ thuật tại Tiệm Nhà Gốm.').replace(/<[^>]*>?/gm, '').substring(0, 140);
    if (baseDesc) variantDescParts.push(baseDesc);

    const customSeoDesc = p.seoDescription && String(p.seoDescription).trim();
    const finalDesc = (!hasVariantSelection && customSeoDesc)
        ? customSeoDesc
        : variantDescParts.join(' • ');

    const canonicalTarget = (!hasVariantSelection && p.seoCanonical && String(p.seoCanonical).trim())
        ? String(p.seoCanonical).trim()
        : url.toString();

    // 3. Cập nhật title trình duyệt và thẻ OG trong DOM
    updateSEO(finalTitle, finalDesc, finalImg, canonicalTarget);

    const robotsMeta = document.querySelector('meta[name="robots"]') || (() => {
        const m = document.createElement('meta');
        m.setAttribute('name', 'robots');
        document.head.appendChild(m);
        return m;
    })();
    robotsMeta.setAttribute('content', (p.seoNoIndex || p.isHidden || p.isOnlyEvent) ? 'noindex, nofollow' : 'index, follow, max-image-preview:large, max-snippet:-1');

    const combinedKeywords = [p.seoFocusKeyword, p.seoKeywords].map(v => (v || '').trim()).filter(Boolean).join(', ');
    if (combinedKeywords) {
        let kwMeta = document.querySelector('meta[name="keywords"]');
        if (!kwMeta) {
            kwMeta = document.createElement('meta');
            kwMeta.setAttribute('name', 'keywords');
            document.head.appendChild(kwMeta);
        }
        kwMeta.setAttribute('content', combinedKeywords);
    }
}

// Variant list view mode (vertical list vs 2-row horizontal cards + mouse wheel/drag scroll)
function syncV2VariantScrollButtons(wrap) {
    if (!wrap) return;
    const list = wrap.querySelector('.v2-variant-list');
    const prevBtn = wrap.querySelector('.v2-variant-scroll-btn.prev');
    const nextBtn = wrap.querySelector('.v2-variant-scroll-btn.next');
    if (!list || !prevBtn || !nextBtn) return;

    const isHoriz = list.classList.contains('is-horizontal');
    wrap.classList.toggle('has-horizontal', isHoriz);
    if (!isHoriz) {
        prevBtn.classList.remove('is-visible');
        nextBtn.classList.remove('is-visible');
        return;
    }

    const maxScroll = list.scrollWidth - list.clientWidth;
    const hasOverflow = maxScroll > 4;
    prevBtn.classList.toggle('is-visible', hasOverflow && list.scrollLeft > 4);
    nextBtn.classList.toggle('is-visible', hasOverflow && list.scrollLeft < maxScroll - 4);
}

window.scrollV2VariantList = (btn, dir) => {
    const wrap = btn?.closest?.('.v2-variant-scroll-wrap');
    const list = wrap?.querySelector?.('.v2-variant-list');
    if (!list) return;
    list.scrollBy({ left: dir * 240, behavior: 'smooth' });
};

function initV2VariantHorizontalScroll() {
    document.querySelectorAll('.v2-variant-scroll-wrap').forEach((wrap) => {
        const list = wrap.querySelector('.v2-variant-list');
        if (!list || list.dataset.hscrollBound === '1') return;
        list.dataset.hscrollBound = '1';

        // 1. Cuộn ngang bằng con lăn chuột (Mouse Wheel)
        list.addEventListener('wheel', (e) => {
            if (!list.classList.contains('is-horizontal')) return;
            const maxScroll = list.scrollWidth - list.clientWidth;
            if (maxScroll <= 1) return;
            if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;

            const atStart = list.scrollLeft <= 0 && e.deltaY < 0;
            const atEnd = list.scrollLeft >= maxScroll - 1 && e.deltaY > 0;
            if (atStart || atEnd) return;

            e.preventDefault();
            list.scrollLeft += e.deltaY;
        }, { passive: false });

        // 2. Giữ chuột trái kéo ngang (Click & Drag)
        let isDown = false;
        let startX = 0;
        let startScrollLeft = 0;
        let didDrag = false;

        list.addEventListener('mousedown', (e) => {
            if (!list.classList.contains('is-horizontal') || e.button !== 0) return;
            isDown = true;
            didDrag = false;
            startX = e.pageX;
            startScrollLeft = list.scrollLeft;
            list.classList.add('is-dragging');
        });

        const stopDrag = () => {
            if (!isDown) return;
            isDown = false;
            list.classList.remove('is-dragging');
            if (didDrag) {
                setTimeout(() => { didDrag = false; }, 60);
            }
        };

        window.addEventListener('mousemove', (e) => {
            if (!isDown) return;
            const dx = e.pageX - startX;
            if (Math.abs(dx) > 5) didDrag = true;
            if (didDrag) {
                e.preventDefault();
                list.scrollLeft = startScrollLeft - dx;
            }
        });
        window.addEventListener('mouseup', stopDrag);
        list.addEventListener('mouseleave', () => {
            if (!isDown) list.classList.remove('is-dragging');
        });

        // Chặn click chọn biến thể khi vừa kéo chuột
        list.addEventListener('click', (e) => {
            if (didDrag) {
                e.preventDefault();
                e.stopPropagation();
                didDrag = false;
            }
        }, true);

        // 3. Cập nhật trạng thái nút mũi tên trái/phải
        list.addEventListener('scroll', () => syncV2VariantScrollButtons(wrap), { passive: true });
        syncV2VariantScrollButtons(wrap);
    });
}

window.setV2VariantViewMode = (mode) => {
    const nextMode = mode === 'horizontal' ? 'horizontal' : 'list';
    try { localStorage.setItem('tng_v2_variant_view', nextMode); } catch (_) {}
    const isHoriz = nextMode === 'horizontal';
    document.querySelectorAll('.v2-variant-list').forEach(el => {
        el.classList.toggle('is-horizontal', isHoriz);
    });
    document.querySelectorAll('.v2-variant-view-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.view === nextMode);
    });
    requestAnimationFrame(() => {
        document.querySelectorAll('.v2-variant-scroll-wrap').forEach(syncV2VariantScrollButtons);
    });
};

// Select Variant functions
window.selectV2Color = (name, imgUrl) => {
    selectedColor = name;
    const label = document.getElementById('v2-selected-color-label');
    if (label) label.innerText = name;

    document.querySelectorAll('.v2-color-item').forEach(el => {
        el.classList.toggle('active', el.dataset.colorName === name);
    });

    if (imgUrl) {
        const foundIdx = allImages.indexOf(imgUrl);
        if (foundIdx !== -1) window.changeV2MainImage(imgUrl, foundIdx, true);
    }
    updatePriceDisplay();
    updateStockDisplay();
    syncVariantStateToUrlAndSEO();
};

window.selectV2Pattern = (name, imgUrl) => {
    selectedPattern = name;
    const label = document.getElementById('v2-selected-pattern-label');
    if (label) label.innerText = name;

    document.querySelectorAll('.v2-pattern-chip').forEach(el => {
        el.classList.toggle('active', el.dataset.patternName === name);
    });

    if (imgUrl) {
        const foundIdx = allImages.indexOf(imgUrl);
        if (foundIdx !== -1) window.changeV2MainImage(imgUrl, foundIdx, true);
    }
    updatePriceDisplay();
    updateStockDisplay();
    syncVariantStateToUrlAndSEO();
};

window.selectV2Combo = (idx) => {
    if (!currentProductData || !currentProductData.comboVariants || !currentProductData.comboVariants[idx]) return;
    const cv = currentProductData.comboVariants[idx];
    selectedComboVariant = cv.name || `Phân loại ${idx + 1}`;

    const label = document.getElementById('v2-selected-combo-label');
    if (label) label.innerText = selectedComboVariant;

    const soldDisplay = document.getElementById('v2-sold-display');
    if (soldDisplay && currentProductData) {
        const vSold = cv.sold !== undefined ? cv.sold : (currentProductData.sold || 0);
        soldDisplay.innerText = `Đã bán ${vSold} (${selectedComboVariant})`;
    }

    document.querySelectorAll('.v2-combo-chip, .v2-combo-card').forEach((el, i) => {
        el.classList.toggle('active', i === idx);
    });

    if (cv.imageUrl) {
        const foundIdx = allImages.indexOf(cv.imageUrl);
        if (foundIdx !== -1) window.changeV2MainImage(cv.imageUrl, foundIdx, true);
    }

    // Update combo items in Tab 1
    const comboTabContent = document.getElementById('v2-tab-combo-content');
    if (comboTabContent && cv.items) {
        comboTabContent.innerHTML = `
            <h4 style="font-family: var(--v2-font-serif); font-size: 1.2rem; color: #222; margin-bottom: 12px;">Sản phẩm trong ${escapeHTML(selectedComboVariant)}:</h4>
            ${window.renderComboItemsHTML(cv.items)}
        `;
        comboTabContent.style.display = 'block';
    }

    updatePriceDisplay();
    updateStockDisplay();
    syncVariantStateToUrlAndSEO();
};

function updateStockDisplay() {
    let stock = currentProductData?.stock || 0;
    let isOut = stock <= 0;

    if (selectedComboVariant && currentProductData.comboVariants) {
        const cv = currentProductData.comboVariants.find(v => (v.name || v) === selectedComboVariant);
        if (cv) {
            const hasOwn = cv.stock !== undefined && cv.stock !== null && cv.stock !== '';
            stock = hasOwn ? Number(cv.stock) : stock;
            isOut = Boolean(cv.manualOutOfStock) || Boolean(cv.isOutOfStock) || stock <= 0;
        }
    } else if (selectedColor && currentProductData.colorVariants) {
        const c = currentProductData.colorVariants.find(v => v.name === selectedColor);
        if (c) {
            const hasOwn = c.stock !== undefined && c.stock !== null && c.stock !== '';
            stock = hasOwn ? Number(c.stock) : stock;
            isOut = Boolean(c.manualOutOfStock) || Boolean(c.isOutOfStock) || stock <= 0;
        }
    } else if (selectedPattern && currentProductData.patternVariants) {
        const p = currentProductData.patternVariants.find(v => v.name === selectedPattern);
        if (p) {
            const hasOwn = p.stock !== undefined && p.stock !== null && p.stock !== '';
            stock = hasOwn ? Number(p.stock) : stock;
            isOut = Boolean(p.manualOutOfStock) || Boolean(p.isOutOfStock) || stock <= 0;
        }
    }

    const stockEl = document.getElementById('v2-stock-status');
    const addCartBtn = document.getElementById('v2-btn-add-cart');
    const buyNowBtn = document.getElementById('v2-btn-buy-now');
    const stickyCartBtn = document.getElementById('v2-sticky-add-cart');
    const stickyBuyBtn = document.getElementById('v2-sticky-buy-now');
    const restockBtn = document.getElementById('v2-btn-restock');

    if (stockEl) {
        stockEl.className = `v2-stock-status ${isOut ? 'out' : ''}`;
        stockEl.innerHTML = `<span class="v2-stock-dot"></span> <span>${isOut ? 'Rất tiếc, phân loại này đã hết hàng' : `Còn lại: ${stock} sản phẩm`}</span>`;
    }

    [addCartBtn, stickyCartBtn].forEach(btn => {
        if (btn) {
            btn.disabled = isOut;
            btn.innerHTML = isOut ? 'Hết hàng' : (btn === stickyCartBtn ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg> Thêm giỏ' : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg> Thêm vào giỏ');
        }
    });

    [buyNowBtn, stickyBuyBtn].forEach(btn => {
        if (btn) {
            btn.disabled = isOut;
            btn.innerText = isOut ? 'Hết hàng' : 'Mua ngay';
        }
    });

    if (restockBtn) {
        restockBtn.style.display = isOut ? 'flex' : 'none';
    }
}

// Sticky bottom bar trigger on scroll
function initStickyBar() {
    const heroSection = document.getElementById('product-detail-content');
    const stickyBar = document.getElementById('v2-sticky-bar');
    if (!heroSection || !stickyBar) return;

    window.addEventListener('scroll', () => {
        const heroBottom = heroSection.getBoundingClientRect().bottom;
        if (heroBottom < 100) {
            stickyBar.classList.add('visible');
        } else {
            stickyBar.classList.remove('visible');
        }
    });
}

// Core Product Fetching & Rendering
async function fetchProductDetailV2() {
    const urlParams = new URLSearchParams(window.location.search);
    let productId = urlParams.get('id');
    const container = document.getElementById('product-detail-content');

    try {
        // Nếu không có ID trong URL, tự động tải sản phẩm đầu tiên từ danh sách sản phẩm để test
        if (!productId) {
            const firstSnap = await getDocs(query(collection(db, "products"), limit(1)));
            if (!firstSnap.empty) {
                productId = firstSnap.docs[0].id;
                showToast("Đang mở xem thử nghiệm sản phẩm mẫu đầu tiên!", "info");
            } else {
                container.innerHTML = "<p style='text-align: center; padding: 4rem;'>Không tìm thấy sản phẩm nào trong hệ thống.</p>";
                return;
            }
        }

        currentProductId = productId;

        const [initialDocSnap, fsSettings, snapCoupons] = await Promise.all([
            getDoc(doc(db, "products", productId)),
            fetchFlashSaleSettings(),
            getDocs(query(collection(db, "coupons"), orderBy("createdAt", "desc")))
        ]);

        fsSettingsGlobal = fsSettings;

        let docSnap = initialDocSnap;
        if (!docSnap.exists()) {
            // Dự phòng: nếu URL truyền slug thay vì docId thì tìm theo trường slug
            const slugSnap = await getDocs(
                query(collection(db, "products"), where("slug", "==", productId), limit(1))
            );
            if (!slugSnap.empty) {
                docSnap = slugSnap.docs[0];
                productId = docSnap.id;
                currentProductId = productId;
            }
        }

        if (!docSnap.exists()) {
            container.innerHTML = "<p style='text-align: center; padding: 4rem;'>Sản phẩm không tồn tại hoặc đã bị xóa.</p>";
            return;
        }

        const p = docSnap.data();
        currentProductData = p;

        // Collect all images
        const additionalImages = p.additionalImages || [];
        allImages = [p.imageUrl, ...additionalImages].filter(Boolean);
        if (p.colorVariants) p.colorVariants.forEach(v => { if (v?.imageUrl && !allImages.includes(v.imageUrl)) allImages.push(v.imageUrl); });
        if (p.patternVariants) p.patternVariants.forEach(v => { if (v?.imageUrl && !allImages.includes(v.imageUrl)) allImages.push(v.imageUrl); });
        if (p.comboVariants) p.comboVariants.forEach(v => { if (v?.imageUrl && !allImages.includes(v.imageUrl)) allImages.push(v.imageUrl); });

        // Save view history & track AI
        addToHistory(productId, p.category);
        trackProductView(p);
        updateDoc(doc(db, "products", productId), { views: increment(1) }).catch(() => { });

        // Defaults for variants (hỗ trợ đọc từ URL params khi khách click từ card biến thể độc lập)
        const urlColor = urlParams.get('color');
        const urlPattern = urlParams.get('pattern');
        const urlCombo = urlParams.get('combo');
        const urlVariant = urlParams.get('variant');

        if (p.colorVariants?.length > 0) {
            const targetColor = urlColor || urlVariant;
            const matchedColor = targetColor ? (p.colorVariants.find(c => c.name === targetColor || c.name?.toLowerCase() === targetColor.toLowerCase()) || p.colorVariants[0]) : p.colorVariants[0];
            selectedColor = matchedColor.name;
        }
        if (p.patternVariants?.length > 0) {
            const targetPattern = urlPattern || urlVariant;
            const matchedPattern = targetPattern ? (p.patternVariants.find(pat => pat.name === targetPattern || pat.name?.toLowerCase() === targetPattern.toLowerCase()) || p.patternVariants[0]) : p.patternVariants[0];
            selectedPattern = matchedPattern.name;
        }
        if (p.comboVariants?.length > 0) {
            const targetCombo = urlCombo || urlVariant;
            const matchedCombo = targetCombo ? (p.comboVariants.find(cv => cv.name === targetCombo || cv.name?.toLowerCase() === targetCombo.toLowerCase()) || p.comboVariants[0]) : p.comboVariants[0];
            selectedComboVariant = matchedCombo.name;
        }

        // Nếu là sản phẩm Combo, nạp chi tiết các sản phẩm con để lấy đúng ảnh và tên biến thể mới nhất
        if (p.isCombo && Array.isArray(p.comboVariants) && p.comboVariants.length > 0) {
            try {
                const subItemIds = new Set();
                p.comboVariants.forEach(cv => {
                    if (Array.isArray(cv.items)) {
                        cv.items.forEach(it => {
                            if (it && it.id) subItemIds.add(it.id);
                        });
                    }
                });

                if (subItemIds.size > 0) {
                    const subDocs = await Promise.all(
                        Array.from(subItemIds).map(id => getDoc(doc(db, "products", id)).catch(() => null))
                    );
                    const subProductsMap = new Map();
                    subDocs.forEach(d => {
                        if (d && d.exists()) subProductsMap.set(d.id, d.data());
                    });

                    // Bổ sung dữ liệu biến thể đầy đủ vào từng combo item
                    p.comboVariants.forEach(cv => {
                        if (Array.isArray(cv.items)) {
                            cv.items.forEach(it => {
                                const subP = subProductsMap.get(it.id);
                                if (subP) {
                                    if (!it.colorVariants && subP.colorVariants) it.colorVariants = subP.colorVariants;
                                    if (!it.patternVariants && subP.patternVariants) it.patternVariants = subP.patternVariants;
                                    if (!it.patterns && subP.patterns) it.patterns = subP.patterns;
                                    if (!it.imageUrl && (subP.imageUrl || subP.thumbUrl)) it.imageUrl = subP.imageUrl || subP.thumbUrl;
                                    if (!it.name && subP.name) it.name = subP.name;
                                    if (it.price === undefined && subP.price !== undefined) it.price = subP.price;
                                }
                            });
                        }
                    });
                }
            } catch (errSub) {
                console.warn("Lỗi tải thông tin sản phẩm con trong combo:", errSub);
            }
        }

        // Tự động chọn ảnh của biến thể nếu có URL params biến thể
        let initialVariantImg = null;
        if (selectedComboVariant && p.comboVariants) {
            const cv = p.comboVariants.find(v => (v.name || v) === selectedComboVariant);
            if (cv?.imageUrl) initialVariantImg = cv.imageUrl;
        }
        if (!initialVariantImg && selectedColor && p.colorVariants) {
            const c = p.colorVariants.find(v => (v.name || v) === selectedColor);
            if (c?.imageUrl) initialVariantImg = c.imageUrl;
        }
        if (!initialVariantImg && selectedPattern && p.patternVariants) {
            const pat = p.patternVariants.find(v => (v.name || v) === selectedPattern);
            if (pat?.imageUrl) initialVariantImg = pat.imageUrl;
        }
        if (initialVariantImg) {
            const foundIdx = allImages.indexOf(initialVariantImg);
            if (foundIdx !== -1) currentIndex = foundIdx;
        }

        // SEO and Title đồng bộ theo biến thể
        syncVariantStateToUrlAndSEO();

        // Update Breadcrumb
        const breadcrumb = document.getElementById('breadcrumb-container');
        if (breadcrumb) {
            const categoryHtml = p.category ? `
                <a href="../products/?category=${toCategorySlug(p.category)}">${escapeHTML(p.category)}</a>
                <span class="separator">&rsaquo;</span>
            ` : '';
            breadcrumb.innerHTML = `
                <a href="../">Trang chủ</a>
                <span class="separator">&rsaquo;</span>
                <a href="../products/">Sản phẩm</a>
                <span class="separator">&rsaquo;</span>
                ${categoryHtml}
                <span class="current">${escapeHTML(p.name)}</span>
            `;
        }

        // SEO Structured Data (JSON-LD) cho Google Rich Snippets & Shopping
        try {
            const { currentPrice: initialPrice } = getEffectiveVariantPrice();
            const productUrl = window.location.href;
            const customSeoDesc = p.seoDescription && String(p.seoDescription).trim();
            const seoDesc = customSeoDesc
                || (p.description || p.name || 'Gốm sứ thủ công nghệ thuật Tiệm Nhà Gốm').replace(/<[^>]*>/g, '').slice(0, 250);

            const productSchema = {
                "@context": "https://schema.org/",
                "@type": "Product",
                "name": p.name,
                "image": allImages,
                "description": seoDesc,
                "url": productUrl,
                "sku": productId,
                "brand": {
                    "@type": "Brand",
                    "name": "Tiệm Nhà Gốm"
                },
                "offers": {
                    "@type": "Offer",
                    "url": productUrl,
                    "priceCurrency": "VND",
                    "price": initialPrice || p.price || 0,
                    "availability": (p.stock > 0 || !p.isOutOfStock) ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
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
                        "name": p.category || "Sản phẩm",
                        "item": `${baseUrl}/products/?category=${toCategorySlug(p.category || '')}`
                    },
                    {
                        "@type": "ListItem",
                        "position": 3,
                        "name": p.name,
                        "item": productUrl
                    }
                ]
            };

            let scriptTag = document.getElementById('product-schema');
            if (!scriptTag) {
                scriptTag = document.createElement('script');
                scriptTag.id = 'product-schema';
                scriptTag.type = 'application/ld+json';
                document.head.appendChild(scriptTag);
            }
            scriptTag.textContent = JSON.stringify([productSchema, breadcrumbSchema]);
        } catch (schemaErr) {
            console.warn("Lỗi khởi tạo JSON-LD Schema:", schemaErr);
        }

        // Check if favorite
        let isFav = false;
        if (auth.currentUser) {
            const favSnap = await getDoc(doc(db, "favorites", auth.currentUser.uid));
            if (favSnap.exists()) isFav = (favSnap.data().productIds || []).includes(productId);
        } else {
            const favs = JSON.parse(localStorage.getItem('favorites')) || [];
            isFav = favs.includes(productId);
        }

        // Badges
        const isOutOfStock = (p.stock || 0) <= 0;
        const createdAtMs = p.createdAt ? new Date(p.createdAt).getTime() : NaN;
        const isNewArrival = !isOutOfStock && !isNaN(createdAtMs) && ((Date.now() - createdAtMs) <= 1209600000);
        const isBestSeller = !isOutOfStock && ((Number(p.sold) || 0) >= 5 || Boolean(p.isBestSeller));
        const deliveryInfo = getExpressDeliveryStatus();
        const savedVariantView = (() => {
            try { return localStorage.getItem('tng_v2_variant_view') === 'horizontal' ? 'horizontal' : 'list'; }
            catch (_) { return 'list'; }
        })();
        const isHorizVariantView = savedVariantView === 'horizontal';
        const hasColorVariants = p.colorVariants?.length > 0;
        const hasPatternVariants = p.patternVariants?.length > 0;
        const variantViewToggleHtml = `
            <div class="v2-variant-view-toggle" role="group" aria-label="Chế độ hiển thị biến thể">
                <button type="button" class="v2-variant-view-btn ${!isHorizVariantView ? 'active' : ''}" data-view="list" onclick="window.setV2VariantViewMode('list')" title="Dạng danh sách dọc" aria-label="Dạng danh sách dọc">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/></svg>
                </button>
                <button type="button" class="v2-variant-view-btn ${isHorizVariantView ? 'active' : ''}" data-view="horizontal" onclick="window.setV2VariantViewMode('horizontal')" title="Dạng thẻ ngang" aria-label="Dạng thẻ ngang">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="7" height="16" rx="1.5"/><rect x="14" y="4" width="7" height="16" rx="1.5"/></svg>
                </button>
            </div>
        `;

        // 1. RENDER MAIN HERO GRID
        container.innerHTML = `
            <!-- Left: High-End Gallery & Guarantee Strip -->
            <div class="v2-gallery-column">
                <div class="v2-gallery-wrap">
                    <div class="v2-main-image-box">
                        ${allImages.length > 1 ? `
                            <button type="button" class="v2-gallery-nav prev" onclick="window.moveV2Image(-1)" aria-label="Ảnh trước">&#10094;</button>
                            <button type="button" class="v2-gallery-nav next" onclick="window.moveV2Image(1)" aria-label="Ảnh sau">&#10095;</button>
                        ` : ''}
                        
                        <div class="v2-badge-pills">
                            ${isNewArrival ? '<span class="v2-pill-badge new"><i class="ti ti-sparkles"></i> Mới về</span>' : ''}
                            ${isBestSeller ? '<span class="v2-pill-badge hot"><i class="ti ti-flame-filled"></i> Bán chạy</span>' : ''}
                            ${p.sale ? `<span class="v2-pill-badge sale">-${p.sale}%</span>` : ''}
                        </div>

                        <img id="v2-main-img" class="v2-main-img" src="${allImages[currentIndex] || p.imageUrl}" alt="${escapeHTML((p.imageAlt && p.imageAlt.trim()) || p.name)}" onclick="window.openV2Lightbox(this.src)" title="Nhấn để phóng to ảnh">
                        
                        ${allImages.length > 1 ? `
                            <div id="v2-img-counter" class="v2-img-counter">${currentIndex + 1} / ${allImages.length}</div>
                        ` : ''}
                    </div>

                    ${allImages.length > 1 ? `
                        <div class="v2-thumbnail-carousel-wrap">
                            <button type="button" class="v2-thumb-arrow-btn prev" onclick="window.scrollV2Thumbnails(-1)" aria-label="Cuộn trái">&#10094;</button>
                            <div class="v2-thumb-track" id="v2-thumb-track">
                                ${allImages.map((img, idx) => `
                                    <div class="v2-thumb-item ${idx === currentIndex ? 'active' : ''}" onclick="window.changeV2MainImage('${img}', ${idx})">
                                        <img src="${img}" alt="${escapeHTML(p.name)} - thumb ${idx + 1}" loading="lazy">
                                    </div>
                                `).join('')}
                            </div>
                            <button type="button" class="v2-thumb-arrow-btn next" onclick="window.scrollV2Thumbnails(1)" aria-label="Cuộn phải">&#10095;</button>
                        </div>
                    ` : ''}
                </div>

                <!-- Guarantee & Safe Delivery Strip (Balanced with left side) -->
                <div class="v2-guarantee-card">
                    <div class="v2-guarantee-header">
                        <div class="v2-guarantee-title">
                            <span class="v2-guarantee-title-icon">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><path d="m9 12 2 2 4-4"></path></svg>
                            </span>
                            <span>Cam kết an tâm khi nhận hàng tại Tiệm Nhà Gốm</span>
                        </div>
                    </div>
                    <div class="v2-guarantee-grid">
                        <div class="v2-guarantee-item">
                            <div class="v2-guarantee-icon-box">
                                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
                                    <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
                                    <line x1="12" y1="22.08" x2="12" y2="12"></line>
                                </svg>
                            </div>
                            <div class="v2-guarantee-text">
                                <strong>Đóng gói 5 lớp chuẩn gốm</strong>
                                <span>Bọt khí chống sốc & mút định hình đa tầng</span>
                            </div>
                        </div>
                        <div class="v2-guarantee-item">
                            <div class="v2-guarantee-icon-box">
                                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                                    <polyline points="9 12 11 14 15 10"></polyline>
                                </svg>
                            </div>
                            <div class="v2-guarantee-text">
                                <strong>Bảo hiểm bể vỡ 100%</strong>
                                <span>Đổi mới lập tức nếu nứt vỡ trong vận chuyển</span>
                            </div>
                        </div>
                        <div class="v2-guarantee-item">
                            <div class="v2-guarantee-icon-box">
                                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <circle cx="11" cy="11" r="7"></circle>
                                    <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                                    <polyline points="8.5 11 10.5 13 14 9.5"></polyline>
                                </svg>
                            </div>
                            <div class="v2-guarantee-text">
                                <strong>Đồng kiểm khi nhận</strong>
                                <span>Mở kiểm tra hàng ưng ý mới thanh toán</span>
                            </div>
                        </div>
                        <div class="v2-guarantee-item">
                            <div class="v2-guarantee-icon-box">
                                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                    <rect x="1" y="3" width="15" height="13" rx="1"></rect>
                                    <polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon>
                                    <circle cx="5.5" cy="18.5" r="2.5"></circle>
                                    <circle cx="18.5" cy="18.5" r="2.5"></circle>
                                </svg>
                            </div>
                            <div class="v2-guarantee-text">
                                <strong>Giao nhanh hỏa tốc 4H</strong>
                                <span>Áp dụng nội thành TP. Hồ Chí Minh</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Right: Purchasing Panel & Product Info -->
            <div class="v2-info-panel">
                <div class="v2-header-meta">
                    <span class="v2-category-tag">${escapeHTML(p.category || 'Gốm Sứ')}</span>
                    <span class="v2-sku-text">Mã: <strong>${productId}</strong></span>
                </div>

                <h1 class="v2-product-title">${escapeHTML(p.name)}</h1>

                <div class="v2-sold-row">
                    <span id="v2-sold-display" class="v2-sold-badge">Đã bán ${p.sold || 0}${selectedComboVariant ? ` (${selectedComboVariant})` : ''}</span>
                </div>

                <!-- Price Box -->
                <div class="v2-price-container">
                    <div class="v2-price-main-row">
                        <span id="v2-main-price" class="v2-main-price">0 VND</span>
                        <div class="v2-price-sub-wrap">
                            <span id="v2-old-price" class="v2-old-price" style="display: none;">0 VND</span>
                            <span id="v2-sale-pill" class="v2-sale-pill" style="display: none;">-0%</span>
                        </div>
                    </div>
                    <div id="v2-price-saving-row" class="v2-price-saving-row" style="display: none;"></div>
                </div>

                <!-- Member VIP Price Badge -->
                <div id="v2-member-price-badge" class="v2-member-price-badge" style="display: none;"></div>

                <!-- Color Variants Selector (App-style List / Horizontal Cards) -->
                ${p.colorVariants?.length > 0 ? `
                    <div class="v2-variants-group">
                        <div class="v2-variant-title">
                            <div class="v2-variant-title-left">
                                Chọn màu sắc: <span id="v2-selected-color-label">${escapeHTML(selectedColor || p.colorVariants[0].name)}</span>
                            </div>
                            ${variantViewToggleHtml}
                        </div>
                        <div class="v2-variant-scroll-wrap ${isHorizVariantView ? 'has-horizontal' : ''}">
                            <button type="button" class="v2-variant-scroll-btn prev" onclick="window.scrollV2VariantList(this, -1)" aria-label="Cuộn trái">&#10094;</button>
                            <div class="v2-color-swatches v2-variant-list ${isHorizVariantView ? 'is-horizontal' : ''} ${p.colorVariants.length >= 4 ? 'is-two-rows' : ''}">
                            ${p.colorVariants.map((v) => {
            const hex = v.hex || (COLOR_MAP[v.name] || '#ccc');
            const isActive = v.name === selectedColor;
            const vImg = v.imageUrl || v.thumbUrl || '';
            const hasStockField = v.stock !== undefined && v.stock !== null && v.stock !== '';
            const vStockNum = hasStockField ? Number(v.stock) : null;
            const isOut = Boolean(v.manualOutOfStock) || Boolean(v.isOutOfStock) || (vStockNum !== null && vStockNum <= 0);
            const vBase = Number(v.price) > 0 ? Number(v.price) : (Number(p.price) || 0);
            const vFsInfo = getProductFlashSaleInfo(p, currentProductId, fsSettingsGlobal, { type: 'color', name: v.name });
            const isVFsActive = Boolean(vFsInfo && vFsInfo.isRunning && !vFsInfo.isSoldOut);
            const vFsPrice = (isVFsActive && vFsInfo.salePrice > 0) ? vFsInfo.salePrice : 0;
            const vEffPrice = vFsPrice > 0
                ? vFsPrice
                : (Number(v.salePrice) > 0 ? Number(v.salePrice) : (Number(v.sale) > 0 ? Math.round(vBase * (1 - Number(v.sale) / 100)) : (Number(v.price) > 0 ? Number(v.price) : 0)));
            let vBadgeLabel = '';
            if (isVFsActive) {
                if (vFsInfo.isB2G1) vBadgeLabel = '2+1';
                else if (vFsInfo.isBogo) vBadgeLabel = '1+1';
                else if (vFsPrice > 0 && vBase > vFsPrice) vBadgeLabel = `-${Math.max(1, Math.round((1 - vFsPrice / vBase) * 100))}%`;
                else vBadgeLabel = 'Sale';
            } else if (Number(v.salePrice) > 0 && vBase > Number(v.salePrice)) {
                vBadgeLabel = `-${Math.max(1, Math.round((1 - Number(v.salePrice) / vBase) * 100))}%`;
            } else if (Number(v.sale) > 0) {
                vBadgeLabel = `-${Number(v.sale)}%`;
            }
            const vBadgeHtml = vBadgeLabel
                ? `<span style="position:absolute; top:4px; left:4px; z-index:3; display:inline-flex; align-items:center; background:#111111; color:#FFFFFF; font-size:0.6rem; font-weight:800; padding:1px 6px; border-radius:999px; letter-spacing:0.3px; line-height:1.35; box-shadow:0 1px 4px rgba(0,0,0,0.25); pointer-events:none;">${vBadgeLabel}</span>`
                : '';
            const stockText = isOut ? 'Hết hàng' : (vStockNum !== null ? `Còn ${vStockNum} sản phẩm` : 'Còn hàng');
            return `
                                    <div class="v2-color-item v2-variant-row ${isActive ? 'active' : ''} ${isOut ? 'disabled-variant' : ''}" data-color-name="${escapeHTML(v.name)}" onclick="window.selectV2Color('${escapeHTML(v.name)}', '${vImg}')">
                                        <div class="v2-variant-row-left">
                                            ${vImg
                ? `<div class="v2-variant-thumb" style="position:relative;">${vBadgeHtml}<img src="${vImg}" alt="${escapeHTML(v.name)}"></div>`
                : `<div class="v2-variant-thumb v2-variant-thumb--swatch" style="position:relative;">${vBadgeHtml}<span class="v2-color-dot" style="background-color: ${hex};"></span></div>`
            }
                                            <div class="v2-variant-meta">
                                                <div class="v2-variant-name">
                                                    ${vImg ? `<span class="v2-color-dot v2-color-dot--sm" style="background-color: ${hex};"></span>` : ''}
                                                    <span>${escapeHTML(v.name)}</span>
                                                </div>
                                                <div class="v2-variant-sub ${isOut ? 'is-oos' : ''}">${stockText}</div>
                                            </div>
                                        </div>
                                        <div class="v2-variant-row-right">
                                            ${vEffPrice > 0 ? `<span class="v2-variant-price">${new Intl.NumberFormat('vi-VN').format(vEffPrice)}đ</span>` : ''}
                                            <span class="v2-variant-check" aria-hidden="true">
                                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                                            </span>
                                        </div>
                                    </div>
                                `;
        }).join('')}
                            </div>
                            <button type="button" class="v2-variant-scroll-btn next" onclick="window.scrollV2VariantList(this, 1)" aria-label="Cuộn phải">&#10095;</button>
                        </div>
                    </div>
                ` : ''}

                <!-- Pattern Variants Selector (App-style List / Horizontal Cards) -->
                ${p.patternVariants?.length > 0 ? `
                    <div class="v2-variants-group">
                        <div class="v2-variant-title">
                            <div class="v2-variant-title-left">
                                Chọn họa tiết: <span id="v2-selected-pattern-label">${escapeHTML(selectedPattern || p.patternVariants[0].name)}</span>
                            </div>
                            ${!hasColorVariants ? variantViewToggleHtml : ''}
                        </div>
                        <div class="v2-variant-scroll-wrap ${isHorizVariantView ? 'has-horizontal' : ''}">
                            <button type="button" class="v2-variant-scroll-btn prev" onclick="window.scrollV2VariantList(this, -1)" aria-label="Cuộn trái">&#10094;</button>
                            <div class="v2-pattern-chips v2-variant-list ${isHorizVariantView ? 'is-horizontal' : ''} ${p.patternVariants.length >= 4 ? 'is-two-rows' : ''}">
                            ${p.patternVariants.map((v) => {
            const isActive = v.name === selectedPattern;
            const vImg = v.imageUrl || v.thumbUrl || '';
            const hasStockField = v.stock !== undefined && v.stock !== null && v.stock !== '';
            const vStockNum = hasStockField ? Number(v.stock) : null;
            const isOut = Boolean(v.manualOutOfStock) || Boolean(v.isOutOfStock) || (vStockNum !== null && vStockNum <= 0);
            const vBase = Number(v.price) > 0 ? Number(v.price) : (Number(p.price) || 0);
            const vFsInfo = getProductFlashSaleInfo(p, currentProductId, fsSettingsGlobal, { type: 'pattern', name: v.name });
            const isVFsActive = Boolean(vFsInfo && vFsInfo.isRunning && !vFsInfo.isSoldOut);
            const vFsPrice = (isVFsActive && vFsInfo.salePrice > 0) ? vFsInfo.salePrice : 0;
            const vEffPrice = vFsPrice > 0
                ? vFsPrice
                : (Number(v.salePrice) > 0 ? Number(v.salePrice) : (Number(v.sale) > 0 ? Math.round(vBase * (1 - Number(v.sale) / 100)) : (Number(v.price) > 0 ? Number(v.price) : 0)));
            let vBadgeLabel = '';
            if (isVFsActive) {
                if (vFsInfo.isB2G1) vBadgeLabel = '2+1';
                else if (vFsInfo.isBogo) vBadgeLabel = '1+1';
                else if (vFsPrice > 0 && vBase > vFsPrice) vBadgeLabel = `-${Math.max(1, Math.round((1 - vFsPrice / vBase) * 100))}%`;
                else vBadgeLabel = 'Sale';
            } else if (Number(v.salePrice) > 0 && vBase > Number(v.salePrice)) {
                vBadgeLabel = `-${Math.max(1, Math.round((1 - Number(v.salePrice) / vBase) * 100))}%`;
            } else if (Number(v.sale) > 0) {
                vBadgeLabel = `-${Number(v.sale)}%`;
            }
            const vBadgeHtml = vBadgeLabel
                ? `<span style="position:absolute; top:4px; left:4px; z-index:3; display:inline-flex; align-items:center; background:#111111; color:#FFFFFF; font-size:0.6rem; font-weight:800; padding:1px 6px; border-radius:999px; letter-spacing:0.3px; line-height:1.35; box-shadow:0 1px 4px rgba(0,0,0,0.25); pointer-events:none;">${vBadgeLabel}</span>`
                : '';
            const stockText = isOut ? 'Hết hàng' : (vStockNum !== null ? `Còn ${vStockNum} sản phẩm` : 'Còn hàng');
            return `
                                <div class="v2-pattern-chip v2-variant-row ${isActive ? 'active' : ''} ${isOut ? 'disabled-variant' : ''}" data-pattern-name="${escapeHTML(v.name)}" onclick="window.selectV2Pattern('${escapeHTML(v.name)}', '${vImg}')">
                                    <div class="v2-variant-row-left">
                                        ${vImg
                ? `<div class="v2-variant-thumb" style="position:relative;">${vBadgeHtml}<img src="${vImg}" alt="${escapeHTML(v.name)}"></div>`
                : `<div class="v2-variant-thumb v2-variant-thumb--icon" style="position:relative;">${vBadgeHtml}<i class="ti ti-palette"></i></div>`
            }
                                        <div class="v2-variant-meta">
                                            <div class="v2-variant-name"><span>${escapeHTML(v.name)}</span></div>
                                            <div class="v2-variant-sub ${isOut ? 'is-oos' : ''}">${stockText}</div>
                                        </div>
                                    </div>
                                    <div class="v2-variant-row-right">
                                        ${vEffPrice > 0 ? `<span class="v2-variant-price">${new Intl.NumberFormat('vi-VN').format(vEffPrice)}đ</span>` : ''}
                                        <span class="v2-variant-check" aria-hidden="true">
                                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                                        </span>
                                    </div>
                                </div>
                            `;
        }).join('')}
                            </div>
                            <button type="button" class="v2-variant-scroll-btn next" onclick="window.scrollV2VariantList(this, 1)" aria-label="Cuộn phải">&#10095;</button>
                        </div>
                    </div>
                ` : ''}

                <!-- Combo Variants Selector (App-style List / Horizontal Cards) -->
                ${p.isCombo && p.comboVariants?.length > 1 ? `
                    <div class="v2-variants-group">
                        <div class="v2-variant-title">
                            <div class="v2-variant-title-left">
                                PHÂN LOẠI COMBO: <span id="v2-selected-combo-label">${escapeHTML(selectedComboVariant || p.comboVariants[0].name || 'Combo 1')}</span>
                            </div>
                            ${!hasColorVariants && !hasPatternVariants ? variantViewToggleHtml : ''}
                        </div>
                        <div class="v2-variant-scroll-wrap ${isHorizVariantView ? 'has-horizontal' : ''}">
                            <button type="button" class="v2-variant-scroll-btn prev" onclick="window.scrollV2VariantList(this, -1)" aria-label="Cuộn trái">&#10094;</button>
                            <div class="v2-combo-chips v2-variant-list ${isHorizVariantView ? 'is-horizontal' : ''} ${p.comboVariants.length >= 4 ? 'is-two-rows' : ''}">
                            ${p.comboVariants.map((v, i) => {
            const cName = v.name || `Combo ${i + 1}`;
            const isActive = cName === selectedComboVariant;
            const vImg = v.imageUrl || v.thumbUrl || '';
            const hasStockField = v.stock !== undefined && v.stock !== null && v.stock !== '';
            const vStockNum = hasStockField ? Number(v.stock) : null;
            const isOut = Boolean(v.manualOutOfStock) || Boolean(v.isOutOfStock) || (vStockNum !== null && vStockNum <= 0);
            const vBase = Number(v.price) > 0 ? Number(v.price) : (Number(p.price) || 0);
            const vFsInfo = getProductFlashSaleInfo(p, currentProductId, fsSettingsGlobal, { type: 'combo', name: cName });
            const isVFsActive = Boolean(vFsInfo && vFsInfo.isRunning && !vFsInfo.isSoldOut);
            const vFsPrice = (isVFsActive && vFsInfo.salePrice > 0) ? vFsInfo.salePrice : 0;
            const vEffPrice = vFsPrice > 0
                ? vFsPrice
                : (Number(v.salePrice) > 0 ? Number(v.salePrice) : (Number(v.sale) > 0 ? Math.round(vBase * (1 - Number(v.sale) / 100)) : (Number(v.price) > 0 ? Number(v.price) : 0)));
            let vBadgeLabel = '';
            if (isVFsActive) {
                if (vFsInfo.isB2G1) vBadgeLabel = '2+1';
                else if (vFsInfo.isBogo) vBadgeLabel = '1+1';
                else if (vFsPrice > 0 && vBase > vFsPrice) vBadgeLabel = `-${Math.max(1, Math.round((1 - vFsPrice / vBase) * 100))}%`;
                else vBadgeLabel = 'Sale';
            } else if (Number(v.salePrice) > 0 && vBase > Number(v.salePrice)) {
                vBadgeLabel = `-${Math.max(1, Math.round((1 - Number(v.salePrice) / vBase) * 100))}%`;
            } else if (Number(v.sale) > 0) {
                vBadgeLabel = `-${Number(v.sale)}%`;
            }
            const vBadgeHtml = vBadgeLabel
                ? `<span style="position:absolute; top:4px; left:4px; z-index:3; display:inline-flex; align-items:center; background:#111111; color:#FFFFFF; font-size:0.6rem; font-weight:800; padding:1px 6px; border-radius:999px; letter-spacing:0.3px; line-height:1.35; box-shadow:0 1px 4px rgba(0,0,0,0.25); pointer-events:none;">${vBadgeLabel}</span>`
                : '';
            const stockText = isOut ? 'Hết hàng' : (vStockNum !== null ? `Còn ${vStockNum} bộ` : 'Còn hàng');
            return `
                                    <div class="v2-combo-chip v2-variant-row ${isActive ? 'active' : ''} ${isOut ? 'disabled-variant' : ''}" onclick="window.selectV2Combo(${i})" title="${isOut ? 'Phân loại đã hết hàng' : ''}">
                                        <div class="v2-variant-row-left">
                                            ${vImg
                ? `<div class="v2-variant-thumb" style="position:relative;">${vBadgeHtml}<img src="${vImg}" alt="${escapeHTML(cName)}"></div>`
                : `<div class="v2-variant-thumb v2-variant-thumb--icon" style="position:relative;">${vBadgeHtml}<i class="ti ti-gift"></i></div>`
            }
                                            <div class="v2-variant-meta">
                                                <div class="v2-variant-name"><span>${escapeHTML(cName)}</span></div>
                                                <div class="v2-variant-sub ${isOut ? 'is-oos' : ''}">${stockText}</div>
                                            </div>
                                        </div>
                                        <div class="v2-variant-row-right">
                                            ${vEffPrice > 0 ? `<span class="v2-variant-price">${new Intl.NumberFormat('vi-VN').format(vEffPrice)}đ</span>` : ''}
                                            <span class="v2-variant-check" aria-hidden="true">
                                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                                            </span>
                                        </div>
                                    </div>
                                `;
        }).join('')}
                            </div>
                            <button type="button" class="v2-variant-scroll-btn next" onclick="window.scrollV2VariantList(this, 1)" aria-label="Cuộn phải">&#10095;</button>
                        </div>
                    </div>
                ` : ''}

                <!-- Stock Status & Size Guide -->
                <div class="v2-meta-utility-row">
                    <div id="v2-stock-status" class="v2-stock-status">
                        <span class="v2-stock-dot"></span>
                        <span>Đang kiểm tra kho...</span>
                    </div>
                    <button type="button" class="v2-size-guide-btn" onclick="window.openV2SizeGuide()">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.3 8.7 8.7 21.3c-1 1-2.5 1-3.4 0l-2.6-2.6c-1-1-1-2.5 0-3.4L15.3 2.7c1-1 2.5-1 3.4 0l2.6 2.6c1 1 1 2.5 0 3.4Z"/><path d="m14.5 3.5 2 2"/><path d="m11.5 6.5 2 2"/><path d="m8.5 9.5 2 2"/><path d="m5.5 12.5 2 2"/></svg>
                        <span>Thước đo kích thước</span>
                    </button>
                </div>

                <!-- Quantity Stepper & Buttons Grid -->
                <div class="v2-actions-wrap">
                    <div class="v2-qty-row">
                        <span style="font-size: 0.88rem; font-weight: 600; color: #444;">Số lượng:</span>
                        <div class="v2-stepper">
                            <button type="button" class="v2-stepper-btn" onclick="const input = document.getElementById('v2-qty-input'); if(parseInt(input.value) > 1) input.stepDown();">&minus;</button>
                            <input type="number" id="v2-qty-input" class="v2-stepper-input" value="1" min="1" max="99" readonly>
                            <button type="button" class="v2-stepper-btn" onclick="document.getElementById('v2-qty-input').stepUp();">&plus;</button>
                        </div>
                    </div>

                    <div class="v2-buttons-grid">
                        <button type="button" id="v2-btn-buy-now" class="v2-btn-buy-now">
                            Mua ngay
                        </button>
                        <button type="button" id="v2-btn-add-cart" class="v2-btn-add-cart">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
                            Giỏ hàng
                        </button>
                        <button type="button" id="v2-btn-fav" class="v2-icon-btn ${isFav ? 'active' : ''}" onclick="window.toggleV2Favorite()" title="Lưu yêu thích">
                            <svg viewBox="0 0 24 24" width="20" height="20" fill="${isFav ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l8.82-8.82 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
                        </button>
                        <button type="button" class="v2-icon-btn" onclick="window.shareV2Product()" title="Chia sẻ">
                            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13"/></svg>
                        </button>
                    </div>

                    <!-- Restock button -->
                    <button type="button" id="v2-btn-restock" class="btn-notify-restock" onclick="window.openRestockModal()" style="display: none; width: 100%; margin-top: 4px; padding: 10px 18px; background: #fffbeb; border: 1px dashed #d97706; color: #b45309; border-radius: 999px; font-weight: 600; font-size: 0.88rem; align-items: center; justify-content: center; gap: 6px; cursor: pointer;">
                        <i class="ti ti-bell"></i> Nhận thông báo khi có hàng lại
                    </button>
                </div>

                <!-- Sleek Coupon Pill Trigger -->
                <div class="v2-coupon-pill-trigger" onclick="document.getElementById('v2-coupons-modal').classList.add('active')">
                    <span style="display: flex; align-items: center; gap: 6px; font-weight: 600; color: #333;">
                        <i class="ti ti-tag"></i> Ưu đãi & Voucher khả dụng
                    </span>
                    <span style="color: #000000; font-weight: 600;">Xem mã &rsaquo;</span>
                </div>
            </div>
        `;
        initV2VariantHorizontalScroll();

        // 2. RENDER STRUCTURED TABS (Mô tả, Thông số & An toàn, Bảo quản, Đánh giá)
        // Tab 1: Description
        const descContentEl = document.getElementById('v2-tab-desc-content');
        if (descContentEl) {
            descContentEl.innerHTML = p.description ? p.description : '<p>Sản phẩm gốm sứ thủ công nghệ thuật được tạo tác tỉ mỉ bởi nghệ nhân Tiệm Nhà Gốm.</p>';
        }

        if (p.isCombo && p.comboVariants?.[0]?.items) {
            const comboContentEl = document.getElementById('v2-tab-combo-content');
            if (comboContentEl) {
                comboContentEl.innerHTML = `
                    <h4 style="font-family: var(--v2-font-serif); font-size: 1.2rem; color: #222; margin-bottom: 12px;">Sản phẩm trong combo:</h4>
                    ${window.renderComboItemsHTML(p.comboVariants[0].items)}
                `;
                comboContentEl.style.display = 'block';
            }
        }

        // Tab 2: Specs & Safety Box (Phương án 2: Metric Tiles - Thẻ Ô Vuông Trực Quan)
        const specsContentEl = document.getElementById('v2-tab-specs-content');
        if (specsContentEl) {
            const tiles = [];

            // 1. Chất liệu
            tiles.push(`
                <div class="product-spec-tile">
                    <div class="spec-tile-icon"><i class="ti ti-cup"></i></div>
                    <div class="spec-tile-label">Chất liệu</div>
                    <div class="spec-tile-value">${p.details?.material || 'Gốm men bóng'}</div>
                </div>
            `);

            // 2. Kích thước
            if (p.dimensions && (p.dimensions.length || p.dimensions.width || p.dimensions.height)) {
                const dimStr = [p.dimensions.length, p.dimensions.width, p.dimensions.height].filter(Boolean).join(' &times; ');
                tiles.push(`
                    <div class="product-spec-tile">
                        <div class="spec-tile-icon"><i class="ti ti-ruler"></i></div>
                        <div class="spec-tile-label">Kích thước (cm)</div>
                        <div class="spec-tile-value">${dimStr}</div>
                    </div>
                `);
            }

            // 3. Dung tích
            if (p.specs?.capacity) {
                tiles.push(`
                    <div class="product-spec-tile">
                        <div class="spec-tile-icon"><i class="ti ti-droplet"></i></div>
                        <div class="spec-tile-label">Dung tích</div>
                        <div class="spec-tile-value highlight">${p.specs.capacity} ml</div>
                    </div>
                `);
            }

            // 4. Trọng lượng
            if (p.specs?.weight) {
                tiles.push(`
                    <div class="product-spec-tile">
                        <div class="spec-tile-icon"><i class="ti ti-scale"></i></div>
                        <div class="spec-tile-label">Trọng lượng</div>
                        <div class="spec-tile-value">${p.specs.weight} g</div>
                    </div>
                `);
            }

            // 5. Xuất xứ
            if (p.details?.origin) {
                tiles.push(`
                    <div class="product-spec-tile">
                        <div class="spec-tile-icon"><i class="ti ti-map-pin"></i></div>
                        <div class="spec-tile-label">Xuất xứ</div>
                        <div class="spec-tile-value">${p.details.origin}</div>
                    </div>
                `);
            }

            specsContentEl.innerHTML = `
                <div class="product-specs-box" style="margin: 0; max-width: 650px;">
                    <div class="product-specs-header">
                        <div class="product-specs-title">
                            <i class="ti ti-clipboard-list" style="color: #111111; font-size: 1.05rem;"></i>
                            <span>Thông số sản phẩm</span>
                        </div>
                        <span class="product-specs-subtitle">Chế tác thủ công</span>
                    </div>

                    <div class="product-specs-tiles-grid">
                        ${tiles.join('')}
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
            `;
        }

        // Tab 4: Reviews (Real Firestore Reviews tied to User Account)
        initWebProductReviews(currentProductId, p);

        // 3. RENDER COUPONS IN MODAL
        const couponsListEl = document.getElementById('v2-coupons-list');
        if (couponsListEl && snapCoupons) {
            let couponsHtml = '';
            snapCoupons.forEach(docSnap => {
                const c = docSnap.data();
                if (c.expiryDate && new Date(c.expiryDate) < new Date()) return;
                const effUid = sessionStorage.getItem('tng_effective_uid') || auth.currentUser?.uid;
                if (c.assignedTo && (!auth.currentUser || (c.assignedTo !== auth.currentUser.uid && c.assignedTo !== effUid))) return;
                if (c.assignedBy || c.forNewCustomerOnly) return;
                const valueStr = c.type === 'percent' ? `${c.value}%` : `${new Intl.NumberFormat('vi-VN').format(c.value)}đ`;
                couponsHtml += `
                    <div style="display: flex; justify-content: space-between; align-items: center; background: #fafafa; padding: 12px; border-radius: 8px; border: 1px solid #eee;">
                        <div>
                            <div style="display: flex; align-items: center; gap: 8px;">
                                <code style="font-weight: 700; color: #c0392b; background: #fff; padding: 2px 6px; border: 1px dashed #c0392b; border-radius: 4px;">${docSnap.id}</code>
                                <span style="font-weight: 600; font-size: 0.85rem;">Giảm ${valueStr}</span>
                            </div>
                            <div style="font-size: 0.75rem; color: #666; margin-top: 4px;">Đơn tối thiểu ${new Intl.NumberFormat('vi-VN').format(c.minOrder || 0)}đ</div>
                        </div>
                        <button type="button" class="btn-minimal" style="padding: 4px 12px; font-size: 0.78rem; cursor: pointer; border-radius: 999px; border: 1px solid #333;" onclick="navigator.clipboard.writeText('${docSnap.id}'); showToast('Đã sao chép mã ${docSnap.id}!');">Sao chép</button>
                    </div>
                `;
            });
            couponsListEl.innerHTML = couponsHtml || '<p style="color: #666; text-align: center;">Hiện không có mã giảm giá công khai nào.</p>';
        }

        // 4. SYNC STICKY BOTTOM BAR DATA
        const stickyName = document.getElementById('v2-sticky-name');
        const stickyThumb = document.getElementById('v2-sticky-thumb');
        if (stickyName) stickyName.innerText = p.name;
        if (stickyThumb) stickyThumb.src = allImages[currentIndex] || p.imageUrl;

        // 5. ATTACH BUY & CART EVENTS
        const handleAddCart = async (redirect = false) => {
            if (!auth.currentUser) {
                showToast("Bạn cần đăng nhập để mua sản phẩm!", "error");
                setTimeout(() => window.location.href = '../login/', 800);
                return;
            }

            const qty = parseInt(document.getElementById('v2-qty-input')?.value || 1);
            const { currentPrice } = getEffectiveVariantPrice();
            const mainImg = document.getElementById('v2-main-img');

            await addToCart({
                id: currentProductId,
                name: p.name,
                price: currentPrice,
                image: mainImg?.src || p.imageUrl,
                quantity: qty,
                color: selectedColor || null,
                pattern: selectedPattern || null,
                comboVariant: selectedComboVariant || null,
                variant: [selectedComboVariant, selectedColor, selectedPattern].filter(Boolean).join(' / ') || null,
                category: p.category
            }, {
                sourceEl: mainImg || document.getElementById('v2-btn-add-cart'),
                skipDrawer: redirect
            });

            if (redirect) {
                window.location.href = '../cart/';
            }
        };

        const addCartBtn = document.getElementById('v2-btn-add-cart');
        const buyNowBtn = document.getElementById('v2-btn-buy-now');
        const stickyCartBtn = document.getElementById('v2-sticky-add-cart');
        const stickyBuyBtn = document.getElementById('v2-sticky-buy-now');

        if (addCartBtn) addCartBtn.onclick = () => handleAddCart(false);
        if (stickyCartBtn) stickyCartBtn.onclick = () => handleAddCart(false);
        if (buyNowBtn) buyNowBtn.onclick = () => handleAddCart(true);
        if (stickyBuyBtn) stickyBuyBtn.onclick = () => handleAddCart(true);

        // Update initial price & stock displays
        updatePriceDisplay();
        updateStockDisplay();

        // 6. FETCH RELATED & RECENTLY VIEWED PRODUCTS
        fetchRelatedProductsV2(productId, p.category);
        fetchRecentlyViewedV2(productId);
        renderDecorMatchRecommendations(p, 'ai-decor-match-container');

    } catch (err) {
        console.error("Lỗi khi tải chi tiết sản phẩm V2:", err);
        container.innerHTML = `<p style="text-align: center; color: #ef4444; padding: 4rem;">Đã có lỗi xảy ra: ${err.message}</p>`;
    }
}

// Fetch related products
async function fetchRelatedProductsV2(currentId, category) {
    const sec = document.getElementById('related-products-section');
    const grid = document.getElementById('related-product-grid');
    if (!sec || !grid) return;

    try {
        const q = query(collection(db, "products"), where("category", "==", category), limit(9));
        const snap = await getDocs(q);
        let html = ''; let count = 0;
        const targetLink = window.location.pathname.includes('detail-test.html') ? '/product/detail-test.html' : '../product/index.html';
        snap.forEach(d => {
            if (d.id !== currentId && count < 8 && !d.data().isHidden && !d.data().isOnlyEvent) {
                html += renderProductCardWithVariants(d.data(), d.id, [], targetLink);
                count++;
            }
        });

        if (html) {
            grid.innerHTML = html;
            sec.style.display = 'block';
        }
    } catch (e) {
        console.warn("Lỗi tải sản phẩm liên quan:", e);
    }
}

// Fetch recently viewed
async function fetchRecentlyViewedV2(currentId) {
    const sec = document.getElementById('recently-viewed-section');
    const grid = document.getElementById('recently-viewed-grid');
    if (!sec || !grid) return;

    const history = JSON.parse(localStorage.getItem('viewed_products')) || [];
    const ids = history.map(it => typeof it === 'string' ? it : it.id).filter(id => id !== currentId).slice(0, 4);

    if (ids.length === 0) return;

    try {
        let html = ''; let count = 0;
        const targetLink = window.location.pathname.includes('detail-test.html') ? '/product/detail-test.html' : '../product/index.html';
        for (const id of ids) {
            const snap = await getDoc(doc(db, "products", id));
            if (snap.exists() && !snap.data().isHidden) {
                html += renderProductCardWithVariants(snap.data(), id, [], targetLink);
            }
        }
        if (html) {
            grid.innerHTML = html;
            sec.style.display = 'block';
        }
    } catch (e) {
        console.warn("Lỗi tải lịch sử xem:", e);
    }
}

// Restock alert modal
window.openRestockModal = () => {
    let modal = document.getElementById('restock-alert-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'restock-alert-modal';
        modal.className = 'modal';
        document.body.appendChild(modal);
    }

    const selectedVariantName = [selectedComboVariant, selectedColor, selectedPattern].filter(Boolean).join(' / ') || 'Tiêu chuẩn';

    modal.innerHTML = `
        <div class="modal-content" style="max-width: 440px; padding: 24px; border-radius: 12px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px;">
                <h4 style="margin: 0; font-family: var(--v2-font-serif); font-size: 1.25rem;">Nhận tin khi có hàng lại</h4>
                <button type="button" class="close-modal" onclick="this.closest('.modal').classList.remove('active')" style="background: none; border: none; font-size: 1.5rem; cursor: pointer;">&times;</button>
            </div>
            <p style="font-size: 0.85rem; color: #64748b; margin-top: 0; margin-bottom: 12px;">
                Sản phẩm <strong>${escapeHTML(currentProductData?.name || '')}</strong> (${escapeHTML(selectedVariantName)}) hiện đang tạm hết. Tiệm sẽ thông báo ngay cho bạn khi có hàng đợt mới.
            </p>
            <form onsubmit="window.submitRestockAlert(event)">
                <div style="margin-bottom: 12px;">
                    <label style="display: block; font-size: 0.82rem; font-weight: 600; color: #334155; margin-bottom: 4px;">Họ và tên</label>
                    <input type="text" id="restock-name" placeholder="Tên của bạn..." style="width: 100%; padding: 8px 12px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 0.88rem; box-sizing: border-box;">
                </div>
                <div style="margin-bottom: 14px;">
                    <label style="display: block; font-size: 0.82rem; font-weight: 600; color: #334155; margin-bottom: 4px;">Số điện thoại / Zalo <span style="color: #ef4444;">*</span></label>
                    <input type="tel" id="restock-phone" required placeholder="Số điện thoại nhận tin..." style="width: 100%; padding: 8px 12px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 0.88rem; box-sizing: border-box;">
                </div>
                <button type="submit" class="v2-btn-buy-now" style="width: 100%; justify-content: center;">Đăng ký nhận thông báo</button>
            </form>
        </div>
    `;
    modal.classList.add('active');
};

window.submitRestockAlert = async (e) => {
    e.preventDefault();
    const phone = document.getElementById('restock-phone')?.value.trim();
    const name = document.getElementById('restock-name')?.value.trim();

    if (!phone) {
        showToast("Vui lòng nhập số điện thoại hoặc Zalo!", "error");
        return;
    }

    try {
        await addDoc(collection(db, "restock_alerts"), {
            productId: currentProductId,
            productName: currentProductData?.name || '',
            variant: [selectedComboVariant, selectedColor, selectedPattern].filter(Boolean).join(' / ') || 'Tiêu chuẩn',
            customerName: name || 'Khách hàng',
            phone,
            createdAt: serverTimestamp(),
            status: "pending"
        });
        showToast("Đã đăng ký! Tiệm sẽ liên hệ khi sản phẩm về đợt mới nhé.");
        document.getElementById('restock-alert-modal')?.classList.remove('active');
    } catch (err) {
        showToast("Lỗi gửi thông tin: " + err.message, "error");
    }
};

// Initialization
document.addEventListener('DOMContentLoaded', () => {
    initHeader('../', async (user) => {
        if (user) {
            try {
                const adminSnap = await getDoc(doc(db, "admins", user.uid));
                isAdmin = adminSnap.exists();
            } catch (e) { }
        }
        initTabs();
        initStickyBar();
        fetchProductDetailV2();
    });
});


// =========================================================================
// HỆ THỐNG ĐÁNH GIÁ SẢN PHẨM TRÊN WEB (MONOCHROME BLACK & WHITE STANDARD)
// Đồng bộ 100% Firestore collection `reviews` với Mobile App & Admin Dashboard
// =========================================================================
const WEB_REVIEW_RATING_LABELS = {
    1: 'Rất tệ',
    2: 'Tệ',
    3: 'Bình thường',
    4: 'Tốt',
    5: 'Tuyệt vời'
};

const WEB_REVIEW_CRITERIA_META = [
    { key: 'ceramicQuality', label: 'Chất liệu & Hoàn thiện', map: { 1: 'Kém', 2: 'Tạm ổn', 3: 'Khá tốt', 4: 'Rất đẹp', 5: 'Xuất sắc' } },
    { key: 'packaging', label: 'Đóng gói & Giao hàng', map: { 1: 'Sơ sài', 2: 'Bình thường', 3: 'Cẩn thận', 4: 'Chỉn chu', 5: 'Rất hài lòng' } },
    { key: 'appearance', label: 'Xứng đáng với giá tiền', map: { 1: 'Chưa xứng', 2: 'Tạm ổn', 3: 'Hợp lý', 4: 'Rất đáng mua', 5: 'Quá hời' } }
];

function renderWebStarsHtml(score, size = 15) {
    const rounded = Math.round(Number(score) || 0);
    let html = '';
    for (let i = 1; i <= 5; i++) {
        html += `<i class="ti ${i <= rounded ? 'ti-star-filled' : 'ti-star'}" style="font-size:${size}px; color:${i <= rounded ? '#f59e0b' : '#d4d4d8'};"></i>`;
    }
    return html;
}

function formatWebReviewRelativeTime(tsMs) {
    const diffSec = Math.max(1, Math.floor((Date.now() - (Number(tsMs) || Date.now())) / 1000));
    if (diffSec < 60) return 'Vừa xong';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin} phút trước`;
    const diffHour = Math.floor(diffMin / 60);
    if (diffHour < 24) return `${diffHour} giờ trước`;
    const diffDay = Math.floor(diffHour / 24);
    if (diffDay < 30) return `${diffDay} ngày trước`;
    const d = new Date(tsMs);
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function injectWebReviewStylesOnce() {
    if (document.getElementById('tng-web-reviews-style')) return;
    const style = document.createElement('style');
    style.id = 'tng-web-reviews-style';
    style.textContent = `
        .tng-rv-wrap { max-width: 980px; margin: 0 auto; font-family: var(--font-serif, inherit); color: #111; }
        .tng-rv-summary { display: grid; grid-template-columns: 200px 1fr 270px; gap: 24px; padding: 24px; background: #fff; border: 1px solid #e4e4e7; border-radius: 16px; margin-bottom: 20px; align-items: center; }
        .tng-rv-score-col { text-align: center; border-right: 1px solid #e4e4e7; padding-right: 20px; }
        .tng-rv-score-big { font-size: 2.75rem; font-weight: 700; color: #000; line-height: 1; }
        .tng-rv-score-big span { font-size: 1.1rem; color: #71717a; font-weight: 500; }
        .tng-rv-write-btn { margin-top: 14px; background: #000; color: #fff; border: none; border-radius: 999px; padding: 10px 22px; font-size: 0.88rem; font-weight: 700; cursor: pointer; transition: opacity 0.2s; }
        .tng-rv-write-btn:hover { opacity: 0.85; }
        .tng-rv-bars { display: flex; flex-direction: column; gap: 7px; }
        .tng-rv-bar-row { display: flex; align-items: center; gap: 10px; font-size: 0.84rem; color: #3f3f46; }
        .tng-rv-bar-track { flex: 1; height: 7px; background: #f4f4f5; border-radius: 999px; overflow: hidden; }
        .tng-rv-bar-fill { height: 100%; background: #111; border-radius: 999px; transition: width 0.3s; }
        .tng-rv-exp-col { border-left: 1px solid #e4e4e7; padding-left: 20px; }
        .tng-rv-exp-title { font-size: 0.92rem; font-weight: 700; color: #000; margin-bottom: 10px; }
        .tng-rv-exp-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; font-size: 0.82rem; color: #3f3f46; }
        .tng-rv-filters { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 18px; }
        .tng-rv-filter-pill { padding: 7px 15px; border-radius: 999px; border: 1px solid #d4d4d8; background: #fff; color: #18181b; font-size: 0.84rem; font-weight: 600; cursor: pointer; transition: all 0.15s; }
        .tng-rv-filter-pill.active { background: #000; color: #fff; border-color: #000; }
        .tng-rv-list { display: flex; flex-direction: column; gap: 14px; }
        .tng-rv-card { padding: 18px 20px; background: #fff; border: 1px solid #e4e4e7; border-radius: 14px; }
        .tng-rv-card-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
        .tng-rv-user { display: flex; align-items: center; gap: 10px; }
        .tng-rv-avatar { width: 38px; height: 38px; border-radius: 50%; background: #f4f4f5; color: #111; font-weight: 700; display: flex; align-items: center; justify-content: center; font-size: 0.95rem; border: 1px solid #e4e4e7; }
        .tng-rv-verified { display: inline-flex; align-items: center; gap: 5px; font-size: 0.78rem; font-weight: 600; color: #18181b; background: #f4f4f5; padding: 3px 10px; border-radius: 999px; margin: 6px 0 8px; }
        .tng-rv-tags { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
        .tng-rv-tag { font-size: 0.76rem; color: #52525b; background: #f7f6f2; border: 1px solid #e4e4e7; padding: 3px 10px; border-radius: 6px; }
        .tng-rv-photos { display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap; }
        .tng-rv-photo { width: 74px; height: 74px; object-fit: cover; border-radius: 10px; border: 1px solid #e4e4e7; cursor: pointer; }
        .tng-rv-modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.55); z-index: 9999; display: none; align-items: center; justify-content: center; padding: 16px; }
        .tng-rv-modal-backdrop.open { display: flex; }
        .tng-rv-modal { background: #fff; border-radius: 18px; max-width: 560px; width: 100%; max-height: 90vh; display: flex; flex-direction: column; overflow: hidden; position: relative; box-shadow: 0 20px 50px rgba(0,0,0,0.2); font-family: var(--font-serif, inherit); color: #111; }
        .tng-rv-modal-head { display: flex; align-items: center; justify-content: space-between; padding: 18px 24px 14px; border-bottom: 1px solid #f4f4f5; flex-shrink: 0; }
        .tng-rv-modal-body { flex: 1; overflow-y: auto; padding: 16px 24px 12px; }
        .tng-rv-modal-foot { padding: 14px 24px 20px; border-top: 1px solid #f4f4f5; background: #fff; flex-shrink: 0; }
        .tng-rv-modal button, .tng-rv-modal input, .tng-rv-modal textarea { font-family: var(--font-serif, inherit); }
        .tng-rv-star-pick-row { display: flex; justify-content: space-between; gap: 6px; margin: 12px 0 18px; }
        .tng-rv-star-pick { flex: 1; text-align: center; cursor: pointer; padding: 8px 4px; border-radius: 10px; border: 1px solid transparent; background: #fafafa; }
        .tng-rv-star-pick.active { border-color: #111; background: #f4f4f5; }
        .tng-rv-textarea { width: 100%; min-height: 104px; padding: 14px; border-radius: 14px; border: 1px solid #d4d4d8; background: #fafafa; font-family: var(--font-serif, inherit); font-size: 0.94rem; line-height: 1.55; color: #111; resize: vertical; outline: none; box-sizing: border-box; }
        .tng-rv-textarea::placeholder { font-family: var(--font-serif, inherit); color: #8c8c94; }
        .tng-rv-textarea:focus { border-color: #000; background: #fff; }
        @media (max-width: 820px) {
            .tng-rv-summary { grid-template-columns: 1fr; }
            .tng-rv-score-col { border-right: none; border-bottom: 1px solid #e4e4e7; padding-right: 0; padding-bottom: 16px; }
            .tng-rv-exp-col { border-left: none; border-top: 1px solid #e4e4e7; padding-left: 0; padding-top: 14px; }
        }
    `;
    document.head.appendChild(style);
}

async function initWebProductReviews(productId, productData) {
    const container = document.getElementById('v2-reviews-container');
    if (!container || !productId) return;
    injectWebReviewStylesOnce();

    let allReviews = [];
    let currentFilter = 'all';

    async function loadReviews() {
        try {
            const q = query(collection(db, 'reviews'), where('productId', '==', productId));
            const snap = await getDocs(q);
            const list = [];
            snap.forEach((docSnap) => {
                const d = docSnap.data() || {};
                if (d.status === 'hidden') return;
                const ts = Number(d.createdAtMs) || (d.createdAt?.toDate ? d.createdAt.toDate().getTime() : Date.now());
                list.push({
                    id: docSnap.id,
                    ...d,
                    rating: Math.min(5, Math.max(1, Number(d.rating || 5))),
                    images: Array.isArray(d.images) ? d.images : [],
                    createdAtMs: ts
                });
            });
            list.sort((a, b) => b.createdAtMs - a.createdAtMs);
            allReviews = list;
        } catch (err) {
            console.warn('Lỗi tải đánh giá sản phẩm trên Web:', err);
            allReviews = [];
        }
        const tabCountEl = document.getElementById('v2-tab-review-count');
        if (tabCountEl) tabCountEl.innerText = String(allReviews.length);
        renderReviewsUI();
    }

    function renderReviewsUI() {
        const total = allReviews.length;
        const counts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
        let sum = 0;
        const critSums = { ceramicQuality: 0, packaging: 0, appearance: 0 };
        let critCount = 0;

        allReviews.forEach((r) => {
            const star = Math.min(5, Math.max(1, Math.round(r.rating)));
            counts[star]++;
            sum += star;
            if (r.criteria) {
                critSums.ceramicQuality += Number(r.criteria.ceramicQuality || star);
                critSums.packaging += Number(r.criteria.packaging || star);
                critSums.appearance += Number(r.criteria.appearance || star);
                critCount++;
            }
        });

        const avg = total > 0 ? (sum / total).toFixed(1) : null;
        // Đồng bộ lại aggregateRating trong JSON-LD theo số đánh giá thực tế từ Firestore
        try {
            const schemaEl = document.getElementById('product-schema');
            if (schemaEl && schemaEl.textContent) {
                const parsed = JSON.parse(schemaEl.textContent);
                const prodObj = Array.isArray(parsed) ? parsed.find(x => x && x['@type'] === 'Product') : parsed;
                if (prodObj) {
                    if (total > 0 && avg) {
                        prodObj.aggregateRating = {
                            "@type": "AggregateRating",
                            "ratingValue": avg,
                            "bestRating": "5",
                            "worstRating": "1",
                            "reviewCount": String(total)
                        };
                    } else {
                        delete prodObj.aggregateRating;
                    }
                    schemaEl.textContent = JSON.stringify(parsed);
                }
            }
        } catch (_) {}
        const avgDisplay = avg || '5.0';
        const filtered = allReviews.filter((r) => {
            if (currentFilter === 'photos') return r.images.length > 0;
            if (currentFilter === 'verified') return Boolean(r.verifiedPurchase);
            if (['5', '4', '3', '2', '1'].includes(currentFilter)) return Math.round(r.rating) === Number(currentFilter);
            return true;
        });

        const currentUid = sessionStorage.getItem('tng_effective_uid') || auth.currentUser?.uid || '';

        const filtersDef = [
            { id: 'all', label: 'Tất cả' },
            { id: 'photos', label: 'Có hình ảnh' },
            { id: 'verified', label: 'Đã mua hàng' },
            { id: '5', label: '5 sao' },
            { id: '4', label: '4 sao' },
            { id: '3', label: '3 sao' },
            { id: '2', label: '2 sao' },
            { id: '1', label: '1 sao' }
        ];

        container.innerHTML = `
            <div class="tng-rv-wrap">
                <div class="tng-rv-summary">
                    <div class="tng-rv-score-col">
                        <div class="tng-rv-score-big">${avgDisplay}<span>/5</span></div>
                        <div style="margin: 6px 0;">${renderWebStarsHtml(total > 0 ? Number(avgDisplay) : 5, 17)}</div>
                        <div style="font-size: 0.84rem; color: #71717a;">${total} lượt đánh giá</div>
                        <button type="button" id="tng-open-review-modal-btn" class="tng-rv-write-btn">Viết đánh giá</button>
                    </div>
                    <div class="tng-rv-bars">
                        ${[5, 4, 3, 2, 1].map((star) => {
                            const c = counts[star] || 0;
                            const pct = total > 0 ? Math.round((c / total) * 100) : 0;
                            return `
                                <div class="tng-rv-bar-row">
                                    <span style="width: 28px; font-weight: 600;">${star} ★</span>
                                    <div class="tng-rv-bar-track"><div class="tng-rv-bar-fill" style="width:${pct}%"></div></div>
                                    <span style="width: 72px; text-align: right; color: #71717a;">${c} đánh giá</span>
                                </div>
                            `;
                        }).join('')}
                    </div>
                    <div class="tng-rv-exp-col">
                        <div class="tng-rv-exp-title">Đánh giá theo trải nghiệm</div>
                        ${WEB_REVIEW_CRITERIA_META.map((m) => {
                            const val = total > 0 ? ((critCount > 0 ? critSums[m.key] / critCount : sum / total)).toFixed(1) : '5.0';
                            return `
                                <div class="tng-rv-exp-row">
                                    <span>${m.label}</span>
                                    <span style="display:inline-flex; align-items:center; gap:5px; white-space:nowrap;">
                                        ${renderWebStarsHtml(Number(val), 13)}
                                        <strong style="color:#000;">${val}/5</strong>
                                    </span>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>

                <div class="tng-rv-filters">
                    <span style="font-weight: 700; font-size: 0.92rem; margin-right: 6px;">Lọc đánh giá theo</span>
                    ${filtersDef.map((f) => `
                        <button type="button" class="tng-rv-filter-pill ${currentFilter === f.id ? 'active' : ''}" data-rv-filter="${f.id}">
                            ${f.label}
                        </button>
                    `).join('')}
                </div>

                <div class="tng-rv-list">
                    ${filtered.length === 0 ? `
                        <div style="text-align: center; padding: 36px 20px; background: #fff; border: 1px solid #e4e4e7; border-radius: 14px; color: #71717a;">
                            Chưa có đánh giá nào phù hợp. Hãy là người đầu tiên chia sẻ trải nghiệm về sản phẩm này nhé!
                        </div>
                    ` : filtered.map((r) => {
                        const initial = escapeHTML((r.userName || 'K').trim().charAt(0).toUpperCase());
                        const canDelete = isAdmin || (auth.currentUser && (r.userId === auth.currentUser.uid || (currentUid && r.userId === currentUid)));
                        return `
                            <div class="tng-rv-card">
                                <div class="tng-rv-card-head">
                                    <div class="tng-rv-user">
                                        <div class="tng-rv-avatar">${initial}</div>
                                        <div>
                                            <div style="font-weight: 700; font-size: 0.94rem; color: #000;">${escapeHTML(r.userName || 'Khách hàng')}</div>
                                            <div style="display:flex; align-items:center; gap:8px; margin-top:2px;">
                                                <span>${renderWebStarsHtml(r.rating, 14)}</span>
                                                <strong style="font-size:0.82rem; color:#18181b;">${WEB_REVIEW_RATING_LABELS[Math.round(r.rating)] || 'Tuyệt vời'}</strong>
                                            </div>
                                        </div>
                                    </div>
                                    <div style="display:flex; align-items:center; gap:10px;">
                                        <span style="font-size: 0.78rem; color: #71717a;">${formatWebReviewRelativeTime(r.createdAtMs)}</span>
                                        ${canDelete ? `<button type="button" data-delete-rv="${r.id}" style="border:1px solid #e4e4e7; background:#fff; color:#71717a; border-radius:999px; padding:4px 10px; font-size:0.75rem; cursor:pointer;">Xóa</button>` : ''}
                                    </div>
                                </div>
                                ${r.verifiedPurchase ? `<div class="tng-rv-verified"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1.2 14.2L6.6 12l1.41-1.41 2.79 2.78 5.59-5.59L17.8 9.2l-7 7z"/></svg> Đã mua hàng tại Tiệm Nhà Gốm</div>` : ''}
                                ${r.criteria ? `
                                    <div class="tng-rv-tags">
                                        ${WEB_REVIEW_CRITERIA_META.map((m) => {
                                            const score = Number(r.criteria[m.key] || r.rating);
                                            return `<span class="tng-rv-tag">${m.label}: <strong>${m.map[score] || `${score}★`}</strong></span>`;
                                        }).join('')}
                                    </div>
                                ` : ''}
                                <div style="font-size: 0.92rem; line-height: 1.6; color: #27272a; white-space: pre-wrap;">${escapeHTML(r.comment || '')}</div>
                                ${r.images.length > 0 ? `
                                    <div class="tng-rv-photos">
                                        ${r.images.map((url) => `<img src="${escapeHTML(url)}" class="tng-rv-photo" alt="Ảnh đánh giá" onclick="window.open('${escapeHTML(url)}','_blank')">`).join('')}
                                    </div>
                                ` : ''}
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        `;

        container.querySelectorAll('[data-rv-filter]').forEach((btn) => {
            btn.addEventListener('click', () => {
                currentFilter = btn.getAttribute('data-rv-filter') || 'all';
                renderReviewsUI();
            });
        });

        container.querySelectorAll('[data-delete-rv]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const rvId = btn.getAttribute('data-delete-rv');
                if (!rvId || !confirm('Bạn có chắc muốn xóa đánh giá này?')) return;
                try {
                    await deleteDoc(doc(db, 'reviews', rvId));
                    allReviews = allReviews.filter((x) => x.id !== rvId);
                    const tabCountEl = document.getElementById('v2-tab-review-count');
                    if (tabCountEl) tabCountEl.innerText = String(allReviews.length);
                    renderReviewsUI();
                    showToast('Đã xóa đánh giá');
                } catch (err) {
                    showToast('Không thể xóa đánh giá này', 'error');
                }
            });
        });

        const openBtn = document.getElementById('tng-open-review-modal-btn');
        if (openBtn) {
            openBtn.addEventListener('click', () => {
                if (!auth.currentUser) {
                    showToast('Vui lòng đăng nhập để viết đánh giá sản phẩm!', 'error');
                    setTimeout(() => { window.location.href = '../login/'; }, 700);
                    return;
                }
                openWebReviewModal();
            });
        }
    }

    function openWebReviewModal() {
        let backdrop = document.getElementById('tng-web-review-modal-backdrop');
        if (backdrop) backdrop.remove();

        let selectedRating = 5;
        const selectedCriteria = { ceramicQuality: 5, packaging: 5, appearance: 5 };
        let selectedFiles = [];

        backdrop = document.createElement('div');
        backdrop.id = 'tng-web-review-modal-backdrop';
        backdrop.className = 'tng-rv-modal-backdrop open';
        backdrop.innerHTML = `
            <div class="tng-rv-modal">
                <div class="tng-rv-modal-head">
                    <h3 style="margin:0; font-size:1.15rem; font-weight:700; color:#000;">Đánh giá & nhận xét</h3>
                    <button type="button" id="tng-rv-close-btn" style="background:none; border:none; font-size:1.4rem; cursor:pointer; color:#52525b;">&times;</button>
                </div>
                <div class="tng-rv-modal-body">
                <div style="display:flex; align-items:center; gap:12px; padding:10px 12px; background:#f7f6f2; border-radius:12px; margin-bottom:16px;">
                    <img src="${escapeHTML(productData?.imageUrl || '../Asset/icons/favicon.png')}" style="width:48px; height:48px; object-fit:cover; border-radius:8px;">
                    <strong style="font-size:0.95rem; color:#000;">${escapeHTML(productData?.name || 'Sản phẩm')}</strong>
                </div>

                <div style="font-weight:700; font-size:0.9rem; color:#000;">Đánh giá chung</div>
                <div class="tng-rv-star-pick-row" id="tng-rv-overall-stars">
                    ${[1, 2, 3, 4, 5].map((n) => `
                        <div class="tng-rv-star-pick ${n === 5 ? 'active' : ''}" data-overall-star="${n}">
                            <i class="ti ti-star-filled" style="font-size:26px; color:#f59e0b;"></i>
                            <div style="font-size:0.76rem; margin-top:4px; color:#3f3f46;">${WEB_REVIEW_RATING_LABELS[n]}</div>
                        </div>
                    `).join('')}
                </div>

                <div style="font-weight:700; font-size:0.9rem; color:#000; margin-bottom:8px;">Theo trải nghiệm</div>
                <div style="background:#fafafa; border:1px solid #e4e4e7; border-radius:12px; padding:12px 14px; margin-bottom:14px;">
                    ${WEB_REVIEW_CRITERIA_META.map((m) => `
                        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:6px 0;">
                            <span style="font-size:0.86rem; color:#18181b; font-weight:600;">${m.label}</span>
                            <div style="display:flex; align-items:center; gap:8px;">
                                <div data-crit-row="${m.key}" style="display:inline-flex; gap:3px; cursor:pointer;">
                                    ${[1, 2, 3, 4, 5].map((n) => `<i class="ti ti-star-filled" data-crit-star="${n}" style="font-size:18px; color:#f59e0b;"></i>`).join('')}
                                </div>
                                <span data-crit-label="${m.key}" style="font-size:0.78rem; color:#52525b; width:82px; text-align:right;">${m.map[5]}</span>
                            </div>
                        </div>
                    `).join('')}
                </div>

                <textarea id="tng-rv-comment-input" class="tng-rv-textarea" maxlength="1000" placeholder="Xin mời chia sẻ cảm nhận về chất liệu, đóng gói và trải nghiệm sản phẩm... (nhập tối thiểu 15 ký tự)"></textarea>

                <div style="display:flex; align-items:center; gap:10px; margin:12px 0 18px; flex-wrap:wrap;">
                    <label style="display:inline-flex; flex-direction:column; align-items:center; justify-content:center; width:96px; height:72px; border:1px dashed #a1a1aa; border-radius:12px; cursor:pointer; font-size:0.78rem; color:#52525b; gap:5px; transition: border-color 0.15s, color 0.15s;">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
                            <circle cx="12" cy="13" r="4"></circle>
                        </svg>
                        <span>Thêm hình ảnh</span>
                        <input type="file" id="tng-rv-photo-input" accept="image/*" multiple style="display:none;">
                    </label>
                    <div id="tng-rv-photo-previews" style="display:flex; gap:8px; flex-wrap:wrap;"></div>
                </div>
                </div>

                <div class="tng-rv-modal-foot">
                    <button type="button" id="tng-rv-submit-btn" style="width:100%; height:48px; border-radius:999px; background:#000; color:#fff; border:none; font-size:0.94rem; font-weight:700; cursor:pointer;">
                        GỬI ĐÁNH GIÁ
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(backdrop);

        const closeModal = () => backdrop.remove();
        backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeModal(); });
        backdrop.querySelector('#tng-rv-close-btn')?.addEventListener('click', closeModal);

        // Overall star picker
        const overallStars = backdrop.querySelectorAll('[data-overall-star]');
        overallStars.forEach((el) => {
            el.addEventListener('click', () => {
                selectedRating = Number(el.getAttribute('data-overall-star') || 5);
                overallStars.forEach((item) => {
                    const n = Number(item.getAttribute('data-overall-star'));
                    item.classList.toggle('active', n === selectedRating);
                    const icon = item.querySelector('i');
                    if (icon) icon.style.color = n <= selectedRating ? '#f59e0b' : '#d4d4d8';
                });
            });
        });

        // Criteria star pickers
        WEB_REVIEW_CRITERIA_META.forEach((m) => {
            const row = backdrop.querySelector(`[data-crit-row="${m.key}"]`);
            const lbl = backdrop.querySelector(`[data-crit-label="${m.key}"]`);
            if (!row) return;
            row.querySelectorAll('[data-crit-star]').forEach((starEl) => {
                starEl.addEventListener('click', () => {
                    const val = Number(starEl.getAttribute('data-crit-star') || 5);
                    selectedCriteria[m.key] = val;
                    if (lbl) lbl.textContent = m.map[val] || `${val}★`;
                    row.querySelectorAll('[data-crit-star]').forEach((s) => {
                        const sn = Number(s.getAttribute('data-crit-star'));
                        s.style.color = sn <= val ? '#f59e0b' : '#d4d4d8';
                    });
                });
            });
        });

        // Photo picker
        const photoInput = backdrop.querySelector('#tng-rv-photo-input');
        const previewsEl = backdrop.querySelector('#tng-rv-photo-previews');
        const renderPreviews = () => {
            if (!previewsEl) return;
            previewsEl.innerHTML = selectedFiles.map((f, idx) => `
                <div style="position:relative;">
                    <img src="${URL.createObjectURL(f)}" style="width:72px; height:72px; object-fit:cover; border-radius:10px; border:1px solid #e4e4e7;">
                    <button type="button" data-rm-file="${idx}" style="position:absolute; top:-6px; right:-6px; width:20px; height:20px; border-radius:50%; border:none; background:#000; color:#fff; font-size:12px; cursor:pointer;">&times;</button>
                </div>
            `).join('');
            previewsEl.querySelectorAll('[data-rm-file]').forEach((b) => {
                b.addEventListener('click', () => {
                    selectedFiles.splice(Number(b.getAttribute('data-rm-file')), 1);
                    renderPreviews();
                });
            });
        };
        photoInput?.addEventListener('change', (e) => {
            const files = Array.from(e.target.files || []);
            selectedFiles = [...selectedFiles, ...files].slice(0, 3);
            renderPreviews();
        });

        // Submit handler
        const submitBtn = backdrop.querySelector('#tng-rv-submit-btn');
        submitBtn?.addEventListener('click', async () => {
            const commentText = (backdrop.querySelector('#tng-rv-comment-input')?.value || '').trim();
            if (commentText.length < 15) {
                showToast('Vui lòng nhập nhận xét tối thiểu 15 ký tự!', 'error');
                return;
            }
            if (!auth.currentUser) {
                showToast('Vui lòng đăng nhập để gửi đánh giá!', 'error');
                return;
            }

            submitBtn.disabled = true;
            submitBtn.textContent = 'ĐANG GỬI...';

            try {
                const effUid = sessionStorage.getItem('tng_effective_uid') || auth.currentUser.uid;
                let userName = auth.currentUser.displayName || 'Thành viên Tiệm Nhà Gốm';
                let userEmail = auth.currentUser.email || '';
                let userAvatar = auth.currentUser.photoURL || '';
                try {
                    const uSnap = await getDoc(doc(db, 'users', effUid));
                    if (uSnap.exists()) {
                        const ud = uSnap.data() || {};
                        userName = ud.name || ud.displayName || userName;
                        userEmail = ud.email || userEmail;
                        userAvatar = ud.avatar || userAvatar;
                    }
                } catch {}

                // Kiểm tra đã mua sản phẩm chưa
                let verifiedPurchase = false;
                try {
                    const oSnap = await getDocs(query(collection(db, 'orders'), where('userId', '==', effUid)));
                    oSnap.forEach((od) => {
                        const o = od.data() || {};
                        const st = String(o.status || '').toLowerCase();
                        if (st.includes('hủy') || st.includes('cancel')) return;
                        const items = Array.isArray(o.items) ? o.items : [];
                        if (items.some((it) => String(it.id || it.productId || '') === String(productId))) {
                            verifiedPurchase = true;
                        }
                    });
                } catch {}

                // Upload ảnh thực tế lên Storage (tối đa 3 ảnh)
                const uploadedUrls = [];
                const safeProd = String(productId).replace(/[^a-zA-Z0-9_-]/g, '_');
                for (let i = 0; i < selectedFiles.length; i++) {
                    try {
                        const file = selectedFiles[i];
                        const sRef = storageRef(storage, `reviews/${safeProd}/${effUid}_${Date.now()}_${i}.jpg`);
                        await uploadBytes(sRef, file);
                        uploadedUrls.push(await getDownloadURL(sRef));
                    } catch (upErr) {
                        console.warn('Upload ảnh đánh giá thất bại:', upErr);
                    }
                }

                await addDoc(collection(db, 'reviews'), {
                    productId,
                    productName: productData?.name || '',
                    productImage: productData?.imageUrl || '',
                    userId: effUid,
                    userName,
                    userEmail,
                    userAvatar,
                    rating: selectedRating,
                    criteria: { ...selectedCriteria },
                    comment: commentText,
                    images: uploadedUrls,
                    verifiedPurchase,
                    source: 'web',
                    status: 'visible',
                    createdAt: serverTimestamp(),
                    createdAtMs: Date.now()
                });

                showToast('Cảm ơn bạn đã gửi đánh giá sản phẩm!');
                closeModal();
                await loadReviews();
            } catch (err) {
                console.error('Lỗi gửi đánh giá Web:', err);
                showToast('Không thể gửi đánh giá lúc này. Vui lòng thử lại!', 'error');
                submitBtn.disabled = false;
                submitBtn.textContent = 'GỬI ĐÁNH GIÁ';
            }
        });
    }

    await loadReviews();
}
