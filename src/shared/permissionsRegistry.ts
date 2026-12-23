export type PermissionModuleId =
  | 'server_drawing_sync'
  | 'pdf_highlight'
  | 'pdf_splitting'
  | 'template_space'
  | 'admin_config';

export type BusinessModuleId = Exclude<PermissionModuleId, 'admin_config'>;

export interface ModuleFeatureDef {
  id: string;
  labelVi: string;
  labelEn: string;
  descriptionVi: string;
  descriptionEn: string;
  sensitive?: boolean;
}

export interface ModulePermissionDef {
  id: PermissionModuleId;
  order: number;
  code: string;
  labelVi: string;
  labelEn: string;
  shortLabelVi: string;
  shortLabelEn: string;
  descriptionVi: string;
  descriptionEn: string;
  isAdminModule?: boolean;
  features: readonly ModuleFeatureDef[];
}

export interface PermissionMatrix {
  modules: Record<PermissionModuleId, boolean>;
  features: Record<PermissionModuleId, Record<string, boolean>>;
}

export const BUILTIN_ROLE_IDS = ['admin', 'engineer', 'guest'] as const;
export type BuiltinRoleId = (typeof BUILTIN_ROLE_IDS)[number];
export type RoleId = string;

export const ROLE_ID_PATTERN = /^[a-z0-9_]{2,32}$/;

/**
 * Single declarative source of truth for all modules and sub-feature permissions.
 * Adding a new module or sub-feature here automatically updates the server defaults,
 * validation, fail-closed guards, and AdminConfigView tabbed permission matrix.
 */
export const PERMISSION_REGISTRY: readonly ModulePermissionDef[] = [
  {
    id: 'server_drawing_sync',
    order: 1,
    code: '04',
    labelVi: 'Đồng bộ bản vẽ',
    labelEn: 'Drawing Sync',
    shortLabelVi: 'Đồng bộ bản vẽ',
    shortLabelEn: 'Drawing Sync',
    descriptionVi:
      'Quét chỉ mục thư mục bản vẽ, duyệt dòng mới, quản lý quy tắc đặt tên và xuất báo cáo Excel.',
    descriptionEn:
      'Index drawing folders, review new entries, manage naming rules, and export formatted Excel reports.',
    features: [
      {
        id: 'view_tracking',
        labelVi: 'Xem bảng theo dõi',
        labelEn: 'View tracking',
        descriptionVi: 'Xem danh sách bản vẽ, lọc trạng thái và kiểm tra lịch sử phiên bản.',
        descriptionEn: 'View drawing rows, filter statuses, and inspect revision details.',
      },
      {
        id: 'review_rows',
        labelVi: 'Duyệt / Bỏ qua',
        labelEn: 'Approve / Ignore',
        descriptionVi: 'Chỉnh sửa tên thư mục, duyệt hoặc bỏ qua dòng đơn lẻ và hàng loạt.',
        descriptionEn: 'Edit folder names and approve or ignore single or bulk drawing rows.',
      },
      {
        id: 'import_data',
        labelVi: 'Nhập dữ liệu',
        labelEn: 'Import data',
        descriptionVi: 'Nạp file Excel (.xlsx), file Snapshot JSON hoặc dữ liệu quét mới.',
        descriptionEn: 'Import Excel workbooks (.xlsx), JSON snapshots, or scan inputs.',
      },
      {
        id: 'export_data',
        labelVi: 'Xuất báo cáo',
        labelEn: 'Export reports',
        descriptionVi: 'Chạy kiểm tra xung đột xuất gói và tải file Excel (.xlsx) chuẩn.',
        descriptionEn: 'Run export conflict checks and download formatted Excel workbooks.',
      },
      {
        id: 'manage_rules',
        labelVi: 'Quản lý bộ luật',
        labelEn: 'Manage rules',
        descriptionVi: 'Thêm, sửa, xóa luật lọc tên và duyệt gợi ý quy tắc tự động.',
        descriptionEn: 'Create, edit, delete naming rules and review pattern suggestions.',
      },
      {
        id: 'manage_disciplines',
        labelVi: 'Cấu hình bộ môn',
        labelEn: 'Manage disciplines',
        descriptionVi: 'Thêm, cập nhật đường dẫn nguồn hoặc xóa cấu hình bộ môn.',
        descriptionEn: 'Add, update source paths, or delete discipline configurations.',
        sensitive: true,
      },
      {
        id: 'download_launcher',
        labelVi: 'Tải bộ quét .bat',
        labelEn: 'Download .bat scanner',
        descriptionVi: 'Tải trình quét Windows độc lập (Run_scan_<BỘ MÔN>.bat).',
        descriptionEn: 'Download the standalone Windows scanner launcher (Run_scan_<CODE>.bat).',
        sensitive: true,
      },
    ],
  },
  {
    id: 'pdf_highlight',
    order: 2,
    code: '01',
    labelVi: 'Đánh dấu PDF',
    labelEn: 'PDF Highlight',
    shortLabelVi: 'Đánh dấu PDF',
    shortLabelEn: 'PDF Highlight',
    descriptionVi: 'Quét và tô sáng từ khóa, mã thiết bị hàng loạt trên bản vẽ và tài liệu PDF.',
    descriptionEn: 'Batch scan and highlight keywords or equipment tags across PDF drawings.',
    features: [
      {
        id: 'run_highlight',
        labelVi: 'Chạy đánh dấu',
        labelEn: 'Run highlight',
        descriptionVi: 'Tải lên PDF và thực thi tô sáng theo danh sách từ khóa.',
        descriptionEn: 'Upload PDFs and execute batch keyword highlighting.',
      },
      {
        id: 'download_results',
        labelVi: 'Tải kết quả',
        labelEn: 'Download results',
        descriptionVi: 'Tải về tệp PDF đã đánh dấu và báo cáo vị trí trang.',
        descriptionEn: 'Download highlighted PDFs and page match reports.',
      },
      {
        id: 'manage_keywords',
        labelVi: 'Quản lý từ khóa',
        labelEn: 'Manage keywords',
        descriptionVi: 'Tạo và chỉnh sửa bộ từ khóa mẫu dùng chung.',
        descriptionEn: 'Create and edit reusable keyword templates.',
      },
    ],
  },
  {
    id: 'pdf_splitting',
    order: 3,
    code: '02',
    labelVi: 'Tách tệp PDF',
    labelEn: 'PDF Splitting',
    shortLabelVi: 'Tách tệp PDF',
    shortLabelEn: 'PDF Splitting',
    descriptionVi: 'Chia nhỏ hồ sơ PDF lớn theo số trang, khoảng trang, bookmark hoặc chỉ mục Excel.',
    descriptionEn: 'Split large PDF packages by page count, ranges, bookmarks, or Excel index.',
    features: [
      {
        id: 'run_split',
        labelVi: 'Chạy tách PDF',
        labelEn: 'Run split',
        descriptionVi: 'Thực thi tách tệp PDF theo quy tắc đã chọn.',
        descriptionEn: 'Execute PDF splitting jobs with the selected rules.',
      },
      {
        id: 'download_results',
        labelVi: 'Tải bộ tệp',
        labelEn: 'Download outputs',
        descriptionVi: 'Tải về bộ tệp PDF rời đã đặt tên theo mẫu chuẩn.',
        descriptionEn: 'Download split PDF bundles named by standard templates.',
      },
      {
        id: 'manage_rules',
        labelVi: 'Quản lý quy tắc tách',
        labelEn: 'Manage split rules',
        descriptionVi: 'Thiết lập và lưu mẫu đặt tên, khoảng trang hoặc chỉ mục tách.',
        descriptionEn: 'Configure and save naming patterns, page ranges, or index rules.',
      },
    ],
  },
  {
    id: 'template_space',
    order: 4,
    code: '03',
    labelVi: 'Không gian mẫu',
    labelEn: 'Template Space',
    shortLabelVi: 'Không gian mẫu',
    shortLabelEn: 'Templates',
    descriptionVi: 'Quản lý thư viện biểu mẫu kỹ thuật và sinh tài liệu tự động từ bảng dữ liệu Excel.',
    descriptionEn: 'Manage engineering template libraries and generate documents from Excel data.',
    features: [
      {
        id: 'view_templates',
        labelVi: 'Xem & tải mẫu',
        labelEn: 'View & download',
        descriptionVi: 'Duyệt thư viện biểu mẫu và tải xuống bản mẫu chuẩn.',
        descriptionEn: 'Browse the template library and download standard templates.',
      },
      {
        id: 'manage_templates',
        labelVi: 'Thêm / sửa mẫu',
        labelEn: 'Manage templates',
        descriptionVi: 'Tải lên biểu mẫu mới, chỉnh sửa ánh xạ trường Excel hoặc xóa mẫu.',
        descriptionEn: 'Upload new templates, edit Excel field mappings, or remove templates.',
      },
      {
        id: 'generate_docs',
        labelVi: 'Xuất tài liệu',
        labelEn: 'Generate docs',
        descriptionVi: 'Sinh hàng loạt tài liệu hoàn chỉnh từ biểu mẫu và dữ liệu nguồn.',
        descriptionEn: 'Batch generate finished documents from templates and source data.',
      },
    ],
  },
  {
    id: 'admin_config',
    order: 5,
    code: 'AD',
    labelVi: 'Quản trị & Cấu hình',
    labelEn: 'Admin & Settings',
    shortLabelVi: 'Quản trị',
    shortLabelEn: 'Admin',
    descriptionVi: 'Quản lý vai trò phân quyền, tài khoản người dùng, nhật ký Audit và cài đặt chung.',
    descriptionEn: 'Manage roles, user accounts, audit logs, and global runtime settings.',
    isAdminModule: true,
    features: [
      {
        id: 'manage_roles',
        labelVi: 'Quản lý phân quyền',
        labelEn: 'Manage roles',
        descriptionVi: 'Tạo/sửa/xóa vai trò tùy chỉnh và cập nhật ma trận quyền.',
        descriptionEn: 'Create, edit, delete custom roles and update permission matrices.',
        sensitive: true,
      },
      {
        id: 'manage_users',
        labelVi: 'Quản lý tài khoản',
        labelEn: 'Manage accounts',
        descriptionVi: 'Đổi vai trò, khóa/mở khóa và xóa tài khoản người dùng.',
        descriptionEn: 'Assign roles, lock/unlock, and delete user accounts.',
        sensitive: true,
      },
      {
        id: 'view_audit',
        labelVi: 'Xem nhật ký Audit',
        labelEn: 'View audit log',
        descriptionVi: 'Tra cứu và lọc lịch sử thao tác, các lượt truy cập bị từ chối.',
        descriptionEn: 'Inspect and filter activity logs and denied access events.',
        sensitive: true,
      },
      {
        id: 'manage_settings',
        labelVi: 'Cài đặt chung',
        labelEn: 'Manage settings',
        descriptionVi: 'Điều chỉnh chế độ vận hành, cổng nội bộ và cấu hình hệ thống.',
        descriptionEn: 'Configure launcher mode, internal port, and system settings.',
        sensitive: true,
      },
    ],
  },
] as const;

export const PERMISSION_MODULE_IDS: readonly PermissionModuleId[] = PERMISSION_REGISTRY.map(
  (m) => m.id,
);

export function getModulePermissionDef(moduleId: PermissionModuleId): ModulePermissionDef | undefined {
  return PERMISSION_REGISTRY.find((m) => m.id === moduleId);
}

export function createUniformPermissions(value: boolean): PermissionMatrix {
  const modules = {} as Record<PermissionModuleId, boolean>;
  const features = {} as Record<PermissionModuleId, Record<string, boolean>>;

  for (const mod of PERMISSION_REGISTRY) {
    modules[mod.id] = value;
    const modFeatures: Record<string, boolean> = {};
    for (const feat of mod.features) {
      modFeatures[feat.id] = value;
    }
    features[mod.id] = modFeatures;
  }

  return { modules, features };
}

export function createEmptyPermissions(): PermissionMatrix {
  return createUniformPermissions(false);
}

export function createFullPermissions(): PermissionMatrix {
  return createUniformPermissions(true);
}

export function createDefaultEngineerPermissions(): PermissionMatrix {
  const matrix = createFullPermissions();
  // Decoupled from admin_config: download_launcher defaults off for engineer, admin-only by default.
  matrix.features.server_drawing_sync.download_launcher = false;
  matrix.modules.admin_config = false;
  for (const key of Object.keys(matrix.features.admin_config)) {
    matrix.features.admin_config[key] = false;
  }
  return matrix;
}

export function createDefaultGuestPermissions(): PermissionMatrix {
  const matrix = createEmptyPermissions();
  matrix.modules.template_space = true;
  matrix.features.template_space.view_templates = true;
  return matrix;
}

export function clonePermissionMatrix(source: PermissionMatrix): PermissionMatrix {
  const modules = {} as Record<PermissionModuleId, boolean>;
  const features = {} as Record<PermissionModuleId, Record<string, boolean>>;

  for (const mod of PERMISSION_REGISTRY) {
    modules[mod.id] = Boolean(source.modules?.[mod.id]);
    const modFeatures: Record<string, boolean> = {};
    for (const feat of mod.features) {
      modFeatures[feat.id] = Boolean(source.features?.[mod.id]?.[feat.id]);
    }
    features[mod.id] = modFeatures;
  }

  return { modules, features };
}

/**
 * Ensures all registry modules/features exist, applies fail-closed defaults for unknown/new keys,
 * locks full access for admin, and prevents non-admin roles from escalating into admin_config.
 */
export function normalizePermissionMatrix(
  input: unknown,
  options?: { isAdminLocked?: boolean; allowAdminModule?: boolean },
): PermissionMatrix {
  if (options?.isAdminLocked) {
    return createFullPermissions();
  }

  const base = createEmptyPermissions();
  if (!input || typeof input !== 'object') {
    return base;
  }

  const raw = input as Partial<PermissionMatrix>;
  const rawModules =
    raw.modules && typeof raw.modules === 'object' ? (raw.modules as Record<string, unknown>) : {};
  const rawFeatures =
    raw.features && typeof raw.features === 'object'
      ? (raw.features as Record<string, unknown>)
      : {};

  for (const mod of PERMISSION_REGISTRY) {
    if (mod.isAdminModule && !options?.allowAdminModule) {
      base.modules[mod.id] = false;
      for (const feat of mod.features) {
        base.features[mod.id][feat.id] = false;
      }
      continue;
    }

    base.modules[mod.id] = Boolean(rawModules[mod.id]);
    const incomingModFeatures =
      rawFeatures[mod.id] && typeof rawFeatures[mod.id] === 'object'
        ? (rawFeatures[mod.id] as Record<string, unknown>)
        : {};

    for (const feat of mod.features) {
      base.features[mod.id][feat.id] = Boolean(incomingModFeatures[feat.id]);
    }
  }

  return base;
}

export function hasModuleAccess(
  permissions: PermissionMatrix | null | undefined,
  moduleId: PermissionModuleId,
): boolean {
  return Boolean(permissions?.modules?.[moduleId]);
}

/**
 * Strict parent-child inheritance: a sub-feature is permitted ONLY when its parent module is enabled.
 */
export function hasFeaturePermission(
  permissions: PermissionMatrix | null | undefined,
  moduleId: PermissionModuleId,
  featureId: string,
): boolean {
  if (!hasModuleAccess(permissions, moduleId)) return false;
  return Boolean(permissions?.features?.[moduleId]?.[featureId]);
}

export function countEnabledFeatures(
  permissions: PermissionMatrix | null | undefined,
  moduleId: PermissionModuleId,
): { enabled: number; total: number } {
  const def = getModulePermissionDef(moduleId);
  if (!def) return { enabled: 0, total: 0 };
  const total = def.features.length;
  if (!hasModuleAccess(permissions, moduleId)) {
    return { enabled: 0, total };
  }
  let enabled = 0;
  for (const feat of def.features) {
    if (permissions?.features?.[moduleId]?.[feat.id]) {
      enabled += 1;
    }
  }
  return { enabled, total };
}

export function isBuiltinRoleId(roleId: string): roleId is BuiltinRoleId {
  return (BUILTIN_ROLE_IDS as readonly string[]).includes(roleId);
}
