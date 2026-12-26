// app/(tabs)/index.tsx
import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useThemeColor } from '../../src/constants/theme';
import { useAuth } from '../../src/context/AuthContext';
import { useSettings } from '../../src/context/SettingsContext';
import { subscribeOrders, updateOrderStatus } from '../../src/services/adminOrderService';
import { subscribeRentalOrders } from '../../src/services/adminRentalOrderService';
import {
  subscribeProducts,
  subscribeRestockAlerts,
  subscribeInventoryLogs,
} from '../../src/services/adminProductService';
import {
  getOrderSalesChannelGroup,
  subscribeRecentContacts,
  subscribeRecentReviews,
  toMillisSafe,
  ContactMessageItem,
  ProductReviewItem,
  SalesChannelGroup,
} from '../../src/services/adminOverviewService';
import { InventoryLog, Order, Product, RentalOrder, RestockAlert } from '../../src/types';
import { formatCurrency } from '../../src/utils/format';
import { ScalePressable } from '../../src/components/ScalePressable';
import { FadingHeaderBackdrop } from '../../src/components/FadingHeaderBackdrop';

type RevenuePeriodType = 'month' | 'today' | 'week' | 'year' | 'all';
type ChartTabType = 'day' | 'hour' | 'weekday';
type ChannelFilterType = 'all' | SalesChannelGroup;
type RankingPeriodType = 'month' | 'today' | 'all';
type ActivityFilterType = 'all' | 'order' | 'review' | 'inquiry' | 'inventory';

interface UnifiedOrderRecord {
  id: string;
  orderType: 'standard' | 'rental';
  orderCode: string;
  customerName: string;
  totalAmount: number;
  status: string;
  paymentMethod: string;
  channelGroup: SalesChannelGroup;
  isPos: boolean;
  isCancelled: boolean;
  createdAtMs: number;
  items: { id?: string; name: string; price: number; quantity: number; cost?: number }[];
  rawOrder?: Order;
  rawRental?: RentalOrder;
}

interface ActivityEventItem {
  id: string;
  category: Exclude<ActivityFilterType, 'all'>;
  ts: number;
  icon: keyof typeof Ionicons.glyphMap;
  titlePrimary: string;
  titleAction: string;
  titleHighlight: string;
  snippet?: string;
  badgeText: string;
  isEmphasized?: boolean;
  canQuickApprove?: boolean;
  approveOrderId?: string;
  onPress?: () => void;
}

export default function OverviewScreen() {
  const insets = useSafeAreaInsets();
  const Colors = useThemeColor();
  const isDark = Colors.cardBackground !== '#FFFFFF';
  const router = useRouter();
  const { adminProfile, lockShift, checkPermission } = useAuth();
  const { t } = useSettings();
  const canOverview = checkPermission('overview');

  // 6 nguồn dữ liệu đồng bộ thời gian thực giống hệt Web Dashboard
  const [orders, setOrders] = useState<Order[]>([]);
  const [rentalOrders, setRentalOrders] = useState<RentalOrder[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [restockAlerts, setRestockAlerts] = useState<RestockAlert[]>([]);
  const [inventoryLogs, setInventoryLogs] = useState<InventoryLog[]>([]);
  const [reviews, setReviews] = useState<ProductReviewItem[]>([]);
  const [contacts, setContacts] = useState<ContactMessageItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  // Bộ lọc Biểu đồ Doanh thu thuần (Web parity)
  const [revenuePeriod, setRevenuePeriod] = useState<RevenuePeriodType>('month');
  const [channelFilter, setChannelFilter] = useState<ChannelFilterType>('all');
  const [chartTab, setChartTab] = useState<ChartTabType>('day');
  const [selectedBarIndex, setSelectedBarIndex] = useState<number | null>(null);

  // Bộ lọc Top 10 Hàng bán chạy & Top 10 Khách mua nhiều nhất
  const [topProductPeriod, setTopProductPeriod] = useState<RankingPeriodType>('month');
  const [expandTopProducts, setExpandTopProducts] = useState(false);
  const [topCustomerPeriod, setTopCustomerPeriod] = useState<RankingPeriodType>('month');
  const [expandTopCustomers, setExpandTopCustomers] = useState(false);

  // Bộ lọc Hoạt động gần đây (5 tabs)
  const [activityFilter, setActivityFilter] = useState<ActivityFilterType>('all');
  const [activityLimit, setActivityLimit] = useState(10);

  useEffect(() => {
    if (adminProfile && !canOverview) {
      if (checkPermission('pos')) {
        router.replace('/(tabs)/pos');
      } else if (checkPermission('orders')) {
        router.replace('/(tabs)/orders');
      } else if (checkPermission('inventory')) {
        router.replace('/(tabs)/inventory');
      } else {
        router.replace('/(tabs)/more');
      }
    }
  }, [adminProfile, canOverview]);

  useEffect(() => {
    if (!canOverview) return;
    const unsubOrders = subscribeOrders(setOrders);
    const unsubRentals = subscribeRentalOrders(setRentalOrders);
    const unsubProducts = subscribeProducts(setProducts);
    const unsubAlerts = subscribeRestockAlerts(setRestockAlerts);
    const unsubLogs = subscribeInventoryLogs(setInventoryLogs);
    const unsubReviews = subscribeRecentReviews(setReviews);
    const unsubContacts = subscribeRecentContacts(setContacts);

    return () => {
      unsubOrders();
      unsubRentals();
      unsubProducts();
      unsubAlerts();
      unsubLogs();
      unsubReviews();
      unsubContacts();
    };
  }, [canOverview]);

  const onRefresh = () => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 700);
  };

  // Gộp Đơn mua hàng + Đơn thuê Decor thành tập dữ liệu thống nhất (giống overviewOrdersData trên Web)
  const unifiedOrders = useMemo<UnifiedOrderRecord[]>(() => {
    const standard: UnifiedOrderRecord[] = orders.map((o) => {
      const ch = getOrderSalesChannelGroup(o);
      const isPos = ch === 'pos';
      return {
        id: o.id,
        orderType: 'standard',
        orderCode: o.orderCode || o.id,
        customerName: o.shippingAddress?.fullName || o.customerName || t('guestCustomer'),
        totalAmount: Number(o.totalAmount) || 0,
        status: o.status,
        paymentMethod: o.paymentMethod || 'cod',
        channelGroup: ch,
        isPos,
        isCancelled: o.status === 'cancelled',
        createdAtMs: toMillisSafe(o.createdAt),
        items: Array.isArray(o.items)
          ? o.items.map((it) => ({
              id: it.id,
              name: it.name || 'Sản phẩm',
              price: Number(it.price) || 0,
              quantity: Number(it.quantity) || 1,
              cost: (it as any).cost,
            }))
          : [],
        rawOrder: o,
      };
    });

    const rentals: UnifiedOrderRecord[] = rentalOrders.map((r) => ({
      id: r.id,
      orderType: 'rental',
      orderCode: r.orderCode || r.id,
      customerName: r.customerName || t('guestCustomer'),
      totalAmount: Number(r.totalAmount) || 0,
      status: r.status,
      paymentMethod: 'vietqr',
      channelGroup: 'web_app',
      isPos: false,
      isCancelled: r.status === 'cancelled',
      createdAtMs: toMillisSafe(r.createdAt),
      items: Array.isArray(r.items)
        ? r.items.map((it) => ({
            id: it.id,
            name: it.name || 'Đồ Decor',
            price: Number(it.rentalPrice) || 0,
            quantity: Number(it.quantity) || 1,
          }))
        : [],
      rawRental: r,
    }));

    return [...standard, ...rentals];
  }, [orders, rentalOrders, t]);

  // Helper lọc đơn theo chu kỳ
  const filterUnifiedByPeriod = (
    list: UnifiedOrderRecord[],
    period: RevenuePeriodType | RankingPeriodType,
    includeCancelled = false
  ) => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOf7Days = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const startOfYear = new Date(now.getFullYear(), 0, 1).getTime();

    return list.filter((o) => {
      if (!includeCancelled && o.isCancelled) return false;
      if (o.createdAtMs <= 0) return period === 'all';
      if (period === 'today') return o.createdAtMs >= startOfToday;
      if (period === 'week') return o.createdAtMs >= startOf7Days;
      if (period === 'month') return o.createdAtMs >= startOfMonth;
      if (period === 'year') return o.createdAtMs >= startOfYear;
      return true;
    });
  };

  // SECTION 1: Kết quả bán hàng hôm nay (4 chỉ số chuẩn Web Dashboard)
  const todayMetrics = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).getTime();

    // Cùng kỳ tháng trước (từ ngày 1 tháng trước đến cùng ngày/giờ tháng trước)
    const startOfThisMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
    const sameMomentLastMonth = new Date(
      now.getFullYear(),
      now.getMonth() - 1,
      Math.min(now.getDate(), new Date(now.getFullYear(), now.getMonth(), 0).getDate()),
      now.getHours(),
      now.getMinutes(),
      now.getSeconds()
    ).getTime();

    let todayRevenue = 0;
    let todayOrderCount = 0;
    let todayCancelledAmount = 0;
    let todayCancelledCount = 0;
    let yesterdayRevenue = 0;
    let thisMonthMtdRevenue = 0;
    let lastMonthMtdRevenue = 0;

    unifiedOrders.forEach((o) => {
      const ts = o.createdAtMs;
      if (ts >= startOfToday) {
        if (o.isCancelled) {
          todayCancelledCount += 1;
          todayCancelledAmount += o.totalAmount;
        } else {
          todayOrderCount += 1;
          todayRevenue += o.totalAmount;
        }
      } else if (ts >= startOfYesterday && ts < startOfToday && !o.isCancelled) {
        yesterdayRevenue += o.totalAmount;
      }

      if (!o.isCancelled) {
        if (ts >= startOfThisMonth) {
          thisMonthMtdRevenue += o.totalAmount;
        } else if (ts >= startOfLastMonth && ts <= sameMomentLastMonth) {
          lastMonthMtdRevenue += o.totalAmount;
        }
      }
    });

    const growthVsYesterday =
      yesterdayRevenue > 0
        ? Math.round(((todayRevenue - yesterdayRevenue) / yesterdayRevenue) * 100)
        : todayRevenue > 0
          ? 100
          : 0;

    const growthVsLastMonth =
      lastMonthMtdRevenue > 0
        ? Math.round(((thisMonthMtdRevenue - lastMonthMtdRevenue) / lastMonthMtdRevenue) * 100)
        : thisMonthMtdRevenue > 0
          ? 100
          : 0;

    return {
      todayRevenue,
      todayOrderCount,
      todayCancelledAmount,
      todayCancelledCount,
      growthVsYesterday,
      growthVsLastMonth,
    };
  }, [unifiedOrders]);

  // SECTION 2: Biểu đồ Doanh thu thuần + 3 Kênh bán hàng + 3 Tab (Ngày / Giờ / Thứ) + KPI kỳ chọn
  const revenueAnalytics = useMemo(() => {
    const periodOrdersAllStatus = filterUnifiedByPeriod(unifiedOrders, revenuePeriod, true);
    const periodValidOrders = periodOrdersAllStatus.filter((o) => !o.isCancelled);

    // Tóm tắt 3 kênh trên toàn bộ đơn hợp lệ của kỳ
    const channelSummary: Record<SalesChannelGroup, { rev: number; count: number }> = {
      web_app: { rev: 0, count: 0 },
      pos: { rev: 0, count: 0 },
      social: { rev: 0, count: 0 },
    };
    let allChannelRev = 0;

    periodValidOrders.forEach((o) => {
      channelSummary[o.channelGroup].rev += o.totalAmount;
      channelSummary[o.channelGroup].count += 1;
      allChannelRev += o.totalAmount;
    });

    const activeOrdersAllStatus =
      channelFilter === 'all'
        ? periodOrdersAllStatus
        : periodOrdersAllStatus.filter((o) => o.channelGroup === channelFilter);

    const activeValidOrders = activeOrdersAllStatus.filter((o) => !o.isCancelled);
    const activeCancelledOrders = activeOrdersAllStatus.filter((o) => o.isCancelled);

    let netRevenue = 0;
    let estCostTotal = 0;
    let cashSales = 0;
    let vietqrSales = 0;
    let cardCodSales = 0;

    activeValidOrders.forEach((o) => {
      netRevenue += o.totalAmount;

      let orderCost = 0;
      if (o.items.length > 0) {
        o.items.forEach((it) => {
          const unitCost = it.cost || it.price * 0.45;
          orderCost += unitCost * it.quantity;
        });
      } else {
        orderCost = o.totalAmount * 0.45;
      }
      estCostTotal += orderCost;

      const pm = o.paymentMethod.toLowerCase();
      if (pm === 'cash' || pm === 'tien_mat') {
        cashSales += o.totalAmount;
      } else if (pm === 'vietqr' || pm === 'transfer' || pm === 'chuyen_khoan') {
        vietqrSales += o.totalAmount;
      } else {
        cardCodSales += o.totalAmount;
      }
    });

    const estGrossProfit = Math.max(0, netRevenue - estCostTotal);
    const profitMargin = netRevenue > 0 ? Math.round((estGrossProfit / netRevenue) * 100) : 55;
    const avgOrderValue =
      activeValidOrders.length > 0 ? Math.round(netRevenue / activeValidOrders.length) : 0;
    const cancelRate =
      activeOrdersAllStatus.length > 0
        ? Math.round((activeCancelledOrders.length / activeOrdersAllStatus.length) * 100)
        : 0;

    // Tạo cột biểu đồ theo 3 tab: Theo ngày / Theo giờ / Theo thứ
    const bars: { label: string; value: number; count: number }[] = [];
    const now = new Date();

    if (chartTab === 'hour') {
      const hourSums = new Array(24).fill(0);
      const hourCounts = new Array(24).fill(0);
      activeValidOrders.forEach((o) => {
        if (o.createdAtMs > 0) {
          const h = new Date(o.createdAtMs).getHours();
          if (h >= 0 && h < 24) {
            hourSums[h] += o.totalAmount;
            hourCounts[h] += 1;
          }
        }
      });
      for (let h = 0; h < 24; h++) {
        bars.push({
          label: `${h < 10 ? '0' + h : h}h`,
          value: hourSums[h],
          count: hourCounts[h],
        });
      }
    } else if (chartTab === 'weekday') {
      const weekdayLabels = [
        t('weekdayMon'),
        t('weekdayTue'),
        t('weekdayWed'),
        t('weekdayThu'),
        t('weekdayFri'),
        t('weekdaySat'),
        t('weekdaySun'),
      ];
      const sums = new Array(7).fill(0);
      const counts = new Array(7).fill(0);
      activeValidOrders.forEach((o) => {
        if (o.createdAtMs > 0) {
          const dayIdx = new Date(o.createdAtMs).getDay();
          const targetIdx = dayIdx === 0 ? 6 : dayIdx - 1;
          sums[targetIdx] += o.totalAmount;
          counts[targetIdx] += 1;
        }
      });
      weekdayLabels.forEach((lbl, i) => {
        bars.push({ label: lbl, value: sums[i], count: counts[i] });
      });
    } else {
      // Theo ngày trong tháng (1..daysInMonth)
      const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      const sums = new Array(daysInMonth).fill(0);
      const counts = new Array(daysInMonth).fill(0);
      activeValidOrders.forEach((o) => {
        if (o.createdAtMs > 0) {
          const dNum = new Date(o.createdAtMs).getDate();
          if (dNum >= 1 && dNum <= daysInMonth) {
            sums[dNum - 1] += o.totalAmount;
            counts[dNum - 1] += 1;
          }
        }
      });
      for (let d = 1; d <= daysInMonth; d++) {
        bars.push({
          label: d < 10 ? `0${d}` : `${d}`,
          value: sums[d - 1],
          count: counts[d - 1],
        });
      }
    }

    const maxBarValue = Math.max(...bars.map((b) => b.value), 1);

    return {
      channelSummary,
      allChannelRev,
      netRevenue,
      validCount: activeValidOrders.length,
      cancelledCount: activeCancelledOrders.length,
      estGrossProfit,
      profitMargin,
      avgOrderValue,
      cancelRate,
      cashSales,
      vietqrSales,
      cardCodSales,
      bars,
      maxBarValue,
    };
  }, [unifiedOrders, revenuePeriod, channelFilter, chartTab, t]);

  // SECTION 3: Cảnh báo thông minh (bao gồm cả biến thể/combo hết hàng & đơn thuê Decor & tin nhắn)
  const smartAlerts = useMemo(() => {
    // Tuyệt đối không tính đơn POS vào đơn mới cần xác nhận
    const pendingOnlineOrders = orders.filter((o) => {
      const isPos = getOrderSalesChannelGroup(o) === 'pos';
      return !isPos && o.status === 'pending';
    });

    const pendingRentals = rentalOrders.filter((r) => r.status === 'pending_deposit');

    let outOfStockCount = 0;
    let lowStockCount = 0;

    products.forEach((p) => {
      if (p.isHidden) return;
      if (p.productType === 'combo' && Array.isArray(p.comboVariants) && p.comboVariants.length > 0) {
        p.comboVariants.forEach((v: any) => {
          const vStock = v.stock !== undefined && v.stock !== null ? Number(v.stock) : Number(p.stock) || 0;
          if (v.manualOutOfStock || vStock <= 0) {
            outOfStockCount += 1;
          } else if (vStock <= 5) {
            lowStockCount += 1;
          }
        });
      } else if (Array.isArray(p.variants) && p.variants.length > 0) {
        p.variants.forEach((v) => {
          const vStock = v.stock !== undefined && v.stock !== null ? Number(v.stock) : Number(p.stock) || 0;
          if (v.isOutOfStock || vStock <= 0) {
            outOfStockCount += 1;
          } else if (vStock <= 5) {
            lowStockCount += 1;
          }
        });
      } else {
        const st = Number(p.stock) || 0;
        if (st <= 0) {
          outOfStockCount += 1;
        } else if (st <= 5) {
          lowStockCount += 1;
        }
      }
    });

    const pendingRestockCount = restockAlerts.filter((a) => a.status === 'pending').length;
    const unreadContactCount = contacts.filter((c) => !c.status || c.status === 'new').length;

    return {
      pendingOnlineCount: pendingOnlineOrders.length,
      pendingRentalCount: pendingRentals.length,
      outOfStockCount,
      lowStockCount,
      pendingRestockCount,
      unreadContactCount,
    };
  }, [orders, rentalOrders, products, restockAlerts, contacts]);

  // SECTION 4: Top 10 Hàng bán chạy (tính động theo doanh thu đơn hàng như Web Dashboard)
  const productImageLookup = useMemo(() => {
    const map = new Map<string, string>();
    products.forEach((p) => {
      const img = p.imageUrl || (p.images && p.images[0]) || '';
      if (img) {
        if (p.id) map.set(p.id, img);
        if (p.name) map.set(p.name.trim().toLowerCase(), img);
      }
    });
    return map;
  }, [products]);

  const top10Products = useMemo(() => {
    const filtered = filterUnifiedByPeriod(unifiedOrders, topProductPeriod, false);
    const salesMap = new Map<string, { name: string; revenue: number; qty: number; imageUrl: string }>();

    filtered.forEach((o) => {
      o.items.forEach((item) => {
        const key = item.name.trim().toLowerCase();
        const rev = item.price * item.quantity;
        const existing = salesMap.get(key);
        const img =
          (item.id && productImageLookup.get(item.id)) || productImageLookup.get(key) || '';
        if (existing) {
          existing.revenue += rev;
          existing.qty += item.quantity;
          if (!existing.imageUrl && img) existing.imageUrl = img;
        } else {
          salesMap.set(key, {
            name: item.name,
            revenue: rev,
            qty: item.quantity,
            imageUrl: img,
          });
        }
      });
    });

    const sorted = Array.from(salesMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10);

    const maxRev = sorted.length > 0 ? Math.max(sorted[0].revenue, 1) : 1;
    return { items: sorted, maxRev };
  }, [unifiedOrders, topProductPeriod, productImageLookup]);

  // SECTION 5: Top 10 Khách mua nhiều nhất (chuẩn Web Dashboard)
  const top10Customers = useMemo(() => {
    const filtered = filterUnifiedByPeriod(unifiedOrders, topCustomerPeriod, false);
    const custMap = new Map<string, { name: string; totalSpent: number; orderCount: number }>();

    filtered.forEach((o) => {
      const displayName = (o.customerName || t('guestCustomer')).trim();
      const key = displayName.toLowerCase();
      const existing = custMap.get(key);
      if (existing) {
        existing.totalSpent += o.totalAmount;
        existing.orderCount += 1;
      } else {
        custMap.set(key, {
          name: displayName,
          totalSpent: o.totalAmount,
          orderCount: 1,
        });
      }
    });

    const sorted = Array.from(custMap.values())
      .sort((a, b) => b.totalSpent - a.totalSpent)
      .slice(0, 10);

    const maxSpent = sorted.length > 0 ? Math.max(sorted[0].totalSpent, 1) : 1;
    return { items: sorted, maxSpent };
  }, [unifiedOrders, topCustomerPeriod, t]);

  // Phân bổ trạng thái đơn mua hàng
  const statusCounts = useMemo(() => {
    const counts = { pending: 0, processing: 0, shipping: 0, completed: 0, cancelled: 0 };
    orders.forEach((o) => {
      const isPos = getOrderSalesChannelGroup(o) === 'pos';
      if (isPos && o.status !== 'cancelled') {
        counts.completed += 1;
        return;
      }
      const s = o.status as keyof typeof counts;
      if (counts[s] !== undefined) counts[s] += 1;
    });
    return counts;
  }, [orders]);

  // SECTION 6: Hoạt động gần đây (5 nguồn dữ liệu & 5 tab lọc như Web Dashboard)
  const formatTimeAgo = (ts: number) => {
    if (!ts) return t('justNow');
    const diffMins = Math.max(0, Math.floor((Date.now() - ts) / 60000));
    if (diffMins < 1) return t('justNow');
    if (diffMins < 60) return `${diffMins} ${t('minsAgo')}`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours} ${t('hoursAgo')}`;
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays} ${t('daysAgo')}`;
  };

  const handleQuickConfirm = async (orderId: string) => {
    await updateOrderStatus(orderId, 'processing', adminProfile?.displayName || t('cashierLabel'));
  };

  const activityFeed = useMemo(() => {
    const events: ActivityEventItem[] = [];

    // 1. Đơn mua hàng & Đơn thuê Decor
    unifiedOrders.forEach((o) => {
      const isRental = o.orderType === 'rental';
      const isPendingOnline = !isRental && !o.isPos && o.status === 'pending';
      const statusKey = `status${o.status.charAt(0).toUpperCase() + o.status.slice(1)}`;
      const badgeText = isRental
        ? t('tagDecorRental')
        : o.isPos
          ? 'POS'
          : t(statusKey) || o.status;

      events.push({
        id: `ord-${o.orderType}-${o.id}`,
        category: 'order',
        ts: o.createdAtMs,
        icon: isRental ? 'sparkles-outline' : o.isPos ? 'receipt-outline' : 'bag-handle-outline',
        titlePrimary: o.customerName,
        titleAction: isRental
          ? t('actRentedDecor')
          : o.isPos
            ? t('actBoughtPOS')
            : t('actOrderedOnline'),
        titleHighlight: formatCurrency(o.totalAmount),
        snippet: `#${o.orderCode}`,
        badgeText,
        isEmphasized: isPendingOnline,
        canQuickApprove: isPendingOnline,
        approveOrderId: isPendingOnline ? o.id : undefined,
        onPress: () =>
          router.push((isRental ? `/rental-detail/${o.id}` : `/order-detail/${o.id}`) as any),
      });
    });

    // 2. Đánh giá sản phẩm (reviews)
    reviews.forEach((r) => {
      events.push({
        id: `rev-${r.id}`,
        category: 'review',
        ts: toMillisSafe(r.createdAt),
        icon: 'star',
        titlePrimary: r.userName,
        titleAction: `${t('actReviewed')} ${r.rating}★`,
        titleHighlight: r.productName,
        snippet: r.comment ? `“${r.comment}”` : undefined,
        badgeText: `${r.rating}★`,
        isEmphasized: r.rating <= 3,
      });
    });

    // 3. Tin nhắn liên hệ (contact_messages)
    contacts.forEach((c) => {
      const isUnread = !c.status || c.status === 'new';
      events.push({
        id: `cnt-${c.id}`,
        category: 'inquiry',
        ts: toMillisSafe(c.timestamp),
        icon: 'chatbubble-ellipses-outline',
        titlePrimary: c.name,
        titleAction: t('actSentInquiry'),
        titleHighlight: c.categoryLabel,
        snippet: c.message || undefined,
        badgeText: isUnread ? t('tagUnread') : t('tagContact'),
        isEmphasized: isUnread,
      });
    });

    // 4. Yêu cầu báo có hàng (restock_alerts)
    restockAlerts.forEach((a) => {
      const isPending = a.status !== 'notified';
      events.push({
        id: `rst-${a.id}`,
        category: 'inquiry',
        ts: toMillisSafe(a.createdAt),
        icon: 'notifications-outline',
        titlePrimary: a.customerName || a.customerPhone || t('guestCustomer'),
        titleAction: t('actRequestedRestock'),
        titleHighlight: a.productName,
        badgeText: isPending ? t('tagWaitRestock') : t('tagNotified'),
        isEmphasized: isPending,
        onPress: () => router.push('/restock-alerts' as any),
      });
    });

    // 5. Biến động kho gần nhất (inventory_logs)
    inventoryLogs.forEach((l) => {
      const diffStr = l.diff > 0 ? `+${l.diff}` : `${l.diff}`;
      events.push({
        id: `inv-${l.id}`,
        category: 'inventory',
        ts: toMillisSafe(l.createdAt),
        icon: 'cube-outline',
        titlePrimary: t('actStockUpdate'),
        titleAction: l.productName,
        titleHighlight: `(${diffStr})`,
        snippet: l.reason,
        badgeText: t('tagInventory'),
        onPress: () => router.push('/inventory-log' as any),
      });
    });

    events.sort((a, b) => (b.ts || 0) - (a.ts || 0));

    const counts: Record<ActivityFilterType, number> = {
      all: events.length,
      order: events.filter((e) => e.category === 'order').length,
      review: events.filter((e) => e.category === 'review').length,
      inquiry: events.filter((e) => e.category === 'inquiry').length,
      inventory: events.filter((e) => e.category === 'inventory').length,
    };

    const filtered =
      activityFilter === 'all' ? events : events.filter((e) => e.category === activityFilter);

    return {
      counts,
      items: filtered.slice(0, activityLimit),
      totalFiltered: filtered.length,
    };
  }, [unifiedOrders, reviews, contacts, restockAlerts, inventoryLogs, activityFilter, activityLimit, t]);

  const toggleQuickChannel = (ch: SalesChannelGroup) => {
    setChannelFilter((prev) => (prev === ch ? 'all' : ch));
    setSelectedBarIndex(null);
  };

  const cardSurfaceStyle = {
    backgroundColor: isDark ? Colors.cardBackground : '#FFFFFF',
    borderWidth: isDark ? 0 : 1,
    borderColor: isDark ? 'transparent' : '#E8E1D8',
    shadowOpacity: isDark ? 0 : 0.04,
    elevation: isDark ? 0 : 2,
  };

  const revenuePeriodOptions: { key: RevenuePeriodType; label: string }[] = [
    { key: 'month', label: t('filterThisMonth') },
    { key: 'today', label: t('filterToday') },
    { key: 'week', label: t('filterThisWeek') },
    { key: 'year', label: t('filterThisYear') },
    { key: 'all', label: t('filterAllTime') },
  ];

  const rankingPeriodOptions: { key: RankingPeriodType; label: string }[] = [
    { key: 'month', label: t('filterThisMonth') },
    { key: 'today', label: t('filterToday') },
    { key: 'all', label: t('filterAllTime') },
  ];

  const chartTabOptions: { key: ChartTabType; label: string }[] = [
    { key: 'day', label: t('chartTabDay') },
    { key: 'hour', label: t('chartTabHour') },
    { key: 'weekday', label: t('chartTabWeekday') },
  ];

  const activityTabOptions: { key: ActivityFilterType; label: string }[] = [
    { key: 'all', label: t('activityAll') },
    { key: 'order', label: t('activityOrder') },
    { key: 'review', label: t('activityReview') },
    { key: 'inquiry', label: t('activityInquiry') },
    { key: 'inventory', label: t('activityInventory') },
  ];

  const formatPct = (val: number, total: number) =>
    total > 0 ? `${((val / total) * 100).toFixed(1)}%` : '0%';

  const activeBar =
    selectedBarIndex !== null && revenueAnalytics.bars[selectedBarIndex]
      ? revenueAnalytics.bars[selectedBarIndex]
      : null;

  const hasAnyAlert =
    smartAlerts.pendingOnlineCount > 0 ||
    smartAlerts.pendingRentalCount > 0 ||
    smartAlerts.outOfStockCount > 0 ||
    smartAlerts.lowStockCount > 0 ||
    smartAlerts.pendingRestockCount > 0 ||
    smartAlerts.unreadContactCount > 0;

  return (
    <View style={[styles.container, { backgroundColor: Colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <FadingHeaderBackdrop isDark={isDark} />

      {/* Header Bar */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <View style={styles.headerLeftGroup}>
          <View style={styles.headerBrandBadge}>
            <Ionicons name="sparkles" size={13} color="#9C7156" />
            <Text style={styles.headerBrandText}>TIỆM NHÀ GỐM</Text>
          </View>
          <Text style={[styles.headerTitle, { color: Colors.textPrimary }]} numberOfLines={1}>
            {t('overviewHeaderTitle')}
          </Text>
          <Text style={[styles.headerSub, { color: Colors.textSecondary }]} numberOfLines={1}>
            {t('cashierLabel')}:{' '}
            <Text style={{ fontWeight: '700', color: '#9C7156' }}>
              {adminProfile?.displayName || t('roleStaff')}
            </Text>
          </Text>
        </View>

        <View style={styles.headerActions}>
          <ScalePressable
            style={[
              styles.headerIconBtn,
              {
                backgroundColor: isDark ? Colors.cardBackground : '#FFFFFF',
                borderWidth: isDark ? 0 : 1,
                borderColor: isDark ? 'transparent' : '#E8E1D8',
                shadowOpacity: isDark ? 0 : 0.06,
                elevation: isDark ? 0 : 2,
              },
            ]}
            onPress={() => router.push('/revenue-report' as any)}
          >
            <Ionicons name="bar-chart-outline" size={18} color="#9C7156" />
          </ScalePressable>

          <ScalePressable style={styles.btnLockHeader} onPress={lockShift}>
            <Ionicons name="lock-closed" size={17} color="#FFFFFF" />
          </ScalePressable>
        </View>
      </View>

      <ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 96 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#9C7156" />
        }
      >
        {/* SECTION 1: KẾT QUẢ BÁN HÀNG HÔM NAY (4 CHỈ SỐ CHUẨN WEB DASHBOARD) */}
        <View style={[styles.card, cardSurfaceStyle]}>
          <View style={styles.cardHeaderRow}>
            <Text style={[styles.cardTitle, { color: Colors.textPrimary }]} numberOfLines={1}>
              {t('todaySalesResult')}
            </Text>
            <View style={[styles.pillTag, { backgroundColor: isDark ? '#1E1E1E' : '#F6F4EC' }]}>
              <Text style={styles.pillTagText}>{t('filterToday')}</Text>
            </View>
          </View>

          <View style={styles.todayMetricsGrid}>
            {/* 1. Doanh thu hôm nay */}
            <View
              style={[
                styles.todayMetricBox,
                { backgroundColor: isDark ? '#1E1E1E' : '#FAF8F5' },
              ]}
            >
              <View style={styles.todayMetricTop}>
                <View style={styles.metricIconBadge}>
                  <Ionicons name="wallet" size={15} color="#9C7156" />
                </View>
                <Text
                  style={[styles.todayMetricLabel, { color: Colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {t('todayRevenue')}
                </Text>
              </View>
              <Text
                style={[styles.todayMetricValue, { color: '#9C7156' }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
              >
                {formatCurrency(todayMetrics.todayRevenue)}
              </Text>
              <Text style={[styles.todayMetricSub, { color: Colors.textMuted }]} numberOfLines={1}>
                {todayMetrics.todayOrderCount} {t('invoicesUnit')}
              </Text>
            </View>

            {/* 2. Trả hàng / Hủy hôm nay */}
            <View
              style={[
                styles.todayMetricBox,
                { backgroundColor: isDark ? '#1E1E1E' : '#FAF8F5' },
              ]}
            >
              <View style={styles.todayMetricTop}>
                <View style={styles.metricIconBadge}>
                  <Ionicons name="return-up-back" size={15} color="#9C7156" />
                </View>
                <Text
                  style={[styles.todayMetricLabel, { color: Colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {t('returnsToday')}
                </Text>
              </View>
              <Text
                style={[styles.todayMetricValue, { color: Colors.textPrimary }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
              >
                {formatCurrency(todayMetrics.todayCancelledAmount)}
              </Text>
              <Text style={[styles.todayMetricSub, { color: Colors.textMuted }]} numberOfLines={1}>
                {todayMetrics.todayCancelledCount} {t('invoicesUnit')}
              </Text>
            </View>

            {/* 3. Tăng trưởng so với hôm qua */}
            <View
              style={[
                styles.todayMetricBox,
                { backgroundColor: isDark ? '#1E1E1E' : '#FAF8F5' },
              ]}
            >
              <View style={styles.todayMetricTop}>
                <View style={styles.metricIconBadge}>
                  <Ionicons
                    name={todayMetrics.growthVsYesterday >= 0 ? 'trending-up' : 'trending-down'}
                    size={15}
                    color={todayMetrics.growthVsYesterday >= 0 ? '#9C7156' : '#B91C1C'}
                  />
                </View>
                <Text
                  style={[styles.todayMetricLabel, { color: Colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {t('netRevenue')}
                </Text>
              </View>
              <Text
                style={[
                  styles.todayMetricValue,
                  { color: todayMetrics.growthVsYesterday >= 0 ? '#9C7156' : '#B91C1C' },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {todayMetrics.growthVsYesterday >= 0
                  ? `+${todayMetrics.growthVsYesterday}%`
                  : `${todayMetrics.growthVsYesterday}%`}
              </Text>
              <Text style={[styles.todayMetricSub, { color: Colors.textMuted }]} numberOfLines={1}>
                {t('vsYesterday')}
              </Text>
            </View>

            {/* 4. Tăng trưởng so với cùng kỳ tháng trước */}
            <View
              style={[
                styles.todayMetricBox,
                { backgroundColor: isDark ? '#1E1E1E' : '#FAF8F5' },
              ]}
            >
              <View style={styles.todayMetricTop}>
                <View style={styles.metricIconBadge}>
                  <Ionicons
                    name={todayMetrics.growthVsLastMonth >= 0 ? 'arrow-up' : 'arrow-down'}
                    size={15}
                    color={todayMetrics.growthVsLastMonth >= 0 ? '#9C7156' : '#B91C1C'}
                  />
                </View>
                <Text
                  style={[styles.todayMetricLabel, { color: Colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {t('netRevenue')}
                </Text>
              </View>
              <Text
                style={[
                  styles.todayMetricValue,
                  { color: todayMetrics.growthVsLastMonth >= 0 ? '#9C7156' : '#B91C1C' },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {todayMetrics.growthVsLastMonth >= 0
                  ? `+${todayMetrics.growthVsLastMonth}%`
                  : `${todayMetrics.growthVsLastMonth}%`}
              </Text>
              <Text style={[styles.todayMetricSub, { color: Colors.textMuted }]} numberOfLines={1}>
                {t('vsLastMonthPeriod')}
              </Text>
            </View>
          </View>
        </View>

        {/* BANNER: BÁO CÁO DOANH THU & SỔ THUẾ 1.5% */}
        <ScalePressable
          style={[styles.revenueReportBanner, cardSurfaceStyle]}
          onPress={() => router.push('/revenue-report' as any)}
        >
          <View style={styles.revenueReportBannerLeft}>
            <View style={styles.revenueReportBannerIcon}>
              <Ionicons name="document-text" size={18} color="#9C7156" />
            </View>
            <View style={styles.revenueReportBannerTextGroup}>
              <Text
                style={[styles.revenueReportBannerTitle, { color: Colors.textPrimary }]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {t('revenueReportBannerTitle')}
              </Text>
              <Text
                style={[styles.revenueReportBannerSub, { color: Colors.textSecondary }]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {t('revenueReportBannerSub')}
              </Text>
            </View>
          </View>
          <View style={styles.revenueReportBannerRight}>
            <Text style={styles.revenueReportBannerAction}>{t('detailsLabel')}</Text>
            <Ionicons name="chevron-forward" size={15} color="#9C7156" />
          </View>
        </ScalePressable>

        {/* SECTION 2: DOANH THU THUẦN + 3 KÊNH BÁN HÀNG + BIỂU ĐỒ NGÀY / GIỜ / THỨ */}
        <View style={[styles.card, cardSurfaceStyle]}>
          <View style={styles.cardHeaderRow}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={[styles.cardTitle, { color: Colors.textPrimary }]} numberOfLines={1}>
                {t('netRevenue')}
              </Text>
              <Text style={[styles.cardSubtitle, { color: Colors.textSecondary }]} numberOfLines={1}>
                {channelFilter === 'all'
                  ? t('channelAll')
                  : channelFilter === 'web_app'
                    ? t('channelWebApp')
                    : channelFilter === 'pos'
                      ? t('channelPOS')
                      : t('channelSocial')}{' '}
                • {revenueAnalytics.validCount} {t('ordersUnit')}
              </Text>
            </View>

            <View style={styles.chartTotalBadge}>
              <Text
                style={styles.chartTotalBadgeText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {formatCurrency(revenueAnalytics.netRevenue)}
              </Text>
            </View>
          </View>

          {/* Bộ lọc kỳ cho Biểu đồ Doanh thu thuần */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterChipsRow}
            style={{ marginBottom: 12 }}
          >
            {revenuePeriodOptions.map((opt) => {
              const active = revenuePeriod === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  style={[
                    styles.smallChip,
                    {
                      backgroundColor: active ? '#9C7156' : isDark ? '#1E1E1E' : '#FAF8F5',
                      borderColor: active ? '#9C7156' : isDark ? 'transparent' : '#E8E1D8',
                      borderWidth: active ? 1 : isDark ? 0 : 1,
                    },
                  ]}
                  onPress={() => {
                    setRevenuePeriod(opt.key);
                    setSelectedBarIndex(null);
                  }}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.smallChipText,
                      { color: active ? '#FFFFFF' : Colors.textPrimary },
                      active && { fontWeight: '700' },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* 3 Thẻ Kênh bán hàng (Bấm để lọc nhanh biểu đồ giống selectOverviewChannelQuick trên Web) */}
          <Text style={[styles.microHint, { color: Colors.textMuted }]}>
            {t('tapChannelToFilter')}
          </Text>
          <View style={styles.channelCardsRow}>
            {(
              [
                {
                  key: 'web_app' as SalesChannelGroup,
                  label: t('channelWebApp'),
                  icon: 'globe-outline' as const,
                  data: revenueAnalytics.channelSummary.web_app,
                },
                {
                  key: 'pos' as SalesChannelGroup,
                  label: t('channelPOS'),
                  icon: 'storefront-outline' as const,
                  data: revenueAnalytics.channelSummary.pos,
                },
                {
                  key: 'social' as SalesChannelGroup,
                  label: t('channelSocial'),
                  icon: 'chatbubbles-outline' as const,
                  data: revenueAnalytics.channelSummary.social,
                },
              ]
            ).map((ch) => {
              const isSelected = channelFilter === ch.key;
              return (
                <TouchableOpacity
                  key={ch.key}
                  style={[
                    styles.channelCard,
                    {
                      backgroundColor: isSelected
                        ? isDark
                          ? '#261D17'
                          : '#F6EDE4'
                        : isDark
                          ? '#1E1E1E'
                          : '#FAF8F5',
                      borderWidth: isSelected ? 1.4 : isDark ? 0 : 1,
                      borderColor: isSelected ? '#9C7156' : isDark ? 'transparent' : '#E8E1D8',
                    },
                  ]}
                  onPress={() => toggleQuickChannel(ch.key)}
                  activeOpacity={0.8}
                >
                  <View style={styles.channelCardHeader}>
                    <Ionicons name={ch.icon} size={13} color="#9C7156" />
                    <Text
                      style={[styles.channelCardLabel, { color: Colors.textSecondary }]}
                      numberOfLines={1}
                    >
                      {ch.label}
                    </Text>
                  </View>
                  <Text
                    style={[styles.channelCardRev, { color: Colors.textPrimary }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.68}
                  >
                    {formatCurrency(ch.data.rev)}
                  </Text>
                  <Text style={[styles.channelCardSub, { color: Colors.textMuted }]} numberOfLines={1}>
                    {ch.data.count} {t('ordersUnit')} ({formatPct(ch.data.rev, revenueAnalytics.allChannelRev)})
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* 3 Tab Chuyển đổi: Theo ngày / Theo giờ / Theo thứ */}
          <View
            style={[
              styles.segmentedBar,
              { backgroundColor: isDark ? '#1E1E1E' : '#F6F4EC' },
            ]}
          >
            {chartTabOptions.map((tab) => {
              const active = chartTab === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  style={[
                    styles.segmentedTab,
                    active && {
                      backgroundColor: isDark ? '#2B241E' : '#FFFFFF',
                      borderWidth: isDark ? 1 : 0,
                      borderColor: isDark ? '#9C7156' : 'transparent',
                    },
                  ]}
                  onPress={() => {
                    setChartTab(tab.key);
                    setSelectedBarIndex(null);
                  }}
                  activeOpacity={0.85}
                >
                  <Text
                    style={[
                      styles.segmentedTabText,
                      { color: active ? '#9C7156' : Colors.textSecondary },
                      active && { fontWeight: '700' },
                    ]}
                    numberOfLines={1}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Thanh hiển thị giá trị cột đang chọn */}
          {activeBar && (
            <View
              style={[
                styles.selectedBarStrip,
                { backgroundColor: isDark ? '#1E1E1E' : '#FAF8F5' },
              ]}
            >
              <Text style={[styles.selectedBarLabel, { color: Colors.textSecondary }]}>
                {activeBar.label}
              </Text>
              <Text style={[styles.selectedBarValue, { color: '#9C7156' }]}>
                {formatCurrency(activeBar.value)} ({activeBar.count} {t('ordersUnit')})
              </Text>
            </View>
          )}

          {/* Biểu đồ cột tương tác */}
          <View style={styles.chartOuter}>
            {chartTab === 'weekday' ? (
              <View style={styles.chartBarsFullRow}>
                {revenueAnalytics.bars.map((bar, idx) => {
                  const pct =
                    bar.value > 0
                      ? Math.max(10, Math.round((bar.value / revenueAnalytics.maxBarValue) * 100))
                      : 4;
                  const isSel = selectedBarIndex === idx;
                  return (
                    <TouchableOpacity
                      key={bar.label}
                      style={styles.chartBarColFlex}
                      onPress={() => setSelectedBarIndex(isSel ? null : idx)}
                      activeOpacity={0.8}
                    >
                      <View style={styles.barTrack}>
                        <View
                          style={[
                            styles.barFill,
                            {
                              height: `${pct}%`,
                              backgroundColor:
                                bar.value === 0
                                  ? isDark
                                    ? '#262626'
                                    : '#E8E1D8'
                                  : isSel
                                    ? '#2B2928'
                                    : '#9C7156',
                            },
                          ]}
                        />
                      </View>
                      <Text
                        style={[
                          styles.barLabel,
                          { color: isSel ? '#9C7156' : Colors.textSecondary },
                          isSel && { fontWeight: '700' },
                        ]}
                        numberOfLines={1}
                      >
                        {bar.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chartBarsScrollRow}
              >
                {revenueAnalytics.bars.map((bar, idx) => {
                  const pct =
                    bar.value > 0
                      ? Math.max(10, Math.round((bar.value / revenueAnalytics.maxBarValue) * 100))
                      : 4;
                  const isSel = selectedBarIndex === idx;
                  return (
                    <TouchableOpacity
                      key={bar.label}
                      style={styles.chartBarColFixed}
                      onPress={() => setSelectedBarIndex(isSel ? null : idx)}
                      activeOpacity={0.8}
                    >
                      <View style={styles.barTrackCompact}>
                        <View
                          style={[
                            styles.barFill,
                            {
                              height: `${pct}%`,
                              backgroundColor:
                                bar.value === 0
                                  ? isDark
                                    ? '#262626'
                                    : '#E8E1D8'
                                  : isSel
                                    ? '#2B2928'
                                    : '#9C7156',
                            },
                          ]}
                        />
                      </View>
                      <Text
                        style={[
                          styles.barLabelCompact,
                          { color: isSel ? '#9C7156' : Colors.textSecondary },
                          isSel && { fontWeight: '700' },
                        ]}
                        numberOfLines={1}
                      >
                        {bar.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}
          </View>

          {/* 2 Chỉ số phụ của kỳ chọn: Lợi nhuận dự tính & AOV */}
          <View
            style={[
              styles.periodSubKpiRow,
              { borderTopColor: isDark ? '#222222' : '#EFEAE2' },
            ]}
          >
            <View style={styles.periodSubKpiCell}>
              <Text style={[styles.periodSubKpiLabel, { color: Colors.textSecondary }]} numberOfLines={1}>
                {t('estimatedProfit')}
              </Text>
              <Text
                style={[styles.periodSubKpiValue, { color: '#9C7156' }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {formatCurrency(revenueAnalytics.estGrossProfit)}
              </Text>
              <Text style={[styles.periodSubKpiMeta, { color: Colors.textMuted }]} numberOfLines={1}>
                {t('marginRate')} ~{revenueAnalytics.profitMargin}%
              </Text>
            </View>

            <View
              style={[
                styles.periodSubKpiDivider,
                { backgroundColor: isDark ? '#222222' : '#EFEAE2' },
              ]}
            />

            <View style={styles.periodSubKpiCell}>
              <Text style={[styles.periodSubKpiLabel, { color: Colors.textSecondary }]} numberOfLines={1}>
                {t('avgOrderValue')}
              </Text>
              <Text
                style={[styles.periodSubKpiValue, { color: Colors.textPrimary }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {formatCurrency(revenueAnalytics.avgOrderValue)}
              </Text>
              <Text style={[styles.periodSubKpiMeta, { color: Colors.textMuted }]} numberOfLines={1}>
                {t('cancelledShort')}: {revenueAnalytics.cancelRate}% ({revenueAnalytics.cancelledCount})
              </Text>
            </View>
          </View>
        </View>

        {/* SECTION 3: CẢNH BÁO THÔNG MINH & TÁC VỤ CẦN XỬ LÝ */}
        <Text style={[styles.sectionHeading, { color: Colors.textPrimary }]}>
          {t('smartAlertsTitle')}
        </Text>

        <View style={styles.alertsContainer}>
          {smartAlerts.pendingOnlineCount > 0 && (
            <ScalePressable
              style={[
                styles.alertCard,
                {
                  backgroundColor: isDark ? '#1A1614' : '#FFFBF5',
                  borderWidth: isDark ? 0 : 1,
                  borderColor: isDark ? 'transparent' : '#E8CCB2',
                },
              ]}
              onPress={() => router.push('/(tabs)/orders')}
            >
              <View style={styles.alertIconCircle}>
                <Ionicons name="notifications" size={19} color="#9C7156" />
              </View>
              <View style={styles.alertTextGroup}>
                <Text style={[styles.alertTitle, { color: '#9C7156' }]} numberOfLines={1}>
                  {smartAlerts.pendingOnlineCount} {t('alertPendingOrdersTitle')}
                </Text>
                <Text style={[styles.alertDesc, { color: Colors.textSecondary }]} numberOfLines={2}>
                  {t('alertPendingOrdersDesc')}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color="#9C7156" />
            </ScalePressable>
          )}

          {smartAlerts.pendingRentalCount > 0 && (
            <ScalePressable
              style={[
                styles.alertCard,
                {
                  backgroundColor: isDark ? '#1A1614' : '#FFFBF5',
                  borderWidth: isDark ? 0 : 1,
                  borderColor: isDark ? 'transparent' : '#E8CCB2',
                },
              ]}
              onPress={() => router.push('/(tabs)/orders')}
            >
              <View style={styles.alertIconCircle}>
                <Ionicons name="sparkles" size={19} color="#9C7156" />
              </View>
              <View style={styles.alertTextGroup}>
                <Text style={[styles.alertTitle, { color: '#9C7156' }]} numberOfLines={1}>
                  {smartAlerts.pendingRentalCount} {t('alertPendingRentalsTitle')}
                </Text>
                <Text style={[styles.alertDesc, { color: Colors.textSecondary }]} numberOfLines={2}>
                  {t('alertPendingRentalsDesc')}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color="#9C7156" />
            </ScalePressable>
          )}

          {smartAlerts.outOfStockCount > 0 && (
            <ScalePressable
              style={[
                styles.alertCard,
                {
                  backgroundColor: isDark ? '#1F1515' : '#FFF8F6',
                  borderWidth: isDark ? 0 : 1,
                  borderColor: isDark ? 'transparent' : '#E8CCB2',
                },
              ]}
              onPress={() => router.push('/(tabs)/inventory')}
            >
              <View style={[styles.alertIconCircle, { backgroundColor: 'rgba(185, 28, 28, 0.12)' }]}>
                <Ionicons name="alert-circle" size={19} color="#B91C1C" />
              </View>
              <View style={styles.alertTextGroup}>
                <Text style={[styles.alertTitle, { color: '#B91C1C' }]} numberOfLines={1}>
                  {smartAlerts.outOfStockCount} {t('alertOutOfStockTitle')}
                </Text>
                <Text style={[styles.alertDesc, { color: Colors.textSecondary }]} numberOfLines={2}>
                  {t('alertOutOfStockDesc')}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color="#B91C1C" />
            </ScalePressable>
          )}

          {smartAlerts.lowStockCount > 0 && (
            <ScalePressable
              style={[
                styles.alertCard,
                {
                  backgroundColor: isDark ? '#1A1614' : '#FFFBF5',
                  borderWidth: isDark ? 0 : 1,
                  borderColor: isDark ? 'transparent' : '#E8CCB2',
                },
              ]}
              onPress={() => router.push('/(tabs)/inventory')}
            >
              <View style={styles.alertIconCircle}>
                <Ionicons name="cube" size={19} color="#9C7156" />
              </View>
              <View style={styles.alertTextGroup}>
                <Text style={[styles.alertTitle, { color: '#9C7156' }]} numberOfLines={1}>
                  {smartAlerts.lowStockCount} {t('alertLowStockTitle')}
                </Text>
                <Text style={[styles.alertDesc, { color: Colors.textSecondary }]} numberOfLines={2}>
                  {t('alertLowStockDesc')}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color="#9C7156" />
            </ScalePressable>
          )}

          {smartAlerts.pendingRestockCount > 0 && (
            <ScalePressable
              style={[
                styles.alertCard,
                {
                  backgroundColor: isDark ? '#1A1614' : '#FFFBF5',
                  borderWidth: isDark ? 0 : 1,
                  borderColor: isDark ? 'transparent' : '#E8CCB2',
                },
              ]}
              onPress={() => router.push('/restock-alerts' as any)}
            >
              <View style={styles.alertIconCircle}>
                <Ionicons name="chatbubbles" size={19} color="#9C7156" />
              </View>
              <View style={styles.alertTextGroup}>
                <Text style={[styles.alertTitle, { color: '#9C7156' }]} numberOfLines={1}>
                  {smartAlerts.pendingRestockCount} {t('alertRestockTitle')}
                </Text>
                <Text style={[styles.alertDesc, { color: Colors.textSecondary }]} numberOfLines={2}>
                  {t('alertRestockDesc')}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color="#9C7156" />
            </ScalePressable>
          )}

          {smartAlerts.unreadContactCount > 0 && (
            <View
              style={[
                styles.alertCard,
                {
                  backgroundColor: isDark ? '#1A1614' : '#FFFBF5',
                  borderWidth: isDark ? 0 : 1,
                  borderColor: isDark ? 'transparent' : '#E8CCB2',
                },
              ]}
            >
              <View style={styles.alertIconCircle}>
                <Ionicons name="mail-unread" size={19} color="#9C7156" />
              </View>
              <View style={styles.alertTextGroup}>
                <Text style={[styles.alertTitle, { color: '#9C7156' }]} numberOfLines={1}>
                  {smartAlerts.unreadContactCount} {t('alertUnreadContactTitle')}
                </Text>
                <Text style={[styles.alertDesc, { color: Colors.textSecondary }]} numberOfLines={2}>
                  {t('alertUnreadContactDesc')}
                </Text>
              </View>
            </View>
          )}

          {!hasAnyAlert && (
            <View style={[styles.allGoodCard, cardSurfaceStyle]}>
              <Ionicons name="checkmark-circle" size={24} color="#9C7156" />
              <Text style={[styles.allGoodText, { color: Colors.textPrimary }]}>
                {t('allGoodStatus')}
              </Text>
            </View>
          )}
        </View>

        {/* SECTION 4: PHÍM TẮT THAO TÁC NHANH */}
        <Text style={[styles.sectionHeading, { color: Colors.textPrimary }]}>
          {t('quickActionsTitle')}
        </Text>

        <View style={styles.quickActionsGrid}>
          <ScalePressable
            style={[styles.quickActionBtn, { backgroundColor: '#9C7156' }]}
            onPress={() => router.push('/(tabs)/pos')}
          >
            <Ionicons name="cart" size={18} color="#FFFFFF" />
            <Text style={styles.quickActionText} numberOfLines={1}>
              {t('quickActionPOS')}
            </Text>
          </ScalePressable>

          <ScalePressable
            style={[
              styles.quickActionBtnSecondary,
              {
                backgroundColor: isDark ? Colors.cardBackground : '#FFFFFF',
                borderWidth: isDark ? 0 : 1,
                borderColor: isDark ? 'transparent' : '#E8E1D8',
              },
            ]}
            onPress={() => router.push('/product-edit/new' as any)}
          >
            <Ionicons name="add-circle-outline" size={18} color="#9C7156" />
            <Text
              style={[styles.quickActionTextSecondary, { color: Colors.textPrimary }]}
              numberOfLines={1}
            >
              {t('quickActionAddProduct')}
            </Text>
          </ScalePressable>

          <ScalePressable
            style={[
              styles.quickActionBtnSecondary,
              {
                backgroundColor: isDark ? Colors.cardBackground : '#FFFFFF',
                borderWidth: isDark ? 0 : 1,
                borderColor: isDark ? 'transparent' : '#E8E1D8',
              },
            ]}
            onPress={() => router.push('/shift-report' as any)}
          >
            <Ionicons name="calculator-outline" size={18} color="#9C7156" />
            <Text
              style={[styles.quickActionTextSecondary, { color: Colors.textPrimary }]}
              numberOfLines={1}
            >
              {t('quickActionShiftReport')}
            </Text>
          </ScalePressable>

          <ScalePressable
            style={[
              styles.quickActionBtnSecondary,
              {
                backgroundColor: isDark ? Colors.cardBackground : '#FFFFFF',
                borderWidth: isDark ? 0 : 1,
                borderColor: isDark ? 'transparent' : '#E8E1D8',
              },
            ]}
            onPress={() => router.push('/flash-sale' as any)}
          >
            <Ionicons name="flame-outline" size={18} color="#9C7156" />
            <Text
              style={[styles.quickActionTextSecondary, { color: Colors.textPrimary }]}
              numberOfLines={1}
            >
              {t('quickActionFlashSale')}
            </Text>
          </ScalePressable>
        </View>

        {/* SECTION 5: TOP 10 HÀNG BÁN CHẠY (CHUẨN WEB DASHBOARD) */}
        <View style={[styles.card, cardSurfaceStyle]}>
          <View style={styles.cardHeaderRow}>
            <Text style={[styles.cardTitle, { color: Colors.textPrimary, flex: 1 }]} numberOfLines={1}>
              {t('top10ProductsTitle')}
            </Text>
            <TouchableOpacity onPress={() => router.push('/(tabs)/inventory')}>
              <Text style={styles.linkMoreText}>{t('viewInventory')} &rarr;</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.inlineFilterRow}>
            {rankingPeriodOptions.map((opt) => {
              const active = topProductPeriod === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  style={[
                    styles.miniChip,
                    {
                      backgroundColor: active ? '#9C7156' : isDark ? '#1E1E1E' : '#FAF8F5',
                    },
                  ]}
                  onPress={() => setTopProductPeriod(opt.key)}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.miniChipText,
                      { color: active ? '#FFFFFF' : Colors.textSecondary },
                      active && { fontWeight: '700' },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {top10Products.items.length === 0 ? (
            <Text style={[styles.emptyInlineText, { color: Colors.textMuted }]}>{t('noData')}</Text>
          ) : (
            <View style={styles.rankingList}>
              {(expandTopProducts ? top10Products.items : top10Products.items.slice(0, 5)).map(
                (item, index) => {
                  const pct = Math.max(6, Math.round((item.revenue / top10Products.maxRev) * 100));
                  return (
                    <View key={`${item.name}-${index}`} style={styles.rankingRow}>
                      <View
                        style={[
                          styles.rankBadge,
                          {
                            backgroundColor:
                              index < 3 ? '#9C7156' : isDark ? '#262626' : '#F0ECE6',
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.rankBadgeText,
                            { color: index < 3 ? '#FFFFFF' : Colors.textSecondary },
                          ]}
                        >
                          {index + 1}
                        </Text>
                      </View>

                      {item.imageUrl ? (
                        <Image
                          source={{ uri: item.imageUrl }}
                          style={styles.rankingThumb}
                          contentFit="cover"
                        />
                      ) : (
                        <View
                          style={[
                            styles.rankingThumbPlaceholder,
                            { backgroundColor: isDark ? '#1E1E1E' : '#F6F4EC' },
                          ]}
                        >
                          <Ionicons name="cube-outline" size={18} color="#9C7156" />
                        </View>
                      )}

                      <View style={styles.rankingBody}>
                        <View style={styles.rankingTitleRow}>
                          <Text
                            style={[styles.rankingName, { color: Colors.textPrimary }]}
                            numberOfLines={1}
                            ellipsizeMode="tail"
                          >
                            {item.name}
                          </Text>
                          <Text style={[styles.rankingAmount, { color: '#9C7156' }]} numberOfLines={1}>
                            {formatCurrency(item.revenue)}
                          </Text>
                        </View>
                        <View style={styles.rankingBarLine}>
                          <View
                            style={[
                              styles.rankingBarTrack,
                              { backgroundColor: isDark ? '#222222' : '#F0ECE6' },
                            ]}
                          >
                            <View
                              style={[
                                styles.rankingBarFill,
                                {
                                  width: `${pct}%`,
                                  backgroundColor: index < 3 ? '#9C7156' : '#E8CCB2',
                                },
                              ]}
                            />
                          </View>
                          <Text style={[styles.rankingQty, { color: Colors.textMuted }]}>
                            {item.qty} {t('soldUnit')}
                          </Text>
                        </View>
                      </View>
                    </View>
                  );
                }
              )}

              {top10Products.items.length > 5 && (
                <TouchableOpacity
                  style={styles.expandToggleBtn}
                  onPress={() => setExpandTopProducts((v) => !v)}
                  activeOpacity={0.75}
                >
                  <Text style={styles.expandToggleText}>
                    {expandTopProducts
                      ? t('showLess')
                      : `${t('showMore')} (${top10Products.items.length})`}
                  </Text>
                  <Ionicons
                    name={expandTopProducts ? 'chevron-up' : 'chevron-down'}
                    size={15}
                    color="#9C7156"
                  />
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>

        {/* SECTION 6: TOP 10 KHÁCH MUA NHIỀU NHẤT (CHUẨN WEB DASHBOARD) */}
        <View style={[styles.card, cardSurfaceStyle]}>
          <View style={styles.cardHeaderRow}>
            <Text style={[styles.cardTitle, { color: Colors.textPrimary, flex: 1 }]} numberOfLines={1}>
              {t('top10CustomersTitle')}
            </Text>
          </View>

          <View style={styles.inlineFilterRow}>
            {rankingPeriodOptions.map((opt) => {
              const active = topCustomerPeriod === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  style={[
                    styles.miniChip,
                    {
                      backgroundColor: active ? '#9C7156' : isDark ? '#1E1E1E' : '#FAF8F5',
                    },
                  ]}
                  onPress={() => setTopCustomerPeriod(opt.key)}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.miniChipText,
                      { color: active ? '#FFFFFF' : Colors.textSecondary },
                      active && { fontWeight: '700' },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {top10Customers.items.length === 0 ? (
            <Text style={[styles.emptyInlineText, { color: Colors.textMuted }]}>{t('noData')}</Text>
          ) : (
            <View style={styles.rankingList}>
              {(expandTopCustomers ? top10Customers.items : top10Customers.items.slice(0, 5)).map(
                (cust, index) => {
                  const pct = Math.max(
                    6,
                    Math.round((cust.totalSpent / top10Customers.maxSpent) * 100)
                  );
                  const initial = cust.name.charAt(0).toUpperCase() || 'K';
                  return (
                    <View key={`${cust.name}-${index}`} style={styles.rankingRow}>
                      <View
                        style={[
                          styles.rankBadge,
                          {
                            backgroundColor:
                              index < 3 ? '#2B2928' : isDark ? '#262626' : '#F0ECE6',
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.rankBadgeText,
                            { color: index < 3 ? '#FFFFFF' : Colors.textSecondary },
                          ]}
                        >
                          {index + 1}
                        </Text>
                      </View>

                      <View
                        style={[
                          styles.customerInitialAvatar,
                          { backgroundColor: isDark ? '#2B241E' : '#F4E4CE' },
                        ]}
                      >
                        <Text style={styles.customerInitialText}>{initial}</Text>
                      </View>

                      <View style={styles.rankingBody}>
                        <View style={styles.rankingTitleRow}>
                          <Text
                            style={[styles.rankingName, { color: Colors.textPrimary }]}
                            numberOfLines={1}
                            ellipsizeMode="tail"
                          >
                            {cust.name}
                          </Text>
                          <Text style={[styles.rankingAmount, { color: '#9C7156' }]} numberOfLines={1}>
                            {formatCurrency(cust.totalSpent)}
                          </Text>
                        </View>
                        <View style={styles.rankingBarLine}>
                          <View
                            style={[
                              styles.rankingBarTrack,
                              { backgroundColor: isDark ? '#222222' : '#F0ECE6' },
                            ]}
                          >
                            <View
                              style={[
                                styles.rankingBarFill,
                                {
                                  width: `${pct}%`,
                                  backgroundColor: index < 3 ? '#9C7156' : '#E8CCB2',
                                },
                              ]}
                            />
                          </View>
                          <Text style={[styles.rankingQty, { color: Colors.textMuted }]}>
                            {cust.orderCount} {t('ordersUnit')}
                          </Text>
                        </View>
                      </View>
                    </View>
                  );
                }
              )}

              {top10Customers.items.length > 5 && (
                <TouchableOpacity
                  style={styles.expandToggleBtn}
                  onPress={() => setExpandTopCustomers((v) => !v)}
                  activeOpacity={0.75}
                >
                  <Text style={styles.expandToggleText}>
                    {expandTopCustomers
                      ? t('showLess')
                      : `${t('showMore')} (${top10Customers.items.length})`}
                  </Text>
                  <Ionicons
                    name={expandTopCustomers ? 'chevron-up' : 'chevron-down'}
                    size={15}
                    color="#9C7156"
                  />
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>

        {/* SECTION 7: PHƯƠNG THỨC THANH TOÁN & PHÂN BỔ TRẠNG THÁI ĐƠN HÀNG */}
        <View style={[styles.card, cardSurfaceStyle]}>
          <Text style={[styles.cardTitle, { color: Colors.textPrimary, marginBottom: 12 }]}>
            {t('paymentBreakdown')}
          </Text>

          <View style={styles.distributionGroup}>
            {[
              { label: t('paymentCash'), value: revenueAnalytics.cashSales, color: '#9C7156' },
              {
                label: t('paymentVietQR'),
                value: revenueAnalytics.vietqrSales,
                color: isDark ? '#E8CCB2' : '#2B2928',
              },
              { label: t('paymentCardCod'), value: revenueAnalytics.cardCodSales, color: '#C69C72' },
            ].map((pm) => (
              <View key={pm.label}>
                <View style={styles.distribHeader}>
                  <Text
                    style={[styles.distribName, { color: Colors.textPrimary }]}
                    numberOfLines={1}
                  >
                    {pm.label}
                  </Text>
                  <Text style={[styles.distribValue, { color: '#9C7156' }]} numberOfLines={1}>
                    {formatCurrency(pm.value)}
                  </Text>
                </View>
                <View
                  style={[
                    styles.progressTrack,
                    { backgroundColor: isDark ? '#222222' : '#F0ECE6' },
                  ]}
                >
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${
                          revenueAnalytics.netRevenue > 0
                            ? Math.round((pm.value / revenueAnalytics.netRevenue) * 100)
                            : 0
                        }%`,
                        backgroundColor: pm.color,
                      },
                    ]}
                  />
                </View>
              </View>
            ))}
          </View>
        </View>

        <View style={[styles.card, cardSurfaceStyle]}>
          <View style={styles.cardHeaderRow}>
            <Text style={[styles.cardTitle, { color: Colors.textPrimary }]}>
              {t('orderStatusBreakdown')}
            </Text>
            <TouchableOpacity onPress={() => router.push('/(tabs)/orders')}>
              <Text style={styles.linkMoreText}>{t('viewAll')} &rarr;</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.funnelGrid}>
            {[
              { count: statusCounts.pending, label: t('statusPending') },
              { count: statusCounts.processing, label: t('statusProcessing') },
              { count: statusCounts.shipping, label: t('statusShipping') },
              { count: statusCounts.completed, label: t('statusCompleted') },
            ].map((item) => (
              <View
                key={item.label}
                style={[
                  styles.funnelPill,
                  { backgroundColor: isDark ? '#1E1E1E' : '#FAF8F5' },
                ]}
              >
                <Text style={[styles.funnelNumber, { color: '#9C7156' }]}>{item.count}</Text>
                <Text
                  style={[styles.funnelLabel, { color: Colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {item.label}
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* SECTION 8: HOẠT ĐỘNG GẦN ĐÂY (LIVE TIMELINE 5 TAB CHUẨN WEB DASHBOARD) */}
        <View style={[styles.card, cardSurfaceStyle]}>
          <View style={styles.cardHeaderRow}>
            <Text style={[styles.cardTitle, { color: Colors.textPrimary }]}>
              {t('recentActivitiesTitle')}
            </Text>
            <TouchableOpacity onPress={() => router.push('/(tabs)/orders')}>
              <Text style={styles.linkMoreText}>{t('viewAll')} &rarr;</Text>
            </TouchableOpacity>
          </View>

          {/* 5 Filter Tabs: Tất cả / Đơn hàng / Đánh giá / Khách hỏi / Kho */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterChipsRow}
            style={{ marginBottom: 14 }}
          >
            {activityTabOptions.map((tab) => {
              const active = activityFilter === tab.key;
              const count = activityFeed.counts[tab.key];
              return (
                <TouchableOpacity
                  key={tab.key}
                  style={[
                    styles.activityTabPill,
                    {
                      backgroundColor: active ? '#9C7156' : isDark ? '#1E1E1E' : '#FAF8F5',
                      borderWidth: active ? 0 : isDark ? 0 : 1,
                      borderColor: isDark ? 'transparent' : '#E8E1D8',
                    },
                  ]}
                  onPress={() => {
                    setActivityFilter(tab.key);
                    setActivityLimit(10);
                  }}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.activityTabText,
                      { color: active ? '#FFFFFF' : Colors.textPrimary },
                      active && { fontWeight: '700' },
                    ]}
                  >
                    {tab.label}
                  </Text>
                  {count > 0 && (
                    <View
                      style={[
                        styles.activityTabCount,
                        {
                          backgroundColor: active
                            ? 'rgba(255,255,255,0.24)'
                            : isDark
                              ? '#2B241E'
                              : '#EFE7DD',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.activityTabCountText,
                          { color: active ? '#FFFFFF' : '#9C7156' },
                        ]}
                      >
                        {count > 99 ? '99+' : count}
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {activityFeed.items.length === 0 ? (
            <Text style={[styles.emptyInlineText, { color: Colors.textMuted }]}>
              {t('activityEmpty')}
            </Text>
          ) : (
            <View style={styles.activityList}>
              {activityFeed.items.map((ev, idx) => (
                <TouchableOpacity
                  key={ev.id}
                  style={[
                    styles.activityRow,
                    idx < activityFeed.items.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: isDark ? '#222222' : '#EFEAE2',
                    },
                  ]}
                  onPress={ev.onPress}
                  disabled={!ev.onPress}
                  activeOpacity={0.78}
                >
                  <View
                    style={[
                      styles.activityIconCircle,
                      {
                        backgroundColor: ev.isEmphasized
                          ? 'rgba(156, 113, 86, 0.2)'
                          : isDark
                            ? '#1E1E1E'
                            : '#F6F4EC',
                      },
                    ]}
                  >
                    <Ionicons name={ev.icon} size={17} color="#9C7156" />
                  </View>

                  <View style={styles.activityContent}>
                    <Text
                      style={[styles.activityTitle, { color: Colors.textPrimary }]}
                      numberOfLines={2}
                      ellipsizeMode="tail"
                    >
                      <Text style={{ fontWeight: '700' }}>{ev.titlePrimary}</Text>{' '}
                      <Text style={{ color: Colors.textSecondary }}>{ev.titleAction}</Text>{' '}
                      <Text style={{ fontWeight: '700', color: '#9C7156' }}>
                        {ev.titleHighlight}
                      </Text>
                    </Text>

                    {!!ev.snippet && (
                      <Text
                        style={[styles.activitySnippet, { color: Colors.textSecondary }]}
                        numberOfLines={2}
                        ellipsizeMode="tail"
                      >
                        {ev.snippet}
                      </Text>
                    )}

                    <View style={styles.activityMetaRow}>
                      <View
                        style={[
                          styles.activityBadge,
                          {
                            backgroundColor: ev.isEmphasized
                              ? 'rgba(156, 113, 86, 0.16)'
                              : isDark
                                ? '#1E1E1E'
                                : '#F6F4EC',
                          },
                        ]}
                      >
                        <Text style={styles.activityBadgeText} numberOfLines={1}>
                          {ev.badgeText}
                        </Text>
                      </View>
                      <Text style={[styles.activityTime, { color: Colors.textMuted }]}>
                        {formatTimeAgo(ev.ts)}
                      </Text>
                    </View>
                  </View>

                  {ev.canQuickApprove && ev.approveOrderId ? (
                    <ScalePressable
                      style={styles.btnQuickConfirm}
                      onPress={() => handleQuickConfirm(ev.approveOrderId!)}
                    >
                      <Text style={styles.btnQuickConfirmText}>{t('approveBtn')}</Text>
                    </ScalePressable>
                  ) : ev.onPress ? (
                    <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
                  ) : null}
                </TouchableOpacity>
              ))}

              {activityFeed.totalFiltered > activityLimit && (
                <TouchableOpacity
                  style={styles.expandToggleBtn}
                  onPress={() => setActivityLimit((n) => Math.min(n + 15, 35))}
                  activeOpacity={0.75}
                >
                  <Text style={styles.expandToggleText}>
                    {t('showMore')} ({activityFeed.totalFiltered - activityLimit})
                  </Text>
                  <Ionicons name="chevron-down" size={15} color="#9C7156" />
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 10,
    zIndex: 10,
  },
  headerLeftGroup: {
    flex: 1,
    marginRight: 10,
  },
  headerBrandBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 2,
  },
  headerBrandText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#9C7156',
    letterSpacing: 0.6,
  },
  headerTitle: {
    fontSize: 23,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  headerSub: {
    fontSize: 12.5,
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 5,
  },
  btnLockHeader: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#9C7156',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.14,
    shadowRadius: 5,
    elevation: 3,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
  },
  card: {
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    gap: 8,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  cardSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  pillTag: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  pillTagText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#9C7156',
  },
  todayMetricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  todayMetricBox: {
    width: '48.3%',
    borderRadius: 16,
    padding: 12,
  },
  todayMetricTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  metricIconBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(156, 113, 86, 0.14)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  todayMetricLabel: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  todayMetricValue: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 3,
  },
  todayMetricSub: {
    fontSize: 11.5,
  },
  revenueReportBanner: {
    borderRadius: 20,
    paddingVertical: 13,
    paddingHorizontal: 14,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
  },
  revenueReportBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  revenueReportBannerIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(156, 113, 86, 0.13)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  revenueReportBannerTextGroup: {
    flex: 1,
  },
  revenueReportBannerTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  revenueReportBannerSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
  revenueReportBannerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    flexShrink: 0,
  },
  revenueReportBannerAction: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#9C7156',
  },
  chartTotalBadge: {
    backgroundColor: 'rgba(156, 113, 86, 0.13)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    flexShrink: 0,
    maxWidth: 145,
  },
  chartTotalBadgeText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#9C7156',
  },
  filterChipsRow: {
    gap: 8,
  },
  smallChip: {
    height: 32,
    borderRadius: 16,
    paddingHorizontal: 13,
    justifyContent: 'center',
    alignItems: 'center',
  },
  smallChipText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  microHint: {
    fontSize: 11,
    marginBottom: 8,
  },
  channelCardsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  channelCard: {
    flex: 1,
    borderRadius: 14,
    padding: 10,
  },
  channelCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 4,
  },
  channelCardLabel: {
    fontSize: 11,
    fontWeight: '600',
    flex: 1,
  },
  channelCardRev: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 2,
  },
  channelCardSub: {
    fontSize: 10.5,
  },
  segmentedBar: {
    flexDirection: 'row',
    borderRadius: 14,
    padding: 3,
    marginBottom: 10,
  },
  segmentedTab: {
    flex: 1,
    height: 32,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  segmentedTabText: {
    fontSize: 12,
    fontWeight: '600',
  },
  selectedBarStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginBottom: 8,
  },
  selectedBarLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  selectedBarValue: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  chartOuter: {
    height: 152,
    justifyContent: 'flex-end',
    paddingTop: 6,
  },
  chartBarsFullRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 140,
  },
  chartBarColFlex: {
    flex: 1,
    alignItems: 'center',
    height: '100%',
    justifyContent: 'flex-end',
  },
  chartBarsScrollRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingRight: 8,
    height: 140,
  },
  chartBarColFixed: {
    width: 26,
    alignItems: 'center',
    height: '100%',
    justifyContent: 'flex-end',
  },
  barTrack: {
    width: 24,
    height: 112,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  barTrackCompact: {
    width: 18,
    height: 112,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  barFill: {
    width: '100%',
    borderRadius: 6,
    minHeight: 5,
  },
  barLabel: {
    fontSize: 11,
    marginTop: 7,
  },
  barLabelCompact: {
    fontSize: 10.5,
    marginTop: 7,
  },
  periodSubKpiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  periodSubKpiCell: {
    flex: 1,
    paddingHorizontal: 4,
  },
  periodSubKpiDivider: {
    width: StyleSheet.hairlineWidth,
    height: 40,
    marginHorizontal: 10,
  },
  periodSubKpiLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    marginBottom: 3,
  },
  periodSubKpiValue: {
    fontSize: 15.5,
    fontWeight: '700',
    marginBottom: 2,
  },
  periodSubKpiMeta: {
    fontSize: 11,
  },
  sectionHeading: {
    fontSize: 15.5,
    fontWeight: '700',
    marginBottom: 10,
    marginLeft: 4,
    marginTop: 2,
  },
  alertsContainer: {
    gap: 10,
    marginBottom: 16,
  },
  alertCard: {
    borderRadius: 18,
    padding: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  alertIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(156, 113, 86, 0.13)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  alertTextGroup: {
    flex: 1,
  },
  alertTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  alertDesc: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  allGoodCard: {
    borderRadius: 18,
    padding: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  allGoodText: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  quickActionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 16,
  },
  quickActionBtn: {
    width: '48.4%',
    height: 48,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.14,
    shadowRadius: 6,
    elevation: 3,
  },
  quickActionText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  quickActionBtnSecondary: {
    width: '48.4%',
    height: 48,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 12,
  },
  quickActionTextSecondary: {
    fontSize: 13,
    fontWeight: '700',
  },
  linkMoreText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#9C7156',
  },
  inlineFilterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  miniChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
  },
  miniChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  emptyInlineText: {
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 18,
  },
  rankingList: {
    gap: 12,
  },
  rankingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  rankBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  rankBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  rankingThumb: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#E8E1D8',
    flexShrink: 0,
  },
  rankingThumbPlaceholder: {
    width: 42,
    height: 42,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  customerInitialAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  customerInitialText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#9C7156',
  },
  rankingBody: {
    flex: 1,
  },
  rankingTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 5,
  },
  rankingName: {
    fontSize: 13.5,
    fontWeight: '600',
    flex: 1,
  },
  rankingAmount: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 0,
  },
  rankingBarLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rankingBarTrack: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  rankingBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  rankingQty: {
    fontSize: 11,
    flexShrink: 0,
  },
  expandToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingTop: 8,
  },
  expandToggleText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#9C7156',
  },
  distributionGroup: {
    gap: 12,
  },
  distribHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 5,
    gap: 8,
  },
  distribName: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  distribValue: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 0,
  },
  progressTrack: {
    height: 7,
    borderRadius: 3.5,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3.5,
  },
  funnelGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  funnelPill: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  funnelNumber: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 2,
  },
  funnelLabel: {
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
  },
  activityTabPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
  },
  activityTabText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  activityTabCount: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 9,
  },
  activityTabCountText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  activityList: {},
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    gap: 10,
  },
  activityIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  activityContent: {
    flex: 1,
  },
  activityTitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  activitySnippet: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  activityMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 5,
  },
  activityBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  activityBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#9C7156',
  },
  activityTime: {
    fontSize: 11,
  },
  btnQuickConfirm: {
    backgroundColor: '#9C7156',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    flexShrink: 0,
  },
  btnQuickConfirmText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
});
