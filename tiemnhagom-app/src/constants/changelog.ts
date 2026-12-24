// src/constants/changelog.ts

export interface ReleaseChange {
  title: string;
  description: string;
}

export interface ReleaseVersion {
  version: string;
  buildNumber: string;
  otaVersion: string;
  releaseDate: string;
  title: string;
  badge?: string;
  changes: ReleaseChange[];
}

export const CHANGELOG_HISTORY: ReleaseVersion[] = [
  {
    version: '1.1.0',
    buildNumber: '6',
    otaVersion: '20261221.03',
    releaseDate: '21/12/2026',
    title: 'Tự Động Thêm Quà Tặng & Chọn Nhiều Mẫu Quà Trực Quan Trong Giỏ Hàng',
    badge: 'Mới nhất',
    changes: [
      {
        title: 'Tự động tính & thêm quà tặng 0đ khi đạt điều kiện ưu đãi',
        description: 'Khi thêm sản phẩm hoặc điều chỉnh số lượng trong giỏ hàng (Mua 1 Tặng 1 / Mua 2 Tặng 1), hệ thống tự động tính số suất quà tặng 0đ và đồng bộ xuyên suốt giữa Web và App.',
      },
      {
        title: 'Giao diện chọn nhiều mẫu quà tặng tùy ý trực quan',
        description: 'Bổ sung màn hình chọn mẫu quà dạng lưới 2 cột có hình ảnh, ô tìm kiếm nhanh và bộ đếm số lượng — khi được tặng từ 2 món trở lên, bạn có thể tự do chọn các mẫu giống hoặc khác nhau tùy thích.',
      },
    ],
  },
  {
    version: '1.1.0',
    buildNumber: '6',
    otaVersion: '20261221.02',
    releaseDate: '21/12/2026',
    title: 'Lọc Chính Xác Biến Thể Chạy Sale Trên Trang Flash Sale',
    changes: [
      {
        title: 'Chỉ hiển thị đúng các biến thể được chọn chạy Flash Sale',
        description: 'Khi sản phẩm chỉ áp dụng khuyến mãi cho một số biến thể cụ thể, trang Flash Sale chỉ hiển thị đúng các biến thể đó kèm ảnh và giá ưu đãi riêng, ẩn toàn bộ biến thể không tham gia chương trình.',
      },
    ],
  },
  {
    version: '1.1.0',
    buildNumber: '6',
    otaVersion: '20261221.01',
    releaseDate: '21/12/2026',
    title: 'Ưu Đãi Mua 2 Tặng 1, Sale Theo Biến Thể & Nhãn Phân Loại Khuyến Mãi',
    changes: [
      {
        title: 'Chương trình Mua 2 Tặng 1 & Kết hợp giảm giá trực tiếp',
        description: 'Hỗ trợ đồng bộ ưu đãi Mua 2 Tặng 1 (cùng loại hoặc tặng sản phẩm tùy chọn) và cho phép kết hợp thêm giá giảm trực tiếp song song với quà tặng 0đ.',
      },
      {
        title: 'Áp dụng Flash Sale chính xác theo từng biến thể',
        description: 'Tự động nhận diện danh sách biến thể được chọn chạy chương trình (hoặc toàn bộ biến thể nếu không giới hạn) và áp đúng giá ưu đãi khi chọn màu sắc, họa tiết hoặc combo.',
      },
      {
        title: 'Gắn tag 2+1 / 1+1 / -% trực tiếp trên thẻ chọn biến thể',
        description: 'Hiển thị nhãn ưu đãi nổi bật ngay góc trên từng phân loại trong trang chi tiết sản phẩm, giúp nhận diện nhanh các mẫu đang giảm giá hoặc tặng quà.',
      },
    ],
  },
  {
    version: '1.1.0',
    buildNumber: '6',
    otaVersion: '20261215.02',
    releaseDate: '15/12/2026',
    title: 'Làm Mới Toàn Diện Trang Ưu Đãi, Điểm Danh Xu Gốm & Giới Thiệu Điểm Gốm',
    changes: [
      {
        title: 'Thẻ Điểm Gốm theo màu hạng hội viên & 4 phím tắt tiện ích',
        description: 'Gộp thẻ Điểm Gốm và Kho quà thành thẻ tổng quan đồng bộ đúng màu ánh men của 4 hạng hội viên, bổ sung minh họa hộp quà 3D đất sét lì cùng 4 phím tắt Đổi quà, Kho quà, Thẻ QR và Lịch sử điểm.',
      },
      {
        title: 'Điểm danh 7 ngày Xu Gốm, Deal Hot cuộn ngang & Trạm thông tin',
        description: 'Làm mới khối điểm danh 7 ngày với minh họa lịch 3D và biểu tượng Xu Gốm chính thức, bổ sung cụm DEAL HOT ưu tiên các ưu đãi được đổi nhiều và mục Trạm thông tin giải đáp nhanh.',
      },
      {
        title: 'Trang Đổi quà 2 cột & Trang Giới thiệu Điểm Gốm riêng biệt',
        description: 'Ra mắt màn hình Đổi quà có ô tìm kiếm, bộ lọc nhanh, lưới 2 cột trực quan và trang Giới thiệu Điểm Gốm kèm hướng dẫn tích/dùng điểm dạng slider trượt mượt.',
      },
      {
        title: 'Đồng bộ lại hạng hội viên theo mốc chi tiêu mới (3tr / 10tr / 25tr)',
        description: 'Chuẩn hóa công thức tính hạng hội viên hoàn toàn theo tổng chi tiêu thực tế mới trên cả App và Web, đồng thời khắc phục hiện tượng nháy số dư điểm khi mới mở trang Ưu đãi.',
      },
    ],
  },
  {
    version: '1.1.0',
    buildNumber: '6',
    otaVersion: '20261215.01',
    releaseDate: '15/12/2026',
    title: 'Splash Screen Zoom Bình Gốm, Icon Thông Báo & Tối Ưu Chuẩn Android 15+',
    changes: [
      {
        title: 'Hiệu ứng mở màn hình Splash Screen xuyên qua bình gốm',
        description: 'Khi khởi động ứng dụng, chiếc bình gốm từ logo chính sẽ phóng mượt xuyên qua màn hình để mở ra Trang chủ sống động phía sau, đồng bộ cả giao diện Sáng và Dark Mode OLED.',
      },
      {
        title: 'Icon bình gốm trên thanh trạng thái Android & Material You',
        description: 'Hiển thị biểu tượng bình gốm đơn sắc tinh gọn trên thanh trạng thái khi có thông báo mới, đồng thời hỗ trợ Biểu tượng theo chủ đề (Material You) trên Android 13 trở lên.',
      },
      {
        title: 'Tối ưu hiệu năng, dung lượng & chuẩn Android 15+ Edge-to-Edge',
        description: 'Kích hoạt nén tài nguyên release giúp giảm dung lượng gói cài đặt, hỗ trợ hiển thị tràn viền Edge-to-Edge và mở rộng liên kết trực tiếp tới trang Flash Sale.',
      },
    ],
  },
  {
    version: '1.0.2',
    buildNumber: '5',
    otaVersion: '20261214.01',
    releaseDate: '14/12/2026',
    title: 'Flash Sale Mùa Lễ Hội, Gốm-Membership Mới & Tùy Chọn Đóng Gói 120K',
    changes: [
      {
        title: 'Giao diện Flash Sale Mùa Lễ Hội Giáng Sinh & Tự động ưu đãi hằng ngày',
        description: 'Khoác áo mới Đỏ rượu vang & Vàng đồng cho trang Flash Sale, tự động hiển thị toàn bộ sản phẩm giảm giá hằng ngày khi chưa mở chiến dịch ngày lớn.',
      },
      {
        title: 'Cập nhật Gốm-Membership mới (3tr / 10tr / 25tr) & Chiết khấu 0.5%–5% theo danh mục',
        description: 'Áp dụng mốc thăng hạng mới cùng chiết khấu tự động theo 6 danh mục cha, ưu đãi 5% dịch vụ Hoa Nhà Gốm / Decor và chính sách miễn phí vận chuyển dành riêng cho Gốm Men & Gốm Độc Bản.',
      },
      {
        title: 'Tùy chọn Túi giấy & Hộp quà cao cấp theo mốc 120.000đ',
        description: 'Miễn phí gói hộp quà cao cấp + ruy băng & thiệp cho đơn từ 120.000đ (hoặc hội viên Gốm Men / Gốm Độc Bản), hỗ trợ tùy chọn thêm Túi giấy (+15K) hoặc Hộp quà (+20K) cho đơn sale nhỏ.',
      },
    ],
  },
  {
    version: '1.0.2',
    buildNumber: '5',
    otaVersion: '20261213.01',
    releaseDate: '13/12/2026',
    title: 'Đồng Bộ Tự Động Hủy Đơn Khi Hủy Thanh Toán Trên Cổng ApiPay',
    changes: [
      {
        title: 'Hủy đơn tức thì khi bấm Hủy thanh toán trên ApiPay',
        description: 'Ngay khi khách hàng bấm Hủy thanh toán trên cổng thanh toán ApiPay và quay lại ứng dụng (màn hình đặt hàng thành công hoặc chi tiết đơn hàng), hệ thống tự động đối chiếu trạng thái và hủy đơn ngay lập tức thay vì tiếp tục đếm ngược chờ.',
      },
    ],
  },
  {
    version: '1.0.2',
    buildNumber: '5',
    otaVersion: '20261212.01',
    releaseDate: '12/12/2026',
    title: 'Đồng Bộ Giá Flash Sale 12.12 Khi Mua Hàng & Tinh Chỉnh Giao Diện Đơn Hàng',
    changes: [
      {
        title: 'Hiển thị và áp dụng đúng giá Flash Sale 12.12 khi mua sản phẩm',
        description: 'Tự động đồng bộ giá Flash Sale 12.12 đang diễn ra trên trang chi tiết sản phẩm, modal chọn biến thể, nút Thêm vào giỏ hàng, Mua ngay và giỏ hàng thanh toán.',
      },
      {
        title: 'Tinh chỉnh biểu tượng trạng thái trống ở trang Đơn hàng',
        description: 'Thay thế cụm icon bị chồng đè ở màn hình chưa có đơn hàng bằng biểu tượng đơn sắc gọn gàng, hài hòa theo bảng màu men gốm.',
      },
    ],
  },
  {
    version: '1.0.2',
    buildNumber: '5',
    otaVersion: '20261211.01',
    releaseDate: '11/12/2026',
    title: 'Khắc Phục Lỗi Quyền Truy Cập Khi Tự Hủy Đơn Hàng',
    changes: [
      {
        title: 'Sửa triệt để lỗi hủy đơn hàng Đang xử lý',
        description: 'Chuyển toàn bộ thao tác hủy đơn và hoàn tồn kho lên máy chủ an toàn, khắc phục lỗi Missing or insufficient permissions và Việt hóa hoàn toàn thông báo hướng dẫn người dùng.',
      },
    ],
  },
  {
    version: '1.0.2',
    buildNumber: '5',
    otaVersion: '20261210.01',
    releaseDate: '10/12/2026',
    title: 'Tracking Đơn Hàng 17TRACK Thực, Nâng Cấp Passkey Bảo Mật & Sửa Lỗi Trải Nghiệm',
    changes: [
      {
        title: 'Theo dõi hành trình đơn hàng thực (17TRACK & Bản đồ trực tiếp)',
        description: 'Ra mắt trang Hành trình đơn hàng mới với timeline dọc chi tiết từng chặng bưu cục (Viettel Post, SPX, VNPost, GHN, GHTK), nút xem vị trí tài xế trực tiếp (Grab, Ahamove, Xanh SM), phóng to ảnh đóng gói/giao hàng và hiển thị chuẩn xác cho đơn mua tại cửa hàng (POS).',
      },
      {
        title: 'Nâng cấp Passkey (Face ID / Vân tay) & Đồng bộ Điểm Gốm',
        description: 'Nâng cấp đăng nhập sinh trắc học dùng phiên xác thực Firebase Custom Token thật giúp điểm danh 7 ngày và đổi ưu đãi mượt mà trên iOS; tối ưu đồng bộ Điểm Gốm và danh sách đơn hàng Đang diễn ra cho tài khoản đăng nhập SĐT / tài khoản đã gộp.',
      },
      {
        title: 'Tinh chỉnh giao diện Trang chủ, Sản phẩm, Đơn hàng & Chọn địa chỉ',
        description: 'Bỏ nút âm lượng video trang chủ (tap 1 lần tạm dừng, tap 2 lần chuyển slider ảnh), lọc sạch ảnh thumbnail trùng lặp, căn chuẩn khoảng đệm header Android, đồng bộ icon giỏ hàng và icon đặc ở bảng Truy cập nhanh, sửa địa chỉ chi nhánh 37 Nguyễn Duy, hiển thị đầy đủ ngày/tháng/năm đặt hàng và sửa lỗi chọn trùng địa chỉ.',
      },
    ],
  },
  {
    version: '1.0.2',
    buildNumber: '5',
    otaVersion: '20261209.02',
    releaseDate: '09/12/2026',
    title: 'Nâng Cấp Modal Chọn Biến Thể Ảnh Lớn 2 Hàng, Menu Truy Cập Nhanh & Tối Ưu Trang Sản Phẩm',
    changes: [
      {
        title: 'Modal chọn biến thể giao diện Ảnh lớn 2 hàng & Chế độ Danh sách',
        description: 'Thiết kế lại hoàn toàn bảng chọn phân loại sản phẩm với thẻ ảnh vuông lớn lướt ngang 2 hàng, hỗ trợ phóng to ảnh biến thể, chuyển nhanh sang chế độ Danh sách kèm bộ đếm số lượng trực tiếp và tối ưu chiều cao gọn gàng cho màn hình 9:16.',
      },
      {
        title: 'Header trang chi tiết sản phẩm mới & Menu Truy cập nhanh',
        description: 'Bổ sung nút Tìm kiếm và nút 3 chấm mở bảng Truy cập nhanh 8 chức năng (Trang chủ, Giỏ hàng, Tìm kiếm, Yêu thích, Đơn hàng, Mã QR, Phản hồi, Hỗ trợ); tự động gộp cụm nút header thành 1 khối Liquid Glass tinh gọn trên iOS.',
      },
      {
        title: 'Tối ưu thanh mua hàng dưới đáy trang sản phẩm',
        description: 'Đưa nút Yêu thích xuống cạnh nút Thêm vào giỏ và Mua ngay, tinh giản biểu tượng để bố cục cân đối, dễ thao tác bằng một tay.',
      },
    ],
  },
  {
    version: '1.0.2',
    buildNumber: '5',
    otaVersion: '20261209.01',
    releaseDate: '09/12/2026',
    title: 'Tối Ưu Tốc Độ Đặt Hàng, Chống Nhảy Số Lượng Giỏ Hàng, Nút Hủy Đơn & Làm Mới Đăng Nhập',
    changes: [
      {
        title: 'Chống nhảy số lượng giỏ hàng & Tăng tốc đặt hàng gấp 5 lần',
        description: 'Khắc phục triệt để lỗi số lượng sản phẩm tự thay đổi khi đồng bộ giỏ hàng trên Android, tối ưu tốc độ tạo đơn nhiều sản phẩm và hiển thị rõ trạng thái Đang tạo đơn hàng.',
      },
      {
        title: 'Thêm nút Hủy đơn cho đơn Đang xử lý',
        description: 'Cho phép khách hàng tự hủy đơn hàng đang ở trạng thái Đang xử lý (chưa giao hàng) ngay trong Chi tiết đơn hàng và tự động hoàn tồn kho an toàn.',
      },
      {
        title: 'Làm mới giao diện Đăng nhập, Đăng ký & Cấp quyền',
        description: 'Đồng bộ toàn bộ ô nhập liệu với nhãn nổi kèm biểu tượng, kiểm tra số điện thoại Việt Nam 10 chữ số, tinh gọn màn hình Đăng ký, sửa lỗi xem Điều khoản bị quay lại màn Đăng nhập và làm rõ nút Bật thông báo / Bật vị trí.',
      },
    ],
  },
  {
    version: '1.0.2',
    buildNumber: '5',
    otaVersion: '20261207.01',
    releaseDate: '07/12/2026',
    title: 'Cổng Thanh Toán ApiPay, Giao Diện Chi Tiết Đơn Hàng Mới, Sale 12.12 & Tối Ưu Android',
    changes: [
      {
        title: 'Thanh toán chuyển khoản tự động qua Cổng ApiPay',
        description: 'Tích hợp Cổng thanh toán ApiPay (VietQR tự động) với xác nhận đơn hàng theo thời gian thực, hỗ trợ thanh toán lại ngay trong Chi tiết đơn hàng và tự động hủy hoàn tồn kho nếu đơn quá hạn.',
      },
      {
        title: 'Thiết kế mới trang Chi tiết đơn hàng & Nâng cấp mục Đơn hàng',
        description: 'Làm mới hoàn toàn bố cục Chi tiết đơn hàng theo chuẩn men gốm sắc nét, hiển thị đầy đủ mã đơn hàng và địa chỉ giao hàng với biểu tượng xe giao hàng mới, bổ sung huy hiệu Chờ thanh toán và đổi tên mục Đơn hàng kèm biểu tượng mới tại Tài khoản.',
      },
      {
        title: 'Ra mắt lối tắt Sale 12.12, đồng bộ nút Android & Sửa lỗi trải nghiệm',
        description: 'Thêm huy hiệu Sale 12.12 nổi bật ngay hàng danh mục sản phẩm, đồng bộ giao diện toàn bộ nút tròn trên Android, sửa lỗi bàn phím Android che nút Đặt hàng ngay, nút Theo dõi đơn mở thẳng chi tiết đơn vừa đặt và bổ sung cơ chế tự động ghi nhận lỗi ứng dụng.',
      },
    ],
  },
  {
    version: '1.0.2',
    buildNumber: '5',
    otaVersion: '20261205.02',
    releaseDate: '05/12/2026',
    title: 'Đánh Giá Sản Phẩm Kèm Ảnh, Tinh Chỉnh Flash Sale, Voucher & Lịch Sử Điểm',
    changes: [
      {
        title: 'Đánh giá sản phẩm theo tài khoản kèm ảnh thực tế',
        description: 'Ra mắt tính năng Đánh giá & nhận xét ngay trên trang chi tiết sản phẩm với 3 tiêu chí trải nghiệm (Chất liệu & Hoàn thiện, Đóng gói & Giao hàng, Xứng đáng với giá tiền), hỗ trợ tải tối đa 3 ảnh thật và tự động gắn nhãn Đã mua hàng.',
      },
      {
        title: 'Hoàn thiện Flash Sale & Phối bộ sản phẩm',
        description: 'Sửa lỗi rớt 1 cột Flash Sale trên màn hình tỷ lệ dài, làm mới thanh phân loại gốm trầm liền khối với Header, và sửa lỗi Phối cùng bộ gốm thêm đủ tất cả sản phẩm đã chọn vào giỏ hàng.',
      },
      {
        title: 'Làm mới Voucher & Lịch sử Điểm Gốm rõ ràng',
        description: 'Chuyển khối Mã giảm giá khả dụng sang dạng dọc dễ bấm (mở thẳng Kho quà), làm mới icon Voucher nổi bật trên Dark Mode, cập nhật đúng trạng thái Đã đổi quà và hiển thị rõ nguồn gốc mọi giao dịch trong Lịch sử Điểm.',
      },
    ],
  },
  {
    version: '1.0.2',
    buildNumber: '5',
    otaVersion: '20261204.01',
    releaseDate: '04/12/2026',
    title: 'Bộ Icon Danh Mục Gốm Thủ Công, Góp Ý & Thông Báo Tặng Điểm',
    changes: [
      {
        title: 'Bộ icon danh mục gốm thủ công & Bộ lọc đồng bộ',
        description: 'Làm mới toàn bộ 6 biểu tượng danh mục sản phẩm kiểu đặc vẽ tay đồng bộ với biểu tượng Điểm Gốm, đồng thời thay thế các biểu tượng trong bộ lọc sản phẩm sắc nét hơn trên cả nền Sáng và Tối.',
      },
      {
        title: 'Ra mắt mục Góp ý & Báo lỗi',
        description: 'Bổ sung trang Góp ý & Báo lỗi trong mục Tài khoản và Cài đặt, cho phép chọn chủ đề phản hồi và tùy chọn đính kèm thông tin thiết bị để Tiệm Nhà Gốm hỗ trợ nhanh hơn.',
      },
      {
        title: 'Thông báo tặng Điểm Gốm ngoài màn hình & Sửa lỗi Android',
        description: 'Nhận thông báo đẩy trực tiếp ngoài ứng dụng khi bạn bè gửi tặng Điểm Gốm (chạm mở thẳng thiệp nhận quà), sửa lỗi chặn liên kết tài khoản Google trên Android, cập nhật biểu tượng rung xúc giác và đồng bộ mã build OTA.',
      },
    ],
  },
  {
    version: '1.0.2',
    buildNumber: '5',
    otaVersion: '20261203.05',
    releaseDate: '03/12/2026',
    title: 'Điểm Danh 7 Ngày, Đổi Quà Điểm Gốm & Nâng Cấp Máy Chủ',
    changes: [
      {
        title: 'Điểm danh 7 ngày & Đổi Điểm Gốm nhận quà',
        description: 'Ra mắt chuỗi điểm danh hằng ngày nhận Điểm Gốm trực tiếp vào tài khoản (thưởng lớn mốc ngày 7), thu thập mã ưu đãi miễn phí và đổi quà gốm lưu thẳng vào Kho quà.',
      },
      {
        title: 'Nâng cấp máy chủ & Tăng tốc độ phản hồi',
        description: 'Nâng cấp hạ tầng máy chủ và bổ sung màn hình bảo trì hệ thống riêng cho ứng dụng, giúp điểm danh, đổi quà, nhận thông báo và tải trang sản phẩm nhanh, mượt và ổn định hơn.',
      },
      {
        title: 'Tinh chỉnh Header Trang chủ & Chi tiết thông báo',
        description: 'Làm mới thanh điều hướng Trang chủ trong suốt với 2 nút kính lỏng Tìm kiếm & Giỏ hàng đồng bộ, tăng kích thước logo và hiển thị đầy đủ nội dung thông báo chi tiết.',
      },
    ],
  },
  {
    version: '1.0.2',
    buildNumber: '5',
    otaVersion: '20261203.02',
    releaseDate: '03/12/2026',
    title: 'Hoàn Thiện Đặt Hàng, Nhập Địa Chỉ, Đa Ngôn Ngữ & Màn Hình Cập Nhật Mới',
    changes: [
      {
        title: 'Tối ưu luồng thêm & chỉnh sửa địa chỉ khi đặt hàng',
        description: 'Bấm Thêm địa chỉ mới hoặc Chỉnh sửa mở thẳng form nhập liệu và tự động chọn lại địa chỉ sau khi lưu; sửa lỗi bàn phím Android che mất ô nhập số nhà, tên đường.',
      },
      {
        title: 'Hoàn thiện 100% đa ngôn ngữ & chuẩn hóa từ ngữ',
        description: 'Sửa toàn bộ khóa ngôn ngữ còn thiếu trên Trang chủ, Cài đặt và các trang chi tiết (Tiếng Việt, English, 中文), đồng bộ cách gọi Sản phẩm xuyên suốt giỏ hàng và đơn hàng.',
      },
      {
        title: 'Màn hình thông báo cập nhật toàn màn hình & Thông tin pháp lý',
        description: 'Làm mới màn hình yêu cầu cập nhật toàn màn hình trực quan, bổ sung thông tin Hộ Kinh Doanh Tiệm Nhà Gốm cuối trang Thành viên và thu gọn lịch sử phiên bản ở trang Có gì mới.',
      },
    ],
  },
  {
    version: '1.0.2',
    buildNumber: '5',
    otaVersion: '20261201.01',
    releaseDate: '01/12/2026',
    title: 'Nâng Cấp Giao Diện Men Gốm, Header Native & Thẻ Đặc Quyền Mới',
    changes: [
      {
        title: 'Header Native iOS 26 & Menu Xếp Tầng Material 3 trên Android',
        description: 'Đồng bộ thanh điều hướng Liquid Glass tách nút chuẩn iOS 26, banner toàn màn hình trang chủ và menu chọn danh mục xếp tầng mượt mà trên Android.',
      },
      {
        title: 'Thiết kế mới trang Quyền lợi thành viên dạng Thẻ Card',
        description: 'Trải nghiệm vuốt thẻ hạng thành viên men gốm trực quan kèm thanh tiến độ chi tiêu và danh sách thẻ đặc quyền mở sẵn dễ theo dõi.',
      },
      {
        title: 'Tuân thủ chuẩn quyền riêng tư Google Play (Android Photo Picker)',
        description: 'Gỡ bỏ quyền truy cập rộng vào thư viện ảnh/video (READ_MEDIA_IMAGES, READ_MEDIA_VIDEO) — chọn ảnh đại diện qua Android Photo Picker và lưu mã QR thanh toán qua MediaStore an toàn hơn.',
      },
    ],
  },
  {
    version: '1.0.1',
    buildNumber: '3',
    otaVersion: '20261127.01',
    releaseDate: '27/11/2026',
    title: 'Flash Sale 12.12, Hoa Nhà Gốm, Giao Diện Tài Khoản & Cài Đặt Mới',
    changes: [
      {
        title: 'Siêu Sale 12.12 & Đếm ngược toàn màn hình',
        description: 'Ra mắt trang Flash Sale 12.12 đồng bộ bản web với thanh danh mục dính khi cuộn và cụm ưu đãi nổi bật ngay đầu Trang chủ.',
      },
      {
        title: 'Hoa Nhà Gốm, Decor Tiệc & Về Tiệm Nhà Gốm',
        description: 'Bổ sung màn hình riêng cho Hoa Nhà Gốm, đồng bộ Album Decor sự kiện và trang Về Tiệm Nhà Gốm với 6 dấu mốc hành trình.',
      },
      {
        title: 'Giao diện Tài khoản, Thẻ Thành Viên & Cài đặt mới',
        description: 'Thẻ thành viên gộp 2 tầng hiệu ứng ánh men gốm lụa, mã QR & Barcode quét trực tiếp tại quầy, chỉnh sửa từng mục nhanh qua Bottom Sheet.',
      },
      {
        title: 'Chi nhánh ký gửi & Khoảng cách GPS thực tế',
        description: 'Thêm chi nhánh ký gửi Joy Cooking Class & Homestore (74/10A Hai Bà Trưng) và hiển thị khoảng cách thực tế từ vị trí của bạn.',
      },
      {
        title: 'Sắp xếp địa chỉ A–Z & Tách trang Cài đặt riêng',
        description: 'Phân nhóm Phường/Xã theo thứ tự bảng chữ cái, tách riêng trang Giao diện, Ngôn ngữ, Cỡ chữ, Bộ nhớ thực tế và mở thẳng quyền hệ thống.',
      },
    ],
  },
  {
    version: '1.0.1',
    buildNumber: '3',
    otaVersion: '20261106.01',
    releaseDate: '06/11/2026',
    title: 'Đổi Quà Điểm Gốm, Bộ Lọc Khoảng Giá & Trung Tâm Thông Báo Realtime',
    badge: 'Mới nhất',
    changes: [
      {
        title: 'Đổi Quà Điểm Gốm độc quyền & Nhận quà tức thì',
        description: 'Bổ sung danh mục quà tặng tinh hoa gốm sứ đổi bằng Điểm Gốm tích lũy, quy trình xác nhận đổi quà và quản lý quà đã đổi nhanh chóng.',
      },
      {
        title: 'Bộ lọc khoảng giá & Nâng cấp tìm kiếm sản phẩm',
        description: 'Tích hợp thanh trượt chọn khoảng giá trực quan, bộ lọc danh mục gốm chi tiết và sắp xếp sản phẩm linh hoạt.',
      },
      {
        title: 'Hệ thống thông báo Realtime & Biểu ngữ In-App',
        description: 'Cập nhật tức thì trạng thái đơn hàng, ưu đãi mới với biểu ngữ nổi trong app và huy hiệu badge thông báo tự động cập nhật.',
      },
      {
        title: 'Cập nhật hồ sơ cá nhân & Đổi ảnh đại diện',
        description: 'Hỗ trợ chụp ảnh trực tiếp từ camera hoặc chọn từ thư viện để tải lên ảnh đại diện cá nhân, hoàn thiện chỉnh sửa thông tin.',
      },
      {
        title: 'Hiệu ứng nền mờ mềm mại & Nút quay lại Liquid Glass',
        description: 'Hoàn thiện trải nghiệm thị giác cao cấp với nút quay lại phủ kính Liquid Glass và lớp phủ mờ chân trang thanh thoát.',
      },
    ],
  },
  {
    version: '1.0.1',
    buildNumber: '3',
    otaVersion: '20261025.01',
    releaseDate: '25/10/2026',
    title: 'Liquid Glass Toàn Diện, Gói Quà Miễn Phí & Nâng Cấp Trải Nghiệm Mua Sắm',
        changes: [
      {
        title: 'Hiển thị tràn viền & Thanh đáy nổi Liquid Glass toàn ứng dụng',
        description: 'Đồng bộ giao diện tràn viền 100% và bọc hiệu ứng kính khúc xạ LiquidGlass dạng viên thuốc nổi dưới đáy cho toàn bộ các trang (Giỏ hàng, Chi tiết sản phẩm, Thanh toán, Chi tiết đơn hàng...).',
      },
      {
        title: 'Gói quà miễn phí & Viết thiệp tay nghệ nhân',
        description: 'Bổ sung tuỳ chọn gói quà mộc mạc miễn phí kèm ô nhập lời chúc viết tay tại bước Thanh toán.',
      },
      {
        title: 'Phối cùng bộ gốm đồng điệu & Thiệp chia sẻ tác phẩm',
        description: 'Gợi ý phối trọn bộ gốm cùng danh mục ngay trên trang Chi tiết sản phẩm và tạo thiệp ảnh nghệ thuật để lưu hoặc chia sẻ nhanh.',
      },
      {
        title: 'Đánh giá kèm hình ảnh thực tế (+20 Điểm Gốm) & Đặt lại đơn nhanh',
        description: 'Hỗ trợ đính kèm ảnh chụp sản phẩm khi đánh giá đơn hàng nhận thưởng Điểm Gốm và nút đặt lại toàn bộ giỏ hàng chỉ với 1 chạm.',
      },
      {
        title: 'Tác phẩm vừa ngắm & Phản hồi xúc giác Haptics',
        description: 'Lưu danh sách các món gốm vừa xem trong Giỏ hàng và tích hợp rung phản hồi xúc giác tinh tế trên mọi thao tác.',
      },
    ],
  },
  {
    version: '1.0.1',
    buildNumber: '2',
    otaVersion: '20261022.01',
    releaseDate: '22/10/2026',
    title: 'Phát hành bản dựng APK Android & Hệ thống OTA Update',
    changes: [
      {
        title: 'Tối ưu bản cài đặt Android APK độc lập',
        description: 'Tương thích trọn vẹn icon Material Symbols, cấu hình buildType APK trong EAS Build và ẩn nhãn chữ Bottom Bar tối giản.',
      },
      {
        title: 'Đồng bộ hệ thống OTA Update toàn diện',
        description: 'Tự động kiểm tra bản cập nhật tức thì qua đám mây EAS Update (kênh preview & production) khi mở ứng dụng.',
      },
      {
        title: 'Nâng cấp và đồng bộ trọn bộ module Expo SDK',
        description: 'Đồng bộ phiên bản Expo SDK 57, giải quyết triệt để cảnh báo tương thích và vượt qua 100% bài kiểm tra Expo Doctor.',
      },
    ],
  },
  {
    version: '1.0.1',
    buildNumber: '2',
    otaVersion: '20261018.01',
    releaseDate: '18/10/2026',
    title: 'Kiểm soát tồn kho phân loại & Cải tiến cập nhật OTA',
    changes: [
      {
        title: 'Kiểm soát tồn kho biến thể chính xác',
        description: 'Tự động báo hết hàng và vô hiệu hóa nút thêm vào giỏ hàng ngay khi phân loại biến thể có số lượng tồn kho về 0.',
      },
      {
        title: 'Đồng bộ cơ chế kiểm tra cập nhật OTA',
        description: 'Hiển thị chi tiết phiên bản OTA, kênh cập nhật (channel) và tình trạng nạp bản cập nhật Over-The-Air.',
      },
      {
        title: 'Hỗ trợ hiển thị phân loại Combo',
        description: 'Bổ sung danh sách chọn phân loại Combo quà tặng trong bảng chọn mua nhanh của sản phẩm.',
      },
    ],
  },
  {
    version: '1.0.1',
    buildNumber: '2',
    otaVersion: '20261016.01',
    releaseDate: '16/10/2026',
    title: 'Icon ứng dụng Light/Dark & Hoàn thiện giao diện',
    changes: [
      {
        title: 'Hệ thống Liquid Glass & Native Bottom Tabs iOS 26',
        description: 'Tích hợp mặt kính khúc xạ Apple, hiệu ứng lún đàn hồi, hòa quyện viền kính lỏng và thanh điều hướng nổi Native Tabs tự co nhỏ khi cuộn.',
      },
      {
        title: 'Icon ứng dụng theo chủ đề (iOS)',
        description: 'Tự động đổi icon Light Mode (nền sáng) và Dark Mode (nền tối) chuẩn phong cách gốm thủ công.',
      },
      {
        title: 'Logo chính thức Tiệm Nhà Gốm',
        description: 'Hiển thị logo nhận diện thương hiệu chính thức ở chân trang chủ thay thế chữ thuần túy.',
      },
      {
        title: 'Tối ưu modal chọn Tỉnh / Thành phố',
        description: 'Khắc phục hoàn toàn hiện tượng hở đáy, danh sách lấp đầy tự nhiên và cuộn mượt mà.',
      },
      {
        title: 'Tự động dừng video banner',
        description: 'Tự động tạm dừng phát video khi chuyển tab hoặc chuyển trang, tiết kiệm pin và tài nguyên thiết bị.',
      },
    ],
  },
  {
    version: '1.0.0',
    buildNumber: '1',
    otaVersion: '20261015.02',
    releaseDate: '15/10/2026',
    title: 'Đăng ký & Đăng nhập OTP chuẩn Web',
    changes: [
      {
        title: 'Đăng ký tối giản chuẩn Web',
        description: 'Đăng ký nhanh chóng chỉ với Email và Mật khẩu (tối thiểu 6 ký tự), tự động đồng bộ tên hiển thị.',
      },
      {
        title: 'Đăng nhập OTP 6 ô độc lập',
        description: 'Hỗ trợ đăng nhập số điện thoại với 6 ô số riêng biệt, bàn phím số tự động mở mượt mà và tự điền mã SMS.',
      },
      {
        title: 'Đồng bộ User ID & Đơn hàng',
        description: 'Tự động tra cứu và liên kết tài khoản cùng lịch sử đơn hàng cũ theo số điện thoại giống 100% bản Web.',
      },
    ],
  },
  {
    version: '1.0.0',
    buildNumber: '1',
    otaVersion: '20261015.01',
    releaseDate: '15/10/2026',
    title: 'Bản sửa lỗi & Nâng cấp hệ thống OTA',
    changes: [
      {
        title: 'Tối ưu form Đăng nhập',
        description: 'Tự động viết hoa chữ cái đầu cho các trường tài khoản, hiển thị email mẫu email@gmail.com trực quan.',
      },
      {
        title: 'Liên kết tài khoản Google thật',
        description: 'Cho phép liên kết và đồng bộ trực tiếp với tài khoản Google thực tế trong phần Cài đặt tài khoản.',
      },
      {
        title: 'Định dạng OTA đa phiên bản',
        description: 'Bổ sung mã định danh phụ (.01, .02) cho phép phát hành nhiều bản vá lỗi chuẩn xác trong cùng một ngày.',
      },
      {
        title: 'Lịch sử cập nhật chi tiết',
        description: 'Hiển thị đầy đủ nhật ký các phiên bản đã phát hành trước đó, giúp theo dõi cải tiến dễ dàng.',
      },
    ],
  },
  {
    version: '1.0.0',
    buildNumber: '1',
    otaVersion: '20261014',
    releaseDate: '14/10/2026',
    title: 'Thanh toán VietQR & Trải nghiệm giao diện',
    changes: [
      {
        title: 'Thanh toán VietQR chuẩn xác',
        description: 'Tự động tạo mã VietQR kèm số tiền và mã đơn hàng định danh Hộ Kinh Doanh Tiệm Nhà Gốm.',
      },
      {
        title: 'Lưu ảnh QR & Mở App Ngân hàng',
        description: 'Hỗ trợ lưu mã QR vào thư viện ảnh hoặc chuyển hướng nhanh sang ứng dụng ngân hàng để quét mã trong 3 giây.',
      },
      {
        title: 'Chia sẻ sản phẩm',
        description: 'Chia sẻ nhanh liên kết sản phẩm gốm mộc kèm thông tin qua Zalo, Facebook và các ứng dụng nhắn tin.',
      },
      {
        title: 'Splash Screen mượt mà',
        description: 'Tối ưu hiệu ứng khởi động ứng dụng với chuyển động zoom êm ái đúng chuẩn nhận diện thương hiệu.',
      },
    ],
  },
  {
    version: '1.0.0',
    buildNumber: '1',
    otaVersion: 'Bản gốc',
    releaseDate: '10/10/2026',
    title: 'Phát hành chính thức Ứng dụng Tiệm Nhà Gốm',
    changes: [
      {
        title: 'Bộ sưu tập gốm thủ công',
        description: 'Trải nghiệm mua sắm các tác phẩm gốm mộc, bình hoa men mờ, bộ chén đĩa thủ công tinh xảo.',
      },
      {
        title: 'Giỏ hàng & Theo dõi đơn hàng',
        description: 'Quản lý giỏ hàng thuận tiện, nhập mã ưu đãi và theo dõi trạng thái giao hàng tức thì.',
      },
      {
        title: 'Giao diện Sáng & Tối OLED',
        description: 'Hỗ trợ chế độ Sáng (Men Gốm Ấm) và Tối (OLED Trầm) đồng nhất theo ngôn ngữ thiết kế thương hiệu.',
      },
      {
        title: 'Đa ngôn ngữ & Thông báo',
        description: 'Hỗ trợ song ngữ Tiếng Việt - English và nhận thông báo cập nhật ưu đãi độc quyền.',
      },
    ],
  },
];
