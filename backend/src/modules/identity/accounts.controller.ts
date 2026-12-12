import { Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiAcceptedResponse, ApiBearerAuth, ApiCreatedResponse, ApiHeader, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { ApiConflict } from '../../platform/api-conflict';
import { Roles, Scope } from '../../platform/access/decorators';
import type { AccessScope } from '../../platform/access/scope';
import { AccountPage, AccountView, AccountWithRevoked, CreateAccountDto, ListAccountsQuery, LockAccountDto, PasswordResetSent, RoleAssignmentDto, UpdateAccountDto } from './accounts.dto';
import { AccountsService } from './accounts.service';

const IF_MATCH = ApiHeader({ name: 'If-Match', required: true });

@ApiTags('accounts')
@ApiBearerAuth()
@Roles('IT_ADMIN')
@Controller('accounts')
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Get() @ApiOkResponse({ type: AccountPage })
  list(@Query() query: ListAccountsQuery) {
    return this.accounts.list(query);
  }

  @ApiConflict('ACCOUNT_ALREADY_EXISTS')
  @Post() @ApiCreatedResponse({ type: AccountView })
  async create(@Body() dto: CreateAccountDto, @Res({ passthrough: true }) res: Response): Promise<AccountView> {
    const created = await this.accounts.create(dto);
    res.setHeader('Location', `/api/v1/accounts/${created.id}`).setHeader('ETag', created.etag);
    return created;
  }

  @Get(':id') @ApiOkResponse({ type: AccountView, headers: { ETag: { schema: { type: 'string' } } } })
  async get(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response): Promise<AccountView> {
    const view = await this.accounts.get(id);
    res.setHeader('ETag', view.etag);
    return view;
  }

  @ApiConflict('ACCOUNT_ALREADY_EXISTS')
  @Patch(':id') @IF_MATCH @ApiOkResponse({ type: AccountView })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAccountDto, @Headers('if-match') ifMatch: string | undefined, @Res({ passthrough: true }) res: Response): Promise<AccountView> {
    const view = await this.accounts.update(id, dto, ifMatch);
    res.setHeader('ETag', view.etag);
    return view;
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/lock') @HttpCode(200) @IF_MATCH @ApiOkResponse({ type: AccountWithRevoked })
  async lock(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LockAccountDto, @Headers('if-match') ifMatch: string | undefined, @Res({ passthrough: true }) res: Response) {
    const view = await this.accounts.setLocked(scope, id, true, dto, ifMatch);
    res.setHeader('ETag', view.etag);
    return view;
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/unlock') @HttpCode(200) @IF_MATCH @ApiOkResponse({ type: AccountWithRevoked })
  async unlock(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Headers('if-match') ifMatch: string | undefined, @Res({ passthrough: true }) res: Response) {
    const view = await this.accounts.setLocked(scope, id, false, undefined, ifMatch);
    res.setHeader('ETag', view.etag);
    return view;
  }

  @Post(':id/role-assignments') @HttpCode(200) @IF_MATCH @ApiOkResponse({ type: AccountWithRevoked })
  async roleAssignments(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RoleAssignmentDto, @Headers('if-match') ifMatch: string | undefined, @Res({ passthrough: true }) res: Response) {
    const view = await this.accounts.assignRoles(scope, id, dto, ifMatch);
    res.setHeader('ETag', view.etag);
    return view;
  }

  @Post(':id/password-reset') @HttpCode(202) @ApiAcceptedResponse({ type: PasswordResetSent })
  passwordReset(@Param('id', ParseUUIDPipe) id: string): Promise<PasswordResetSent> {
    return this.accounts.sendPasswordReset(id);
  }
}
