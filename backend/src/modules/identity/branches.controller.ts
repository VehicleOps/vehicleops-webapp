import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Patch, Post, Put, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiHeader, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { MaybeScope, OptionalAuth, Roles } from '../../platform/access/decorators';
import type { AccessScope } from '../../platform/access/scope';
import { BranchList, BranchView, CreateBranchDto, SetManagerDto, UpdateBranchDto } from './branches.dto';
import { BranchesService } from './branches.service';

@ApiTags('branches')
@Controller('branches')
export class BranchesController {
  constructor(private readonly branches: BranchesService) {}

  @Get() @OptionalAuth() @ApiOkResponse({ type: BranchList })
  list(@MaybeScope() scope: AccessScope | undefined) {
    return this.branches.list(scope);
  }

  @Get(':id') @OptionalAuth() @ApiOkResponse({ type: BranchView, headers: { ETag: { schema: { type: 'string' } } } })
  async get(@Param('id', ParseUUIDPipe) id: string, @MaybeScope() scope: AccessScope | undefined, @Res({ passthrough: true }) res: Response): Promise<BranchView> {
    const view = await this.branches.get(id, scope);
    res.setHeader('ETag', view.etag);
    return view;
  }

  @Post() @Roles('IT_ADMIN') @ApiBearerAuth() @ApiCreatedResponse({ type: BranchView })
  async create(@Body() dto: CreateBranchDto, @Res({ passthrough: true }) res: Response): Promise<BranchView> {
    const view = await this.branches.create(dto);
    res.setHeader('ETag', view.etag).setHeader('Location', `/api/v1/branches/${view.id}`);
    return view;
  }

  @Patch(':id') @Roles('IT_ADMIN') @ApiBearerAuth() @ApiHeader({ name: 'If-Match', required: true }) @ApiOkResponse({ type: BranchView })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBranchDto, @Headers('if-match') ifMatch: string | undefined, @Res({ passthrough: true }) res: Response): Promise<BranchView> {
    const view = await this.branches.update(id, dto, ifMatch);
    res.setHeader('ETag', view.etag);
    return view;
  }

  @Put(':id/manager') @Roles('IT_ADMIN') @ApiBearerAuth() @ApiHeader({ name: 'If-Match', required: true }) @ApiOkResponse({ type: BranchView })
  async setManager(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetManagerDto, @Headers('if-match') ifMatch: string | undefined, @Res({ passthrough: true }) res: Response): Promise<BranchView> {
    const view = await this.branches.setManager(id, dto.staffId, ifMatch);
    res.setHeader('ETag', view.etag);
    return view;
  }
}
