import { createHash, randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Prisma, type StoredFile } from '@prisma/client';
import { type AccessScope, canAccessBranch } from '../../platform/access/scope';
import { AuditService } from '../../platform/audit';
import { Clock } from '../../platform/clock';
import { CONFIG, type AppConfig } from '../../platform/config';
import { Database, type Tx } from '../../platform/database';
import { problems } from '../../platform/problem';
import { DOWNLOAD_URL_SECONDS, Storage, UPLOAD_URL_SECONDS } from '../../platform/storage';
import { vnDateOf } from '../../platform/vn-date';
import type { CreateUploadDto, FileView, UploadTicket } from './files.dto';
import { specOf } from '../policy/parameters.registry';
import { bucketOf, matchesContentType, UPLOADERS } from './files.rules';

const STALE_UPLOAD_MS = 24 * 3600_000;
const SWEEP_MS = 3600_000;

export interface PreparedFile {
  objectKey: string;
  contentType: string;
  sizeBytes: number;
  checksum: string;
}

@Injectable()
export class FilesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Files');
  private retentionTimer: NodeJS.Timeout | undefined;
  private sweeper: NodeJS.Timeout | undefined;

  constructor(@Inject(CONFIG) private readonly config: AppConfig, private readonly db: Database, private readonly clock: Clock, private readonly storage: Storage, private readonly audit: AuditService) {}

  onModuleInit(): void {
    if (!this.config.runWorker) return;
    this.retentionTimer = setInterval(() => void this.removeExpiredDocuments().catch(() => this.logger.error('Không quét được hạn ảnh giấy tờ')), 24 * SWEEP_MS);
    this.sweeper = setInterval(() => void this.removeStale().catch((e: Error) => this.logger.error(`Dọn tệp tải dở: ${e.message}`)), SWEEP_MS);
  }

  onModuleDestroy(): void {
    clearInterval(this.retentionTimer);
    clearInterval(this.sweeper);
  }

  // Khóa đối tượng không chứa tên người hay mã nghiệp vụ.
  private keyOf(purpose: string, id: string): string {
    const [year, month] = vnDateOf(this.clock.now()).split('-');
    return `${purpose}/${year}/${month}/${id}`;
  }

  async createUpload(scope: AccessScope, dto: CreateUploadDto): Promise<UploadTicket> {
    if (!UPLOADERS[dto.purpose].includes(scope.activeRole)) throw problems.forbidden('Vai trò không được tải loại tệp này');
    const id = randomUUID();
    const objectKey = this.keyOf(dto.purpose, id);
    const now = this.clock.now();
    await this.db.client.storedFile.create({
      data: { id, object_key: objectKey, purpose: dto.purpose, content_type: dto.contentType, size_bytes: dto.sizeBytes, uploaded_by_account_id: scope.accountId, created_at: now },
    });
    const uploadUrl = await this.storage.uploadUrl({ bucket: bucketOf(dto.purpose), key: objectKey }, dto.contentType, dto.sizeBytes);
    return { fileId: id, uploadUrl, method: 'PUT', headers: { 'Content-Type': dto.contentType }, expiresAt: new Date(now.getTime() + UPLOAD_URL_SECONDS * 1000).toISOString() };
  }

  // Người tải xem được tệp của mình; hợp đồng, ảnh biên bản theo quyền xem bản ghi. Phase thêm tệp nghiệp vụ bổ sung quyền của mình.
  private async canRead(scope: AccessScope, file: StoredFile): Promise<boolean> {
    if (file.purpose === 'IDENTITY_DOCUMENT') return this.canReadIdentityDocument(scope, file);
    if (file.purpose === 'INCIDENT_PHOTO') {
      const link = await this.db.client.incidentEvidence.findFirst({
        where: { object_key: file.object_key }, select: { incident: { select: { branch_id: true } } },
      });
      if (!link || scope.audience === 'customer') return file.uploaded_by_account_id === scope.accountId;
      return (scope.activeRole === 'NVVH' || scope.activeRole === 'ROM') && canAccessBranch(scope, link.incident.branch_id);
    }
    if (file.uploaded_by_account_id === scope.accountId) return true;
    if (file.purpose === 'INSPECTION_PHOTO' || file.purpose === 'SIGNATURE') return this.canReadInspectionPhoto(scope, file.object_key);
    if (file.purpose !== 'CONTRACT') return false;
    const contract = await this.db.client.rentalContract.findFirst({ where: { object_key: file.object_key }, include: { rental_order: true } });
    if (!contract) return false;
    const order = contract.rental_order;
    return scope.audience === 'customer'
      ? order.customer_id === scope.customerId
      : (scope.activeRole === 'NVVH' || scope.activeRole === 'ROM') && canAccessBranch(scope, order.pickup_branch_id);
  }

  // Khách xem ảnh khi biên bản đã gửi cho họ (C-60); nhân viên theo chi nhánh nhận hoặc trả.
  private async canReadInspectionPhoto(scope: AccessScope, objectKey: string): Promise<boolean> {
    const photo = await this.db.client.inspectionPhoto.findFirst({ where: { object_key: objectKey }, include: { inspection: { include: { rental_order: true } } } });
    if (!photo) return false;
    const { status, rental_order: order } = photo.inspection;
    if (scope.audience === 'customer') return order.customer_id === scope.customerId && !['IN_PROGRESS', 'VOIDED'].includes(status);
    return (scope.activeRole === 'NVVH' || scope.activeRole === 'ROM') && (canAccessBranch(scope, order.pickup_branch_id) || canAccessBranch(scope, order.return_branch_id));
  }

  // Ảnh giấy tờ đã gắn vào đơn thì theo chi nhánh của đơn, kể cả với người đã chụp; chưa gắn thì chỉ người tải.
  private async canReadIdentityDocument(scope: AccessScope, file: StoredFile): Promise<boolean> {
    if (scope.activeRole !== 'NVVH' && scope.activeRole !== 'ROM') return false;
    const links = await this.db.client.rentalOrderDocument.findMany({ where: { identity_document: { object_key: file.object_key } }, include: { rental_order: true } });
    if (links.length === 0) return file.uploaded_by_account_id === scope.accountId;
    return links.some(({ rental_order: o }) => canAccessBranch(scope, o.pickup_branch_id) || canAccessBranch(scope, o.return_branch_id));
  }

  // Gắn tệp do chính người gọi tải vào nghiệp vụ, trong giao dịch của lệnh; trả khóa đối tượng.
  // Nội dung tệp chỉ đọc được ngoài giao dịch, nên tệp ở PENDING_UPLOAD tới khi verifyUploaded có checksum (ràng buộc của nhóm).
  async attach(scope: AccessScope, purpose: 'INSPECTION_PHOTO' | 'IDENTITY_DOCUMENT' | 'SIGNATURE', fileIds: string[], field = 'photoFileIds'): Promise<string[]> {
    const ids = [...new Set(fileIds)];
    const where = { id: { in: ids }, purpose, uploaded_by_account_id: scope.accountId, deleted_at: null };
    const files = await this.db.client.storedFile.findMany({ where, select: { object_key: true } });
    if (files.length !== ids.length) throw problems.validation([{ field, code: 'UNKNOWN_FILE' }]);
    return files.map((f) => f.object_key);
  }

  // Kiểm một tệp do chính người gọi tải lên, nếu chưa kiểm. Không phải tệp của họ thì để attach báo lỗi.
  async verifyOwned(accountId: string, fileId: string): Promise<void> {
    const file = await this.db.client.storedFile.findFirst({ where: { id: fileId, uploaded_by_account_id: accountId, checksum: null, deleted_at: null }, select: { object_key: true } });
    if (file) await this.verifyUploaded([file.object_key]);
  }

  private async checksum(file: StoredFile): Promise<string> {
    const body = await this.read(file.purpose, file.object_key).catch(() => null);
    if (!body) throw problems.guardFailed('Có ảnh chưa tải lên xong', [{ code: 'FILE_NOT_UPLOADED', target: file.id }]);
    if (!matchesContentType(body, file.content_type)) throw problems.guardFailed('Có tệp không đúng định dạng', [{ code: 'FILE_TYPE_MISMATCH', target: file.id }]);
    return createHash('sha256').update(body).digest('hex');
  }

  // Guard đọc kho trước giao dịch. Chỉ ghi checksum khi I01 thực sự gắn ảnh.
  async prepareIncidentPhotos(accountId: string, ids: string[]): Promise<Map<string, string>> {
    const files = await this.db.client.storedFile.findMany({
      where: { id: { in: ids }, purpose: 'INCIDENT_PHOTO', uploaded_by_account_id: accountId, deleted_at: null, content_type: { startsWith: 'image/' } },
      orderBy: { id: 'asc' },
    });
    if (files.length !== ids.length) throw problems.validation([{ field: 'photoFileIds', code: 'UNKNOWN_FILE' }]);
    const checksums = new Map<string, string>();
    for (const file of files) checksums.set(file.object_key, file.checksum ?? await this.checksum(file));
    return checksums;
  }

  async attachIncidentPhotos(tx: Tx, accountId: string, photos: Map<string, string>): Promise<void> {
    for (const [object_key, checksum] of photos) {
      const result = await tx.storedFile.updateMany({
        where: { object_key, purpose: 'INCIDENT_PHOTO', uploaded_by_account_id: accountId, deleted_at: null, status: 'PENDING_UPLOAD' },
        data: { status: 'ATTACHED', checksum },
      });
      if (!result.count) throw problems.validation([{ field: 'photoFileIds', code: 'UNKNOWN_FILE' }]);
    }
  }

  // Đọc tệp đã tải, đối chiếu chữ ký tệp rồi lưu checksum. Gọi ngoài giao dịch.
  async verifyUploaded(objectKeys: string[]): Promise<void> {
    for (const file of await this.db.client.storedFile.findMany({ where: { object_key: { in: objectKeys } } })) {
      await this.db.client.storedFile.update({ where: { object_key: file.object_key }, data: { status: 'ATTACHED', checksum: await this.checksum(file) } });
    }
  }

  async download(scope: AccessScope, id: string): Promise<FileView> {
    const file = await this.db.client.storedFile.findUnique({ where: { id } });
    if (!file || file.deleted_at) throw problems.notFound('Không có tệp');
    if (!(await this.canRead(scope, file))) throw problems.forbidden('Không có quyền xem tệp này');
    // Mỗi lượt cấp URL ảnh giấy tờ đều lưu vết (NFR-03).
    if (file.purpose === 'IDENTITY_DOCUMENT') await this.audit.record({ action: 'VIEW_IDENTITY_DOCUMENT', entityType: 'StoredFile', entityId: file.object_key, payload: { fileId: file.id } });
    const downloadUrl = await this.storage.downloadUrl({ bucket: bucketOf(file.purpose), key: file.object_key });
    return { fileId: file.id, purpose: file.purpose, contentType: file.content_type, downloadUrl, expiresAt: new Date(this.clock.now().getTime() + DOWNLOAD_URL_SECONDS * 1000).toISOString() };
  }

  // Tệp do máy chủ sinh: đẩy lên kho trước (ngoài giao dịch), ghi dòng trong giao dịch nghiệp vụ.
  async putGenerated(purpose: 'CONTRACT', body: Buffer, contentType: string): Promise<PreparedFile> {
    const objectKey = this.keyOf(purpose, randomUUID());
    await this.storage.put({ bucket: bucketOf(purpose), key: objectKey }, body, contentType);
    return { objectKey, contentType, sizeBytes: body.length, checksum: createHash('sha256').update(body).digest('hex') };
  }

  async record(tx: Tx, purpose: 'CONTRACT', file: PreparedFile): Promise<void> {
    await tx.storedFile.create({
      data: { object_key: file.objectKey, purpose, status: 'ATTACHED', content_type: file.contentType, size_bytes: file.sizeBytes, checksum: file.checksum, created_at: this.clock.now() },
    });
  }

  read(purpose: string, objectKey: string): Promise<Buffer> {
    return this.storage.get({ bucket: bucketOf(purpose), key: objectKey });
  }

  async lockDocumentFiles(tx: Tx, keys: string[]): Promise<void> {
    const files = await tx.$queryRaw<{ object_key: string }[]>`
      SELECT object_key FROM stored_file WHERE object_key IN (${Prisma.join(keys)})
        AND deleted_at IS NULL ORDER BY object_key FOR UPDATE`;
    if (files.length !== new Set(keys).size) throw problems.validation([{ field: 'frontFileId', code: 'UNKNOWN_FILE' }]);
  }

  private expiredDocuments(tx: Tx, key?: string) {
    const now = this.clock.now();
    // Một ảnh có thể gắn với nhiều giấy tờ. NULL gồm cả đơn chưa tất toán và khiếu nại đang mở.
    const defaultDays = specOf('DOCUMENT_RETENTION_DAYS')!.default;
    return tx.$queryRaw<{ object_key: string }[]>`
      SELECT f.object_key FROM stored_file f
      JOIN identity_document d ON d.object_key = f.object_key
      JOIN v_identity_document_retention r ON r.identity_document_id = d.id
      WHERE f.purpose = 'IDENTITY_DOCUMENT'
        ${key ? Prisma.sql`AND f.object_key = ${key}` : Prisma.empty}
        AND (f.deleted_at IS NULL OR NOT EXISTS (
          SELECT 1 FROM audit_event a WHERE a.entity_type = 'StoredFile' AND a.entity_id = f.object_key
            AND a.action = 'DELETE_IDENTITY_DOCUMENT'
        ))
      GROUP BY f.object_key HAVING bool_and(
        NOT r.on_hold AND r.retention_anchor IS NOT NULL
        AND coalesce(r.delete_after, r.retention_anchor + make_interval(days => ${defaultDays}::int)) <= ${now}
      )`;
  }

  async removeExpiredDocuments(): Promise<number> {
    const due = await this.expiredDocuments(this.db.client);
    let removed = 0;
    for (const { object_key } of due) {
      try {
        // Chặn gắn lại ảnh trước khi xóa ngoài giao dịch. Thiếu lưu vết hoàn tất thì lần quét sau thử lại.
        const ready = await this.db.run(async (tx) => {
          await tx.$queryRaw`SELECT object_key FROM stored_file WHERE object_key = ${object_key} FOR UPDATE`;
          if (!(await this.expiredDocuments(tx, object_key)).length) return false;
          await tx.storedFile.updateMany({ where: { object_key, deleted_at: null }, data: { deleted_at: this.clock.now() } });
          return true;
        });
        if (!ready) continue;
        await this.storage.remove({ bucket: 'identity', key: object_key });
        const deleted = await this.db.run(async (tx) => {
          await tx.$queryRaw`SELECT object_key FROM stored_file WHERE object_key = ${object_key} FOR UPDATE`;
          const entry = { action: 'DELETE_IDENTITY_DOCUMENT', entity_type: 'StoredFile', entity_id: object_key };
          if (await tx.auditEvent.findFirst({ where: entry })) return 0;
          await this.audit.record({ action: entry.action, entityType: entry.entity_type, entityId: object_key, actorId: null });
          return 1;
        });
        removed += deleted;
      } catch {
        this.logger.error('Xóa ảnh giấy tờ thất bại, sẽ thử lại ở lần quét sau');
      }
    }
    return removed;
  }

  async removeStale(): Promise<number> {
    const stale = await this.db.client.storedFile.findMany({ where: { status: 'PENDING_UPLOAD', deleted_at: null, inspection_photos: { none: {} }, identity_documents: { none: {} }, created_at: { lt: new Date(this.clock.now().getTime() - STALE_UPLOAD_MS) } }, take: 200 });
    let removed = 0;
    for (const file of stale) {
      if (file.purpose === 'INCIDENT_PHOTO') {
        // Tranh cùng dòng với I01. Không xóa ảnh vừa được gắn sau khi quét danh sách.
        const claimed = await this.db.client.storedFile.updateMany({
          where: { id: file.id, status: 'PENDING_UPLOAD', deleted_at: null }, data: { deleted_at: this.clock.now() },
        });
        if (!claimed.count) continue;
        try {
          await this.storage.remove({ bucket: bucketOf(file.purpose), key: file.object_key });
        } catch (error) {
          await this.db.client.storedFile.update({ where: { id: file.id }, data: { deleted_at: null } });
          throw error;
        }
        removed++;
        continue;
      }
      await this.storage.remove({ bucket: bucketOf(file.purpose), key: file.object_key });
      await this.db.client.storedFile.update({ where: { object_key: file.object_key }, data: { deleted_at: this.clock.now() } });
      removed++;
    }
    return removed;
  }
}
