import React, { useMemo, useState, useEffect } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as FileSystem from 'expo-file-system/legacy';
import { useNotificationBadge } from '../../src/context/NotificationBadgeContext';
import { useSettings } from '../../src/context/SettingsContext';
import { useThemeColor, checkIsDark } from '../../src/constants/theme';
import { useAuth } from '../../src/context/AuthContext';
import {
  getCheckInUiState,
  subscribeCheckInChange,
  isLocallyCheckedInToday,
} from '../../src/services/rewardService';
import { CircularAvatarProcessor, getAvatarHash } from '../../src/components/CircularAvatarProcessor';

export default function TabLayout() {
  const router = useRouter();
  const Colors = useThemeColor();
  const isDark = checkIsDark(Colors);
  const { unreadCount } = useNotificationBadge();
  const { t } = useSettings();
  const { user, userProfile } = useAuth();
  const [checkInVersion, setCheckInVersion] = useState(0);

  useEffect(() => {
    return subscribeCheckInChange(() => {
      setCheckInVersion((v) => v + 1);
    });
  }, []);

  // Hiện badge số 1 trên tab Ưu đãi khi tài khoản chưa điểm danh hôm nay (tự ẩn ngay lập tức sau khi điểm danh)
  const hasPendingCheckIn = useMemo(() => {
    if (!user) return false;
    if (isLocallyCheckedInToday(user.uid) || isLocallyCheckedInToday(userProfile?.uid)) {
      return false;
    }
    return !getCheckInUiState(userProfile).checkedInToday;
  }, [user, userProfile, checkInVersion]);

  // Avatar đồng bộ từ tài khoản người dùng: khi đổi avatar sẽ tự động cập nhật
  const avatarUrl =
    (userProfile?.photoURL && userProfile.photoURL.trim()) ||
    (userProfile?.avatar && userProfile.avatar.trim()) ||
    (user?.photoURL && user.photoURL.trim()) ||
    null;

  const [circularAvatarUri, setCircularAvatarUri] = useState<string | null>(null);
  const [canRunAvatarProcessor, setCanRunAvatarProcessor] = useState(false);

  // Hoãn khởi chạy WebView cắt avatar 1.5s để tránh tranh chấp luồng JS/WKWebView lúc mới mở app
  useEffect(() => {
    const tId = setTimeout(() => setCanRunAvatarProcessor(true), 1500);
    return () => clearTimeout(tId);
  }, []);

  // Đọc file avatar hình tròn đã cache sẵn trong bộ nhớ đệm
  useEffect(() => {
    if (!avatarUrl) {
      setCircularAvatarUri(null);
      return;
    }
    const hash = getAvatarHash(avatarUrl);
    const target = `${FileSystem.cacheDirectory}avatar_circle_${hash}.png`;
    FileSystem.getInfoAsync(target)
      .then((info) => {
        if (info.exists) {
          setCircularAvatarUri(target);
        }
      })
      .catch(() => {});
  }, [avatarUrl]);

  // Chỉ dùng activeAvatar khi đã có ảnh tròn được xử lý (tránh lỗi hiển thị icon ảnh vuông thô ráp trên Android và iOS)
  const activeAvatar = circularAvatarUri;

  const profileAvatarSource = useMemo(() => {
    if (!activeAvatar) return null;
    return {
      default: { uri: activeAvatar, width: 28, height: 28 },
      selected: { uri: activeAvatar, width: 28, height: 28 },
    };
  }, [activeAvatar]);

  return (
    <>
      <NativeTabs
        tintColor="#9C7156"
        backgroundColor={Colors.background}
        blurEffect={isDark ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight'}
        indicatorColor={isDark ? '#2B2928' : '#E8CCB2'}
        iconColor={{
          default: isDark ? '#9E968D' : '#6E665D',
          selected: '#9C7156',
        }}
        labelStyle={{
          default: {
            color: isDark ? '#9E968D' : '#6E665D',
            fontSize: 11,
            fontWeight: '600',
          },
          selected: {
            color: '#9C7156',
            fontSize: 11,
            fontWeight: '700',
          },
        }}
        rippleColor={isDark ? 'rgba(232, 204, 178, 0.15)' : 'rgba(156, 113, 86, 0.12)'}
        shadowColor={isDark ? 'transparent' : 'rgba(0, 0, 0, 0.06)'}
        disableTransparentOnScrollEdge={true}
        badgeBackgroundColor="#9C7156"
        badgeTextColor="#FFFFFF"
        minimizeBehavior="automatic"
        labelVisibilityMode="labeled"
      >
        {/* 1. Trang chủ: icon ngôi nhà đặc bo góc mềm mại, không ô cửa (đồng bộ iOS & Android) */}
        <NativeTabs.Trigger name="(home)" accessibilityLabel={t('home')}>
          <NativeTabs.Trigger.Label>{t('home') || 'Trang chủ'}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            src={require('../../assets/icons/tabler/tabler_home_filled.png')}
            renderingMode="template"
          />
        </NativeTabs.Trigger>

        {/* 2. Danh mục: icon bình gốm đặc mô phỏng logo Tiệm Nhà Gốm */}
        <NativeTabs.Trigger name="products" accessibilityLabel={t('categories')}>
          <NativeTabs.Trigger.Label>{t('categories') || 'Danh mục'}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            src={require('../../assets/icons/tabler/tabler_category_logo_filled.png')}
            renderingMode="template"
          />
        </NativeTabs.Trigger>

        {/* 3. Ưu đãi: icon đặc (filled) + badge dot nhắc điểm danh hằng ngày */}
        <NativeTabs.Trigger name="deals" accessibilityLabel={t('deals')}>
          <NativeTabs.Trigger.Label>{t('deals') || 'Ưu đãi'}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            src={<NativeTabs.Trigger.VectorIcon family={Ionicons} name="pricetag" />}
            renderingMode="template"
          />
          <NativeTabs.Trigger.Badge hidden={!hasPendingCheckIn}>
            {hasPendingCheckIn ? '1' : undefined}
          </NativeTabs.Trigger.Badge>
        </NativeTabs.Trigger>

        {/* 4. Thông báo: icon đặc (filled) với badge số lượng chưa đọc */}
        <NativeTabs.Trigger name="notifications-tab" accessibilityLabel={t('notifications') || 'Thông báo'}>
          <NativeTabs.Trigger.Label>{t('notifications') || 'Thông báo'}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            src={<NativeTabs.Trigger.VectorIcon family={Ionicons} name="notifications" />}
            renderingMode="template"
          />
          {unreadCount > 0 && (
            <NativeTabs.Trigger.Badge>{unreadCount > 99 ? '99+' : String(unreadCount)}</NativeTabs.Trigger.Badge>
          )}
        </NativeTabs.Trigger>

        {/* 5. Tài khoản: avatar tròn khi đã đăng nhập có ảnh, hoặc icon person đặc */}
        <NativeTabs.Trigger
          name="profile"
          accessibilityLabel={t('profile')}
          unstable_nativeProps={
            profileAvatarSource
              ? {
                  android: {
                    icon: {
                      type: 'imageSource',
                      imageSource: profileAvatarSource.default,
                      tinting: 'original',
                    },
                    selectedIcon: {
                      type: 'imageSource',
                      imageSource: profileAvatarSource.selected,
                      tinting: 'original',
                    },
                  },
                }
              : undefined
          }
        >
          <NativeTabs.Trigger.Label>{t('profile') || 'Tài khoản'}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            src={
              profileAvatarSource
                ? profileAvatarSource
                : <NativeTabs.Trigger.VectorIcon family={Ionicons} name="person" />
            }
            renderingMode={profileAvatarSource ? 'original' : 'template'}
          />
        </NativeTabs.Trigger>
      </NativeTabs>

      {/* Headless processor cắt ảnh tròn và viền men gốm #E8CCB2 trong suốt anti-aliased */}
      {canRunAvatarProcessor && (
        <CircularAvatarProcessor avatarUrl={avatarUrl} onProcessed={setCircularAvatarUri} />
      )}
    </>
  );
}
