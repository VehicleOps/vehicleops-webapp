import { type ObjectRef, Storage } from '../platform/storage';

export class MemoryStorage extends Storage {
  readonly objects = new Map<string, Buffer>();
  private id = (ref: ObjectRef) => `${ref.bucket}/${ref.key}`;

  put(ref: ObjectRef, body: Buffer): Promise<void> {
    this.objects.set(this.id(ref), body);
    return Promise.resolve();
  }
  get(ref: ObjectRef): Promise<Buffer> {
    const body = this.objects.get(this.id(ref));
    return body ? Promise.resolve(body) : Promise.reject(new Error('Không có đối tượng'));
  }
  remove(ref: ObjectRef): Promise<void> {
    this.objects.delete(this.id(ref));
    return Promise.resolve();
  }
  uploadUrl(ref: ObjectRef): Promise<string> {
    return Promise.resolve(`http://storage.test/${this.id(ref)}?upload`);
  }
  downloadUrl(ref: ObjectRef): Promise<string> {
    return Promise.resolve(`http://storage.test/${this.id(ref)}`);
  }
}
