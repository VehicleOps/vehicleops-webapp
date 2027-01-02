// VehicleOps mock API -- minh hoa hop dong API cua Muc "Thiet ke API" trong bao cao.
// KHONG phai prototype ky thuat PT-1..PT-4: du lieu nam trong bo nho, khong co CSDL.
// Chay: node server.js   (Node >= 18, khong can npm install)
'use strict';
const http = require('http');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 3000);
const BASE = '/api/v1';
const VNPAY_DEFAULT_SECRET = 'DEMO_SECRET_KEY';    // khoa bi mat merchant mac dinh (gia lap); doi qua PUT /integrations/vnpay
const vnpSecret = () => (db.integrations && db.integrations.vnpay.secretKey) || VNPAY_DEFAULT_SECRET;
const P_MINUTES = 15;                             // thoi han giu cho tam P
const BUFFER_H = 2;                               // khoang dem quay vong
const WORKER_DELAY_MS = 600;                      // thoi gian xu ly 1 yeu cau trong hang doi

// ---------------------------------------------------------------- du lieu mau
const DEMO_PASSWORD = 'Demo@12345';                // mat khau chung cua moi tai khoan gia lap
const USERS = {
  'kh1':     { id: 'KH-1', role: 'CUSTOMER', name: 'Khách hàng 1', risk: 0.10, email: 'kh1@vehicleops.local', phone: '0900000001' },
  'kh2':     { id: 'KH-2', role: 'CUSTOMER', name: 'Khách hàng 2', risk: 0.45, email: 'kh2@vehicleops.local', phone: '0900000002' },
  'nvvh-q1': { id: 'NVVH-Q1', staffCode: 'NV-0004', role: 'NVVH', branches: ['CN-Q1'], name: 'Nhân viên vận hành Q1', email: 'nvvh-q1@vehicleops.local' },
  'nvvh-q1b':{ id: 'NVVH-Q1B', staffCode: 'NV-0005', role: 'NVVH', branches: ['CN-Q1'], name: 'Nhân viên vận hành Q1 (B)', email: 'nvvh-q1b@vehicleops.local' },
  'nvvh-q3': { id: 'NVVH-Q3', staffCode: 'NV-0006', role: 'NVVH', branches: ['CN-Q3'], name: 'Nhân viên vận hành Q3', email: 'nvvh-q3@vehicleops.local' },
  'rom1':    { id: 'ROM-1', staffCode: 'NV-0001', role: 'ROM', branches: ['CN-Q1', 'CN-Q3'], name: 'Quản lý vận hành', email: 'rom1@vehicleops.local' },
  'gd1':     { id: 'GD-1', staffCode: 'NV-0002', role: 'GIAM_DOC', branches: ['CN-Q1', 'CN-Q3'], name: 'Giám đốc', email: 'gd1@vehicleops.local' },
  'it1':     { id: 'IT-1', staffCode: 'NV-0003', role: 'IT_ADMIN', name: 'Quản trị hệ thống', email: 'it1@vehicleops.local' },
  // Tài khoản kiêm nhiệm (BR-S38): chỉ hai tổ hợp được phép là ROM với NVVH, Giám đốc với ROM
  'rom-nvvh':{ id: 'ROM-N1', staffCode: 'NV-0007', role: 'ROM', roles: ['ROM', 'NVVH'], branches: ['CN-Q1'], name: 'Quản lý kiêm nhân viên vận hành Q1', email: 'rom-nvvh@vehicleops.local' },
  'gd-rom':  { id: 'GD-R1', staffCode: 'NV-0008', role: 'GIAM_DOC', roles: ['GIAM_DOC', 'ROM'], branches: ['CN-Q1', 'CN-Q3'], name: 'Giám đốc kiêm quản lý vận hành', email: 'gd-rom@vehicleops.local' },
};
const rolesOf = (u) => u.roles || [u.role];
const hasRole = (u, r) => rolesOf(u).includes(r);
const audOf = (u) => (u.role === 'CUSTOMER' ? 'customer' : 'internal');
const ACCESS_TTL_S = 900;                          // JWT 15 phut (bang quy uoc chung cua API)
const REFRESH_TTL_S = 7 * 86400;
const PRIVATE_KEYS = ['risk', 'isNew'];                     // khach khong thay diem rui ro
const COMMON_PASSWORDS = ['12345678', 'password', 'password1', 'matkhau123', 'qwerty123', '11111111'];
// Tham so chinh sach (Bang mien gia tri tham so). customerVisible: khach va cong khai duoc doc.
const POLICY_SEED = [
  ['H', 24, 'gio', 1, 72, true], ['W', 60, 'phut', 15, 120, false], ['G', 30, 'phut', 0, 60, true],
  ['M', 4, 'gio', 1, 12, true], ['X', 24, 'gio', 12, 72, false], ['K', 7, 'ngay', 3, 14, true],
  ['V', 6, 'gio', 1, 24, false], ['ENERGY_MIN', 50, '%', 25, 100, false], ['T', 60, 'phut', 15, 120, false], ['L', 3, 'lenh', 2, 5, false],
  ['P', 15, 'phut', 15, 30, true], ['FORFEIT_RATE', 20, '%', 0, 50, true],
  // Tham số chức năng AI (GD-02): ngưỡng rủi ro, bật tắt, thời gian chờ RP-01 và RP-02
  ['THETA', 0.30, '', 0.10, 0.90, false, 'AI'], ['RP02_ENABLED', 1, '', 0, 1, false, 'AI'], ['RP01_ENABLED', 1, '', 0, 1, false, 'AI'],
  ['RP02_TIMEOUT', 5, 'giay', 1, 30, false, 'AI'], ['RP01_TIMEOUT', 30, 'giay', 5, 120, false, 'AI'],
];
let db, clockOffsetMs;
function seed() {
  clockOffsetMs = 0;
  for (const k of Object.keys(USERS)) if (k.startsWith('acct-')) delete USERS[k];   // tai khoan dang ky trong demo
  db = {
    models: {
      'VIOS':  { id: 'VIOS', name: 'Toyota Vios', type: 'O_TO', seats: 5, fuel: 'XANG', transmission: 'AT', dailyRate: 800000, hourlyRate: 120000, deposit: 5000000, version: 1 },
      'ACCENT':{ id: 'ACCENT', name: 'Hyundai Accent', type: 'O_TO', seats: 5, fuel: 'XANG', transmission: 'AT', dailyRate: 850000, hourlyRate: 130000, deposit: 5000000, version: 1 },
      'VISION':{ id: 'VISION', name: 'Honda Vision', type: 'XE_MAY', seats: 2, fuel: 'XANG', transmission: 'AT', dailyRate: 150000, hourlyRate: 30000, deposit: 2000000, version: 1 },
      'FELIZ': { id: 'FELIZ', name: 'VinFast Feliz S', type: 'XE_MAY_DIEN', seats: 2, fuel: 'DIEN', transmission: 'AT', dailyRate: 180000, hourlyRate: 35000, deposit: 3000000, version: 1 },
      'VF5':   { id: 'VF5', name: 'VinFast VF 5', type: 'O_TO_DIEN', seats: 5, fuel: 'DIEN', transmission: 'AT', dailyRate: 900000, hourlyRate: 140000, deposit: 5000000, version: 1 },
    },
    vehicles: {
      'XE-01': { id: 'XE-01', modelId: 'VIOS', branchId: 'CN-Q1', plate: '51A-123.45', status: 'AVAILABLE', version: 1, odo: 12400, lastServiceOdo: 10000, energyLevel: 80, docsExpireAt: '2027-06-30', documents: [] },
      'XE-02': { id: 'XE-02', modelId: 'ACCENT', branchId: 'CN-Q1', plate: '51A-678.90', status: 'AVAILABLE', version: 1, odo: 30850, lastServiceOdo: 25000, energyLevel: 65, docsExpireAt: '2026-12-31', documents: [] },
      'XE-04': { id: 'XE-04', modelId: 'VISION', branchId: 'CN-Q1', plate: '59X1-123.45', status: 'AVAILABLE', version: 1, odo: 8200, lastServiceOdo: 5500, energyLevel: 70, docsExpireAt: '2027-06-30', documents: [] },
      'XE-05': { id: 'XE-05', modelId: 'FELIZ', branchId: 'CN-Q3', plate: '59E1-678.90', status: 'AVAILABLE', version: 1, odo: 2100, lastServiceOdo: 0, energyLevel: 95, docsExpireAt: '2027-06-30', documents: [] },
      'XE-03': { id: 'XE-03', modelId: 'VF5', branchId: 'CN-Q3', plate: '51K-246.80', status: 'AVAILABLE', version: 1, odo: 5210, lastServiceOdo: 3000, energyLevel: 90, docsExpireAt: '2027-06-30', documents: [] },
    },
    branches: {
      'CN-Q1': { id: 'CN-Q1', name: 'Chi nhánh Quận 1', address: 'Quận 1, TP. Hồ Chí Minh', openHours: '07:00-21:00', status: 'ACTIVE', version: 1 },
      'CN-Q3': { id: 'CN-Q3', name: 'Chi nhánh Quận 3', address: 'Quận 3, TP. Hồ Chí Minh', openHours: '07:00-21:00', status: 'ACTIVE', version: 1 },
    },
    priceList: { id: 'BG-2026-10', status: 'CURRENT', effectiveFrom: '2026-10-01', version: 1 },
    activeRole: {}, aiOutage: false,
    integrations: {
      vnpay: { provider: 'vnpay', enabled: true, version: 1, merchantCode: 'VEHICLEOPS', secretKey: VNPAY_DEFAULT_SECRET, ipnUrl: `http://localhost:${PORT}/api/v1/payments/vnpay/ipn`, environment: 'SANDBOX', updatedAt: null, updatedBy: null, lastTest: null },
      email: { provider: 'email', enabled: true, version: 1, host: 'smtp.vehicleops.local', port: 587, username: 'noreply@vehicleops.local', password: 'demo-smtp-password', fromAddress: 'noreply@vehicleops.local', useTls: true, updatedAt: null, updatedBy: null, lastTest: null },
      llm: { provider: 'llm', enabled: true, version: 1, vendor: 'ANTHROPIC', model: 'claude-sonnet-5-5', endpoint: 'https://api.anthropic.com', apiKey: 'demo-llm-key', timeoutSeconds: 30, updatedAt: null, updatedBy: null, lastTest: null },
    },
    accounts: {}, sessions: {}, refresh: {}, loginFails: {}, resetTokens: {}, consents: {}, files: {}, intents: {}, payIdem: {},
    deductions: [], incidents: [], maintenance: [], reviews: [], assignments: [], cashEntries: [], identityDocs: [], violations: [], readiness: [], cleaning: {}, idemOps: {}, forecasts: [],
    holds: [],            // vehicle_schedule_hold: {vehicleId, orderId, from, to, active}
    orders: {}, deposits: {}, inspections: {}, payments: [], refunds: [],
    requests: {}, idem: {}, handovers: {}, audit: [], seq: 1,
    notifications: [], shifts: {}, events: [], eventSeq: 0,
    policy: Object.fromEntries(POLICY_SEED.map(([key, value, unit, min, max, cv, group = 'BUSINESS']) => [key, { key, group, value, unit, min, max, valueType: key.endsWith('_ENABLED') ? 'BOOLEAN' : 'NUMBER', customerVisible: cv, version: 1 }])),
    terms: { 'TV-2.1': { id: 'TV-2.1', kind: 'RENTAL_TERMS', version: '2.1', status: 'CURRENT', effectiveFrom: '2026-10-01', content: 'Điều khoản thuê xe và xử lý dữ liệu cá nhân, phiên bản 2.1 (nội dung mẫu cho bản demo).', createdBy: 'GD-1', createdAt: '2026-09-20T03:00:00.000Z', publishedBy: 'GD-1', publishedAt: '2026-09-25T03:00:00.000Z', rev: 1 } },
  };
  queues = {};
  for (const [key, u] of Object.entries(USERS)) {
    db.accounts[u.id] = { userKey: key, password: DEMO_PASSWORD, locked: false, version: 1, createdAt: '2026-09-01T03:00:00.000Z', lastLoginAt: null };
    if (u.role === 'CUSTOMER') seedConsents(u.id, key === 'kh1');
  }
  // Ca làm việc mẫu của hôm nay (mã cố định để không đổi bộ đếm mã khác)
  const today = new Date(Date.now() + clockOffsetMs + 7 * 3600e3).toISOString().slice(0, 10);
  for (const [id, branchId, startTime, endTime, staffIds] of [['CA-S1', 'CN-Q1', '07:00', '15:00', ['NVVH-Q1']], ['CA-S2', 'CN-Q1', '15:00', '23:00', ['NVVH-Q1B']], ['CA-S3', 'CN-Q3', '07:00', '23:00', ['NVVH-Q3']]])
    db.shifts[id] = { id, branchId, date: today, startTime, endTime, staffIds, createdBy: 'ROM-1', version: 1 };
}
let queues = {};
const now = () => new Date(Date.now() + clockOffsetMs);
const nid = (p) => `${p}-${String(db.seq++).padStart(3, '0')}`;
const VEHICLE_TYPES = ['XE_MAY', 'XE_MAY_DIEN', 'O_TO', 'O_TO_DIEN'];   // loại phương tiện (gắn nguồn năng lượng, vì mức cọc, mẫu kiểm tra, ngưỡng năng lượng theo cả hai)
function audit(entityType, entityId, code, from, to, actor) {
  db.audit.push({ at: now().toISOString(), entityType, entityId, transition: code, from, to, actor });
  emit('entity.updated', { entityType, entityId, status: to });
}
// ---------------------------------------------------------------- su kien day (SSE) va thong bao
// Su kien chi mang loai, ma va trang thai/phien ban; giao dien nhan su kien thi tai lai qua API thuong.
const sseClients = new Set();
function emit(type, data, onlyUserId) {
  const ev = { id: ++db.eventSeq, type, data, userId: onlyUserId || null };
  db.events.push(ev); if (db.events.length > 500) db.events.shift();
  for (const c of sseClients) if (!ev.userId || ev.userId === c.user.id) writeEvent(c.res, ev);
}
function writeEvent(res, ev) { res.write(`id: ${ev.id}\nevent: ${ev.type}\ndata: ${JSON.stringify(ev.data)}\n\n`); }
function notify(userId, title, link) {
  const n = { id: nid('TB'), userId, title, link, createdAt: now().toISOString(), read: false };
  db.notifications.push(n); emit('notification.created', { id: n.id }, userId); return n;
}
// allowedActions: lenh nguoi goi duoc thuc hien o trang thai hien tai (giao dien an/tat nut theo day)
function orderActions(u, o) {
  const a = []; const d = db.deposits[o.depositId];
  const cust = u.role === 'CUSTOMER'; const nv = u.role === 'NVVH';
  if (o.status === 'CONFIRMED' && (cust || nv)) a.push('cancel');
  if (cust && o.status === 'CONFIRMED' && !o.contractAccepted) a.push('contract/accept');
  if (cust && o.status === 'CONFIRMED' && o.contractAccepted && d && d.status === 'PENDING') a.push('pay-deposit');
  if ((cust || nv) && o.status === 'IN_PROGRESS') a.push('extend');
  if ((cust || nv) && ['IN_PROGRESS', 'OVERDUE'].includes(o.status)) a.push('report-incident');
  if (nv && ['IN_PROGRESS', 'OVERDUE'].includes(o.status)) a.push('return');
  if (cust && ['OPERATIONALLY_CLOSED', 'SETTLED'].includes(o.status) && !o.reviewId) a.push('review');
  if (cust && d && d.status === 'DEBT') a.push('pay-debt');
  if (u.role === 'ROM' && o.status === 'PENDING_APPROVAL') a.push('approve', 'reject');
  if (u.role === 'ROM' && o.status === 'CONFIRMED') a.push('vehicle-swap');
  return a;
}

// ---------------------------------------------------------------- tien ich HTTP
function send(res, status, body, headers = {}) {
  const h = { 'Content-Type': 'application/json; charset=utf-8', ...headers };
  res.writeHead(status, h);
  res.end(body === undefined ? '' : JSON.stringify(body, null, 2));
}
const PROBLEM = {
  400: 'VALIDATION_ERROR', 401: 'UNAUTHENTICATED', 403: 'FORBIDDEN', 404: 'NOT_FOUND',
  412: 'VERSION_CONFLICT', 422: 'GUARD_FAILED', 428: 'PRECONDITION_REQUIRED', 429: 'RATE_LIMITED',
};
function problem(res, status, code, detail, extra = {}) {
  const { headers: eh, ...ex } = extra;
  send(res, status, {
    type: `https://vehicleops.local/problems/${(code || PROBLEM[status]).toLowerCase().replace(/_/g, '-')}`,
    title: code || PROBLEM[status], status, code: code || PROBLEM[status], detail, ...ex,
  }, { 'Content-Type': 'application/problem+json; charset=utf-8', ...(eh || {}) });
}
const invalid = (res, errors, detail = 'Dữ liệu không hợp lệ') => problem(res, 400, 'VALIDATION_ERROR', detail, { errors });
const etag = (e) => `"v${e.version}"`;
// Kiem tra If-Match: 428 neu thieu, 412 neu khac phien ban. Tra ve true neu da tra loi loi.
function checkIfMatch(req, res, entity, latest) {
  const im = req.headers['if-match'];
  if (!im) { problem(res, 428, 'PRECONDITION_REQUIRED', 'Lệnh ghi phải kèm If-Match'); return true; }
  if (im !== etag(entity)) {
    problem(res, 412, 'VERSION_CONFLICT', `If-Match ${im} không khớp phiên bản hiện tại ${etag(entity)}`, { latest: latest(), currentETag: etag(entity) });
    return true;
  }
  return false;
}
// Token cu dinh (kh1, rom1, ...) van hop le cho test; token cap boi /auth/login hết hạn theo đồng hồ giả lập.
function auth(req, res) {
  const t = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  let u = USERS[t]; let active = db.activeRole[t] || null;
  if (!u && db.sessions[t]) {
    const s = db.sessions[t];
    if (s.expiresAt <= now().getTime()) { problem(res, 401, 'UNAUTHENTICATED', 'Access token đã hết hạn', { reason: 'TOKEN_EXPIRED' }); return null; }
    u = USERS[s.userKey]; active = s.activeRole || null;
  }
  if (!u) { problem(res, 401, 'UNAUTHENTICATED', 'Thiếu token hoặc token không hợp lệ'); return null; }
  const roles = rolesOf(u); const want = req.headers['x-active-role'] || active || roles[0];
  if (!roles.includes(want)) { problem(res, 403, 'FORBIDDEN', 'Tài khoản không có vai trò này', { code: 'ROLE_NOT_ASSIGNED' }); return null; }
  return want === u.role && !u.roles ? u : { ...u, role: want, roles };   // phân hệ đang dùng quyết định quyền ở mọi endpoint
}
const userKeyOf = (u) => Object.keys(USERS).find((k) => USERS[k].id === u.id);
const publicUser = (u) => {
  const a = db.accounts[u.id] || {};
  return { id: u.id, role: u.role, roles: rolesOf(u), requiresRoleSelection: rolesOf(u).length > 1, aud: audOf(u), displayName: u.name, email: u.email || null, phone: u.phone || null,
    branchIds: u.branches || [], status: a.locked ? 'LOCKED' : 'ACTIVE', version: a.version || 1 };
};
function issueSession(u, activeRole = null) {
  const at = 'at_' + crypto.randomBytes(18).toString('hex');
  const rt = 'rt_' + crypto.randomBytes(24).toString('hex');
  const key = userKeyOf(u);
  db.sessions[at] = { userKey: key, expiresAt: now().getTime() + ACCESS_TTL_S * 1000, activeRole };
  db.refresh[rt] = { userKey: key, expiresAt: now().getTime() + REFRESH_TTL_S * 1000, activeRole };
  return { at, rt };
}
// Refresh token chi nam trong cookie httpOnly, giu cho trinh duyet; Path gioi han o /auth.
const refreshCookie = (rt, maxAge = REFRESH_TTL_S) => `refresh_token=${rt}; HttpOnly; Path=${BASE}/auth; SameSite=Strict; Max-Age=${maxAge}`;
const cookieOf = (req, name) => ((req.headers.cookie || '').split(/;\s*/).map((c) => c.split('=')).find(([k]) => k === name) || [])[1];
const normPhone = (v) => String(v || '').replace(/[\s.-]/g, '').replace(/^\+84/, '0');
function findAccountByIdentifier(identifier) {
  const id = String(identifier || '').trim().toLowerCase(); const ph = normPhone(identifier);
  return Object.values(USERS).find((u) => (u.email && u.email.toLowerCase() === id) || (u.phone && u.phone === ph));
}
// Mat khau: tu 8 ky tu, toi da it nhat 64, khong bat buoc to hop, tu choi mat khau pho bien
function passwordErrors(pw, field = 'password') {
  if (typeof pw !== 'string' || pw.length < 8) return [{ field, code: 'TOO_SHORT' }];
  if (pw.length > 128) return [{ field, code: 'TOO_LONG' }];
  if (COMMON_PASSWORDS.includes(pw.toLowerCase())) return [{ field, code: 'TOO_COMMON' }];
  return [];
}
const CONSENT_PURPOSES = [
  { purpose: 'SERVICE_PROCESSING', required: true, title: 'Xử lý dữ liệu để cung cấp dịch vụ thuê xe' },
  { purpose: 'IDENTITY_DOCUMENTS', required: true, title: 'Lưu giấy tờ định danh và giấy phép lái xe trong thời hạn quy định' },
  { purpose: 'MARKETING', required: false, title: 'Nhận thông tin ưu đãi' },
  { purpose: 'AI_PERSONALIZATION', required: false, title: 'Gợi ý mẫu xe phù hợp bằng AI' },
];
const vnToday = () => new Date(now().getTime() + 7 * 3600e3).toISOString().slice(0, 10);
function promoteTerms() {                       // bản đã phát hành có ngày hiệu lực tới thì thành hiện hành, bản cũ thành đã thay thế
  for (const t of Object.values(db.terms).filter((x) => x.status === 'SCHEDULED' && x.effectiveFrom <= vnToday()).sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))) {
    const old = Object.values(db.terms).find((x) => x.status === 'CURRENT'); if (old) { old.status = 'SUPERSEDED'; old.rev++; }
    t.status = 'CURRENT'; t.rev++; audit('TermsVersion', t.id, '-', 'SCHEDULED', 'CURRENT', 'SYSTEM');
  }
}
const currentTerms = () => { promoteTerms(); return Object.values(db.terms).find((x) => x.status === 'CURRENT'); };
const termsView = (t, withContent) => { const { rev, content, ...rest } = t; return { ...rest, ...(withContent ? { content } : { contentLength: (content || '').length }) }; };
const termsEtag = (t) => `"v${t.rev}"`;
function recordConsent(userId, purpose) {
  const t = currentTerms();
  db.consents[userId] ||= {};
  db.consents[userId][purpose] = { termsVersion: t.version, acceptedAt: now().toISOString(), withdrawnAt: null };
}
function seedConsents(userId, withOptional) {
  for (const c of CONSENT_PURPOSES) if (c.required || withOptional) recordConsent(userId, c.purpose);
}
function consentView(userId) {
  const t = currentTerms(); const mine = db.consents[userId] || {};
  return CONSENT_PURPOSES.map((c) => {
    const r = mine[c.purpose]; const accepted = !!r && !r.withdrawnAt;
    return { ...c, accepted, termsVersion: r ? r.termsVersion : null, acceptedAt: r ? r.acceptedAt : null, withdrawnAt: r ? r.withdrawnAt : null,
      currentTermsVersion: t.version, needsReaccept: accepted && r.termsVersion !== t.version };
  });
}
// Pham vi du lieu: khach chi xem don cua minh; NVVH theo chi nhanh nhan/tra; ROM toan bo.
function rentalCharge(ms, rate) {                 // ngay du 24 gio; gio le <= M tinh theo gio (khong vuot gia ngay), gio le > M tinh them mot ngay
  const hourlyRate = rate.hourlyRate || defaultHourlyRate(rate.dailyRate);
  const hours = Math.max(1, Math.ceil(ms / 3600e3)); let days = Math.floor(hours / 24); let extraHours = hours % 24; let amount = days * rate.dailyRate;
  if (extraHours > db.policy.M.value) { days += 1; extraHours = 0; amount += rate.dailyRate; }
  else amount += Math.min(extraHours * hourlyRate, rate.dailyRate);
  return { days, extraHours, hours, amount };
}
function lateCharge(returnAt, returnedAt, rate) {     // BR-P03: phan tre sau an han G phut, cung cong thuc voi tien thue
  const lateMs = new Date(returnedAt).getTime() - new Date(returnAt).getTime() - db.policy.G.value * 60e3;
  if (lateMs <= 0) return { lateHours: 0, amount: 0 };
  const c = rentalCharge(lateMs, rate); return { lateHours: c.hours, amount: c.amount };
}
function defaultHourlyRate(dailyRate) { return Math.round(dailyRate / 8 / 1000) * 1000; }
function snapshotFor(m, pickupAt, returnAt) {
  const c = rentalCharge(new Date(returnAt) - new Date(pickupAt), m);
  return { dailyRate: m.dailyRate, hourlyRate: m.hourlyRate || defaultHourlyRate(m.dailyRate), days: c.days, extraHours: c.extraHours, rentalAmount: c.amount, depositAmount: m.deposit };
}
function canSeeOrder(u, o) {
  if (u.role === 'CUSTOMER') return o.customerId === u.id;
  if (u.role === 'NVVH') return u.branches.includes(o.pickupBranchId) || u.branches.includes(o.returnBranchId);
  return true;
}
function readBody(req) {
  return new Promise((resolve) => {
    let s = ''; req.on('data', (c) => (s += c));
    req.on('end', () => { try { resolve(s ? JSON.parse(s) : {}); } catch { resolve(null); } });
  });
}
function orderView(o) {
  const d = db.deposits[o.depositId];
  return {
    id: o.id, status: o.status, version: o.version, customerId: o.customerId, channel: o.channel, createdAt: o.createdAt || null,
    vehicleModelId: o.modelId, vehicleId: o.vehicleId, pickupBranchId: o.pickupBranchId, returnBranchId: o.returnBranchId,
    pickupAt: o.pickupAt, returnAt: o.returnAt, returnedAt: o.returnedAt || null, holdExpiresAt: o.holdExpiresAt, contractAccepted: o.contractAccepted,
    lateFee: o.lateFee || 0, extensionCount: o.extensionCount || 0, extensionAmount: (o.extensions || []).reduce((t, x) => t + x.amount, 0), reviewed: !!o.reviewId, cancelReason: o.cancelReason || null,
    priceSnapshot: o.priceSnapshot,
    deposit: d ? { id: d.id, status: d.status, amount: d.amount, txnRef: d.txnRef, holdbackAmount: d.holdbackAmount || 0, holdbackUntil: d.holdbackUntil || null,
      debtAmount: d.debtAmount || 0, refundAmount: d.refundAmount || 0, forfeitAmount: d.forfeitAmount || 0, deductedAmount: d.deductedAmount || 0,
      // Cung dieu kien voi back-end: dang giu coc va don con su co cho xu ly.
      awaitingIncident: d.status === 'HOLDBACK' && db.incidents.some((i) => i.rentalOrderId === o.id && ['RECORDED', 'VERIFIED', 'PROPOSAL', 'DISPUTED'].includes(i.status)) } : null,
  };
}
const HANDED_OVER = ['IN_PROGRESS', 'OVERDUE', 'RETURNED', 'OPERATIONALLY_CLOSED', 'SETTLED'];
// Ty le rui ro RP-02 cho nhan vien (TN-02, TN-04). undefined: RP-02 tat; null: khach moi, chua du du lieu.
function riskOf(c) {
  if (!c || db.policy.RP02_ENABLED.value !== 1) return undefined;
  if (c.isNew && !Object.values(db.orders).some((o) => o.customerId === c.id && o.status === 'SETTLED')) return null;
  return { score: c.risk, threshold: db.policy.THETA.value };
}
// Khach chi thay xe cu the (bien so) sau khi da giao (BR-S37); nhan vien thay tu khi da gan xe
function orderViewFor(u, o) {
  const v = orderView(o); const veh = o.vehicleId && db.vehicles[o.vehicleId];
  const show = u.role === 'CUSTOMER' ? HANDED_OVER.includes(o.status) : true;
  if (!show) v.vehicleId = null;
  v.vehicle = show && veh ? { plate: veh.plate, modelName: db.models[o.modelId].name } : null;
  // Mã biên bản của đơn (C-60, Mục 19.28): bản mới nhất chưa bị hủy; khách chỉ nhận mã khi biên bản đã gửi cho họ xem.
  const inspIds = (type) => { const l = Object.values(db.inspections).filter((i) => i.orderId === o.id && i.type === type && i.status !== 'VOIDED' && (u.role !== 'CUSTOMER' || ['RECORDED', 'CONFIRMED', 'COMPARED'].includes(i.status))); return l.length ? l[l.length - 1].id : null; };
  v.handoverInspectionId = inspIds('HANDOVER'); v.returnInspectionId = inspIds('RETURN');
  if (u.role !== 'CUSTOMER') { const cu = Object.values(USERS).find((x) => x.id === o.customerId); v.customerName = cu ? cu.name : null; const rb = o.returnedBy && Object.values(USERS).find((x) => x.id === o.returnedBy); v.returnedByName = o.returnedByName || null; v.receivedByName = rb ? rb.name : null; if (['NVVH', 'ROM'].includes(u.role)) v.customerPhone = cu ? cu.phone || null : null; }
  if (['NVVH', 'ROM'].includes(u.role)) { const risk = riskOf(Object.values(USERS).find((x) => x.id === o.customerId)); if (risk !== undefined) v.customerRisk = risk; }
  return { ...v, allowedActions: orderActions(u, o) };
}

// ---------------------------------------------------------------- hang doi giu lich (BR-S35)
// Moi mau xe mot hang doi FIFO, xu ly tuan tu -> hai yeu cau dong thoi khong the cung giu mot xe.
function enqueue(modelId, job) {
  (queues[modelId] ||= []).push(job);
  if (queues[modelId].length === 1) setTimeout(() => runQueue(modelId), WORKER_DELAY_MS);
}
function runQueue(modelId) {
  const q = queues[modelId]; if (!q || !q.length) return;
  const job = q[0];
  try { job(); } finally {
    q.shift();
    if (q.length) setTimeout(() => runQueue(modelId), WORKER_DELAY_MS);
  }
}
function overlaps(vehicleId, from, to) {
  return db.holds.some((h) => h.active && h.vehicleId === vehicleId && h.from < to && from < h.to);
}
function findFreeVehicle(modelId, branchId, from, to) {
  return Object.values(db.vehicles).find((v) => v.modelId === modelId && v.branchId === branchId && !overlaps(v.id, from, to));
}
function suggestions(modelId, branchId, from, to) {
  if (db.policy.RP02_ENABLED.value !== 1) return [];                 // RP-02 tat: khong goi y mau xe
  const type = db.models[modelId].type;
  return Object.values(db.models).filter((m) => m.id !== modelId && m.type === type && findFreeVehicle(m.id, branchId, from, to))
    .map((m) => ({ vehicleModelId: m.id, name: m.name, dailyRate: m.dailyRate }));
}
function processBooking(reqRec) {
  const b = reqRec.body; reqRec.status = 'PROCESSING';
  const from = new Date(b.pickupAt).getTime(); const to = new Date(b.returnAt).getTime() + BUFFER_H * 3600e3;
  const customer = Object.values(USERS).find((u) => u.id === b.customerId);
  const selfService = reqRec.actor.role === 'CUSTOMER';
  const pending = db.policy.RP02_ENABLED.value === 1 && customer.risk > db.policy.THETA.value;            // R01 ap dung cho moi kenh dat, ke ca don tao ho tai quay
  const veh = pending ? null : findFreeVehicle(b.vehicleModelId, b.pickupBranchId, from, to);
  if (!pending && !veh) {
    reqRec.status = 'REJECTED';
    reqRec.result = { reason: 'NO_VEHICLE_AVAILABLE', suggestions: suggestions(b.vehicleModelId, b.pickupBranchId, from, to) };
    return;
  }
  const m = db.models[b.vehicleModelId];
  const o = {
    id: nid('DT'), createdAt: now().toISOString(), customerId: b.customerId, channel: selfService ? 'ONLINE' : 'COUNTER', createdBy: reqRec.actor.id,
    modelId: m.id, vehicleId: veh ? veh.id : null, pickupBranchId: b.pickupBranchId, returnBranchId: b.returnBranchId,
    pickupAt: b.pickupAt, returnAt: b.returnAt, version: 1, contractAccepted: false, documentsVerified: false,
    priceSnapshot: snapshotFor(m, b.pickupAt, b.returnAt),
  };
  db.orders[o.id] = o;
  if (pending) {
    o.status = 'PENDING_APPROVAL'; audit('RentalOrder', o.id, 'R01', null, o.status, 'SYSTEM');
  } else {
    o.status = 'CONFIRMED';
    o.holdExpiresAt = selfService ? new Date(now().getTime() + P_MINUTES * 60e3).toISOString() : null;
    db.holds.push({ vehicleId: veh.id, orderId: o.id, from, to, active: true });
    const d = { id: nid('DEP'), orderId: o.id, status: 'PENDING', amount: m.deposit, version: 1 };
    d.txnRef = `TXN-${d.id}`; db.deposits[d.id] = d; o.depositId = d.id;
    audit('RentalOrder', o.id, 'R02', null, 'CONFIRMED', 'SYSTEM');
    audit('Deposit', d.id, 'D01', null, 'PENDING', 'SYSTEM');
    notify(b.customerId, `Đơn ${o.id} đã được xác nhận, vui lòng ký hợp đồng và đặt cọc`, `/don/${o.id}/hop-dong`);
  }
  reqRec.status = 'SUCCEEDED'; reqRec.result = { rentalOrderId: o.id, orderStatus: o.status };
}

// Tac vu dinh thoi: huy don het han giu cho tam ma coc chua HELD (BR-S36)
function runScheduler() {
  const out = [];
  for (const o of Object.values(db.orders)) {
    const d = db.deposits[o.depositId];
    if (o.status === 'CONFIRMED' && o.holdExpiresAt && new Date(o.holdExpiresAt) < now() && d && d.status === 'PENDING') {
      o.status = 'CANCELLED'; o.version++; o.cancelReason = 'HOLD_EXPIRED';
      db.holds.filter((h) => h.orderId === o.id).forEach((h) => (h.active = false));
      d.status = 'CANCELLED'; d.version++;
      audit('RentalOrder', o.id, 'R05', 'CONFIRMED', 'CANCELLED', 'SCHEDULER (het han giu cho, BR-S36)');
      audit('Deposit', d.id, 'D11', 'PENDING', 'CANCELLED', 'SCHEDULER');
      out.push(o.id);
    }
  }
  return out;
}

// ---------------------------------------------------------------- VNPay
function vnpSign(params) {
  const data = Object.keys(params).filter((k) => k.startsWith('vnp_') && k !== 'vnp_SecureHash' && k !== 'vnp_SecureHashType')
    .sort().map((k) => `${k}=${encodeURIComponent(params[k]).replace(/%20/g, '+')}`).join('&');
  return crypto.createHmac('sha512', vnpSecret()).update(data).digest('hex');
}
function ipn(q) {
  const rsp = (RspCode, Message) => ({ RspCode, Message });
  try {
    if (!q.vnp_SecureHash || q.vnp_SecureHash.toLowerCase() !== vnpSign(q)) return rsp('97', 'Invalid signature');
    const di = Object.values(db.intents).find((x) => x.txnRef === q.vnp_TxnRef && x.purpose === 'DEBT');
    if (di) {                                              // thanh toan cong no (D12, D14)
      if (Number(q.vnp_Amount) !== di.amount * 100) return rsp('04', 'Invalid amount');
      if (di.status !== 'PENDING') return rsp('02', 'Order already confirmed');
      const okd = q.vnp_ResponseCode === '00';
      db.payments.push({ id: nid('PAY'), txnRef: q.vnp_TxnRef, gatewayTxn: q.vnp_TransactionNo, amount: di.amount, success: okd, at: now().toISOString() });
      if (!okd) { di.status = 'FAILED'; return rsp('00', 'Confirm Success'); }
      const r2 = dom.payDebt(db.orders[di.orderId], di.amount, 'VNPAY');
      di.status = r2.ok ? 'SUCCEEDED' : 'REFUNDING';
      if (r2.ok) notify(db.orders[di.orderId].customerId, `Đã nhận ${di.amount.toLocaleString('vi-VN')} đ thanh toán công nợ đơn ${di.orderId}`, `/don/${di.orderId}`);
      return rsp('00', 'Confirm Success');
    }
    const d = Object.values(db.deposits).find((x) => x.txnRef === q.vnp_TxnRef);
    if (!d) return rsp('01', 'Order not found');
    if (Number(q.vnp_Amount) !== d.amount * 100) return rsp('04', 'Invalid amount');   // VNPay gui so tien x100
    if (db.payments.some((p) => p.txnRef === q.vnp_TxnRef && p.success)) return rsp('02', 'Order already confirmed');
    const ok = q.vnp_ResponseCode === '00';
    const pay = { id: nid('PAY'), txnRef: q.vnp_TxnRef, gatewayTxn: q.vnp_TransactionNo, amount: d.amount, success: ok, at: now().toISOString() };
    db.payments.push(pay);
    const it = Object.values(db.intents).find((x) => x.txnRef === q.vnp_TxnRef && x.status === 'PENDING');
    if (it) it.status = ok ? 'SUCCEEDED' : 'FAILED';
    if (!ok) return rsp('00', 'Confirm Success');
    if (d.status === 'CANCELLED') {
      // Thanh toan den sau khi don da huy: van ghi nhan, tao yeu cau hoan toan bo (BR-S36)
      const r = { id: nid('RF'), paymentId: pay.id, orderId: d.orderId, amount: d.amount, reason: 'LATE_PAYMENT_AFTER_CANCEL', channel: 'VNPAY', status: 'PENDING', requestedAt: now().toISOString() };
      db.refunds.push(r); if (it) it.status = 'REFUNDING';
      audit('Deposit', d.id, '-', 'CANCELLED', 'CANCELLED', `VNPAY (ghi nhan muon, tao hoan tien ${r.id})`);
      return rsp('00', 'Confirm Success');
    }
    const from = d.status; d.status = 'HELD'; d.version++; d.paidVia = 'VNPAY';
    const o = db.orders[d.orderId]; o.version++; o.holdExpiresAt = null;
    audit('Deposit', d.id, 'D02', from, 'HELD', 'VNPAY');
    notify(o.customerId, `Đã nhận tiền cọc đơn ${o.id}`, `/don/${o.id}`);
    return rsp('00', 'Confirm Success');
  } catch (e) { return rsp('99', 'Unknown error'); }
}

// ---------------------------------------------------------------- router
async function handle(req, res) {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const p = url.pathname; const m = req.method;
  let r;
  // ---- CORS (trinh duyet o cong khac, vi du Vite 5173) -- cookie refresh can Allow-Credentials
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Access-Control-Allow-Credentials', 'true'); res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Expose-Headers', 'ETag, Location, Retry-After, Idempotent-Replayed');
  }
  if (m === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, If-Match, Idempotency-Key, Last-Event-ID', 'Access-Control-Max-Age': '600' });
    return res.end();
  }


  // ---- tien ich chi dung cho demo (khong thuoc API thiet ke)
  if (m === 'POST' && p === '/demo/reset') { seed(); return send(res, 200, { ok: true }); }
  if (m === 'POST' && p === '/demo/ai/outage') { db.aiOutage = url.searchParams.get('enabled') !== 'false'; return send(res, 200, { aiOutage: db.aiOutage }); }   // RP-01 khong phan hoi: de xuat chi con muc nen
  if (m === 'POST' && p === '/demo/clock/advance') {
    clockOffsetMs += Number(url.searchParams.get('minutes') || 0) * 60e3;
    const cancelled = runScheduler(); return send(res, 200, { now: now().toISOString(), cancelledByScheduler: cancelled, events: dom.schedule() });
  }
  if (m === 'POST' && (r = p.match(/^\/demo\/rental-orders\/([\w-]+)\/verify-documents$/))) {
    const o = db.orders[r[1]]; if (!o) return problem(res, 404, null, 'Không có đơn');
    o.documentsVerified = true; o.version++; return send(res, 200, orderView(o));
  }
  if (m === 'POST' && (r = p.match(/^\/demo\/scenarios\/([\w-]+)$/))) {      // dung san du lieu o trang thai can thu giao dien
    const fn = H.demo[r[1]]; if (!fn) return problem(res, 404, null, `Không có kịch bản ${r[1]}; có: ${Object.keys(H.demo).join(', ')}`);
    return send(res, 201, await fn(await readBody(req) || {}));
  }
  if (m === 'GET' && p === '/demo/vnpay/sign') {
    const q = Object.fromEntries(url.searchParams); return send(res, 200, { vnp_SecureHash: vnpSign(q) });
  }

  // ---- Kho tep gia lap: GET tra anh mau 1x1 (mock khong luu noi dung that) khi URL ky con han
  if (m === 'GET' && (r = p.match(/^\/demo\/storage\/([\w-]+)$/))) {
    const f = db.files[r[1]]; const exp = Date.parse(url.searchParams.get('exp'));
    if (!f || f.status !== 'UPLOADED' || !(exp > now().getTime())) return problem(res, 403, 'FORBIDDEN', 'URL xem tệp không hợp lệ hoặc đã hết hạn');
    res.writeHead(200, { 'Content-Type': 'image/png', 'Access-Control-Allow-Origin': '*' });
    return res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
  }
  // ---- Kho tep gia lap: PUT tai tep len URL ky so ma POST /uploads da cap
  if (m === 'PUT' && (r = p.match(/^\/demo\/storage\/([\w-]+)$/))) {
    const f = db.files[r[1]]; let n = 0; for await (const c of req) n += c.length;
    if (!f || new Date(f.expiresAt) < now()) return problem(res, 403, 'FORBIDDEN', 'URL tải tệp không hợp lệ hoặc đã hết hạn');
    f.status = 'UPLOADED'; f.uploadedBytes = n; return send(res, 200, { fileId: f.id, status: f.status, bytes: n });
  }
  // ---- Trang VNPay gia lap: chon ket qua, goi IPN noi bo roi chuyen ve returnUrl
  if (m === 'GET' && p === '/demo/vnpay/pay') {
    const it = db.intents[url.searchParams.get('paymentId')]; if (!it) return problem(res, 404, null, 'Không có lệnh thanh toán');
    const result = url.searchParams.get('result');
    if (!result) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      const l = (r2, t) => `<p><a href="?paymentId=${it.id}&result=${r2}">${t}</a></p>`;
      return res.end(`<!doctype html><meta charset="utf-8"><title>VNPay giả lập</title><h2>VNPay giả lập</h2><p>Lệnh ${it.id}, ${it.amount.toLocaleString('vi-VN')} đ</p>`
        + l('success', 'Thanh toán thành công') + l('fail', 'Thanh toán thất bại') + l('abandon', 'Đóng cửa sổ (IPN chưa về)'));
    }
    const code = result === 'success' ? '00' : '24';
    if (result !== 'abandon') {
      const q = { vnp_TxnRef: it.txnRef, vnp_Amount: String(it.amount * 100), vnp_ResponseCode: code, vnp_TransactionNo: 'GW' + Date.now() };
      q.vnp_SecureHash = vnpSign(q); ipn(q);
    }
    const back = new URL(it.returnUrl); back.searchParams.set('paymentId', it.id); back.searchParams.set('vnp_ResponseCode', result === 'abandon' ? '24' : code);
    res.writeHead(302, { Location: back.toString() }); return res.end();
  }
  // ---- Ho tro demo xac thuc: token dat lai mat khau (thay cho email), phat hanh phien ban dieu khoan moi
  if (m === 'GET' && p === '/demo/password-reset-token') {
    const k = (url.searchParams.get('identifier') || '').toLowerCase();
    const e = Object.entries(db.resetTokens).filter(([, v]) => v.identifier === k).pop();
    return e ? send(res, 200, { token: e[0], expiresAt: new Date(e[1].expiresAt).toISOString() }) : problem(res, 404, null, 'Chưa có yêu cầu đặt lại mật khẩu');
  }
  if (m === 'POST' && p === '/demo/terms/publish') {
    const old = currentTerms(); old.status = 'SUPERSEDED';
    const ver = '2.' + (Number(old.version.split('.')[1]) + 1);
    db.terms['TV-' + ver] = { id: 'TV-' + ver, kind: 'RENTAL_TERMS', version: ver, status: 'CURRENT', effectiveFrom: now().toISOString().slice(0, 10), content: `Điều khoản phiên bản ${ver} (phát hành nhanh cho bản demo).`, createdBy: 'DEMO', createdAt: now().toISOString(), publishedBy: 'DEMO', publishedAt: now().toISOString(), rev: 1 };
    audit('TermsVersion', 'TV-' + ver, '-', old.version, ver, 'DEMO'); return send(res, 200, db.terms['TV-' + ver]);
  }

  // ---- IPN do VNPay goi, khong dung JWT
  if (m === 'GET' && p === `${BASE}/payments/vnpay/ipn`) return send(res, 200, ipn(Object.fromEntries(url.searchParams)));

  if (!p.startsWith(BASE)) return problem(res, 404, null, 'Khong co duong dan nay');
  const path = p.slice(BASE.length);

  // ---- Dinh danh (cong khai): dang ky, dang nhap, lam moi phien, quen mat khau
  if (m === 'POST' && path === '/auth/login') {
    const b = await readBody(req);
    const errs = []; if (!b || !b.identifier) errs.push({ field: 'identifier', code: 'REQUIRED' }); if (!b || !b.password) errs.push({ field: 'password', code: 'REQUIRED' });
    if (errs.length) return invalid(res, errs);
    const fk = String(b.identifier).trim().toLowerCase(); const t = now().getTime();
    const f = (db.loginFails[fk] ||= { count: 0, last: 0, lockedUntil: 0 });
    if (f.lockedUntil && f.lockedUntil <= t) { f.count = 0; f.lockedUntil = 0; }
    const lockedRes = () => problem(res, 403, 'ACCOUNT_LOCKED', 'Tài khoản bị khóa tạm thời do đăng nhập sai nhiều lần', { lockedUntil: new Date(f.lockedUntil).toISOString(), headers: { 'Retry-After': String(Math.max(1, Math.ceil((f.lockedUntil - t) / 1000))) } });
    if (f.lockedUntil > t) return lockedRes();
    if (f.count >= 5) {                                   // tu lan sai thu 5: cho tang dan 5, 10, 15... giay
      const wait = 5 * (f.count - 4) * 1000;
      if (t < f.last + wait) return problem(res, 429, 'RATE_LIMITED', 'Đăng nhập sai nhiều lần, vui lòng thử lại sau', { headers: { 'Retry-After': String(Math.ceil((f.last + wait - t) / 1000)) } });
    }
    const u = findAccountByIdentifier(b.identifier); const acc = u && db.accounts[u.id];
    let ok = !!acc && acc.password === b.password;
    if (ok && b.audience && b.audience !== audOf(u)) ok = false;       // token khach khong dung cho API noi bo va nguoc lai
    if (!ok) {
      f.count++; f.last = t;
      if (f.count >= 10) { f.lockedUntil = t + 15 * 60e3; return lockedRes(); }
      return problem(res, 401, 'UNAUTHENTICATED', 'Thông tin đăng nhập không đúng');
    }
    if (acc.locked) return problem(res, 403, 'ACCOUNT_LOCKED', 'Tài khoản đã bị khóa, vui lòng liên hệ cơ sở');
    delete db.loginFails[fk]; acc.lastLoginAt = now().toISOString();
    const { at, rt } = issueSession(u);
    return send(res, 200, { accessToken: at, tokenType: 'Bearer', expiresIn: ACCESS_TTL_S, aud: audOf(u), activeRole: rolesOf(u)[0], user: publicUser(u) }, { 'Set-Cookie': refreshCookie(rt) });
  }
  if (m === 'POST' && path === '/auth/refresh') {
    const rt = cookieOf(req, 'refresh_token'); const rec = rt && db.refresh[rt];
    const clear = { 'Set-Cookie': refreshCookie('', 0) };
    if (!rec || rec.expiresAt <= now().getTime()) return problem(res, 401, 'UNAUTHENTICATED', 'Phiên đăng nhập đã hết hạn', { headers: clear });
    delete db.refresh[rt];                                // xoay vong: moi refresh token dung mot lan
    const u = USERS[rec.userKey]; if (db.accounts[u.id].locked) return problem(res, 401, 'UNAUTHENTICATED', 'Tài khoản đã bị khóa', { headers: clear });
    const { at, rt: n } = issueSession(u, rec.activeRole || null);
    return send(res, 200, { accessToken: at, tokenType: 'Bearer', expiresIn: ACCESS_TTL_S, aud: audOf(u), activeRole: rec.activeRole || rolesOf(u)[0] }, { 'Set-Cookie': refreshCookie(n) });
  }
  if (m === 'POST' && path === '/auth/logout') {
    const rt = cookieOf(req, 'refresh_token'); if (rt) delete db.refresh[rt];
    delete db.sessions[(req.headers.authorization || '').replace(/^Bearer\s+/i, '')];
    res.writeHead(204, { 'Set-Cookie': refreshCookie('', 0) }); return res.end();
  }
  if (m === 'POST' && path === '/auth/switch-role') {                // NB-00c: chon phan he khi kiem nhiem
    const uu = auth(req, res); if (!uu) return;
    const b = await readBody(req) || {}; const roles = rolesOf(uu);
    if (!roles.includes(b.role)) return problem(res, 403, 'FORBIDDEN', 'Tài khoản không có vai trò này', { code: 'ROLE_NOT_ASSIGNED', roles });
    const t = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (db.sessions[t]) db.sessions[t].activeRole = b.role; else db.activeRole[t] = b.role;
    const rt = cookieOf(req, 'refresh_token'); if (rt && db.refresh[rt]) db.refresh[rt].activeRole = b.role;   // lam moi phien khong mat phan he
    return send(res, 200, { activeRole: b.role, roles, aud: audOf(uu) });
  }
  if (m === 'POST' && path === '/auth/register') {
    const b = await readBody(req) || {}; const errs = [];
    if (typeof b.fullName !== 'string' || b.fullName.trim().length < 2) errs.push({ field: 'fullName', code: 'REQUIRED' });
    if (!/^0\d{9}$/.test(normPhone(b.phone))) errs.push({ field: 'phone', code: 'INVALID_FORMAT' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email || '')) errs.push({ field: 'email', code: 'INVALID_FORMAT' });
    errs.push(...passwordErrors(b.password));
    if (!b.termsVersion) errs.push({ field: 'termsVersion', code: 'REQUIRED' });
    if (errs.length) return invalid(res, errs);
    if (b.termsVersion !== currentTerms().version) return problem(res, 422, 'GUARD_FAILED', 'Phiên bản điều khoản không còn hiện hành', { errors: [{ code: 'TERMS_VERSION_OUTDATED', target: 'termsVersion', currentTermsVersion: currentTerms().version }] });
    if (findAccountByIdentifier(b.email) || findAccountByIdentifier(b.phone)) return problem(res, 409, 'ACCOUNT_ALREADY_EXISTS', 'Email hoặc số điện thoại đã được dùng');
    const id = `KH-${Object.values(USERS).filter((x) => x.role === 'CUSTOMER').length + 1}`;
    USERS['acct-' + id] = { id, role: 'CUSTOMER', name: b.fullName.trim(), risk: 0.10, isNew: true, email: b.email.trim(), phone: normPhone(b.phone) };
    db.accounts[id] = { userKey: 'acct-' + id, password: b.password, locked: false, version: 1, createdAt: now().toISOString(), lastLoginAt: null };
    for (const c of CONSENT_PURPOSES) if (c.required || (Array.isArray(b.consents) && b.consents.includes(c.purpose))) recordConsent(id, c.purpose);
    return send(res, 201, { id, status: 'ACTIVE' }, { Location: `${BASE}/me` });
  }
  if (m === 'POST' && path === '/auth/password-reset') {            // luon 202, khong tiet lo tai khoan co ton tai hay khong
    const b = await readBody(req) || {}; const ident = String(b.identifier || b.email || '').trim().toLowerCase();
    if (!ident) return invalid(res, [{ field: 'identifier', code: 'REQUIRED' }]);
    const u = findAccountByIdentifier(ident);
    if (u) db.resetTokens['pr_' + crypto.randomBytes(12).toString('hex')] = { identifier: ident, userKey: userKeyOf(u), expiresAt: now().getTime() + 30 * 60e3 };
    return send(res, 202, {});
  }
  if (m === 'POST' && path === '/auth/password-reset/confirm') {
    const b = await readBody(req) || {}; const tk = db.resetTokens[b.token];
    if (!tk || tk.expiresAt <= now().getTime()) return invalid(res, [{ field: 'token', code: 'INVALID_OR_EXPIRED' }], 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn');
    const pe = passwordErrors(b.newPassword, 'newPassword'); if (pe.length) return invalid(res, pe);
    const u = USERS[tk.userKey]; db.accounts[u.id].password = b.newPassword; db.accounts[u.id].version++;
    delete db.resetTokens[b.token];
    for (const [k, v] of Object.entries(db.refresh)) if (v.userKey === tk.userKey) delete db.refresh[k];
    db.loginFails = {}; res.writeHead(204); return res.end();
  }

  // ---- Doc cong khai (khong can dang nhap): tim xe, mau xe, bang gia, chi nhanh, tham so hien thi, dieu khoan
  const isPublic = m === 'GET' && /^\/(availability|vehicle-models(\/[\w-]+)?|price-lists|branches(\/[\w-]+)?|policy-parameters(\/[\w-]+)?|terms-versions(\/[\w.-]+)?)$/.test(path);
  const u = isPublic && !req.headers.authorization ? null : auth(req, res);
  if (!u && (!isPublic || req.headers.authorization)) return;

  // ---- Ho so ca nhan: GET/PATCH /me, doi mat khau, dong y du lieu ca nhan
  if (path === '/me' && (m === 'GET' || m === 'PATCH')) {
    const acc = db.accounts[u.id];
    if (m === 'GET') return send(res, 200, publicUser(u), { ETag: etag(acc) });
    if (checkIfMatch(req, res, acc, () => publicUser(u))) return;
    const b = await readBody(req) || {}; const errs = [];
    if (b.fullName !== undefined && (typeof b.fullName !== 'string' || b.fullName.trim().length < 2)) errs.push({ field: 'fullName', code: 'REQUIRED' });
    if (u.role === 'CUSTOMER') {
      if (b.phone !== undefined && !/^0\d{9}$/.test(normPhone(b.phone))) errs.push({ field: 'phone', code: 'INVALID_FORMAT' });
      if (b.email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)) errs.push({ field: 'email', code: 'INVALID_FORMAT' });
    } else if (b.phone !== undefined || b.email !== undefined) errs.push({ field: b.email !== undefined ? 'email' : 'phone', code: 'NOT_EDITABLE' });
    if (errs.length) return invalid(res, errs);
    for (const k of ['phone', 'email']) {
      if (b[k] === undefined) continue; const other = findAccountByIdentifier(b[k]);
      if (other && other !== u) return problem(res, 409, 'ACCOUNT_ALREADY_EXISTS', 'Email hoặc số điện thoại đã được dùng');
    }
    if (b.fullName !== undefined) u.name = b.fullName.trim();
    if (b.phone !== undefined) u.phone = normPhone(b.phone);
    if (b.email !== undefined) u.email = b.email.trim();
    acc.version++; return send(res, 200, publicUser(u), { ETag: etag(acc) });
  }
  if (m === 'POST' && path === '/me/password') {
    const b = await readBody(req) || {}; const acc = db.accounts[u.id];
    const pe = passwordErrors(b.newPassword, 'newPassword'); if (!b.currentPassword) pe.push({ field: 'currentPassword', code: 'REQUIRED' });
    if (pe.length) return invalid(res, pe);
    if (acc.password !== b.currentPassword) return problem(res, 422, 'GUARD_FAILED', 'Mật khẩu hiện tại không đúng', { errors: [{ code: 'CURRENT_PASSWORD_INCORRECT', target: 'currentPassword' }] });
    acc.password = b.newPassword; acc.version++;
    for (const [k, v] of Object.entries(db.refresh)) if (v.userKey === acc.userKey) delete db.refresh[k];
    res.writeHead(204); return res.end();
  }
  if (path === '/me/consents' || /^\/me\/consents\/[\w-]+\/withdraw$/.test(path)) {
    if (u.role !== 'CUSTOMER') return problem(res, 403, 'FORBIDDEN', 'Chỉ khách hàng có mục đồng ý dữ liệu cá nhân');
    if (m === 'GET' && path === '/me/consents') {
      const items = consentView(u.id);
      return send(res, 200, { items, meta: { currentTermsVersion: currentTerms().version, requiresAction: items.some((c) => c.needsReaccept || (c.required && !c.accepted)) } });
    }
    if (m === 'POST' && path === '/me/consents') {
      const b = await readBody(req) || {}; const list = Array.isArray(b.purposes) ? b.purposes : b.purpose ? [b.purpose] : [];
      const bad = list.filter((x) => !CONSENT_PURPOSES.some((c) => c.purpose === x));
      if (!list.length || bad.length) return invalid(res, [{ field: 'purpose', code: list.length ? 'UNKNOWN_PURPOSE' : 'REQUIRED' }]);
      if (b.termsVersion !== currentTerms().version) return problem(res, 422, 'GUARD_FAILED', 'Phiên bản điều khoản không còn hiện hành', { errors: [{ code: 'TERMS_VERSION_OUTDATED', target: 'termsVersion', currentTermsVersion: currentTerms().version }] });
      list.forEach((x) => recordConsent(u.id, x));
      return send(res, 200, { items: consentView(u.id).filter((c) => list.includes(c.purpose)) });
    }
    if (m === 'POST') {
      const purpose = path.split('/')[3]; const c = consentView(u.id).find((x) => x.purpose === purpose);
      if (!c) return problem(res, 404, null, 'Không có mục đồng ý này');
      if (!c.accepted) return problem(res, 409, 'INVALID_TRANSITION', 'Mục này chưa được đồng ý hoặc đã rút lại');
      const active = Object.values(db.orders).filter((o) => o.customerId === u.id && ['CONFIRMED', 'PENDING_APPROVAL', 'IN_PROGRESS', 'OVERDUE'].includes(o.status));
      if (c.required && active.length) return problem(res, 422, 'GUARD_FAILED', 'Không rút được sự đồng ý bắt buộc khi còn đơn hiệu lực', { errors: [{ code: 'ACTIVE_ORDERS_EXIST', target: 'rentalOrder', orderIds: active.map((o) => o.id) }] });
      db.consents[u.id][purpose].withdrawnAt = now().toISOString();
      return send(res, 200, consentView(u.id).find((x) => x.purpose === purpose));
    }
  }

  // ---- Chi nhanh, mau xe, bang gia (doc cong khai; ghi theo vai tro)
  const modelView = (x) => ({ id: x.id, name: x.name, type: x.type, seats: x.seats, fuel: x.fuel, transmission: x.transmission, dailyRate: x.dailyRate, hourlyRate: x.hourlyRate || defaultHourlyRate(x.dailyRate), depositAmount: x.deposit, version: x.version });
  const branchView = (b, staff) => {                                  // HT-04: ROM phụ trách và số xe chỉ trả cho nhân viên
    const base = { ...b, etag: etag(b) }; if (!staff) return base;
    const managers = Object.values(USERS).filter((x) => hasRole(x, 'ROM') && (x.branches || []).includes(b.id)).map((x) => ({ id: x.id, staffCode: x.staffCode || x.id, fullName: x.name, phone: x.phone || null }));
    return { ...base, managers, vehicleCount: Object.values(db.vehicles).filter((v) => v.branchId === b.id && v.status !== 'RETIRED').length };
  };
  if (m === 'GET' && (r = path.match(/^\/branches\/([\w-]+)$/))) {
    const br = db.branches[r[1]]; if (!br || (br.status !== 'ACTIVE' && !(u && u.role !== 'CUSTOMER'))) return problem(res, 404, 'NOT_FOUND', 'Không có chi nhánh');
    return send(res, 200, branchView(br, u && u.role !== 'CUSTOMER'), { ETag: etag(br) });
  }
  if (path === '/branches') {
    if (m === 'GET') return send(res, 200, { items: Object.values(db.branches).filter((b) => b.status === 'ACTIVE' || (u && !['CUSTOMER'].includes(u.role))).map((b) => branchView(b, u && u.role !== 'CUSTOMER')), meta: { total: Object.keys(db.branches).length } });
    if (m === 'POST') {
      if (u.role !== 'IT_ADMIN') return problem(res, 403, 'FORBIDDEN', 'Chỉ IT Admin tạo chi nhánh');
      const b = await readBody(req) || {}; if (!b.name || !b.address) return invalid(res, [{ field: b.name ? 'address' : 'name', code: 'REQUIRED' }]);
      const id = 'CN-' + String(Object.keys(db.branches).length + 1).padStart(2, '0');
      db.branches[id] = { id, name: b.name, address: b.address, openHours: b.openHours || '07:00-21:00', status: 'INACTIVE', version: 1 };
      return send(res, 201, branchView(db.branches[id], true), { ETag: etag(db.branches[id]) });
    }
  }
  if (m === 'PATCH' && (r = path.match(/^\/branches\/([\w-]+)$/))) {
    if (u.role !== 'IT_ADMIN') return problem(res, 403, 'FORBIDDEN', 'Chỉ IT Admin sửa chi nhánh');
    const br = db.branches[r[1]]; if (!br) return problem(res, 404, null, 'Không có chi nhánh');
    if (checkIfMatch(req, res, br, () => br)) return;
    const b = await readBody(req) || {};
    if (b.status !== undefined && !['ACTIVE', 'INACTIVE'].includes(b.status)) return invalid(res, [{ field: 'status', code: 'INVALID_VALUE' }]);
    if (b.status === 'ACTIVE' && br.status !== 'ACTIVE' && !Object.values(USERS).some((x) => hasRole(x, 'ROM') && (x.branches || []).includes(br.id) && !db.accounts[x.id]?.locked))
      return problem(res, 422, 'GUARD_FAILED', 'Chi nhánh chưa có quản lý vận hành', { errors: [{ code: 'BRANCH_WITHOUT_MANAGER', target: 'managers' }] });
    for (const k of ['name', 'address', 'openHours', 'status']) if (b[k] !== undefined) br[k] = b[k];
    br.version++; return send(res, 200, branchView(br, true), { ETag: etag(br) });
  }
  if (path === '/vehicle-models' || /^\/vehicle-models\/[\w-]+$/.test(path)) {
    if (m === 'GET' && path === '/vehicle-models') {
      const type = url.searchParams.get('type'); const bid = url.searchParams.get('branchId');
      let list = Object.values(db.models).filter((x) => (!type || x.type === type) && (!bid || Object.values(db.vehicles).some((v) => v.modelId === x.id && v.branchId === bid)));
      return send(res, 200, { items: list.map(modelView), meta: { total: list.length } });
    }
    if (m === 'GET') { const x = db.models[path.split('/')[2]]; return x ? send(res, 200, modelView(x), { ETag: etag(x) }) : problem(res, 404, null, 'Không có mẫu xe'); }
    if (!['ROM'].includes(u.role)) return problem(res, 403, 'FORBIDDEN', 'Chỉ ROM quản lý mẫu xe');
    const b = await readBody(req) || {};
    const num = (k) => Number.isInteger(b[k]) && b[k] > 0;
    if (m === 'POST') {
      const errs = []; if (!b.name) errs.push({ field: 'name', code: 'REQUIRED' }); if (!b.type) errs.push({ field: 'type', code: 'REQUIRED' }); else if (!VEHICLE_TYPES.includes(b.type)) errs.push({ field: 'type', code: 'INVALID_VALUE' });
      if (!num('dailyRate')) errs.push({ field: 'dailyRate', code: 'INVALID_VALUE' }); if (!num('depositAmount')) errs.push({ field: 'depositAmount', code: 'INVALID_VALUE' });
      if (errs.length) return invalid(res, errs);
      const id = b.name.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '');
      if (db.models[id]) return problem(res, 409, 'MODEL_ALREADY_EXISTS', 'Mẫu xe đã tồn tại');
      db.models[id] = { id, name: b.name, type: b.type, seats: b.seats || 5, fuel: b.fuel || 'XANG', transmission: b.transmission || 'AT', dailyRate: b.dailyRate, hourlyRate: Number.isInteger(b.hourlyRate) && b.hourlyRate > 0 ? b.hourlyRate : defaultHourlyRate(b.dailyRate), deposit: b.depositAmount, version: 1 };
      return send(res, 201, modelView(db.models[id]), { ETag: etag(db.models[id]) });
    }
    if (m === 'PATCH') {
      const x = db.models[path.split('/')[2]]; if (!x) return problem(res, 404, null, 'Không có mẫu xe');
      if (checkIfMatch(req, res, x, () => modelView(x))) return;
      for (const k of ['name', 'type', 'seats', 'fuel', 'transmission']) if (b[k] !== undefined) x[k] = b[k];
      if (b.dailyRate !== undefined) { if (!num('dailyRate')) return invalid(res, [{ field: 'dailyRate', code: 'INVALID_VALUE' }]); x.dailyRate = b.dailyRate; }
      if (b.depositAmount !== undefined) { if (!num('depositAmount')) return invalid(res, [{ field: 'depositAmount', code: 'INVALID_VALUE' }]); x.deposit = b.depositAmount; }
      x.version++; return send(res, 200, modelView(x), { ETag: etag(x) });
    }
  }
  const priceListView = () => ({ ...db.priceList, items: Object.values(db.models).map((x) => ({ vehicleModelId: x.id, dailyRate: x.dailyRate, hourlyRate: x.hourlyRate || defaultHourlyRate(x.dailyRate), depositAmount: x.deposit })) });
  if (path === '/price-lists' || /^\/price-lists\/[\w-]+$/.test(path)) {
    if (m === 'GET') return send(res, 200, { items: [priceListView()], meta: { total: 1 } }, { ETag: etag(db.priceList) });
    if (u.role !== 'ROM') return problem(res, 403, 'FORBIDDEN', 'Chỉ ROM sửa bảng giá');
    if (m === 'PATCH' && path === '/price-lists' ) return problem(res, 404, null, 'Thiếu mã bảng giá');
    if (m === 'PATCH' && path.split('/')[2] !== db.priceList.id) return problem(res, 404, null, 'Không có bảng giá');
    if (m === 'PATCH' && checkIfMatch(req, res, db.priceList, priceListView)) return;
    if (m === 'POST' || m === 'PATCH') {
      const b = await readBody(req) || {}; const items = Array.isArray(b.items) ? b.items : [];
      const errs = [];
      items.forEach((it, i) => { if (!db.models[it.vehicleModelId]) errs.push({ field: `items[${i}].vehicleModelId`, code: 'UNKNOWN' });
        for (const k of ['dailyRate', 'depositAmount']) if (!Number.isInteger(it[k]) || it[k] <= 0) errs.push({ field: `items[${i}].${k}`, code: 'INVALID_VALUE' });
          if (it.hourlyRate !== undefined && (!Number.isInteger(it.hourlyRate) || it.hourlyRate <= 0)) errs.push({ field: `items[${i}].hourlyRate`, code: 'INVALID_VALUE' }); });
      if (!items.length) errs.push({ field: 'items', code: 'REQUIRED' });
      if (errs.length) return invalid(res, errs);
      for (const it of items) { const x = db.models[it.vehicleModelId]; x.dailyRate = it.dailyRate; if (it.hourlyRate !== undefined) x.hourlyRate = it.hourlyRate; x.deposit = it.depositAmount; x.version++; }
      if (m === 'POST') db.priceList = { id: 'BG-' + now().toISOString().slice(0, 10), status: 'CURRENT', effectiveFrom: b.effectiveFrom || now().toISOString().slice(0, 10), version: 1 };
      else db.priceList.version++;
      audit('PriceList', db.priceList.id, '-', null, 'v' + db.priceList.version, u.id);
      return send(res, m === 'POST' ? 201 : 200, priceListView(), { ETag: etag(db.priceList) });
    }
  }

  // ---- Tim xe (cong khai, UC-04): chi tra mau xe con lich, khong lo bien so (BR-S25, BR-S37)
  if (m === 'GET' && path === '/availability') {
    const q = url.searchParams; const errs = [];
    const fromD = new Date(q.get('from') || ''); const toD = new Date(q.get('to') || '');
    if (!q.get('branchId') || !db.branches[q.get('branchId')]) errs.push({ field: 'branchId', code: q.get('branchId') ? 'UNKNOWN' : 'REQUIRED' });
    if (isNaN(fromD)) errs.push({ field: 'from', code: 'INVALID_DATE' }); else if (fromD.getTime() < now().getTime() - 60e3) errs.push({ field: 'from', code: 'IN_PAST' });
    if (isNaN(toD)) errs.push({ field: 'to', code: 'INVALID_DATE' }); else if (!isNaN(fromD) && toD <= fromD) errs.push({ field: 'to', code: 'BEFORE_FROM' });
    if (errs.length) return invalid(res, errs);
    const from = fromD.getTime(); const to = toD.getTime() + BUFFER_H * 3600e3; const bid = q.get('branchId'); const type = q.get('type');
    const free = (branch, x) => !!findFreeVehicle(x.id, branch, from, to);
    const items = Object.values(db.models).filter((x) => (!type || x.type === type) && free(bid, x)).map((x) => ({ ...modelView(x), available: true }));
    const want = q.get('vehicleModelId');
    const sug = want && db.models[want] && !free(bid, db.models[want]) ? suggestions(want, bid, from, to) : [];
    const alternativeBranchIds = items.length ? [] : Object.values(db.branches).filter((b) => b.id !== bid && b.status === 'ACTIVE' && Object.values(db.models).some((x) => (!type || x.type === type) && free(b.id, x))).map((b) => b.id);
    return send(res, 200, { branchId: bid, from: fromD.toISOString(), to: toD.toISOString(), items, suggestions: sug, alternativeBranchIds });
  }

  // ---- Bao gia va danh sach don cua toi
  if (m === 'POST' && path === '/rental-orders/quote') {
    if (!['CUSTOMER', 'NVVH'].includes(u.role)) return problem(res, 403, 'FORBIDDEN', 'Chỉ khách hàng và NVVH báo giá');
    const b = await readBody(req) || {}; const errs = [];
    if (b.rentalOrderId) {                                // bao gia phan gia han (gia theo Price Snapshot cua don, BR-S31)
      const eo = db.orders[b.rentalOrderId]; if (!eo) return problem(res, 404, 'NOT_FOUND', 'Không có đơn');
      if (!canSeeOrder(u, eo)) return problem(res, 403, 'FORBIDDEN', `Đơn ${eo.id} ngoài phạm vi`);
      const nr = new Date(b.returnAt); if (isNaN(nr) || nr <= new Date(eo.returnAt)) return invalid(res, [{ field: 'returnAt', code: isNaN(nr) ? 'INVALID_DATE' : 'BEFORE_CURRENT_RETURN' }]);
      const c = rentalCharge(nr - new Date(eo.returnAt), eo.priceSnapshot); const prior = (eo.extensions || []).reduce((t, x) => t + x.amount, 0);
      return send(res, 200, { rentalOrderId: eo.id, extension: true, currentReturnAt: eo.returnAt, newReturnAt: nr.toISOString(), extraDays: c.days, extraHours: c.extraHours,
        dailyRate: eo.priceSnapshot.dailyRate, hourlyRate: eo.priceSnapshot.hourlyRate || defaultHourlyRate(eo.priceSnapshot.dailyRate), extensionAmount: c.amount,
        newRentalAmount: eo.priceSnapshot.rentalAmount + prior + c.amount, quotedAt: now().toISOString() });
    }
    const x = db.models[b.vehicleModelId]; if (!x) errs.push({ field: 'vehicleModelId', code: b.vehicleModelId ? 'UNKNOWN' : 'REQUIRED' });
    if (!b.pickupBranchId || !db.branches[b.pickupBranchId]) errs.push({ field: 'pickupBranchId', code: b.pickupBranchId ? 'UNKNOWN' : 'REQUIRED' });
    const pa = new Date(b.pickupAt); const ra = new Date(b.returnAt);
    if (isNaN(pa)) errs.push({ field: 'pickupAt', code: 'INVALID_DATE' }); if (isNaN(ra)) errs.push({ field: 'returnAt', code: 'INVALID_DATE' });
    if (!isNaN(pa) && !isNaN(ra) && ra <= pa) errs.push({ field: 'returnAt', code: 'BEFORE_PICKUP' });
    if (errs.length) return invalid(res, errs);
    const ps = snapshotFor(x, pa, ra); const rentalAmount = ps.rentalAmount;
    return send(res, 200, { vehicleModelId: x.id, pickupBranchId: b.pickupBranchId, returnBranchId: b.returnBranchId || b.pickupBranchId, pickupAt: pa.toISOString(), returnAt: ra.toISOString(),
      days: ps.days, extraHours: ps.extraHours, dailyRate: x.dailyRate, hourlyRate: ps.hourlyRate, rentalAmount, depositAmount: x.deposit, totalAmount: rentalAmount + x.deposit,
      priceListId: db.priceList.id, priceListVersion: db.priceList.version, quotedAt: now().toISOString(), holdMinutes: db.policy.P.value });
  }
  if (m === 'GET' && path === '/rental-orders') {
    const st = (url.searchParams.get('status') || '').split(',').filter(Boolean);
    const page = Math.max(1, Number(url.searchParams.get('page') || 1)); const size = Math.min(100, Math.max(1, Number(url.searchParams.get('pageSize') || 20)));
    const sp = url.searchParams; const staff = u.role !== 'CUSTOMER'; const errs = [];
    const ts = (v, end) => (v ? Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T${end ? '23:59:59.999' : '00:00:00'}+07:00` : v) : null);
    const from = ts(sp.get('from'), false); const to = ts(sp.get('to'), true);
    if (sp.get('from') && Number.isNaN(from)) errs.push({ field: 'from', code: 'INVALID_FORMAT' });
    if (sp.get('to') && Number.isNaN(to)) errs.push({ field: 'to', code: 'INVALID_FORMAT' });
    if (from && to && to < from) errs.push({ field: 'to', code: 'BEFORE_FROM' });
    const sortRaw = sp.get('sort') || '-id'; const sortKey = sortRaw.replace(/^-/, '');
    if (!['id', 'createdAt', 'pickupAt', 'returnAt'].includes(sortKey)) errs.push({ field: 'sort', code: 'INVALID_VALUE' });
    if (errs.length) return invalid(res, errs);
    const bid = sp.get('branchId'); const cid = sp.get('customerId'); const qs = (sp.get('q') || '').trim().toLowerCase(); const qd = qs.replace(/\D/g, '');
    const userOf = (id) => Object.values(USERS).find((x) => x.id === id);
    const hit = (o) => { if (!qs) return true; const c = userOf(o.customerId) || {}; const veh = o.vehicleId && db.vehicles[o.vehicleId];
      return o.id.toLowerCase().includes(qs) || (c.name || '').toLowerCase().includes(qs) || (qd.length >= 3 && (c.phone || '').includes(qd)) || (veh && veh.plate.toLowerCase().includes(qs)); };
    const all = Object.values(db.orders).filter((o) => canSeeOrder(u, o) && (!st.length || st.includes(o.status))
      && (!bid || o.pickupBranchId === bid || o.returnBranchId === bid) && (!cid || !staff || o.customerId === cid)
      && (from === null || Date.parse(o.returnAt) >= from) && (to === null || Date.parse(o.pickupAt) <= to) && hit(o))
      .sort((a, b) => { const x = String(a[sortKey] ?? ''); const y = String(b[sortKey] ?? ''); return (sortRaw[0] === '-' ? y.localeCompare(x) : x.localeCompare(y)) || b.id.localeCompare(a.id); });
    return send(res, 200, { items: all.slice((page - 1) * size, page * size).map((o) => orderViewFor(u, o)), meta: { total: all.length, page, pageSize: size } });
  }

  // ---- Tep dinh kem: xin URL ky so han ngan, tai len kho, chi gui ma tep cho API nghiep vu
  if (m === 'POST' && path === '/uploads') {
    if (!['CUSTOMER', 'NVVH'].includes(u.role)) return problem(res, 403, 'FORBIDDEN', 'Chỉ khách hàng và NVVH tải tệp');
    const b = await readBody(req) || {}; const errs = [];
    if (!['INCIDENT_PHOTO', 'INSPECTION_PHOTO', 'SIGNATURE', 'IDENTITY_DOCUMENT'].includes(b.purpose)) errs.push({ field: 'purpose', code: 'INVALID_VALUE' });
    if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(b.contentType)) errs.push({ field: 'contentType', code: 'UNSUPPORTED' });
    if (!Number.isInteger(b.sizeBytes) || b.sizeBytes <= 0 || b.sizeBytes > 10 * 1024 * 1024) errs.push({ field: 'sizeBytes', code: 'OUT_OF_RANGE' });
    if (errs.length) return invalid(res, errs);
    const id = nid('TEP'); const expiresAt = new Date(now().getTime() + 10 * 60e3).toISOString();
    db.files[id] = { id, ownerId: u.id, purpose: b.purpose, contentType: b.contentType, sizeBytes: b.sizeBytes, status: 'PENDING', expiresAt };
    return send(res, 201, { fileId: id, uploadUrl: `http://${req.headers.host}/demo/storage/${id}`, method: 'PUT', headers: { 'Content-Type': b.contentType }, expiresAt });
  }

  // ---- Thanh toan (VNPay): tao lenh, tra URL; ket qua cuoi cung den tu IPN
  if (m === 'POST' && path === '/payments') {
    if (u.role !== 'CUSTOMER') return problem(res, 403, 'FORBIDDEN', 'Chỉ khách hàng tạo lệnh thanh toán trực tuyến');
    const key = req.headers['idempotency-key']; if (!key) return invalid(res, [{ field: 'Idempotency-Key', code: 'REQUIRED' }], 'Lệnh thanh toán phải gửi Idempotency-Key');
    const b = await readBody(req) || {}; const errs = [];
    if (!b.rentalOrderId) errs.push({ field: 'rentalOrderId', code: 'REQUIRED' });
    if (!['DEPOSIT', 'DEBT'].includes(b.purpose)) errs.push({ field: 'purpose', code: 'INVALID_VALUE' });
    if (b.returnUrl !== undefined && !/^https?:\/\//.test(b.returnUrl)) errs.push({ field: 'returnUrl', code: 'INVALID_URL' });
    if (errs.length) return invalid(res, errs);
    const fp = JSON.stringify([u.id, b]); const prev = db.payIdem[key];
    if (prev) { if (prev.fp !== fp) return problem(res, 422, 'IDEMPOTENCY_KEY_REUSED', 'Cùng Idempotency-Key nhưng nội dung khác'); return send(res, 201, prev.body, { Location: `${BASE}/payments/${prev.body.paymentId}`, 'Idempotent-Replayed': 'true' }); }
    const o = db.orders[b.rentalOrderId]; if (!o) return problem(res, 404, null, 'Không có đơn');
    if (!canSeeOrder(u, o)) return problem(res, 403, 'FORBIDDEN', `Đơn ${o.id} không thuộc ${u.id}`);
    if (b.purpose === 'DEBT') {
      const dd = db.deposits[o.depositId];
      if (!dd || dd.status !== 'DEBT') return problem(res, 422, 'GUARD_FAILED', 'Đơn không có công nợ cần thanh toán', { errors: [{ code: 'NO_OUTSTANDING_DEBT', target: 'rentalOrder' }] });
      const amt = b.amount === undefined ? dd.debtAmount : b.amount;
      if (!Number.isInteger(amt) || amt <= 0 || amt > dd.debtAmount) return invalid(res, [{ field: 'amount', code: 'OUT_OF_RANGE' }], `Số tiền phải trong khoảng 1 đến ${dd.debtAmount}`);
      const di = { id: nid('TT'), orderId: o.id, depositId: dd.id, purpose: 'DEBT', amount: amt, status: 'PENDING', createdBy: u.id, createdAt: now().toISOString(),
        returnUrl: b.returnUrl || `http://localhost:5173/don/${o.id}` };
      di.txnRef = `TXN-${di.id}`; db.intents[di.id] = di;
      const dbody = { id: di.id, paymentId: di.id, status: 'PENDING', purpose: 'DEBT', amount: amt, paymentUrl: `http://${req.headers.host}/demo/vnpay/pay?paymentId=${di.id}`, expiresAt: null };
      db.payIdem[key] = { fp, body: dbody };
      return send(res, 201, dbody, { Location: `${BASE}/payments/${di.id}` });
    }
    const d = db.deposits[o.depositId];
    if (o.status === 'CANCELLED') return problem(res, 409, 'INVALID_TRANSITION', `Đơn đã ở ${o.status}, không thể đặt cọc`, { currentStatus: o.status });
    if (!d) return problem(res, 409, 'INVALID_TRANSITION', `Đơn ở ${o.status}, chưa đến bước đặt cọc`, { currentStatus: o.status });
    if (d.status === 'HELD') return problem(res, 409, 'INVALID_TRANSITION', 'Tiền cọc đã được giữ', { currentStatus: d.status });
    if (!o.contractAccepted) return problem(res, 422, 'GUARD_FAILED', 'Khách chưa đồng ý hợp đồng', { errors: [{ code: 'CONTRACT_NOT_ACCEPTED', target: 'rentalOrder' }] });
    const it = { id: nid('TT'), orderId: o.id, depositId: d.id, purpose: 'DEPOSIT', amount: d.amount, txnRef: d.txnRef, status: 'PENDING', createdBy: u.id, createdAt: now().toISOString(),
      returnUrl: b.returnUrl || `http://localhost:5173/don/${o.id}/hop-dong` };
    db.intents[it.id] = it;
    const body = { id: it.id, paymentId: it.id, status: 'PENDING', purpose: it.purpose, amount: it.amount, paymentUrl: `http://${req.headers.host}/demo/vnpay/pay?paymentId=${it.id}`, expiresAt: o.holdExpiresAt };
    db.payIdem[key] = { fp, body };
    return send(res, 201, body, { Location: `${BASE}/payments/${it.id}` });
  }
  if (m === 'GET' && (r = path.match(/^\/payments\/([\w-]+)$/))) {
    const it = db.intents[r[1]]; if (!it) return problem(res, 404, null, 'Không có lệnh thanh toán');
    if (u.role !== 'CUSTOMER' || it.createdBy !== u.id) return problem(res, 403, 'FORBIDDEN', 'Chỉ khách tạo lệnh được xem');
    const o = db.orders[it.orderId]; const d = db.deposits[it.depositId];
    const status = it.status !== 'PENDING' ? it.status : (o.status === 'CANCELLED' && o.cancelReason === 'HOLD_EXPIRED' ? 'EXPIRED' : 'PENDING');
    return send(res, 200, { id: it.id, rentalOrderId: o.id, purpose: it.purpose, amount: it.amount, status, depositStatus: d.status, orderStatus: o.status, createdAt: it.createdAt });
  }

  // ---- Cac nhom endpoint mo rong (extra-*.js); moi ham tra true neu da xu ly
  const ctx = { req, res, u, m, path, url };
  for (const h of EXT) if (await h(ctx)) return;

  // POST /rental-orders  -> 202 (Asynchronous Request-Reply)
  if (m === 'POST' && path === '/rental-orders') {
    const b = await readBody(req);
    if (!b || !b.vehicleModelId || !b.pickupAt || !b.returnAt || !b.pickupBranchId) return problem(res, 400, null, 'Thieu truong bat buoc');
    if (!db.models[b.vehicleModelId]) return problem(res, 400, null, 'vehicleModelId khong ton tai');
    if (u.role === 'CUSTOMER') b.customerId = u.id;
    else if (u.role === 'NVVH') {
      if (!b.customerId) return problem(res, 400, null, 'NVVH phai truyen customerId');
      if (!u.branches.includes(b.pickupBranchId)) return problem(res, 403, null, 'Chi nhánh nhận xe ngoài phạm vi được gán');
    } else return problem(res, 403, null, 'Vai tro khong duoc tao don');
    b.returnBranchId ||= b.pickupBranchId;
    const key = req.headers['idempotency-key'];
    const fp = JSON.stringify(b);
    if (key && db.idem[key]) {
      const prev = db.idem[key];
      if (prev.fp !== fp) return problem(res, 422, 'IDEMPOTENCY_KEY_REUSED', 'Cùng Idempotency-Key nhưng nội dung khác');
      return send(res, 202, prev.body, { Location: `${BASE}/reservation-requests/${prev.body.requestId}`, 'Retry-After': '1', 'Idempotent-Replayed': 'true' });
    }
    const rec = { id: nid('REQ'), status: 'QUEUED', body: b, actor: u, createdAt: now().toISOString() };
    db.requests[rec.id] = rec;
    enqueue(b.vehicleModelId, () => processBooking(rec));
    const body = { requestId: rec.id, status: 'QUEUED' };
    if (key) db.idem[key] = { fp, body };
    return send(res, 202, body, { Location: `${BASE}/reservation-requests/${rec.id}`, 'Retry-After': '1' });
  }
  if (m === 'GET' && (r = path.match(/^\/reservation-requests\/([\w-]+)$/))) {
    const rec = db.requests[r[1]]; if (!rec) return problem(res, 404, null, 'Khong co yeu cau');
    if (rec.actor.id !== u.id) return problem(res, 403, null, 'Chi nguoi tao yeu cau duoc xem');
    const h = ['QUEUED', 'PROCESSING'].includes(rec.status) ? { 'Retry-After': '1' } : {};
    return send(res, 200, { requestId: rec.id, status: rec.status, ...(rec.result || {}) }, h);
  }

  // GET /rental-orders/{id}
  if ((r = path.match(/^\/rental-orders\/([\w-]+)(\/[\w-\/]+)?$/))) {
    const o = db.orders[r[1]]; const sub = r[2] || '';
    if (!o) return problem(res, 404, null, 'Không có đơn');
    if (!canSeeOrder(u, o)) return problem(res, 403, null, `Đơn ${o.id} thuộc chi nhánh hoặc khách hàng ngoài phạm vi của ${u.id}`);
    if (m === 'GET' && sub === '') return send(res, 200, orderViewFor(u, o), { ETag: etag(o) });
    if (m === 'GET' && sub === '/contract') {
      if (!['CUSTOMER', 'NVVH'].includes(u.role)) return problem(res, 403, null, 'Chỉ khách hàng và NVVH xem hợp đồng');
      const t = Object.values(db.terms).find((x) => x.status === 'CURRENT');
      return send(res, 200, { rentalOrderId: o.id, termsVersion: t.version, accepted: o.contractAccepted,
        sections: ['Thông tin bên thuê và phương tiện', 'Thời gian thuê, giá, tiền cọc', 'Hủy đơn, trả xe trễ', 'Sự cố, khấu trừ cọc, khiếu nại'] });
    }
    if (m === 'GET' && sub === '/cancellation-quote') {
      if (!['CUSTOMER', 'NVVH'].includes(u.role)) return problem(res, 403, null, 'Chỉ khách hàng và NVVH');
      const d = db.deposits[o.depositId]; const paid = d && d.status === 'HELD' ? d.amount : 0;
      const hoursBefore = (new Date(o.pickupAt) - now()) / 3600e3;
      const late = hoursBefore < db.policy.H.value;
      const forfeit = late ? Math.round(paid * db.policy.FORFEIT_RATE.value / 100) : 0;
      return send(res, 200, { rentalOrderId: o.id, cancellable: o.status === 'CONFIRMED', depositPaid: paid,
        forfeitAmount: forfeit, refundAmount: paid - forfeit, policy: { H: db.policy.H.value, forfeitRate: db.policy.FORFEIT_RATE.value } });
    }

    if (m === 'GET' && sub === '/handover-readiness') {
      const d = db.deposits[o.depositId];
      const insp = Object.values(db.inspections).find((i) => i.orderId === o.id && i.type === 'HANDOVER');
      const conds = [
        { code: 'RENTER_DOCUMENTS_VALID', ok: o.documentsVerified },
        { code: 'CONTRACT_ACCEPTED', ok: o.contractAccepted },
        { code: 'DEPOSIT_HELD', ok: !!d && d.status === 'HELD' },
        { code: 'INSPECTION_RECORDED', ok: !!insp && insp.status === 'RECORDED' },
      ];
      return send(res, 200, { orderId: o.id, ready: conds.every((c) => c.ok), conditions: conds });
    }
    if (m === 'POST' && sub === '/contract/accept') {
      // Như back-end: chính khách, hoặc NVVH, ROM của chi nhánh giao làm cùng khách tại quầy.
      const staff = ['NVVH', 'ROM'].includes(u.role) && u.branches.includes(o.pickupBranchId);
      if (u.role !== 'CUSTOMER' && !staff) return problem(res, 403, null, 'Không được xác nhận hợp đồng của đơn này');
      if (o.status !== 'CONFIRMED' || o.contractAccepted) return problem(res, 409, 'INVALID_TRANSITION', 'Đơn không ở trạng thái chờ xác nhận hợp đồng', { currentStatus: o.status });
      o.contractAccepted = true; o.version++; return send(res, 200, orderViewFor(u, o), { ETag: etag(o) });
    }
    if (m === 'POST' && sub === '/cancel') {
      if (!['CUSTOMER', 'NVVH'].includes(u.role)) return problem(res, 403, null, 'Vai tro khong duoc huy don');
      if (checkIfMatch(req, res, o, () => orderView(o))) return;
      if (o.status !== 'CONFIRMED') return problem(res, 409, 'INVALID_TRANSITION', `Không có chuyển trạng thái "cancel" từ ${o.status}; chỉ hủy được đơn CONFIRMED (BR-S03)`, { currentStatus: o.status });
      o.status = 'CANCELLED'; o.version++;
      db.holds.filter((h) => h.orderId === o.id).forEach((h) => (h.active = false));
      audit('RentalOrder', o.id, 'R05', 'CONFIRMED', 'CANCELLED', u.id);
      dom.settleCancelledOrder(o, db.policy.FORFEIT_RATE.value, u.id);
      return send(res, 200, orderViewFor(u, o), { ETag: etag(o) });
    }
    return problem(res, 404, null, 'Khong co lenh nay');
  }

  // Bien ban kiem tra
  if ((r = path.match(/^\/inspections\/([\w-]+)(\/[\w-]+)?$/))) {
    const id = r[1]; const sub = r[2] || '';
    if (m === 'PUT' && sub === '') {                      // K01: id do thiet bi sinh -> goi lai bao nhieu lan cung 1 ban ghi
      const b = await readBody(req) || {};
      const o = db.orders[b.rentalOrderId]; if (!o) return problem(res, 400, null, 'rentalOrderId khong hop le');
      if (u.role !== 'NVVH' || !canSeeOrder(u, o)) return problem(res, 403, null, 'Chi NVVH cua chi nhanh duoc lap bien ban');
      const existed = !!db.inspections[id];
      if (!existed) {
        db.inspections[id] = { id, orderId: o.id, type: b.type || 'HANDOVER', status: 'IN_PROGRESS', version: 1, groups: b.groups || [], createdBy: u.id };
        audit('Inspection', id, 'K01', null, 'IN_PROGRESS', u.id);
      }
      const i = db.inspections[id];
      return send(res, existed ? 200 : 201, i, { ETag: etag(i) });
    }
    const i = db.inspections[id]; if (!i) return problem(res, 404, null, 'Khong co bien ban');
    const o = db.orders[i.orderId];
    if (!canSeeOrder(u, o)) return problem(res, 403, null, 'Bien ban ngoai pham vi');
    if (m === 'POST' && sub === '/submit') {
      if (checkIfMatch(req, res, i, () => i)) return;
      if (i.status !== 'IN_PROGRESS') return problem(res, 409, 'INVALID_TRANSITION', `Khong the gui bien ban o ${i.status}`);
      if (i.groups.length < 6) return problem(res, 422, 'GUARD_FAILED', 'Biên bản chưa đủ sáu nhóm (BR-S08)', { errors: [{ code: 'INSPECTION_INCOMPLETE', target: 'inspection' }] });
      i.status = 'RECORDED'; i.version++; audit('Inspection', id, 'K02', 'IN_PROGRESS', 'RECORDED', u.id);
      return send(res, 200, i, { ETag: etag(i) });
    }
    if (m === 'POST' && sub === '/confirm') {             // K04 + V04 + R07 trong mot giao dich
      if (u.role !== 'NVVH') return problem(res, 403, null, 'Lenh chay tren thiet bi cua NVVH, kem xac nhan cua khach');
      if (checkIfMatch(req, res, i, () => i)) return;
      if (i.status !== 'RECORDED') return problem(res, 409, 'INVALID_TRANSITION', `Biên bản đang ở ${i.status}, không còn RECORDED`);
      const cb = await readBody(req) || {};
      if (!cb.customerAcknowledged || !cb.customerSignatureFileId) return problem(res, 400, 'VALIDATION_ERROR', 'Cần khách đánh dấu đã xem và chữ ký của khách', { errors: [
        ...(!cb.customerAcknowledged ? [{ field: 'customerAcknowledged', code: 'REQUIRED' }] : []),
        ...(!cb.customerSignatureFileId ? [{ field: 'customerSignatureFileId', code: 'REQUIRED' }] : []) ] });
      i.customerSignatureFileId = cb.customerSignatureFileId;
      const d = db.deposits[o.depositId]; const errors = [];
      if (!d || d.status !== 'HELD') errors.push({ code: 'DEPOSIT_NOT_HELD', target: 'deposit' });
      if (!o.contractAccepted) errors.push({ code: 'CONTRACT_NOT_ACCEPTED', target: 'rentalOrder' });
      if (!o.documentsVerified) errors.push({ code: 'RENTER_DOCUMENTS_INVALID', target: 'rentalOrder' });
      if (errors.length) return problem(res, 422, 'GUARD_FAILED', 'Handover preconditions are not met', { errors });
      const v = db.vehicles[o.vehicleId]; const vFrom = v.status;
      i.status = 'CONFIRMED'; i.version++; v.status = 'IN_USE'; v.version++; o.status = 'IN_PROGRESS'; o.version++;
      audit('Inspection', i.id, 'K04', 'RECORDED', 'CONFIRMED', u.id);
      audit('Vehicle', v.id, 'V04', vFrom, 'IN_USE', u.id);
      audit('RentalOrder', o.id, 'R07', 'CONFIRMED', 'IN_PROGRESS', u.id);
      return send(res, 200, {
        inspection: { id: i.id, status: i.status, etag: etag(i) },
        vehicle: { id: v.id, status: v.status, etag: etag(v) },
        rentalOrder: { id: o.id, status: o.status, etag: etag(o) },
      });
    }
    return problem(res, 404, null, 'Khong co lenh nay');
  }

  if (m === 'GET' && path === '/audit-events') {
    if (!['ROM', 'IT_ADMIN', 'GIAM_DOC'].includes(u.role)) return problem(res, 403, null, 'Chỉ ROM, Giám đốc, IT Admin xem nhật ký');
    const ids = (url.searchParams.get('entityIds') || '').split(',').filter(Boolean);
    const qs = url.searchParams, vnDay = (iso) => new Date(new Date(iso).getTime() + 7 * 3600e3).toISOString().slice(0, 10);
    const dateErr = ['from', 'to'].filter((k) => qs.get(k) && !/^\d{4}-\d{2}-\d{2}$/.test(qs.get(k))).map((k) => ({ field: k, code: 'INVALID_DATE' }));
    if (dateErr.length) return invalid(res, dateErr);
    let list = ids.length ? db.audit.filter((a) => ids.includes(a.entityId)) : db.audit;
    if (u.role === 'GIAM_DOC') list = list.filter((a) => ['PolicyParameter', 'TermsVersion'].includes(a.entityType));   // GD-04
    if (u.role === 'ROM') list = list.filter((a) => a.entityType !== 'Integration');                                     // cấu hình dịch vụ chỉ IT Admin xem
    if (qs.get('actorId')) list = list.filter((a) => a.actor === qs.get('actorId'));
    if (qs.get('entityType')) { const ts = qs.get('entityType').split(','); list = list.filter((a) => ts.includes(a.entityType)); }
    if (qs.get('from')) list = list.filter((a) => vnDay(a.at) >= qs.get('from'));
    if (qs.get('to')) list = list.filter((a) => vnDay(a.at) <= qs.get('to'));
    const named = (a) => { const x = Object.values(USERS).find((y) => y.id === a.actor); return { ...a, actorName: x ? x.name : null, actorRole: x ? rolesOf(x)[0] : null }; };
    if (qs.get('page') || qs.get('pageSize')) {                        // phân trang theo yêu cầu (HT-10, GD-04); không gửi page thì giữ dạng mảng cũ
      const sorted = [...list].sort((a, b) => b.at.localeCompare(a.at)); const n = Math.max(1, Number(qs.get('page')) || 1); const size = Math.min(100, Math.max(1, Number(qs.get('pageSize')) || 20));
      return send(res, 200, { items: sorted.slice((n - 1) * size, n * size).map(named), meta: { total: sorted.length, page: n, pageSize: size } });
    }
    return send(res, 200, list.map(named));
  }

  // ---- Su kien day (SSE): GET /events/stream
  if (m === 'GET' && path === '/events/stream') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write('retry: 3000\n\n');
    const last = Number(req.headers['last-event-id'] || 0);
    for (const ev of db.events) if (ev.id > last && (!ev.userId || ev.userId === u.id)) writeEvent(res, ev);
    const c = { res, user: u }; sseClients.add(c);
    const hb = setInterval(() => res.write(': heartbeat\n\n'), 25000);
    req.on('close', () => { clearInterval(hb); sseClients.delete(c); });
    return;
  }

  // ---- Thong bao
  if (m === 'GET' && path === '/notifications') {
    const mine = db.notifications.filter((n) => n.userId === u.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return send(res, 200, { items: mine, meta: { total: mine.length, unreadCount: mine.filter((n) => !n.read).length } });
  }
  if (m === 'POST' && path === '/notifications/read-all') {
    db.notifications.filter((n) => n.userId === u.id).forEach((n) => (n.read = true));
    return send(res, 200, { unreadCount: 0 });
  }
  if (m === 'POST' && (r = path.match(/^\/notifications\/([\w-]+)\/(read|unread)$/))) {
    const n = db.notifications.find((x) => x.id === r[1] && x.userId === u.id); if (!n) return problem(res, 404, null, 'Không có thông báo');
    n.read = r[2] === 'read'; return send(res, 200, n);
  }

  // ---- Ca lam viec (xep nguoi vao ca giong phan cong)
  if (m === 'POST' && path === '/shifts') {
    if (u.role !== 'ROM') return problem(res, 403, null, 'Chỉ ROM tạo ca');
    const b = await readBody(req) || {};
    if (!b.branchId || !b.date || !b.startTime || !b.endTime || !Array.isArray(b.staffIds)) return problem(res, 400, 'VALIDATION_ERROR', 'Thiếu chi nhánh, ngày, giờ hoặc danh sách nhân viên');
    if (!u.branches.includes(b.branchId)) return problem(res, 403, null, 'Chi nhánh ngoài phạm vi');
    const bad = b.staffIds.filter((sid) => { const s = Object.values(USERS).find((x) => x.id === sid); return !s || !hasRole(s, 'NVVH') || !s.branches.includes(b.branchId); });
    if (bad.length) return problem(res, 422, 'GUARD_FAILED', 'Người nhận không đủ điều kiện (FR-31)', { errors: bad.map((id) => ({ code: 'ASSIGNEE_NOT_ELIGIBLE', target: id })) });
    const sh = { id: nid('CA'), ...b, createdBy: u.id, version: 1 }; db.shifts[sh.id] = sh;
    for (const sid of b.staffIds) notify(sid, `Bạn được xếp vào ca ${b.date} ${b.startTime}-${b.endTime}`, '/ca');
    return send(res, 201, sh, { ETag: etag(sh) });
  }
  if (m === 'GET' && path === '/shifts') {
    const list = Object.values(db.shifts).filter((s) => u.role === 'ROM' ? u.branches.includes(s.branchId) : (s.staffIds || []).includes(u.id));
    return send(res, 200, list);
  }

  // ---- Tham so chinh sach: chi Giam doc ghi (BR-P10, FR-19)
  if (m === 'GET' && path === '/policy-parameters') {
    let all = Object.values(db.policy); const grp = url.searchParams.get('group');
    if (grp) all = all.filter((x) => x.group === grp.toUpperCase());
    return send(res, 200, !u || u.role === 'CUSTOMER' ? all.filter((x) => x.customerVisible) : all);
  }
  if ((r = path.match(/^\/policy-parameters\/([\w-]+)$/))) {
    const pp = db.policy[r[1]]; if (!pp) return problem(res, 404, null, 'Không có tham số');
    if (m === 'GET') return (!u || u.role === 'CUSTOMER') && !pp.customerVisible ? problem(res, 404, null, 'Không có tham số') : send(res, 200, pp, { ETag: etag(pp) });
    if (m === 'PUT') {
      if (u.role !== 'GIAM_DOC') return problem(res, 403, 'FORBIDDEN', 'Chỉ Giám đốc được thay đổi tham số chính sách (BR-P10)');
      if (checkIfMatch(req, res, pp, () => pp)) return;
      const b = await readBody(req) || {};
      if (typeof b.value !== 'number' || b.value < pp.min || b.value > pp.max) return problem(res, 400, 'VALIDATION_ERROR', `Giá trị phải trong miền ${pp.min} đến ${pp.max}`, { errors: [{ field: 'value', code: 'OUT_OF_RANGE' }] });
      if (b.effectiveFrom && isNaN(Date.parse(b.effectiveFrom))) return problem(res, 400, 'VALIDATION_ERROR', 'Ngày hiệu lực không hợp lệ', { errors: [{ field: 'effectiveFrom', code: 'INVALID_DATE' }] });
      if (pp.valueType === 'BOOLEAN' && ![0, 1].includes(b.value)) return problem(res, 400, 'VALIDATION_ERROR', 'Tham số bật tắt chỉ nhận 0 hoặc 1', { errors: [{ field: 'value', code: 'OUT_OF_RANGE' }] });
      const next = (k) => (k === pp.key ? b.value : db.policy[k].value);          // ràng buộc chéo giữa các tham số (GD-01b)
      const cross = [];
      if (next('G') > BUFFER_H * 60) cross.push({ code: 'CROSS_CONSTRAINT', target: 'G', rule: 'G <= khoảng đệm quay vòng', limit: BUFFER_H * 60 });
      if (next('M') >= next('X')) cross.push({ code: 'CROSS_CONSTRAINT', target: next('M') !== db.policy.M.value ? 'M' : 'X', rule: 'M < X' });
      if (next('K') > dom.HOLDBACK_DAYS) cross.push({ code: 'CROSS_CONSTRAINT', target: 'K', rule: 'K <= thời gian giữ cọc dự phòng', limit: dom.HOLDBACK_DAYS });
      const mine = cross.filter((x) => [pp.key, ...(pp.key === 'M' ? ['X'] : pp.key === 'X' ? ['M'] : [])].includes(x.target));
      if (mine.length) return problem(res, 422, 'GUARD_FAILED', 'Giá trị vi phạm ràng buộc giữa các tham số', { errors: mine });
      const before = pp.value; pp.value = b.value; pp.effectiveFrom = b.effectiveFrom || now().toISOString().slice(0, 10); pp.version++;
      db.audit.push({ at: now().toISOString(), entityType: 'PolicyParameter', entityId: pp.key, transition: '-', from: String(before), to: String(b.value), actor: u.id });
      emit('entity.updated', { entityType: 'PolicyParameter', entityId: pp.key });
      return send(res, 200, pp, { ETag: etag(pp) });
    }
  }
  if (m === 'GET' && path === '/terms-versions') {                 // GD-03: danh sách; bản nháp và bản chờ hiệu lực chỉ nhân viên cấp quản lý thấy
    currentTerms(); const mgr = u && ['GIAM_DOC', 'ROM', 'IT_ADMIN'].includes(u.role);
    const st = (url.searchParams.get('status') || '').split(',').filter(Boolean);
    return send(res, 200, Object.values(db.terms).filter((t) => (mgr || (u ? ['CURRENT', 'SUPERSEDED'] : ['CURRENT']).includes(t.status)) && (!st.length || st.includes(t.status)))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((t) => termsView(t, false)));
  }
  if ((r = path.match(/^\/terms-versions\/([\w.-]+)(?:\/(publish))?$/))) {
    if (!u && !(m === 'GET' && !r[2])) return problem(res, 401, null, 'Cần đăng nhập');   // GET một phiên bản đã hiệu lực: công khai, để trang đăng ký cho đọc trước khi đồng ý
    currentTerms(); const t = r[1] === 'current' ? Object.values(db.terms).find((x) => x.status === 'CURRENT') : db.terms[r[1]]; if (!t) return problem(res, 404, 'NOT_FOUND', 'Không có phiên bản điều khoản');
    const mgr = !!u && ['GIAM_DOC', 'ROM', 'IT_ADMIN'].includes(u.role);
    if (m === 'GET' && !r[2]) { if (!mgr && !(u ? ['CURRENT', 'SUPERSEDED'] : ['CURRENT']).includes(t.status)) return problem(res, 404, 'NOT_FOUND', 'Không có phiên bản điều khoản'); return send(res, 200, termsView(t, true), { ETag: termsEtag(t) }); }
    if (u.role !== 'GIAM_DOC') return problem(res, 403, 'FORBIDDEN', 'Chỉ Giám đốc soạn và phát hành văn bản điều khoản (BR-P10)');
    const stale = () => { const h = req.headers['if-match']; if (!h) return problem(res, 428, 'PRECONDITION_REQUIRED', 'Thiếu If-Match'), true; if (h !== termsEtag(t)) return problem(res, 412, 'VERSION_CONFLICT', 'Bản ghi vừa được cập nhật bởi người khác', { current: termsView(t, true) }), true; return false; };
    const checkDraft = (b, partial) => { const errs = [];
      if (!partial || b.content !== undefined) { if (typeof b.content !== 'string' || !b.content.trim()) errs.push({ field: 'content', code: 'REQUIRED' }); else if (b.content.trim().length < 20) errs.push({ field: 'content', code: 'TOO_SHORT' }); else if (b.content.length > 50000) errs.push({ field: 'content', code: 'TOO_LONG' }); }
      if (!partial || b.effectiveFrom !== undefined) { if (typeof b.effectiveFrom !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.effectiveFrom) || Number.isNaN(Date.parse(b.effectiveFrom))) errs.push({ field: 'effectiveFrom', code: b.effectiveFrom ? 'INVALID_DATE' : 'REQUIRED' }); else if (b.effectiveFrom < vnToday()) errs.push({ field: 'effectiveFrom', code: 'MUST_NOT_BE_PAST' }); }
      return errs; };
    if (m === 'PUT' && !r[2]) {                                       // sửa bản nháp
      if (t.status !== 'DRAFT') return problem(res, 409, 'INVALID_TRANSITION', `Chỉ sửa được bản nháp, hiện ${t.status}`, { currentStatus: t.status });
      if (stale()) return; const b = await readBody(req) || {}; const errs = checkDraft(b, true); if (errs.length) return invalid(res, errs);
      if (b.content !== undefined) t.content = b.content.trim(); if (b.effectiveFrom !== undefined) t.effectiveFrom = b.effectiveFrom; t.rev++;
      return send(res, 200, termsView(t, true), { ETag: termsEtag(t) });
    }
    if (m === 'POST' && r[2] === 'publish') {                         // phát hành: hiệu lực ngay nếu ngày hiệu lực là hôm nay, ngược lại chờ đến ngày
      if (t.status !== 'DRAFT') return problem(res, 409, 'INVALID_TRANSITION', `Không có chuyển trạng thái "publish" từ ${t.status}`, { currentStatus: t.status });
      if (stale()) return; const errs = checkDraft(t, false); if (errs.length) return invalid(res, errs);
      t.status = 'SCHEDULED'; t.publishedBy = u.id; t.publishedAt = now().toISOString(); t.rev++;
      db.audit.push({ at: now().toISOString(), entityType: 'TermsVersion', entityId: t.id, transition: '-', from: 'DRAFT', to: `${t.version}, hiệu lực ${t.effectiveFrom}`, actor: u.id });
      promoteTerms(); const effective = t.status === 'CURRENT';
      const reaccept = effective ? Object.values(db.consents).filter((c) => Object.values(c).some((x) => x && !x.withdrawnAt && x.termsVersion !== t.version)).length : null;
      emit('entity.updated', { entityType: 'TermsVersion', entityId: t.id });
      return send(res, 200, { ...termsView(t, true), effect: effective ? 'IMMEDIATE' : 'SCHEDULED', customersToReaccept: reaccept }, { ETag: termsEtag(t) });
    }
    return problem(res, 405, 'METHOD_NOT_ALLOWED', 'Không hỗ trợ');
  }
  if (m === 'POST' && path === '/terms-versions') {
    if (u.role !== 'GIAM_DOC') return problem(res, 403, 'FORBIDDEN', 'Chỉ Giám đốc soạn văn bản điều khoản (BR-P10)');
    const b = await readBody(req) || {}; const errs = [];
    if (b.kind !== 'RENTAL_TERMS') errs.push({ field: 'kind', code: b.kind ? 'INVALID_VALUE' : 'REQUIRED' });
    if (typeof b.content !== 'string' || !b.content.trim()) errs.push({ field: 'content', code: 'REQUIRED' }); else if (b.content.trim().length < 20) errs.push({ field: 'content', code: 'TOO_SHORT' }); else if (b.content.length > 50000) errs.push({ field: 'content', code: 'TOO_LONG' });
    if (typeof b.effectiveFrom !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.effectiveFrom) || Number.isNaN(Date.parse(b.effectiveFrom))) errs.push({ field: 'effectiveFrom', code: b.effectiveFrom ? 'INVALID_DATE' : 'REQUIRED' });
    else if (b.effectiveFrom < vnToday()) errs.push({ field: 'effectiveFrom', code: 'MUST_NOT_BE_PAST' });
    if (errs.length) return invalid(res, errs);
    const maxMinor = Math.max(...Object.values(db.terms).map((x) => Number(x.version.split('.')[1])));
    const ver = `2.${maxMinor + 1}`; const t = { id: 'TV-' + ver, kind: b.kind, version: ver, status: 'DRAFT', effectiveFrom: b.effectiveFrom, content: b.content.trim(), createdBy: u.id, createdAt: now().toISOString(), publishedBy: null, publishedAt: null, rev: 1 };
    db.terms[t.id] = t; return send(res, 201, termsView(t, true), { ETag: termsEtag(t), Location: `/api/v1/terms-versions/${t.id}` });
  }

  const refundView = (x) => ({ id: x.id, rentalOrderId: x.orderId, amount: x.amount, reason: x.reason, channel: x.channel, status: x.status, requestedAt: x.requestedAt || null,
    processedAt: x.processedAt || null, failureCode: x.failureCode || null, completedAt: x.completedAt || null, completedBy: x.completedBy || null,
    completedByName: x.completedBy ? (Object.values(USERS).find((y) => y.id === x.completedBy) || {}).name || x.completedBy : null, manualMethod: x.manualMethod || null, reference: x.reference || null });
  if (m === 'GET' && path === '/refunds') {
    if (!['ROM', 'GIAM_DOC', 'NVVH'].some((r) => hasRole(u, r))) return problem(res, 403, 'FORBIDDEN', 'Không có quyền xem khoản hoàn');
    const st = (url.searchParams.get('status') || '').split(',').filter(Boolean); const oid = url.searchParams.get('rentalOrderId');
    const items = db.refunds.filter((x) => (!st.length || st.includes(x.status)) && (!oid || x.orderId === oid) && (!db.orders[x.orderId] || canSeeOrder(u, db.orders[x.orderId])));
    return send(res, 200, { items: items.map(refundView), total: items.length });
  }
  const rfm = path.match(/^\/refunds\/([^/]+)\/complete$/);
  if (m === 'POST' && rfm) {                              // hoan thu cong: tien mat tai quay hoac chuyen khoan khi cong thanh toan tu choi
    const r = db.refunds.find((x) => x.id === rfm[1]); if (!r) return problem(res, 404, 'NOT_FOUND', 'Không có khoản hoàn');
    const ro = db.orders[r.orderId]; if (ro && !canSeeOrder(u, ro)) return problem(res, 403, 'FORBIDDEN', `Đơn ${ro.id} ngoài phạm vi`);
    const idem = req.headers['idempotency-key'];
    if (idem && db.idemOps[`refund:${idem}`]) return send(res, 200, db.idemOps[`refund:${idem}`]);
    const b = await readBody(req) || {}; const errs = [];
    if (!['CASH', 'BANK_TRANSFER'].includes(b.method)) errs.push({ field: 'method', code: 'INVALID_VALUE' });
    if (b.method === 'BANK_TRANSFER' && !(typeof b.reference === 'string' && b.reference.trim())) errs.push({ field: 'reference', code: 'REQUIRED' });
    if (errs.length) return invalid(res, errs);
    const allowed = b.method === 'CASH' ? r.channel === 'CASH' && r.status === 'PENDING' && hasRole(u, 'NVVH') : r.status === 'FAILED' && hasRole(u, 'ROM');
    if (b.method === 'CASH' && !idem) return problem(res, 428, 'PRECONDITION_REQUIRED', 'Thiếu Idempotency-Key');
    if (!allowed) return problem(res, 409, 'INVALID_TRANSITION', `Khoản hoàn ${r.id} ở ${r.status} (${r.channel}) không hoàn thủ công bằng ${b.method} được`, { currentStatus: r.status });
    r.status = 'SUCCEEDED'; r.completedBy = u.id; r.completedAt = now().toISOString(); r.manualMethod = b.method; r.reference = (b.reference || '').trim() || null;
    audit('Refund', r.id, '-', r.channel === 'CASH' ? 'PENDING' : 'FAILED', 'SUCCEEDED', u.id);
    if (b.method === 'CASH') {
      const shift = Object.values(db.shifts).filter((s) => (s.staffIds || []).includes(u.id)).pop();
      db.cashEntries.push({ id: nid('TM'), shiftId: shift ? shift.id : null, userId: u.id, orderId: r.orderId, purpose: 'REFUND', amount: -r.amount, at: now().toISOString() });
    }
    if (ro) notify(ro.customerId, `Đã hoàn ${r.amount.toLocaleString('vi-VN')} đ cho đơn ${ro.id}`, `/don/${ro.id}`);
    const view = refundView(r); if (idem) db.idemOps[`refund:${idem}`] = view; return send(res, 200, view);
  }

  return problem(res, 404, null, 'Khong co duong dan nay');
}

// ---------------------------------------------------------------- noi dung mo rong
const H = {
  get db() { return db; }, USERS, BASE, PORT, crypto, now, nid, audit, notify, emit, send, problem, invalid, checkIfMatch, etag, readBody,
  canSeeOrder, rentalCharge, lateCharge, snapshotFor, riskOf, orderView, orderViewFor, enqueue, overlaps, findFreeVehicle, suggestions, processBooking, BUFFER_H, audOf, publicUser, userKeyOf,
  normPhone, passwordErrors, findAccountByIdentifier, rolesOf, hasRole, vnpSecret, policyValue: (k) => db.policy[k].value, schedulers: [], demo: {},
};
const dom = require('./domain')(H); H.dom = dom;
const EXT = [require('./extra-customer')(H), require('./extra-ops')(H), require('./extra-admin')(H)];
seed();
http.createServer((req, res) => handle(req, res).catch((e) => { console.error(e); problem(res, 500, 'INTERNAL', String(e)); }))
  .listen(PORT, () => console.log(`VehicleOps mock API: http://localhost:${PORT}${BASE}  (Ctrl+C de dung)`));
