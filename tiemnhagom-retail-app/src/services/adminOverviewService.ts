// src/services/adminOverviewService.ts
import {
  collection,
  query,
  orderBy,
  limit,
  onSnapshot,
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { Order } from '../types';

export type SalesChannelGroup = 'web_app' | 'pos' | 'social';

export interface ProductReviewItem {
  id: string;
  userName: string;
  productId: string;
  productName: string;
  rating: number;
  comment: string;
  createdAt: any;
}

export interface ContactMessageItem {
  id: string;
  name: string;
  phone: string;
  email: string;
  categoryLabel: string;
  message: string;
  status: string;
  timestamp: any;
}

/**
 * Phân loại kênh bán hàng đồng bộ 100% với Web Dashboard (js/DashBoard.js -> getOrderSalesChannelGroup)
 */
export function getOrderSalesChannelGroup(order: Partial<Order> & Record<string, any>): SalesChannelGroup {
  if (!order) return 'web_app';
  const orderIdStr = String(order.id || order.orderId || order.orderCode || '').toUpperCase();
  const rawChannel = String(order.channel || '').trim().toLowerCase();
  const rawSource = String(order.orderSource || order.source || '').trim().toLowerCase();

  // 1. Kênh Bán tại quầy (POS)
  if (
    orderIdStr.startsWith('POS') ||
    orderIdStr.includes('POS-') ||
    rawSource === 'pos' ||
    rawChannel === 'pos' ||
    rawChannel.includes('bán trực tiếp') ||
    rawChannel.includes('tại quầy') ||
    order.inStore === true ||
    Boolean(order.cashierId) ||
    Boolean(order.isPOS)
  ) {
    return 'pos';
  }

  // 2. Kênh Mạng xã hội (Facebook, Instagram, Zalo, TikTok, Shopee, Social...)
  if (
    rawChannel.includes('facebook') ||
    rawChannel === 'fb' ||
    rawChannel.includes('instagram') ||
    rawChannel === 'ig' ||
    rawChannel.includes('zalo') ||
    rawChannel.includes('tiktok') ||
    rawChannel.includes('shopee') ||
    rawChannel.includes('mạng xã hội') ||
    rawChannel.includes('social') ||
    rawChannel.includes('fanpage') ||
    rawChannel.includes('mess') ||
    rawSource === 'social' ||
    (rawSource === 'online' && rawChannel && !rawChannel.includes('web') && !rawChannel.includes('app'))
  ) {
    return 'social';
  }

  // 3. Mặc định: Website & App (Chung)
  return 'web_app';
}

export function toMillisSafe(raw: any): number {
  if (!raw) return 0;
  if (raw instanceof Date) return isNaN(raw.getTime()) ? 0 : raw.getTime();
  if (typeof raw?.toDate === 'function') {
    const d = raw.toDate();
    return d && !isNaN(d.getTime()) ? d.getTime() : 0;
  }
  if (typeof raw?.toMillis === 'function') {
    return raw.toMillis() || 0;
  }
  if (typeof raw?.seconds === 'number') {
    return raw.seconds * 1000 + (raw.nanoseconds ? raw.nanoseconds / 1000000 : 0);
  }
  if (typeof raw === 'number') {
    return raw < 1e11 ? raw * 1000 : raw;
  }
  if (typeof raw === 'string') {
    const ms = new Date(raw).getTime();
    return isNaN(ms) ? 0 : ms;
  }
  return 0;
}

export function subscribeRecentReviews(
  onUpdate: (reviews: ProductReviewItem[]) => void,
  onError?: (error: Error) => void
) {
  const q = query(collection(db, 'reviews'), limit(40));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: ProductReviewItem[] = snapshot.docs.map((docSnap) => {
        const r = docSnap.data();
        return {
          id: docSnap.id,
          userName: r.userName || r.customerName || r.authorName || 'Khách hàng',
          productId: r.productId || '',
          productName: r.productName || r.productId || 'Sản phẩm',
          rating: Math.min(5, Math.max(1, Number(r.rating || 5))),
          comment: (r.comment || r.content || '').toString().trim(),
          createdAt: r.createdAtMs || r.createdAt || r.updatedAt,
        };
      });
      items.sort((a, b) => toMillisSafe(b.createdAt) - toMillisSafe(a.createdAt));
      onUpdate(items.slice(0, 25));
    },
    (err) => {
      console.warn('Lỗi đọc đánh giá sản phẩm:', err);
      if (onError) onError(err);
    }
  );
}

export function subscribeRecentContacts(
  onUpdate: (contacts: ContactMessageItem[]) => void,
  onError?: (error: Error) => void
) {
  const q = query(collection(db, 'contact_messages'), orderBy('timestamp', 'desc'), limit(25));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: ContactMessageItem[] = snapshot.docs.map((docSnap) => {
        const m = docSnap.data();
        return {
          id: docSnap.id,
          name: m.name || m.phone || 'Khách hàng',
          phone: m.phone || '',
          email: m.email || '',
          categoryLabel: m.categoryLabel || 'Tin nhắn liên hệ',
          message: (m.message || '').toString().trim(),
          status: m.status || 'new',
          timestamp: m.timestamp || m.createdAt,
        };
      });
      onUpdate(items);
    },
    (err) => {
      console.warn('Lỗi đọc tin nhắn liên hệ:', err);
      if (onError) onError(err);
    }
  );
}
