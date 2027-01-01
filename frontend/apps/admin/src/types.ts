export interface ListResponse<T> { items: T[]; meta?: { total: number } }

export type InboxType = 'PENDING_APPROVAL' | 'AI_PROPOSAL' | 'DISPUTE' | 'MAINTENANCE_FLAG' | 'INSPECTION_OBJECTION' | 'OVERDUE_DEBT' | 'SHIFT_HANDOVER';

export interface InboxItem {
  type: InboxType;
  entityType: string;
  entityId: string;
  branchId: string;
  typeLabel?: string;
  flagKind?: 'DUE' | 'CONSECUTIVE';
  summary: string;
  priority: string;
  sentAt: string;
}
export interface InboxResponse { items: InboxItem[]; meta: { total: number; countsByType: Partial<Record<InboxType, number>>; totalPending: number } }

export interface Branch { id: string; name: string }
export interface VehicleModel { id: string; name: string; type: string; seats: number; dailyRate: number; deposit: number }

export interface Order {
  id: string; status: string; version: number; customerId: string; channel: string; createdAt: string | null;
  vehicleModelId: string; vehicleId: string | null; pickupBranchId: string; returnBranchId: string; pickupAt: string; returnAt: string;
  rentalFeeDue?: number;
  pendingRentalRefund?: number;
  pendingCashRefund?: number;
  priceSnapshot: null | { oneWayFee?: number; dailyRate: number; hourlyRate?: number; days: number; extraHours?: number; rentalAmount: number; depositAmount: number };
  allowedActions: string[];
}
export interface RentalHistory {
  customer: { id: string; fullName: string };
  summary: { totalOrders: number; completedOrders: number; lateReturns: number; cancelledOrders: number; incidents: number; outstandingDebt: number };
  items: { rentalOrderId: string; status: string; pickupAt: string; returnAt: string; rentalAmount: number; lateFee: number }[];
  riskAssessment?: { score: number | null; threshold: number; requiresApproval: boolean; source: string; factors?: { code: string; count?: number; amount?: number }[] };
}

export interface Incident {
  id: string; rentalOrderId: string | null; vehicleId: string | null; branchId: string; type: string; description: string; photoFileIds: string[];
  status: string; version: number; createdAt: string; source: string; reportedBy: string; verifyDeadlineAt: string | null;
  typeLabel?: string; recordedByName?: string | null; reportedByName?: string; verifiedByName?: string | null; allowedActions?: string[]; blockedActions?: string[];
  vehiclePlate?: string | null; customerName?: string | null; returnedByName?: string | null; receivedByName?: string | null;
  verification: { findings: string; by: string; at: string } | null;
  disputes?: { id: string; reason: string; photoFileIds: string[]; status: string; createdAt: string; resolvedByName?: string; resolvedAt?: string }[];
  severity?: string; priority?: string;
  decision?: { unrecoverable?: boolean; decision?: 'APPROVE' | 'ADJUST' | 'REJECT'; blocksOperation?: boolean; action: string; severity: string; priority: string; deductionAmount: number; reason: string | null; customerMessage?: string; decidedAt: string; decidedBy?: string; decidedByName?: string } | null;
}
export interface ProposalTier { severity: string; priority: string; suggestedAction: string; blocksOperation?: boolean; suggestedDeductionAmount?: number; rationale?: string }
/** Hai tầng: `baseline` là mức nền theo luật, `ai` là đề xuất RP-01 (null khi AI tắt hoặc không phản hồi); các trường cấp trên là phương án có hiệu lực. */
export interface Proposal extends ProposalTier { incidentId: string; generatedBy: string; aiAvailable: boolean; baseline: ProposalTier; ai: ProposalTier | null }

export interface MaintenanceOrder {
  id: string; vehicleId: string; branchId: string; reason: string; source: string; status: string; version: number; createdAt: string;
  consecutive: number; needsRomAttention?: boolean; assigneeId: string | null; scheduledStartAt?: string; scheduledEndAt?: string; cancelReason?: string;
}
export interface VehicleDocument { type: 'REGISTRATION' | 'INSURANCE'; number: string; expiresAt: string }
export interface FleetDocument { id: string; docType: 'REGISTRATION' | 'TECHNICAL_INSPECTION' | 'LIABILITY_INSURANCE'; docNumber: string; validUntil: string | null; issuedAt: string | null }
export interface Vehicle {
  vin?: string; color?: string | null; etag?: string;
  id: string; plate: string; modelId?: string; modelName: string; status: string; statusReason?: string | null; branchId: string; odo: number; energyLevel?: number;
  docsExpireAt?: string | null; documents?: (VehicleDocument | FleetDocument)[]; maintenanceDue?: boolean; unrecoverable?: boolean; version?: number; allowedActions?: string[];
}
export interface FleetSpecification {
  id: string; brand: string; modelName: string; modelYear: number;
  vehicleType: 'MOPED' | 'MOTORCYCLE' | 'CAR'; energySource: 'GASOLINE' | 'ELECTRIC';
  seatingCapacity: number; engineCc: number | null; motorPowerKw: number | null;
  requiredLicenseClass: string; dailyRate: number | null; hourlyRate: number | null;
  depositAmount: number | null; version: number; etag: string;
}
export type FleetModel = FleetSpecification | VehicleModelFull;
export interface VehicleModelFull { id: string; name: string; type: string; seats: number; fuel: string; transmission: string; dailyRate: number; depositAmount: number; version: number }
export interface PriceList { id: string; status: string; effectiveFrom: string; version: number; items: { vehicleModelId: string; dailyRate: number; hourlyRate?: number; depositAmount: number }[] }
export interface VehicleTimelineItem { at: string; entityType: string; entityId: string; transition: string; from: string | null; to: string | null; actor: string | null }
export interface DepositDetail {
  id: string; rentalOrderId: string; status: string; amount: number; deductedAmount: number; holdbackAmount: number; holdbackUntil: string | null;
  debtAmount: number; debtSince: string | null; overdueDebt: boolean; version: number;
  reminders?: { at: string; by: string; byName: string | null; note: string | null }[]; reviewAfter?: string | null;
  writtenOff?: { by: string; byName: string | null; at: string | null; reason: string | null } | null;
  deductions: { id: string; reason: string; amount: number; status: string }[];
}
export interface Inspection {
  id: string; rentalOrderId: string; type: string; status: string; version: number;
  objection: { reason: string; by?: string; at?: string; count?: number } | null;
  allowedActions?: string[];
  sections: Record<string, { odo?: number; energyLevel?: number; photoFileIds?: string[]; items?: { code: string; condition: string; photoFileIds?: string[] }[] }>;
}
export interface InspectionDiff { differences: { group: string; code: string; before: string; after: string; note: string | null }[]; odoDelta: number | null }

export interface OrderRow extends Order {
  customerName?: string; customerPhone?: string;
  lateFee?: number;
  vehicle: { plate: string; modelName: string } | null;
  deposit: { id: string; status: string; amount: number; holdbackAmount: number; debtAmount: number; refundAmount: number; deductedAmount?: number } | null;
}
export interface TimelineItem { at: string; entityType: string; entityId: string; transition: string; label: string | null; actor: string; actorName?: string | null }
export interface SwapOptions {
  sameModel: { id: string; plate: string; modelName?: string }[];
  otherModels: { vehicleModelId: string; name: string; dailyRate: number; rateDifference: number }[];
}
export interface AssignableUser { id: string; staffCode: string; name: string }
export interface Handover {
  id: string; branchId: string; submittedBy: string; status: string; version: number; notes: string; createdAt: string; submittedAt: string | null; deadlineAt: string | null;
  summary: { cashCollected: number; cashBalance?: number; openOrders: string[]; pendingPickups: string[]; vehiclesAtBranch: { id: string; status: string }[]; openIncidents: string[] };
  discrepancies: { type: string; description: string; photoFileIds?: string[] }[];
  cashInDrawer?: number; ackBy?: string; resolution?: string; resolvedByName?: string;
  branchName?: string | null; submittedByName?: string | null; ackByName?: string | null; assigneeName?: string | null; receiverName?: string | null;
  shift?: { id: string; date: string; startTime: string; endTime: string } | null;
  comparison?: { type: string; description: string; declaredValue: number | null; countedValue: number | null; difference: number | null; photoFileIds: string[] }[];
}
export interface DemandDay { branchId: string; date: string; expectedOrders: number; level: 'NORMAL' | 'HIGH'; source: string; note: string }

export interface Refund {
  id: string; rentalOrderId: string; amount: number; reason: string; channel: 'VNPAY' | 'CASH'; status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
  requestedAt: string | null; processedAt: string | null; completedAt: string | null; completedByName: string | null; manualMethod: 'CASH' | 'BANK_TRANSFER' | null; reference: string | null;
}
