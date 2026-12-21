# DESIGN.md — Hợp đồng thiết kế giao diện EI Automation Suite

Tài liệu quy định bộ quy chuẩn thị giác, token màu sắc, kiểu chữ, chuyển động và trạng thái tương tác dùng chung cho cả bản xem trước React (`src/`) lẫn bản HTML/CSS/JS độc lập (`EI_Automation_Suite/03_UI_Frontend/`). Tham khảo phương pháp chuẩn hóa Design Contract (`DESIGN.md` + semantic tokens + motion/accessibility QA) từ hệ sinh thái `frankxai/awesome-design-agent-skills`.

## 1. Bảng màu & Semantic Tokens (tỉ lệ 60-30-10)
- **60% Nền trung tính (`--ei-canvas`)**: `#f8fafc` (slate-50) — vùng làm việc thoáng, giảm mỏi mắt khi thao tác bản vẽ/bảng lâu.
- **30% Bề mặt cấu trúc**:
  - `--ei-surface`: `#ffffff` (card phẳng, bảng dữ liệu, header)
  - `--ei-surface-subtle`: `#f1f5f9` (header bảng, nền ô lọc)
  - `--ei-sidebar`: `#0f172a` (thanh điều hướng tối tạo neo thị giác rõ)
  - `--ei-border`: `#e2e8f0` (đường viền mảnh 1px, không lồng card trong card)
  - `--ei-border-strong`: `#cbd5e1` (viền input, nút phụ)
- **10% Điểm nhấn hành động**:
  - `--ei-accent`: `#1d4ed8` (blue-700, CTA chính & trạng thái module đang mở)
  - `--ei-accent-hover`: `#1e40af` (blue-800)
- **Màu ngữ nghĩa (luôn đi kèm nhãn chữ, không dùng màu đơn lẻ)**:
  - Sẵn sàng / Khớp: `#047857` (emerald-700)
  - Chờ dữ liệu / Cần cập nhật: `#b45309` (amber-700)
  - Lỗi / Xóa: `#b91c1c` (red-700)

## 2. Kiểu chữ (2 + 0 font stack)
- **Display & UI**: `Plus Jakarta Sans`, sans-serif (trọng số 400, 500, 600, 700).
- **Dữ liệu kỹ thuật, đường dẫn, bảng số**: `IBM Plex Mono`, `font-variant-numeric: tabular-nums`.
- **Phân cấp**:
  - Tiêu đề trang: `24px–30px`, tracking `-0.02em`, `text-wrap: balance`.
  - Tiêu đề khu vực: `14px–18px`, semibold.
  - Nội dung / bảng: `13px–14px`, line-height `1.5`.
  - Nhãn phụ / metadata: `11px–12px`, phân cách bằng dấu `·` (không bọc pill/badge rườm rà).

## 3. Bố cục & Thanh điều hướng thu gọn
- **Độ sâu đơn tầng**: chỉ dùng đường viền `1px` hoặc nền tương phản nhẹ; tránh đổ bóng dày hay lồng khung nhiều lớp.
- **Sidebar thu gọn thông minh (desktop `>= 1024px`)**:
  - Mặc định thu gọn `64px`, chỉ hiện icon căn giữa kèm `title` tooltip.
  - Khi di chuột vào (`:hover`) hoặc focus bàn phím (`:focus-within`), mở rộng mượt sang `256px` hiển thị đầy đủ nhãn và tài khoản.
  - Trên mobile (`< 1024px`): ngăn trượt giữ nguyên chiều rộng `256px` đầy đủ nhãn.
- **Thanh tiêu đề trên cùng**: cố định (`sticky`), nền mờ nhẹ (`backdrop-blur-sm`), chỉ chứa breadcrumb bên trái và 1 hành động chính bên phải.

## 4. Chuyển động & Khả năng tiếp cận (Motion & A11y QA)
- **Đường cong chuẩn**: `cubic-bezier(0.16, 1, 0.3, 1)` (nhanh, dứt khoát, không nảy thừa).
- **Thời lượng**: hover/focus `150–200ms`, chuyển view `220ms` (`opacity` + `translateY(6px)`).
- **Focus-visible**: mọi phần tử tương tác phải có vòng focus rõ (`2px solid #1d4ed8`, offset `2px`).
- **Reduced Motion**: tôn trọng tuyệt đối `@media (prefers-reduced-motion: reduce)` bằng cách tắt/rút ngắn toàn bộ animation và transition.
