export type ThemeMode = 'light' | 'dark';
export type LanguageCode = 'vi' | 'en';

export interface UserProfile {
  username: string;
  fullName: string;
  email: string;
  department: string;
}

export interface UiStrings {
  appName: string;
  overview: string;
  pdfHighlight: string;
  pdfSplitting: string;
  templateSpace: string;
  drawingSync: string;
  adminConfig: string;
  projectTree: string;
  businessModules: string;
  administration: string;
  previewBadge: string;
  webMode: string;
  desktopMode: string;
  logout: string;
  openLogin: string;
  settingsTitle: string;
  themeLabel: string;
  light: string;
  dark: string;
  languageLabel: string;
  editProfile: string;
  changePassword: string;
  systemSettings: string;
  save: string;
  cancel: string;
  fullNameLabel: string;
  emailLabel: string;
  departmentLabel: string;
  currentPasswordLabel: string;
  newPasswordLabel: string;
  confirmPasswordLabel: string;
  profileSaved: string;
  passwordSaved: string;
  passwordMismatch: string;
  passwordTooShort: string;
  passwordRequired: string;
  closeMenu: string;
  openMenu: string;
  userMenuLabel: string;
  previewNote: string;
}

export const UI_STRINGS: Record<LanguageCode, UiStrings> = {
  vi: {
    appName: 'EI Automation Suite',
    overview: 'Tổng quan',
    pdfHighlight: 'Đánh dấu PDF',
    pdfSplitting: 'Tách tệp PDF',
    templateSpace: 'Không gian mẫu',
    drawingSync: 'Đồng bộ bản vẽ',
    adminConfig: 'Cấu hình & Phân quyền',
    projectTree: 'Cây thư mục',
    businessModules: 'Module nghiệp vụ',
    administration: 'Quản trị',
    previewBadge: 'Bản xem trước giao diện',
    webMode: 'Web / Intranet',
    desktopMode: 'Desktop PyWebView',
    logout: 'Đăng xuất',
    openLogin: 'Xem màn đăng nhập',
    settingsTitle: 'Cài đặt tài khoản',
    themeLabel: 'Giao diện',
    light: 'Sáng',
    dark: 'Tối',
    languageLabel: 'Ngôn ngữ',
    editProfile: 'Thay đổi thông tin',
    changePassword: 'Đổi mật khẩu',
    systemSettings: 'Cấu hình hệ thống',
    save: 'Lưu thay đổi',
    cancel: 'Hủy',
    fullNameLabel: 'Họ và tên',
    emailLabel: 'Email công việc',
    departmentLabel: 'Bộ phận / Phòng ban',
    currentPasswordLabel: 'Mật khẩu hiện tại',
    newPasswordLabel: 'Mật khẩu mới',
    confirmPasswordLabel: 'Xác nhận mật khẩu mới',
    profileSaved: 'Đã cập nhật thông tin tài khoản (lưu tạm trên trình duyệt).',
    passwordSaved: 'Đã kiểm tra hợp lệ mật khẩu mới. Khi ghép backend Python sẽ ghi vào database bảo mật.',
    passwordMismatch: 'Mật khẩu xác nhận không khớp với mật khẩu mới.',
    passwordTooShort: 'Mật khẩu mới cần tối thiểu 6 ký tự.',
    passwordRequired: 'Vui lòng nhập đầy đủ các trường mật khẩu.',
    closeMenu: 'Đóng menu',
    openMenu: 'Mở menu điều hướng',
    userMenuLabel: 'Mở menu người dùng và cài đặt',
    previewNote: 'Bản xem trước · lưu cục bộ',
  },
  en: {
    appName: 'EI Automation Suite',
    overview: 'Overview',
    pdfHighlight: 'PDF Highlight',
    pdfSplitting: 'PDF Splitting',
    templateSpace: 'Template Space',
    drawingSync: 'Drawing Sync',
    adminConfig: 'Settings & Access',
    projectTree: 'Project Tree',
    businessModules: 'Modules',
    administration: 'Administration',
    previewBadge: 'UI Preview Mode',
    webMode: 'Web / Intranet',
    desktopMode: 'Desktop PyWebView',
    logout: 'Sign out',
    openLogin: 'View Login Screen',
    settingsTitle: 'Account Settings',
    themeLabel: 'Appearance',
    light: 'Light',
    dark: 'Dark',
    languageLabel: 'Language',
    editProfile: 'Edit Profile',
    changePassword: 'Change Password',
    systemSettings: 'System Settings',
    save: 'Save changes',
    cancel: 'Cancel',
    fullNameLabel: 'Full name',
    emailLabel: 'Work email',
    departmentLabel: 'Department',
    currentPasswordLabel: 'Current password',
    newPasswordLabel: 'New password',
    confirmPasswordLabel: 'Confirm new password',
    profileSaved: 'Profile updated (saved locally in browser).',
    passwordSaved: 'New password validated. Once the Python backend is connected, it will update the secure database.',
    passwordMismatch: 'Confirmation password does not match the new password.',
    passwordTooShort: 'New password must be at least 6 characters.',
    passwordRequired: 'Please fill in all password fields.',
    closeMenu: 'Close menu',
    openMenu: 'Open navigation menu',
    userMenuLabel: 'Open user menu and settings',
    previewNote: 'Preview · saved locally',
  },
};

export function getUserInitials(profile: UserProfile): string {
  const source = (profile.fullName || profile.username || 'EI').trim();
  const words = source.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}
