import express, { type NextFunction, type Request, type Response } from 'express';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

type RoleId = 'admin' | 'engineer' | 'guest';
type ModuleKey =
  | 'pdf_highlight'
  | 'pdf_splitting'
  | 'template_space'
  | 'server_drawing_sync';

interface PermissionMap {
  pdf_highlight: boolean;
  pdf_splitting: boolean;
  template_space: boolean;
  server_drawing_sync: boolean;
  admin_config: boolean;
}

interface StoredUser {
  username: string;
  fullName: string;
  email: string;
  department: string;
  role: RoleId;
  active: boolean;
  authProvider: 'local' | 'google';
  salt: string;
  passwordHash: string;
  hasPassword: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

interface SessionRecord {
  username: string;
  runtimeMode: 'intranet' | 'desktop';
  expiresAt: number;
}

interface AuditEntry {
  id: string;
  timestamp: string;
  username: string;
  module: string;
  action: string;
  result: 'ok' | 'denied' | 'error';
  detail: string;
}

interface AuthenticatedRequest extends Request {
  authUser?: StoredUser;
  authToken?: string;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROLE_META: Record<RoleId, { labelVi: string; labelEn: string; description: string }> = {
  admin: {
    labelVi: 'Quản trị viên',
    labelEn: 'Administrator',
    description: 'Toàn quyền sử dụng 4 module, quản lý tài khoản, phân quyền và xem nhật ký audit.',
  },
  engineer: {
    labelVi: 'Kỹ sư EI',
    labelEn: 'EI Engineer',
    description: 'Thực thi đầy đủ các tác vụ xử lý PDF, mẫu biểu và đồng bộ bản vẽ.',
  },
  guest: {
    labelVi: 'Khách',
    labelEn: 'Guest',
    description: 'Quyền truy cập giới hạn theo ma trận phân quyền do Quản trị viên cấp.',
  },
};

const MODULE_KEYS: ModuleKey[] = [
  'pdf_highlight',
  'pdf_splitting',
  'template_space',
  'server_drawing_sync',
];

const USERNAME_PATTERN = /^[a-zA-Z0-9._@-]{3,64}$/;
const SESSION_TTL_MS = 1000 * 60 * 60 * 24;

function hashPassword(password: string, salt: string): string {
  return scryptSync(password, salt, 64).toString('hex');
}

function createPasswordRecord(password: string): { salt: string; passwordHash: string; hasPassword: boolean } {
  const salt = randomBytes(16).toString('hex');
  return {
    salt,
    passwordHash: hashPassword(password, salt),
    hasPassword: password.length > 0,
  };
}

function verifyPassword(password: string, user: StoredUser): boolean {
  const expected = Buffer.from(user.passwordHash, 'hex');
  const actual = scryptSync(password, user.salt, 64);
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

const rolePermissions: Record<RoleId, PermissionMap> = {
  admin: {
    pdf_highlight: true,
    pdf_splitting: true,
    template_space: true,
    server_drawing_sync: true,
    admin_config: true,
  },
  engineer: {
    pdf_highlight: true,
    pdf_splitting: true,
    template_space: true,
    server_drawing_sync: true,
    admin_config: false,
  },
  guest: {
    pdf_highlight: false,
    pdf_splitting: false,
    template_space: true,
    server_drawing_sync: false,
    admin_config: false,
  },
};

const users = new Map<string, StoredUser>();
const sessions = new Map<string, SessionRecord>();
const auditLog: AuditEntry[] = [];

function recordAudit(
  username: string,
  module: string,
  action: string,
  result: 'ok' | 'denied' | 'error',
  detail: string,
): void {
  auditLog.unshift({
    id: randomBytes(6).toString('hex'),
    timestamp: new Date().toISOString(),
    username,
    module,
    action,
    result,
    detail,
  });
  if (auditLog.length > 250) {
    auditLog.length = 250;
  }
}

function seedAccounts(): void {
  const adminPassword = process.env.DEFAULT_ADMIN_PASSWORD || 'admin';
  const adminCreds = createPasswordRecord(adminPassword);
  users.set('admin', {
    username: 'admin',
    fullName: 'Quản trị viên',
    email: 'admin@company.local',
    department: 'System Administration',
    role: 'admin',
    active: true,
    authProvider: 'local',
    salt: adminCreds.salt,
    passwordHash: adminCreds.passwordHash,
    hasPassword: adminCreds.hasPassword,
    createdAt: new Date().toISOString(),
    lastLoginAt: null,
  });

  const guestCreds = createPasswordRecord('');
  users.set('guest', {
    username: 'guest',
    fullName: 'Tài khoản khách 1',
    email: 'guest@company.local',
    department: 'Guest Access',
    role: 'guest',
    active: true,
    authProvider: 'local',
    salt: guestCreds.salt,
    passwordHash: guestCreds.passwordHash,
    hasPassword: false,
    createdAt: new Date().toISOString(),
    lastLoginAt: null,
  });

  recordAudit('system', 'auth', 'seed_accounts', 'ok', 'Khởi tạo 2 tài khoản kiểm thử: admin (Quản trị viên) và guest (Khách).');
}

seedAccounts();

function toPublicUser(user: StoredUser) {
  return {
    username: user.username,
    fullName: user.fullName,
    email: user.email,
    department: user.department,
    role: user.role,
    roleLabelVi: ROLE_META[user.role].labelVi,
    roleLabelEn: ROLE_META[user.role].labelEn,
    active: user.active,
    authProvider: user.authProvider,
    hasPassword: user.hasPassword,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

function getEffectivePermissions(role: RoleId): PermissionMap {
  return { ...rolePermissions[role] };
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục.' });
    return;
  }
  const session = sessions.get(token);
  if (!session || session.expiresAt < Date.now()) {
    if (session) sessions.delete(token);
    res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn.' });
    return;
  }
  const user = users.get(session.username);
  if (!user || !user.active) {
    sessions.delete(token);
    res.status(403).json({ error: 'Tài khoản không khả dụng hoặc đã bị khóa.' });
    return;
  }
  req.authUser = user;
  req.authToken = token;
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục.' });
    return;
  }
  if (!rolePermissions[req.authUser.role].admin_config) {
    recordAudit(req.authUser.username, 'admin_config', 'access_denied', 'denied', `Bị từ chối truy cập ${req.path}.`);
    res.status(403).json({ error: 'Bạn không có quyền quản trị để thực hiện thao tác này.' });
    return;
  }
  next();
}

function createSession(username: string, runtimeMode: 'intranet' | 'desktop'): string {
  const token = randomBytes(32).toString('hex');
  sessions.set(token, {
    username,
    runtimeMode,
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  return token;
}

function countActiveAdmins(): number {
  let total = 0;
  for (const user of users.values()) {
    if (user.role === 'admin' && user.active) total += 1;
  }
  return total;
}

function isValidRole(value: unknown): value is RoleId {
  return value === 'admin' || value === 'engineer' || value === 'guest';
}

function isValidRuntimeMode(value: unknown): value is 'intranet' | 'desktop' {
  return value === 'intranet' || value === 'desktop';
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/auth/google/status', (_req, res) => {
    res.json({
      enabled: false,
      status: 'coming_soon',
      message: 'Đăng nhập Google đang để trống và sẽ được tích hợp ở bước sau.',
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const runtimeMode: 'intranet' | 'desktop' = isValidRuntimeMode(req.body?.runtimeMode)
      ? req.body.runtimeMode
      : 'intranet';

    if (!rawUsername) {
      res.status(400).json({ error: 'Vui lòng nhập tên tài khoản.' });
      return;
    }

    const user = users.get(rawUsername);
    if (!user || !verifyPassword(password, user)) {
      recordAudit(rawUsername || 'unknown', 'auth', 'login_failed', 'denied', 'Sai tài khoản hoặc mật khẩu.');
      res.status(401).json({ error: 'Tài khoản hoặc mật khẩu không chính xác.' });
      return;
    }

    if (!user.active) {
      recordAudit(user.username, 'auth', 'login_blocked', 'denied', 'Tài khoản đang bị khóa.');
      res.status(403).json({ error: 'Tài khoản này đã bị quản trị viên khóa.' });
      return;
    }

    user.lastLoginAt = new Date().toISOString();
    const token = createSession(user.username, runtimeMode);
    recordAudit(user.username, 'auth', 'login', 'ok', `Đăng nhập thành công (${runtimeMode}).`);

    res.json({
      token,
      runtimeMode,
      user: toPublicUser(user),
      permissions: getEffectivePermissions(user.role),
    });
  });

  app.post('/api/auth/register', (req, res) => {
    const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim().slice(0, 80) : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().slice(0, 120) : '';
    const department = typeof req.body?.department === 'string' ? req.body.department.trim().slice(0, 80) : '';
    const runtimeMode: 'intranet' | 'desktop' = isValidRuntimeMode(req.body?.runtimeMode)
      ? req.body.runtimeMode
      : 'intranet';

    if (!rawUsername) {
      res.status(400).json({ error: 'Vui lòng nhập tên tài khoản.' });
      return;
    }
    if (!USERNAME_PATTERN.test(rawUsername)) {
      res.status(400).json({
        error: 'Tên tài khoản cần 3–64 ký tự không dấu, không chứa khoảng trắng (cho phép chữ, số, . _ - @).',
      });
      return;
    }
    if (users.has(rawUsername)) {
      res.status(409).json({ error: 'Tên tài khoản này đã tồn tại. Hãy chọn tên khác hoặc chuyển sang tab Đăng nhập.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Mật khẩu đăng ký mới cần tối thiểu 6 ký tự.' });
      return;
    }

    const creds = createPasswordRecord(password);
    const newUser: StoredUser = {
      username: rawUsername,
      fullName: fullName || rawUsername,
      email,
      department: department || 'Khách / Chưa phân bổ',
      role: 'guest',
      active: true,
      authProvider: 'local',
      salt: creds.salt,
      passwordHash: creds.passwordHash,
      hasPassword: true,
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
    };

    users.set(rawUsername, newUser);
    const token = createSession(rawUsername, runtimeMode);
    recordAudit(rawUsername, 'auth', 'register', 'ok', 'Đăng ký tài khoản truyền thống (quyền mặc định: Khách).');

    res.status(201).json({
      token,
      runtimeMode,
      user: toPublicUser(newUser),
      permissions: getEffectivePermissions(newUser.role),
    });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.authToken) sessions.delete(req.authToken);
    if (req.authUser) {
      recordAudit(req.authUser.username, 'auth', 'logout', 'ok', 'Đăng xuất phiên làm việc.');
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const session = req.authToken ? sessions.get(req.authToken) : undefined;
    res.json({
      runtimeMode: session?.runtimeMode ?? 'intranet',
      user: toPublicUser(user),
      permissions: getEffectivePermissions(user.role),
    });
  });

  app.patch('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim().slice(0, 80) : user.fullName;
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().slice(0, 120) : user.email;
    const department = typeof req.body?.department === 'string' ? req.body.department.trim().slice(0, 80) : user.department;

    user.fullName = fullName || user.username;
    user.email = email;
    user.department = department;

    recordAudit(user.username, 'account', 'update_profile', 'ok', 'Cập nhật thông tin hồ sơ cá nhân.');
    res.json({ user: toPublicUser(user) });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (user.hasPassword && !verifyPassword(currentPassword, user)) {
      recordAudit(user.username, 'account', 'change_password_failed', 'denied', 'Mật khẩu hiện tại không đúng.');
      res.status(400).json({ error: 'Mật khẩu hiện tại không chính xác.' });
      return;
    }
    if (!user.hasPassword && currentPassword.length > 0 && !verifyPassword(currentPassword, user)) {
      res.status(400).json({ error: 'Mật khẩu hiện tại không chính xác.' });
      return;
    }
    if (newPassword.length < 6) {
      res.status(400).json({ error: 'Mật khẩu mới cần tối thiểu 6 ký tự.' });
      return;
    }

    const nextCreds = createPasswordRecord(newPassword);
    user.salt = nextCreds.salt;
    user.passwordHash = nextCreds.passwordHash;
    user.hasPassword = true;

    recordAudit(user.username, 'account', 'change_password', 'ok', 'Đổi mật khẩu thành công.');
    res.json({ ok: true, user: toPublicUser(user) });
  });

  app.get('/api/admin/roles', requireAuth, requireAdmin, (_req, res) => {
    const rows = (['admin', 'engineer', 'guest'] as RoleId[]).map((role) => ({
      role,
      labelVi: ROLE_META[role].labelVi,
      labelEn: ROLE_META[role].labelEn,
      description: ROLE_META[role].description,
      locked: role === 'admin',
      permissions: getEffectivePermissions(role),
    }));
    res.json({ roles: rows });
  });

  app.put('/api/admin/roles', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const incomingRoles = Array.isArray(req.body?.roles) ? req.body.roles : null;
    if (!incomingRoles) {
      res.status(400).json({ error: 'Dữ liệu phân quyền không hợp lệ.' });
      return;
    }

    for (const item of incomingRoles) {
      const role = item?.role;
      const perms = item?.permissions;
      if (!isValidRole(role) || !perms || typeof perms !== 'object') continue;
      if (role === 'admin') {
        rolePermissions.admin = {
          pdf_highlight: true,
          pdf_splitting: true,
          template_space: true,
          server_drawing_sync: true,
          admin_config: true,
        };
        continue;
      }
      for (const modKey of MODULE_KEYS) {
        if (typeof perms[modKey] === 'boolean') {
          rolePermissions[role][modKey] = perms[modKey];
        }
      }
      rolePermissions[role].admin_config = false;
    }

    recordAudit(req.authUser!.username, 'admin_config', 'update_roles', 'ok', 'Cập nhật ma trận phân quyền theo vai trò.');
    res.json({
      roles: (['admin', 'engineer', 'guest'] as RoleId[]).map((role) => ({
        role,
        labelVi: ROLE_META[role].labelVi,
        labelEn: ROLE_META[role].labelEn,
        description: ROLE_META[role].description,
        locked: role === 'admin',
        permissions: getEffectivePermissions(role),
      })),
    });
  });

  app.get('/api/admin/users', requireAuth, requireAdmin, (_req, res) => {
    const list = Array.from(users.values()).map(toPublicUser);
    res.json({ users: list });
  });

  app.patch('/api/admin/users/:username', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const targetKey = String(req.params.username || '').trim().toLowerCase();
    const target = users.get(targetKey);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
      return;
    }

    const nextRole = req.body?.role;
    const nextActive = req.body?.active;

    if (nextRole !== undefined) {
      if (!isValidRole(nextRole)) {
        res.status(400).json({ error: 'Vai trò không hợp lệ.' });
        return;
      }
      if (target.role === 'admin' && nextRole !== 'admin' && countActiveAdmins() <= 1) {
        res.status(400).json({ error: 'Không thể hạ quyền tài khoản Quản trị viên hoạt động cuối cùng.' });
        return;
      }
      target.role = nextRole;
    }

    if (nextActive !== undefined) {
      if (typeof nextActive !== 'boolean') {
        res.status(400).json({ error: 'Trạng thái kích hoạt không hợp lệ.' });
        return;
      }
      if (target.role === 'admin' && !nextActive && countActiveAdmins() <= 1) {
        res.status(400).json({ error: 'Không thể khóa tài khoản Quản trị viên hoạt động cuối cùng.' });
        return;
      }
      target.active = nextActive;
      if (!nextActive) {
        for (const [token, session] of sessions.entries()) {
          if (session.username === target.username) sessions.delete(token);
        }
      }
    }

    recordAudit(
      req.authUser!.username,
      'admin_config',
      'update_user',
      'ok',
      `Cập nhật ${target.username}: role=${target.role}, active=${target.active}.`,
    );
    res.json({ user: toPublicUser(target) });
  });

  app.delete('/api/admin/users/:username', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const targetKey = String(req.params.username || '').trim().toLowerCase();
    const target = users.get(targetKey);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
      return;
    }
    if (target.username === req.authUser!.username) {
      res.status(400).json({ error: 'Không thể tự xóa tài khoản đang đăng nhập.' });
      return;
    }
    if (target.role === 'admin' && target.active && countActiveAdmins() <= 1) {
      res.status(400).json({ error: 'Không thể xóa tài khoản Quản trị viên hoạt động cuối cùng.' });
      return;
    }

    for (const [token, session] of sessions.entries()) {
      if (session.username === target.username) sessions.delete(token);
    }
    users.delete(targetKey);

    recordAudit(
      req.authUser!.username,
      'admin_config',
      'delete_user',
      'ok',
      `Đã xóa tài khoản ${target.username}.`,
    );
    res.json({ ok: true, username: target.username });
  });

  app.get('/api/admin/audit', requireAuth, requireAdmin, (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const entries = query
      ? auditLog.filter(
          (entry) =>
            entry.username.toLowerCase().includes(query) ||
            entry.module.toLowerCase().includes(query) ||
            entry.action.toLowerCase().includes(query) ||
            entry.detail.toLowerCase().includes(query),
        )
      : auditLog;
    res.json({ entries });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`EI Automation Suite running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
