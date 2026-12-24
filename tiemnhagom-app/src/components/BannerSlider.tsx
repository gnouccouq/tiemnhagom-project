// src/components/BannerSlider.tsx
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Dimensions,
  useWindowDimensions,
  TouchableOpacity,
  Animated,
  Easing,
  NativeSyntheticEvent,
  NativeScrollEvent,
  AppState,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useFocusEffect, usePathname } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useThemeColor } from '../constants/theme';
import { BannerSlide, getHeroBannerConfig } from '../services/productService';
import { useSettings } from '../context/SettingsContext';
import { getLocalCachedVideoUri, cacheVideoOffline } from '../utils/videoCacheManager';
import { LiquidGlass } from './LiquidGlass';
import { ScalePressable } from './ScalePressable';
import { BlurButton } from './BlurButton';

const { width: INITIAL_WIDTH, height: INITIAL_HEIGHT } = Dimensions.get('window');

// Phần bù 24px trùng với marginTop: -24 của mainContentSheet để banner/video phủ kín 100% toàn màn hình (cả tỷ lệ iPhone & 9:16)
export const HERO_BANNER_OVERLAP = 24;
export const HERO_BANNER_HEIGHT = INITIAL_HEIGHT + HERO_BANNER_OVERLAP;

const localFallbackVideo = require('../../assets/videos/video_banner_xmas.mp4');

// Dot chuyển trạng thái mượt bằng spring animation độc lập (không ảnh hưởng native scrollX 60-120fps)
const BannerDot = React.memo(({ isActive, onPress }: { isActive: boolean; onPress: () => void }) => {
  const anim = useRef(new Animated.Value(isActive ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(anim, {
      toValue: isActive ? 1 : 0,
      stiffness: 260,
      damping: 24,
      mass: 0.75,
      useNativeDriver: false,
    }).start();
  }, [isActive, anim]);

  const width = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [7, 24],
  });

  const opacity = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.45, 1],
  });

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      hitSlop={{ top: 12, bottom: 12, left: 6, right: 6 }}
    >
      <Animated.View style={[styles.dotBase, { width, opacity }]} />
    </TouchableOpacity>
  );
});

interface BannerSliderProps {
  onBannerPress?: (slide: BannerSlide) => void;
  onExplorePress?: () => void;
  scrollY?: number;
  containerHeight?: number;
}

export const BannerSlider: React.FC<BannerSliderProps> = ({
  onBannerPress,
  onExplorePress,
  scrollY,
  containerHeight,
}) => {
  const { width: SCREEN_WIDTH, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Dùng containerHeight đo thực tế từ viewport (khớp 100% cả Android 9:16 và iPhone)
  const bannerHeight = containerHeight || (windowHeight + HERO_BANNER_OVERLAP);
  // Đặt cụm nút điều khiển & nút Khám phá sát gọn phía trên thanh Bottom Tab Bar
  // Android: viewport kết thúc ngay trên Bottom Tab Bar -> chỉ cần bù HERO_BANNER_OVERLAP + 14px
  // iOS: NativeTabs nổi phía trên viewport -> cộng insets.bottom + 64px
  const controlsBottom =
    Platform.OS === 'android'
      ? HERO_BANNER_OVERLAP + 14
      : HERO_BANNER_OVERLAP + Math.max(insets.bottom, 16) + 64;
  const { t } = useSettings();
  const Colors = useThemeColor();
  const controlIconColor = Platform.OS === 'android' ? Colors.textPrimary : '#FFFFFF';

  // Hiệu ứng nhấp nhô nhẹ cho mũi tên "Khám phá" (100% Native Driver)
  const exploreBounce = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loopAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(exploreBounce, {
          toValue: 3.5,
          duration: 800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(exploreBounce, {
          toValue: 0,
          duration: 800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loopAnim.start();
    return () => loopAnim.stop();
  }, [exploreBounce]);
  const pathname = usePathname();
  const [slides, setSlides] = useState<BannerSlide[]>([]);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [hasValidVideo, setHasValidVideo] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const currentIndexRef = useRef(0);
  const scrollViewRef = useRef<any>(null);
  const autoPlayTimer = useRef<any>(null);

  // Mặc định ở chế độ 'image' trừ khi Firestore có cấu hình video hợp lệ
  const [bannerMode, setBannerMode] = useState<'image' | 'video'>('image');
  const [isPlaying, setIsPlaying] = useState(true);
  const userPausedRef = useRef(false);
  const lastVideoTapRef = useRef<number>(0);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isScreenFocusedRef = useRef(true);
  const scrollYRef = useRef(scrollY);
  scrollYRef.current = scrollY;
  const bannerModeRef = useRef(bannerMode);
  bannerModeRef.current = bannerMode;

  // Khởi tạo Video Player tự động chạy lặp (loop) và tắt tiếng (muted) mặc định
  const currentVideoSource = videoUrl ? { uri: videoUrl } : localFallbackVideo;
  const player = useVideoPlayer(currentVideoSource, (p) => {
    p.loop = true;
    p.muted = true;
    if (bannerMode === 'video') {
      p.play();
    }
  });

  // Animated value chạy 100% Native Driver (60-120fps trên UI/GPU thread) cho hiệu ứng mờ dần (crossfade)
  const scrollX = useRef(new Animated.Value(INITIAL_WIDTH)).current;
  const isDraggingRef = useRef(false);
  const loopResetTimer = useRef<any>(null);

  // Mảng lặp vô tận: [ảnh cuối, ...slides, ảnh đầu] khi có từ 2 ảnh trở lên
  const isLooping = slides.length > 1;
  const loopSlides: BannerSlide[] = isLooping
    ? [slides[slides.length - 1], ...slides, slides[0]]
    : slides;

  // Nạp cấu hình Banner và Video trực tiếp từ Firestore (settings/banners)
  useEffect(() => {
    let isMounted = true;
    getHeroBannerConfig().then(async (config) => {
      if (!isMounted) return;
      if (config.slides && config.slides.length > 0) {
        setSlides(config.slides);
        setActiveIndex(0);
        currentIndexRef.current = 0;
      }
      if (config.videoUrl) {
        setVideoUrl(config.videoUrl);
        setHasValidVideo(true);
        setBannerMode('video');
        bannerModeRef.current = 'video';

        // 1. Kiểm tra video đã tải offline trong máy chưa để phát tức thì 0ms (không cần tốn mạng load lại)
        const cachedLocalUri = await getLocalCachedVideoUri(config.videoUrl);
        const playUri = cachedLocalUri || config.videoUrl;

        // Dùng replaceAsync trên iOS để giải phóng main thread, chống khựng UI
        if (typeof (player as any).replaceAsync === 'function') {
          await (player as any).replaceAsync({ uri: playUri });
        } else {
          player.replace({ uri: playUri });
        }
        player.loop = true;
        player.muted = true;
        player.play();
        setIsPlaying(true);

        // 2. Nếu chưa có file offline trong máy, tự động tải ngầm vào máy người dùng
        if (!cachedLocalUri) {
          cacheVideoOffline(config.videoUrl, (downloadedUri) => {
            if (isMounted) {
              console.log('Đã tải xong video offline vào máy:', downloadedUri);
            }
          });
        }
      } else {
        setVideoUrl(null);
        setHasValidVideo(false);
        setBannerMode('image');
        bannerModeRef.current = 'image';
        try { player.pause(); } catch {}
        setIsPlaying(false);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [player]);

  const stopAutoPlay = () => {
    if (autoPlayTimer.current) {
      clearInterval(autoPlayTimer.current);
      autoPlayTimer.current = null;
    }
    if (loopResetTimer.current) {
      clearTimeout(loopResetTimer.current);
      loopResetTimer.current = null;
    }
  };

  const snapToLoopIndex = useCallback(
    (realIndex: number) => {
      const targetX = (realIndex + 1) * SCREEN_WIDTH;
      scrollViewRef.current?.scrollTo({ x: targetX, animated: false });
      scrollX.setValue(targetX);
      currentIndexRef.current = realIndex;
      setActiveIndex(realIndex);
    },
    [SCREEN_WIDTH, scrollX]
  );

  const startAutoPlay = () => {
    stopAutoPlay();
    if (slides.length > 1 && bannerMode === 'image') {
      autoPlayTimer.current = setInterval(() => {
        const currentReal = currentIndexRef.current;
        const nextReal = (currentReal + 1) % slides.length;
        const targetLoopIdx = currentReal === slides.length - 1 ? slides.length + 1 : nextReal + 1;
        currentIndexRef.current = nextReal;
        setActiveIndex(nextReal);
        scrollViewRef.current?.scrollTo({ x: targetLoopIdx * SCREEN_WIDTH, animated: true });

        // Nếu vừa trượt từ ảnh cuối sang bản sao ảnh đầu -> âm thầm đưa về vị trí thật (index 1)
        if (targetLoopIdx === slides.length + 1) {
          loopResetTimer.current = setTimeout(() => {
            scrollViewRef.current?.scrollTo({ x: SCREEN_WIDTH, animated: false });
            scrollX.setValue(SCREEN_WIDTH);
          }, 420);
        }
      }, 4500);
    }
  };

  // Đặt vị trí ban đầu ở slide thật đầu tiên (loop index 1) khi nạp ảnh hoặc chuyển sang chế độ Ảnh
  useEffect(() => {
    if (bannerMode === 'image' && slides.length > 1) {
      const targetX = (currentIndexRef.current + 1) * SCREEN_WIDTH;
      scrollX.setValue(targetX);
      const raf = requestAnimationFrame(() => {
        scrollViewRef.current?.scrollTo({ x: targetX, animated: false });
      });
      return () => cancelAnimationFrame(raf);
    } else if (bannerMode === 'image' && slides.length === 1) {
      scrollX.setValue(0);
    }
  }, [bannerMode, slides.length, SCREEN_WIDTH, scrollX]);

  // Tự động chuyển slide khi ở chế độ 'image'
  useEffect(() => {
    if (slides.length <= 1 || bannerMode === 'video') {
      stopAutoPlay();
      return;
    }
    startAutoPlay();
    return () => {
      stopAutoPlay();
    };
  }, [slides.length, bannerMode]);

  // 1. Tự động dừng video khi người dùng chuyển sang trang khác hoặc tab khác (React Navigation Blur)
  useFocusEffect(
    useCallback(() => {
      isScreenFocusedRef.current = true;
      if (bannerModeRef.current === 'video') {
        if ((scrollYRef.current === undefined || scrollYRef.current <= 140) && !userPausedRef.current) {
          try {
            player.play();
            setIsPlaying(true);
          } catch (e) {}
        }
      } else {
        startAutoPlay();
      }

      return () => {
        isScreenFocusedRef.current = false;
        try {
          if (player) {
            player.pause();
            setIsPlaying(false);
          }
        } catch (e) {}
        stopAutoPlay();
      };
    }, [player])
  );

  // 2. Theo dõi route pathname tức thời: Khi pathname không còn ở trang chủ -> dừng video ngay lập tức
  useEffect(() => {
    const isHome = pathname === '/' || pathname === '' || pathname === '/(tabs)' || pathname === '/(tabs)/';
    if (!isHome) {
      isScreenFocusedRef.current = false;
      try {
        if (player && player.playing) {
          player.pause();
          setIsPlaying(false);
        }
      } catch (e) {}
      stopAutoPlay();
    }
  }, [pathname, player]);

  // 3. Theo dõi trạng thái ứng dụng (AppState): Khi chuyển sang app khác hoặc tắt màn hình -> dừng video
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState !== 'active') {
        try {
          if (player) {
            player.pause();
            setIsPlaying(false);
          }
        } catch (e) {}
        stopAutoPlay();
      } else {
        if (isScreenFocusedRef.current && bannerModeRef.current === 'video') {
          if ((scrollYRef.current === undefined || scrollYRef.current <= 140) && !userPausedRef.current) {
            try {
              player.play();
              setIsPlaying(true);
            } catch (e) {}
          }
        } else if (isScreenFocusedRef.current && bannerModeRef.current === 'image') {
          startAutoPlay();
        }
      }
    });

    return () => {
      subscription.remove();
    };
  }, [player]);

  // 4. Tự động dừng video khi người dùng cuộn xuống xem sản phẩm & phát lại khi cuộn về đầu trang
  useEffect(() => {
    if (scrollY === undefined || !player) return;
    if (!isScreenFocusedRef.current) return;

    if (bannerMode === 'video') {
      if (scrollY > 180) {
        // Lướt xuống dưới xem sản phẩm -> tự động dừng video
        if (player.playing) {
          player.pause();
          setIsPlaying(false);
        }
      } else if (scrollY <= 140) {
        // Lướt lên lại đầu trang -> tự động phát tiếp video nếu chưa bị bấm dừng thủ công
        if (!player.playing && !userPausedRef.current) {
          player.play();
          setIsPlaying(true);
        }
      }
    }
  }, [scrollY, bannerMode, player]);

  // Chuyển đổi qua lại giữa Ảnh và Video
  const handleModeChange = (mode: 'image' | 'video') => {
    if (mode === bannerMode) return;
    setBannerMode(mode);
    if (mode === 'video') {
      stopAutoPlay();
      userPausedRef.current = false;
      player.play();
      setIsPlaying(true);
    } else {
      player.pause();
      setIsPlaying(false);
      startAutoPlay();
    }
  };

  const handleToggleMode = () => {
    const nextMode = bannerMode === 'video' ? 'image' : 'video';
    handleModeChange(nextMode);
  };

  // Dọn dẹp timer tap khi unmount
  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
    };
  }, []);

  // Tạm dừng / Tiếp tục phát video
  const togglePlayPause = () => {
    if (player.playing) {
      player.pause();
      setIsPlaying(false);
      userPausedRef.current = true;
    } else {
      player.play();
      setIsPlaying(true);
      userPausedRef.current = false;
    }
  };

  // Cơ chế chạm trên video: Tap 1 lần -> Tạm dừng / Phát tiếp; Tap 2 lần -> Chuyển sang slider ảnh
  const handleVideoSurfacePress = () => {
    const now = Date.now();
    const DOUBLE_TAP_DELAY = 260;

    if (now - lastVideoTapRef.current < DOUBLE_TAP_DELAY) {
      // Tap lần 2 trong ngưỡng -> hủy pause và chuyển ngay sang slider ảnh
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastVideoTapRef.current = 0;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      if (slides.length > 0) {
        handleModeChange('image');
      }
      return;
    }

    lastVideoTapRef.current = now;
    if (singleTapTimerRef.current) {
      clearTimeout(singleTapTimerRef.current);
    }
    singleTapTimerRef.current = setTimeout(() => {
      singleTapTimerRef.current = null;
      Haptics.selectionAsync().catch(() => {});
      togglePlayPause();
    }, DOUBLE_TAP_DELAY);
  };

  const onMomentumScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    isDraggingRef.current = false;
    const loopIdx = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);

    if (isLooping) {
      if (loopIdx <= 0) {
        // Đã lướt qua bên trái ảnh đầu -> quay vòng mượt về ảnh cuối
        snapToLoopIndex(slides.length - 1);
      } else if (loopIdx >= slides.length + 1) {
        // Đã lướt hết ảnh cuối -> quay vòng mượt về ảnh đầu tiên
        snapToLoopIndex(0);
      } else {
        const realIdx = loopIdx - 1;
        setActiveIndex(realIdx);
        currentIndexRef.current = realIdx;
      }
    } else if (loopIdx >= 0 && loopIdx < slides.length) {
      setActiveIndex(loopIdx);
      currentIndexRef.current = loopIdx;
    }
    startAutoPlay();
  };

  const handleDotPress = (index: number) => {
    setActiveIndex(index);
    currentIndexRef.current = index;
    const targetLoopIdx = isLooping ? index + 1 : index;
    scrollViewRef.current?.scrollTo({ x: targetLoopIdx * SCREEN_WIDTH, animated: true });
    startAutoPlay();
  };

  return (
    <View style={[styles.container, { width: SCREEN_WIDTH, height: bannerHeight }]}>
      {/* ================= 0. LỚP VIDEO BANNER CHẠY LOOP (MẶC ĐỊNH) ================= */}
      {bannerMode === 'video' && (
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              zIndex: 10,
            },
          ]}
          pointerEvents="box-none"
        >
          <TouchableOpacity
            activeOpacity={0.96}
            onPress={handleVideoSurfacePress}
            style={StyleSheet.absoluteFill}
          >
            <VideoView
              style={StyleSheet.absoluteFill}
              player={player}
              nativeControls={false}
              contentFit="cover"
              allowsPictureInPicture={false}
              allowsVideoFrameAnalysis={false}
            />
            {!isPlaying && (
              <View style={styles.pausedCenterOverlay} pointerEvents="none">
                <View style={styles.pausedCenterPill}>
                  <Ionicons name="play" size={28} color="#FFFFFF" style={{ marginLeft: 3 }} />
                </View>
              </View>
            )}
          </TouchableOpacity>
        </View>
      )}

      {/* ================= 1. LỚP ẢNH CROSSFADE MỜ DẦN (CHẠY 100% NATIVE DRIVER 60-120FPS) ================= */}
      {bannerMode === 'image' && (
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              zIndex: 5,
            },
          ]}
          pointerEvents="none"
        >
          {slides.map((item, index) => {
            const bannerSource =
              item.mobileImageUrl && item.mobileImageUrl.trim() !== ''
                ? item.mobileImageUrl
                : item.imageUrl;

            const n = slides.length;
            let opacity: Animated.AnimatedInterpolation<number> | number = 1;

            if (n === 2) {
              opacity = scrollX.interpolate({
                inputRange: [0, SCREEN_WIDTH, 2 * SCREEN_WIDTH, 3 * SCREEN_WIDTH],
                outputRange: index === 0 ? [0, 1, 0, 1] : [1, 0, 1, 0],
                extrapolate: 'clamp',
              });
            } else if (n >= 3) {
              if (index === 0) {
                opacity = scrollX.interpolate({
                  inputRange: [0, SCREEN_WIDTH, 2 * SCREEN_WIDTH, n * SCREEN_WIDTH, (n + 1) * SCREEN_WIDTH],
                  outputRange: [0, 1, 0, 0, 1],
                  extrapolate: 'clamp',
                });
              } else if (index === n - 1) {
                opacity = scrollX.interpolate({
                  inputRange: [0, SCREEN_WIDTH, (n - 1) * SCREEN_WIDTH, n * SCREEN_WIDTH, (n + 1) * SCREEN_WIDTH],
                  outputRange: [1, 0, 0, 1, 0],
                  extrapolate: 'clamp',
                });
              } else {
                opacity = scrollX.interpolate({
                  inputRange: [index * SCREEN_WIDTH, (index + 1) * SCREEN_WIDTH, (index + 2) * SCREEN_WIDTH],
                  outputRange: [0, 1, 0],
                  extrapolate: 'clamp',
                });
              }
            }

            return (
              <Animated.View
                key={item.id || String(index)}
                renderToHardwareTextureAndroid={true}
                style={[
                  StyleSheet.absoluteFill,
                  {
                    opacity,
                    zIndex: index,
                  },
                ]}
              >
                <Image
                  source={{ uri: bannerSource }}
                  style={styles.bannerImage}
                  contentFit="cover"
                  transition={0}
                  priority={index === 0 ? 'high' : 'normal'}
                  cachePolicy="memory-disk"
                  recyclingKey={bannerSource}
                  allowDownscaling={true}
                  decodeFormat={Platform.OS === 'android' ? 'rgb' : 'argb'}
                />
              </Animated.View>
            );
          })}
        </View>
      )}

      {/* ================= 2. LỚP CỬ CHỈ LƯỚT TAY NATIVE PAGING (useNativeDriver: true, LẶP VÔ TẬN) ================= */}
      {bannerMode === 'image' && (
        <Animated.ScrollView
          ref={scrollViewRef}
          horizontal
          pagingEnabled
          nestedScrollEnabled={true}
          directionalLockEnabled={true}
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16}
          bounces={false}
          overScrollMode="never"
          contentOffset={{ x: isLooping ? SCREEN_WIDTH : 0, y: 0 }}
          onScrollBeginDrag={() => {
            isDraggingRef.current = true;
            stopAutoPlay();
          }}
          onScrollEndDrag={(e) => {
            const offsetX = e.nativeEvent.contentOffset.x;
            const velocityX = e.nativeEvent.velocity?.x ?? 0;
            const nearestIdx = Math.round(offsetX / SCREEN_WIDTH);
            // Chỉ xử lý khi ngón tay đã dừng hẳn đúng mép trang (không có quán tính)
            if (Math.abs(velocityX) < 0.05 && Math.abs(offsetX - nearestIdx * SCREEN_WIDTH) < 2) {
              if (isLooping) {
                if (nearestIdx <= 0) snapToLoopIndex(slides.length - 1);
                else if (nearestIdx >= slides.length + 1) snapToLoopIndex(0);
                else {
                  setActiveIndex(nearestIdx - 1);
                  currentIndexRef.current = nearestIdx - 1;
                }
              }
              setTimeout(() => {
                isDraggingRef.current = false;
              }, 80);
              startAutoPlay();
            }
          }}
          onMomentumScrollEnd={onMomentumScrollEnd}
          onScroll={Animated.event(
            [{ nativeEvent: { contentOffset: { x: scrollX } } }],
            { useNativeDriver: true }
          )}
          style={[StyleSheet.absoluteFill, { zIndex: 6 }]}
          contentContainerStyle={{ width: SCREEN_WIDTH * Math.max(loopSlides.length, 1), height: bannerHeight }}
        >
          {loopSlides.map((item, loopIdx) => (
            <TouchableOpacity
              key={`touch_${item.id || 's'}_${loopIdx}`}
              style={[styles.touchSlide, { width: SCREEN_WIDTH, height: bannerHeight }]}
              activeOpacity={1}
              delayPressIn={60}
              onPress={() => {
                if (!isDraggingRef.current) {
                  onBannerPress?.(item);
                }
              }}
            />
          ))}
        </Animated.ScrollView>
      )}

      {/* ================= 3B. LỚP PHỦ MỜ ĐÁY NHẸ GIÚP DOT & NÚT KHÁM PHÁ NỔI BẬT ================= */}
      <LinearGradient
        colors={['transparent', 'rgba(0,0,0,0.22)', 'rgba(0,0,0,0.52)']}
        locations={[0, 0.55, 1]}
        style={[styles.bottomVignette, { height: controlsBottom + 90 }]}
        pointerEvents="none"
      />

      {/* ================= 4. DẤU CHẤM CHUYỂN SLIDE (Ở GIỮA - TRÊN NÚT KHÁM PHÁ) ================= */}
      {bannerMode === 'image' && slides.length > 1 && (
        <View style={[styles.dotsWrap, { bottom: controlsBottom + 40 }]}>
          {slides.map((_, i) => (
            <BannerDot
              key={i}
              isActive={i === activeIndex}
              onPress={() => handleDotPress(i)}
            />
          ))}
        </View>
      )}

      {/* ================= 4B. CHỮ "KHÁM PHÁ" Ở TRÊN, MŨI TÊN BÊN DƯỚI (TỐI GIẢN KHÔNG KHUNG) ================= */}
      <View
        style={[styles.exploreWrap, { bottom: controlsBottom - 2 }]}
        pointerEvents="box-none"
      >
        <TouchableOpacity
          style={styles.explorePillBtn}
          activeOpacity={0.75}
          onPress={onExplorePress}
          hitSlop={{ top: 8, bottom: 10, left: 24, right: 24 }}
          accessibilityLabel={t('exploreHint') || 'Khám phá'}
        >
          <Text style={styles.exploreText}>
            {(t('exploreHint') || 'Khám phá').toUpperCase()}
          </Text>
          <Animated.View style={{ transform: [{ translateY: exploreBounce }] }}>
            <Ionicons name="chevron-down" size={16} color="#FFFFFF" />
          </Animated.View>
        </TouchableOpacity>
      </View>

      {/* ================= 5. NÚT TRÒN TẠM DỪNG / TIẾP TỤC (Ở TRÊN NÚT ĐỔI ẢNH/VIDEO) ================= */}
      {bannerMode === 'video' && (
        <BlurButton
          style={styles.circleBtnInner}
          containerStyle={[styles.circleBtnWrapRightTop, { bottom: controlsBottom + 50 }]}
          onPress={togglePlayPause}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          accessibilityLabel={
            isPlaying
              ? (t('pauseVideo') || 'Tạm dừng video')
              : (t('resumeVideo') || 'Tiếp tục phát video')
          }
        >
          <Ionicons
            name={isPlaying ? 'pause' : 'play'}
            size={18}
            color={controlIconColor}
            style={!isPlaying ? { marginLeft: 2 } : undefined}
          />
        </BlurButton>
      )}

      {/* ================= 6. NÚT CHUYỂN ĐỔI CHẾ ĐỘ TRÒN (GÓC PHẢI DƯỚI - CHỈ HIỂN THỊ KHI CÓ VIDEO CẤU HÌNH TỪ ADMIN) ================= */}
      {hasValidVideo && (
        <BlurButton
          style={styles.circleBtnInner}
          containerStyle={[styles.circleBtnWrapRight, { bottom: controlsBottom }]}
          onPress={handleToggleMode}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          accessibilityLabel={
            bannerMode === 'video'
              ? (t('bannerModeImage') || 'Chuyển sang xem ảnh')
              : (t('bannerModeVideo') || 'Chuyển sang xem video')
          }
        >
          <Ionicons
            name={bannerMode === 'video' ? 'images-outline' : 'videocam'}
            size={20}
            color={controlIconColor}
          />
        </BlurButton>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: INITIAL_WIDTH,
    height: HERO_BANNER_HEIGHT,
    position: 'relative',
    backgroundColor: '#000000',
    overflow: 'hidden',
  },
  touchSlide: {
    width: INITIAL_WIDTH,
    height: HERO_BANNER_HEIGHT,
  },
  bannerImage: {
    width: '100%',
    height: '100%',
  },
  pausedCenterOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pausedCenterPill: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Nút tròn Tạm dừng / Tiếp tục ở trên nút chuyển đổi chế độ
  circleBtnWrapRightTop: {
    position: 'absolute',
    bottom: 84,
    right: 16,
    zIndex: 99,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 5,
    elevation: 8,
  },
  dotsWrap: {
    position: 'absolute',
    bottom: 34,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    zIndex: 20,
  },
  dotBase: {
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.5,
    shadowRadius: 3,
    elevation: 4,
  },
  bottomVignette: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 15,
  },
  exploreWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 22,
  },
  explorePillBtn: {
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
    paddingHorizontal: 14,
    paddingVertical: 2,
  },
  exploreText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1.4,
    textShadowColor: 'rgba(0, 0, 0, 0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  // Nút tròn âm thanh bên trái (Liquid Glass 40x40 tròn)
  circleBtnWrapLeft: {
    position: 'absolute',
    bottom: 34,
    left: 16,
    zIndex: 99,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 5,
    elevation: 8,
  },
  // Nút tròn chuyển đổi bên phải (Liquid Glass 40x40 tròn)
  circleBtnWrapRight: {
    position: 'absolute',
    bottom: 34,
    right: 16,
    zIndex: 99,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 5,
    elevation: 8,
  },
  circleBtnInner: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
