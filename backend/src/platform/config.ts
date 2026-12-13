export interface AppConfig {
  nodeEnv: string;
  port: number;
  databaseUrl: string;
  jwtSigningKey: string;
  identityDocKey: Buffer;
  jwtIssuer: string;
  cookieSecure: boolean;
  corsOrigins: string[];
  customerAppUrl: string;
  internalAppUrl: string;
  smtpUrl: string | null;
  refreshTtlHours: { customer: number; internal: number };
  runWorker: boolean;
  termsSubstitutionVersions: { policy_id: string; version_no: number }[];
  storage: { endpoint: string; region: string; accessKey: string; secretKey: string; buckets: { general: string; identity: string } };
}

export const CONFIG = Symbol('CONFIG');

// Sai cấu hình thì dừng ngay lúc khởi động, không chạy với giá trị mặc định nguy hiểm.
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const errors: string[] = [];
  const need = (key: string): string => {
    const v = env[key]?.trim();
    if (!v) errors.push(`${key} là bắt buộc`);
    return v ?? '';
  };
  const hours = (key: string, fallback: number): number => {
    const raw = env[key];
    const n = raw === undefined || raw === '' ? fallback : Number(raw);
    if (!Number.isFinite(n) || n <= 0) errors.push(`${key} phải là số dương`);
    return n;
  };

  const nodeEnv = env.NODE_ENV ?? 'development';
  const jwtSigningKey = need('JWT_SIGNING_KEY');
  if (jwtSigningKey && jwtSigningKey.length < 32) errors.push('JWT_SIGNING_KEY cần tối thiểu 32 ký tự');
  const rawDocKey = need('IDENTITY_DOC_KEY');
  const identityDocKey = Buffer.from(rawDocKey, 'base64');
  if (rawDocKey && (identityDocKey.length !== 32 || identityDocKey.toString('base64') !== rawDocKey)) errors.push('IDENTITY_DOC_KEY phải là 32 byte mã hóa base64');
  const corsOrigins = (env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (corsOrigins.includes('*')) errors.push('CORS_ORIGINS không được chứa *');
  if (corsOrigins.length === 0) errors.push('CORS_ORIGINS là bắt buộc');
  const smtpUrl = env.SMTP_URL?.trim() || null;
  // GD-03 có điều khoản thay thế phương tiện (D-48), dạng "policyId:versionNo,...". Mỗi môi trường có mã chính sách riêng;
  // để trống thì chỉ cho đổi cùng mẫu.
  const termsSubstitutionVersions = (env.TERMS_SUBSTITUTION_VERSIONS ?? '').split(',').map((s) => s.trim()).filter(Boolean).map((pair) => {
    const [policyId = '', version = ''] = pair.split(':');
    const versionNo = Number(version);
    if (!/^[0-9a-f-]{36}$/i.test(policyId) || !Number.isInteger(versionNo) || versionNo < 1) errors.push(`TERMS_SUBSTITUTION_VERSIONS sai dạng: ${pair}`);
    return { policy_id: policyId.toLowerCase(), version_no: versionNo };
  });
  if (nodeEnv === 'production' && !smtpUrl) errors.push('SMTP_URL là bắt buộc ở production');
  if (nodeEnv === 'production' && env.ENABLE_TEST_SUPPORT) errors.push('ENABLE_TEST_SUPPORT không được bật ở production');

  const config: AppConfig = {
    nodeEnv,
    port: Number(env.PORT ?? 3000),
    databaseUrl: need('DATABASE_URL'),
    jwtSigningKey,
    identityDocKey,
    jwtIssuer: env.JWT_ISSUER?.trim() || 'vehicleops',
    cookieSecure: env.COOKIE_SECURE === 'true',
    corsOrigins,
    customerAppUrl: need('CUSTOMER_APP_URL').replace(/\/$/, ''),
    internalAppUrl: need('INTERNAL_APP_URL').replace(/\/$/, ''),
    smtpUrl,
    refreshTtlHours: {
      customer: hours('REFRESH_TTL_CUSTOMER_HOURS', 168),
      internal: hours('REFRESH_TTL_INTERNAL_HOURS', 12),
    },
    runWorker: env.RUN_WORKER !== 'false',
    termsSubstitutionVersions,
    storage: {
      endpoint: need('S3_ENDPOINT'),
      region: env.S3_REGION?.trim() || 'us-east-1',
      accessKey: need('S3_ACCESS_KEY'),
      secretKey: need('S3_SECRET_KEY'),
      buckets: { general: env.S3_BUCKET_GENERAL?.trim() || 'vehicleops-general', identity: env.S3_BUCKET_IDENTITY?.trim() || 'vehicleops-identity' },
    },
  };
  if (errors.length > 0) throw new Error(`Cấu hình không hợp lệ:\n- ${errors.join('\n- ')}`);
  return config;
}
