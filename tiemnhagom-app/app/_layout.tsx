// app/_layout.tsx
import '../src/utils/textScaler';
import React, { useEffect, useState, useRef, useMemo } from 'react';
import { View, StyleSheet, ActivityIndicator, AppState, Text, TouchableOpacity, Image, LogBox, Platform, useWindowDimensions, Keyboard } from 'react-native';

LogBox.ignoreLogs([
  'expo-notifications: Android Push notifications',
  '`expo-notifications` functionality is not fully supported in Expo Go',
  '[expo-notifications]: `shouldShowAlert` is deprecated',
  'setLayoutAnimationEnabledExperimental is currently a no-op in the New Architecture',
  'setLayoutAnimationEnabledExperimental',
  'Cannot record touch move without a touch start',
  '@firebase/firestore: Firestore',
  'WebChannelConnection RPC',
]);
import * as LocalAuthentication from 'expo-local-authentication';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFonts } from 'expo-font';
import { Stack, useRouter, usePathname, ThemeProvider, DarkTheme, DefaultTheme } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { enableScreens, enableFreeze } from 'react-native-screens';

enableScreens(true);
// Tắt enableFreeze trên iOS để tránh xung đột Suspense/Freeze với react-native-screens 4.x + NativeTabs gây đơ khi chuyển tab/mở trang
enableFreeze(false);

import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { CartProvider } from '../src/context/CartContext';
import { WishlistProvider } from '../src/context/WishlistContext';
import { SettingsProvider, useSettings } from '../src/context/SettingsContext';
import { Colors, useThemeColor, checkIsDark } from '../src/constants/theme';
import { NotificationBadgeProvider } from '../src/context/NotificationBadgeContext';
import ForceUpdateChecker from '../src/components/ForceUpdateChecker';
import AppMaintenanceGate from '../src/components/AppMaintenanceGate';
import AppPresenceTracker from '../src/components/AppPresenceTracker';
import { InAppNotificationBanner } from '../src/components/InAppNotificationBanner';
import NetworkOverlay from '../src/components/NetworkOverlay';
import { RealtimeDataProvider } from '../src/context/RealtimeDataContext';
import { DialogProvider } from '../src/context/DialogContext';
import { initMemoryManager } from '../src/utils/memoryManager';
import { auth } from '../src/config/firebase';
import { preloadNotificationFeed } from '../src/services/notificationFeedService';
import { preloadAccountData } from '../src/services/loyaltyService';
import { getAllUserCoupons } from '../src/services/couponService';
import { setupPushNotificationListeners } from '../src/services/notificationService';
import { installGlobalErrorHandler, reportAppError } from '../src/utils/crashLogger';

installGlobalErrorHandler();

export function ErrorBoundary({ error, retry }: { error: Error; retry: () => void }) {
  useEffect(() => {
    reportAppError(error, 'RootErrorBoundary');
  }, [error]);

  return (
    <View style={{ flex: 1, backgroundColor: '#FAF7F2', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <Ionicons name="alert-circle-outline" size={56} color="#9C7156" style={{ marginBottom: 14 }} />
      <Text style={{ fontSize: 18, fontWeight: '700', color: '#231B15', marginBottom: 8, textAlign: 'center' }}>
        Đã xảy ra sự cố nhỏ
      </Text>
      <Text style={{ fontSize: 14, color: '#6E665D', textAlign: 'center', lineHeight: 20, marginBottom: 22 }}>
        Tiệm Nhà Gốm đã tự động ghi nhận lỗi này để khắc phục. Bạn vui lòng bấm thử lại nhé.
      </Text>
      <TouchableOpacity
        onPress={retry}
        activeOpacity={0.85}
        style={{ height: 46, paddingHorizontal: 28, borderRadius: 999, backgroundColor: '#9C7156', alignItems: 'center', justifyContent: 'center' }}
      >
        <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '700' }}>Thử lại</Text>
      </TouchableOpacity>
    </View>
  );
}

export const unstable_settings = {
  anchor: 'auth/login',
};

SplashScreen.preventAutoHideAsync().catch(() => {});

import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withDelay,
  withSequence,
  runOnJS,
  Easing,
} from 'react-native-reanimated';
import Svg, { Defs, Mask, Rect, Path, G } from 'react-native-svg';

// Đường nét dáng bình gốm đặc trưng Tiệm Nhà Gốm (viewBox 100x100, tâm (50, 50))
const CERAMIC_POT_SILHOUETTE_PATH =
  'M 23 26 C 27 19, 39 13, 50 11 C 54 11, 57 17, 63 22 C 76 29, 86 41, 85 57 C 84 71, 76 80, 67 84 C 66 88, 59 91, 49 91 C 38 91, 32 88, 31 83 C 20 79, 14 68, 15 54 C 16 43, 21 34, 21 29 C 21 27, 22 26.5, 23 26 Z';

// Component màn hình chờ với hiệu ứng zoom xuyên qua chính giữa bình gốm lộ trang chủ mượt mà
function AnimatedAppSplash({ isReady, onFinish }: { isReady: boolean; onFinish: () => void }) {
  const { refreshProfile } = useAuth();
  const themeColors = useThemeColor();
  const isDark = checkIsDark(themeColors);
  const { width: screenW, height: screenH } = useWindowDimensions();

  // Nền khớp với native splash screen (Light: nâu men gốm, Dark: OLED đen tuyệt đối)
  const splashBg = isDark ? '#000000' : '#9C7156';

  // Canvas vuông đủ lớn (160% cạnh dài nhất) để khi lệch tâm lên vị trí bình gốm (-39.5px) và co nhẹ lấy đà không bị hở mép
  const LOGO_SIZE = 260;
  // Đo chính xác từ LOGO_2_PNG.png: tâm bình gốm nằm tại X=50%, Y=34.8% (cao hơn tâm màn hình 39.5px), kích thước 18%x19.6%
  const potCenterOffsetY = Math.round((0.348 - 0.5) * LOGO_SIZE); // -40px
  const canvasSize = Math.ceil(Math.max(screenW, screenH) * 1.6);
  const potDisplaySize = 64; // 64 * 0.70 ≈ 45px rộng, 64 * 0.80 ≈ 51px cao — khớp khít bình gốm trong LOGO_2_PNG.png
  const potScaleInCanvas = potDisplaySize / 100;
  const potOffset = (canvasSize - potDisplaySize) / 2;

  const logoScale = useSharedValue(1);
  const logoOpacity = useSharedValue(1);
  const solidCoverOpacity = useSharedValue(1);
  const portalScale = useSharedValue(1);
  const portalOpacity = useSharedValue(1);
  const [downloadingOta, setDownloadingOta] = useState(false);
  const [preloadDone, setPreloadDone] = useState(false);
  const [isExiting, setIsExiting] = useState(false);
  const hasStartedExitRef = useRef(false);

  // Hoạt ảnh zoom xuyên vào chính giữa bình gốm (khớp đúng vị trí bình gốm trên logo gốc) rồi mở bung ra trang chủ mượt mà
  const startExitTransition = () => {
    if (hasStartedExitRef.current) return;
    hasStartedExitRef.current = true;
    setIsExiting(true);

    // Bước 1 (0 -> 240ms): Lòng bình gốm trong suốt dần để hé lộ trang chủ ngay bên trong bình, đồng thời co nhẹ lấy đà (0.92x)
    solidCoverOpacity.value = withTiming(0, { duration: 240, easing: Easing.out(Easing.quad) });
    logoScale.value = withSequence(
      withTiming(0.92, { duration: 220, easing: Easing.out(Easing.cubic) }),
      withTiming(2.4, { duration: 420, easing: Easing.in(Easing.cubic) })
    );
    logoOpacity.value = withDelay(
      100,
      withTiming(0, { duration: 300, easing: Easing.out(Easing.quad) })
    );

    // Bước 2 (220ms -> 1140ms): Cổng bình gốm zoom chậm rãi ban đầu rồi tăng tốc mượt xuyên hết màn hình (44x)
    portalScale.value = withSequence(
      withTiming(0.92, { duration: 220, easing: Easing.out(Easing.cubic) }),
      withTiming(44, { duration: 920, easing: Easing.bezier(0.55, 0, 0.2, 1) })
    );

    // Mờ hoàn toàn ở 220ms cuối khi lỗ bình gốm đã mở rộng vượt toàn bộ màn hình
    portalOpacity.value = withDelay(
      940,
      withTiming(0, { duration: 220, easing: Easing.out(Easing.quad) }, (finished) => {
        if (finished) {
          runOnJS(onFinish)();
        }
      })
    );
  };

  useEffect(() => {
    let isMounted = true;

    // Kiểm tra OTA Update thông minh kết hợp tải trước dữ liệu Firestore Thông báo & Tài khoản
    const runSplashPreloader = async () => {
      const startTime = Date.now();
      try {
        // Xác định ID tài khoản người dùng ngay lập tức từ Auth hoặc bộ nhớ phiên
        let targetUid: string | undefined = auth.currentUser?.uid;
        if (!targetUid) {
          try {
            const rawSession = await AsyncStorage.getItem('tng_user_session');
            if (rawSession) {
              const parsed = JSON.parse(rawSession);
              if (parsed?.uid) targetUid = parsed.uid;
            }
          } catch {}
        }

        // Tải sẵn đồng thời ngay trong SplashScreen với timeout tối đa 2.2s để tuyệt đối không bị treo
        const timeoutPromise = new Promise((resolve) => setTimeout(resolve, 2200));
        const tasksPromise = Promise.allSettled([
          (async () => {
            if (!__DEV__ && Updates.isEnabled) {
              try {
                const update = await Updates.checkForUpdateAsync();
                if (update.isAvailable) {
                  if (isMounted) setDownloadingOta(true);
                  await Updates.fetchUpdateAsync();
                  await Updates.reloadAsync();
                }
              } catch (otaErr) {
                console.log('Lỗi kiểm tra OTA:', otaErr);
              }
            }
          })(),
          preloadNotificationFeed(targetUid).catch(() => []),
          targetUid ? refreshProfile().catch(() => null) : Promise.resolve(null),
          targetUid ? preloadAccountData(targetUid).catch(() => null) : Promise.resolve(null),
          targetUid ? getAllUserCoupons(targetUid).catch(() => null) : Promise.resolve(null),
        ]);

        await Promise.race([tasksPromise, timeoutPromise]);
      } catch (e) {
        console.log('Lỗi preload trong SplashScreen:', e);
      }

      // Đảm bảo thời gian hiển thị logo tối thiểu 420ms để hoạt ảnh mở mượt mà
      const elapsed = Date.now() - startTime;
      const remainingTime = Math.max(0, 420 - elapsed);
      setTimeout(() => {
        if (isMounted) setPreloadDone(true);
      }, remainingTime);
    };

    runSplashPreloader();

    // Fallback bảo vệ an toàn: Tự động thoát SplashScreen sau tối đa 4.8s nếu animation hoặc tác vụ bị nghẽn
    const fallbackTimer = setTimeout(() => {
      if (isMounted) {
        onFinish();
      }
    }, 4800);

    return () => {
      isMounted = false;
      clearTimeout(fallbackTimer);
    };
  }, []);

  // Chỉ bắt đầu zoom xuyên bình gốm khi cả Auth & Preload đã sẵn sàng (Trang chủ đã dựng sẵn phía sau)
  useEffect(() => {
    if (preloadDone && isReady) {
      startExitTransition();
    }
  }, [preloadDone, isReady]);

  const logoAnimatedStyle = useAnimatedStyle(() => ({
    opacity: logoOpacity.value,
    transform: [{ scale: logoScale.value }],
  }));

  const solidCoverStyle = useAnimatedStyle(() => ({
    opacity: solidCoverOpacity.value,
  }));

  const portalAnimatedStyle = useAnimatedStyle(() => ({
    opacity: portalOpacity.value,
    transform: [{ translateY: potCenterOffsetY }, { scale: portalScale.value }],
  }));

  return (
    <View
      style={styles.loadingContainer}
      pointerEvents={isExiting ? 'none' : 'auto'}
    >
      {/* Lớp mặt nạ cổng bình gốm (đục lỗ trong suốt chính giữa bình, zoom 28x xuyên thẳng vào trang chủ) */}
      <Animated.View
        style={[
          {
            position: 'absolute',
            width: canvasSize,
            height: canvasSize,
            alignItems: 'center',
            justifyContent: 'center',
          },
          portalAnimatedStyle,
        ]}
      >
        <Svg width={canvasSize} height={canvasSize} viewBox={`0 0 ${canvasSize} ${canvasSize}`}>
          <Defs>
            <Mask id="ceramic-pot-portal-mask">
              <Rect x="0" y="0" width={canvasSize} height={canvasSize} fill="#FFFFFF" />
              <G transform={`translate(${potOffset}, ${potOffset}) scale(${potScaleInCanvas})`}>
                <Path d={CERAMIC_POT_SILHOUETTE_PATH} fill="#000000" />
              </G>
            </Mask>
          </Defs>
          <Rect
            x="0"
            y="0"
            width={canvasSize}
            height={canvasSize}
            fill={splashBg}
            mask="url(#ceramic-pot-portal-mask)"
          />
          {/* Viền sáng mảnh ôm dáng bình gốm tạo chiều sâu lúc bắt đầu mở cổng */}
          <G transform={`translate(${potOffset}, ${potOffset}) scale(${potScaleInCanvas})`}>
            <Path
              d={CERAMIC_POT_SILHOUETTE_PATH}
              fill="none"
              stroke="rgba(255,255,255,0.45)"
              strokeWidth={1.6}
            />
          </G>
        </Svg>
      </Animated.View>

      {/* Lớp nền đặc + Logo đầy đủ khớp 1:1 với Native Splash Screen trước khi mở cổng */}
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: splashBg, alignItems: 'center', justifyContent: 'center' },
          solidCoverStyle,
        ]}
      />

      <Animated.Image
        source={require('../assets/images/LOGO_2_PNG.png')}
        style={[{ width: LOGO_SIZE, height: LOGO_SIZE }, logoAnimatedStyle]}
        resizeMode="contain"
      />

      {downloadingOta && (
        <View style={styles.otaProgressWrap}>
          <View style={styles.otaProgressBarContainer}>
            <View style={styles.otaProgressBarFill} />
          </View>
          <Text style={styles.otaProgressText}>Đang cập nhật phiên bản mới...</Text>
        </View>
      )}
    </View>
  );
}

// Cờ ghi nhớ đã hoàn thành splash trong phiên làm việc, tránh phát lại khi đổi cài đặt
let hasFinishedSplashOnce = false;

// Cổng bảo vệ xác thực (Auth Gate riêng biệt không gây re-render toàn bộ NavigationRoot)
function AuthGate() {
  const { user, userProfile, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const isAuth = Boolean(user || userProfile);

  useEffect(() => {
    if (loading) return;

    const inAuthGroup = pathname.startsWith('/auth');
    const inOnboarding =
      pathname === '/onboarding' ||
      pathname === '/setup-preferences' ||
      pathname === '/setup-permissions';
    const inPublicWebview = pathname === '/webview' || pathname.startsWith('/webview');

    // Cho phép xem Điều khoản sử dụng / Chính sách bảo mật qua WebView ngay cả khi chưa đăng nhập
    if (inPublicWebview) {
      return;
    }

    // Tối ưu hiệu năng: Khi người dùng đã đăng nhập và đang dùng các trang trong app,
    // bỏ qua kiểm tra AsyncStorage để không làm chậm thao tác chuyển trang.
    if (isAuth && !inAuthGroup && !inOnboarding) {
      return;
    }

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let rafId: number | null = null;

    const safeReplace = (target: any) => {
      if (cancelled) return;
      Keyboard.dismiss();
      // Hoãn replace 1 frame sau khi UIKit hoàn tất mount để tránh kẹt responder chain trên iOS NativeTabs
      rafId = requestAnimationFrame(() => {
        if (cancelled) return;
        timerId = setTimeout(() => {
          if (!cancelled) {
            router.replace(target);
          }
        }, 50);
      });
    };

    AsyncStorage.getItem('has_seen_onboarding').then((value) => {
      if (cancelled) return;
      const seenOnboarding = value === 'true' || isAuth;

      if (!seenOnboarding && !inOnboarding) {
        safeReplace('/onboarding');
      } else if (seenOnboarding && !isAuth && !inAuthGroup && !inOnboarding) {
        safeReplace('/auth/login');
      } else if (isAuth && (inAuthGroup || inOnboarding)) {
        safeReplace('/(tabs)');
      }
    });

    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [isAuth, loading, pathname]);

  return null;
}

function NavigationRoot() {
  const { loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    const cleanup = setupPushNotificationListeners(router);
    return () => {
      cleanup?.();
    };
  }, [router]);
  const [splashFinished, setSplashFinished] = useState(() => hasFinishedSplashOnce);
  const themeColors = useThemeColor();
  const isDark = checkIsDark(themeColors);

  const navigationTheme = useMemo(
    () => ({
      ...(isDark ? DarkTheme : DefaultTheme),
      colors: {
        ...(isDark ? DarkTheme.colors : DefaultTheme.colors),
        background: themeColors.background,
        card: themeColors.cardBackground,
        text: themeColors.textPrimary,
        border: themeColors.border,
      },
    }),
    [isDark, themeColors]
  );

  // Trên iOS: Dùng hoạt ảnh native UIKit 'default' mượt mà 120Hz, không delay và hỗ trợ swipe-back gốc.
  // Trên Android: Dùng 'fade' để chuyển trang mượt mà.
  const stackAnimation = Platform.OS === 'ios' ? 'default' : 'fade';

  return (
    <View style={{ flex: 1 }}>
      {!loading && (
        <ThemeProvider value={navigationTheme}>
          <AuthGate />
          <Stack
        screenOptions={{
          headerShown: false,
          headerTransparent: true,
          headerShadowVisible: false,
          headerTintColor: themeColors.textPrimary,
          headerTitleStyle: {
            fontSize: 17,
            fontWeight: '700',
            color: themeColors.textPrimary,
          },
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: themeColors.background },
          animation: stackAnimation,
          freezeOnBlur: false,
        }}
      >
        <Stack.Screen
          name="onboarding"
          options={{
            headerShown: false,
            gestureEnabled: false,
            animation: Platform.OS === 'ios' ? 'none' : 'fade',
          }}
        />
        <Stack.Screen
          name="setup-preferences"
          options={{
            headerShown: false,
            gestureEnabled: false,
            animation: stackAnimation,
          }}
        />
        <Stack.Screen
          name="setup-permissions"
          options={{
            headerShown: false,
            gestureEnabled: false,
            animation: stackAnimation,
          }}
        />
        {/* Trang Login riêng biệt, bắt buộc trước khi vào app */}
        <Stack.Screen
          name="auth/login"
          options={{
            headerShown: false,
            gestureEnabled: false,
            animation: Platform.OS === 'ios' ? 'none' : 'fade',
          }}
        />
        <Stack.Screen name="(tabs)" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="cart" options={{ animation: stackAnimation }} />
        <Stack.Screen name="product/[id]" options={{ animation: stackAnimation }} />
        <Stack.Screen name="checkout" options={{ animation: stackAnimation }} />
        <Stack.Screen name="order-success" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="edit-profile" options={{ animation: stackAnimation }} />
        <Stack.Screen
          name="search"
          options={{
            headerShown: false,
            headerTransparent: true,
            headerShadowVisible: false,
            headerTitle: '',
            headerTintColor: themeColors.textPrimary,
            animation: stackAnimation,
            headerSearchBarOptions: {
              placement: 'automatic',
              placeholder: 'Tìm kiếm sản phẩm...',
              tintColor: '#9C7156',
              textColor: themeColors.textPrimary,
              headerIconColor: '#9C7156',
              hintTextColor: themeColors.textSecondary,
              autoCapitalize: 'none',
              hideWhenScrolling: false,
            },
          }}
        />
        <Stack.Screen name="membership-privileges" options={{ animation: stackAnimation }} />
        <Stack.Screen name="points-history" options={{ animation: stackAnimation }} />
        <Stack.Screen name="vouchers" options={{ animation: stackAnimation }} />
        <Stack.Screen name="redeem-deals" options={{ animation: stackAnimation }} />
        <Stack.Screen name="points-intro" options={{ animation: stackAnimation }} />
        <Stack.Screen name="voucher-detail" options={{ animation: stackAnimation }} />
        <Stack.Screen name="order-detail" options={{ animation: stackAnimation }} />
        <Stack.Screen name="order-tracking" options={{ animation: stackAnimation }} />

        {/* WebView: mở từ dưới lên */}
        <Stack.Screen
          name="webview"
          options={{
            gestureEnabled: true,
            animation: 'slide_from_bottom',
          }}
        />
        
        {/* Trang chi tiết thông báo riêng biệt */}
        <Stack.Screen
          name="notification-detail"
          options={{
            animation: stackAnimation,
          }}
        />

        {/* Trang đổi mật khẩu */}
        <Stack.Screen
          name="change-password"
          options={{
            animation: stackAnimation,
          }}
        />

        {/* Trang Flash Sale mới */}
        <Stack.Screen
          name="flash-sale"
          options={{
            animation: stackAnimation,
          }}
        />
      </Stack>
        </ThemeProvider>
      )}

      {/* Lớp phủ Splash Screen phóng xuyên qua chính giữa bình gốm lộ trang chủ phía sau */}
      {!splashFinished && (
        <AnimatedAppSplash
          isReady={!loading}
          onFinish={() => {
            hasFinishedSplashOnce = true;
            setSplashFinished(true);
          }}
        />
      )}
    </View>
  );
}

function AppLockGuard({ children }: { children: React.ReactNode }) {
  // Biometric Quick Login (Sign Key): Không can thiệp chặn màn hình bằng lock container,
  // chỉ dùng sinh trắc học để xác thực và đăng nhập nhanh ở trang Login
  return <>{children}</>;
}

function AppWrapper() {
  const themeColors = useThemeColor();
  const isDark = checkIsDark(themeColors);

  return (
    <View style={[styles.rootContainer, { backgroundColor: themeColors.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <AppLockGuard>
        <NavigationRoot />
      </AppLockGuard>
      <InAppNotificationBanner />
      <NetworkOverlay />
    </View>
  );
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
    ElleGaborStd: require('../assets/fonts/ElleGaborStd-Light.ttf'),
    'ElleGaborStd-Light': require('../assets/fonts/ElleGaborStd-Light.ttf'),
    ...Ionicons.font,
  });

  useEffect(() => {
    if (error) {
      console.warn('Lỗi tải fonts:', error);
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [error]);

  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [loaded]);

  // Fallback an toàn trên iOS: nếu fonts mất quá nhiều thời gian hoặc Expo native splash chưa tắt,
  // tự động tắt native splash sau 2.5s để không bị treo màn hình trắng/logo gốc
  useEffect(() => {
    const safetyHideTimer = setTimeout(() => {
      SplashScreen.hideAsync().catch(() => {});
    }, 2500);
    return () => clearTimeout(safetyHideTimer);
  }, []);

  useEffect(() => {
    const cleanup = initMemoryManager();
    return () => {
      cleanup?.();
    };
  }, []);

  if (!loaded) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <SettingsProvider>
        <AuthProvider>
          <CartProvider>
            <WishlistProvider>
              <NotificationBadgeProvider>
                <RealtimeDataProvider>
                  <DialogProvider>
                    <AppWrapper />
                    <ForceUpdateChecker />
                    <AppMaintenanceGate />
                    <AppPresenceTracker />
                  </DialogProvider>
                </RealtimeDataProvider>
              </NotificationBadgeProvider>
            </WishlistProvider>
          </CartProvider>
        </AuthProvider>
      </SettingsProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  loadingContainer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 9999,
    elevation: 9999,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  otaProgressWrap: {
    position: 'absolute',
    bottom: 50,
    alignItems: 'center',
    width: '80%',
    maxWidth: 260,
  },
  otaProgressBarContainer: {
    width: '100%',
    height: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    borderRadius: 2,
    overflow: 'hidden',
    marginBottom: 10,
  },
  otaProgressBarFill: {
    width: '100%',
    height: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 2,
  },
  otaProgressText: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.9)',
    letterSpacing: 0.3,
  },
  lockContainer: {
    flex: 1,
    backgroundColor: '#FAF8F5',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  lockTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#2D3B34',
    marginBottom: 8,
  },
  lockSub: {
    fontSize: 14,
    color: '#7A827E',
    marginBottom: 40,
  },
  unlockBtn: {
    backgroundColor: '#2D3B34',
    paddingHorizontal: 40,
    paddingVertical: 14,
    borderRadius: 24,
  },
  unlockBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 16,
  },
});
