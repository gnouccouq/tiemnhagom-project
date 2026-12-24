// app/flash-sale.tsx
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  StatusBar,
  RefreshControl,
  Dimensions,
  ActivityIndicator,
  useWindowDimensions,
  TouchableOpacity,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ScalePressable } from '../src/components/ScalePressable';
import { FlashSaleCard } from '../src/components/FlashSaleCard';
import { useSettings } from '../src/context/SettingsContext';
import { useCart } from '../src/context/CartContext';
import {
  fetchFlashSaleData,
  FlashSaleData,
  FlashSaleStage,
  ProductWithFlashSale,
} from '../src/services/flashSaleService';

const { width, height } = Dimensions.get('window');

interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

export default function FlashSaleScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  // Trừ đủ padding ngoài (28) + viền stageBox (3 -> 4) + padding trong (20) + khoảng cách giữa 2 cột (10) = 62px để không bao giờ bị rớt thành 1 cột trên Android màn hình dài
  const stageCardWidth = Math.max(128, Math.floor((screenWidth - 62) / 2));
  const { t } = useSettings();
  const { cartCount } = useCart();

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const stageYMap = useRef<Record<string, number>>({});
  const showcaseYRef = useRef<number>(screenHeight);

  const [scrollY, setScrollY] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [flashSaleData, setFlashSaleData] = useState<FlashSaleData | null>(null);

  const [selectedPriceGroup, setSelectedPriceGroup] = useState<number | null>(null);
  const [activeStageId, setActiveStageId] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<'sale-desc' | 'price-asc' | 'price-desc'>('sale-desc');
  const [stageSubCat, setStageSubCat] = useState<Record<string, string>>({});
  const [expandedStages, setExpandedStages] = useState<Record<string, boolean>>({});
  const [timeLeft, setTimeLeft] = useState<TimeLeft>({ days: 0, hours: 0, minutes: 0, seconds: 0 });

  const loadData = useCallback(async (forceRefresh = false) => {
    try {
      const data = await fetchFlashSaleData('all', forceRefresh);
      setFlashSaleData(data);
    } catch (error) {
      console.error('Lỗi nạp dữ liệu Flash Sale Mùa Lễ Hội:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    loadData(true);
  }, [loadData]);

  // Live Countdown Timer
  useEffect(() => {
    if (!flashSaleData) return;
    const { status } = flashSaleData;
    const targetDate = status.isUpcoming ? status.startTime : status.endTime;
    if (!targetDate) return;

    const updateCountdown = () => {
      const distance = Math.max(0, targetDate.getTime() - Date.now());
      const days = Math.floor(distance / (1000 * 60 * 60 * 24));
      const hours = Math.floor((distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const minutes = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((distance % (1000 * 60)) / 1000);
      setTimeLeft({ days, hours, minutes, seconds });
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 1000);
    return () => clearInterval(interval);
  }, [flashSaleData]);

  const sortProducts = useCallback(
    (list: ProductWithFlashSale[]) => {
      const copy = [...list];
      copy.sort((a, b) => {
        if (sortBy === 'price-asc') return a.effectivePrice - b.effectivePrice;
        if (sortBy === 'price-desc') return b.effectivePrice - a.effectivePrice;
        return b.effectiveSalePercent - a.effectiveSalePercent;
      });
      return copy;
    },
    [sortBy]
  );

  const priceGroups = useMemo(
    () =>
      (flashSaleData?.settings?.priceGroups || [])
        .map(Number)
        .filter((n) => n > 0)
        .sort((a, b) => a - b),
    [flashSaleData]
  );

  const visibleStages: FlashSaleStage[] = useMemo(() => {
    if (!flashSaleData) return [];
    return flashSaleData.stages
      .map((stage) => {
        let prods = stage.products;
        if (selectedPriceGroup !== null) {
          prods = prods.filter(
            (p) => Number((p as any).flashSaleGroup) === selectedPriceGroup || p.effectivePrice === selectedPriceGroup
          );
        }
        return { ...stage, products: sortProducts(prods) };
      })
      .filter((s) => s.products.length > 0);
  }, [flashSaleData, selectedPriceGroup, sortProducts]);

  const status = flashSaleData?.status;
  const isRunning = Boolean(status?.isRunning);
  const isUpcoming = Boolean(status?.isUpcoming);

  const pad = (n: number) => String(n).padStart(2, '0');
  const dStr = pad(timeLeft.days);
  const hStr = pad(timeLeft.hours);
  const mStr = pad(timeLeft.minutes);
  const sStr = pad(timeLeft.seconds);

  const scrollToShowcase = () => {
    scrollRef.current?.scrollTo({ y: showcaseYRef.current - (insets.top + 56), animated: true });
  };

  const scrollToStage = (stageId: string) => {
    setActiveStageId(stageId);
    const y = stageYMap.current[stageId];
    if (typeof y === 'number') {
      scrollRef.current?.scrollTo({ y: Math.max(0, y - (insets.top + 146)), animated: true });
    }
  };

  const isStickyBarVisible = scrollY >= Math.max(200, showcaseYRef.current - (insets.top + 54));
  const currentActiveStageId = activeStageId || visibleStages[0]?.id || null;

  const renderFilterStripContent = () => (
    <>
      {visibleStages.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.quickJumpScroll}
        >
          {visibleStages.map((stage) => {
            const isActive = currentActiveStageId === stage.id;
            return (
              <ScalePressable
                key={stage.id}
                style={[styles.jumpPill, isActive && styles.jumpPillActive]}
                onPress={() => scrollToStage(stage.id)}
              >
                <Text
                  style={[styles.jumpPillText, isActive && styles.jumpPillTextActive]}
                  numberOfLines={1}
                >
                  {stage.shortNav}
                </Text>
                <View style={[styles.jumpCountBadge, isActive && styles.jumpCountBadgeActive]}>
                  <Text style={[styles.jumpCountText, isActive && styles.jumpCountTextActive]}>
                    {stage.products.length}
                  </Text>
                </View>
              </ScalePressable>
            );
          })}
        </ScrollView>
      )}

      <View style={styles.sortRow}>
        <View style={styles.miniTimerInline}>
          <Ionicons name="time-outline" size={13} color="#E8CCB2" />
          <Text style={styles.miniTimerText} numberOfLines={1}>
            {isUpcoming ? 'Mở bán' : 'Còn lại'} {timeLeft.days > 0 ? `${dStr}n ` : ''}
            {hStr}:{mStr}:{sStr}
          </Text>
        </View>

        <View style={styles.sortSegmentedWrap}>
          {(
            [
              { id: 'sale-desc', label: 'Giảm sâu' },
              { id: 'price-asc', label: 'Giá ↑' },
              { id: 'price-desc', label: 'Giá ↓' },
            ] as const
          ).map((opt) => (
            <ScalePressable
              key={opt.id}
              style={[styles.sortSegmentItem, sortBy === opt.id && styles.sortSegmentItemActive]}
              onPress={() => setSortBy(opt.id)}
            >
              <Text
                style={[
                  styles.sortSegmentText,
                  sortBy === opt.id && styles.sortSegmentTextActive,
                ]}
              >
                {opt.label}
              </Text>
            </ScalePressable>
          ))}
        </View>
      </View>
    </>
  );

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />

      {/* Header gốm trầm đồng nhất: nổi mượt trên Hero và liền khối với thanh phân loại khi cuộn */}
      <View
        style={[
          styles.fsHeaderWrap,
          { paddingTop: insets.top },
          isStickyBarVisible && styles.fsHeaderSolid,
        ]}
      >
        <View style={styles.fsHeaderRow}>
          <TouchableOpacity
            style={styles.fsHeaderBtn}
            activeOpacity={0.78}
            onPress={() => router.back()}
          >
            <Ionicons name="chevron-back" size={22} color="#FAF8F5" />
          </TouchableOpacity>

          <Text style={styles.fsHeaderTitle} numberOfLines={1}>
            {t('flashSaleTitle')}
          </Text>

          <TouchableOpacity
            style={styles.fsHeaderBtn}
            activeOpacity={0.78}
            onPress={() => router.push('/cart' as any)}
          >
            <Ionicons name="cart-outline" size={21} color="#FAF8F5" />
            {cartCount > 0 && (
              <View style={styles.fsCartBadge}>
                <Text style={styles.fsCartBadgeText}>{cartCount > 99 ? '99+' : cartCount}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {isStickyBarVisible && (
          <View style={styles.stickyFilterInner}>
            {renderFilterStripContent()}
          </View>
        )}
      </View>

      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 36 }}
        onScroll={(e) => setScrollY(e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor="#E8CCB2"
            colors={['#9C7156']}
          />
        }
      >
        {/* 1. MÀN HÌNH ĐẾM NGƯỢC FULL-SCREEN 100% MÀN HÌNH IPHONE/ANDROID KÈM ẢNH NỀN GIỐNG BẢN WEB */}
        <View
          style={[
            styles.fullscreenHero,
            { height: screenHeight, paddingTop: insets.top + 64, paddingBottom: Math.max(insets.bottom, 24) + 24 },
          ]}
        >
          <Image
            source={{
              uri:
                flashSaleData?.settings?.bannerUrl ||
                'https://tiemnhagom.vn/Asset/images/848763692_122118089709333721_8694091963918561225_n.jpg',
            }}
            style={styles.heroBgImage}
            contentFit="cover"
            transition={250}
            cachePolicy="disk"
          />
          <LinearGradient
            colors={['rgba(23, 6, 8, 0.62)', 'rgba(66, 15, 22, 0.72)', 'rgba(23, 6, 8, 0.96)']}
            locations={[0, 0.5, 1]}
            style={styles.heroVignette}
          />

          <View style={styles.heroInner}>
            <View style={styles.kickerRow}>
              <View style={[styles.liveDot, isRunning && styles.liveDotActive]} />
              <Text style={styles.kickerText}>
                {isRunning ? 'ĐANG MỞ BÁN • FLASH SALE MÙA LỄ HỘI' : 'MÙA LỄ HỘI GIÁNG SINH • SẮP MỞ BÁN'}
              </Text>
            </View>

            <Text style={styles.dateEmblem}>NOEL 2026</Text>

            <Text style={styles.heroTitle}>{status?.title || 'Mùa Lễ Hội Ấm Áp — Săn Quà Gốm'}</Text>
            <Text style={styles.heroSubtitle}>
              {status?.subtitle ||
                'Đón Giáng Sinh & năm mới an yên cùng các tác phẩm gốm thủ công tinh tuyển. Miễn phí gói quà & thiệp cho đơn từ 120K!'}
            </Text>

            {/* Đồng hồ đếm ngược 4 ô trắng lớn */}
            <Text style={styles.countdownCaption}>
              {isRunning ? 'CHƯƠNG TRÌNH KẾT THÚC SAU' : 'ĐẾM NGƯỢC TỚI GIỜ MỞ BÁN'}
            </Text>
            <View style={styles.countdownGrid}>
              {[
                { val: dStr, lbl: t('days') || 'Ngày' },
                { val: hStr, lbl: t('hours') || 'Giờ' },
                { val: mStr, lbl: t('minutes') || 'Phút' },
                { val: sStr, lbl: t('seconds') || 'Giây' },
              ].map((unit, idx) => (
                <React.Fragment key={unit.lbl}>
                  <View style={styles.cdTile}>
                    <Text style={styles.cdNum}>{unit.val}</Text>
                    <Text style={styles.cdLbl}>{unit.lbl}</Text>
                  </View>
                  {idx < 3 && <Text style={styles.cdSep}>:</Text>}
                </React.Fragment>
              ))}
            </View>

            {/* Dòng đặc quyền tối giản không khung viền */}
            <Text style={styles.perksLine}>
              Mùa Lễ Hội 14/12 – 31/12  ·  Đóng gói 5 lớp  ·  Gói quà free từ 120K
            </Text>

            {/* Nút CTA chính cuộn xuống kệ sản phẩm */}
            <ScalePressable style={styles.heroPrimaryBtn} onPress={scrollToShowcase}>
              <Text style={styles.heroPrimaryBtnText}>Xem kệ ưu đãi Giáng Sinh</Text>
              <Ionicons name="arrow-down" size={16} color="#111111" />
            </ScalePressable>
          </View>
        </View>

        {/* 2. THANH CHUYỂN NHANH DANH MỤC & SẮP XẾP */}
        <View
          onLayout={(e) => {
            showcaseYRef.current = e.nativeEvent.layout.y;
          }}
          style={[styles.filterStrip, isStickyBarVisible && { opacity: 0 }]}
        >
          {renderFilterStripContent()}
        </View>

        {/* 3. BANNER KỆ ĐỒNG GIÁ MÙA LỄ HỘI */}
        {priceGroups.length > 0 && (
          <LinearGradient
            colors={['#2D0A0E', '#5C1418', '#7A1C22']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.tierBanner}
          >
            <Text style={styles.tierKicker}>SĂN GỐM ĐỒNG GIÁ • MÙA LỄ HỘI</Text>
            <Text style={styles.tierTitle}>
              {selectedPriceGroup !== null
                ? `Kệ Đồng Giá ${selectedPriceGroup.toLocaleString('vi-VN')}đ`
                : 'Chọn nhanh Kệ Đồng Giá yêu thích'}
            </Text>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.tierTicketsRow}
            >
              {priceGroups.map((price) => {
                const isAct = selectedPriceGroup === price;
                const count =
                  flashSaleData?.allProducts.filter(
                    (p) => Number((p as any).flashSaleGroup) === price || p.effectivePrice === price
                  ).length || 0;
                return (
                  <ScalePressable
                    key={price}
                    style={[styles.tierTicket, isAct && styles.tierTicketActive]}
                    onPress={() => setSelectedPriceGroup(isAct ? null : price)}
                  >
                    <Text style={[styles.tierTicketPrice, isAct && styles.tierTicketPriceActive]}>
                      {Math.round(price / 1000)}K
                    </Text>
                    <Text style={[styles.tierTicketMeta, isAct && styles.tierTicketMetaActive]}>
                      {count > 0 ? `${count} mẫu` : 'Săn deal'}
                    </Text>
                  </ScalePressable>
                );
              })}

              {selectedPriceGroup !== null && (
                <ScalePressable
                  style={styles.tierResetBtn}
                  onPress={() => setSelectedPriceGroup(null)}
                >
                  <Text style={styles.tierResetBtnText}>Tất cả giá</Text>
                </ScalePressable>
              )}
            </ScrollView>
          </LinearGradient>
        )}

        {/* 4. CÁC KHỐI KỆ FLASH SALE PHÂN LOẠI SẢN PHẨM */}
        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color="#E8CCB2" />
            <Text style={styles.loadingText}>{t('loadingCeramics')}</Text>
          </View>
        ) : visibleStages.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="pricetags-outline" size={38} color="#E8CCB2" />
            <Text style={styles.emptyTitle}>{t('noFlashSale')}</Text>
            <Text style={styles.emptySub}>
              Các sản phẩm ưu đãi Mùa Lễ Hội Giáng Sinh đang được Tiệm cập nhật lên kệ.
            </Text>
            <ScalePressable
              style={styles.heroPrimaryBtn}
              onPress={() => router.push('/(tabs)/products')}
            >
              <Text style={styles.heroPrimaryBtnText}>{t('exploreOtherProducts')}</Text>
            </ScalePressable>
          </View>
        ) : (
          <View style={styles.stagesList}>
            {visibleStages.map((stage) => {
              const activeSub = stageSubCat[stage.id] || 'all';
              const isExpanded = Boolean(expandedStages[stage.id]);
              const filteredProds =
                activeSub === 'all'
                  ? stage.products
                  : stage.products.filter((p) => (p.category || '').trim() === activeSub);

              const boxColors: [string, string] =
                stage.theme === 'kiln' ? ['#2A1614', '#1B0E0D'] : ['#6A171E', '#4A0F14'];

              return (
                <View
                  key={stage.id}
                  onLayout={(e) => {
                    stageYMap.current[stage.id] = e.nativeEvent.layout.y + showcaseYRef.current;
                  }}
                  style={styles.stageSection}
                >
                  {/* Tiêu đề viên thuốc nổi gối lên viền trên khối */}
                  <View style={styles.stageCrownWrap}>
                    <View
                      style={[
                        styles.stageCrownPill,
                        stage.theme === 'kiln' && styles.stageCrownPillKiln,
                      ]}
                    >
                      <Text style={styles.stageCrownText} numberOfLines={1}>
                        {stage.crownTitle}
                      </Text>
                    </View>
                  </View>

                  <LinearGradient colors={boxColors} style={styles.stageBox}>
                    {/* Thanh lọc danh mục con cuộn ngang */}
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.stageSubPillsRow}
                    >
                      <ScalePressable
                        style={[styles.subPill, activeSub === 'all' && styles.subPillActive]}
                        onPress={() => setStageSubCat((prev) => ({ ...prev, [stage.id]: 'all' }))}
                      >
                        <Text
                          style={[
                            styles.subPillText,
                            activeSub === 'all' && styles.subPillTextActive,
                          ]}
                        >
                          Tất cả ({stage.products.length})
                        </Text>
                      </ScalePressable>

                      {stage.subCategories.map((sub) => {
                        const isAct = activeSub === sub;
                        const cnt = stage.products.filter((p) => (p.category || '').trim() === sub).length;
                        return (
                          <ScalePressable
                            key={sub}
                            style={[styles.subPill, isAct && styles.subPillActive]}
                            onPress={() => setStageSubCat((prev) => ({ ...prev, [stage.id]: sub }))}
                          >
                            <Text style={[styles.subPillText, isAct && styles.subPillTextActive]}>
                              {sub} ({cnt})
                            </Text>
                          </ScalePressable>
                        );
                      })}
                    </ScrollView>

                    {/* Cụm đồng hồ đếm ngược bo tròn trong khối */}
                    <View style={styles.stageTimerPill}>
                      <Text style={styles.stageTimerLbl}>
                        {isUpcoming ? 'MỞ BÁN SAU' : 'KẾT THÚC SAU'}
                      </Text>
                      <View style={styles.stageTimerBoxes}>
                        {[dStr, hStr, mStr, sStr].map((v, i) => (
                          <React.Fragment key={i}>
                            <View style={styles.stageTBox}>
                              <Text style={styles.stageTBoxText}>{v}</Text>
                            </View>
                            {i < 3 && <Text style={styles.stageTSep}>:</Text>}
                          </React.Fragment>
                        ))}
                      </View>
                    </View>

                    {/* Khay sản phẩm: Cuộn ngang mượt mà hoặc Bung lưới 2 cột */}
                    {isExpanded ? (
                      <View style={styles.stageGridExpanded}>
                        {filteredProds.map((p) => (
                          <FlashSaleCard key={p.id} product={p} cardWidth={stageCardWidth} />
                        ))}
                      </View>
                    ) : (
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        decelerationRate="fast"
                        snapToInterval={stageCardWidth + 10}
                        contentContainerStyle={styles.stageHorizontalTrack}
                      >
                        {filteredProds.map((p) => (
                          <FlashSaleCard key={p.id} product={p} cardWidth={stageCardWidth} />
                        ))}
                      </ScrollView>
                    )}

                    {/* Chân khối: Ghi chú & Nút xem toàn bộ */}
                    <View style={styles.stageFooter}>
                      <Text style={styles.stageNote}>{stage.note}</Text>
                      {filteredProds.length > 2 && (
                        <ScalePressable
                          style={styles.expandBtn}
                          onPress={() =>
                            setExpandedStages((prev) => ({ ...prev, [stage.id]: !isExpanded }))
                          }
                        >
                          <Text style={styles.expandBtnText}>
                            {isExpanded ? 'Thu gọn cuộn ngang' : `Xem toàn bộ ${filteredProds.length} mẫu`}
                          </Text>
                        </ScalePressable>
                      )}
                    </View>
                  </LinearGradient>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#170608',
  },
  fullscreenHero: {
    position: 'relative',
    width: '100%',
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: '#170608',
  },
  heroBgImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  heroVignette: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  heroInner: {
    position: 'relative',
    zIndex: 2,
    width: '100%',
    alignItems: 'center',
  },
  kickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#E8CCB2',
  },
  liveDotActive: {
    backgroundColor: '#EF4444',
  },
  kickerText: {
    color: '#E8CCB2',
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  dateEmblem: {
    fontSize: 44,
    fontWeight: '800',
    color: '#F7E7C6',
    letterSpacing: 3,
    lineHeight: 52,
    marginBottom: 8,
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: 8,
  },
  heroSubtitle: {
    fontSize: 13.5,
    color: 'rgba(250, 248, 245, 0.82)',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 22,
    paddingHorizontal: 6,
  },
  countdownCaption: {
    fontSize: 11,
    fontWeight: '700',
    color: '#E8CCB2',
    letterSpacing: 1.6,
    marginBottom: 10,
  },
  countdownGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginBottom: 20,
  },
  cdTile: {
    width: 66,
    paddingVertical: 11,
    borderRadius: 15,
    backgroundColor: '#FAF6F0',
    borderWidth: 1.5,
    borderColor: '#E5C287',
    alignItems: 'center',
  },
  cdNum: {
    fontSize: 26,
    fontWeight: '800',
    color: '#5C1418',
    lineHeight: 30,
  },
  cdLbl: {
    fontSize: 10,
    fontWeight: '700',
    color: '#8C5A2B',
    textTransform: 'uppercase',
    marginTop: 2,
  },
  cdSep: {
    fontSize: 20,
    fontWeight: '800',
    color: '#E5C287',
    marginTop: -10,
  },
  perksLine: {
    fontSize: 12,
    color: 'rgba(232, 204, 178, 0.9)',
    textAlign: 'center',
    marginBottom: 22,
  },
  heroPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    height: 48,
    paddingHorizontal: 26,
    borderRadius: 24,
  },
  heroPrimaryBtnText: {
    color: '#111111',
    fontSize: 14.5,
    fontWeight: '700',
  },

  /* Unified Flash Sale Dark Ceramic Header */
  fsHeaderWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 50,
  },
  fsHeaderSolid: {
    backgroundColor: '#24090D',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(229, 194, 135, 0.2)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 8,
  },
  fsHeaderRow: {
    height: 52,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  fsHeaderBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  fsHeaderTitle: {
    flex: 1,
    color: '#FAF8F5',
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  fsCartBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: '#9C7156',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#1B1410',
  },
  fsCartBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  stickyFilterInner: {
    paddingTop: 4,
    paddingBottom: 10,
    gap: 9,
  },

  /* Filter Strip */
  filterStrip: {
    paddingVertical: 11,
    backgroundColor: '#24090D',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(229, 194, 135, 0.2)',
    gap: 9,
  },
  quickJumpScroll: {
    paddingHorizontal: 14,
    gap: 7,
  },
  jumpPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 33,
    paddingLeft: 13,
    paddingRight: 8,
    borderRadius: 16.5,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  jumpPillActive: {
    backgroundColor: '#FAF8F5',
  },
  jumpPillText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#E8CCB2',
  },
  jumpPillTextActive: {
    color: '#2B2928',
    fontWeight: '700',
  },
  jumpCountBadge: {
    minWidth: 20,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  jumpCountBadgeActive: {
    backgroundColor: '#EAE1D7',
  },
  jumpCountText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#E8CCB2',
  },
  jumpCountTextActive: {
    color: '#7C5332',
  },
  sortRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    gap: 8,
  },
  miniTimerInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  miniTimerText: {
    color: '#E8CCB2',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  sortSegmentedWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 999,
    padding: 2.5,
    gap: 2,
    flexShrink: 0,
  },
  sortSegmentItem: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  sortSegmentItemActive: {
    backgroundColor: '#9C7156',
  },
  sortSegmentText: {
    color: '#D9C7B6',
    fontSize: 11.5,
    fontWeight: '600',
  },
  sortSegmentTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },

  /* Banner Đồng Giá */
  tierBanner: {
    marginHorizontal: 14,
    marginTop: 18,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#E8CCB2',
    padding: 16,
  },
  tierKicker: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: '#E8CCB2',
    marginBottom: 4,
  },
  tierTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 12,
  },
  tierTicketsRow: {
    gap: 8,
    alignItems: 'center',
  },
  tierTicket: {
    minWidth: 74,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 13,
    borderWidth: 1.2,
    borderColor: 'rgba(232, 204, 178, 0.45)',
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
  },
  tierTicketActive: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
  },
  tierTicketPrice: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  tierTicketPriceActive: {
    color: '#7E3524',
  },
  tierTicketMeta: {
    fontSize: 10.5,
    color: 'rgba(255, 255, 255, 0.8)',
  },
  tierTicketMetaActive: {
    color: '#7E3524',
  },
  tierResetBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#FFFFFF',
  },
  tierResetBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },

  /* Categorized Stages */
  stagesList: {
    paddingHorizontal: 14,
    paddingTop: 28,
    gap: 34,
  },
  stageSection: {
    position: 'relative',
  },
  stageCrownWrap: {
    alignItems: 'center',
    zIndex: 5,
    marginBottom: -15,
  },
  stageCrownPill: {
    backgroundColor: '#5B1F14',
    borderWidth: 1.5,
    borderColor: '#E8CCB2',
    paddingHorizontal: 18,
    paddingVertical: 7,
    borderRadius: 999,
    maxWidth: '88%',
  },
  stageCrownPillKiln: {
    backgroundColor: '#231B16',
  },
  stageCrownText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  stageBox: {
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#E8CCB2',
    paddingTop: 26,
    paddingBottom: 14,
  },
  stageSubPillsRow: {
    paddingHorizontal: 12,
    gap: 6,
    marginBottom: 10,
  },
  subPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.13)',
  },
  subPillActive: {
    backgroundColor: '#FAF8F5',
  },
  subPillText: {
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: 12,
    fontWeight: '600',
  },
  subPillTextActive: {
    color: '#5B1F14',
    fontWeight: '700',
  },
  stageTimerPill: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(0, 0, 0, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(232, 204, 178, 0.22)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    marginBottom: 14,
  },
  stageTimerLbl: {
    color: '#FAF8F5',
    fontSize: 11,
    fontWeight: '800',
  },
  stageTimerBoxes: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  stageTBox: {
    minWidth: 26,
    height: 24,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  stageTBoxText: {
    color: '#1F1B18',
    fontSize: 12,
    fontWeight: '800',
  },
  stageTSep: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 12,
  },
  stageHorizontalTrack: {
    paddingHorizontal: 10,
    gap: 10,
  },
  stageGridExpanded: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    rowGap: 10,
  },
  stageFooter: {
    marginTop: 12,
    paddingTop: 10,
    paddingHorizontal: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    gap: 8,
  },
  stageNote: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 11.5,
    textAlign: 'center',
    lineHeight: 16,
  },
  expandBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.65)',
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  expandBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },

  loadingBox: {
    paddingVertical: 64,
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    color: '#E8CCB2',
    fontSize: 13.5,
  },
  emptyBox: {
    margin: 16,
    padding: 32,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(232, 204, 178, 0.22)',
    alignItems: 'center',
    gap: 10,
  },
  emptyTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  emptySub: {
    color: 'rgba(250, 248, 245, 0.78)',
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 8,
  },
});
