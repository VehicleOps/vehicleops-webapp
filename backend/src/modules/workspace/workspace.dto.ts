import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID } from 'class-validator';
import { PageQuery } from '../../platform/pagination';

export const INBOX_TYPES = ['PENDING_APPROVAL', 'AI_PROPOSAL', 'DISPUTE', 'MAINTENANCE_FLAG', 'INSPECTION_OBJECTION', 'OVERDUE_DEBT'] as const;
export type InboxType = (typeof INBOX_TYPES)[number];

export class NotificationView {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ type: String, nullable: true }) link!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty() read!: boolean;
}

export class NotificationMeta {
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() unreadCount!: number;
}

export class NotificationPage {
  @ApiProperty({ type: [NotificationView] }) items!: NotificationView[];
  @ApiProperty({ type: NotificationMeta }) meta!: NotificationMeta;
}

export class UnreadCount {
  @ApiProperty() unreadCount!: number;
}

export class InboxQuery extends PageQuery {
  @ApiPropertyOptional({ description: 'Một hoặc nhiều loại, cách nhau bằng dấu phẩy' }) @IsOptional() @IsString() type?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
}

export class InboxItem {
  @ApiProperty({ enum: INBOX_TYPES }) type!: InboxType;
  @ApiProperty() entityType!: string;
  @ApiProperty() entityId!: string;
  @ApiProperty() branchId!: string;
  @ApiProperty() typeLabel!: string;
  @ApiPropertyOptional({ enum: ['CONSECUTIVE', 'DUE'] }) flagKind?: 'CONSECUTIVE' | 'DUE';
  @ApiProperty() summary!: string;
  @ApiProperty() priority!: string;
  @ApiProperty() sentAt!: string;
}

export class InboxMeta {
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() totalPending!: number;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'integer' } }) countsByType!: Partial<Record<InboxType, number>>;
}

export class InboxPage {
  @ApiProperty({ type: [InboxItem] }) items!: InboxItem[];
  @ApiProperty({ type: InboxMeta }) meta!: InboxMeta;
}

export class VehicleRefView {
  @ApiProperty({ type: String, nullable: true }) vehiclePlate!: string | null;
  @ApiProperty({ type: String, nullable: true }) modelName!: string | null;
}

export class WorkOrderItem extends VehicleRefView {
  @ApiProperty() rentalOrderId!: string;
  @ApiProperty() status!: string;
  @ApiProperty() pickupAt!: string;
  @ApiProperty() returnAt!: string;
  @ApiProperty({ type: String, nullable: true }) vehicleId!: string | null;
  @ApiProperty({ type: String, nullable: true }) customerName!: string | null;
}

export class ReadinessItem extends VehicleRefView {
  @ApiProperty() vehicleId!: string;
  @ApiProperty() status!: string;
}

export class VerifyItem extends VehicleRefView {
  @ApiProperty() incidentId!: string;
  @ApiProperty() type!: string;
  @ApiProperty({ type: String, nullable: true }) verifyDeadlineAt!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ type: String, nullable: true }) reportedByName!: string | null;
  @ApiProperty({ type: String, nullable: true }) customerName!: string | null;
}

export class MaintenanceItem extends VehicleRefView {
  @ApiProperty() maintenanceOrderId!: string;
  @ApiProperty() status!: string;
  @ApiProperty() vehicleId!: string;
  @ApiProperty() assignedToMe!: boolean;
  @ApiProperty() reason!: string;
  @ApiProperty() createdAt!: string;
  @ApiProperty() createdByName!: string;
}

export class IncidentActionItem extends VehicleRefView {
  @ApiProperty() assignmentId!: string;
  @ApiProperty() incidentId!: string;
  @ApiProperty() description!: string;
}

export class WorkQueueView {
  @ApiProperty() date!: string;
  @ApiProperty({ type: [String] }) branchIds!: string[];
  @ApiProperty({ type: [WorkOrderItem] }) pickups!: WorkOrderItem[];
  @ApiProperty({ type: [WorkOrderItem] }) returns!: WorkOrderItem[];
  @ApiProperty({ type: [WorkOrderItem] }) overdue!: WorkOrderItem[];
  @ApiProperty({ type: [WorkOrderItem] }) refunds!: WorkOrderItem[];
  @ApiProperty({ type: [WorkOrderItem] }) settlements!: WorkOrderItem[];
  @ApiProperty({ type: [ReadinessItem] }) readinessChecks!: ReadinessItem[];
  @ApiProperty({ type: [VerifyItem] }) incidentsToVerify!: VerifyItem[];
  @ApiProperty({ type: [MaintenanceItem] }) maintenanceOrders!: MaintenanceItem[];
  @ApiProperty({ type: [IncidentActionItem] }) incidentActions!: IncidentActionItem[];
}
