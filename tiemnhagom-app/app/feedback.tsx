import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StatusBar,
  Switch,
  Platform,
  ActivityIndicator,
  KeyboardAvoidingView,
  Dimensions,
  PixelRatio,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Device from 'expo-device';
import NetInfo from '@react-native-community/netinfo';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../src/config/firebase';
import { Header } from '../src/components/Header';
import { FadingBottomBackdrop } from '../src/components/FadingBottomBackdrop';
import { useThemeColor } from '../src/constants/theme';
import { useSettings } from '../src/context/SettingsContext';
import { useAuth } from '../src/context/AuthContext';
import { useDialog } from '../src/context/DialogContext';
import { getFullAppVersionString, getOtaDetails } from '../src/utils/appVersion';
import { triggerHaptic, triggerNotificationHaptic, Haptics } from '../src/utils/haptics';

type FeedbackCategoryId = 'bug' | 'suggestion' | 'order' | 'other';

interface FeedbackCategoryOption {
  id: FeedbackCategoryId;
  labelKey: string;
  placeholderKey: string;
  adminLabel: string;
  icon: keyof typeof Ionicons.glyphMap;
}

const FEEDBACK_CATEGORIES: FeedbackCategoryOption[] = [
  {
    id: 'bug',
    labelKey: 'feedbackCatBug',
    placeholderKey: 'feedbackPlaceholderBug',
    adminLabel: 'Báo lỗi kỹ thuật',
    icon: 'bug',
  },
  {
    id: 'suggestion',
    labelKey: 'feedbackCatSuggestion',
    placeholderKey: 'feedbackPlaceholderSuggestion',
    adminLabel: 'Góp ý tính năng',
    icon: 'bulb',
  },
  {
    id: 'order',
    labelKey: 'feedbackCatOrder',
    placeholderKey: 'feedbackPlaceholderOrder',
    adminLabel: 'Vấn đề đơn hàng',
    icon: 'receipt',
  },
  {
    id: 'other',
    labelKey: 'feedbackCatOther',
    placeholderKey: 'feedbackPlaceholderOther',
    adminLabel: 'Phản hồi khác',
    icon: 'chatbubble-ellipses',
  },
];

const MAX_CONTENT_LENGTH = 1000;

export default function FeedbackScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const Colors = useThemeColor();
  const isDark = Colors.cardBackground !== '#FFFFFF';
  const styles = getStyles(Colors, isDark);
  const { t, language, fontSize, themeMode } = useSettings();
  const { user, userProfile } = useAuth();
  const dialog = useDialog();

  const [scrollY, setScrollY] = useState(0);
  const [category, setCategory] = useState<FeedbackCategoryId>('bug');
  const [content, setContent] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [attachDeviceInfo, setAttachDeviceInfo] = useState(true);
  const [networkInfo, setNetworkInfo] = useState<string>('...');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!contactName && (userProfile?.name || user?.displayName)) {
      setContactName(userProfile?.name || user?.displayName || '');
    }
    if (!contactInfo && (userProfile?.phone || userProfile?.email || user?.email)) {
      setContactInfo(userProfile?.phone || userProfile?.email || user?.email || '');
    }
  }, [userProfile, user]);

  useEffect(() => {
    let mounted = true;
    NetInfo.fetch()
      .then((state) => {
        if (!mounted) return;
        const gen =
          state.type === 'cellular' && (state.details as any)?.cellularGeneration
            ? ` (${String((state.details as any).cellularGeneration).toUpperCase()})`
            : '';
        const typeLabel =
          state.type === 'wifi'
            ? 'Wi-Fi'
            : state.type === 'cellular'
            ? `4G/5G${gen}`
            : state.type || 'Unknown';
        setNetworkInfo(state.isConnected ? typeLabel : 'Offline');
      })
      .catch(() => {
        if (mounted) setNetworkInfo('Unknown');
      });
    return () => {
      mounted = false;
    };
  }, []);

  const activeCategory =
    FEEDBACK_CATEGORIES.find((item) => item.id === category) || FEEDBACK_CATEGORIES[0];

  const appVersionStr = getFullAppVersionString();
  const ota = getOtaDetails();
  const { width: screenW, height: screenH } = Dimensions.get('window');
  const pixelRatio = PixelRatio.get();
  const brandStr = Device.brand || Device.manufacturer || (Platform.OS === 'ios' ? 'Apple' : 'Android');
  const modelStr = Device.modelName || Device.designName || Device.modelId || 'Unknown';
  const deviceDisplayName = modelStr.toLowerCase().includes(brandStr.toLowerCase())
    ? modelStr
    : `${brandStr} ${modelStr}`;
  const ramGb =
    typeof Device.totalMemory === 'number' && Device.totalMemory > 0
      ? `${(Device.totalMemory / (1024 * 1024 * 1024)).toFixed(1)} GB`
      : null;
  const osDisplay = [
    Device.osName || (Platform.OS === 'ios' ? 'iOS' : 'Android'),
    Device.osVersion || String(Platform.Version),
    Platform.OS === 'android' && Device.platformApiLevel ? `API ${Device.platformApiLevel}` : null,
    Device.osBuildId ? `(${Device.osBuildId})` : null,
  ]
    .filter(Boolean)
    .join(' ');
  const screenDisplay = `${Math.round(screenW)}×${Math.round(screenH)} @${pixelRatio.toFixed(1).replace(/\.0$/, '')}x`;
  const uiDisplay = `${isDark ? 'Dark' : 'Light'} (${themeMode}) · ${language.toUpperCase()} · Font ${fontSize}`;
  const otaDisplay = `${ota.channel}${ota.updateId ? ` · #${ota.updateId.slice(0, 8)}` : ''} · ${ota.isEmbeddedLaunch ? 'Store' : 'OTA'}`;

  const deviceDetailsObj = {
    device: deviceDisplayName,
    brand: brandStr,
    modelName: Device.modelName || null,
    modelId: Device.modelId || null,
    isPhysicalDevice: Device.isDevice,
    ram: ramGb,
    os: osDisplay,
    appVersion: appVersionStr,
    ota: otaDisplay,
    screen: screenDisplay,
    ui: uiDisplay,
    network: networkInfo,
  };

  const deviceSummary = [
    `${deviceDisplayName}${ramGb ? ` · RAM ${ramGb}` : ''}${Device.isDevice === false ? ' (Emulator)' : ''}`,
    osDisplay,
    `App v${appVersionStr} (${otaDisplay})`,
    `${screenDisplay} · ${uiDisplay} · Net: ${networkInfo}`,
  ].join(' | ');

  const handleSubmit = async () => {
    const trimmed = content.trim();
    if (trimmed.length < 5) {
      triggerNotificationHaptic(Haptics.NotificationFeedbackType.Warning);
      dialog.alert(t('notice') || 'Thông báo', t('feedbackEmptyWarning'));
      return;
    }

    setSubmitting(true);
    try {
      const safeName = contactName.trim() || userProfile?.name || user?.displayName || 'Khách App';
      const safeContact = contactInfo.trim() || userProfile?.phone || userProfile?.email || user?.email || '';
      const formattedMessage = [
        `[${activeCategory.adminLabel} - Mobile App]`,
        trimmed,
        attachDeviceInfo ? `\n(Thiết bị: ${deviceSummary})` : '',
      ]
        .filter(Boolean)
        .join('\n');

      await addDoc(collection(db, 'contact_messages'), {
        name: safeName,
        phone: safeContact,
        email: userProfile?.email || user?.email || '',
        userId: user?.uid || null,
        category: activeCategory.id,
        categoryLabel: activeCategory.adminLabel,
        source: 'mobile_app',
        appVersion: appVersionStr,
        deviceInfo: attachDeviceInfo ? deviceSummary : null,
        deviceDetails: attachDeviceInfo ? deviceDetailsObj : null,
        rawMessage: trimmed,
        message: formattedMessage,
        status: 'new',
        timestamp: serverTimestamp(),
      });

      triggerNotificationHaptic(Haptics.NotificationFeedbackType.Success);
      setContent('');
      dialog.alert(
        t('feedbackSuccessTitle'),
        t('feedbackSuccessMsg'),
        [
          {
            text: 'OK',
            onPress: () => router.back(),
          },
        ]
      );
    } catch (err) {
      console.error('Submit feedback error:', err);
      triggerNotificationHaptic(Haptics.NotificationFeedbackType.Error);
      dialog.alert(t('notice') || 'Thông báo', t('feedbackErrorMsg'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.safeArea}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <Header
        title={t('feedbackTitle')}
        showBack={true}
        showSearch={false}
        showCart={false}
        transparent
        scrollY={scrollY}
      />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: insets.top + 56 + 12,
              paddingBottom: Math.max(insets.bottom, 20) + 110,
            },
          ]}
          onScroll={(e) => setScrollY(e.nativeEvent.contentOffset.y)}
          scrollEventThrottle={16}
        >
          {/* Intro Ceramic Card */}
          <View style={styles.heroCard}>
            <View style={[styles.heroIconWrap, { backgroundColor: isDark ? '#382522' : '#F6DDD7' }]}>
              <Ionicons name="megaphone" size={22} color={isDark ? '#EEA898' : '#B5482B'} />
            </View>
            <View style={styles.heroTextCol}>
              <Text style={styles.heroTitle}>{t('feedbackHeroTitle')}</Text>
              <Text style={styles.heroDesc}>{t('feedbackHeroDesc')}</Text>
            </View>
          </View>

          {/* 1. CHỦ ĐỀ PHẢN HỒI */}
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionKicker}>{t('feedbackCategoryLabel')}</Text>
            <View style={styles.categoryGrid}>
              {FEEDBACK_CATEGORIES.map((item) => {
                const isSelected = category === item.id;
                return (
                  <TouchableOpacity
                    key={item.id}
                    style={[styles.categoryChip, isSelected && styles.categoryChipActive]}
                    activeOpacity={0.78}
                    onPress={() => {
                      triggerHaptic(Haptics.ImpactFeedbackStyle.Light);
                      setCategory(item.id);
                    }}
                  >
                    <Ionicons
                      name={item.icon}
                      size={16}
                      color={isSelected ? '#FFFFFF' : isDark ? '#E8CCB2' : '#7C5332'}
                    />
                    <Text
                      style={[
                        styles.categoryChipText,
                        isSelected && styles.categoryChipTextActive,
                      ]}
                      numberOfLines={1}
                    >
                      {t(item.labelKey)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* 2. NỘI DUNG CHI TIẾT */}
          <View style={styles.sectionBlock}>
            <View style={styles.sectionLabelRow}>
              <Text style={styles.sectionKicker}>{t('feedbackContentLabel')}</Text>
              <Text style={styles.charCounter}>
                {content.length}/{MAX_CONTENT_LENGTH}
              </Text>
            </View>
            <View style={styles.card}>
              <TextInput
                style={styles.textArea}
                value={content}
                onChangeText={setContent}
                placeholder={t(activeCategory.placeholderKey)}
                placeholderTextColor={isDark ? 'rgba(245,245,245,0.42)' : '#9E968D'}
                multiline
                maxLength={MAX_CONTENT_LENGTH}
                textAlignVertical="top"
              />
            </View>
          </View>

          {/* 3. THÔNG TIN LIÊN HỆ */}
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionKicker}>{t('feedbackContactLabel')}</Text>
            <View style={styles.card}>
              <View style={styles.inputWrap}>
                <Ionicons
                  name="person-outline"
                  size={18}
                  color={Colors.textMuted || '#9E968D'}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.pillInput}
                  value={contactName}
                  onChangeText={setContactName}
                  placeholder={t('feedbackNamePlaceholder')}
                  placeholderTextColor={isDark ? 'rgba(245,245,245,0.42)' : '#9E968D'}
                  returnKeyType="next"
                />
              </View>

              <View style={[styles.inputWrap, { marginTop: 12 }]}>
                <Ionicons
                  name="call-outline"
                  size={18}
                  color={Colors.textMuted || '#9E968D'}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.pillInput}
                  value={contactInfo}
                  onChangeText={setContactInfo}
                  placeholder={t('feedbackContactPlaceholder')}
                  placeholderTextColor={isDark ? 'rgba(245,245,245,0.42)' : '#9E968D'}
                  autoCapitalize="none"
                />
              </View>
            </View>
          </View>

          {/* 4. ĐÍNH KÈM THÔNG TIN THIẾT BỊ */}
          <View style={styles.sectionBlock}>
            <View style={styles.deviceCard}>
              <View style={styles.deviceRow}>
                <View style={[styles.iconCircle, { backgroundColor: isDark ? '#33281D' : '#F4E4CE' }]}>
                  <Ionicons name="phone-portrait" size={18} color={isDark ? '#E8CCB2' : '#7C5332'} />
                </View>
                <View style={styles.deviceTextCol}>
                  <Text style={styles.deviceTitle} numberOfLines={1}>
                    {t('feedbackAttachDeviceTitle')}
                  </Text>
                  <Text style={styles.deviceSub} numberOfLines={2}>
                    {t('feedbackAttachDeviceSub')}
                  </Text>
                </View>
                <Switch
                  value={attachDeviceInfo}
                  onValueChange={(val) => {
                    triggerHaptic(Haptics.ImpactFeedbackStyle.Light);
                    setAttachDeviceInfo(val);
                  }}
                  trackColor={{ false: isDark ? '#2C2C2E' : '#E5DFD7', true: '#9C7156' }}
                  thumbColor="#FFFFFF"
                />
              </View>
              {attachDeviceInfo && (
                <View style={styles.deviceMetaBox}>
                  <View style={styles.deviceMetaRow}>
                    <Ionicons name="hardware-chip-outline" size={14} color={isDark ? '#E8CCB2' : '#7C5332'} />
                    <Text style={styles.deviceMetaText} numberOfLines={1}>
                      {deviceDisplayName}{ramGb ? ` · RAM ${ramGb}` : ''}
                    </Text>
                  </View>
                  <View style={styles.deviceMetaRow}>
                    <Ionicons name="phone-portrait-outline" size={14} color={isDark ? '#E8CCB2' : '#7C5332'} />
                    <Text style={styles.deviceMetaText} numberOfLines={1}>
                      {osDisplay}
                    </Text>
                  </View>
                  <View style={styles.deviceMetaRow}>
                    <Ionicons name="layers-outline" size={14} color={isDark ? '#E8CCB2' : '#7C5332'} />
                    <Text style={styles.deviceMetaText} numberOfLines={1}>
                      v{appVersionStr} ({otaDisplay})
                    </Text>
                  </View>
                  <View style={styles.deviceMetaRow}>
                    <Ionicons name="resize-outline" size={14} color={isDark ? '#E8CCB2' : '#7C5332'} />
                    <Text style={styles.deviceMetaText} numberOfLines={1}>
                      {screenDisplay} · {uiDisplay} · {networkInfo}
                    </Text>
                  </View>
                </View>
              )}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <FadingBottomBackdrop />

      <View
        style={[
          styles.bottomActionWrap,
          { bottom: Math.max(insets.bottom, 14) },
        ]}
        pointerEvents="box-none"
      >
        <TouchableOpacity
          style={[styles.submitBtn, (submitting || content.trim().length < 5) && styles.submitBtnDim]}
          activeOpacity={0.85}
          disabled={submitting}
          onPress={handleSubmit}
        >
          {submitting ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Ionicons name="send" size={17} color="#FFFFFF" />
          )}
          <Text style={styles.submitBtnText}>
            {submitting ? t('feedbackSubmitting') : t('feedbackSubmitBtn')}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const getStyles = (Colors: any, isDark: boolean) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: Colors.background,
    },
    scrollContent: {
      paddingHorizontal: 16,
    },
    heroCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      backgroundColor: isDark ? '#121212' : '#FFFFFF',
      borderRadius: 20,
      padding: 16,
      marginBottom: 18,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8E1D8',
      shadowColor: '#2B2928',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0 : 0.04,
      shadowRadius: 6,
      elevation: isDark ? 0 : 2,
    },
    heroIconWrap: {
      width: 46,
      height: 46,
      borderRadius: 23,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    heroTextCol: {
      flex: 1,
    },
    heroTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: Colors.textPrimary,
      marginBottom: 4,
    },
    heroDesc: {
      fontSize: 13,
      lineHeight: 18,
      color: Colors.textSecondary,
    },
    sectionBlock: {
      marginBottom: 18,
    },
    sectionLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 8,
      paddingHorizontal: 4,
    },
    sectionKicker: {
      fontSize: 14,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#7C5332',
      marginBottom: 8,
      paddingHorizontal: 4,
    },
    charCounter: {
      fontSize: 12,
      color: Colors.textMuted || '#9E968D',
      marginBottom: 8,
    },
    categoryGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 10,
    },
    categoryChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      height: 42,
      paddingHorizontal: 15,
      borderRadius: 21,
      backgroundColor: isDark ? '#121212' : '#FFFFFF',
      borderWidth: isDark ? 1 : 1,
      borderColor: isDark ? '#262422' : '#E8E1D8',
    },
    categoryChipActive: {
      backgroundColor: '#9C7156',
      borderColor: '#9C7156',
    },
    categoryChipText: {
      fontSize: 13.5,
      fontWeight: '600',
      color: Colors.textPrimary,
    },
    categoryChipTextActive: {
      color: '#FFFFFF',
    },
    card: {
      backgroundColor: isDark ? '#121212' : '#FFFFFF',
      borderRadius: 20,
      padding: 14,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8E1D8',
      shadowColor: '#2B2928',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0 : 0.04,
      shadowRadius: 6,
      elevation: isDark ? 0 : 2,
    },
    textArea: {
      minHeight: 132,
      borderRadius: 16,
      padding: 14,
      backgroundColor: isDark ? '#1E1E1E' : '#FAF8F5',
      borderWidth: 1,
      borderColor: isDark ? '#2C2A28' : '#E8E1D8',
      color: Colors.textPrimary,
      fontSize: 14.5,
      lineHeight: 21,
    },
    inputWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      height: 52,
      borderRadius: 26,
      paddingHorizontal: 16,
      backgroundColor: isDark ? '#1E1E1E' : '#FAF8F5',
      borderWidth: 1,
      borderColor: isDark ? '#2C2A28' : '#E8E1D8',
    },
    inputIcon: {
      marginRight: 10,
    },
    pillInput: {
      flex: 1,
      height: '100%',
      fontSize: 14.5,
      color: Colors.textPrimary,
    },
    deviceCard: {
      backgroundColor: isDark ? '#121212' : '#FFFFFF',
      borderRadius: 20,
      padding: 14,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8E1D8',
      shadowColor: '#2B2928',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0 : 0.04,
      shadowRadius: 6,
      elevation: isDark ? 0 : 2,
    },
    deviceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    iconCircle: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    deviceTextCol: {
      flex: 1,
      marginRight: 4,
    },
    deviceTitle: {
      fontSize: 14.5,
      fontWeight: '700',
      color: Colors.textPrimary,
      marginBottom: 2,
    },
    deviceSub: {
      fontSize: 12.5,
      color: Colors.textSecondary,
      lineHeight: 17,
    },
    deviceMetaBox: {
      marginTop: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 14,
      backgroundColor: isDark ? '#1E1E1E' : '#FAF8F5',
      gap: 6,
    },
    deviceMetaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
    },
    deviceMetaText: {
      flex: 1,
      fontSize: 12,
      color: Colors.textSecondary,
      fontWeight: '500',
    },
    bottomActionWrap: {
      position: 'absolute',
      left: 16,
      right: 16,
      zIndex: 100,
    },
    submitBtn: {
      height: 52,
      borderRadius: 26,
      backgroundColor: '#9C7156',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.16,
      shadowRadius: 8,
      elevation: 4,
    },
    submitBtnDim: {
      opacity: 0.65,
    },
    submitBtnText: {
      color: '#FFFFFF',
      fontSize: 15.5,
      fontWeight: '700',
    },
  });
