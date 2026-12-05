// js/notifications.js
// Hệ thống thông báo Web Tiệm Nhà Gốm — Đồng bộ 100% tính năng & dữ liệu với Mobile App (tiemnhagom-app)
// Tuân thủ triệt để bảng màu Đen - Trắng (Monochrome) tối giản & thanh lịch trên Web

import { db, auth } from './config.js';
import {
    collection, query, where, orderBy, limit, getDocs, onSnapshot, doc, deleteDoc
} from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";

// Các khóa lưu trữ cục bộ (Khớp 100% với Mobile App)
const READ_IDS_KEY = 'tiemnhagom_read_notification_ids';
const DELETED_NOTIFS_KEY = 'tiemnhagom_deleted_notifications';
const SESSION_BELL_RUNG_KEY = 'tng_notif_bell_rung';
const SESSION_NUDGE_SHOWN_KEY = 'tng_notif_nudge_shown';

// Trạng thái nội bộ
let feedItems = [];
let currentFilter = 'all'; // 'all' | 'news' | 'promo' | 'order' | 'system'
let pathPrefixGlobal = '';
let isDropdownOpen = false;
let hasInitialized = false;
let hasCompletedInitialFeedLoad = false;
let lastLoadedUid = '__uninitialized__';
let realtimeUnsubs = [];
let knownItemIds = new Set();
let sourceBuckets = { news: [], global: [], user: [], orders: [] };
let toastHideTimer = null;
let nudgeHideTimer = null;
let baseDocumentTitle = '';
let hasRealtimeAlertPrefix = false;

function escapeNotifHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function formatTabTitle(currentTitle, unreadCount, shouldPrefix) {
    const cleanTitle = String(currentTitle || '').replace(/^\(\d+\+?\)\s*/, '');
    if (!shouldPrefix || unreadCount <= 0) return cleanTitle;
    const badgeText = unreadCount > 99 ? '99+' : String(unreadCount);
    return `(${badgeText}) ${cleanTitle}`;
}

function syncTabTitle(unreadCount, forcePrefix = false) {
    if (typeof document === 'undefined') return;
    const cleaned = String(document.title || '').replace(/^\(\d+\+?\)\s*/, '');
    if (cleaned) baseDocumentTitle = cleaned;

    if (forcePrefix && unreadCount > 0) {
        hasRealtimeAlertPrefix = true;
    } else if (unreadCount <= 0 || (!document.hidden && isDropdownOpen)) {
        hasRealtimeAlertPrefix = false;
    }

    const shouldPrefix = unreadCount > 0 && (document.hidden === true || hasRealtimeAlertPrefix);
    const nextTitle = formatTabTitle(baseDocumentTitle || document.title, unreadCount, shouldPrefix);
    if (nextTitle && document.title !== nextTitle) {
        document.title = nextTitle;
    }
}

function prefersReducedMotionSetting() {
    return typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function triggerBellRing() {
    if (prefersReducedMotionSetting()) return;
    const btn = document.getElementById('btn-open-notifications');
    if (!btn) return;
    btn.classList.remove('is-ringing');
    void btn.offsetWidth;
    btn.classList.add('is-ringing');
    setTimeout(() => btn.classList.remove('is-ringing'), 950);
}

function hideBellNudgeBubble() {
    if (nudgeHideTimer) {
        clearTimeout(nudgeHideTimer);
        nudgeHideTimer = null;
    }
    const bubble = document.getElementById('notif-nudge-bubble');
    if (bubble) {
        bubble.classList.add('hiding');
        setTimeout(() => {
            if (bubble && bubble.classList.contains('hiding')) {
                bubble.remove();
            }
        }, 250);
    }
}

function showBellNudgeBubble(totalUnread) {
    if (totalUnread <= 0 || isDropdownOpen) return;
    const wrapper = document.getElementById('header-notif-wrapper');
    if (!wrapper) return;

    let bubble = document.getElementById('notif-nudge-bubble');
    if (!bubble) {
        bubble = document.createElement('div');
        bubble.id = 'notif-nudge-bubble';
        wrapper.appendChild(bubble);
    }

    const countText = totalUnread > 99 ? '99+' : String(totalUnread);
    bubble.className = 'notif-nudge-bubble';
    bubble.setAttribute('role', 'status');
    bubble.innerHTML = `
        <span class="notif-nudge-dot" aria-hidden="true"></span>
        <span class="notif-nudge-text">Bạn có <strong>${countText}</strong> thông báo mới</span>
        <button type="button" class="notif-nudge-close" aria-label="Đóng nhắc thông báo">&times;</button>
    `;

    const closeBtn = bubble.querySelector('.notif-nudge-close');
    if (closeBtn) {
        closeBtn.onclick = (e) => {
            e.stopPropagation();
            hideBellNudgeBubble();
        };
    }

    bubble.onclick = (e) => {
        if (e.target && e.target.closest('.notif-nudge-close')) return;
        e.stopPropagation();
        hideBellNudgeBubble();
        if (!isDropdownOpen) toggleNotificationDropdown();
    };

    const scheduleAutoHide = (delayMs) => {
        if (nudgeHideTimer) clearTimeout(nudgeHideTimer);
        nudgeHideTimer = setTimeout(hideBellNudgeBubble, delayMs);
    };
    bubble.onmouseenter = () => {
        if (nudgeHideTimer) clearTimeout(nudgeHideTimer);
    };
    bubble.onmouseleave = () => scheduleAutoHide(2500);

    scheduleAutoHide(6000);
}

function cleanupRealtimeListeners() {
    realtimeUnsubs.forEach(unsub => {
        try { if (typeof unsub === 'function') unsub(); } catch (_) {}
    });
    realtimeUnsubs = [];
}

if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', cleanupRealtimeListeners);
}

// Nội dung trạng thái rỗng (Khớp 100% với getEmptyStateContent() trên App)
// Chuẩn hóa link điều hướng trên Web (Chuyển đổi route mobile app như /order-detail?orderId=... sang tra-cuu-don-hang.html?orderId=...)
function normalizeWebLink(link, pathPrefix = '') {
    if (!link) return null;
    const str = String(link).trim();
    if (str.includes('order-detail')) {
        const queryIdx = str.indexOf('?');
        const queryStr = queryIdx !== -1 ? str.substring(queryIdx) : '';
        return `${pathPrefix}tra-cuu-don-hang.html${queryStr}`;
    }
    return str;
}

const EMPTY_STATES = {
    news: {
        icon: 'ti-news',
        title: 'Chưa có bài viết mới',
        desc: 'Các câu chuyện gốm sứ và tin tức tiệm sẽ được cập nhật liên tục tại đây.'
    },
    promo: {
        icon: 'ti-tag',
        title: 'Chưa có ưu đãi mới',
        desc: 'Theo dõi thường xuyên để không bỏ lỡ các voucher giảm giá độc quyền nhé.'
    },
    order: {
        icon: 'ti-package',
        title: 'Chưa có thông báo đơn hàng',
        desc: 'Trạng thái vận chuyển và đóng gói đồ gốm sẽ hiển thị tại đây khi bạn đặt hàng.'
    },
    system: {
        icon: 'ti-shield-check',
        title: 'Hệ thống ổn định',
        desc: 'Chưa có thông báo nâng cấp hoặc kỹ thuật nào.'
    },
    all: {
        icon: 'ti-bell-off',
        title: 'Không có thông báo nào',
        desc: 'Các thông báo về đơn hàng và ưu đãi sẽ xuất hiện tại đây.'
    }
};

// Định dạng tiền tệ VND
function formatVND(amount) {
    if (!amount || isNaN(amount)) return '0đ';
    return new Intl.NumberFormat('vi-VN').format(Math.round(amount)) + 'đ';
}

// Chuyển đổi Timestamp Firestore thành chuỗi thời gian thân thiện
function formatFriendlyTime(timestamp) {
    let date = new Date();
    let ms = Date.now();
    if (timestamp) {
        try {
            if (typeof timestamp.toDate === 'function') {
                date = timestamp.toDate();
            } else if (timestamp instanceof Date) {
                date = timestamp;
            } else if (typeof timestamp === 'number') {
                date = new Date(timestamp);
            } else if (typeof timestamp === 'string') {
                date = new Date(timestamp);
            } else if (timestamp.seconds) {
                date = new Date(timestamp.seconds * 1000);
            }
            ms = date.getTime();
        } catch (_) { }
    }

    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMin = Math.floor(diffMs / (1000 * 60));
    const diffHr = Math.floor(diffMin / 60);
    const diffDay = Math.floor(diffHr / 24);

    let timeStr = 'Vừa xong';
    if (diffMin < 1) timeStr = 'Vừa xong';
    else if (diffMin < 60) timeStr = `${diffMin} phút trước`;
    else if (diffHr < 24) timeStr = `${diffHr} giờ trước`;
    else if (diffDay < 7) timeStr = `${diffDay} ngày trước`;
    else {
        const day = String(date.getDate()).padStart(2, '0');
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const year = date.getFullYear();
        timeStr = `${day}/${month}/${year}`;
    }

    return { timeStr, ms };
}

// Lấy danh sách ID đã đọc từ localStorage
function getStoredReadIds() {
    try {
        const raw = localStorage.getItem(READ_IDS_KEY);
        if (raw) return new Set(JSON.parse(raw));
    } catch (_) { }
    return new Set();
}

// Lưu danh sách ID đã đọc vào localStorage
function saveStoredReadIds(readIdsSet) {
    try {
        localStorage.setItem(READ_IDS_KEY, JSON.stringify(Array.from(readIdsSet)));
    } catch (_) { }
}

// Lấy danh sách ID đã xóa từ localStorage
function getStoredDeletedIds() {
    try {
        const raw = localStorage.getItem(DELETED_NOTIFS_KEY);
        if (raw) return new Set(JSON.parse(raw));
    } catch (_) { }
    return new Set();
}

// Lưu danh sách ID đã xóa vào localStorage
function saveStoredDeletedIds(deletedIdsSet) {
    try {
        localStorage.setItem(DELETED_NOTIFS_KEY, JSON.stringify(Array.from(deletedIdsSet)));
    } catch (_) { }
}

// Chuyển đổi đơn hàng của khách thành thông báo (Khớp orderNotificationService.ts)
function generateOrderNotifications(orders, readIds, deletedIds, pathPrefix) {
    if (!Array.isArray(orders) || orders.length === 0) return [];
    const items = [];

    for (const order of orders) {
        const orderId = order.id;
        if (!orderId) continue;

        const orderCode = (order.orderCode || order.orderId || order.code || orderId).toString();
        const upperCode = orderCode.toUpperCase();
        const totalAmount = Number(order.totalAmount || order.total || order.subtotal || 0);
        const firstItem = Array.isArray(order.items) && order.items.length > 0 ? order.items[0] : null;
        const imageUrl = firstItem?.resolvedImage || firstItem?.imageUrl || firstItem?.image || undefined;
        const { timeStr, ms } = formatFriendlyTime(order.createdAt || order.orderDate);

        const isRental = order.orderType === 'rental' || Boolean(order.rentalInfo);
        const isPos = !isRental && (order.source === 'pos' || order.orderSource === 'pos' || order.channel === 'pos' || order.inStore || upperCode.startsWith('POS'));
        const statusRaw = (order.status || '').toString().toLowerCase();

        if (isRental) {
            const notifId = `order_${orderId}_rental`;
            if (!deletedIds.has(notifId)) {
                let title = `Hợp đồng thuê gốm #${orderCode}`;
                let message = `Tiệm Nhà Gốm đã tiếp nhận yêu cầu thuê đồ gốm sự kiện trị giá ${formatVND(totalAmount)}. Tiệm đang chuẩn bị các tác phẩm theo concept cho bạn.`;
                let icon = 'ti-calendar';

                if (statusRaw.includes('xác nhận') || statusRaw.includes('duyệt')) {
                    title = `Hợp đồng thuê gốm #${orderCode} đã xác nhận`;
                    message = `Yêu cầu thuê đồ gốm sự kiện của bạn đã được xác nhận. Tiệm sẽ chuẩn bị sẵn sàng trước ngày tổ chức.`;
                    icon = 'ti-circle-check';
                } else if (statusRaw.includes('giao') || statusRaw.includes('vận chuyển') || statusRaw.includes('bàn giao')) {
                    title = `Đồ gốm sự kiện #${orderCode} đang bàn giao`;
                    message = `Đội ngũ Tiệm Nhà Gốm đang vận chuyển đồ gốm đến địa điểm tiệc để bàn giao cho bạn.`;
                    icon = 'ti-truck-delivery';
                } else if (statusRaw.includes('hoàn tất') || statusRaw.includes('trả') || statusRaw.includes('hoàn thành')) {
                    title = `Hợp đồng thuê gốm #${orderCode} đã hoàn tất`;
                    message = `Tiệm Nhà Gốm đã nhận hoàn trả đồ gốm sự kiện và hoàn tất hợp đồng. Cảm ơn bạn đã tin chọn dịch vụ của Tiệm!`;
                    icon = 'ti-circle-check';
                } else if (statusRaw.includes('hủy')) {
                    title = `Hợp đồng thuê gốm #${orderCode} đã bị hủy`;
                    message = `Yêu cầu thuê đồ gốm sự kiện #${orderCode} đã được cập nhật trạng thái hủy bỏ trên hệ thống.`;
                    icon = 'ti-ban';
                }

                items.push({
                    id: notifId,
                    kind: 'notification',
                    type: 'order',
                    title,
                    message,
                    time: timeStr,
                    createdAtMs: ms,
                    isRead: readIds.has(notifId),
                    link: `${pathPrefix}tra-cuu-don-hang.html?orderId=${encodeURIComponent(orderCode)}`,
                    imageUrl,
                    icon,
                    totalAmount
                });
            }
        } else if (isPos) {
            const notifId = `order_${orderId}_pos`;
            if (!deletedIds.has(notifId)) {
                items.push({
                    id: notifId,
                    kind: 'notification',
                    type: 'order',
                    title: `Mua sắm tại quầy #${orderCode}`,
                    message: totalAmount > 0
                        ? `Cảm ơn bạn đã ghé showroom Tiệm Nhà Gốm! Đơn hàng trị giá ${formatVND(totalAmount)} và điểm tích lũy đã được ghi nhận vào tài khoản.`
                        : `Cảm ơn bạn đã ghé showroom Tiệm Nhà Gốm! Đơn hàng #${orderCode} và điểm tích lũy đã được ghi nhận vào tài khoản.`,
                    time: timeStr,
                    createdAtMs: ms,
                    isRead: readIds.has(notifId),
                    link: `${pathPrefix}profile/#orders`,
                    imageUrl,
                    icon: 'ti-building-store',
                    totalAmount
                });
            }
        } else {
            let stage = 'created';
            let title = `Đặt hàng thành công #${orderCode}`;
            let message = `Đơn hàng trực tuyến trị giá ${formatVND(totalAmount)} đã được Tiệm Nhà Gốm tiếp nhận và đang tiến hành đóng gói an toàn.`;
            let icon = 'ti-package';
            let orderLink = `${pathPrefix}tra-cuu-don-hang.html?orderId=${encodeURIComponent(orderCode)}`;

            if (statusRaw.includes('hủy') || statusRaw.includes('cancel')) {
                stage = 'cancelled';
                title = `Đơn hàng #${orderCode} đã bị hủy`;
                message = `Đơn hàng #${orderCode} đã được cập nhật trạng thái hủy. Nếu cần hỗ trợ thêm, bạn vui lòng liên hệ hotline Tiệm Nhà Gốm nhé.`;
                icon = 'ti-ban';
            } else if ((statusRaw.includes('chờ thanh toán') || statusRaw.includes('pending_payment')) && !order.isPaid && order.paymentStatus !== 'paid') {
                stage = 'awaiting_payment';
                title = `Đơn hàng #${orderCode} đang chờ thanh toán`;
                message = `Vui lòng hoàn tất chuyển khoản ${formatVND(totalAmount)} để Tiệm Nhà Gốm xác nhận đặt hàng thành công.`;
                icon = 'ti-clock';
                orderLink = `${pathPrefix}cart/thank-you.html?id=${encodeURIComponent(orderId)}`;
            } else if (statusRaw.includes('hoàn tất') || statusRaw.includes('thành công') || statusRaw.includes('completed') || statusRaw.includes('delivered')) {
                stage = 'completed';
                title = `Giao hàng thành công #${orderCode}`;
                message = `Đơn hàng đồ gốm #${orderCode} đã giao thành công đến bạn! Cảm ơn bạn đã lựa chọn những tác phẩm từ Tiệm Nhà Gốm.`;
                icon = 'ti-circle-check';
            } else if (statusRaw.includes('giao') || statusRaw.includes('shipping') || statusRaw.includes('vận chuyển') || statusRaw.includes('đang chuyển')) {
                stage = 'shipping';
                title = `Đơn hàng #${orderCode} đang được giao`;
                message = `Đơn hàng #${orderCode} đã được đóng gói bọc xốp chống sốc và bàn giao cho đơn vị vận chuyển. Bạn chú ý điện thoại nhé!`;
                icon = 'ti-truck-delivery';
            }

            const notifId = `order_${orderId}_${stage}`;
            if (!deletedIds.has(notifId)) {
                items.push({
                    id: notifId,
                    kind: 'notification',
                    type: 'order',
                    title,
                    message,
                    time: timeStr,
                    createdAtMs: ms,
                    isRead: readIds.has(notifId),
                    link: orderLink,
                    imageUrl,
                    icon,
                    totalAmount
                });
            }
        }
    }

    return items;
}

function mapNewsDocs(docs, pathPrefix, readIds, deletedIds) {
    const items = [];
    const isLocalHost = typeof window !== 'undefined' && (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost');
    docs.forEach((docSnap) => {
        if (deletedIds.has(docSnap.id)) return;
        const data = docSnap.data() || {};
        if (data.status && data.status !== 'published') return;
        const { timeStr, ms } = formatFriendlyTime(data.createdAt);
        const plainText = (data.excerpt || data.content || '').replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim();
        const excerpt = plainText.length > 110 ? plainText.substring(0, 110) + '...' : plainText;
        const articleKey = encodeURIComponent(data.slug || docSnap.id);
        const link = isLocalHost
            ? `${pathPrefix}blog/article.html?id=${articleKey}`
            : `/blog/${articleKey}`;

        items.push({
            id: docSnap.id,
            kind: 'article',
            type: 'news',
            title: data.title || 'Bài viết từ Tiệm Nhà Gốm',
            message: excerpt,
            time: timeStr,
            createdAtMs: ms,
            isRead: readIds.has(docSnap.id),
            serverRead: false,
            imageUrl: data.imageUrl || 'Asset/images/hero-bg.jpg',
            link,
            icon: 'ti-news'
        });
    });
    return items;
}

function mapGlobalDocs(docs, pathPrefix, readIds, deletedIds) {
    const items = [];
    docs.forEach((docSnap) => {
        if (deletedIds.has(docSnap.id)) return;
        const data = docSnap.data() || {};
        const { timeStr, ms } = formatFriendlyTime(data.createdAt);
        const notifType = data.type || 'promo';

        let icon = 'ti-tag';
        if (notifType === 'order') icon = 'ti-package';
        else if (notifType === 'system') icon = 'ti-shield-check';

        let link = normalizeWebLink(data.link, pathPrefix);
        if (!link && notifType === 'promo') link = `${pathPrefix}flash-sale/`;

        items.push({
            id: docSnap.id,
            kind: 'notification',
            type: notifType,
            title: data.title || 'Thông báo từ Tiệm Nhà Gốm',
            message: data.body || data.message || '',
            time: timeStr,
            createdAtMs: ms,
            isRead: readIds.has(docSnap.id),
            serverRead: false,
            imageUrl: data.imageUrl,
            link,
            icon
        });
    });
    return items;
}

function mapUserDocs(docs, pathPrefix, readIds, deletedIds) {
    const items = [];
    docs.forEach((docSnap) => {
        if (deletedIds.has(docSnap.id)) return;
        const data = docSnap.data() || {};
        const { timeStr, ms } = formatFriendlyTime(data.createdAt);
        const notifType = data.type || 'system';

        let icon = 'ti-bell';
        if (notifType === 'order') icon = 'ti-package';
        else if (notifType === 'promo') icon = 'ti-tag';
        else if (notifType === 'gift' || data.isGift) icon = 'ti-gift';

        items.push({
            id: docSnap.id,
            kind: 'notification',
            type: notifType,
            title: data.title || 'Thông báo riêng cho bạn',
            message: data.body || data.message || '',
            time: timeStr,
            createdAtMs: ms,
            isRead: readIds.has(docSnap.id) || Boolean(data.isRead),
            serverRead: Boolean(data.isRead),
            imageUrl: data.imageUrl,
            link: normalizeWebLink(data.link, pathPrefix),
            icon
        });
    });
    return items;
}

function rebuildFeedFromBuckets(triggerRealtimeEffects = false) {
    const readIds = getStoredReadIds();
    const deletedIds = getStoredDeletedIds();
    const merged = [];
    const seenIds = new Set();

    const combined = [
        ...sourceBuckets.news,
        ...sourceBuckets.global,
        ...sourceBuckets.user,
        ...sourceBuckets.orders
    ];

    for (const raw of combined) {
        if (!raw || !raw.id || deletedIds.has(raw.id) || seenIds.has(raw.id)) continue;
        seenIds.add(raw.id);
        merged.push({
            ...raw,
            isRead: readIds.has(raw.id) || Boolean(raw.serverRead)
        });
    }

    merged.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
    feedItems = merged;

    if (triggerRealtimeEffects && hasCompletedInitialFeedLoad) {
        const newlyArrived = feedItems.filter(it => !knownItemIds.has(it.id) && !it.isRead);
        feedItems.forEach(it => knownItemIds.add(it.id));

        if (newlyArrived.length > 0) {
            const totalUnread = feedItems.filter(it => !it.isRead).length;
            triggerBellRing();
            showWebNotificationToast(newlyArrived[0]);
            syncTabTitle(totalUnread, true);
        }
    }

    updateBadgeCount();
    renderNotificationList();
}

function setupRealtimeListeners(pathPrefix = '') {
    cleanupRealtimeListeners();
    if (!db) return;

    const handleBucketUpdate = (bucketKey, docsMapper) => (snapshot) => {
        const readIds = getStoredReadIds();
        const deletedIds = getStoredDeletedIds();
        sourceBuckets[bucketKey] = docsMapper(snapshot.docs, pathPrefix, readIds, deletedIds);
        rebuildFeedFromBuckets(true);
    };

    try {
        realtimeUnsubs.push(onSnapshot(
            query(collection(db, 'news'), orderBy('createdAt', 'desc'), limit(25)),
            handleBucketUpdate('news', mapNewsDocs),
            (err) => console.warn('Realtime news notifications:', err?.code || err)
        ));

        realtimeUnsubs.push(onSnapshot(
            query(collection(db, 'global_notifications'), orderBy('createdAt', 'desc'), limit(25)),
            handleBucketUpdate('global', mapGlobalDocs),
            (err) => console.warn('Realtime global notifications:', err?.code || err)
        ));

        const currentUser = auth ? auth.currentUser : null;
        if (currentUser && currentUser.uid) {
            realtimeUnsubs.push(onSnapshot(
                query(collection(db, 'users', currentUser.uid, 'notifications'), orderBy('createdAt', 'desc'), limit(50)),
                handleBucketUpdate('user', mapUserDocs),
                (err) => console.warn('Realtime user notifications:', err?.code || err)
            ));

            realtimeUnsubs.push(onSnapshot(
                query(collection(db, 'orders'), where('userId', '==', currentUser.uid), limit(25)),
                (snapshot) => {
                    const readIds = getStoredReadIds();
                    const deletedIds = getStoredDeletedIds();
                    const rawOrders = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
                    sourceBuckets.orders = generateOrderNotifications(rawOrders, readIds, deletedIds, pathPrefix);
                    rebuildFeedFromBuckets(true);
                },
                (err) => console.warn('Realtime order notifications:', err?.code || err)
            ));
        } else {
            sourceBuckets.user = [];
            sourceBuckets.orders = [];
        }
    } catch (e) {
        console.warn('Lỗi khởi tạo realtime notifications:', e);
    }
}

// Tải danh sách thông báo từ Firestore
export async function loadNotificationFeed(pathPrefix = '') {
    if (!db) return [];

    const readIds = getStoredReadIds();
    const deletedIds = getStoredDeletedIds();
    const currentUser = auth ? auth.currentUser : null;
    lastLoadedUid = currentUser && currentUser.uid ? currentUser.uid : null;

    sourceBuckets = { news: [], global: [], user: [], orders: [] };

    try {
        const queries = [
            getDocs(query(collection(db, 'news'), orderBy('createdAt', 'desc'), limit(25))),
            getDocs(query(collection(db, 'global_notifications'), orderBy('createdAt', 'desc'), limit(25)))
        ];

        if (currentUser && currentUser.uid) {
            queries.push(getDocs(query(collection(db, 'users', currentUser.uid, 'notifications'), orderBy('createdAt', 'desc'), limit(50))));
            queries.push(getDocs(query(collection(db, 'orders'), where('userId', '==', currentUser.uid), limit(25))));
        }

        const results = await Promise.allSettled(queries);

        if (results[0].status === 'fulfilled' && results[0].value) {
            sourceBuckets.news = mapNewsDocs(results[0].value.docs, pathPrefix, readIds, deletedIds);
        }
        if (results[1].status === 'fulfilled' && results[1].value) {
            sourceBuckets.global = mapGlobalDocs(results[1].value.docs, pathPrefix, readIds, deletedIds);
        }
        if (results[2] && results[2].status === 'fulfilled' && results[2].value) {
            sourceBuckets.user = mapUserDocs(results[2].value.docs, pathPrefix, readIds, deletedIds);
        }
        if (results[3] && results[3].status === 'fulfilled' && results[3].value) {
            const rawOrders = results[3].value.docs.map(d => ({ id: d.id, ...d.data() }));
            sourceBuckets.orders = generateOrderNotifications(rawOrders, readIds, deletedIds, pathPrefix);
        }

        rebuildFeedFromBuckets(false);
        knownItemIds = new Set(feedItems.map(it => it.id));
        hasCompletedInitialFeedLoad = true;
        setupRealtimeListeners(pathPrefix);
    } catch (e) {
        console.warn('Lỗi tải danh sách thông báo Web:', e);
    }

    return feedItems;
}

// Cập nhật số lượng huy hiệu thông báo chưa đọc
function updateBadgeCount() {
    const badgeEl = document.getElementById('notif-count-badge');
    const bellBtn = document.getElementById('btn-open-notifications');
    const pillEl = document.getElementById('notif-unread-pill-count');

    const totalUnread = feedItems.filter(it => !it.isRead).length;

    if (bellBtn) {
        bellBtn.classList.toggle('has-unread', totalUnread > 0);
    }

    if (badgeEl) {
        if (totalUnread > 0) {
            badgeEl.innerText = totalUnread > 99 ? '99+' : totalUnread;
            badgeEl.style.display = 'flex';
        } else {
            badgeEl.style.display = 'none';
            hideBellNudgeBubble();
        }
    }

    if (pillEl) {
        pillEl.innerText = totalUnread > 0 ? `${totalUnread} mới` : 'Đã đọc hết';
    }

    // Cập nhật số badge trên các tab
    const tabs = ['all', 'news', 'promo', 'order', 'system'];
    tabs.forEach(tabId => {
        const tabBadge = document.getElementById(`notif-tab-badge-${tabId}`);
        if (tabBadge) {
            let count = 0;
            if (tabId === 'all') count = totalUnread;
            else if (tabId === 'news') count = feedItems.filter(it => it.kind === 'article' && !it.isRead).length;
            else count = feedItems.filter(it => it.kind === 'notification' && it.type === tabId && !it.isRead).length;

            if (count > 0) {
                tabBadge.innerText = count > 99 ? '99+' : count;
                tabBadge.style.display = 'inline-block';
            } else {
                tabBadge.style.display = 'none';
            }
        }
    });

    syncTabTitle(totalUnread, false);
}

// Đánh dấu 1 thông báo đã đọc
export async function markAsRead(id) {
    const item = feedItems.find(it => it.id === id);
    if (!item) return;
    item.isRead = true;

    const readIds = getStoredReadIds();
    readIds.add(id);
    saveStoredReadIds(readIds);

    updateBadgeCount();
    renderNotificationList();
}

// Đánh dấu tất cả là đã đọc
export async function markAllAsRead() {
    const readIds = getStoredReadIds();
    feedItems.forEach(it => {
        it.isRead = true;
        readIds.add(it.id);
    });
    saveStoredReadIds(readIds);

    updateBadgeCount();
    renderNotificationList();
}

// Xóa 1 thông báo khỏi danh sách
export async function deleteNotification(id, event) {
    if (event) event.stopPropagation();

    feedItems = feedItems.filter(it => it.id !== id);

    const deletedIds = getStoredDeletedIds();
    deletedIds.add(id);
    saveStoredDeletedIds(deletedIds);

    // Nếu có trong Firestore cá nhân thì xóa thầm lặng
    if (auth && auth.currentUser) {
        try {
            deleteDoc(doc(db, 'users', auth.currentUser.uid, 'notifications', id)).catch(() => { });
        } catch (_) { }
    }

    updateBadgeCount();
    renderNotificationList();
}

// Hiển thị modal xem chi tiết thông báo
export function showNotificationDetailModal(item) {
    let modalBackdrop = document.getElementById('notif-detail-modal');
    if (!modalBackdrop) {
        modalBackdrop = document.createElement('div');
        modalBackdrop.id = 'notif-detail-modal';
        modalBackdrop.className = 'notif-modal-backdrop';
        document.body.appendChild(modalBackdrop);
    }

    let typeLabel = 'Thông báo';
    if (item.type === 'order') typeLabel = 'Đơn hàng';
    else if (item.type === 'promo') typeLabel = 'Ưu đãi & Khuyến mãi';
    else if (item.type === 'news') typeLabel = 'Tin tức gốm sứ';
    else if (item.type === 'system') typeLabel = 'Hệ thống';

    modalBackdrop.innerHTML = `
        <div class="notif-modal-card">
            <div class="notif-modal-header">
                <span class="notif-modal-tag"><i class="ti ${escapeNotifHtml(item.icon || 'ti-bell')}"></i> ${escapeNotifHtml(typeLabel)}</span>
                <button type="button" class="notif-modal-close" onclick="window.closeNotifModal()">&times;</button>
            </div>
            <div class="notif-modal-body">
                ${item.imageUrl ? `<img src="${escapeNotifHtml(item.imageUrl)}" alt="${escapeNotifHtml(item.title)}" class="notif-modal-img">` : ''}
                <h3 class="notif-modal-title">${escapeNotifHtml(item.title)}</h3>
                <span class="notif-modal-time">${escapeNotifHtml(item.time)}</span>
                <div class="notif-modal-text">${escapeNotifHtml(item.message)}</div>
            </div>
            <div class="notif-modal-footer">
                ${item.link ? `<a href="${escapeNotifHtml(normalizeWebLink(item.link, pathPrefixGlobal))}" class="notif-modal-btn primary">Xem chi tiết &rarr;</a>` : ''}
                <button type="button" class="notif-modal-btn secondary" onclick="window.closeNotifModal()">Đóng</button>
            </div>
        </div>
    `;

    modalBackdrop.style.display = 'flex';
    modalBackdrop.onclick = (e) => {
        if (e.target === modalBackdrop) window.closeNotifModal();
    };
}

window.closeNotifModal = function () {
    const modalBackdrop = document.getElementById('notif-detail-modal');
    if (modalBackdrop) modalBackdrop.style.display = 'none';
};

// Hiển thị Toast thông báo nổi trên góc phải màn hình
export function showWebNotificationToast(item) {
    if (!item) return;
    let toast = document.getElementById('web-notif-toast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'web-notif-toast';
        toast.className = 'web-notif-toast';
        document.body.appendChild(toast);
    }

    const hideToast = () => {
        if (toastHideTimer) {
            clearTimeout(toastHideTimer);
            toastHideTimer = null;
        }
        toast.classList.add('hiding');
    };

    const scheduleToastHide = (delayMs = 6000) => {
        if (toastHideTimer) clearTimeout(toastHideTimer);
        toastHideTimer = setTimeout(hideToast, delayMs);
    };

    toast.className = 'web-notif-toast';
    toast.innerHTML = `
        <div class="toast-icon-wrap"><i class="ti ${escapeNotifHtml(item.icon || 'ti-bell')}"></i></div>
        <div class="toast-body">
            <div class="toast-eyebrow"><span class="toast-eyebrow-dot" aria-hidden="true"></span> Thông báo mới</div>
            <h4 class="toast-title">${escapeNotifHtml(item.title)}</h4>
            ${item.message ? `<p class="toast-message">${escapeNotifHtml(item.message)}</p>` : ''}
            <span class="toast-cta">Xem ngay &rarr;</span>
        </div>
        <button type="button" class="toast-close-btn" aria-label="Đóng thông báo">&times;</button>
    `;

    const bodyEl = toast.querySelector('.toast-body');
    const closeEl = toast.querySelector('.toast-close-btn');
    if (bodyEl) {
        bodyEl.onclick = () => {
            hideToast();
            window.handleNotifItemClick(item.id);
        };
    }
    if (closeEl) {
        closeEl.onclick = (e) => {
            e.stopPropagation();
            hideToast();
        };
    }

    toast.onmouseenter = () => {
        if (toastHideTimer) {
            clearTimeout(toastHideTimer);
            toastHideTimer = null;
        }
    };
    toast.onmouseleave = () => scheduleToastHide(2500);

    scheduleToastHide(6000);
}

// Xử lý khi bấm vào 1 mục thông báo
window.handleNotifItemClick = async function (id) {
    const item = feedItems.find(it => it.id === id);
    if (!item) return;

    await markAsRead(id);

    // Đóng dropdown thông báo
    const dropdown = document.getElementById('notification-dropdown');
    if (dropdown) dropdown.style.display = 'none';
    isDropdownOpen = false;

    // Điều hướng theo loại
    if (item.link) {
        window.location.href = normalizeWebLink(item.link, pathPrefixGlobal);
        return;
    }

    // Nếu không có link, mở modal xem chi tiết
    showNotificationDetailModal(item);
};

window.handleDeleteNotif = function (id, event) {
    deleteNotification(id, event);
};

// Render danh sách thông báo theo filter đang chọn
function renderNotificationList() {
    const listEl = document.getElementById('notif-list-container');
    if (!listEl) return;

    // Lọc theo tab
    const filtered = feedItems.filter(item => {
        if (currentFilter === 'all') return true;
        if (currentFilter === 'news') return item.kind === 'article';
        return item.kind === 'notification' && item.type === currentFilter;
    });

    if (filtered.length === 0) {
        const empty = EMPTY_STATES[currentFilter] || EMPTY_STATES.all;
        listEl.innerHTML = `
            <div class="notif-empty-state">
                <div class="notif-empty-icon"><i class="ti ${empty.icon}"></i></div>
                <div class="notif-empty-title">${empty.title}</div>
                <p class="notif-empty-desc">${empty.desc}</p>
            </div>
        `;
        return;
    }

    listEl.innerHTML = filtered.map(item => {
        const isUnread = !item.isRead;
        const safeId = escapeNotifHtml(item.id);
        return `
            <div class="notif-item ${isUnread ? 'unread' : ''}" onclick="window.handleNotifItemClick('${safeId}')">
                <div class="notif-icon-box">
                    <i class="ti ${escapeNotifHtml(item.icon || 'ti-bell')}"></i>
                </div>
                <div class="notif-item-body">
                    <div class="notif-item-header">
                        <h4 class="notif-item-title">${escapeNotifHtml(item.title)}</h4>
                        ${isUnread ? '<span class="notif-unread-dot"></span>' : ''}
                    </div>
                    <p class="notif-item-message">${escapeNotifHtml(item.message)}</p>
                    <div class="notif-item-footer">
                        <span class="notif-item-time">${escapeNotifHtml(item.time)}</span>
                        <button type="button" class="notif-btn-delete" title="Xóa thông báo" onclick="window.handleDeleteNotif('${safeId}', event)">
                            <i class="ti ti-trash"></i>
                        </button>
                    </div>
                </div>
                ${item.imageUrl && item.kind === 'article' ? `
                    <img src="${escapeNotifHtml(item.imageUrl)}" alt="${escapeNotifHtml(item.title)}" class="notif-item-thumb">
                ` : ''}
            </div>
        `;
    }).join('');
}

// Biến hỗ trợ cuộn và vuốt danh mục thông báo trên PC & Mobile
let isDraggingTabs = false;
let tabsDragStartX = 0;
let tabsStartScrollLeft = 0;
let tabsHasDraggedDistance = 0;

// Chuyển đổi tab lọc
window.switchNotifTab = function (tabId) {
    if (tabsHasDraggedDistance > 6) {
        // Người dùng đang kéo vuốt thanh tab, bỏ qua kích hoạt chuyển tab
        return;
    }
    currentFilter = tabId;

    // Cập nhật class active cho nút tab
    const tabChips = document.querySelectorAll('.notif-tab-chip');
    tabChips.forEach(chip => {
        if (chip.getAttribute('data-tab') === tabId) {
            chip.classList.add('active');
            try {
                chip.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
            } catch (_) { }
        } else {
            chip.classList.remove('active');
        }
    });

    renderNotificationList();
};

window.handleMarkAllNotifsRead = function () {
    markAllAsRead();
};

// Căn chỉnh vị trí dropdown thông báo an toàn trên Desktop, chống tràn mép màn hình
export function repositionDropdownSafely(dropdown) {
    if (!dropdown) return;
    if (window.innerWidth <= 576) {
        dropdown.style.right = '';
        return;
    }
    dropdown.style.right = '-20px';
    const rect = dropdown.getBoundingClientRect();
    const margin = 16;
    if (rect.right > window.innerWidth - margin) {
        const excess = rect.right - (window.innerWidth - margin);
        dropdown.style.right = `${-20 + excess}px`;
    } else if (rect.left < margin) {
        const excess = margin - rect.left;
        dropdown.style.right = `${-20 - excess}px`;
    }
}

// Khởi tạo các tương tác cuộn mượt cho thanh danh mục trên PC
export function setupTabsInteractions(dropdownEl) {
    if (!dropdownEl) return;
    const tabsBar = dropdownEl.querySelector('#notif-tabs-bar');
    const prevBtn = dropdownEl.querySelector('#notif-tab-arrow-prev');
    const nextBtn = dropdownEl.querySelector('#notif-tab-arrow-next');
    if (!tabsBar || tabsBar.dataset.interactionsBound) return;
    tabsBar.dataset.interactionsBound = 'true';

    function updateArrowVisibility() {
        if (!prevBtn || !nextBtn) return;
        const maxScroll = tabsBar.scrollWidth - tabsBar.clientWidth;
        if (maxScroll <= 4) {
            prevBtn.classList.remove('visible');
            nextBtn.classList.remove('visible');
            return;
        }
        if (tabsBar.scrollLeft > 6) {
            prevBtn.classList.add('visible');
        } else {
            prevBtn.classList.remove('visible');
        }
        if (tabsBar.scrollLeft < maxScroll - 6) {
            nextBtn.classList.add('visible');
        } else {
            nextBtn.classList.remove('visible');
        }
    }

    tabsBar.addEventListener('scroll', updateArrowVisibility, { passive: true });

    // Click nút mũi tên trái / phải
    if (prevBtn) {
        prevBtn.onclick = (e) => {
            e.stopPropagation();
            tabsBar.scrollBy({ left: -140, behavior: 'smooth' });
            setTimeout(updateArrowVisibility, 250);
        };
    }
    if (nextBtn) {
        nextBtn.onclick = (e) => {
            e.stopPropagation();
            tabsBar.scrollBy({ left: 140, behavior: 'smooth' });
            setTimeout(updateArrowVisibility, 250);
        };
    }

    // Cuộn ngang bằng con lăn chuột (Mouse Wheel to Horizontal Scroll) trên PC
    tabsBar.addEventListener('wheel', (e) => {
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (tabsBar.scrollWidth > tabsBar.clientWidth && delta !== 0) {
            e.preventDefault();
            tabsBar.scrollLeft += delta * 0.85;
            updateArrowVisibility();
        }
    }, { passive: false });

    // Kéo thả chuột để cuộn (Mouse Drag to Pan)
    tabsBar.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        isDraggingTabs = true;
        tabsHasDraggedDistance = 0;
        tabsDragStartX = e.pageX;
        tabsStartScrollLeft = tabsBar.scrollLeft;
        tabsBar.classList.add('is-dragging');
    });

    window.addEventListener('mousemove', (e) => {
        if (!isDraggingTabs) return;
        const moveDist = e.pageX - tabsDragStartX;
        tabsHasDraggedDistance = Math.abs(moveDist);
        tabsBar.scrollLeft = tabsStartScrollLeft - moveDist;
        updateArrowVisibility();
    });

    window.addEventListener('mouseup', () => {
        if (isDraggingTabs) {
            isDraggingTabs = false;
            tabsBar.classList.remove('is-dragging');
            setTimeout(() => { tabsHasDraggedDistance = 0; }, 60);
        }
    });

    if (window.ResizeObserver) {
        const ro = new ResizeObserver(() => {
            updateArrowVisibility();
        });
        ro.observe(tabsBar);
    }

    setTimeout(updateArrowVisibility, 60);
}

// Khởi tạo giao diện dropdown trung tâm thông báo
function buildNotificationDropdownUI(dropdownEl) {
    if (!dropdownEl) return;

    dropdownEl.innerHTML = `
        <div class="notif-dropdown-header">
            <div class="notif-title-group">
                <h3 class="notif-header-title">Thông báo</h3>
                <span class="notif-unread-pill" id="notif-unread-pill-count">0 mới</span>
            </div>
            <button type="button" class="notif-mark-read-btn" onclick="window.handleMarkAllNotifsRead()" title="Đánh dấu tất cả đã đọc">
                <i class="ti ti-checks"></i>
                <span>Đã đọc tất cả</span>
            </button>
        </div>

        <div class="notif-tabs-wrapper">
            <button type="button" class="notif-tab-arrow prev" id="notif-tab-arrow-prev" title="Cuộn sang trái" aria-label="Cuộn sang trái">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                    <polyline points="15 18 9 12 15 6"></polyline>
                </svg>
            </button>
            <div class="notif-tabs-bar" id="notif-tabs-bar">
                <button type="button" class="notif-tab-chip active" data-tab="all" onclick="window.switchNotifTab('all')">
                    <span>Tất cả</span>
                    <span class="notif-tab-badge" id="notif-tab-badge-all" style="display: none;">0</span>
                </button>
                <button type="button" class="notif-tab-chip" data-tab="news" title="Tin tức &amp; Gốm sứ" onclick="window.switchNotifTab('news')">
                    <span>Tin tức</span>
                    <span class="notif-tab-badge" id="notif-tab-badge-news" style="display: none;">0</span>
                </button>
                <button type="button" class="notif-tab-chip" data-tab="promo" onclick="window.switchNotifTab('promo')">
                    <span>Khuyến mãi</span>
                    <span class="notif-tab-badge" id="notif-tab-badge-promo" style="display: none;">0</span>
                </button>
                <button type="button" class="notif-tab-chip" data-tab="order" onclick="window.switchNotifTab('order')">
                    <span>Đơn hàng</span>
                    <span class="notif-tab-badge" id="notif-tab-badge-order" style="display: none;">0</span>
                </button>
                <button type="button" class="notif-tab-chip" data-tab="system" onclick="window.switchNotifTab('system')">
                    <span>Hệ thống</span>
                    <span class="notif-tab-badge" id="notif-tab-badge-system" style="display: none;">0</span>
                </button>
            </div>
            <button type="button" class="notif-tab-arrow next" id="notif-tab-arrow-next" title="Cuộn sang phải" aria-label="Cuộn sang phải">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                    <polyline points="9 18 15 12 9 6"></polyline>
                </svg>
            </button>
        </div>

        <div class="notif-list-container" id="notif-list-container">
            <div class="notif-empty-state">
                <div class="notif-empty-icon"><i class="ti ti-bell"></i></div>
                <div class="notif-empty-title">Đang đồng bộ thông báo...</div>
            </div>
        </div>

        <div class="notif-dropdown-footer">
            <a href="${pathPrefixGlobal}blog/" class="notif-footer-link">
                <span>Khám phá tin tức &amp; ưu đãi Tiệm Nhà Gốm</span>
                <i class="ti ti-arrow-right"></i>
            </a>
        </div>
    `;

    setupTabsInteractions(dropdownEl);
}

// Bật / Tắt Dropdown thông báo
export function toggleNotificationDropdown() {
    const dropdown = document.getElementById('notification-dropdown');
    const btn = document.getElementById('btn-open-notifications');
    if (!dropdown || !btn) return;

    isDropdownOpen = !isDropdownOpen;
    if (isDropdownOpen) {
        hideBellNudgeBubble();
        dropdown.style.display = 'flex';
        btn.setAttribute('aria-expanded', 'true');
        repositionDropdownSafely(dropdown);
        renderNotificationList();
        updateBadgeCount();
        const tabsBar = dropdown.querySelector('#notif-tabs-bar');
        if (tabsBar) {
            setupTabsInteractions(dropdown);
            tabsBar.dispatchEvent(new Event('scroll'));
        }
    } else {
        dropdown.style.display = 'none';
        btn.setAttribute('aria-expanded', 'false');
    }
}

// Lắng nghe sự kiện click ngoài màn hình để đóng dropdown
function setupClickOutsideListeners() {
    document.addEventListener('click', (e) => {
        const wrapper = document.getElementById('header-notif-wrapper');
        const dropdown = document.getElementById('notification-dropdown');
        if (!wrapper || !dropdown) return;

        if (isDropdownOpen && !wrapper.contains(e.target)) {
            dropdown.style.display = 'none';
            isDropdownOpen = false;
            const btn = document.getElementById('btn-open-notifications');
            if (btn) btn.setAttribute('aria-expanded', 'false');
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && isDropdownOpen) {
            const dropdown = document.getElementById('notification-dropdown');
            if (dropdown) dropdown.style.display = 'none';
            isDropdownOpen = false;
        }
    });

    window.addEventListener('resize', () => {
        if (isDropdownOpen) {
            const dropdown = document.getElementById('notification-dropdown');
            repositionDropdownSafely(dropdown);
        }
    });
}

// Khởi tạo toàn bộ Hệ thống Thông báo trên Web
export async function initWebNotifications(pathPrefix = '') {
    pathPrefixGlobal = pathPrefix;

    const btnOpen = document.getElementById('btn-open-notifications');
    const dropdown = document.getElementById('notification-dropdown');

    if (btnOpen && !btnOpen.dataset.bound) {
        btnOpen.dataset.bound = 'true';
        btnOpen.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleNotificationDropdown();
        });
    }

    if (dropdown) {
        buildNotificationDropdownUI(dropdown);
    }

    if (!hasInitialized) {
        setupClickOutsideListeners();
        document.addEventListener('visibilitychange', () => {
            const unread = feedItems.filter(it => !it.isRead).length;
            if (!document.hidden) hasRealtimeAlertPrefix = false;
            syncTabTitle(unread, false);
        });
        hasInitialized = true;
    }

    // Tải dữ liệu ban đầu + bật lắng nghe realtime
    await loadNotificationFeed(pathPrefix);

    const initialUnread = feedItems.filter(it => !it.isRead).length;
    if (initialUnread > 0) {
        try {
            if (!window.sessionStorage || !window.sessionStorage.getItem(SESSION_BELL_RUNG_KEY)) {
                triggerBellRing();
                if (window.sessionStorage) window.sessionStorage.setItem(SESSION_BELL_RUNG_KEY, '1');
            }
            if (!window.sessionStorage || !window.sessionStorage.getItem(SESSION_NUDGE_SHOWN_KEY)) {
                showBellNudgeBubble(initialUnread);
                if (window.sessionStorage) window.sessionStorage.setItem(SESSION_NUDGE_SHOWN_KEY, '1');
            }
        } catch (_) {
            triggerBellRing();
            showBellNudgeBubble(initialUnread);
        }
    }

    // Lắng nghe đăng nhập / đăng xuất để làm mới feed & listener realtime
    if (auth && !window.__notifAuthBound) {
        window.__notifAuthBound = true;
        auth.onAuthStateChanged(async (user) => {
            const nextUid = user && user.uid ? user.uid : null;
            if (nextUid === lastLoadedUid) return;
            hasCompletedInitialFeedLoad = false;
            knownItemIds.clear();
            cleanupRealtimeListeners();
            await loadNotificationFeed(pathPrefixGlobal);
        });
    }
}

// Gắn sẵn vào window để tiện gọi từ utils.js hoặc console
window.initWebNotifications = initWebNotifications;

