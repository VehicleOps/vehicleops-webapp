import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { Storage } from '../src/platform/storage';
import { ownerQuery, type Started } from './helpers';

export const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
export const GROUPS = ['ODO', 'NHIEN_LIEU', 'NGOAI_THAT', 'AN_TOAN', 'NOI_THAT', 'PHU_KIEN'];

export const section = (group: string, photoFileIds: string[] = [], extra: object = {}) => ({
  items: [], photoFileIds, ...(group === 'ODO' && { odo: 1000 }), ...(group === 'NHIEN_LIEU' && { energyLevel: 80 }), ...extra,
});

export function inspectionApi(app: () => Started) {
  const api = (auth: string) => ({
    get: (path: string) => app().http().get(`/api/v1${path}`).set('Authorization', auth),
    put: (path: string, body: object) => app().http().put(`/api/v1${path}`).set('Authorization', auth).set('Idempotency-Key', randomUUID()).send(body),
    post: (path: string, version?: number, body: object = {}) => {
      const req = app().http().post(`/api/v1${path}`).set('Authorization', auth);
      return (version === undefined ? req : req.set('If-Match', `"v${version}"`)).send(body);
    },
  });

  // body null: xin URL nhưng không tải lên.
  async function upload(auth: string, purpose: 'INSPECTION_PHOTO' | 'SIGNATURE' | 'IDENTITY_DOCUMENT' = 'INSPECTION_PHOTO', body: Buffer | null = JPEG) {
    const res = await api(auth).post('/uploads', undefined, { purpose, contentType: 'image/jpeg', sizeBytes: JPEG.length });
    const fileId = res.body.fileId as string;
    if (body) {
      const [file] = await ownerQuery<{ object_key: string }>('SELECT object_key FROM stored_file WHERE id = $1', [fileId]);
      await app().app.get(Storage).put({ bucket: purpose === 'IDENTITY_DOCUMENT' ? 'identity' : 'general', key: file!.object_key }, body, 'image/jpeg');
    }
    return fileId;
  }

  async function fill(auth: string, id: string) {
    const photos = await Promise.all([upload(auth), upload(auth), upload(auth), upload(auth), upload(auth)]);
    let version = 0;
    for (const group of GROUPS) {
      const ids = group === 'ODO' ? photos.slice(0, 1) : group === 'NGOAI_THAT' ? photos.slice(1) : [];
      const res = await api(auth).put(`/inspections/${id}/sections/${group}`, section(group, ids));
      expect(res.status).toBe(200);
      version = res.body.version;
    }
    return { version, photos };
  }

  return { api, upload, fill };
}
