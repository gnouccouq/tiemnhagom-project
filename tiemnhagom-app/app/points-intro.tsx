// app/points-intro.tsx
import React, { useState, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  Dimensions,
  LayoutAnimation,
  Platform,
  UIManager,
  Animated,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Header } from '../src/components/Header';
import { ScalePressable } from '../src/components/ScalePressable';
import { AnimatedCenterModal } from '../src/components/AnimatedCenterModal';
import { useSettings } from '../src/context/SettingsContext';
import { useThemeColor } from '../src/constants/theme';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const POINTS_INTRO_HERO = require('../assets/images/points_intro_hero.jpg');
const GUIDE_IMAGES = {
  earnCheckin: require('../assets/images/guide_earn_checkin.png'),
  earnShop: require('../assets/images/guide_earn_shop.png'),
  earnShare: require('../assets/images/guide_earn_share.png'),
  useVoucher: require('../assets/images/guide_use_voucher.png'),
  useCeramic: require('../assets/images/guide_use_ceramic.png'),
  useCheckout: require('../assets/images/guide_use_checkout.png'),
};
const SCREEN_WIDTH = Dimensions.get('window').width;
const DEFAULT_SLIDE_WIDTH = SCREEN_WIDTH - 66;

interface GuideSlide {
  id: string;
  tag: string;
  title: string;
  desc: string;
  image: any;
  accentBgLight: string;
  accentBgDark: string;
}

export default function PointsIntroScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useSettings();
  const Colors = useThemeColor();
  const isDark = Colors.cardBackground !== '#FFFFFF';
  const styles = useMemo(() => getStyles(Colors, isDark), [Colors, isDark]);

  const [scrollY, setScrollY] = useState<number>(0);
  const [guideTab, setGuideTab] = useState<'earn' | 'use'>('earn');
  const [sliderWidth, setSliderWidth] = useState<number>(DEFAULT_SLIDE_WIDTH);
  const [expandedFaq, setExpandedFaq] = useState<string | null>(null);
  const [showAllFaq, setShowAllFaq] = useState<boolean>(false);
  const [termsModalVisible, setTermsModalVisible] = useState<boolean>(false);

  const sliderRef = useRef<any>(null);
  const sliderScrollX = useRef(new Animated.Value(0)).current;

  const earnSlides: GuideSlide[] = useMemo(
    () => [
      {
        id: 'earn-1',
        tag: t('pointsIntroEarnTag1'),
        title: t('pointsIntroEarnTitle1'),
        desc: t('pointsIntroEarnDesc1'),
        image: GUIDE_IMAGES.earnCheckin,
        accentBgLight: '#F6E8D8',
        accentBgDark: '#2E241C',
      },
      {
        id: 'earn-2',
        tag: t('pointsIntroEarnTag2'),
        title: t('pointsIntroEarnTitle2'),
        desc: t('pointsIntroEarnDesc2'),
        image: GUIDE_IMAGES.earnShop,
        accentBgLight: '#F7EAD2',
        accentBgDark: '#30271B',
      },
      {
        id: 'earn-3',
        tag: t('pointsIntroEarnTag3'),
        title: t('pointsIntroEarnTitle3'),
        desc: t('pointsIntroEarnDesc3'),
        image: GUIDE_IMAGES.earnShare,
        accentBgLight: '#F7E3DC',
        accentBgDark: '#33231F',
      },
    ],
    [t]
  );

  const useSlides: GuideSlide[] = useMemo(
    () => [
      {
        id: 'use-1',
        tag: t('pointsIntroUseTag1'),
        title: t('pointsIntroUseTitle1'),
        desc: t('pointsIntroUseDesc1'),
        image: GUIDE_IMAGES.useVoucher,
        accentBgLight: '#F7EAD2',
        accentBgDark: '#30271B',
      },
      {
        id: 'use-2',
        tag: t('pointsIntroUseTag2'),
        title: t('pointsIntroUseTitle2'),
        desc: t('pointsIntroUseDesc2'),
        image: GUIDE_IMAGES.useCeramic,
        accentBgLight: '#F6E8D8',
        accentBgDark: '#2E241C',
      },
      {
        id: 'use-3',
        tag: t('pointsIntroUseTag3'),
        title: t('pointsIntroUseTitle3'),
        desc: t('pointsIntroUseDesc3'),
        image: GUIDE_IMAGES.useCheckout,
        accentBgLight: '#F7E3DC',
        accentBgDark: '#33231F',
      },
    ],
    [t]
  );

  const activeSlides = guideTab === 'earn' ? earnSlides : useSlides;

  const faqItems = useMemo(
    () => [
      { key: 'q1', q: t('infoFaqQ1'), a: t('infoFaqA1') },
      { key: 'q2', q: t('infoFaqQ2'), a: t('infoFaqA2') },
      { key: 'q3', q: t('infoFaqQ3'), a: t('infoFaqA3') },
      { key: 'q4', q: t('infoFaqQ4'), a: t('infoFaqA4') },
      { key: 'q5', q: t('infoFaqQ5'), a: t('infoFaqA5') },
    ],
    [t]
  );

  const visibleFaqs = showAllFaq ? faqItems : faqItems.slice(0, 3);

  const handleSwitchGuideTab = (nextTab: 'earn' | 'use') => {
    if (nextTab === guideTab) return;
    setGuideTab(nextTab);
    sliderScrollX.setValue(0);
    sliderRef.current?.scrollTo?.({ x: 0, animated: false });
  };

  const handleToggleFaq = (key: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedFaq((prev) => (prev === key ? null : key));
  };

  const handleToggleShowAllFaq = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setShowAllFaq((prev) => !prev);
  };

  return (
    <View style={styles.screen}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <Header
        title={t('pointsIntroScreenTitle')}
        showBack={true}
        showSearch={false}
        showCart={false}
        transparent
        scrollY={scrollY}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + 56 + 8,
            paddingBottom: Platform.OS === 'ios' ? Math.max(insets.bottom, 20) + 32 : 24,
          },
        ]}
        onScroll={(e) => {
          const y = e.nativeEvent.contentOffset.y;
          setScrollY((prev) => (y > 60 && prev > 60 ? prev : y));
        }}
        scrollEventThrottle={16}
      >
        {/* ================= THẺ 1: HERO CHÀO MỪNG ĐIỂM GỐM ================= */}
        <View style={styles.welcomeCard}>
          <View style={styles.heroMediaWrap}>
            <Image
              source={POINTS_INTRO_HERO}
              style={styles.heroMediaImg}
              contentFit="cover"
              transition={0}
            />
            <LinearGradient
              colors={
                isDark
                  ? ['rgba(18, 18, 18, 0)', 'rgba(18, 18, 18, 0.72)', '#121212']
                  : ['rgba(255, 255, 255, 0)', 'rgba(255, 255, 255, 0.72)', '#FFFFFF']
              }
              locations={[0, 0.65, 1]}
              style={styles.heroBottomFade}
              pointerEvents="none"
            />
          </View>

          <View style={styles.welcomeTextWrap}>
            <Text style={styles.welcomeLead}>{t('pointsIntroWelcome')}</Text>
            <Text style={styles.welcomeBrand}>{t('pointsIntroBrand')}</Text>
            <Text style={styles.welcomeDesc}>{t('pointsIntroDesc')}</Text>
          </View>
        </View>

        {/* ================= THẺ 2: HƯỚNG DẪN THAM GIA (2 TAB + SLIDER) ================= */}
        <View style={styles.guideCard}>
          <LinearGradient
            colors={
              isDark
                ? ['rgba(156, 113, 86, 0.14)', 'rgba(18, 18, 18, 0)']
                : ['rgba(232, 204, 178, 0.34)', 'rgba(250, 247, 242, 0)']
            }
            start={{ x: 0, y: 0 }}
            end={{ x: 0.75, y: 0.6 }}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />

          <Text style={styles.sectionTitle}>{t('pointsIntroGuideTitle')}</Text>

          {/* Thanh chọn 2 tab dạng viên thuốc */}
          <View style={styles.segmentTrack}>
            <TouchableOpacity
              style={[
                styles.segmentBtn,
                guideTab === 'earn' && styles.segmentBtnActive,
              ]}
              activeOpacity={0.85}
              onPress={() => handleSwitchGuideTab('earn')}
            >
              <Text
                style={[
                  styles.segmentText,
                  guideTab === 'earn' && styles.segmentTextActive,
                ]}
                numberOfLines={1}
              >
                {t('pointsIntroTabEarn')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.segmentBtn,
                guideTab === 'use' && styles.segmentBtnActive,
              ]}
              activeOpacity={0.85}
              onPress={() => handleSwitchGuideTab('use')}
            >
              <Text
                style={[
                  styles.segmentText,
                  guideTab === 'use' && styles.segmentTextActive,
                ]}
                numberOfLines={1}
              >
                {t('pointsIntroTabUse')}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Slider ngang các bước hướng dẫn (đo width thực tế bằng onLayout để căn khít 100% không lộ mép slide cũ) */}
          <View
            style={styles.sliderView}
            onLayout={(e) => {
              const w = e.nativeEvent.layout.width;
              if (w > 0 && Math.abs(w - sliderWidth) > 0.5) {
                setSliderWidth(w);
              }
            }}
          >
            <Animated.ScrollView
              ref={sliderRef}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              decelerationRate="fast"
              scrollEventThrottle={16}
              onScroll={Animated.event(
                [{ nativeEvent: { contentOffset: { x: sliderScrollX } } }],
                { useNativeDriver: false }
              )}
            >
              {activeSlides.map((slide) => (
                <View key={slide.id} style={[styles.slideCard, { width: sliderWidth }]}>
                  {/* Khung minh họa PNG 3D đất sét lì đồng bộ app */}
                  <View style={styles.slideVisualStage}>
                    <View
                      style={[
                        styles.slideVisualGlow,
                        {
                          backgroundColor: isDark
                            ? slide.accentBgDark
                            : slide.accentBgLight,
                        },
                      ]}
                    />
                    <View style={styles.slideTagPill}>
                      <Text style={styles.slideTagText}>{slide.tag}</Text>
                    </View>
                    <Image
                      source={slide.image}
                      style={styles.slideIllustrationImg}
                      contentFit="contain"
                      transition={0}
                    />
                  </View>

                  <Text style={styles.slideTitle}>{slide.title}</Text>
                  <Text style={styles.slideDesc}>{slide.desc}</Text>
                </View>
              ))}
            </Animated.ScrollView>
          </View>

          {/* Chấm phân trang giãn mượt theo vị trí cuộn thực tế (chạm để chuyển slide) */}
          <View style={styles.dotsRow}>
            {activeSlides.map((slide, idx) => {
              const inputRange = [
                (idx - 1) * sliderWidth,
                idx * sliderWidth,
                (idx + 1) * sliderWidth,
              ];
              const dotWidth = sliderScrollX.interpolate({
                inputRange,
                outputRange: [7, 20, 7],
                extrapolate: 'clamp',
              });
              const dotColor = sliderScrollX.interpolate({
                inputRange,
                outputRange: [
                  isDark ? '#3A3530' : '#DDD2C6',
                  '#9C7156',
                  isDark ? '#3A3530' : '#DDD2C6',
                ],
                extrapolate: 'clamp',
              });
              const dotOpacity = sliderScrollX.interpolate({
                inputRange,
                outputRange: [0.65, 1, 0.65],
                extrapolate: 'clamp',
              });

              return (
                <TouchableOpacity
                  key={slide.id}
                  activeOpacity={0.8}
                  hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                  onPress={() => {
                    sliderRef.current?.scrollTo?.({
                      x: idx * sliderWidth,
                      animated: true,
                    });
                  }}
                >
                  <Animated.View
                    style={[
                      styles.dot,
                      {
                        width: dotWidth,
                        backgroundColor: dotColor,
                        opacity: dotOpacity,
                      },
                    ]}
                  />
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* ================= THẺ 3 & 4: THỂ LỆ THAM GIA + ĐIỀU KIỆN ĐIỀU KHOẢN ================= */}
        <ScalePressable
          style={styles.linkPillCard}
          activeScale={0.98}
          onPress={() => router.push('/membership-privileges')}
        >
          <Text style={styles.linkPillText} numberOfLines={1}>
            {t('pointsIntroRulesTitle')}
          </Text>
          <Ionicons
            name="chevron-forward"
            size={19}
            color={isDark ? '#E8CCB2' : '#9C7156'}
          />
        </ScalePressable>

        <ScalePressable
          style={styles.linkPillCard}
          activeScale={0.98}
          onPress={() => setTermsModalVisible(true)}
        >
          <Text style={styles.linkPillText} numberOfLines={1}>
            {t('pointsIntroTermsTitle')}
          </Text>
          <Ionicons
            name="chevron-forward"
            size={19}
            color={isDark ? '#E8CCB2' : '#9C7156'}
          />
        </ScalePressable>

        {/* ================= THẺ 5: CÁC CÂU HỎI THƯỜNG GẶP ================= */}
        <View style={styles.faqSectionCard}>
          <LinearGradient
            colors={
              isDark
                ? ['rgba(156, 113, 86, 0.14)', 'rgba(18, 18, 18, 0)']
                : ['rgba(232, 204, 178, 0.34)', 'rgba(250, 247, 242, 0)']
            }
            start={{ x: 0, y: 0 }}
            end={{ x: 0.75, y: 0.65 }}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />

          <TouchableOpacity
            style={styles.faqHeaderRow}
            activeOpacity={0.78}
            onPress={handleToggleShowAllFaq}
          >
            <Text style={styles.sectionTitle} numberOfLines={1}>
              {t('pointsIntroFaqTitle')}
            </Text>
            <Ionicons
              name={showAllFaq ? 'chevron-up' : 'chevron-forward'}
              size={19}
              color={isDark ? '#E8CCB2' : '#9C7156'}
            />
          </TouchableOpacity>

          <View style={styles.faqListWrap}>
            {visibleFaqs.map((item) => {
              const isOpen = expandedFaq === item.key;
              return (
                <View key={item.key} style={styles.faqItemPill}>
                  <TouchableOpacity
                    style={styles.faqQuestionRow}
                    activeOpacity={0.8}
                    onPress={() => handleToggleFaq(item.key)}
                  >
                    <Text style={styles.faqQuestionText}>{item.q}</Text>
                    <Ionicons
                      name={isOpen ? 'chevron-up' : 'chevron-down'}
                      size={18}
                      color={isDark ? '#E8CCB2' : '#9C7156'}
                      style={{ flexShrink: 0 }}
                    />
                  </TouchableOpacity>

                  {isOpen && (
                    <View style={styles.faqAnswerWrap}>
                      <View style={styles.faqDivider} />
                      <Text style={styles.faqAnswerText}>{item.a}</Text>
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        </View>
      </ScrollView>

      {/* ================= MODAL ĐIỀU KIỆN & ĐIỀU KHOẢN ================= */}
      <AnimatedCenterModal
        visible={termsModalVisible}
        onClose={() => setTermsModalVisible(false)}
        contentStyle={styles.termsModal}
      >
        <View style={styles.modalHeader}>
          <Text style={styles.modalTitle}>{t('pointsIntroTermsTitle')}</Text>
          <TouchableOpacity
            style={styles.modalCloseBtn}
            activeOpacity={0.8}
            onPress={() => setTermsModalVisible(false)}
          >
            <Ionicons name="close" size={20} color={Colors.textPrimary} />
          </TouchableOpacity>
        </View>
        <Text style={styles.modalBodyText}>{t('pointsIntroTermsBody')}</Text>
        <ScalePressable
          style={styles.modalOkBtn}
          activeScale={0.97}
          onPress={() => setTermsModalVisible(false)}
        >
          <Text style={styles.modalOkText}>{t('close') || 'Đóng'}</Text>
        </ScalePressable>
      </AnimatedCenterModal>
    </View>
  );
}

const getStyles = (Colors: any, isDark: boolean) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: Colors.background,
    },
    scrollContent: {
      paddingHorizontal: 16,
      gap: 14,
    },

    // Card 1: Welcome Hero
    welcomeCard: {
      borderRadius: 24,
      overflow: 'hidden',
      backgroundColor: isDark ? '#121212' : '#FFFFFF',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8D8C8',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: isDark ? 0 : 0.05,
      shadowRadius: 10,
      elevation: isDark ? 0 : 2,
    },
    heroMediaWrap: {
      width: '100%',
      height: 196,
      position: 'relative',
    },
    heroMediaImg: {
      width: '100%',
      height: '100%',
    },
    heroBottomFade: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      height: 62,
    },
    welcomeTextWrap: {
      paddingHorizontal: 18,
      paddingTop: 2,
      paddingBottom: 20,
    },
    welcomeLead: {
      fontSize: 17,
      fontWeight: '600',
      color: Colors.textPrimary,
      marginBottom: 2,
    },
    welcomeBrand: {
      fontSize: 25,
      fontWeight: '800',
      color: Colors.textPrimary,
      letterSpacing: -0.4,
      marginBottom: 8,
    },
    welcomeDesc: {
      fontSize: 13.5,
      color: Colors.textSecondary,
      lineHeight: 20,
    },

    // Card 2: Guide Slider
    guideCard: {
      borderRadius: 24,
      overflow: 'hidden',
      padding: 16,
      backgroundColor: isDark ? '#121212' : '#FAF7F2',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8D8C8',
    },
    sectionTitle: {
      fontSize: 18,
      fontWeight: '800',
      color: Colors.textPrimary,
      letterSpacing: -0.2,
    },
    segmentTrack: {
      flexDirection: 'row',
      backgroundColor: isDark ? '#1E1C1A' : '#ECE6DE',
      borderRadius: 999,
      padding: 4,
      marginTop: 14,
      marginBottom: 16,
    },
    segmentBtn: {
      flex: 1,
      height: 40,
      borderRadius: 999,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 10,
    },
    segmentBtnActive: {
      backgroundColor: '#9C7156',
    },
    segmentText: {
      fontSize: 13.5,
      fontWeight: '700',
      color: Colors.textSecondary,
    },
    segmentTextActive: {
      color: '#FFFFFF',
    },
    sliderView: {
      borderRadius: 20,
      overflow: 'hidden',
    },
    slideCard: {
      backgroundColor: isDark ? '#1B1A19' : '#FFFFFF',
      borderRadius: 20,
      padding: 18,
    },
    slideVisualStage: {
      height: 158,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 14,
      position: 'relative',
    },
    slideVisualGlow: {
      position: 'absolute',
      width: 124,
      height: 124,
      borderRadius: 62,
      opacity: isDark ? 0.55 : 0.68,
    },
    slideTagPill: {
      position: 'absolute',
      top: 6,
      left: 6,
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: isDark ? '#2B221A' : '#F4E4CE',
      zIndex: 3,
    },
    slideTagText: {
      fontSize: 11.5,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#7C5332',
    },
    slideIllustrationImg: {
      width: 150,
      height: 142,
      zIndex: 2,
    },
    slideTitle: {
      fontSize: 16.5,
      fontWeight: '800',
      color: Colors.textPrimary,
      marginBottom: 6,
    },
    slideDesc: {
      fontSize: 13.5,
      color: Colors.textSecondary,
      lineHeight: 20,
    },
    dotsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      marginTop: 14,
    },
    dot: {
      height: 7,
      borderRadius: 3.5,
    },

    // Card 3 & 4: Pill Link Cards
    linkPillCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 16,
      paddingHorizontal: 18,
      borderRadius: 22,
      backgroundColor: isDark ? '#121212' : '#FAF7F2',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8D8C8',
    },
    linkPillText: {
      flex: 1,
      fontSize: 16,
      fontWeight: '800',
      color: Colors.textPrimary,
      marginRight: 10,
    },

    // Card 5: FAQ Section
    faqSectionCard: {
      borderRadius: 24,
      overflow: 'hidden',
      padding: 16,
      backgroundColor: isDark ? '#121212' : '#FAF7F2',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8D8C8',
    },
    faqHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 14,
    },
    faqListWrap: {
      gap: 10,
    },
    faqItemPill: {
      borderRadius: 22,
      backgroundColor: isDark ? '#1B1A19' : '#FFFFFF',
    },
    faqQuestionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      paddingVertical: 14,
      paddingHorizontal: 16,
    },
    faqQuestionText: {
      flex: 1,
      fontSize: 14,
      fontWeight: '700',
      color: Colors.textPrimary,
      lineHeight: 20,
    },
    faqAnswerWrap: {
      paddingHorizontal: 16,
      paddingBottom: 14,
    },
    faqDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: isDark ? '#2A2623' : '#EFEAE3',
      marginBottom: 10,
    },
    faqAnswerText: {
      fontSize: 13,
      color: Colors.textSecondary,
      lineHeight: 19.5,
    },

    // Modal Terms
    termsModal: {
      width: '100%',
      backgroundColor: Colors.cardBackground,
      borderRadius: 22,
      padding: 20,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8E1D8',
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 14,
    },
    modalTitle: {
      fontSize: 17,
      fontWeight: '800',
      color: Colors.textPrimary,
      flex: 1,
    },
    modalCloseBtn: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: isDark ? '#242424' : '#F6F4EC',
      alignItems: 'center',
      justifyContent: 'center',
    },
    modalBodyText: {
      fontSize: 13.5,
      color: Colors.textSecondary,
      lineHeight: 21,
      marginBottom: 18,
    },
    modalOkBtn: {
      height: 46,
      borderRadius: 23,
      backgroundColor: '#9C7156',
      alignItems: 'center',
      justifyContent: 'center',
    },
    modalOkText: {
      fontSize: 14.5,
      fontWeight: '700',
      color: '#FFFFFF',
    },
  });
