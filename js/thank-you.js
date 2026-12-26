import { db, auth, initHeader, sendEmailNotification } from "./utils.js";
import { doc, getDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-functions.js";

async function redirectToApiPayGateway(orderId, amount, existingPayUrl = '') {
    if (existingPayUrl) {
        window.location.href = existingPayUrl;
        return;
    }
    const functions = getFunctions(db.app, 'asia-southeast1');
    const createApiPayCheckout = httpsCallable(functions, 'createApiPayCheckout');
    const result = await createApiPayCheckout({ orderId, amount });
    if (!result.data?.success || !result.data?.payUrl) {
        throw new Error('Không nhận được đường dẫn thanh toán từ ApiPay.');
    }
    window.location.href = result.data.payUrl;
}

async function initThankYouPage() {
    const urlParams = new URLSearchParams(window.location.search);
    let txnRef = urlParams.get('vnp_TxnRef');
    let orderIdFromTxn = txnRef ? txnRef.split('_')[0] : null;
    const orderId = urlParams.get('id') || orderIdFromTxn;
    const vnpResponseCode = urlParams.get('vnp_ResponseCode');
    const rawGatewayParam = (urlParams.get('apipay') || urlParams.get('sepay') || '').toLowerCase();
    const rawStatusParam = (urlParams.get('status') || urlParams.get('payment_status') || '').toLowerCase();
    const rawCancelParam = (urlParams.get('cancel') || urlParams.get('cancelled') || '').toLowerCase();
    const isGatewayCancelParam =
        rawGatewayParam === 'cancel' ||
        rawGatewayParam === 'cancelled' ||
        rawGatewayParam === 'canceled' ||
        rawStatusParam === 'cancel' ||
        rawStatusParam === 'cancelled' ||
        rawStatusParam === 'canceled' ||
        rawStatusParam === 'failed' ||
        rawCancelParam === '1' ||
        rawCancelParam === 'true';
    const gatewayStatus = isGatewayCancelParam ? 'cancel' : rawGatewayParam;
    const orderIdDisplay = document.getElementById('order-id-display');

    if (!orderId) {
        window.location.href = "../index.html";
        return;
    }

    if (orderIdDisplay) orderIdDisplay.innerText = orderId;

    try {
        const orderSnap = await getDoc(doc(db, "orders", orderId));
        if (orderSnap.exists()) {
            const order = orderSnap.data();
            
            // Xử lý giao diện nếu là kết quả từ VNPay
            if (vnpResponseCode) {
                const titleEl = document.querySelector('.page-title');
                const iconEl = document.querySelector('.checkout-section > div:first-child');
                const descEl = document.querySelector('.checkout-section > p:nth-of-type(2)');
                
                if (vnpResponseCode === '00') {
                    if (titleEl) titleEl.innerText = 'Thanh toán VNPay thành công!';
                    if (descEl) descEl.innerText = 'Cảm ơn bạn. Chúng tôi đã nhận được thanh toán và đang tiến hành xử lý đơn hàng.';
                } else {
                    if (titleEl) {
                        titleEl.innerText = 'Thanh toán VNPay thất bại hoặc đã hủy';
                        titleEl.style.color = '#c0392b';
                    }
                    if (iconEl) {
                        iconEl.innerText = 'X';
                        iconEl.style.color = '#c0392b';
                    }
                    if (descEl) descEl.innerText = 'Đơn hàng của bạn chưa được thanh toán thành công. Nếu bạn đã bị trừ tiền, vui lòng liên hệ Tiệm Nhà Gốm để được hỗ trợ.';
                }
            }

            // Hiển thị tóm tắt đơn hàng (Sản phẩm, giá, địa chỉ)
            renderOrderSummary(order);

            // Hiển thị nút xem đơn hàng nếu user đã login
            if (order.userId !== 'guest') {
                const viewBtn = document.getElementById('view-orders-btn');
                if (viewBtn) viewBtn.style.display = 'inline-flex';
            }

            // Xử lý thanh toán chuyển khoản qua Cổng thanh toán ApiPay
            if (order.paymentMethod === 'bank_transfer') {
                renderBankQR(order, orderId, gatewayStatus);
            }
        }
    } catch (e) { console.error(e); }
}

function renderOrderSummary(order) {
    const grid = document.getElementById('thankyou-grid') || document.querySelector('.checkout-section');
    const summaryDiv = document.createElement('div');
    summaryDiv.className = 'order-summary-details';
    summaryDiv.style = "width: 100%; box-sizing: border-box; text-align: left; background: #fff; padding: 1.75rem; border-radius: 16px; border: 1px solid #EFEAE3; box-shadow: 0 8px 24px rgba(35, 27, 21, 0.04);";

    const itemsHtml = order.items.map(item => {
        const vText = [item.comboVariant, item.color, item.pattern, item.variant].filter(Boolean).join(' / ') || 'Mặc định';
        return `
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem; padding-bottom: 1rem; border-bottom: 1px solid #f9f9f9;">
            <div style="display: flex; align-items: center; gap: 15px; min-width: 0;">
                <img src="${item.image}" style="width: 50px; height: 50px; object-fit: cover; border-radius: 4px; flex-shrink: 0;">
                <div style="min-width: 0;">
                    <h5 style="margin: 0; font-size: 0.9rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${item.name}</h5>
                    <p style="margin: 0; font-size: 0.8rem; color: #888;">Phân loại: ${vText} x ${item.quantity}</p>
                </div>
            </div>
            <span style="font-weight: 600; white-space: nowrap; margin-left: 10px;">${new Intl.NumberFormat('vi-VN').format(item.price * item.quantity)}đ</span>
        </div>`;
    }).join('');

    summaryDiv.innerHTML = `
        <h4 style="margin-bottom: 1.5rem; border-bottom: 1px solid #eee; padding-bottom: 10px; font-family: var(--font-serif);">Tóm tắt đơn hàng</h4>
        ${itemsHtml}
        <div style="margin-top: 1.5rem;">
            <div style="display: flex; justify-content: space-between; font-size: 0.9rem; margin-bottom: 8px;">
                <span>Phí vận chuyển:</span>
                <span>${new Intl.NumberFormat('vi-VN').format(order.shippingFee || 0)}đ</span>
            </div>
            ${(() => {
                const discVal = Number(order.discountAmount || order.discountVal || order.discount || 0);
                if (discVal <= 0) return '';
                const label = order.couponCode ? `Giảm giá (Mã ${order.couponCode})` : (order.source === 'pos' ? 'Giảm giá trực tiếp tại shop (POS)' : 'Giảm giá');
                return `
                <div style="display: flex; justify-content: space-between; font-size: 0.9rem; margin-bottom: 8px; color: #ea580c; font-weight: 500;">
                    <span><i class="ti ti-tag"></i> ${label}:</span>
                    <span>-${new Intl.NumberFormat('vi-VN').format(discVal)}đ</span>
                </div>`;
            })()}
            ${(order.membershipDiscount && Number(order.membershipDiscount) > 0) ? `
            <div style="display: flex; justify-content: space-between; font-size: 0.9rem; margin-bottom: 8px; color: #d97706; font-weight: 600;">
                <span><i class="ti ti-crown"></i> Ưu đãi thành viên (Membership):</span>
                <span>-${new Intl.NumberFormat('vi-VN').format(order.membershipDiscount)}đ</span>
            </div>` : ''}
            <div style="display: flex; justify-content: space-between; font-weight: 700; font-size: 1.2rem; border-top: 2px solid #eee; padding-top: 15px; margin-top: 15px;">
                <span>Tổng thanh toán:</span>
                <span style="color: #c0392b;">${new Intl.NumberFormat('vi-VN').format(order.totalAmount)}đ</span>
            </div>
        </div>
        
        <div style="margin-top: 2rem; padding-top: 1.5rem; border-top: 1px solid #eee;">
            <h5 style="margin-bottom: 10px; font-size: 0.85rem; text-transform: uppercase; color: #888; letter-spacing: 1px;">Thông tin nhận hàng</h5>
            <p style="font-size: 0.9rem; color: #333; margin: 0;"><strong>${order.shippingAddress.fullName}</strong> | ${order.shippingAddress.phone}</p>
            <p style="font-size: 0.85rem; color: #666; margin: 5px 0 0;">${order.shippingAddress.address}</p>
            <p style="font-size: 0.85rem; color: #666; margin: 8px 0 0;">Hình thức: <strong>${
                order.paymentMethod === 'COD' ? 'Thanh toán khi nhận hàng (COD)' : 
                (order.paymentMethod === 'vnpay' ? 'Thanh toán qua VNPay' : 'Chuyển khoản ngân hàng')
            }</strong></p>
        </div>
    `;

    if (grid.id === 'thankyou-grid') {
        grid.appendChild(summaryDiv);
    } else {
        const actions = document.querySelector('.cart-actions');
        grid.insertBefore(summaryDiv, actions);
    }
}

function renderBankQR(order, orderId, gatewayStatus = '') {
    // Tuyệt đối không chạy đồng hồ đếm ngược 10 phút / tự hủy với đơn COD hoặc Tiền mặt
    const pmLower = String(order?.paymentMethod || '').trim().toLowerCase();
    if (pmLower !== 'bank_transfer' && pmLower !== 'banking') return;

    const grid = document.getElementById('thankyou-grid') || document.querySelector('.checkout-section');
    if (grid.id === 'thankyou-grid') {
        grid.classList.add('has-qr');
    }
    const qrDiv = document.createElement('div');
    qrDiv.id = 'sepay-qr-box';
    qrDiv.style = "width: 100%; box-sizing: border-box; padding: 1.75rem; background: #FAF7F2; border: 1.5px solid #E5D6C5; border-radius: 16px; box-shadow: 0 8px 24px rgba(35, 27, 21, 0.04); transition: all 0.3s ease;";

    const amount = order.totalAmount;

    const PAYMENT_TIMEOUT_MS = 10 * 60 * 1000; // 10 phút
    const createdMs = order.orderDate?.toMillis
        ? order.orderDate.toMillis()
        : (order.orderDate?.seconds ? order.orderDate.seconds * 1000 : Date.now());
    const expiresAtMs = createdMs + PAYMENT_TIMEOUT_MS;

    const titleEl = document.querySelector('.page-title');
    const iconEl = document.querySelector('.checkout-section > div:first-child');
    const descEl = document.querySelector('.checkout-section > p:nth-of-type(2)');

    let countdownTimer = null;
    let unsubscribe = null;
    let isTerminated = false;

    const stopWatchers = () => {
        if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
        if (unsubscribe) { unsubscribe(); unsubscribe = null; }
    };

    const applyPageHeaderState = (mode) => {
        if (mode === 'paid') {
            if (iconEl) { iconEl.innerHTML = '<i class="ti ti-check"></i>'; iconEl.style.color = '#9C7156'; }
            if (titleEl) { titleEl.innerText = 'Đặt hàng thành công!'; titleEl.style.color = ''; }
            if (descEl) { descEl.innerText = 'Cảm ơn bạn! Tiệm Nhà Gốm đã nhận được thanh toán và đang tiến hành đóng gói đơn hàng của bạn.'; }
        } else if (mode === 'cancelled' || mode === 'expired') {
            if (iconEl) { iconEl.innerHTML = '<i class="ti ti-ban"></i>'; iconEl.style.color = '#c0392b'; }
            if (titleEl) {
                titleEl.innerText = mode === 'expired' ? 'Hết thời gian thanh toán' : 'Đã hủy thanh toán';
                titleEl.style.color = '#c0392b';
            }
            if (descEl) {
                descEl.innerText = mode === 'expired'
                    ? 'Đơn hàng đã tự động hủy do quá 10 phút chưa nhận được chuyển khoản. Bạn có thể đặt lại đơn mới bất cứ lúc nào.'
                    : 'Đơn hàng đã được hủy thanh toán theo yêu cầu của bạn.';
            }
        } else {
            if (iconEl) { iconEl.innerHTML = '<i class="ti ti-clock"></i>'; iconEl.style.color = '#9C7156'; }
            if (titleEl) { titleEl.innerText = 'Đơn hàng đang chờ thanh toán'; titleEl.style.color = '#231B15'; }
            if (descEl) { descEl.innerText = 'Vui lòng quét mã QR bên dưới trong vòng 10 phút để hoàn tất thanh toán. Đơn hàng sẽ tự động xác nhận đặt thành công ngay khi hệ thống nhận được chuyển khoản.'; }
        }
    };

    const renderPaidState = (paidAmt, shouldSendEmail = false) => {
        if (isTerminated) return;
        isTerminated = true;
        stopWatchers();
        applyPageHeaderState('paid');

        // Gửi email xác nhận đơn hàng 1 lần duy nhất sau khi thanh toán thành công
        if (shouldSendEmail) {
            const sentKey = `tng_paid_email_sent_${orderId}`;
            if (!localStorage.getItem(sentKey)) {
                localStorage.setItem(sentKey, '1');
                const toEmail = order.shippingAddress?.email || (auth.currentUser ? auth.currentUser.email : '');
                if (toEmail) {
                    const subtotalVal = (order.items || []).reduce((sum, it) => sum + (Number(it.price || 0) * Number(it.quantity || 1)), 0);
                    const ordersForEmail = (order.items || []).map(item => ({
                        image_url: item.image || 'https://via.placeholder.com/64',
                        name: item.name,
                        units: item.quantity,
                        price: new Intl.NumberFormat('vi-VN').format(item.price || 0)
                    }));
                    sendEmailNotification('order', {
                        to_email: toEmail,
                        customer_name: order.shippingAddress?.fullName || '',
                        customer_phone: order.shippingAddress?.phone || '',
                        order_id: orderId,
                        subtotal_amount: new Intl.NumberFormat('vi-VN').format(subtotalVal),
                        shipping_fee: new Intl.NumberFormat('vi-VN').format(order.shippingFee || 0),
                        total_amount: new Intl.NumberFormat('vi-VN').format(order.totalAmount || paidAmt || 0),
                        'cost.shipping': new Intl.NumberFormat('vi-VN').format(order.shippingFee || 0),
                        discount_amount: order.discountAmount > 0 ? new Intl.NumberFormat('vi-VN').format(order.discountAmount) : '0',
                        coupon_code: order.couponCode || 'Không có',
                        membership_discount: order.membershipDiscount > 0 ? new Intl.NumberFormat('vi-VN').format(order.membershipDiscount) : '0',
                        payment_method: 'Chuyển khoản ngân hàng (Đã thanh toán qua ApiPay)',
                        note: order.note || 'Không có ghi chú',
                        orders: ordersForEmail,
                        shipping_address: order.shippingAddress?.address || ''
                    });
                }
            }
        }

        qrDiv.style.border = "1.5px solid #9C7156";
        qrDiv.style.background = "#F7F1E9";
        qrDiv.innerHTML = `
            <div style="display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 0.5rem 0;">
                <div style="width: 56px; height: 56px; border-radius: 50%; background: #9C7156; color: #fff; display: inline-flex; align-items: center; justify-content: center; font-size: 1.6rem; font-weight: 700;">✓</div>
                <h3 style="font-family: var(--font-serif); margin: 4px 0 0; color: #231B15; font-size: 1.35rem;">Đã nhận thanh toán</h3>
                <p style="margin: 0; font-size: 0.95rem; color: #5B4B3F; line-height: 1.6;">
                    Tiệm Nhà Gốm đã nhận được <strong>${new Intl.NumberFormat('vi-VN').format(paidAmt || amount)}đ</strong> cho đơn hàng <strong>${orderId}</strong>. Đơn hàng của bạn đang được đóng gói cẩn thận!
                </p>
            </div>
        `;
    };

    const renderCancelledState = (mode = 'cancelled') => {
        if (isTerminated) return;
        isTerminated = true;
        stopWatchers();
        applyPageHeaderState(mode);
        qrDiv.style.border = "1.5px solid #E5C8B8";
        qrDiv.style.background = "#FCF8F5";
        qrDiv.innerHTML = `
            <div style="display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 0.5rem 0;">
                <div style="width: 54px; height: 54px; border-radius: 50%; background: #F3E5DE; color: #c0392b; display: inline-flex; align-items: center; justify-content: center; font-size: 1.5rem; font-weight: 700;">×</div>
                <h3 style="font-family: var(--font-serif); margin: 4px 0 0; color: #231B15; font-size: 1.25rem;">
                    ${mode === 'expired' ? 'Hết thời gian thanh toán (10 phút)' : 'Đơn hàng đã hủy thanh toán'}
                </h3>
                <p style="margin: 0; font-size: 0.9rem; color: #6B5B4E; line-height: 1.6;">
                    Giao dịch thanh toán cho đơn <strong>${orderId}</strong> đã bị hủy và không còn hiệu lực. Vui lòng tạo đơn mới nếu bạn vẫn muốn mua sản phẩm.
                </p>
            </div>
        `;
    };

    const triggerCancelApi = async (reason) => {
        try {
            const res = await fetch('/api/cancel-unpaid-order', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderId, reason }),
            });
            const data = await res.json().catch(() => ({}));
            if (data.alreadyPaid) {
                renderPaidState(amount);
                return;
            }
        } catch (err) {
            console.warn('Cancel unpaid order error:', err);
        }
        renderCancelledState(reason === 'expired' ? 'expired' : 'cancelled');
    };

    const renderWaitingState = () => {
        applyPageHeaderState('waiting');
        const isConfirming = gatewayStatus === 'success';
        const isErrorOnGateway = gatewayStatus === 'error';

        const headingText = isConfirming
            ? 'Đang xác nhận thanh toán từ ApiPay'
            : (isErrorOnGateway
                ? 'Thanh toán qua ApiPay chưa hoàn tất'
                : 'Thanh toán qua Cổng ApiPay');

        const noteText = isConfirming
            ? 'Hệ thống đang chờ ApiPay xác nhận giao dịch chuyển khoản. Trang sẽ tự động cập nhật ngay trong vài giây, bạn không cần chuyển khoản lại.'
            : 'Nhấn nút bên dưới để mở trang thanh toán ApiPay và quét mã VietQR tự động điền sẵn số tiền & nội dung đơn hàng.';

        qrDiv.innerHTML = `
            <style>
                @keyframes tngSePaySpin { to { transform: rotate(360deg); } }
            </style>
            <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 1.25rem; flex-wrap: wrap; gap: 8px;">
                <h3 style="font-family: var(--font-serif); margin: 0; font-size: 1.2rem; color: #231B15;">${headingText}</h3>
                <span style="display: inline-flex; align-items: center; gap: 7px; padding: 6px 14px; border-radius: 999px; background: #EFE6DA; color: #8A6147; font-size: 0.8rem; font-weight: 600;">
                    <span style="width: 11px; height: 11px; border: 2px solid #D6BFA9; border-top-color: #9C7156; border-radius: 50%; display: inline-block; animation: tngSePaySpin 0.9s linear infinite;"></span>
                    <span>${isConfirming ? 'Đang xác nhận' : 'Chờ thanh toán'} • <strong id="sepay-countdown" style="color: #231B15;">10:00</strong></span>
                </span>
            </div>
            <div style="background: #fff; border: 1px solid #EFEAE3; border-radius: 12px; padding: 6px 14px; margin-bottom: 1rem;">
                <div class="thankyou-bank-row">
                    <span class="thankyou-bank-label">Mã đơn hàng</span>
                    <span class="thankyou-bank-val"><strong>${orderId}</strong></span>
                </div>
                <div class="thankyou-bank-row">
                    <span class="thankyou-bank-label">Số tiền thanh toán</span>
                    <span class="thankyou-bank-val" style="color: #c0392b;">
                        <strong>${new Intl.NumberFormat('vi-VN').format(amount)}đ</strong>
                    </span>
                </div>
                <div class="thankyou-bank-row">
                    <span class="thankyou-bank-label">Cổng thanh toán</span>
                    <span class="thankyou-bank-val">ApiPay (Chuyển khoản VietQR)</span>
                </div>
            </div>
            <div style="margin: 0 0 1.25rem; padding: 10px 14px; border-radius: 10px; background: #F3EAE0; font-size: 0.84rem; color: #6B5646; line-height: 1.55;">
                ${noteText}
            </div>
            <div style="display: flex; flex-direction: column; align-items: center; gap: 10px;">
                ${!isConfirming ? `
                <button type="button" id="btn-pay-apipay" style="width: 100%; max-width: 320px; height: 46px; padding: 0 1.6rem; border-radius: 999px; border: none; background: #9C7156; color: #fff; font-size: 0.92rem; font-weight: 600; cursor: pointer; transition: all 0.2s;">
                    ${isErrorOnGateway ? 'Thử thanh toán lại qua ApiPay' : 'Thanh toán ngay qua Cổng ApiPay'}
                </button>` : ''}
                <button type="button" id="btn-cancel-payment" style="height: 42px; padding: 0 1.6rem; border-radius: 999px; border: 1px solid #DFC2B4; background: #fff; color: #9C4221; font-size: 0.86rem; font-weight: 600; cursor: pointer; transition: all 0.2s;">
                    Hủy thanh toán
                </button>
            </div>
        `;

        const payApiPayBtn = qrDiv.querySelector('#btn-pay-apipay');
        if (payApiPayBtn) {
            payApiPayBtn.addEventListener('click', async () => {
                payApiPayBtn.disabled = true;
                payApiPayBtn.innerText = 'Đang chuyển sang ApiPay...';
                try {
                    await redirectToApiPayGateway(orderId, amount, order.apipayPayUrl || '');
                } catch (err) {
                    console.error('ApiPay checkout retry error:', err);
                    alert(err?.message || 'Không thể kết nối Cổng thanh toán ApiPay. Vui lòng thử lại.');
                    payApiPayBtn.disabled = false;
                    payApiPayBtn.innerText = 'Thử thanh toán lại qua ApiPay';
                }
            });
        }

        const cancelBtn = qrDiv.querySelector('#btn-cancel-payment');
        if (cancelBtn) {
            cancelBtn.addEventListener('click', async () => {
                const confirmed = window.confirm('Bạn có chắc muốn hủy thanh toán và hủy đơn hàng này không?');
                if (!confirmed) return;
                cancelBtn.disabled = true;
                cancelBtn.innerText = 'Đang hủy...';
                await triggerCancelApi('user_cancelled');
            });
        }

        const updateCountdown = () => {
            const remainMs = Math.max(0, expiresAtMs - Date.now());
            const totalSec = Math.floor(remainMs / 1000);
            const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
            const secs = String(totalSec % 60).padStart(2, '0');
            const cdEl = qrDiv.querySelector('#sepay-countdown');
            if (cdEl) cdEl.textContent = `${mins}:${secs}`;
            if (remainMs <= 0) {
                stopWatchers();
                triggerCancelApi('expired');
            }
        };

        updateCountdown();
        countdownTimer = setInterval(updateCountdown, 1000);
    };

    const checkApiPayStatusFromServer = async () => {
        if (!order.apipayPublicId) return { status: 'pending' };
        try {
            const res = await fetch('/api/apipay-status', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderId }),
            });
            const data = await res.json().catch(() => ({}));
            return data || { status: 'pending' };
        } catch (err) {
            console.warn('checkApiPayStatus error:', err);
            return { status: 'pending' };
        }
    };

    const startRealtimeWaiting = () => {
        if (isTerminated) return;
        renderWaitingState();
        unsubscribe = onSnapshot(doc(db, "orders", orderId), (snap) => {
            if (!snap.exists()) return;
            const liveOrder = snap.data() || {};
            const liveStatus = String(liveOrder.status || '').toLowerCase();
            if (liveOrder.paymentStatus === 'paid' || liveOrder.isPaid === true) {
                renderPaidState(liveOrder.paidAmount || liveOrder.totalAmount || amount, true);
            } else if (liveStatus.includes('hủy') || liveStatus.includes('cancel') || liveOrder.paymentStatus === 'cancelled' || liveOrder.paymentStatus === 'expired') {
                renderCancelledState(liveOrder.paymentStatus === 'expired' ? 'expired' : 'cancelled');
            }
        }, (err) => {
            console.warn('SePay realtime listener warning:', err);
        });
    };

    const statusLower = String(order.status || '').toLowerCase();
    const alreadyPaid = order.paymentStatus === 'paid' || order.isPaid === true;
    const alreadyCancelled = statusLower.includes('hủy') || statusLower.includes('cancel') || order.paymentStatus === 'cancelled' || order.paymentStatus === 'expired';

    if (alreadyPaid) {
        renderPaidState(order.paidAmount || amount, gatewayStatus === 'success' || gatewayStatus === 'return');
    } else if (alreadyCancelled) {
        renderCancelledState(order.paymentStatus === 'expired' ? 'expired' : 'cancelled');
    } else if (gatewayStatus === 'cancel') {
        triggerCancelApi('user_cancelled');
    } else if (Date.now() >= expiresAtMs) {
        triggerCancelApi('expired');
    } else if (order.apipayPublicId && (gatewayStatus === 'return' || gatewayStatus === 'success' || document.referrer.includes('apipay.vn'))) {
        // Khách vừa quay về từ cổng ApiPay: hỏi thẳng trạng thái trên ApiPay trước.
        // Nếu khách đã bấm "Hủy thanh toán" trên ApiPay -> hủy đơn ngay lập tức, không chờ nữa!
        applyPageHeaderState('waiting');
        qrDiv.innerHTML = `
            <div style="display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 1.25rem 0; color: #6B5646;">
                <span style="width: 24px; height: 24px; border: 2.5px solid #D6BFA9; border-top-color: #9C7156; border-radius: 50%; display: inline-block; animation: tngSePaySpin 0.9s linear infinite;"></span>
                <style>@keyframes tngSePaySpin { to { transform: rotate(360deg); } }</style>
                <span style="font-size: 0.92rem; font-weight: 600;">Đang kiểm tra trạng thái thanh toán từ ApiPay...</span>
            </div>
        `;
        checkApiPayStatusFromServer().then((statusRes) => {
            if (isTerminated) return;
            if (statusRes?.status === 'paid') {
                renderPaidState(amount, true);
            } else if (statusRes?.status === 'cancelled' || statusRes?.status === 'expired') {
                renderCancelledState(statusRes.status);
            } else {
                startRealtimeWaiting();
            }
        });
    } else {
        startRealtimeWaiting();
        // Trường hợp khách quay lại bằng nút Back của trình duyệt mà URL không có param return
        if (order.apipayPublicId) {
            checkApiPayStatusFromServer().then((statusRes) => {
                if (isTerminated) return;
                if (statusRes?.status === 'cancelled' || statusRes?.status === 'expired') {
                    renderCancelledState(statusRes.status);
                } else if (statusRes?.status === 'paid') {
                    renderPaidState(amount, true);
                }
            });
        }
    }

    if (grid.id === 'thankyou-grid') {
        grid.insertBefore(qrDiv, grid.firstChild);
    } else {
        const actions = document.querySelector('.cart-actions');
        grid.insertBefore(qrDiv, actions);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    initHeader('../', initThankYouPage);
});
