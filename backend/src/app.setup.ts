import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';

type OperationObject = NonNullable<OpenAPIObject['paths'][string]['get']>;
type ParameterObject = Extract<NonNullable<OperationObject['parameters']>[number], { in: string }>;
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import { CONFIG, type AppConfig } from './platform/config';
import { ProblemFilter } from './platform/problem.filter';
import { requestContextMiddleware } from './platform/request-context';
import { validationPipe } from './platform/validation';

const NO_STORE = /^\/api\/v1\/(auth|me|customer-accounts|files|uploads)(\/|$)/;

export function configureApp(app: INestApplication): void {
  const config = app.get<AppConfig>(CONFIG);
  app.setGlobalPrefix('api/v1', { exclude: ['health', 'demo/(.*)'] });
  app.use(requestContextMiddleware);
  app.use(cookieParser());
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (NO_STORE.test(req.path)) res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.enableCors({
    origin: config.corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'If-Match', 'Idempotency-Key', 'Last-Event-ID', 'X-Request-Id'],
    exposedHeaders: ['ETag', 'Location', 'Retry-After', 'Idempotent-Replayed', 'X-Request-Id'],
    maxAge: 600,
  });
  app.useGlobalPipes(validationPipe());
  app.useGlobalFilters(new ProblemFilter());
}

const PROBLEM_REF = { $ref: '#/components/schemas/ProblemDetails' };
const problemResponse = (description: string) => ({ description, content: { 'application/problem+json': { schema: PROBLEM_REF } } });

// Phản hồi lỗi chung theo quy ước API (docs/backend/04 mục 4) để client sinh tự động có kiểu cho lỗi:
// thêm theo đặc điểm của từng thao tác, không phải danh sách đầy đủ mọi lỗi nghiệp vụ.
function addProblemResponses(doc: OpenAPIObject): void {
  doc.components ??= {};
  doc.components.schemas = {
    ...doc.components.schemas,
    ProblemDetails: {
      type: 'object',
      required: ['type', 'title', 'status', 'code'],
      properties: {
        type: { type: 'string' }, title: { type: 'string' }, status: { type: 'integer' }, code: { type: 'string' }, detail: { type: 'string' },
        errors: {
          type: 'array',
          items: { type: 'object', required: ['code'], properties: { code: { type: 'string' }, field: { type: 'string' }, target: { type: 'string' } }, additionalProperties: true },
        },
      },
      additionalProperties: true,
    },
  };
  for (const [path, item] of Object.entries(doc.paths)) {
    for (const [method, op] of Object.entries(item as Record<string, OperationObject>)) {
      if (!['get', 'post', 'put', 'patch', 'delete'].includes(method)) continue;
      const params = (op.parameters ?? []) as ParameterObject[];
      const secured = (op.security ?? []).length > 0;
      const add = (status: string, description: string) => { op.responses[status] ??= problemResponse(description); };
      if (op.requestBody || params.some((p) => p.in === 'query' || p.in === 'path')) add('400', 'Dữ liệu không hợp lệ (VALIDATION_ERROR)');
      if (secured) { add('401', 'Thiếu hoặc hết hạn token (UNAUTHENTICATED)'); add('403', 'Không có quyền (FORBIDDEN)'); }
      if (path.includes('{')) add('404', 'Không tìm thấy (NOT_FOUND)');
      if (params.some((p) => p.in === 'header' && p.name === 'If-Match')) { add('412', 'If-Match lệch phiên bản (VERSION_CONFLICT)'); add('428', 'Thiếu If-Match (PRECONDITION_REQUIRED)'); }
      const conflicts = (op as { 'x-conflict-codes'?: { codes: string[] } })['x-conflict-codes'];
      if (conflicts) {
        add('409', `Xung đột (${conflicts.codes.join(', ')})`);
        delete (op as { 'x-conflict-codes'?: unknown })['x-conflict-codes'];
      }
      if (path.endsWith('/auth/login')) { add('401', 'Thông tin đăng nhập không đúng (UNAUTHENTICATED)'); add('403', 'Tài khoản bị khóa (ACCOUNT_LOCKED)'); }
      if (method !== 'get') add('422', 'Chưa đủ điều kiện nghiệp vụ (GUARD_FAILED)');
      if (/\/(auth\/login|auth\/register|password-reset)$/.test(path)) add('429', 'Thử quá nhiều lần (RATE_LIMITED, kèm Retry-After)');
    }
  }
}

export function buildOpenApi(app: INestApplication): OpenAPIObject {
  const options = new DocumentBuilder()
    .setTitle('VehicleOps API')
    .setVersion('0.1.0')
    .setOpenAPIVersion('3.0.3')
    .addBearerAuth()
    .addCookieAuth('refresh_token')
    .build();
  const doc = SwaggerModule.createDocument(app, options);
  addProblemResponses(doc);
  return doc;
}
