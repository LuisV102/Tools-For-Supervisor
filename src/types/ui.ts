export type ViewId =
  | 'overview'
  | 'pdf_highlight'
  | 'pdf_splitting'
  | 'template_space'
  | 'server_drawing_sync'
  | 'admin_config';

export type AdminTab = 'rbac' | 'users' | 'audit' | 'storage' | 'environment';

export interface ModuleDefinition {
  id: Exclude<ViewId, 'overview' | 'admin_config'>;
  code: string;
  folder: string;
  title: string;
  shortTitle: string;
  description: string;
  inputHint: string;
  outputHint: string;
  htmlViewPath: string;
}

export const MODULE_LIST: ModuleDefinition[] = [
  {
    id: 'pdf_highlight',
    code: '01',
    folder: 'mod_pdf_highlight',
    title: 'Đánh dấu PDF',
    shortTitle: 'PDF Highlight',
    description:
      'Quét và tô sáng từ khóa hoặc mã thiết bị hàng loạt trên bản vẽ và tài liệu PDF theo danh sách Excel.',
    inputHint: 'Tệp PDF nguồn + danh sách từ khóa (.xlsx)',
    outputHint: 'Tệp PDF đã đánh dấu + báo cáo vị trí trang',
    htmlViewPath: '03_UI_Frontend/views/pdf_highlight.html',
  },
  {
    id: 'pdf_splitting',
    code: '02',
    folder: 'mod_pdf_splitting',
    title: 'Tách tệp PDF',
    shortTitle: 'PDF Splitting',
    description:
      'Chia nhỏ hồ sơ PDF lớn theo số trang, khoảng trang, bookmark hoặc bảng chỉ mục từ excel_io_engine.py.',
    inputHint: 'Tệp PDF tổng hợp + quy tắc tách',
    outputHint: 'Bộ tệp PDF rời đặt tên theo mẫu chuẩn',
    htmlViewPath: '03_UI_Frontend/views/pdf_splitting.html',
  },
  {
    id: 'template_space',
    code: '03',
    folder: 'mod_template_space',
    title: 'Không gian mẫu',
    shortTitle: 'Template Space',
    description:
      'Quản lý thư viện biểu mẫu kỹ thuật, cấu hình ánh xạ trường dữ liệu Excel và sinh tài liệu theo mẫu.',
    inputHint: 'Mẫu biểu + bảng dữ liệu nguồn (.xlsx)',
    outputHint: 'Tài liệu hoàn chỉnh xuất theo mẫu',
    htmlViewPath: '03_UI_Frontend/views/template_space.html',
  },
  {
    id: 'server_drawing_sync',
    code: '04',
    folder: 'mod_server_drawing_sync',
    title: 'Đồng bộ bản vẽ',
    shortTitle: 'Drawing Sync',
    description:
      'Đối chiếu và đồng bộ bản vẽ giữa máy chủ nội bộ và thư mục làm việc cục bộ theo bộ lọc định dạng.',
    inputHint: 'Đường dẫn máy chủ nguồn + thư mục đích',
    outputHint: 'Danh sách chênh lệch + biên bản đồng bộ',
    htmlViewPath: '03_UI_Frontend/views/server_drawing_sync.html',
  },
];
