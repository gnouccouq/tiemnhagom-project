import { db, auth, initHeader } from "./utils.js";
import { doc, getDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";

async function initThankYouPage() {
    const urlParams = new URLSearchParams(window.location.search);
    let txnRef = urlParams.get('vnp_TxnRef');
    let orderIdFromTxn = txnRef ? txnRef.split('_')[0] : null;
    const orderId = urlParams.get('id') || orderIdFromTxn;
    const vnpResponseCode = urlParams.get('vnp_ResponseCode');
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

            // Xử lý mã QR nếu là thanh toán chuyển khoản
            if (order.paymentMethod === 'bank_transfer') {
                renderBankQR(order, orderId);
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

function renderBankQR(order, orderId) {
    const grid = document.getElementById('thankyou-grid') || document.querySelector('.checkout-section');
    if (grid.id === 'thankyou-grid') {
        grid.classList.add('has-qr');
    }
    const qrDiv = document.createElement('div');
    qrDiv.id = 'sepay-qr-box';
    qrDiv.style = "width: 100%; box-sizing: border-box; padding: 1.75rem; background: #FAF7F2; border: 1.5px solid #E5D6C5; border-radius: 16px; box-shadow: 0 8px 24px rgba(35, 27, 21, 0.04); transition: all 0.3s ease;";

    const BANK_ID = "970436"; // Mã NAPAS của ngân hàng Vietcombank
    const ACCOUNT_NO = "1059447798"; // Số tài khoản
    const ACCOUNT_NAME = "HO KINH DOANH TIEM NHA GOM"; // Tên chủ tài khoản
    const BRANCH = "VCB TAN BINH - PGD ETOWN";
    const amount = order.totalAmount;
    const description = `${orderId} - ${order.shippingAddress.phone}`;
    const qrUrl = `https://img.vietqr.io/image/${BANK_ID}-${ACCOUNT_NO}-compact.png?amount=${amount}&addInfo=${encodeURIComponent(description)}&accountName=${encodeURIComponent(ACCOUNT_NAME)}`;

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

    const renderPaidState = (paidAmt) => {
        if (isTerminated) return;
        isTerminated = true;
        stopWatchers();
        applyPageHeaderState('paid');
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
                    Mã QR thanh toán cho đơn <strong>${orderId}</strong> không còn hiệu lực. Vui lòng tạo đơn mới nếu bạn vẫn muốn mua sản phẩm.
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
        qrDiv.innerHTML = `
            <style>
                @keyframes tngSePaySpin { to { transform: rotate(360deg); } }
            </style>
            <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 1.25rem; flex-wrap: wrap; gap: 8px;">
                <h3 style="font-family: var(--font-serif); margin: 0; font-size: 1.2rem; color: #231B15;">Quét mã QR để thanh toán</h3>
                <span style="display: inline-flex; align-items: center; gap: 7px; padding: 6px 14px; border-radius: 999px; background: #EFE6DA; color: #8A6147; font-size: 0.8rem; font-weight: 600;">
                    <span style="width: 11px; height: 11px; border: 2px solid #D6BFA9; border-top-color: #9C7156; border-radius: 50%; display: inline-block; animation: tngSePaySpin 0.9s linear infinite;"></span>
                    <span>Chờ thanh toán • <strong id="sepay-countdown" style="color: #231B15;">10:00</strong></span>
                </span>
            </div>
            <div style="text-align: center; margin-bottom: 1.25rem;">
                <img src="${qrUrl}" alt="Mã QR Thanh toán" style="max-width: 230px; width: 100%; border: 1px solid #EAE0D5; border-radius: 14px; box-shadow: 0 10px 28px rgba(35,27,21,0.06); background: #fff; padding: 6px;">
            </div>
            <div style="background: #fff; border: 1px solid #EFEAE3; border-radius: 12px; padding: 6px 14px;">
                <div class="thankyou-bank-row">
                    <span class="thankyou-bank-label">Ngân hàng</span>
                    <span class="thankyou-bank-val">Vietcombank (VCB)</span>
                </div>
                <div class="thankyou-bank-row">
                    <span class="thankyou-bank-label">Số tài khoản</span>
                    <span class="thankyou-bank-val">
                        <span>${ACCOUNT_NO}</span>
                        <button type="button" class="thankyou-copy-btn" data-copy="${ACCOUNT_NO}">Chép</button>
                    </span>
                </div>
                <div class="thankyou-bank-row">
                    <span class="thankyou-bank-label">Chủ tài khoản</span>
                    <span class="thankyou-bank-val">${ACCOUNT_NAME}</span>
                </div>
                <div class="thankyou-bank-row">
                    <span class="thankyou-bank-label">Số tiền</span>
                    <span class="thankyou-bank-val" style="color: #c0392b;">
                        <span>${new Intl.NumberFormat('vi-VN').format(amount)}đ</span>
                        <button type="button" class="thankyou-copy-btn" data-copy="${amount}">Chép</button>
                    </span>
                </div>
                <div class="thankyou-bank-row">
                    <span class="thankyou-bank-label">Nội dung</span>
                    <span class="thankyou-bank-val">
                        <span style="color: #9C7156;">${description}</span>
                        <button type="button" class="thankyou-copy-btn" data-copy="${description}">Chép</button>
                    </span>
                </div>
            </div>
            <div style="margin: 1rem 0 1.25rem; padding: 10px 14px; border-radius: 10px; background: #F3EAE0; font-size: 0.82rem; color: #6B5646; line-height: 1.55;">
                Ghi đúng nội dung <strong>${description}</strong> để hệ thống tự nhận diện. Trang sẽ tự động cập nhật ngay khi tiền về (2–5 giây).
            </div>
            <div style="text-align: center;">
                <button type="button" id="btn-cancel-payment" style="height: 44px; padding: 0 1.6rem; border-radius: 999px; border: 1px solid #DFC2B4; background: #fff; color: #9C4221; font-size: 0.86rem; font-weight: 600; cursor: pointer; transition: all 0.2s;">
                    Hủy thanh toán
                </button>
            </div>
        `;

        qrDiv.querySelectorAll('.thankyou-copy-btn').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const val = btn.getAttribute('data-copy') || '';
                try {
                    await navigator.clipboard.writeText(val);
                    const old = btn.textContent;
                    btn.textContent = 'Đã chép';
                    setTimeout(() => { btn.textContent = old; }, 1600);
                } catch {}
            });
        });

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

    const statusLower = String(order.status || '').toLowerCase();
    const alreadyPaid = order.paymentStatus === 'paid' || order.isPaid === true;
    const alreadyCancelled = statusLower.includes('hủy') || statusLower.includes('cancel') || order.paymentStatus === 'cancelled' || order.paymentStatus === 'expired';

    if (alreadyPaid) {
        renderPaidState(order.paidAmount || amount);
    } else if (alreadyCancelled) {
        renderCancelledState(order.paymentStatus === 'expired' ? 'expired' : 'cancelled');
    } else if (Date.now() >= expiresAtMs) {
        triggerCancelApi('expired');
    } else {
        renderWaitingState();
        unsubscribe = onSnapshot(doc(db, "orders", orderId), (snap) => {
            if (!snap.exists()) return;
            const liveOrder = snap.data() || {};
            const liveStatus = String(liveOrder.status || '').toLowerCase();
            if (liveOrder.paymentStatus === 'paid' || liveOrder.isPaid === true) {
                renderPaidState(liveOrder.paidAmount || liveOrder.totalAmount || amount);
            } else if (liveStatus.includes('hủy') || liveStatus.includes('cancel')) {
                renderCancelledState(liveOrder.paymentStatus === 'expired' ? 'expired' : 'cancelled');
            }
        }, (err) => {
            console.warn('SePay realtime listener warning:', err);
        });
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
