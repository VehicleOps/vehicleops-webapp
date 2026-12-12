import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../platform/audit';
import { CONFIG, type AppConfig } from '../../platform/config';
import { Database, type Tx } from '../../platform/database';
import { type Page, pageWindow, type PageQuery } from '../../platform/pagination';
import { ProblemError, problems } from '../../platform/problem';
import { encryptDocNumber, maskDocNumber } from './identity-doc';
import { isValidPhone, normalizeEmail, normalizePhone } from './identifiers';

export interface CustomerRecord {
  id: string; fullName: string; phone: string; email: string | null;
  status: string; version: number; createdAt: Date; lastLoginAt: Date | null;
}

export interface NewIdentityDocument {
  customerId: string; capturedBy: string; type: string; docNumber: string;
  licenseClass: string | null; expiryDate: Date | null; objectKey: string; capturedAt: Date;
}

const SELECT = { account_id: true, account: { select: { full_name: true, phone: true, email: true, status: true, version: true, created_at: true, last_login_at: true } } } satisfies Prisma.CustomerAccountSelect;
type Row = Prisma.CustomerAccountGetPayload<{ select: typeof SELECT }>;

const record = ({ account_id, account: a }: Row): CustomerRecord => ({
  id: account_id, fullName: a.full_name, phone: a.phone, email: a.email, status: a.status, version: a.version, createdAt: a.created_at, lastLoginAt: a.last_login_at,
});

@Injectable()
export class CustomerAccountsService {
  constructor(@Inject(CONFIG) private readonly config: AppConfig, private readonly db: Database, private readonly audit: AuditService) {}

  // Tại quầy chỉ tìm đúng số điện thoại hoặc đúng số giấy tờ (UC-10), không duyệt danh sách khách.
  async findAtCounter(by: { phone?: string; docNumber?: string }): Promise<CustomerRecord[]> {
    let where: Prisma.CustomerAccountWhereInput;
    if (by.docNumber) where = { identity_documents: { some: { doc_number_enc: encryptDocNumber(this.config.identityDocKey, by.docNumber) } } };
    else {
      const phone = normalizePhone(by.phone ?? '');
      if (!isValidPhone(phone)) throw problems.validation([{ field: 'phone', code: phone ? 'INVALID_FORMAT' : 'REQUIRED' }]);
      where = { account: { phone } };
    }
    return (await this.db.client.customerAccount.findMany({ where, select: SELECT, take: 10 })).map(record);
  }

  async list(query: PageQuery & { q?: string }): Promise<Page<CustomerRecord>> {
    const q = query.q?.trim();
    const contains = { contains: q ?? '', mode: 'insensitive' as const };
    const where: Prisma.CustomerAccountWhereInput = q ? { account: { OR: [{ full_name: contains }, { phone: contains }, { email: contains }] } } : {};
    const { page, pageSize, skip, take } = pageWindow(query);
    const [total, rows] = await Promise.all([
      this.db.client.customerAccount.count({ where }),
      this.db.client.customerAccount.findMany({ where, select: SELECT, orderBy: [{ account: { created_at: 'desc' } }, { account_id: 'asc' }], skip, take }),
    ]);
    return { items: rows.map(record), meta: { total, page, pageSize } };
  }

  // Hồ sơ tạo tại quầy chưa có mật khẩu; khách có email đặt mật khẩu qua luồng quên mật khẩu.
  async create(input: { fullName: string; phone: string; email?: string }): Promise<CustomerRecord> {
    const phone = normalizePhone(input.phone);
    if (!isValidPhone(phone)) throw problems.validation([{ field: 'phone', code: 'INVALID_FORMAT' }]);
    const email = input.email ? normalizeEmail(input.email) : null;
    const taken = async () => {
      const found = await this.db.client.account.findFirst({ where: { OR: [{ phone }, ...(email ? [{ email }] : [])] }, select: { customer: { select: { account_id: true } } } });
      return found && new ProblemError(409, 'ACCOUNT_ALREADY_EXISTS', 'Số điện thoại hoặc email đã có hồ sơ', [], found.customer ? { existingCustomerId: found.customer.account_id } : {});
    };
    const existing = await taken();
    if (existing) throw existing;
    try {
      return await this.db.run(async (tx) => {
        const account = await tx.account.create({ data: { email, phone, full_name: input.fullName.trim(), customer: { create: {} } } });
        await this.audit.record({ action: 'CREATE', entityType: 'CustomerAccount', entityId: account.id, payload: { channel: 'COUNTER' } });
        return record(await tx.customerAccount.findUniqueOrThrow({ where: { account_id: account.id }, select: SELECT }));
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw problems.conflict('ACCOUNT_ALREADY_EXISTS', 'Số điện thoại hoặc email đã có hồ sơ');
      throw e;
    }
  }

  // Ngày sinh chỉ điền khi hồ sơ chưa có (D-40). Gọi trong giao dịch của lệnh giấy tờ.
  async fillBirthDate(tx: Tx, customerId: string, dateOfBirth: string): Promise<void> {
    const { count } = await tx.account.updateMany({ where: { id: customerId, date_of_birth: null }, data: { date_of_birth: new Date(`${dateOfBirth}T00:00:00Z`), version: { increment: 1 } } });
    if (count > 0) await this.audit.record({ action: 'SET_BIRTH_DATE', entityType: 'CustomerAccount', entityId: customerId });
  }

  async addDocument(tx: Tx, doc: NewIdentityDocument): Promise<{ id: string; docNumberMasked: string }> {
    const created = await tx.identityDocument.create({
      data: {
        customer_id: doc.customerId, captured_by_staff_id: doc.capturedBy, doc_type: doc.type, doc_number_enc: encryptDocNumber(this.config.identityDocKey, doc.docNumber),
        license_class: doc.licenseClass, expiry_date: doc.expiryDate, object_key: doc.objectKey, captured_at: doc.capturedAt,
      },
      select: { id: true },
    });
    return { id: created.id, docNumberMasked: maskDocNumber(doc.docNumber) };
  }
}
