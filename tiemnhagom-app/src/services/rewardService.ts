// src/services/rewardService.ts
import { collection, getDocs, query, orderBy } from 'firebase/firestore';
import { auth, db } from '../config/firebase';
import { clearCouponsCache, CouponItem } from './couponService';

const CLAIM_OR_REDEEM_ENDPOINT =
  'https://asia-southeast1-tiemnhagom-project.cloudfunctions.net/claimOrRedeemDeal';
const DAILY_CHECKIN_ENDPOINT =
  'https://asia-southeast1-tiemnhagom-project.cloudfunctions.net/dailyCheckIn';

import { NativeModules, TurboModuleRegistry } from 'react-native';

// Lấy user Firebase đang đăng nhập từ cả JS SDK lẫn Native SDK (@react-native-firebase/auth cho Phone OTP)
function getActiveFirebaseAuthUser(): { uid: string; getIdToken: (forceRefresh?: boolean) => Promise<string> } | null {
  if (auth.currentUser) {
    return auth.currentUser;
  }
  try {
    // Chỉ load @react-native-firebase/auth khi native binary thực sự có RNFB (tránh lỗi NativeRNFBTurboApp trên Expo Go / bản build cũ)
    const hasNativeRNFB = Boolean(
      TurboModuleRegistry?.get?.('NativeRNFBTurboApp') ||
      NativeModules?.RNFBAppModule
    );
    if (!hasNativeRNFB) return null;

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const rnfbAuth = require('@react-native-firebase/auth');
    const authInstance =
      typeof rnfbAuth.getAuth === 'function'
        ? rnfbAuth.getAuth()
        : typeof rnfbAuth.default === 'function'
        ? rnfbAuth.default()
        : null;
    if (authInstance?.currentUser && typeof authInstance.currentUser.getIdToken === 'function') {
      return authInstance.currentUser;
    }
  } catch {
    // Không có native module (Expo Go / Web)
  }
  return null;
}

async function postAuthedJson(endpoint: string, payload: Record<string, any>) {
  const currentUser = getActiveFirebaseAuthUser();
  if (!currentUser) {
    throw new Error('UNAUTHENTICATED');
  }
  let idToken = await currentUser.getIdToken(false);
  let response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });
  if (response.status === 401) {
    idToken = await currentUser.getIdToken(true);
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    });
  }
  return response;
}

export interface DailyCheckInResult {
  success: boolean;
  streak?: number;
  pointsEarned?: number;
  dateKey?: string;
  errorCode?: string;
  message?: string;
}

export interface CheckInUiState {
  checkedInToday: boolean;
  /** Số ngày đã hoàn thành trong chu kỳ 7 ngày hiện tại (0..7) */
  completedDays: number;
  /** Ngày tiếp theo sẽ điểm danh (1..7) */
  nextDay: number;
  /** Số điểm nhận được khi bấm điểm danh hôm nay (10 hoặc 50) */
  nextRewardPoints: number;
  /** Có bị đứt chuỗi trước đó hay không */
  streakBroken: boolean;
}

export function getVietnamDateKey(offsetDays: number = 0): string {
  const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000 + offsetDays * 24 * 60 * 60 * 1000);
  const y = vnNow.getUTCFullYear();
  const m = String(vnNow.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vnNow.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCheckInUiState(userProfile?: any): CheckInUiState {
  const todayKey = getVietnamDateKey(0);
  const yesterdayKey = getVietnamDateKey(-1);
  const lastDate = String(userProfile?.lastCheckInDate || '').trim();
  const rawStreak = Math.max(0, Number(userProfile?.checkInStreak || 0));

  if (lastDate === todayKey) {
    const completedDays = Math.min(7, Math.max(1, rawStreak));
    const nextDay = completedDays >= 7 ? 1 : completedDays + 1;
    return {
      checkedInToday: true,
      completedDays,
      nextDay,
      nextRewardPoints: nextDay === 7 ? 50 : 10,
      streakBroken: false,
    };
  }

  if (lastDate === yesterdayKey) {
    // Đã điểm danh hôm qua → giữ chuỗi (nếu hôm qua là ngày 7 thì hôm nay bắt đầu chu kỳ mới ngày 1)
    const completedDays = rawStreak >= 7 ? 0 : rawStreak;
    const nextDay = completedDays + 1;
    return {
      checkedInToday: false,
      completedDays,
      nextDay,
      nextRewardPoints: nextDay === 7 ? 50 : 10,
      streakBroken: false,
    };
  }

  // Bỏ lỡ >= 1 ngày hoặc chưa từng điểm danh → reset chuỗi về 0
  return {
    checkedInToday: false,
    completedDays: 0,
    nextDay: 1,
    nextRewardPoints: 10,
    streakBroken: Boolean(lastDate && rawStreak > 0),
  };
}

let isCheckInInFlight = false;
let localCheckedInUid: string | null = null;
let localCheckedInDateKey: string | null = null;
const checkInListeners = new Set<() => void>();

export function subscribeCheckInChange(listener: () => void): () => void {
  checkInListeners.add(listener);
  return () => {
    checkInListeners.delete(listener);
  };
}

function notifyCheckInChange(uid: string, dateKey: string) {
  localCheckedInUid = uid;
  localCheckedInDateKey = dateKey;
  checkInListeners.forEach((cb) => {
    try {
      cb();
    } catch {}
  });
}

export function isLocallyCheckedInToday(uid?: string | null): boolean {
  if (!uid || localCheckedInUid !== uid) return false;
  return localCheckedInDateKey === getVietnamDateKey(0);
}

/**
 * Gọi Cloud Function `dailyCheckIn` (Atomic Transaction, múi giờ VN UTC+7)
 */
export async function dailyCheckInSecure(): Promise<DailyCheckInResult> {
  if (isCheckInInFlight) {
    return { success: false, errorCode: 'IN_PROGRESS', message: 'Đang xử lý điểm danh...' };
  }

  const currentUser = getActiveFirebaseAuthUser();
  if (!currentUser) {
    return {
      success: false,
      errorCode: 'UNAUTHENTICATED',
      message: 'Vui lòng đăng nhập để điểm danh nhận Điểm Gốm.',
    };
  }

  isCheckInInFlight = true;
  try {
    const response = await postAuthedJson(DAILY_CHECKIN_ENDPOINT, {});

    const data = await response.json().catch(() => ({}));
    if (response.ok && data.success) {
      notifyCheckInChange(currentUser.uid, data.dateKey || getVietnamDateKey(0));
      return {
        success: true,
        streak: data.streak,
        pointsEarned: data.pointsEarned,
        dateKey: data.dateKey,
      };
    }

    if (data.code === 'ALREADY_CHECKED_IN') {
      notifyCheckInChange(currentUser.uid, data.dateKey || getVietnamDateKey(0));
    }

    return {
      success: false,
      errorCode: data.code || 'FAILED',
      message: data.message || 'Không thể điểm danh lúc này. Vui lòng thử lại sau.',
    };
  } catch (err: any) {
    return {
      success: false,
      errorCode: 'NETWORK_ERROR',
      message: err?.message || 'Lỗi kết nối mạng. Vui lòng thử lại.',
    };
  } finally {
    isCheckInInFlight = false;
  }
}

export interface DealCatalogItem extends CouponItem {
  claimMode: 'redeem_points' | 'collect_free';
  rewardKind: 'voucher' | 'ceramic_gift';
  pointsCost: number;
  maxPerUser: number;
  claimedCount: number;
  userClaimedCount: number;
  isClaimed: boolean;
  isOutOfStock: boolean;
  remainingSlots: number | null;
}

export interface ClaimOrRedeemResult {
  success: boolean;
  code?: string;
  claimMode?: string;
  rewardKind?: string;
  pointsSpent?: number;
  remainingPoints?: number;
  userClaimedCount?: number;
  maxPerUser?: number;
  errorCode?: string;
  message?: string;
}

// Khóa chống bấm đúp ngay ở client (tầng bảo vệ bổ sung bên cạnh Firestore Transaction ở server)
const inFlightDealIds = new Set<string>();

/**
 * Lấy danh sách toàn bộ Ưu đãi đổi điểm & Voucher thu thập miễn phí từ DashBoard (`coupons`),
 * đồng bộ trạng thái đã đổi / đã thu thập theo tài khoản `userId`.
 */
export async function getDealsCatalog(userId?: string, secondaryUserId?: string): Promise<DealCatalogItem[]> {
  try {
    const couponsRef = collection(db, 'coupons');
    let snap;
    try {
      snap = await getDocs(query(couponsRef, orderBy('createdAt', 'desc')));
    } catch {
      snap = await getDocs(couponsRef);
    }

    // Đọc lịch sử đã đổi / đã thu thập của chính tài khoản này (chỉ gọi khi Firebase Auth thực sự có phiên đăng nhập)
    const userClaimsMap = new Map<string, number>();
    const uidsToCheck = Array.from(new Set([userId, secondaryUserId].filter(Boolean) as string[]));
    if (uidsToCheck.length > 0 && getActiveFirebaseAuthUser()) {
      await Promise.all(
        uidsToCheck.map(async (uid) => {
          try {
            const claimsSnap = await getDocs(collection(db, 'users', uid, 'reward_claims'));
            claimsSnap.forEach((d) => {
              const data = d.data() || {};
              const prev = userClaimsMap.get(d.id) || 0;
              userClaimsMap.set(d.id, Math.max(prev, Number(data.count || 1)));
            });
          } catch (err) {
            console.warn('Không thể tải lịch sử đổi ưu đãi của tài khoản:', err);
          }
        })
      );
    }

    // Đối soát thêm từ chính các voucher cá nhân đã được cấp phát trong `coupons` (assignedTo + sourceCouponId)
    // để đảm bảo 100% ưu đãi đã đổi luôn hiện trạng thái "Đã đổi"
    const personalClaimedMap = new Map<string, number>();
    if (uidsToCheck.length > 0) {
      const uidSet = new Set(uidsToCheck);
      snap.forEach((docSnap) => {
        const data = docSnap.data() || {};
        const srcId = typeof data.sourceCouponId === 'string' ? data.sourceCouponId.trim() : '';
        const assignedTo = typeof data.assignedTo === 'string' ? data.assignedTo.trim() : '';
        if (srcId && assignedTo && uidSet.has(assignedTo)) {
          personalClaimedMap.set(srcId, (personalClaimedMap.get(srcId) || 0) + 1);
        }
      });
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const deals: DealCatalogItem[] = [];

    snap.forEach((docSnap) => {
      const data = docSnap.data() || {};
      // Bỏ qua các mã cá nhân đã cấp phát
      if (data.assignedTo || data.assignedBy) return;

      const claimMode = data.claimMode;
      if (claimMode !== 'redeem_points' && claimMode !== 'collect_free') return;

      // Kiểm tra hết hạn
      if (data.expiryDate) {
        const expDate = new Date(data.expiryDate);
        if (!isNaN(expDate.getTime()) && expDate < today) return;
      }

      const limit = Number(data.limit || 0);
      const claimedCount = Number(data.claimedCount || data.usedCount || 0);
      const maxPerUser = Math.max(1, Number(data.maxPerUser || 1));
      const userClaimedCount = Math.max(
        userClaimsMap.get(docSnap.id) || 0,
        personalClaimedMap.get(docSnap.id) || 0
      );
      const isOutOfStock = limit > 0 && claimedCount >= limit;
      const isClaimed = userClaimedCount >= maxPerUser;
      const remainingSlots = limit > 0 ? Math.max(0, limit - claimedCount) : null;

      deals.push({
        id: docSnap.id,
        code: docSnap.id,
        name: data.name || data.title || `Ưu đãi ${docSnap.id}`,
        type: data.type || data.discountType || 'fixed',
        value: Number(data.value || data.discountValue || 0),
        maxDiscount: data.maxDiscount ? Number(data.maxDiscount) : undefined,
        minOrder: Number(data.minOrder || data.minSpend || 0),
        limit,
        usedCount: Number(data.usedCount || 0),
        claimedCount,
        expiryDate: data.expiryDate || '',
        category: data.category || 'all',
        conditions: data.conditions || data.description || '',
        description: data.description || data.conditions || '',
        claimMode,
        rewardKind: data.rewardKind === 'ceramic_gift' ? 'ceramic_gift' : 'voucher',
        pointsCost: claimMode === 'redeem_points' ? Math.max(0, Number(data.pointsCost || 0)) : 0,
        maxPerUser,
        rewardImageUrl: data.rewardImageUrl || undefined,
        userClaimedCount,
        isClaimed,
        isOutOfStock,
        remainingSlots,
      });
    });

    // Sắp xếp ưu tiên: khả dụng lên trước (Thu thập miễn phí trước), hết lượt / đã nhận xuống dưới
    deals.sort((a, b) => {
      const aDone = a.isClaimed || a.isOutOfStock ? 1 : 0;
      const bDone = b.isClaimed || b.isOutOfStock ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      if (a.claimMode !== b.claimMode) {
        return a.claimMode === 'collect_free' ? -1 : 1;
      }
      return a.pointsCost - b.pointsCost;
    });

    return deals;
  } catch (err) {
    console.error('Lỗi tải danh sách ưu đãi đổi quà:', err);
    return [];
  }
}

/**
 * Gọi Cloud Function `claimOrRedeemDeal` với Firebase ID Token để đổi điểm hoặc thu thập voucher an toàn.
 * Chống bấm đúp client-side & chống race-condition server-side bằng Firestore Transaction.
 */
export async function claimOrRedeemDealSecure(couponId: string): Promise<ClaimOrRedeemResult> {
  const cleanId = String(couponId || '').trim();
  if (!cleanId) {
    return { success: false, errorCode: 'MISSING_COUPON_ID', message: 'Thiếu mã ưu đãi.' };
  }

  if (inFlightDealIds.has(cleanId)) {
    return { success: false, errorCode: 'IN_PROGRESS', message: 'Đang xử lý yêu cầu trước đó...' };
  }

  const currentUser = getActiveFirebaseAuthUser();
  if (!currentUser) {
    return {
      success: false,
      errorCode: 'UNAUTHENTICATED',
      message: 'Vui lòng đăng nhập để đổi quà hoặc thu thập ưu đãi.',
    };
  }

  inFlightDealIds.add(cleanId);
  try {
    const response = await postAuthedJson(CLAIM_OR_REDEEM_ENDPOINT, { couponId: cleanId });

    const data = await response.json().catch(() => ({}));
    if (response.ok && data.success) {
      clearCouponsCache();
      return {
        success: true,
        code: data.code,
        claimMode: data.claimMode,
        rewardKind: data.rewardKind,
        pointsSpent: data.pointsSpent,
        remainingPoints: data.remainingPoints,
        userClaimedCount: data.userClaimedCount,
        maxPerUser: data.maxPerUser,
      };
    }

    return {
      success: false,
      errorCode: data.code || 'FAILED',
      message: data.message || 'Không thể đổi ưu đãi lúc này. Vui lòng thử lại sau.',
    };
  } catch (err: any) {
    return {
      success: false,
      errorCode: 'NETWORK_ERROR',
      message: err?.message || 'Lỗi kết nối mạng. Vui lòng thử lại.',
    };
  } finally {
    inFlightDealIds.delete(cleanId);
  }
}

export interface AccountPointTransactionItem {
  id: string;
  type: 'checkin' | 'redeem' | string;
  points: number;
  title: string;
  code?: string;
  dateKey?: string;
  streakDay?: number;
  createdAtMs: number;
}

/**
 * Đọc lịch sử giao dịch điểm (Điểm danh 7 ngày, Đổi quà gốm/voucher) lưu trực tiếp trong tài khoản Firestore `users/{uid}/point_transactions`
 */
export async function getUserPointTransactions(userId?: string): Promise<AccountPointTransactionItem[]> {
  if (!userId) return [];
  try {
    const colRef = collection(db, 'users', userId, 'point_transactions');
    let snap;
    try {
      snap = await getDocs(query(colRef, orderBy('createdAt', 'desc')));
    } catch {
      snap = await getDocs(colRef);
    }

    const items: AccountPointTransactionItem[] = [];
    snap.forEach((d) => {
      const data = d.data() || {};
      const rawPoints = Number(data.points || 0);
      if (rawPoints === 0) return;

      let createdAtMs = Date.now();
      const rawDate = data.createdAt;
      if (rawDate) {
        if (typeof rawDate.toDate === 'function') {
          createdAtMs = rawDate.toDate().getTime();
        } else if (typeof rawDate === 'object' && rawDate.seconds) {
          createdAtMs = rawDate.seconds * 1000;
        } else if (typeof rawDate === 'number') {
          createdAtMs = rawDate;
        } else if (typeof rawDate === 'string') {
          const t = Date.parse(rawDate);
          if (!isNaN(t)) createdAtMs = t;
        }
      } else if (typeof data.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.dateKey)) {
        const t = Date.parse(`${data.dateKey}T00:00:00+07:00`);
        if (!isNaN(t)) createdAtMs = t;
      }

      items.push({
        id: d.id,
        type: String(data.type || 'checkin'),
        points: rawPoints,
        title: String(data.title || (data.type === 'checkin' ? 'Điểm danh nhận Điểm Gốm' : 'Đổi ưu đãi')),
        code: data.code ? String(data.code) : undefined,
        dateKey: data.dateKey ? String(data.dateKey) : undefined,
        streakDay: data.streakDay ? Number(data.streakDay) : undefined,
        createdAtMs,
      });
    });

    items.sort((a, b) => b.createdAtMs - a.createdAtMs);
    return items;
  } catch (err) {
    console.warn('Không thể tải lịch sử point_transactions:', err);
    return [];
  }
}
