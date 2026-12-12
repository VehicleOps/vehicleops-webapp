import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import type { AccessScope } from './scope';
import type { ApiRole } from './roles';

export const PUBLIC = 'public';
export const OPTIONAL_AUTH = 'optional-auth';
export const AUDIENCE = 'audience';
export const ROLES = 'roles';

export const Public = () => SetMetadata(PUBLIC, true);
export const OptionalAuth = () => SetMetadata(OPTIONAL_AUTH, true);
export const Audience = (audience: 'customer' | 'internal') => SetMetadata(AUDIENCE, audience);
// Vai trò đang dùng của phiên phải nằm trong danh sách.
export const Roles = (...roles: ApiRole[]) => SetMetadata(ROLES, roles);

export interface AuthedRequest extends Request {
  scope: AccessScope;
  sessionFamilyId: string;
}

export const Scope = createParamDecorator((_data: unknown, ctx: ExecutionContext): AccessScope =>
  ctx.switchToHttp().getRequest<AuthedRequest>().scope);

// Dùng với @OptionalAuth: undefined khi người gọi chưa đăng nhập.
export const MaybeScope = createParamDecorator((_data: unknown, ctx: ExecutionContext): AccessScope | undefined =>
  (ctx.switchToHttp().getRequest<Partial<AuthedRequest>>()).scope);

export const SessionFamily = createParamDecorator((_data: unknown, ctx: ExecutionContext): string =>
  ctx.switchToHttp().getRequest<AuthedRequest>().sessionFamilyId);
