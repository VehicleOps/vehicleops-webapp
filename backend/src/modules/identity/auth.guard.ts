import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AUDIENCE, type AuthedRequest, OPTIONAL_AUTH, PUBLIC, ROLES } from '../../platform/access/decorators';
import { dbRoleName, type ApiRole } from '../../platform/access/roles';
import type { AccessScope } from '../../platform/access/scope';
import { problems } from '../../platform/problem';
import { currentRequest } from '../../platform/request-context';
import { PrincipalService } from './principal';
import { SessionService } from './session.service';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    private readonly principals: PrincipalService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const req = context.switchToHttp().getRequest<Request>();
    const header = req.header('authorization') ?? '';
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, targets)) return true;
    // Đọc công khai nhưng nội dung theo vai trò (chi nhánh, điều khoản): có token thì phải hợp lệ, không coi như khách vãng lai.
    if (this.reflector.getAllAndOverride<boolean>(OPTIONAL_AUTH, targets) && !header) return true;
    const token = /^Bearer\s+(.+)$/i.exec(header)?.[1];
    if (!token) throw problems.unauthenticated('Thiếu token hoặc token không hợp lệ');
    const claims = this.sessions.verifyAccess(token);

    // Kiểm phiên và tài khoản ở mọi yêu cầu để khóa tài khoản hay thu hồi phiên có hiệu lực ngay (D-07).
    const live = await this.sessions.findLive(claims.sid);
    const principal = live ? await this.principals.load(claims.sub) : null;
    if (!live || !principal || principal.status !== 'ACTIVE' || principal.audience !== claims.aud) {
      throw problems.unauthenticated('Phiên đăng nhập không còn hiệu lực');
    }

    const audience = this.reflector.getAllAndOverride<'customer' | 'internal' | undefined>(AUDIENCE, targets);
    if (audience && audience !== principal.audience) throw problems.forbidden('Tài khoản không dùng được chức năng này');
    if (principal.roles.length === 0) throw problems.forbidden('Tài khoản chưa được gán vai trò hoặc chi nhánh');

    const activeRole = (principal.roles.find((r) => r === live.activeRole) ?? principal.roles[0]) as ApiRole;
    const allowed = this.reflector.getAllAndOverride<ApiRole[] | undefined>(ROLES, targets);
    if (allowed && !allowed.includes(activeRole)) throw problems.forbidden('Vai trò đang dùng không có quyền thực hiện thao tác này');

    const roleBranches = activeRole === 'CUSTOMER' ? [] : (principal.roleBranches[activeRole] ?? []);
    const scope: AccessScope = {
      accountId: principal.accountId,
      audience: principal.audience,
      activeRole,
      roles: principal.roles,
      // D-23, C-75: ROM chỉ có các chi nhánh mình phụ trách (chính là các RoleAssignment BRANCH_MANAGER còn hiệu lực).
      allBranches: activeRole === 'GIAM_DOC' || activeRole === 'IT_ADMIN',
      branchIds: roleBranches,
      customerId: principal.audience === 'customer' ? principal.accountId : null,
    };
    const authed = req as AuthedRequest;
    authed.scope = scope;
    authed.sessionFamilyId = claims.sid;
    const ctx = currentRequest();
    if (ctx) {
      ctx.actorId = principal.accountId;
      ctx.actorRole = dbRoleName(activeRole);
    }
    return true;
  }
}
