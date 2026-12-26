---
name: tiemnhagom-standards
description: >-
  Bộ quy chuẩn thiết kế UI/UX và kiến trúc vận hành bắt buộc cho Tiệm Nhà Gốm.
  Bao gồm bảng màu men gốm, chuẩn thanh điều hướng Native iOS, Dark Mode OLED, đa ngôn ngữ i18n,
  chống tràn khung, quy trình POS, kết ca thu ngân và báo cáo doanh thu tài chính.
---

# Tiệm Nhà Gốm — Workspace Design Rules & UI/UX Standards

Tài liệu này là **Bộ quy chuẩn thiết kế UI/UX và Kiến trúc vận hành bắt buộc** cho toàn bộ dự án Tiệm Nhà Gốm (bao gồm `tiemnhagom-app`, `tiemnhagom-retail-app` và hệ thống Web Dashboard / POS).
Mọi Agent/AI khi làm việc trên bất kỳ máy tính hoặc thiết bị nào **phải luôn tuân thủ 100% các quy tắc dưới đây**.

---

## 1. Quy chuẩn Header (Thanh đầu trang)
* **Tuyệt đối không có vạch kẻ ngang đáy (`borderBottomWidth: 0`):**
  * Không dùng `borderBottomWidth`, `borderBottomColor` (hoặc divider đen/xám) ngăn cách header với phần nội dung.
  * Nền Header phải tiệp màu hoàn toàn với nền màn hình (`#FAF8F5` / `Colors.background`), tạo cảm giác thoáng đãng, liền mạch và mượt mà khi cuộn hoặc chuyển cảnh (giống như Header trang Cài đặt - `settings.tsx` và trang Hồ sơ - `profile.tsx`).
* **Nền Gradient trong suốt 80% mờ dần (Fading Backdrop Gradient):**
  * Áp dụng lớp phủ `LinearGradient` mờ dần từ trên xuống dưới (độ cao `height: statusBarHeight + 56 + 24`):
    * Light Mode: `['rgba(250,248,245,0.88)', 'rgba(250,248,245,0.75)', 'rgba(250,248,245,0.45)', 'rgba(250,248,245,0.15)', 'rgba(250,248,245,0)']`, locations: `[0, 0.40, 0.70, 0.88, 1]`.
    * Dark Mode: `['rgba(0,0,0,0.85)', 'rgba(0,0,0,0.72)', 'rgba(0,0,0,0.45)', 'rgba(0,0,0,0.15)', 'rgba(0,0,0,0)']`.
  * **Cơ chế hiển thị trên trang có banner trong suốt (như Trang chủ — `transparent=true`):**
    * Khi ở đầu trang (`scrollY <= 5`), nền Header hoàn toàn trong suốt (`opacity: 0`) để lộ trọn vẹn banner hình ảnh phía sau.
    * Khi người dùng cuộn xuống (`scrollY > 5`), lớp nền gradient mới hiện dần dần (`opacity: progress` từ 0 đến 1) để bảo đảm độ tương phản đọc chữ hoàn hảo, không che mờ banner lúc ban đầu.
* **Nút điều hướng trên Header:**
  * Các nút icon (Quay lại, Cài đặt, Thông báo, Tìm kiếm...) phải là nút tròn đều `width: 40px, height: 40px, borderRadius: 20px`, nền trắng `#FFFFFF` (hoặc `Colors.cardBackground`), viền nhẹ `borderColor: '#E8E1D8'`, đổ bóng nhẹ (`elevation: 2, shadowOpacity: 0.06`).
* **Bố cục Header trang con có Huy hiệu Điểm Gốm / Action phụ:**
  * Bên trái: Luôn gom nút Back và Tiêu đề vào chung nhóm `headerLeftGroup` (`flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, marginRight: 8`) để tiêu đề hiển thị liền mạch cạnh nút quay lại.
  * Bên phải: Huy hiệu Điểm Gốm (`pointsBadge`) bo tròn viên thuốc 20px, hiển thị số điểm đậm màu `#9C7156` kèm icon chiếc bình gốm (`icon_ceramic_point.png` cỡ `18x18px`).
  * Cơ chế đồng bộ điểm: Luôn tính từ tổng chi tiêu đơn hàng từ `orderService.ts` kết hợp `userProfile.points` trừ điểm đã dùng, bảo đảm số điểm gốm luôn nhất quán với trang Ưu đãi (`deals.tsx`).
* **Khoảng cách thanh tìm kiếm Header Uniqlo (`searchPillWrapper`):**
  * Luôn đảm bảo `marginRight: 12px` trước nút chuông thông báo bên phải, và tách các thuộc tính layout (`margin`, `flex`) ra thẻ `Pressable` ngoài cùng khi dùng `ScalePressable` để tránh hiện tượng tràn width lấn sang icon bên cạnh.
* **Độ tương phản & Hiển thị chữ trong thanh tìm kiếm (`searchPlaceholder` & `searchInputInline`):**
  * Chữ và Placeholder phải đạt độ tương phản cao, sắc nét trên mọi nền ảnh/canvas: cỡ chữ `13.5px`, `fontWeight: '600'`.
  * Màu chữ & Icon tìm kiếm: Light Mode dùng Nâu Đen Than Chì `#2B2928` (placeholder `rgba(43, 41, 40, 0.70)`); Dark Mode dùng Trắng Sáng `#F5F5F5` (placeholder `rgba(245, 245, 245, 0.78)`).
* **Quy chuẩn Thanh Trạng Thái Hệ Thống (Status Bar Icons):**
  * Luôn tự động chuyển đổi theo chủ đề sáng / tối:
    * **Light Mode:** `barStyle="dark-content"` (chữ/biểu tượng giờ, pin, wifi hiển thị màu **ĐEN** sắc nét trên nền sáng).
    * **Dark Mode:** `barStyle="light-content"` (chữ/biểu tượng hiển thị màu **TRẮNG** trên nền đen sâu OLED).
  * Công thức chuẩn: `barStyle={isDark ? 'light-content' : 'dark-content'}` trên mọi màn hình có `StatusBar`.

---

## 2. Quy chuẩn Input & Form (Thừa hưởng từ trang Login)
* **Dạng viên thuốc (Pill shape):**
  * Chiều cao chuẩn: `height: 52px`.
  * Bo góc tròn tuyệt đối: `borderRadius: 26px`.
  * Padding: `paddingHorizontal: 18px` đến `20px`.
  * Phông chữ: Font mặc định của hệ thống (KHÔNG dùng `ElleGaborStd`), cỡ chữ `14px - 15px`.
  * Màu nền: `#FAF8F5` hoặc `Colors.surface`, viền `1px` màu men gốm `#E8E1D8`.
  * Ô nhập nhiều dòng (Text Area / Địa chỉ chi tiết): `minHeight: 84px`, bo góc mềm `borderRadius: 20px`.
* **Trường chọn (Selectors / Dropdowns / Khu vực giao hàng):**
  * Cũng phải tuân thủ dạng viên thuốc: `height: 52px, borderRadius: 26px`.

---

## 3. Quy chuẩn Button & Call-To-Action (CTA)
* **Primary Button (Nút hành động chính - CTA trên App & Web):**
  * **Quy chuẩn đồng bộ kiểu dáng Nút Hành Động giữa App và Web:** Toàn bộ các nút hành động trên Web (`.v2-btn-buy-now`, `.v2-btn-add-cart`, `.btn-dark`, `.btn-outline`, `.btn-minimal`, `.v2-sticky-btn-buy`, `.v2-sticky-btn-cart`, nút lưu thông tin, đặt hàng...) bắt buộc bo tròn viên thuốc đồng nhất (`border-radius: 999px` / `26px`) y hệt `tiemnhagom-app`, nhưng **tuyệt đối giữ nguyên tone màu Đen - Trắng (Monochrome) của Web**, không đổi sang màu nâu đất nung của App.
  * Dạng viên thuốc: `height: 52px, borderRadius: 26px`.
  * Nổi khối cao cấp: `shadowColor: '#000000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.16, shadowRadius: 8, elevation: 4`.
  * Chữ: Font mặc định của hệ thống (KHÔNG dùng `ElleGaborStd`), `fontSize: 15px - 16px`, `fontWeight: '700'`.
  * Icon đi kèm: Đặt sát chữ (mũi tên `arrow-forward`, checkmark, icon download...) để định hướng hành động.
* **Hiển thị tràn viền toàn màn hình & Thanh hành động đáy nổi bọc Liquid Glass (Full-Bleed Screen & Floating Liquid Glass Bottom Action Bar):**
  * **Hiển thị Full-Bleed 100% tràn viền màn hình (Không có dải đen / khoảng cắt đáy):**
    * Tuyệt đối **không dùng `SafeAreaView`** bọc ngoài cùng các trang cuộn vì `SafeAreaView` sẽ cắt vùng `insets.bottom`, tạo ra dải nền đặc hoặc vệt đen cắt ngang dưới đáy màn hình.
    * Luôn dùng `<View style={{ flex: 1, backgroundColor: Colors.background }}>` kết hợp `contentInsetAdjustmentBehavior="never"` trên `ScrollView` / `FlatList` để nội dung cuộn xuyên suốt tràn xuống tận mép đáy màn hình phía sau lớp kính.
  * **Thanh hành động cố định đáy màn hình dạng viên thuốc nổi bọc Liquid Glass (`LiquidGlass` Floating Pill):**
    * Áp dụng cho toàn bộ các thanh CTA dưới đáy trang (như thanh "Tiến hành đặt hàng" ở `cart.tsx`, "Thêm vào giỏ & Mua ngay" ở `product/[id].tsx`, "Đặt hàng" ở `checkout.tsx`, nút "Áp dụng", "Xác nhận", "Kiểm tra bản cập nhật"...):
    * **Tuyệt đối không** dùng thanh chữ nhật đặc chạm sát đáy (`bottom: 0, left: 0, right: 0` với `backgroundColor` đặc hoặc `borderTopWidth`).
    * Đặt trong container nổi tách khỏi mép màn hình: `position: 'absolute', left: 14, right: 14, bottom: Math.max(insets.bottom, 14), zIndex: 100` kèm `pointerEvents="box-none"`.
    * Bọc toàn bộ nội dung thanh đáy trong `<LiquidGlass interactive={true} effect="regular" isDark={isDark} style={{ borderRadius: 36, overflow: 'hidden', ... }}>` (tự động dùng hiệu ứng khúc xạ kính thật của hệ thống iOS 26 và tự động fallback sang kính mờ `BlurView` + nền bán trong suốt đồng bộ trên Android / iOS cũ).
    * Trong `ScrollView` / `FlatList`, `contentContainerStyle` bắt buộc có `paddingBottom: Math.max(insets.bottom, 20) + 110` để nội dung cuối trang cuộn thoải mái lên trên thanh kính nổi.
* **Secondary / Pill Buttons (Nút phụ, chip phân loại, toggle):**
  * Dạng viên thuốc nhỏ gọn: `height: 38px - 44px`, `borderRadius: 19px - 22px`.
  * Nền trắng hoặc trong suốt viền mảnh `1px - 1.2px` tinh tế.
* **Độ nảy & Phản hồi khi chạm (Micro-interactions):**
  * Mọi nút bấm trên App phải có phản hồi mượt: `activeOpacity={0.8 - 0.88}` hoặc sử dụng `ScalePressable`.
* **Hiệu ứng di chuột Magnetic Spring BẮT BUỘC cho toàn bộ Button trên Website (Chuẩn Scaleup):**
  * **Mọi button & nút CTA trên toàn bộ Website** (Header, Footer, Social, Floating Widgets, Đăng nhập, Sản phẩm, Giỏ hàng, Thanh toán, Trang giới thiệu, Trang tải App...) bắt buộc có **hiệu ứng di chuột Magnetic Spring** đồng nhất giống các nút trên Header:
    * Khi di chuột vào (`pointermove`, chỉ kích hoạt với `pointer: fine` và không `prefers-reduced-motion`): Nút hút nhẹ theo con trỏ chuột bằng `translate3d(dx, dy, 0)` với `transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)` (biên độ nhẹ `0.12–0.14` cho nút rộng toàn chiều ngang và `0.22–0.30` cho nút tròn/pill gọn).
    * Khi rời chuột (`pointerleave` / `pointerout`): Nút bật đàn hồi mượt về vị trí gốc với `transition: transform 0.7s cubic-bezier(0.34, 1.56, 0.64, 1)`.
    * Đã được tích hợp tự động toàn trang qua bộ lắng nghe global trong `js/utils.js` (`window.__tngMagneticInit`); các nút có thể thêm class `.no-magnetic` nếu cần tắt riêng (ví dụ nút icon mắt ẩn/hiện mật khẩu bên trong ô input).

---

## 4. Quy chuẩn Bố cục & Khối Card (Thừa hưởng từ trang Profile)
* **Khối Card bo tròn 20px (`borderRadius: 20px`):**
  * Mọi nội dung liên quan phải được gom gọn gàng vào các thẻ Card bo cong tròn `20px`.
  * Nền Card: `#FFFFFF` (hoặc `Colors.cardBackground`), viền nhẹ `borderColor: '#E8E1D8'`, bóng mờ êm dịu (`shadowOpacity: 0.04, shadowRadius: 6, elevation: 2`).
  * Khoảng cách hai bên lề: `paddingHorizontal: 16px`. Khoảng cách giữa các khối Card: `14px - 16px`.
* **Tiêu đề phân khu (Section Header):**
  * Chữ dùng font mặc định của hệ thống (KHÔNG dùng `ElleGaborStd`), `fontSize: 16px - 17px`, `fontWeight: '700'`, màu gốm trầm `#231B15`.
* **Danh sách hàng trong Card (List rows):**
  * Icon đặt trong vòng tròn màu pastel nhẹ `width: 38px - 44px`.
  * Phân cách giữa các hàng bằng divider mờ nhẹ `#F0ECE6` hoặc hairlineWidth.
* **Lưới Danh mục Không Gian Tuyển Chọn (Category Grid 3 Cột Chuẩn Mực):**
  * Chia đều 3 cột đối xứng (`width: '33.333%'`), `justifyContent: 'flex-start'`, `rowGap: 18px` để luôn giữ các hàng thẳng hàng, cân xứng, không bị dồn lệch hay để lại ô trống thừa thãi.
  * Icon tròn minh hoạ gốm (`width: 66px, height: 66px, borderRadius: 33px`): Đặt trên nền men kem mộc `#FAF7F2` / `#F6F4EC` viền nhẹ `#E8E1D8` (Light) hoặc `#1A1816` viền men be mảnh `rgba(232, 204, 178, 0.22)` (Dark).
  * Tên danh mục (`curatedItemName`): Font mặc định của hệ thống (KHÔNG dùng `ElleGaborStd`), cỡ chữ `12.5px`, `fontWeight: '600'`, màu `#2B2928` (Light) / `#F5F5F5` (Dark), `lineHeight: 16px`, căn giữa, không bị cắt cụt hay gãy từ.
  * Hỗ trợ đầy đủ thuộc tính kích thước (`width`, `height`, `minWidth`...) trong `ScalePressable` để tránh hiện tượng thẻ bấm co cụm làm chữ bị tràn vỡ layout.

---

## 5. Quy chuẩn Thanh Điều Hướng & Hiệu Ứng Giao Diện (Navigation & Visual Standards)
* **TUYỆT ĐỐI KHÔNG làm hiệu ứng giả lập "Chuẩn 4 lớp Apple Liquid Glass" rườm rà:**
  * **NGHIÊM CẤM** tự làm 4 lớp hiệu ứng mô phỏng thủ công phức tạp gồm:
    * ❌ Lớp 1: Vành tán sắc lăng kính cầu vồng 5 dải màu ánh ngọc trai (`LinearGradient`).
    * ❌ Lớp 2: Thấu kính quang học mờ (`BlurView` độ mờ quang học 50 trên iOS) kèm lớp nền đệm siêu mỏng.
    * ❌ Lớp 3: Vệt sáng bóng mặt cong phản quang góc 45° (`topGloss`).
    * ❌ Lớp 4: Ánh viền phản chiếu đáy & Đổ bóng sắc ấm đất nung `#9C7156` (Light) hoặc đen sâu (Dark).
  * Lý do: Hiệu ứng giả lập nhiều lớp này làm giao diện bị rối mắt, thiếu tự nhiên, đi ngược tinh thần tối giản mộc mạc của gốm thủ công và gây lãng phí tài nguyên render.
* **Quy chuẩn Cơ chế Tách Nút Độc Lập & Hiệu Ứng Giọt Nước Chuẩn Hệ Thống iOS 26:**
  * Để tạo thanh Bottom Bar có bọt kính tròn (bubble indicator) bên trong và nút tròn tách biệt hoàn toàn bên phải (như nút Giỏ hàng), đồng thời khi nhấn giữ thì tự động phồng ra, kéo giãn giọt nước nối liền thanh Bar theo đúng cơ chế mặc định của Apple, luôn tuân theo 2 cách chuẩn hệ thống:
    * **Cách 1: Dùng `NativeTabs` nguyên bản 100% của iOS 26 (Ưu tiên số 1 — Ngắn gọn nhất):**
      * Khai báo thuộc tính `role="search"` cho tab cần tách (ví dụ tab Giỏ hàng): `<NativeTabs.Trigger name="cart" role="search">` từ `expo-router/unstable-native-tabs`.
      * Hệ thống iOS 26 sẽ tự động tách tab đó ra thành một viên bi kính tròn nằm riêng bên phải, tự động có bọt kính trượt giữa 4 icon bên trái và tự động có hiệu ứng kéo giãn giọt nước dính vào thanh chính khi nhấn giữ hoặc vuốt qua mà không cần bất kỳ thủ thuật vẽ canvas/gradient nào.
    * **Cách 2: Dùng `@callstack/liquid-glass` (Khi cần nhét ảnh 3D hoặc tuỳ chỉnh khoảng cách giọt nước):**
      * Bọc thanh Bar và nút tròn trong `<LiquidGlassContainerView spacing={18}>` với `gap: 12`.
      * Thanh viên thuốc bên trái: `<LiquidGlassView interactive={true} effect="regular">`.
      * Nút tròn độc lập bên phải: `<LiquidGlassView interactive={true} effect="regular" style={{ width: 68, height: 68, borderRadius: 34 }}>` bằng đúng chiều cao của thanh Bar bên trái.
      * Cơ chế vật lý: Khi không chạm thì hai khối đứng tách nhau 12pt; khi chạm vào nút tròn, hiệu ứng đàn hồi của iOS 26 (`interactive={true}`) làm nút phồng to vượt ngưỡng 18pt của `spacing`, hai mép kính sẽ tự động hút lấy nhau tạo thành cổ nối chất lỏng tự nhiên của hệ thống.

---

## 6. Màu sắc & Tinh thần Thương hiệu (Brand Identity — Trích xuất từ Brand Guidelines PDF)
Bảng màu quy chuẩn chính thức của Tiệm Nhà Gốm được quy định nghiêm ngặt từ tài liệu `TiemNhaGom_Brand Guideline.pdf` (Màu sắc Logo & Nhận diện):

### 6.1. Bảng màu Logo & Nhận diện Thương hiệu Chuẩn (Official Brand Palette):
* **`#9C7156` — Nâu Đất Nung / Gốm Mộc (Primary Terracotta Brand Color):**
  * Màu đại diện cốt lõi của thương hiệu Tiệm Nhà Gốm.
  * Sử dụng cho: Logo chính thức, nét vẽ biểu tượng chiếc bình gốm (Elements & Pattern), các nút nhấn CTA, icon nổi bật, tiêu đề nhấn mạnh.
* **`#2B2928` — Nâu Đen Than Chì / Gốm Trầm (Deep Charcoal Earth — Text Primary):**
  * Màu nhận diện phiên bản tối và màu chữ chuẩn.
  * Sử dụng cho: Chữ chính (Text Primary), heading cao cấp, logo trên nền sáng cần độ tương phản cao tuyệt đối.
* **`#F6F4EC` — Kem Gốm Mộc Sáng (Official Brand Cream / Canvas Background):**
  * Màu nền chủ đạo theo đúng tiêu chuẩn Brand Guidelines.
  * Sử dụng cho: Nền toàn bộ màn hình, canvas hiển thị, nền tổng thể app và web (thay thế hoặc phối hợp hài hòa cùng `#FAF8F5`).
* **`#E8CCB2` — Men Gốm Be Ấm (Warm Ceramic Sand / Secondary Beige):**
  * Màu đệm trung gian mang sắc thái men gốm tự nhiên.
  * Sử dụng cho: Nền badge, chip phân loại, viền border mềm mại, nền khối card phụ, họa tiết gốm.
* **`#FFFFFF` — Trắng Men Tinh Khiết (Pure Glaze White):**
  * Sử dụng cho: Nền các khối Card bo tròn 20px, nút bấm nổi, màu chữ/icon khi đặt trên nền nâu đất nung `#9C7156` hoặc nền tối `#2B2928`.

### 6.2. Các quy tắc cấm khi áp dụng nhận diện thương hiệu (Trang 6 Brand Guidelines) & Phân tách Bảng màu Web vs App:
* **Quy tắc Bất Khả Xâm Phạm về Bảng màu Giao diện Web (Monochrome Black & White):**
  * **Tuyệt đối KHÔNG thay đổi màu giao diện của Web sang màu nâu đất nung (`#9C7156`) của App.**
  * Giao diện Web Storefront sử dụng **tone màu Đen - Trắng (Monochrome: `#000000` / `#FFFFFF` / `#F7F6F2` / `#333333`)** riêng biệt và đặc trưng, khác với bảng màu gốm đất nung của `tiemnhagom-app`. Khi đồng bộ UI/UX giữa App và Web (như bo tròn nút bấm dạng viên thuốc `border-radius: 999px`), chỉ đồng bộ hình thái học (geometry/bo góc) và trải nghiệm tương tác, tuyệt đối giữ nguyên màu sắc Đen - Trắng của Web.
* **Tuyệt đối không dùng màu khác ngoài bảng màu Brand:** Giữ trọn vẹn tinh thần gốm thủ công mộc mạc, tránh dùng các màu quá tươi, màu neon hoặc các dải màu lệch khỏi bảng mã màu quy chuẩn.
* **Bảo toàn tính tương phản:** Không đặt logo hoặc chữ trên nền màu không đủ độ tương phản; không đặt logo trực tiếp lên ảnh chụp có nhiều chi tiết gây rối mắt.
* **Không làm biến dạng logo:** Không xoay méo, không đổ bóng đậm (drop shadow) lên logo, không cắt xén, không tạo viền outline thô kệch.

### 6.3. Màu bổ trợ & Điểm nhấn giao diện (UI Functional Accents):
* **Tuyệt đối KHÔNG sử dụng màu xanh (xanh lá, xanh rêu, xanh lam, olive):** Nghiêm cấm sử dụng các màu xanh trong toàn bộ giao diện app và web.
* **Màu chữ phụ (Text Secondary / Muted):** `#6E665D` / `#9E968D`.
* **Viền tiêu chuẩn giao diện:** `#E8E1D8` / `#E8CCB2`.
* **Trạng thái Thành công / Tích điểm / Đơn hoàn tất:** Sử dụng màu Nâu Đất Nung `#9C7156`, Men Be `#E8CCB2` hoặc Nâu Trầm `#2B2928` để biểu thị, thay thế hoàn toàn cho màu xanh.

---

## 7. Quy chuẩn Giao diện Dark Mode (Lấy chuẩn từ trang Stores — `app/stores.tsx`)
Giao diện Dark Mode phải được thiết kế rõ ràng, tương phản tốt, không bị thô ráp hay chói mắt, sử dụng tông màu Đen Sâu OLED thuần khiết:

### 7.1. Bảng màu & Bố cục Dark Mode:
* **Màu nền toàn trang:** `#000000` (Pure Black OLED — `Colors.background`).
* **Màu nền Card View:** `#121212` (`Colors.cardBackground`), nổi khối thanh thoát trên nền đen sâu.
* **Màu nền Surface phụ / Icon Circle / Chip không active:** `#1E1E1E` (`Colors.surface`).
* **Màu chữ chính:** `#F5F5F5` (`Colors.textPrimary`), chữ phụ `#B0B0B0` / `#9E968D`, điểm nhấn men gốm `#E8CCB2` hoặc `#9C7156`.
* **Đường kẻ phân cách (Divider):** `#222222` (`Colors.divider`).

### 7.2. Quy tắc Viền (Border) & Nút Back ở Dark Mode:
* **Tuyệt đối KHÔNG có viền trắng / xám sáng xung quanh các khối Card:**
  * Toàn bộ Card View ở Dark Mode phải bỏ viền cứng hoặc đặt viền trong suốt: `borderWidth: isDark ? 0 : 1`, `borderColor: isDark ? 'transparent' : ...`.
  * Tắt shadow sáng màu (`shadowOpacity: isDark ? 0 : ...`, `elevation: isDark ? 0 : ...`).
* **Nút Back (và nút icon tròn trên Header):**
  * Bỏ viền trắng sáng xung quanh (`borderWidth: isDark ? 0 : ...`, `borderColor: 'transparent'`).
  * Đổi màu nền nút tròn sang màu đồng nhất với Card View: `backgroundColor: isDark ? (Colors.cardBackground || '#121212') : ...`.
  * Tắt hoàn toàn shadow trắng để không tạo cảm giác viền phát sáng lem luốc.
* **Thẻ / Chip đang được chọn (Active State):**
  * Nền chuyển sang `#1E1E1E` (hoặc `#121212`), viền bằng màu Nâu Đất Nung `#9C7156` (`borderWidth: 1.2, borderColor: '#9C7156'`). Tuyệt đối không dùng viền trắng hay viền đen chìm.

---

## 8. Quy chuẩn Màn hình Đăng Nhập & Xác Thực (Auth Screens UX)
* **Không đặt nút đóng 'X' ở đầu trang:** Tránh cảm giác vụng về hoặc xung đột điều hướng; màn hình auth tập trung tối đa vào trải nghiệm người dùng.
* **Không nhân đôi nút chuyển đổi Đăng nhập / Đăng ký:**
  * Tuyệt đối không vừa đặt badge chuyển đổi trên header vừa đặt nút chuyển đổi dưới chân form.
  * Chỉ giữ lại duy nhất 1 liên kết chuyển chế độ trang nhã ở cuối form (`switchModeRow`).
* **Hiển thị lại màn hình giới thiệu khi Đăng xuất (Logout UX):**
  * Khi người dùng đăng xuất (`signOut`), xóa cờ `has_seen_onboarding` khỏi `AsyncStorage` và điều hướng về màn hình giới thiệu (`/onboarding`).

---

## 9. Quy chuẩn Đa ngôn ngữ (i18n & Localization Bắt buộc)
* **Bắt buộc 100% giao diện phải hỗ trợ đa ngôn ngữ:**
  * Mọi màn hình (Screens), khối thành phần (Components), hộp thoại (Dialog / Alert / Modal), trạng thái rỗng (Empty State), nhãn nút (Buttons) và chuỗi hiển thị cho người dùng **phải luôn được lấy từ `const { t } = useSettings()` với `t('key')`**.
  * **Nghiêm cấm để chuỗi tiếng Việt cứng (hardcoded text)** trong JSX hoặc trong logic phản hồi người dùng.
  * Mọi từ khóa (key) mới khi tạo ra **bắt buộc phải được định nghĩa đồng bộ đầy đủ ở cả 3 tệp từ điển**:
    * `src/locales/vi.ts` (Tiếng Việt chuẩn gốm thủ công)
    * `src/locales/en.ts` (Tiếng Anh tự nhiên, chuẩn mực)
    * `src/locales/zh.ts` (Tiếng Trung giản thể chuẩn xác)
  * Bảo toàn tính nhất quán về thuật ngữ thương hiệu:
    * Tiệm Nhà Gốm: Tiem Nha Gom / 陶舍
    * Điểm tích lũy / Điểm gốm: Pottery Points / 陶瓷积分
    * Gốm Mộc / Gốm Nung / Gốm Men / Gốm Độc Bản: Đồng bộ tên hạng hội viên ở mọi ngôn ngữ
    * Voucher / Kho quà: Vouchers & Rewards / 优惠券与礼品

---

## 10. Quy chuẩn Typography Toàn Ứng Dụng & Hiển thị Số Liệu (App System Default Font vs Web Elle Gabor Std)
* **BẮT BUỘC — Mobile App dùng Font Mặc Định Hệ Thống (KHÔNG dùng `ElleGaborStd` giống Web):**
  * Font `Elle Gabor Std` (`ElleGaborStd` / `var(--font-serif)`) **chỉ dành riêng cho Website Storefront**, **TUYỆT ĐỐI KHÔNG dùng cho giao diện Mobile App** (`tiemnhagom-app`, `tiemnhagom-retail-app`).
  * Toàn bộ giao diện App — bao gồm **Bottom Bar (`NativeTabs` `labelStyle`)**, **Stack `headerTitleStyle`**, tiêu đề màn hình, nội dung, input, nút bấm CTA, card và số liệu — **bắt buộc dùng font mặc định của hệ điều hành** (San Francisco / SF Pro trên iOS, Roboto / system sans-serif trên Android) bằng cách **không khai báo `fontFamily: 'ElleGaborStd'`**.
  * Lưu ý kỹ thuật: `src/utils/textScaler.ts` tự động loại bỏ `ElleGaborStd` trên các thẻ `<Text>` / `<TextInput>` của React Native, nhưng **KHÔNG can thiệp được vào thanh điều hướng native** (`NativeTabs` `labelStyle` ở `app/(tabs)/_layout.tsx` và `Stack` `headerTitleStyle` ở `app/_layout.tsx`), do đó nghiêm cấm đặt `fontFamily: 'ElleGaborStd'` ở mọi stylesheet hoặc cấu hình navigator mới.
* **Tuyệt đối không dùng font máy đánh chữ / monospace (`SpaceMono`) cho số liệu:**
  * Không dùng `fontFamily: 'SpaceMono'` cho giá tiền, mã đơn hàng, số lượng tồn kho, chỉ số KPI doanh thu, điểm tích lũy hay bàn phím nhập PIN. Monospace làm con số bị kéo giãn thô ráp, lệch hàng và khó quan sát nhanh trong môi trường bán hàng.
* **Quy chuẩn Font Hệ Thống Hiện Đại (System Sans-Serif):**
  * Sử dụng typography chuẩn của hệ điều hành (San Francisco / SF Pro trên iOS, Roboto trên Android):
    * Trên iOS: Không đặt `fontFamily` (hoặc để `undefined`), React Native sẽ tự động áp dụng San Francisco chuẩn mực của Apple với đường nét tròn trịa, hiện đại và thanh thoát.
    * Trên Android: Không đặt `fontFamily` (hoặc dùng `'sans-serif'` mặc định hệ thống khi cần).
* **Độ đậm & Khoảng cách ký tự chuẩn:**
  * **Giá tiền & Tổng thanh toán (`productPrice`, `totalValue`):** Cỡ chữ `14px - 19px`, `fontWeight: '700'`, màu gốm mộc `#9C7156`.
  * **Chỉ số KPI & Thống kê doanh thu:** Cỡ chữ `20px - 26px`, `fontWeight: '700'`, màu `#2B2928` (hoặc `#F5F5F5` ở Dark Mode).
  * **Mã đơn hàng & Mã coupon (`orderCode`, `codeTag`):** `fontWeight: '600' - '700'`, bổ sung `letterSpacing: 0.3 - 0.5` để phân tách rõ ràng các ký tự và chữ số.
  * **Bàn phím nhập PIN quầy POS (`keyNumber`):** Cỡ chữ `26px`, `fontWeight: '500'` mô phỏng chính xác bàn phím số Apple Passcode cao cấp.

---

## 11. Quy chuẩn Hệ Thống Quản Trị & Ứng Dụng Bán Lẻ (Admin & Retail Architecture)
* **Cơ chế xác thực tài khoản quản trị nội bộ:**
  * Web Dashboard và App Retail vận hành hệ thống tài khoản nội bộ độc lập (Email/Mật khẩu), không sử dụng Google Login cho quản trị.
  * Dữ liệu tài khoản quản trị viên và nhân viên được lưu tập trung tại Firestore collection `admins/{uid}` với các trường phân quyền: `role` (`super_admin`, `admin`, `cashier`, `warehouse`, `decor_staff`), `permissions: string[]`, `active: boolean`.
* **Tuyệt đối không lưu mật khẩu hay tài khoản quản trị tối cao vào mã nguồn:**
  * Không hardcode email/mật khẩu trong code git. Mọi tài khoản quản trị viên tối cao được khởi tạo an toàn qua Firebase Auth & Firestore Rules.
* **Thanh điều hướng App Retail (Native Liquid Glass TabBar):**
  * Áp dụng `NativeTabs` từ `expo-router/unstable-native-tabs` trên iOS để tận dụng thanh `UITabBarController` gốc của Apple với hiệu ứng Liquid Glass và bộ biểu tượng Apple SF Symbols (`chart.pie`, `doc.text`, `cart`, `cube.box`, `square.grid.2x2`), màu nhấn thương hiệu `tintColor="#9C7156"`.

---

## 12. Quy chuẩn Chống Tràn Khung & Đảm Bảo Bố Cục An Toàn (Anti-Overflow & Safe Layout Standard)
* **Nguyên tắc không tràn viền:** Tuyệt đối không để chữ, số liệu giá tiền hay biểu tượng tràn ra ngoài khung viền Card, lấn sang nút bấm hoặc bị cắt cụt mất chữ.
* **Bắt buộc giới hạn dòng và đuôi ba chấm (Ellipsis truncation):**
  * Mọi thẻ văn bản trong các hàng danh sách, tiêu đề sản phẩm, tên khách hàng, mã đơn hàng: bắt buộc khai báo `numberOfLines={1}` (hoặc `{2}`) kết hợp `ellipsizeMode="tail"`.
* **Quy chuẩn hàng ngang (`flexDirection: 'row'`):**
  * Cột chứa văn bản (tên hàng, mô tả) bắt buộc phải có `flex: 1` hoặc `flexShrink: 1` kèm `marginRight: 8px` để tự động nhường không gian cho cột hiển thị giá tiền/số lượng bên phải.
  * Phần tử giá tiền và số lượng bên phải phải có `flexShrink: 0` để luôn giữ trọn vẹn số tiền, không bao giờ bị dồn ép thành dấu chấm lửng.
* **Co giãn số tiền tự động (Dynamic Currency Scaling):**
  * Với các con số giá trị lớn (`productPrice`, `totalValue`, thẻ thống kê KPI): luôn bổ sung `adjustsFontSizeToFit={true}` và `minimumFontScale={0.75 - 0.8}` để đảm bảo hiển thị hoàn hảo trên cả các thiết bị màn hình nhỏ (như iPhone SE).
* **Tách thuộc tính bố cục ra khỏi ScalePressable:**
  * Khi bọc các nút bấm hoặc ô tìm kiếm trong `ScalePressable`, các thuộc tính layout (`flex: 1`, `margin`, `width`, `minWidth`) phải được đặt ở thẻ chứa bao bọc ngoài cùng để tránh làm co cụm hoặc méo mó các thành phần lân cận khi chạm.

---

## 13. Quy chuẩn Nghiệp Vụ Đơn Hàng Tại Quầy POS (POS In-Store Orders Standard)
* **Định danh đơn hàng tại quầy:**
  * Mọi đơn hàng có mã bắt đầu bằng `POS-`, `id` chứa `POS`, hoặc có cờ `source: 'pos'` / `orderSource: 'pos'` / `cashierId` là đơn bán trực tiếp tại cửa hàng.
* **Trạng thái mặc định và bắt buộc:**
  * Đơn POS **100% đã hoàn tất thanh toán và giao nhận tại quầy**:
    * `status` luôn là **`'completed'` (Đã hoàn tất)** (trừ trường hợp chủ động ghi nhận hủy).
    * `paymentStatus` luôn là **`'paid'` (Đã thanh toán)**.
    * `source` định danh là `'pos'`.
* **Quy tắc hiển thị giao diện Đơn hàng:**
  * **Huy hiệu nguồn:** Hiển thị tag rõ ràng `🏪 BÁN TẠI QUẦY (POS)` kèm icon cửa hàng.
  * **Huy hiệu trạng thái:** Hiển thị `ĐÃ HOÀN TẤT` (`#9C7156` trên nền `rgba(156, 113, 86, 0.15)`).
  * **Khóa nút hành động:** Tuyệt đối không hiển thị các nút thao tác như "Duyệt đơn" hay "Giao hàng" cho đơn POS; luôn hiển thị huy hiệu cố định `Hoàn tất` với biểu tượng checkmark men gốm.
  * **Bộ lọc tab trạng thái:** Đơn POS được đưa về đúng tab "Đã hoàn tất" và "Tất cả", **tuyệt đối không xuất hiện trong tab "Chờ duyệt"**.
  * **Cảnh báo thông minh Dashboard:** Không tính đơn POS vào số lượng "Đơn mới cần xác nhận".

---

## 14. Quy chuẩn Báo Cáo Doanh Thu, Lợi Nhuận & Sổ Thuế (Financial & Tax Ledger Standard)
* **Phân định rõ 6 chỉ số tài chính cốt lõi (Financial KPIs):**
  1. **Doanh thu gộp (Gross Revenue):** Tổng giá trị đơn hàng phát sinh chưa trừ hủy.
  2. **Doanh thu thuần (Net Revenue):** Doanh thu thực tế sau khi đã loại bỏ toàn bộ đơn hủy/trả.
  3. **Lợi nhuận gộp ước tính (Estimated Gross Profit):** Doanh thu thuần trừ đi giá vốn hàng bán (COGS).
  4. **Số đơn hoàn tất:** Tổng số giao dịch thành công trong chu kỳ.
  5. **Tỷ lệ hủy đơn (Cancellation Rate):** Tỷ lệ phần trăm giữa đơn hủy trên tổng lượt tạo đơn.
  6. **Giá trị trung bình/đơn (AOV):** Doanh thu thuần chia cho số đơn thành công.
* **Biểu đồ cột phân bổ chu kỳ trực quan (Cyclical Revenue Chart):**
  * Hỗ trợ xem linh hoạt theo: Hôm nay (phân bổ 4 khung giờ: Sáng 6-12h, Chiều 12-17h, Tối 17-21h, Đêm 21-6h), 7 ngày gần nhất, Tháng này, Quý này, và Năm nay.
* **Bảng kê nghĩa vụ thuế Hộ Kinh Doanh Cá Thể:**
  * Áp dụng theo quy định pháp luật ngành thương mại bán lẻ:
    * **Thuế GTGT (VAT):** 1.0% trên tổng doanh thu tính thuế.
    * **Thuế TNCN:** 0.5% trên tổng doanh thu tính thuế.
    * **Tổng nghĩa vụ thuế:** 1.5% doanh thu, hiển thị rõ ràng, minh bạch giúp chủ tiệm quản trị rủi ro tài chính.

---

## 15. Quy chuẩn Kiểm Kê Két Tiền & Kết Ca Thu Ngân (Cash Drawer & Shift Handover Standard)
* **Phân loại dòng tiền thanh toán:**
  * Tách biệt rõ ràng 3 nguồn tiền: Tiền mặt tại quầy (Cash in Drawer), Chuyển khoản VietQR, và Quẹt thẻ POS.
* **Quy trình kết ca & bàn giao:**
  * Thu ngân nhập số tiền mặt thực tế kiểm đếm được trong két.
  * Hệ thống tự động tính toán chênh lệch: `Chênh lệch = Tiền mặt thực tế - (Tiền đầu ca + Tiền mặt thu trong ca)`.
  * Hiển thị cảnh báo lệch két (Thừa / Thiếu tiền) màu gốm trầm, không dùng màu xanh.
  * Bắt buộc có phần ghi chú bàn giao ca và lưu dữ liệu đối soát vào collection `shift_reports` trên Firestore.

---

## 16. Quy chuẩn Quản trị Tệp tin & Chống Sinh Tệp Rác (Zero Junk Files & Clean Workspace Standard)
Áp dụng nghiêm ngặt cho toàn bộ hệ thống gồm Website Storefront, Web Dashboard POS, Ứng dụng di động `tiemnhagom-app` / `tiemnhagom-retail-app`, và Backend Cloud Functions:
* **Tuyệt đối KHÔNG sinh tệp rác, tệp fix tạm bợ:**
  * **Nghiêm cấm** tạo các thư mục hoặc tệp tạm thời như `scratch/`, `fix_*.js`, `test_*.js`, `update_*.js`, `temp_*`, `backup_*`, `*.bak`, `*.tmp`, `debug_*`... trực tiếp trong cây thư mục dự án hoặc các thư mục chức năng.
  * Không tạo các tệp trùng lặp chức năng, không sao chép thừa thãi làm rối loạn cấu trúc danh mục đã được chuẩn hóa của dự án.
* **Nguyên tắc Sửa đổi Trực tiếp tại chỗ (In-Place Modifications Only):**
  * Mọi thao tác sửa lỗi, cập nhật tính năng hay refactor phải được chỉnh sửa trực tiếp trên chính các tệp mã nguồn chính thức của hệ thống (sử dụng công cụ chỉnh sửa tệp chuẩn trên đúng tệp đích).
  * Nếu cần chạy script hỗ trợ ngắn hoặc kiểm tra dữ liệu, bắt buộc dùng cú pháp lệnh inline trong terminal (ví dụ: node eval hoặc PowerShell one-liner), **tuyệt đối không ghi ra file script .js/.ts trong repo**.
* **Trách nhiệm Dọn dẹp & Giữ sạch Workspace (Workspace Hygiene):**
  * Luôn kiểm tra `git status` trước và sau khi hoàn thành công việc.
  * Nếu trong quá trình build, kiểm thử hoặc chạy lệnh phát sinh tệp rác/tệp tạm ngoài ý muốn, phải lập tức dọn dẹp và xóa bỏ ngay trước khi kết thúc phiên làm việc và bàn giao cho người dùng.

---

## 17. Quy chuẩn Bo Góc (Border-Radius) — Chống Lỗi Bo Tròn 999px Trên Khung Chứa & Dashboard
* **Tuyệt đối KHÔNG áp dụng `border-radius: 999px` (hoặc `50%`) cho các khối khung chứa (Containers, Cards, Sidebars, Panels, Tables, Modals):**
  * Các khung bố cục lớn như `.kiot-filter-sidebar`, `.kiot-product-main`, `.admin-card`, `.modal-content`, bảng dữ liệu (`.admin-table`), hoặc các khối vùng nội dung **bắt buộc sử dụng góc bo tiêu chuẩn `6px` – `12px`** (riêng trên Admin Dashboard chuẩn KiotViet là `6px` – `8px`).
  * Nếu đặt `border-radius: 999px` lên khối có chiều cao và chiều rộng lớn, trình duyệt sẽ biến toàn bộ khung chứa thành hình elip/hình tròn khổng lồ và cắt mất các góc nội dung bên trong.
* **Phân tách rõ Bo góc giữa Web Storefront và Admin Dashboard (`body.admin-dashboard-layout`):**
  * `border-radius: 999px` (dạng viên thuốc - pill shape) **chỉ được phép dùng cho các nút bấm đơn lẻ (CTA buttons), nhãn trạng thái nhỏ (badges/chips/tags) trên Web Storefront hoặc App**.
  * Trong giao diện Quản trị (`body.admin-dashboard-layout`), toàn bộ khung lọc bên trái (`.kiot-filter-sidebar`), khung nội dung chính bên phải (`.kiot-product-main`), các ô nhập liệu (`input`, `select`) và các nút thao tác (`.kiot-btn-primary`, `.kiot-btn-outline`, `.btn-dark`, `.btn-outline`, `.btn-minimal`) **giữ nguyên bo góc vuông thanh lịch `6px`**, tuyệt đối không dùng `999px`.
* **Nghiêm cấm Tìm & Thay thế hàng loạt (Blind Find-and-Replace) thuộc tính `border-radius`:**
  * Tuyệt đối không chạy lệnh thay thế hàng loạt kiểu `border-radius: 6px` -> `border-radius: 999px` trên toàn bộ file `css/style.css`, vì `css/style.css` dùng chung cho cả Storefront và Admin Dashboard. Mọi chỉnh sửa `border-radius` phải chỉ định rõ selector cụ thể.

---

## 18. Quy chuẩn UI/UX Cụm Card, Form Dọc Monochrome & Nút Lưu Dirty-State trên Web Storefront
* **Bố cục Chia Từng Cụm Card Độc Lập (Clustered Card Layout — Trang Profile & Trang Chính Sách):**
  * Khung bố cục 2 cột rộng thoáng (`max-width: 1400px - 1440px`, `width: 94% - 95%`), toàn bộ typography sử dụng font `Elle Gabor Std` (`var(--font-serif)`).
  * **Cột trái (`position: sticky; top: 90px; width: 340px`):** Chia thành các cụm Card trắng độc lập (`border: 1px solid #e2e8f0; border-radius: 14px - 16px`), trong đó cụm Thẻ định danh có banner đầu thẻ, avatar bo góc squircle (`border-radius: 18px`) hiện lớp phủ mờ kèm icon camera chính giữa khi di chuột vào (`.profile-avatar-hover-overlay`), hiển thị đầy đủ Họ tên, địa chỉ Email (không cắt cụt bằng `...`), thời gian tham gia và hàng thống kê 2 cột **Đơn hàng | Đã chi** dưới đáy thẻ.
  * **Cột phải (`.profile-main-content`):** Mỗi nhóm chức năng (Thông tin khách hàng, Tài khoản liên kết, Địa chỉ giao hàng, Lịch sử đơn hàng, Sản phẩm yêu thích, Mã ưu đãi, Gốm Membership) được tách thành từng cụm Card trắng riêng biệt (`.profile-cluster-card`).
* **Quy chuẩn Form Dọc (Vertical Form) & Ô Nhập Liệu Tone Đen Trắng (Monochrome Inputs) trên Web:**
  * Các trường biểu mẫu thông tin cá nhân xếp dọc 1 cột (`.profile-vertical-form`, `flex-direction: column; gap: 1.15rem`).
  * Ô `input` / `select` dạng viên thuốc (`height: 52px; border-radius: 999px`) có icon dẫn đầu bên trái (`padding: 0 20px 0 48px !important` để chữ không đè lên icon) và sử dụng **tone màu Đen - Trắng / Xám trung tính (Monochrome)** đồng bộ Web:
    * Trạng thái mặc định: nền `#f4f4f5`, viền `1px solid #e4e4e7`, chữ `#111111`, icon `#71717a`.
    * Trạng thái Focus: nền `#ffffff`, viền đen `#000000`, `box-shadow: 0 0 0 3px rgba(0, 0, 0, 0.06)`, icon chuyển sang `#000000`.
    * Trạng thái Disabled / Readonly: nền `#f4f4f5`, viền `#e4e4e7`, chữ `#71717a`, `cursor: not-allowed`.
* **Quy chuẩn Nút Lưu theo Trạng Thái Thay Đổi Dữ Liệu (Dirty-State Save Button) & Kích thước Nút Hành Động Chuẩn Web:**
  * Kích thước chuẩn đồng nhất cho nút Lưu và các nút hành động tương tự (`.btn-dark`, `.btn-outline`, `.profile-save-btn`, `#btn-add-address`, `#btn-login-profile`, `#btn-save-address`...): `padding: 12px 26px`, `min-width: 160px`, `font-size: 0.92rem`, `font-weight: 700`, `line-height: 1.4`, `border-radius: 999px`.
  * Khi dữ liệu trong form chưa thay đổi so với giá trị gốc ban đầu (hoặc ngay sau khi vừa lưu thành công): nút Lưu ở trạng thái `disabled = true`, hiển thị nền xám mờ `#e4e4e7`, chữ `#71717a`, `cursor: not-allowed`.
  * Khi người dùng chỉnh sửa bất kỳ trường nào khác với dữ liệu gốc: nút Lưu tự động kích hoạt (`disabled = false`) và chuyển sang nền Đen chữ Trắng (`#000000` / `#ffffff`) cho phép bấm lưu.
* **Quy chuẩn Gói Quà Miễn Phí Quanh Năm trong Giỏ Hàng (Always-On Free Gift Wrap):**
  * Tiệm Nhà Gốm hỗ trợ gói hộp quà và kèm thiệp viết tay miễn phí quanh năm cho mọi đơn hàng (không phụ thuộc dịp lễ), hộp chọn gói quà sử dụng bảng màu gốm mộc ấm áp (`#FAF8F5` / `#E8E1D8` / `#2B2928` / `#9C7156`), và toàn bộ nút thao tác trong Drawer Giỏ hàng (tăng/giảm số lượng, nút Xóa, nút đóng) đều bo tròn dạng viên thuốc (`border-radius: 999px`).


---

## 19. Quy chuẩn Thiết kế UI/UX Hiện Đại cho Mobile App (Tài khoản, Cài đặt, Danh sách & Icon Men Gốm)
Áp dụng đồng bộ cho toàn bộ các màn hình tài khoản, cài đặt, hỗ trợ, chính sách, liên hệ và lịch sử cập nhật trên `tiemnhagom-app`:

* **Tiêu đề Header đồng nhất cho các Tab chính (`Tài khoản`, `Danh mục`, `Ưu đãi`, `Thông báo`):**
  * Sử dụng cỡ chữ lớn `fontSize: 24`, in đậm `fontWeight: '800'`, `letterSpacing: -0.3` (không dùng font serif). Các trang con có nút quay lại giữ cỡ `19px` gọn gàng kèm `flex: 1, flexShrink: 1` để chống đè nút bên phải.
* **Thẻ Thành viên gộp 2 tầng (`borderRadius: 24`):**
  * Đặt cụm Avatar tròn (`54×54` ảnh hoặc chữ cái đầu trên nền gốm kem `#E8CCB2`) + Tên + SĐT/Email ở nửa trên thẻ thành viên, ngăn cách bằng đường kẻ mảnh (`hairline`) với nửa dưới hiển thị Hạng hội viên, Điểm gốm, Đặc quyền và mã QR.
* **Bố cục Thẻ Danh sách Bo tròn (`borderRadius: 22`, `overflow: 'hidden'`, không padding ngoài trùng lặp):**
  * Phía trên mỗi thẻ là tiêu đề nhóm nhỏ gọn (`fontSize: 14`, `fontWeight: '700'`, màu đất nung `#7C5332` / `#E8CCB2`).
  * Các dòng bên trong cách nhau bằng đường kẻ mảnh `StyleSheet.hairlineWidth`, có tiêu đề đậm `15.5px`, dòng phụ màu dịu `12.5px` (nếu có), và bên phải là công tắc `Switch` màu `#9C7156` hoặc giá trị hiện tại kèm mũi tên `>`.
* **Hệ thống Icon Đặc (Filled) + Nền Pastel Men Gốm Ấm (Tuyệt đối KHÔNG dùng màu xanh/tím):**
  * Mọi icon trong danh sách (Cài đặt, Hỗ trợ, Chính sách, Liên hệ, Có gì mới) và lưới tiện ích 8 mục ở trang Tài khoản sử dụng **icon đặc (filled)** nằm trong huy hiệu tròn `42×42` (hoặc vuông bo góc `40×40`, `borderRadius: 12` cho trang *Có gì mới*) với các tông pastel men gốm ấm:
    * Cát kem (`#F4E4CE` / dark `#33281D`), Hổ phách (`#F5E4C4` / dark `#352B1E`), Đất nung nhạt (`#F6DDD7` / dark `#382522`), Đá ấm (`#EAE4DC` / dark `#2D2A27`), Gốm hồng đất (`#F3DFD6` / dark `#362722`).
* **Trang con chuyên biệt & Bottom Sheet chỉnh sửa từng mục:**
  * Trang **Tài khoản (`edit-profile.tsx`):** Avatar căn giữa + tên + SĐT ở đầu trang; thông tin cá nhân xếp trong thẻ danh sách (chạm từng dòng mở Bottom Sheet viền nổi nhãn + nút pill **Lưu** ngay); tách riêng thẻ **Đăng xuất** và **Xóa tài khoản**.
  * Trang **Cài đặt (`settings.tsx`):** Tách thành các trang con riêng cho *Giao diện* (`settings-theme.tsx`), *Ngôn ngữ* (`settings-language.tsx`), *Kích thước chữ* (`settings-fontsize.tsx`), *Bộ nhớ & Dữ liệu* (`settings-storage.tsx`); mục *Vị trí* & *Thông báo* đọc quyền thực tế và mở thẳng Cài đặt hệ thống (`Linking.openSettings()`).
  * Trang **Liên hệ & Mạng xã hội (`contact.tsx`)** và **Có gì mới (`version.tsx`)**: tách riêng sạch sẽ, tối giản, đồng bộ hoàn toàn ngôn ngữ thiết kế trên.
* **Hiệu ứng chuyển trang Android:** Sử dụng `fade` (mờ dần) thay vì `slide_from_right`; iOS giữ nguyên hiệu ứng native mặc định.


---

## 20. Quy chuẩn Ghi chú Cập nhật (Changelog & OTA Release Notes Bắt buộc)
* **BẮT BUỘC cập nhật `tiemnhagom-app/src/constants/changelog.ts` TRƯỚC MỌI LẦN chạy `eas update` (OTA) hoặc build phát hành:**
  * Mỗi lần người dùng yêu cầu `update ota`, `eas update`, hoặc phát hành phiên bản mới cho `tiemnhagom-app`, Agent **phải luôn kiểm tra và thêm bản ghi mới lên đầu mảng `CHANGELOG_HISTORY`** trong `tiemnhagom-app/src/constants/changelog.ts` **trước khi chạy lệnh `eas update`**.
  * Gỡ `badge: 'Mới nhất'` ở phiên bản cũ ngay bên dưới và gắn `badge: 'Mới nhất'` cho bản ghi mới nhất.
  * Quy ước mã `otaVersion`: định dạng `YYYYMMDD.XX` (ví dụ `20261207.01`, tăng `.02`, `.03` nếu có nhiều bản OTA trong cùng một ngày), kèm `releaseDate: 'DD/MM/YYYY'` đúng ngày hiện tại.
  * Tóm tắt ngắn gọn, rõ ràng bằng tiếng Việt thân thiện với người dùng (không dùng thuật ngữ kỹ thuật quá khô khan) tất cả tính năng mới, cải tiến UI/UX và bản vá lỗi có trong đợt cập nhật đó.


---

## 21. Quy chuẩn Thiết kế Web Landing & Showcase — Phong Cách 2 Màu Men Gốm Editorial
Áp dụng cho các trang Landing / Showcase / Giới thiệu (chuẩn tham chiếu: `download.html` và `designs/demo-2color-web.html`) khi người dùng yêu cầu thiết kế web theo phong cách **Men Gốm 2 màu**:

* **Kỷ luật 2 màu tuyệt đối (Không thêm màu thứ 3):**
  * **Màu nền sáng (Kem Gốm Ấm):** `#FAF4EB` (`--mg-cream`).
  * **Màu chữ / nền nhấn tối (Nâu Đất Nung Sâu):** `#633F28` (`--mg-brown`).
  * Các section kế tiếp nhau **đảo ngược 2 màu xen kẽ** (`#FAF4EB` nền / `#633F28` chữ ↔ `#633F28` nền / `#FAF4EB` chữ) để tạo nhịp điệu thị giác sang trọng mà không cần thêm màu thứ 3.
  * Thẻ nổi bật / VIP (như `Gốm Độc Bản`) dùng chính cơ chế đảo màu (`background: #633F28; color: #FAF4EB`) trên nền sáng `#FAF4EB`.
  * Viền & đường kẻ dùng chính độ mờ của 2 màu chủ đạo (`rgba(99, 63, 40, 0.18–0.36)` trên nền sáng; `rgba(250, 244, 235, 0.16–0.32)` trên nền tối).
* **Quy chuẩn Typography Tiêu đề Editorial Tiếng Việt (`Be Vietnam Pro`):**
  * Font chính & tiêu đề: `'Be Vietnam Pro', -apple-system, BlinkMacSystemFont, sans-serif` (nạp đủ weights `400;500;600;700;800;900`).
  * **Tiêu đề Display lớn** (`.os-hero-title`, `.os-h2`, `.story-text-slide h2`, `.os-final h2`, `.os-modal-title`):
    * `font-weight: 900`, `text-transform: uppercase`, `letter-spacing: -0.025em`.
    * **Bắt buộc `line-height: 1.18`** (tuyệt đối không nén dưới `1.15`) để dấu tiếng Việt in hoa (`Ộ`, `Ố`, `Ẩ`, `Ợ`) không bao giờ dính hoặc chạm hàng chữ bên dưới.
  * **Tiêu đề thẻ Card / Bước cài đặt** (`.os-highlight-copy h3`, `.os-bento-top h3`, `.tier-top h3`, `.install-step h4`):
    * `font-weight: 800`, `line-height: 1.26–1.28`, cỡ chữ vừa vặn (`clamp(1.3rem, 1.9vw, 1.78rem)` cho thẻ có footer cố định) để tuyệt đối không đè lên đoạn mô tả bên dưới.
* **Nút bấm & Ảnh minh họa:**
  * **Chuẩn nút bấm toàn Web Storefront** (đã đồng bộ trong `css/style.css`, bảo vệ riêng `body.admin-dashboard-layout`):
    * Nút chính (`.btn-dark`, `.btn-primary`, `.btn-place-order`, `.v2-btn-buy-now`, `.profile-save-btn`...): dạng viên thuốc `border-radius: 999px`, nền `#633F28`, chữ `#FAF4EB`, viền `1.5px solid #633F28`, `font-weight: 600`; hover nổi nhẹ `translateY(-2px)` và đảo sang trong suốt chữ `#633F28`.
    * Nút phụ (`.btn-outline`, `.btn-minimal`, `.v2-btn-add-cart`...): nền trong suốt, viền `1.5px solid #633F28`, chữ `#633F28`; hover đảo sang nền `#633F28` chữ `#FAF4EB`.
    * Nút trạng thái *Sắp ra mắt* dùng viền nét đứt (`1.5px dashed rgba(99, 63, 40, 0.35)`).
  * Ảnh focal trên Hero / Showcase có thể phủ lớp duotone 2 màu (`grayscale(100%)` + `mix-blend-mode: color` theo `--mg-brown`) và hiện màu men thật khi di chuột vào để bảo toàn kỷ luật 2 màu.
  * Modal chi tiết trên trang phải luôn có quy tắc `.os-modal-backdrop:not(.open) { display: none; visibility: hidden; opacity: 0; pointer-events: none; }` để tránh lộ khung mờ khi chưa mở.
