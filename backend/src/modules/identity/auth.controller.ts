import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiCookieAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ApiConflict } from '../../platform/api-conflict';
import { Audience, Public, Scope, SessionFamily } from '../../platform/access/decorators';
import type { AccessScope } from '../../platform/access/scope';
import { CONFIG, type AppConfig } from '../../platform/config';
import { problems } from '../../platform/problem';
import { Inject } from '@nestjs/common';
import { AuthService } from './auth.service';
import { LoginDto, LoginResponse, PasswordResetConfirmDto, PasswordResetRequestDto, RefreshResponse, RegisterDto, RegisterResponse, SwitchRoleDto, SwitchRoleResponse } from './dto';
import { ACCESS_TTL_S, SessionService, type IssuedSession } from './session.service';
import { PrincipalService } from './principal';

const COOKIE = 'refresh_token';
const COOKIE_PATH = '/api/v1/auth';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(CONFIG) private readonly config: AppConfig,
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly principals: PrincipalService,
  ) {}

  private setCookie(res: Response, session: IssuedSession): void {
    res.cookie(COOKIE, session.refreshToken, {
      httpOnly: true, secure: this.config.cookieSecure, sameSite: 'strict', path: COOKIE_PATH, maxAge: session.refreshMaxAgeS * 1000,
    });
  }

  private clearCookie(res: Response): void {
    res.clearCookie(COOKIE, { httpOnly: true, secure: this.config.cookieSecure, sameSite: 'strict', path: COOKIE_PATH });
  }

  // Cookie chỉ gửi kèm /auth nên đây là nơi duy nhất cần chống CSRF: SameSite=Strict và kiểm Origin (docs/backend/06).
  // Không có Origin thì bỏ qua có chủ ý: trình duyệt luôn gửi Origin ở POST; yêu cầu không có Origin đến từ client
  // ngoài trình duyệt, vốn không bị CSRF, và cookie SameSite=Strict vẫn chặn gửi chéo site.
  private assertOrigin(req: Request): void {
    const origin = req.header('origin');
    if (origin && !this.config.corsOrigins.includes(origin)) throw problems.forbidden('Nguồn gửi yêu cầu không được phép');
  }

  @ApiConflict('ACCOUNT_ALREADY_EXISTS')
  @Public() @Post('register') @HttpCode(201)
  @ApiCreatedResponse({ type: RegisterResponse })
  async register(@Body() dto: RegisterDto, @Res({ passthrough: true }) res: Response): Promise<RegisterResponse> {
    const result = await this.auth.register(dto);
    res.setHeader('Location', '/api/v1/me');
    return result;
  }

  @Public() @Post('login') @HttpCode(200)
  @ApiOkResponse({ type: LoginResponse })
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response): Promise<LoginResponse> {
    const { session, body } = await this.auth.login(dto);
    if (session) this.setCookie(res, session);
    return { tokenType: 'Bearer', expiresIn: session ? ACCESS_TTL_S : 0, ...body };
  }

  @Public() @Post('refresh') @HttpCode(200) @ApiCookieAuth()
  @ApiOkResponse({ type: RefreshResponse })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<RefreshResponse> {
    this.assertOrigin(req);
    const token = (req.cookies as Record<string, string | undefined> | undefined)?.[COOKIE];
    if (!token) throw problems.unauthenticated('Phiên đăng nhập đã hết hạn');
    try {
      const { session, body } = await this.auth.refresh(token);
      this.setCookie(res, session);
      return { tokenType: 'Bearer', expiresIn: ACCESS_TTL_S, ...body };
    } catch (error) {
      this.clearCookie(res);
      throw error;
    }
  }

  @Public() @Post('logout') @HttpCode(204) @ApiCookieAuth()
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    this.assertOrigin(req);
    const token = (req.cookies as Record<string, string | undefined> | undefined)?.[COOKIE];
    const bearer = /^Bearer\s+(.+)$/i.exec(req.header('authorization') ?? '')?.[1];
    let family: string | null = null;
    if (bearer) {
      try { family = this.sessions.verifyAccess(bearer).sid; } catch { family = null; }
    }
    await this.auth.logout(token, family);
    this.clearCookie(res);
    res.setHeader('Clear-Site-Data', '"cache"');
  }

  @Post('switch-role') @HttpCode(200) @Audience('internal') @ApiBearerAuth()
  @ApiBody({ type: SwitchRoleDto })
  @ApiOkResponse({ type: SwitchRoleResponse })
  async switchRole(@Body() dto: SwitchRoleDto, @Scope() scope: AccessScope, @SessionFamily() family: string): Promise<SwitchRoleResponse> {
    const principal = await this.principals.load(scope.accountId);
    const role = principal?.roles.find((r) => r === dto.role);
    if (!principal || !role) throw problems.forbidden('Tài khoản không có vai trò này', 'ROLE_NOT_ASSIGNED');
    await this.sessions.setActiveRole(family, role);
    return { activeRole: role, roles: principal.roles, aud: principal.audience };
  }

  @Public() @Post('password-reset') @HttpCode(202)
  async passwordReset(@Body() dto: PasswordResetRequestDto): Promise<Record<string, never>> {
    await this.auth.requestPasswordReset(dto.identifier);
    return {};
  }

  @Public() @Post('password-reset/confirm') @HttpCode(204)
  async passwordResetConfirm(@Body() dto: PasswordResetConfirmDto): Promise<void> {
    await this.auth.confirmPasswordReset(dto.token, dto.newPassword);
  }
}

