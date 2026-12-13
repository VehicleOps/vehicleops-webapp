import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Roles, Scope } from '../../platform/access/decorators';
import type { AccessScope } from '../../platform/access/scope';
import { ApiConflict } from '../../platform/api-conflict';
import { AssignmentsService } from './assignments.service';
import {
  AssignmentPage, AssignmentView, CompleteAssignmentDto, ConfirmedViolationView, ConfirmViolationDto, CreateAssignmentDto, ListAssignmentsQuery,
  ReconcileViolationDto, ReconciliationView,
} from './field.dto';
import { ViolationsService } from './violations.service';

@ApiTags('assignments')
@ApiBearerAuth()
@Controller('assignments')
export class AssignmentsController {
  constructor(private readonly assignments: AssignmentsService) {}

  @Get() @Roles('NVVH', 'ROM') @ApiOkResponse({ type: AssignmentPage })
  list(@Scope() scope: AccessScope, @Query() query: ListAssignmentsQuery) {
    return this.assignments.list(scope, query);
  }

  @Post() @Roles('ROM') @ApiConflict('ALREADY_ASSIGNED', 'INVALID_TRANSITION') @ApiCreatedResponse({ type: AssignmentView })
  create(@Scope() scope: AccessScope, @Body() dto: CreateAssignmentDto) {
    return this.assignments.create(scope, dto);
  }

  @Post(':id/complete') @HttpCode(200) @Roles('NVVH') @ApiConflict('INVALID_TRANSITION') @ApiOkResponse({ type: AssignmentView })
  complete(@Scope() scope: AccessScope, @Param('id') id: string, @Body() dto: CompleteAssignmentDto) {
    return this.assignments.complete(scope, id, dto);
  }
}

@ApiTags('traffic-violations')
@ApiBearerAuth()
@Controller('traffic-violations')
export class ViolationsController {
  constructor(private readonly violations: ViolationsService) {}

  @Post('reconciliations') @Roles('ROM') @ApiCreatedResponse({ type: ReconciliationView })
  reconcile(@Scope() scope: AccessScope, @Body() dto: ReconcileViolationDto) {
    return this.violations.reconcile(scope, dto);
  }

  @Post(':id/confirm') @HttpCode(200) @Roles('ROM') @ApiConflict('INVALID_TRANSITION') @ApiOkResponse({ type: ConfirmedViolationView })
  confirm(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ConfirmViolationDto) {
    return this.violations.confirm(scope, id, dto);
  }
}
