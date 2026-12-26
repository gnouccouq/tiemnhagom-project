const functions = require('firebase-functions/v1');
const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const admin = require('firebase-admin');
const kiotviet = require('./kiotviet');
const { createAiChatHandler } = require('./aiChat');
const axios = require('axios');
const crypto = require('crypto');
const querystring = require('querystring');
const fs = require('fs');
const path = require('path');

// Initialize Firebase Admin SDK if not already initialized
admin.initializeApp();
const db = admin.firestore();

/**
 * Hàm hỗ trợ trích xuất đường dẫn file từ URL Storage
 */
function getFilePathFromUrl(url) {
    if (!url || typeof url !== 'string') return null;
    try {
        // Find the index of '/o/' which precedes the file path in Firebase Storage URLs
        const oIndex = url.indexOf('/o/');
        if (oIndex === -1) return null;
        let path = url.substring(oIndex + 3).split('?')[0];
        return decodeURIComponent(path);
    } catch (error) {
        return null;
    }
}

/**
 * Helper tạo Order ID phía Server (Node.js) khớp múi giờ Việt Nam
 * Đã nâng cấp thêm mili giây và hậu tố alphanumeric để chống trùng lặp cao
 */
function generateServerOrderId() {
    const now = new Date();
    // Chuyển sang giờ VN (UTC+7)
    const vnTime = new Date(now.getTime() + (7 * 60 * 60 * 1000));
    const pad = (n, l = 2) => String(n).padStart(l, '0');
    const dateStr = `${pad(vnTime.getUTCDate())}${pad(vnTime.getUTCMonth() + 1)}${vnTime.getUTCFullYear()}`;
    const timeStr = `${pad(vnTime.getUTCHours())}${pad(vnTime.getUTCMinutes())}${pad(vnTime.getUTCSeconds())}${pad(vnTime.getUTCMilliseconds(), 3)}`;
    // Random 4 ký tự (chữ + số): 36^4 = ~1.6 triệu khả năng trong mỗi mili giây
    const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `TNG-${dateStr}${timeStr}-${randomSuffix}`;
}

/**
/**
 * Thu thập toàn bộ URL ảnh đang được tham chiếu trong một sản phẩm
 * (ảnh chính, thumb, hover, ảnh phụ và tất cả biến thể màu sắc/họa tiết/combo)
 */
function collectAllProductImageUrls(data) {
    const urls = new Set();
    if (!data || typeof data !== 'object') return urls;
    const add = (u) => {
        if (typeof u === 'string' && u.trim() && !u.includes('placehold.co') && !u.includes('via.placeholder.com')) {
            urls.add(u.trim());
        }
    };
    add(data.imageUrl);
    add(data.thumbUrl);
    add(data.hoverImageUrl);
    if (Array.isArray(data.additionalImages)) {
        data.additionalImages.forEach(add);
    }
    ['colorVariants', 'patternVariants', 'comboVariants'].forEach((key) => {
        if (Array.isArray(data[key])) {
            data[key].forEach((v) => {
                if (!v || typeof v !== 'object') return;
                add(v.imageUrl);
                add(v.thumbUrl);
                add(v.hoverImageUrl);
            });
        }
    });
    return urls;
}

/**
 * Automatically deletes product images from Firebase Storage when a product document is deleted.
 */
exports.deleteProductImages = functions.region('asia-southeast1').firestore
    .document('products/{productId}')
    .onDelete(async (snap, context) => {
        const images = Array.from(collectAllProductImageUrls(snap.data()));
        if (images.length === 0) return null;
        return deleteFilesFromStorage(images, `Sản phẩm ${context.params.productId}`);
    });

/**
 * Automatically deletes old product images from Firebase Storage when a product document is updated.
 * Chỉ xóa file khi URL đó KHÔNG CÒN được dùng ở bất kỳ vị trí nào (ảnh chính, ảnh phụ, thumb, hover, biến thể).
 */
exports.updateProductImages = functions.region('asia-southeast1').firestore
    .document('products/{productId}')
    .onUpdate(async (change, context) => {
        const beforeUrls = collectAllProductImageUrls(change.before.data());
        const afterUrls = collectAllProductImageUrls(change.after.data());

        const imagesToDelete = [];
        beforeUrls.forEach((url) => {
            if (!afterUrls.has(url)) {
                imagesToDelete.push(url);
            }
        });

        if (imagesToDelete.length === 0) return null;
        return deleteFilesFromStorage(imagesToDelete, `Cập nhật sản phẩm ${context.params.productId}`);
    });

/**
 * Automatically deletes review images from Firebase Storage when a review document is deleted.
 */
exports.deleteReviewImages = functions.region('asia-southeast1').firestore
    .document('reviews/{reviewId}')
    .onDelete(async (snap, context) => {
        const data = snap.data();
        const images = data.images || [];

        if (images.length === 0) {
            functions.logger.info(`Review ${context.params.reviewId} không có ảnh để xóa.`);
            return null;
        }

        return deleteFilesFromStorage(images, `Đánh giá ${context.params.reviewId}`);
    });

/**
 * Helper function to delete a list of files from Firebase Storage.
 */
async function deleteFilesFromStorage(urls, contextName) {
    let bucket;
    try {
        bucket = admin.storage().bucket();
    } catch (err) {
        functions.logger.warn(`[${contextName}] Không thể khởi tạo bucket mặc định:`, err);
        return null;
    }

    const deletePromises = urls.map(async (url) => {
        const filePath = getFilePathFromUrl(url);
        if (!filePath) return null;

        try {
            await bucket.file(filePath).delete();
            functions.logger.info(`[${contextName}] Đã xóa: ${filePath}`);
        } catch (error) {
            if (error.code === 404) {
                functions.logger.warn(`[${contextName}] File không tồn tại: ${filePath}`);
            } else {
                functions.logger.error(`[${contextName}] Lỗi xóa file ${filePath}:`, error);
            }
        }
    });

    return Promise.all(deletePromises);
}

/**
 * Cloud Function to securely create an order, validate stock, apply coupons, and update inventory.
 * This function is callable from the client-side.
 */
// Tách logic dọn dẹp nhật ký kho thành hàm riêng (Chạy 1 giờ sáng mỗi ngày)
exports.cleanupOldInventoryLogs = functions.region('asia-southeast1').pubsub
    .schedule('0 1 * * *')
    .timeZone('Asia/Ho_Chi_Minh')
    .onRun(async (context) => {
        const oneYearAgo = new Date();
        oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
        const cutoff = admin.firestore.Timestamp.fromDate(oneYearAgo);

        const logsRef = admin.firestore().collection('inventory_logs');
        // Giới hạn 500 bản ghi mỗi lần chạy để đảm bảo an toàn cho Batch write của Firestore
        const oldLogsQuery = logsRef.where('timestamp', '<', cutoff).limit(500);

        const snapshot = await oldLogsQuery.get();

        if (snapshot.empty) {
            functions.logger.info("Không có nhật ký kho cũ cần dọn dẹp.");
            return null;
        }

        const batch = admin.firestore().batch();
        snapshot.docs.forEach((doc) => {
            batch.delete(doc.ref);
        });

        await batch.commit();
        functions.logger.info(`Hệ thống đã tự động dọn dẹp ${snapshot.size} bản ghi nhật ký kho cũ hơn 1 năm.`);
        return null;
    });

// Khai báo lại createOrderSecure bằng v2 để hỗ trợ cấu hình CORS dễ dàng
exports.createOrderSecure = onCall({ cors: true, region: 'asia-southeast1' }, async (request) => {
    // 1. Kiểm tra xác thực (Tùy chọn nếu bạn cho phép khách vãng lai)
    const uid = request.auth ? request.auth.uid : 'guest';
    const data = request.data;
    const { items, couponCode, shippingAddress, paymentMethod, shippingMethod } = data || {};

    if (!items || items.length === 0) {
        throw new HttpsError("invalid-argument", "Giỏ hàng trống.");
    }

    try {
        let subtotal = 0;
        const orderItems = [];
        const productNames = [];

        // 2. Duyệt qua từng item và lấy giá THẬT từ Firestore
        for (const item of items) {
            if (!item.id || typeof item.id !== 'string') {
                throw new HttpsError("invalid-argument", "Mã sản phẩm không hợp lệ.");
            }

            const productDoc = await db.collection("products").doc(item.id).get();
            
            if (!productDoc.exists) {
                throw new HttpsError("not-found", `Sản phẩm ID ${item.id} không tồn tại.`);
            }

            const product = productDoc.data();
            
            // Kiểm tra tồn kho
            if (product.stock < item.quantity) {
                throw new HttpsError("out-of-resource", `Sản phẩm ${product.name} đã hết hàng hoặc không đủ số lượng.`);
            }

            // Tính toán giá dựa trên Sale hiện tại của Server
            const hasSale = product.sale > 0;
            const currentUnitPrice = hasSale ? product.price * (1 - product.sale / 100) : product.price;
            const itemTotal = currentUnitPrice * item.quantity;

            subtotal += itemTotal;
            productNames.push(product.name);
            
            orderItems.push({
                id: item.id,
                name: product.name,
                price: currentUnitPrice,
                image: product.imageUrl,
                quantity: item.quantity,
                color: item.color || null,
                category: product.category || null
            });
        }

        // 3. Tính toán Coupon (Nếu có)
        let discountAmount = 0;
        if (couponCode) {
            const couponDoc = await db.collection("coupons").doc(String(couponCode).toUpperCase()).get();
            if (couponDoc.exists) {
                const coupon = couponDoc.data();
                const today = admin.firestore.Timestamp.now().toDate();
                const expiryDate = coupon.expiryDate ? new Date(coupon.expiryDate) : null;

                // Tính toán tổng phụ của các sản phẩm thuộc danh mục áp dụng
                let applicableSubtotal = subtotal;
                if (coupon.category && coupon.category !== 'all') {
                    applicableSubtotal = orderItems
                        .filter(item => item.category === coupon.category)
                        .reduce((sum, item) => sum + (item.price * item.quantity), 0);
                }

                let isValid = (!expiryDate || expiryDate >= today) && 
                                (coupon.limit === 0 || (coupon.usedCount || 0) < coupon.limit) &&
                                (applicableSubtotal >= (coupon.minOrder || 0)) &&
                                (!coupon.category || coupon.category === 'all' || applicableSubtotal > 0);

                // Không cho phép dùng mã gán riêng cho tài khoản khác
                if (isValid && coupon.assignedTo && coupon.assignedTo !== uid) {
                    isValid = false;
                }

                // Không cho phép chính chủ tự áp dụng mã quà tặng người thân do mình sở hữu
                if (isValid && coupon.assignedBy && coupon.assignedBy === uid) {
                    isValid = false;
                }

                // Voucher tặng người thân chỉ áp dụng cho khách hàng mới chưa từng có đơn hàng
                if (isValid && coupon.forNewCustomerOnly && uid) {
                    const pastOrdersSnap = await db.collection("orders").where("userId", "==", uid).limit(1).get();
                    if (!pastOrdersSnap.empty) {
                        isValid = false;
                    }
                }

                if (isValid) {
                    if (coupon.type === 'percent') {
                        const rawDiscount = applicableSubtotal * coupon.value / 100;
                        discountAmount = (coupon.maxDiscount && coupon.maxDiscount > 0)
                            ? Math.min(rawDiscount, coupon.maxDiscount)
                            : rawDiscount;
                    } else {
                        discountAmount = Math.min(coupon.value, applicableSubtotal);
                    }
                }
            }
        }

        // 4. Phí vận chuyển
        const shippingFee = shippingMethod === 'pickup' ? 0 : 30000;
        const finalTotal = Math.max(0, subtotal + shippingFee - discountAmount);

        // 5. Thực hiện Transaction để đảm bảo trừ kho và tạo đơn đồng thời
        const orderId = await db.runTransaction(async (transaction) => {
            const customId = generateServerOrderId();
            const newOrderRef = db.collection("orders").doc(customId);
            
            // 1. Đọc tồn kho tất cả sản phẩm trước (ALL READS FIRST)
            const productSnapshots = [];
            for (const item of orderItems) {
                const pRef = db.collection("products").doc(item.id);
                const pSnap = await transaction.get(pRef);
                productSnapshots.push({ item, pRef, pSnap, isChild: false });
            }

            // Lượt 2: Tìm các sản phẩm con của combo để trừ kho và cộng đã bán cho từng món con
            const initialSnapLen1 = productSnapshots.length;
            for (let i = 0; i < initialSnapLen1; i++) {
                const { item, pSnap } = productSnapshots[i];
                const pData = pSnap.data() || {};
                if (pData.isCombo && Array.isArray(pData.comboVariants)) {
                    const cName = item.comboVariant || item.combo || (typeof item.variant === 'string' ? item.variant : (item.variant && item.variant.name));
                    const cv = pData.comboVariants.find(v => v.name === cName) || (pData.comboVariants.length === 1 ? pData.comboVariants[0] : null);
                    if (cv && Array.isArray(cv.items)) {
                        const parentQty = Number(item.quantity) || 1;
                        for (const child of cv.items) {
                            if (!child.id) continue;
                            const childRef = db.collection("products").doc(child.id);
                            const childSnap = await transaction.get(childRef);
                            if (childSnap.exists) {
                                const childQty = parentQty * Math.max(1, parseInt(child.quantity, 10) || 1);
                                productSnapshots.push({
                                    item: {
                                        id: child.id,
                                        quantity: childQty,
                                        color: child.selectedColor || null,
                                        pattern: child.selectedPattern || null
                                    },
                                    pRef: childRef,
                                    pSnap: childSnap,
                                    isChild: true
                                });
                            }
                        }
                    }
                }
            }

            // 2. Thực hiện tất cả các thao tác ghi (ALL WRITES AFTER READS)
            // Cập nhật kho cho từng sản phẩm
            for (const { item, pRef, pSnap } of productSnapshots) {
                const pData = pSnap.data() || {};

                let updateData = {
                    sold: admin.firestore.FieldValue.increment(item.quantity)
                };
                if (!pData.isCombo) {
                    updateData.stock = admin.firestore.FieldValue.increment(-item.quantity);
                }

                // Nếu khách hàng có chọn biến thể màu sắc, cập nhật kho riêng của biến thể đó
                if (item.color && pData.colorVariants) {
                    const updatedVariants = pData.colorVariants.map(v => {
                        if (v.name === item.color) {
                            return { ...v, stock: (v.stock || 0) - item.quantity, sold: (v.sold || 0) + item.quantity };
                        }
                        return v;
                    });
                    updateData.colorVariants = updatedVariants;
                }

                // Cập nhật kho riêng của biến thể họa tiết
                if (item.pattern && pData.patternVariants) {
                    const updatedPatternVariants = pData.patternVariants.map(v => {
                        if (v.name === item.pattern) {
                            return { ...v, stock: (v.stock || 0) - item.quantity, sold: (v.sold || 0) + item.quantity };
                        }
                        return v;
                    });
                    updateData.patternVariants = updatedPatternVariants;
                }

                // Cập nhật số lượng đã bán của biến thể combo nếu có
                if (pData.isCombo && Array.isArray(pData.comboVariants) && pData.comboVariants.length > 0) {
                    const cName = item.comboVariant || item.combo || (typeof item.variant === 'string' ? item.variant : (item.variant && item.variant.name));
                    updateData.comboVariants = pData.comboVariants.map(v => {
                        if (v.name === cName || (pData.comboVariants.length === 1)) {
                            return { ...v, sold: (Number(v.sold) || 0) + item.quantity };
                        }
                        return v;
                    });
                }

                transaction.update(pRef, updateData);
            }

            // Cập nhật lượt dùng mã giảm giá
            if (couponCode) {
                const couponRef = db.collection("coupons").doc(String(couponCode).toUpperCase());
                transaction.update(couponRef, { usedCount: admin.firestore.FieldValue.increment(1) });
            }

            // Lưu đơn hàng
            transaction.set(newOrderRef, {
                userId: uid,
                items: orderItems,
                productNames,
                totalAmount: finalTotal,
                shippingFee,
                discountAmount,
                couponCode: couponCode || null,
                status: "Đang xử lý",
                orderDate: admin.firestore.FieldValue.serverTimestamp(),
                shippingAddress,
                shippingMethod,
                paymentMethod: paymentMethod || "COD"
            });

            return newOrderRef.id;
        });

        // 6. Gửi đơn hàng sang KiotViet
        try {
            const kvOrderDetails = orderItems.map(item => ({
                productCode: item.id, // Giả sử ID sản phẩm trên Firestore trùng với Mã hàng KiotViet
                quantity: item.quantity,
                price: item.price
            }));

            const kvOrderData = {
                description: `Đơn hàng từ Website - Mã đơn: ${orderId}\nPhương thức: ${shippingMethod}\nThanh toán: ${paymentMethod || 'COD'}`,
                totalPayment: 0, 
                method: paymentMethod || "COD",
                orderDetails: kvOrderDetails
            };

            if (shippingAddress) {
                kvOrderData.orderDelivery = {
                    receiver: shippingAddress.name || "Khách mua web",
                    contactNumber: shippingAddress.phone || "",
                    address: `${shippingAddress.street || ''}, ${shippingAddress.ward || ''}, ${shippingAddress.district || ''}, ${shippingAddress.city || ''}`.replace(/^, | , /g, '').trim(),
                    deliveryCode: shippingMethod,
                    price: shippingFee || 0
                };
            }

            if (discountAmount > 0) {
                kvOrderData.discount = discountAmount;
            }

            await kiotviet.createOrderInKiotViet(kvOrderData);
            functions.logger.info(`Đã gửi đơn hàng ${orderId} sang KiotViet thành công.`);
        } catch (kvError) {
            functions.logger.error(`Lỗi gửi đơn hàng ${orderId} sang KiotViet:`, kvError);
            // Không throw error để người dùng vẫn thấy đặt hàng thành công trên web
        }

        return { success: true, orderId: orderId };

    } catch (error) {
        console.error("Order Creation Error:", error);
        throw new HttpsError("internal", error.message);
    }
});

// Hàm hỗ trợ đồng bộ toàn bộ sản phẩm lên KiotViet (gọi dễ dàng qua trình duyệt)
exports.syncAllProductsToKV = onRequest({ cors: true, timeoutSeconds: 540, region: 'asia-southeast1' }, async (req, res) => {
    try {
        const productsSnap = await db.collection('products').get();
        let successCount = 0;
        let failCount = 0;

        for (const doc of productsSnap.docs) {
            const productData = { id: doc.id, ...doc.data() };
            try {
                await kiotviet.createProductInKiotViet(productData);
                successCount++;
                functions.logger.info(`Đồng bộ thành công SP: ${productData.name}`);
            } catch (error) {
                failCount++;
            }
        }

        res.status(200).json({ 
            success: true, 
            message: `Đồng bộ hoàn tất. Đã đẩy lên thành công: ${successCount} sản phẩm. Lỗi/Trùng lặp: ${failCount} sản phẩm.` 
        });
    } catch (error) {
        console.error("Lỗi đồng bộ sản phẩm:", error);
        res.status(500).json({ error: error.message });
    }
});

/**
 * Automatically send a Telegram message when a new order is created.
 */
/**
 * Helper kiểm tra đơn hàng đang chờ thanh toán online (chưa trả tiền)
 */
function isAwaitingPaymentOrder(orderData) {
    if (!orderData) return false;
    if (orderData.isPaid === true || orderData.paymentStatus === 'paid') return false;
    const st = String(orderData.status || '').toLowerCase();
    return st === 'chờ thanh toán' || st === 'pending_payment' || st === 'đợi thanh toán';
}

/**
 * Helper gửi thông báo đơn hàng mới về Telegram (dùng chung cho COD onCreate và Banking sau khi SePay xác nhận đã thanh toán)
 */
async function sendTelegramOrderAlert(orderId, orderData, isPaidConfirmed = false) {
        const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
        const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID;

        if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
            functions.logger.warn("Chưa cấu hình Telegram Bot Token hoặc Chat ID trong .env");
            return null;
        }

        const customerName = orderData.shippingAddress?.fullName || 'Khách vãng lai';
        const customerPhone = orderData.shippingAddress?.phone || 'Không có';
        const customerEmail = orderData.shippingAddress?.email || 'Không có';
        const address = orderData.shippingAddress?.address || 'Không có';
        const orderNote = orderData.note ? `\n📝 <b>Ghi chú:</b> ${orderData.note}` : '';
        const totalAmount = orderData.totalAmount || 0;
        const shippingFee = orderData.shippingFee || 0;
        const discountAmount = orderData.discountAmount || 0;
        const membershipDiscount = orderData.membershipDiscount || 0;
        
        function getItemVariantText(item) {
            if (!item) return '';
            const parts = [];

            if (item.comboVariant && item.comboVariant !== 'null' && item.comboVariant !== 'undefined') {
                parts.push(`Combo: ${item.comboVariant}`);
            }
            if (item.color && item.color !== 'null' && item.color !== 'undefined') {
                parts.push(`Màu: ${item.color}`);
            }
            if (item.pattern && item.pattern !== 'null' && item.pattern !== 'undefined') {
                parts.push(`Họa tiết: ${item.pattern}`);
            }

            if (parts.length > 0) {
                return parts.join(' | ');
            }

            if (item.variant && typeof item.variant === 'string' && item.variant.trim() !== '' && item.variant !== 'null' && item.variant !== 'undefined') {
                return item.variant.trim();
            }

            if (item.variant && typeof item.variant === 'object') {
                const objParts = [];
                if (item.variant.comboVariant) objParts.push(`Combo: ${item.variant.comboVariant}`);
                if (item.variant.color) objParts.push(`Màu: ${item.variant.color}`);
                if (item.variant.pattern) objParts.push(`Họa tiết: ${item.variant.pattern}`);
                if (item.variant.name) objParts.push(item.variant.name);
                if (objParts.length > 0) return objParts.join(' | ');
            }

            if (item.selectedComboVariant) parts.push(`Combo: ${item.selectedComboVariant}`);
            if (item.selectedColor) parts.push(`Màu: ${item.selectedColor}`);
            if (item.selectedPattern) parts.push(`Họa tiết: ${item.selectedPattern}`);
            if (parts.length > 0) return parts.join(' | ');

            return '';
        }

        let itemsList = '';
        if (orderData.items && Array.isArray(orderData.items)) {
            orderData.items.forEach((item, index) => {
                const variantText = getItemVariantText(item);
                const variantDisplay = variantText ? `\n   🎨 <b>Biến thể:</b> <i>${variantText}</i>` : '';
                itemsList += `${index + 1}. <b>${item.name}</b>${variantDisplay}\n   (Mã: <code>${item.id}</code>) - SL: <b>${item.quantity}</b> - Đơn giá: ${new Intl.NumberFormat('vi-VN').format(item.price)}đ\n`;
            });
        }

        // Tính tạm tính trước khi trừ đi phí ship và giảm giá
        const tempTotal = totalAmount - shippingFee + discountAmount + membershipDiscount;

        let message = '';
        if (orderData.orderType === 'rental') {
            const companyName = orderData.rentalInfo?.companyName || 'Không có';
            const contactName = orderData.rentalInfo?.contactName || 'Không có';
            const phone = orderData.rentalInfo?.phone || 'Không có';
            const email = orderData.rentalInfo?.email || 'Không có';
            const taxCode = orderData.rentalInfo?.taxCode || 'Không có';
            const rentalAddress = orderData.rentalInfo?.address || 'Không có';
            const rentalDate = orderData.rentalInfo?.rentalDate || 'Không có';
            const returnDate = orderData.rentalInfo?.returnDate || 'Không có';
            const notes = orderData.rentalInfo?.notes ? `\n📝 <b>Ghi chú:</b> ${orderData.rentalInfo.notes}` : '';

            let rentalItemsList = '';
            if (orderData.items && Array.isArray(orderData.items)) {
                orderData.items.forEach((item, index) => {
                    const variantText = getItemVariantText(item);
                    const variantDisplay = variantText ? `\n   🎨 <b>Biến thể:</b> <i>${variantText}</i>` : '';
                    rentalItemsList += `${index + 1}. <b>${item.name}</b>${variantDisplay}\n   (Mã: <code>${item.id}</code>) - SL: <b>${item.quantity}</b> - Giá thuê: ${new Intl.NumberFormat('vi-VN').format(item.rentalPrice || 0)}đ\n`;
                });
            }

            const setupOption = orderData.rentalInfo?.setupOption || 'Khách tự lấy & setup';

            message = `
🛋️ <b>CÓ YÊU CẦU THUÊ ĐỒ MỚI</b> 🛋️
<b>Mã yêu cầu:</b> #${orderId}

👤 <b>Thông tin khách hàng:</b>
- Tên/Công ty: ${companyName}
- Người liên hệ: ${contactName}
- MST: ${taxCode}
- SĐT: ${phone}
- Email: ${email}
- Địa chỉ setup: ${rentalAddress}${notes}

🚚 <b>Hình thức Setup:</b> ${setupOption}

🕒 <b>Thời gian thuê:</b>
- Nhận đồ: ${rentalDate}
- Trả đồ: ${returnDate} (${orderData.rentalInfo?.rentalDays || 1} ngày)

🛒 <b>Sản phẩm cần thuê:</b>
${rentalItemsList}
💰 <b>Tổng tiền thuê dự kiến:</b> ${new Intl.NumberFormat('vi-VN').format(orderData.totalAmount || 0)}đ
(Tiền cọc ước tính 50%: ${new Intl.NumberFormat('vi-VN').format(Math.round((orderData.totalAmount || 0) / 2))}đ)
            `.trim();
        } else {
            message = `
📦 <b>CÓ ĐƠN HÀNG MỚI</b> 📦
<b>Mã đơn:</b> #${orderId}

👤 <b>Thông tin khách hàng:</b>
- Tên: ${customerName}
- SĐT: ${customerPhone}
- Email: ${customerEmail}
- Địa chỉ: ${address}${orderNote}

🛒 <b>Sản phẩm:</b>
${itemsList}
💰 <b>Thanh toán:</b>
- Tạm tính: ${new Intl.NumberFormat('vi-VN').format(tempTotal)}đ
- Phí ship: ${new Intl.NumberFormat('vi-VN').format(shippingFee)}đ
- Mã giảm giá: ${discountAmount > 0 ? '-' + new Intl.NumberFormat('vi-VN').format(discountAmount) + 'đ' : '0đ'}
- Ưu đãi TV: ${membershipDiscount > 0 ? '-' + new Intl.NumberFormat('vi-VN').format(membershipDiscount) + 'đ' : '0đ'}
- <b>Tổng cộng: ${new Intl.NumberFormat('vi-VN').format(totalAmount)}đ</b>

💵 <b>Hình thức:</b> ${orderData.paymentMethod || 'COD'}${isPaidConfirmed ? `\n✅ <b>Thanh toán:</b> ĐÃ NHẬN TIỀN (${orderData.sepayGateway || 'SePay'})` : ''}
            `.trim();
        }

        try {
            const url = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`;
            await axios.post(url, {
                chat_id: TELEGRAM_CHAT_ID,
                text: message,
                parse_mode: 'HTML'
            });
            functions.logger.info(`Đã gửi thông báo Telegram cho đơn hàng ${orderId}`);
        } catch (error) {
            functions.logger.error(`Lỗi gửi thông báo Telegram cho đơn hàng ${orderId}:`, error.message);
        }
        
        return null;
}

exports.sendTelegramOnNewOrder = functions.region('asia-southeast1').firestore
    .document('orders/{orderId}')
    .onCreate(async (snap, context) => {
        const orderData = snap.data();
        const orderId = context.params.orderId;

        // Đơn chuyển khoản / VNPay chưa thanh toán -> chưa gửi Telegram, đợi thanh toán xong mới gửi
        if (isAwaitingPaymentOrder(orderData)) {
            functions.logger.info(`Đơn ${orderId} đang Chờ thanh toán -> tạm hoãn gửi Telegram cho đến khi nhận được tiền.`);
            return null;
        }

        return sendTelegramOrderAlert(orderId, orderData, false);
    });

exports.shareRedirect = onRequest({ region: 'asia-southeast1' }, async (req, res) => {
    const type = req.query.type;
    const id = req.query.id;

    if (!type || !id) {
        return res.status(400).send('Thiếu thông tin type hoặc id');
    }

    let collectionName = '';
    let redirectUrl = '';
    if (type === 'product') {
        collectionName = 'products';
        const color = req.query.color;
        const pattern = req.query.pattern;
        const combo = req.query.combo;
        const queryParams = [`id=${encodeURIComponent(id)}`];
        if (color) queryParams.push(`color=${encodeURIComponent(color)}`);
        if (pattern) queryParams.push(`pattern=${encodeURIComponent(pattern)}`);
        if (combo) queryParams.push(`combo=${encodeURIComponent(combo)}`);
        redirectUrl = 'https://tiemnhagom.vn/product/index.html?' + queryParams.join('&');
    } else if (type === 'news') {
        collectionName = 'news';
        redirectUrl = 'https://tiemnhagom.vn/blog/article.html?id=' + encodeURIComponent(id);
    } else {
        return res.status(400).send('Type không hợp lệ');
    }

    try {
        const docSnap = await db.collection(collectionName).doc(id).get();
        if (!docSnap.exists) {
            return res.status(404).send('Không tìm thấy dữ liệu');
        }

        const data = docSnap.data();
        let title = data.name || data.title || 'Tiệm Nhà Gốm';
        let imageUrl = data.imageUrl || data.image || data.thumbUrl || '';
        let description = data.excerpt || 'Khám phá tại Tiệm Nhà Gốm';
        let canonicalUrl = redirectUrl;
        let isNoIndex = false;
        const ogType = type === 'product' ? 'product' : (type === 'news' ? 'article' : 'website');
        
        if (type === 'product') {
            const color = req.query.color;
            const pattern = req.query.pattern;
            const combo = req.query.combo;
            const variantTitleParts = [title];
            
            if (combo && Array.isArray(data.comboVariants)) {
                const cv = data.comboVariants.find(v => (v.name || v) === combo);
                if (cv) {
                    if (cv.imageUrl) imageUrl = cv.imageUrl;
                    variantTitleParts.push(`Phân loại: ${cv.name}`);
                }
            }
            if (color && Array.isArray(data.colorVariants)) {
                const c = data.colorVariants.find(v => (v.name || v) === color);
                if (c) {
                    const cImg = c.imageUrl || c.thumbUrl || c.image;
                    if (cImg) imageUrl = cImg;
                    variantTitleParts.push(`Màu: ${c.name}`);
                }
            }
            if (pattern && Array.isArray(data.patternVariants)) {
                const pat = data.patternVariants.find(v => (v.name || v) === pattern);
                if (pat) {
                    const patImg = pat.imageUrl || pat.thumbUrl || pat.image;
                    if (patImg) imageUrl = patImg;
                    variantTitleParts.push(`Họa tiết: ${pat.name}`);
                }
            }
            const hasVariantQuery = Boolean(combo || color || pattern);
            const customSeoTitle = data.seoTitle && String(data.seoTitle).trim();
            title = (!hasVariantQuery && customSeoTitle)
                ? customSeoTitle
                : (hasVariantQuery && customSeoTitle
                    ? `${customSeoTitle.replace(/\s*\|\s*Tiệm Nhà Gốm\s*$/i, '')} - ${variantTitleParts.slice(1).join(' - ')} | Tiệm Nhà Gốm`
                    : `${variantTitleParts.join(' - ')} | Tiệm Nhà Gốm`);

            let price = data.salePrice || data.price || 0;
            if (color && Array.isArray(data.colorVariants)) {
                const c = data.colorVariants.find(v => (v.name || v) === color);
                if (c && (c.salePrice || c.price)) price = c.salePrice || c.price;
            }
            const customSeoDesc = data.seoDescription && String(data.seoDescription).trim();
            if (!hasVariantQuery && customSeoDesc) {
                description = customSeoDesc;
            } else if (price > 0) {
                description = `Giá: ${new Intl.NumberFormat('vi-VN').format(price)}₫ • ` + description;
            }
            if (!hasVariantQuery && data.seoCanonical && String(data.seoCanonical).trim()) {
                canonicalUrl = String(data.seoCanonical).trim();
            }
            isNoIndex = Boolean(data.seoNoIndex || data.isHidden || data.isOnlyEvent);
        } else if (type === 'news') {
            const newsSlug = (data.slug && String(data.slug).trim()) || id;
            redirectUrl = `https://tiemnhagom.vn/blog/${encodeURIComponent(newsSlug)}`;
            const customSeoTitle = data.seoTitle && String(data.seoTitle).trim();
            title = customSeoTitle || (data.title ? `${data.title} | Tiệm Nhà Gốm` : 'Tiệm Nhà Gốm');

            const customSeoDesc = data.seoDescription && String(data.seoDescription).trim();
            const plainContent = data.content
                ? String(data.content).replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim()
                : '';
            description = customSeoDesc
                || (data.excerpt && String(data.excerpt).trim())
                || (plainContent ? plainContent.substring(0, 155) + (plainContent.length > 155 ? '...' : '') : 'Khám phá tại Tiệm Nhà Gốm');

            canonicalUrl = (data.seoCanonical && String(data.seoCanonical).trim())
                ? String(data.seoCanonical).trim()
                : redirectUrl;
            isNoIndex = Boolean(data.seoNoIndex);
        } else if (data.content && !data.excerpt) {
            description = data.content.replace(/<[^>]*>?/gm, '').substring(0, 150) + '...';
        }

        const escapeAttr = (str) => String(str || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

        const html = `
<!DOCTYPE html>
<html lang="vi">
<head>
    <meta charset="UTF-8">
    <title>${escapeAttr(title)}</title>
    <meta name="description" content="${escapeAttr(description)}">
    ${isNoIndex ? '<meta name="robots" content="noindex, nofollow">' : ''}
    <link rel="canonical" href="${escapeAttr(canonicalUrl)}">
    
    <meta property="og:type" content="${ogType}">
    <meta property="og:site_name" content="Tiệm Nhà Gốm">
    <meta property="article:publisher" content="https://www.facebook.com/tiemnhagom.vn">
    <meta property="og:url" content="${escapeAttr(canonicalUrl)}">
    <meta property="og:title" content="${escapeAttr(title)}">
    <meta property="og:description" content="${escapeAttr(description)}">
    <meta property="og:image" content="${escapeAttr(imageUrl)}">
    <meta property="og:image:secure_url" content="${escapeAttr(imageUrl)}">
    <meta property="og:locale" content="vi_VN">
    
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:url" content="${escapeAttr(redirectUrl)}">
    <meta name="twitter:title" content="${escapeAttr(title)}">
    <meta name="twitter:description" content="${escapeAttr(description)}">
    <meta name="twitter:image" content="${escapeAttr(imageUrl)}">
    
    <script>
        window.location.replace('${redirectUrl}');
    </script>
</head>
<body>
    <p>Đang chuyển hướng...</p>
    <p><a href="${escapeAttr(redirectUrl)}">Bấm vào đây nếu trình duyệt không tự chuyển hướng</a></p>
</body>
</html>`;

        res.set('Cache-Control', 'public, max-age=60, s-maxage=600');
        res.status(200).send(html);
    } catch (error) {
        console.error('Lỗi tạo share link:', error);
        res.status(500).send('Lỗi máy chủ');
    }
});

function removeVietnameseTones(str) {
    if (!str) return '';
    return str
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd').replace(/Đ/g, 'D')
        .toLowerCase()
        .trim();
}

function toCategorySlug(str) {
    if (!str) return '';
    return removeVietnameseTones(String(str))
        .replace(/&/g, ' ')
        .replace(/[^a-z0-9\s-]/g, '')
        .trim()
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-');
}

// --- CATEGORY SEO METADATA & SCHEMA.ORG DEFINITIONS ---
const CATEGORY_SEO_DATA = {
    // 5 Danh mục cha
    "Dining Decor": {
        isParent: true,
        parent: null,
        name: "Dining Decor",
        h1: "Dining Decor - Bát Đĩa & Bàn Ăn Gốm Sứ",
        title: "Dining Decor - Bát Đĩa, Chén Dĩa & Đồ Dùng Bàn Ăn Gốm Sứ Thủ Công | Tiệm Nhà Gốm",
        description: "Khám phá bộ sưu tập Dining Decor gốm thủ công mộc mạc tại Tiệm Nhà Gốm: chén bát, dĩa khay, thìa muỗng đũa, khay gia vị nước chấm mang ấm cúng cho bữa cơm nhà.",
        subs: ["Bát & Chén", "Dĩa & Khay", "Thìa Muỗng & Đũa", "Gia Vị & Nước Chấm", "Gác Đũa & Phụ Kiện"]
    },
    "Teatime & Drinks": {
        isParent: true,
        parent: null,
        name: "Teatime & Drinks",
        h1: "Teatime & Drinks - Ấm Trà & Ly Tách Gốm Sứ",
        title: "Teatime & Drinks - Ấm Trà, Ly Tách Gốm Sứ Thưởng Trà Cafe | Tiệm Nhà Gốm",
        description: "Khám phá các sản phẩm Teatime & Drinks gốm thủ công tại Tiệm Nhà Gốm: ấm pha trà mộc, ly tách cafe, lót ly gốm tinh xảo cho giây phút thảnh thơi an yên.",
        subs: ["Ấm Trà", "Ly & Tách", "Lót Ly & Đế Lót"]
    },
    "Home Decor": {
        isParent: true,
        parent: null,
        name: "Home Decor",
        h1: "Home Decor - Bình Hoa & Trang Trí Gốm Sứ",
        title: "Home Decor - Bình Hoa, Lọ Hoa & Đồ Trang Trí Gốm Sứ Nghệ Thuật | Tiệm Nhà Gốm",
        description: "Bộ sưu tập đồ trang trí Home Decor gốm sứ mộc mạc tại Tiệm Nhà Gốm: bình hoa, lọ hoa nghệ thuật, tượng decor, khay bánh mứt làm đẹp không gian sống.",
        subs: ["Lọ Hoa Nghệ Thuật", "Đèn & Tượng Decor", "Khay Bánh Mứt"]
    },
    "Kitchenware": {
        isParent: true,
        parent: null,
        name: "Kitchenware",
        h1: "Kitchenware - Đồ Dùng Gian Bếp Gốm Sứ",
        title: "Kitchenware - Nồi Chảo Gốm Sứ & Đồ Dùng Bếp Thủ Công | Tiệm Nhà Gốm",
        description: "Bộ sưu tập Kitchenware đồ dùng nhà bếp cao cấp tại Tiệm Nhà Gốm: nồi chảo gốm chịu nhiệt, dao kéo, thớt, dụng cụ sơ chế an toàn cho sức khỏe gia đình.",
        subs: ["Nồi & Chảo", "Dao & Kéo", "Thớt", "Dụng Cụ Sơ Chế"]
    },
    "Lifestyle": {
        isParent: true,
        parent: null,
        name: "Lifestyle",
        h1: "Lifestyle - Phụ Kiện & Đời Sống Gốm Sứ",
        title: "Lifestyle - Phụ Kiện Phòng Tắm & Tạp Vật Gốm Sứ Đời Sống | Tiệm Nhà Gốm",
        description: "Khám phá các sản phẩm gốm sứ phong cách sống Lifestyle tại Tiệm Nhà Gốm: phụ kiện phòng tắm, tạp vật gốm decor và vật phẩm cá nhân tinh tế.",
        subs: ["Phụ Kiện Phòng Tắm", "Tạp Vật Tinh Tế", "Vật Phẩm Cá Nhân"]
    },

    // 18 Danh mục con
    "Bát & Chén": {
        isParent: false,
        parent: "Dining Decor",
        name: "Bát & Chén",
        h1: "Bát & Chén Ăn Cơm Gốm Sứ Thủ Công",
        title: "Bát & Chén, Bộ Bát Đĩa Chén Ăn Cơm Gốm Sứ Mộc Mạc | Tiệm Nhà Gốm",
        description: "Mua bát chén, chén dĩa gốm sứ thủ công cao cấp tại Tiệm Nhà Gốm. Men gốm tự nhiên an toàn tuyệt đối, kiểu dáng mộc mạc ấm áp cho mâm cơm gia đình."
    },
    "Dĩa & Khay": {
        isParent: false,
        parent: "Dining Decor",
        name: "Dĩa & Khay",
        h1: "Dĩa & Khay Gốm Sứ Thủ Công",
        title: "Dĩa & Khay Gốm Sứ Thủ Công, Đĩa Tròn Dĩa Vuông Đẹp | Tiệm Nhà Gốm",
        description: "Các mẫu dĩa gốm, khay đựng thức ăn gốm sứ mộc mạc tại Tiệm Nhà Gốm. Đa dạng hình dáng dĩa tròn, dĩa oval, khay decor bàn tiệc cao cấp."
    },
    "Thìa Muỗng & Đũa": {
        isParent: false,
        parent: "Dining Decor",
        name: "Thìa Muỗng & Đũa",
        h1: "Thìa Muỗng & Đũa Gốm Sứ Thủ Công",
        title: "Thìa Muỗng & Đũa Gốm Sứ Thủ Công Tinh Xảo | Tiệm Nhà Gốm",
        description: "Bộ thìa gốm, muỗng canh, đũa gỗ tự nhiên và phụ kiện bàn ăn mộc mạc tại Tiệm Nhà Gốm. Từng đường nét được vuốt tay tỉ mỉ và bền bỉ."
    },
    "Gia Vị & Nước Chấm": {
        isParent: false,
        parent: "Dining Decor",
        name: "Gia Vị & Nước Chấm",
        h1: "Gia Vị & Chén Nước Chấm Gốm Sứ",
        title: "Chén Chấm, Hũ Gia Vị & Nước Chấm Gốm Sứ Đẹp | Tiệm Nhà Gốm",
        description: "Chén đựng nước chấm, hũ tiêu muối gia vị bằng gốm sứ thủ công tại Tiệm Nhà Gốm. Điểm xuyết nét trang nhã tinh tế cho bàn ăn gia đình."
    },
    "Gác Đũa & Phụ Kiện": {
        isParent: false,
        parent: "Dining Decor",
        name: "Gác Đũa & Phụ Kiện",
        h1: "Gác Đũa & Phụ Kiện Bàn Ăn Gốm Sứ",
        title: "Gác Đũa Gốm Sứ Nghệ Thuật & Phụ Kiện Bàn Ăn | Tiệm Nhà Gốm",
        description: "Gác đũa gốm hình dáng độc đáo, phụ kiện bàn tiệc thủ công tại Tiệm Nhà Gốm. Chi tiết nhỏ tinh tế nâng niu bữa cơm thân mật."
    },
    "Ấm Trà": {
        isParent: false,
        parent: "Teatime & Drinks",
        name: "Ấm Trà",
        h1: "Ấm Pha Trà Gốm Sứ Mộc Thủ Công",
        title: "Ấm Trà Gốm Sứ Thủ Công, Bộ Ấm Chén Thưởng Trà Đạo | Tiệm Nhà Gốm",
        description: "Bộ sưu tập ấm trà gốm mộc vuốt tay thủ công tại Tiệm Nhà Gốm. Giữ nhiệt tốt, giữ trọn hương vị trà sen, trà ô long cho người yêu trà."
    },
    "Ly & Tách": {
        isParent: false,
        parent: "Teatime & Drinks",
        name: "Ly & Tách",
        h1: "Ly & Tách Gốm Sứ Thưởng Trà Cafe",
        title: "Ly & Tách Gốm Sứ Thủ Công, Cốc Uống Cafe Trà Đẹp | Tiệm Nhà Gốm",
        description: "Ly gốm, tách trà, cốc cafe thủ công đa dạng men gốm độc đáo tại Tiệm Nhà Gốm. Cầm chắc tay, giữ nhiệt tốt cho đồ uống thơm ngon."
    },
    "Lót Ly & Đế Lót": {
        isParent: false,
        parent: "Teatime & Drinks",
        name: "Lót Ly & Đế Lót",
        h1: "Lót Ly & Đế Lót Gốm Sứ Mộc Mạc",
        title: "Lót Ly & Đế Lót Gốm Sứ Mộc Mạc Tinh Tế | Tiệm Nhà Gốm",
        description: "Đế lót ly bằng gốm thấm nước, khay lót ấm chén thủ công tại Tiệm Nhà Gốm. Bảo vệ mặt bàn và tô điểm không gian thưởng trà."
    },
    "Lọ Hoa Nghệ Thuật": {
        isParent: false,
        parent: "Home Decor",
        name: "Lọ Hoa Nghệ Thuật",
        h1: "Bình Hoa & Lọ Hoa Nghệ Thuật Gốm Sứ",
        title: "Bình Hoa, Lọ Hoa Nghệ Thuật Gốm Sứ Thủ Công Mộc Mạc | Tiệm Nhà Gốm",
        description: "Tuyển chọn bình hoa, lọ hoa nghệ thuật gốm sứ thủ công vuốt tay tại Tiệm Nhà Gốm. Dáng mộc, men đất tự nhiên, tôn vinh vẻ đẹp của mọi loài hoa và không gian sống."
    },
    "Đèn & Tượng Decor": {
        isParent: false,
        parent: "Home Decor",
        name: "Đèn & Tượng Decor",
        h1: "Đèn Gốm & Tượng Decor Gốm Sứ Mộc Mạc",
        title: "Đèn Gốm & Tượng Decor Gốm Sứ Nghệ Thuật Mộc Mạc | Tiệm Nhà Gốm",
        description: "Tượng gốm decor, đèn gốm thấu quang thủ công tạo điểm nhấn an yên cho phòng khách, bàn làm việc và góc thiền tại Tiệm Nhà Gốm."
    },
    "Khay Bánh Mứt": {
        isParent: false,
        parent: "Home Decor",
        name: "Khay Bánh Mứt",
        h1: "Khay Bánh Mứt Gốm Sứ Thủ Công",
        title: "Khay Bánh Mứt Gốm Sứ Thủ Công, Khay Mứt Tết Sang Trọng | Tiệm Nhà Gốm",
        description: "Khay đựng bánh kẹo, khay mứt tết gốm sứ thủ công nhiều ngăn mộc mạc tinh tế tại Tiệm Nhà Gốm. Tôn vinh nét đẹp truyền thống và sự hiếu khách."
    },
    "Nồi & Chảo": {
        isParent: false,
        parent: "Kitchenware",
        name: "Nồi & Chảo",
        h1: "Nồi Đất & Chảo Gốm Sứ Chịu Nhiệt",
        title: "Nồi Đất, Chảo Gốm Sứ Chịu Nhiệt Thủ Công Cao Cấp | Tiệm Nhà Gốm",
        description: "Nồi đất gốm kho cá thịt, chảo gốm chịu nhiệt an toàn cho sức khỏe tại Tiệm Nhà Gốm. Giữ nhiệt lâu, lưu giữ trọn vẹn vị ngọt lành tự nhiên."
    },
    "Dao & Kéo": {
        isParent: false,
        parent: "Kitchenware",
        name: "Dao & Kéo",
        h1: "Dao & Kéo Nhà Bếp Thủ Công",
        title: "Dao & Kéo Làm Bếp Thủ Công Tinh Xảo, Bền Sắc | Tiệm Nhà Gốm",
        description: "Bộ dao kéo làm bếp thủ công tại Tiệm Nhà Gốm, thiết kế cán gỗ cầm chắc tay, sắc bén chuẩn xác giúp việc nấu nướng thêm phần hứng khởi."
    },
    "Thớt": {
        isParent: false,
        parent: "Kitchenware",
        name: "Thớt",
        h1: "Thớt Gỗ & Dụng Cụ Bếp Mộc",
        title: "Thớt Gỗ & Thớt Khay Bếp Tự Nhiên Thủ Công | Tiệm Nhà Gốm",
        description: "Thớt gỗ tự nhiên mộc mạc cao cấp tại Tiệm Nhà Gốm. Bề mặt nhẵn mịn, kháng khuẩn tự nhiên, vừa dùng băm chặt vừa làm khay decor món ăn."
    },
    "Dụng Cụ Sơ Chế": {
        isParent: false,
        parent: "Kitchenware",
        name: "Dụng Cụ Sơ Chế",
        h1: "Dụng Cụ Sơ Chế Thực Phẩm",
        title: "Dụng Cụ Sơ Chế Nhà Bếp Tiện Ích & Tinh Tế | Tiệm Nhà Gốm",
        description: "Bộ dụng cụ sơ chế chế biến thực phẩm thủ công tại Tiệm Nhà Gốm: chày cối gốm, đồ vắt cam gốm mộc mạc, tiện dụng và bền đẹp theo thời gian."
    },
    "Phụ Kiện Phòng Tắm": {
        isParent: false,
        parent: "Lifestyle",
        name: "Phụ Kiện Phòng Tắm",
        h1: "Phụ Kiện Phòng Tắm Gốm Sứ",
        title: "Phụ Kiện Phòng Tắm Gốm Sứ Thủ Công An Nhiên | Tiệm Nhà Gốm",
        description: "Bình đựng xà phòng, cốc cắm bàn chải gốm sứ mộc mạc tại Tiệm Nhà Gốm. Mang lại cảm giác thư thái chuẩn spa cho không gian phòng tắm của bạn."
    },
    "Tạp Vật Tinh Tế": {
        isParent: false,
        parent: "Lifestyle",
        name: "Tạp Vật Tinh Tế",
        h1: "Tạp Vật Gốm Sứ Tinh Tế",
        title: "Tạp Vật Tinh Tế, Đồ Gốm Thủ Công Nhỏ Gọn Độc Bản | Tiệm Nhà Gốm",
        description: "Khay đựng trang sức, chặn giấy gốm, đồ nhỏ xinh thủ công tại Tiệm Nhà Gốm. Nâng niu những điều bình dị thường nhật trong cuộc sống."
    },
    "Vật Phẩm Cá Nhân": {
        isParent: false,
        parent: "Lifestyle",
        name: "Vật Phẩm Cá Nhân",
        h1: "Vật Phẩm Cá Nhân Gốm Thủ Công",
        title: "Vật Phẩm Cá Nhân Gốm Sứ Thủ Công Độc Bản | Tiệm Nhà Gốm",
        description: "Phụ kiện, quà tặng gốm cá nhân thủ công mang đậm dấu ấn riêng tại Tiệm Nhà Gốm. Món quà ý nghĩa dành tặng bản thân và người thương quý."
    }
};

// Aliases tìm kiếm phổ biến người dùng gõ trên Google
const CATEGORY_SEARCH_ALIASES = {
    "bình hoa": "Lọ Hoa Nghệ Thuật",
    "binh hoa": "Lọ Hoa Nghệ Thuật",
    "lọ hoa": "Lọ Hoa Nghệ Thuật",
    "lo hoa": "Lọ Hoa Nghệ Thuật",
    "bình & lọ hoa": "Lọ Hoa Nghệ Thuật",
    "bình gốm": "Lọ Hoa Nghệ Thuật",
    "chén bát": "Bát & Chén",
    "chen bat": "Bát & Chén",
    "bát đĩa": "Bát & Chén",
    "bat dia": "Bát & Chén",
    "bát chén": "Bát & Chén",
    "tô, bát & chén": "Bát & Chén",
    "ấm trà": "Ấm Trà",
    "am tra": "Ấm Trà",
    "ấm chén": "Ấm Trà",
    "am chen": "Ấm Trà",
    "bộ ấm chén": "Ấm Trà",
    "ly tách": "Ly & Tách",
    "ly tach": "Ly & Tách",
    "cốc": "Ly & Tách",
    "cốc cafe": "Ly & Tách",
    "nồi chảo": "Nồi & Chảo",
    "noi chao": "Nồi & Chảo",
    "nồi đất": "Nồi & Chảo",
    "noi dat": "Nồi & Chảo"
};

/**
 * Cloud Function phục vụ Dynamic Open Graph & Schema.org JSON-LD cho chi tiết sản phẩm và các biến thể
 */
exports.productDetail = onRequest({ region: 'asia-southeast1' }, async (req, res) => {
    const productId = req.query.id;
    const color = req.query.color;
    const pattern = req.query.pattern;
    const combo = req.query.combo;

    // Đọc file template HTML
    let templateHtml = '';
    try {
        templateHtml = fs.readFileSync(path.join(__dirname, 'templates/product.html'), 'utf8');
    } catch (e) {
        try {
            templateHtml = fs.readFileSync(path.join(__dirname, '../product/index.html'), 'utf8');
        } catch (_) {
            templateHtml = '';
        }
    }

    if (!productId || !templateHtml) {
        if (templateHtml) {
            res.set('Cache-Control', 'public, max-age=300, s-maxage=600');
            return res.status(200).send(templateHtml);
        }
        return res.status(302).redirect('/products/');
    }

    try {
        let docSnap = await db.collection('products').doc(productId).get();
        if (!docSnap.exists) {
            const slugSnap = await db.collection('products').where('slug', '==', productId).limit(1).get();
            if (!slugSnap.empty) {
                docSnap = slugSnap.docs[0];
            }
        }
        if (!docSnap.exists) {
            res.set('Cache-Control', 'public, max-age=60, s-maxage=300');
            return res.status(200).send(templateHtml);
        }

        const resolvedProductId = docSnap.id;
        const p = docSnap.data();
        let displayImg = null;
        let titleParts = [p.name || 'Sản phẩm gốm'];
        let descParts = [];

        // 1. Kiểm tra Combo variant
        if (combo && Array.isArray(p.comboVariants)) {
            const cv = p.comboVariants.find(v => (v.name || v) === combo);
            if (cv) {
                if (cv.imageUrl) displayImg = cv.imageUrl;
                titleParts.push(`Phân loại: ${cv.name}`);
                descParts.push(`Phân loại: ${cv.name}`);
            }
        }

        // 2. Kiểm tra Color variant
        if (color && Array.isArray(p.colorVariants)) {
            const c = p.colorVariants.find(v => (v.name || v) === color);
            if (c) {
                const cImg = c.imageUrl || c.thumbUrl || c.image;
                if (cImg && !displayImg) displayImg = cImg;
                titleParts.push(`Màu: ${c.name}`);
                descParts.push(`Màu: ${c.name}`);
            }
        }

        // 3. Kiểm tra Pattern variant
        if (pattern && Array.isArray(p.patternVariants)) {
            const pat = p.patternVariants.find(v => (v.name || v) === pattern);
            if (pat) {
                const patImg = pat.imageUrl || pat.thumbUrl || pat.image;
                if (patImg && !displayImg) displayImg = patImg;
                titleParts.push(`Họa tiết: ${pat.name}`);
                descParts.push(`Họa tiết: ${pat.name}`);
            }
        }

        // Fallback ảnh chính của sản phẩm
        if (!displayImg) {
            displayImg = p.imageUrl || (p.additionalImages && p.additionalImages[0]) || 'https://tiemnhagom.vn/Asset/images/hero-bg.jpg';
        }

        // Tính giá hiển thị
        let price = p.salePrice || p.price || 0;
        if (color && Array.isArray(p.colorVariants)) {
            const c = p.colorVariants.find(v => (v.name || v) === color);
            if (c && (c.salePrice || c.price)) price = c.salePrice || c.price;
        }
        if (price > 0) {
            descParts.push(`Giá: ${new Intl.NumberFormat('vi-VN').format(price)}₫`);
        }

        const baseDesc = (p.description || 'Chi tiết sản phẩm gốm sứ thủ công nghệ thuật tại Tiệm Nhà Gốm. Nơi mang hơi thở của đất và lửa vào không gian sống của bạn.').replace(/<[^>]*>?/gm, '').substring(0, 140);
        if (baseDesc) descParts.push(baseDesc);

        const hasVariantQuery = Boolean(combo || color || pattern);
        const customSeoTitle = p.seoTitle && String(p.seoTitle).trim();
        const pageTitle = (!hasVariantQuery && customSeoTitle)
            ? customSeoTitle
            : (hasVariantQuery && customSeoTitle
                ? `${customSeoTitle.replace(/\s*\|\s*Tiệm Nhà Gốm\s*$/i, '')} - ${titleParts.slice(1).join(' - ')} | Tiệm Nhà Gốm`
                : `${titleParts.join(' - ')} | Tiệm Nhà Gốm`);

        const customSeoDesc = p.seoDescription && String(p.seoDescription).trim();
        const pageDescription = (!hasVariantQuery && customSeoDesc)
            ? customSeoDesc
            : descParts.join(' • ');

        const defaultCanonicalUrl = `https://tiemnhagom.vn/product/index.html?id=${encodeURIComponent(resolvedProductId)}${color ? `&color=${encodeURIComponent(color)}` : ''}${pattern ? `&pattern=${encodeURIComponent(pattern)}` : ''}${combo ? `&combo=${encodeURIComponent(combo)}` : ''}`;
        const canonicalUrl = (!hasVariantQuery && p.seoCanonical && String(p.seoCanonical).trim())
            ? String(p.seoCanonical).trim()
            : defaultCanonicalUrl;

        const ogAltText = (p.imageAlt && String(p.imageAlt).trim()) || pageTitle;
        const combinedKeywords = [p.seoFocusKeyword, p.seoKeywords].map(v => (v || '').trim()).filter(Boolean).join(', ');
        const robotsValue = (p.seoNoIndex || p.isHidden || p.isOnlyEvent)
            ? 'noindex, nofollow'
            : 'index, follow, max-image-preview:large, max-snippet:-1';

        const escapeAttr = (str) => String(str || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

        // Truy vấn số lượt đánh giá & điểm trung bình THỰC TẾ từ Firestore `reviews` (không dùng số giả 5.0 / 18)
        let realReviewCount = 0;
        let realRatingSum = 0;
        try {
            const reviewsSnap = await db.collection('reviews').where('productId', '==', resolvedProductId).get();
            reviewsSnap.forEach((rDoc) => {
                const rv = rDoc.data() || {};
                const status = String(rv.status || '').toLowerCase().trim();
                if (status === 'hidden' || status === 'deleted' || status === 'rejected') return;
                const ratingVal = Number(rv.rating);
                if (Number.isFinite(ratingVal) && ratingVal >= 1 && ratingVal <= 5) {
                    realReviewCount += 1;
                    realRatingSum += ratingVal;
                }
            });
        } catch (rvErr) {
            console.warn('Không thể tải đánh giá thực cho SSR schema:', rvErr?.message || rvErr);
        }
        const realAvgRating = realReviewCount > 0 ? (realRatingSum / realReviewCount).toFixed(1) : null;

        let html = templateHtml;

        // Cập nhật title
        html = html.replace(/<title>.*?<\/title>/i, () => `<title>${escapeAttr(pageTitle)}</title>`);
        
        // Cập nhật canonical link
        html = html.replace(/<link\s+rel=["']canonical["'][^>]*>/i, () => `<link rel="canonical" href="${escapeAttr(canonicalUrl)}">`);

        // Cập nhật / Thay thế meta tags
        const updateOrInsertMeta = (nameOrProperty, key, content) => {
            const regex = new RegExp(`<meta\\s+${nameOrProperty}=["']${key}["'][^>]*>`, 'gi');
            const newTag = `<meta ${nameOrProperty}="${key}" content="${escapeAttr(content)}">`;
            if (regex.test(html)) {
                html = html.replace(regex, () => newTag);
            } else {
                html = html.replace('</head>', () => `  ${newTag}\n</head>`);
            }
        };

        updateOrInsertMeta('name', 'description', pageDescription);
        if (combinedKeywords) {
            updateOrInsertMeta('name', 'keywords', combinedKeywords);
        }
        updateOrInsertMeta('name', 'robots', robotsValue);
        updateOrInsertMeta('property', 'og:type', 'product');
        updateOrInsertMeta('property', 'og:site_name', 'Tiệm Nhà Gốm');
        updateOrInsertMeta('property', 'article:publisher', 'https://www.facebook.com/tiemnhagom.vn');
        updateOrInsertMeta('property', 'og:title', pageTitle);
        updateOrInsertMeta('property', 'og:description', pageDescription);
        updateOrInsertMeta('property', 'og:image', displayImg);
        updateOrInsertMeta('property', 'og:image:secure_url', displayImg);
        updateOrInsertMeta('property', 'og:image:alt', ogAltText);
        updateOrInsertMeta('property', 'og:url', canonicalUrl);
        updateOrInsertMeta('property', 'og:locale', 'vi_VN');

        updateOrInsertMeta('name', 'twitter:card', 'summary_large_image');
        updateOrInsertMeta('name', 'twitter:title', pageTitle);
        updateOrInsertMeta('name', 'twitter:description', pageDescription);
        updateOrInsertMeta('name', 'twitter:image', displayImg);

        if (price > 0) {
            updateOrInsertMeta('property', 'product:price:amount', String(price));
            updateOrInsertMeta('property', 'product:price:currency', 'VND');
        }

        // Schema.org Structured Data: Product & BreadcrumbList
        let parentCat = null;
        let childCat = null;
        if (p.category) {
            const catInfo = CATEGORY_SEO_DATA[p.category];
            if (catInfo) {
                if (catInfo.isParent) {
                    parentCat = catInfo.name;
                } else {
                    parentCat = catInfo.parent;
                    childCat = catInfo.name;
                }
            } else {
                parentCat = p.category;
            }
        }

        const breadcrumbItems = [
            {
                "@type": "ListItem",
                "position": 1,
                "name": "Trang chủ",
                "item": "https://tiemnhagom.vn/"
            },
            {
                "@type": "ListItem",
                "position": 2,
                "name": "Sản phẩm",
                "item": "https://tiemnhagom.vn/products/"
            }
        ];

        let curPos = 3;
        if (parentCat) {
            breadcrumbItems.push({
                "@type": "ListItem",
                "position": curPos++,
                "name": parentCat,
                "item": `https://tiemnhagom.vn/products/?category=${toCategorySlug(parentCat)}`
            });
        }
        if (childCat) {
            breadcrumbItems.push({
                "@type": "ListItem",
                "position": curPos++,
                "name": childCat,
                "item": `https://tiemnhagom.vn/products/?category=${toCategorySlug(childCat)}`
            });
        }
        breadcrumbItems.push({
            "@type": "ListItem",
            "position": curPos,
            "name": p.name || 'Sản phẩm',
            "item": canonicalUrl
        });

        const allImages = [];
        const pushAbsImage = (imgUrl) => {
            if (!imgUrl || typeof imgUrl !== 'string') return;
            const trimmed = imgUrl.trim();
            if (!trimmed) return;
            const abs = trimmed.startsWith('http://') || trimmed.startsWith('https://')
                ? trimmed
                : `https://tiemnhagom.vn/${trimmed.replace(/^\/+/, '')}`;
            if (!allImages.includes(abs)) allImages.push(abs);
        };
        pushAbsImage(displayImg);
        if (Array.isArray(p.additionalImages)) {
            p.additionalImages.forEach(pushAbsImage);
        }

        const productSchema = {
            "@type": "Product",
            "@id": canonicalUrl + "#product",
            "name": p.name || pageTitle.replace(/ \| Tiệm Nhà Gốm$/, ''),
            "image": allImages,
            "description": pageDescription || baseDesc,
            "sku": resolvedProductId,
            "mpn": resolvedProductId,
            "brand": {
                "@type": "Brand",
                "name": "Tiệm Nhà Gốm"
            },
            "category": p.category || (parentCat || "Gốm sứ thủ công"),
            "offers": {
                "@type": "Offer",
                "url": canonicalUrl,
                "priceCurrency": "VND",
                "price": price || 0,
                "priceValidUntil": "2027-12-31",
                "itemCondition": "https://schema.org/NewCondition",
                "availability": (p.stock === undefined || p.stock > 0) ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
                "seller": {
                    "@type": "Organization",
                    "name": "Tiệm Nhà Gốm"
                }
            }
        };
        // Chỉ khai báo aggregateRating khi sản phẩm thực sự có đánh giá (nếu 0 đánh giá thì bỏ hẳn)
        if (realReviewCount > 0 && realAvgRating) {
            productSchema.aggregateRating = {
                "@type": "AggregateRating",
                "ratingValue": realAvgRating,
                "bestRating": "5",
                "worstRating": "1",
                "reviewCount": String(realReviewCount)
            };
        }
        if (combinedKeywords) {
            productSchema.keywords = combinedKeywords;
        }

        const schemaGraph = [
            productSchema,
            {
                "@type": "BreadcrumbList",
                "@id": canonicalUrl + "#breadcrumb",
                "itemListElement": breadcrumbItems
            }
        ];

        const jsonLdScript = `\n  <script type="application/ld+json">\n${JSON.stringify({ "@context": "https://schema.org", "@graph": schemaGraph }, null, 2)}\n  </script>\n`;
        html = html.replace('</head>', `${jsonLdScript}</head>`);

        // SSR nội dung sản phẩm thật (ảnh chính, tiêu đề H1, giá và mô tả SEO) vào #product-detail-content
        // để Googlebot đọc đúng ảnh sản phẩm & mô tả ngay từ HTML đầu tiên thay vì lấy text modal/footer
        const ssrPriceText = price > 0 ? `${new Intl.NumberFormat('vi-VN').format(price)}₫` : '';
        const ssrHeroHtml = `<div id="product-detail-content" class="v2-hero-grid">
      <div class="v2-gallery-wrap">
        <img src="${escapeAttr(allImages[0] || displayImg)}" alt="${escapeAttr(ogAltText)}" style="width: 100%; aspect-ratio: 1/1; object-fit: cover; border-radius: 8px; display: block;">
      </div>
      <div class="v2-info-panel">
        <h1 style="font-size: 1.8rem; margin: 0 0 10px 0;">${escapeAttr(p.name || pageTitle)}</h1>
        ${ssrPriceText ? `<p style="font-size: 1.35rem; font-weight: 700; margin: 0 0 12px 0;">${escapeAttr(ssrPriceText)}</p>` : ''}
        <p style="line-height: 1.6; color: #444; margin: 0 0 16px 0;">${escapeAttr(pageDescription || baseDesc)}</p>
      </div>
    </div>`;
        html = html.replace(/<div id="product-detail-content" class="v2-hero-grid">[\s\S]*?<\/main>/i, () => `${ssrHeroHtml}\n  </main>`);

        // Set CDN cache header (60s browser, 10 phút CDN)
        res.set('Cache-Control', 'public, max-age=60, s-maxage=600');
        res.status(200).send(html);

    } catch (error) {
        console.error('Lỗi nạp metadata sản phẩm:', error);
        res.set('Cache-Control', 'public, max-age=60, s-maxage=300');
        res.status(200).send(templateHtml);
    }
});

/**
 * Cloud Function phục vụ Dynamic SEO cho trang Tất cả sản phẩm & Danh mục cha / Danh mục con
 */
exports.productsList = onRequest({ region: 'asia-southeast1' }, async (req, res) => {
    let templateHtml = '';
    try {
        templateHtml = fs.readFileSync(path.join(__dirname, 'templates/products.html'), 'utf8');
    } catch (e) {
        try {
            templateHtml = fs.readFileSync(path.join(__dirname, '../products/index.html'), 'utf8');
        } catch (_) {
            templateHtml = '';
        }
    }

    if (!templateHtml) {
        return res.status(500).send('Lỗi máy chủ');
    }

    let catQuery = req.query.category || req.query.cat || '';
    if (catQuery) {
        try {
            catQuery = decodeURIComponent(catQuery).trim();
        } catch (_) {}
    }

    // Kiểm tra alias tìm kiếm (ví dụ: "bình hoa" -> "Lọ Hoa Nghệ Thuật", "chén bát" -> "Bát & Chén", "dia-an-decor" -> "Dĩa & Khay")
    const lowerCat = catQuery.toLowerCase();
    const catSlug = toCategorySlug(catQuery);
    if (CATEGORY_SEARCH_ALIASES[lowerCat]) {
        catQuery = CATEGORY_SEARCH_ALIASES[lowerCat];
    } else if (CATEGORY_SEARCH_ALIASES[catSlug]) {
        catQuery = CATEGORY_SEARCH_ALIASES[catSlug];
    }

    // Tìm dữ liệu SEO phù hợp (hỗ trợ cả slug lẫn tên tiếng Việt có dấu)
    let catData = CATEGORY_SEO_DATA[catQuery];
    if (!catData && catQuery) {
        const matchedKey = Object.keys(CATEGORY_SEO_DATA).find(k => k.toLowerCase() === lowerCat || toCategorySlug(k) === catSlug);
        if (matchedKey) catData = CATEGORY_SEO_DATA[matchedKey];
    }

    let pageTitle = 'Tất cả sản phẩm - Tiệm Nhà Gốm';
    let pageDescription = 'Khám phá bộ sưu tập gốm thủ công tinh xảo và hoa tươi nghệ thuật tại Tiệm Nhà Gốm. Tìm kiếm món đồ mang linh hồn cho không gian của bạn với đa dạng sản phẩm từ bình hoa, chén bát đến đồ trang trí.';
    let h1Text = 'sản phẩm';
    let canonicalUrl = 'https://tiemnhagom.vn/products/';

    if (catData) {
        pageTitle = catData.title;
        pageDescription = catData.description;
        h1Text = catData.h1;
        canonicalUrl = `https://tiemnhagom.vn/products/?category=${toCategorySlug(catData.name)}`;
    } else if (catQuery) {
        pageTitle = `${catQuery} | Tiệm Nhà Gốm - Gốm Sứ & Decor Thủ Công`;
        pageDescription = `Khám phá bộ sưu tập ${catQuery.toLowerCase()} tinh tế tại Tiệm Nhà Gốm. Sản phẩm gốm mộc vuốt tay thủ công chất lượng cao cho không gian sống.`;
        h1Text = catQuery.toLowerCase();
        canonicalUrl = `https://tiemnhagom.vn/products/?category=${toCategorySlug(catQuery)}`;
    }

    const escapeAttr = (str) => String(str || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    let html = templateHtml;

    // Cập nhật title
    html = html.replace(/<title>.*?<\/title>/i, `<title>${escapeAttr(pageTitle)}</title>`);

    // Cập nhật canonical link
    html = html.replace(/<link\s+rel=["']canonical["'][^>]*>/i, `<link rel="canonical" href="${escapeAttr(canonicalUrl)}">`);

    // Cập nhật thẻ H1 trong banner
    html = html.replace(/<h1 id="hero-banner-title"[^>]*>.*?<\/h1>/i, `<h1 id="hero-banner-title" style="color: #fff; font-size: 1.4rem; font-weight: 600; letter-spacing: 1px; text-transform: lowercase; z-index: 10;">${escapeAttr(h1Text)}</h1>`);

    // Cập nhật / Thêm thẻ meta tags
    const updateOrInsertMeta = (nameOrProperty, key, content) => {
        const regex = new RegExp(`<meta\\s+${nameOrProperty}=["']${key}["'][^>]*>`, 'gi');
        const newTag = `<meta ${nameOrProperty}="${key}" content="${escapeAttr(content)}">`;
        if (regex.test(html)) {
            html = html.replace(regex, newTag);
        } else {
            html = html.replace('</head>', `  ${newTag}\n</head>`);
        }
    };

    updateOrInsertMeta('name', 'description', pageDescription);
    updateOrInsertMeta('property', 'og:type', 'website');
    updateOrInsertMeta('property', 'og:site_name', 'Tiệm Nhà Gốm');
    updateOrInsertMeta('property', 'article:publisher', 'https://www.facebook.com/tiemnhagom.vn');
    updateOrInsertMeta('property', 'og:title', pageTitle);
    updateOrInsertMeta('property', 'og:description', pageDescription);
    updateOrInsertMeta('property', 'og:url', canonicalUrl);
    updateOrInsertMeta('property', 'og:image', 'https://tiemnhagom.vn/Asset/images/hero-bg.jpg');
    updateOrInsertMeta('property', 'og:locale', 'vi_VN');

    updateOrInsertMeta('name', 'twitter:card', 'summary_large_image');
    updateOrInsertMeta('name', 'twitter:title', pageTitle);
    updateOrInsertMeta('name', 'twitter:description', pageDescription);
    updateOrInsertMeta('name', 'twitter:image', 'https://tiemnhagom.vn/Asset/images/hero-bg.jpg');

    // Schema.org CollectionPage & BreadcrumbList
    const breadcrumbItems = [
        {
            "@type": "ListItem",
            "position": 1,
            "name": "Trang chủ",
            "item": "https://tiemnhagom.vn/"
        },
        {
            "@type": "ListItem",
            "position": 2,
            "name": "Sản phẩm",
            "item": "https://tiemnhagom.vn/products/"
        }
    ];

    if (catData) {
        if (!catData.isParent && catData.parent) {
            breadcrumbItems.push({
                "@type": "ListItem",
                "position": 3,
                "name": catData.parent,
                "item": `https://tiemnhagom.vn/products/?category=${toCategorySlug(catData.parent)}`
            });
            breadcrumbItems.push({
                "@type": "ListItem",
                "position": 4,
                "name": catData.name,
                "item": canonicalUrl
            });
        } else {
            breadcrumbItems.push({
                "@type": "ListItem",
                "position": 3,
                "name": catData.name,
                "item": canonicalUrl
            });
        }
    }

    const schemaGraph = [
        {
            "@type": "CollectionPage",
            "@id": canonicalUrl + "#webpage",
            "url": canonicalUrl,
            "name": pageTitle,
            "description": pageDescription,
            "isPartOf": {
                "@type": "WebSite",
                "@id": "https://tiemnhagom.vn/#website",
                "name": "Tiệm Nhà Gốm",
                "url": "https://tiemnhagom.vn/"
            }
        },
        {
            "@type": "BreadcrumbList",
            "@id": canonicalUrl + "#breadcrumb",
            "itemListElement": breadcrumbItems
        }
    ];

    const jsonLdScript = `\n  <script type="application/ld+json">\n${JSON.stringify({ "@context": "https://schema.org", "@graph": schemaGraph }, null, 2)}\n  </script>\n`;
    html = html.replace('</head>', `${jsonLdScript}</head>`);

    res.set('Cache-Control', 'public, max-age=60, s-maxage=600');
    res.status(200).send(html);
});

/**
 * Cloud Function cung cấp Dynamic XML Sitemap cho toàn bộ sản phẩm trên Firestore
 * Tự động cập nhật tức thời khi có sản phẩm mới hoặc thay đổi
 */
exports.sitemapProducts = onRequest({ region: 'asia-southeast1' }, async (req, res) => {
    const escapeXml = (str) => String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

    try {
        const snap = await db.collection('products').get();
        let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
        xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n';

        snap.docs.forEach(doc => {
            const data = doc.data();
            if (data.isHidden || data.isOnlyEvent || data.seoNoIndex) return;

            const productId = doc.id;
            const customCanonical = (data.seoCanonical && String(data.seoCanonical).trim()) || '';
            const locUrl = customCanonical.startsWith('https://tiemnhagom.vn/')
                ? customCanonical
                : `https://tiemnhagom.vn/product/index.html?id=${encodeURIComponent(productId)}`;

            let dateStr = '2026-10-27';
            if (data.updatedAt) {
                try {
                    const d = data.updatedAt.toDate ? data.updatedAt.toDate() : new Date(data.updatedAt);
                    dateStr = d.toISOString().split('T')[0];
                } catch (_) {}
            }

            xml += '  <url>\n';
            xml += `    <loc>${escapeXml(locUrl)}</loc>\n`;
            xml += `    <lastmod>${dateStr}</lastmod>\n`;
            xml += '    <changefreq>weekly</changefreq>\n';
            xml += '    <priority>0.8</priority>\n';

            const img = data.imageUrl ? String(data.imageUrl).trim() : '';
            if (img.startsWith('https://')) {
                const imgTitle = (data.imageAlt && String(data.imageAlt).trim()) || data.name || 'Tiệm Nhà Gốm';
                xml += '    <image:image>\n';
                xml += `      <image:loc>${escapeXml(img)}</image:loc>\n`;
                xml += `      <image:title>${escapeXml(imgTitle)}</image:title>\n`;
                xml += '    </image:image>\n';
            }
            xml += '  </url>\n';
        });

        xml += '</urlset>';

        res.set('Content-Type', 'application/xml; charset=utf-8');
        res.set('Cache-Control', 'public, max-age=3600, s-maxage=86400');
        res.status(200).send(xml);
    } catch (e) {
        console.error('Lỗi xuất sitemap products:', e);
        res.status(500).send('Lỗi máy chủ');
    }
});

/**
 * Cloud Function phục vụ SSR SEO cho trang chi tiết bài viết Blog (/blog/<slug> hoặc /blog/article.html?id=...)
 */
exports.articleDetail = onRequest({ region: 'asia-southeast1' }, async (req, res) => {
    let templateHtml = '';
    try {
        templateHtml = fs.readFileSync(path.join(__dirname, 'templates/article.html'), 'utf8');
    } catch (e) {
        try {
            templateHtml = fs.readFileSync(path.join(__dirname, '../blog/article.html'), 'utf8');
        } catch (_) {
            templateHtml = '';
        }
    }

    if (!templateHtml) {
        return res.status(500).send('Lỗi máy chủ');
    }

    let rawKey = req.query.id ? String(req.query.id).trim() : '';
    const reqPathClean = String(req.path || req.originalUrl || '').split('?')[0];
    if (!rawKey) {
        const match = reqPathClean.match(/\/blog\/(.+)$/i);
        if (match && match[1]) {
            const candidate = match[1].replace(/^\/+|\/+$/g, '').trim();
            if (candidate && candidate !== 'article.html' && candidate !== 'index.html') {
                try { rawKey = decodeURIComponent(candidate); } catch (_) { rawKey = candidate; }
            }
        }
    }

    if (!rawKey) {
        return res.redirect(301, '/blog/');
    }

    const escapeAttr = (str) => String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const toDateObj = (val) => {
        if (!val) return null;
        try {
            if (typeof val.toDate === 'function') {
                const d = val.toDate();
                return d && !isNaN(d.getTime()) ? d : null;
            }
            if (typeof val.seconds === 'number') {
                const d = new Date(val.seconds * 1000);
                return !isNaN(d.getTime()) ? d : null;
            }
            if (typeof val._seconds === 'number') {
                const d = new Date(val._seconds * 1000);
                return !isNaN(d.getTime()) ? d : null;
            }
            const d = new Date(val);
            return !isNaN(d.getTime()) ? d : null;
        } catch (_) {
            return null;
        }
    };

    try {
        let docSnap = await db.collection('news').doc(rawKey).get();
        if (!docSnap.exists) {
            const slugSnap = await db.collection('news').where('slug', '==', rawKey).limit(1).get();
            if (!slugSnap.empty) {
                docSnap = slugSnap.docs[0];
            }
        }

        if (!docSnap.exists || docSnap.data().status !== 'published') {
            let notFoundHtml = templateHtml;
            notFoundHtml = notFoundHtml.replace(/<title>.*?<\/title>/i, () => '<title>Không tìm thấy bài viết | Tiệm Nhà Gốm</title>');
            notFoundHtml = notFoundHtml.replace('</head>', () => '  <meta name="robots" content="noindex, nofollow">\n</head>');
            notFoundHtml = notFoundHtml.replace(
                /<div class="article-main-content" id="article-main">[\s\S]*?<\/div>\s*(?=<aside class="article-sidebar">)/i,
                () => `<div class="article-main-content" id="article-main" data-ssr-hydrated="1">\n                <div style="text-align:center; padding: 60px 20px;">\n                    <h1 style="font-family: var(--font-serif); margin-bottom: 12px;">Bài viết không tồn tại hoặc chưa được xuất bản</h1>\n                    <p style="color: #666; margin-bottom: 24px;">Nội dung bạn tìm kiếm hiện không khả dụng.</p>\n                    <a href="/blog/" class="article-back-btn">&larr; QUAY TRỞ LẠI "Blog"</a>\n                </div>\n            </div>\n            `
            );
            res.set('Cache-Control', 'public, max-age=60, s-maxage=300');
            return res.status(404).send(notFoundHtml);
        }

        const n = docSnap.data();
        const articleId = docSnap.id;
        const articleSlug = (n.slug && String(n.slug).trim()) ? String(n.slug).trim() : articleId;

        if (reqPathClean.endsWith('/article.html') && req.query.id && /^[a-z0-9-]+$/i.test(articleSlug)) {
            return res.redirect(301, `/blog/${encodeURIComponent(articleSlug)}`);
        }

        const createdDate = toDateObj(n.createdAt);
        const updatedDate = toDateObj(n.updatedAt) || createdDate;
        const dateDisplay = createdDate ? createdDate.toLocaleDateString('vi-VN') : '';
        const dateIso = createdDate ? createdDate.toISOString() : '';
        const updatedIso = updatedDate ? updatedDate.toISOString() : dateIso;
        const author = String(n.author || n.authorName || n.createdByName || '').trim() || 'Tiệm Nhà Gốm';
        const initialViews = Math.max(0, Number(n.views) || 0);

        const seoTitle = (n.seoTitle && String(n.seoTitle).trim())
            ? String(n.seoTitle).trim()
            : `${n.title || 'Bài viết'} | Tiệm Nhà Gốm`;
        const plainBody = n.content
            ? String(n.content).replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim()
            : '';
        const wordCount = plainBody ? plainBody.split(/\s+/).filter(Boolean).length : 0;
        const readingMinutes = Math.max(1, Math.ceil(wordCount / 220));
        const helpfulYes = Math.max(0, Number(n.helpfulYes) || 0);
        const helpfulNo = Math.max(0, Number(n.helpfulNo) || 0);
        const rawTagCandidates = [n.seoFocusKeyword, n.seoKeywords]
            .map(v => String(v || ''))
            .join(',')
            .split(',')
            .map(t => t.trim())
            .filter(Boolean);
        const seenTagSet = new Set();
        const articleTags = [];
        for (const t of rawTagCandidates) {
            const k = t.toLowerCase();
            if (!seenTagSet.has(k)) {
                seenTagSet.add(k);
                articleTags.push(t);
                if (articleTags.length >= 10) break;
            }
        }
        const tagsHtml = articleTags.length > 0
            ? `<div id="article-tags-container" class="article-tags-section"><span class="article-tags-label">Chủ đề:</span><div class="article-tags-list">${articleTags.map(t => `<a href="/blog/?q=${encodeURIComponent(t)}" class="article-tag-chip">#${escapeAttr(t)}</a>`).join('')}</div></div>`
            : `<div id="article-tags-container" class="article-tags-section" hidden></div>`;
        const seoDesc = (n.seoDescription && String(n.seoDescription).trim())
            || (n.excerpt && String(n.excerpt).trim())
            || (plainBody ? plainBody.substring(0, 155) + (plainBody.length > 155 ? '...' : '') : 'Khám phá câu chuyện gốm thủ công tại Tiệm Nhà Gốm.');
        const canonicalUrl = (n.seoCanonical && String(n.seoCanonical).trim())
            ? String(n.seoCanonical).trim()
            : `https://tiemnhagom.vn/blog/${encodeURIComponent(articleSlug)}`;
        const imageUrl = (n.imageUrl && String(n.imageUrl).trim()) || 'https://tiemnhagom.vn/Asset/images/hero-bg.jpg';
        const coverAlt = (n.coverAlt && String(n.coverAlt).trim()) || (n.title || 'Bài viết Tiệm Nhà Gốm');
        const combinedKeywords = [n.seoFocusKeyword, n.seoKeywords]
            .map(v => (v || '').trim())
            .filter(Boolean)
            .join(', ');
        const robotsValue = n.seoNoIndex ? 'noindex, nofollow' : 'index, follow';

        const urlStr = encodeURIComponent(canonicalUrl);
        const encodedTitle = encodeURIComponent(seoTitle);

        let html = templateHtml;
        html = html.replace(/<title>.*?<\/title>/i, () => `<title>${escapeAttr(seoTitle)}</title>`);
        html = html.replace(/<meta\s+name=["']description["'][^>]*>/i, () => `<meta name="description" content="${escapeAttr(seoDesc)}">`);
        html = html.replace(/<link\s+rel=["']canonical["'][^>]*>/i, () => `<link rel="canonical" href="${escapeAttr(canonicalUrl)}">`);

        const blogSchema = {
            "@type": "BlogPosting",
            "@id": canonicalUrl + "#article",
            "headline": n.title || seoTitle,
            "description": seoDesc,
            "image": imageUrl ? [imageUrl] : undefined,
            "author": {
                "@type": "Person",
                "name": author
            },
            "publisher": {
                "@type": "Organization",
                "name": "Tiệm Nhà Gốm",
                "logo": {
                    "@type": "ImageObject",
                    "url": "https://tiemnhagom.vn/Asset/images/logo.webp"
                }
            },
            "mainEntityOfPage": {
                "@type": "WebPage",
                "@id": canonicalUrl
            }
        };
        if (dateIso) blogSchema.datePublished = dateIso;
        if (updatedIso) blogSchema.dateModified = updatedIso;
        if (combinedKeywords) blogSchema.keywords = combinedKeywords;

        const breadcrumbSchema = {
            "@type": "BreadcrumbList",
            "@id": canonicalUrl + "#breadcrumb",
            "itemListElement": [
                { "@type": "ListItem", "position": 1, "name": "Trang chủ", "item": "https://tiemnhagom.vn/" },
                { "@type": "ListItem", "position": 2, "name": "Blog", "item": "https://tiemnhagom.vn/blog/" },
                { "@type": "ListItem", "position": 3, "name": n.title || seoTitle, "item": canonicalUrl }
            ]
        };

        const headTags = [
            combinedKeywords ? `<meta name="keywords" content="${escapeAttr(combinedKeywords)}">` : '',
            `<meta name="robots" content="${robotsValue}">`,
            `<meta property="og:type" content="article">`,
            `<meta property="og:site_name" content="Tiệm Nhà Gốm">`,
            `<meta property="article:publisher" content="https://www.facebook.com/tiemnhagom.vn">`,
            `<meta property="og:url" content="${escapeAttr(canonicalUrl)}">`,
            `<meta property="og:title" content="${escapeAttr(seoTitle)}">`,
            `<meta property="og:description" content="${escapeAttr(seoDesc)}">`,
            `<meta property="og:image" content="${escapeAttr(imageUrl)}">`,
            `<meta property="og:locale" content="vi_VN">`,
            dateIso ? `<meta property="article:published_time" content="${escapeAttr(dateIso)}">` : '',
            updatedIso ? `<meta property="article:modified_time" content="${escapeAttr(updatedIso)}">` : '',
            `<meta property="article:author" content="${escapeAttr(author)}">`,
            `<meta name="twitter:card" content="summary_large_image">`,
            `<meta name="twitter:title" content="${escapeAttr(seoTitle)}">`,
            `<meta name="twitter:description" content="${escapeAttr(seoDesc)}">`,
            `<meta name="twitter:image" content="${escapeAttr(imageUrl)}">`,
            `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": [blogSchema, breadcrumbSchema] }).replace(/</g, '\\u003c')}</script>`,
            `<script>window.__TNG_SSR_ARTICLE_ID__ = ${JSON.stringify(articleId).replace(/</g, '\\u003c')};</script>`
        ].filter(Boolean).join('\n    ');

        html = html.replace('</head>', () => `    ${headTags}\n</head>`);

        const breadcrumbHtml = `
            <div id="breadcrumb-container" data-ssr-hydrated="1">
                <div class="article-breadcrumb">
                    <a href="/">Trang chủ</a> <span class="separator">›</span>
                    <a href="/blog/">Blog</a> <span class="separator">›</span>
                    <span class="current">${escapeAttr(n.title || '')}</span>
                </div>
            </div>`;
        html = html.replace(/<div id="breadcrumb-container"><\/div>/i, () => breadcrumbHtml.trim());

        const ssrMainHtml = `
            <div class="article-main-content" id="article-main" data-ssr-hydrated="1">
                <article>
                    <div class="article-header">
                        <h1 class="article-title">${escapeAttr(n.title || '')}</h1>
                        <div class="article-meta-row">
                            <div class="article-meta-info">${dateDisplay ? `${escapeAttr(dateDisplay)} | ` : ''}Tác giả: <strong>${escapeAttr(author)}</strong> <span class="article-meta-sep" aria-hidden="true">·</span> <span class="article-read-time">~${readingMinutes} phút đọc</span> <span class="article-meta-sep" aria-hidden="true">·</span> <span class="article-views-badge" id="article-views-badge" title="Lượt xem bài viết (cập nhật realtime)"><svg class="article-views-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg><span id="article-views-count">${initialViews.toLocaleString('vi-VN')}</span> lượt xem</span></div>
                            <div class="article-share">
                                <span>Chia sẻ</span>
                                <a href="https://www.facebook.com/sharer/sharer.php?u=${urlStr}" target="_blank" rel="noopener" title="Chia sẻ qua Facebook">
                                    <svg width="16" height="16" viewBox="0 0 320 512"><path d="M279.14 288l14.22-92.66h-88.91v-60.13c0-25.35 12.42-50.06 52.24-50.06h40.42V6.26S260.43 0 225.36 0c-73.22 0-121.08 44.38-121.08 124.72v70.62H22.89V288h81.39v224h100.17V288z"/></svg>
                                </a>
                                <a href="https://www.linkedin.com/sharing/share-offsite/?url=${urlStr}" target="_blank" rel="noopener" title="Chia sẻ qua LinkedIn">
                                    <svg width="16" height="16" viewBox="0 0 448 512"><path d="M100.28 448H7.4V148.9h92.88zM53.79 108.1C24.09 108.1 0 83.5 0 53.8a53.79 53.79 0 0 1 107.58 0c0 29.7-24.1 54.3-53.79 54.3zM447.9 448h-92.68V302.4c0-34.7-.7-79.2-48.29-79.2-48.29 0-55.69 37.7-55.69 76.7V448h-92.78V148.9h89.08v40.8h1.3c12.4-23.5 42.69-48.3 87.88-48.3 94 0 111.28 61.9 111.28 142.3V448z"/></svg>
                                </a>
                                <a href="https://twitter.com/intent/tweet?url=${urlStr}&text=${encodedTitle}" target="_blank" rel="noopener" title="Chia sẻ qua Twitter">
                                    <svg width="16" height="16" viewBox="0 0 512 512"><path d="M389.2 48h70.6L305.6 224.2 487 464H345L233.7 318.6 106.5 464H35.8L200.7 275.5 26.8 48H172.4L272.9 180.9 389.2 48zM364.4 421.8h39.1L151.1 88h-42L364.4 421.8z"/></svg>
                                </a>
                                <button type="button" onclick="window.copyArticleLink && window.copyArticleLink()" title="Sao chép liên kết">
                                    <svg width="16" height="16" viewBox="0 0 640 512"><path d="M579.8 267.7c56.5-56.5 56.5-148 0-204.5c-50-50-128.8-56.5-186.3-15.4l-1.6 1.1c-14.4 10.3-17.7 30.3-7.4 44.6s30.3 17.7 44.6 7.4l1.6-1.1c32.1-22.9 76-19.3 103.8 8.6c31.5 31.5 31.5 82.5 0 114l-114 114c-31.5 31.5-82.5 31.5-114 0c-27.9-27.9-31.5-71.8-8.6-103.8l1.1-1.6c10.3-14.4 6.9-34.4-7.4-44.6s-34.4-6.9-44.6 7.4l-1.1 1.6C206.5 251.2 213 330 263 380c56.5 56.5 148 56.5 204.5 0L579.8 267.7zM60.2 244.3c-56.5 56.5-56.5 148 0 204.5c50 50 128.8 56.5 186.3 15.4l1.6-1.1c14.4-10.3 17.7-30.3 7.4-44.6s-30.3-17.7-44.6-7.4l-1.6 1.1c-32.1 22.9-76 19.3-103.8-8.6C74 372 74 321 105.5 289.5l114-114c31.5-31.5 82.5-31.5 114 0c27.9 27.9 31.5 71.8 8.6 103.9l-1.1 1.6c-10.3 14.4-6.9 34.4 7.4 44.6s34.4 6.9 44.6-7.4l1.1-1.6C433.5 260.8 427 182 377 132c-56.5-56.5-148-56.5-204.5 0L60.2 244.3z"/></svg>
                                </button>
                            </div>
                        </div>
                    </div>
                    <img src="${escapeAttr(imageUrl)}" alt="${escapeAttr(coverAlt)}" class="article-cover">
                    <div id="article-toc-mobile" class="article-toc-mobile" hidden></div>
                    <div class="ql-snow">
                        <div class="ql-editor" style="padding: 0;">
                            ${n.content || ''}
                        </div>
                    </div>
                    ${tagsHtml}
                    <div class="article-feedback-container">
                        <div class="feedback-question">Bạn có hài lòng với bài viết này không ?</div>
                        <button type="button" class="feedback-btn" data-feedback="yes" onclick="window.submitFeedback && window.submitFeedback(true, this)"><i class="ti ti-mood-heart"></i> Hài lòng <span class="feedback-count" id="feedback-yes-count">${helpfulYes}</span></button>
                        <button type="button" class="feedback-btn" data-feedback="no" onclick="window.submitFeedback && window.submitFeedback(false, this)"><i class="ti ti-mood-sad"></i> Không hài lòng <span class="feedback-count" id="feedback-no-count">${helpfulNo}</span></button>
                    </div>
                    <div id="article-prev-next" class="article-prev-next" hidden></div>
                    <a href="/blog/" class="article-back-btn">&larr; QUAY TRỞ LẠI "Blog"</a>
                </article>
            </div>`;

        html = html.replace(
            /<div class="article-main-content" id="article-main">[\s\S]*?<\/div>\s*(?=<aside class="article-sidebar">)/i,
            () => `${ssrMainHtml.trim()}\n            `
        );

        res.set('Cache-Control', 'public, max-age=60, s-maxage=300');
        return res.status(200).send(html);
    } catch (error) {
        console.error('Lỗi SSR bài viết:', error);
        res.set('Cache-Control', 'public, max-age=60, s-maxage=300');
        return res.status(200).send(templateHtml);
    }
});

/**
 * Cloud Function cung cấp Dynamic XML Sitemap cho toàn bộ bài viết Blog đã xuất bản
 */
exports.sitemapArticles = onRequest({ region: 'asia-southeast1' }, async (req, res) => {
    const escapeXml = (str) => String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

    const extractMs = (val) => {
        if (!val) return 0;
        try {
            if (typeof val.toDate === 'function') return val.toDate().getTime() || 0;
            if (typeof val.seconds === 'number') return val.seconds * 1000;
            if (typeof val._seconds === 'number') return val._seconds * 1000;
            const ms = new Date(val).getTime();
            return isNaN(ms) ? 0 : ms;
        } catch (_) {
            return 0;
        }
    };

    try {
        const snap = await db.collection('news').where('status', '==', 'published').get();
        const publishedDocs = snap.docs
            .map(docSnap => ({ id: docSnap.id, data: docSnap.data() }))
            .filter(item => !item.data.seoNoIndex)
            .sort((a, b) => {
                const ta = extractMs(a.data.updatedAt) || extractMs(a.data.createdAt);
                const tb = extractMs(b.data.updatedAt) || extractMs(b.data.createdAt);
                return tb - ta;
            });

        let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
        xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n';

        publishedDocs.forEach(({ id, data }) => {
            const slug = (data.slug && String(data.slug).trim()) ? String(data.slug).trim() : id;
            const customCanonical = (data.seoCanonical && String(data.seoCanonical).trim()) || '';
            const locUrl = (customCanonical.startsWith('https://tiemnhagom.vn/'))
                ? customCanonical
                : `https://tiemnhagom.vn/blog/${encodeURIComponent(slug)}`;

            const modMs = extractMs(data.updatedAt) || extractMs(data.createdAt);
            const dateStr = modMs > 0 ? new Date(modMs).toISOString().split('T')[0] : new Date().toISOString().split('T')[0];

            xml += '  <url>\n';
            xml += `    <loc>${escapeXml(locUrl)}</loc>\n`;
            xml += `    <lastmod>${dateStr}</lastmod>\n`;
            xml += '    <changefreq>weekly</changefreq>\n';
            xml += '    <priority>0.85</priority>\n';

            const img = data.imageUrl ? String(data.imageUrl).trim() : '';
            if (img.startsWith('https://')) {
                const imgTitle = (data.coverAlt && String(data.coverAlt).trim()) || data.title || 'Tiệm Nhà Gốm';
                xml += '    <image:image>\n';
                xml += `      <image:loc>${escapeXml(img)}</image:loc>\n`;
                xml += `      <image:title>${escapeXml(imgTitle)}</image:title>\n`;
                xml += '    </image:image>\n';
            }
            xml += '  </url>\n';
        });

        xml += '</urlset>';

        res.set('Content-Type', 'application/xml; charset=utf-8');
        res.set('Cache-Control', 'public, max-age=1800, s-maxage=7200');
        return res.status(200).send(xml);
    } catch (e) {
        console.error('Lỗi xuất sitemap articles:', e);
        return res.status(500).send('Lỗi máy chủ');
    }
});

// --- VNPAY INTEGRATION ---

const VNP_TMN_CODE = '0AS8YQYG';
const VNP_HASH_SECRET = 'UQPWQRISTNFVFCTYTPLBUSYIAOXRESOL';
const VNP_URL = 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
const VNP_RETURN_URL = process.env.VNP_RETURN_URL || 'https://tiemnhagom.vn/cart/thank-you.html';

function sortObject(obj) {
    let sorted = {};
    let str = [];
    let key;
    for (key in obj){
        if (obj.hasOwnProperty(key)) {
            str.push(encodeURIComponent(key));
        }
    }
    str.sort();
    for (key = 0; key < str.length; key++) {
        sorted[str[key]] = encodeURIComponent(obj[str[key]]).replace(/%20/g, "+");
    }
    return sorted;
}

exports.createVNPayUrl = onCall({ cors: true, region: 'asia-southeast1' }, async (request) => {
    const data = request.data;
    const { orderId, amount, orderInfo } = data || {};

    if (!orderId || !amount) {
        throw new HttpsError("invalid-argument", "Thiếu mã đơn hàng hoặc số tiền.");
    }

    try {
        let ipAddr = request.rawRequest ? request.rawRequest.headers['x-forwarded-for'] : '127.0.0.1';
        if (ipAddr && ipAddr.includes(',')) {
            ipAddr = ipAddr.split(',')[0]; // Lấy IP đầu tiên nếu có nhiều IP
        }

        const date = new Date();
        // Format date to YYYYMMDDHHmmss in Vietnam timezone
        const vnTime = new Date(date.getTime() + (7 * 60 * 60 * 1000));
        const pad = (n) => String(n).padStart(2, '0');
        const createDate = `${vnTime.getUTCFullYear()}${pad(vnTime.getUTCMonth() + 1)}${pad(vnTime.getUTCDate())}${pad(vnTime.getUTCHours())}${pad(vnTime.getUTCMinutes())}${pad(vnTime.getUTCSeconds())}`;
        
        // Hết hạn sau 15 phút
        const expireTime = new Date(vnTime.getTime() + (15 * 60 * 1000));
        const vnp_ExpireDate = `${expireTime.getUTCFullYear()}${pad(expireTime.getUTCMonth() + 1)}${pad(expireTime.getUTCDate())}${pad(expireTime.getUTCHours())}${pad(expireTime.getUTCMinutes())}${pad(expireTime.getUTCSeconds())}`;

        let vnp_Params = {};
        vnp_Params['vnp_Version'] = '2.1.0';
        vnp_Params['vnp_Command'] = 'pay';
        vnp_Params['vnp_TmnCode'] = VNP_TMN_CODE;
        // Số tiền VNPay yêu cầu nhân 100
        vnp_Params['vnp_Amount'] = Math.round(amount * 100); 
        vnp_Params['vnp_CreateDate'] = createDate;
        vnp_Params['vnp_CurrCode'] = 'VND';
        vnp_Params['vnp_IpAddr'] = ipAddr;
        vnp_Params['vnp_Locale'] = 'vn';
        vnp_Params['vnp_OrderInfo'] = orderInfo || `Thanh toan don hang ${orderId}`;
        vnp_Params['vnp_OrderType'] = 'other';
        vnp_Params['vnp_ReturnUrl'] = VNP_RETURN_URL;
        
        // Thêm timestamp để tránh lỗi trùng vnp_TxnRef khi thanh toán lại nhiều lần
        vnp_Params['vnp_TxnRef'] = `${orderId}_${Date.now()}`;
        vnp_Params['vnp_ExpireDate'] = vnp_ExpireDate;

        vnp_Params = sortObject(vnp_Params);

        const signData = querystring.stringify(vnp_Params, '&', '=', { encodeURIComponent: (str) => str });
        const hmac = crypto.createHmac("sha512", VNP_HASH_SECRET);
        const signed = hmac.update(Buffer.from(signData, 'utf-8')).digest("hex"); 
        vnp_Params['vnp_SecureHash'] = signed;

        const vnpUrl = VNP_URL + '?' + querystring.stringify(vnp_Params, '&', '=', { encodeURIComponent: (str) => str });

        return { success: true, url: vnpUrl };
    } catch (error) {
        console.error("Lỗi tạo URL VNPay:", error);
        throw new HttpsError("internal", error.message);
    }
});

exports.vnpayIpn = onRequest({ region: 'asia-southeast1' }, async (req, res) => {
    try {
        let vnp_Params = req.query;
        const secureHash = vnp_Params['vnp_SecureHash'];
        
        let txnRef = vnp_Params['vnp_TxnRef'];
        let orderId = txnRef.split('_')[0]; // Tách lấy mã đơn hàng gốc
        let rspCode = vnp_Params['vnp_ResponseCode'];

        delete vnp_Params['vnp_SecureHash'];
        delete vnp_Params['vnp_SecureHashType'];

        vnp_Params = sortObject(vnp_Params);
        
        const signData = querystring.stringify(vnp_Params, '&', '=', { encodeURIComponent: (str) => str });
        const hmac = crypto.createHmac("sha512", VNP_HASH_SECRET);
        const signed = hmac.update(Buffer.from(signData, 'utf-8')).digest("hex");     
        
        if (secureHash === signed) {
            // Lấy đơn hàng từ Firestore
            const orderRef = db.collection('orders').doc(orderId);
            const orderSnap = await orderRef.get();
            
            if (!orderSnap.exists) {
                return res.status(200).json({RspCode: '01', Message: 'Order not found'});
            }
            
            const orderData = orderSnap.data();
            
            // Kiểm tra số tiền (VNPay gửi số tiền * 100)
            const checkAmount = Math.round(orderData.totalAmount * 100);
            if (checkAmount !== parseInt(vnp_Params['vnp_Amount'])) {
                return res.status(200).json({RspCode: '04', Message: 'Invalid amount'});
            }
            
            // Kiểm tra trạng thái đơn hàng (chỉ xử lý nếu đang chờ thanh toán)
            if (orderData.status !== 'Chờ thanh toán') {
                return res.status(200).json({RspCode: '02', Message: 'Order already confirmed'});
            }

            if (rspCode === '00') {
                // Thanh toán thành công
                await orderRef.update({ 
                    status: 'Đã thanh toán', 
                    paymentInfo: vnp_Params 
                });
                return res.status(200).json({RspCode: '00', Message: 'Confirm Success'});
            } else {
                // Thanh toán thất bại hoặc hủy -> Hủy đơn và cộng lại tồn kho
                await db.runTransaction(async (transaction) => {
                    // 1. Đọc dữ liệu đơn hàng và sản phẩm trước (ALL READS FIRST)
                    const latestOrderSnap = await transaction.get(orderRef);
                    if (!latestOrderSnap.exists || latestOrderSnap.data().status !== 'Chờ thanh toán') {
                        return; // Đã xử lý
                    }

                    const productSnapshots = [];
                    if (orderData.items && Array.isArray(orderData.items)) {
                        for (const item of orderData.items) {
                            if (!item.id) continue;
                            const productRef = db.collection('products').doc(item.id);
                            const pSnap = await transaction.get(productRef);
                            if (pSnap.exists) {
                                productSnapshots.push({ item, productRef, pSnap, isChild: false });
                            }
                        }
                    }

                    // Lượt 2: Tìm các sản phẩm con của combo để hoàn lại tồn kho và giảm số đã bán
                    const initialVnPayLen = productSnapshots.length;
                    for (let i = 0; i < initialVnPayLen; i++) {
                        const { item, pSnap } = productSnapshots[i];
                        const pData = pSnap.data() || {};
                        if (pData.isCombo && Array.isArray(pData.comboVariants)) {
                            const cName = item.comboVariant || item.combo || (typeof item.variant === 'string' ? item.variant : (item.variant && item.variant.name));
                            const cv = pData.comboVariants.find(v => v.name === cName) || (pData.comboVariants.length === 1 ? pData.comboVariants[0] : null);
                            if (cv && Array.isArray(cv.items)) {
                                const parentQty = Number(item.quantity) || 1;
                                for (const child of cv.items) {
                                    if (!child.id) continue;
                                    const childRef = db.collection('products').doc(child.id);
                                    const childSnap = await transaction.get(childRef);
                                    if (childSnap.exists) {
                                        const childQty = parentQty * Math.max(1, parseInt(child.quantity, 10) || 1);
                                        productSnapshots.push({
                                            item: {
                                                id: child.id,
                                                quantity: childQty,
                                                color: child.selectedColor || null,
                                                pattern: child.selectedPattern || null
                                            },
                                            productRef: childRef,
                                            pSnap: childSnap,
                                            isChild: true
                                        });
                                    }
                                }
                            }
                        }
                    }

                    // 2. Thực hiện tất cả các thao tác ghi (ALL WRITES AFTER READS)
                    // Cập nhật trạng thái
                    transaction.update(orderRef, { status: 'Đã hủy', cancelReason: 'Thanh toán VNPay thất bại/hủy' });

                    // Trả lại tồn kho
                    for (const { item, productRef, pSnap } of productSnapshots) {
                        const pData = pSnap.data();
                        let updateData = {
                            sold: admin.firestore.FieldValue.increment(-item.quantity)
                        };

                        if (!pData.isCombo) {
                            updateData.stock = admin.firestore.FieldValue.increment(item.quantity);
                        }

                        if (item.color && Array.isArray(pData.colorVariants)) {
                            const updatedColorVariants = pData.colorVariants.map(v => {
                                if (v.name === item.color) return { ...v, stock: (v.stock || 0) + item.quantity, sold: Math.max(0, (Number(v.sold) || 0) - item.quantity) };
                                return v;
                            });
                            updateData.colorVariants = updatedColorVariants;
                        }
                        if (item.pattern && Array.isArray(pData.patternVariants)) {
                            const updatedPatternVariants = pData.patternVariants.map(v => {
                                if (v.name === item.pattern) return { ...v, stock: (v.stock || 0) + item.quantity, sold: Math.max(0, (Number(v.sold) || 0) - item.quantity) };
                                return v;
                            });
                            updateData.patternVariants = updatedPatternVariants;
                        }

                        if (pData.isCombo && Array.isArray(pData.comboVariants) && pData.comboVariants.length > 0) {
                            const cName = item.comboVariant || item.combo || (typeof item.variant === 'string' ? item.variant : (item.variant && item.variant.name));
                            updateData.comboVariants = pData.comboVariants.map(v => {
                                if (v.name === cName || (pData.comboVariants.length === 1)) {
                                    return { ...v, sold: Math.max(0, (Number(v.sold) || 0) - item.quantity) };
                                }
                                return v;
                            });
                        }
                        
                        transaction.update(productRef, updateData);
                    }
                });
                
                return res.status(200).json({RspCode: '00', Message: 'Confirm Success'});
            }
        } else {
            return res.status(200).json({RspCode: '97', Message: 'Checksum failed'});
        }
    } catch (error) {
        console.error("Lỗi IPN VNPay:", error);
        res.status(200).json({RspCode: '99', Message: 'Unknown error'});
    }
});

// --- CANCEL ORDER SECURE ---
exports.cancelOrderSecure = onCall({ cors: true, region: 'asia-southeast1' }, async (request) => {
    const data = request.data;
    const { orderId } = data || {};
    const uid = request.auth ? request.auth.uid : null;

    if (!orderId || !uid) {
        throw new HttpsError("invalid-argument", "Thiếu mã đơn hàng hoặc chưa đăng nhập.");
    }

    try {
        const result = await db.runTransaction(async (transaction) => {
            // 1. GIAI ĐOẠN ĐỌC (ALL READS FIRST)
            const orderRef = db.collection('orders').doc(orderId);
            const orderSnap = await transaction.get(orderRef);
            
            if (!orderSnap.exists) {
                throw new HttpsError("not-found", "Không tìm thấy đơn hàng.");
            }
            
            const orderData = orderSnap.data();
            
            // Chỉ người tạo đơn hoặc admin mới được hủy
            const userRef = db.collection('users').doc(uid);
            const userSnap = await transaction.get(userRef);
            const isAdmin = userSnap.exists && userSnap.data().role === 'admin';
            
            if (orderData.userId !== uid && !isAdmin) {
                throw new HttpsError("permission-denied", "Không có quyền hủy đơn hàng này.");
            }

            if (orderData.status === 'Đã hủy') {
                throw new HttpsError("failed-precondition", "Đơn hàng đã được hủy trước đó.");
            }

            if (orderData.status === 'Đã hoàn thành') {
                throw new HttpsError("failed-precondition", "Không thể hủy đơn hàng đã hoàn thành.");
            }

            // Đọc tồn kho tất cả sản phẩm liên quan (bao gồm cả sản phẩm con của combo)
            const productSnapshots = [];
            if (orderData.items && Array.isArray(orderData.items)) {
                for (const item of orderData.items) {
                    if (!item.id) continue;
                    const productRef = db.collection('products').doc(item.id);
                    const pSnap = await transaction.get(productRef);
                    if (pSnap.exists) {
                        productSnapshots.push({ item, productRef, pSnap, isChild: false });
                    }
                }
            }

            // Lượt 2: Tìm các sản phẩm con của combo để hoàn lại tồn kho và giảm số đã bán
            const initialCancelLen = productSnapshots.length;
            for (let i = 0; i < initialCancelLen; i++) {
                const { item, pSnap } = productSnapshots[i];
                const pData = pSnap.data() || {};
                if (pData.isCombo && Array.isArray(pData.comboVariants)) {
                    const cName = item.comboVariant || item.combo || (typeof item.variant === 'string' ? item.variant : (item.variant && item.variant.name));
                    const cv = pData.comboVariants.find(v => v.name === cName) || (pData.comboVariants.length === 1 ? pData.comboVariants[0] : null);
                    if (cv && Array.isArray(cv.items)) {
                        const parentQty = Number(item.quantity) || 1;
                        for (const child of cv.items) {
                            if (!child.id) continue;
                            const childRef = db.collection('products').doc(child.id);
                            const childSnap = await transaction.get(childRef);
                            if (childSnap.exists) {
                                const childQty = parentQty * Math.max(1, parseInt(child.quantity, 10) || 1);
                                productSnapshots.push({
                                    item: {
                                        id: child.id,
                                        quantity: childQty,
                                        color: child.selectedColor || null,
                                        pattern: child.selectedPattern || null
                                    },
                                    productRef: childRef,
                                    pSnap: childSnap,
                                    isChild: true
                                });
                            }
                        }
                    }
                }
            }

            // 2. GIAI ĐOẠN GHI (ALL WRITES AFTER READS)
            // Đổi trạng thái đơn hàng
            transaction.update(orderRef, { 
                status: 'Đã hủy', 
                canceledBy: uid, 
                canceledAt: new Date().toISOString() 
            });

            // Cộng lại tồn kho
            for (const { item, productRef, pSnap } of productSnapshots) {
                const pData = pSnap.data();
                const itemQty = Number(item.quantity) || 1;
                let updateData = {
                    sold: admin.firestore.FieldValue.increment(-itemQty)
                };

                if (!pData.isCombo) {
                    updateData.stock = admin.firestore.FieldValue.increment(itemQty);
                }

                if (item.color && Array.isArray(pData.colorVariants)) {
                    const updatedColorVariants = pData.colorVariants.map(v => {
                        if (v.name === item.color) return { ...v, stock: (Number(v.stock) || 0) + itemQty, sold: Math.max(0, (Number(v.sold) || 0) - itemQty) };
                        return v;
                    });
                    updateData.colorVariants = updatedColorVariants;
                }
                if (item.pattern && Array.isArray(pData.patternVariants)) {
                    const updatedPatternVariants = pData.patternVariants.map(v => {
                        if (v.name === item.pattern) return { ...v, stock: (Number(v.stock) || 0) + itemQty, sold: Math.max(0, (Number(v.sold) || 0) - itemQty) };
                        return v;
                    });
                    updateData.patternVariants = updatedPatternVariants;
                }

                if (pData.isCombo && Array.isArray(pData.comboVariants) && pData.comboVariants.length > 0) {
                    const cName = item.comboVariant || item.combo || (typeof item.variant === 'string' ? item.variant : (item.variant && item.variant.name));
                    updateData.comboVariants = pData.comboVariants.map(v => {
                        if (v.name === cName || (pData.comboVariants.length === 1)) {
                            return { ...v, sold: Math.max(0, (Number(v.sold) || 0) - itemQty) };
                        }
                        return v;
                    });
                }
                
                transaction.update(productRef, updateData);
            }
            
            return { success: true, message: "Hủy đơn hàng thành công và đã hoàn lại tồn kho." };
        });
        
        return result;
    } catch (error) {
        console.error("Lỗi cancelOrderSecure:", error);
        if (error instanceof HttpsError) {
            throw error;
        }
        throw new HttpsError("internal", error.message);
    }
});


// =========================================================================
// HỆ THỐNG BACKGROUND PUSH NOTIFICATIONS (EXPO PUSH API - APNS / FCM)
// Gửi thông báo đến thiết bị kể cả khi ứng dụng đã tắt hẳn (Kill app)
// =========================================================================

/**
 * Gửi thông báo đẩy qua Expo Push Notification API
 */
async function sendExpoPushNotification(token, title, body, dataPayload = {}) {
    if (!token || typeof token !== 'string') return null;
    const cleanToken = token.trim();
    if (!cleanToken.startsWith('ExponentPushToken[') && !cleanToken.startsWith('ExpoPushToken[')) {
        functions.logger.warn(`Push token không hợp lệ (không phải Expo token): ${cleanToken}`);
        return null;
    }

    try {
        const payload = {
            to: cleanToken,
            sound: 'default',
            title,
            body,
            data: dataPayload,
            priority: 'high',
            channelId: 'default',
            badge: 1,
            ttl: 604800, // Giữ thông báo tối đa 7 ngày trên APNs (iOS) & FCM (Android) khi máy tắt nguồn/mất mạng
        };

        const response = await axios.post('https://exp.host/--/api/v2/push/send', payload, {
            headers: {
                'Accept': 'application/json',
                'Accept-Encoding': 'gzip, deflate',
                'Content-Type': 'application/json',
            },
            timeout: 8000,
        });

        functions.logger.info(`Đã gửi Push Notification thành công tới ${cleanToken}:`, response.data);
        return response.data;
    } catch (err) {
        functions.logger.error(`Lỗi gửi Expo Push Notification tới ${cleanToken}:`, err.message);
        return null;
    }
}

/**
 * Tìm token thông báo của khách hàng từ userId hoặc số điện thoại
 * (Hỗ trợ tài khoản gộp mergedTo, cả trường phone & phoneNumber, và bỏ qua ghost account không có token)
 */
async function findUserPushToken(userId, phone) {
    const extractTokenFromDoc = async (docSnap) => {
        if (!docSnap || !docSnap.exists) return null;
        const uData = docSnap.data() || {};
        if (typeof uData.expoPushToken === 'string' && uData.expoPushToken.trim()) {
            return uData.expoPushToken.trim();
        }
        if (uData.mergedTo && uData.mergedTo !== docSnap.id) {
            try {
                const parentSnap = await db.collection('users').doc(uData.mergedTo).get();
                if (parentSnap.exists) {
                    const parentToken = parentSnap.data()?.expoPushToken;
                    if (typeof parentToken === 'string' && parentToken.trim()) {
                        return parentToken.trim();
                    }
                }
            } catch {}
        }
        return null;
    };

    if (userId && userId !== 'guest') {
        try {
            const uSnap = await db.collection('users').doc(userId).get();
            const token = await extractTokenFromDoc(uSnap);
            if (token) return token;

            // Nếu userId là tài khoản chính nhưng token lại nằm ở tài khoản phụ trỏ mergedTo về nó
            const mergedChildren = await db.collection('users').where('mergedTo', '==', userId).limit(5).get();
            for (const childSnap of mergedChildren.docs) {
                const childToken = childSnap.data()?.expoPushToken;
                if (typeof childToken === 'string' && childToken.trim()) {
                    return childToken.trim();
                }
            }
        } catch (e) {
            functions.logger.warn(`Lỗi tìm token theo userId ${userId}:`, e.message);
        }
    }

    if (phone) {
        try {
            const cleanPhone = String(phone).replace(/\D/g, '');
            const phoneVariants = Array.from(new Set([
                String(phone).trim(),
                cleanPhone,
                cleanPhone.startsWith('84') ? '0' + cleanPhone.slice(2) : cleanPhone,
                cleanPhone.startsWith('0') ? '84' + cleanPhone.slice(1) : '+84' + cleanPhone,
                cleanPhone.startsWith('0') ? '+84' + cleanPhone.slice(1) : cleanPhone,
            ].filter(Boolean)));

            for (const field of ['phone', 'phoneNumber']) {
                for (const p of phoneVariants) {
                    const querySnap = await db.collection('users').where(field, '==', p).limit(5).get();
                    for (const docSnap of querySnap.docs) {
                        const token = await extractTokenFromDoc(docSnap);
                        if (token) return token;
                    }
                }
            }
        } catch (e) {
            functions.logger.warn(`Lỗi tìm token theo phone ${phone}:`, e.message);
        }
    }

    return null;
}

/**
 * 1. Tự động gửi Push Notification khi Đơn hàng thay đổi trạng thái
 * (Admin duyệt, Shipper đang giao, Đã giao thành công, Đã hủy, v.v.)
 */
exports.onOrderStatusPushNotification = functions.region('asia-southeast1').firestore
    .document('orders/{orderId}')
    .onUpdate(async (change, context) => {
        const orderId = context.params.orderId;
        const beforeData = change.before.data();
        const afterData = change.after.data();

        const oldStatus = (beforeData.status || '').trim();
        const newStatus = (afterData.status || '').trim();

        // Chỉ gửi khi trạng thái thực sự thay đổi
        if (oldStatus.toLowerCase() === newStatus.toLowerCase()) {
            return null;
        }

        const token = await findUserPushToken(
            afterData.userId || afterData.customerId,
            afterData.shippingAddress?.phone
        );

        if (!token) {
            functions.logger.info(`Đơn hàng #${orderId}: Không tìm thấy expoPushToken của khách để gửi push.`);
            return null;
        }

        const statusLower = newStatus.toLowerCase();
        let title = 'Cập nhật trạng thái đơn hàng 📦';
        let body = `Đơn hàng #${orderId} của bạn vừa chuyển sang trạng thái: "${newStatus}".`;

        if (statusLower.includes('đang giao') || statusLower.includes('vận chuyển') || statusLower.includes('shipping')) {
            title = 'Đơn hàng đang trên đường giao đến bạn 🚚';
            body = `Đơn hàng #${orderId} đang được vận chuyển. Bạn chú ý điện thoại để nhận đồ gốm từ shipper nhé!`;
        } else if (statusLower.includes('hoàn thành') || statusLower.includes('thành công') || statusLower.includes('completed') || statusLower.includes('đã giao')) {
            title = 'Đơn hàng đã giao thành công! 🎉';
            body = `Đơn hàng #${orderId} đã hoàn tất. Điểm Gốm tích lũy đã được cộng vào tài khoản của bạn.`;
        } else if (statusLower.includes('đã xác nhận') || statusLower.includes('confirmed')) {
            title = 'Đơn hàng đã được xác nhận ✅';
            body = `Tiệm Nhà Gốm đã xác nhận đơn #${orderId} và đang đóng gói cẩn thận cho bạn.`;
        } else if (statusLower.includes('hủy') || statusLower.includes('cancel')) {
            title = 'Đơn hàng đã bị hủy ⚠️';
            const reason = afterData.cancelReason ? ` Lý do: ${afterData.cancelReason}` : '';
            body = `Đơn hàng #${orderId} đã bị hủy.${reason} Liên hệ Tiệm nếu bạn cần hỗ trợ thêm.`;
        } else if (statusLower.includes('đã thanh toán') || statusLower.includes('paid')) {
            title = 'Thanh toán thành công 💳';
            body = `Tiệm đã nhận được thanh toán cho đơn hàng #${orderId}. Cảm ơn bạn!`;
        }

        return sendExpoPushNotification(token, title, body, {
            type: 'order',
            orderId,
            status: newStatus,
            url: `/order-detail?id=${orderId}`,
        });
    });

/**
 * 2. Tự động gửi Push Notification khi khách hàng đặt hàng thành công
 */
exports.onOrderCreatedPushNotification = functions.region('asia-southeast1').firestore
    .document('orders/{orderId}')
    .onCreate(async (snap, context) => {
        const orderId = context.params.orderId;
        const orderData = snap.data();

        // Đơn chờ thanh toán online -> chưa gửi thông báo đặt hàng thành công, đợi thanh toán xong mới gửi
        if (isAwaitingPaymentOrder(orderData)) {
            return null;
        }

        const token = await findUserPushToken(
            orderData.userId || orderData.customerId,
            orderData.shippingAddress?.phone
        );

        if (!token) return null;

        const totalFormatted = new Intl.NumberFormat('vi-VN').format(orderData.totalAmount || 0) + 'đ';
        const title = 'Đặt hàng thành công! 🎉';
        const body = `Cảm ơn bạn! Đơn hàng #${orderId} trị giá ${totalFormatted} đã được ghi nhận. Tiệm đang chuẩn bị đóng gói.`;

        return sendExpoPushNotification(token, title, body, {
            type: 'order',
            orderId,
            url: `/order-detail?id=${orderId}`,
        });
    });

/**
 * 3. Tự động gửi Push Notification ra ngoài thiết bị khi có bạn bè gửi quà tặng Điểm Gốm
 */
exports.onPointGiftCreatedPushNotification = functions.region('asia-southeast1').firestore
    .document('points_gifts/{giftCode}')
    .onCreate(async (snap, context) => {
        const giftCode = context.params.giftCode;
        const giftData = snap.data() || {};

        if (!giftData.recipientUid && !giftData.recipientPhone) return null;

        const token = await findUserPushToken(giftData.recipientUid || null, giftData.recipientPhone || null);
        if (!token) {
            functions.logger.info(
                `Quà tặng #${giftCode}: Không tìm thấy expoPushToken của người nhận (uid=${giftData.recipientUid || 'none'}, phone=${giftData.recipientPhone || 'none'}).`
            );
            return null;
        }

        const sender = giftData.senderName || 'Một người bạn';
        const points = giftData.points || 0;
        const customMsg = typeof giftData.message === 'string' ? giftData.message.trim() : '';
        const title = `🎁 ${sender} vừa tặng bạn ${points} Điểm Gốm!`;
        const body = customMsg
            ? `"${customMsg}" — Bấm để mở thiệp và nhận điểm ngay!`
            : `${sender} vừa gửi tặng bạn +${points} Điểm Gốm. Mở Tiệm Nhà Gốm để nhận ngay!`;

        return sendExpoPushNotification(token, title, body, {
            type: 'gift',
            giftCode,
            giftId: giftCode,
            url: `/gift-claim?id=${giftCode}`,
            link: `/gift-claim?id=${giftCode}`,
        });
    });

/**
 * 3b. Tự động phát Push Notification toàn hệ thống khi Admin tạo thông báo mới trong `global_notifications`
 * (Xử lý server-side để tránh lỗi CORS khi trình duyệt DashBoard gọi trực tiếp exp.host)
 */
exports.onGlobalNotificationCreatedPush = functions.region('asia-southeast1').firestore
    .document('global_notifications/{notifId}')
    .onCreate(async (snap, context) => {
        const notifId = context.params.notifId;
        const data = snap.data() || {};
        const title = (data.title || '').trim();
        const body = (data.body || '').trim();
        const imageUrl = (data.imageUrl || '').trim();

        if (!title || !body) {
            return null;
        }

        try {
            const usersSnap = await db.collection('users').where('expoPushToken', '!=', null).get();
            const tokenSet = new Set();

            usersSnap.forEach((docSnap) => {
                const rawToken = docSnap.data().expoPushToken;
                if (typeof rawToken === 'string') {
                    const cleanToken = rawToken.trim();
                    if (
                        cleanToken.startsWith('ExponentPushToken[') ||
                        cleanToken.startsWith('ExpoPushToken[')
                    ) {
                        tokenSet.add(cleanToken);
                    }
                }
            });

            const tokens = Array.from(tokenSet);
            if (tokens.length === 0) {
                await snap.ref.update({
                    pushStatus: 'no_tokens',
                    pushTargetCount: 0,
                    pushSentCount: 0,
                    pushUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
                });
                functions.logger.info(`Global notification #${notifId}: Không có thiết bị nào đăng ký expoPushToken.`);
                return null;
            }

            // Expo Push API giới hạn tối đa 100 thông báo mỗi request
            const BATCH_SIZE = 100;
            let sentCount = 0;
            let failedCount = 0;

            for (let i = 0; i < tokens.length; i += BATCH_SIZE) {
                const batchTokens = tokens.slice(i, i + BATCH_SIZE);
                const messages = batchTokens.map((token) => ({
                    to: token,
                    sound: 'default',
                    title,
                    body,
                    data: {
                        type: data.type || 'promo',
                        notifId,
                        url: 'tiemnhagom://',
                        imageUrl,
                    },
                    priority: 'high',
                    channelId: 'default',
                    badge: 1,
                    ttl: 604800, // Giữ thông báo tối đa 7 ngày trên APNs (iOS) & FCM (Android) khi máy offline
                }));

                try {
                    const response = await axios.post('https://exp.host/--/api/v2/push/send', messages, {
                        headers: {
                            'Accept': 'application/json',
                            'Accept-Encoding': 'gzip, deflate',
                            'Content-Type': 'application/json',
                        },
                        timeout: 15000,
                    });

                    const tickets = response.data?.data;
                    if (Array.isArray(tickets)) {
                        tickets.forEach((ticket) => {
                            if (ticket && ticket.status === 'ok') sentCount++;
                            else failedCount++;
                        });
                    } else {
                        sentCount += batchTokens.length;
                    }
                } catch (batchErr) {
                    failedCount += batchTokens.length;
                    functions.logger.error(
                        `Global notification #${notifId}: Lỗi gửi batch ${i / BATCH_SIZE + 1}:`,
                        batchErr.message
                    );
                }
            }

            await snap.ref.update({
                pushStatus: sentCount > 0 ? 'sent' : 'error',
                pushTargetCount: tokens.length,
                pushSentCount: sentCount,
                pushFailedCount: failedCount,
                pushUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });

            functions.logger.info(
                `Global notification #${notifId}: Hoàn tất phát Push (thành công ${sentCount}/${tokens.length}, lỗi ${failedCount}).`
            );
            return { target: tokens.length, sent: sentCount, failed: failedCount };
        } catch (err) {
            functions.logger.error(`Global notification #${notifId}: Lỗi xử lý phát Push:`, err);
            await snap.ref.update({
                pushStatus: 'error',
                pushError: err.message || 'Unknown error',
                pushUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
            return null;
        }
    });


/**
 * 3c. Tự động phát Push Notification ra ngoài màn hình điện thoại khi có bài viết Blog mới xuất bản
 * - Kích hoạt khi tạo bài mới ở trạng thái `published`, hoặc khi chuyển từ `draft` -> `published`
 * - Chống gửi trùng bằng transaction đánh dấu `pushNotifiedAt` (chỉnh sửa bài / tăng lượt xem sẽ KHÔNG gửi lại)
 * - Chạm vào thông báo sẽ mở thẳng màn hình bài viết `/article/{newsId}` trên App
 */
exports.onNewsPublishedPushNotification = functions.region('asia-southeast1').firestore
    .document('news/{newsId}')
    .onWrite(async (change, context) => {
        const newsId = context.params.newsId;

        // Bỏ qua khi xóa bài viết
        if (!change.after.exists) return null;

        const before = change.before.exists ? (change.before.data() || {}) : null;
        const after = change.after.data() || {};

        const isNowPublished = after.status === 'published';
        const wasAlreadyPublished = Boolean(before && before.status === 'published');

        // Chỉ gửi khi bài vừa được xuất bản lần đầu (tạo mới published hoặc chuyển draft -> published)
        // Bỏ qua mọi cập nhật/tăng lượt xem trên bài đã ở trạng thái published trước đó
        if (!isNowPublished || wasAlreadyPublished) return null;
        if (after.pushNotifiedAt || after.pushStatus === 'sent' || after.pushStatus === 'sending') {
            return null;
        }
        if (after.skipPushNotification === true) {
            return null;
        }

        const articleTitle = String(after.title || '').trim();
        if (!articleTitle) return null;

        // Khóa nguyên tử (atomic lock) để đảm bảo mỗi bài viết chỉ phát Push ĐÚNG 1 LẦN
        const docRef = change.after.ref;
        const acquired = await db.runTransaction(async (tx) => {
            const freshSnap = await tx.get(docRef);
            if (!freshSnap.exists) return false;
            const fresh = freshSnap.data() || {};
            if (fresh.status !== 'published') return false;
            if (fresh.pushNotifiedAt || fresh.pushStatus === 'sent' || fresh.pushStatus === 'sending') {
                return false;
            }
            tx.update(docRef, {
                pushStatus: 'sending',
                pushNotifiedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
            return true;
        });

        if (!acquired) return null;

        const rawExcerpt = String(after.excerpt || '').trim();
        const plainFromContent = String(after.content || '')
            .replace(/<[^>]*>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        const rawBody = rawExcerpt || plainFromContent || 'Khám phá câu chuyện và ưu đãi mới nhất từ Tiệm Nhà Gốm.';
        const body = rawBody.length > 160 ? `${rawBody.slice(0, 157)}...` : rawBody;
        const title = `Tiệm Nhà Gốm · ${articleTitle}`;
        const imageUrl = String(after.imageUrl || '').trim();
        const slug = String(after.slug || newsId).trim();
        const inAppRoute = `/article/${newsId}`;

        try {
            const usersSnap = await db.collection('users').where('expoPushToken', '!=', null).get();
            const tokenSet = new Set();

            usersSnap.forEach((docSnap) => {
                const u = docSnap.data() || {};
                const candidates = [];
                if (typeof u.expoPushToken === 'string') candidates.push(u.expoPushToken);
                if (Array.isArray(u.expoPushTokens)) candidates.push(...u.expoPushTokens);

                candidates.forEach((rawToken) => {
                    if (typeof rawToken !== 'string') return;
                    const cleanToken = rawToken.trim();
                    if (
                        cleanToken.startsWith('ExponentPushToken[') ||
                        cleanToken.startsWith('ExpoPushToken[')
                    ) {
                        tokenSet.add(cleanToken);
                    }
                });
            });

            const tokens = Array.from(tokenSet);
            if (tokens.length === 0) {
                await docRef.update({
                    pushStatus: 'no_tokens',
                    pushTargetCount: 0,
                    pushSentCount: 0,
                    pushFailedCount: 0,
                    pushUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
                });
                functions.logger.info(`News push #${newsId}: Không có thiết bị nào đăng ký expoPushToken.`);
                return null;
            }

            const BATCH_SIZE = 100;
            let sentCount = 0;
            let failedCount = 0;

            for (let i = 0; i < tokens.length; i += BATCH_SIZE) {
                const batchTokens = tokens.slice(i, i + BATCH_SIZE);
                const messages = batchTokens.map((token) => ({
                    to: token,
                    sound: 'default',
                    title,
                    body,
                    data: {
                        type: 'news',
                        newsId,
                        slug,
                        url: inAppRoute,
                        link: inAppRoute,
                        articleUrl: `https://tiemnhagom.vn/blog/${encodeURIComponent(slug)}`,
                        imageUrl,
                    },
                    priority: 'high',
                    channelId: 'default',
                    badge: 1,
                    ttl: 604800, // Giữ thông báo tối đa 7 ngày trên APNs (iOS) & FCM (Android) khi máy offline
                }));

                try {
                    const response = await axios.post('https://exp.host/--/api/v2/push/send', messages, {
                        headers: {
                            'Accept': 'application/json',
                            'Accept-Encoding': 'gzip, deflate',
                            'Content-Type': 'application/json',
                        },
                        timeout: 15000,
                    });

                    const tickets = response.data?.data;
                    if (Array.isArray(tickets)) {
                        tickets.forEach((ticket) => {
                            if (ticket && ticket.status === 'ok') sentCount++;
                            else failedCount++;
                        });
                    } else {
                        sentCount += batchTokens.length;
                    }
                } catch (batchErr) {
                    failedCount += batchTokens.length;
                    functions.logger.error(
                        `News push #${newsId}: Lỗi gửi batch ${i / BATCH_SIZE + 1}:`,
                        batchErr.message
                    );
                }
            }

            await docRef.update({
                pushStatus: sentCount > 0 ? 'sent' : 'error',
                pushTargetCount: tokens.length,
                pushSentCount: sentCount,
                pushFailedCount: failedCount,
                pushUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });

            functions.logger.info(
                `News push #${newsId}: Hoàn tất phát Push bài viết mới (thành công ${sentCount}/${tokens.length}, lỗi ${failedCount}).`
            );
            return { target: tokens.length, sent: sentCount, failed: failedCount };
        } catch (err) {
            functions.logger.error(`News push #${newsId}: Lỗi xử lý phát Push:`, err);
            await docRef.update({
                pushStatus: 'error',
                pushError: err.message || 'Unknown error',
                pushUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
            return null;
        }
    });


/**
 * 4. Kiểm tra và đồng bộ số lượng đã bán (sold) cho các sản phẩm con trong combo từ lịch sử đơn hàng
 * Gọi qua HTTP GET/POST:
 * - Chế độ kiểm tra (Dry-run): /syncComboSoldHistory?key=tiemnhagom_admin_sync
 * - Chế độ thực thi cập nhật: /syncComboSoldHistory?key=tiemnhagom_admin_sync&apply=true
 */
exports.syncComboSoldHistory = onRequest({ cors: true, timeoutSeconds: 300, memory: '512MiB', region: 'asia-southeast1' }, async (req, res) => {
    try {
        const adminKey = req.query.key;
        if (adminKey !== 'tiemnhagom_admin_sync') {
            return res.status(403).json({ error: 'Unauthorized: sai khoa bao mat' });
        }

        const isApply = req.query.apply === 'true';

        // 1. Tải toàn bộ products vào RAM
        const productsSnap = await db.collection('products').get();
        const productsMap = {};
        const comboProducts = [];

        productsSnap.forEach(docSnap => {
            const data = docSnap.data();
            productsMap[docSnap.id] = { id: docSnap.id, ...data };
            if (data.isCombo || data.productType === 'combo' || (Array.isArray(data.comboVariants) && data.comboVariants.length > 0)) {
                comboProducts.push({ id: docSnap.id, name: data.name, sold: data.sold || 0, comboVariants: data.comboVariants || [] });
            }
        });

        // 2. Tải toàn bộ orders hợp lệ (không bị hủy)
        const ordersSnap = await db.collection('orders').get();
        const validOrders = [];
        const comboSales = {}; // comboId -> { name, totalSold, variants: { variantName: count } }
        const childProductsSoldMap = {}; // childId -> { name, currentSold, soldFromCombos, colorVariants: {}, patternVariants: {}, combosContributing: [] }

        ordersSnap.forEach(docSnap => {
            const order = docSnap.data();
            const status = (order.status || '').trim().toLowerCase();
            if (status.includes('hủy') || status.includes('cancel')) {
                return; // Bỏ qua đơn đã hủy
            }
            validOrders.push({ id: docSnap.id, status: order.status, itemsCount: (order.items || []).length });

            if (Array.isArray(order.items)) {
                for (const item of order.items) {
                    if (item.isChild) continue; // Bỏ qua nếu là món con đã bị thêm trùng lặp
                    const pId = String(item.id || item.productId).trim();
                    const product = productsMap[pId];
                    if (!product) continue;

                    const isCombo = product.isCombo || product.productType === 'combo' || (Array.isArray(product.comboVariants) && product.comboVariants.length > 0);
                    if (!isCombo) continue;

                    const qty = Number(item.quantity) || 1;
                    if (!comboSales[pId]) {
                        comboSales[pId] = {
                            id: pId,
                            name: product.name,
                            totalSold: 0,
                            variants: {}
                        };
                    }
                    comboSales[pId].totalSold += qty;

                    // Xác định biến thể combo
                    let cName = item.comboVariant || item.combo || (typeof item.variant === 'string' ? item.variant : (item.variant && item.variant.name));
                    if (!cName && Array.isArray(product.comboVariants) && product.comboVariants.length === 1) {
                        cName = product.comboVariants[0].name;
                    }

                    if (cName) {
                        comboSales[pId].variants[cName] = (comboSales[pId].variants[cName] || 0) + qty;
                    }

                    // Tìm các món con trong biến thể
                    let cv = null;
                    if (Array.isArray(product.comboVariants)) {
                        cv = product.comboVariants.find(v => v.name === cName) || (product.comboVariants.length === 1 ? product.comboVariants[0] : null);
                    }

                    if (cv && Array.isArray(cv.items)) {
                        for (const child of cv.items) {
                            if (!child.id) continue;
                            const childId = String(child.id).trim();
                            const childProduct = productsMap[childId];
                            const childName = childProduct?.name || child.name || childId;
                            const childQtyPerCombo = Math.max(1, parseInt(child.quantity, 10) || 1);
                            const totalChildQty = qty * childQtyPerCombo;

                            if (!childProductsSoldMap[childId]) {
                                childProductsSoldMap[childId] = {
                                    id: childId,
                                    name: childName,
                                    currentSold: Number(childProduct?.sold) || 0,
                                    soldFromCombos: 0,
                                    colorVariants: {},
                                    patternVariants: {},
                                    combosContributing: []
                                };
                            }

                            childProductsSoldMap[childId].soldFromCombos += totalChildQty;
                            childProductsSoldMap[childId].combosContributing.push({
                                orderId: docSnap.id,
                                comboName: product.name,
                                variantName: cName || 'Mặc định',
                                qtySold: totalChildQty
                            });

                            if (child.selectedColor) {
                                childProductsSoldMap[childId].colorVariants[child.selectedColor] = 
                                    (childProductsSoldMap[childId].colorVariants[child.selectedColor] || 0) + totalChildQty;
                            }
                            if (child.selectedPattern) {
                                childProductsSoldMap[childId].patternVariants[child.selectedPattern] = 
                                    (childProductsSoldMap[childId].patternVariants[child.selectedPattern] || 0) + totalChildQty;
                            }
                        }
                    }
                }
            }
        });

        // 3. Nếu apply === true, tiến hành cập nhật Firestore
        const updateResults = [];
        if (isApply) {
            const batch = db.batch();
            for (const childId of Object.keys(childProductsSoldMap)) {
                const info = childProductsSoldMap[childId];
                const childProduct = productsMap[childId];
                if (!childProduct) continue;

                const pRef = db.collection('products').doc(childId);
                const updatePayload = {
                    sold: admin.firestore.FieldValue.increment(info.soldFromCombos)
                };

                if (Array.isArray(childProduct.colorVariants) && Object.keys(info.colorVariants).length > 0) {
                    updatePayload.colorVariants = childProduct.colorVariants.map(v => {
                        const addQty = info.colorVariants[v.name] || 0;
                        return addQty > 0 ? { ...v, sold: (Number(v.sold) || 0) + addQty } : v;
                    });
                }

                if (Array.isArray(childProduct.patternVariants) && Object.keys(info.patternVariants).length > 0) {
                    updatePayload.patternVariants = childProduct.patternVariants.map(v => {
                        const addQty = info.patternVariants[v.name] || 0;
                        return addQty > 0 ? { ...v, sold: (Number(v.sold) || 0) + addQty } : v;
                    });
                }

                batch.update(pRef, updatePayload);
                updateResults.push({
                    id: childId,
                    name: info.name,
                    previousSold: info.currentSold,
                    addedFromCombos: info.soldFromCombos,
                    newEstimatedSold: info.currentSold + info.soldFromCombos
                });
            }
            await batch.commit();
        }

        return res.status(200).json({
            success: true,
            mode: isApply ? 'APPLIED (Đã cập nhật Firestore thành công)' : 'DRY_RUN (Kiểm tra xem trước, chưa sửa dữ liệu)',
            stats: {
                totalOrdersScanned: ordersSnap.size,
                validNonCancelledOrders: validOrders.length,
                comboProductsCount: comboProducts.length,
                childProductsAffectedCount: Object.keys(childProductsSoldMap).length
            },
            comboProductsFound: comboProducts.map(c => ({ id: c.id, name: c.name, sold: c.sold, variantsCount: c.comboVariants.length })),
            comboSalesFromOrders: comboSales,
            childProductsToSync: childProductsSoldMap,
            updateResults: isApply ? updateResults : 'Gọi lại với tham số &apply=true để áp dụng cập nhật vào Firestore.'
        });
    } catch (error) {
        console.error('Lỗi syncComboSoldHistory:', error);
        return res.status(500).json({ success: false, error: error.message });
    }
});

// ==========================================
// TRỢ LÝ AI TƯ VẤN MUA GỐM (BẢO MẬT GEMINI API KEY PHÍA SERVER)
// ==========================================
exports.aiChat = onRequest(
    {
        region: 'asia-southeast1',
        cors: true,
        timeoutSeconds: 30,
        memory: '256MiB'
    },
    createAiChatHandler(db)
);

// ==========================================
// APIPAY (apipay.vn) — PAYMENT REQUESTS & WEBHOOK
// Create Payment Request: POST https://app.apipay.vn/v1/client/payment-requests
// Webhook URL:            https://tiemnhagom.vn/api/apipay-webhook
// ==========================================
const APIPAY_BASE_URL = (process.env.APIPAY_BASE_URL || 'https://app.apipay.vn').replace(/\/+$/, '');
const APIPAY_ACCESS_KEY = (process.env.APIPAY_ACCESS_KEY || '').trim();
const APIPAY_SECRET_KEY = (process.env.APIPAY_SECRET_KEY || '').trim();
const APIPAY_BANK_PUBLIC_ID = (process.env.APIPAY_BANK_PUBLIC_ID || '').trim();
const APIPAY_WEBHOOK_SECRET = (process.env.APIPAY_WEBHOOK_SECRET || '').trim();

function verifyApiPaySignature(rawBody, signature, secret) {
    if (!rawBody || !signature || !secret) return false;
    try {
        const expectedHex = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
        const expectedBuf = Buffer.from(expectedHex, 'hex');
        const receivedBuf = Buffer.from(String(signature).trim(), 'hex');
        if (expectedBuf.length === 0 || expectedBuf.length !== receivedBuf.length) return false;
        return crypto.timingSafeEqual(expectedBuf, receivedBuf);
    } catch {
        return false;
    }
}

exports.createApiPayCheckout = onCall(
    { cors: true, region: 'asia-southeast1', timeoutSeconds: 30, memory: '256MiB' },
    async (request) => {
        const { orderId, amount } = request.data || {};
        if (!orderId) {
            throw new HttpsError('invalid-argument', 'Thiếu mã đơn hàng (orderId).');
        }
        if (!APIPAY_ACCESS_KEY || !APIPAY_SECRET_KEY || !APIPAY_BANK_PUBLIC_ID) {
            throw new HttpsError(
                'failed-precondition',
                'Chưa cấu hình APIPAY_ACCESS_KEY, APIPAY_SECRET_KEY hoặc APIPAY_BANK_PUBLIC_ID trong functions/.env.'
            );
        }

        const orderRef = db.collection('orders').doc(String(orderId));
        const orderSnap = await orderRef.get();
        if (!orderSnap.exists) {
            throw new HttpsError('not-found', `Không tìm thấy đơn hàng ${orderId}.`);
        }

        const orderData = orderSnap.data() || {};
        const finalAmount = Math.round(Number(orderData.totalAmount || amount || 0));
        if (!finalAmount || finalAmount <= 0) {
            throw new HttpsError('invalid-argument', 'Số tiền thanh toán không hợp lệ.');
        }

        const authToken = Buffer.from(`${APIPAY_ACCESS_KEY}:${APIPAY_SECRET_KEY}`).toString('base64');

        const redirectUrl = `https://tiemnhagom.vn/cart/thank-you.html?id=${encodeURIComponent(orderId)}&apipay=return`;

        try {
            const response = await axios.post(
                `${APIPAY_BASE_URL}/v1/client/payment-requests`,
                {
                    bankPublicId: APIPAY_BANK_PUBLIC_ID,
                    amount: String(finalAmount),
                    content: String(orderId).slice(0, 140),
                    title: `Thanh toán đơn hàng ${orderId}`,
                    redirectUrl,
                },
                {
                    headers: {
                        Authorization: `Bearer ${authToken}`,
                        'Content-Type': 'application/json',
                    },
                    timeout: 15000,
                }
            );

            const raw = response.data?.data || response.data || {};
            const resData = (raw && typeof raw.message === 'object' && !Array.isArray(raw.message))
                ? raw.message
                : raw;
            const payUrl = resData.payUrl || resData.paymentUrl || resData.url || '';
            const qrUrl = resData.qrUrl || resData.qrCodeUrl || '';
            const publicId = resData.publicId || resData.id || null;

            if (!payUrl && !qrUrl) {
                console.error('[createApiPayCheckout] Unexpected response:', JSON.stringify(response.data));
                throw new Error('ApiPay không trả về payUrl hoặc qrUrl.');
            }

            await orderRef.set({
                apipayPublicId: publicId,
                apipayPayUrl: payUrl || null,
                apipayQrUrl: qrUrl || null,
                paymentGateway: 'ApiPay',
            }, { merge: true });

            return {
                success: true,
                publicId,
                payUrl,
                qrUrl,
            };
        } catch (err) {
            const apiMsg = err.response?.data?.message || err.response?.data?.error || err.message;
            console.error('[createApiPayCheckout] Error:', err.response?.data || err.message);
            throw new HttpsError('internal', `Lỗi kết nối ApiPay: ${apiMsg}`);
        }
    }
);

exports.apipayWebhook = onRequest(
    {
        region: 'asia-southeast1',
        cors: false,
        timeoutSeconds: 30,
        memory: '256MiB',
    },
    async (req, res) => {
        if (req.method !== 'POST') {
            return res.status(405).json({ received: false, message: 'Method Not Allowed' });
        }

        const signature = String(req.headers['apipay-signature'] || '').trim();
        const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}), 'utf8');

        if (APIPAY_WEBHOOK_SECRET) {
            if (!signature || !verifyApiPaySignature(rawBody, signature, APIPAY_WEBHOOK_SECRET)) {
                console.warn('[apipayWebhook] Invalid or missing ApiPay-Signature');
                return res.status(401).json({ received: false, message: 'Invalid signature' });
            }
        }

        try {
            const payload = req.body || {};
            const event = String(payload.event || '').toLowerCase();
            const isSandbox = payload.sandbox === true;
            const data = payload.data || {};

            const txId = String(data.transactionId || data.id || data.referenceCode || `apipay_${Date.now()}`);
            const txType = String(data.type || 'IN').toUpperCase();
            const transferAmount = Number(data.amount || 0);
            const content = String(data.content || data.description || '');
            const paymentRequestPublicId = String(data.paymentRequestPublicId || data.paymentRequestId || '').trim();

            const txRef = db.collection('apipay_transactions').doc(txId);
            const existingTx = await txRef.get();
            if (existingTx.exists && existingTx.data()?.processed === true) {
                return res.status(200).json({ received: true, message: 'Already processed' });
            }

            const dataStatus = String(data.status || payload.status || '').toUpperCase();
            const isCancelEvent =
                event.includes('cancel') ||
                event.includes('expire') ||
                dataStatus === 'CANCELLED' ||
                dataStatus === 'CANCELED' ||
                dataStatus === 'EXPIRED';

            if (isCancelEvent) {
                let cancelOrderId = null;
                if (paymentRequestPublicId) {
                    const qSnap = await db.collection('orders')
                        .where('apipayPublicId', '==', paymentRequestPublicId)
                        .limit(1)
                        .get();
                    if (!qSnap.empty) cancelOrderId = qSnap.docs[0].id;
                }
                if (!cancelOrderId && content) {
                    const cands = extractTngOrderCandidates(content);
                    for (const cand of cands) {
                        const snap = await db.collection('orders').doc(cand).get();
                        if (snap.exists) {
                            cancelOrderId = cand;
                            break;
                        }
                    }
                }
                if (cancelOrderId) {
                    const reason = (event.includes('expire') || dataStatus === 'EXPIRED') ? 'expired' : 'user_cancelled';
                    const cancelResult = await cancelUnpaidOrderTransaction(cancelOrderId, reason);
                    await txRef.set({
                        ...payload,
                        processed: true,
                        matched: true,
                        orderId: cancelOrderId,
                        cancelResult,
                        note: `Cancelled order from ApiPay event (${event || dataStatus})`,
                        receivedAt: admin.firestore.FieldValue.serverTimestamp(),
                    }, { merge: true });
                    console.log(`[apipayWebhook] Order ${cancelOrderId} cancelled from ApiPay (${event || dataStatus})`);
                    return res.status(200).json({ received: true, matched: true, orderId: cancelOrderId, cancelled: true });
                }
                await txRef.set({
                    ...payload,
                    processed: true,
                    matched: false,
                    note: `Cancel event (${event || dataStatus}) had no matching order`,
                    receivedAt: admin.firestore.FieldValue.serverTimestamp(),
                }, { merge: true });
                return res.status(200).json({ received: true, matched: false });
            }

            if ((event && event !== 'transaction.in') || txType !== 'IN' || transferAmount <= 0) {
                await txRef.set({
                    ...payload,
                    processed: true,
                    note: 'Ignored non-incoming or zero amount event',
                    receivedAt: admin.firestore.FieldValue.serverTimestamp(),
                }, { merge: true });
                return res.status(200).json({ received: true, message: 'Ignored event' });
            }

            // 1. Tìm đơn hàng theo nội dung chuyển khoản (mã TNG-...)
            let matchedOrderSnap = null;
            let matchedOrderId = null;

            const candidates = extractTngOrderCandidates(content);
            for (const candidate of candidates) {
                const snap = await db.collection('orders').doc(candidate).get();
                if (snap.exists) {
                    matchedOrderSnap = snap;
                    matchedOrderId = candidate;
                    break;
                }
            }

            // 2. Dự phòng: tìm theo apipayPublicId nếu ApiPay gửi kèm
            if (!matchedOrderSnap && paymentRequestPublicId) {
                const qSnap = await db.collection('orders')
                    .where('apipayPublicId', '==', paymentRequestPublicId)
                    .limit(1)
                    .get();
                if (!qSnap.empty) {
                    matchedOrderSnap = qSnap.docs[0];
                    matchedOrderId = matchedOrderSnap.id;
                }
            }

            if (!matchedOrderSnap) {
                await txRef.set({
                    ...payload,
                    candidates,
                    processed: true,
                    matched: false,
                    note: isSandbox ? 'Sandbox test webhook (no matching order)' : 'No matching order found',
                    receivedAt: admin.firestore.FieldValue.serverTimestamp(),
                }, { merge: true });
                console.log('[apipayWebhook] No matching order for content:', content);
                return res.status(200).json({ received: true, matched: false, sandbox: isSandbox });
            }

            const orderData = matchedOrderSnap.data() || {};
            const expectedAmount = Number(orderData.totalAmount || 0);
            const isFullPayment = expectedAmount <= 0 || transferAmount >= expectedAmount;
            const wasAlreadyPaid = orderData.isPaid === true || orderData.paymentStatus === 'paid';

            const orderUpdate = {
                paymentStatus: isFullPayment ? 'paid' : 'partial',
                isPaid: isFullPayment,
                paidAmount: transferAmount,
                paidAt: admin.firestore.FieldValue.serverTimestamp(),
                apipayTransactionId: txId,
                apipayReferenceCode: data.referenceCode || null,
                apipayBankCode: data.bankCode || null,
                apipayContent: content,
                paymentGateway: isSandbox ? 'ApiPay Sandbox' : 'ApiPay',
            };

            const currentStatus = String(orderData.status || '').toLowerCase();
            if (isFullPayment && (currentStatus === 'chờ thanh toán' || currentStatus === 'pending_payment' || currentStatus === 'đợi thanh toán')) {
                orderUpdate.status = 'Đang xử lý';
            }

            await matchedOrderSnap.ref.update(orderUpdate);
            await txRef.set({
                ...payload,
                processed: true,
                matched: true,
                orderId: matchedOrderId,
                expectedAmount,
                isFullPayment,
                receivedAt: admin.firestore.FieldValue.serverTimestamp(),
            }, { merge: true });

            if (isFullPayment && !wasAlreadyPaid) {
                const paidOrderMerged = { ...orderData, ...orderUpdate };
                await Promise.allSettled([
                    sendTelegramOrderAlert(matchedOrderId, paidOrderMerged, true),
                    (async () => {
                        const token = await findUserPushToken(
                            orderData.userId || orderData.customerId,
                            orderData.shippingAddress?.phone
                        );
                        if (!token) return;
                        const totalFormatted = new Intl.NumberFormat('vi-VN').format(orderData.totalAmount || transferAmount) + 'đ';
                        await sendExpoPushNotification(
                            token,
                            'Đặt hàng & thanh toán thành công! 🎉',
                            `Tiệm Nhà Gốm đã nhận ${totalFormatted} cho đơn #${matchedOrderId} và đang chuẩn bị đóng gói.`,
                            { type: 'order', orderId: matchedOrderId, url: `/order-detail?id=${matchedOrderId}` }
                        );
                    })(),
                ]);
            }

            console.log(`[apipayWebhook] Order ${matchedOrderId} updated -> ${orderUpdate.paymentStatus} (${transferAmount}đ)`);
            return res.status(200).json({
                received: true,
                matched: true,
                orderId: matchedOrderId,
                paymentStatus: orderUpdate.paymentStatus,
            });
        } catch (err) {
            console.error('[apipayWebhook] Error:', err);
            return res.status(500).json({ received: false, error: err.message });
        }
    }
);

// Kiểm tra trạng thái Payment Request thực tế trên ApiPay khi khách quay lại trang Thank You.
// Nếu khách đã bấm "Hủy thanh toán" trên cổng ApiPay (status = CANCELLED / EXPIRED / FAILED),
// tự động hủy đơn hàng và hoàn tồn kho ngay lập tức thay vì tiếp tục đếm ngược chờ.
exports.checkApiPayStatus = onRequest(
    {
        region: 'asia-southeast1',
        cors: true,
        timeoutSeconds: 20,
        memory: '256MiB',
    },
    async (req, res) => {
        if (req.method === 'OPTIONS') return res.status(204).send('');
        if (req.method !== 'POST' && req.method !== 'GET') {
            return res.status(405).json({ ok: false, message: 'Method Not Allowed' });
        }

        try {
            const orderId = String(req.body?.orderId || req.query?.orderId || '').trim();
            if (!orderId) {
                return res.status(400).json({ ok: false, message: 'Missing orderId' });
            }

            const orderRef = db.collection('orders').doc(orderId);
            const orderSnap = await orderRef.get();
            if (!orderSnap.exists) {
                return res.status(404).json({ ok: false, message: 'Order not found' });
            }

            const orderData = orderSnap.data() || {};
            if (orderData.isPaid === true || orderData.paymentStatus === 'paid') {
                return res.status(200).json({ ok: true, status: 'paid' });
            }
            const statusLower = String(orderData.status || '').toLowerCase();
            if (
                statusLower.includes('hủy') ||
                statusLower.includes('cancel') ||
                orderData.paymentStatus === 'cancelled' ||
                orderData.paymentStatus === 'expired'
            ) {
                return res.status(200).json({
                    ok: true,
                    status: orderData.paymentStatus === 'expired' ? 'expired' : 'cancelled',
                });
            }

            const publicId = String(orderData.apipayPublicId || '').trim();
            if (!publicId || !APIPAY_ACCESS_KEY || !APIPAY_SECRET_KEY) {
                return res.status(200).json({ ok: true, status: 'pending', reason: 'no_public_id' });
            }

            const authToken = Buffer.from(`${APIPAY_ACCESS_KEY}:${APIPAY_SECRET_KEY}`).toString('base64');
            const headers = { Authorization: `Bearer ${authToken}` };

            let apipayPayload = null;
            const endpoints = [
                `${APIPAY_BASE_URL}/v1/payment-requests/${encodeURIComponent(publicId)}`,
                `${APIPAY_BASE_URL}/v1/client/payment-requests/${encodeURIComponent(publicId)}`,
            ];

            for (const url of endpoints) {
                try {
                    const resp = await axios.get(url, { headers, timeout: 10000 });
                    if (resp?.data) {
                        apipayPayload = resp.data;
                        break;
                    }
                } catch (err) {
                    const code = err?.response?.status;
                    if (code === 404 || code === 410) {
                        // Payment request không còn tồn tại hoặc đã bị xóa/hủy
                        apipayPayload = { data: { status: 'CANCELLED' } };
                        break;
                    }
                }
            }

            const raw = apipayPayload?.data || apipayPayload || {};
            const detail = (raw && typeof raw.message === 'object' && !Array.isArray(raw.message))
                ? raw.message
                : raw;
            const apipayStatus = String(
                detail?.status || detail?.paymentStatus || detail?.state || ''
            ).toUpperCase().trim();

            if (['CANCELLED', 'CANCELED', 'EXPIRED', 'FAILED', 'REJECTED'].includes(apipayStatus)) {
                const cancelReason = apipayStatus === 'EXPIRED' ? 'expired' : 'user_cancelled';
                const cancelRes = await cancelUnpaidOrderTransaction(orderId, cancelReason);
                if (cancelRes?.alreadyPaid) {
                    return res.status(200).json({ ok: true, status: 'paid', apipayStatus });
                }
                console.log(`[checkApiPayStatus] Order ${orderId} auto-cancelled (ApiPay status=${apipayStatus})`);
                return res.status(200).json({
                    ok: true,
                    status: cancelReason === 'expired' ? 'expired' : 'cancelled',
                    apipayStatus,
                });
            }

            if (['PAID', 'COMPLETED', 'SUCCESS', 'SUCCEEDED'].includes(apipayStatus)) {
                return res.status(200).json({ ok: true, status: 'paid_pending_webhook', apipayStatus });
            }

            return res.status(200).json({ ok: true, status: 'pending', apipayStatus });
        } catch (err) {
            console.error('[checkApiPayStatus] Error:', err?.response?.data || err.message);
            return res.status(200).json({ ok: false, status: 'pending', error: err.message });
        }
    }
);

// ==========================================
// SEPAY WEBHOOK — TỰ ĐỘNG XÁC NHẬN CHUYỂN KHOẢN VIETQR REALTIME
// URL: https://tiemnhagom.vn/api/sepay-webhook
// ==========================================
const SEPAY_API_KEY = process.env.SEPAY_API_KEY || 'TNG_SePay_2026_9xK4mP8qW2vL7nR5';

function extractTngOrderCandidates(rawText) {
    if (!rawText || typeof rawText !== 'string') return [];
    const upper = rawText.toUpperCase();
    const candidates = new Set();

    // 1. Dạng đầy đủ có gạch ngang: TNG-27112026131105461-USXY hoặc TNG27112026131105461-USXY
    const hyphenMatches = upper.match(/TNG-?[0-9]{8,20}-[A-Z0-9]{3,8}/g) || [];
    hyphenMatches.forEach((m) => {
        candidates.add(m);
        if (m.startsWith('TNG-')) {
            candidates.add('TNG' + m.slice(4));
        } else {
            candidates.add('TNG-' + m.slice(3));
        }
    });

    // 2. Dạng ngân hàng tự bỏ dấu gạch ngang: TNG27112026131105461USXY -> tách 4 ký tự cuối
    const compactMatches = upper.match(/TNG[0-9]{10,20}[A-Z0-9]{4}/g) || [];
    compactMatches.forEach((m) => {
        candidates.add(m);
        if (!m.includes('-') && m.length > 10) {
            const body = m.slice(3, -4);
            const suffix = m.slice(-4);
            candidates.add(`TNG-${body}-${suffix}`);
            candidates.add(`TNG${body}-${suffix}`);
        }
    });

    // 3. Dạng có khoảng trắng thay gạch ngang: TNG 27112026131105461 USXY hoặc TNG27112026131105461 USXY
    const spaceMatches = upper.match(/TNG[\s-]*[0-9]{8,20}\s+[A-Z0-9]{3,8}/g) || [];
    spaceMatches.forEach((m) => {
        const normalized = m.replace(/\s+/g, '-').replace(/-+/g, '-');
        candidates.add(normalized);
        if (normalized.startsWith('TNG-')) {
            candidates.add('TNG' + normalized.slice(4));
        } else {
            candidates.add('TNG-' + normalized.slice(3));
        }
    });

    // 4. Dạng mã đơn chung TNG-xxx hoặc TNGxxx
    const genericMatches = upper.match(/TNG-?[A-Z0-9-]{5,30}/g) || [];
    genericMatches.forEach((m) => candidates.add(m.replace(/-+$/, '')));

    return Array.from(candidates);
}

exports.sepayWebhook = onRequest(
    {
        region: 'asia-southeast1',
        cors: false,
        timeoutSeconds: 30,
        memory: '256MiB'
    },
    async (req, res) => {
        if (req.method !== 'POST') {
            return res.status(405).json({ success: false, message: 'Method Not Allowed' });
        }

        // 1. Xác thực header Authorization: Apikey <KEY>
        const authHeader = String(req.headers.authorization || req.headers['x-api-key'] || '').trim();
        const providedKey = authHeader.replace(/^Apikey\s+/i, '').replace(/^Bearer\s+/i, '').trim();
        if (!providedKey || providedKey !== SEPAY_API_KEY) {
            console.warn('[sepayWebhook] Invalid API Key attempt');
            return res.status(401).json({ success: false, message: 'Unauthorized' });
        }

        try {
            const payload = req.body || {};
            const sepayId = payload.id ? String(payload.id) : `tx_${Date.now()}`;
            const transferType = String(payload.transferType || 'in').toLowerCase();
            const transferAmount = Number(payload.transferAmount || 0);
            const content = String(payload.content || payload.description || '');
            const codeField = String(payload.code || '');

            // Lưu nhật ký giao dịch SePay (chống xử lý trùng lặp khi SePay retry)
            const txRef = db.collection('sepay_transactions').doc(sepayId);
            const existingTx = await txRef.get();
            if (existingTx.exists && existingTx.data()?.processed === true) {
                return res.status(200).json({ success: true, message: 'Already processed' });
            }

            if (transferType !== 'in' || transferAmount <= 0) {
                await txRef.set({
                    ...payload,
                    processed: true,
                    note: 'Ignored non-incoming or zero amount',
                    receivedAt: admin.firestore.FieldValue.serverTimestamp(),
                }, { merge: true });
                return res.status(200).json({ success: true, message: 'Ignored outgoing transaction' });
            }

            // 2. Trích xuất mã đơn hàng TNG... từ code hoặc content
            const candidates = [
                ...extractTngOrderCandidates(codeField),
                ...extractTngOrderCandidates(content),
            ];

            let matchedOrderSnap = null;
            let matchedOrderId = null;

            for (const candidate of candidates) {
                const snap = await db.collection('orders').doc(candidate).get();
                if (snap.exists) {
                    matchedOrderSnap = snap;
                    matchedOrderId = candidate;
                    break;
                }
            }

            if (!matchedOrderSnap) {
                await txRef.set({
                    ...payload,
                    candidates,
                    processed: true,
                    matched: false,
                    note: 'No matching order found',
                    receivedAt: admin.firestore.FieldValue.serverTimestamp(),
                }, { merge: true });
                console.log('[sepayWebhook] No matching order for content:', content);
                return res.status(200).json({ success: true, matched: false, message: 'Transaction logged (no matching order)' });
            }

            const orderData = matchedOrderSnap.data() || {};
            const expectedAmount = Number(orderData.totalAmount || 0);
            const isFullPayment = expectedAmount <= 0 || transferAmount >= expectedAmount;

            const orderUpdate = {
                paymentStatus: isFullPayment ? 'paid' : 'partial',
                isPaid: isFullPayment,
                paidAmount: transferAmount,
                paidAt: admin.firestore.FieldValue.serverTimestamp(),
                sepayTransactionId: sepayId,
                sepayReferenceCode: payload.referenceCode || null,
                sepayGateway: payload.gateway || 'SePay',
                sepayContent: content,
            };

            // Nếu đơn đang ở trạng thái chờ thanh toán thì chuyển sang Đang xử lý (xác nhận đặt hàng thành công)
            const currentStatus = String(orderData.status || '').toLowerCase();
            if (isFullPayment && (currentStatus === 'chờ thanh toán' || currentStatus === 'pending_payment' || currentStatus === 'đợi thanh toán')) {
                orderUpdate.status = 'Đang xử lý';
            }

            const wasAlreadyPaid = orderData.isPaid === true || orderData.paymentStatus === 'paid';
            await matchedOrderSnap.ref.update(orderUpdate);

            await txRef.set({
                ...payload,
                processed: true,
                matched: true,
                orderId: matchedOrderId,
                expectedAmount,
                isFullPayment,
                receivedAt: admin.firestore.FieldValue.serverTimestamp(),
            }, { merge: true });

            // Chỉ sau khi thanh toán đủ lần đầu -> gửi Telegram cho Tiệm + gửi Push Notification đặt hàng thành công cho khách
            if (isFullPayment && !wasAlreadyPaid) {
                const paidOrderMerged = { ...orderData, ...orderUpdate };
                await Promise.allSettled([
                    sendTelegramOrderAlert(matchedOrderId, paidOrderMerged, true),
                    (async () => {
                        const token = await findUserPushToken(
                            orderData.userId || orderData.customerId,
                            orderData.shippingAddress?.phone
                        );
                        if (!token) return;
                        const totalFormatted = new Intl.NumberFormat('vi-VN').format(orderData.totalAmount || transferAmount) + 'đ';
                        await sendExpoPushNotification(
                            token,
                            'Đặt hàng & thanh toán thành công! 🎉',
                            `Tiệm Nhà Gốm đã nhận ${totalFormatted} cho đơn #${matchedOrderId} và đang chuẩn bị đóng gói.`,
                            { type: 'order', orderId: matchedOrderId, url: `/order-detail?id=${matchedOrderId}` }
                        );
                    })(),
                ]);
            }

            console.log(`[sepayWebhook] Order ${matchedOrderId} updated -> ${orderUpdate.paymentStatus} (${transferAmount}đ)`);
            return res.status(200).json({
                success: true,
                matched: true,
                orderId: matchedOrderId,
                paymentStatus: orderUpdate.paymentStatus,
            });
        } catch (err) {
            console.error('[sepayWebhook] Error:', err);
            return res.status(500).json({ success: false, error: err.message });
        }
    }
);

// ==========================================
// Helper kiểm tra đơn thanh toán Tiền mặt / COD (tuyệt đối KHÔNG bao giờ tự động hủy quá hạn)
function isCashOrCodPaymentMethod(order) {
    const pm = String(order?.paymentMethod || order?.actualPaymentMethod || '').trim().toLowerCase();
    const isPos = order?.source === 'pos' || order?.orderSource === 'pos' || String(order?.orderId || order?.id || '').startsWith('POS-');
    if (isPos) return true;
    if (!pm) return true;
    return (
        pm === 'cod' ||
        pm === 'cash' ||
        pm.includes('tiền mặt') ||
        pm.includes('tien mat') ||
        pm.includes('nhận hàng') ||
        pm.includes('nhan hang')
    );
}

// HỦY ĐƠN CHỜ THANH TOÁN (HẾT HẠN 10 PHÚT HOẶC KHÁCH BẤM HỦY) + HOÀN TỒN KHO
// URL: https://tiemnhagom.vn/api/cancel-unpaid-order
// ==========================================
async function cancelUnpaidOrderTransaction(orderId, cancelType = 'user_cancelled', options = {}) {
    const allowProcessing = Boolean(options.allowProcessing);
    const customReason = typeof options.customReason === 'string' && options.customReason.trim()
        ? options.customReason.trim()
        : '';

    const orderRef = db.collection('orders').doc(String(orderId).trim());
    return db.runTransaction(async (tx) => {
        const orderSnap = await tx.get(orderRef);
        if (!orderSnap.exists) {
            return { status: 404, body: { success: false, message: 'Không tìm thấy đơn hàng.' } };
        }

        const order = orderSnap.data() || {};
        const curStatus = String(order.status || '').toLowerCase();

        // TUYỆT ĐỐI KHÔNG tự động hủy quá hạn (expired) đối với đơn Tiền mặt / COD / POS
        if (cancelType === 'expired' && isCashOrCodPaymentMethod(order)) {
            return {
                status: 400,
                body: {
                    success: false,
                    skippedCod: true,
                    message: 'Đơn thanh toán tiền mặt (COD) không áp dụng tự động hủy quá hạn thanh toán.',
                },
            };
        }

        // Nếu đã hủy rồi thì trả về thành công idempotent
        if (curStatus.includes('hủy') || curStatus.includes('cancel')) {
            return { status: 200, body: { success: true, alreadyCancelled: true } };
        }

        // Tuyệt đối không cho tự hủy đơn đang giao hoặc đã hoàn thành
        if (
            curStatus.includes('giao') ||
            curStatus.includes('ship') ||
            curStatus.includes('hoàn') ||
            curStatus.includes('complete')
        ) {
            return { status: 400, body: { success: false, message: 'Đơn hàng đang giao hoặc đã hoàn tất nên không thể tự hủy.' } };
        }

        // Nếu đã thanh toán rồi thì không tự hủy (cần liên hệ Tiệm hỗ trợ hoàn tiền)
        if (order.isPaid === true || order.paymentStatus === 'paid') {
            return { status: 200, body: { success: false, alreadyPaid: true, message: 'Đơn hàng đã được thanh toán. Vui lòng liên hệ Tiệm Nhà Gốm để được hỗ trợ hủy và hoàn tiền.' } };
        }

        const isAwaitingPay =
            curStatus === 'chờ thanh toán' ||
            curStatus === 'pending_payment' ||
            curStatus === 'đợi thanh toán';
        const isProcessing =
            curStatus === 'đang xử lý' ||
            curStatus === 'processing' ||
            curStatus === 'pending' ||
            curStatus === 'yêu cầu mới';

        if (!isAwaitingPay && !(allowProcessing && isProcessing)) {
            return { status: 400, body: { success: false, message: 'Đơn hàng hiện không ở trạng thái có thể tự hủy.' } };
        }

        // Đọc sản phẩm để hoàn tồn kho an toàn (read phase trước write phase)
        const items = Array.isArray(order.items) ? order.items : [];
        const productReads = [];
        for (const item of items) {
            const pid = item.id || item.productId;
            const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
            if (!pid) continue;
            const pRef = db.collection('products').doc(String(pid));
            const pSnap = await tx.get(pRef);
            if (pSnap.exists) {
                const pData = pSnap.data() || {};
                const curSold = Number(pData.sold) || 0;
                const decSold = Math.min(curSold, qty);
                productReads.push({ pRef, qty, decSold });
            }
        }

        // Hoàn tồn kho cho từng sản phẩm (dùng Admin SDK, đảm bảo sold không bị âm)
        for (const { pRef, qty, decSold } of productReads) {
            const pUpdates = {
                stock: admin.firestore.FieldValue.increment(qty),
            };
            if (decSold > 0) {
                pUpdates.sold = admin.firestore.FieldValue.increment(-decSold);
            }
            tx.update(pRef, pUpdates);
        }

        const finalCancelReason =
            customReason ||
            (cancelType === 'expired'
                ? 'Hết thời gian thanh toán (quá hạn)'
                : isProcessing
                ? 'Khách hàng tự hủy đơn hàng'
                : 'Khách hàng hủy thanh toán');

        tx.update(orderRef, {
            status: 'Đã hủy',
            paymentStatus: cancelType === 'expired' ? 'expired' : 'cancelled',
            isPaid: false,
            cancelledAt: admin.firestore.FieldValue.serverTimestamp(),
            cancelReason: finalCancelReason,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        return { status: 200, body: { success: true, cancelled: true, paymentStatus: cancelType === 'expired' ? 'expired' : 'cancelled' } };
    });
}

exports.cancelUnpaidOrder = onRequest(
    {
        region: 'asia-southeast1',
        cors: true,
        timeoutSeconds: 30,
        memory: '256MiB'
    },
    async (req, res) => {
        if (req.method !== 'POST') {
            return res.status(405).json({ success: false, message: 'Method Not Allowed' });
        }

        try {
            const { orderId, reason, allowProcessing } = req.body || {};
            if (!orderId || typeof orderId !== 'string') {
                return res.status(400).json({ success: false, message: 'Thiếu mã đơn hàng.' });
            }

            const cancelType = reason === 'expired' ? 'expired' : 'user_cancelled';
            const customReason = reason && reason !== 'expired' && reason !== 'user_cancelled' ? String(reason) : '';
            const result = await cancelUnpaidOrderTransaction(orderId, cancelType, {
                allowProcessing: Boolean(allowProcessing),
                customReason,
            });
            return res.status(result.status).json(result.body);
        } catch (err) {
            console.error('[cancelUnpaidOrder] Error:', err);
            return res.status(500).json({ success: false, message: 'Không thể hủy đơn hàng lúc này. Vui lòng thử lại sau.' });
        }
    }
);

// ==========================================
// CRON TỰ ĐỘNG HỦY ĐƠN CHỜ THANH TOÁN QUÁ 15 PHÚT + HOÀN TỒN KHO (CHẠY MỖI 5 PHÚT)
// ==========================================
exports.autoCancelExpiredOrders = onSchedule(
    {
        schedule: 'every 5 minutes',
        region: 'asia-southeast1',
        timeZone: 'Asia/Ho_Chi_Minh',
        timeoutSeconds: 120,
        memory: '256MiB',
    },
    async () => {
        const EXPIRE_MS = 15 * 60 * 1000; // 15 phút (dư 5 phút an toàn so với đồng hồ 10 phút trên UI)
        const now = Date.now();
        const snap = await db.collection('orders')
            .where('status', '==', 'Chờ thanh toán')
            .limit(50)
            .get();

        if (snap.empty) return;

        let cancelledCount = 0;
        for (const docSnap of snap.docs) {
            const order = docSnap.data() || {};
            if (order.isPaid === true || order.paymentStatus === 'paid') continue;
            // Không bao giờ tự động hủy đơn Tiền mặt / COD / POS
            if (isCashOrCodPaymentMethod(order)) continue;

            const createdMs = order.orderDate?.toMillis
                ? order.orderDate.toMillis()
                : (order.createdAt?.toMillis
                    ? order.createdAt.toMillis()
                    : (order.orderDate?.seconds ? order.orderDate.seconds * 1000 : 0));

            if (!createdMs || (now - createdMs) < EXPIRE_MS) continue;

            try {
                const result = await cancelUnpaidOrderTransaction(docSnap.id, 'expired');
                if (result.body?.cancelled) {
                    cancelledCount += 1;
                    console.log(`[autoCancelExpiredOrders] Auto-cancelled expired order: ${docSnap.id}`);
                }
            } catch (err) {
                console.error(`[autoCancelExpiredOrders] Failed to cancel ${docSnap.id}:`, err);
            }
        }

        if (cancelledCount > 0) {
            console.log(`[autoCancelExpiredOrders] Completed: ${cancelledCount} expired order(s) cancelled & restocked.`);
        }
    }
);

/**
 * 16. Đổi quà / Đổi ưu đãi bằng Điểm Gốm & Thu thập Voucher miễn phí (Atomic Transaction — chống đổi lặp)
 * - Xác thực Firebase ID Token (bắt buộc gắn đúng tài khoản uid)
 * - Kiểm tra số dư Điểm Gốm, giới hạn lượt toàn hệ thống & giới hạn mỗi tài khoản ngay trong Firestore Transaction
 * - Sinh mã voucher cá nhân (assignedTo: uid) lưu thẳng vào Kho quà + ghi lịch sử giao dịch điểm
 */
exports.claimOrRedeemDeal = onRequest(
    { cors: true, region: 'asia-southeast1' },
    async (req, res) => {
        if (req.method !== 'POST') {
            return res.status(405).json({ success: false, code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' });
        }

        try {
            const authHeader = req.headers.authorization || req.headers.Authorization || '';
            const idToken = typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
                ? authHeader.slice(7).trim()
                : '';

            if (!idToken) {
                return res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Vui lòng đăng nhập để thực hiện thao tác này.' });
            }

            let decoded;
            try {
                decoded = await admin.auth().verifyIdToken(idToken);
            } catch {
                return res.status(401).json({ success: false, code: 'INVALID_TOKEN', message: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
            }

            let uid = decoded.uid;
            try {
                const rawUserSnap = await db.collection('users').doc(uid).get();
                if (rawUserSnap.exists) {
                    const mergedTo = rawUserSnap.data()?.mergedTo;
                    if (mergedTo && typeof mergedTo === 'string' && mergedTo !== uid) {
                        uid = mergedTo;
                    }
                }
            } catch {}

            const { couponId } = req.body || {};
            const cleanCouponId = String(couponId || '').trim();
            if (!cleanCouponId) {
                return res.status(400).json({ success: false, code: 'MISSING_COUPON_ID', message: 'Thiếu mã ưu đãi cần đổi hoặc thu thập.' });
            }

            // Đọc trước danh sách đơn hàng hợp lệ của user để tính điểm tích lũy thực tế (đồng bộ 100% với loyaltyService.ts)
            const ordersSnap = await db.collection('orders').where('userId', '==', uid).get();
            let orderSpent = 0;
            let orderRedeemedPoints = 0;
            ordersSnap.forEach((docSnap) => {
                const o = docSnap.data() || {};
                const status = String(o.status || '').toLowerCase().trim();
                const isCancelled = status.includes('hủy') || status.includes('cancel');
                if (isCancelled) return;

                if (Number(o.pointsUsed || 0) > 0) {
                    orderRedeemedPoints += Number(o.pointsUsed || 0);
                }

                const isEligible =
                    status.includes('hoàn thành') ||
                    status.includes('thành công') ||
                    status.includes('completed') ||
                    status.includes('đã giao') ||
                    status.includes('nhận') ||
                    status.includes('đang giao') ||
                    status.includes('vận chuyển') ||
                    status.includes('shipping') ||
                    status.includes('đã thanh toán') ||
                    status.includes('paid');

                if (isEligible) {
                    orderSpent += Number(o.totalAmount || 0);
                }
            });

            const couponRef = db.collection('coupons').doc(cleanCouponId);
            const userRef = db.collection('users').doc(uid);
            const claimRef = userRef.collection('reward_claims').doc(cleanCouponId);

            const result = await db.runTransaction(async (tx) => {
                const [couponSnap, userSnap, claimSnap] = await Promise.all([
                    tx.get(couponRef),
                    tx.get(userRef),
                    tx.get(claimRef),
                ]);

                if (!couponSnap.exists) {
                    return { status: 404, body: { success: false, code: 'NOT_FOUND', message: 'Ưu đãi không tồn tại hoặc đã bị gỡ.' } };
                }

                const coupon = couponSnap.data() || {};
                const claimMode = coupon.claimMode || 'public';
                if (claimMode !== 'redeem_points' && claimMode !== 'collect_free') {
                    return { status: 400, body: { success: false, code: 'NOT_CLAIMABLE', message: 'Mã này là mã công khai, bạn có thể áp dụng trực tiếp khi thanh toán.' } };
                }

                // Kiểm tra hết hạn
                if (coupon.expiryDate) {
                    const expDate = new Date(coupon.expiryDate);
                    const today = new Date();
                    today.setHours(0, 0, 0, 0);
                    if (!isNaN(expDate.getTime()) && expDate < today) {
                        return { status: 400, body: { success: false, code: 'EXPIRED', message: 'Ưu đãi này đã hết hạn.' } };
                    }
                }

                // Kiểm tra giới hạn toàn hệ thống
                const totalLimit = Number(coupon.limit || 0);
                const claimedCount = Number(coupon.claimedCount || coupon.usedCount || 0);
                if (totalLimit > 0 && claimedCount >= totalLimit) {
                    return { status: 400, body: { success: false, code: 'OUT_OF_STOCK', message: 'Ưu đãi này đã hết lượt đổi/thu thập.' } };
                }

                // Kiểm tra giới hạn mỗi tài khoản (chống đổi/thu thập lặp nhiều lần)
                const maxPerUser = Math.max(1, Number(coupon.maxPerUser || 1));
                const prevClaimData = claimSnap.exists ? (claimSnap.data() || {}) : {};
                const currentUserClaimCount = Number(prevClaimData.count || 0);
                if (currentUserClaimCount >= maxPerUser) {
                    return {
                        status: 409,
                        body: {
                            success: false,
                            code: 'ALREADY_CLAIMED',
                            message: claimMode === 'collect_free'
                                ? 'Bạn đã thu thập voucher này vào Kho quà rồi.'
                                : 'Bạn đã đạt giới hạn đổi ưu đãi này cho tài khoản.',
                        },
                    };
                }

                const nextCount = currentUserClaimCount + 1;
                const uidPrefix = uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase();
                const codeSlug = cleanCouponId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 10).toUpperCase();
                const personalCode = maxPerUser === 1
                    ? `CLM${codeSlug}${uidPrefix}`
                    : `CLM${codeSlug}${uidPrefix}${nextCount}`;

                // Tầng bảo mật thứ 2: đảm bảo mã cá nhân chưa từng được tạo
                const personalCouponRef = db.collection('coupons').doc(personalCode);
                const personalCouponSnap = await tx.get(personalCouponRef);
                if (personalCouponSnap.exists) {
                    return {
                        status: 409,
                        body: {
                            success: false,
                            code: 'ALREADY_CLAIMED',
                            message: 'Ưu đãi này đã có trong Kho quà của bạn.',
                        },
                    };
                }

                // Tính số dư Điểm Gốm hiện có của tài khoản
                const userData = userSnap.exists ? (userSnap.data() || {}) : {};
                const profileSpent = Number(userData.totalSpent || userData.spentTotal || 0);
                const effectiveSpent = Math.max(orderSpent, profileSpent);
                const earnedPoints = Math.floor(Math.max(0, effectiveSpent) / 10000);
                const rawProfilePoints = userData.points !== undefined && userData.points !== null ? Number(userData.points) : 0;
                const cleanProfilePoints = rawProfilePoints === 50 && effectiveSpent < 500000 ? 0 : rawProfilePoints;
                const basePoints = Math.max(earnedPoints, cleanProfilePoints);
                const giftBonus = Number(userData.giftPointsBonus || 0);
                const giftDeduction = Number(userData.giftPointsDeduction || 0);
                const rewardPointsSpent = Number(userData.rewardPointsSpent || 0);
                const checkInPointsEarned = Number(userData.checkInPointsEarned || 0);
                const availablePoints = Math.max(
                    0,
                    basePoints - orderRedeemedPoints + giftBonus - giftDeduction + checkInPointsEarned - rewardPointsSpent
                );

                const pointsCost = claimMode === 'redeem_points' ? Math.max(0, Number(coupon.pointsCost || 0)) : 0;
                if (pointsCost > 0 && availablePoints < pointsCost) {
                    return {
                        status: 400,
                        body: {
                            success: false,
                            code: 'INSUFFICIENT_POINTS',
                            message: `Bạn cần ${pointsCost} Điểm Gốm để đổi ưu đãi này (hiện có ${availablePoints} điểm).`,
                            availablePoints,
                            pointsCost,
                        },
                    };
                }

                const rewardKind = coupon.rewardKind === 'ceramic_gift' ? 'ceramic_gift' : 'voucher';

                // 1. Tạo mã voucher/phiếu đổi quà cá nhân gắn chặt vào tài khoản uid
                tx.set(personalCouponRef, {
                    id: personalCode,
                    code: cleanCouponId,
                    name: coupon.name || `Ưu đãi ${cleanCouponId}`,
                    title: coupon.name || `Ưu đãi ${cleanCouponId}`,
                    type: rewardKind === 'ceramic_gift' ? 'ceramic_gift' : (coupon.type || 'fixed'),
                    discountType: rewardKind === 'ceramic_gift' ? 'ceramic_gift' : (coupon.type || 'fixed'),
                    value: Number(coupon.value || 0),
                    discountValue: Number(coupon.value || 0),
                    maxDiscount: Number(coupon.maxDiscount || 0),
                    minOrder: Number(coupon.minOrder || 0),
                    minSpend: Number(coupon.minOrder || 0),
                    limit: 1,
                    usedCount: 0,
                    expiryDate: coupon.expiryDate || '',
                    category: coupon.category || 'all',
                    conditions: coupon.conditions || '',
                    description: coupon.conditions || '',
                    rewardKind,
                    rewardImageUrl: coupon.rewardImageUrl || '',
                    productId: coupon.productId || '',
                    sourceCouponId: cleanCouponId,
                    claimMode,
                    pointsCost,
                    assignedTo: uid,
                    isAutoGenerated: true,
                    createdAt: admin.firestore.FieldValue.serverTimestamp(),
                });

                // 2. Tăng tổng lượt đã đổi/thu thập trên coupon gốc
                tx.update(couponRef, {
                    claimedCount: admin.firestore.FieldValue.increment(1),
                });

                // 3. Ghi nhận bản ghi khóa chống đổi lặp theo tài khoản
                tx.set(
                    claimRef,
                    {
                        couponId: cleanCouponId,
                        count: nextCount,
                        claimMode,
                        rewardKind,
                        pointsSpent: Number(prevClaimData.pointsSpent || 0) + pointsCost,
                        codes: admin.firestore.FieldValue.arrayUnion(personalCode),
                        lastClaimedAt: admin.firestore.FieldValue.serverTimestamp(),
                    },
                    { merge: true }
                );

                // 4. Trừ Điểm Gốm (nếu là đổi điểm) & ghi lịch sử giao dịch điểm
                if (pointsCost > 0) {
                    tx.set(
                        userRef,
                        {
                            rewardPointsSpent: admin.firestore.FieldValue.increment(pointsCost),
                            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                        },
                        { merge: true }
                    );

                    const txLogRef = userRef.collection('point_transactions').doc();
                    tx.set(txLogRef, {
                        type: 'redeem',
                        points: -pointsCost,
                        title: rewardKind === 'ceramic_gift'
                            ? `Đổi quà gốm: ${coupon.name || cleanCouponId}`
                            : `Đổi ưu đãi: ${coupon.name || cleanCouponId}`,
                        couponId: cleanCouponId,
                        generatedCode: personalCode,
                        rewardKind,
                        createdAt: admin.firestore.FieldValue.serverTimestamp(),
                    });
                }

                return {
                    status: 200,
                    body: {
                        success: true,
                        code: cleanCouponId,
                        docId: personalCode,
                        claimMode,
                        rewardKind,
                        pointsSpent: pointsCost,
                        remainingPoints: Math.max(0, availablePoints - pointsCost),
                        userClaimedCount: nextCount,
                        maxPerUser,
                    },
                };
            });

            return res.status(result.status).json(result.body);
        } catch (err) {
            console.error('[claimOrRedeemDeal] Error:', err);
            return res.status(500).json({ success: false, code: 'INTERNAL_ERROR', message: err.message || 'Lỗi máy chủ khi xử lý đổi ưu đãi.' });
        }
    }
);

/**
 * Helper: Lấy chuỗi ngày YYYY-MM-DD theo múi giờ Việt Nam (UTC+7)
 */
function getVietnamDateKey(offsetDays = 0) {
    const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000 + offsetDays * 24 * 60 * 60 * 1000);
    const y = vnNow.getUTCFullYear();
    const m = String(vnNow.getUTCMonth() + 1).padStart(2, '0');
    const d = String(vnNow.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

/**
 * 17. Điểm danh chuỗi 7 ngày nhận Điểm Gốm (Atomic Transaction — múi giờ VN UTC+7, chống gian lận & bấm đúp)
 * - Ngày 1..6 liên tiếp: +10 Điểm Gốm / ngày
 * - Ngày 7 liên tiếp: +50 Điểm Gốm
 * - Bỏ lỡ 1 ngày (lastCheckInDate !== yesterdayKey): tự động reset về Ngày 1
 */
exports.dailyCheckIn = onRequest(
    { cors: true, region: 'asia-southeast1' },
    async (req, res) => {
        if (req.method !== 'POST') {
            return res.status(405).json({ success: false, code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' });
        }

        try {
            const authHeader = req.headers.authorization || req.headers.Authorization || '';
            const idToken = typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
                ? authHeader.slice(7).trim()
                : '';

            if (!idToken) {
                return res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Vui lòng đăng nhập để điểm danh nhận Điểm Gốm.' });
            }

            let decoded;
            try {
                decoded = await admin.auth().verifyIdToken(idToken);
            } catch {
                return res.status(401).json({ success: false, code: 'INVALID_TOKEN', message: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
            }

            const uid = decoded.uid;
            const todayKey = getVietnamDateKey(0);
            const yesterdayKey = getVietnamDateKey(-1);
            const authUserRef = db.collection('users').doc(uid);

            const result = await db.runTransaction(async (tx) => {
                const authUserSnap = await tx.get(authUserRef);
                const authUserData = authUserSnap.exists ? (authUserSnap.data() || {}) : {};
                const targetUid =
                    authUserData.mergedTo && authUserData.mergedTo !== uid
                        ? String(authUserData.mergedTo)
                        : uid;
                const userRef = targetUid === uid ? authUserRef : db.collection('users').doc(targetUid);
                const userSnap = targetUid === uid ? authUserSnap : await tx.get(userRef);
                const userData = userSnap.exists ? (userSnap.data() || {}) : {};
                const lastDate = String(userData.lastCheckInDate || '').trim();
                const prevStreak = Math.max(0, Number(userData.checkInStreak || 0));

                if (lastDate === todayKey) {
                    return {
                        status: 409,
                        body: {
                            success: false,
                            code: 'ALREADY_CHECKED_IN',
                            message: 'Bạn đã điểm danh hôm nay rồi. Hãy quay lại vào ngày mai để giữ chuỗi nhé!',
                            streak: prevStreak,
                            dateKey: todayKey,
                        },
                    };
                }

                // Kiểm tra tính liên tục: chỉ nối chuỗi nếu hôm qua đã điểm danh
                let newStreak = 1;
                if (lastDate === yesterdayKey) {
                    newStreak = prevStreak >= 7 ? 1 : prevStreak + 1;
                }

                const pointsEarned = newStreak === 7 ? 50 : 10;

                tx.set(
                    userRef,
                    {
                        checkInStreak: newStreak,
                        lastCheckInDate: todayKey,
                        checkInPointsEarned: admin.firestore.FieldValue.increment(pointsEarned),
                        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                    },
                    { merge: true }
                );

                const txLogRef = userRef.collection('point_transactions').doc();
                tx.set(txLogRef, {
                    type: 'checkin',
                    points: pointsEarned,
                    streakDay: newStreak,
                    dateKey: todayKey,
                    title: newStreak === 7
                        ? 'Điểm danh chuỗi 7 ngày (Thưởng mốc 7 ngày)'
                        : `Điểm danh chuỗi ngày ${newStreak}`,
                    createdAt: admin.firestore.FieldValue.serverTimestamp(),
                });

                return {
                    status: 200,
                    body: {
                        success: true,
                        streak: newStreak,
                        pointsEarned,
                        dateKey: todayKey,
                    },
                };
            });

            return res.status(result.status).json(result.body);
        } catch (err) {
            console.error('[dailyCheckIn] Error:', err);
            return res.status(500).json({ success: false, code: 'INTERNAL_ERROR', message: err.message || 'Lỗi máy chủ khi điểm danh.' });
        }
    }
);

// ============================================================================
// 17TRACK API V2.4 — REAL-TIME MULTI-CARRIER ORDER TRACKING & WEBHOOK
// ============================================================================

const TRACK17_API_BASE = 'https://api.17track.net/track/v2.4';

function map17TrackStatusToVi(status) {
    switch (String(status || '').trim()) {
        case 'Delivered': return 'Giao hàng thành công';
        case 'OutForDelivery': return 'Đơn hàng đang được giao đến bạn';
        case 'InTransit': return 'Đơn hàng đang trên đường vận chuyển';
        case 'AvailableForPickup': return 'Đơn hàng đã đến bưu cục / sẵn sàng nhận';
        case 'InfoReceived': return 'Đơn vị vận chuyển đã tiếp nhận thông tin';
        case 'DeliveryFailure': return 'Giao hàng chưa thành công';
        case 'Exception': return 'Đơn hàng có cập nhật vận chuyển đặc biệt';
        case 'Expired': return 'Đã quá thời hạn theo dõi vận đơn';
        default: return 'Đang cập nhật hành trình vận chuyển';
    }
}

function parse17TrackItem(trackData) {
    const trackInfo = trackData?.track_info || {};
    const latestStatusObj = trackInfo.latest_status || {};
    const latestEventObj = trackInfo.latest_event || {};
    const providers = trackInfo?.tracking?.providers || [];

    const events = [];
    providers.forEach((prov) => {
        const provName = prov?.provider?.name || '';
        const list = Array.isArray(prov?.events) ? prov.events : [];
        list.forEach((ev) => {
            const time = ev.time_iso || ev.time_utc || (ev.time_raw ? `${ev.time_raw.date || ''} ${ev.time_raw.time || ''}`.trim() : '');
            const desc = ev.description || ev.description_translation?.description || '';
            const loc = ev.location || [ev.address?.city, ev.address?.state, ev.address?.country].filter(Boolean).join(', ') || '';
            if (desc || time) {
                events.push({
                    time,
                    description: desc,
                    location: loc,
                    stage: ev.stage || '',
                    subStatus: ev.sub_status || '',
                    provider: provName,
                    source: '17track',
                });
            }
        });
    });

    // Sắp xếp mới nhất lên trên
    events.sort((a, b) => {
        const ta = Date.parse(a.time) || 0;
        const tb = Date.parse(b.time) || 0;
        return tb - ta;
    });

    const detectedCarrier =
        providers[0]?.provider?.name ||
        providers[0]?.provider?.alias ||
        '';
    const rawStatus = latestStatusObj.status || '';
    const latestDescription =
        latestEventObj.description ||
        (events[0]?.description) ||
        map17TrackStatusToVi(rawStatus);
    const latestTime =
        latestEventObj.time_iso ||
        latestEventObj.time_utc ||
        (events[0]?.time) ||
        new Date().toISOString();

    return {
        rawStatus,
        statusVi: map17TrackStatusToVi(rawStatus),
        latestDescription,
        latestTime,
        detectedCarrier,
        events,
    };
}

async function apply17TrackUpdateToOrder(db, orderDocRef, orderData, parsed, pushIfNew = false) {
    const updatePayload = {
        trackingStatusCode: parsed.rawStatus || '',
        trackingLatestStatus: parsed.latestDescription || parsed.statusVi,
        trackingLatestTime: parsed.latestTime || new Date().toISOString(),
        trackingEvents: parsed.events,
        trackingUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };

    if (parsed.detectedCarrier && !orderData.shippingCarrier) {
        updatePayload.shippingCarrier = parsed.detectedCarrier;
    }

    // Tự động đồng bộ trạng thái đơn nếu chưa hủy / chưa hoàn thành
    const currentStatus = String(orderData.status || '');
    const isTerminal = currentStatus === 'Đã hủy' || currentStatus === 'Hoàn thành';
    if (!isTerminal) {
        if (parsed.rawStatus === 'Delivered') {
            updatePayload.status = 'Hoàn thành';
        } else if (
            (parsed.rawStatus === 'InTransit' ||
                parsed.rawStatus === 'OutForDelivery' ||
                parsed.rawStatus === 'AvailableForPickup') &&
            currentStatus !== 'Đang giao hàng'
        ) {
            updatePayload.status = 'Đang giao hàng';
        }
    }

    const shouldPush =
        pushIfNew &&
        orderData.userId &&
        parsed.latestTime &&
        parsed.latestTime !== orderData.lastPushedTrackingTime &&
        parsed.events.length > 0;

    if (shouldPush) {
        updatePayload.lastPushedTrackingTime = parsed.latestTime;
    }

    await orderDocRef.set(updatePayload, { merge: true });

    if (shouldPush) {
        try {
            const userSnap = await db.collection('users').doc(orderData.userId).get();
            const userData = userSnap.exists ? (userSnap.data() || {}) : {};
            const tokens = Array.isArray(userData.expoPushTokens)
                ? userData.expoPushTokens
                : (userData.expoPushToken ? [userData.expoPushToken] : []);
            const orderCode = orderData.orderCode || orderDocRef.id;
            const pushTitle = parsed.rawStatus === 'Delivered'
                ? 'Đơn hàng đã giao thành công!'
                : `Cập nhật vận chuyển đơn ${orderCode}`;
            const pushBody = parsed.latestDescription || parsed.statusVi;

            await Promise.all(
                tokens.filter(Boolean).map((tok) =>
                    sendExpoPushNotification(tok, pushTitle, pushBody, {
                        screen: 'order-tracking',
                        orderId: orderDocRef.id,
                    }).catch(() => {})
                )
            );
        } catch (pushErr) {
            console.warn('[17TRACK Push] Failed:', pushErr.message);
        }
    }
}

/**
 * Đăng ký mã vận đơn lên 17TRACK V2.4 & đồng bộ ngay lịch sử vận chuyển vào Firestore
 * POST /api/register-tracking  { orderId, trackingCode, shippingCarrier?, trackingLink?, packingPhotoUrl?, deliveryPhotoUrl? }
 */
exports.registerTracking17 = onRequest(
    { region: 'asia-southeast1', cors: true, timeoutSeconds: 30 },
    async (req, res) => {
        if (req.method !== 'POST') {
            return res.status(405).json({ success: false, message: 'Method Not Allowed' });
        }
        try {
            const { orderId, trackingCode, shippingCarrier, trackingLink, packingPhotoUrl, deliveryPhotoUrl } = req.body || {};
            if (!orderId) {
                return res.status(400).json({ success: false, message: 'Thiếu orderId' });
            }

            const db = admin.firestore();
            const orderRef = db.collection('orders').doc(String(orderId));
            const orderSnap = await orderRef.get();
            if (!orderSnap.exists) {
                return res.status(404).json({ success: false, message: 'Không tìm thấy đơn hàng' });
            }
            const orderData = orderSnap.data() || {};
            const cleanCode = String(trackingCode || '').trim();
            const cleanCarrier = String(shippingCarrier || '').trim();
            const cleanLink = String(trackingLink || '').trim();

            const baseUpdate = {
                trackingCode: cleanCode,
                shippingCarrier: cleanCarrier || orderData.shippingCarrier || '',
                trackingLink: cleanLink,
                trackingUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
            };
            if (typeof packingPhotoUrl === 'string') baseUpdate.packingPhotoUrl = packingPhotoUrl.trim();
            if (typeof deliveryPhotoUrl === 'string') baseUpdate.deliveryPhotoUrl = deliveryPhotoUrl.trim();

            // Nếu Admin đã gắn Mã vận đơn hoặc Link Live Map và đơn đang ở Đang xử lý / Đã thanh toán -> tự động chuyển sang Đang giao hàng
            const currentStatus = String(orderData.status || '');
            if ((cleanCode || cleanLink) && (currentStatus === 'Đang xử lý' || currentStatus === 'Đã thanh toán')) {
                baseUpdate.status = 'Đang giao hàng';
                if (!orderData.trackingLatestStatus) {
                    baseUpdate.trackingLatestStatus = cleanCarrier
                        ? `Đã bàn giao cho đơn vị vận chuyển (${cleanCarrier})`
                        : 'Đã bàn giao cho đơn vị vận chuyển';
                    baseUpdate.trackingLatestTime = new Date().toISOString();
                }
            }

            await orderRef.set(baseUpdate, { merge: true });

            if (!cleanCode) {
                return res.status(200).json({ success: true, registered17Track: false, message: 'Đã lưu thông tin vận chuyển' });
            }

            const apiKey = (process.env.TRACK17_API_KEY || '').trim();
            if (!apiKey) {
                return res.status(200).json({ success: true, registered17Track: false, message: 'Chưa cấu hình TRACK17_API_KEY' });
            }

            const regResp = await fetch(`${TRACK17_API_BASE}/register`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    '17token': apiKey,
                },
                body: JSON.stringify([
                    {
                        number: cleanCode,
                        tag: String(orderId),
                        auto_detection: true,
                    },
                ]),
            });
            const regJson = await regResp.json().catch(() => ({}));

            const infoResp = await fetch(`${TRACK17_API_BASE}/gettrackinfo`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    '17token': apiKey,
                },
                body: JSON.stringify([{ number: cleanCode }]),
            });
            const infoJson = await infoResp.json().catch(() => ({}));
            const acceptedItem = infoJson?.data?.accepted?.[0];

            let parsed = null;
            if (acceptedItem) {
                parsed = parse17TrackItem(acceptedItem);
                await apply17TrackUpdateToOrder(db, orderRef, { ...orderData, ...baseUpdate }, parsed, false);
            }

            return res.status(200).json({
                success: true,
                registered17Track: true,
                registerResult: regJson?.data || null,
                eventsCount: parsed?.events?.length || 0,
                latestStatus: parsed?.latestDescription || null,
            });
        } catch (err) {
            console.error('[registerTracking17] Error:', err);
            return res.status(500).json({ success: false, message: err.message || 'Lỗi đăng ký mã vận đơn' });
        }
    }
);

/**
 * Làm mới hành trình 17TRACK V2.4 theo yêu cầu từ App hoặc Dashboard
 * POST /api/sync-tracking  { orderId }
 */
exports.syncTracking17 = onRequest(
    { region: 'asia-southeast1', cors: true, timeoutSeconds: 30 },
    async (req, res) => {
        if (req.method !== 'POST') {
            return res.status(405).json({ success: false, message: 'Method Not Allowed' });
        }
        try {
            const { orderId } = req.body || {};
            if (!orderId) {
                return res.status(400).json({ success: false, message: 'Thiếu orderId' });
            }

            const db = admin.firestore();
            const orderRef = db.collection('orders').doc(String(orderId));
            const orderSnap = await orderRef.get();
            if (!orderSnap.exists) {
                return res.status(404).json({ success: false, message: 'Không tìm thấy đơn hàng' });
            }
            const orderData = orderSnap.data() || {};
            const cleanCode = String(orderData.trackingCode || '').trim();
            const apiKey = (process.env.TRACK17_API_KEY || '').trim();

            if (!cleanCode || !apiKey) {
                return res.status(200).json({ success: true, synced: false, eventsCount: (orderData.trackingEvents || []).length });
            }

            const infoResp = await fetch(`${TRACK17_API_BASE}/gettrackinfo`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    '17token': apiKey,
                },
                body: JSON.stringify([{ number: cleanCode }]),
            });
            const infoJson = await infoResp.json().catch(() => ({}));
            const acceptedItem = infoJson?.data?.accepted?.[0];

            if (!acceptedItem) {
                return res.status(200).json({ success: true, synced: false, message: 'Chưa có dữ liệu từ đơn vị vận chuyển' });
            }

            const parsed = parse17TrackItem(acceptedItem);
            await apply17TrackUpdateToOrder(db, orderRef, orderData, parsed, false);

            return res.status(200).json({
                success: true,
                synced: true,
                eventsCount: parsed.events.length,
                latestStatus: parsed.latestDescription,
            });
        } catch (err) {
            console.error('[syncTracking17] Error:', err);
            return res.status(500).json({ success: false, message: err.message || 'Lỗi đồng bộ vận đơn' });
        }
    }
);

/**
 * Webhook nhận dữ liệu tự động từ 17TRACK V2.4
 * URL: https://tiemnhagom.vn/api/tracking17-webhook
 */
exports.tracking17Webhook = onRequest(
    { region: 'asia-southeast1', cors: false, timeoutSeconds: 30 },
    async (req, res) => {
        if (req.method === 'GET') {
            return res.status(200).json({ ok: true, service: '17track-webhook-v2.4' });
        }
        if (req.method !== 'POST') {
            return res.status(405).json({ ok: false, message: 'Method Not Allowed' });
        }

        try {
            const apiKey = (process.env.TRACK17_API_KEY || '').trim();
            const rawBodyStr = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body || {});
            const incomingSign = String(req.headers['sign'] || '').trim().toLowerCase();

            // Xác thực chữ ký SHA-256 của 17TRACK V2.4: sha256(rawBody + "/" + apiKey)
            if (apiKey && incomingSign) {
                const expectedSign = crypto
                    .createHash('sha256')
                    .update(`${rawBodyStr}/${apiKey}`)
                    .digest('hex')
                    .toLowerCase();
                if (incomingSign !== expectedSign) {
                    console.warn('[tracking17Webhook] Invalid signature');
                    return res.status(401).json({ ok: false, message: 'Invalid signature' });
                }
            }

            const payload = req.body || {};
            const eventType = payload.event || '';
            const trackData = payload.data || null;

            if (!trackData || !trackData.number) {
                return res.status(200).json({ ok: true, event: eventType, ignored: true });
            }

            const db = admin.firestore();
            const trackingNumber = String(trackData.number).trim();
            const tagOrderId = String(trackData.tag || '').trim();

            let orderRef = null;
            let orderData = null;

            // 1. Tìm nhanh theo tag (= orderId)
            if (tagOrderId) {
                const snap = await db.collection('orders').doc(tagOrderId).get();
                if (snap.exists) {
                    orderRef = snap.ref;
                    orderData = snap.data() || {};
                }
            }

            // 2. Fallback: tìm theo trường trackingCode
            if (!orderRef) {
                const qSnap = await db
                    .collection('orders')
                    .where('trackingCode', '==', trackingNumber)
                    .limit(1)
                    .get();
                if (!qSnap.empty) {
                    orderRef = qSnap.docs[0].ref;
                    orderData = qSnap.docs[0].data() || {};
                }
            }

            if (!orderRef) {
                console.warn('[tracking17Webhook] Order not found for tracking number:', trackingNumber);
                return res.status(200).json({ ok: true, matched: false });
            }

            const parsed = parse17TrackItem(trackData);
            await apply17TrackUpdateToOrder(db, orderRef, orderData, parsed, true);

            return res.status(200).json({
                ok: true,
                matched: true,
                orderId: orderRef.id,
                eventsCount: parsed.events.length,
            });
        } catch (err) {
            console.error('[tracking17Webhook] Error:', err);
            return res.status(500).json({ ok: false, message: err.message });
        }
    }
);

// ============================================================================
// BIOMETRIC PASSKEY AUTH — REAL FIREBASE CUSTOM TOKEN SIGN-IN
// ============================================================================

/**
 * Cấp mã khóa thiết bị bảo mật cho Face ID / Vân tay (yêu cầu Bearer ID Token đang đăng nhập)
 * POST /api/passkey-enroll
 */
exports.issuePasskeySecret = onRequest(
    { region: 'asia-southeast1', cors: true, timeoutSeconds: 20 },
    async (req, res) => {
        if (req.method !== 'POST') {
            return res.status(405).json({ success: false, message: 'Method Not Allowed' });
        }
        try {
            const authHeader = String(req.headers.authorization || '');
            const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
            if (!idToken) {
                return res.status(401).json({ success: false, message: 'Thiếu token xác thực' });
            }

            const decoded = await admin.auth().verifyIdToken(idToken);
            const uid = decoded.uid;
            const keyId = crypto.randomBytes(8).toString('hex');
            const passkeySecret = crypto.randomBytes(32).toString('hex');
            const secretHash = crypto.createHash('sha256').update(passkeySecret).digest('hex');

            const db = admin.firestore();
            await db.collection('users').doc(uid).collection('passkey_tokens').doc(keyId).set({
                secretHash,
                revoked: false,
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
                lastUsedAt: admin.firestore.FieldValue.serverTimestamp(),
            });

            return res.status(200).json({
                success: true,
                uid,
                keyId,
                passkeySecret,
            });
        } catch (err) {
            console.error('[issuePasskeySecret] Error:', err);
            return res.status(401).json({ success: false, message: err.message || 'Xác thực thất bại' });
        }
    }
);

/**
 * Xác thực mã khóa Passkey thiết bị & cấp Firebase Custom Token thật cho App
 * POST /api/passkey-signin  { uid, keyId, passkeySecret }
 */
exports.signInWithPasskey = onRequest(
    { region: 'asia-southeast1', cors: true, timeoutSeconds: 20 },
    async (req, res) => {
        if (req.method !== 'POST') {
            return res.status(405).json({ success: false, message: 'Method Not Allowed' });
        }
        try {
            const { uid, keyId, passkeySecret } = req.body || {};
            const cleanUid = String(uid || '').trim();
            const cleanKeyId = String(keyId || '').trim();
            const cleanSecret = String(passkeySecret || '').trim();

            if (!cleanUid || !cleanKeyId || !cleanSecret) {
                return res.status(400).json({ success: false, message: 'Thiếu thông tin xác thực Passkey' });
            }

            const db = admin.firestore();
            const tokenRef = db.collection('users').doc(cleanUid).collection('passkey_tokens').doc(cleanKeyId);
            const tokenSnap = await tokenRef.get();
            if (!tokenSnap.exists) {
                return res.status(401).json({ success: false, code: 'INVALID_PASSKEY', message: 'Khóa Passkey không hợp lệ hoặc đã bị thu hồi' });
            }

            const tokenData = tokenSnap.data() || {};
            if (tokenData.revoked || !tokenData.secretHash) {
                return res.status(401).json({ success: false, code: 'REVOKED_PASSKEY', message: 'Khóa Passkey đã bị thu hồi' });
            }

            const incomingHash = crypto.createHash('sha256').update(cleanSecret).digest('hex');
            const aBuf = Buffer.from(incomingHash, 'utf8');
            const bBuf = Buffer.from(String(tokenData.secretHash), 'utf8');
            if (aBuf.length !== bBuf.length || !crypto.timingSafeEqual(aBuf, bBuf)) {
                return res.status(401).json({ success: false, code: 'INVALID_PASSKEY', message: 'Khóa Passkey không khớp' });
            }

            const customToken = await admin.auth().createCustomToken(cleanUid);
            await tokenRef.set({ lastUsedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });

            return res.status(200).json({
                success: true,
                customToken,
            });
        } catch (err) {
            console.error('[signInWithPasskey] Error:', err);
            return res.status(500).json({ success: false, message: err.message || 'Lỗi tạo phiên đăng nhập Passkey' });
        }
    }
);
