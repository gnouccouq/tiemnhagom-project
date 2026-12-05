import { useEffect, useRef } from 'react';
import { AppState, AppStateStatus, Platform } from 'react-native';
import { usePathname } from 'expo-router';
import * as Device from 'expo-device';
import { ref, set, update, remove, onValue, onDisconnect } from 'firebase/database';
import { rtdb } from '../config/firebase';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { getAppVersion, getOtaVersion } from '../utils/appVersion';

function mapPathnameToTitle(pathname: string): string {
  const p = (pathname || '/').toLowerCase();
  if (p === '/' || p === '/(tabs)' || p.includes('/(home)')) return 'Trang chủ App';
  if (p.startsWith('/product/')) return 'Chi tiết sản phẩm';
  if (p.includes('/products')) return 'Danh mục sản phẩm';
  if (p.includes('/deals')) return 'Ưu đãi & Điểm danh';
  if (p.includes('/notifications')) return 'Thông báo';
  if (p.includes('/profile')) return 'Tài khoản';
  if (p.includes('/cart')) return 'Giỏ hàng';
  if (p.includes('/checkout')) return 'Thanh toán';
  if (p.includes('/orders') || p.includes('/order-detail')) return 'Đơn hàng';
  if (p.includes('/vouchers') || p.includes('/voucher-detail')) return 'Kho Voucher';
  if (p.includes('/gift-')) return 'Quà tặng Điểm Gốm';
  if (p.includes('/search')) return 'Tìm kiếm sản phẩm';
  if (p.includes('/favorites')) return 'Sản phẩm yêu thích';
  if (p.includes('/settings')) return 'Cài đặt App';
  if (p.includes('/feedback')) return 'Góp ý & Báo lỗi';
  if (p.includes('/stores')) return 'Hệ thống cửa hàng';
  if (p.includes('/auth/')) return 'Đăng nhập / Đăng ký';
  return 'Đang dùng App';
}

/**
 * Theo dõi lượng người đang mở ứng dụng theo thời gian thực qua Firebase Realtime Database (`presence/app_<sessionId>`),
 * tự động đồng bộ lên mục "Lượng truy cập trực tuyến" trên Admin Dashboard và tự xóa khi ẩn/tắt app hoặc mất mạng.
 */
export default function AppPresenceTracker() {
  const { user, userProfile } = useAuth();
  const { cartCount, totalAmount } = useCart();
  const pathname = usePathname();

  const sessionIdRef = useRef<string>(
    `app_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
  );
  const startTimeRef = useRef<number>(Date.now());
  const isConnectedRef = useRef<boolean>(false);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState as AppStateStatus);
  const journeyRef = useRef<string[]>(['Trang chủ App']);
  const latestPayloadRef = useRef<Record<string, any>>({});

  const pageTitle = mapPathnameToTitle(pathname);
  const pageUrl = `app://${pathname || '/'}`;

  // Cập nhật hành trình màn hình (giữ tối đa 8 màn hình gần nhất)
  if (journeyRef.current[journeyRef.current.length - 1] !== pageTitle) {
    journeyRef.current = [...journeyRef.current.slice(-7), pageTitle];
  }

  const deviceType =
    Device.deviceType === Device.DeviceType.TABLET ? 'Tablet' : 'Mobile';
  const osName = Platform.OS === 'ios' ? 'iOS' : 'Android';
  const modelLabel =
    Device.modelName ||
    [Device.brand, Device.designName].filter(Boolean).join(' ') ||
    `${osName} Device`;
  const appLabel = `App v${getAppVersion()} (${getOtaVersion()})`;

  const isGuest = !user;
  const userName =
    userProfile?.name ||
    user?.displayName ||
    userProfile?.phone ||
    (isGuest ? 'Khách vãng lai (App)' : 'Thành viên');
  const userEmail = userProfile?.email || user?.email || null;

  latestPayloadRef.current = {
    source: 'mobile_app',
    userName,
    userEmail,
    userId: user?.uid || null,
    isGuest,
    pageTitle,
    pageUrl,
    os: osName,
    browser: appLabel,
    deviceType,
    referrer: 'Mobile App',
    location: modelLabel,
    cartCount: Number(cartCount) || 0,
    cartTotal: Number(totalAmount) || 0,
    journeyHistory: journeyRef.current,
    startTime: startTimeRef.current,
    lastChanged: Date.now(),
  };

  const writePresenceOnline = () => {
    if (!rtdb) return;
    if (appStateRef.current !== 'active') return;
    try {
      const presenceRef = ref(rtdb, `presence/${sessionIdRef.current}`);
      onDisconnect(presenceRef)
        .remove()
        .then(() => {
          if (appStateRef.current === 'active') {
            set(presenceRef, {
              ...latestPayloadRef.current,
              lastChanged: Date.now(),
            }).catch(() => {});
          }
        })
        .catch(() => {});
    } catch {}
  };

  const clearPresenceOffline = () => {
    if (!rtdb) return;
    try {
      const presenceRef = ref(rtdb, `presence/${sessionIdRef.current}`);
      remove(presenceRef).catch(() => {});
    } catch {}
  };

  // 1. Lắng nghe kết nối RTDB (.info/connected) & trạng thái Foreground/Background của App
  useEffect(() => {
    if (!rtdb) return;

    const connectedRef = ref(rtdb, '.info/connected');
    const unsubConn = onValue(connectedRef, (snap) => {
      const connected = snap.val() === true;
      isConnectedRef.current = connected;
      if (connected && appStateRef.current === 'active') {
        writePresenceOnline();
      }
    });

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      const prev = appStateRef.current;
      appStateRef.current = nextState;

      if (nextState === 'active') {
        if (prev !== 'active') {
          startTimeRef.current = Date.now();
        }
        if (isConnectedRef.current) {
          writePresenceOnline();
        }
      } else {
        // Khi người dùng ẩn app xuống nền hoặc khóa màn hình -> xóa khỏi danh sách đang online
        clearPresenceOffline();
      }
    });

    return () => {
      unsubConn();
      appStateSub.remove();
      clearPresenceOffline();
    };
  }, []);

  // 2. Cập nhật realtime khi user đổi màn hình, đăng nhập hoặc thay đổi giỏ hàng
  useEffect(() => {
    if (!rtdb || !isConnectedRef.current || appStateRef.current !== 'active') return;
    try {
      const presenceRef = ref(rtdb, `presence/${sessionIdRef.current}`);
      update(presenceRef, {
        ...latestPayloadRef.current,
        lastChanged: Date.now(),
      }).catch(() => {});
    } catch {}
  }, [pathname, user?.uid, userName, userEmail, cartCount, totalAmount]);

  return null;
}
