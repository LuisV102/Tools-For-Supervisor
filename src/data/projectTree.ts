export type LayerTag = 'core' | 'modules' | 'frontend' | 'launchers' | 'tests';

export interface TreeNode {
  id: string;
  name: string;
  path: string;
  type: 'dir' | 'file';
  layer: LayerTag;
  statusLabel: string;
  description: string;
  content?: string;
  children?: TreeNode[];
}

export const TREE_TEXT = `EI_Automation_Suite/
│
├── 00_Docs_&_Config/                # Cấu hình, database phân quyền, audit log (giữ nguyên)
├── 01_Core_System/                  # Lõi bảo mật, phân quyền, excel_io_engine.py (giữ nguyên)
├── 02_Modules/                      # 4 Module nghiệp vụ (giữ nguyên 100%, không đụng tới)
│   ├── mod_pdf_highlight/
│   ├── mod_pdf_splitting/
│   ├── mod_template_space/
│   └── mod_server_drawing_sync/
│
├── 03_UI_Frontend/                  # Giao diện HTML/CSS/JS dùng chung cho cả 2 chế độ
│   ├── index.html
│   ├── login.html
│   ├── assets/
│   └── views/
│
├── 04_Launchers/                    # [MỚI] Tầng vỏ chạy — chọn chế độ tùy môi trường
│   ├── run_web_server.py            # [HƯỚNG 1 - HTML/Intranet] Chạy FastAPI/Flask mở port nội bộ
│   ├── run_desktop_app.py           # [HƯỚNG 2 - Desktop] Dùng PyWebView bọc HTML thành cửa sổ App
│   └── build_exe.spec               # Cấu hình PyInstaller để đóng gói riêng khi cần file .exe
│
└── 05_Tests/`;

export const PROJECT_TREE: TreeNode = {
  id: 'root',
  name: 'EI_Automation_Suite',
  path: 'EI_Automation_Suite/',
  type: 'dir',
  layer: 'core',
  statusLabel: 'Đã khởi tạo cây thư mục',
  description: 'Thư mục gốc của toàn bộ hệ thống EI Automation Suite, tách riêng tầng giao diện dùng chung và tầng vỏ chạy đa chế độ.',
  children: [
    {
      id: '00_docs',
      name: '00_Docs_&_Config',
      path: 'EI_Automation_Suite/00_Docs_&_Config/',
      type: 'dir',
      layer: 'core',
      statusLabel: 'Giữ nguyên · chờ mã nguồn',
      description: 'Cấu hình hệ thống, database phân quyền và audit log.',
    },
    {
      id: '01_core',
      name: '01_Core_System',
      path: 'EI_Automation_Suite/01_Core_System/',
      type: 'dir',
      layer: 'core',
      statusLabel: 'Giữ nguyên · chờ mã nguồn',
      description: 'Lõi bảo mật, phân quyền người dùng và excel_io_engine.py.',
    },
    {
      id: '02_modules',
      name: '02_Modules',
      path: 'EI_Automation_Suite/02_Modules/',
      type: 'dir',
      layer: 'modules',
      statusLabel: 'Giữ nguyên 100%',
      description: '4 module nghiệp vụ độc lập, không thay đổi cấu trúc.',
      children: [
        {
          id: 'mod_pdf_highlight',
          name: 'mod_pdf_highlight',
          path: 'EI_Automation_Suite/02_Modules/mod_pdf_highlight/',
          type: 'dir',
          layer: 'modules',
          statusLabel: 'Giữ nguyên 100%',
          description: 'Module xử lý tô sáng (highlight) tệp PDF.',
        },
        {
          id: 'mod_pdf_splitting',
          name: 'mod_pdf_splitting',
          path: 'EI_Automation_Suite/02_Modules/mod_pdf_splitting/',
          type: 'dir',
          layer: 'modules',
          statusLabel: 'Giữ nguyên 100%',
          description: 'Module tách trang và chia nhỏ tệp PDF.',
        },
        {
          id: 'mod_template_space',
          name: 'mod_template_space',
          path: 'EI_Automation_Suite/02_Modules/mod_template_space/',
          type: 'dir',
          layer: 'modules',
          statusLabel: 'Giữ nguyên 100%',
          description: 'Module quản lý không gian mẫu (template space).',
        },
        {
          id: 'mod_server_drawing_sync',
          name: 'mod_server_drawing_sync',
          path: 'EI_Automation_Suite/02_Modules/mod_server_drawing_sync/',
          type: 'dir',
          layer: 'modules',
          statusLabel: 'Đã tái cấu trúc Python',
          description: 'Lõi quét chỉ mục 1 lượt, xử lý MAX_PATH 260+, Regex Rev01/Rev10, tự phát hiện thư mục mới, gợi ý luật đặt tên, Export chống trùng và đồng bộ Excel (.xlsx).',
          children: [
            { id: 'sync_init', name: '__init__.py', path: 'EI_Automation_Suite/02_Modules/mod_server_drawing_sync/__init__.py', type: 'file', layer: 'modules', statusLabel: 'Hoàn thiện', description: 'Export giao diện chính của module.' },
            { id: 'sync_models', name: 'models.py', path: 'EI_Automation_Suite/02_Modules/mod_server_drawing_sync/models.py', type: 'file', layer: 'modules', statusLabel: 'Hoàn thiện', description: 'Dataclass cấu hình bộ môn, bộ luật, dòng bản vẽ, gợi ý và báo cáo.' },
            { id: 'sync_path', name: 'path_utils.py', path: 'EI_Automation_Suite/02_Modules/mod_server_drawing_sync/path_utils.py', type: 'file', layer: 'modules', statusLabel: 'Hoàn thiện', description: 'Xử lý đường dẫn dài Windows (\\\\?\\ và \\\\?\\UNC\\) và cache ánh xạ UNC.' },
            { id: 'sync_indexer', name: 'indexer.py', path: 'EI_Automation_Suite/02_Modules/mod_server_drawing_sync/indexer.py', type: 'file', layer: 'modules', statusLabel: 'Hoàn thiện', description: 'Quét chỉ mục một lượt O(M) bằng os.scandir và cắt nhánh loại trừ sớm.' },
            { id: 'sync_matcher', name: 'matcher.py', path: 'EI_Automation_Suite/02_Modules/mod_server_drawing_sync/matcher.py', type: 'file', layer: 'modules', statusLabel: 'Hoàn thiện', description: 'Regex ranh giới chính xác sửa lỗi REV01/REV10, định tuyến RLM/UpRev và chống trùng mã.' },
            { id: 'sync_analyzer', name: 'pattern_analyzer.py', path: 'EI_Automation_Suite/02_Modules/mod_server_drawing_sync/pattern_analyzer.py', type: 'file', layer: 'modules', statusLabel: 'Hoàn thiện', description: 'Phân tích tự động cách đặt tên thư mục/file thiết kế để đề xuất quy tắc.' },
            { id: 'sync_exporter', name: 'exporter.py', path: 'EI_Automation_Suite/02_Modules/mod_server_drawing_sync/exporter.py', type: 'file', layer: 'modules', statusLabel: 'Hoàn thiện', description: 'Xuất gói bản vẽ mới nhất có phát hiện trùng tên và đổi tên an toàn.' },
            { id: 'sync_excel', name: 'excel_adapter.py', path: 'EI_Automation_Suite/02_Modules/mod_server_drawing_sync/excel_adapter.py', type: 'file', layer: 'modules', statusLabel: 'Hoàn thiện', description: 'Đọc/xuất Excel chuẩn bằng openpyxl, giữ màu Vàng/Xanh lá/Đỏ, Comment và Summary.' },
            { id: 'sync_service', name: 'service.py', path: 'EI_Automation_Suite/02_Modules/mod_server_drawing_sync/service.py', type: 'file', layer: 'modules', statusLabel: 'Hoàn thiện', description: 'Điều phối quét, thêm dòng mới chờ duyệt, duyệt gợi ý và thêm bộ môn.' },
            { id: 'sync_cli', name: 'cli.py', path: 'EI_Automation_Suite/02_Modules/mod_server_drawing_sync/cli.py', type: 'file', layer: 'modules', statusLabel: 'Hoàn thiện', description: 'Giao diện dòng lệnh chạy trực tiếp trên máy công ty.' },
          ],
        },
      ],
    },
    {
      id: '03_ui',
      name: '03_UI_Frontend',
      path: 'EI_Automation_Suite/03_UI_Frontend/',
      type: 'dir',
      layer: 'frontend',
      statusLabel: 'Khung sẵn sàng',
      description: 'Giao diện HTML/CSS/JS dùng chung cho cả chế độ Web/Intranet và Desktop App.',
      children: [
        {
          id: 'ui_index',
          name: 'index.html',
          path: 'EI_Automation_Suite/03_UI_Frontend/index.html',
          type: 'file',
          layer: 'frontend',
          statusLabel: 'Khung HTML5',
          description: 'Trang giao diện chính dùng chung cho cả 2 chế độ chạy.',
          content: `<!doctype html>
<html lang="vi">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>EI Automation Suite</title>
  </head>
  <body>
    <main id="app">
      <!-- Chờ cập nhật mã giao diện chính dùng chung cho chế độ Web/Intranet và Desktop -->
    </main>
  </body>
</html>`,
        },
        {
          id: 'ui_login',
          name: 'login.html',
          path: 'EI_Automation_Suite/03_UI_Frontend/login.html',
          type: 'file',
          layer: 'frontend',
          statusLabel: 'Khung HTML5',
          description: 'Trang đăng nhập người dùng trước khi vào hệ thống.',
          content: `<!doctype html>
<html lang="vi">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Đăng nhập - EI Automation Suite</title>
  </head>
  <body>
    <main id="login-app">
      <!-- Chờ cập nhật mã giao diện đăng nhập -->
    </main>
  </body>
</html>`,
        },
        {
          id: 'ui_assets',
          name: 'assets',
          path: 'EI_Automation_Suite/03_UI_Frontend/assets/',
          type: 'dir',
          layer: 'frontend',
          statusLabel: 'Đã tạo tài nguyên',
          description: 'Tài nguyên tĩnh (CSS, JS) dùng chung cho cả 2 chế độ.',
          children: [
            {
              id: 'ui_styles',
              name: 'styles.css',
              path: 'EI_Automation_Suite/03_UI_Frontend/assets/styles.css',
              type: 'file',
              layer: 'frontend',
              statusLabel: 'Hoàn thiện UI',
              description: 'Hệ thống CSS dùng chung cho Web/Intranet và Desktop.',
            },
            {
              id: 'ui_app_js',
              name: 'app.js',
              path: 'EI_Automation_Suite/03_UI_Frontend/assets/app.js',
              type: 'file',
              layer: 'frontend',
              statusLabel: 'Hoàn thiện cầu nối',
              description: 'Điều hướng view và tự nhận diện cầu nối PyWebView / REST API.',
            },
          ],
        },
        {
          id: 'ui_views',
          name: 'views',
          path: 'EI_Automation_Suite/03_UI_Frontend/views/',
          type: 'dir',
          layer: 'frontend',
          statusLabel: 'Đã tạo 5 view',
          description: 'Các trang/view giao diện con cho từng module nghiệp vụ và quản trị.',
          children: [
            {
              id: 'view_hl',
              name: 'pdf_highlight.html',
              path: 'EI_Automation_Suite/03_UI_Frontend/views/pdf_highlight.html',
              type: 'file',
              layer: 'frontend',
              statusLabel: 'Sẵn sàng duyệt',
              description: 'Giao diện module Đánh dấu PDF.',
            },
            {
              id: 'view_sp',
              name: 'pdf_splitting.html',
              path: 'EI_Automation_Suite/03_UI_Frontend/views/pdf_splitting.html',
              type: 'file',
              layer: 'frontend',
              statusLabel: 'Sẵn sàng duyệt',
              description: 'Giao diện module Tách tệp PDF.',
            },
            {
              id: 'view_tpl',
              name: 'template_space.html',
              path: 'EI_Automation_Suite/03_UI_Frontend/views/template_space.html',
              type: 'file',
              layer: 'frontend',
              statusLabel: 'Sẵn sàng duyệt',
              description: 'Giao diện module Không gian mẫu.',
            },
            {
              id: 'view_sync',
              name: 'server_drawing_sync.html',
              path: 'EI_Automation_Suite/03_UI_Frontend/views/server_drawing_sync.html',
              type: 'file',
              layer: 'frontend',
              statusLabel: 'Sẵn sàng duyệt',
              description: 'Giao diện module Đồng bộ bản vẽ.',
            },
            {
              id: 'view_admin',
              name: 'admin_config.html',
              path: 'EI_Automation_Suite/03_UI_Frontend/views/admin_config.html',
              type: 'file',
              layer: 'frontend',
              statusLabel: 'Sẵn sàng duyệt',
              description: 'Giao diện quản lý phân quyền và cấu hình.',
            },
          ],
        },
      ],
    },
    {
      id: '04_launchers',
      name: '04_Launchers',
      path: 'EI_Automation_Suite/04_Launchers/',
      type: 'dir',
      layer: 'launchers',
      statusLabel: 'Mới · khung sẵn sàng',
      description: 'Tầng vỏ chạy mới cho phép chọn chế độ triển khai tùy môi trường.',
      children: [
        {
          id: 'run_web_server',
          name: 'run_web_server.py',
          path: 'EI_Automation_Suite/04_Launchers/run_web_server.py',
          type: 'file',
          layer: 'launchers',
          statusLabel: 'Hướng 1 · Intranet',
          description: 'Chạy FastAPI/Flask mở port nội bộ và phục vụ thư mục 03_UI_Frontend/.',
          content: `"""
[HƯỚNG 1 - HTML/Intranet]
Khởi chạy web server nội bộ (FastAPI/Flask) phục vụ giao diện dùng chung
từ 03_UI_Frontend/ và kết nối tới 01_Core_System/ & 02_Modules/.

Chờ người dùng cung cấp mã nguồn để hoàn thiện tích hợp.
"""

from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
UI_DIR = BASE_DIR / "03_UI_Frontend"
CORE_DIR = BASE_DIR / "01_Core_System"
MODULES_DIR = BASE_DIR / "02_Modules"


def main() -> None:
    raise NotImplementedError(
        "Chờ cập nhật mã server FastAPI/Flask cho chế độ HTML/Intranet."
    )


if __name__ == "__main__":
    main()`,
        },
        {
          id: 'run_desktop_app',
          name: 'run_desktop_app.py',
          path: 'EI_Automation_Suite/04_Launchers/run_desktop_app.py',
          type: 'file',
          layer: 'launchers',
          statusLabel: 'Hướng 2 · Desktop',
          description: 'Dùng PyWebView bọc HTML từ 03_UI_Frontend/ thành cửa sổ ứng dụng Desktop.',
          content: `"""
[HƯỚNG 2 - Desktop]
Dùng PyWebView bọc giao diện từ 03_UI_Frontend/ thành cửa sổ ứng dụng Desktop,
kết nối trực tiếp tới 01_Core_System/ & 02_Modules/.

Chờ người dùng cung cấp mã nguồn để hoàn thiện tích hợp.
"""

from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
UI_DIR = BASE_DIR / "03_UI_Frontend"
CORE_DIR = BASE_DIR / "01_Core_System"
MODULES_DIR = BASE_DIR / "02_Modules"


def main() -> None:
    raise NotImplementedError(
        "Chờ cập nhật mã PyWebView cho chế độ Desktop App."
    )


if __name__ == "__main__":
    main()`,
        },
        {
          id: 'build_exe_spec',
          name: 'build_exe.spec',
          path: 'EI_Automation_Suite/04_Launchers/build_exe.spec',
          type: 'file',
          layer: 'launchers',
          statusLabel: 'Cấu hình đóng gói',
          description: 'Cấu hình PyInstaller để đóng gói riêng thành file .exe khi cần phân phối.',
          content: `# -*- mode: python ; coding: utf-8 -*-
"""
Cấu hình PyInstaller để đóng gói riêng file .exe khi cần phân phối bản Desktop.
Chờ người dùng cung cấp danh sách hiddenimports / datas cụ thể từ các module.
"""

block_cipher = None

a = Analysis(
    ['run_desktop_app.py'],
    pathex=['..'],
    binaries=[],
    datas=[
        ('../03_UI_Frontend', '03_UI_Frontend'),
        ('../00_Docs_&_Config', '00_Docs_&_Config'),
    ],
    hiddenimports=[],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='EI_Automation_Suite',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=False,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.zipfiles,
    a.datas,
    strip=False,
    upx=True,
    upx_exclude=[],
    name='EI_Automation_Suite',
)`,
        },
      ],
    },
    {
      id: '05_tests',
      name: '05_Tests',
      path: 'EI_Automation_Suite/05_Tests/',
      type: 'dir',
      layer: 'tests',
      statusLabel: 'Thư mục trống',
      description: 'Thư mục chứa các bài kiểm thử tự động cho toàn bộ hệ thống.',
    },
  ],
};

export function flattenNodes(node: TreeNode): TreeNode[] {
  const result: TreeNode[] = [node];
  if (node.children) {
    for (const child of node.children) {
      result.push(...flattenNodes(child));
    }
  }
  return result;
}
