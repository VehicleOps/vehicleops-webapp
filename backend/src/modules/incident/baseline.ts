import { checkedRule, type ProposalInput, type Tier } from '../ai/rp01';

// [PROPOSED] D-51: mức nền kiểm thử cho ROM, không tự thay đổi xe hoặc tiền.
const BASELINES = {
  VEHICLE_LOST: {
    severity: 'VERY_HIGH', priority: 'MOST_URGENT', blocksOperation: true,
    suggestedAction: 'Liên hệ bảo hiểm', rationale: 'Xe được báo mất hoặc bị tạm giữ.',
  },
  ACCIDENT: {
    severity: 'VERY_HIGH', priority: 'MOST_URGENT', blocksOperation: true,
    suggestedAction: 'Liên hệ bảo hiểm', rationale: 'Sự cố được ghi nhận là tai nạn.',
  },
  SAFETY_DAMAGE: {
    severity: 'VERY_HIGH', priority: 'URGENT', blocksOperation: true,
    suggestedAction: 'Sửa trước khi khai thác', rationale: 'Biên bản ghi nhận hư hỏng thuộc nhóm an toàn.',
  },
  BREAKDOWN: {
    severity: 'HIGH', priority: 'URGENT', blocksOperation: true,
    suggestedAction: 'Chuyển garage', rationale: 'Xe hỏng, không thể vận hành bình thường.',
  },
  DAMAGE: {
    severity: 'MEDIUM', priority: 'NOT_URGENT', blocksOperation: false,
    suggestedAction: 'Ghi nhận, khai thác tiếp', rationale: 'Hư hỏng không thuộc nhóm an toàn của biên bản.',
  },
  OTHER: {
    severity: 'MEDIUM', priority: 'NOT_URGENT', blocksOperation: false,
    suggestedAction: 'Ghi nhận, khai thác tiếp', rationale: 'Loại sự cố khác, cần quản lý xem xét.',
  },
  TRAFFIC_VIOLATION: {
    severity: 'LOW', priority: 'NOT_URGENT', blocksOperation: false,
    suggestedAction: 'Lập hồ sơ vi phạm', rationale: 'Sự cố là vi phạm giao thông.',
  },
} satisfies Record<string, Tier>;

// D-51: nhóm an toàn gồm cả đèn, lốp, biên bản ghi hai mục này trong nhóm ngoại thất.
const SAFETY = ['AN_TOAN', 'NGOAI_THAT.DEN', 'NGOAI_THAT.LOP'];

export function baselineFor(input: Pick<ProposalInput, 'type' | 'groups' | 'suspended'>): Tier {
  const key = input.suspended ? 'VEHICLE_LOST'
    : input.type === 'DAMAGE' && input.groups.some((group) => SAFETY.includes(group)) ? 'SAFETY_DAMAGE' : input.type;
  return checkedRule(Object.hasOwn(BASELINES, key) ? BASELINES[key as keyof typeof BASELINES] : BASELINES.OTHER);
}
