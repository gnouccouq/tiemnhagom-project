import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Modal,
  Platform,
  Keyboard,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useThemeColor } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useDialog } from '../context/DialogContext';
import { AnimatedBottomSheetModal } from './AnimatedBottomSheetModal';
import { ScalePressable } from './ScalePressable';
import {
  ProductReviewItem,
  ProductReviewCriteria,
  RATING_LABELS_VI,
  CRITERIA_LABELS_VI,
  getProductReviews,
  submitProductReview,
  deleteProductReview,
} from '../services/reviewService';
import { triggerHaptic, triggerNotificationHaptic, Haptics } from '../utils/haptics';

interface ProductReviewsSectionProps {
  productId: string;
  productName: string;
  productImage?: string;
}

type ReviewFilter = 'all' | 'photos' | 'verified' | '5' | '4' | '3' | '2' | '1';

function formatRelativeTime(tsMs: number): string {
  const diffSec = Math.max(1, Math.floor((Date.now() - tsMs) / 1000));
  if (diffSec < 60) return 'Vừa xong';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} giờ trước`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay} ngày trước`;
  const d = new Date(tsMs);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

export const ProductReviewsSection: React.FC<ProductReviewsSectionProps> = ({
  productId,
  productName,
  productImage,
}) => {
  const Colors = useThemeColor();
  const isDark = Colors.cardBackground !== '#FFFFFF';
  const styles = getStyles(Colors, isDark);
  const { user, userProfile } = useAuth();
  const { t } = useSettings();
  const dialog = useDialog();
  const router = useRouter();

  const [reviews, setReviews] = useState<ProductReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [modalVisible, setModalVisible] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);

  // Form states
  const [rating, setRating] = useState<number>(5);
  const [criteria, setCriteria] = useState<ProductReviewCriteria>({
    ceramicQuality: 5,
    packaging: 5,
    appearance: 5,
  });
  const [comment, setComment] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const sheetScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const effectiveUid = userProfile?.uid || user?.uid || '';

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    getProductReviews(productId)
      .then((list) => {
        if (mounted) setReviews(list);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [productId]);

  const stats = useMemo(() => {
    const total = reviews.length;
    if (total === 0) {
      return {
        total: 0,
        avg: 0,
        counts: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } as Record<number, number>,
        ceramicAvg: 0,
        packagingAvg: 0,
        appearanceAvg: 0,
      };
    }
    const counts: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let sum = 0;
    let cSum = 0;
    let pSum = 0;
    let aSum = 0;
    let critCount = 0;

    reviews.forEach((r) => {
      const star = Math.min(5, Math.max(1, Math.round(r.rating)));
      counts[star] = (counts[star] || 0) + 1;
      sum += star;
      if (r.criteria) {
        cSum += r.criteria.ceramicQuality || star;
        pSum += r.criteria.packaging || star;
        aSum += r.criteria.appearance || star;
        critCount++;
      }
    });

    return {
      total,
      avg: sum / total,
      counts,
      ceramicAvg: critCount > 0 ? cSum / critCount : sum / total,
      packagingAvg: critCount > 0 ? pSum / critCount : sum / total,
      appearanceAvg: critCount > 0 ? aSum / critCount : sum / total,
    };
  }, [reviews]);

  const filteredReviews = useMemo(() => {
    return reviews.filter((r) => {
      if (filter === 'photos') return r.images.length > 0;
      if (filter === 'verified') return r.verifiedPurchase;
      if (['5', '4', '3', '2', '1'].includes(filter)) {
        return Math.round(r.rating) === Number(filter);
      }
      return true;
    });
  }, [reviews, filter]);

  const handleOpenWriteModal = () => {
    if (!user) {
      dialog.alert(t('notice') || 'Thông báo', t('reviewLoginRequired'), [
        { text: t('cancel') || 'Hủy', style: 'cancel' },
        {
          text: t('loginAction') || 'Đăng nhập',
          onPress: () => router.push('/auth/login' as any),
        },
      ]);
      return;
    }
    triggerHaptic(Haptics.ImpactFeedbackStyle.Light);
    setModalVisible(true);
  };

  const handlePickPhoto = async () => {
    if (photos.length >= 3) return;
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: 3 - photos.length,
        quality: 0.72,
      });
      if (!res.canceled && res.assets?.length) {
        const nextUris = res.assets.map((a) => a.uri).filter(Boolean);
        setPhotos((prev) => [...prev, ...nextUris].slice(0, 3));
      }
    } catch {
      // ignore
    }
  };

  const handleSubmit = async () => {
    if (!user || submitting) return;
    const trimmed = comment.trim();
    if (trimmed.length < 15) {
      triggerNotificationHaptic(Haptics.NotificationFeedbackType.Warning);
      dialog.alert(t('notice') || 'Thông báo', t('reviewMinLengthWarning'));
      return;
    }

    Keyboard.dismiss();
    setSubmitting(true);
    try {
      const created = await submitProductReview({
        productId,
        productName,
        productImage,
        userId: effectiveUid || user.uid,
        userName: userProfile?.name || user.displayName || 'Thành viên Tiệm Nhà Gốm',
        userEmail: userProfile?.email || user.email || '',
        userAvatar: userProfile?.avatar || user.photoURL || '',
        userPhone: userProfile?.phone || (user as any)?.phoneNumber || '',
        rating,
        criteria,
        comment: trimmed,
        localPhotoUris: photos,
      });

      triggerNotificationHaptic(Haptics.NotificationFeedbackType.Success);
      setReviews((prev) => [created, ...prev]);
      setComment('');
      setPhotos([]);
      setRating(5);
      setCriteria({ ceramicQuality: 5, packaging: 5, appearance: 5 });
      setModalVisible(false);
      // Chờ BottomSheet Modal đóng hoàn toàn (~280ms) rồi mới mở Dialog thông báo để tránh kẹt Modal trên iOS/Android
      setTimeout(() => {
        dialog.alert(t('success') || 'Thành công', t('reviewSubmitSuccess'));
      }, 280);
    } catch (err: any) {
      triggerNotificationHaptic(Haptics.NotificationFeedbackType.Error);
      setModalVisible(false);
      setTimeout(() => {
        dialog.alert(t('notice') || 'Thông báo', err?.message || 'Không thể gửi đánh giá lúc này.');
      }, 280);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteOwnReview = (reviewId: string) => {
    dialog.alert(t('reviewDeleteConfirmTitle'), t('reviewDeleteConfirmMsg'), [
      { text: t('cancel') || 'Hủy', style: 'cancel' },
      {
        text: t('delete') || 'Xóa',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteProductReview(reviewId);
            setReviews((prev) => prev.filter((r) => r.id !== reviewId));
            triggerNotificationHaptic(Haptics.NotificationFeedbackType.Success);
          } catch {
            // ignore
          }
        },
      },
    ]);
  };

  const renderStarsRow = (score: number, size = 14) => (
    <View style={styles.starsRow}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Ionicons
          key={n}
          name={n <= Math.round(score) ? 'star' : 'star-outline'}
          size={size}
          color="#C88A2B"
        />
      ))}
    </View>
  );

  const filterChips: { id: ReviewFilter; label: string }[] = [
    { id: 'all', label: t('reviewFilterAll') },
    { id: 'photos', label: t('reviewFilterWithPhotos') },
    { id: 'verified', label: t('reviewFilterVerified') },
    { id: '5', label: '5 ★' },
    { id: '4', label: '4 ★' },
    { id: '3', label: '3 ★' },
    { id: '2', label: '2 ★' },
    { id: '1', label: '1 ★' },
  ];

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.sectionTitle}>{t('productReviewsTitle')}</Text>
        <ScalePressable style={styles.writeBtnSmall} onPress={handleOpenWriteModal} activeScale={0.95}>
          <Ionicons name="create-outline" size={15} color="#FFFFFF" />
          <Text style={styles.writeBtnSmallText}>{t('writeReviewBtn')}</Text>
        </ScalePressable>
      </View>

      {/* Summary Card */}
      <View style={styles.summaryCard}>
        <View style={styles.summaryTopRow}>
          <View style={styles.scoreCol}>
            <View style={styles.scoreNumRow}>
              <Text style={styles.scoreBig}>
                {stats.total > 0 ? stats.avg.toFixed(1) : '5.0'}
              </Text>
              <Text style={styles.scoreOutOf}>/5</Text>
            </View>
            {renderStarsRow(stats.total > 0 ? stats.avg : 5, 15)}
            <Text style={styles.reviewCountText}>
              {(t('reviewCountLabel') || '{count} lượt đánh giá').replace('{count}', String(stats.total))}
            </Text>
          </View>

          <View style={styles.barsCol}>
            {[5, 4, 3, 2, 1].map((star) => {
              const count = stats.counts[star] || 0;
              const pct = stats.total > 0 ? Math.round((count / stats.total) * 100) : 0;
              return (
                <View key={star} style={styles.barRow}>
                  <Text style={styles.barLabel}>{star}★</Text>
                  <View style={styles.barTrack}>
                    <View style={[styles.barFill, { width: `${pct}%` }]} />
                  </View>
                  <Text style={styles.barCount}>{count}</Text>
                </View>
              );
            })}
          </View>
        </View>

        {stats.total > 0 && (
          <View style={styles.experienceBox}>
            <Text style={styles.experienceHeader}>{t('reviewByExperienceTitle')}</Text>
            {[
              { label: t('reviewCriteriaCeramic'), val: stats.ceramicAvg },
              { label: t('reviewCriteriaPackaging'), val: stats.packagingAvg },
              { label: t('reviewCriteriaAppearance'), val: stats.appearanceAvg },
            ].map((row) => (
              <View key={row.label} style={styles.expRow}>
                <Text style={styles.expLabel} numberOfLines={1}>
                  {row.label}
                </Text>
                <View style={styles.expRight}>
                  {renderStarsRow(row.val, 12)}
                  <Text style={styles.expVal}>{row.val.toFixed(1)}/5</Text>
                </View>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Filter Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        {filterChips.map((chip) => {
          const active = filter === chip.id;
          return (
            <TouchableOpacity
              key={chip.id}
              style={[styles.filterChip, active && styles.filterChipActive]}
              activeOpacity={0.78}
              onPress={() => {
                triggerHaptic(Haptics.ImpactFeedbackStyle.Light);
                setFilter(chip.id);
              }}
            >
              <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                {chip.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Reviews List */}
      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="small" color="#9C7156" />
        </View>
      ) : filteredReviews.length === 0 ? (
        <View style={styles.emptyCard}>
          <Ionicons name="chatbox-ellipses-outline" size={32} color={isDark ? '#E8CCB2' : '#9C7156'} />
          <Text style={styles.emptyTitle}>{t('reviewEmptyTitle')}</Text>
          <Text style={styles.emptyDesc}>{t('reviewEmptyDesc')}</Text>
        </View>
      ) : (
        <View style={styles.listWrap}>
          {filteredReviews.map((item) => {
            const isOwner = Boolean(
              user && (item.userId === user.uid || (effectiveUid && item.userId === effectiveUid))
            );
            const initial = (item.userName || 'K').trim().charAt(0).toUpperCase();
            return (
              <View key={item.id} style={styles.reviewCard}>
                <View style={styles.reviewHeader}>
                  <View style={styles.avatarCircle}>
                    <Text style={styles.avatarLetter}>{initial}</Text>
                  </View>
                  <View style={styles.reviewerCol}>
                    <View style={styles.reviewerTopRow}>
                      <Text style={styles.reviewerName} numberOfLines={1}>
                        {item.userName}
                      </Text>
                      <Text style={styles.reviewTime}>{formatRelativeTime(item.createdAtMs)}</Text>
                    </View>
                    <View style={styles.reviewRatingMeta}>
                      {renderStarsRow(item.rating, 13)}
                      <Text style={styles.ratingWord}>
                        {RATING_LABELS_VI[Math.round(item.rating)] || 'Tuyệt vời'}
                      </Text>
                    </View>
                  </View>
                </View>

                {item.verifiedPurchase && (
                  <View style={styles.verifiedRow}>
                    <Ionicons name="checkmark-circle" size={14} color="#9C7156" />
                    <Text style={styles.verifiedText}>{t('reviewVerifiedBadge')}</Text>
                  </View>
                )}

                {item.criteria && (
                  <View style={styles.criteriaTagsWrap}>
                    <View style={styles.criteriaTag}>
                      <Text style={styles.criteriaTagText}>
                        {t('reviewCriteriaCeramic')}: {CRITERIA_LABELS_VI.ceramicQuality[item.criteria.ceramicQuality] || `${item.criteria.ceramicQuality}★`}
                      </Text>
                    </View>
                    <View style={styles.criteriaTag}>
                      <Text style={styles.criteriaTagText}>
                        {t('reviewCriteriaPackaging')}: {CRITERIA_LABELS_VI.packaging[item.criteria.packaging] || `${item.criteria.packaging}★`}
                      </Text>
                    </View>
                    <View style={styles.criteriaTag}>
                      <Text style={styles.criteriaTagText}>
                        {t('reviewCriteriaAppearance')}: {CRITERIA_LABELS_VI.appearance[item.criteria.appearance] || `${item.criteria.appearance}★`}
                      </Text>
                    </View>
                  </View>
                )}

                {item.comment ? <Text style={styles.commentText}>{item.comment}</Text> : null}

                {item.images.length > 0 && (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.photosRow}
                  >
                    {item.images.map((uri, idx) => (
                      <TouchableOpacity
                        key={`${item.id}_img_${idx}`}
                        activeOpacity={0.85}
                        onPress={() => setPreviewPhoto(uri)}
                      >
                        <Image source={{ uri }} style={styles.reviewPhotoThumb} contentFit="cover" />
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                )}

                {isOwner && (
                  <TouchableOpacity
                    style={styles.deleteOwnBtn}
                    onPress={() => handleDeleteOwnReview(item.id)}
                  >
                    <Ionicons name="trash-outline" size={14} color={Colors.textMuted || '#9E968D'} />
                    <Text style={styles.deleteOwnText}>{t('delete') || 'Xóa'}</Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })}
        </View>
      )}

      {/* Write Review Bottom Sheet */}
      <AnimatedBottomSheetModal
        visible={modalVisible}
        onClose={() => !submitting && setModalVisible(false)}
        contentStyle={styles.sheetContent}
        showHandle={true}
        avoidKeyboard={true}
      >
        <Text style={styles.sheetTitle}>{t('reviewModalTitle')}</Text>

        <ScrollView
          ref={sheetScrollRef}
          style={styles.sheetScroll}
          contentContainerStyle={styles.sheetScrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.sheetProdRow}>
            {productImage ? (
              <Image source={{ uri: productImage }} style={styles.sheetProdThumb} contentFit="cover" />
            ) : null}
            <Text style={styles.sheetProdName} numberOfLines={2}>
              {productName}
            </Text>
          </View>

          <Text style={styles.sheetSectionLabel}>{t('reviewOverallLabel')}</Text>
          <View style={styles.bigStarsRow}>
            {[1, 2, 3, 4, 5].map((star) => (
              <TouchableOpacity
                key={star}
                style={styles.bigStarBtn}
                activeOpacity={0.75}
                onPress={() => {
                  triggerHaptic(Haptics.ImpactFeedbackStyle.Light);
                  setRating(star);
                }}
              >
                <Ionicons
                  name={star <= rating ? 'star' : 'star-outline'}
                  size={30}
                  color={star <= rating ? '#C88A2B' : isDark ? '#555' : '#D5CBC0'}
                />
                <Text
                  style={[
                    styles.bigStarLabel,
                    star === rating && styles.bigStarLabelActive,
                  ]}
                  numberOfLines={1}
                >
                  {RATING_LABELS_VI[star]}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.sheetSectionLabel}>{t('reviewExperienceLabel')}</Text>
          <View style={styles.criteriaEditorBox}>
            {(
              [
                { key: 'ceramicQuality', label: t('reviewCriteriaCeramic'), labelsMap: CRITERIA_LABELS_VI.ceramicQuality },
                { key: 'packaging', label: t('reviewCriteriaPackaging'), labelsMap: CRITERIA_LABELS_VI.packaging },
                { key: 'appearance', label: t('reviewCriteriaAppearance'), labelsMap: CRITERIA_LABELS_VI.appearance },
              ] as const
            ).map((row) => (
              <View key={row.key} style={styles.criteriaEditRow}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={styles.criteriaEditLabel} numberOfLines={1}>
                    {row.label}
                  </Text>
                  <Text style={styles.criteriaEditValText}>
                    {row.labelsMap[criteria[row.key]]}
                  </Text>
                </View>
                <View style={styles.starsRow}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <TouchableOpacity
                      key={n}
                      hitSlop={{ top: 6, bottom: 6, left: 3, right: 3 }}
                      onPress={() => {
                        triggerHaptic(Haptics.ImpactFeedbackStyle.Light);
                        setCriteria((prev) => ({ ...prev, [row.key]: n }));
                      }}
                    >
                      <Ionicons
                        name={n <= criteria[row.key] ? 'star' : 'star-outline'}
                        size={20}
                        color={n <= criteria[row.key] ? '#C88A2B' : isDark ? '#555' : '#D5CBC0'}
                      />
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ))}
          </View>

          <TextInput
            style={styles.commentInput}
            value={comment}
            onChangeText={setComment}
            onFocus={() => {
              setTimeout(() => {
                sheetScrollRef.current?.scrollToEnd({ animated: true });
              }, 160);
            }}
            placeholder={t('reviewCommentPlaceholder')}
            placeholderTextColor={isDark ? 'rgba(245,245,245,0.42)' : '#9E968D'}
            multiline
            maxLength={1000}
            textAlignVertical="top"
          />

          <View style={styles.photoPickerRow}>
            {photos.map((uri, i) => (
              <View key={`${uri}_${i}`} style={styles.pickedPhotoWrap}>
                <Image source={{ uri }} style={styles.pickedPhoto} contentFit="cover" />
                <TouchableOpacity
                  style={styles.removePhotoBtn}
                  onPress={() => setPhotos((prev) => prev.filter((_, idx) => idx !== i))}
                >
                  <Ionicons name="close" size={12} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            ))}
            {photos.length < 3 && (
              <TouchableOpacity style={styles.addPhotoBox} activeOpacity={0.8} onPress={handlePickPhoto}>
                <Ionicons name="camera-outline" size={22} color={isDark ? '#E8CCB2' : '#7C5332'} />
                <Text style={styles.addPhotoText}>
                  {(t('reviewAddPhotos') || 'Thêm hình ảnh ({count}/3)').replace('{count}', String(photos.length))}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </ScrollView>

        <View style={styles.sheetFooter}>
          <TouchableOpacity
            style={[styles.submitBtn, submitting && { opacity: 0.65 }]}
            activeOpacity={0.85}
            disabled={submitting}
            onPress={handleSubmit}
          >
            {submitting ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="send" size={16} color="#FFFFFF" />
            )}
            <Text style={styles.submitBtnText}>
              {submitting ? t('reviewSubmitting') : t('reviewSubmitBtn')}
            </Text>
          </TouchableOpacity>
        </View>
      </AnimatedBottomSheetModal>

      {/* Fullscreen Photo Preview */}
      <Modal visible={Boolean(previewPhoto)} transparent animationType="fade" onRequestClose={() => setPreviewPhoto(null)}>
        <TouchableOpacity
          style={styles.photoModalBackdrop}
          activeOpacity={1}
          onPress={() => setPreviewPhoto(null)}
        >
          {previewPhoto && (
            <Image source={{ uri: previewPhoto }} style={styles.photoModalImage} contentFit="contain" />
          )}
        </TouchableOpacity>
      </Modal>
    </View>
  );
};

const getStyles = (Colors: any, isDark: boolean) =>
  StyleSheet.create({
    container: {
      paddingHorizontal: 0,
      marginTop: 22,
      marginBottom: 12,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 12,
    },
    sectionTitle: {
      fontSize: 17,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    writeBtnSmall: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: '#9C7156',
      paddingHorizontal: 14,
      height: 36,
      borderRadius: 18,
    },
    writeBtnSmallText: {
      color: '#FFFFFF',
      fontSize: 13,
      fontWeight: '700',
    },
    summaryCard: {
      backgroundColor: isDark ? '#121212' : '#FFFFFF',
      borderRadius: 20,
      padding: 16,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8E1D8',
      marginBottom: 12,
    },
    summaryTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 16,
    },
    scoreCol: {
      alignItems: 'center',
      width: 102,
      paddingRight: 12,
      borderRightWidth: StyleSheet.hairlineWidth,
      borderRightColor: isDark ? '#262626' : '#ECE5DC',
    },
    scoreNumRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
    },
    scoreBig: {
      fontSize: 30,
      fontWeight: '800',
      color: Colors.textPrimary,
    },
    scoreOutOf: {
      fontSize: 14,
      fontWeight: '600',
      color: Colors.textMuted || '#9E968D',
      marginLeft: 2,
    },
    reviewCountText: {
      fontSize: 11.5,
      color: Colors.textSecondary,
      marginTop: 5,
      textAlign: 'center',
    },
    starsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
    },
    barsCol: {
      flex: 1,
      gap: 5,
    },
    barRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    barLabel: {
      width: 24,
      fontSize: 11.5,
      fontWeight: '600',
      color: Colors.textSecondary,
    },
    barTrack: {
      flex: 1,
      height: 6,
      borderRadius: 3,
      backgroundColor: isDark ? '#242424' : '#F2ECE4',
      overflow: 'hidden',
    },
    barFill: {
      height: '100%',
      borderRadius: 3,
      backgroundColor: '#9C7156',
    },
    barCount: {
      width: 22,
      fontSize: 11.5,
      color: Colors.textMuted || '#9E968D',
      textAlign: 'right',
    },
    experienceBox: {
      marginTop: 14,
      paddingTop: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: isDark ? '#262626' : '#ECE5DC',
      gap: 7,
    },
    experienceHeader: {
      fontSize: 13,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#7C5332',
      marginBottom: 2,
    },
    expRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    expLabel: {
      flex: 1,
      fontSize: 12.5,
      color: Colors.textSecondary,
    },
    expRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    expVal: {
      fontSize: 12,
      fontWeight: '700',
      color: Colors.textPrimary,
      width: 34,
      textAlign: 'right',
    },
    filterRow: {
      gap: 8,
      paddingBottom: 12,
    },
    filterChip: {
      height: 34,
      paddingHorizontal: 14,
      borderRadius: 17,
      backgroundColor: isDark ? '#121212' : '#FFFFFF',
      borderWidth: 1,
      borderColor: isDark ? '#262422' : '#E8E1D8',
      alignItems: 'center',
      justifyContent: 'center',
    },
    filterChipActive: {
      backgroundColor: '#9C7156',
      borderColor: '#9C7156',
    },
    filterChipText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: Colors.textPrimary,
    },
    filterChipTextActive: {
      color: '#FFFFFF',
    },
    loadingBox: {
      paddingVertical: 24,
      alignItems: 'center',
    },
    emptyCard: {
      backgroundColor: isDark ? '#121212' : '#FFFFFF',
      borderRadius: 20,
      padding: 24,
      alignItems: 'center',
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8E1D8',
      gap: 6,
    },
    emptyTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    emptyDesc: {
      fontSize: 13,
      color: Colors.textSecondary,
      textAlign: 'center',
      lineHeight: 19,
    },
    listWrap: {
      gap: 12,
    },
    reviewCard: {
      backgroundColor: isDark ? '#121212' : '#FFFFFF',
      borderRadius: 20,
      padding: 15,
      borderWidth: isDark ? 0 : 1,
      borderColor: isDark ? 'transparent' : '#E8E1D8',
    },
    reviewHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    avatarCircle: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: isDark ? '#33281D' : '#F4E4CE',
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarLetter: {
      fontSize: 15,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#7C5332',
    },
    reviewerCol: {
      flex: 1,
    },
    reviewerTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    reviewerName: {
      flex: 1,
      fontSize: 14,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    reviewTime: {
      fontSize: 11.5,
      color: Colors.textMuted || '#9E968D',
    },
    reviewRatingMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: 3,
    },
    ratingWord: {
      fontSize: 12,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#7C5332',
    },
    verifiedRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginTop: 8,
    },
    verifiedText: {
      fontSize: 12,
      fontWeight: '600',
      color: '#9C7156',
    },
    criteriaTagsWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginTop: 9,
    },
    criteriaTag: {
      backgroundColor: isDark ? '#1E1E1E' : '#FAF7F2',
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 8,
    },
    criteriaTagText: {
      fontSize: 11.5,
      color: Colors.textSecondary,
      fontWeight: '500',
    },
    commentText: {
      fontSize: 14,
      lineHeight: 20,
      color: Colors.textPrimary,
      marginTop: 10,
    },
    photosRow: {
      gap: 8,
      marginTop: 10,
    },
    reviewPhotoThumb: {
      width: 72,
      height: 72,
      borderRadius: 12,
      backgroundColor: isDark ? '#1E1E1E' : '#F6F4EC',
    },
    deleteOwnBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-end',
      gap: 4,
      marginTop: 8,
      paddingHorizontal: 8,
      paddingVertical: 4,
    },
    deleteOwnText: {
      fontSize: 12,
      color: Colors.textMuted || '#9E968D',
      fontWeight: '600',
    },
    sheetContent: {
      backgroundColor: isDark ? '#121212' : '#FFFFFF',
      borderTopLeftRadius: 26,
      borderTopRightRadius: 26,
      paddingHorizontal: 18,
      paddingBottom: Platform.OS === 'ios' ? 28 : 18,
      maxHeight: '88%',
    },
    sheetScroll: {
      flexShrink: 1,
    },
    sheetScrollContent: {
      paddingBottom: 10,
    },
    sheetFooter: {
      paddingTop: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: isDark ? '#262626' : '#ECE5DC',
      backgroundColor: isDark ? '#121212' : '#FFFFFF',
    },
    sheetTitle: {
      fontSize: 17,
      fontWeight: '700',
      color: Colors.textPrimary,
      textAlign: 'center',
      marginBottom: 14,
    },
    sheetProdRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: isDark ? '#1E1E1E' : '#FAF8F5',
      padding: 10,
      borderRadius: 14,
      marginBottom: 14,
    },
    sheetProdThumb: {
      width: 44,
      height: 44,
      borderRadius: 10,
    },
    sheetProdName: {
      flex: 1,
      fontSize: 14,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    sheetSectionLabel: {
      fontSize: 13.5,
      fontWeight: '700',
      color: isDark ? '#E8CCB2' : '#7C5332',
      marginBottom: 8,
    },
    bigStarsRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: 16,
    },
    bigStarBtn: {
      alignItems: 'center',
      flex: 1,
      gap: 4,
    },
    bigStarLabel: {
      fontSize: 11,
      color: Colors.textMuted || '#9E968D',
      fontWeight: '500',
    },
    bigStarLabelActive: {
      color: '#9C7156',
      fontWeight: '700',
    },
    criteriaEditorBox: {
      backgroundColor: isDark ? '#1E1E1E' : '#FAF8F5',
      borderRadius: 16,
      padding: 12,
      gap: 12,
      marginBottom: 14,
    },
    criteriaEditRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    criteriaEditLabel: {
      fontSize: 13,
      fontWeight: '600',
      color: Colors.textPrimary,
    },
    criteriaEditValText: {
      fontSize: 11.5,
      color: '#9C7156',
      fontWeight: '600',
      marginTop: 2,
    },
    commentInput: {
      minHeight: 104,
      borderRadius: 16,
      padding: 14,
      backgroundColor: isDark ? '#1E1E1E' : '#FAF8F5',
      borderWidth: 1,
      borderColor: isDark ? '#2C2A28' : '#E8E1D8',
      color: Colors.textPrimary,
      fontSize: 14,
      lineHeight: 20,
      marginBottom: 12,
    },
    photoPickerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginBottom: 16,
    },
    pickedPhotoWrap: {
      position: 'relative',
    },
    pickedPhoto: {
      width: 68,
      height: 68,
      borderRadius: 12,
    },
    removePhotoBtn: {
      position: 'absolute',
      top: -6,
      right: -6,
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: '#2B2928',
      alignItems: 'center',
      justifyContent: 'center',
    },
    addPhotoBox: {
      height: 68,
      paddingHorizontal: 14,
      borderRadius: 14,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: isDark ? '#443B34' : '#CBB8A6',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
    },
    addPhotoText: {
      fontSize: 11.5,
      fontWeight: '600',
      color: isDark ? '#E8CCB2' : '#7C5332',
    },
    submitBtn: {
      height: 52,
      borderRadius: 26,
      backgroundColor: '#9C7156',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    submitBtnText: {
      color: '#FFFFFF',
      fontSize: 15.5,
      fontWeight: '700',
    },
    photoModalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.92)',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 16,
    },
    photoModalImage: {
      width: '100%',
      height: '80%',
    },
  });
