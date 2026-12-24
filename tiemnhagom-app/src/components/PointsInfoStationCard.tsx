// src/components/PointsInfoStationCard.tsx
import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  LayoutAnimation,
  Platform,
  UIManager,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export interface PointsInfoStationCardProps {
  Colors: any;
  isDark: boolean;
  t: (key: string, params?: Record<string, string | number>) => string;
}

export const PointsInfoStationCard: React.FC<PointsInfoStationCardProps> = ({
  Colors,
  isDark,
  t,
}) => {
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [showAll, setShowAll] = useState<boolean>(false);
  const styles = useMemo(() => getStyles(Colors, isDark), [Colors, isDark]);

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

  const visibleItems = showAll ? faqItems : faqItems.slice(0, 3);

  const handleToggleItem = (key: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedKey((prev) => (prev === key ? null : key));
  };

  const handleToggleAll = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setShowAll((prev) => !prev);
  };

  return (
    <View style={styles.card}>
      {/* Nền ánh men ấm nhẹ góc trên trái giống mẫu */}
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

      {/* Header: Icon chấm than đất nung + Trạm thông tin | Xem tất cả */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Ionicons
            name="alert-circle"
            size={21}
            color={isDark ? '#E8CCB2' : '#9C7156'}
          />
          <Text style={styles.headerTitle} numberOfLines={1}>
            {t('infoStationTitle')}
          </Text>
        </View>

        <TouchableOpacity
          onPress={handleToggleAll}
          activeOpacity={0.75}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text style={styles.seeAllText}>
            {showAll ? t('infoStationCollapse') : t('infoStationSeeAll')}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Danh sách câu hỏi dạng viên thuốc bo tròn mở rộng mượt */}
      <View style={styles.listWrap}>
        {visibleItems.map((item) => {
          const isOpen = expandedKey === item.key;
          return (
            <View key={item.key} style={styles.faqPillCard}>
              <TouchableOpacity
                style={styles.faqQuestionRow}
                activeOpacity={0.8}
                onPress={() => handleToggleItem(item.key)}
              >
                <Text style={styles.faqQuestionText}>{item.q}</Text>
                <Ionicons
                  name={isOpen ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color={isDark ? '#E8CCB2' : '#9C7156'}
                  style={styles.faqChevron}
                />
              </TouchableOpacity>

              {isOpen && (
                <View style={styles.faqAnswerWrap}>
                  <View style={styles.faqAnswerDivider} />
                  <Text style={styles.faqAnswerText}>{item.a}</Text>
                </View>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
};

const getStyles = (Colors: any, isDark: boolean) =>
  StyleSheet.create({
    card: {
      marginHorizontal: 16,
      marginBottom: 8,
      padding: 16,
      borderRadius: 22,
      overflow: 'hidden',
      backgroundColor: isDark ? '#121212' : '#FAF7F2',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8D8C8',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: isDark ? 0 : 0.04,
      shadowRadius: 8,
      elevation: isDark ? 0 : 2,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      marginBottom: 14,
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      flex: 1,
    },
    headerTitle: {
      fontSize: 17,
      fontWeight: '800',
      color: Colors.textPrimary,
      letterSpacing: -0.2,
    },
    seeAllText: {
      fontSize: 13.5,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#9C7156',
    },
    listWrap: {
      gap: 10,
    },
    faqPillCard: {
      borderRadius: 22,
      backgroundColor: isDark ? '#1B1A19' : '#FFFFFF',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0 : 0.04,
      shadowRadius: 6,
      elevation: isDark ? 0 : 1,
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
    faqChevron: {
      flexShrink: 0,
    },
    faqAnswerWrap: {
      paddingHorizontal: 16,
      paddingBottom: 14,
    },
    faqAnswerDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: isDark ? '#2A2623' : '#EFEAE3',
      marginBottom: 10,
    },
    faqAnswerText: {
      fontSize: 13,
      fontWeight: '400',
      color: Colors.textSecondary,
      lineHeight: 19.5,
    },
  });
