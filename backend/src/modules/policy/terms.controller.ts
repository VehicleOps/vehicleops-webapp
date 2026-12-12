import { Body, Controller, Get, Header, Headers, HttpCode, Param, Post, Put, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiHeader, ApiOkResponse, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import type { Response } from 'express';
import { ApiConflict } from '../../platform/api-conflict';
import { MaybeScope, OptionalAuth, Public, Roles, Scope } from '../../platform/access/decorators';
import type { AccessScope } from '../../platform/access/scope';
import { problems } from '../../platform/problem';
import { vnDateOf } from '../../platform/vn-date';
import { CONSENT_PURPOSES, PolicyService, RENTAL_TERMS } from './policy.service';
import { TermsService, type TermsView } from './terms.service';

class ConsentDocument {
  @ApiProperty() purpose!: string;
  @ApiProperty() title!: string;
  @ApiProperty() required!: boolean;
  @ApiProperty() versionNo!: number;
  @ApiProperty() content!: string;
}

class CurrentTerms {
  @ApiProperty() id!: string;
  @ApiProperty() kind!: string;
  @ApiProperty() version!: string;
  @ApiProperty() status!: 'CURRENT';
  @ApiProperty({ nullable: true, type: String }) effectiveFrom!: string | null;
  @ApiProperty() content!: string;
  @ApiProperty({ type: [ConsentDocument], description: 'Phiên bản hiện hành của từng mục đích đồng ý (D-20, C-79)' })
  consentDocuments!: ConsentDocument[];
}

class TermsDto implements TermsView {
  @ApiProperty() id!: string;
  @ApiProperty() kind!: string;
  @ApiProperty() version!: string;
  @ApiProperty({ enum: ['DRAFT', 'SCHEDULED', 'CURRENT', 'SUPERSEDED'] }) status!: 'DRAFT' | 'SCHEDULED' | 'CURRENT' | 'SUPERSEDED';
  @ApiProperty({ nullable: true, type: String }) effectiveFrom!: string | null;
  @ApiProperty() createdBy!: string;
  @ApiProperty() createdAt!: string;
  @ApiProperty({ nullable: true, type: String }) publishedAt!: string | null;
  @ApiProperty() contentLength!: number;
  @ApiPropertyOptional() content?: string;
  @ApiProperty() etag!: string;
}

class PublishResult extends TermsDto {
  @ApiProperty({ enum: ['IMMEDIATE'] }) effect!: 'IMMEDIATE';
  @ApiProperty() customersToReaccept!: number;
}

class CreateTermsDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(40) kind!: string;
  @ApiProperty() @IsString() content!: string;
  @ApiProperty({ description: 'YYYY-MM-DD theo giờ Việt Nam' }) @IsString() effectiveFrom!: string;
}

class UpdateTermsDto {
  @ApiPropertyOptional() @IsOptional() @IsString() content?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() effectiveFrom?: string;
}

class ListQuery {
  @ApiPropertyOptional({ description: 'Phân tách bằng dấu phẩy' }) @IsOptional() @IsString() @MaxLength(100) status?: string;
}

@ApiTags('terms')
@Controller('terms-versions')
export class TermsController {
  constructor(private readonly policies: PolicyService, private readonly terms: TermsService) {}

  @Public() @Get('current') @Header('Cache-Control', 'public, max-age=60') @ApiOkResponse({ type: CurrentTerms })
  async current(): Promise<CurrentTerms> {
    const current = await this.policies.currentVersions([RENTAL_TERMS, ...CONSENT_PURPOSES.map((c) => c.purpose)]);
    const terms = current.get(RENTAL_TERMS);
    if (!terms) throw problems.notFound('Chưa có phiên bản điều khoản hiện hành');
    return {
      id: `${terms.policyId}:${terms.versionNo}`, kind: RENTAL_TERMS, version: String(terms.versionNo), status: 'CURRENT',
      effectiveFrom: terms.effectiveFrom ? vnDateOf(terms.effectiveFrom) : null, content: terms.content,
      consentDocuments: CONSENT_PURPOSES.flatMap((c) => {
        const v = current.get(c.purpose);
        return v ? [{ purpose: c.purpose, title: v.title, required: c.required, versionNo: v.versionNo, content: v.content }] : [];
      }),
    };
  }

  @Get() @OptionalAuth() @ApiOkResponse({ type: [TermsDto] })
  list(@Query() query: ListQuery, @MaybeScope() scope: AccessScope | undefined) {
    return this.terms.list(scope, (query.status ?? '').split(',').filter(Boolean));
  }

  @Get(':id') @OptionalAuth() @ApiOkResponse({ type: TermsDto, headers: { ETag: { schema: { type: 'string' } } } })
  async get(@Param('id') id: string, @MaybeScope() scope: AccessScope | undefined, @Res({ passthrough: true }) res: Response) {
    const view = await this.terms.get(id, scope);
    res.setHeader('ETag', view.etag);
    return view;
  }

  @Post() @Roles('GIAM_DOC') @ApiBearerAuth() @ApiCreatedResponse({ type: TermsDto })
  async create(@Scope() scope: AccessScope, @Body() dto: CreateTermsDto, @Res({ passthrough: true }) res: Response) {
    const view = await this.terms.create(scope.accountId, dto);
    res.setHeader('ETag', view.etag).setHeader('Location', `/api/v1/terms-versions/${view.id}`);
    return view;
  }

  @ApiConflict('INVALID_TRANSITION')
  @Put(':id') @Roles('GIAM_DOC') @ApiBearerAuth() @ApiHeader({ name: 'If-Match', required: true }) @ApiOkResponse({ type: TermsDto })
  async update(@Param('id') id: string, @Body() dto: UpdateTermsDto, @Headers('if-match') ifMatch: string | undefined, @Res({ passthrough: true }) res: Response) {
    const view = await this.terms.updateDraft(id, dto, ifMatch);
    res.setHeader('ETag', view.etag);
    return view;
  }

  @ApiConflict('INVALID_TRANSITION')
  @Post(':id/publish') @HttpCode(200) @Roles('GIAM_DOC') @ApiBearerAuth() @ApiHeader({ name: 'If-Match', required: true }) @ApiOkResponse({ type: PublishResult })
  async publish(@Param('id') id: string, @Headers('if-match') ifMatch: string | undefined, @Res({ passthrough: true }) res: Response) {
    const view = await this.terms.publish(id, ifMatch);
    res.setHeader('ETag', view.etag);
    return view;
  }
}
