import { Ajv } from 'ajv';

export const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'VERY_HIGH'] as const;
export const PRIORITIES = ['NOT_NEEDED', 'NOT_URGENT', 'URGENT', 'MOST_URGENT'] as const;
export const ACTIONS = [
  'Sửa trước khi khai thác', 'Ghi nhận, khai thác tiếp', 'Chuyển garage', 'Liên hệ bảo hiểm', 'Lập hồ sơ vi phạm',
] as const;
export type Tier = {
  severity: (typeof SEVERITIES)[number];
  priority: (typeof PRIORITIES)[number];
  suggestedAction: (typeof ACTIONS)[number];
  blocksOperation: boolean;
  rationale: string;
};
export type ModelTier = Tier & { confidence: number };
export type ProposalInput = {
  type: string;
  groups: string[];
  description: string;
  findings: string;
  suspended: boolean;
  vehicleType: string;
  energySource: string;
  odometer: number;
  previousIncidents90Days: number;
};

const properties = {
  severity: { type: 'string', enum: SEVERITIES },
  priority: { type: 'string', enum: PRIORITIES },
  suggestedAction: { type: 'string', enum: ACTIONS },
  blocksOperation: { type: 'boolean' },
  rationale: { type: 'string', minLength: 1, maxLength: 500, pattern: '\\S' },
};
const modelProperties = { ...properties, confidence: { type: 'number', minimum: 0, maximum: 1 } };
export const MODEL_SCHEMA = {
  type: 'object', properties: modelProperties, required: Object.keys(modelProperties), additionalProperties: false,
};
const ajv = new Ajv();
const validModel = ajv.compile<ModelTier>(MODEL_SCHEMA);
const validRule = ajv.compile<Tier>({ ...MODEL_SCHEMA, properties, required: Object.keys(properties) });

export function checkedModel(value: unknown, baseline: Tier): ModelTier | null {
  if (!validModel(value)) return null;
  if (SEVERITIES.indexOf(value.severity) < SEVERITIES.indexOf(baseline.severity)
    || PRIORITIES.indexOf(value.priority) < PRIORITIES.indexOf(baseline.priority)
    || (baseline.blocksOperation && !value.blocksOperation)
    || (value.blocksOperation && value.suggestedAction === 'Ghi nhận, khai thác tiếp')) return null;
  return value;
}

export function checkedRule(value: Tier): Tier {
  if (!validRule(value)) throw new Error('Mức nền RP-01 không đúng lược đồ');
  return value;
}

// D-50: chỉ lưu và gửi bản che, không chuyển ảnh, tên người hoặc mã tài khoản.
export function redact(text: string, names: string[]): string {
  let clean = text.normalize('NFC').replace(/\s+/gu, ' ').trim()
    .replace(/https?:\/\/\S+/giu, '[liên kết]')
    .replace(/(?<!\S)\S+@\S+/gu, '[email]');
  for (const name of names) {
    const escaped = name.normalize('NFC').trim().replace(/\s+/gu, ' ').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!escaped) continue;
    const plain = escaped.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/gu, 'd');
    clean = clean.replace(new RegExp(escaped, 'giu'), '[họ tên]');
    if (plain && plain !== escaped) clean = clean.replace(new RegExp(plain, 'giu'), '[họ tên]');
  }
  return clean
    .replace(/(?:Nguyễn|Trần|Lê|Phạm|Hoàng|Huỳnh|Phan|Vũ|Võ|Đặng|Bùi|Đỗ|Hồ|Ngô|Dương|Lý)(?: \p{Lu}\p{L}*){1,5}/gu, '[họ tên]')
    .replace(/(?:CCCD|GPLX|CMND|giấy phép lái xe|căn cước)\s*(?:số)?\s*[:#-]?\s*[a-z]{0,4}[ .-]*\d(?:[ .()/-]*\d)*/giu, '[giấy tờ]')
    .replace(/\+?(?:\d[ .()/-]*){6,}\d/gu, '[số]');
}
