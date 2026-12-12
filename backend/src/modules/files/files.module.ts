import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Roles, Scope } from '../../platform/access/decorators';
import type { AccessScope } from '../../platform/access/scope';
import { CreateUploadDto, FileView, UploadTicket } from './files.dto';
import { FilesService } from './files.service';

@ApiTags('files')
@ApiBearerAuth()
@Controller()
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Post('uploads') @Roles('CUSTOMER', 'NVVH') @ApiCreatedResponse({ type: UploadTicket })
  upload(@Body() dto: CreateUploadDto, @Scope() scope: AccessScope) {
    return this.files.createUpload(scope, dto);
  }

  @Get('files/:id') @Roles('CUSTOMER', 'NVVH', 'ROM', 'GIAM_DOC') @ApiOkResponse({ type: FileView })
  download(@Param('id', ParseUUIDPipe) id: string, @Scope() scope: AccessScope) {
    return this.files.download(scope, id);
  }
}

@Module({ controllers: [FilesController], providers: [FilesService], exports: [FilesService] })
export class FilesModule {}
