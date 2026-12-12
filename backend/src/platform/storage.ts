import { CreateBucketCommand, DeleteObjectCommand, GetObjectCommand, HeadBucketCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { CONFIG, type AppConfig } from './config';

export const UPLOAD_URL_SECONDS = 600;
export const DOWNLOAD_URL_SECONDS = 300;

// Giấy tờ tùy thân ở bucket riêng (docs/backend/06 mục 4).
export type Bucket = 'general' | 'identity';

export interface ObjectRef {
  bucket: Bucket;
  key: string;
}

export abstract class Storage {
  abstract put(ref: ObjectRef, body: Buffer, contentType: string): Promise<void>;
  abstract get(ref: ObjectRef): Promise<Buffer>;
  abstract remove(ref: ObjectRef): Promise<void>;
  abstract uploadUrl(ref: ObjectRef, contentType: string, sizeBytes: number): Promise<string>;
  abstract downloadUrl(ref: ObjectRef): Promise<string>;
}

@Injectable()
export class S3Storage extends Storage implements OnModuleInit {
  private readonly client: S3Client;

  constructor(@Inject(CONFIG) private readonly config: AppConfig) {
    super();
    const { endpoint, region, accessKey, secretKey } = config.storage;
    // forcePathStyle cho MinIO; không để SDK tự thêm checksum vào URL ký sẵn vì trình duyệt không gửi được.
    this.client = new S3Client({ endpoint, region, credentials: { accessKeyId: accessKey, secretAccessKey: secretKey }, forcePathStyle: true, requestChecksumCalculation: 'WHEN_REQUIRED' });
  }

  // Môi trường phát triển tự tạo bucket; production do hạ tầng cấp sẵn (kèm mã hóa phía máy chủ).
  async onModuleInit(): Promise<void> {
    if (this.config.nodeEnv === 'production') return;
    for (const Bucket of Object.values(this.config.storage.buckets)) {
      await this.client.send(new HeadBucketCommand({ Bucket })).catch(() => this.client.send(new CreateBucketCommand({ Bucket })));
    }
  }

  private target(ref: ObjectRef) {
    return { Bucket: this.config.storage.buckets[ref.bucket], Key: ref.key };
  }

  async put(ref: ObjectRef, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(new PutObjectCommand({ ...this.target(ref), Body: body, ContentType: contentType }));
  }

  async get(ref: ObjectRef): Promise<Buffer> {
    const res = await this.client.send(new GetObjectCommand(this.target(ref)));
    return Buffer.from(await res.Body!.transformToByteArray());
  }

  async remove(ref: ObjectRef): Promise<void> {
    await this.client.send(new DeleteObjectCommand(this.target(ref)));
  }

  // Loại và kích thước nằm trong chữ ký: tải tệp khác loại, khác cỡ bị kho từ chối.
  uploadUrl(ref: ObjectRef, contentType: string, sizeBytes: number): Promise<string> {
    const command = new PutObjectCommand({ ...this.target(ref), ContentType: contentType, ContentLength: sizeBytes });
    return getSignedUrl(this.client, command, { expiresIn: UPLOAD_URL_SECONDS, signableHeaders: new Set(['content-type', 'content-length']) });
  }

  downloadUrl(ref: ObjectRef): Promise<string> {
    return getSignedUrl(this.client, new GetObjectCommand(this.target(ref)), { expiresIn: DOWNLOAD_URL_SECONDS });
  }
}
