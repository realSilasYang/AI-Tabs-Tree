<div align="center">
  <img src="./images/logo.svg" width="112" height="112" alt="Logo AI Tabs Tree">

  <p><a href="../README.md">简体中文</a> · <a href="./README.zh-HK.md">繁體中文（香港）</a> · <a href="./README.zh-TW.md">繁體中文（台灣）</a> · <a href="./README.en.md">English</a> · <a href="./README.ja.md">日本語</a> · <strong>Tiếng Việt</strong> · <a href="./README.ko.md">한국어</a> · <a href="./README.es.md">Español</a> · <a href="./README.fr.md">Français</a> · <a href="./README.pt.md">Português</a> · <a href="./README.ru.md">Русский</a> · <a href="./README.de.md">Deutsch</a> · <a href="./README.it.md">Italiano</a></p>

  <h1>AI Tabs Tree</h1>

  <p><strong>Biến thanh thẻ dọc của Zen Browser thành cây thẻ thu gọn mạch lạc với tự động phân cấp, bảng điều hướng cạnh bên, sắp xếp AI và bản địa hóa bản ngữ cho 42 ngôn ngữ</strong></p>

  <p>
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/commits/main"><img src="https://img.shields.io/badge/version-1.2.0-faad14?style=flat-square" alt="Phiên bản"></a>
    <a href="../LICENSE"><img src="https://img.shields.io/github/license/realSilasYang/AI-Tabs-Tree?style=flat-square" alt="Giấy phép"></a>
    <a href="https://zen-browser.app/"><img src="https://img.shields.io/badge/Zen%20Browser-Vertical%20Tabs-1f1d23?style=flat-square" alt="Zen Browser"></a>
    <a href="https://github.com/CosmoCreeper/Sine"><img src="https://img.shields.io/badge/Sine%20Mod-Hot--Unload%20Ready-3b82f6?style=flat-square" alt="Sine Mod"></a>
    <a href="#hướng-dẫn-sử-dụng"><img src="https://img.shields.io/badge/i18n-42%20Languages-10b981?style=flat-square" alt="42 ngôn ngữ"></a>
  </p>

  <p>
    <a href="#giao-diện--video-demo">Giao diện &amp; Demo</a> ·
    <a href="#hướng-dẫn-sử-dụng">Hướng dẫn</a> ·
    <a href="#dành-cho-nhà-phát-triển">Nhà phát triển</a> ·
    <a href="#ủng-hộ-dự-án">Ủng hộ</a> ·
    <a href="https://github.com/realSilasYang/AI-Tabs-Tree/issues/new">Báo lỗi</a>
  </p>
</div>

AI Tabs Tree nâng cấp thanh bên dọc của Zen Browser thành cây thẻ phân cấp gọn nhẹ. Liên kết mở từ trang hiện tại hoặc khung xem nhanh Glance tự động lùi vào dưới thẻ nguồn kèm đường dẫn bo góc, vạch chỉ báo nhánh và huy hiệu đếm số lượng; đưa chuột sát mép ngoài thanh bên để mở bảng điều hướng và xem trước toàn bộ nhánh con mà không cần bung thẻ đang thu gọn. AI tích hợp gom nhóm theo chủ đề thành các nhánh ảo có màu riêng, tự đổi tên khi hơn 30% thẻ thay đổi và ưu tiên nhánh mới mở hoặc truy cập nhiều nhất lên đầu.

# Giao diện & Video Demo

[![Bảng điều hướng và xem trước nhánh con của AI Tabs Tree](../.demo/output/preview.en.png)](../.demo/output/preview.en.png)

### 🎬 Video Trình Diễn Đầy Đủ (4K 60fps · Âm Thanh Thao Tác Chân Thực)

<!-- tabs-tree-demo-video:start -->

https://github.com/user-attachments/assets/8065d12c-9c80-4d3a-b295-b46141b08871

<!-- tabs-tree-demo-video:end -->

# Ủng hộ dự án

Nếu AI Tabs Tree giúp bạn tiết kiệm thời gian tra cứu và quản lý hàng chục thẻ web mỗi ngày, bạn có thể ủng hộ tác giả qua mã QR bên dưới:

<p align="center">
  <img src="./donate/wechat-pay.png" width="220" alt="Mã QR ủng hộ qua WeChat Pay">
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="./donate/alipay.png" width="220" alt="Mã QR ủng hộ qua Alipay">
</p>

# Hướng dẫn sử dụng

## 1. Cài đặt nhanh qua Sine

1. Cài đặt [Sine](https://github.com/CosmoCreeper/Sine) cho Zen Browser.
2. Mở **Cài đặt → Sine Mods**: tìm **AI Tabs Tree** trên Sine Store, hoặc bật `sine.allow-unsafe-js` rồi dán `realSilasYang/AI-Tabs-Tree` để cài đặt (gói tải về đã lọc gọn dưới `1 MB`).
3. Có hiệu lực ngay không cần khởi động lại; nhấp tiêu đề trên đầu bảng điều hướng để mở trang cài đặt độc lập.

## 2. Phím tắt mặc định

| Phím tắt | Phạm vi | Thao tác |
| --- | --- | --- |
| `Alt+Shift+→` | Thẻ hiện tại | Đưa vào làm thẻ con của thẻ cùng cấp phía trên |
| `Alt+Shift+←` | Thẻ hiện tại | Nâng nhánh hiện tại lên một cấp |
| `Alt+Shift+↑` | Thẻ con | Chuyển tiêu điểm lên nhánh cha trực tiếp |
| `Alt+Shift+↓` | Nhánh | Thu gọn hoặc mở rộng nhánh |
| `Alt+↑` / `Alt+↓` | Toàn cửa sổ | Quay lại / tiến tới theo lịch sử thẻ đã xem (nhấp chuột phải nút để mở danh sách) |
| `Alt+A` | Toàn cửa sổ | Bật hoặc tắt bảng điều hướng cây thẻ |

## 3. Tính năng nổi bật

- **Tự động phân cấp & kéo thả an toàn**: Tự lồng thẻ mở từ liên kết (mặc định tối đa 4 cấp, tùy chỉnh không giới hạn hoặc `2 / 4 / 6 / 8` cấp). Thả vào giữa dòng (`25%–75%`) để lồng vào nhánh, rê ngang tại khe giữa hai nhánh (`14px` mỗi cấp) để chọn độ sâu; thao tác kéo nhánh cha vào thẻ con của chính nó sẽ bị chặn kèm thông báo nhỏ ở góc dưới bên phải trang web.
- **Bảng điều hướng mép bên & sắp xếp thẻ**: Rê chuột ra mép ngoài để duyệt toàn bộ nhánh, xem trước một dòng không xuống hàng, ghim cố định bảng, xem và sắp xếp thẻ theo thời gian tạo, lần xem gần nhất hoặc lượt truy cập (giữ nguyên cấu trúc cây hoặc trải phẳng).
- **Nhánh ảo & sắp xếp thông minh bằng AI**: Mở từ 2 thẻ thường trở lên từ cùng thẻ Essentials/ghim sẽ tự tạo nhánh ảo kèm thẻ tổng quan dạng cây. **✨ AI Sắp xếp** gom nhóm theo ngữ nghĩa, ưu tiên thẻ mới nhất & xem nhiều nhất (hỗ trợ trộn lẫn hoặc ghim nhóm lên đầu) và tự đổi tên khi nội dung nhánh đổi quá **30%**.
- **Khôi phục đa thế hệ & gỡ cài đặt sạch**: Lưu chuỗi tổ tiên trong `SessionStore` để `Ctrl+Shift+T` gắn lại đúng nhánh cha hoặc tổ tiên gần nhất còn mở; hỗ trợ nhớ vị trí cuộn và gỡ bỏ hoàn toàn không để lại dữ liệu rác.

# Dành cho nhà phát triển

Điểm vào duy nhất `JS/Tabs_Tree.uc.js` nạp theo nhu cầu 12 mô-đun trong `JS/tabs_tree/` qua `Services.scriptloader` và gắn stylesheet `AUTHOR_SHEET` động để hỗ trợ gỡ nóng không cần khởi động lại. Xem chi tiết tại [`README.en.md`](./README.en.md) và [`AGENTS.md`](../AGENTS.md). Giấy phép: [MIT License](../LICENSE).

# Lịch sử Star

<div align="center">
  <a href="https://www.star-history.com/#realSilasYang/AI-Tabs-Tree&amp;Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date&amp;theme=dark">
      <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date">
      <img src="https://api.star-history.com/svg?repos=realSilasYang/AI-Tabs-Tree&amp;type=Date" alt="AI Tabs Tree Star History">
    </picture>
  </a>
</div>
