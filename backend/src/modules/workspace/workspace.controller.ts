import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Roles, Scope } from '../../platform/access/decorators';
import type { AccessScope } from '../../platform/access/scope';
import { PageQuery } from '../../platform/pagination';
import { DecisionInboxService } from './decision-inbox.service';
import { NotificationsService } from './notifications.service';
import { WorkQueueService } from './work-queue.service';
import { InboxPage, InboxQuery, NotificationPage, NotificationView, UnreadCount, WorkQueueView } from './workspace.dto';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get() @Roles('CUSTOMER', 'NVVH', 'ROM', 'GIAM_DOC', 'IT_ADMIN') @ApiOkResponse({ type: NotificationPage })
  list(@Scope() scope: AccessScope, @Query() query: PageQuery) {
    return this.notifications.list(scope, query);
  }

  @Post('read-all') @HttpCode(200) @Roles('CUSTOMER', 'NVVH', 'ROM', 'GIAM_DOC', 'IT_ADMIN') @ApiOkResponse({ type: UnreadCount })
  readAll(@Scope() scope: AccessScope) {
    return this.notifications.readAll(scope);
  }

  @Post(':id/read') @HttpCode(200) @Roles('CUSTOMER', 'NVVH', 'ROM', 'GIAM_DOC', 'IT_ADMIN') @ApiOkResponse({ type: NotificationView })
  read(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.mark(scope, id, true);
  }

  @Post(':id/unread') @HttpCode(200) @Roles('CUSTOMER', 'NVVH', 'ROM', 'GIAM_DOC', 'IT_ADMIN') @ApiOkResponse({ type: NotificationView })
  unread(@Scope() scope: AccessScope, @Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.mark(scope, id, false);
  }
}

@ApiTags('workspace')
@ApiBearerAuth()
@Controller()
export class WorkspaceController {
  constructor(private readonly inbox: DecisionInboxService, private readonly queue: WorkQueueService) {}

  @Get('decision-inbox') @Roles('ROM') @ApiOkResponse({ type: InboxPage })
  decisions(@Scope() scope: AccessScope, @Query() query: InboxQuery) {
    return this.inbox.list(scope, query);
  }

  @Get('work-queue') @Roles('NVVH') @ApiOkResponse({ type: WorkQueueView })
  workQueue(@Scope() scope: AccessScope) {
    return this.queue.view(scope);
  }
}
