# EI Automation Suite — Session & Change Log

> File này dùng đuôi `.md` (cùng thư mục với `DESIGN.md`) để không bị quy tắc `*.log` trong `.gitignore` tự động xóa giữa các phiên làm việc.

## Trạng thái hiện tại (2026-12-23 03:11 — Đã lưu chốt phiên)

- **Đã hoàn tất & kiểm thử `[001]`–`[034]`**:
  - `[001]`–`[020]`: Khung ứng dụng React/Vite/Express, thanh ribbon thu gọn bên trái, Dynamic Island menu, UserMenu (Sáng/Tối, VI/EN, hồ sơ/đổi mật khẩu/đăng xuất), phân quyền RBAC (`admin`/`guest`), refactor đầy đủ module `mod_server_drawing_sync` (Python package + 9 unit tests + `exceljs` + giao diện 4 tab).
  - `[021]`: Việt hóa/Anh hóa đầy đủ `ServerDrawingSyncView` + 4 tab + `AddDisciplineModal`, chuyển đổi chế độ Tự phân tích / Bộ luật tùy chỉnh, thêm/cập nhật dòng từ đường dẫn đầy đủ (`/api/drawing-sync/rows/from-link`).
  - `[022]`: Gom các thao tác `Nhập Excel (.xlsx)`, `Nạp Snapshot JSON`, `Quét thư mục máy`, `Bộ luật & Gợi ý tên`, `Cấu hình bộ môn` vào menu `...` ở header.
  - `[023]`: Đồng bộ co giãn chiều rộng mượt cho `<header>` và `<main>` theo thanh ribbon trái.
  - `[024]`: Sửa `cli.py` đọc `snapshot.json` bằng `encoding="utf-8-sig"` để tránh lỗi UTF-8 BOM từ PowerShell 5.1 trên Windows.
  - `[025]`: Sửa lỗi nạp file `snapshot.json` thực tế (`~802 KB`, lỗi `413 Payload Too Large` do giới hạn JSON chung `256kb` chạy trước `largeJson`):
    - `server.ts`: Bỏ qua `smallJson` (`256kb`) cho `/api/drawing-sync/scan`, `/api/drawing-sync/analyze`, `/api/drawing-sync/snapshot/import`; nâng `largeJson` lên `25mb`; thêm middleware trả lỗi JSON sạch cho `413`/`400`.
    - `server.ts` (`mapPythonSnapshot`): Kiểm tra hợp lệ `disciplines`, giữ nguyên `last_scans` thực tế (`ELE`: 96 thư mục / 446 file / 233 long paths / 24072ms; `INS`: 135 thư mục / 293 file / 138 long paths / 39791ms), gộp gợi ý trùng lặp khác hoa/thường (`289` → `241` gợi ý duy nhất).
    - `src/components/modules/ServerDrawingSyncView.tsx`: Tự bỏ ký tự BOM (`\uFEFF`) trước khi `JSON.parse()` file snapshot tải từ Windows.
  - `[026]`: Triển khai bộ nâng cấp theo kế hoạch đã duyệt:
    - `server/launcherGenerator.ts`: Tạo file `Run_scan_<MÃ>.bat` độc lập chạy PowerShell trên Windows (không cần Python), cấu hình bộ môn nhúng dạng JSON Base64 chống chèn lệnh, mở `FolderBrowserDialog` chọn thư mục bản vẽ (hỗ trợ path 260+) và `SaveFileDialog` chọn nơi lưu `snapshot_<MÃ>.json`, đồng thời chặn lỗi tách nhầm số ngày sau `RLMK_17-07`.
    - `server.ts`: Thêm endpoint `GET /api/drawing-sync/disciplines/:code/launcher` (chỉ Admin), `PATCH /api/drawing-sync/rows/bulk` (cập nhật trạng thái hàng loạt nguyên tử), và gộp snapshot theo bộ môn khi nạp file JSON đơn lẻ.
    - `src/components/modules/ServerDrawingSyncView.tsx`: Thay mục *Quét thư mục máy* trong menu `...` thành mục **`Update`** (chỉ Admin thấy) có hiệu ứng nổi giống nút `Tools` nhưng không làm mờ nền, xổ danh sách bộ môn để tải `Run_scan_<MÃ>.bat`.
    - `src/components/modules/drawing-sync/TrackingTableTab.tsx`: Bỏ thanh dán link cập nhật tên folder; rút gọn ô ngày chỉ còn `dd-mm-yy` + comment ẩn (`title`) là đường dẫn file đầy đủ; thêm ô tích chọn tổng ngay cạnh thanh tìm kiếm cùng nút `Approve` / `Ignore` trượt ra bên phải và giữ nguyên trạng thái tích chọn xuyên suốt khi lọc/bỏ lọc.
  - `[027]`: Sửa lỗi Windows PowerShell 5.1 `Argument types do not match` tại `$snapshot = @{` trong `server/launcherGenerator.ts` (đổi toàn bộ `New-Object System.Collections.Generic.List/Stack[...]` sang `::new()` và dùng `$outRows.ToArray()` thay cho `@($outRows)`).
  - `[028]`: Thêm thời gian chờ đóng `420ms` và vùng đệm liền mạch (`pl-2`/`pr-2`) cho submenu **`Update`** trong `ServerDrawingSyncView.tsx` để người dùng di chuột sang chọn `Run_scan_<MÃ>.bat` không bị mất menu giữa chừng.
  - `[029]`: Tách trạng thái hover nút `Update` (tắt ngay lập tức) khỏi delay giữ submenu `Run_scan_<MÃ>.bat` (`450ms`) và bỏ dòng chú thích phụ; thu nhỏ ô tích ~30% (`h-3 w-3` / khung `h-6 w-6`), canh thẳng hàng dọc tuyệt đối (`center 24px`) giữa ô chọn tổng và ô từng dòng; ẩn nút `Approve`/`Ignore` hàng loạt khi các dòng đang chọn đều đã duyệt.
  - `[030]`: Giảm độ trễ đóng submenu `Update` (`Run_scan_<MÃ>.bat`) từ `450ms` xuống `150ms`.
  - `[031]`: Tái cấu trúc phân quyền 2 tầng (Module → Chức năng con) & vai trò tùy chỉnh:
    - Thêm `src/shared/permissionsRegistry.ts` làm nguồn khai báo tập trung duy nhất cho 5 module (`server_drawing_sync` 7 quyền con gồm cả `download_launcher` tách khỏi `admin_config`, `pdf_highlight` 3, `pdf_splitting` 3, `template_space` 3, `admin_config` 4) và hàm kiểm tra thừa kế cha-con chặt chẽ.
    - Nâng cấp `server.ts` sang kho vai trò động (`roleStore` trong bộ nhớ), thêm CRUD vai trò tùy chỉnh (`POST/PATCH/DELETE /api/admin/roles`), chống leo thang quyền `admin_config` cho vai trò không phải admin, bảo vệ 3 vai trò gốc khỏi xóa, và thay middleware thô bằng `requirePermission(moduleId, featureId)` trên toàn bộ endpoint `/api/admin/*` và `/api/drawing-sync/*`.
    - Tạo `src/components/RolePermissionMatrix.tsx` + `src/components/RoleModal.tsx`: giao diện tab **Tổng quan** + từng module, khóa ô chức năng con khi tắt **Mở module**, bật/tắt nhanh theo hàng, đếm thay đổi chưa lưu + Hoàn tác/Lưu, tạo/sửa/xóa vai trò tùy chỉnh kèm sao chép mẫu quyền; đồng bộ danh sách vai trò động sang tab **Tài khoản**.
    - Gắn 7 cờ quyền con vào `App.tsx`, `ServerDrawingSyncView.tsx`, `TrackingTableTab.tsx`, `ToolsMenu.tsx`, `OverviewView.tsx` (ẩn/khóa đúng thao tác theo quyền thực tế).
  - `[032]`: Chuẩn hóa quy tắc `Rev` và cột **`RLMU1, RLMU2, RLMU3`** trên cả 3 runtime (`.bat`, Web Server/UI, Python) dựa trên phân tích `snapshot_a02ef7e9.json` (`96 ELE` + `135 INS` = `231` bản vẽ):
    - Hợp nhất toàn bộ nhãn cột `RLM / RLMK / RLMU` về `RevXX_RLMU1..3`; loại bỏ hoàn toàn các cột rác do bắt nhầm số ngày (`YYYYMMDD`, `YYYY-MM-DD`, `DDMMMYY`, `DD-MM-YY`, `DD-MM`) sau tiền tố; ưu tiên số thứ tự ở thư mục con trước tên file.
    - Áp dụng 2 chế độ tự chọn bản mới nhất theo `source_modified_iso` (nhận diện thư mục đánh số `folder_numbered` và thư mục phẳng `flat_folder`), tự động gộp về 3 bản `RLMU` mới nhất nếu có >3 file trong cùng một `Rev`.
    - Gộp **`Up-Rev`** thẳng vào **`RevXX_RLMU3`** kèm dấu **`*`** (`stampedOver`, lưu `overwrittenFileName`), đồng bộ hiển thị trên bảng theo dõi, tooltip, panel chi tiết ô, xuất/nhập Excel và `RulesAnalyzerTab` (thêm dải tóm tắt `namingProfile` tự nhận diện thói quen đặt tên).
    - Kiểm chứng đạt 100%: `ELE` sạch cột rác (`25` `Up-Rev *`, `24` đè `RLMU3`, `30001-SD Rev03` đúng thứ tự thư mục), `INS` sạch cột ngày rác, `10/10` Python unit tests pass, `compile_applet` & `lint_applet` pass, dev server đã restart.
  - `[033]`: Tối ưu đóng băng (freeze) & thanh cuộn ngang cho bảng theo dõi bản vẽ (`TrackingTableTab.tsx`, `App.tsx`, `index.css`):
    - Ghim thanh tìm kiếm/bộ lọc (`sticky top-16 z-20`) sát ngay dưới thanh tiêu đề `Drawing Sync` (nâng `header` lên `z-30`, `aside` lên `z-40`), thu gọn chiều cao (`py-1.5`, ô input/filter gọn hơn) và giữ nguyên căn thẳng dọc ô chọn tổng (`center 24px`).
    - Đóng băng dòng tiêu đề cột (`thead` `sticky top-0`), cột ô chọn và cột **Mã / Tên bản vẽ** với màu nền **đặc 100%** (không xuyên chữ khi kéo ngang/hover) cùng bóng mờ ranh giới phải khi cuộn ngang (`isScrolledRight`); bọc vùng bảng trong `relative isolate`.
    - Giới hạn khung cuộn bảng vừa màn hình (`max-h-[calc(100vh-196px)]`) và gắn thanh cuộn ngang đồng bộ hai chiều (`sticky bottom-0`) luôn nằm ngay mép dưới màn hình, ẩn thanh cuộn ngang gốc trùng lặp trên Chromium/WebKit.
    - Xóa `transform` giữ lại sau animation `ei-view-enter` (`transform: none`). `compile_applet` & `lint_applet` pass.
  - `[034]`: Tinh gọn cột **Trạng thái** và chuẩn hóa hiển thị tên bản vẽ 2 dòng (`TrackingTableTab.tsx`):
    - Thu nhỏ cột **Trạng thái** (`w-[92px]`, căn giữa), thay chữ *Hoạt động / Active* bằng **dấu tích xanh**, bỏ hẳn nút chỉnh sửa tên ngay cạnh (chỉ giữ nút duyệt/bỏ qua cho dòng chờ duyệt và nút khôi phục cho dòng đã bỏ qua).
    - Bỏ dòng phụ thừa `{dwgCode} · {rowType}` áp dụng cho cả `ELE`, `INS` và mọi bộ môn khác.
    - Tách tên bản vẽ thành 2 dòng qua `splitDrawingDisplayName`: dòng 1 kết thúc tại **`SD`**, dòng 2 là tên chi tiết đã ẩn dấu `_` / `-` ngăn cách phía sau `SD` (`231/231` bản vẽ trong snapshot tách sạch, `0` lỗi). `compile_applet` & `lint_applet` pass.

## Việc cần làm tiếp ở phiên sau

1. **Tải lại file `Run_scan_<MÃ>.bat` mới nhất** từ menu **Update** trên web để áp dụng quy tắc `RLMU1..3` + `Up-Rev *` + tự lọc số ngày khi quét đợt tiếp theo.
2. **Chốt cơ chế lưu dữ liệu vĩnh viễn**: Hiện `drawingSyncState` và cấu hình vai trò động (`roleStore`) chỉ lưu tạm trên RAM server (F5/đăng nhập lại vẫn còn, nhưng restart/sleep/redeploy sẽ mất). Chọn giữa:
   - **Firestore** (phù hợp web chia sẻ nhiều người / nhiều thiết bị).
   - **Lưu file JSON trực tiếp trên ổ cứng máy chủ** (phù hợp chạy nội bộ công ty).
3. **Duyệt bộ luật sau khi nạp `snapshot.json` thực tế**: Xem & bật luật loại trừ như `Check List` / `Checklist` trong tab **Bộ luật & Gợi ý tên**.
4. **Cấu trúc máy cá nhân người dùng**: `D:\Tambui\7_Project\2_Python\Tools_For_Supervisors\EI_Automation_Suite\02_Modules\mod_server_drawing_sync\1_Running\` (`run_scan.bat` + `snapshot.json`).
