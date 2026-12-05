import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { auth, db, storage } from '../config/firebase';
import { getUserOrders } from './orderService';

export interface ProductReviewCriteria {
  ceramicQuality: number; // 1..5 — Chất lượng gốm & men
  packaging: number; // 1..5 — Đóng gói & Chống bể vỡ
  appearance: number; // 1..5 — Mẫu mã giống ảnh
}

export interface ProductReviewItem {
  id: string;
  productId: string;
  productName: string;
  productImage?: string;
  userId: string;
  userName: string;
  userEmail?: string;
  userAvatar?: string;
  rating: number;
  criteria?: ProductReviewCriteria;
  comment: string;
  images: string[];
  verifiedPurchase: boolean;
  source?: 'web' | 'mobile_app';
  status?: 'visible' | 'hidden';
  createdAtMs: number;
}

export const RATING_LABELS_VI: Record<number, string> = {
  1: 'Rất tệ',
  2: 'Tệ',
  3: 'Bình thường',
  4: 'Tốt',
  5: 'Tuyệt vời',
};

export const CRITERIA_LABELS_VI = {
  ceramicQuality: {
    1: 'Kém',
    2: 'Tạm ổn',
    3: 'Khá tốt',
    4: 'Rất đẹp',
    5: 'Xuất sắc',
  } as Record<number, string>,
  packaging: {
    1: 'Sơ sài',
    2: 'Bình thường',
    3: 'Cẩn thận',
    4: 'Chỉn chu',
    5: 'Rất hài lòng',
  } as Record<number, string>,
  appearance: {
    1: 'Chưa xứng',
    2: 'Tạm ổn',
    3: 'Hợp lý',
    4: 'Rất đáng mua',
    5: 'Quá hời',
  } as Record<number, string>,
};

function parseTimestampMs(raw: any): number {
  if (!raw) return Date.now();
  if (typeof raw?.toDate === 'function') return raw.toDate().getTime();
  if (typeof raw === 'object' && typeof raw.seconds === 'number') return raw.seconds * 1000;
  if (typeof raw === 'number') return raw;
  if (typeof raw === 'string') {
    const ms = Date.parse(raw);
    if (!isNaN(ms)) return ms;
  }
  return Date.now();
}

/**
 * Lấy danh sách đánh giá đang hiển thị cho một sản phẩm
 */
export async function getProductReviews(productId: string): Promise<ProductReviewItem[]> {
  if (!productId) return [];
  try {
    const q = query(collection(db, 'reviews'), where('productId', '==', productId));
    const snap = await getDocs(q);
    const items: ProductReviewItem[] = [];

    snap.forEach((docSnap) => {
      const d = docSnap.data() || {};
      if (d.status === 'hidden') return;
      const rating = Math.min(5, Math.max(1, Number(d.rating || 5)));
      items.push({
        id: docSnap.id,
        productId: String(d.productId || productId),
        productName: String(d.productName || ''),
        productImage: d.productImage || undefined,
        userId: String(d.userId || ''),
        userName: String(d.userName || 'Khách hàng Tiệm Nhà Gốm'),
        userEmail: d.userEmail || undefined,
        userAvatar: d.userAvatar || undefined,
        rating,
        criteria: d.criteria
          ? {
              ceramicQuality: Number(d.criteria.ceramicQuality || rating),
              packaging: Number(d.criteria.packaging || rating),
              appearance: Number(d.criteria.appearance || rating),
            }
          : undefined,
        comment: String(d.comment || '').trim(),
        images: Array.isArray(d.images) ? d.images.filter((u: any) => typeof u === 'string' && u.length > 0) : [],
        verifiedPurchase: Boolean(d.verifiedPurchase),
        source: d.source === 'web' ? 'web' : 'mobile_app',
        status: d.status === 'hidden' ? 'hidden' : 'visible',
        createdAtMs: Number(d.createdAtMs) || parseTimestampMs(d.createdAt),
      });
    });

    items.sort((a, b) => b.createdAtMs - a.createdAtMs);
    return items;
  } catch (err) {
    console.warn('Lỗi tải danh sách đánh giá sản phẩm:', err);
    return [];
  }
}

/**
 * Kiểm tra xem tài khoản đã mua sản phẩm này chưa (dựa trên đơn hàng không bị hủy)
 */
export async function checkUserPurchasedProduct(
  userId: string,
  productId: string,
  userPhone?: string,
  userEmail?: string
): Promise<boolean> {
  if (!userId || !productId) return false;
  try {
    const orders = await getUserOrders(userId, userPhone, userEmail, false);
    return orders.some((o) => {
      const st = String(o.status || '').toLowerCase();
      if (st.includes('hủy') || st.includes('cancel')) return false;
      const items = Array.isArray(o.items) ? o.items : [];
      return items.some(
        (it: any) =>
          String(it.id || it.productId || '') === String(productId) ||
          String(it.product?.id || '') === String(productId)
      );
    });
  } catch {
    return false;
  }
}

async function uploadReviewPhoto(productId: string, userId: string, localUri: string, idx: number): Promise<string> {
  const safeProd = productId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filePath = `reviews/${safeProd}/${userId}_${Date.now()}_${idx}.jpg`;
  const storageRef = ref(storage, filePath);

  if (Platform.OS === 'web') {
    const response = await fetch(localUri);
    const blob = await response.blob();
    await uploadBytes(storageRef, blob, { contentType: 'image/jpeg' });
    return getDownloadURL(storageRef);
  }

  // Trên Mobile (RN Hermes): dùng FileSystem.uploadAsync đẩy thẳng lên Firebase Storage REST API
  const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : '';
  const bucket = (storage.app.options as any)?.storageBucket || 'tiemnhagom-project.firebasestorage.app';
  const uploadUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket}/o?uploadType=media&name=${encodeURIComponent(filePath)}`;

  const headers: Record<string, string> = {
    'Content-Type': 'image/jpeg',
  };
  if (idToken) {
    headers['Authorization'] = `Firebase ${idToken}`;
  }

  const uploadRes = await FileSystem.uploadAsync(uploadUrl, localUri, {
    httpMethod: 'POST',
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers,
  });

  if (uploadRes.status >= 200 && uploadRes.status < 300) {
    return getDownloadURL(storageRef);
  }
  throw new Error(`Upload photo failed (${uploadRes.status})`);
}

/**
 * Gửi đánh giá sản phẩm mới, tự động upload ảnh chụp thực tế lên Firebase Storage `reviews/{productId}/...`
 */
export async function submitProductReview(params: {
  productId: string;
  productName: string;
  productImage?: string;
  userId: string;
  userName: string;
  userEmail?: string;
  userAvatar?: string;
  userPhone?: string;
  rating: number;
  criteria: ProductReviewCriteria;
  comment: string;
  localPhotoUris?: string[];
}): Promise<ProductReviewItem> {
  const photos = (params.localPhotoUris || []).slice(0, 3);

  // Chạy song song upload ảnh và kiểm tra đã mua hàng (giới hạn timeout 2.5s cho bước kiểm tra đơn để không bao giờ treo)
  const [uploadedUrls, verifiedPurchase] = await Promise.all([
    Promise.all(
      photos.map((uri, i) =>
        uploadReviewPhoto(params.productId, params.userId, uri, i).catch((err) => {
          console.warn('Upload review photo failed:', err);
          return null;
        })
      )
    ).then((urls) => urls.filter((u): u is string => Boolean(u))),
    Promise.race<boolean>([
      checkUserPurchasedProduct(params.userId, params.productId, params.userPhone, params.userEmail),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 2500)),
    ]).catch(() => false),
  ]);

  const nowMs = Date.now();
  const docPayload = {
    productId: params.productId,
    productName: params.productName,
    productImage: params.productImage || '',
    userId: params.userId,
    userName: params.userName || 'Thành viên Tiệm Nhà Gốm',
    userEmail: params.userEmail || '',
    userAvatar: params.userAvatar || '',
    rating: Math.min(5, Math.max(1, Math.round(params.rating))),
    criteria: {
      ceramicQuality: Math.min(5, Math.max(1, Math.round(params.criteria.ceramicQuality))),
      packaging: Math.min(5, Math.max(1, Math.round(params.criteria.packaging))),
      appearance: Math.min(5, Math.max(1, Math.round(params.criteria.appearance))),
    },
    comment: params.comment.trim(),
    images: uploadedUrls,
    verifiedPurchase,
    source: 'mobile_app' as const,
    status: 'visible' as const,
    createdAt: serverTimestamp(),
    createdAtMs: nowMs,
  };

  const createdRef = await addDoc(collection(db, 'reviews'), docPayload);
  return {
    id: createdRef.id,
    ...docPayload,
  };
}

/**
 * Xóa đánh giá của chính người dùng
 */
export async function deleteProductReview(reviewId: string): Promise<void> {
  if (!reviewId) return;
  await deleteDoc(doc(db, 'reviews', reviewId));
}
