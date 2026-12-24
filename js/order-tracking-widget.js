// js/order-tracking-widget.js
// Reusable Real-time Order Tracking Widget (17TRACK V2.4 + Live Map + Ceramic Timeline)

import { escapeHTML } from './utils.js';

let stylesInjected = false;

export function injectOrderTrackingStyles() {
    if (stylesInjected || document.getElementById('tng-tracking-widget-styles')) {
        stylesInjected = true;
        return;
    }
    const style = document.createElement('style');
    style.id = 'tng-tracking-widget-styles';
    style.textContent = `
        .tng-track-card {
            background: #FFFFFF;
            border: 1px solid #EAE4DC;
            border-radius: 18px;
            padding: 20px 22px;
            margin-bottom: 18px;
            color: #2B2928;
        }
        .tng-track-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            flex-wrap: wrap;
            margin-bottom: 14px;
            padding-bottom: 12px;
            border-bottom: 1px solid #F0EAE1;
        }
        .tng-track-title {
            display: flex;
            align-items: center;
            gap: 8px;
            font-size: 1rem;
            font-weight: 700;
            color: #2B2928;
            margin: 0;
        }
        .tng-track-title i {
            color: #9C7156;
            font-size: 1.2rem;
        }
        .tng-track-refresh-btn {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 6px 14px;
            border-radius: 999px;
            border: 1px solid #E2D8CC;
            background: #FAF8F5;
            color: #5C4A3D;
            font-size: 0.82rem;
            font-weight: 600;
            cursor: pointer;
            transition: all 0.2s;
        }
        .tng-track-refresh-btn:hover {
            border-color: #9C7156;
            color: #9C7156;
            background: #FAF3EC;
        }
        .tng-track-refresh-btn:disabled {
            opacity: 0.6;
            cursor: not-allowed;
        }
        .tng-track-carrier-bar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 12px;
            background: #FAF8F5;
            border: 1px solid #EFEAE3;
            border-radius: 14px;
            padding: 12px 16px;
            margin-bottom: 18px;
        }
        .tng-track-carrier-info {
            display: flex;
            flex-direction: column;
            gap: 4px;
            min-width: 0;
        }
        .tng-track-carrier-name {
            font-size: 0.92rem;
            font-weight: 700;
            color: #2B2928;
            display: flex;
            align-items: center;
            gap: 6px;
        }
        .tng-track-code-row {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            font-size: 0.85rem;
            color: #6B6158;
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        }
        .tng-track-copy-btn {
            border: none;
            background: #EFE7DF;
            color: #5C4A3D;
            padding: 3px 9px;
            border-radius: 999px;
            font-size: 0.75rem;
            font-weight: 600;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            gap: 4px;
            font-family: inherit;
        }
        .tng-track-copy-btn:hover {
            background: #E8CCB2;
            color: #2B2928;
        }
        .tng-track-ext-btn {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 8px 18px;
            border-radius: 999px;
            background: #9C7156;
            color: #FFFFFF !important;
            text-decoration: none;
            font-size: 0.85rem;
            font-weight: 700;
            transition: opacity 0.2s, transform 0.15s;
        }
        .tng-track-ext-btn:hover {
            opacity: 0.92;
            transform: translateY(-1px);
        }
        .tng-track-timeline {
            display: flex;
            flex-direction: column;
        }
        .tng-track-row {
            display: grid;
            grid-template-columns: 82px 24px 1fr;
            gap: 0 8px;
            align-items: stretch;
        }
        .tng-track-datecol {
            text-align: right;
            padding-top: 1px;
            padding-right: 4px;
        }
        .tng-track-date {
            font-size: 0.78rem;
            font-weight: 600;
            color: #8C8278;
            line-height: 1.3;
        }
        .tng-track-time {
            font-size: 0.74rem;
            color: #A0978E;
        }
        .tng-track-row.is-latest .tng-track-date {
            color: #2B2928;
        }
        .tng-track-row.is-latest .tng-track-time {
            color: #9C7156;
            font-weight: 600;
        }
        .tng-track-rail {
            display: flex;
            flex-direction: column;
            align-items: center;
        }
        .tng-track-dot {
            width: 9px;
            height: 9px;
            border-radius: 50%;
            background: #D5CCC2;
            margin-top: 5px;
            flex-shrink: 0;
        }
        .tng-track-row.is-latest .tng-track-dot {
            width: 12px;
            height: 12px;
            background: #9C7156;
            box-shadow: 0 0 0 4px rgba(156, 113, 86, 0.2);
            margin-top: 4px;
        }
        .tng-track-line {
            flex: 1;
            width: 2px;
            background: #EAE4DC;
            margin-top: 4px;
        }
        .tng-track-body {
            padding-bottom: 20px;
        }
        .tng-track-row:last-child .tng-track-body {
            padding-bottom: 2px;
        }
        .tng-track-event-title {
            font-size: 0.9rem;
            line-height: 1.45;
            color: #5C554F;
            font-weight: 500;
        }
        .tng-track-row.is-latest .tng-track-event-title {
            color: #9C7156;
            font-weight: 700;
            font-size: 0.95rem;
        }
        .tng-track-event-loc {
            font-size: 0.8rem;
            color: #8C8278;
            margin-top: 3px;
        }
        .tng-track-photo-btn {
            margin-top: 7px;
            display: inline-flex;
            align-items: center;
            gap: 5px;
            padding: 5px 12px;
            border-radius: 999px;
            border: 1px solid #E8CCB2;
            background: #FAF3EC;
            color: #9C7156;
            font-size: 0.8rem;
            font-weight: 600;
            cursor: pointer;
        }
        .tng-track-photo-btn:hover {
            background: #F4E6D8;
        }
        .tng-track-lightbox {
            position: fixed;
            inset: 0;
            z-index: 99999;
            background: rgba(0, 0, 0, 0.88);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 20px;
        }
        .tng-track-lightbox img {
            max-width: 92vw;
            max-height: 86vh;
            border-radius: 16px;
            box-shadow: 0 12px 40px rgba(0,0,0,0.45);
        }
        .tng-track-lightbox-close {
            position: fixed;
            top: 20px;
            right: 20px;
            width: 42px;
            height: 42px;
            border-radius: 50%;
            border: none;
            background: rgba(255,255,255,0.18);
            color: #fff;
            font-size: 1.4rem;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        @media (max-width: 560px) {
            .tng-track-card { padding: 16px; }
            .tng-track-row { grid-template-columns: 68px 20px 1fr; }
        }
    `;
    document.head.appendChild(style);
    stylesInjected = true;
}

function toDateObj(val) {
    if (!val) return null;
    try {
        if (typeof val.toDate === 'function') return val.toDate();
        if (val instanceof Date) return val;
        if (typeof val === 'number') return new Date(val);
        if (typeof val === 'string') {
            const d = new Date(val);
            return isNaN(d.getTime()) ? null : d;
        }
        if (typeof val.seconds === 'number') return new Date(val.seconds * 1000);
        return null;
    } catch {
        return null;
    }
}

function formatDateParts(d) {
    if (!d) return { dateLabel: '--/--', timeLabel: '--:--', timeMs: 0 };
    const day = String(d.getDate()).padStart(2, '0');
    const month = d.getMonth() + 1;
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return {
        dateLabel: `${day} Thg ${month}`,
        timeLabel: `${hh}:${mm}`,
        timeMs: d.getTime(),
    };
}

function getCarrierLookupUrl(carrier, code) {
    const cleanCode = encodeURIComponent(String(code || '').trim());
    const low = String(carrier || '').toLowerCase();
    if (low.includes('spx') || low.includes('shopee')) return `https://spx.vn/track?${cleanCode}`;
    if (low.includes('viettel')) return `https://viettelpost.com.vn/tra-cuu-hanh-trinh-don/`;
    if (low.includes('vnpost') || low.includes('bưu điện')) return `https://vietnampost.vn/vi/dinh-vi/buu-pham?key=${cleanCode}`;
    if (low.includes('ghn') || low.includes('giao hàng nhanh')) return `https://donhang.ghn.vn/?order_code=${cleanCode}`;
    if (low.includes('ghtk')) return `https://i.ghtk.vn/${cleanCode}`;
    return `https://t.17track.net/vi#nums=${cleanCode}`;
}

function isPosInStoreOrder(order) {
    const src = String(order?.source || order?.channel || '').toLowerCase();
    const method = String(order?.orderMethod || order?.shippingMethod || '').toLowerCase();
    const code = String(order?.orderCode || order?.id || '').toUpperCase();
    return (
        src === 'pos' ||
        src === 'in_store' ||
        method === 'mua tại cửa hàng' ||
        method === 'in_store' ||
        code.startsWith('POS')
    );
}

function isStorePickupOrder(order) {
    const method = String(order?.orderMethod || order?.shippingMethod || '').toLowerCase();
    return method === 'tự đến lấy' || method === 'pickup';
}

export function buildOrderTimelineItems(order) {
    const list = [];
    const statusLower = String(order.status || '').toLowerCase();
    const isPos = isPosInStoreOrder(order);
    const isPickup = isStorePickupOrder(order);
    const orderDateObj = toDateObj(order.orderDate || order.createdAt);
    const updatedDateObj = toDateObj(order.trackingUpdatedAt || order.updatedAt) || orderDateObj;

    // Đơn mua trực tiếp tại cửa hàng (POS) -> timeline chuẩn tại quầy, không hiện vận chuyển
    if (isPos) {
        const pOrder = formatDateParts(orderDateObj);
        const pDone = formatDateParts(updatedDateObj);
        const branchName = order.storeName || order.branchName || 'cửa hàng Tiệm Nhà Gốm';
        const pmRaw = String(order.paymentMethod || '').toLowerCase();
        const pmLabel = pmRaw.includes('cash') || pmRaw.includes('tiền mặt') || pmRaw === 'cod'
            ? 'Tiền mặt'
            : pmRaw.includes('card') || pmRaw.includes('thẻ')
            ? 'Thẻ'
            : pmRaw.includes('bank') || pmRaw.includes('chuyển khoản') || pmRaw.includes('qr')
            ? 'Chuyển khoản'
            : 'Tại quầy';

        list.push({
            timeMs: pDone.timeMs + 2000,
            dateLabel: pDone.dateLabel,
            timeLabel: pDone.timeLabel,
            title: 'Khách đã kiểm tra & nhận hàng trực tiếp tại cửa hàng',
            location: branchName,
            photoUrl: order.deliveryPhotoUrl || order.packingPhotoUrl || '',
        });
        list.push({
            timeMs: pOrder.timeMs + 1000,
            dateLabel: pOrder.dateLabel,
            timeLabel: pOrder.timeLabel,
            title: `Thanh toán thành công tại quầy POS (${pmLabel})`,
            location: '',
            photoUrl: '',
        });
        list.push({
            timeMs: pOrder.timeMs,
            dateLabel: pOrder.dateLabel,
            timeLabel: pOrder.timeLabel,
            title: 'Khởi tạo hóa đơn mua tại cửa hàng',
            location: '',
            photoUrl: '',
        });
        list.sort((a, b) => b.timeMs - a.timeMs);
        if (list.length > 0) list[0].isLatest = true;
        return list;
    }

    const isDelivered =
        statusLower.includes('hoàn thành') ||
        statusLower.includes('completed') ||
        order.trackingStatusCode === 'Delivered';
    const isShipping =
        !isDelivered &&
        (statusLower.includes('đang giao') ||
            statusLower.includes('shipping') ||
            order.trackingStatusCode === 'InTransit' ||
            order.trackingStatusCode === 'OutForDelivery' ||
            order.trackingStatusCode === 'AvailableForPickup');

    const deliveryPhoto = order.deliveryPhotoUrl || order.packingPhotoUrl || '';
    const rawEvents = Array.isArray(order.trackingEvents) ? order.trackingEvents : [];

    rawEvents.forEach((ev, idx) => {
        const d = toDateObj(ev.time);
        const parts = formatDateParts(d);
        list.push({
            timeMs: parts.timeMs,
            dateLabel: parts.dateLabel,
            timeLabel: parts.timeLabel,
            title: ev.description || 'Cập nhật hành trình vận chuyển',
            location: ev.location || '',
            photoUrl: idx === 0 && isDelivered && deliveryPhoto ? deliveryPhoto : '',
        });
    });

    if (rawEvents.length === 0) {
        if (isDelivered) {
            const p = formatDateParts(updatedDateObj);
            list.push({
                timeMs: p.timeMs + 3000,
                dateLabel: p.dateLabel,
                timeLabel: p.timeLabel,
                title: isPickup ? 'Khách đã đến nhận hàng tại cửa hàng' : 'Giao hàng thành công',
                location: '',
                photoUrl: deliveryPhoto || '',
            });
        }
        if ((isShipping || isDelivered) && !isPickup) {
            const p = formatDateParts(updatedDateObj);
            list.push({
                timeMs: p.timeMs + 2000,
                dateLabel: p.dateLabel,
                timeLabel: p.timeLabel,
                title: order.shippingCarrier
                    ? `Đơn vị vận chuyển (${order.shippingCarrier}) đã nhận hàng và đang giao`
                    : 'Đơn hàng đã bàn giao cho đơn vị vận chuyển',
                location: '',
                photoUrl: !isDelivered && deliveryPhoto ? deliveryPhoto : '',
            });
        }
    }

    if (!statusLower.includes('chờ thanh toán') && !statusLower.includes('hủy')) {
        const p = formatDateParts(orderDateObj);
        list.push({
            timeMs: p.timeMs + 1000,
            dateLabel: p.dateLabel,
            timeLabel: p.timeLabel,
            title: isPickup
                ? 'Tiệm Nhà Gốm đã chuẩn bị sẵn đơn hàng chờ bạn đến lấy'
                : 'Tiệm Nhà Gốm đang kiểm tra và đóng gói chống sốc 3 lớp',
            location: '',
            photoUrl: order.packingPhotoUrl || '',
        });
    }

    if (orderDateObj) {
        const p = formatDateParts(orderDateObj);
        list.push({
            timeMs: p.timeMs,
            dateLabel: p.dateLabel,
            timeLabel: p.timeLabel,
            title: 'Đơn hàng đã được đặt thành công',
            location: '',
            photoUrl: '',
        });
    }

    list.sort((a, b) => b.timeMs - a.timeMs);
    if (list.length > 0) list[0].isLatest = true;
    return list;
}

// Global helper bindings (safe to call multiple times)
window.tngCopyTrackingCode = (code, btnEl) => {
    if (!code) return;
    navigator.clipboard?.writeText(code).catch(() => {});
    if (btnEl) {
        const orig = btnEl.innerHTML;
        btnEl.innerHTML = '<i class="ti ti-check"></i> Đã sao chép';
        setTimeout(() => { btnEl.innerHTML = orig; }, 1800);
    }
};

window.tngPreviewTrackingPhoto = (url) => {
    if (!url) return;
    const existing = document.getElementById('tng-track-lightbox-el');
    if (existing) existing.remove();
    const el = document.createElement('div');
    el.id = 'tng-track-lightbox-el';
    el.className = 'tng-track-lightbox';
    el.innerHTML = `
        <button type="button" class="tng-track-lightbox-close" aria-label="Đóng">&times;</button>
        <img src="${escapeHTML(url)}" alt="Hình ảnh đóng gói / giao hàng">
    `;
    el.addEventListener('click', (e) => {
        if (e.target === el || e.target.closest('.tng-track-lightbox-close')) el.remove();
    });
    document.body.appendChild(el);
};

window.tngSyncWebTracking = async (orderId, btnEl) => {
    if (!orderId) return;
    const origHtml = btnEl ? btnEl.innerHTML : '';
    if (btnEl) {
        btnEl.disabled = true;
        btnEl.innerHTML = '<i class="ti ti-loader-2"></i> Đang đồng bộ...';
    }
    try {
        await fetch('https://tiemnhagom.vn/api/sync-tracking', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId }),
        });
        window.location.reload();
    } catch {
        if (btnEl) {
            btnEl.disabled = false;
            btnEl.innerHTML = origHtml;
        }
    }
};

export function renderOrderTrackingSection(order, orderId) {
    injectOrderTrackingStyles();

    const statusLower = String(order.status || '').toLowerCase();
    if (statusLower.includes('hủy') || statusLower.includes('cancel')) {
        return '';
    }

    const isPos = isPosInStoreOrder(order);
    const isPickup = isStorePickupOrder(order);
    const items = buildOrderTimelineItems(order);
    const timelineHtml = items
        .map((item, idx) => {
            const isLast = idx === items.length - 1;
            return `
                <div class="tng-track-row ${item.isLatest ? 'is-latest' : ''}">
                    <div class="tng-track-datecol">
                        <div class="tng-track-date">${escapeHTML(item.dateLabel)}</div>
                        <div class="tng-track-time">${escapeHTML(item.timeLabel)}</div>
                    </div>
                    <div class="tng-track-rail">
                        <div class="tng-track-dot"></div>
                        ${!isLast ? '<div class="tng-track-line"></div>' : ''}
                    </div>
                    <div class="tng-track-body">
                        <div class="tng-track-event-title">${escapeHTML(item.title)}</div>
                        ${item.location ? `<div class="tng-track-event-loc">${escapeHTML(item.location)}</div>` : ''}
                        ${item.photoUrl ? `
                            <button type="button" class="tng-track-photo-btn" onclick="window.tngPreviewTrackingPhoto('${escapeHTML(item.photoUrl)}')">
                                <i class="ti ti-photo"></i> Xem hình ảnh giao / đóng gói
                            </button>
                        ` : ''}
                    </div>
                </div>
            `;
        })
        .join('');

    // Giao diện chuẩn cho đơn mua trực tiếp tại cửa hàng (POS)
    if (isPos) {
        const branchName = order.storeName || order.branchName || 'Tiệm Nhà Gốm — Mua tại quầy';
        const invoiceCode = order.orderCode || orderId || '';
        return `
            <div class="tng-track-card">
                <div class="tng-track-header">
                    <h3 class="tng-track-title">
                        <i class="ti ti-building-store"></i>
                        Thông tin nhận hàng tại cửa hàng (POS)
                    </h3>
                </div>

                <div class="tng-track-carrier-bar">
                    <div class="tng-track-carrier-info">
                        <div class="tng-track-carrier-name">
                            <i class="ti ti-shopping-bag" style="color:#9C7156;"></i>
                            ${escapeHTML(branchName)}
                        </div>
                        <div class="tng-track-code-row">
                            <span>Nhận trực tiếp tại quầy${invoiceCode ? ` · Hóa đơn: <strong>${escapeHTML(invoiceCode)}</strong>` : ''}</span>
                        </div>
                    </div>
                </div>

                <div class="tng-track-timeline">
                    ${timelineHtml}
                </div>
            </div>
        `;
    }

    const carrierName = isPickup
        ? (order.storeName || 'Nhận trực tiếp tại Tiệm Nhà Gốm')
        : (order.shippingCarrier || order.carrier || 'Vận chuyển Tiệm Nhà Gốm');
    const trackingCode = String(order.trackingCode || '').trim();
    const trackingLink = String(order.trackingLink || order.trackingUrl || '').trim();
    const extUrl = trackingLink || (trackingCode ? getCarrierLookupUrl(carrierName, trackingCode) : '');
    const extLabel = trackingLink ? 'Xem tài xế trực tiếp' : 'Tra cứu trên hãng';
    const extIcon = trackingLink ? 'ti-map-pin' : 'ti-external-link';

    return `
        <div class="tng-track-card">
            <div class="tng-track-header">
                <h3 class="tng-track-title">
                    <i class="ti ${isPickup ? 'ti-building-store' : 'ti-truck-delivery'}"></i>
                    ${isPickup ? 'Thông tin nhận hàng tại Tiệm' : 'Thông tin vận chuyển &amp; Hành trình đơn hàng'}
                </h3>
                ${trackingCode && !isPickup ? `
                    <button type="button" class="tng-track-refresh-btn" onclick="window.tngSyncWebTracking('${escapeHTML(orderId)}', this)">
                        <i class="ti ti-refresh"></i> Cập nhật hành trình
                    </button>
                ` : ''}
            </div>

            <div class="tng-track-carrier-bar">
                <div class="tng-track-carrier-info">
                    <div class="tng-track-carrier-name">
                        <i class="ti ${isPickup ? 'ti-building-store' : 'ti-package'}" style="color:#9C7156;"></i>
                        ${escapeHTML(carrierName)}
                    </div>
                    ${trackingCode && !isPickup ? `
                        <div class="tng-track-code-row">
                            <span>Mã vận đơn: <strong>${escapeHTML(trackingCode)}</strong></span>
                            <button type="button" class="tng-track-copy-btn" onclick="window.tngCopyTrackingCode('${escapeHTML(trackingCode)}', this)">
                                <i class="ti ti-copy"></i> Sao chép
                            </button>
                        </div>
                    ` : `
                        <div class="tng-track-code-row">
                            <span>${isPickup ? 'Khách đến nhận trực tiếp tại cửa hàng' : (trackingLink ? 'Đơn giao hỏa tốc có liên kết bản đồ trực tiếp' : 'Đang chuẩn bị mã vận đơn')}</span>
                        </div>
                    `}
                </div>
                ${extUrl && !isPickup ? `
                    <a href="${escapeHTML(extUrl)}" target="_blank" rel="noopener" class="tng-track-ext-btn">
                        <i class="ti ${extIcon}"></i> ${extLabel}
                    </a>
                ` : ''}
            </div>

            <div class="tng-track-timeline">
                ${timelineHtml}
            </div>
        </div>
    `;
}
