import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../modules/identity/password';

// Dữ liệu mẫu cho phát triển và kiểm thử: tên theo quy ước ở CLAUDE.md, đăng nhập `<mã>@vehicleops.local`.
// Mật khẩu chung khớp bộ E2E hiện có; không bao giờ chạy ở production.
export const DEMO_PASSWORD = 'Demo@12345';

const BRANCHES = [
  { key: 'q1', name: 'Chi nhánh Quận 1', address: 'Quận 1, TP. Hồ Chí Minh', phone: '0281000001' },
  { key: 'q3', name: 'Chi nhánh Quận 3', address: 'Quận 3, TP. Hồ Chí Minh', phone: '0281000003' },
  { key: 'td', name: 'Chi nhánh Thủ Đức', address: 'TP. Thủ Đức, TP. Hồ Chí Minh', phone: '0281000009' },
  { key: 'bt', name: 'Chi nhánh Bình Thạnh', address: 'Quận Bình Thạnh, TP. Hồ Chí Minh', phone: '0281000007' },
] as const;

type Assignment = { role: 'DIRECTOR' | 'BRANCH_MANAGER' | 'IT_ADMIN' | 'NVVH'; branch?: (typeof BRANCHES)[number]['key'] };
const STAFF: { token: string; code: string; name: string; phone: string; assignments: Assignment[] }[] = [
  { token: 'rom1', code: 'NV-0001', name: 'Phạm Long', phone: '0910000001', assignments: [{ role: 'BRANCH_MANAGER', branch: 'q1' }, { role: 'BRANCH_MANAGER', branch: 'q3' }] },
  { token: 'gd1', code: 'NV-0002', name: 'Trần Hùng', phone: '0910000002', assignments: [{ role: 'DIRECTOR' }] },
  { token: 'it1', code: 'NV-0003', name: 'Đặng Quân', phone: '0910000003', assignments: [{ role: 'IT_ADMIN' }] },
  { token: 'nvvh-q1', code: 'NV-0004', name: 'Nguyễn Văn', phone: '0910000004', assignments: [{ role: 'NVVH', branch: 'q1' }] },
  { token: 'nvvh-q1b', code: 'NV-0005', name: 'Lê Hoa', phone: '0910000005', assignments: [{ role: 'NVVH', branch: 'q1' }] },
  { token: 'nvvh-q3', code: 'NV-0006', name: 'Mai Anh', phone: '0910000006', assignments: [{ role: 'NVVH', branch: 'q3' }] },
  { token: 'rom-nvvh', code: 'NV-0007', name: 'Hồ Nam', phone: '0910000007', assignments: [{ role: 'BRANCH_MANAGER', branch: 'td' }, { role: 'NVVH', branch: 'td' }] },
  { token: 'gd-rom', code: 'NV-0008', name: 'Quốc Bảo', phone: '0910000008', assignments: [{ role: 'DIRECTOR' }, { role: 'BRANCH_MANAGER', branch: 'bt' }] },
];
const CUSTOMERS = [
  { token: 'kh1', name: 'Lê Thảo', phone: '0900000001' },
  { token: 'kh2', name: 'Ngô Tuấn', phone: '0900000002' },
];
const VEHICLE_REPLACEMENT_CLAUSE = 'Khi cơ sở không thể giao xe đã phân, khách có thể đồng ý nhận xe khác cùng loại có giá ngày không thấp hơn giá đã chốt. Giá thuê và tiền cọc giữ nguyên. Khách xác nhận bằng cách ký biên bản bàn giao ghi mẫu xe và biển số thực tế. Nếu khách từ chối, cơ sở hủy đơn và hoàn đủ tiền cọc, tiền thuê đã thu.';
const POLICIES = [
  { type: 'RENTAL_TERMS', title: 'Điều khoản thuê xe', content: VEHICLE_REPLACEMENT_CLAUSE },
  { type: 'SERVICE_PROCESSING', title: 'Xử lý dữ liệu để cung cấp dịch vụ thuê xe', content: 'Chúng tôi xử lý dữ liệu của bạn để cung cấp dịch vụ thuê xe.' },
  { type: 'IDENTITY_DOCUMENTS', title: 'Lưu giấy tờ định danh và giấy phép lái xe', content: 'Ảnh giấy tờ được lưu tối đa theo thời hạn quy định.' },
  { type: 'MARKETING', title: 'Nhận thông tin ưu đãi', content: 'Bạn đồng ý nhận thông tin ưu đãi từ VehicleOps.' },
  { type: 'AI_PERSONALIZATION', title: 'Gợi ý mẫu xe phù hợp bằng AI', content: 'Dữ liệu thuê xe của bạn được dùng để gợi ý mẫu xe.' },
];

export async function seedDemo(prisma: PrismaClient): Promise<void> {
  const password_hash = await hashPassword(DEMO_PASSWORD);
  await prisma.$transaction(async (tx) => {
    const roles = new Map((await tx.role.findMany()).map((r) => [r.name, r.id]));
    const branchIds = new Map<string, string>();
    for (const b of BRANCHES) {
      branchIds.set(b.key, (await tx.branch.create({ data: { name: b.name, address: b.address, phone: b.phone, is_active: true } })).id);
    }
    const staffIds = new Map<string, string>();
    for (const s of STAFF) {
      const account = await tx.account.create({
        data: { email: `${s.token}@vehicleops.local`, phone: s.phone, password_hash, full_name: s.name, staff: { create: { staff_code: s.code } } },
      });
      staffIds.set(s.token, account.id);
      for (const a of s.assignments) {
        await tx.roleAssignment.create({
          data: { staff_id: account.id, role_id: roles.get(a.role)!, branch_id: a.branch ? branchIds.get(a.branch)! : null },
        });
      }
    }
    // Mã nhân viên cấp tiếp theo bắt đầu sau mã mẫu cuối (NV-0008).
    await tx.$executeRaw`SELECT setval('staff_code_seq', (SELECT max(substr(staff_code, 4)::int) FROM staff_account))`;
    const customerIds = new Map<string, string>();
    for (const c of CUSTOMERS) {
      customerIds.set(c.token, (await tx.account.create({
        data: { email: `${c.token}@vehicleops.local`, phone: c.phone, password_hash, full_name: c.name, customer: { create: {} } },
      })).id);
    }

    // Trigger của nhóm chỉ cho Giám đốc tạo văn bản và đọc người thao tác từ app.staff_id.
    const director = staffIds.get('gd1')!;
    await tx.$executeRaw`SELECT set_config('app.staff_id', ${director}, true)`;
    const policyIds = new Map<string, string>();
    for (const p of POLICIES) {
      const policy = await tx.policy.create({ data: {
        ...(p.type === 'RENTAL_TERMS' && { id: '8cb39b98-910a-4aeb-9de1-1cabcd93d266' }),
        title: p.title, policy_type: p.type,
      } });
      policyIds.set(p.type, policy.id);
      await tx.policyVersion.create({
        data: { policy_id: policy.id, content: p.content, status: 'published', effective_from: new Date('2026-10-01T00:00:00+07:00'), author_staff_id: director },
      });
    }
    for (const purpose of ['SERVICE_PROCESSING', 'IDENTITY_DOCUMENTS']) {
      for (const customer of customerIds.values()) {
        await tx.consentRecord.create({ data: { customer_id: customer, policy_id: policyIds.get(purpose)!, version_no: 1 } });
      }
    }
  });
}
