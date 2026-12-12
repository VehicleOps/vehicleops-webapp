import { GenericContainer, type StartedTestContainer, Wait } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AppConfig } from '../src/platform/config';
import { S3Storage } from '../src/platform/storage';

let minio: StartedTestContainer;
let storage: S3Storage;

// Adapter thật trên MinIO thật: các test khác dùng kho trong bộ nhớ.
beforeAll(async () => {
  // Cùng image với deploy/docker-compose.dev.yml.
  minio = await new GenericContainer('cgr.dev/chainguard/minio@sha256:8f5871e8b468f4495c6c25abd7823e8b41dd8e74eb3c6befc0447a22bcb24ad5')
    .withCommand(['server', '/data'])
    .withEnvironment({ MINIO_ROOT_USER: 'vehicleops', MINIO_ROOT_PASSWORD: 'vehicleops-secret' })
    .withExposedPorts(9000)
    .withWaitStrategy(Wait.forHttp('/minio/health/ready', 9000))
    .start();
  storage = new S3Storage({
    nodeEnv: 'test',
    storage: { endpoint: `http://${minio.getHost()}:${minio.getMappedPort(9000)}`, region: 'us-east-1', accessKey: 'vehicleops', secretKey: 'vehicleops-secret', buckets: { general: 'general', identity: 'identity' } },
  } as AppConfig);
  await storage.onModuleInit();
});
afterAll(async () => { await minio?.stop(); });

describe('S3Storage với MinIO', () => {
  const ref = { bucket: 'general' as const, key: 'INCIDENT_PHOTO/2026/12/a' };
  const body = Buffer.from('noi dung anh');
  const send = (url: string, data: Buffer, type: string) => fetch(url, { method: 'PUT', headers: { 'Content-Type': type }, body: new Uint8Array(data) });

  it('URL ký sẵn chỉ nhận đúng loại và kích thước; tải xuống lại đúng nội dung', async () => {
    const url = await storage.uploadUrl(ref, 'image/jpeg', body.length);
    expect((await send(url, body, 'text/html')).status).toBe(403);
    expect((await send(url, Buffer.concat([body, body]), 'image/jpeg')).status).toBe(403);
    expect((await send(url, body, 'image/jpeg')).status).toBe(200);
    expect(Buffer.from(await (await fetch(await storage.downloadUrl(ref))).arrayBuffer())).toEqual(body);
    await storage.remove(ref);
    expect((await fetch(await storage.downloadUrl(ref))).status).toBe(404);
  });

  it('ghi, đọc trực tiếp; bucket không công khai', async () => {
    await storage.put({ bucket: 'identity', key: 'x' }, body, 'image/png');
    expect(await storage.get({ bucket: 'identity', key: 'x' })).toEqual(body);
    const url = new URL(await storage.downloadUrl({ bucket: 'identity', key: 'x' }));
    expect((await fetch(`${url.origin}${url.pathname}`)).status).toBe(403);
  });
});
